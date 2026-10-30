import argparse
import json
import math
import re
import sys
import zipfile
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from stock_engine import config
from stock_engine.fetch_prices import BENCHMARKS, FetchFn, load_prices, load_splits, splits_for, update_prices, yf_fetch
from stock_engine.fetch_sec import company_profile, ensure_bulk, read_member
from stock_engine.metrics.cagr import cagr_table
from stock_engine.metrics.financials import build_statements
from stock_engine.metrics.price_history import chart_series, price_summary
from stock_engine.sec_client import SecClient
from stock_engine.sectors import sector_etf
from stock_engine.universe import Company, load_universe, search_index

MAX_RECORD_BYTES = 80_000
MAX_FAILURE_RATIO = 0.2
# A small --tickers dev run must not trip on one bad ticker, but a systematic bug in the full run must block deploy.
MIN_TICKERS_FOR_FAILURE_GATE = 50
PROGRESS_EVERY = 500
# Ticker becomes a file name, so anything outside this set must never reach the filesystem.
VALID_TICKER = re.compile(r"[A-Z0-9.\-]+")
# A filer whose newest quarter is this far behind the price has stopped filing; its share count is not current.
MARKET_CAP_MAX_FILING_AGE_DAYS = 200


def _market_cap_applies(company: Company, submissions: dict | None, statements: dict | None, price: dict) -> bool:
    # Preferreds, ETNs and rights share the parent's CIK, so the share count is only theirs for the primary listing,
    # which SEC lists first.
    tickers = (submissions or {}).get("tickers") or []
    if not tickers or tickers[0] != company.ticker:
        return False
    latest = statements["latest_quarter_end"] if statements else None
    if latest is None:
        return False
    age = date.fromisoformat(price["date"]) - date.fromisoformat(latest)
    return age <= timedelta(days=MARKET_CAP_MAX_FILING_AGE_DAYS)


def build_ticker(
    company: Company,
    companyfacts: dict | None,
    submissions: dict | None,
    close: pd.Series | None,
    adj_close: pd.Series | None,
    today: date,
    splits: list[tuple[date, float]] | None = None,
) -> dict:
    profile = company_profile(submissions)
    # Without a fiscal year end the periods cannot be labelled, so the statements are skipped.
    statements = (
        build_statements(companyfacts, profile["fiscal_year_end"], splits)
        if companyfacts is not None and profile["fiscal_year_end"]
        else None
    )
    shares = statements["ttm"]["shares_outstanding"] if statements else None
    price = price_summary(close, shares) if close is not None else None
    if price and not _market_cap_applies(company, submissions, statements, price):
        price["market_cap"] = None
    return {
        "ticker": company.ticker,
        "name": company.name,
        "cik": company.cik,
        "exchange": company.exchange,
        "sic": profile["sic"],
        "sic_description": profile["sic_description"],
        "fiscal_year_end": profile["fiscal_year_end"],
        "sector_etf": sector_etf(profile["sic"]),
        "updated": today.isoformat(),
        "price": price,
        "chart": chart_series(adj_close, today) if adj_close is not None else None,
        "statements": statements,
        "cagr": cagr_table(statements["annual"], adj_close) if statements else None,
    }


def _clean(value):
    """Replace NaN/inf by None, since they are not valid JSON."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_clean(v) for v in value]
    return value


def _dumps(obj) -> str:
    # allow_nan=False makes a value that slipped past _clean fail loudly.
    return json.dumps(_clean(obj), separators=(",", ":"), allow_nan=False)


def write_site(
    out_dir: Path,
    records: list[dict],
    search: list[dict],
    benchmarks: dict,
    meta: dict,
    serialized: dict[str, str] | None = None,
) -> None:
    """`serialized` maps ticker to an already compact JSON string, to avoid serializing a record twice."""
    serialized = serialized or {}
    (out_dir / "t").mkdir(parents=True, exist_ok=True)
    for record in records:
        text = serialized.get(record["ticker"]) or _dumps(record)
        (out_dir / "t" / f"{record['ticker']}.json").write_text(text)
    for name, content in (("search", search), ("benchmarks", benchmarks), ("meta", meta)):
        (out_dir / f"{name}.json").write_text(_dumps(content))


def _series(frame: pd.DataFrame, ticker: str) -> pd.Series | None:
    return frame[ticker] if ticker in frame.columns else None


def _build_records(
    companies: list[Company], close: pd.DataFrame, adj_close: pd.DataFrame, splits: pd.DataFrame, today: date
) -> tuple[list[dict], dict[str, str], dict[str, str]]:
    """Returns (records, build_failed, serialized JSON per ticker)."""
    records: list[dict] = []
    serialized: dict[str, str] = {}
    failed: dict[str, str] = {}
    # Each zip is opened once; reopening per ticker would be very slow on 1+ GB archives.
    with (
        zipfile.ZipFile(config.RAW_DIR / "companyfacts.zip") as facts_zip,
        zipfile.ZipFile(config.RAW_DIR / "submissions.zip") as submissions_zip,
    ):
        for i, company in enumerate(companies, 1):
            try:
                if not VALID_TICKER.fullmatch(company.ticker):
                    raise ValueError("invalid ticker")
                record = build_ticker(
                    company,
                    read_member(facts_zip, company.cik),
                    read_member(submissions_zip, company.cik),
                    _series(close, company.ticker),
                    _series(adj_close, company.ticker),
                    today,
                    splits_for(splits, company.ticker),
                )
                # Serializing here lets one unserializable value fail only its own ticker.
                serialized[company.ticker] = _dumps(record)
                records.append(record)
            except Exception as e:
                failed[company.ticker] = f"{type(e).__name__}: {e}"
            if i % PROGRESS_EVERY == 0:
                print(f"built {i}/{len(companies)}", file=sys.stderr)
    return records, failed, serialized


def _select(universe: list[Company], tickers_arg: str | None) -> list[Company] | None:
    """The companies to build, or None if --tickers names one that is not in the universe."""
    if not tickers_arg:
        return universe
    wanted = [t.strip().upper() for t in tickers_arg.split(",") if t.strip()]
    by_ticker = {c.ticker: c for c in universe}
    unknown = [t for t in wanted if t not in by_ticker]
    if unknown:
        print(f"error: not in universe: {', '.join(unknown)}", file=sys.stderr)
        return None
    return [by_ticker[t] for t in dict.fromkeys(wanted)]


def main(
    argv: list[str] | None = None,
    client: SecClient | None = None,
    fetch: FetchFn = yf_fetch,
    today: date | None = None,
) -> int:
    parser = argparse.ArgumentParser(prog="stock_engine.build")
    parser.add_argument("--tickers", help="comma-separated tickers to build (development)")
    args = parser.parse_args(argv)
    today = today or date.today()
    client = client or SecClient()

    universe = load_universe(client)
    companies = _select(universe, args.tickers)
    if companies is None:
        return 2

    ensure_bulk(client, config.RAW_DIR)
    result = update_prices([c.ticker for c in companies] + BENCHMARKS, config.CACHE_DIR, fetch)
    if result.failure_ratio > MAX_FAILURE_RATIO:
        print(
            f"error: {len(result.failed)} of {result.ok + len(result.failed)} price lookups failed "
            f"({result.failure_ratio:.0%} > {MAX_FAILURE_RATIO:.0%}); nothing written",
            file=sys.stderr,
        )
        return 1

    close, adj_close = load_prices(config.CACHE_DIR)
    splits = load_splits(config.CACHE_DIR)
    records, build_failed, serialized = _build_records(companies, close, adj_close, splits, today)
    built = len(companies)
    all_failed = built > 0 and len(build_failed) == built
    if all_failed or (built >= MIN_TICKERS_FOR_FAILURE_GATE and len(build_failed) > MAX_FAILURE_RATIO * built):
        print(f"error: {len(build_failed)} of {built} ticker builds failed; nothing written", file=sys.stderr)
        return 1
    benchmarks = {
        b: chart for b in BENCHMARKS if b in adj_close.columns and (chart := chart_series(adj_close[b], today))
    }
    meta = {
        "updated": today.isoformat(),
        "tickers": len(records),
        "price_failed": result.failed,
        "build_failed": build_failed,
        "oversize": [r["ticker"] for r in records if len(serialized[r["ticker"]]) > MAX_RECORD_BYTES],
    }
    write_site(config.SITE_DATA_DIR, records, search_index(universe), benchmarks, meta, serialized)
    print(f"wrote {len(records)} tickers, {len(build_failed)} build failures", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

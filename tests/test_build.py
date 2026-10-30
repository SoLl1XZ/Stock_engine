import json
import zipfile
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from stock_engine import build, config
from stock_engine.build import build_ticker, main
from stock_engine.fetch_prices import BENCHMARKS
from stock_engine.fetch_sec import COMPANYFACTS_URL, SUBMISSIONS_URL
from stock_engine.universe import Company
from tests.factories import companyfacts, fact

TODAY = date(2024, 11, 15)
REVENUE = "RevenueFromContractWithCustomerExcludingAssessedTax"
FACTS = companyfacts(
    {
        REVENUE: [
            fact("2023-10-01", "2023-12-30", 100, "2024-02-01"),
            fact("2023-12-31", "2024-03-30", 110, "2024-05-01"),
            fact("2024-03-31", "2024-06-29", 120, "2024-08-01"),
            fact("2023-10-01", "2024-09-28", 470, "2024-11-01"),
        ]
    }
)
SUBMISSIONS = {"sic": "3571", "sicDescription": "Electronic Computers", "fiscalYearEnd": "0930"}
ACME = Company("ACME", "Acme Corp", 1, "Nasdaq")


def make_prices(columns: list[str], bad: tuple[str, ...] = ()) -> pd.DataFrame:
    index = pd.bdate_range(end=TODAY, periods=2520)
    values = 100 + np.arange(len(index)) * 0.0123457
    frame = pd.DataFrame({c: values for c in columns}, index=index)
    frame[list(bad)] = np.nan
    return frame


def make_fetch(bad: tuple[str, ...] = ()):
    def fetch(tickers: list[str], start: date | None) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
        frame = make_prices(tickers, bad)
        return frame, frame.copy(), pd.DataFrame(0.0, index=frame.index, columns=tickers)

    return fetch


class FakeClient:
    """Serves a small universe and tiny bulk zips; no network."""

    def __init__(self, tickers: list[str], broken: tuple[str, ...] = ()) -> None:
        self.tickers = tickers
        self.broken = broken

    def get_json(self, url: str) -> dict:
        rows = [[i + 1, f"{t} Corp", t, "Nasdaq"] for i, t in enumerate(self.tickers)]
        return {"fields": ["cik", "name", "ticker", "exchange"], "data": rows}

    def download(self, url: str, dest: Path) -> Path:
        with zipfile.ZipFile(dest, "w") as z:
            for i, t in enumerate(self.tickers):
                if url == COMPANYFACTS_URL:
                    content = {"facts": "garbage"} if t in self.broken else FACTS
                else:
                    content = SUBMISSIONS
                z.writestr(f"CIK{i + 1:010d}.json", json.dumps(content))
        return dest


@pytest.fixture(autouse=True)
def tmp_dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(config, "SITE_DATA_DIR", tmp_path / "site" / "data")
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
    return tmp_path / "site" / "data"


def normal_record() -> dict:
    prices = make_prices(["ACME"])["ACME"]
    return build_ticker(ACME, FACTS, SUBMISSIONS, prices, prices, TODAY)


def test_build_ticker_normal() -> None:
    record = normal_record()
    assert set(record) == {
        "ticker", "name", "cik", "exchange", "sic", "sic_description", "fiscal_year_end",
        "sector_etf", "updated", "price", "chart", "statements", "cagr",
    }  # fmt: skip
    assert record["statements"]["ttm"]["revenue"] == 470
    assert record["sector_etf"] == "XLK"
    assert record["updated"] == "2024-11-15"


def test_build_ticker_passes_splits() -> None:
    eps_row = fact("2023-10-01", "2024-09-28", 8.0, "2024-11-01")
    eps = companyfacts({"EarningsPerShareDiluted": [eps_row]}, unit="USD/shares")
    facts = {"facts": {"us-gaap": {**FACTS["facts"]["us-gaap"], **eps["facts"]["us-gaap"]}}}
    prices = make_prices(["ACME"])["ACME"]
    plain = build_ticker(ACME, facts, SUBMISSIONS, prices, prices, TODAY)
    split = build_ticker(ACME, facts, SUBMISSIONS, prices, prices, TODAY, splits=[(date(2024, 12, 1), 4.0)])
    assert plain["statements"]["annual"]["eps_diluted"] == [8.0]
    assert split["statements"]["annual"]["eps_diluted"] == [2.0]


def test_build_ticker_without_facts() -> None:
    prices = make_prices(["ACME"])["ACME"]
    record = build_ticker(ACME, None, SUBMISSIONS, prices, prices, TODAY)
    assert record["statements"] is None
    assert record["cagr"] is None
    assert record["price"] is not None


def test_build_ticker_without_fiscal_year_end_keeps_price() -> None:
    prices = make_prices(["ACME"])["ACME"]
    record = build_ticker(ACME, FACTS, {"sic": "3571"}, prices, prices, TODAY)
    assert record["statements"] is None
    assert record["price"] is not None


def test_record_under_80kb() -> None:
    assert len(json.dumps(normal_record(), separators=(",", ":"))) < 80_000


def test_main_writes_site(tmp_dirs: Path) -> None:
    client = FakeClient(["ACME", "BETA"])
    assert main(["--tickers", "ACME"], client=client, fetch=make_fetch(), today=TODAY) == 0
    assert (tmp_dirs / "t" / "ACME.json").exists()
    assert not (tmp_dirs / "t" / "BETA.json").exists()
    assert len(json.loads((tmp_dirs / "search.json").read_text())) == 2  # whole universe
    assert set(json.loads((tmp_dirs / "benchmarks.json").read_text())) == set(BENCHMARKS)
    meta = json.loads((tmp_dirs / "meta.json").read_text())
    assert meta["tickers"] == 1 and meta["build_failed"] == {} and meta["oversize"] == []


def test_main_rejects_unknown_ticker(tmp_dirs: Path, capsys: pytest.CaptureFixture[str]) -> None:
    client = FakeClient(["ACME"])
    assert main(["--tickers", "NOPE"], client=client, fetch=make_fetch(), today=TODAY) == 2
    assert "NOPE" in capsys.readouterr().err
    assert not tmp_dirs.exists()


def test_main_aborts_on_price_failures(tmp_dirs: Path) -> None:
    tickers = [f"T{i}" for i in range(10)]
    # Benchmarks are fetched too, so 5 of 22 lookups failing is what crosses the 20 % gate.
    fetch = make_fetch(bad=tuple(tickers[:5]))
    assert main([], client=FakeClient(tickers), fetch=fetch, today=TODAY) == 1
    assert not tmp_dirs.exists()


def test_one_ticker_error_does_not_stop_build(tmp_dirs: Path) -> None:
    client = FakeClient(["ACME", "BAD"], broken=("BAD",))
    assert main([], client=client, fetch=make_fetch(), today=TODAY) == 0
    assert (tmp_dirs / "t" / "ACME.json").exists()
    assert not (tmp_dirs / "t" / "BAD.json").exists()
    meta = json.loads((tmp_dirs / "meta.json").read_text())
    assert list(meta["build_failed"]) == ["BAD"]
    assert meta["build_failed"]["BAD"].startswith("AttributeError")


def test_failed_ticker_keeps_existing_file(tmp_dirs: Path) -> None:
    (tmp_dirs / "t").mkdir(parents=True)
    (tmp_dirs / "t" / "BAD.json").write_text("old")
    client = FakeClient(["ACME", "BAD"], broken=("BAD",))
    main([], client=client, fetch=make_fetch(), today=TODAY)
    assert (tmp_dirs / "t" / "BAD.json").read_text() == "old"


def test_nan_becomes_null(tmp_dirs: Path) -> None:
    record = normal_record()
    record["price"]["change_pct"] = float("nan")
    build.write_site(tmp_dirs, [record], [], {}, {})
    assert json.loads((tmp_dirs / "t" / "ACME.json").read_text())["price"]["change_pct"] is None


def test_unserializable_record_fails_only_its_ticker(tmp_dirs: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    real = build.build_ticker

    def flaky(company, *args, **kwargs):
        return {"ticker": company.ticker, "bad": {1}} if company.ticker == "BAD" else real(company, *args, **kwargs)

    monkeypatch.setattr(build, "build_ticker", flaky)
    assert main([], client=FakeClient(["ACME", "BAD"]), fetch=make_fetch(), today=TODAY) == 0
    assert (tmp_dirs / "t" / "ACME.json").exists()
    assert not (tmp_dirs / "t" / "BAD.json").exists()
    meta = json.loads((tmp_dirs / "meta.json").read_text())
    assert meta["build_failed"]["BAD"].startswith("TypeError")


def test_invalid_ticker_is_never_written(tmp_dirs: Path) -> None:
    assert main([], client=FakeClient(["ACME", "../X"]), fetch=make_fetch(), today=TODAY) == 0
    meta = json.loads((tmp_dirs / "meta.json").read_text())
    assert meta["build_failed"] == {"../X": "ValueError: invalid ticker"}
    assert sorted(p.name for p in tmp_dirs.rglob("*.json")) == ["ACME.json", "benchmarks.json", "meta.json", "search.json"]
    assert not (tmp_dirs / "X.json").exists()


def recording_fetch(requested: list[str], bad: tuple[str, ...] = ()):
    inner = make_fetch(bad)

    def fetch(tickers: list[str], start: date | None) -> tuple[pd.DataFrame, ...]:
        requested.extend(tickers)
        return inner(tickers, start)

    return fetch


def test_gate_counts_only_selected_tickers_and_benchmarks(tmp_dirs: Path) -> None:
    tickers = [f"T{i}" for i in range(10)]
    requested: list[str] = []
    # T5 would fail, but it is not selected, so it is neither fetched nor counted.
    fetch = recording_fetch(requested, bad=("T5",))
    assert main(["--tickers", "T0,T1"], client=FakeClient(tickers), fetch=fetch, today=TODAY) == 0
    assert sorted(requested) == sorted(["T0", "T1", *BENCHMARKS])


def test_gate_fails_on_selected_tickers_plus_benchmarks(tmp_dirs: Path) -> None:
    tickers = [f"T{i}" for i in range(10)]
    # 3 of 14 lookups fail (21 %) even though only 3 of 22 universe+benchmark names would.
    fetch = recording_fetch([], bad=("T0", "T1", "SPY"))
    assert main(["--tickers", "T0,T1"], client=FakeClient(tickers), fetch=fetch, today=TODAY) == 1
    assert not tmp_dirs.exists()


def _facts_with_shares() -> dict:
    shares = {"EntityCommonStockSharesOutstanding": {"units": {"shares": [fact(None, "2024-10-20", 1000, "2024-11-01")]}}}
    return {"facts": {**FACTS["facts"], "dei": shares}}


def _market_cap(company: Company, submissions: dict, close: pd.Series | None = None) -> float | None:
    close = make_prices([company.ticker])[company.ticker] if close is None else close
    return build_ticker(company, _facts_with_shares(), submissions, close, close, TODAY)["price"]["market_cap"]


def test_market_cap_only_for_primary_listing() -> None:
    # SEC lists the primary listing first; JPM's CIK also covers the ETN AMJB.
    submissions = {**SUBMISSIONS, "tickers": ["JPM", "AMJB"]}
    assert _market_cap(Company("JPM", "JPMorgan", 1, "NYSE"), submissions) is not None
    secondary = build_ticker(
        Company("AMJB", "JPMorgan", 1, "NYSE"), _facts_with_shares(), submissions,
        make_prices(["AMJB"])["AMJB"], None, TODAY,
    )  # fmt: skip
    assert secondary["price"]["market_cap"] is None
    assert secondary["price"]["last"] is not None and secondary["price"]["date"] == "2024-11-15"


def test_market_cap_needs_submission_tickers() -> None:
    assert _market_cap(ACME, SUBMISSIONS) is None
    assert _market_cap(ACME, {**SUBMISSIONS, "tickers": []}) is None


def test_market_cap_none_for_stale_filer() -> None:
    # Latest quarter ends 2024-09-28; a price more than 200 days later must not pair with that share count.
    submissions = {**SUBMISSIONS, "tickers": ["ACME"]}
    stale = pd.Series([100.0, 101.0], index=pd.to_datetime(["2025-04-16", "2025-04-17"]))
    fresh = pd.Series([100.0, 101.0], index=pd.to_datetime(["2025-04-15", "2025-04-16"]))
    assert _market_cap(ACME, submissions, stale) is None  # 200 days + 1
    assert _market_cap(ACME, submissions, fresh) == 101_000  # exactly 200 days


def test_market_cap_none_without_quarters() -> None:
    annual_only = companyfacts({"NetIncomeLoss": [fact("2023-10-01", "2024-09-28", 60, "2024-11-01")]})
    close = make_prices(["ACME"])["ACME"]
    record = build_ticker(ACME, annual_only, {**SUBMISSIONS, "tickers": ["ACME"]}, close, close, TODAY)
    assert record["statements"]["latest_quarter_end"] is None
    assert record["price"]["market_cap"] is None



def test_main_aborts_on_systematic_build_failures(tmp_dirs: Path, capsys: pytest.CaptureFixture[str]) -> None:
    tickers = [f"T{i}" for i in range(60)]
    # 13 of 60 (22 %) is over the 20 % gate.
    client = FakeClient(tickers, broken=tuple(tickers[:13]))
    assert main([], client=client, fetch=make_fetch(), today=TODAY) == 1
    assert "build" in capsys.readouterr().err
    assert not tmp_dirs.exists()


def test_main_tolerates_build_failures_at_the_limit(tmp_dirs: Path) -> None:
    tickers = [f"T{i}" for i in range(60)]
    client = FakeClient(tickers, broken=tuple(tickers[:12]))  # exactly 20 %
    assert main([], client=client, fetch=make_fetch(), today=TODAY) == 0
    assert (tmp_dirs / "meta.json").exists()


def test_main_aborts_when_every_ticker_fails(tmp_dirs: Path) -> None:
    client = FakeClient(["A", "B"], broken=("A", "B"))
    assert main([], client=client, fetch=make_fetch(), today=TODAY) == 1
    assert not tmp_dirs.exists()

from datetime import date

import pandas as pd

DAILY_WINDOW_DAYS = 730


def downsample(s: pd.Series, today: date) -> pd.Series:
    s = s.dropna()
    if s.empty:
        return s
    cutoff = pd.Timestamp(today) - pd.Timedelta(days=DAILY_WINDOW_DAYS)
    recent = s[s.index > cutoff]
    old = s[s.index <= cutoff]
    # Resample labels weeks by their Friday, but we keep the real last trading date inside each week.
    last_dates = old.index.to_series().resample("W-FRI").last().dropna()
    return pd.concat([old.loc[last_dates.values], recent])


def price_summary(close: pd.Series, shares_outstanding: float | None) -> dict | None:
    close = close.dropna()
    if close.empty:
        return None
    last = float(close.iloc[-1])
    # shortcut: market cap uses this class's share count only, multi-class companies (GOOG/GOOGL) are understated
    return {
        "last": last,
        "date": close.index[-1].date().isoformat(),
        "change_pct": last / float(close.iloc[-2]) - 1 if len(close) > 1 else None,
        "market_cap": last * shares_outstanding if shares_outstanding is not None else None,
    }


def chart_series(adj_close: pd.Series, today: date) -> dict | None:
    series = downsample(adj_close, today)
    if series.empty:
        return None
    return {
        "dates": [d.date().isoformat() for d in series.index],
        "adj_close": [float(f"{v:.4g}") for v in series],
    }

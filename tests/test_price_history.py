from datetime import date

import pandas as pd
import pytest

from stock_engine.metrics.price_history import chart_series, downsample, price_summary

TODAY = date(2026, 10, 22)


def _three_years() -> pd.Series:
    index = pd.bdate_range(end=pd.Timestamp(TODAY), periods=780)
    return pd.Series(range(len(index)), index=index, dtype=float)


def test_downsample_daily_recent_weekly_old():
    result = downsample(_three_years(), TODAY)
    cutoff = pd.Timestamp(TODAY) - pd.Timedelta(days=730)
    recent = result[result.index > cutoff]
    old = result[result.index <= cutoff]
    assert len(recent) == (_three_years().index > cutoff).sum()
    assert len(old) > 0
    assert old.index.to_series().dt.to_period("W-SUN").is_unique


def test_downsample_keeps_real_trading_date_and_drops_nan():
    # The first week ends on a NaN Friday, so its kept point is Thursday, not the Friday resample label.
    index = pd.to_datetime(["2020-01-01", "2020-01-02", "2020-01-03", "2020-01-08"])
    s = pd.Series([1.0, 2.0, float("nan"), 4.0], index=index)
    result = downsample(s, TODAY)
    assert list(result.index) == list(pd.to_datetime(["2020-01-02", "2020-01-08"]))
    assert list(result) == [2.0, 4.0]


def test_price_summary():
    close = pd.Series([100.0, 105.0], index=pd.to_datetime(["2026-10-21", "2026-10-22"]))
    summary = price_summary(close, 1_000)
    assert summary["last"] == 105
    assert summary["date"] == "2026-10-22"
    assert summary["change_pct"] == pytest.approx(0.05)
    assert summary["market_cap"] == 105_000
    assert price_summary(pd.Series(dtype=float), 1_000) is None


def test_price_summary_missing_shares_and_single_point():
    close = pd.Series([100.0, float("nan"), 105.0], index=pd.to_datetime(["2026-10-20", "2026-10-21", "2026-10-22"]))
    summary = price_summary(close, None)
    assert summary["market_cap"] is None
    assert summary["change_pct"] == pytest.approx(0.05)
    single = price_summary(close.iloc[:1], 10)
    assert single["change_pct"] is None


def test_chart_series_rounds_and_formats_dates():
    s = pd.Series([123.456789, 0.0123456], index=pd.to_datetime(["2026-10-21", "2026-10-22"]))
    assert chart_series(s, TODAY) == {"dates": ["2026-10-21", "2026-10-22"], "adj_close": [123.5, 0.01235]}
    assert chart_series(pd.Series(dtype=float), TODAY) is None

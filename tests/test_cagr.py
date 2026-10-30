import pandas as pd
import pytest

from stock_engine.metrics.cagr import cagr, cagr_table, total_return_cagr


def test_cagr_basic():
    assert cagr(100, 121, 2) == pytest.approx(0.10)


def test_cagr_not_meaningful():
    assert cagr(-5, 10, 3) == "n/m"
    assert cagr(10, 0, 3) == "n/m"


def test_cagr_missing():
    assert cagr(None, 10, 3) is None


def test_cagr_table_horizons():
    annual = {"revenue": [float(100 + 10 * i) for i in range(11)]}
    table = cagr_table(annual)
    assert table["revenue"]["10"] == pytest.approx((200 / 100) ** (1 / 10) - 1)
    assert table["revenue"]["1"] == pytest.approx(200 / 190 - 1)

    short = cagr_table({"revenue": [100.0, 110.0, 120.0, 130.0]})
    assert short["revenue"]["3"] == pytest.approx((130 / 100) ** (1 / 3) - 1)
    assert short["revenue"]["5"] is None
    assert short["revenue"]["10"] is None


def test_book_value_per_share():
    annual = {"stockholders_equity": [1000.0, 1100.0, 1210.0], "shares_diluted": [10.0, 10.0, 10.0]}
    table = cagr_table(annual)
    assert table["book_value_per_share"]["1"] == pytest.approx(0.10)
    assert table["book_value_per_share"]["3"] is None


def test_total_return_cagr():
    adj_close = pd.Series([100.0, 121.0], index=pd.to_datetime(["2022-06-15", "2024-06-15"]))
    assert total_return_cagr(adj_close, 2) == pytest.approx(0.10)
    assert total_return_cagr(adj_close, 5) is None
    assert total_return_cagr(adj_close, 0) is None


def test_total_return_cagr_ignores_nan_and_uses_last_price_on_or_before_start():
    index = pd.to_datetime(["2022-06-10", "2022-06-18", "2024-06-15", "2024-06-17"])
    adj_close = pd.Series([100.0, float("nan"), 110.0, 121.0], index=index)
    # Last date 2024-06-17 -> start 2022-06-17 -> the last non-NaN point on or before is 2022-06-10.
    assert total_return_cagr(adj_close, 2) == pytest.approx((121 / 100) ** 0.5 - 1)


def test_cagr_table_total_return_row_only_with_adj_close():
    adj_close = pd.Series([100.0, 121.0], index=pd.to_datetime(["2022-06-15", "2024-06-15"]))
    assert "total_return" not in cagr_table({})
    row = cagr_table({}, adj_close)["total_return"]
    assert row["1"] == pytest.approx(0.21)
    assert row["3"] is None
    assert row["10"] is None


def test_cagr_table_gap_year_gives_none():
    # 2022 is missing, so one position back is two years back.
    annual = {"end": ["2019-12-31", "2020-12-31", "2021-12-31", "2023-12-31"], "revenue": [100.0, 110.0, 121.0, 146.41]}
    assert cagr_table(annual)["revenue"]["1"] is None
    assert cagr_table(annual)["revenue"]["3"] is None


def test_cagr_table_accepts_52_53_week_years():
    annual = {"end": ["2023-09-30", "2024-09-28"], "revenue": [100.0, 110.0]}
    assert cagr_table(annual)["revenue"]["1"] == pytest.approx(0.10)

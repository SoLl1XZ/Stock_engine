import pytest

from stock_engine.sectors import sector_etf


@pytest.mark.parametrize(
    ("sic", "etf"),
    [(3571, "XLK"), (2834, "XLV"), (6022, "XLF"), (6798, "XLRE"), (1311, "XLE"), (9999, None), (None, None)],
)
def test_sector_etf(sic, etf):
    assert sector_etf(sic) == etf


def test_sector_etf_first_match_wins():
    # 2836 is in both XLV (2830-2836) and XLB (2800-2899); 3600 is XLK, not XLI.
    assert sector_etf(2836) == "XLV"
    assert sector_etf(1450) == "XLB"
    assert sector_etf(3711) == "XLY"

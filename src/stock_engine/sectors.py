# shortcut: coarse SIC ranges, upgrade to GICS if a free mapping turns up
# Order matters: the first matching ETF wins (e.g. 2834 is XLV before it can be XLB).
SECTOR_RANGES: tuple[tuple[str, tuple[tuple[int, int], ...]], ...] = (
    ("XLE", ((1300, 1399), (2900, 2999))),
    ("XLV", ((2830, 2836), (3841, 3851), (8000, 8099))),
    ("XLK", ((3570, 3579), (3600, 3699), (7370, 7379))),
    ("XLRE", ((6500, 6553), (6798, 6798))),
    ("XLB", ((1000, 1499), (2600, 2699), (2800, 2899), (3300, 3399))),
    ("XLY", ((3710, 3716), (5200, 5999), (7000, 7099))),
    ("XLI", ((1500, 1799), (3400, 3569), (3580, 3599), (3720, 3799), (4000, 4799), (5000, 5199))),
    ("XLC", ((4800, 4899), (7800, 7999))),
    ("XLU", ((4900, 4999),)),
    ("XLF", ((6000, 6799),)),
    ("XLP", ((100, 999), (2000, 2199))),
)


def sector_etf(sic: int | None) -> str | None:
    if sic is None:
        return None
    for etf, ranges in SECTOR_RANGES:
        if any(low <= sic <= high for low, high in ranges):
            return etf
    return None

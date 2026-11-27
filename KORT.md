# KORT – stock_engine

> Genereret af `build_index.py`. Ret ikke i hånden.

Op: [[INDEKS]] · Noter: [[Projects/stock_engine/CLAUDE|CLAUDE]] · [[Projects/stock_engine/NOTES|NOTES]]

## Kodefiler (31)

- `site/app.js` – The page: search box, hash routing (#/AAPL) and the sections of the company page.
- `site/index.html` – Stock Engine
- `site/lib.js` – Pure helpers without the DOM: search ranking, routing, number formatting and chart
- `spike/prices_scale.py` – M0 spike: how well does yfinance hold up on all NYSE+Nasdaq tickers? Throwaway code.
- `spike/retry_sample.py` – Spike: re-download a random sample of tickers that failed in the bulk run, one at a time.
- `spike/sec_bulk.py` – M0 spike: download SEC bulk zips, measure size/time and single-file read. Throwaway code.
- `src/stock_engine/__init__.py` – (ingen beskrivelse)
- `src/stock_engine/build.py` – (ingen beskrivelse)
- `src/stock_engine/config.py` – (ingen beskrivelse)
- `src/stock_engine/fetch_prices.py` – (ingen beskrivelse)
- `src/stock_engine/fetch_sec.py` – (ingen beskrivelse)
- `src/stock_engine/metrics/__init__.py` – (ingen beskrivelse)
- `src/stock_engine/metrics/cagr.py` – (ingen beskrivelse)
- `src/stock_engine/metrics/financials.py` – (ingen beskrivelse)
- `src/stock_engine/metrics/price_history.py` – (ingen beskrivelse)
- `src/stock_engine/sec_client.py` – (ingen beskrivelse)
- `src/stock_engine/sectors.py` – (ingen beskrivelse)
- `src/stock_engine/universe.py` – (ingen beskrivelse)
- `tests/factories.py` – (ingen beskrivelse)
- `tests/js/lib.test.js` – Tests for site/lib.js. Run with: node --test tests/js/*.test.js
- `tests/test_build.py` – (ingen beskrivelse)
- `tests/test_cagr.py` – (ingen beskrivelse)
- `tests/test_fetch_prices.py` – (ingen beskrivelse)
- `tests/test_fetch_sec.py` – (ingen beskrivelse)
- `tests/test_financials_facts.py` – (ingen beskrivelse)
- `tests/test_financials_statements.py` – (ingen beskrivelse)
- `tests/test_price_history.py` – (ingen beskrivelse)
- `tests/test_sec_client.py` – (ingen beskrivelse)
- `tests/test_sectors.py` – (ingen beskrivelse)
- `tests/test_smoke.py` – (ingen beskrivelse)
- `tests/test_universe.py` – (ingen beskrivelse)

# CLAUDE.md – Stock Engine

## Hvad projektet er

En statisk hjemmeside, hvor man søger på navn eller ticker for en amerikansk aktie og får en side med kalender,
regnskabshistorik, nøgletal, CAGR, værdiansættelse, kvalitet, ejerskab, peers, filings og en risikoscore fra 0 til 100.
Siden bygges af en Python-pipeline fra SEC EDGAR, yfinance og Finnhub og hostes som ren statisk side på GitHub Pages.

## Kør

```bash
python3.15 -m venv .venv.nosync && ln -s .venv.nosync .venv   # .nosync: iCloud skal ikke synkronisere venv
.venv/bin/pip install -r requirements.txt     # pakker + projektet selv (-e .)
cp .env.example .env                          # FINNHUB_API_KEY bruges først fra M4
```

Udfyld `SEC_CONTACT_EMAIL` i `.env` (SEC kræver en rigtig kontaktadresse); i GitHub som secret `SEC_CONTACT_EMAIL`.

## Test

```bash
.venv/bin/python -m pytest -q
node --test tests/js/*.test.js
```

Tests må ikke bruge netværk. Hentefunktioner tager en `transport` eller en `fetch`-funktion, som tests erstatter.

## Mappestruktur

```
stock_engine/
  src/stock_engine/
    config.py, sec_client.py, sectors.py   # indstillinger, SEC-klient, sektorer
    universe.py        # SEC-tickerliste -> univers + search.json
    fetch_sec.py       # companyfacts.zip, submissions.zip (Form 4: M4+)
    fetch_prices.py    # yfinance i batches, inkrementelt mod parquet-cache
    fetch_finnhub.py   # (M4+) kalender + roterende anbefalinger/surprises
    metrics/
      financials.py    # ensretning af XBRL-poster, Q4 = FY − Q1..Q3, TTM
      cagr.py
      price_history.py
      valuation.py     # (M4+) multipler, percentil mod egen historik, reverse DCF
      quality.py       # (M4+) ROIC, Piotroski F, Altman Z, Beneish M
      calendar.py      # (M4+) kommende begivenheder + beregnede frister
      ownership.py     # (M4+) insiderhandler, aktieantal, tilbagekøb
      peers.py         # (M4+) samme SIC-kode, nærmeste markedsværdi
      risk.py          # (M4+) faktorer -> percentiler -> grupper -> 0..100
    build.py           # skriver site/data/
  site/
    index.html, app.js, lib.js, style.css   # Chart.js fra CDN
    data/                           # genereres, committes aldrig
  tests/               # pytest + node --test
  .github/workflows/build.yml       # manuel build + deploy (daily.yml kommer i M8)
```

`data/`, `site/data/` og `.env` står i `.gitignore` og committes aldrig.

## Udgiv

- Workflow `Build and deploy` (`.github/workflows/build.yml`) startes manuelt (`workflow_dispatch`) og skal køre på `main`, fordi miljøet `github-pages` kun tillader deploy fra standardbranchen.
- Kræver secret `SEC_CONTACT_EMAIL` og Pages-kilde "GitHub Actions" under Settings → Pages.
- Data committes aldrig; det udgives kun som Pages-artifact. Deploy sker kun, hvis build-jobbet lykkedes.
- Lokalt (lille udvalg, uden fuldt univers):

```bash
.venv/bin/python -m stock_engine.build --tickers AAPL,MSFT
python3 -m http.server 8125 --directory site     # åbn http://localhost:8125
```

## Links

- Spec: `docs/superpowers/specs/2026-10-22-stock-engine-design.md`
- Plan: `docs/superpowers/plans/2026-10-22-stock-engine-m0-m3.md`

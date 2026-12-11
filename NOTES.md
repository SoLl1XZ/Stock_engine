# NOTES – stock_engine

## Status (2026-12-11)

**Hvor vi er:**
- Plan M0–M3: alle 14 tasks lavet og udgivet (se planens blok "Afstemt mod koden").
- Siden er live: https://soll1xz.github.io/Stock_engine/. "Build and deploy" startes manuelt; kørt 9-12 med cache-rettelsen (6384 tickers, 0 build- og kursfejl).
- Online-test 9-12 (før den kørsel) bestået: AAPL, MSFT, JPM, BRK-B, RIVN, søgning, `#/ZZZZ`, 375 px.
- Python 3.15.2. Tests: 121 Python + 19 JS (8-12), og grønne i Actions 9-12.
- `main` er pushet til og med `1dca48d`.

**Åbent:**
- `licens-tjek` 9-12: Yahoo-kurser må ikke hentes automatisk og vises offentligt (vilkår §2(d), §2(h)). Erik lod siden stå; risikoen er hans.
- Ikke testet online: mørkt tema, tastatur i søgningen, 320/768/1024 px.
- `spike/` + `spike.yml` kan slettes (audit 27-11; kræver Eriks ok).
- Den gamle 3.11-venv `~/.stock_engine-venv-311.bak` kan slettes.
- Tjek ca. 15-12: `find .venv.nosync -flags +dataless | wc -l` skal give 0.

**Næste skridt:**
- Beslut, hvad der skal ske med Yahoo-kurserne (fjern, link, widget eller lad stå).
- Derefter ny plan for M4–M5 (kalender, værdiansættelse, kvalitet); værdiansættelsen afhænger af kursvalget.

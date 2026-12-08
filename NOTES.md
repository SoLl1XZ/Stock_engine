# NOTES – stock_engine

## Status (2026-12-08)

**Hvor vi er:**
- Python 3.15.2 (numpy 2.5.5, pyarrow 26.0.1). Tests: 121 Python + 19 JS bestået (2026-12-08).
- `feat/m0-m3` er flettet ind i `main` og pushet.
- Siden er udgivet: https://soll1xz.github.io/Stock_engine/ (Pages slået til; "Build and deploy" startes manuelt).
- Stock Engine vises på portfolio-siden med skærmbillede.

**Åbent:**
- Yahoo-kurser vises nu offentligt, og `licens-tjek` er ikke kørt.
- Audit 2026-11-27: cachen i `.github/workflows/build.yml:46-49` publicerer gamle `site/data/t`-filer. `spike/` + `spike.yml` kan slettes.
- Kun forsiden og AAPL-siden er set online; søgning og andre tickers er ikke prøvet.
- STATUS siger task 1–8 af 14; ikke afstemt med koden.
- `.git` og venv kan blive fjernet fra disken af Optimize Mac Storage. Tjek ca. 2026-12-15: `find .venv.nosync -flags +dataless | wc -l` skal give 0.
- Den gamle 3.11-venv ligger i `~/.stock_engine-venv-311.bak` og kan slettes.

**Næste skridt:**
- Kør `licens-tjek` på Yahoo-data.
- Afstem plan-tasks mod koden, så STATUS passer.

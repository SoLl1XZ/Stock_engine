# NOTES – stock_engine

## Status (2026-12-09)

**Hvor vi er:**
- Plan M0–M3: alle 14 tasks lavet og udgivet (afstemt i planens blok "Afstemt mod koden"; ikke i STATUS endnu).
- `licens-tjek` 2026-12-09: Yahoo-kurser må ikke hentes automatisk og vises offentligt (vilkår §2(d), §2(h)). Erik valgte at lade siden stå; risikoen er hans.
- Cache-rettelse i `build.yml` (kun `data/cache`) er lavet lokalt, ikke committet eller kørt.
- Python 3.15.2 (numpy 2.5.5, pyarrow 26.0.1). Tests: 121 Python + 19 JS bestået (2026-12-08).
- `feat/m0-m3` er flettet ind i `main` og pushet.
- Siden er udgivet: https://soll1xz.github.io/Stock_engine/ (Pages slået til; "Build and deploy" startes manuelt).
- Stock Engine vises på portfolio-siden med skærmbillede.

**Åbent:**
- Yahoo-kurser vises offentligt mod `licens-tjek`s dom (se ovenfor).
- `spike/` + `spike.yml` kan slettes (audit 2026-11-27; kræver Eriks ok).
- Online-test 2026-12-09 bestået: AAPL, MSFT, JPM, BRK-B, RIVN, søgning ("brk.b", "apple"), `#/ZZZZ`, ingen vandret scroll ved 375 px. Ikke testet: mørkt tema, tastaturnavigation i søgningen, 320/768/1024 px.
- `../STATUS.md` siger stadig task 1–8 af 14; skal rettes til 14 af 14 (fil uden for projektet, kræver Eriks ok).
- `.git` og venv kan blive fjernet fra disken af Optimize Mac Storage. Tjek ca. 2026-12-15: `find .venv.nosync -flags +dataless | wc -l` skal give 0.
- Den gamle 3.11-venv ligger i `~/.stock_engine-venv-311.bak` og kan slettes.

**Næste skridt:**
- Test søgning og 3 andre tickers på den udgivne side.
- Commit og push cache-rettelsen, kør "Build and deploy".
- Beslut, hvad der skal ske med Yahoo-kurserne.

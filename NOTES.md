# NOTES – stock_engine

## Status (2026-11-27)

**Hvor vi er:**
- Branch `feat/m0-m3`. Tests: 121 Python + 19 JS bestået (2026-11-27).
- iCloud havde fjernet 9.931 filer i `.venv` og 163 i `.git` fra disken (Optimize Mac Storage), så pytest hang. Alt er hentet ned igen. `git fsck` er ok.
- `.venv` er flyttet til `.venv.nosync` med symlinket `.venv` → `.venv.nosync`, så iCloud springer den over. `.gitignore` dækker begge.

**Åbent:**
- Ikke bevist, at iCloud springer `.venv.nosync` over. Tjek ca. 2026-12-04: `find .venv.nosync -flags +dataless | wc -l` skal give 0.
- `.git` kan blive fjernet fra disken igen, så længe Optimize Mac Storage er slået til.
- STATUS siger task 1–8 af 14. Git-loggen har CI/deploy-commits, så flere kan være færdige. Ikke tjekket.
- Fund fra audit 2026-11-27 (ikke rettet): cachen i `.github/workflows/build.yml:46-49` publicerer gamle `site/data/t`-filer. Yahoo-kurser vises offentligt uden `licens-tjek`. `spike/` + `spike.yml` (219 linjer) kan slettes.

**Næste skridt:**
- Afstem plan-tasks mod koden, så STATUS passer.
- Opsætning i `CLAUDE.md`: brug `python3.15 -m venv .venv.nosync && ln -s .venv.nosync .venv`.

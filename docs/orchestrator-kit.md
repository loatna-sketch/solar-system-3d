# Orchestrator-Kit: den Standard in ein anderes Repo übernehmen

Quelle ist dieses Repo (`loatna-sketch/solar-system-3d`, öffentlich, Branch `main`). Das Kit ist eine Anleitung, keine Kopie: die Dateien werden aus diesem Repo übernommen und an das Zielprojekt angepasst, damit nichts doppelt gepflegt wird.

## Voraussetzungen im Zielrepo
- `docs/ROADMAP.md` mit Tabellenzeilen `| id | Text | Frage | Plan-Spalte |`; Plan-Spalte `auto`, `auto + card (Look|Handy)`, `**yes**` (erst Plan), `human`; erledigte Zeilen mit `done`.
- CI mit einem Check-Run namens `build` auf der Head-SHA des PR (anderer Name → in Skills und `orchestrator.md` anpassen) und ein lokaler Sammelbefehl wie `tools/automation/checks.sh` (grün = CI grün).
- GitHub nur per REST (`gh api`); Merge-Methode `merge`; Draft-PRs aus Kind-Sessions.
- Ein Agent `reviewer` (`.claude/agents/reviewer.md`, Modell Opus, nur lesend), ADR-Verzeichnis `docs/adr/`.

## 1. Unverändert übernehmen (projektunabhängig)
| Datei (aus diesem Repo) | Zweck |
|---|---|
| `tools/automation/limit_gate.py`, `test_limit_gate.py` | Limit-Gate (nur stdlib), Schwellen nur zusammen mit dem ADR ändern |
| `tools/automation/usage_log.py`, `test_usage_log.py` | Nutzungslog auf Branch `automation/usage-log` |
| `.claude/skills/orchestrate/SKILL.md` | Orchestrator-Skill |

Danach die Tests der Gate-Skripte in die `checks.sh` des Zielrepos aufnehmen (`python3 -m unittest discover tools/automation` o. ä.).

## 2. Übernehmen und anpassen
| Datei | Was ersetzen |
|---|---|
| `docs/orchestrator.md` | Repo-Pfad `R=repos/<owner>/<repo>`, Check-Run-Name, Screenshot-Ordner, Sprache der Berichte, Beispiel-Items |
| `.claude/skills/pipeline/SKILL.md` | `source_url` und `subscribe_pr_activity`-Repo (`<owner>/<repo>`), Pfad der Roadmap, Branchname-Muster `auto/<item>-<slug>` |
| `tools/automation/prompts/implement.md`, `plan.md` | Projektname im ersten Satz, Repo in den `gh api`-Aufrufen; projektfremde Regeln streichen (`src/sim`/Three.js, README-Controls-Tabelle, `spacecraft.test.ts`, Playwright-Flags) und durch die Regeln des Zielprojekts ersetzen; die Struktur (Schritte 1–8, Review-Gate, Look-Card, Log) bleibt |
| `.claude/agents/reviewer.md` | Fokuszeile (Domäne, Architektur, Tests des Zielprojekts), Pfade im `git diff` |
| `.claude/settings.json` | nur Modell-Zeilen (`opusplan`, `CLAUDE_CODE_SUBAGENT_MODEL`), keine Hooks übernehmen, die es im Zielrepo nicht gibt |
| `CLAUDE.md` | Abschnitte „Limit gate“, „Agent workflow“, „Orchestrator (standard …)“ aus diesem Repo übernehmen; Architektur- und Commands-Abschnitt gehören dem Zielprojekt |
| `docs/adr/0001-automation-limit-gate.md` | als ADR 0001 des Zielrepos übernehmen (Gate, Verkettung über den Merge, Auto-Merge, Orchestrator-Standard), Projektbezüge anpassen |

## 3. Zielprojekt-spezifisch neu schreiben
- Domänenregeln der Kinder (Tests, Budgets, Browser-/Gerätechecks) in `implement.md`.
- `ROADMAP.md`-Zeilen mit Plan-Spalte; mindestens eine Zeile, die ein akzeptiertes ADR benennt, bevor `implement` startet.
- Der Standing-Auftrag steht in `docs/orchestrator.md` und gilt ab dem Merge dort, ohne Wiederholung.

## 4. Prompt für die Session im Zielrepo
```text
Richte in diesem Repo den Orchestrator-Standard ein. Quelle (öffentlich): github.com/loatna-sketch/solar-system-3d, Branch main; Anleitung dort: docs/orchestrator-kit.md. Lies sie zuerst, hole dir die genannten Dateien per `gh api repos/loatna-sketch/solar-system-3d/contents/<pfad>?ref=main` (oder Clone in ein leeres Verzeichnis außerhalb dieses Repos), übernimm sie nach den Tabellen 1 und 2 und passe sie an dieses Projekt an. Nichts erfinden: was dir zur Anpassung fehlt (Check-Run-Name, Domänenregeln, Roadmap-Format), fragst du per Card. Dann: Branch `docs/orchestrator-standard`, lokaler Sammelcheck grün, PR, CI abwarten, mergen (Docs-PR, kein Review nötig). Danach Bericht an mich in höchstens vier Zeilen und Umstellung nach docs/orchestrator.md (Standing-Auftrag gilt ab dem Merge).
```

## 5. Abnahme
- `limit_gate.py` mit Beispielzahlen ergibt `run`/`wait`; `usage_log.py --phase start` schreibt auf `automation/usage-log`.
- Eine Test-Roadmap-Zeile durchläuft `/pipeline <item> implement --dry-run` ohne Fehler.
- Eine neue Session ohne expliziten Aufruf bezeichnet sich bei „weiter in der Roadmap“ als Orchestrator (CLAUDE.md-Abschnitt wirkt); eine Kind-Session nicht.

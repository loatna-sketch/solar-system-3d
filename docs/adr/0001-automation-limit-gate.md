# ADR 0001: Automatische Läufe und Limit-Gate

**Status:** accepted (übernommen aus loatna-sketch/soldiersAtWarRemastered, ADR 0020, Stand 2026-12-04)

## Kontext
Inkremente sollen teilautomatisch von Claude-Code-Cloud-Sessions umgesetzt werden. Sie teilen sich ein Abo, das pro 5-h-Fenster und pro Woche begrenzt ist, mit der interaktiven Arbeit (auch der anderer Projekte). Eine Session liest ihre Auslastung über `list_events` (Kind `rate_limit_event`, `unifiedWindows.five_hour` / `.seven_day`).

## Entscheidung
- **Jeder automatische Lauf geht zuerst durchs Gate und protokolliert seine Nutzung.** `tools/automation/limit_gate.py` (Python-Stdlib, Unit-Tests in CI) entscheidet `run` (mit Modell), `wait` (mit Zeitpunkt), `deterministic` oder `skip`. Die Schwellwerte sind identisch mit ADR 0020 im Quellprojekt (Sonnet/Opus bei 5 h < 75 % und Woche < Pace-Linie, Haiku nur für mechanische Aufgaben, ab 85 % Woche nur deterministische Schritte); eine Änderung betrifft Skript, Tests und dieses ADR gemeinsam.
- **Log:** eine JSON-Zeile pro Lauf (Start und Ende) in `usage-log.jsonl` auf dem Branch `automation/usage-log` (`tools/automation/usage_log.py`), nie in Feature-PRs.
- **Autonomie endet beim Draft-PR.** Inkremente mit **Plan: yes** liefern einen Plan, ein ADR und fertige Roadmap-Zeilen und halten zur Freigabe an. Danach gilt: Implementieren → `tools/automation/checks.sh` (Lint, Tests, Build; dieselbe Liste wie CI) → höchstens 3 Fix-Runden → ein Opus-Review (erneut gegated) → Draft-PR mit Nutzung im Body und formalem GitHub-Review.
- **Fragen** gehen als Question-Cards an den User; ein unbeaufsichtigter Lauf rät nicht.

## Abweichung vom Quellprojekt: Verkettung über den Merge
Im Quellprojekt werden Inkremente nie verkettet, weil nach jedem Play-Test neu priorisiert wird. Hier hat der User ausdrücklich einen Loop gewünscht (2026-12-08). Gelöst wird das so: Der Orchestrator abonniert den Draft-PR des Kinds (`subscribe_pr_activity`). **Erst wenn der User ihn mergt**, startet `/pipeline` für die nächste Roadmap-Zeile, die nicht erledigt ist. Der Merge ist damit der Play-Test- und Freigabe-Schritt, der Mensch bleibt im Loop. Geschlossen ohne Merge heißt Stopp.

**Nachtrag 2026-12-14: Auto-Merge.** Auf Wunsch des Users mergt der Orchestrator selbst, ohne auf den User zu warten. Bedingungen: CI auf dem Head grün, das eine Opus-Review gepostet und seine Befunde behandelt, keine offene Question-Card. Dann: PR aus dem Draft-Status holen, mergen, nächste Zeile starten. Der User unterbricht nur noch über Cards (Rückfragen, Plan-Freigabe bei **yes**-Zeilen, Netzfreigaben). Look-Screenshots bleiben im PR und werden im Bericht verlinkt; der User kann nachträglich ein Fix-Inkrement verlangen.

## Konsequenzen
- Unbeaufsichtigte Läufe warten unter Umständen Stunden auf das Gate; das ist gewollt und besser als ein stiller Modell-Downgrade.
- Gut automatisierbar ist, was sich mit Tests messen lässt: Bahnmechanik, Präzision, Datensätze. Was nach Auge oder Gefühl entschieden wird (Look, UX, Kameragefühl), bekommt `card` oder `human`.

**Nachtrag 2026-12-28: Orchestrator-Standard.** Die Regeln des Orchestrators (Gate, Kind-Start, Check-ins, Merge-Bedingungen inkl. Look-Cards, Kommunikation) stehen in `docs/orchestrator.md` und im Skill `orchestrate`; eine neue Orchestrator-Session arbeitet danach. Ein Merge bei offener Look-Card ist ausgeschlossen.

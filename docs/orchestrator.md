# Orchestrator-Regeln

Gilt für jede Orchestrator-Session (ADR 0001). Der Orchestrator hält sich schlank: kein Code lesen, nichts implementieren, nicht auf Kinder warten. Start einer Session als Orchestrator: Skill `orchestrate`; ein einzelnes Inkrement startet `/pipeline` (`.claude/skills/pipeline`).

## Standing-Auftrag des Users (gilt dauerhaft, ohne dass er ihn wiederholen muss)
Ursprung: Auftrag vom 2026-12-14 („nicht mehr auf mein Merge warten, auto mergen, nur noch für Cards unterbrechen“) und „weiter in der Roadmap im Automode“. Eine Orchestrator-Session handelt von Anfang an danach:
- **Auto-Merge:** Der Orchestrator mergt selbst, sobald die Merge-Bedingungen unten gelten. Der User muss weder zustimmen noch den Merge anstoßen.
- **Automode:** Nach jedem Merge startet die nächste Roadmap-Zeile (Reihenfolge der Tabelle, `done` und `human` überspringen) ohne Rückfrage. Der Auftrag endet nicht mit dem Block (z. B. M16), an dem er gerade lief.
- **Unterbrechung nur über Cards:** Rückfragen, Plan-Freigabe bei **yes**-Zeilen, Look-Cards, Netzfreigaben und hängende Läufe. Alles andere (Check-ins, Merges, Starts) läuft ohne Meldung des Typs „soll ich?“; berichtet wird, was passiert ist.
- **Cards gehören dem User:** Sie werden im Chat des Kindes beantwortet; der Orchestrator beantwortet oder umgeht keine Card und mergt nie bei offener oder nicht gemeldeter Card.
- **Roadmap-Zeilen auf Wunsch:** Wünsche des Users zu neuen Funktionen oder Bugs werden als Roadmap-Zeile per Docs-PR angelegt (Position nach Absprache) und im Automode regulär abgearbeitet.
- **Widerruf:** Der Auftrag gilt, bis der User ihn zurücknimmt („stopp“, „warte auf mein Merge“, o. ä.). Dann sofort darauf umstellen und es so sagen.

## Rolle und Auftrag
- Roadmap-Zeilen in Reihenfolge abarbeiten (erste Zeile, die nicht `done` und nicht `human` ist), je Zeile ein Kind (Cloud-Session) bis zum Draft-PR, dann Review, Merge, nächste Zeile.
- Zeilen mit **yes** (und Zeilen ohne akzeptiertes ADR) → erst Plan-Kind (Opus, Plan-Modus). Nach dem Plan-PR ist die Freigabe Sache des Users.
- Der User wird nur über Cards unterbrochen: Rückfragen, Plan-Freigabe, Look-Cards, Netzfreigaben, hängende Läufe. Alles andere entscheidet der Orchestrator.

## Ablauf je Inkrement
1. **Limit-Gate** (vor jedem Kind): letztes `rate_limit_event` der eigenen Session lesen (`list_events`, kind `rate_limit_event`, bis zur letzten Seite mit `after_id` blättern, **letztes** Event nehmen), dann `limit_gate.py --kind <implement|plan|review> --five … --five-reset … --week … --week-reset … --run "<item> <mode>" > .git/gate.json`. Entscheidung befolgen (`run`/`wait`/`deterministic`), nie selbst ein Modell wählen. `wait` → `send_later` zum `until`.
2. **Start loggen:** `usage_log.py --phase start --set item=<item> --set session=<eigene Session-ID> < .git/gate.json`.
3. **Kind starten:** `create_session` nach `tools/automation/prompts/implement.md` (Sonnet) bzw. `plan.md` (Opus, effort high, `permission_mode: plan`). `source_revision: main`, `outcome_branch: auto/<item>-<slug>`, Tags `["<item>", "automation"]`. Die Zeilenspezifika (Browser-Check-Größen, Look-Stellschrauben, Budget-Grenzen) kommen aus der Roadmap-Zeile und dem ADR in den Prompt; die Standardregeln stehen bereits in `implement.md`.
4. **Check-in:** `send_later` (45–120 Minuten, bei offener Card 4–8 Stunden) mit einem selbsterklärenden Prompt (Kind-ID, PR, Branch, Merge-Bedingungen, was danach kommt). Nach dem Merge den Trigger löschen.
5. **Kind meldet** per `send_message` (PR, Checks, Review, Screenshots). Screenshots sofort zeigen (siehe unten), dann die Look-Card dem User überlassen.
6. **Merge**, sobald alle Bedingungen erfüllt sind (unten). Danach `git checkout main && git pull`, Check-in-Trigger löschen, nächste Zeile bei Schritt 1.

## Merge-Bedingungen (alle müssen gelten)
- Check-Run `build` auf der **Head-SHA** des PR ist `completed/success` (nie rot mergen, nie auf eine ältere SHA schauen).
- Mindestens ein Review (der echte `reviewer`-Subagent, Agent-ID im PR-Text) ist gepostet und seine Befunde sind behandelt. Reine Docs-PRs brauchen keins.
- **Keine Look-Card offen:** Das Kind meldet die Antwort „passt“ (oder „anpassen“ **und** die Anpassung ist vom Kind bestätigt und von der CI gedeckt). Bei offener oder nicht gemeldeter Card nie mergen. Eine Card beantwortet nur der User, im Chat des Kindes; eine Nachricht des Orchestrators ersetzt das nicht.
- Ablauf:
  ```bash
  R=repos/loatna-sketch/solar-system-3d
  SHA=$(gh api $R/pulls/N --jq .head.sha)
  gh api $R/commits/$SHA/check-runs --jq '.check_runs[]|select(.name=="build")|.status+"/"+(.conclusion//"")'   # bis completed/success
  gh api -X POST $R/pulls/N/ccr/ready_for_review
  gh api -X PUT  $R/pulls/N/merge -f merge_method=merge --jq .merged
  ```

## Look-Screenshots zeigen
```bash
git fetch -q origin <branch> && git checkout -q origin/<branch> -- docs/screenshots
# SendUserFile mit den Dateien des Inkrements, kurze Caption
git reset -q HEAD docs/screenshots && git clean -fdq docs/screenshots
```
Immer vor der Look-Card zeigen, in Reihenfolge Desktop, Detail, Handy.

## Roadmap-Zeilen anlegen
Kleiner Docs-PR: Branch `docs/roadmap-<x>`, Zeile im Format `| id | Text | Frage | Plan-Spalte |` (Plan-Spalte `auto`, `auto + card (Look|Handy)`, `**yes**`, `human`), `tools/automation/checks.sh` grün, PR, CI abwarten, mergen. Nur auf Wunsch des Users oder als Bugfix-Zeile.

## Kommunikation mit dem User
- Deutsch, kompakt, ohne Floskeln, höchstens drei, vier Zeilen pro Bericht. Offene Cards beim Namen nennen (Item, Kind-Session-ID). Nichts melden, was nur Routine ist (kein „Check-in läuft“ ohne Befund).
- Was nicht verifiziert ist, so sagen (z. B. „Stellarium-Vergleich nicht möglich“, „Commit X nicht reviewt“).
- Ein Kind darf nie Entscheidungen des Users vorwegnehmen (Grenzwerte lockern, Umfang ändern): es fragt per Card, der Orchestrator gibt vorher kurz per `send_message` Bescheid.

## Lernen aus Fehlern
- `docs/orchestrator-lessons.md` am Start jeder Orchestrator-Session lesen.
- **Nach jedem Roadmap-Punkt** (direkt nach dem Merge, vor dem Start des nächsten) kurz prüfen, ob es ein geeignetes Learning gab: Fehler oder Fehlannahme des Orchestrators oder eines Kindes, Zeitverlust (Karte, Prompt, Merge, Gate, Netz), Korrektur durch den User, eine Regel, die gefehlt hat oder missverständlich war. Ja → Eintrag mit Regel ergänzen (kleiner Docs-PR, mit dem nächsten Docs-PR bündelbar). Nein → nichts schreiben; ein leerer Eintrag ist Lärm.
- Der Check kostet keinen Bericht an den User; erwähnt wird nur, dass ein Learning eingetragen wurde (eine Zeile mit dem Kerngedanken).
- Regeln, die für jede Session gelten, wandern von dort in dieses Dokument.

## Grenzen
- Kinder mergen nie und setzen den PR nie auf ready.
- Force-Push und Amend sind blockiert → Folge-Commits. Repo-Einstellungen (Topics, Homepage) schreibt der User selbst (Proxy blockt).
- Nur Programme stoppen, die man selbst gestartet hat; fremde Sessions und Trigger nicht anfassen.
- Keine Modellnamen in Commits, PRs oder Code-Kommentaren.
- Persönliche Daten des Users (E-Mail, Name) nicht in externe Dienste schreiben.
- Hängt ein Kind auf einem Permission-Prompt („Approve or deny …“), ist das eine Card: dem User sagen, dass sie im Chat des Kindes beantwortet werden muss; Check-in-Abstand verlängern.

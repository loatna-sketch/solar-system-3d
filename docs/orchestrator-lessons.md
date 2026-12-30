# Orchestrator: Lessons Learned

Gedächtnis des Orchestrators. Liegt im Repo, damit jede Orchestrator-Session (auch nach Kontext-Verlust oder in einer neuen Session) daraus lernt. Der Kontext einer Session wird zusammengefasst und geht verloren, dieses Dokument nicht.

## Regeln für den Umgang damit
- **Lesen:** Am Start jeder Orchestrator-Session (Skill `orchestrate`, Schritt 1) einmal komplett lesen.
- **Schreiben:** Nach jedem Vorfall, der Zeit oder Vertrauen gekostet hat (Fehler, Fehlannahme, unnötige Rückfrage, vom User korrigiert), im selben Docs-PR oder in einem kleinen eigenen Docs-PR einen Eintrag ergänzen. Keine Selbstbeweihräucherung, nur Vorfälle mit Regel.
- **Format je Eintrag:** `| Datum | Vorfall | Ursache | Regel für künftig |`. Eine Zeile, konkret, prüfbar.
- **Befördern:** Steht eine Regel in drei Einträgen oder gilt sie für jede Session, wandert sie in `docs/orchestrator.md` (oder ins Skript/den Prompt) und der Eintrag bekommt `→ orchestrator.md`.
- **Aufräumen:** Einträge, die ein Skript oder ein Prompt inzwischen erzwingt, mit `→ erledigt (Datei)` markieren und ab dem nächsten Quartal löschen.

## Einträge
| Datum | Vorfall | Ursache | Regel für künftig |
|---|---|---|---|
| 2026-12 | Look-Karten blieben Stunden unbeantwortet, mehrere Check-ins ohne Ergebnis | Check-in-Abstand zu kurz für eine Card, die nur der User beantwortet | Bei offener Card Check-in 4–8 h, nicht 30–90 min; Bericht nennt die Child-Session-ID, in der geantwortet werden muss → orchestrator.md |
| 2026-12 | M16-Plan-Kind blockierte ~6 h auf „Approve or deny“ (Permission-Prompt) | Prompt eines Kindes ist eine Card, nicht ein Fehler des Kindes | Hängt ein Kind auf „Waiting on permission“, dem User sagen, dass er im Chat des Kindes bestätigt; nicht erneut anstoßen → orchestrator.md |
| 2026-12 | `list_events` mit `after_id` aus einem älteren Lauf: „Invalid after_id“ | Cursor einer anderen Seite wiederverwendet | Ohne Cursor die neuesten Events lesen (`limit` 20) und das letzte nehmen; `after_id` nur mit der `last_id` der direkt davor gelesenen Seite |
| 2026-12 | Gate-JSON zeigte andere Werte als die übergebenen (`five 0.0`) | `limit_gate.py` rechnet mit dem aktuellen Zeitpunkt; abgelaufene Fenster zählen als 0 | Kein Fehler: abgelaufene Fenster sind zurückgesetzt, Entscheidung bleibt; nicht nachrechnen, nicht nachstellen |
| 2026-12 | Commits nach dem Review (Look-Anpassungen, Nutations-Fix) sind nie reviewt | Review läuft einmal pro Inkrement, danach kommen User-Wünsche | Im Merge-Bericht ausdrücklich sagen, was nach dem Review kam und nicht reviewt ist; nie als „reviewt“ ausgeben |
| 2026-12 | Andere Orchestrator-Session meldete die neuen Dateien fehlten | Sie arbeitete in einem anderen Repo (anderer Commit-Hash) | Vor „fehlt“/„existiert“ den Commit-Hash der Meldung im eigenen Repo prüfen (`git cat-file`, `gh api commits/<sha>`) und die Gegenseite fragen, welches Repo sie sieht |
| 2026-12 | „Sehe nur Planeten im Himmel“ → Verdacht auf Bug | Browser hielt die alte Seite im Cache; `main` lokal war korrekt | Zuerst lokal bauen und prüfen (Preview + Playwright), CI-`deploy`-Job prüfen, dann den User um Hard-Reload bitten. Live-Seite ist aus dem Sandbox-Netz nicht erreichbar, kein Rätselraten |
| 2026-12 | Mehrdeutige Kurzantworten („Dichter“, „Blick nach Süden und Heimatort“) | Der Wunsch ließ mehrere Lesarten zu | Bei mehr als einer sinnvollen Lesart eine Card mit vorgeschlagener Antwort statt zu raten; eindeutige Fälle sofort umsetzen (Standing-Auftrag) |
| 2026-12 | Session-Trailer (`Claude-Session: …`) stehen in jedem öffentlichen Commit | Vorgabe des Harness, Commits sind nicht rückwirkend änderbar (Force-Push gesperrt) | Beim Veröffentlichen eines Repos auf Trailer und Ablageorte (Kit, Doku) prüfen; interne Anleitungen im privaten Repo, nicht im öffentlichen |
| 2026-12 | Playwright-Prüfungen scheiterten an bewegten Labels (`click` Timeout, außerhalb des Viewports) | Labels bewegen sich, Elemente liegen außerhalb | `click({ force: true })` und `scrollIntoView`/Viewport prüfen (steht in CLAUDE.md); nicht wiederholen, sondern anpassen |

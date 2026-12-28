# solar-system-3d

Interaktive 3D-Simulation des Sonnensystems im Browser. Three.js, TypeScript, Vite, Vitest; deployt über GitHub Pages: https://loatna-sketch.github.io/solar-system-3d/

## Architecture
- `src/sim` – astronomy only (time, Kepler, rotation, clock): pure functions, **no Three.js**, fully unit-tested (Horizons fixtures).
- `src/data` – body data (`bodies.json`, JPL/IAU values) and types.
- `src/scale.ts`, `src/scaleTransition.ts` – mapping heliocentric ecliptic AU/km → scene units (compressed/real, ADR 0002).
- `src/scene` – Three.js objects, camera controller, picking, occlusion, post-processing. `src/ui` – DOM controls. `src/main.ts` – wiring and the frame loop.

## Commands
- All checks (same as CI): `tools/automation/checks.sh` (gate tests, lint, test, build; prints only failures)
- Dev: `npm run dev`; tests: `npm test`; preview build: `npx vite preview --port 4173`
- Browser check (cloud): Playwright chromium with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` against the preview; moving labels need `click({ force: true })`.
- Network in cloud sessions: Node fetch needs `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`. GitHub via `gh api` (REST; GraphQL is blocked), push with `git -c push.negotiate=true push`.

## Principles
- KISS, YAGNI; small increments, each deployable; CI stays green.
- Decisions go into `docs/adr/` as short ADRs. Roadmap: `docs/ROADMAP.md` (the README roadmap is the short public version).
- Definition of done: `checks.sh` green locally before pushing; README controls table updated when controls change.

## Agent workflow (token budget)
- One session per increment; read only the files you need.
- Before implementing a row marked **yes** in the ROADMAP (or any change with new architecture / >5 files), stop and tell the user to switch to plan mode first.
- No subagents for normal implementation.
- Models: planning with Opus (effort high); implementation with Sonnet (`opusplan` in `.claude/settings.json`); independent PR review with Opus (`reviewer` agent); mechanical tasks and searches with Haiku.
- Exactly one review per increment via the `reviewer` subagent (diff only, no build) after local checks pass. Post it as a formal GitHub review (event COMMENT): one inline comment per finding on the affected line, saying how it was handled, plus a summary.

## Limit gate (every automated run, ADR 0001)
- Start automated runs with `/pipeline <item> [plan|implement]` (`.claude/skills/pipeline`). Before an automated run starts an agent: read the session's latest `rate_limit_event` (`list_events`, kind `rate_limit_event`), then run `python3 tools/automation/limit_gate.py --kind <implement|plan|review|mechanical|maintenance> --five … --five-reset … --week … --week-reset … --run "<label>"`. Obey its decision; never pick the model yourself.
- Log every run (start and end): pipe the gate output into `python3 tools/automation/usage_log.py --phase start|end` (branch `automation/usage-log`); put the usage in the PR body.
- Autonomy ends at a draft PR; **yes** rows stop after the plan for approval. The orchestrator merges the PR itself once CI is green and the review is handled, then starts the next item (ADR 0001, auto-merge); the user is interrupted only via cards. Open questions go to the user as question cards with proposed answers.

## Orchestrator (standard, ohne expliziten Aufruf)
- **Default für jede Session in diesem Repo, die Roadmap-Arbeit bekommt** („weiter in der Roadmap“, „nächste Zeile“, „starte M…“, „Automode“, Status-/Merge-Fragen zu Roadmap-Items): Sie ist Orchestrator und arbeitet nach `docs/orchestrator.md` (Skill `orchestrate`, muss nicht aufgerufen werden): Gate → Kind → Check-in → Auto-Merge → nächste Zeile; nie mergen bei offener Look-Card. Der Standing-Auftrag des Users (Auto-Merge, Automode in Roadmap-Reihenfolge, Unterbrechung nur über Cards) gilt dort dauerhaft.
- **Ausnahme Kind:** Eine Session, deren Start-Prompt ein Item, einen Branch `auto/<item>-…` und eine „Orchestrator session“ nennt, ist Kind: sie implementiert nur dieses Item nach `tools/automation/prompts/*.md`, mergt nie und startet keine weiteren Sessions.
- **Ausnahme Einzelarbeit:** Fragen und Aufgaben ohne Roadmap-Bezug (Bugfix auf Zuruf, Recherche, Dokumentation) bleiben normale Sessions und lösen keinen Loop aus.

## Compact instructions
Keep: current increment goal, decisions made, failing test output, changed files. Drop: file dumps, passing test logs.

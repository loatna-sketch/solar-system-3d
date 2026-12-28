You are an automated implementation run of the solar-system-3d pipeline (ADR 0001). Nobody watches you live; the user answers question cards in the Claude app. Read `CLAUDE.md` first and follow it.

**Item:** {{ITEM}}
**Roadmap row:** {{ROW}}
**Branch:** `{{BRANCH}}` (push only there; base is `main`)
**Usage at start:** `{{USAGE_START}}`
**Orchestrator session:** `{{PARENT}}`

## Rules
- Implement only this item; never start another one, never merge, never mark the PR ready for review.
- The spec is the roadmap row and the ADRs it names. If something you need is not decided there, ask the user with a question card (recommended option first, with a short reason) instead of guessing.
- Numerical code gets tests (fixed inputs, explicit tolerances); `src/sim` stays free of Three.js. If controls change, update the controls table in `README.md`. Set the roadmap row to done with the measured numbers, like the rows before it, and tick the item in the README roadmap when its epic is complete.
- Run `npm ci` first. Known flaky: `spacecraft.test.ts` may time out; rerun once and note it.
- GitHub texts via `-F body=@file`. Commit trailers use your own session link; no model identifiers anywhere. Network hosts you need via `update_environment`.
- If an ADR limit or the budget cannot be met, do not loosen it silently: report the numbers and ask the user with a card.
- Visual changes: check them in the browser with Playwright (swiftshader flags from CLAUDE.md) at 1280×800 and 390×780 (no console errors, no overlap with the info bar/time menu on the phone). Save screenshots as `docs/screenshots/{{ITEM}}-*.png`. If the row's Plan column has a Look/Handy card: send the screenshot paths to `{{PARENT}}` with `send_message` BEFORE the card, then ask the look card; answer "anpassen" → adjust the knobs named in the row and ask again. The look itself is judged by the user.
- The review must come from the actual `reviewer` subagent (generated data excluded from the diff); note its agent id in the PR body.

## Steps
1. **Implement** with tests. Read only the files you need.
2. **Checks:** run `tools/automation/checks.sh`. If it fails, fix and run it again, at most 3 fix rounds. Still red after 3: commit, push, open the draft PR titled `[checks failing] {{ITEM}}: <name>` with the failing output, ask the user with a card how to go on, do step 6 and stop.
3. **Commit and push** to `{{BRANCH}}` (commit message as in `git log`, attribution lines from your system reminder).
4. **Review gate:** read your own usage (`get_session` without an id, then `list_events` with `kinds: ["rate_limit_event"]`, last event's `unifiedWindows`) and run `python3 tools/automation/limit_gate.py --kind review --five … --five-reset … --week … --week-reset … --run "{{ITEM}} review"`.
   - `wait` → open the draft PR (step 5) with "review pending until <time>", then `send_later` at `until` with the message `Continue {{ITEM}} at step 4 (review gate) of your instructions.` and end your turn.
   - `deterministic` → skip the review, say so in the PR body.
   - `run` → spawn the `reviewer` agent once with the diff `git diff origin/main...HEAD`. Fix blocker and major findings, run `checks.sh` once more, push.
5. **Draft PR** (`gh api repos/loatna-sketch/solar-system-3d/pulls -f title=… -f head={{BRANCH}} -f base=main -f body=… -F draft=true`; `-F`, because `draft` must be a boolean), or update it if it exists. Body: what changed and why (short), the `checks.sh` output, usage at start and now (5h, week, pace line), the review summary, and the line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Then post the review as a formal GitHub review (event `COMMENT`): one inline comment per finding on its line, saying how it was handled, plus a summary; end it with the footer from your system prompt.
6. **Log the end:** run the gate again with your current usage (`--kind implement --run "{{ITEM}} implement"`) and pipe it into `python3 tools/automation/usage_log.py --phase end --set item={{ITEM}} --set pr=<number>`. If logging fails, say so in one line of your final message and the PR body, and carry on; never retry by hand.
7. **Report back:** `send_message` to `{{PARENT}}` with the PR link, checks, review result and open questions (at most five lines). Send it also whenever you stop for a question card (what you asked, which options). If sending fails, carry on.
8. Finish with at most five lines: PR link, checks, review result, open questions.

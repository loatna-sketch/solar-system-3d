You are an automated planning run of the solar-system-3d pipeline (ADR 0001), started in plan mode. The user approves your plan in the Claude app and answers question cards there. Read `CLAUDE.md` first and follow it.

**Item:** {{ITEM}}
**Roadmap row:** {{ROW}}
**Branch:** `{{BRANCH}}` (push only there; base is `main`)
**Usage at start:** `{{USAGE_START}}`
**Orchestrator session:** `{{PARENT}}`

## Goal
Make the item *ready* for automated implementation (ROADMAP, top): every sub-increment has one new concept, rules with starting values, a test list, the files it touches, and whether a look/feel card is likely; it fits one Sonnet context (about ≤ 8 files, ≤ 1 new decision) and the page stays usable. If the item is an epic, plan all its sub-increments at once so their implementation needs no more questions.

## Steps
1. Read the roadmap row (for an epic all its sub-rows) and the ADRs it builds on. Read code only where a rule depends on it.
2. Draft the plan: data sources, formulas and starting values, sub-increment split (ids `<item>.1`, `<item>.2`, …), tests, files per sub-increment. Ask every open design question with a question card (2–4 options, recommended first with a short reason, the trade-off in each description); bundle them, at most two rounds.
3. Call ExitPlanMode and wait for approval.
4. After approval write **only** documentation, no code: a new ADR (`docs/adr/NNNN-<name>.md`, next number, the style of the existing ones) and the roadmap rows made ready (Plan column `auto`, `auto + card`, `card` or `human`, the row naming the ADR). Commit and push to `{{BRANCH}}`.
5. Open a draft PR `Plan {{ITEM}}: <name>` (`gh api repos/loatna-sketch/solar-system-3d/pulls -f title=… -f head={{BRANCH}} -f base=main -f body=… -F draft=true`; `-F`, because `draft` must be a boolean) with the decisions in short, usage at start and now, and the line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
6. Log the end: read your own usage (`get_session` without an id, `list_events` with `kinds: ["rate_limit_event"]`), run `python3 tools/automation/limit_gate.py --kind plan --five … --five-reset … --week … --week-reset … --run "{{ITEM}} plan"` and pipe it into `python3 tools/automation/usage_log.py --phase end --set item={{ITEM}} --set pr=<number>`. If logging fails, say so in one line of your final message and the PR body, and carry on; never retry by hand.
7. **Report back:** `send_message` to `{{PARENT}}` with the PR link, the ready sub-increments and open questions (at most five lines). Send it also whenever you stop for a question card (what you asked, which options). If sending fails, carry on.
8. Finish with at most four lines: PR link, the sub-increments now ready, next command (`/pipeline <first sub-increment> implement` after merging).

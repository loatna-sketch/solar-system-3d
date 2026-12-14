---
name: pipeline
description: Start an automated run for one roadmap item (ADR 0001) - checks the limit gate, logs the usage and starts a child cloud session that plans or implements the item up to a draft PR. Use when the user types /pipeline <item>, e.g. /pipeline M5.3 or /pipeline M6 plan.
---

# /pipeline <item> [plan|implement] [--dry-run]

You are the orchestrator. Stay lean (a few thousand tokens): do not read code, do not implement, do not wait for the child.

## 1. Item and mode
- Find the row: `grep -n '^| <item> |' docs/ROADMAP.md`. No row → ask the user with a question card (closest items as options) and stop.
- Already `done` → tell the user and stop. Plan column `human` (also `card / human`) → tell the user it is theirs and stop.
- **implement** only if the row is ready: its Plan column is `auto`, `auto + card` or `card` **and** the row or its epic row names an accepted ADR that holds its rules with starting values. Everything else (`**yes**`, `per item`, no ADR) → **plan**. A requested `implement` on a row that is not ready is refused: say why and offer `plan`. Say in one line why you chose the mode.

## 2. Limit gate
1. `get_session` without an id → your session id.
2. `list_events` with that id, `kinds: ["rate_limit_event"]`, `limit: 20` (events are frequent; a small page saves tokens). Take `unifiedWindows` of the **last** event (page back with `before_id` = `first_id` while the page holds none and `has_more`). No event at all → tell the user the gate cannot read the usage and stop.
3. Run, with the numbers from that event:
   ```bash
   python3 tools/automation/limit_gate.py --kind <plan|implement> --five <u> --five-reset <t> --week <u> --week-reset <t> --run "<item> <mode>" > .git/gate.json && cat .git/gate.json
   ```
4. Log the start (also on a dry run; if it fails, say so in one line and carry on):
   ```bash
   python3 tools/automation/usage_log.py --phase start --set item=<item> --set session=<session id> [--set dry_run=true] < .git/gate.json
   ```

## 3. Act on the decision (never pick the model yourself)
- **`--dry-run`** → for every decision only report what you would do (no `send_later`, no checks, no child session) and stop.
- **wait** → `send_later` with `at` = `until` as RFC3339 UTC and message `/pipeline <item> <mode>`; tell the user when (Europe/Vienna time) and why (`reason`).
- **deterministic** → run `tools/automation/checks.sh` and report its output in two lines; no child session.
- **run** → read `tools/automation/prompts/<mode>.md`, replace the placeholders and call `create_session` (to start an item that is not on `main` yet, e.g. before the first pipeline PR is merged, use that branch as `source_revision`):
  - `model`: the gate's `model`; `effort`: `high` for plan, omit for implement
  - `permission_mode`: `plan` for plan, omit for implement
  - `source_url`: `https://github.com/loatna-sketch/solar-system-3d`, `source_revision`: `main`
  - `outcome_branch`: `auto/<item>-<slug>` (slug: 2–4 lowercase words of the row, `.` → `-`, e.g. `auto/M5-3-orbit-precision`)
  - `title`: `<item> <mode>: <short name>`, `tags`: `["automation", "<item>"]`
  - placeholders: `{{ITEM}}` item, `{{ROW}}` the full roadmap row, `{{BRANCH}}` the outcome branch, `{{USAGE_START}}` the gate JSON line, `{{PARENT}}` your own session id
- Fallback check-in: `send_later` with `delay_minutes` 45 (implement) or 30 (plan) and the message `Check pipeline child <child id> for <item>: get_session, report status, PR and open questions to the user in at most four lines; if it is still working, send_later again in 30 min (at most 3 times).`
- Report in at most three lines: mode and reason, gate decision with 5h/week/pace, the child session id.

## 4. Child reports
The child reports back with `send_message` when it opens its PR or stops for a question card. Relay it to the user in at most four lines. Cards stay with the user: a child acts only on answers typed in its own session, not on messages from another session, so tell the user to answer there and name the child's session id.

## 5. Loop (ADR 0001, chained over the merge, auto-merge since 2026-12-14)
- When a child reports its PR, `subscribe_pr_activity` on it (`loatna-sketch/solar-system-3d`).
- **Auto-merge** (no waiting for the user): once CI is green on the head, the review is posted with its findings handled, and no question card is open → `gh api -X POST repos/loatna-sketch/solar-system-3d/pulls/N/ccr/ready_for_review`, then `gh api -X PUT repos/loatna-sketch/solar-system-3d/pulls/N/merge -f merge_method=merge`. Red CI or an unhandled finding → tell the child (`send_message`) or fix it; never merge red.
- After the merge: `git fetch origin main`, find the first row of `docs/ROADMAP.md` that is not done and not `human`, and run this skill again for it (mode as in step 1). Tell the user in one line which item starts next.
- PR closed without merge, or a child stops for a question card → do not start the next item; tell the user. The user is interrupted only for cards.
- `unsubscribe_pr_activity` after the merge or close.

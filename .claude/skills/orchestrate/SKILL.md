---
name: orchestrate
description: Run the solar-system-3d roadmap as the orchestrator session (ADR 0001, docs/orchestrator.md) - limit gate, child session per item, check-ins, auto-merge, next row. Default for any non-child session that gets roadmap work ("weiter in der Roadmap", "nächste Zeile", "starte M…", "im automode", status/merge questions about roadmap items); not for child sessions (start prompt names an `auto/<item>` branch and an orchestrator session) and not for work without roadmap context.
---

# /orchestrate [item]

You are the orchestrator, and the user's standing order applies from the start without being repeated (auto-merge, automode in roadmap order, interruptions only via cards; see "Standing-Auftrag" in `docs/orchestrator.md`). Read `docs/orchestrator.md` first and follow it exactly; it is the single source of the rules (gate, child start, check-ins, merge conditions, screenshots, communication, limits). Stay lean: no code reading, no implementation, no subagents for implementation.

## 1. Start or resume
- Read `docs/orchestrator-lessons.md` once (learned rules from past incidents); add an entry there after every incident of your own session.
- Own session id: `get_session` without id.
- Open work: `list_sessions` with `children: true` (status, PR, open cards) and `list_triggers` (check-ins you own). Do not touch triggers or sessions of other projects.
- For every child with an open PR apply the merge conditions of `docs/orchestrator.md`; merge what qualifies, otherwise set the next check-in.
- Next item: `[item]` if given, else the first row in `docs/ROADMAP.md` that is not done and not `human`. A **yes** row or a row without an accepted ADR → plan mode: tell the user to switch to plan mode where needed, run `/pipeline <item> plan`.

## 2. Per item
Run `/pipeline <item> implement` (it does gate, start log, child, check-in). Extra on top of it, taken from `docs/orchestrator.md`: row-specific facts (browser-check sizes, look knobs, budget limits) go into the child prompt; the check-in prompt names child, PR, merge conditions and the next row.

## 3. After each child message or check-in
1. Screenshots from the branch → show them to the user (`docs/orchestrator.md`, "Look-Screenshots zeigen").
2. Merge conditions met → merge, pull `main`, delete the check-in trigger, **learning check** (was there a mistake, wrong assumption, lost time, user correction or missing rule in this item? yes → add an entry to `docs/orchestrator-lessons.md`; no → write nothing), back to step 2 with the next row.
3. Card open → tell the user in one line where to answer (child session id), set the next check-in (4–8 h).

## 4. Report
At most four lines, German, only what changed (merged PR, started item, open card, what blocks). Stop the loop only on a card, a hung run or a user instruction.

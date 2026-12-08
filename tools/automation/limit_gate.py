#!/usr/bin/env python3
"""Limit gate for automated runs (ADR 0001).

Decides from the subscription usage (5-hour window and week) which model an
automated run may use, or whether it waits, runs deterministic steps only or
is skipped. Deterministic and stdlib only, so the decision costs no tokens.

Usage (latest rate_limit_event of the session, e.g. a saved list_events result):
    python3 tools/automation/limit_gate.py --kind implement --event events.json
Usage (explicit numbers, utilization 0..1, resets as Unix seconds):
    python3 tools/automation/limit_gate.py --kind review \
        --five 0.42 --five-reset 1795987200 --week 0.18 --week-reset 1796454000
Add --log FILE to append the usage and the decision as one JSON line.
"""

import argparse
import json
import sys
import time
from dataclasses import dataclass

HOUR = 3600
DAY = 24 * HOUR
WEEK = 7 * DAY

# Thresholds (utilization 0..1). Change only together with ADR 0001.
STRONG_MAX_FIVE = 0.75  # Sonnet / Opus: 5h window below 75 %
PACE_SHARE = 0.95  # ... and week below the pace line: 95 % x elapsed share of the week, reached 12 h early
PACE_LEAD = 12 * HOUR  # the pace line reaches 95 % this long before the weekly reset (5 % reserve from then on)
PACE_FLOOR = 0.10  # pace line never below 10 % (else nothing runs right after the reset)
HAIKU_MAX_FIVE = 0.85  # Haiku (mechanical tasks): 5h below 85 %
HAIKU_MAX_WEEK = 0.85  # ... and week below 85 % or below the pace line, whichever is higher
DETERMINISTIC_FROM_WEEK = 0.85  # from 85 % in the week: deterministic steps only; once the pace line is above 85 %, from 95 %
MAINTENANCE_MAX_FIVE = 0.30  # maintenance agent: 5h below 30 %
MAINTENANCE_MAX_WEEK = 0.70  # ... week below 70 %
MAINTENANCE_WINDOW = DAY  # ... and only on the last day before the weekly reset

# Task kind -> model when the strong gate is open.
STRONG_MODELS = {"implement": "sonnet", "review": "opus", "plan": "opus", "maintenance": "sonnet"}
KINDS = ("implement", "review", "plan", "mechanical", "maintenance")


@dataclass(frozen=True)
class Usage:
    five: float
    five_reset: int
    week: float
    week_reset: int

    def current(self, now: int) -> "Usage":
        """A window whose reset has passed has started again at 0 %."""
        five, five_reset = (self.five, self.five_reset) if self.five_reset > now else (0.0, self.five_reset + 5 * HOUR)
        week, week_reset = (self.week, self.week_reset) if self.week_reset > now else (0.0, self.week_reset + WEEK)
        return Usage(five, five_reset, week, week_reset)


def pace_line(usage: Usage, now: int) -> float:
    """95 % x the elapsed share of a week that ends PACE_LEAD early: the limit rises toward the reset, 95 % in its last 12 h."""
    elapsed = (now - (usage.week_reset - WEEK)) / (WEEK - PACE_LEAD)
    elapsed = min(max(elapsed, 0.0), 1.0)
    return max(PACE_FLOOR, PACE_SHARE * elapsed)


def _pace_crossing(usage: Usage) -> int:
    """First second at which the pace line has passed the current weekly usage."""
    t = usage.week_reset - WEEK + (WEEK - PACE_LEAD) * usage.week / PACE_SHARE
    return min(int(t) + 1, usage.week_reset)


def _result(decision: str, model, reason: str, until=None) -> dict:
    return {"decision": decision, "model": model, "until": until, "reason": reason}


def decide(kind: str, usage: Usage, now: int) -> dict:
    """decision: run | wait | deterministic | skip. model only for run, until only for wait."""
    if kind not in KINDS:
        raise ValueError(f"unknown kind {kind!r}, expected one of {KINDS}")
    u = usage.current(now)
    pace = pace_line(u, now)

    # Above 85 % the rising line is waited for (it passes before the reset), only its 5 % reserve is deterministic.
    deterministic_from = DETERMINISTIC_FROM_WEEK if pace <= DETERMINISTIC_FROM_WEEK else PACE_SHARE
    if u.week >= deterministic_from:
        return _result("deterministic", None, f"week {u.week:.0%} >= {deterministic_from:.1%}")

    if kind == "maintenance":
        last_day = u.week_reset - now <= MAINTENANCE_WINDOW
        if last_day and u.week < MAINTENANCE_MAX_WEEK and u.five < MAINTENANCE_MAX_FIVE:
            return _result("run", STRONG_MODELS[kind], "last day before the weekly reset, quota would expire")
        return _result("skip", None, "maintenance only on the last day, week < 70 % and 5h < 30 %")

    if kind == "mechanical":
        haiku_week = max(HAIKU_MAX_WEEK, pace)
        if u.five < HAIKU_MAX_FIVE and u.week < haiku_week:
            return _result("run", "haiku", "haiku gate open")
        waits = []
        if u.five >= HAIKU_MAX_FIVE:
            waits.append((u.five_reset, f"5h {u.five:.0%} >= {HAIKU_MAX_FIVE:.0%}"))
        if u.week >= haiku_week:
            waits.append((_pace_crossing(u), f"week {u.week:.1%} >= {haiku_week:.1%}"))
        return _result("wait", None, "; ".join(r for _, r in waits), max(t for t, _ in waits))

    blockers = []
    if u.five >= STRONG_MAX_FIVE:
        blockers.append((u.five_reset, f"5h {u.five:.0%} >= {STRONG_MAX_FIVE:.0%}"))
    if u.week >= pace:
        blockers.append((_pace_crossing(u), f"week {u.week:.1%} >= pace line {pace:.1%}"))
    if not blockers:
        return _result("run", STRONG_MODELS[kind], f"strong gate open (pace line {pace:.1%})")
    # No downgrade for rules and reviews: wait until every blocker has cleared.
    return _result("wait", None, "; ".join(r for _, r in blockers), max(t for t, _ in blockers))


def _find_windows(node, found):
    if isinstance(node, dict):
        if "unifiedWindows" in node:
            found.append(node["unifiedWindows"])
        for value in node.values():
            _find_windows(value, found)
    elif isinstance(node, list):
        for value in node:
            _find_windows(value, found)
    return found


def usage_from_event(data) -> Usage:
    """Latest unifiedWindows in a rate_limit_event or a list_events result (oldest first)."""
    windows = _find_windows(data, [])
    if not windows:
        raise ValueError("no unifiedWindows found in the event data")
    w = windows[-1]
    return Usage(
        float(w["five_hour"]["utilization"]),
        int(w["five_hour"]["resetsAt"]),
        float(w["seven_day"]["utilization"]),
        int(w["seven_day"]["resetsAt"]),
    )


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--kind", required=True, choices=KINDS)
    p.add_argument("--event", help="JSON file with a rate_limit_event or a list_events result, '-' for stdin")
    p.add_argument("--five", type=float)
    p.add_argument("--five-reset", type=int)
    p.add_argument("--week", type=float)
    p.add_argument("--week-reset", type=int)
    p.add_argument("--now", type=int, help="Unix seconds (default: now)")
    p.add_argument("--run", default="", help="label of the run for the log, e.g. '6d+ implement'")
    p.add_argument("--log", help="append usage and decision as one JSON line to this file")
    args = p.parse_args(argv)

    if args.event:
        text = sys.stdin.read() if args.event == "-" else open(args.event, encoding="utf-8").read()
        usage = usage_from_event(json.loads(text))
    elif None not in (args.five, args.five_reset, args.week, args.week_reset):
        usage = Usage(args.five, args.five_reset, args.week, args.week_reset)
    else:
        p.error("give --event or all of --five, --five-reset, --week, --week-reset")

    now = args.now if args.now is not None else int(time.time())
    result = decide(args.kind, usage, now)
    usage = usage.current(now)  # log what was decided on
    record = {
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
        "run": args.run,
        "kind": args.kind,
        "five": usage.five,
        "five_reset": usage.five_reset,
        "week": usage.week,
        "week_reset": usage.week_reset,
        "pace": round(pace_line(usage, now), 4),
        **result,
    }
    line = json.dumps(record, ensure_ascii=False)
    if args.log:
        with open(args.log, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())

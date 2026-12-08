import unittest

import contextlib
import io
import json
import os
import tempfile

from limit_gate import DAY, HOUR, WEEK, Usage, decide, main, pace_line, usage_from_event

NOW = 1_800_000_000


def usage(five=0.0, week=0.0, five_in=3 * HOUR, week_in=3 * DAY):
    """week_in = time left until the weekly reset (3 days left -> pace line 95 % x 96 h / 156 h = 58.5 %)."""
    return Usage(five, NOW + five_in, week, NOW + week_in)


class StrongGate(unittest.TestCase):
    def test_open_below_all_limits(self):
        r = decide("implement", usage(five=0.59, week=0.40), NOW)
        self.assertEqual((r["decision"], r["model"]), ("run", "sonnet"))

    def test_review_and_plan_use_opus(self):
        self.assertEqual(decide("review", usage(), NOW)["model"], "opus")
        self.assertEqual(decide("plan", usage(), NOW)["model"], "opus")

    def test_five_hour_at_75_waits_for_its_reset_instead_of_downgrading(self):
        r = decide("implement", usage(five=0.75, week=0.20, five_in=2 * HOUR), NOW)
        self.assertEqual((r["decision"], r["model"], r["until"]), ("wait", None, NOW + 2 * HOUR))

    def test_no_fixed_weekly_cap_the_pace_line_rises_toward_the_reset(self):
        # 1 day left -> pace line 95 % x 144 h / 156 h = 87.7 %: 80 % runs, 87 % too
        self.assertEqual(decide("implement", usage(week=0.80, week_in=DAY), NOW)["decision"], "run")
        self.assertEqual(decide("implement", usage(week=0.87, week_in=DAY), NOW)["decision"], "run")

    def test_twelve_hours_before_the_reset_only_five_percent_stay_in_reserve(self):
        for week_in in (12 * HOUR, 6 * HOUR):
            u = usage(week=0.94, week_in=week_in)
            self.assertAlmostEqual(pace_line(u, NOW), 0.95)
            self.assertEqual(decide("implement", u, NOW)["decision"], "run")
            self.assertEqual(decide("mechanical", u, NOW)["decision"], "run")
            self.assertEqual(decide("review", usage(week=0.95, week_in=week_in), NOW)["decision"], "deterministic")

    def test_above_the_rising_line_waits_until_it_has_passed(self):
        # 2 days left, pace line 95 % x 120 h / 156 h = 73.1 %; 80 % waits about 11.4 h for it
        u = usage(week=0.80, week_in=2 * DAY)
        r = decide("implement", u, NOW)
        self.assertEqual(r["decision"], "wait")
        self.assertAlmostEqual(r["until"], NOW + 2 * DAY - WEEK + (WEEK - 12 * HOUR) * 0.80 / 0.95, delta=2)
        self.assertEqual(decide("implement", u, r["until"])["decision"], "run")

    def test_above_pace_line_waits_until_the_line_has_passed(self):
        # 3 days left -> pace line 58.5 %; 60 % is above it.
        u = usage(week=0.60)
        r = decide("implement", u, NOW)
        self.assertEqual(r["decision"], "wait")
        self.assertEqual(decide("implement", u, r["until"])["decision"], "run")
        self.assertEqual(decide("implement", u, r["until"] - 2)["decision"], "wait")

    def test_pace_line_has_a_floor_right_after_the_weekly_reset(self):
        u = usage(week=0.05, week_in=WEEK - 2 * HOUR)
        self.assertAlmostEqual(pace_line(u, NOW), 0.10)
        self.assertEqual(decide("implement", u, NOW)["decision"], "run")

    def test_above_the_floor_early_in_the_week_waits_for_the_pace_line(self):
        # 5 % of the week elapsed -> floor 10 %; 12 % is above the line until 12.6 % of the week is over (12 / 95 %).
        u = usage(week=0.12, week_in=int(0.95 * WEEK))
        r = decide("implement", u, NOW)
        self.assertEqual(r["decision"], "wait")
        self.assertAlmostEqual(r["until"], u.week_reset - WEEK + (WEEK - 12 * HOUR) * 0.12 / 0.95, delta=2)
        self.assertEqual(decide("implement", u, r["until"])["decision"], "run")

    def test_waits_for_the_later_of_two_blockers(self):
        # 5h clears in 1 h, the pace line (73.1 % now) passes 80 % only later
        u = usage(five=0.9, week=0.80, five_in=HOUR, week_in=2 * DAY)
        r = decide("implement", u, NOW)
        self.assertGreater(r["until"], NOW + HOUR)
        self.assertEqual(decide("implement", u, r["until"])["decision"], "run")


class HaikuAndDeterministic(unittest.TestCase):
    def test_mechanical_uses_haiku_up_to_85(self):
        r = decide("mechanical", usage(five=0.84, week=0.84), NOW)
        self.assertEqual((r["decision"], r["model"]), ("run", "haiku"))

    def test_mechanical_waits_for_the_five_hour_reset_at_85(self):
        r = decide("mechanical", usage(five=0.85), NOW)
        self.assertEqual((r["decision"], r["until"]), ("wait", NOW + 3 * HOUR))

    def test_above_85_percent_waits_for_a_rising_line_instead_of_going_deterministic(self):
        # 1 day left, pace line 87.7 %: 88 % waits until the line has passed it (well before the reset)
        u = usage(week=0.88, week_in=DAY)
        for kind in ("implement", "mechanical"):
            r = decide(kind, u, NOW)
            self.assertEqual(r["decision"], "wait", kind)
            self.assertLess(r["until"], u.week_reset)
            self.assertEqual(decide(kind, u, r["until"])["decision"], "run", kind)

    def test_from_85_percent_week_only_deterministic(self):
        for kind in ("implement", "review", "mechanical", "maintenance"):
            self.assertEqual(decide(kind, usage(week=0.85), NOW)["decision"], "deterministic", kind)


class Maintenance(unittest.TestCase):
    def test_runs_on_the_last_day_with_spare_quota(self):
        r = decide("maintenance", usage(five=0.29, week=0.69, week_in=DAY), NOW)
        self.assertEqual((r["decision"], r["model"]), ("run", "sonnet"))

    def test_skipped_before_the_last_day(self):
        self.assertEqual(decide("maintenance", usage(week_in=DAY + 1), NOW)["decision"], "skip")

    def test_skipped_when_five_hour_or_week_too_high(self):
        self.assertEqual(decide("maintenance", usage(five=0.30, week_in=HOUR), NOW)["decision"], "skip")
        self.assertEqual(decide("maintenance", usage(week=0.70, week_in=HOUR), NOW)["decision"], "skip")


class Input(unittest.TestCase):
    def test_expired_window_counts_as_zero(self):
        r = decide("implement", Usage(0.95, NOW - 1, 0.2, NOW + DAY), NOW)
        self.assertEqual(r["decision"], "run")

    def test_expired_week_starts_again_below_the_floor(self):
        u = Usage(0.1, NOW + HOUR, 0.97, NOW - 1)
        self.assertAlmostEqual(pace_line(u.current(NOW), NOW), 0.10)
        self.assertEqual(decide("implement", u, NOW)["decision"], "run")

    def test_reads_the_latest_rate_limit_event_of_a_list_events_result(self):
        def event(five, week):
            windows = {
                "five_hour": {"resetsAt": NOW + HOUR, "utilization": five},
                "seven_day": {"resetsAt": NOW + DAY, "utilization": week},
            }
            return {"rate_limit_event": {"internal_anthropic_catchall": {"rate_limit_info": {"unifiedWindows": windows}}}}

        data = {"ccr": {"data": [event(0.03, 0.00), event(0.04, 0.01)]}}
        self.assertEqual(usage_from_event(data), Usage(0.04, NOW + HOUR, 0.01, NOW + DAY))

    def test_command_line_reads_an_event_file_and_logs_the_decision(self):
        windows = {"five_hour": {"resetsAt": NOW + HOUR, "utilization": 0.75}, "seven_day": {"resetsAt": NOW + DAY, "utilization": 0.2}}
        with tempfile.TemporaryDirectory() as tmp:
            event, log = os.path.join(tmp, "event.json"), os.path.join(tmp, "log.jsonl")
            with open(event, "w") as f:
                json.dump({"unifiedWindows": windows}, f)
            with contextlib.redirect_stdout(io.StringIO()):
                main(["--kind", "implement", "--event", event, "--now", str(NOW), "--run", "t", "--log", log])
            with open(log) as f:
                record = json.loads(f.read())
        self.assertEqual((record["decision"], record["until"], record["five"]), ("wait", NOW + HOUR, 0.75))

    def test_unknown_kind_is_rejected(self):
        with self.assertRaises(ValueError):
            decide("deploy", usage(), NOW)


if __name__ == "__main__":
    unittest.main()

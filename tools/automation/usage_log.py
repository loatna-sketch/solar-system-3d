#!/usr/bin/env python3
"""Append one usage record to usage-log.jsonl on the branch automation/usage-log (ADR 0001).

Reads one JSON line (the output of limit_gate.py) from stdin, adds the phase
(start or end) and optional extra fields, commits it in a temporary worktree
and pushes. A rejected push (someone else logged meanwhile) is retried on top
of the fetched branch, with backoff for network errors.

    python3 tools/automation/limit_gate.py --kind implement ... --run "A3" \
        | python3 tools/automation/usage_log.py --phase start
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

BRANCH = "automation/usage-log"
FILE = "usage-log.jsonl"
ATTEMPTS = 4


def _git(*args, cwd=None, check=True):
    return subprocess.run(["git", *args], cwd=cwd, check=check, capture_output=True, text=True)


def append(record: dict, repo: str = ".", remote: str = "origin", branch: str = BRANCH, sleep=time.sleep) -> int:
    """Append the record and push; returns the number of attempts used."""
    line = json.dumps(record, ensure_ascii=False)
    message = f"Usage log: {record.get('run', '')} {record.get('phase', '')}".strip()
    for attempt in range(1, ATTEMPTS + 1):
        with tempfile.TemporaryDirectory() as tmp:
            worktree = f"{tmp}/log"
            orphan = f"usage-log-tmp-{os.getpid()}-{attempt}"
            fetched = _git("fetch", "-q", remote, branch, cwd=repo, check=False).returncode == 0
            _git("worktree", "add", "-q", "--detach", worktree, *(["FETCH_HEAD"] if fetched else []), cwd=repo)
            try:
                if not fetched:  # first record ever: start the branch without history
                    _git("checkout", "-q", "--orphan", orphan, cwd=worktree)
                    _git("rm", "-rqf", "--cached", ".", cwd=worktree)
                    _git("clean", "-qfdx", cwd=worktree)
                with open(f"{worktree}/{FILE}", "a", encoding="utf-8") as f:
                    f.write(line + "\n")
                _git("add", FILE, cwd=worktree)
                _git("commit", "-q", "-m", message, cwd=worktree)
                pushed = _git("push", "-q", remote, f"HEAD:refs/heads/{branch}", cwd=worktree, check=False)
            finally:
                _git("worktree", "remove", "--force", worktree, cwd=repo, check=False)
                _git("branch", "-D", orphan, cwd=repo, check=False)
            if pushed.returncode == 0:
                return attempt
        if attempt < ATTEMPTS:
            sleep(2**attempt)
    raise RuntimeError(f"could not push the usage log after {ATTEMPTS} attempts: {pushed.stderr.strip()}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--phase", required=True, choices=("start", "end"))
    p.add_argument("--set", action="append", default=[], metavar="KEY=VALUE", help="extra field, e.g. pr=42")
    p.add_argument("--repo", default=".")
    args = p.parse_args(argv)

    record = json.loads(sys.stdin.read().strip().splitlines()[-1])
    record["phase"] = args.phase
    for item in args.set:
        key, _, value = item.partition("=")
        record[key] = value
    attempts = append(record, args.repo)
    print(f"logged {args.phase} of '{record.get('run', '')}' on {BRANCH} ({attempts} attempt(s))")
    return 0


if __name__ == "__main__":
    sys.exit(main())

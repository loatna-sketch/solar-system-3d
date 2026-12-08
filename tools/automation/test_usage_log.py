import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

from usage_log import BRANCH, FILE, append

HERE = pathlib.Path(__file__).resolve().parent
GIT_ENV = {
    "GIT_AUTHOR_NAME": "test",
    "GIT_AUTHOR_EMAIL": "test@example.invalid",
    "GIT_COMMITTER_NAME": "test",
    "GIT_COMMITTER_EMAIL": "test@example.invalid",
}


def git(*args, cwd):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True).stdout


class UsageLog(unittest.TestCase):
    def setUp(self):
        self._env = dict(os.environ)
        os.environ.update(GIT_ENV)
        self.tmp = tempfile.TemporaryDirectory()
        root = pathlib.Path(self.tmp.name)
        self.remote = root / "remote.git"
        git("init", "-q", "--bare", str(self.remote), cwd=root)
        self.a, self.b = root / "a", root / "b"
        for clone in (self.a, self.b):
            git("init", "-q", str(clone), cwd=root)
            git("remote", "add", "origin", str(self.remote), cwd=clone)
            (clone / "README.md").write_text("main\n")
            git("add", ".", cwd=clone)
            git("commit", "-q", "-m", "main", cwd=clone)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self._env)
        self.tmp.cleanup()

    def log_lines(self):
        return git("show", f"{BRANCH}:{FILE}", cwd=self.remote).splitlines()

    def test_first_record_starts_the_branch_without_the_main_history(self):
        self.assertEqual(append({"run": "A3", "phase": "start"}, str(self.a), sleep=lambda s: None), 1)
        self.assertEqual(self.log_lines(), ['{"run": "A3", "phase": "start"}'])
        self.assertEqual(git("ls-tree", "--name-only", BRANCH, cwd=self.remote).split(), [FILE])

    def test_later_records_are_appended(self):
        append({"run": "A3", "phase": "start"}, str(self.a), sleep=lambda s: None)
        append({"run": "A3", "phase": "end"}, str(self.b), sleep=lambda s: None)
        self.assertEqual(len(self.log_lines()), 2)

    def test_a_concurrent_record_is_kept_and_the_push_retried(self):
        append({"run": "first"}, str(self.a), sleep=lambda s: None)
        # Clone b logs between a's fetch and a's push, once.
        hook = self.a / ".git" / "hooks" / "pre-push"
        marker = self.a / "raced"
        hook.write_text(
            "#!/bin/sh\n"
            f'[ -f "{marker}" ] && exit 0\n'
            f'touch "{marker}"\n'
            "unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR\n"
            f'cd "{self.b}" && "{sys.executable}" -c "import sys; sys.path.insert(0, \'{HERE}\'); '
            f"import usage_log; usage_log.append({{'run': 'racer'}}, '.', sleep=lambda s: None)\"\n"
        )
        hook.chmod(0o755)
        attempts = append({"run": "late"}, str(self.a), sleep=lambda s: None)
        self.assertEqual(attempts, 2)
        self.assertEqual(self.log_lines(), ['{"run": "first"}', '{"run": "racer"}', '{"run": "late"}'])


if __name__ == "__main__":
    unittest.main()

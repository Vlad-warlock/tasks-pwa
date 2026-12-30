import shutil
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


class TestProjectSuites(unittest.TestCase):
    def test_static_audit_suite(self):
        proc = subprocess.run(
            [sys.executable, "audit_suite.py"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + "\n" + proc.stderr)

    def test_node_unit_and_gas_suites(self):
        node = shutil.which("node")
        self.assertIsNotNone(node, "node executable not found in PATH")
        proc = subprocess.run(
            [node, "--test", "tests/test_frontend_unit.mjs", "tests/test_weekly_and_sync.mjs", "tests/test_bot_radar.mjs", "tests/test_grimoire_ui.mjs", "tests/test_horizons.mjs", "tests/test_gas_backend.mjs"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + "\n" + proc.stderr)


if __name__ == "__main__":
    unittest.main()

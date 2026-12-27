"""Consolidated invariant & QA audit runner for Tasks PWA v3 PRO."""

from __future__ import annotations

import argparse
import py_compile
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
MAX_LOC = 500

SECRET_PATTERNS = (
    ("Apps Script Web App URL", re.compile(r"https://script\.google\.com/macros/s/AKfy[A-Za-z0-9_-]{10,}")),
    ("Google API Key", re.compile(r"AIza[0-9A-Za-z_-]{35}")),
    ("GitHub PAT", re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}")),
    ("OpenAI/Anthropic Key", re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}")),
)


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str


def check_loc_limit(repo_root: Path = REPO_ROOT, max_loc: int = MAX_LOC) -> CheckResult:
    """Verify every ES6 module under js/ is <= 500 LOC."""
    js_files = sorted((repo_root / "js").glob("*.js"))
    violations: list[str] = []
    for path in js_files:
        loc = len(path.read_text(encoding="utf-8").splitlines())
        if loc > max_loc:
            violations.append(f"js/{path.name} ({loc} LOC)")
    if violations:
        return CheckResult("JS LOC <= 500", False, "; ".join(violations))
    return CheckResult("JS LOC <= 500", True, f"checked {len(js_files)} modules")


def check_no_secrets(repo_root: Path = REPO_ROOT) -> CheckResult:
    """Ensure no hardcoded Web App URLs or API keys exist in tracked code."""
    targets: list[Path] = []
    targets.extend(sorted((repo_root / "js").glob("*.js")))
    targets.extend(sorted((repo_root / "backend").glob("*.gs")))
    for name in ("index.html", "sw.js", "manifest.json"):
        p = repo_root / name
        if p.is_file():
            targets.append(p)

    hits: list[str] = []
    for path in targets:
        text = path.read_text(encoding="utf-8", errors="replace")
        for label, pattern in SECRET_PATTERNS:
            for match in pattern.finditer(text):
                line_no = text.count("\n", 0, match.start()) + 1
                rel = path.relative_to(repo_root).as_posix()
                hits.append(f"{rel}:L{line_no} ({label})")

    if hits:
        return CheckResult("Zero-Plaintext Secrets", False, "; ".join(hits))
    return CheckResult("Zero-Plaintext Secrets", True, f"scanned {len(targets)} files")


def check_sw_sync(repo_root: Path = REPO_ROOT) -> CheckResult:
    """Verify sw.js APP_SHELL covers all js/*.js and matches index.html CSS ?v= tags."""
    sw_path = repo_root / "sw.js"
    html_path = repo_root / "index.html"
    if not sw_path.is_file() or not html_path.is_file():
        return CheckResult("SW & Cache Sync", False, "sw.js or index.html not found")

    sw_text = sw_path.read_text(encoding="utf-8")
    html_text = html_path.read_text(encoding="utf-8")

    missing_js = [
        f"js/{p.name}"
        for p in sorted((repo_root / "js").glob("*.js"))
        if f"./js/{p.name}" not in sw_text
    ]

    html_css = sorted(set(re.findall(r'href="\./([a-zA-Z0-9._-]+\.css(?:\?v=\d+)?)"', html_text)))
    sw_css = sorted(set(re.findall(r"'\./([a-zA-Z0-9._-]+\.css(?:\?v=\d+)?)'", sw_text)))
    mismatched_css = [c for c in html_css if c not in sw_css]

    html_js_v = sorted(set(re.findall(r'src="\./(js/[a-zA-Z0-9._-]+\.js\?v=\d+)"', html_text)))
    mismatched_js = [j for j in html_js_v if f"'./{j}'" not in sw_text]

    issues: list[str] = []
    if missing_js:
        issues.append("missing in sw.js: " + ", ".join(missing_js))
    if mismatched_css:
        issues.append("CSS ?v= mismatch: " + ", ".join(mismatched_css))
    if mismatched_js:
        issues.append("JS ?v= mismatch: " + ", ".join(mismatched_js))

    if issues:
        return CheckResult("SW & Cache Sync", False, "; ".join(issues))
    return CheckResult("SW & Cache Sync", True, f"{len(html_css)} CSS & all js/*.js synced")


def check_no_blocking_prompt(repo_root: Path = REPO_ROOT) -> CheckResult:
    """Reject blocking window.prompt() calls in js/ modules."""
    pattern = re.compile(r"(?:^|[^.\w])(?:window\.)?prompt\s*\(")
    hits: list[str] = []
    for path in sorted((repo_root / "js").glob("*.js")):
        for idx, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            stripped = line.lstrip()
            if stripped.startswith("//") or stripped.startswith("*"):
                continue
            if pattern.search(line):
                hits.append(f"js/{path.name}:L{idx}")
    if hits:
        return CheckResult("No window.prompt()", False, "; ".join(hits))
    return CheckResult("No window.prompt()", True, "clean")


def check_js_syntax(repo_root: Path = REPO_ROOT) -> CheckResult:
    """Run `node --check` on sw.js and all js/*.js modules."""
    node_exe = shutil.which("node")
    if not node_exe:
        return CheckResult("JS Syntax (node)", True, "skipped (node not in PATH)")

    targets = [repo_root / "sw.js", *sorted((repo_root / "js").glob("*.js"))]
    errors: list[str] = []
    for path in targets:
        if not path.is_file():
            continue
        proc = subprocess.run(
            [node_exe, "--check", str(path)],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            rel = path.relative_to(repo_root).as_posix()
            first_err = (proc.stderr.strip().splitlines() or ["syntax error"])[0]
            errors.append(f"{rel}: {first_err}")

    if errors:
        return CheckResult("JS Syntax (node)", False, "; ".join(errors))
    return CheckResult("JS Syntax (node)", True, f"checked {len(targets)} files")


def check_py_syntax(repo_root: Path = REPO_ROOT) -> CheckResult:
    """Compile-check audit_suite.py and tests/*.py using stdlib py_compile."""
    targets = [repo_root / "audit_suite.py", *sorted((repo_root / "tests").glob("*.py"))]
    errors: list[str] = []
    for path in targets:
        if not path.is_file():
            continue
        try:
            py_compile.compile(str(path), doraise=True)
        except py_compile.PyCompileError as exc:
            rel = path.relative_to(repo_root).as_posix()
            errors.append(f"{rel}: {exc.msg}")
    if errors:
        return CheckResult("Python Syntax", False, "; ".join(errors))
    return CheckResult("Python Syntax", True, f"checked {len(targets)} files")


def run_audit(*, skip_syntax: bool = False) -> list[CheckResult]:
    results = [
        check_loc_limit(),
        check_no_secrets(),
        check_sw_sync(),
        check_no_blocking_prompt(),
    ]
    if not skip_syntax:
        results.append(check_js_syntax())
        results.append(check_py_syntax())
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit Tasks PWA v3 PRO invariants.")
    parser.add_argument("--no-syntax", action="store_true", help="Skip node --check syntax validation.")
    args = parser.parse_args(argv)

    results = run_audit(skip_syntax=args.no_syntax)
    print("\n=== Tasks PWA v3 PRO Audit Summary ===")
    for item in results:
        status = "PASS" if item.passed else "FAIL"
        print(f"[{status}] {item.name:<22} | {item.detail}")

    return 0 if all(item.passed for item in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())

"""Prepare public artifacts in isolation and checkpoint a verified Pages deployment."""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
STATE = ROOT / ".git" / "research-sync.json"
PENDING = ROOT / ".git" / "research-next.json"
SITE = "https://415aurora.github.io/grain-cdpr-research/"
BASE = "https://github.com/415Aurora/grain-cdpr-research.git"
PAYLOAD = {
    "data.js",
    "trajectory_baseline.csv",
    "trajectory_demo.csv",
    "sweep_layouts.csv",
    "topology_cases.csv",
    "design.csv",
    "sensitivity.csv",
    "references.csv",
}


def run(*cmd):
    return subprocess.run(
        cmd,
        cwd=ROOT,
        check=True,
        capture_output=True,
        timeout=90,
        env=dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never"),
    ).stdout


def digest(b):
    return hashlib.sha256(b).hexdigest()


def capture(project):
    selected = {}
    patterns = [
        "pyproject.toml",
        "README.md",
        "CHANGELOG.md",
        "docs/**/*.md",
        "src/**/*.py",
        "configs/**/*.json",
        "configs/flotation_fit_demo.csv",
        "apps/**/*.py",
        "apps/**/*.html",
        "apps/**/*.css",
        "apps/**/*.js",
        "apps/**/*.md",
        "outputs/**/*.png",
        "outputs/**/*.mp4",
        "scripts/**/*.py",
        "scripts/**/*.ps1",
        "tests/**/*.py",
        "examples/*.py",
        "outputs/**/*.json",
        "outputs/**/*.xml",
        "outputs/**/*.csv",
        "outputs/**/*.md",
        "releases/*.zip",
        "releases/Grain-CDPR-attitude/*.zip",
        "releases/Grain-CDPR-attitude/*.sha256",
        "releases/Grain-CDPR-attitude/*.html",
        "releases/Grain-CDPR-flotation/*.zip",
        "releases/Grain-CDPR-flotation/*.sha256",
        "releases/Grain-CDPR-flotation/SHA256SUMS.txt",
        "releases/Grain-CDPR-flotation/grain_cdpr-*.whl",
        "releases/Grain-CDPR-flotation/*.html",
    ]
    for pattern in patterns:
        for path in project.glob(pattern):
            if (
                path.is_file()
                and not path.is_symlink()
                and path.suffix.lower() not in (".pyc", ".log")
            ):
                stat = path.stat()
                # Large source archives are only change signals. Never upload them.
                selected[path.relative_to(project).as_posix()] = (
                    [stat.st_size, stat.st_mtime_ns]
                    if stat.st_size > 5_000_000
                    else digest(path.read_bytes())
                )
    return selected


def read(path):
    return json.loads(path.read_text("utf-8")) if path.exists() else {}


def store(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    tmp.replace(path)


def public_note(s):
    if (
        not s
        or len(s) > 350
        or re.search(
            r"[<>{}\\/@]|[A-Za-z]:|[A-Za-z0-9_-]{30,}|gh[pousr]_|github_pat_|password|token|secret|密钥|口令|密码",
            s,
            re.I,
        )
    ):
        raise ValueError("Expected a short, reviewed, public research summary")
    return s.strip()


def prepare(project, manifest, title, note):
    old = read(STATE)
    snapshot = read(PENDING)
    with tempfile.TemporaryDirectory(prefix="cdpr-preview-") as tmp:
        stage = Path(tmp)
        subprocess.run([sys.executable, ROOT / "build.py", project, "--out", stage], check=True)
        if (DOCS / "data.js").exists():
            def sections(path):
                return json.loads(path.read_text("utf-8").split("=", 1)[1].strip().removesuffix(";")).keys()
            missing = (sections(DOCS / "data.js") - sections(stage / "data.js")) & {
                "dynamics", "attitude", "motion", "forward", "compensation", "cable", "flotation",
                "supportBands", "landings", "bladeEntry", "routeTiming", "swaths", "recovery"
            }
            if missing:
                raise ValueError("Missing verified results: " + ", ".join(sorted(missing)))
        if (DOCS / "design.csv").exists() and not (stage / "design.csv").exists():
            raise ValueError("Missing optimization data. Preserve the last verified design.")
        subprocess.run(["node", ROOT / "check.cjs", stage], check=True)
        subprocess.run(["node", "--check", DOCS / "app.js"], check=True)
        if {p.name for p in stage.iterdir()} - PAYLOAD:
            raise ValueError("Unrecognized public file")
        if capture(project) != manifest:
            raise ValueError("Source changed during export. Retry after writes finish.")
        log = read(ROOT / "updates.json") or []
        if title or note:
            item = dict(title=public_note(title), note=public_note(note))
            if len(item["title"]) > 48:
                raise ValueError("Use a concise title")
            version = json.loads(
                (stage / "data.js").read_text("utf-8").split("=", 1)[1].strip().removesuffix(";")
            )["dev"]
            if not log or any(log[0][k] != v for k, v in dict(**item, version=version).items()):
                log.insert(
                    0,
                    dict(
                        **item,
                        version=version,
                        date=datetime.now().astimezone().isoformat(timespec="minutes"),
                    ),
                )
        for entry in log:
            for value in ("title", "note"):
                public_note(entry[value])
        (stage / "updates.js").write_text(
            "window.UPDATES=" + json.dumps(log, ensure_ascii=False, separators=(",", ":")) + ";\n",
            encoding="utf-8",
        )
        changed = []
        targets = {DOCS / p.name: p.read_bytes() for p in stage.iterdir()}
        targets[ROOT / "updates.json"] = (
            json.dumps(log, ensure_ascii=False, indent=2) + "\n"
        ).encode()
        for path, b in targets.items():
            if path.is_symlink():
                raise ValueError("Refusing linked output")
            if not path.exists() or path.read_bytes().replace(b"\r\n", b"\n") != b.replace(
                b"\r\n", b"\n"
            ):
                changed.append(path.relative_to(ROOT).as_posix())
        if not changed and not snapshot and old == manifest:
            print("UNCHANGED")
            return
        for name in changed:
            path = ROOT / name
            path.write_bytes(targets[path])
        store(PENDING, manifest)
        print("PREPARED", *sorted(changed))


def verify(wait):
    if run("git", "remote", "get-url", "origin").decode().strip() != BASE:
        raise ValueError("Unexpected remote")
    if run("git", "status", "--porcelain", "--", "docs", "updates.json"):
        raise ValueError("Uncommitted website changes")
    sha = run("git", "rev-parse", "HEAD").decode().strip()
    if run("git", "ls-remote", "origin", "refs/heads/main").decode().split()[0] != sha:
        raise ValueError("Local commit not deployed to main")
    names = run("git", "ls-files", "docs").decode().splitlines()
    deadline = time.monotonic() + wait
    while True:
        try:
            for name in sorted(names, key=lambda x: x not in ("docs/data.js", "docs/updates.js")):
                if name.endswith(".nojekyll"):
                    continue
                with urllib.request.urlopen(
                    SITE + name[5:] + "?v=" + sha[:10] + "&t=" + str(int(time.time())), timeout=20
                ) as r:
                    if digest(r.read()) != digest(run("git", "show", "HEAD:" + name)):
                        raise ValueError("Pages does not yet match " + name)
            break
        except (OSError, ValueError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(12)
    if PENDING.exists():
        PENDING.replace(STATE)
    print("VERIFIED", sha[:10], SITE)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=["scan", "prepare", "verify"])
    ap.add_argument("project", type=Path, nargs="?")
    ap.add_argument("--title", default="")
    ap.add_argument("--note", default="")
    ap.add_argument("--wait", type=int, default=180)
    args = ap.parse_args()
    if args.action == "verify":
        return verify(args.wait)
    if args.project is None or not (args.project / "pyproject.toml").is_file():
        ap.error("Provide the local research project")
    project = args.project.resolve()
    now = capture(project)
    if args.action == "scan":
        old = read(STATE)
        changed = [k for k in sorted(now.keys() | old.keys()) if now.get(k) != old.get(k)]
        if PENDING.exists():
            print("PENDING deployment verification")
        print("CHANGED" if changed else "UNCHANGED", len(changed))
        for name in changed:
            print(name)
        return
    prepare(project, now, args.title, args.note)


if __name__ == "__main__":
    main()

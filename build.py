"""Export only the public, numeric research snapshot. Python 3.11+, stdlib only."""

import argparse
import csv
import json
import re
import tomllib
import zipfile
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
PUBLIC = HERE / "docs"
parser = argparse.ArgumentParser()
parser.add_argument("project", type=Path)
parser.add_argument("--release", type=Path, help="Use a specific local release zip for all results")
parser.add_argument("--video", action="store_true", help="Copy the reviewed comparison recording")
args = parser.parse_args()
source = args.project / "outputs"
if args.release:
    source = zipfile.Path(args.release) / args.release.stem / "outputs"


def read(name):
    return json.loads((source / (name + ".json")).read_text(encoding="utf-8-sig"))


def pick(record, keys):
    return {key: record[key] for key in keys.split()}


def rounded(items):
    return [round(value, 5) for value in items]


def xy(points):
    return [[int(x - 0.5), int(y - 0.5)] for x, y in points]


def check_public(data):
    if isinstance(data, dict):
        for x in data.values():
            check_public(x)
    elif isinstance(data, list):
        for x in data:
            check_public(x)
    elif isinstance(data, str) and not re.fullmatch(r"[A-Za-z0-9.+:_-]{1,50}", data):
        raise ValueError("Unexpected text in public data")


top, plan = read("topology_comparison"), read("sweep_plan")
version = plan["version"]
if top["version"] != version or plan["config"]["silo"] != dict(
    length_m=36, width_m=36, height_m=12
):
    raise ValueError("Run a consistent set of 36 × 36 × 12 m experiments first")
dev = tomllib.loads((args.project / "pyproject.toml").read_text(encoding="utf-8"))["project"][
    "version"
]
suite = ElementTree.fromstring((source / "pytest.xml").read_bytes()).find("testsuite")
data = dict(
    version=version,
    dev=dev,
    date=plan["timestamp_utc"][:10],
    tests={k: int(suite.get(k)) for k in ("tests", "errors", "failures", "skipped")},
    checked=suite.get("timestamp")[:10],
    anchors=plan["config"]["anchors_m"],
    exits=plan["config"]["platform_exit_points_local_m"],
    topo=[],
    scenarios=[],
    layouts=[],
    moves=[],
    audit=0,
    differences=0,
    borderline=0,
)
for r in top["results"]:
    audit = r["hull_audit"]
    data["audit"] += audit["checked"]
    data["differences"] += len(audit["disagreements"])
    data["borderline"] += audit["borderline"]
    model = pick(r, "layout mode min_per_line_N trials accepted")
    model["grids"] = {
        f"{g['z_m']:g}-{g['cases']}": xy(g["engineering_xy_m"]) for g in r["intersections"]
    }
    if len(model["grids"]) != 6:
        raise ValueError("Missing workspace slices")
    data["topo"].append(model)
for row in plan["comparisons"]:
    data["layouts"].append(
        pick(
            row,
            "layout resistance_N passes status duration_s target_area_m2 covered_target_m2 swept_area_m2 target_fraction floor_fraction",
        )
    )
for r in plan["results"]:
    s = pick(
        r["coverage"],
        "covered_target_m2 target_area_m2 swept_area_m2 floor_fraction target_fraction overlap_m2 missed_target_m2",
    )
    s.update(pick(r["summary"], "work_passes duration_s peak_line_speed_m_s checks"))
    s.update(
        name=r["name"],
        cells=xy(r["target_xy_m"]),
        blocks=r["parameters"]["exclusions_xyxy_m"],
        segments=[[a["kind"], *a["start_m"][:2], *a["end_m"][:2]] for a in r["segments"]],
    )
    data["scenarios"].append(s)
base = plan["results"][0]
if [s["name"] for s in data["scenarios"]] != ["baseline", "island", "barrier"] or len(
    data["topo"]
) != 7:
    raise ValueError("Unexpected scenarios")
data["path"] = [rounded([f["time_s"], *f["position_m"], *f["tensions_N"]]) for f in base["frames"]]
files = {}
for name in ("trajectory_baseline", "trajectory_demo"):
    move = read(name)
    if move["version"] != version:
        raise ValueError("Inconsistent trajectory version")
    r = pick(move["summary"], "duration_s samples speed_violations peak_line_speed_m_s")
    keys = ["time_s", "x_m", "y_m", "z_m", "max_abs_rate_m_s"] + [
        f"tension_{i}_N" for i in range(1, 5)
    ]
    with (source / (name + ".csv")).open(encoding="utf-8-sig") as f:
        rows = [rounded(float(row[k]) for k in keys) for row in csv.DictReader(f)]
    if len(rows) != r["samples"]:
        raise ValueError("Unexpected trajectory length")
    files[name] = [keys, *rows]
    r["curve"] = [[v[0], v[4]] for v in rows]
    data["moves"].append(r)
for name, cols in [
    (
        "sweep_layouts",
        "layout resistance_N status passes duration_s target_area_m2 covered_target_m2 swept_area_m2 target_fraction floor_fraction",
    ),
    (
        "topology_cases",
        "mode layout min_per_line_N z_m fx_N fy_N fz_N points feasible engineering_feasible engineering_fraction",
    ),
]:
    keys = cols.split()
    with (source / (name + ".csv")).open(encoding="utf-8-sig") as f:
        files[name] = [keys] + [[row[k] or None for k in keys] for row in csv.DictReader(f)]
check_public(data)
for rows in files.values():
    check_public(rows)
    for row in rows[1:]:
        for v in row:
            if isinstance(v, str) and v.startswith(("+", "-")):
                float(v)
payload = json.dumps(data, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
PUBLIC.mkdir(exist_ok=True)
(PUBLIC / "data.js").write_text("window.RESEARCH=" + payload + ";\n", encoding="utf-8")
for name, rows in files.items():
    with (PUBLIC / (name + ".csv")).open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(rows)
if args.video:
    (PUBLIC / "comparison.mp4").write_bytes((source / "workbench-comparison.mp4").read_bytes())
print(version, dev, data["tests"], data["audit"], len(payload))

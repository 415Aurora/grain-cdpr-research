"""Export only the public, numeric research snapshot. Python 3.11+, stdlib only."""

import argparse
import csv
import hashlib
import json
import math
import re
import tomllib
import zipfile
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
PUBLIC = HERE / "docs"
parser = argparse.ArgumentParser()
parser.add_argument("project", type=Path)
parser.add_argument("--out", type=Path, default=PUBLIC)
parser.add_argument("--release", type=Path, help="Use a specific local release zip for all results")
parser.add_argument("--video", action="store_true", help="Copy the reviewed comparison recording")
args = parser.parse_args()
PUBLIC = args.out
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


def stamp(record):
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:\.dev\d+)?", record["version"]):
        raise ValueError("Unexpected version")
    return dict(version=record["version"], utc=record["timestamp_utc"][:19])


def finite(value):
    if type(value) not in (float, int) or not math.isfinite(value):
        raise ValueError("Expected a finite measurement")
    return value


top, plan = read("topology_comparison"), read("sweep_plan")
version = plan["version"]
if any(r["config"]["silo"] != dict(length_m=36, width_m=36, height_m=12) for r in (top, plan)):
    raise ValueError("Unknown silo dimensions")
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
    testTime=suite.get("timestamp")[:19],
    sources=dict(experiments=stamp(plan), workspace=stamp(top)),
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
    if r["layout"] not in ("C4", "C6X", "C6Y", "C8") or r["mode"] not in ("fixed_sum", "per_line"):
        raise ValueError("Unexpected layout")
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
    if row["layout"] not in ("C4", "C6X", "C6Y", "C8") or row["status"] not in ("ok", "no_route"):
        raise ValueError("Unknown comparison")
    data["layouts"].append(
        pick(
            row,
            "layout resistance_N passes status duration_s target_area_m2 covered_target_m2 swept_area_m2 target_fraction floor_fraction",
        )
    )
for r in plan["results"]:
    if r["status"] != "ok" or pick(r["parameters"], "z_m swath_m resistance_N") != dict(
        z_m=2, swath_m=3, resistance_N=500
    ):
        raise ValueError("Changed sweep assumptions require a caption update")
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
    if name == "trajectory_baseline":
        data["sources"]["timing"] = stamp(move)
    elif move["version"] != data["sources"]["timing"]["version"]:
        raise ValueError("Incomplete before/after trajectory comparison")
    else:
        data["sources"]["timing"] = stamp(move)
    r = pick(move["summary"], "duration_s samples speed_violations peak_line_speed_m_s")
    keys = ["time_s", "x_m", "y_m", "z_m", "max_abs_rate_m_s"] + [
        f"tension_{i}_N" for i in range(1, 5)
    ]
    with (source / (name + ".csv")).open(encoding="utf-8-sig") as f:
        rows = [rounded(float(row[k]) for k in keys) for row in csv.DictReader(f)]
    if (
        len(rows) != r["samples"]
        or abs(rows[-1][0] - r["duration_s"]) > 1e-5
        or abs(max(row[4] for row in rows) - r["peak_line_speed_m_s"]) > 1e-5
    ):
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
    records = (
        plan["comparisons"]
        if name == "sweep_layouts"
        else [
            {**pick(model, "mode layout min_per_line_N"), **record}
            for model in top["results"]
            for record in model["summary"]
        ]
    )
    files[name] = [keys] + [[row[k] for k in keys] for row in records]
    if len(files[name]) - 1 != (
        len(data["layouts"])
        if name == "sweep_layouts"
        else sum(len(r["summary"]) for r in top["results"])
    ):
        raise ValueError("Incomplete CSV")
    for values in files[name][1:]:
        for k, v in zip(keys, values, strict=True):
            allowed = {
                "layout": {"C4", "C6X", "C6Y", "C8"},
                "mode": {"per_line", "fixed_sum"},
                "status": {"ok", "no_route"},
            }
            if k in allowed:
                if v not in allowed[k]:
                    raise ValueError("Unexpected category")
            elif v is not None:
                finite(float(v))

if (source / "optimization.json").is_file():
    study = read("optimization")
    data["sources"]["design"] = stamp(study)
    data["design"] = []
    columns = (
        "swept_area_m2 floor_fraction duration_s max_tension_N min_force_margin_N checks".split()
    )
    files["design"] = [["layout", "mode", "z_m", "axis", "blade_angle_deg", *columns]]
    spatial = "validation_spacing_m" in study["study"] or any(
        "spatial" in c for c in study["cases"]
    )
    envelope = any("wall_envelope_m2" in c.get("spatial", {}) for c in study["cases"])
    envelope_fields = [
        "wall_envelope_m2", "wall_excluded_m2", "envelope_missed_m2", "any_fixed_angle_bound_m2"
    ]
    if spatial:
        files["design"][0].extend(
            "grid_m reserve_N work_passes spatial_checks stress_infeasible stress_failed_legs "
            "spatial_min_margin_N spacing_m nominal_N stress_N".split()
        )
        ref_fields = (
            "reference_N mean_tension_N at_lower at_upper checks floor_fraction".split()
        )
        files["references"] = [["layout", "mode", *ref_fields]]
        if envelope:
            files["design"][0].extend(envelope_fields)
    for case in study["cases"]:
        m = case["metrics"]
        p = case["parameters"]
        if (
            case["layout"] not in ("C4", "C6X", "C6Y", "C8")
            or case["mode"]
            not in (
                "baseline",
                "directional",
                "reserve",
                "fixed",
                "ceiling",
                "perimeter",
                "fine",
                "fine25",
                "fine50",
                "angle",
                "angle25",
                "angle50",
                "stress",
                "refined",
                "held",
            )
            or p["path_axis"] not in ("X", "Y")
        ):
            raise ValueError("Unknown design")
        if (
            m["status"] != "ok"
            or case["independent"]["checks"] != m["checks"]
            or finite(case["independent"]["max_residual_N"]) > 1e-3
            or finite(case["independent"]["max_tension_violation_N"]) > 1e-3
            or finite(case["independent"]["max_rate_error_m_s"]) >= 1e-8
            or abs(m["floor_fraction"] - m["swept_area_m2"] / 1296) > 1e-7
        ):
            raise ValueError("Unverified design")
        row = [
            case["layout"],
            case["mode"],
            finite(p["z_m"]),
            p["path_axis"],
            finite(p["blade_angle_deg"]),
            *[finite(m[k]) for k in columns],
        ]
        if spatial:
            s = case["spatial"]
            if (
                s["spacing_m"] != 0.05
                or s["stress_load_N"] != 550
                or s["stress_factor"] != 1.1
                or p["resistance_N"] != 500
                or p["swath_m"] != 3
                or abs(finite(s["swept_area_m2"]) - m["swept_area_m2"]) > 1e-5
                or s["stress_failed_legs"] != len(set(s["stress_segment_indices"]))
                or not 0 <= s["stress_failed_legs"] <= m["work_passes"]
                or not s["stress_failed_legs"]
                <= s["stress_infeasible"]
                <= s["work_checks"]
                <= s["checks"]
            ):
                raise ValueError("Incomplete spatial checks or changed study conditions")
            row.extend(
                finite(v)
                for v in (
                    p.get("grid_step_m", 1),
                    p.get("reserve_N", 0),
                    m["work_passes"],
                    s["checks"],
                    s["stress_infeasible"],
                    s["stress_failed_legs"],
                    s["min_force_margin_N"],
                    s["spacing_m"],
                    p["resistance_N"],
                    s["stress_load_N"],
                )
            )
            if envelope:
                area, outside, missed, bound = (finite(s[k]) for k in envelope_fields)
                if (
                    not 0 < area <= bound + 1e-5
                    or min(outside, missed) < -1e-5
                    or abs(area + outside - 1296) > 1e-5
                    or abs(area - m["swept_area_m2"] - missed) > 1e-5
                ):
                    raise ValueError("Coverage and wall geometry disagree")
                row.extend([area, outside, missed, bound])
            for ref in case["reference"]:
                if (
                    abs(ref["floor_fraction"] - m["floor_fraction"]) > 1e-7
                    or ref["checks"] != m["checks"]
                ):
                    raise ValueError("Reference tension comparison changed the nominal path")
                files["references"].append([*row[:2], *[finite(ref[k]) for k in ref_fields]])
        data["design"].append(row)
        files["design"].append(row)
    data["sensitivityCount"] = len(study["sensitivity"])
    if spatial:
        data["referenceCount"] = len(files["references"]) - 1
    files["sensitivity"] = [["case", "lower_N", "upper_N", "status", *columns]]
    for trial in study["sensitivity"]:
        if trial["case"] not in {f"{c[0]}-{c[1]}" for c in data["design"]} or trial[
            "status"
        ] not in {"ok", "no_route"}:
            raise ValueError("Unexpected sensitivity trial")
        files["sensitivity"].append(
            [
                trial["case"],
                finite(trial["lower_N"]),
                finite(trial["upper_N"]),
                trial["status"],
                *[finite(trial[k]) if trial[k] is not None else None for k in columns],
            ]
        )
    if not data["design"]:
        raise ValueError("Empty design study")
if (source / "dynamics.json").is_file():
    dyn = read("dynamics")
    cfg = dyn["study"]
    levels = cfg["tilt_levels_Nm"]
    if (
        dyn["quick"] is not False
        or not data.get("design")
        or dyn["source_sha256"] != hashlib.sha256((source / "optimization.json").read_bytes()).hexdigest()
        or cfg["dynamics"]["tilt_limit_Nm"] is not None
        or cfg["dynamics"]["yaw_limit_Nm"] is not None
        or levels != sorted(set(levels))
        or not levels
        or any(finite(v) < 0 for v in levels)
    ):
        raise ValueError("Incomplete dynamics study or different support assumptions")
    designs = {f"{r[0]}-{r[1]}" for r in data["design"]}
    expected = {(key, "retimed") for key in designs}
    expected.update((k, m) for k in cfg["guarded"] for m in ("guarded", "stress"))
    expected.update((k, m) for k in cfg["focus"] for m in ("tracked", "rapid", "half_step"))
    screens = dyn.get("guard_screens", [])
    if screens:
        if len(screens) != len(cfg["guarded"]) or {g["case_id"] for g in screens} != set(cfg["guarded"]):
            raise ValueError("Incomplete per-cable screening")
        expected.update((k, m) for k in cfg["guarded"] for m in ("lighter", "heavier"))
        expected.update((k, "standard_jerk") for k in cfg["focus"])
        for g in screens:
            if g["selected"] is not (g["infeasible_endpoints"] == 0) or not 0 <= g["infeasible_endpoints"] <= g["endpoint_checks"]:
                raise ValueError("Inconsistent endpoint screening")
            if g["selected"]:
                expected.update((g["case_id"], m) for m in ("adaptive", "adaptive_low", "adaptive_high", "adaptive_half"))

    def prefix_fraction(record):
        value = finite(record["prefix_fraction"])
        if not 0 <= value <= finite(record["qualified_fraction"]) + 1e-9 or (
            record["route_fraction"] is not None and abs(value - record["route_fraction"]) > 1e-9
        ):
            raise ValueError("Invalid uninterrupted coverage")
        return value

    trials = []
    for run in dyn["runs"] + dyn["convergence"]:
        key, profile, method = run["case_id"], run["profile"], run["method"]
        if key not in designs or (key, profile) not in expected or method not in ("forward", "inverse"):
            raise ValueError("Unrecognized dynamics case")
        expected.remove((key, profile))
        summary, timing = run["summary"], run["timing"]
        cov = summary["coverage"]
        total = cov["work_passes"]
        passed = cov["qualified_passes"]
        route = cov["route_fraction"]
        if (
            type(total) is not int or type(passed) is not int or not 0 <= passed <= total or not total
            or cov["floor_m2"] != 1296 or not 0 < finite(cov["planned_fraction"]) <= 1
            or abs(finite(cov["planned_m2"]) - 1296 * cov["planned_fraction"]) > 1e-5
            or summary["status"] != ("failed" if route is None else "conditional")
            or (route is None) != bool(summary["failed_phases"])
            or (route is not None and (route != cov["planned_fraction"] or passed != total))
            or [x["limit_Nm"] for x in run["tilt_scan"]] != levels
        ):
            raise ValueError("Inconsistent route coverage")
        scan = []
        for entry in run["tilt_scan"]:
            count, fraction = entry["qualified_passes"], entry["route_fraction"]
            if (
                entry["work_passes"] != total or type(count) is not int or not 0 <= count <= passed
                or (fraction is not None and (fraction != route or count != total))
            ):
                raise ValueError("Invalid tilt sensitivity result")
            scan.append([count, fraction, prefix_fraction(entry)])
        extra = {}
        if screens:
            extra = dict(command=finite(run["command_N"]),
                         jerk=finite(summary["peaks"]["platform_jerk_m_s3"]),
                         jerkFraction=finite(timing["jerk_fraction"]),
                         extraGuard=finite(summary["peaks"].get("load_margin_N", 0)))
        trials.append(dict(
            name=key, profile=profile, method=method, load=finite(run["load_N"]),
            total=total, passed=passed, route=route, scan=scan, prefix=prefix_fraction(cov),
            seconds=finite(summary["duration_s"]), tilt=finite(summary["peaks"]["tilt_Nm"]),
            ramp=finite(timing["ramp_s"]), guard=finite(timing["tension_guard_N"]),
            inset=finite(timing["inset_m"]) * 1000,
            **extra,
        ))
    if expected:
        raise ValueError("Missing dynamics cases")
    data["sources"]["dynamics"] = stamp(dyn)
    data["dynamics"] = dict(levels=levels, trials=trials)
if (source / "attitude").is_dir():
    study = read("attitude/results")
    authority = read("attitude/authority")
    routes = read("attitude/attitude_routes")
    layouts = "C4 C4R C6X C6Y C6S C8 C8P C8L C8S C8M".split()
    scan = dict(step_m=1, z_m=2, torque_reserve_Nm=50, support_Nm=700,
                blade_cases_N=[[0, 0, 0], [500, 0, 0], [-500, 0, 0], [0, 500, 0], [0, -500, 0]])
    if (not data.get("dynamics") or study["id"] != "attitude-1"
            or study["engine"] != "mujoco" or set(study["layouts"]) != set(layouts)
            or any(a[k] != study[k] for a in (routes, authority)
                   for k in ("id", "config_sha256", "inputs", "layouts"))
            or study["inputs"]["scan"] != scan or routes["scan"] != scan
            or routes["loads_N"] != [450, 500, 550, 0] or routes["step_m"] != 0.05
            or routes["route"]["plan"] != "sector700"
            or routes["route"]["source_sha256"] != hashlib.sha256((source / "support_routes.json").read_bytes()).hexdigest()
            or routes["csv_sha256"] != hashlib.sha256((source / "attitude/attitude_routes.csv").read_bytes()).hexdigest()):
        raise ValueError("Unmatched attitude data or changed study conditions")
    grids = {g["layout"]: g for g in authority["grids"]}
    if len(authority["grids"]) != len(layouts) or set(grids) != set(layouts):
        raise ValueError("Missing attitude layout")
    comparison = []
    for name in layouts:
        g = grids[name]
        c = g["counts"]
        r = routes["results"][name]
        samples = r["work"]["summaries"] + r["travel"]["summaries"]
        by_kind = {s["scenario"]: s for s in samples}
        if (g["scan"] != scan or c["total"] != 1369 or c["unresolved"]
                or len(g["class"]) != 1369 or c["balanced"] != sum(i >= 3 for i in g["class"])
                or c["reserved"] != g["class"].count(4)
                or len(samples) != 7 or set(by_kind) != set("work_450 work_500 work_550 work_0 loaded with_unload travel_0".split())
                or any(s["unresolved_samples"] or s["segments"] != (51 if s["kind"] == "work" else 50) for s in samples)):
            raise ValueError("Incomplete static comparison")
        comparison.append([name, c["balanced"], c["reserved"],
                           round(by_kind["with_unload"]["reserve_floor_fraction"], 7),
                           by_kind["loaded"]["wrench_segments"], by_kind["travel_0"]["wrench_segments"]])
    groups = ("mechanisms planned topology mass compliance disturbances capacity latency slew "
              "convergence sensors fallback cable_delay amplitude route_stops planned_stops matched_mpc").split()
    totals = {key: [0, 0] for key in groups}
    with (source / "attitude/results.csv").open(encoding="utf-8-sig") as f:
        for entry, row in zip(study["runs"], csv.DictReader(f), strict=True):
            key = entry["group"]
            passed = entry["summary"]["passed"]
            if (key not in totals or entry["layout"] not in layouts or type(passed) is not bool
                    or str(passed) != row["passed"] or entry["summary"]["status"] != row["status"]
                    or any(row[k] != entry[k] for k in ("group", "mode", "layout", "profile"))):
                raise ValueError("Inconsistent attitude runs")
            totals[key][0] += int(passed)
            totals[key][1] += 1
    if any(not n for _, n in totals.values()):
        raise ValueError("Missing attitude trials")
    data["sources"]["attitude"] = stamp(routes)
    data["attitude"] = dict(layouts=comparison, groups=totals)
    if (source / "attitude/forward").is_dir():
        # One count per static endpoint. Do not pool smaller-step reruns with baseline trials.
        forward = []
        stations = {(i, end) for i in range(1, 52) for end in ("start_m", "end_m")}
        for name in ("scheduled delayed smooth smoothDelay smoothNoise short trendClear trend trend10 "
                     "mpc reactive4 reactive8 driven4 driven8 trendShock").split():
            experiment = read("attitude/forward/" + name)
            runs = experiment["runs"]
            params = experiment["inputs"]["parameters"] | experiment["edits"]
            if (experiment["name"] != name or experiment["inputs"] != study["inputs"]
                    or experiment["config_sha256"] != study["config_sha256"]
                    or experiment["route_sha256"] != routes["route"]["route_sha256"]
                    or len(runs) != 102 or {(r["case"]["work_no"], r["case"]["endpoint"])
                                            for r in runs} != stations):
                raise ValueError("Inconsistent forward-drive endpoint matrix")
            with (source / ("attitude/forward/" + name + ".csv")).open(encoding="utf-8-sig") as f:
                base = [row for row in csv.DictReader(f) if float(row["dt_s"]) == 0.0005]
            counts = dict(pose_passed=0, drive_clear=0, slew_ok=0, passed=0)
            for r, row in zip(runs, base, strict=True):
                drive = r["forward"]
                flags = dict(pose_passed=r["summary"]["passed"], drive_clear=not drive["flags"],
                             slew_ok=drive["slew_ok"], passed=drive["passed"])
                if (r["dt_s"] != 0.0005 or r["mode"] != experiment["mode"] or r["profile"] != experiment["profile"]
                        or not math.isclose(math.hypot(*r["case"]["blade_N"]), 550)
                        or drive["limits"]["tension_slew_N_s"] != 1000
                        or not all(type(v) is bool for v in flags.values())
                        or flags["passed"] != (flags["pose_passed"] and flags["drive_clear"] and flags["slew_ok"])
                        or str(r["index"]) != row["index"] or str(flags["passed"]) != row["passed"]
                        or str(flags["slew_ok"]) != row["slew_ok"]):
                    raise ValueError("Forward-drive run mismatch")
                for key in counts:
                    counts[key] += flags[key]
            if any(experiment["summary"][k] != v for k, v in counts.items()):
                raise ValueError("Invalid forward-drive totals")
            ramp = 0 if experiment["profile"] == "unload" else round(400 * (params["end_s"] - params["onset_s"]), 6)
            forward.append(dict(mode=experiment["mode"], rampMs=ramp, cap=params["guide_limit_Nm"],
                                trim=params["trim_slew_N_s"], noise=params["noise"],
                                delayMs=params["delay_s"] * 1000, shiftMs=params.get("load_shift_s", 0) * 1000,
                                **counts))
        data["forward"] = forward
    motion = source / "attitude/motion"
    if motion.is_dir():
        # Only complete runs with the same plan and command history are comparable.
        models = (("paired", "pairs", 9), ("index", "runs", 12))
        full = []
        commands = set()
        for manifest, table, count in models:
            records = read("attitude/motion/" + manifest)
            with (motion / (table + ".csv")).open(encoding="utf-8-sig") as f:
                rows = list(csv.DictReader(f))
            if len(records) != count or len({row["id"] for row in rows}) != count:
                raise ValueError("Incomplete motion study")
            for record, row in zip(records, rows, strict=True):
                key = row["id"]
                if not re.fullmatch("[A-Za-z0-9]{1,20}", key) or key != record["id"]:
                    raise ValueError("Mismatched motion archive")
                archive = motion / (key + ".json.gz")
                if (not args.release and archive.is_symlink()) or (
                    hashlib.sha256(archive.read_bytes()).hexdigest() != record["file_sha256"]
                ):
                    raise ValueError("Unverified motion archive")
                settings = record["parameters"]["settings"]
                s = record["summary"]
                if (record["study"] != "attitude-motion-1"
                        or record["route_sha256"] != routes["route"]["route_sha256"]
                        or settings["cap_Nm"] != 700 or record["assumptions"]["command_s"] != 0.0125
                        or not s["complete"] or s["phases"] != 203 or s["work_passes"] != 51
                        or s["status"] != row["status"] or s["status"] not in ("passed", "violated")
                        or (s["status"] == "passed") != (s["failed_phases"] == 0 and not s["violations"])):
                    raise ValueError("Review changed route or motion conditions")
                commands.add(record["commands_sha256"])
                paired = table == "pairs"
                if paired and (float(row["limit_N"]) != 600 or settings["mode"] != "feedback"):
                    raise ValueError("Changed paired support model")
                model = "paired" if paired else settings["mode"]
                lag = float(row["lag_s"]) if paired else record["assumptions"]["lag_s"]
                measures = {}
                for field in "load_N angle_deg step_s min_tension_N max_tension_N tilt_deg support_Nm".split():
                    value = finite((settings if field in settings else s["peaks"])[field])
                    if not math.isclose(float(row[field]), value, abs_tol=1e-9):
                        raise ValueError("Motion peaks disagree")
                    measures[field] = round(value, 6)
                bounds = []
                for width in ("3", "2.67", "2.66"):
                    band = s["projected"][width]
                    for bound in ("lower", "upper"):
                        ratio = finite(band[bound + "_fraction"])
                        if abs(finite(band[bound + "_m2"]) - 1296 * ratio) > 1e-6:
                            raise ValueError("Invalid swept area")
                        bounds.append(ratio)
                full.append(dict(model=model, lagMs=lag * 1000, passed=s["status"] == "passed",
                                 bounds=bounds, **measures))
        if len(commands) != 1:
            raise ValueError("Mixed motion commands")
        data["motion"] = full
        if (motion / "corrected.json").is_file():
            # Pair only identical input waves at the same integration step.
            waves = []
            schedule = set()
            for batch, prefix, count in (("corrected", "encoder", 24), ("holdout", "check", 16)):
                trials = read("attitude/motion/" + batch)
                with (motion / (batch + ".csv")).open(encoding="utf-8-sig") as f:
                    rows = [r for r in csv.DictReader(f) if float(r["step_s"]) == 0.001]
                if len(trials) != count or len(rows) != count:
                    raise ValueError("Incomplete compensation trials")
                for i, (trial, row) in enumerate(zip(trials, rows, strict=True)):
                    summary, wave = trial["summary"], trial["variation"]
                    params = trial["parameters"]
                    if (trial["id"] != f"{prefix}{i:02d}" or trial["id"] != row["id"]
                            or trial["route_sha256"] != routes["route"]["route_sha256"]
                            or params["settings"]["load_N"] != 500 or params["settings"]["step_s"] != 0.001
                            or params["settings"]["cap_Nm"] != 700 or trial["pairs"]["limit_N"] != 600
                            or wave["amplitude_N"] != 50 or wave["heading_deg"] != 2
                            or not summary["complete"] or summary["phases"] != 203
                            or summary["status"] != row["status"] or summary["status"] not in ("passed", "violated")
                            or (summary["status"] == "passed") != (not summary["violations"])):
                        raise ValueError("Inconsistent compensation case")
                    schedule.add(trial["commands_sha256"])
                    values = []
                    for key in ("platform_jerk_m_s3", "slew_N_s", "span_speed_m_s"):
                        value = finite(summary["peaks"][key])
                        if not math.isclose(value, float(row[key]), abs_tol=1e-9):
                            raise ValueError("Mismatched compensation peaks")
                        values.append(round(value, 6))
                    values.append(summary["status"] == "passed")
                    if batch == "corrected":
                        if trial["encoder"]["gain"] != 1 or trial["encoder"]["anticipate"] is not True:
                            raise ValueError("Unexpected encoder settings")
                        waves.append(dict(force=round(finite(wave["period_s"]), 4),
                                          heading=round(finite(wave["heading_period_s"]), 4),
                                          corrected=values))
                    else:
                        if wave != corrected[i]["variation"] or trial.get("encoder"):
                            raise ValueError("Unpaired waveform")
                        waves[i]["baseline"] = values
                if batch == "corrected":
                    corrected = trials
            if len(schedule) != 1:
                raise ValueError("Changed reference schedule")
            data["compensation"] = waves
    cable = source / "attitude/cable"
    if cable.is_dir():
        layouts = "C6S C8P C8L C8M C8S".split()
        local = "local rapid f450 f500 f550 f450m f450p f550m f550p".split()
        common = "match drop servo fast soft25 soft50 soft75 soft".split()
        expected = {(layout, test, step) for layout in layouts for test in local + common
                    for step in (0.001, 0.0005)}
        records = read("attitude/cable/index")
        replays = {r["id"]: r for r in records}
        with (cable / "trials.csv").open(encoding="utf-8-sig") as f:
            trials = list(csv.DictReader(f))
        if len(records) != 40 or len(replays) != 40 or len(trials) != len(expected):
            raise ValueError("Incomplete cable study")
        allowed = {"low", "platform_accel", "platform_jerk", "slew"}
        grouped = {layout: [] for layout in layouts}
        comparison = []
        for row in trials:
            layout, test, step = row["layout"], row["test"], float(row["step_s"])
            expected.remove((layout, test, step))
            key = test + "_" + layout
            gains = {"servo": (700, 96), "fast": (350, 72)}.get(test, (1400, 48))
            flags = row["violations"].split("|") if row["violations"] else []
            if (row["id"] != key or row["measurement"] != "local_drum"
                    or (float(row["position_feedback"]), float(row["velocity_feedback"])) != gains
                    or row["route"] != ("local" if test in local else "matched")
                    or any(float(row[k]) != 0 for k in ("guide_limit_Nm", "request_Nm", "support_Nm"))
                    or set(flags) - allowed or row["status"] != ("violated" if flags else "passed")
                    or int(row["phases"]) != 4 * int(row["work"]) - 1):
                raise ValueError("Unexpected cable test conditions")
            if step == 0.001 and key in replays:
                ref = replays.pop(key)
                summary = ref["summary"]
                if (ref["study"] != "cable-only-1" or not summary["complete"]
                        or summary["status"] != row["status"] or set(summary["violations"]) != set(flags)
                        or not all(str(v) == row[k] for k, v in ref["assumptions"].items())
                        or any(not math.isclose(float(row[k]), summary["peaks"][k], abs_tol=1e-8)
                               for k in ("min_tension_N", "max_tension_N", "tilt_deg", "slew_N_s"))):
                    raise ValueError("Cable replay disagrees with trial")
            if test in local:
                if flags or not 0 < float(row["lower_m2"]) <= float(row["upper_m2"]) <= 1296:
                    raise ValueError("Review local cable route failures before updating area bounds")
                grouped[layout].append(row)
            else:
                if int(row["work"]) != 2 or not math.isclose(float(row["duration_s"]), 37.0714285714):
                    raise ValueError("Changed comparison path")
                comparison.append(dict(layout=layout, test=test, stepMs=step * 1000, flags=flags,
                                       recovery=float(row["settled_s"]) if row["settled_s"] else None,
                                       **{k: round(finite(float(row[k])), 6) for k in
                                          ("tilt_deg", "min_tension_N", "max_tension_N", "slew_N_s", "platform_jerk_m_s3")}))
        if expected or replays:
            raise ValueError("Missing cable cases")
        areas = []
        for layout, group in grouped.items():
            if len({(row["duration_s"], row["work"]) for row in group}) != 1:
                raise ValueError("Inconsistent local route")
            areas.append(dict(layout=layout, passes=int(group[0]["work"]), seconds=float(group[0]["duration_s"]),
                              lower=min(float(r["lower_m2"]) for r in group),
                              upper=max(float(r["upper_m2"]) for r in group),
                              gapMm=1000 * min(float(r["min_cable_gap_m"]) for r in group),
                              margin=min(float(r["min_tension_margin_N"]) for r in group)))
        data["cable"] = dict(areas=areas, comparison=comparison)
if (source / "flotation/envelope").is_dir():
    envelope = read("flotation/envelope/map")
    axis = list(range(37))
    layouts = ("C4F", "C4R", "C4", "C4W")
    shares = (0.7, 0.75, 0.8, 0.85, 0.9)
    expected = {(layout, mu, blade) for layout in layouts for mu in (0, 0.2, 0.4)
                for blade in (0, 100, 150, 250, 500, 550)}
    if (not data.get("cable") or envelope["schema"] != "flotation-envelope-1"
            or envelope["x_m"] != axis or envelope["y_m"] != axis or envelope["z_m"] != 2):
        raise ValueError("Unexpected flotation grid")
    with (source / "flotation/envelope/summary.csv").open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    summaries = {(r["layout"], float(r["mu"]), float(r["blade_N"]), float(r["share"])): r for r in rows}
    if len(rows) != len(summaries) or len(rows) != len(expected) * len(shares):
        raise ValueError("Incomplete flotation summary")
    grid = []
    for layer in envelope["layers"]:
        key = layer["layout"], finite(layer["mu"]), finite(layer["blade_N"])
        expected.remove(key)
        intervals = layer["both"]
        if (len(intervals) != 1369 or layer["geometry_points"] != 1369 - intervals.count(-1)
                or sorted(t["share"] for t in layer["targets"]) != list(shares)):
            raise ValueError("Missing flotation cells or support fractions")
        valid = [v for v in intervals if v not in (-1, None)]
        if any(len(v) != 2 or not 0 <= finite(v[0]) <= finite(v[1]) <= 1 for v in valid):
            raise ValueError("Invalid support interval")
        counts = []
        for t in sorted(layer["targets"], key=lambda x: x["share"]):
            row = summaries[(*key, t["share"])]
            count = sum(lo <= t["share"] <= hi for lo, hi in valid)
            if count != t["both"] or count != int(row["both"]) or int(row["geometry_points"]) != layer["geometry_points"]:
                raise ValueError("Flotation counts disagree")
            counts.append(count)
        grid.append([*key, layer["geometry_points"], *counts])
    if expected:
        raise ValueError("Missing flotation scenarios")
    data["flotation"] = grid
    data["sources"]["flotation"] = stamp(envelope)

# Export only the pass flags for three paired beds at each width and offset.
shift_file = source / "flotation/study/shift.csv"
if shift_file.is_file():
    if "flotation" not in data:
        raise ValueError("Missing flotation study context")
    with shift_file.open(encoding="utf-8-sig") as f:
        trials = list(csv.DictReader(f))
    lookup = {r["id"]: r for r in trials}
    if len(trials) != 126 or len(lookup) != 126:
        raise ValueError("Expected 126 distinct support band trials")
    required = dict(layout="C4W", scenario="cycle_cut", completed="True", blind="True",
                    feedback="True", staged="True")
    fixed = dict(share=.75, anchor_m=6.5, blade_drop_m=.03, nominal_pa=1100, trim_limit_m=.005,
                 shoe_width_m=.4, shoe_y_m=.9, speed_m_s=.2, track_limit_m=.01,
                 dt_s=.001, cell_m=.05, cut_fraction=.45, min_bearing=.7)
    fields = "p50_Pa exponent damping_Pas_m friction shear_m blade_ref_N blade_memory_m edge_N_m".split()
    beds = {"nominal": (1200, 1.2, 3200, .2, .025, 250, .06, 0),
            "corner_106": (850, 1.35, 2200, .3, .015, 320, .035, 75),
            "corner_175": (1550, 1.05, 4200, .3, .015, 320, .095, 75)}
    bands = []
    for width in range(350, 601, 50):
        cells = []
        for shift in range(0, 151, 25):
            flags = []
            for sample, params in beds.items():
                r = lookup[f"{sample}_w{width}_s{shift}"]
                values = dict(fixed, lane_width_m=width / 1000, lane_shift_m=shift / 1000)
                values.update(zip(fields, params, strict=True))
                if (any(r[k] != v for k, v in required.items())
                        or any(finite(float(r[k])) != v for k, v in values.items())
                        or r["events"] is None or r["passed"] != str(not r["events"])):
                    raise ValueError("Unexpected support band conditions or result")
                flags.append(int(r["passed"] == "True"))
            cells.append(flags)
        bands.append([width, cells])
    data["supportBands"] = bands

# Each release method covers the same 7 paths, 5 lengths and 4 blade settings.
# Store only pass indicators, ordered by Y, one-way distance and blade setting.
starts = {"reach": 4.5, "slow": 9, "hanging": 9}
study = source / "flotation/study"
if any((study / (name + ".csv")).is_file() for name in starts):
    if "flotation" not in data:
        raise ValueError("Missing flotation grid")
    methods = []
    blade_cases = (("cycle75", "cycle", .06, 0), ("balanced", "cycle", .03, 0),
                   ("work_cut", "cycle_cut", .03, 0), ("lane50", "cycle_cut", .03, .5))
    for name, duration in starts.items():
        with (study / (name + ".csv")).open(encoding="utf-8-sig") as f:
            trials = list(csv.DictReader(f))
        lookup = {r["id"]: r for r in trials}
        if len(trials) != 140 or len(lookup) != 140:
            raise ValueError("Incomplete landing study")
        fixed = dict(share=.75, anchor_m=6.5, speed_m_s=.2, track_limit_m=.01, travel=1,
                     transfer_s=duration, dt_s=.001, cell_m=.05, cut_fraction=.45,
                     lane_shift_m=0, p50_Pa=1200, friction=.2, blade_ref_N=250)
        outcomes = []
        for y in range(15, 22):
            for distance in (1.8, 3, 4, 5, 6):
                flags = []
                for key, mode, drop, width in blade_cases:
                    r = lookup[f"{key}_y{y}_d{distance}"]
                    values = dict(fixed, origin_x_m=18 + distance / 2, origin_y_m=y,
                                  commanded_distance_m=distance, blade_drop_m=drop, lane_width_m=width)
                    if key != "cycle75":
                        values.update(nominal_pa=1100, trim_limit_m=.005)
                    if (r["layout"] != "C4W" or r["scenario"] != mode
                            or (r.get("hanging") or "False") != str(name == "hanging")
                            or any(float(r.get(k, 0)) != 0 for k in ("approach_s", "blade_entry_N"))
                            or any(r[k] != "True" for k in ("completed", "staged", "feedback"))
                            or any(finite(float(r[k])) != v for k, v in values.items())
                            or r["events"] is None or r["passed"] != str(not r["events"])):
                        raise ValueError("Unexpected landing study parameters or outcome")
                    flags.append(int(r["passed"] == "True"))
                outcomes.append([y, distance, *flags])
        methods.append(outcomes)
    data["landings"] = methods

# Each row contains a path, transfer time, single-contact cap and five pass flags.
entry_file = study / "entry.csv"
if entry_file.is_file():
    if "landings" not in data:
        raise ValueError("Missing landing comparison")
    with entry_file.open(encoding="utf-8-sig") as f:
        trials = list(csv.DictReader(f))
    lookup = {r["id"]: r for r in trials}
    if len(trials) != 480 or len(lookup) != 480:
        raise ValueError("Incomplete blade entry study")
    fixed = dict(anchor_m=6.5, share=.75, speed_m_s=.2, origin_x_m=18.9, commanded_distance_m=1.8,
                 lane_width_m=.5, lane_shift_m=0, blade_drop_m=.03, approach_s=2, cut_fraction=.45,
                 nominal_pa=1100, trim_limit_m=.005, p50_Pa=1200, blade_ref_N=250,
                 track_limit_m=.01, min_bearing=.7, dt_s=.001, cell_m=.05)
    entries = []
    for y in range(15, 19):
        for duration in (7.5, 9, 10):
            for cap in range(24, 53, 4):
                flags = []
                for force in (0, 50, 100, 200, 300):
                    r = lookup[f"y{y}_t{duration}_r{cap}_f{force}"]
                    values = dict(fixed, origin_y_m=y, transfer_s=duration, contact_split=cap / 100,
                                  blade_entry_N=force)
                    if (r["layout"] != "C4W" or r["scenario"] != "cycle_cut"
                            or any(r[k] != "True" for k in ("completed", "blind", "staged", "feedback", "hanging"))
                            or any(finite(float(r[k])) != v for k, v in values.items())
                            or r["events"] is None or r["passed"] != str(not r["events"])
                            or ("jerk" in r["events"].split("|")) != (finite(float(r["max_jerk_m_s3"])) > 1 + 1e-9)):
                        raise ValueError("Unexpected blade entry conditions or result")
                    flags.append(int(r["passed"] == "True"))
                entries.append([y, duration, cap, *flags])
    data["bladeEntry"] = entries

# Public outputs contain group counts and extrema only. Pair the same 64
# material samples across two path locations and two transfer schedules.
strategy_file = study / "strategy.csv"
if strategy_file.is_file():
    if "flotation" not in data:
        raise ValueError("Missing flotation context")
    with strategy_file.open(encoding="utf-8-sig") as f:
        trials = list(csv.DictReader(f))
    lookup = {r["id"]: r for r in trials}
    if len(trials) != 256 or len(lookup) != 256:
        raise ValueError("Incomplete route and timing comparison")
    fixed = dict(anchor_m=6.5, share=.75, speed_m_s=.2, origin_y_m=16, commanded_distance_m=6,
                 travel=1, lane_width_m=.5, lane_shift_m=0, blade_drop_m=.03, approach_s=2,
                 cut_fraction=.45, nominal_pa=1100, trim_limit_m=.005, blade_entry_N=100,
                 track_limit_m=.01, min_bearing=.7, dt_s=.001, cell_m=.05)
    factors = "p50_Pa exponent friction shear_m blade_ref_N blade_memory_m edge_N_m damping_Pas_m".split()
    pairs = {}
    comparison = []
    for key, center, duration in (("traverse", False, 9), ("side14", False, 14),
                                  ("center9", True, 9), ("center14", True, 14)):
        group = []
        for i in range(64):
            r = lookup[f"{key}_{i:03d}"]
            sample = tuple(finite(float(r[k])) for k in factors)
            values = dict(fixed, origin_x_m=18 if center else 21, transfer_s=duration)
            if (r["layout"] != "C4W" or r["scenario"] != ("cycle_center_cut" if center else "cycle_cut")
                    or any(r[k] != "True" for k in ("completed", "hanging", "staged", "feedback", "blind"))
                    or any(finite(float(r[k])) != v for k, v in values.items())
                    or float(r["contact_split"] or .36) != (.28 if duration == 14 else .36)
                    or r["events"] is None or r["passed"] != str(not r["events"])
                    or pairs.setdefault(i, sample) != sample):
                raise ValueError("Invalid or unmatched route comparison")
            group.append(r)
        def extreme(field, choose, scale=1):
            return round(choose(finite(float(r[field])) for r in group) * scale, 3)
        comparison.append([int(center), duration, sum(r["passed"] == "True" for r in group),
                           extreme("min_share", min, 100), extreme("min_tension_N", min),
                           extreme("tracking_m", max, 1000), extreme("max_jerk_m_s3", max)])
    if len(set(pairs.values())) != 64:
        raise ValueError("Duplicate material samples")
    data["routeTiming"] = comparison

# Only the unshifted, 50 mm grid results for the reviewed blade and bed cases.
surface_file = source / "flotation/surface/summary.csv"
if surface_file.is_file():
    if "routeTiming" not in data:
        raise ValueError("Missing center-start comparison")
    with surface_file.open(encoding="utf-8-sig") as f:
        trials = list(csv.DictReader(f))
    lookup = {r["id"]: r for r in trials}
    if len(trials) != 116 or len(lookup) != len(trials):
        raise ValueError("Incomplete swath study")
    surfaces = []
    blades = ("lane500", "lane400", "full", "flush", "up5", "up10", "up15", "up20", "up25")
    for material in ("center14", "center14_32", "center14_09", "center14_33"):
        group = []
        for blade in blades:
            r = lookup[f"{material}_{blade}_p0"]
            numbers = {k: finite(float(r[k])) for k in (
                "phase_x", "phase_y", "area_m2", "net_width_m", "cut_2mm_m2", "cut_10mm_m2",
                "min_share", "set_mean_m", "cut_mean_m", "total_mean_m", "total_max_m",
                "total_sd_m", "mean_blade_depth_m")}
            if (r["material"] != material or r["blade"] != blade
                    or numbers["phase_x"] or numbers["phase_y"] or numbers["area_m2"] != 18
                    or not math.isclose(numbers["net_width_m"], {"lane500": 2, "lane400": 2.2}.get(blade, 3))
                    or not 0 <= numbers["cut_10mm_m2"] <= numbers["cut_2mm_m2"] <= 18 + 1e-8
                    or not 0 <= numbers["min_share"] <= 1
                    or not 0 <= numbers["total_mean_m"] <= numbers["total_max_m"] + 1e-9
                    or not math.isclose(numbers["set_mean_m"] + numbers["cut_mean_m"],
                                        numbers["total_mean_m"], abs_tol=1e-10)
                    or r["events"] is None or r["passed"] != str(not r["events"])):
                raise ValueError("Unexpected swath conditions or result")
            depths = [numbers[k] for k in ("mean_blade_depth_m", "set_mean_m", "cut_mean_m", "total_sd_m")]
            if not all(0 <= v <= .4 for v in depths):
                raise ValueError("Invalid surface depth")
            group.append([int(r["passed"] == "True"), round(100 * numbers["min_share"], 2),
                          round(numbers["cut_10mm_m2"], 2), *[round(1000 * v, 2) for v in depths]])
        surfaces.append(group)
    data["swaths"] = surfaces

# Matched recovery diagnostics. Null means no sustained return by the first turn.
recovery_file = study / "recovery.csv"
if recovery_file.is_file():
    if "routeTiming" not in data:
        raise ValueError("Missing route comparison")
    with recovery_file.open(encoding="utf-8-sig") as f:
        trials = list(csv.DictReader(f))
    lookup = {r["id"]: r for r in trials}
    if len(trials) != 108 or len(lookup) != 108:
        raise ValueError("Incomplete disturbance comparison")
    bed_fields = "p50_Pa exponent friction shear_m blade_ref_N blade_memory_m edge_N_m damping_Pas_m".split()
    materials = {"center14": (1200, 1.2, .2, .025, 250, .06, 0, 3200),
                 "center14_c110": (850, 1.35, .3, .015, 320, .095, 75, 2200),
                 "center14_c175": (1550, 1.05, .3, .015, 320, .095, 75, 4200)}
    fixed = dict(share=.75, origin_x_m=18, origin_y_m=16, anchor_m=6.5, transfer_s=14,
                 speed_m_s=.2, lane_width_m=.5, lane_shift_m=0, blade_drop_m=.03,
                 cut_fraction=.45, cell_m=.05, dt_s=.001, contact_split=.28,
                 onset_s=23.72, release_s=30.558, first_turn_s=36.9, commanded_distance_m=6)
    recovery = []
    for material, params in materials.items():
        grid = []
        for pulse in ("quiet", "roll75", "roll200", "roll300", "roll450", "roll600", "snag2", "snag5", "release"):
            kind = pulse.rstrip("0123456789")
            scenario = "cycle_center_slow" + ("" if kind == "quiet" else "_" + kind) + "_cut"
            values = {**fixed, **dict(zip(bed_fields, params, strict=True))}
            if kind == "roll":
                values["disturbance_Nm"] = int(pulse[4:])
            if kind == "snag":
                values["snag_factor"] = int(pulse[4:])
            rows = []
            for gauge, feedback in ((18, 1), (22, 1), (18, 0), (22, 0)):
                r = lookup[f"{material}_g{gauge}_fb{feedback}_{pulse}"]
                values["shoe_y_m"] = gauge / 20
                if (r["layout"] != "C4W" or r["scenario"] != scenario or r["feedback"] != str(bool(feedback))
                        or any(r[k] != "True" for k in ("completed", "hanging", "staged"))
                        or any(finite(float(r[k])) != v for k, v in values.items())
                        or r["events"] is None or r["passed"] != str(not r["events"])):
                    raise ValueError("Unexpected recovery conditions or outcome")
                times = []
                for channel in ("share", "roll_deg", "position_m", "tensions_N"):
                    value = r[f"settle_{channel}_s"]
                    seconds = None if value == "" else finite(float(value))
                    if seconds is not None and not 0 <= seconds <= 5.8420001:
                        raise ValueError("Invalid settling interval")
                    times.append(None if seconds is None else round(seconds, 3))
                if (None in times) != (r["settle_s"] == ""):
                    raise ValueError("Inconsistent recovery channels")
                rows.append([int(r["passed"] == "True"), round(100 * finite(float(r["min_share"])), 3),
                             round(finite(float(r["min_tension_N"])), 2),
                             round(finite(float(r["max_jerk_m_s3"])), 3), *times])
            grid.append(rows)
        recovery.append(grid)
    data["recovery"] = recovery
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

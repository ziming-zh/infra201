#!/usr/bin/env python3
"""Check a BENCH in both languages with macOS JavaScriptCore, without a browser.

    python3 scripts/bench_check.py inference-quantization
"""
import json
import math
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
HARNESS = r"""
(function (B) {
  function require(ok, what) { if (!ok) throw Error(what); }
  // Check before JSON serialization, which drops undefined and converts NaN to null.
  function valid(value, path) {
    require(value != null && !(typeof value === "number" && !Number.isFinite(value))
      && !(typeof value === "string" && /NaN|undefined|Infinity|\[object Object\]/.test(value)),
      path + " = " + value);
    if (typeof value === "object")
      for (const [k, x] of Object.entries(value)) valid(x, path + "." + k);
  }
  valid(B, "BENCH");
  const cases = [], claims = [], base = B.recipes[0].set;
  function test(state, device, name) {
    const m = B.model(state, device);
    valid(m, name);
    require(m.rows.length === 2, name + " needs two operating points");
    for (const p of B.parts) if (p.id) {
      require(p.choices.includes(state[p.id]), name + " invalid format for " + p.id);
      valid([m.sizes[p.id], B.bytes(m.sizes[p.id])], name + " " + p.id);
      if (!m.stores.some(s => s.id === p.id))
        require(m.sizes[p.id] <= B.limits.part, name + " part exceeds scale");
    }
    const shared = B.parts.filter(p => p.id && !m.stores.some(s => s.id === p.id));
    require(shared.reduce((sum, p) => sum + m.sizes[p.id], 0) <= B.limits.store, name + " shared store exceeds scale");
    for (const s of m.stores) for (const n of s.values) {
      valid(B.bytes(n), name);
      require(n <= B.limits.store, name + " store exceeds scale");
    }
    for (const lane of Object.values(m.lanes || {}))
      for (const [, n] of lane.rows) valid(B.laneValue(n), name);
    for (const r of m.rows) {
      const v = r.view;
      valid([r.total, r.duration, r.fits, r.point.label, r.point.detail, v.headline, v.estimate,
        v.formula, v.fit, v.result, B.time(B.limits.duration), B.bytes(B.limits.total)], name);
      require(r.total > 0 && r.total <= B.limits.total && r.duration > 0 && r.duration <= B.limits.duration,
        name + " budget exceeds scale");
      for (const k of Object.keys(B.kinds))
        valid([r.reads[k], v.breakdown.find(pair => pair[0] === k)[1]], name + " " + k);
    }
    cases.push({name, state, device, rows: m.rows});
    return m;
  }
  B.devices.forEach((gpu, device) => {
    for (const recipe of B.recipes) {
      const state = {...base, ...recipe.set};
      test(state, device, recipe.label);
      // Additive recipes must also work on a non-default starting state.
      for (const extra of B.recipes) if (Object.keys(extra.set).length < Object.keys(base).length)
        test({...state, ...extra.set}, device, recipe.label + " " + extra.label);
    }
    for (const p of B.parts) if (p.id) for (const f of p.choices)
      test({...base, [p.id]: f}, device, p.id + " " + f);
    for (const [name, ids] of B.groups) for (const f of B.parts.find(p => p.id === ids[0]).choices)
      test({...base, ...Object.fromEntries(ids.map(id => [id, f]))}, device, name + " " + f);
  });
  require(B.presets.length >= 2 && B.presets.length <= 3, "expected 2 or 3 presets");
  for (const q of B.presets) {
    require(q.choices.length === 3 && q.choices[q.answer] && q.says && typeof q.check === "function", q.q);
    const m = test({...base, ...B.recipes[q.recipe].set}, q.device, q.q);
    const answer = q.explain(m);
    valid(answer, q.q);
    require(q.check(m) === true, q.says + " " + answer);
    claims.push(q.says + " " + answer);
  }
  return JSON.stringify({cases, claims, config:B.config, devices:B.devices});
})(BENCH);
"""


def direct(config, state, gpu, row):
    """Independent tensor counts. Do not use BENCH.parts, measure or its byte table."""
    c = config
    h, d, n = c["hidden"], c["head"], c["layers"]
    b, t = row["point"]["batch"], row["point"]["ctx"]
    width = {"b": 2, "f": 1, "i": 4 / 8 + c["scale"] / c["group"]}
    size = {key: width[fmt] for key, fmt in state.items()}
    proj = h * d * (c["query"] * (size["q"] + size["o"]) + c["kv"] * (size["k"] + size["v"]))
    mlp = h * c["intermediate"] * (size["gate"] + size["up"] + size["down"])
    norms = (2 * n + 1) * h * width["b"]
    shared = n * (proj + mlp) + norms + h * c["vocab"] * size["head"]
    stored = shared + h * c["vocab"] * size["emb"]
    kv = 2 * n * c["kv"] * d * t * size["cache"]
    reads = {"w": shared + b * h * size["emb"], "k": b * kv, "a": b * h * size["act"]}
    for key, expected in dict(reads, total=sum(reads.values())).items():
        actual = row["total"] if key == "total" else row["reads"][key]
        if not math.isclose(expected, actual, rel_tol=0.01):
            raise ValueError(f"{key} expected {expected} bytes, got {actual}")
    capacity = max(0, math.floor((gpu["mem"] - stored) / kv))
    if capacity != row["capacity"] or row["fits"] != (capacity >= b):
        raise ValueError(f"expected room for {capacity} requests")
    seconds = reads["k"] / (gpu["bw"] * c["bandwidth"]) + max(
        reads["w"] / (gpu["bw"] * c["bandwidth"]), row["math"])
    if not math.isclose(seconds, row["duration"]):
        raise ValueError(f"expected {seconds} s per step")


def check(slug, zh):
    js = "\n".join([f"const ZH = {json.dumps(zh)};",
                    (ROOT / "templates/lab-pure.js").read_text(encoding="utf-8"),
                    (ROOT / "sources" / slug / "bench.js").read_text(encoding="utf-8"), HARNESS])
    r = subprocess.run(["osascript", "-l", "JavaScript"], input=js, text=True,
                       capture_output=True, timeout=60)
    if r.returncode or not r.stdout.strip():
        raise RuntimeError(r.stderr.strip() or "no result from osascript")
    result = json.loads(r.stdout)
    if slug == "inference-quantization":
        for case in result["cases"]:
            gpu = result["devices"][case["device"]]
            for row in case["rows"]:
                try:
                    direct(result["config"], case["state"], gpu, row)
                except ValueError as err:
                    raise ValueError(f"{case['name']} {gpu['label']} {row['point']['label']} {err}") from err
    for claim in result["claims"]:
        print("  ok", claim)
    print(f"  ok {len(result['cases'])} configurations × 2 operating points")


def main(slugs):
    failed = False
    for slug in slugs:
        for zh in (False, True):
            print(f"{slug} [{'zh' if zh else 'en'}]")
            try:
                check(slug, zh)
            except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.TimeoutExpired) as err:
                failed = True
                print("  FAIL", err)
    print("FAILED" if failed else "all checks passed")
    return int(failed)


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--all"]:
        args = sorted(p.parent.name for p in (ROOT / "sources").glob("*/bench.js"))
    if not args:
        sys.exit(__doc__)
    sys.exit(main(args))

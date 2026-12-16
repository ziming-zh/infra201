#!/usr/bin/env python3
"""Check each policy, prediction and paired preset in both languages, without a browser.

  python3 scripts/trajectory_check.py agent-loop
  python3 scripts/trajectory_check.py --all
"""
import json
import pathlib
import subprocess
import sys

sys.dont_write_bytecode = True
from lab import chapter, kind

ROOT = pathlib.Path(__file__).resolve().parent.parent

HARNESS = r"""
(function () {
  const T = TRAJECTORY, results = [], errors = [], defaults = {};
  function require(ok, message) { if (!ok) throw Error(message); }
  function check(label, fn) {
    try { fn(); } catch (e) { errors.push(label + ": " + String(e)); }
  }
  // Inspect before stringifying. JSON would hide undefined values and convert NaN to null.
  function inspect(x, at) {
    require(x !== undefined, at + " is undefined");
    if (typeof x === "number") require(Number.isFinite(x), at + " is " + x);
    if (typeof x === "string") require(!/NaN|undefined|Infinity|\[object Object\]/.test(x), at + " contains " + x);
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) inspect(x[i], at + "[" + i + "]");
    } else if (x && typeof x === "object") {
      for (const k of Object.keys(x)) inspect(x[k], at + "." + k);
    }
  }
  function copy(...items) {
    inspect(items, "text");
    for (const s of items) require(typeof s === "string" && s.trim(), "missing text");
  }
  function question(q, t, turns) {
    copy(q.ask, ...q.options);
    require(q.options.length === 3 && new Set(q.options).size === 3, "need three distinct choices");
    const actual = q.resolve(t, turns);
    require([0, 1, 2].includes(q.answer) && q.answer === actual,
      q.ask + " gives " + q.answer + ", run gives " + actual);
  }
  const ctx = new Proxy({}, {
    get(o, key) { return (...args) => inspect(args, "canvas." + String(key)); },
    set(o, key, value) { inspect(value, String(key)); return true; }
  });
  const colors = {ink2:"ink", ink3:"ink", fill:"fill", line2:"line", blue:"blue", orange:"orange", red:"red"};
  function validate(p) {
    const turns = T.run({...p}, T.seed);
    inspect(turns, "run");
    require(turns.length && turns[0].judge, "missing prediction");
    require(turns.slice(1).some(t => t.judge), "missing judgment before a key turn");
    require(JSON.stringify(turns) === JSON.stringify(T.run({...p}, T.seed)), "replay differs");
    let end = 0, calls = 0, limit = 0;
    turns.forEach((t, i) => {
      copy(t.model, t.artifact, t.outcome, ...t.lines, ...t.chips, T.result(t, i + 1));
      require(t.lines.length && t.chips.length, "empty terminal or environment");
      require(Number.isInteger(t.tokens) && t.tokens >= 0, "invalid token count");
      require(Number.isFinite(t.end) && t.end >= end, "invalid end on turn " + (i + 1));
      for (const s of t.spans) {
        copy(s.label);
        require(["wait","call","fail"].includes(s.kind), "unknown span kind " + s.kind);
        require(Number.isFinite(s.t0) && Number.isFinite(s.t1) && s.t0 >= end && s.t1 >= s.t0 && s.t1 <= t.end,
          "bad span on turn " + (i + 1) + " " + JSON.stringify(s));
        if (s.kind !== "wait") calls++;
      }
      require(t.calls === calls, "inconsistent tool count");
      if (t.judge) question(t.judge, t, turns);
      end = t.end; limit = Math.max(limit, 4 * niceStep(end / 4));
      for (const width of [120, 330, 700])
        drawTrajectory(ctx, width, 16 + 18 * Math.max(1, t.spans.length), t.spans, limit, colors, width === 120);
    });
    const last = turns[turns.length - 1];
    results.push({p, turns: turns.length, calls, tokens: last.tokens, seconds: +end.toFixed(2), outcome: last.outcome});
  }
  let policies = [{}];
  check("contract", () => {
    inspect(T, "TRAJECTORY"); copy(T.lede, T.input, T.fine);
    for (const node of MAP) copy(node.id, node.label);
    require(Number.isInteger(T.seed) && T.questions.length && T.controls.length, "missing seed, questions or controls");
    T.how.forEach(pair => copy(pair[0], pair[1]));
    for (const id of HERE) require(MAP.some(m => m.id === id), "unknown map stage " + id);
    for (const c of T.controls) {
      copy(c.id, c.label);
      require(!(c.id in defaults) && c.options.length === 2 && c.options[0][0] !== c.options[1][0], "invalid toggle " + c.id);
      defaults[c.id] = c.options[0][0];
      const next = [];
      for (const [v, label] of c.options) {
        copy(label);
        for (const p of policies) next.push({...p, [c.id]: v});
      }
      policies = next;
    }
  });
  for (const p of policies) check(JSON.stringify(p), () => validate(p));
  T.questions.forEach((q, i) => check("preset " + i, () => {
    copy(q.k, q.q, q.claim);
    const p = {...defaults, ...q.set}, c = T.controls.find(c => c.id === q.compare);
    require(c && policies.some(x => JSON.stringify(x) === JSON.stringify(p)), "invalid preset settings");
    const pair = c.options.map(([v]) => T.run({...p, [c.id]: v}, T.seed));
    require(q.check(...pair) === true, "claim failed: " + q.claim);
  }));
  return JSON.stringify({results, errors, presets: T.questions.length});
})();
"""


def check(slug, zh):
    _, _, topic, entry = chapter(slug)
    if not kind(slug) or kind(slug)[0] != "trajectory":
        raise ValueError("lab.py did not select trajectory")
    nodes = [{"id": n["id"], "label": n["label_zh" if zh else "label"]} for n in topic["map"]["nodes"]]
    here = entry.get("where", {}).get("nodes", [])
    js = [f"const ZH = {json.dumps(zh)}, MAP = {json.dumps(nodes)}, HERE = {json.dumps(here)};"]
    for path in ("templates/lab-pure.js", f"sources/{slug}/trajectory.js", "templates/trajectory-kit.js"):
        js.append((ROOT / path).read_text(encoding="utf-8"))
    r = subprocess.run(["osascript", "-l", "JavaScript", "-"], input="\n".join(js + [HARNESS]),
                       capture_output=True, text=True, timeout=30)
    if r.returncode or not r.stdout.strip():
        raise ValueError(r.stderr.strip() or "no output from osascript")
    return json.loads(r.stdout)


def main(slugs):
    failed = False
    for slug in slugs:
        baseline = None
        for zh in (False, True):
            tag = f"{slug} [{'zh' if zh else 'en'}]"
            try:
                res = check(slug, zh)
                if not zh:
                    baseline = res["results"]
                    for row in baseline:
                        print(tag, row)
                elif baseline is not None and res["results"] != baseline:
                    res["errors"].append("policy totals differ between languages")
                for error in res["errors"]:
                    print("FAIL", tag, error)
                if res["errors"]:
                    failed = True
                else:
                    print(f"ok   {tag} {len(res['results'])} policies, {res['presets']} presets")
            except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
                print("FAIL", tag, exc)
                failed = True
    return int(failed)


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--all"]:
        args = sorted(p.parent.name for p in (ROOT / "sources").glob("*/trajectory.js"))
    if not args:
        sys.exit("usage: trajectory_check.py <slug> [more slugs] | --all")
    sys.exit(main(args))

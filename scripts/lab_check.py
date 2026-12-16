#!/usr/bin/env python3
"""Run an episode's live simulation headless and check what its questions claim.

  python3 scripts/lab_check.py kv-cache-size [more slugs]
  python3 scripts/lab_check.py --all

It runs templates/lab-pure.js and sources/<slug>/lab.js in macOS's JavaScript engine (osascript -l JavaScript),
with no page. For every question it applies the question's settings, then each check in its chain
({set, run, expect, says, then}), exactly as a reader would change one control after another, and runs it with
three seeds: every expect must hold for all three. Then it runs random settings and calls flow, verdict, metrics,
formula, chart.sample and zoom.draw (on a stub canvas, at 330 and 700 px) on each, failing on an exception, a NaN
coordinate, NaN or "undefined" in any text, or a flow stage that isn't on the chapter's map; and it times
advance() at the heaviest settings: one frame at the fastest speed must take under 8 ms on average.
Exit status 1 if anything fails. Both languages are checked (ZH false, then true)."""
import json, pathlib, subprocess, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lab import chapter

ROOT = pathlib.Path(__file__).resolve().parent.parent
HARNESS = r"""
(function () {   // a scope of its own, so no name here clashes with one in lab.js
/* a canvas that draws nothing but notices NaN coordinates and NaN or undefined text */
function stubCtx(bad) {
  const st = {};
  return new Proxy(st, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === "measureText") return s => ({ width: String(s).length * 6.5 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      return (...a) => { for (const x of a) { if (typeof x === "number" && Number.isNaN(x)) bad.push(k + "(NaN)"); if (typeof x === "string" && /NaN|undefined/.test(x)) bad.push(k + "(" + x + ")"); } };
    },
    set(o, k, v) { if (typeof v === "string" && /NaN|undefined/.test(v)) bad.push(String(k) + "=" + v); o[k] = v; return true; }
  });
}
const PAL = {}; for (const n of ["ink", "ink2", "ink3", "line", "line2", "fill", "paper", "panel", "grid", "blue", "blueSoft", "blueInk", "orange", "orangeSoft", "green", "greenSoft", "red", "redSoft", "amber", "amberSoft"]) PAL[n] = "#808080";
PAL.req = ["#1", "#2", "#3", "#4", "#5"];
const KIT = { round(g, x, y, w, h) { g.beginPath(); g.rect(x, y, w, h); }, clip: (g, s) => s, lines: (g, s) => [s], col: n => "#808080" };
const IDS = MAP.map(m => m.id);
function drawn(v, p) {   // the close-up at a phone width and a desktop width
  const bad = [];
  for (const w of [330, 700]) { try { LAB.zoom.draw(stubCtx(bad), w, LAB.zoom.height || 190, PAL, v, p, KIT); } catch (e) { bad.push("zoom.draw threw " + e); } }
  return bad.length ? "zoom: " + [...new Set(bad)].slice(0, 5).join(", ") : "";
}
function shape() {   // what the page reads from LAB
  const miss = [];
  for (const k of ["lede", "start", "flowTitle", "fine", "makeSim", "flow", "verdict", "metrics"]) if (!LAB[k]) miss.push(k);
  if (!LAB.controls || !LAB.controls.length) miss.push("controls");
  if (!LAB.questions || LAB.questions.length < 2 || LAB.questions.length > 3) miss.push("2-3 questions");
  if (!LAB.how || LAB.how.length < 4 || LAB.how.length > 7) miss.push("4-7 how steps");
  if (!LAB.chart || !LAB.chart.title || !LAB.chart.series || !LAB.chart.sample) miss.push("chart.title/series/sample");
  if (!LAB.zoom || !LAB.zoom.draw || !LAB.zoom.caption || !LAB.zoom.legend) miss.push("zoom.draw/caption/legend");
  if (LAB.enter && !IDS.includes(LAB.enter)) miss.push("enter " + LAB.enter + " is not a map node");
  for (const c of LAB.controls || []) { if (!c.id || !c.type || c.value === undefined || !c.label) miss.push("control " + (c.id || "?") + " needs id, type, label, value"); }
  for (const q of LAB.questions || []) { if (!q.k || !q.q || !q.try || !q.ans || !q.set) miss.push("question needs k, q, set, try, ans: " + (q.q || "?")); if (!q.checks || !q.checks.length || !q.checks[0].then) miss.push("question needs a check chain with at least one change (then): " + (q.q || "?")); }
  return miss;
}
function defaults() { const p = {}; for (const c of LAB.controls) p[c.id] = c.value; p.speed = LAB.speed || 4; return p; }
const valuesOf = c => c.type === "range" ? c.steps : c.type === "check" ? [false, true] : c.options.map(o => o[0]);
function bad(x) { const s = typeof x === "string" ? x : JSON.stringify(x); return /NaN|undefined|\[object/.test(s); }
function touch(v, p) {   // everything the page would call on this state
  const out = [];
  const F = LAB.flow(v, p); for (const k in F) { if (!IDS.includes(k)) out.push("undefined map node " + k); out.push(F[k].text, F[k].count, F[k].gauge, F[k].gaugeLabel); }
  const d = LAB.verdict(v, p); out.push(d.head, d.text);
  for (const m of LAB.metrics(v, p)) out.push(...m);
  if (LAB.formula) out.push(LAB.formula(p, v));
  out.push(LAB.zoom.caption(p, v)); if (LAB.zoom.note) out.push(LAB.zoom.note(p, v));
  for (const c of LAB.controls) if (c.hint) out.push(c.hint(p));
  const s = LAB.chart.sample(v, p); for (const k of LAB.chart.series.map(x => x.key)) out.push(s[k]);
  if (LAB.chart.ticks) for (const [t] of LAB.chart.ticks(v, p)) if (!isFinite(t)) out.push("tick at " + t);
  /* a field may be left out (undefined); a number may not be NaN and no text may show NaN or undefined */
  const probs = out.filter(x => x !== undefined && (typeof x === "number" ? Number.isNaN(x) : bad(String(x))));
  const z = drawn(v, p); if (z) probs.push(z);
  if (LAB.metrics(v, p).length !== 4) probs.push("metrics must have 4 entries");
  return probs.length ? JSON.stringify(probs.slice(0, 8)) : "";
}
function runFor(sim, sec, p) { const dt = (p.speed || 4) / 60; let t = 0; while (t < sec) { sim.advance(dt); t += dt; } }
const results = { questions: [], smoke: [], timing: null, errors: shape() };
LAB.questions.forEach((q, qi) => {
  for (const seed of [11, 22, 33]) {
    let p = Object.assign(defaults(), q.set, { seed, speed: q.speed || LAB.speed || 4 }), sim;   // the question's own speed sets the frame size
    try { sim = LAB.makeSim(Object.assign({}, p)); } catch (e) { results.errors.push(`q${qi} makeSim: ${e}`); continue; }
    let chk = q.checks && q.checks[0], step = 0;
    if (!chk) results.errors.push(`q${qi} has no checks`);
    while (chk) {
      try {
        if (chk.set && step > 0) for (const k in chk.set) { p = Object.assign({}, p, { [k]: chk.set[k] }); sim.set(Object.assign({}, p), k); }
        else if (chk.set) { p = Object.assign(p, chk.set); sim = LAB.makeSim(Object.assign({}, p)); }
        runFor(sim, chk.run, p);
        const v = sim.view(), ok = !!chk.expect(v, p), probe = LAB.probe ? LAB.probe(v, p) : null;
        results.questions.push({ q: qi, seed, step, ok, says: chk.says, t: Math.round(sim.t), probe, text: touch(v, p) });
        if (seed === 11 && step === 0) { try { const a = q.ans(p, v); if (bad(a) || !a) results.errors.push(`q${qi} answer text: ${a}`); } catch (e) { results.errors.push(`q${qi} ans: ${e}`); } }
      } catch (e) { results.errors.push(`q${qi} step ${step}: ${e} ${e.stack || ""}`.slice(0, 400)); break; }
      chk = chk.then; step++;
    }
  }
});
const R = makeRng(7);
for (let i = 0; i < 40; i++) {
  const p = defaults(); p.seed = 100 + i;
  for (const c of LAB.controls) { const a = valuesOf(c); p[c.id] = a[Math.floor(R() * a.length)]; }
  try {
    const sim = LAB.makeSim(Object.assign({}, p)); runFor(sim, 90, p);
    const c = LAB.controls[Math.floor(R() * LAB.controls.length)], a = valuesOf(c), p2 = Object.assign({}, p, { [c.id]: a[Math.floor(R() * a.length)] });
    sim.set(Object.assign({}, p2), c.id); runFor(sim, 60, p2);
    const t = touch(sim.view(), p2); if (t) results.smoke.push({ p: p2, text: t });
  } catch (e) { results.smoke.push({ p, error: String(e) + " " + (e.stack || "").slice(0, 300) }); }
}
/* the heaviest setting for each control, at the fastest speed: one frame of advance() must stay cheap */
{
  const p = defaults(); for (const c of LAB.controls) { const a = valuesOf(c); p[c.id] = c.heavy !== undefined ? c.heavy : a[a.length - 1]; }
  p.seed = 5; const fast = Math.max(...(LAB.speeds || [1, 4, 16]));
  let worst = 0;
  for (const set of [p, ...LAB.questions.map(q => Object.assign(defaults(), q.set, { seed: 5 }))]) {
    try {
      const sim = LAB.makeSim(Object.assign({}, set)); runFor(sim, 60, set);
      const t0 = Date.now(); for (let k = 0; k < 120; k++) { sim.advance(fast / 60); sim.view(); } const ms = (Date.now() - t0) / 120;
      worst = Math.max(worst, ms);
    } catch (e) { results.errors.push("timing: " + e); }
  }
  results.timing = Math.round(worst * 100) / 100;
}
return JSON.stringify(results);
})();
"""


def check(slug, zh):
    cat, e, spec, c = chapter(slug)
    nodes = [{"id": n["id"], "label": n["label_zh" if zh else "label"]} for n in spec["map"]["nodes"]]
    js = f"const ZH = {'true' if zh else 'false'};\nconst MAP = {json.dumps(nodes, ensure_ascii=False)}, HERE = {json.dumps(c.get('where', {}).get('nodes', []))};\n" + (ROOT / "templates/lab-pure.js").read_text(encoding="utf-8") + "\n" \
         + (ROOT / "sources" / slug / "lab.js").read_text(encoding="utf-8") + "\n" + HARNESS
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    for attempt in (1, 2):   # a heavily loaded machine now and then returns nothing: try once more
        r = subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, timeout=900)
        if r.returncode:
            break
        try:
            res = json.loads(r.stdout)
        except ValueError:
            res = None
        if isinstance(res, dict):
            pathlib.Path(f.name).unlink()
            return res, None
    pathlib.Path(f.name).unlink()
    return None, (r.stderr.strip() or "no result from osascript: " + r.stdout.strip()[:200])[-1500:]


def main(slugs):
    failed = False
    for slug in slugs:
        for zh in (False, True):
            res, err = check(slug, zh)
            tag = f"{slug} [{'zh' if zh else 'en'}]"
            if err:
                print(f"FAIL {tag}: {err}"); failed = True; continue
            bad = [q for q in res["questions"] if not q["ok"] or q["text"]]
            if not zh or bad or res["errors"] or res["smoke"]:
                for q in res["questions"]:
                    if zh and q["ok"] and not q["text"]:
                        continue
                    mark = "ok  " if q["ok"] and not q["text"] else "FAIL"
                    print(f"{mark} {tag} q{q['q']} seed {q['seed']} step {q['step']} t={q['t']}s: {q['says']}" + (f"  {q['probe']}" if q["probe"] else "") + (f"  text: {q['text']}" if q["text"] else ""))
            for e in res["errors"]:
                print(f"FAIL {tag}: {e}")
            for s in res["smoke"]:
                print(f"FAIL {tag} smoke: {json.dumps(s, ensure_ascii=False)[:400]}")
            slow = res["timing"] is not None and res["timing"] > 8
            print(f"{'FAIL' if slow else 'ok  '} {tag} one frame at top speed: {res['timing']} ms")
            failed |= bool(bad or res["errors"] or res["smoke"] or slow)
    print("FAILED" if failed else "all checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--all"]:
        args = sorted(p.parent.name for p in (ROOT / "sources").glob("*/lab.js"))
    sys.exit(main(args))

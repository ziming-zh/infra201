#!/usr/bin/env python3
"""Run an episode's on-call console headless and check what its questions claim.

  python3 scripts/console_check.py retry-cost [more slugs]
  python3 scripts/console_check.py --all

It runs templates/lab-pure.js and sources/<slug>/console.js in macOS's JavaScript engine (osascript -l JavaScript),
with no page, window by window as templates/console-kit.js does: scrape, summary over the last `recent` windows,
alerts through alertStep. For every question it applies the question's settings, then each check in its chain
({set, run (windows), expect(A), says, then}), with three seeds: every expect must hold for all three. Each
question's pauses must fire at least once along the chain. Then it runs random settings and calls result, mapText,
sample, logs and traces on each window, failing on an exception, NaN or "undefined" in any text, a map label for a
node or edge that isn't on the map, more than 6 log lines or 3 traces in a window, or a trace span that ends before
it starts. It times one window at the heaviest settings (under 25 ms). Both languages are checked."""
import json, pathlib, subprocess, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lab import chapter

ROOT = pathlib.Path(__file__).resolve().parent.parent
HARNESS = r"""
(function () {
const CO = CONSOLE, WIN = CO.window || 1, RECENT = CO.recent || 10;
const IDS = new Set([...CO.map.nodes.map(n => n.id), ...CO.map.edges.map(e => e.id)]);
const valuesOf = c => c.type === "range" ? c.steps : c.options.map(o => o[0]);
function defaults() { const p = {}; for (const c of CO.controls) p[c.id] = c.value; return p; }
function bad(x) { const s = typeof x === "string" ? x : JSON.stringify(x); return /NaN|undefined|\[object/.test(s); }
function shape() {
  const miss = [];
  for (const k of ["lede", "start", "mapTitle", "panelTitle", "fine", "makeSim", "summary", "result", "mapText", "sample", "logs", "traces"]) if (!CO[k]) miss.push(k);
  if (!CO.questions || CO.questions.length < 2 || CO.questions.length > 3) miss.push("2-3 questions");
  if (!CO.how || CO.how.length < 4 || CO.how.length > 7) miss.push("4-7 how steps");
  if (!CO.panels || CO.panels.length < 2 || CO.panels.length > 5) miss.push("2-5 panels");
  if (!CO.alerts || !CO.alerts.length) miss.push("alerts");
  for (const q of CO.questions || []) {
    if (!q.k || !q.q || !q.try || !q.ans || !q.set || !q.predict) miss.push("question needs k, q, set, predict, try, ans: " + (q.q || "?"));
    else if (!(q.predict.answer >= 0 && q.predict.answer < q.predict.options.length) || q.predict.options.length !== 3) miss.push("predict needs 3 options and an answer: " + q.q);
    if (!q.checks || !q.checks.length || !q.checks[0].then) miss.push("question needs a check chain of 2 or more steps: " + q.q);
  }
  return miss;
}
function Run(p) {   // the page's loop without the page
  const r = { p, sim: CO.makeSim(Object.assign({}, p)), Ws: [], AL: {}, A: null, W: null, fired: new Set(), probs: [] };
  r.window = q => {
    r.sim.advance(WIN); const W = r.sim.scrape(); r.W = W; r.Ws.push(W); if (r.Ws.length > RECENT) r.Ws.shift();
    const A = CO.summary(r.Ws, r.p); A.alerts = {};
    for (const a of CO.alerts) { const [st] = alertStep(r.AL[a.id], !!a.test(W, r.p), a); r.AL[a.id] = st; A.alerts[a.id] = st.state; }
    r.A = A;
    if (q && q.pauses) q.pauses.forEach((z, k) => { if (!r.fired.has(k) && z.when(A, W, r.p)) { r.fired.add(k); const s = typeof z.say === "function" ? z.say(A, W, r.p) : z.say; if (bad(s)) r.probs.push("pause text: " + s); } });
  };
  r.set = (k, v) => { r.p = Object.assign({}, r.p, { [k]: v }); r.sim.set(Object.assign({}, r.p), k); };
  return r;
}
function touch(r) {   // everything the page would read from this window
  const out = [], probs = [], A = r.A, W = r.W, p = r.p;
  const res = CO.result(A, p); out.push(res.head, res.text);
  const T = CO.mapText(A, W, p); for (const k in T) { if (!IDS.has(k)) probs.push("map text for unknown id " + k); out.push(T[k]); }
  const s = CO.sample(W, p); for (const pa of CO.panels) { for (const se of pa.series) if (!(se.key in s)) probs.push("sample lacks " + se.key); if (pa.head) out.push(pa.head(W, p)); if (pa.lines) for (const l of pa.lines(p)) { out.push(l.label); if (!isFinite(l.v)) probs.push("line " + l.label); } }
  for (const a of CO.alerts) out.push(a.value(W, p));
  const L1 = CO.logs(W, p); if (L1.length > 6) probs.push(L1.length + " log lines"); for (const l of L1) { out.push(l.text, l.note); if (!(l.n > 0)) probs.push("log count " + l.n); }
  const TR = CO.traces(W, p); if (TR.length > 3) probs.push(TR.length + " traces");
  for (const t of TR) {
    out.push(t.rule, t.id); if (!isFinite(t.end)) probs.push("trace end " + t.end);
    for (const x of t.rows) out.push(x.label);
    for (const sp of t.spans) { if (!(isFinite(sp.t0) && isFinite(sp.t1) && sp.t1 >= sp.t0 - 1e-6)) probs.push(`span ${sp.kind} ${sp.t0}-${sp.t1}`); if (!IDS.has(sp.at)) probs.push("span at " + sp.at); }
    for (const x of t.say) out.push(x.text);
  }
  for (const c of CO.controls) { if (c.hint) out.push(c.hint(p)); if (c.annot) out.push(c.annot(p[c.id], p)); }
  for (const x of out) if (x !== undefined && (typeof x === "number" ? Number.isNaN(x) : bad(String(x)))) probs.push(String(x).slice(0, 80));
  return probs.length ? JSON.stringify([...new Set(probs)].slice(0, 8)) : "";
}
const results = { questions: [], smoke: [], timing: null, errors: shape() };
CO.questions.forEach((q, qi) => {
  for (const seed of [11, 22, 33]) {
    let r, chk = q.checks && q.checks[0], step = 0;
    try { r = Run(Object.assign(defaults(), q.set, { seed })); } catch (e) { results.errors.push(`q${qi} makeSim: ${e}`); continue; }
    while (chk) {
      try {
        if (step > 0 && chk.set) for (const k in chk.set) r.set(k, chk.set[k]);
        for (let i = 0; i < chk.run; i++) r.window(q);
        const ok = !!chk.expect(r.A, r.p), A = r.A;
        results.questions.push({ q: qi, seed, step, ok, says: chk.says, t: Math.round(r.sim.t),
          probe: { cpr: +(+A.cpr).toFixed(2), onTime: +(+A.onTime).toFixed(2), failed: +(+A.failed).toFixed(2), retry: +(+A.retryShare).toFixed(2), busy: +(+A.busyOld).toFixed(2), alerts: A.alerts },
          text: touch(r) });
        if (seed === 11 && step === 0) { const a = q.ans(r.p, r.A); if (!a || bad(a)) results.errors.push(`q${qi} answer text: ${a}`); }
      } catch (e) { results.errors.push(`q${qi} step ${step}: ${e} ${e.stack || ""}`.slice(0, 400)); break; }
      chk = chk.then; step++;
    }
    if (q.pauses && seed === 11) q.pauses.forEach((z, k) => { if (!r.fired.has(k)) results.errors.push(`q${qi} pause ${k} never fired along the checks`); });
    if (r.probs.length) results.errors.push(`q${qi}: ` + r.probs.slice(0, 3).join("; "));
  }
});
const R = makeRng(7);
for (let i = 0; i < 30; i++) {
  const p = defaults(); p.seed = 100 + i;
  for (const c of CO.controls) { const a = valuesOf(c); p[c.id] = a[Math.floor(R() * a.length)]; }
  try {
    const r = Run(p); for (let k = 0; k < 40; k++) r.window();
    let t = touch(r); if (t) results.smoke.push({ p, text: t });
    const c = CO.controls[Math.floor(R() * CO.controls.length)], a = valuesOf(c); r.set(c.id, a[Math.floor(R() * a.length)]);
    for (let k = 0; k < 30; k++) r.window();
    t = touch(r); if (t) results.smoke.push({ p: r.p, text: t });
  } catch (e) { results.smoke.push({ p, error: String(e) + " " + (e.stack || "").slice(0, 300) }); }
}
{
  let worst = 0;
  const heavy = defaults(); for (const c of CO.controls) { const a = valuesOf(c); heavy[c.id] = c.heavy !== undefined ? c.heavy : a[a.length - 1]; }
  for (const set of [heavy, ...CO.questions.map(q => Object.assign(defaults(), q.set))]) {
    try {
      const r = Run(Object.assign({}, set, { seed: 5 })); for (let k = 0; k < 40; k++) r.window();
      const t0 = Date.now(); for (let k = 0; k < 20; k++) { r.window(); CO.traces(r.W, r.p); CO.logs(r.W, r.p); } worst = Math.max(worst, (Date.now() - t0) / 20);
    } catch (e) { results.errors.push("timing: " + e); }
  }
  results.timing = Math.round(worst * 10) / 10;
}
return JSON.stringify(results);
})();
"""


def check(slug, zh):
    cat, e, spec, c = chapter(slug)
    nodes = [{"id": n["id"], "label": n["label_zh" if zh else "label"]} for n in spec["map"]["nodes"]]
    js = (f"const ZH = {'true' if zh else 'false'};\nconst MAP = {json.dumps(nodes, ensure_ascii=False)}, HERE = {json.dumps(c.get('where', {}).get('nodes', []))};\n"
          + (ROOT / "templates/lab-pure.js").read_text(encoding="utf-8") + "\n"
          + (ROOT / "sources" / slug / "console.js").read_text(encoding="utf-8") + "\n" + HARNESS)
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    r = subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, timeout=900)
    pathlib.Path(f.name).unlink()
    try:
        return json.loads(r.stdout), None
    except ValueError:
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
            for q in res["questions"]:
                if zh and q["ok"] and not q["text"]:
                    continue
                mark = "ok  " if q["ok"] and not q["text"] else "FAIL"
                print(f"{mark} {tag} q{q['q']} seed {q['seed']} step {q['step']} t={q['t']}s: {q['says']}  {json.dumps(q['probe'])}" + (f"  text: {q['text']}" if q["text"] else ""))
            for e in res["errors"]:
                print(f"FAIL {tag}: {e}")
            for s in res["smoke"]:
                print(f"FAIL {tag} smoke: {json.dumps(s, ensure_ascii=False)[:400]}")
            slow = res["timing"] is not None and res["timing"] > 25
            print(f"{'FAIL' if slow else 'ok  '} {tag} one window at the heaviest settings: {res['timing']} ms")
            failed |= bool(bad or res["errors"] or res["smoke"] or slow)
    print("FAILED" if failed else "all checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--all"]:
        args = sorted(p.parent.name for p in (ROOT / "sources").glob("*/console.js"))
    sys.exit(main(args))

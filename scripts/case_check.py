#!/usr/bin/env python3
"""Walk an episode's investigation board headless and check what its steps claim.

  python3 scripts/case_check.py loss-replay [more slugs]
  python3 scripts/case_check.py --all

It runs templates/lab-pure.js and sources/<slug>/case.js in macOS's JavaScript engine (osascript -l JavaScript),
with no page. For every walk in CASE.walks it starts the walk's case, then runs each [step, picks, pass] in order,
as a reader would: a step can run only once every step before it has passed, every pick must be one of the step's
options, and the step's run must pass exactly when the walk says. Every case needs a walk that solves it (its last
step passes), and every step needs at least one walk where some pick does not pass, so each step has a wrong turn.
After every run it calls evidence.draw (on a stub canvas, at 330 and 760 px), every panel that shows, CASE.solved
and the step's result, failing on an exception, a NaN coordinate, or NaN, "undefined" or "[object" in any text.
Exit status 1 if anything fails. Both languages are checked (ZH false, then true)."""
import json, pathlib, subprocess, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lab import chapter
from lab_check import HARNESS as LAB_HARNESS

ROOT = pathlib.Path(__file__).resolve().parent.parent
STUB = LAB_HARNESS[LAB_HARNESS.index("function stubCtx"):LAB_HARNESS.index("const IDS")]   # the stub canvas, palette and kit helpers
HARNESS = "(function () {\n" + STUB + r"""
PAL.greenInk = PAL.redInk = PAL.amberInk = "#808080";
const errors = [], log = [];
function bad(x) { const s = typeof x === "string" ? x : JSON.stringify(x); return x === undefined || /NaN|undefined|\[object/.test(s); }
function look(S, open, reached, where) {   // everything the page draws for this state
  const b = [];
  for (const w of [330, 760]) {
    const h = typeof CASE.evidence.height === "function" ? CASE.evidence.height(w) : CASE.evidence.height || 260;
    try { CASE.evidence.draw(stubCtx(b), w, h, PAL, S, KIT, 1); CASE.evidence.draw(stubCtx(b), w, h, PAL, S, KIT, .3); } catch (e) { b.push("evidence.draw threw " + e); }
  }
  if (b.length) errors.push(where + " evidence: " + [...new Set(b)].slice(0, 4).join(", "));
  for (const p of CASE.panels || []) {
    let on; try { on = p.show(S, open, reached); } catch (e) { errors.push(where + " panel.show threw " + e); continue; }
    if (!on) continue;
    try { const t = p.title(S), h = p.html(S); if (bad(t) || bad(h)) errors.push(where + " panel " + t + ": " + String(h).match(/.{0,40}(NaN|undefined|\[object).{0,20}/)?.[0]); } catch (e) { errors.push(where + " panel threw " + e); }
  }
  for (const k of ["title", "note"]) if (CASE.evidence[k]) { const t = CASE.evidence[k](S); if (bad(t)) errors.push(where + " evidence." + k + " " + t); }
}
const shape = [];
for (const k of ["lede", "symptom", "cases", "start", "steps", "evidence", "solved", "how", "fine", "walks"]) if (!CASE[k]) shape.push(k);
if (CASE.how && (CASE.how.length < 4 || CASE.how.length > 7)) shape.push("4-7 how steps");
if (CASE.cases && (CASE.cases.length < 2 || CASE.cases.length > 4)) shape.push("2-4 cases");
for (const st of CASE.steps || []) {
  for (const k of ["k", "title", "why", "act", "run"]) if (!st[k]) shape.push("step " + (st.k || "?") + " needs " + k);
  for (const p of st.picks || []) if (!p.id || !p.label || !p.opts || p.opts.length < 2) shape.push("step " + st.k + " pick " + (p.id || "?") + " needs id, label and 2+ opts");
}
if (CASE.steps && (CASE.steps.length < 3 || CASE.steps.length > 7)) shape.push("3-7 steps");
for (const c of CASE.cases || []) for (const k of ["k", "name", "found"]) if (!c[k]) shape.push("case needs " + k);
if (shape.length) errors.push("CASE is missing: " + shape.join(", "));
const solvedBy = new Set(), wrongAt = new Set();
if (!shape.length) for (const wk of CASE.walks) {
  const S = CASE.start(wk.case), done = new Set(); let reached = 0;
  if (!CASE.cases.some(c => c.k === wk.case)) { errors.push("walk for unknown case " + wk.case); continue; }
  look(S, 0, 0, wk.case + " start");
  wk.path.forEach(([k, picks, want], j) => {
    const i = CASE.steps.findIndex(s => s.k === k), st = CASE.steps[i], where = `${wk.case} #${j + 1} ${k}`;
    if (!st) { errors.push(where + ": no such step"); return; }
    if (i > reached) { errors.push(where + ": runs before the step above it has passed"); return; }
    for (const p of st.picks || []) if (!(p.id in picks) || !p.opts.some(o => o[0] === picks[p.id])) errors.push(where + ": pick " + p.id + "=" + picks[p.id] + " is not an option");
    S.n = log.length + 1;
    if (st.preview) st.preview(S, picks);
    let r; try { r = st.run(S, picks) || {}; } catch (e) { errors.push(where + " threw " + e); return; }
    const pass = !!r.pass;
    if (pass !== want) errors.push(where + ` ${JSON.stringify(picks)}: ${pass ? "passes" : "doesn't pass"}, the walk says it ${want ? "should" : "shouldn't"} · ${r.head}`);
    if (!pass) wrongAt.add(k);
    if (!r.head || bad(r.head) || bad(r.text || "") || !["good", "warn", "bad", "info"].includes(r.cls)) errors.push(where + ": result needs head and cls good/warn/bad/info, got " + JSON.stringify(r).slice(0, 160));
    log.push({ walk: wk.case, step: k, picks, pass, head: r.head });
    if (pass) { done.add(k); if (i === reached) reached = Math.min(i + 1, CASE.steps.length - 1); if (i === CASE.steps.length - 1) { solvedBy.add(wk.case); const t = CASE.solved(S); if (bad(t)) errors.push(where + " solved text " + t); } }
    look(S, reached, reached, where);
  });
}
for (const c of CASE.cases || []) if (!solvedBy.has(c.k)) errors.push("no walk solves case " + c.k);
for (const st of CASE.steps || []) if ((st.picks || []).length && !wrongAt.has(st.k)) errors.push("step " + st.k + " has no wrong turn in any walk");
return JSON.stringify({ errors, log });
})();
"""


def check(slug, zh):
    cat, e, spec, c = chapter(slug)
    nodes = [{"id": n["id"], "label": n["label_zh" if zh else "label"]} for n in spec["map"]["nodes"]]
    js = f"const ZH = {'true' if zh else 'false'};\nconst MAP = {json.dumps(nodes, ensure_ascii=False)}, HERE = {json.dumps(c.get('where', {}).get('nodes', []))};\n" \
         + (ROOT / "templates/lab-pure.js").read_text(encoding="utf-8") + "\n" + (ROOT / "sources" / slug / "case.js").read_text(encoding="utf-8") + "\n" + HARNESS
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    for attempt in (1, 2):
        r = subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, timeout=300)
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
            if not zh:
                for x in res["log"]:
                    print(f"     {tag} {x['walk']:>6} {x['step']:<10} {'pass' if x['pass'] else '  · '}  {x['head']}")
            for e in res["errors"]:
                print(f"FAIL {tag}: {e}")
            failed |= bool(res["errors"])
            print(f"{'FAIL' if res['errors'] else 'ok  '} {tag}: {len(res['log'])} runs")
    print("FAILED" if failed else "all checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if a == ["--all"]:
        a = sorted(p.parent.name for p in (ROOT / "sources").glob("*/case.js"))
    sys.exit(main(a))

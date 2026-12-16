#!/usr/bin/env python3
"""Check an episode's dashboards (sources/<slug>/dash.js) headless, in both languages, with macOS JavaScript (osascript).

  python3 scripts/dash_check.py loss-replay [more slugs]
  python3 scripts/dash_check.py --all

For every incident it fails on: no alert onset; a NaN, undefined or [object in any number or text the page shows
(alert, panels and their splits, values, marks, the batch view, every check's reading, the solved text); a check whose
panel or split doesn't exist; and above all a board that doesn't decide the case: the cause's checks must all pass, and
every other suspect must fail at least one check, so the panels alone tell the reader which cause it is."""
import json, pathlib, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST = r"""
const out = [], bad = [];
const txt = (where, s) => { const t = String(s); if (/NaN|undefined|\[object|Infinity/.test(t.replace(/<[^>]+>/g, "").replace(/inf (or|或) NaN/g, ""))) bad.push(where + ": " + t.replace(/<[^>]+>/g, "").slice(0, 160)); return t; };
const fin = (where, v) => { if (typeof v !== "number" || !isFinite(v)) bad.push(where + ": not a finite number (" + v + ")"); };
const XA = DASH.x.from, XB = DASH.x.to, NX = XB - XA + 1, PK = new Set(DASH.panels.map(p => p.k));
txt("lede", DASH.lede); (DASH.status || []).forEach(s => txt("status", s)); if (DASH.inspectCap) txt("inspectCap", DASH.inspectCap); if (DASH.inspectHint) txt("inspectHint", DASH.inspectHint); txt("fine", DASH.fine); DASH.how.forEach((h, i) => txt("how " + i, h.join(" ")));
for (const I of DASH.incidents) {
  const D = DASH.data(I.k), w = I.k;
  if (D.onset == null) { bad.push(w + ": the alert never fires"); continue; }
  txt(w + " alert", DASH.alert(D));
  for (const m of D.marks) { if (!DASH.marks[m.kind]) bad.push(w + ": mark kind " + m.kind + " has no colour in DASH.marks"); if (m.x < XA || m.x > XB) bad.push(w + ": mark outside the axis at " + m.x); txt(w + " mark", m.label); }
  for (const p of DASH.panels) for (const s of (p.split || [[undefined]]).map(a => a[0])) {
    const ser = p.series(D, s);
    if (!ser.length) bad.push(w + " " + p.k + ": no series");
    ser.forEach(o => {
      if (o.xs && o.xs.length !== o.ys.length) bad.push(w + " " + p.k + ": xs and ys differ in length");
      if (!o.xs && (o.ys.length > NX || o.ys.length < 2)) bad.push(w + " " + p.k + ": " + o.ys.length + " values for " + NX + " steps");   // a series may stop early, where a job died
      o.ys.forEach((v, i) => { if (!isFinite(v)) bad.push(w + " " + p.k + " " + o.label + ": value " + i + " is " + v); });
      txt(w + " " + p.k + " label", o.label); txt(w + " " + p.k + " fmt", p.fmt(o.ys[0]));
    });
    (p.lines ? p.lines(D) : []).forEach(l => { fin(w + " " + p.k + " line", l.y); txt(w + " " + p.k + " line", l.label); });
  }
  for (const x of [XA, D.onset, D.onset + 3, XB]) { const r = DASH.inspect(D, x); txt(w + " inspect " + x, r.title); txt(w + " inspect " + x, r.html); }
  const cause = DASH.cause[I.k];
  if (!DASH.hypotheses.some(h => h.k === cause)) bad.push(w + ": cause " + cause + " is not a suspect");
  for (const h of DASH.hypotheses) {
    txt("suspect", h.name);
    const rs = h.checks.map((c, i) => {
      if (!PK.has(c.panel)) bad.push(h.k + " check " + i + ": no panel " + c.panel);
      const p = DASH.panels.find(q => q.k === c.panel);
      if (c.split && !(p && p.split && p.split.some(a => a[0] === c.split))) bad.push(h.k + " check " + i + ": panel " + c.panel + " has no split " + c.split);
      const [a, b] = c.at(D); fin(w + " " + h.k + " at", a); fin(w + " " + h.k + " at", b);
      const r = c.read(D); if (typeof r.ok !== "boolean") bad.push(w + " " + h.k + " check " + i + ": ok is not true or false");
      txt(w + " " + h.k + " check " + i, c.text); txt(w + " " + h.k + " reading " + i, r.text); return r;
    });
    const all = rs.every(r => r.ok);
    if (h.k === cause && !all) bad.push(w + ": the cause (" + h.k + ") fails a check: " + rs.filter(r => !r.ok).map(r => r.text).join("; "));
    if (h.k !== cause && all) bad.push(w + ": " + h.k + " passes every check too, so the boards can't tell it from " + cause);
    out.push(`${w.padEnd(6)} ${h.k === cause ? "*" : " "} ${h.k.padEnd(8)} ${rs.map(r => r.ok ? "✓" : "✗").join("")}  ${rs.map(r => r.text.replace(/<[^>]+>/g, "")).join(" | ").slice(0, 150)}`);
  }
  txt(w + " solved", DASH.solved(D));
}
JSON.stringify({ out, bad })
"""


def check(slug):
    src = ROOT / "sources" / slug / "dash.js"
    ok = True
    for zh in (False, True):
        js = "const ZH = %s;\nconst MAP = [], HERE = [], TAKEAWAY = '';\n%s\n%s\n%s" % (
            "true" if zh else "false", (ROOT / "templates" / "lab-pure.js").read_text(encoding="utf-8"), src.read_text(encoding="utf-8"), TEST)
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(js)
        for attempt in (1, 2):
            p = subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, timeout=600)
            if p.returncode == 0 or attempt == 2:
                break
        if p.returncode:
            print(f"FAIL {slug} [{'zh' if zh else 'en'}]: {p.stderr.strip()[:400]}"); ok = False; continue
        r = json.loads(p.stdout)
        if not zh:
            for line in r["out"]:
                print("     " + line)
        for b in r["bad"]:
            print(f"FAIL {slug} [{'zh' if zh else 'en'}]: {b}")
        ok = ok and not r["bad"]
        if not r["bad"]:
            print(f"ok   {slug} [{'zh' if zh else 'en'}]")
    return ok


if __name__ == "__main__":
    slugs = sys.argv[1:]
    if slugs == ["--all"]:
        slugs = sorted(p.parent.name for p in (ROOT / "sources").glob("*/dash.js"))
    good = all([check(s) for s in slugs])
    print("all checks passed" if good else "some checks failed")
    sys.exit(0 if good else 1)

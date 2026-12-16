#!/usr/bin/env python3
"""Check a one-question page (sources/<slug>/insight.js) headless, in both languages, with macOS osascript.

  python3 scripts/insight_check.py training-memory-peak [more slugs]
  python3 scripts/insight_check.py --all

It fails on:
- a page that is more than one question and one action: 2–4 choices, one control, at most 3 lines, no TOUR;
- an answer index out of range;
- text over budget. In English words or Chinese characters, the limits are:
  question 25/60, setup 25/50, a choice 10/22, reveal 55/110, read 45/90 at every value, act 25/50;
- a NaN, undefined, Infinity or [object in any text, at every value of the control;
- a line value that isn't a finite number at any step;
- control steps that aren't increasing, or a start value that isn't one of them.
It can't judge whether the question passes the insight test; sources/BRIEF-insight.md says how to decide that."""
import json, pathlib, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST = r"""
const bad = [], strip = s => String(s).replace(/<[^>]+>/g, "");
const size = s => ZH ? strip(s).replace(/\s+/g, "").length : (strip(s).match(/\S+/g) || []).length;
const txt = (w, s, en, zh) => { if (s == null) return bad.push(w + ": missing"); if (/NaN|undefined|Infinity|\[object/.test(strip(s))) bad.push(w + ": " + strip(s).slice(0, 90));
  if (en && size(s) > (ZH ? zh : en)) bad.push(`${w}: ${size(s)} ${ZH ? "characters" : "words"}, over ${ZH ? zh : en}: ${strip(s).slice(0, 70)}…`); };
if (typeof TOUR !== "undefined") bad.push("a one-question page has no walkthrough");
const I = INSIGHT, S = I.x.steps;
txt("question", I.question, 25, 60); txt("setup", I.setup, 25, 50); txt("act", I.act, 25, 50); txt("fine", I.fine);
if (!(I.choices.length >= 2 && I.choices.length <= 4)) bad.push(`${I.choices.length} choices; give 2–4`);
I.choices.forEach((c, i) => txt("choice " + (i + 1), c, 10, 22));
if (!(Number.isInteger(I.answer) && I.answer >= 0 && I.answer < I.choices.length)) bad.push("answer is not one of the choices");
txt("reveal", typeof I.reveal === "function" ? I.reveal() : I.reveal, 55, 110);
txt("x label", I.x.label);
if (!S.every((v, i) => !i || v > S[i - 1])) bad.push("x.steps are not increasing");
if (!S.includes(I.x.value)) bad.push("x.value is not one of x.steps");
if (I.plot.lines.length > 3) bad.push(`${I.plot.lines.length} lines; keep it to 3`);
I.plot.lines.forEach(l => txt("line label", l.label));
for (const x of S) {
  txt("read at " + x, I.read(x), 45, 90); txt("x.fmt", I.x.fmt(x));
  for (const l of I.plot.lines) { const y = l.f(x); if (typeof y !== "number" || !isFinite(y)) bad.push(`${strip(l.label)} at ${x}: ${y}`); else txt("plot.fmt", I.plot.fmt(y)); }
  for (const m of I.plot.marks || []) { const y = typeof m.y === "function" ? m.y(x) : m.y; if (!isFinite(y)) bad.push("mark at " + x + ": " + y); txt("mark label", m.label); }
}
JSON.stringify({ bad, n: S.length })
"""


def check(slug):
    src = ROOT / "sources" / slug / "insight.js"
    ok = True
    for zh in (False, True):
        js = "\n".join([f"const ZH = {json.dumps(zh)};", (ROOT / "templates/lab-pure.js").read_text(encoding="utf-8"),
                        src.read_text(encoding="utf-8"), TEST])
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(js)
        p = subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, timeout=300)
        lang = "zh" if zh else "en"
        if p.returncode:
            print(f"FAIL {slug} [{lang}]: {p.stderr.strip()[:300]}"); ok = False; continue
        r = json.loads(p.stdout)
        for b in r["bad"]:
            print(f"FAIL {slug} [{lang}]: {b}")
        if not r["bad"]:
            print(f"ok   {slug} [{lang}] {r['n']} values")
        ok = ok and not r["bad"]
    return ok


if __name__ == "__main__":
    slugs = sys.argv[1:]
    if slugs == ["--all"]:
        slugs = sorted(p.parent.name for p in (ROOT / "sources").glob("*/insight.js"))
    good = all([check(s) for s in slugs])
    print("all checks passed" if good else "some checks failed")
    sys.exit(0 if good else 1)

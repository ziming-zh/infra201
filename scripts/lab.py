#!/usr/bin/env python3
"""Build an episode's interactive page into episodes/<slug>/interactive.html and zh/: a live simulation
(sources/<slug>/lab.js), a set of frozen dashboards to read (dash.js), an investigation board (case.js), an on-call console (console.js), an anatomy bench
(bench.js), a profiler view (profile.js) or a trajectory viewer (trajectory.js); see KINDS.

  python3 scripts/lab.py kv-cache-size [more slugs]
  python3 scripts/lab.py --all

The page is templates/lab.html (layout, [[English|中文]] strings) with templates/lab-pure.js (helpers with no DOM),
the episode's lab.js (its LAB: model, questions, text, drawing; every string as L("en", "zh")) and
templates/lab-kit.js (controls, the whole-job flow on the chapter's map, the record over time, the loop).
The chapter map comes from sources/topics/<topic>.json, the stages lit from the episode's "where".
sources/BRIEF-labs.md says how to write a lab.js; scripts/lab_check.py runs its questions headless.
An episode with a lab.js gets no production-lab page, and the field guide lists it as a live simulation.
A case.js (an investigation: a checklist of steps, the evidence an engineer would look at, numbered notes) is built
the same way from templates/case.html and templates/case-kit.js; scripts/case_check.py walks its cases headless."""
import html, json, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from theme import apply

ROOT = pathlib.Path(__file__).resolve().parent.parent
T = ROOT / "templates"
# Each format: the episode's source file, the page shell and the runtime kit in templates/, and its label in the field guide.
# The first source file an episode has decides its format (sources/BRIEF-labs.md and the animated-talk skill's
# references/interactive.md say which question gets which format).
KINDS = [  # kind, source, shell, kit, (English label, Chinese label)
    ("dash", "dash.js", "dash.html", "dash-kit.js", ("Read the dashboards", "看板排查")),   # before case: it replaces the board where both exist
    ("case", "case.js", "case.html", "case-kit.js", ("Debug it yourself", "动手排查")),
    ("console", "console.js", "console.html", "console-kit.js", ("On-call console", "值班台")),
    ("bench", "bench.js", "bench.html", "bench-kit.js", ("Take it apart", "拆开看")),
    ("profile", "profile.js", "profile.html", "profile-kit.js", ("Profiler view", "性能剖析")),
    ("trajectory", "trajectory.js", "trajectory.html", "trajectory-kit.js", ("Step through the run", "逐步回放")),
    ("lab", "lab.js", "lab.html", "lab-kit.js", ("Live simulation", "实时模拟")),
]


def kind(slug):
    """The format an episode's interactive page uses, or None."""
    return next((k for k in KINDS if (ROOT / "sources" / slug / k[1]).exists()), None)


def chapter(slug):
    cat = json.loads((ROOT / "episodes.json").read_text(encoding="utf-8"))
    e = next(x for x in cat["episodes"] if x["slug"] == slug)
    spec = json.loads((ROOT / "sources" / "topics" / f'{e["topic"]}.json').read_text(encoding="utf-8"))
    c = next(x for x in spec["chapters"] if x["slug"] == slug)
    return cat, e, spec, c


def build(slug):
    cat, e, spec, c = chapter(slug)
    name, src, shell, kit, _ = kind(slug)
    shell = (T / shell).read_text(encoding="utf-8")
    parts = {k: (T / f).read_text(encoding="utf-8") for k, f in (("pure", "lab-pure.js"), ("kit", kit))}
    lab = (ROOT / "sources" / slug / src).read_text(encoding="utf-8")
    for zh in (False, True):
        up = "../../../" if zh else "../../"
        t = re.sub(r"\[\[([^|\n\[\]]+)\|([^\n\]]+)\]\]", lambda m: m[2 if zh else 1], shell)   # before any script goes in
        nodes = [{"id": n["id"], "label": n["label_zh" if zh else "label"]} for n in spec["map"]["nodes"]]
        data = dict(lang="zh-CN" if zh else "en", zh="true" if zh else "false", slug=slug,
                    title=html.escape(e["title_zh" if zh else "title"]), description=html.escape(e["summary_zh" if zh else "summary"]),
                    chapter=html.escape(cat["topics"][e["topic"]]["zh" if zh else "en"]).upper(),
                    home=up + ("zh/" if zh else "") + "index.html", other="../interactive.html" if zh else "zh/interactive.html",
                    map=up + "overview/" + ("zh/" if zh else "") + "index.html#cases", scene=c.get("experiment_scene", c["scene"]),
                    logempty="还没有标记。改一个设置，曲线上就会出现。" if zh else "Nothing marked yet. Change a setting and it shows up on the curve.",
                    notesempty="还没有记录。从清单的第一步开始。" if zh else "No tests yet. Start with the first step of the checklist.",
                    takeaway=json.dumps(c.get("takeaway_zh" if zh else "takeaway", ""), ensure_ascii=False),
                    mapjson=json.dumps(nodes, ensure_ascii=False), here=json.dumps(c.get("where", {}).get("nodes", [])))
        for k, v in data.items():
            t = t.replace("{{" + k + "}}", v)
        for k, v in (("pure", parts["pure"]), (name, lab), ("kit", parts["kit"])):   # scripts last, so their text is never rewritten
            t = t.replace("{{" + k + "}}", v)
        assert "{{" not in t.split("<script>")[0], re.findall(r"\{\{\w+\}\}", t)
        css, js = ((T / f).read_text(encoding="utf-8") for f in ("tour.css", "tour.js"))   # the walkthrough, on every format
        t = t.replace("</body>", f"<style>\n{css}</style>\n<script>\n{js}</script>\n</body>", 1)
        out = ROOT / "episodes" / slug / ("zh" if zh else "") / "interactive.html"
        out.write_text(apply(t), encoding="utf-8")
        print(out.relative_to(ROOT))


if __name__ == "__main__":
    slugs = sys.argv[1:]
    if slugs == ["--all"]:
        slugs = sorted({p.parent.name for k in KINDS for p in (ROOT / "sources").glob("*/" + k[1])})
    for s in slugs:
        build(s)

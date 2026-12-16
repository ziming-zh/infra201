#!/usr/bin/env python3
"""Build an episode's interactive page into episodes/<slug>/interactive.html and zh/.

  python3 scripts/lab.py training-memory-peak [more slugs]
  python3 scripts/lab.py --all

A page exists only if it passes the insight test (sources/BRIEF-insight.md): by acting, the reader finds out something
the talk didn't let them predict. It is one question and one action: sources/<slug>/insight.js (its INSIGHT), built
with templates/insight.html, templates/lab-pure.js (helpers with no DOM) and templates/insight-kit.js, and checked by
scripts/insight_check.py. The question and setup are evaluated here (osascript) and written into the page, so they
read without scripts and the field guide (scripts/overview.py) can list the questions themselves.
Earlier formats (live simulations, dashboards, consoles, profiler views, benches, trajectory viewers, walkthroughs)
failed the test and were deleted; git history keeps them."""
import functools, html, json, pathlib, re, subprocess, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from theme import apply

ROOT = pathlib.Path(__file__).resolve().parent.parent
T = ROOT / "templates"
# The format: the episode's source file, the page shell and the runtime kit in templates/, and its label.
KINDS = [  # kind, source, shell, kit, (English label, Chinese label)
    ("insight", "insight.js", "insight.html", "insight-kit.js", ("Predict, then check", "先猜再验证")),
]


def kind(slug):
    """The format an episode's interactive page uses, or None."""
    return next((k for k in KINDS if (ROOT / "sources" / slug / k[1]).exists()), None)


@functools.lru_cache(None)
def evaluate(slug, zh, expr):
    """The value of a JavaScript expression over an insight.js, in one language (macOS osascript)."""
    js = "\n".join([f"const ZH = {'true' if zh else 'false'};", (T / "lab-pure.js").read_text(encoding="utf-8"),
                    (ROOT / "sources" / slug / "insight.js").read_text(encoding="utf-8"), f"JSON.stringify({expr})"])
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    return json.loads(subprocess.run(["osascript", "-l", "JavaScript", f.name], capture_output=True, text=True, check=True, timeout=120).stdout)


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
        data = dict(lang="zh-CN" if zh else "en", zh="true" if zh else "false", slug=slug,
                    title=html.escape(e["title_zh" if zh else "title"]), description=html.escape(e["summary_zh" if zh else "summary"]),
                    chapter=html.escape(cat["topics"][e["topic"]]["zh" if zh else "en"]).upper(),
                    home=up + ("zh/" if zh else "") + "index.html", other="../interactive.html" if zh else "zh/interactive.html",
                    map=up + "overview/" + ("zh/" if zh else "") + "index.html#cases", scene=c.get("experiment_scene", c["scene"]))
        for k, v in data.items():
            t = t.replace("{{" + k + "}}", v)
        for k, v in (("pure", parts["pure"]), (name, lab), ("kit", parts["kit"])):   # scripts last, so their text is never rewritten
            t = t.replace("{{" + k + "}}", v)
        assert "{{" not in t.split("<script>")[0], re.findall(r"\{\{\w+\}\}", t)
        # the question and setup in the page itself, before any script runs
        t = t.replace('<h1 id="q"></h1>', f'<h1 id="q">{evaluate(slug, zh, "INSIGHT.question")}</h1>', 1)
        t = t.replace('<p class="lede" id="setup"></p>', f'<p class="lede" id="setup">{evaluate(slug, zh, "INSIGHT.setup")}</p>', 1)
        out = ROOT / "episodes" / slug / ("zh" if zh else "") / "interactive.html"
        out.write_text(apply(t), encoding="utf-8")
        print(out.relative_to(ROOT))


if __name__ == "__main__":
    slugs = sys.argv[1:]
    if slugs == ["--all"]:
        slugs = sorted({p.parent.name for k in KINDS for p in (ROOT / "sources").glob("*/" + k[1])})
    for s in slugs:
        build(s)

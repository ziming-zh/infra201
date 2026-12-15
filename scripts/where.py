#!/usr/bin/env python3
"""Open and close every episode on the whole job: big picture first, then zoom in, then back out.

  python3 scripts/where.py <slug> [<slug> ...]     # episodes/<slug>/index.html and zh/index.html
  python3 scripts/where.py --all

For an episode whose chapter (sources/topics/<topic>.json) gives it a "where" and a "takeaway", this adds
two scenes to both pages, drawn with scripts/jobmap.js from the chapter's "map":
  where   right after the opening question: the job's stages with this question's lit (step 0, the
          stage's work), then the camera pushes into them (step 1, the trouble in it)
  take    at the end: the whole job again, with the takeaway under it
The overview speaks the same lines, so the chapter and its episodes say the same thing.

Run it after build.py and make_zh.py, before make_voice.py:
  python3 sources/<slug>/build.py && python3 $AT/scripts/make_zh.py ... && python3 scripts/where.py <slug>
(make_zh warns "no Chinese narration for scene where/take" when the English page already has them: expected;
this script then writes the Chinese scenes.) Idempotent: the scenes are replaced on every run.
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
STORY_A, STORY_B = "/* ---------- the story ---------- */", "/* ---------- the player ---------- */"
A1, A2 = "/* ---------- where (scripts/where.py) ---------- */", "/* ---------- /where ---------- */"
T1, T2 = "/* ---------- take (scripts/where.py) ---------- */", "/* ---------- /take ---------- */"
UI = {"en": {"where": "Start from the whole job", "take": "Back to the whole job", "kicker": "TAKEAWAY"},
      "zh": {"where": "先看整个任务", "take": "回到整个任务", "kicker": "记住这一句"}}


def chapter_of(slug):
    eps = {e["slug"]: e for e in json.loads((ROOT / "episodes.json").read_text(encoding="utf-8"))["episodes"]}
    topic = eps[slug]["topic"]
    spec = json.loads((ROOT / "sources" / "topics" / f"{topic}.json").read_text(encoding="utf-8"))
    for c in spec["chapters"]:
        if c["slug"] == slug:
            return spec, c
    return spec, None


def strip(page):
    for a, b in ((A1, A2), (T1, T2)):
        page = re.sub(r"\n?" + re.escape(a) + r".*?" + re.escape(b) + r"\n?", "\n", page, flags=re.S)
    return page


def apply(page, slug, lang):
    from topic import wrap, esc_js
    page = strip(page)
    spec, c = chapter_of(slug)
    if not c or "where" not in c or "takeaway" not in c or "map" not in spec:
        return page, False
    z = lang == "zh"
    keep = lambda ls: [l for l in ls if l.strip()]
    M = spec["map"]
    job = {"caption": M["caption_zh"] if z else M["caption"],
           "back": [[a, b, (lz if z else l)] for a, b, l, lz in M.get("back", [])],
           "nodes": [{"id": d["id"], "label": keep(wrap(d["label_zh"] if z else d["label"], 10 if z else 11, z))} for d in M["nodes"]]}
    hi = c["where"]["nodes"]
    lines = c["where"]["steps_zh"] if z else c["where"]["steps"]
    take = c["takeaway_zh"] if z else c["takeaway"]
    ui = UI[lang]
    a, b = page.index(STORY_A), page.index(STORY_B)
    story = page[a:b]
    assert re.search(r'\bid: "start", act: \d+,', story), f"{slug}: no start scene"
    acts = [int(x) for x in re.findall(r'\bid: "[^"]+", act: (\d+),', story)]
    js = (ROOT / "scripts" / "jobmap.js").read_text(encoding="utf-8")
    # added after the story's own checks (which know only the episode's scenes), then moved to just after
    # the opening question; the scene keeps the shape the voice and scene scripts look for
    where = (f"{A1}\n{js}\nconst WHERE_JOB = {esc_js(job)};\n"
             f'scene({{\n  id: "where", act: 0, title: {esc_js(ui["where"])},\n  steps: {esc_js(lines)},\n'
             f'  svg() {{ return jobMap(WHERE_JOB, {esc_js(hi)}, "where"); }}\n}});\n'
             f'SCENES.splice(SCENES.findIndex(s => s.id === "start") + 1, 0, SCENES.pop());\n{A2}\n')
    tk = (f"{T1}\n"
          f'scene({{\n  id: "take", act: {max(acts)}, title: {esc_js(ui["take"])},\n  steps: {esc_js([take])},\n'
          f'  svg() {{ return jobMap(WHERE_JOB, {esc_js(hi)}, "take", {esc_js(keep(wrap(take, 30 if z else 52, z)))}, {esc_js(ui["kicker"])}); }}\n}});\n{T2}\n')
    story = story.rstrip("\n") + "\n" + where + tk + "\n"
    return page[:a] + story + page[b:], True


def run(slug):
    done = []
    for lang, rel in (("en", "index.html"), ("zh", "zh/index.html")):
        f = ROOT / "episodes" / slug / rel
        if not f.is_file():
            continue
        page, ok = apply(f.read_text(encoding="utf-8"), slug, lang)
        f.write_text(page, encoding="utf-8")
        done.append(lang if ok else lang + " (none: the chapter gives no where/takeaway)")
    print(slug, ", ".join(done))


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--all"]:
        args = [e["slug"] for e in json.loads((ROOT / "episodes.json").read_text(encoding="utf-8"))["episodes"]]
    if not args:
        sys.exit(__doc__)
    for s in args:
        run(s)

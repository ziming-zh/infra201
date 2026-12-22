#!/usr/bin/env python3
"""Infra 201 catalog: add or update an episode, rebuild the home pages (index.html in English, zh/index.html in Chinese)
and the README list, check the folders.

  python3 scripts/catalog.py add --slug nvfp4-global-scale --title "..." --title-zh "..." \
      --summary "..." --summary-zh "..." --topic quantization --kind talk --difficulty medium [--music deep] \
      [--tags a,b] [--date YYYY-MM-DD] [--topic-name "Topic" --topic-name-zh "主题"]
  python3 scripts/catalog.py build
  python3 scripts/catalog.py check

English is the default language: index.html of an episode is English, zh/index.html is Chinese.

Every episode has a difficulty, one of DIFFICULTY's keys: easy (green), medium (yellow), hard (red). It is shown as a
badge wherever the episode is listed (the home pages, the topic overviews), and check fails when an episode has none.
"""
import argparse, datetime, html, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "episodes.json"
KINDS = {"talk": "narrated talk", "interactive": "interactive"}
# key: (English label, Chinese label, README marker). Colors: green, yellow, red (assets/home.css, scripts/topic.py)
DIFFICULTY = {"easy": ("Easy", "简单", "🟢"), "medium": ("Medium", "中等", "🟡"), "hard": ("Hard", "困难", "🔴")}


def badge(level, z):
    """the difficulty badge of an episode row on a home page"""
    return f'<span class="lvl lvl-{level}">{DIFFICULTY[level][1 if z else 0]}</span>'


def load():
    return json.loads(DATA.read_text(encoding="utf-8"))


def save(d):
    DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add(a):
    d = load()
    if a.topic not in d["topics"]:
        if not (a.topic_name and a.topic_name_zh):
            sys.exit(f"unknown topic {a.topic!r}; pass --topic-name and --topic-name-zh to create it (known: {', '.join(d['topics'])})")
        d["topics"][a.topic] = {"en": a.topic_name, "zh": a.topic_name_zh}
    ep = {"slug": a.slug, "title": a.title, "title_zh": a.title_zh or "", "summary": a.summary,
          "summary_zh": a.summary_zh or "", "topic": a.topic, "kind": a.kind,
          "tags": [t.strip() for t in (a.tags or "").split(",") if t.strip()],
          "date": a.date or datetime.date.today().isoformat()}
    if a.music:
        ep["music"] = a.music
    old = [e for e in d["episodes"] if e["slug"] == a.slug]
    if a.difficulty:
        ep["difficulty"] = a.difficulty
    elif not (old and old[0].get("difficulty")):
        sys.exit(f"{a.slug} has no difficulty: pass --difficulty {'|'.join(DIFFICULTY)}")
    if old:
        old[0].update(ep)
    else:
        d["episodes"].append(ep)
    save(d)
    build()
    print(("updated " if old else "added ") + a.slug)


def m4a_seconds(path):
    """length of an .m4a from its mvhd box (no ffmpeg needed, so CI can run it)"""
    b = path.read_bytes()
    i = b.find(b"mvhd")
    if i < 0:
        return 0.0
    ver = b[i + 4]
    if ver == 1:
        scale = int.from_bytes(b[i + 24:i + 28], "big"); dur = int.from_bytes(b[i + 28:i + 36], "big")
    else:
        scale = int.from_bytes(b[i + 16:i + 20], "big"); dur = int.from_bytes(b[i + 20:i + 24], "big")
    return dur / scale if scale else 0.0


def check():
    d = load()
    bad = []
    slugs = {e["slug"] for e in d["episodes"]}
    for e in d["episodes"]:
        ep = ROOT / "episodes" / e["slug"]
        need = ["index.html"]
        if e["kind"] == "talk":
            need += ["zh/index.html", "music.m4a"]
            for v in ("voice", "zh/voice"):
                if not any((ep / v).glob("*.m4a")):
                    bad.append(f"no clips in episodes/{e['slug']}/{v}")
        bad += [f"missing episodes/{e['slug']}/{n}" for n in need if not (ep / n).is_file()]
        if e["topic"] not in d["topics"]:
            bad.append(f"unknown topic in {e['slug']}: {e['topic']}")
        if e.get("difficulty") not in DIFFICULTY:
            bad.append(f"no difficulty for {e['slug']}: set it to {', '.join(DIFFICULTY)} (catalog.py add --difficulty)")
    bad += [f"folder not in episodes.json: episodes/{p.name}" for p in (ROOT / "episodes").iterdir() if p.is_dir() and p.name not in slugs]
    for spec in (ROOT / "sources" / "topics").glob("*.json"):
        t = json.loads(spec.read_text(encoding="utf-8"))
        top = ROOT / "topics" / spec.stem
        for n in ("index.html", "zh/index.html", "poster.png", "zh/poster.png"):
            if not (top / n).is_file():
                bad.append(f"overview not built: topics/{spec.stem}/{n} (run scripts/topic.py build {spec.stem})")
        if not (top / "music.m4a").is_file():
            bad.append(f"overview has no music: topics/{spec.stem}/music.m4a")
        for v in ("voice", "zh/voice"):
            page = top / ("zh/index.html" if v.startswith("zh") else "index.html")
            if page.is_file():
                ids = re.findall(r'id: "([^"]+)", act: \d+, title:', page.read_text(encoding="utf-8"))
                missing = [i for i in ids if not (top / v / f"{i}-0.m4a").is_file()]
                if missing:
                    bad.append(f"overview {spec.stem}: {len(missing)} scene(s) without a clip in {v}/ (run make_voice.py), e.g. {missing[0]}")
                # a question (q<n>, and its -setup, -answer and -take scenes) runs about a minute: the voice of
                # its steps, plus a short pause after each
                per = {}
                for i in ids:
                    q = i.split("-")[0]
                    if q == "start" or i.endswith("-ask"):   # the question's card only reads the question
                        continue
                    clips = [c for c in (top / v).glob(f"{i}-*.m4a") if re.fullmatch(re.escape(i) + r"-\d+\.m4a", c.name)]
                    per[q] = per.get(q, 0) + sum(m4a_seconds(c) + 0.6 for c in clips)
                # the Chinese voice reads the same content about a tenth slower (median 67 s against 61 s)
                cap = 77 if v.startswith("zh") else 70
                for q, sec in per.items():
                    if sec > cap:
                        bad.append(f"overview {spec.stem}/{v} question {q} runs {sec:.0f} s; keep each question near a minute (shorten its lines)")
        covered = {c["slug"] for c in t["chapters"]}
        for e in d["episodes"]:
            if e["topic"] == spec.stem and e["slug"] not in covered:
                bad.append(f"overview of {spec.stem} has no chapter for {e['slug']}")
    for n in ("index.html", "zh/index.html"):
        if not (ROOT / n).is_file():
            bad.append(f"home page not built: {n} (run scripts/catalog.py build)")
    for b in bad:
        print(b)
    print("ok" if not bad else f"{len(bad)} problem(s)")
    return len(bad)


HOME = {
    "en": {"html_lang": "en", "root": "", "page_title": "Infra 201: AI infrastructure, animated",
           "description": "Short narrated animations about the problems you run into when you train and serve AI models, from the data pipeline down to the GPUs.",
           "accelerator_title": "How do NVIDIA and AMD GPUs, MTIA and TPU multiply the same two matrices?",
           "accelerator_summary": "Five narrated talks follow the data from a 2 × 2 matrix product to recommendation, generation and distributed training.",
           "accelerator_link": "Watch the five talks", "accelerator_path": "en/",
           "h1": "Infra 201",
           "lede": "Short narrated animations about how AI models are trained and served, each one built around a single problem an infrastructure engineer runs into.",
           "how": "The first six chapters follow a model from its training data to the people using it. The last four go down to what it all runs on, the GPU fleet, parallelism, kernels and recovery. Each chapter starts with an overview that answers its questions in about a minute apiece, and from any answer you can jump into the full episode.",
           "chapter": "Chapter {n:02d} · overview", "play": "Watch the overview", "min": "≈ {m} min",
           "count": "{n} episodes · overview ≈ {m} min", "count1": "1 episode · overview ≈ {m} min",
           "zoom": "Zoom in ↗", "interactive": "Interactive version",
           "nq": "{k} questions", "nq1": "1 question", "more": "{k} more questions", "more1": "1 more question"},
    "zh": {"html_lang": "zh-CN", "root": "../", "page_title": "Infra 201：用动画讲 AI infra",
           "description": "用配音小动画讲清楚 AI infra 工作里常碰到的问题，十章从数据管道一直到在线推理，再加上集群、并行、算子和恢复。",
           "h1": "Infra 201",
           "accelerator_title": "同一道矩阵乘法，NVIDIA、AMD、MTIA 和 TPU 各怎么算？",
           "accelerator_summary": "从 2 × 2 矩阵里的数据搬运与累加，讲到推荐和语言模型的训练、推理与集群扩展。",
           "accelerator_link": "专题 · 5 讲", "accelerator_path": "",
           "lede": "用带配音的短动画，讲 AI 模型怎么训练、怎么上线，一次讲清一个基础设施问题。",
           "how": "十章按一个模型从数据到上线的环节排列，再讲下面共用的底座：集群调度、并行与通信、算子与数值、状态与恢复。每一章先看速览，一个问题一分钟左右；想细看，就放大进去看完整的一集。",
           "chapter": "第 {n} 章 · 速览", "play": "看速览", "min": "约 {m} 分钟",
           "count": "{n} 集 · 速览约 {m} 分钟", "count1": "1 集 · 速览约 {m} 分钟",
           "zoom": "放大看 ↗", "interactive": "交互版",
           "nq": "{k} 个问题", "nq1": "1 个问题", "more": "其余 {k} 个问题", "more1": "其余 1 个问题"},
}
PLAY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z"/></svg>'


def minutes(spec, z):
    """rough length of the overview's narration: English ~2.6 words/s, Chinese ~4.3 characters/s, plus a pause per scene"""
    texts = [x for c in spec["chapters"] for x in c["steps_zh" if z else "steps"]]
    n = len(texts) + 1
    sec = sum(len(t) / 4.3 if z else len(t.split()) / 2.6 for t in texts) + 1.2 * n
    return max(1, round(sec / 60))


def home(lang, d, specs):
    z = lang == "zh"
    H = HOME[lang]
    e = html.escape
    up = "../" if z else ""
    eps = {x["slug"]: x for x in d["episodes"]}
    blocks, n = [], 0
    for key, name in d["topics"].items():
        group = [x for x in d["episodes"] if x["topic"] == key]
        if not group:
            continue
        n += 1
        spec = specs.get(key)
        order = [c["slug"] for c in spec["chapters"]] if spec else []
        group.sort(key=lambda x: (order.index(x["slug"]) if x["slug"] in order else 99, x["date"]))
        tname = name["zh" if z else "en"]
        ov = f'{up}topics/{key}/{"zh/" if z else ""}'
        m = minutes(spec, z) if spec else 0
        # the poster has a fixed shape whatever the chapter holds: title, one sentence, the button, one picture.
        # The questions are listed under it, and only the first few show until the reader opens the rest.
        about = e(spec["lede_zh" if z else "lede"]) if spec else ""
        k = len(group)
        nq = H["nq1"] if k == 1 else H["nq"].format(k=k)
        pic = f'{up}topics/{key}/{"zh/" if z else ""}poster.png'
        has_pic = (ROOT / "topics" / key / ("zh" if z else "") / "poster.png").is_file()
        poster = (f'<a class="poster" href="{ov}" aria-label="{e(H["play"])}: {e(tname)}">'
                  f'<div class="text"><p class="kicker">{e(H["chapter"].format(n=n))}</p><h2>{e(tname)}</h2>'
                  + (f'<p class="lede">{about}</p>' if about else "")
                  + f'<span class="play">{PLAY_ICON}{e(H["play"])}<span class="len"><span class="nq"> · {e(nq)}</span> · {e(H["min"].format(m=m))}</span></span></div>'
                  + (f'<div class="pic"><picture><source srcset="{pic[:-4]}-dark.png" media="(prefers-color-scheme: dark)">'
                     f'<img src="{pic}" alt="" loading="lazy" width="1200" height="675"></picture></div>' if has_pic else "")
                  + '</a>')
        rows = []
        for i, x in enumerate(group):
            base = f'{up}episodes/{x["slug"]}/{"zh/" if z else ""}'
            extra = ""
            if (ROOT / "episodes" / x["slug"] / "interactive.html").is_file():
                localized = (ROOT / "episodes" / x["slug"] / "zh/interactive.html").is_file()
                href = base + "interactive.html" if localized else f'{up}episodes/{x["slug"]}/interactive.html'
                name = ("图解与推演" if z else "Illustrated notes") if localized else H["interactive"]
                extra = f'<a class="extra" href="{href}">{e(name)} →</a>'
            rows.append(f'<li><a href="{base}"><span class="n">{i + 1:02d}</span><span><span class="q">{e(x["title_zh" if z else "title"])}{badge(x["difficulty"], z) if x.get("difficulty") in DIFFICULTY else ""}</span>'
                        f'<span class="sum">{e(x["summary_zh" if z else "summary"])}</span></span><span class="go">{e(H["zoom"])}</span></a>{extra}</li>')
        SHOW = len(rows) if len(rows) <= 4 else 3   # fold only when at least two would be hidden
        listed = f'<ol class="qs">{"".join(rows[:SHOW])}</ol>'
        if len(rows) > SHOW:
            r = len(rows) - SHOW
            listed += (f'<details class="more"><summary>{e(H["more1"] if r == 1 else H["more"].format(k=r))}</summary>'
                       f'<ol class="qs" start="{SHOW + 1}">{"".join(rows[SHOW:])}</ol></details>')
        blocks.append(f'  <section class="chapter" id="{key}">\n    {poster}\n    <div class="under">{listed}</div>\n  </section>')
    if z:
        nav = '<a href="../" lang="en" hreflang="en">EN</a><a href="./" aria-current="page" lang="zh-CN">中文</a>'
    else:
        nav = '<a href="./" aria-current="page" lang="en">EN</a><a href="zh/" lang="zh-CN" hreflang="zh-CN">中文</a>'
    page = (ROOT / "scripts" / "index.template.html").read_text(encoding="utf-8")
    sys.dont_write_bytecode = True
    from overview import entry
    vals = dict(H, overview=entry(z), lang_nav=nav, chapters="\n".join(blocks))
    for k in ("page_title", "description", "h1", "lede", "how"):
        vals[k] = e(vals[k])
    for k, v in vals.items():
        page = page.replace("{{" + k + "}}", str(v))
    assert "{{" not in page, page[page.index("{{"):][:40]
    out = ROOT / ("zh/index.html" if z else "index.html")
    out.parent.mkdir(exist_ok=True)
    out.write_text(page, encoding="utf-8")


def build():
    d = load()
    specs = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "sources" / "topics").glob("*.json")}
    home("en", d, specs)
    home("zh", d, specs)
    eps = sorted(d["episodes"], key=lambda e: e["date"], reverse=True)
    md = [" · ".join(f"{v[2]} {k}" for k, v in DIFFICULTY.items()) + "\n"]
    for key, name in d["topics"].items():
        group = [e for e in eps if e["topic"] == key]
        if not group:
            continue
        md.append(f"### {name['en']} · {name['zh']}\n")
        if (ROOT / "topics" / key / "index.html").is_file():
            md.append(f"Overview: [English](topics/{key}/) · [中文](topics/{key}/zh/)\n")
        for e in group:
            zh = f" · [中文](episodes/{e['slug']}/zh/)" if (ROOT / "episodes" / e["slug"] / "zh/index.html").is_file() else ""
            lvl = f"{DIFFICULTY[e['difficulty']][2]} " if e.get("difficulty") in DIFFICULTY else ""
            md.append(f"- {lvl}[{e['title']}](episodes/{e['slug']}/){zh} — {e['summary']}")
        md.append("")
    readme = ROOT / "README.md"
    text = readme.read_text(encoding="utf-8")
    start, end = "<!-- catalog:start -->", "<!-- catalog:end -->"
    head, rest = text.split(start, 1)
    _, tail = rest.split(end, 1)
    readme.write_text(head + start + "\n" + "\n".join(md) + "\n" + end + tail, encoding="utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("add")
    for f in ("slug", "title", "summary", "topic"):
        s.add_argument("--" + f, required=True)
    s.add_argument("--kind", choices=list(KINDS), required=True)
    s.add_argument("--difficulty", choices=list(DIFFICULTY), help="easy, medium or hard; required for a new episode")
    for f in ("title-zh", "summary-zh", "music", "tags", "date", "topic-name", "topic-name-zh"):
        s.add_argument("--" + f)
    sub.add_parser("build")
    sub.add_parser("check")
    a = p.parse_args()
    if a.cmd == "add":
        add(a)
    elif a.cmd == "build":
        build()
    else:
        sys.exit(1 if check() else 0)

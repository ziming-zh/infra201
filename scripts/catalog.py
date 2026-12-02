#!/usr/bin/env python3
"""Infra 201 catalog: add or update an episode, rebuild index.html and the README list, check the folders.

  python3 scripts/catalog.py add --slug nvfp4-global-scale --title "..." --title-zh "..." \
      --summary "..." --summary-zh "..." --topic quantization --kind talk [--music deep] \
      [--tags a,b] [--date YYYY-MM-DD] [--topic-name "Topic" --topic-name-zh "主题"]
  python3 scripts/catalog.py build
  python3 scripts/catalog.py check

English is the default language: index.html of an episode is English, zh/index.html is Chinese.
"""
import argparse, datetime, html, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "episodes.json"
KINDS = {"talk": "narrated talk", "interactive": "interactive"}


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
    if old:
        old[0].update(ep)
    else:
        d["episodes"].append(ep)
    save(d)
    build()
    print(("updated " if old else "added ") + a.slug)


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
    bad += [f"folder not in episodes.json: episodes/{p.name}" for p in (ROOT / "episodes").iterdir() if p.is_dir() and p.name not in slugs]
    for spec in (ROOT / "sources" / "topics").glob("*.json"):
        t = json.loads(spec.read_text(encoding="utf-8"))
        for n in ("index.html", "zh/index.html"):
            if not (ROOT / "topics" / spec.stem / n).is_file():
                bad.append(f"quick version not built: topics/{spec.stem}/{n} (run scripts/topic.py build {spec.stem})")
        covered = {c["slug"] for c in t["chapters"]}
        for e in d["episodes"]:
            if e["topic"] == spec.stem and e["slug"] not in covered:
                bad.append(f"quick version of {spec.stem} has no chapter for {e['slug']}")
    for b in bad:
        print(b)
    print("ok" if not bad else f"{len(bad)} problem(s)")
    return len(bad)


def build():
    d = load()
    eps = sorted(d["episodes"], key=lambda e: e["date"], reverse=True)
    sections, md = [], []
    for key, name in d["topics"].items():
        group = [e for e in eps if e["topic"] == key]
        if not group:
            continue
        cards = []
        for e in group:
            base = f'episodes/{e["slug"]}/'
            links = [f'<a href="{base}">English</a>']
            if (ROOT / base / "zh/index.html").is_file():
                links.append(f'<a href="{base}zh/">中文</a>')
            if (ROOT / base / "interactive.html").is_file():
                links.append(f'<a href="{base}interactive.html">interactive</a>')
            tags = "".join(f'<span class="badge">{html.escape(t)}</span>' for t in e["tags"])
            zh = f'<p class="zh">{html.escape(e["title_zh"])}</p>' if e.get("title_zh") else ""
            cards.append(
                f'<div class="card"><h3><a href="{base}">{html.escape(e["title"])}</a></h3>{zh}'
                f'<p>{html.escape(e["summary"])}</p>'
                f'<span class="badge {e["kind"]}">{KINDS[e["kind"]]}</span>{tags}'
                f'<p class="links">{" · ".join(links)}<span class="meta"> · {e["date"]}</span></p></div>')
        quick = ""
        if (ROOT / "topics" / key / "index.html").is_file():
            quick = (f'<p class="quick"><a href="topics/{key}/">Quick version: the whole chapter in a few frames →</a>'
                     f' · <a href="topics/{key}/zh/">速览</a></p>')
        sections.append(f'<section class="topic"><h2>{html.escape(name["en"])}'
                        f' <span class="meta">{html.escape(name["zh"])}</span></h2>{quick}'
                        f'<div class="cards">{"".join(cards)}</div></section>')
        md.append(f"### {name['en']} · {name['zh']}\n")
        if quick:
            md.append(f"Quick version: [English](topics/{key}/) · [中文](topics/{key}/zh/)\n")
        for e in group:
            zh = f" · [中文](episodes/{e['slug']}/zh/)" if (ROOT / "episodes" / e["slug"] / "zh/index.html").is_file() else ""
            md.append(f"- [{e['title']}](episodes/{e['slug']}/){zh} — {e['summary']}")
        md.append("")
    page = (ROOT / "scripts" / "index.template.html").read_text(encoding="utf-8")
    (ROOT / "index.html").write_text(page.replace("<!--CATALOG-->", "\n".join(sections)), encoding="utf-8")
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

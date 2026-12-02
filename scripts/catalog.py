#!/usr/bin/env python3
"""Infra 201 catalog: add or update an episode, then rebuild index.html and the README list.

  python3 scripts/catalog.py add --slug nvfp4-global-scale --title "..." --summary "..." \
      --topic quantization --kind interactive [--title-en "..."] [--tags a,b] [--date YYYY-MM-DD]
  python3 scripts/catalog.py build
  python3 scripts/catalog.py check      # every episode has a folder with index.html, and vice versa
"""
import argparse, datetime, html, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "episodes.json"
KINDS = {"interactive": "交互图", "talk": "动画讲解"}


def load():
    return json.loads(DATA.read_text(encoding="utf-8"))


def save(d):
    DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add(a):
    d = load()
    if a.topic not in d["topics"]:
        if not a.topic_name:
            sys.exit(f"unknown topic {a.topic!r}; pass --topic-name to create it (known: {', '.join(d['topics'])})")
        d["topics"][a.topic] = {"zh": a.topic_name, "en": a.topic_name_en or a.topic_name}
    ep = {
        "slug": a.slug, "title": a.title, "title_en": a.title_en or "", "summary": a.summary,
        "topic": a.topic, "kind": a.kind, "tags": [t.strip() for t in (a.tags or "").split(",") if t.strip()],
        "date": a.date or datetime.date.today().isoformat(),
    }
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
    bad = 0
    slugs = {e["slug"] for e in d["episodes"]}
    for e in d["episodes"]:
        if not (ROOT / "episodes" / e["slug"] / "index.html").is_file():
            print(f"missing page: episodes/{e['slug']}/index.html"); bad += 1
        if e["topic"] not in d["topics"]:
            print(f"unknown topic in {e['slug']}: {e['topic']}"); bad += 1
    for p in (ROOT / "episodes").iterdir():
        if p.is_dir() and p.name not in slugs:
            print(f"folder not in episodes.json: episodes/{p.name}"); bad += 1
    print("ok" if not bad else f"{bad} problem(s)")
    return bad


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
            tags = "".join(f'<span class="badge">{html.escape(t)}</span>' for t in e["tags"])
            cards.append(
                f'<a class="card" href="episodes/{e["slug"]}/">'
                f'<h3>{html.escape(e["title"])}</h3>'
                f'<p>{html.escape(e["summary"])}</p>'
                f'<span class="badge {e["kind"]}">{KINDS[e["kind"]]}</span>{tags}'
                f'<span class="meta"> · {e["date"]}</span></a>')
        sections.append(f'<section class="topic"><h2>{html.escape(name["zh"])}'
                        f' <span class="meta">{html.escape(name["en"])}</span></h2>'
                        f'<div class="cards">{"".join(cards)}</div></section>')
        md.append(f"### {name['zh']} · {name['en']}\n")
        md += [f"- [{e['title']}](episodes/{e['slug']}/) — {e['summary']}" for e in group]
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
    for f in ("title-en", "tags", "date", "topic-name", "topic-name-en"):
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

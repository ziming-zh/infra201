#!/usr/bin/env python3
"""Build the bilingual RL discussion pages, then run scripts/catalog.py build."""
from html import escape
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
catalog = json.loads((ROOT / "episodes.json").read_text(encoding="utf-8"))
notes = json.loads((ROOT / "sources/rl-notes.json").read_text(encoding="utf-8"))
episodes = {e["slug"]: e for e in catalog["episodes"]}
slugs = list(notes)


def page(i, slug, z):
    def t(en, zh):
        return zh if z else en

    def tr(pair):
        return escape(t(*pair))

    def title(s):
        return escape(episodes[s][t("title", "title_zh")])

    def link(s):
        return up + "episodes/" + s + "/" + lang_dir + "interactive.html"

    up = t("../../", "../../../")
    lang_dir = t("", "zh/")
    lang = t("en", "zh-CN")
    ep = episodes[slug]
    topic = ep["topic"]
    other = t("zh/interactive.html", "../interactive.html")
    doc = notes[slug]
    after = slugs[(i + 1) % len(slugs)]
    parts = []
    for j, (head, formula, body) in enumerate(doc["sections"], 1):
        eq = f'<div class="math">{escape(formula)}</div>' if formula else ""
        parts.append(f'<section><h3><span>{j:02d}</span>{tr(head)}</h3>{eq}<p>{tr(body)}</p></section>')
    questions = "".join(
        f'<details><summary>{tr(q)}</summary><p>{tr(a)}</p></details>' for q, a in doc["qa"])
    refs = "".join(
        f'<li><a href="{escape(url)}">{escape(text)} ↗</a></li>' for text, url in doc["refs"])
    rows = "".join(
        f'<tr><th scope="row">{tr(k)}</th><td>{tr(v)}</td></tr>' for k, v in doc["cases"]["rows"])
    # the one-sentence answer opens the page; the full answer closes the worked steps, where it reads as their result
    sum_ = f'<section class="sum"><h3>{t("In short", "小结")}</h3><p>{tr(doc["answer"])}</p></section>' if 'lede' in doc else ''
    entries = []
    for k, name in enumerate(slugs):
        mark = ' aria-current="page"' if name == slug else ""
        entries.append(f'<li><a href="{link(name)}"{mark}><span>{k:02d}</span>{title(name)}</a></li>')
    return f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title(slug)} · {t("Illustrated notes","图解与推演")} · Infra 201</title>
<meta name="description" content="{escape(ep[t("summary","summary_zh")])}">
<link rel="alternate" hreflang="{t('zh-CN','en')}" href="{other}">
<link rel="stylesheet" href="{up}assets/theme.css">
<script src="{up}assets/theme.js"></script>
<link rel="stylesheet" href="{up}assets/rl-notes.css">
</head>
<body data-lesson="{slug}">
<header>
  <a class="brand" href="{up}{lang_dir}">← Infra 201</a>
  <nav><a href="{up}topics/{topic}/{lang_dir}">{escape(catalog["topics"][topic][t("en","zh")])}</a>
  <a class="locale" href="{other}" lang="{t('zh-CN','en')}">{t('中文','EN')}</a></nav>
</header>
<main>
<div class="intro">
  <div class="kicker">{t('Reinforcement learning','强化学习')} &nbsp; / &nbsp; {t('Illustrated notes','图解与推演')} &nbsp; {i:02d}</div>
  <h1>{title(slug)}</h1>
  <p>{tr(doc.get('lede', doc['answer']))}</p>
  <nav class="links"><a class="play" href="./">▶ &nbsp;{t("Play the talk","播放动画")}</a>
  <a href="#cases">{t("Compare cases","场景对照")} ↓</a>
  <a href="#questions">{t("Related questions","相关问题")} ↓</a>
  <a href="#series">{t("All 11 topics","全部 11 讲")} ↓</a></nav>
</div>
<section class="lab" id="lab" hidden>
  <div class="experiment">
    <div class="kicker">{t("Worked example","算例")}</div>
    <h2 id="heading"></h2>
    <p id="setup"></p>
    <div class="controls">
      <label for="axis"><span id="xlabel"></span> <output id="value" for="axis"></output></label>
      <input type="range" id="axis">
      <div id="variant"><label for="choice" id="choice-label"></label><select id="choice"></select></div>
      <button type="button" id="reset">↺ {t("Reset","恢复初值")}</button>
    </div>
  </div>
  <figure>
    <div id="legend"></div>
    <svg id="plot" role="img" aria-labelledby="heading" aria-describedby="setup interpretation"></svg>
    <dl id="stats" aria-live="polite" aria-atomic="true"></dl>
    <figcaption id="interpretation"></figcaption>
  </figure>
</section>
<div class="reading">
  <article><h2>{t("Work through the numbers","一步步算清楚")}</h2>
  {''.join(parts)}{sum_}</article>
  <aside>
    <section id="questions"><h2>{t("Related questions","相关问题")}</h2>{questions}</section>
    <section><h2>{t("Original sources","原始资料")}</h2><ul>{refs}</ul></section>
  </aside>
</div>
<section id="cases">
  <h2>{tr(doc['cases']['title'])}</h2>
  <table><tbody>{rows}</tbody></table>
</section>
<section id="series">
  <h2>{t("All 11 topics","全部 11 讲")}</h2>
  <ol>{''.join(entries)}</ol>
</section>
<footer><a href="./">▶ &nbsp;{t("Play the talk","播放动画")}</a>
<a href="{link(after)}">{t("Next","下一讲") if i+1 < len(slugs) else t("Overview","回到总论")} · {title(after)} →</a></footer>
</main>
<script src="{up}assets/rl-notes.js"></script>
</body>
</html>
'''


if __name__ == "__main__":
    for index, name in enumerate(slugs):
        for zh in (False, True):
            dest = ROOT / "episodes" / name / ("zh" if zh else "") / "interactive.html"
            dest.write_text(page(index, name, zh), encoding="utf-8")
    print(f"Built {len(slugs) * 2} illustrated notes pages.")

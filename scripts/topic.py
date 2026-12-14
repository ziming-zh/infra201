#!/usr/bin/env python3
"""Build a topic's overview: one narrated animation that answers every question of the topic in turn,
with the episodes' own pictures, and lets the reader zoom in on any picture to watch that episode.

  python3 scripts/topic.py build <topic> [<topic> ...]   # sources/topics/<topic>.json -> topics/<topic>/index.html, zh/index.html, poster.png
  python3 scripts/topic.py build --all
  python3 scripts/topic.py build --no-poster <topic>     # skip the posters (they need Google Chrome)

The overview is an ordinary animated-talk page (same player, voice, subtitles, music), so make_voice.py
and make_music.py work on it as on an episode:
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --engine edge --voice en-US-AndrewMultilingualNeural --rate 0 --say sources/topics/say/<topic>.en.json
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --lang zh --say sources/topics/say/<topic>.zh.json
(build writes those two say files: the union of the episodes' own say.json, so don't edit them; fix the episode's)
  python3 $AT/scripts/make_music.py --style <style> --out topics/<topic>/music.m4a

Its scenes, in order:
  start               the topic and the list of its questions, with the Play button
  practice-q<n>       a card that asks question n (the episode's title); zoom in goes to the episode's start
  q<n>-<j>            frame j of question n: one real scene of the episode, drawn up to one step, narrated by the
                      frame's "say"; zoom in goes to that scene in the episode (episodes/<slug>/#<scene>)

The page loads each episode's story code (English from episodes/<slug>/index.html, Chinese from its zh/ page),
so the pictures are exactly the episode's: when an episode's scenes change, rebuild its topic and re-voice it.

Spec (sources/topics/<topic>.json):
  {"title": "...", "title_zh": "...", "lede": "...", "lede_zh": "...",
   ["intro": "...", "intro_zh": "...",]          # spoken on the opening scene; a default is made from the title
   ["poster": [chapter, frame],]                  # the frame shown on the home page; default: first chapter's last frame
   "chapters": [{"slug": "...", "label": "...", "label_zh": "...",
                 "frames": [{"scene": "<scene id>", "step": 1, "title": "...", "title_zh": "...",
                             "say": "...", "say_zh": "..."}]}]}
"""
import html, json, os, pathlib, re, subprocess, sys, tempfile, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
STORY_A, STORY_B = "/* ---------- the story ---------- */", "/* ---------- the player ---------- */"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

UI = {
    "en": {"kicker": "INFRA 201 · OVERVIEW", "play": "Play the overview", "q": "QUESTION {n} OF {N}",
           "zoom": "Zoom in", "zoom_title": "Zoom in: watch this part in the full episode",
           "card_hint": "Zoom in for the full episode", "say_q": "Question {n}. {t}", "kind": "Overview",
           "intro": "{t}, in {N} questions. Each is answered with pictures from its own episode; zoom in on any picture to watch that episode in full.",
           "intro1": "{t}, in one question, answered with pictures from its episode; zoom in on any picture to watch it in full."},
    "zh": {"kicker": "INFRA 201 · 速览", "play": "播放速览", "q": "第 {n} 个问题 · 共 {N} 个",
           "zoom": "放大", "zoom_title": "放大：在完整的一集里看这一段",
           "card_hint": "放大，看完整的一集", "say_q": "第 {n} 个问题：{t}", "kind": "速览",
           "intro": "{t}，一共 {N} 个问题。每个问题都用它那一集里的画面来回答；在任何一个画面上放大，就能看完整的一集。",
           "intro1": "{t}：一个问题，用那一集里的画面来回答；在任何一个画面上放大，就能看完整的一集。"},
}

CSS = """
.zoomin{position:absolute;top:12px;right:12px;z-index:6;display:inline-flex;align-items:center;gap:7px;padding:7px 12px 7px 10px;border-radius:999px;
  font:500 13px/1 var(--f-ui-mono);color:var(--ink);background:color-mix(in srgb,var(--paper) 86%,transparent);border:1px solid var(--line-2);
  text-decoration:none;backdrop-filter:blur(6px);transition:border-color .2s,color .2s,opacity .3s}
.zoomin:hover{color:var(--accent);border-color:var(--accent)}
.zoomin svg{width:14px;height:14px}
.zoomin[hidden]{display:none}
@media (max-width:720px){.rail .act.cur .act-name{left:0;max-width:100%}}
.stage.zooming svg.active{transform:scale(1.55) !important;opacity:0 !important;transition:transform .5s cubic-bezier(.55,0,.8,.3),opacity .45s ease-in .05s !important}
.stage.zooming .narr,.stage.zooming .zoomin{opacity:0;transition:opacity .2s}
"""

ZOOM_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

# keeps the zoom link on the current scene's place in its episode, and zooms the picture before leaving
ZOOM_JS = r"""
(function () {
  const z = document.getElementById("zoomin"), stage = document.getElementById("stage"), title = document.getElementById("title");
  const sync = () => {
    const id = location.hash.replace(/^#/, "") || "start", href = ZOOM[id];
    if (href) { z.href = href; z.hidden = false; } else z.hidden = true;
  };
  new MutationObserver(sync).observe(title, { childList: true, characterData: true, subtree: true });
  ["pointerdown", "click", "touchstart"].forEach(t => z.addEventListener(t, e => e.stopPropagation()));
  z.addEventListener("click", e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    stage.classList.add("zooming");
    setTimeout(() => { location.href = z.href; }, 430);
  });
  window.addEventListener("pageshow", () => stage.classList.remove("zooming"));
  sync();
})();
"""

# draws an episode's scene as it stands at step k: what is on screen by then appears together, earlier steps first
FRAME_JS = r"""
function zoomFrame(c, id, k) {
  // works on the markup itself (no DOM), so the scene checks and stills can draw it too
  const sc = SRC[c].find(s => s.id === id);
  const src = sc.svg(), re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let out = "", last = 0, skip = 0, mt;
  const num = (a, n) => { const m = new RegExp(` data-${n}="(-?[\\d.]+)"`).exec(a); return m ? +m[1] : null; };
  while ((mt = re.exec(src))) {
    const [tag, close, , attrs, self] = mt;
    if (skip) {                       // inside an element that is not on screen at step k
      if (!self) skip += close ? -1 : 1;
      last = re.lastIndex;
      continue;
    }
    out += src.slice(last, mt.index);
    last = re.lastIndex;
    if (close) { out += tag; continue; }
    const s = num(attrs, "s"), x = num(attrs, "x"), m = num(attrs, "m");
    if ((s != null && s > k) || (x != null && x <= k)) { if (!self) skip = 1; continue; }
    let a = attrs;
    if (s != null) {
      a = a.replace(/ data-s="[^"]*"/, ' data-s="0"');
      if (s > 0) a = a.replace(/--d:([\d.]+)s/, (_, d) => `--d:${(+d + 0.6 * s).toFixed(2)}s`);
    }
    if (x != null) a = a.replace(/ data-x="[^"]*"/, "");
    if (m != null) a = m <= k ? a.replace(/ data-m="[^"]*"/, ' data-m="-1"') : a.replace(/ data-m="[^"]*"/, "");
    out += `<${mt[2]}${a}${self}>`;
  }
  return out + src.slice(last);
}
function qCard(n, N, lines, kicker, hint) {
  let s = "";
  s += T(600, 450, String(n + 1), { f: "disp", size: 400, w: 800, a: "middle", st: "fill:var(--line);fill-opacity:.5", s: 0, fx: "pop", tt: 1.6 });
  s += T(600, 150, kicker, { f: "mono", size: 15, a: "middle", col: "blue-ink", ls: 1.6, s: 0, d: 0.15 });
  const y = 292 - (lines.length - 1) * 27;
  s += T(600, y, lines, { f: "disp", size: 46, w: 750, lh: 1.17, a: "middle", s: 0, d: 0.3, fx: "rise" });
  s += T(600, y + (lines.length - 1) * 54 + 78, hint, { size: 19, a: "middle", col: "ink3", s: 0, d: 0.9 });
  return s;
}
function openCard(kicker, tlines, qs, play) {
  let s = "";
  s += T(80, 150, kicker, { f: "mono", size: 15, col: "blue-ink", ls: 1.6, s: 0, d: 0.05 });
  s += T(78, 222, tlines, { f: "disp", size: 54, w: 760, lh: 1.08, s: 0, d: 0.12, fx: "rise" });
  const btn = B(80, 452, 270, 58, play, { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
    `<path d="M104 469v24l20-12z" class="c-paper"/>`;
  s += G(btn, { s: 0, d: 0.7, act: "play", c: "cta" });
  const gap = Math.min(78, 430 / Math.max(1, qs.length));
  let y = 120 + Math.max(0, (430 - gap * qs.length) / 2);
  qs.forEach((q, i) => {
    s += T(650, y + 22, String(i + 1).padStart(2, "0"), { f: "mono", size: 16, col: "blue-ink", s: 0, d: 0.35 + i * 0.08 });
    s += T(694, y + 22, q, { size: 19, lh: 1.3, col: "ink2", s: 0, d: 0.35 + i * 0.08, fx: "rise" });
    y += gap;
  });
  return s;
}
"""


def wrap(text, n, cjk):
    """split text into lines of about n columns (CJK characters count double)"""
    w = lambda s: sum(2 if re.match(r"[　-鿿＀-￯]", ch) else 1 for ch in s)
    if cjk:  # break after punctuation when the pieces fit, else between characters
        out, cur = [], ""
        for piece in re.findall(r"[^，。：；？！、]*[，。：；？！、]?", text):
            if not piece:
                continue
            if cur and w(cur + piece) > n:
                out.append(cur); cur = ""
            while w(piece) > n:
                k = 1
                while w(piece[:k + 1]) <= n:
                    k += 1
                out.append(piece[:k]); piece = piece[k:]
            cur += piece
        return out + ([cur] if cur else [])
    out, cur = [], ""
    for word in text.split():
        if cur and w(cur + " " + word) > n:
            out.append(cur); cur = word
        else:
            cur = (cur + " " + word).strip()
    return out + ([cur] if cur else [])


def section(src, a, b):
    i, j = src.index(a), src.index(b)
    return src[i:j]


def esc_js(s):
    return json.dumps(s, ensure_ascii=False)


def episodes():
    return {e["slug"]: e for e in json.loads((ROOT / "episodes.json").read_text(encoding="utf-8"))["episodes"]}


def merge_say(topic, spec):
    """the overview speaks its episodes' terms: pronunciations = the union of their say.json files"""
    for lang, rel in (("en", "say.json"), ("zh", "zh/say.json")):
        rules, seen = [], set()
        for c in spec["chapters"]:
            f = ROOT / "sources" / c["slug"] / rel
            for r in (json.loads(f.read_text(encoding="utf-8")) if f.is_file() else []):
                if r[0] not in seen:
                    seen.add(r[0]); rules.append(r)
        out = ROOT / "sources" / "topics" / "say" / f"{topic}.{lang}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text("[\n" + ",\n".join(" " + json.dumps(r, ensure_ascii=False) for r in rules) + "\n]\n", encoding="utf-8")


def build(topic, poster=True):
    spec = json.loads((ROOT / "sources" / "topics" / f"{topic}.json").read_text(encoding="utf-8"))
    merge_say(topic, spec)
    eps = episodes()
    N = len(spec["chapters"])
    for lang in ("en", "zh"):
        z = lang == "zh"
        ui = UI[lang]
        page_of = lambda slug: (ROOT / "episodes" / slug / ("zh/index.html" if z else "index.html")).read_text(encoding="utf-8")
        shell = page_of(spec["chapters"][0]["slug"])
        title = spec["title_zh"] if z else spec["title"]
        lede = spec["lede_zh"] if z else spec["lede"]
        ep_root = "../../../episodes/" if z else "../../episodes/"
        sub = "zh/" if z else ""

        srcs, zoom = [], {}
        L = [STORY_A + "\n/* generated by scripts/topic.py from sources/topics/%s.json: edit the spec, not this page */" % topic]
        labels = [c["label_zh"] if z else c["label"] for c in spec["chapters"]]
        L.append(f"const ACTS = {esc_js(labels)};")
        L.append(f"const RAIL = {esc_js(labels)};")
        L.append("const SCENES = [];\nconst scene = o => SCENES.push(o);")
        for c in spec["chapters"]:
            story = section(page_of(c["slug"]), STORY_A, STORY_B)[len(STORY_A):]
            ids = set(re.findall(r'id: "([^"]+)", act:', story))
            for f in c["frames"]:
                if f["scene"] not in ids:
                    sys.exit(f"{topic}: {c['slug']} has no scene {f['scene']!r}")
            # the voice and scene scripts find scenes by `id: "x", act: N, ...`; hide the episodes' own scenes from them
            story = re.sub(r'(\bid: "[^"]+"), act:', r'\1, act :', story)
            story = re.sub(r"\bscene\(\{", "scene( {", story)
            srcs.append(f"/* {c['slug']} */ (() => {{\n{story}\nreturn SCENES;\n}})()")
        L.append("const SRC = [\n" + ",\n".join(srcs) + "\n];")
        L.append(FRAME_JS)

        qtitle = lambda c: (eps[c["slug"]]["title_zh"] if z else eps[c["slug"]]["title"])
        intro = spec.get("intro_zh" if z else "intro") or (ui["intro"] if N > 1 else ui["intro1"]).format(t=title, N=N)
        # wrap counts two columns per Chinese character. Keep the complete question.
        qs = [wrap(qtitle(c), 42 if z else 40, z) for c in spec["chapters"]]
        L.append(f'scene({{\n  id: "start", act: 0, title: {esc_js(title)},\n  steps: {esc_js([intro])},\n'
                 f'  svg() {{ return openCard({esc_js(ui["kicker"])}, {esc_js(wrap(title, 22 if z else 26, z))}, {esc_js(qs)}, {esc_js(ui["play"])}); }}\n}});')
        for i, c in enumerate(spec["chapters"]):
            q = qtitle(c)
            ep = f"{ep_root}{c['slug']}/{sub}"
            zoom[f"practice-q{i + 1}"] = ep
            L.append(f'scene({{\n  id: "practice-q{i + 1}", act: {i}, title: {esc_js(q)},\n'
                     f'  steps: {esc_js([ui["say_q"].format(n=i + 1, t=q)])},\n'
                     f'  svg() {{ return qCard({i}, {N}, {esc_js(wrap(q, 26 if z else 40, z))}, {esc_js(ui["q"].format(n=i + 1, N=N))}, {esc_js(ui["card_hint"] + " ⤢")}); }}\n}});')
            for j, f in enumerate(c["frames"]):
                sid = f"q{i + 1}-{j + 1}"
                zoom[sid] = f"{ep}#{f['scene']}"
                L.append(f'scene({{\n  id: "{sid}", act: {i}, title: {esc_js(f["title_zh"] if z else f["title"])},\n'
                         f'  steps: {esc_js([f["say_zh"] if z else f["say"]])},\n'
                         f'  svg() {{ return zoomFrame({i}, {esc_js(f["scene"])}, {int(f["step"])}); }}\n}});')
        L.append(f"const ZOOM = {esc_js(zoom)};\n\n")
        story = "\n".join(L)

        s = shell
        a, b = s.index(STORY_A), s.index(STORY_B)
        s = s[:a] + story + s[b:]
        # head
        s = re.sub(r"<title>.*?</title>", lambda m: f"<title>{html.escape(title)} · {ui['kind']} · Infra 201</title>", s, count=1, flags=re.S)
        s = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + html.escape(lede), s, count=1)
        s = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + html.escape(f"{title} · {ui['kind']} · Infra 201"), s, count=1)
        s = re.sub(r'(<meta property="og:description" content=")[^"]*', lambda m: m.group(1) + html.escape(lede), s, count=1)
        s = s.replace("</style>", CSS + "</style>", 1)
        # header and footer: back to this language's home
        home = "../../../zh/" if z else "../../"
        s = re.sub(r'(<header class="bar">\s*)<a href="[^"]*">', lambda m: f'{m.group(1)}<a href="{home}">', s, count=1)
        s = re.sub(r'<footer class="foot">.*?</footer>',
                   lambda m: f'<footer class="foot">\n      <a href="https://github.com/ziming-zh/infra201" target="_blank" rel="noopener">Infra 201 · GitHub</a>\n'
                   f'      <a href="{home}">Infra 201</a>\n    </footer>', s, count=1, flags=re.S)
        s = re.sub(r'(<section class="player" id="player" aria-label=")[^"]*', lambda m: m.group(1) + html.escape(f"{title} · {ui['kind']}"), s, count=1)
        s = s.replace('<div class="tick" id="tick"></div>',
                      f'<div class="tick" id="tick"></div>\n      <a class="zoomin" id="zoomin" href="#" title="{ui["zoom_title"]}" hidden>{ZOOM_ICON}<span>{ui["zoom"]}</span></a>', 1)
        s = s.replace("</script>\n</body>", ZOOM_JS + "</script>\n</body>", 1)
        s = re.sub(r'cur === 0 \? "[^"]*"', lambda m: f'cur === 0 ? "{ui["kind"]}"', s, count=1)
        assert 'id="zoomin"' in s and "const ZOOM" in s and "ZOOM[id]" in s
        out = ROOT / "topics" / topic / ("zh/index.html" if z else "index.html")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(s, encoding="utf-8")
        print("wrote", out.relative_to(ROOT))
        if poster:
            ci, fi = spec.get("poster", [0, len(spec["chapters"][0]["frames"]) - 1])
            make_poster(out, f"q{ci + 1}-{fi + 1}", out.parent / "poster.png")
            make_poster(out, f"q{ci + 1}-{fi + 1}", out.parent / "poster-dark.png", "dark")


def make_poster(page, sid, dest, theme="light"):
    """draw one scene of the overview, fully on screen, to a PNG for the home page (light or dark theme)"""
    src = page.read_text(encoding="utf-8")
    style = re.search(r"<style>(.*?)</style>", src, re.S).group(1)
    links = "\n".join(re.findall(r'<link[^>]+fonts[^>]+>', src))
    story = re.search(r'<script>\s*"use strict";(.*?)' + re.escape(STORY_B), src, re.S).group(1)
    doc = f"""<!doctype html><html data-theme="{theme}"><head><meta charset="utf-8">{links}<style>{style}
html,body{{margin:0;background:var(--paper);width:1200px;height:675px;overflow:hidden}} svg{{width:1200px;height:675px;display:block}}
.anim,.mv{{transition:none !important}} *{{animation:none !important}}</style></head><body class="instant">
<script>"use strict";{story}
const sc = SCENES.find(s => s.id === {json.dumps(sid)});
const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 1200 675"); svg.setAttribute("class", "active");
svg.innerHTML = `<g class="cam stage">${{sc.svg()}}</g>`;
svg.querySelectorAll("[data-s],[data-x],[data-m]").forEach(el => {{ const d = el.dataset;
  if (d.s != null || d.x != null) {{ el.classList.add("anim"); if ((d.s == null || +d.s <= 0) && (d.x == null || 0 < +d.x)) el.classList.add("on"); }}
  if (d.m != null && 0 >= +d.m) el.classList.add("moved");
  if (d.count != null) el.textContent = d.fmt.replace("{{}}", Number(d.count).toLocaleString("en-US", {{ minimumFractionDigits: +(d.dec || 0), maximumFractionDigits: +(d.dec || 0) }}));
  if (d.type != null && el._full) el.textContent = el._full;
}});
document.body.appendChild(svg);
</script></body></html>"""
    tmp = tempfile.mkdtemp(prefix="infra201-poster-")
    try:
        f = pathlib.Path(tmp) / "p.html"
        f.write_text(doc, encoding="utf-8")
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={tmp}/prof",
                        "--window-size=1200,675", "--virtual-time-budget=4000", f"--screenshot={dest}", f.as_uri()],
                       check=True, capture_output=True, timeout=120)
        print("wrote", dest.relative_to(ROOT))
    finally:
        shutil.rmtree(tmp, True)


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] != "build":
        sys.exit(__doc__)
    args = args[1:]
    poster = "--no-poster" not in args
    args = [a for a in args if a != "--no-poster"]
    topics = [p.stem for p in sorted((ROOT / "sources" / "topics").glob("*.json"))] if args == ["--all"] else args
    if not topics:
        sys.exit(__doc__)
    for t in topics:
        build(t, poster)

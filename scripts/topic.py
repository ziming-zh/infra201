#!/usr/bin/env python3
"""Build a topic's quick version: one page that strings its episodes together, a few frames each.

  python3 scripts/topic.py build <topic>      # sources/topics/<topic>.json -> topics/<topic>/index.html and zh/index.html
  python3 scripts/topic.py build --all

A frame is a real scene of an episode, drawn at one step, with a short caption. The page loads each
episode's story code (English from episodes/<slug>/index.html, Chinese from its zh/ page), so the
pictures are exactly the episode's; when an episode changes, rebuild its topic page.

Spec (sources/topics/<topic>.json):
  {"title": "...", "title_zh": "...", "lede": "...", "lede_zh": "...",
   "chapters": [{"slug": "...", "label": "...", "label_zh": "...",
                 "frames": [{"scene": "<scene id>", "step": 1, "title": "...", "title_zh": "...",
                             "say": "...", "say_zh": "..."}]}]}
"""
import html, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STORY_A, STORY_B = "/* ---------- the story ---------- */", "/* ---------- the player ---------- */"

UI = {
    "en": {"home": "← Infra 201", "play": "Play", "pause": "Pause", "prev": "Previous frame", "next": "Next frame",
           "full": "Watch the full episode →", "kind": "Quick version", "of": "of"},
    "zh": {"home": "← Infra 201", "play": "播放", "pause": "暂停", "prev": "上一帧", "next": "下一帧",
           "full": "看完整一集 →", "kind": "速览", "of": "/"},
}

PANEL_CSS = """
body{margin:0;background:var(--bg)}
.qv{width:min(1100px,calc(100vw - 32px));margin:0 auto;padding:18px 0 48px}
.qv-head{display:flex;justify-content:space-between;align-items:center;font:500 13px/1 var(--f-ui-mono);color:var(--ink-3)}
.qv-head a{color:var(--ink-3);text-decoration:none}.qv-head a:hover{color:var(--accent)}
.qv-head .lang a{margin-left:12px}.qv-head .lang a[aria-current]{color:var(--ink);border-bottom:2px solid var(--accent);padding-bottom:3px}
.qv h1{font:750 clamp(26px,3.4vw,40px)/1.15 var(--f-disp);margin:22px 0 8px;color:var(--ink)}
.qv .lede{font:400 16px/1.6 var(--f-body);color:var(--ink-2);margin:0 0 18px;max-width:780px}
.qv-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.qv-tabs button{font:500 13px/1 var(--f-body);padding:8px 12px;border-radius:999px;border:1px solid var(--line-2);background:transparent;color:var(--ink-2);cursor:pointer}
.qv-tabs button[aria-current]{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.qv .stage{cursor:default}
.qv .stage svg{opacity:1;visibility:visible;transform:none}
.qv-cap{display:grid;grid-template-columns:1fr auto;gap:8px 16px;align-items:start;margin-top:12px}
.qv-cap h2{font:650 19px/1.35 var(--f-disp);margin:0;color:var(--ink)}
.qv-cap p{grid-column:1/-1;font:400 16px/1.65 var(--f-body);color:var(--ink-2);margin:0;min-height:3.3em}
.qv-cap .full{font:500 13px/1.4 var(--f-body);color:var(--accent);text-decoration:none;white-space:nowrap}
.qv-ctrl{display:flex;align-items:center;gap:8px;margin-top:14px;flex-wrap:wrap}
.qv-ctrl button{height:36px;min-width:36px;border-radius:10px;border:1px solid var(--line-2);background:transparent;color:var(--ink);cursor:pointer;font:500 13px/1 var(--f-body);padding:0 10px}
.qv-dots{display:flex;gap:5px;margin-left:6px}
.qv-dots button{width:26px;min-width:26px;height:26px;border-radius:50%;padding:0;font:500 11px/1 var(--f-ui-mono);color:var(--ink-3)}
.qv-dots button[aria-current]{background:var(--accent);border-color:var(--accent);color:var(--paper)}
.qv-count{margin-left:auto;font:500 12px/1 var(--f-ui-mono);color:var(--ink-3)}
"""

PANEL_JS = r"""
(function () {
  const $ = id => document.getElementById(id);
  const stage = $("qv-stage"), tabs = $("qv-tabs"), dots = $("qv-dots");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let ci = 0, fi = 0, playing = !reduce, timer = 0;
  const flat = [];
  SPEC.chapters.forEach((c, i) => c.frames.forEach((f, j) => flat.push([i, j])));
  function draw(sc, from, to) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 1200 675");
    svg.setAttribute("class", "active");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", sc.title);
    svg.innerHTML = `<g>${sc.svg()}</g>`;
    const items = Array.from(svg.querySelectorAll("[data-s],[data-x],[data-m]"));
    const set = k => items.forEach(el => {
      const d = el.dataset;
      if (d.s != null || d.x != null) {
        el.classList.add("anim");
        el.classList.toggle("on", (d.s == null || +d.s <= k) && (d.x == null || k < +d.x));
      }
      if (d.m != null) el.classList.toggle("moved", k >= +d.m);
      if (d.count != null) el.textContent = d.fmt.replace("{}", Number(d.count).toLocaleString("en-US", { minimumFractionDigits: +(d.dec || 0), maximumFractionDigits: +(d.dec || 0) }));
    });
    set(from);
    stage.replaceChildren(svg);
    if (reduce) set(to); else requestAnimationFrame(() => requestAnimationFrame(() => set(to)));
  }
  function show(i, j) {
    ci = i; fi = j;
    const c = SPEC.chapters[i], f = c.frames[j];
    const sc = SCENES_BY[i].find(s => s.id === f.scene);
    const prev = j > 0 ? c.frames[j - 1] : null;
    const from = prev && prev.scene === f.scene && prev.step < f.step ? prev.step : -1;
    draw(sc, from, f.step);
    $("qv-title").textContent = f.title;
    $("qv-say").textContent = f.say;
    $("qv-full").href = c.href;
    [...tabs.children].forEach((b, k) => k === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"));
    dots.replaceChildren(...c.frames.map((_, k) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = k + 1; b.setAttribute("aria-label", `${UI.next} ${k + 1}`);
      if (k === j) b.setAttribute("aria-current", "true");
      b.onclick = () => { stop(); show(i, k); };
      return b;
    }));
    const n = flat.findIndex(([a, b]) => a === i && b === j);
    $("qv-count").textContent = `${n + 1} ${UI.of} ${flat.length}`;
    arm();
  }
  function step(d) { const n = flat.findIndex(([a, b]) => a === ci && b === fi); const [i, j] = flat[(n + d + flat.length) % flat.length]; show(i, j); }
  function arm() { clearTimeout(timer); if (playing) timer = setTimeout(() => step(1), Math.min(22000, Math.max(6500, 2500 + 62 * $("qv-say").textContent.length))); }
  function stop() { playing = false; clearTimeout(timer); $("qv-play").textContent = UI.play; }
  $("qv-play").textContent = playing ? UI.pause : UI.play;
  $("qv-play").onclick = () => { if (playing) stop(); else { playing = true; $("qv-play").textContent = UI.pause; step(1); } };
  $("qv-prev").onclick = () => { stop(); step(-1); };
  $("qv-next").onclick = () => { stop(); step(1); };
  document.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { stop(); step(1); }
    else if (e.key === "ArrowLeft") { stop(); step(-1); }
    else if (e.key === "p" || e.key === "P") $("qv-play").click();
  });
  SPEC.chapters.forEach((c, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = c.label;
    b.onclick = () => { stop(); show(i, 0); };
    tabs.appendChild(b);
  });
  show(0, 0);
})();
"""


def section(src, a, b):
    i, j = src.index(a), src.index(b)
    return src[i:j]


def build(topic):
    spec = json.loads((ROOT / "sources" / "topics" / f"{topic}.json").read_text(encoding="utf-8"))
    for lang in ("en", "zh"):
        z = lang == "zh"
        first = spec["chapters"][0]["slug"]
        base_page = (ROOT / "episodes" / first / ("zh/index.html" if z else "index.html")).read_text(encoding="utf-8")
        style = re.search(r"<style>(.*?)</style>", base_page, re.S).group(1)
        fonts = "\n".join(re.findall(r'<link rel="(?:preconnect|stylesheet)"[^>]*>', base_page))
        helpers = re.search(r'<script>\s*"use strict";(.*?)' + re.escape(STORY_A), base_page, re.S).group(1)
        stories = []
        chapters = []
        for c in spec["chapters"]:
            page = (ROOT / "episodes" / c["slug"] / ("zh/index.html" if z else "index.html")).read_text(encoding="utf-8")
            story = section(page, STORY_A, STORY_B)
            ids = set(re.findall(r'id: "([^"]+)", act:', story))
            for f in c["frames"]:
                if f["scene"] not in ids:
                    sys.exit(f"{topic}: {c['slug']} has no scene {f['scene']!r}")
            stories.append(f"(() => {{\n{story}\nreturn SCENES;\n}})()")
            chapters.append({
                "label": c["label_zh"] if z else c["label"],
                "href": f"../../../episodes/{c['slug']}/zh/" if z else f"../../episodes/{c['slug']}/",
                "frames": [{"scene": f["scene"], "step": f["step"], "title": f["title_zh"] if z else f["title"],
                            "say": f["say_zh"] if z else f["say"]} for f in c["frames"]],
            })
        ui = UI[lang]
        title = spec["title_zh"] if z else spec["title"]
        lede = spec["lede_zh"] if z else spec["lede"]
        js_spec = json.dumps({"chapters": chapters}, ensure_ascii=False)
        stories_js = ",\n".join(stories)
        ui_js = json.dumps(ui, ensure_ascii=False)
        home = "../../../" if z else "../../"
        langs = ('<a href="../" lang="en">EN</a><a href="./" aria-current="page" lang="zh-CN">中文</a>' if z
                 else '<a href="./" aria-current="page" lang="en">EN</a><a href="zh/" lang="zh-CN">中文</a>')
        doc = f"""<!doctype html>
<html lang="{'zh-CN' if z else 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · {ui['kind']} · Infra 201</title>
<meta name="description" content="{html.escape(lede)}">
{fonts}
<style>{style}{PANEL_CSS}</style>
</head>
<body>
<main class="qv">
  <div class="qv-head"><a href="{home}">{ui['home']}</a>
    <span class="lang">{langs}</span></div>
  <h1>{html.escape(title)}</h1>
  <p class="lede">{html.escape(lede)}</p>
  <nav class="qv-tabs" id="qv-tabs" aria-label="{html.escape(title)}"></nav>
  <div class="stage" id="qv-stage"></div>
  <div class="qv-cap"><h2 id="qv-title"></h2><a class="full" id="qv-full" href="#">{ui['full']}</a><p id="qv-say" aria-live="polite"></p></div>
  <div class="qv-ctrl">
    <button type="button" id="qv-prev" aria-label="{ui['prev']}">←</button>
    <button type="button" id="qv-play"></button>
    <button type="button" id="qv-next" aria-label="{ui['next']}">→</button>
    <span class="qv-dots" id="qv-dots"></span>
    <span class="qv-count" id="qv-count"></span>
  </div>
</main>
<script>
"use strict";
{helpers}
const UI = {ui_js};
const SPEC = {js_spec};
const SCENES_BY = [
{stories_js}
];
{PANEL_JS}
</script>
</body>
</html>
"""
        out = ROOT / "topics" / topic / ("zh/index.html" if z else "index.html")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(doc, encoding="utf-8")
        print("wrote", out.relative_to(ROOT))


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] != "build":
        sys.exit(__doc__)
    topics = [p.stem for p in (ROOT / "sources" / "topics").glob("*.json")] if sys.argv[2] == "--all" else sys.argv[2:]
    for t in topics:
        build(t)

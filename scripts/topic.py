#!/usr/bin/env python3
"""Build a topic's overview: one narrated animation that answers every question of the topic in turn,
with the episodes' own pictures, and lets the reader zoom in to watch that episode.

  python3 scripts/topic.py build <topic> [<topic> ...]   # sources/topics/<topic>.json -> topics/<topic>/index.html, zh/index.html, poster.png
  python3 scripts/topic.py build --all
  python3 scripts/topic.py build --no-poster <topic>     # skip the posters (they need Google Chrome)

The overview is an ordinary animated-talk page (same player, voice, subtitles, music), so make_voice.py
and make_music.py work on it as on an episode:
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --engine edge --voice en-US-AndrewMultilingualNeural --rate 0 --say sources/topics/say/<topic>.en.json
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --lang zh --say sources/topics/say/<topic>.zh.json
(build writes those two say files: the union of the episodes' own say.json, so don't edit them; fix the episode's)
  python3 $AT/scripts/make_music.py --style study --out topics/<topic>/music.m4a

Its scenes, in order:
  start               the title, the job's stages beside it, the Play button; says intro.open (what this part of AI infra is)
  job                 a demo of the job: the work moves through the stages (intro.flow), then why it matters (intro.why)
  stops               the stages that hold questions, in work order; each question hangs under its stage (map.nodes[].say)
  then per question, from the whole job down to the example and back (sources/BRIEF-topics.md says how to write them):
  q<n>-ask            the question's own card: which question this is, and the question in full, read aloud (ask),
                      so a viewer knows what is being asked before the map and the case, and one question
                      doesn't run on into the next
  q<n>                where: the chapter's map with this question's stages lit; at step 1 the camera pushes into them
  q<n>-setup          the case, on an earlier scene of the episode
  q<n>-answer         the answer, on the episode scene that carries it (q<n> itself when the chapter has no "where")
  q<n>-take           the whole map again, with the takeaway under it
  Each scene's title is the question; zoom in goes to that place in the episode.

The page loads each episode's story code (English from episodes/<slug>/index.html, Chinese from its zh/ page),
so the pictures are exactly the episode's: when an episode's scenes change, rebuild its topic and re-voice it.
scripts/where.py puts the same where and takeaway scenes into each episode.

Spec (sources/topics/<topic>.json):
  {"title": "...", "title_zh": "...", "lede": "...", "lede_zh": "...",
   ["poster": chapter,]                           # whose answer is drawn on the home page (its last step); default 0
   "map": {"caption": "ONE TRAINING JOB", "caption_zh": "...",
           "nodes": [{"id": "...", "label": "...", "label_zh": "..."}, ...],      # 4-7 stages, in the order work flows
           "back": [["from id", "to id", "label", "label_zh"]]},                    # optional loops drawn under the row
   "intro": {"open": "...", "open_zh": "...",               # one sentence: what this part of the job is, for a newcomer
             "flow": [{"nodes": ["id", ...], "say": "...", "say_zh": "...",          # 2-5 steps of the work, in order
                       ["show": "...", "show_zh": "..."]}, ...],                       # a few words drawn above the lit stages
             "why": [{"say": "...", "say_zh": "..."}]},                               # 1-2 lines: why it matters (cost, failure)
   (each map node that holds a question also takes "say", "say_zh": one line naming what goes wrong there, i.e. its questions)
   "chapters": [{"slug": "...", "label": "...", "label_zh": "...",   ["stage": "id",]   # where its card hangs; default where.nodes[0]
                 "ask": "...", "ask_zh": "...",   # the question as a newcomer needs it: the situation and what is asked, <= 30 words;
                                                  # default: the episode's title
                 "where": {"nodes": ["id", ...], "steps": [stage, trouble], "steps_zh": [...]},
                 "setup": {"scene": "<scene id>", "steps": [...], "steps_zh": [...], ["at": [k, ...]]},
                 "scene": "<scene id>", ["at": [k, ...],]  # the answer: one line per step (or per step listed in at)
                 "steps": ["...", ...], "steps_zh": ["...", ...],
                 "takeaway": "...", "takeaway_zh": "..."}]}
  where, setup and takeaway are optional (a chapter without them shows only its answer, the old form).
"""
import html, json, os, pathlib, re, subprocess, sys, tempfile, shutil
sys.dont_write_bytecode = True
from catalog import DIFFICULTY   # easy / medium / hard, with their English and Chinese labels

ROOT = pathlib.Path(__file__).resolve().parent.parent
STORY_A, STORY_B = "/* ---------- the story ---------- */", "/* ---------- the player ---------- */"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

UI = {
    "en": {"kicker": "INFRA 201 · OVERVIEW", "play": "Play the overview", "q": "QUESTION {n} OF {N}",
           "zoom": "Zoom in", "zoom_title": "Zoom in: watch this part in the full episode",
           "kind": "Overview", "take": "TAKEAWAY", "why": "WHY IT MATTERS",},
    "zh": {"kicker": "INFRA 201 · 速览", "play": "播放速览", "q": "第 {n} 个问题 · 共 {N} 个",
           "zoom": "放大", "zoom_title": "放大：在完整的一集里看这一段",
           "kind": "速览", "take": "记住这一句", "why": "为什么重要",},
}

CSS = """
.zoomin{position:absolute;top:12px;right:12px;z-index:6;display:inline-flex;align-items:center;gap:7px;padding:7px 12px 7px 10px;border-radius:999px;
  font:500 13px/1 var(--f-ui-mono);color:var(--ink);background:color-mix(in srgb,var(--paper) 86%,transparent);border:1px solid var(--line-2);
  text-decoration:none;backdrop-filter:blur(6px);transition:border-color .2s,color .2s,opacity .3s}
.zoomin:hover{color:var(--accent);border-color:var(--accent)}
.zoomin svg{width:14px;height:14px}
.zoomin[hidden]{display:none}
.zoomin .lvl{display:inline-flex;align-items:center;gap:5px;padding:0 9px 0 0;margin-right:2px;border-right:1px solid var(--line-2);font-weight:600}
.zoomin .lvl::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.zoomin .lvl:empty{display:none}
.zoomin .lvl-easy{color:var(--green-ink)} .zoomin .lvl-medium{color:var(--amber-ink)} .zoomin .lvl-hard{color:var(--red-ink)}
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
    const lv = LVL[id], b = document.getElementById("lvl");
    if (b) { b.className = lv ? "lvl lvl-" + lv[0] : "lvl"; b.textContent = lv ? lv[1] : ""; }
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
// an episode scene played on a chosen subset of its steps: overview step j shows the episode's step at[j]
// (an element entering at step s enters at the first j whose at[j] >= s; one that never shows is parked at step 99)
function atFrame(src, at) {
  if (!at) return src;
  const to = v => { const j = at.findIndex(k => k >= v); return j < 0 ? 99 : j; };
  return src.replace(/ data-([sxm])="(-?[\d.]+)"/g, (all, n, v) => ` data-${n}="${+v < 0 ? v : to(+v)}"`);
}
// the difficulty badge under a question's number: green easy, yellow (amber) medium, red hard
const LVL_COL = { easy: "green", medium: "amber", hard: "red" };
function lvlPill(x, y, lv, cjk, o) {
  if (!lv) return "";
  const [key, label] = lv, col = LVL_COL[key], fs = cjk ? 13 : 12;
  const w = Math.round((cjk ? label.length * fs : label.length * fs * 0.6) + 12);
  return G(`<rect x="${x}" y="${y}" width="${w}" height="20" rx="10" class="c-${col}-soft"/>` +
    T(x + w / 2, y + 14.5, label, { f: cjk ? null : "mono", size: fs, w: 600, a: "middle", col: col + "-ink" }), o);
}
function openCard(kicker, tlines, play, M) {
  let s = "";
  s += T(80, 150, kicker, { f: "mono", size: 15, col: "blue-ink", ls: 1.6, s: 0, d: 0.05 });
  s += T(78, 222, tlines, { f: "disp", size: 54, w: 760, lh: 1.08, s: 0, d: 0.12, fx: "rise" });
  const btn = B(80, 452, 270, 58, play, { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
    `<path d="M104 469v24l20-12z" class="c-paper"/>`;
  s += G(btn, { s: 0, d: 0.7, act: "play", c: "cta" });
  if (!M) return s;
  // on the right, the job as a column of stages: the picture the rest of the opening walks through
  const n = M.nodes.length, top = 110, gap = 14, h = Math.min(58, (440 - (n - 1) * gap) / n), x = 760, w = 300;
  s += T(x + w / 2, top - 26, M.caption, { f: "mono", size: 14, col: "blue-ink", a: "middle", ls: 1.6, s: 0, d: 0.3 });
  M.nodes.forEach((d, i) => {
    const y = top + i * (h + gap);
    s += G(B(x, y, w, h, d.label.join(" "), { k: "card", size: 18, r: 12 }), { s: 0, d: 0.35 + 0.06 * i, fx: "rise" });
    if (i < n - 1) s += G(AR(x + w / 2, y + h + 2, x + w / 2, y + h + gap - 2, { col: "line2", sw: 2 }), { s: 0, d: 0.4 + 0.06 * i });
  });
  return s;
}
// a question opens on its own card, so the viewer knows what is asked before the map and the case,
// and the last question's takeaway doesn't run on into this one: which question it is, then the question in full
function askCard(kicker, qlines) {
  let s = T(80, 172, kicker, { f: "mono", size: 15, col: "blue-ink", ls: 1.6, s: 0, d: 0.05 });
  s += G(`<rect x="80" y="196" width="64" height="4" rx="2" class="c-blue"/>`, { s: 0, d: 0.12 });
  s += T(78, 268, qlines, { f: "disp", size: qlines.length > 3 ? 40 : 46, lh: 1.2, w: 700, s: 0, d: 0.2, fx: "rise" });
  return s;
}
// the row of stages both opening scenes share; returns its geometry with it
function jobRow(M, y, h) {
  const n = M.nodes.length, gap = 48, w = Math.min(176, (1110 - (n - 1) * gap) / n);
  const total = n * w + (n - 1) * gap, x0 = 600 - total / 2, X = i => x0 + i * (w + gap);
  let row = T(600, y - 40, M.caption, { f: "mono", size: 16, col: "blue-ink", a: "middle", ls: 1.6, s: 0 });
  M.nodes.forEach((d, i) => {
    row += G(B(X(i), y, w, h, d.label, { k: "card", size: 19, r: 14 }), { s: 0, d: 0.1 + 0.07 * i, fx: "rise" });
    if (i < n - 1) row += G(AR(X(i) + w + 6, y + h / 2, X(i + 1) - 6, y + h / 2, { col: "line2", sw: 2 }), { s: 0, d: 0.15 + 0.07 * i });
  });
  return { row, X, w, at: id => M.nodes.findIndex(d => d.id === id) };
}
// a stage lit at the steps in ks: solid while lit, soft blue once the work has passed through it
function litStage(M, R, y, h, i, ks, last) {
  if (!ks.length) return "";
  const d = M.nodes[i];
  let s = G(B(R.X(i), y, R.w, h, d.label, { k: "blue", size: 19, r: 14 }), { s: ks[0], d: 0.05 });
  let a = 0;
  while (a < ks.length) {           // one solid box per run of consecutive steps
    let b = a;
    while (b + 1 < ks.length && ks[b + 1] === ks[b] + 1) b++;
    s += G(B(R.X(i), y, R.w, h, d.label, { k: "solid-blue", size: 19, r: 14 }), { s: ks[a], d: 0.1, ...(ks[b] + 1 <= last ? { x: ks[b] + 1 } : {}) });
    a = b + 1;
  }
  return s;
}
// what the job does: the work moves through the stages (flow[k] = the stages lit at step k),
// then the whole row stays as it is while the next steps say why the job matters (why[j], drawn under the row)
function jobFlow(M, flow, why, kicker, notes = [], cjk = false) {
  const y = 230, h = 104, R = jobRow(M, y, h), last = flow.length + why.length - 1;
  let s = R.row;
  (M.back || []).forEach(([a, b, label]) => {
    const ax = R.X(R.at(a)) + R.w / 2, bx = R.X(R.at(b)) + R.w / 2, yb = y + h + 4;
    s += G(ARC([ax, yb, ax, yb + 60, bx, yb + 60, bx, yb], { col: "line2", sw: 2, dash: true }) +
      (label ? T((ax + bx) / 2, yb + 82, label, { size: 16, col: "ink3", a: "middle" }) : ""), { s: 0, d: 0.5 });
  });
  M.nodes.forEach((d, i) => {
    const ks = flow.map((f, k) => (f.includes(d.id) ? k : -1)).filter(k => k >= 0);
    s += litStage(M, R, y, h, i, ks, last);
  });
  // what happens there, in a few words, pinned under the stages lit at that step
  notes.forEach((note, k) => {
    if (!note || !note.length) return;
    const xs = flow[k].map(id => R.X(R.at(id)) + R.w / 2);
    let cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const half = Math.max(...note.map(l => l.length)) * (cjk ? 20 : 10.5) / 2;
    cx = Math.max(60 + half, Math.min(1140 - half, cx));
    const ny = y - 78 - (note.length - 1) * 26;
    s += G(T(cx, ny, note, { size: 20, lh: 1.3, w: 600, col: "blue-ink", a: "middle" }), { s: k, d: 0.35, fx: "rise", ...(k < last ? { x: k + 1 } : {}) });
  });
  if (why.length) s += T(150, 432, kicker, { f: "mono", size: 15, col: "blue-ink", ls: 1.6, s: flow.length, d: 0.2 });
  why.forEach((lines, j) => {
    const k = flow.length + j;
    s += T(150, 478, lines, { f: "disp", size: lines.length > 2 ? 28 : 32, lh: 1.25, w: 600, col: "ink", s: k, d: 0.3, fx: "rise", ...(k < last ? { x: k + 1 } : {}) });
  });
  return s;
}
// where each question happens: one step per stage that holds questions; the stage lights and its
// questions hang under it as numbered cards, which stay as the walk moves on
// stops[k] = stage id lit at step k; cards = [{n, node, label: [lines], lvl}]
function jobStops(M, stops, cards, cjk) {
  const y = 96, h = 88, R = jobRow(M, y, h), last = stops.length - 1;
  let s = R.row;
  M.nodes.forEach((d, i) => { s += litStage(M, R, y, h, i, stops.map((id, k) => (id === d.id ? k : -1)).filter(k => k >= 0), last); });
  const size = R.w < 140 ? 15 : 17, lh = size * 1.22;
  // the tallest column decides the spacing: cards end above the subtitles (y 560)
  const colH = id => cards.filter(c => c.node === id).reduce((t, c) => t + 32 + c.label.length * lh, 0);
  const tallest = Math.max(...M.nodes.map(d => colH(d.id) + 10 * (cards.filter(c => c.node === d.id).length - 1)));
  const gap = tallest > 330 ? 6 : 10;
  M.nodes.forEach((d, i) => {
    const k = stops.indexOf(d.id);
    if (k < 0) return;
    let cy = y + h + 26;
    cards.filter(c => c.node === d.id).forEach((c, j) => {
      const ch = 32 + c.label.length * lh, x = R.X(i);
      let card = `<rect x="${x}" y="${cy}" width="${R.w}" height="${ch}" rx="10" class="c-paper s-line2" style="stroke-width:1.5"/>`;
      card += `<rect x="${x}" y="${cy}" width="5" height="${ch}" rx="2.5" class="c-${c.lvl ? LVL_COL[c.lvl[0]] : "blue"}"/>`;
      card += T(x + 14, cy + 20, "Q" + String(c.n).padStart(2, "0"), { f: "mono", size: 13, col: "blue-ink", w: 600 });
      card += T(x + 14, cy + 22 + lh * 0.95, c.label, { size, lh: 1.22, col: "ink", w: 550 });
      s += G(card, { s: k, d: 0.25 + 0.12 * j, fx: "rise" });
      // the stage now being read: its cards outlined in blue
      s += G(`<rect x="${x}" y="${cy}" width="${R.w}" height="${ch}" rx="10" class="s-blue" style="fill:none;stroke-width:2"/>`, { s: k, d: 0.25 + 0.12 * j, ...(k < last ? { x: k + 1 } : {}) });
      cy += ch + gap;
    });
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
            # a piece too long for one line breaks between characters, never inside a Latin word or number
            toks = re.findall(r"[A-Za-z0-9][A-Za-z0-9.+/%'-]* ?|.", piece)
            for t in (toks if w(cur + piece) > n else [piece]):
                if cur and w(cur + t.rstrip()) > n:
                    out.append(cur.rstrip()); cur = ""
                cur += t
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
    for c in spec["chapters"]:
        # the answer: at most 4 steps and ~75 words
        words = sum(len(x.split()) for x in c["steps"])
        assert len(c["steps"]) == len(c["steps_zh"]) <= 4 and words <= 75, \
            f"{topic}/{c['slug']}: {len(c['steps'])} steps, {words} words; keep <= 4 steps, <= 75 words"
        # where it sits in the job (2 lines: the stage's work, then the trouble in it), the set-up, the takeaway
        if "where" in c:
            assert "map" in spec, f"{topic}: chapters name a place in the job, but the spec has no map"
            w = c["where"]
            assert len(w["steps"]) == len(w["steps_zh"]) == 2, f"{topic}/{c['slug']}: where needs 2 lines (the stage, then the trouble)"
            ids = {d["id"] for d in spec["map"]["nodes"]}
            assert set(w["nodes"]) <= ids, f"{topic}/{c['slug']}: where names {set(w['nodes']) - ids}, not on the map"
        if "setup" in c:
            assert 1 <= len(c["setup"]["steps"]) == len(c["setup"]["steps_zh"]) <= 3, f"{topic}/{c['slug']}: setup takes 1-3 lines"
        assert ("takeaway" in c) == ("takeaway_zh" in c), f"{topic}/{c['slug']}: takeaway in one language only"
        assert ("ask" in c) == ("ask_zh" in c), f"{topic}/{c['slug']}: ask in one language only"
        assert len(c.get("ask", "").split()) <= 30, f"{topic}/{c['slug']}: ask runs {len(c['ask'].split())} words; keep the question under 30"
        total = sum(len(x.split()) for x in c["steps"] + c.get("where", {}).get("steps", []) + c.get("setup", {}).get("steps", []) + [c.get("takeaway", "")])
        assert total <= 140, f"{topic}/{c['slug']}: {total} words in all; keep a question under about a minute (140 words)"
    # the opening: what the job does (intro.flow lights its stages in order), why it matters (intro.why),
    # then the stages that hold questions, each with one spoken line (map.nodes[].say)
    assert "map" in spec and "intro" in spec, f"{topic}: the opening needs a map and an intro"
    I, stage_ids = spec["intro"], [d["id"] for d in spec["map"]["nodes"]]
    assert "open" in I and "open_zh" in I, f"{topic}: intro needs open and open_zh"
    assert 2 <= len(I["flow"]) <= 5 and 1 <= len(I["why"]) <= 2, f"{topic}: intro takes 2-5 flow lines and 1-2 why lines"
    for f in I["flow"]:
        assert f["nodes"] and set(f["nodes"]) <= set(stage_ids), f"{topic}: intro.flow names {set(f['nodes']) - set(stage_ids)}, not on the map"
    def stage_of(c):   # the stage a question hangs under: "stage" if given, else the first stage its where lights
        st = c.get("stage") or c["where"]["nodes"][0]
        assert st in stage_ids, f"{topic}/{c['slug']}: stage {st!r} is not on the map"
        return st
    held = {stage_of(c) for c in spec["chapters"]}
    for d in spec["map"]["nodes"]:
        if d["id"] in held:
            assert d.get("say") and d.get("say_zh"), f"{topic}: stage {d['id']!r} holds questions, so it needs say and say_zh"
    for part in [I["open"]] + [f["say"] for f in I["flow"]] + [w["say"] for w in I["why"]] + [d.get("say", "") for d in spec["map"]["nodes"]]:
        assert len(part.split()) <= 40, f"{topic}: an opening line runs {len(part.split())} words; keep each under 40"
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
            if c["scene"] not in ids:
                sys.exit(f"{topic}: {c['slug']} has no scene {c['scene']!r}")
            def nsteps(sid):
                if sid not in ids:
                    sys.exit(f"{topic}: {c['slug']} has no scene {sid!r}")
                m = re.search(r'id: "%s", act: \d+, title: "(?:[^"\\]|\\.)*",\s*steps: \[(.*?)\],\n\s*svg\(\)' % re.escape(sid), story, re.S)
                return len(re.findall(r'"(?:[^"\\]|\\.)*"', m.group(1)))
            for part in [c] + ([c["setup"]] if "setup" in c else []):
                n, at = nsteps(part["scene"]), part.get("at")
                if at is None and n != len(part["steps"]):
                    sys.exit(f"{topic}: {c['slug']}#{part['scene']} has {n} steps; the spec narrates {len(part['steps'])} (or give \"at\")")
                if at is not None and (len(at) != len(part["steps"]) or sorted(at) != at or not all(0 <= k < n for k in at)):
                    sys.exit(f"{topic}: {c['slug']}#{part['scene']}: \"at\" must give one rising step (0-{n - 1}) per line")
            # the voice and scene scripts find scenes by `id: "x", act: N, ...`; hide the episodes' own scenes from them
            story = re.sub(r'(\bid: "[^"]+"), act:', r'\1, act :', story)
            story = re.sub(r"\bscene\(\{", "scene( {", story)
            srcs.append(f"/* {c['slug']} */ (() => {{\n{story}\nreturn SCENES;\n}})()")
        L.append("const SRC = [\n" + ",\n".join(srcs) + "\n];")
        L.append(FRAME_JS)
        L.append((ROOT / "scripts" / "jobmap.js").read_text(encoding="utf-8"))

        qtitle = lambda c: (eps[c["slug"]]["title_zh"] if z else eps[c["slug"]]["title"])
        def keep_punct(ls):   # a line may not start with closing punctuation: pull it up onto the line before
            ls = [ls] if isinstance(ls, str) else list(ls)
            for j in range(len(ls) - 1, 0, -1):
                while ls[j] and ls[j][0] in "？?。，、：；！!）)":
                    ls[j - 1] += ls[j][0]; ls[j] = ls[j][1:]
            return [l for l in ls if l.strip()]
        lvls = []
        for c in spec["chapters"]:
            k = eps[c["slug"]].get("difficulty")
            lvls.append([k, DIFFICULTY[k][1 if z else 0]] if k in DIFFICULTY else None)
        M = spec["map"]
        jm = {"caption": M["caption_zh"] if z else M["caption"], "back": [[a, b, (lab_zh if z else lab)] for a, b, lab, lab_zh in M.get("back", [])],
              "nodes": [{"id": d["id"], "label": keep_punct(wrap(d["label_zh"] if z else d["label"], 10 if z else 11, z))} for d in M["nodes"]]}
        L.append(f"const JOB = {esc_js(jm)};")
        # the opening says what this part of the job does and why it matters, then where on it each question happens:
        #   start   the title, with the job's stages beside it and the Play button
        #   job     the work moves through the stages (intro.flow), then why the job matters (intro.why)
        #   stops   the stages that hold questions, in the order work reaches them, each question hung under its stage
        I = spec["intro"]
        txt = lambda o, k="say": o[k + "_zh"] if z else o[k]
        L.append(f'scene({{\n  id: "start", act: 0, title: {esc_js(title)},\n  steps: {esc_js([txt(I, "open")])},\n'
                 f'  svg() {{ return openCard({esc_js(ui["kicker"])}, {esc_js(wrap(title, 18 if z else 17, z))}, {esc_js(ui["play"])}, JOB); }}\n}});')
        flow = [f["nodes"] for f in I["flow"]]
        why = [keep_punct(wrap(txt(w), 40 if z else 52, z)) for w in I["why"]]
        notes = [keep_punct(wrap(txt(f, "show"), 26 if z else 30, z)) if f.get("show") else [] for f in I["flow"]]
        L.append(f'scene({{\n  id: "job", act: 0, title: {esc_js(title)},\n  steps: {esc_js([txt(f) for f in I["flow"]] + [txt(w) for w in I["why"]])},\n'
                 f'  svg() {{ return jobFlow(JOB, {esc_js(flow)}, {esc_js(why)}, {esc_js(ui["why"])}, {esc_js(notes)}, {esc_js(z)}); }}\n}});')
        n_nodes = len(M["nodes"])
        cw = min(176, (1110 - (n_nodes - 1) * 48) / n_nodes)          # a card is as wide as its stage (jobRow)
        cols = int((cw - 24) / ((15 if cw < 140 else 17) * 0.53))
        cards = [{"n": i + 1, "node": stage_of(c), "lvl": lvls[i],
                  "label": keep_punct(wrap(c["label_zh"] if z else c["label"], cols, z))} for i, c in enumerate(spec["chapters"])]
        stops = [d for d in M["nodes"] if any(cd["node"] == d["id"] for cd in cards)]
        L.append(f'scene({{\n  id: "stops", act: 0, title: {esc_js(title)},\n  steps: {esc_js([txt(d) for d in stops])},\n'
                 f'  svg() {{ return jobStops(JOB, {esc_js([d["id"] for d in stops])}, {esc_js(cards)}, {esc_js(z)}); }}\n}});')
        lv_of = {}
        # a question, from the whole job down to the example and back:
        #   q<n>          where:    the job's stages, this question's lit; at step 1 the camera pushes into them
        #   q<n>-setup    the situation, on an earlier scene of the episode
        #   q<n>-answer   the answer, on the episode's scene      (q<n> when the chapter has no "where")
        #   q<n>-take     takeaway: the whole job again, and one sentence to keep
        for i, c in enumerate(spec["chapters"]):
            q, n = qtitle(c), i + 1
            ep = f"{ep_root}{c['slug']}/{sub}"
            say = lambda part: esc_js(part["steps_zh"] if z else part["steps"])
            ans = f"q{n}-answer" if "where" in c else f"q{n}"
            ask = (c.get("ask_zh") if z else c.get("ask")) or q
            label = c["label_zh"] if z else c["label"].upper()
            kicker = ui["q"].format(n=n, N=N) + "  ·  " + label
            zoom[f"q{n}-ask"] = ep
            L.append(f'scene({{\n  id: "q{n}-ask", act: {i}, title: {esc_js(q)},\n  steps: {esc_js([ask])},\n'
                     f'  svg() {{ return askCard({esc_js(kicker)}, {esc_js(keep_punct(wrap(ask, 40, z)))}); }}\n}});')
            if "where" in c:
                zoom[f"q{n}"] = f"{ep}#where"
                L.append(f'scene({{\n  id: "q{n}", act: {i}, title: {esc_js(q)},\n  steps: {say(c["where"])},\n'
                         f'  svg() {{ return jobMap(JOB, {esc_js(c["where"]["nodes"])}, "where"); }}\n}});')
            if "setup" in c:
                st = c["setup"]
                zoom[f"q{n}-setup"] = f"{ep}#{st['scene']}"
                L.append(f'scene({{\n  id: "q{n}-setup", act: {i}, title: {esc_js(q)},\n  steps: {say(st)},\n'
                         f'  svg() {{ return atFrame(SRC[{i}].find(s => s.id === {esc_js(st["scene"])}).svg(), {esc_js(st.get("at"))}); }}\n}});')
            zoom[ans] = f"{ep}#{c['scene']}"
            L.append(f'scene({{\n  id: "{ans}", act: {i}, title: {esc_js(q)},\n  steps: {say(c)},\n'
                     f'  svg() {{ return atFrame(SRC[{i}].find(s => s.id === {esc_js(c["scene"])}).svg(), {esc_js(c.get("at"))}); }}\n}});')
            if "takeaway" in c:
                take = c["takeaway_zh"] if z else c["takeaway"]
                zoom[f"q{n}-take"] = f"{ep}#take"
                hi = c.get("where", {}).get("nodes", [])
                body = (f'jobMap(JOB, {esc_js(hi)}, "take", {esc_js(keep_punct(wrap(take, 30 if z else 52, z)))}, {esc_js(ui["take"])})' if "map" in spec
                        else f'T(150, 300, {esc_js(keep_punct(wrap(take, 30 if z else 52, z)))}, {{ f: "disp", size: 34, lh: 1.25, w: 600, s: 0, fx: "rise" }})')
                L.append(f'scene({{\n  id: "q{n}-take", act: {i}, title: {esc_js(q)},\n  steps: {esc_js([take])},\n  svg() {{ return {body}; }}\n}});')
            for k in [f"q{n}-ask", f"q{n}", f"q{n}-setup", ans, f"q{n}-take"]:
                if lvls[i]:
                    lv_of[k] = lvls[i]
        L.append(f"const ZOOM = {esc_js(zoom)};")
        L.append(f"const LVL = {esc_js(lv_of)};\n\n")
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
                      f'<div class="tick" id="tick"></div>\n      <a class="zoomin" id="zoomin" href="#" title="{ui["zoom_title"]}" hidden><span class="lvl" id="lvl"></span>{ZOOM_ICON}<span>{ui["zoom"]}</span></a>', 1)
        s = s.replace("</script>\n</body>", ZOOM_JS + "</script>\n</body>", 1)
        s = re.sub(r'cur === 0 \? "[^"]*"', lambda m: f'["start", "job", "stops"].includes(sc.id) ? "{ui["kind"]}"', s, count=1)
        assert 'id="zoomin"' in s and "const ZOOM" in s and "ZOOM[id]" in s and "const LVL" in s
        out = ROOT / "topics" / topic / ("zh/index.html" if z else "index.html")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(s, encoding="utf-8")
        print("wrote", out.relative_to(ROOT))
        if poster:
            ci = spec.get("poster", 0)
            pid = f"q{ci + 1}-answer" if "where" in spec["chapters"][ci] else f"q{ci + 1}"
            make_poster(out, pid, out.parent / "poster.png")
            make_poster(out, pid, out.parent / "poster-dark.png", "dark")


def make_poster(page, sid, dest, theme="light"):
    """draw one scene of the overview at its last step, to a PNG for the home page (light or dark theme)"""
    src = page.read_text(encoding="utf-8")
    style = re.search(r"<style>(.*?)</style>", src, re.S).group(1)
    theme_css = re.search(r'<style id="infra201-theme">(.*?)</style>', src, re.S)
    style += theme_css.group(1) if theme_css else ""
    links = "\n".join(re.findall(r'<link[^>]+fonts[^>]+>', src))
    story = re.search(r'<script>\s*"use strict";(.*?)' + re.escape(STORY_B), src, re.S).group(1)
    doc = f"""<!doctype html><html data-theme="{theme}"><head><meta charset="utf-8">{links}<style>{style}
html,body{{margin:0;background:var(--paper);width:1200px;height:675px;overflow:hidden}} svg{{width:1200px;height:675px;display:block}}
.anim,.mv{{transition:none !important}} *{{animation:none !important}}</style></head><body class="instant">
<script>"use strict";{story}
const sc = SCENES.find(s => s.id === {json.dumps(sid)});
const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 1200 675"); svg.setAttribute("class", "active");
svg.innerHTML = `<g class="cam stage">${{sc.svg()}}</g>`;
const K = sc.steps.length - 1;
svg.querySelectorAll("[data-s],[data-x],[data-m]").forEach(el => {{ const d = el.dataset;
  if (d.s != null || d.x != null) {{ el.classList.add("anim"); if ((d.s == null || +d.s <= K) && (d.x == null || K < +d.x)) el.classList.add("on"); }}
  if (d.m != null && K >= +d.m) el.classList.add("moved");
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

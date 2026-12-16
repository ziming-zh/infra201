/* Optional TRAJECTORY.extra(el, ctx): the page's own figure for what the kit can't draw. The kit calls it after each redraw with #extra (an empty div inside the view) and the current state; build a canvas or table in el once and redraw it. Use the theme colors from getComputedStyle, size the canvas with devicePixelRatio, and keep it to one figure. */
/* ---------- trajectory runtime: templates/trajectory-kit.js ----------
   The episode's trajectory.js supplies TRAJECTORY. Keep it DOM-free. All copy is
   plain text, including terminal output and multiline artifacts.
     lede, input (starting observation), how [[title, text]], fine (sources), seed
     controls [{id, label, options: [[value, label], [value, label]]}] first is default
     questions [{k, q, set, compare, claim, check(a, b)}] preset overrides, control
       id to compare, conclusion and its predicate on the two runs in option order
     run(p, seed) -> turns, each {model, lines: [string], artifact, chips: [string],
       spans: [{kind: "call"|"fail"|"wait", label, t0, t1}], end, tokens, calls,
       outcome, judge?}. Times are seconds from run start. Counts are cumulative.
       Only calls and failures consume calls. Include the last model reply as a turn.
       Add any facts needed by the episode's result, judgments and checks.
     judge {ask, options: [three strings], answer: zero-based index, resolve(turn, turns)}
       on the first turn (prediction) and any key turns. resolve independently reads
       the observed answer index from the trace for scripts/trajectory_check.py.
     result(turn, turnNumber) -> a sentence giving totals and the outcome so far.
   __seek(n) shows n completed turns. A fractional part seeks within the next reveal. */

// Each span gets a lane. All rows, including the other policy, share the same origin and scale.
function drawTrajectory(g, w, h, spans, limit, C, alt) {
  const left = 8, right = w - 8, x = t => left + (right - left) * t / limit;
  const ticks = w < 165 ? 1 : w < 280 ? 2 : 4;
  g.font = "500 10.5px ui-monospace,Menlo,monospace";
  for (let j = 0; j <= ticks; j++) {
    const t = limit * j / ticks, xx = x(t);
    g.strokeStyle = C.line2; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx, h - 15); g.stroke();
    g.fillStyle = C.ink2;
    g.textAlign = j === 0 ? "left" : j === ticks ? "right" : "center";
    g.fillText(String(+t.toPrecision(4)) + (j === ticks ? " s" : ""), xx, h - 2);
  }
  spans.forEach((s, i) => {
    const y = i * 18 + 9, a = x(s.t0), b = x(s.t1);
    if (s.kind === "wait") {
      const cx = (a + b) / 2;
      g.fillStyle = C.fill; g.fillRect(a, y - 2, b - a, 4);
      g.lineWidth = 1.5; g.strokeStyle = C.ink3;
      g.beginPath(); g.arc(cx, y, 6, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx, y - 4); g.lineTo(cx, y); g.lineTo(cx + 3, y + 2); g.stroke();
    } else if (s.kind === "fail") {
      g.fillStyle = C.red;
      g.beginPath(); g.moveTo(a, y - 6);
      for (let j = 0; j <= 6; j++) g.lineTo(b - (j % 2) * Math.min(4, (b - a) / 2), y - 6 + j * 2);
      g.lineTo(a, y + 6); g.closePath(); g.fill();
    } else {
      g.fillStyle = alt ? C.orange : C.blue;
      g.fillRect(a, y - 6, Math.max(1, b - a), 12);
    }
  });
}

(function () {
  if (typeof document === "undefined") return;   // headless checks use the same waterfall
  const T = TRAJECTORY, $ = id => document.getElementById(id);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const defaults = {};
  const radios = [], buttons = [];
  let p, preset, compare, lanes, selected, count, n, gate, prediction;
  let active = null, paused = false, visible = false, last = null, raf = 0;
  const LINE = 120;
  function add(parent, tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function colors() {
    const s = getComputedStyle(document.documentElement), C = {};
    for (const key of ["ink-2", "ink-3", "line-2", "fill", "blue", "orange", "red"])
      C[key.replace(/-(\w)/g, (_, a) => a.toUpperCase())] = s.getPropertyValue("--" + key).trim();
    return C;
  }
  function fit(cv) {
    const w = cv.getBoundingClientRect().width, d = devicePixelRatio || 1, h = +cv.dataset.h;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) {
      cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    }
    const g = cv.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    return [g, w, h];
  }

  let charts = [], limit = 0;
  function paint() {
    if (document.hidden || !charts.length) return;
    const C = colors();
    for (const {cv, spans, alt} of charts) drawTrajectory(...fit(cv), spans, limit, C, alt);
  }
  function trace() {
    const host = $("trace");
    host.replaceChildren(); charts = [];
    if (!n) return;
    for (const lane of lanes) {
      const head = add(host, "div", "head row " + lane.cls);
      for (const label of [L("Model output", "模型输出"), L("Tool calls · elapsed time", "工具调用 · 累计用时"), L("Environment", "环境状态")])
        add(head, "span", "", label);
    }
    for (let i = 0; i < n; i++) for (const lane of lanes) {
      const t = lane.turns[i];
      if (!t) {
        add(host, "div", "row " + lane.cls, i === lane.turns.length ? L("Run ended", "已结束") : "");
        continue;
      }
      const row = add(host, "div", "row " + lane.cls + (i === n - 1 ? " current" : " past"));
      const model = add(row, "div", "model");
      add(model, "b", "", (compare ? lane.letter + " · " : "") + L(`Turn ${i + 1}`, `第 ${i + 1} 轮`));
      if (i < n - 1) {
        const evidence = add(model, "details", "");
        add(evidence, "summary", "", t.model);
        add(evidence, "code", "art", t.artifact);
      } else add(model, "span", "", t.model);
      const sp = add(row, "div", "spans");
      for (const s of t.spans) {
        const failed = s.kind === "fail";
        add(sp, "div", failed ? "fail" : "", s.label + " · " + fmtT(s.t1 - s.t0) + (failed ? L(" failed", " 失败") : ""));
      }
      if (!t.spans.length) add(sp, "div", "", L("No tool call", "未调用工具"));
      const cv = add(sp, "canvas", "");
      cv.dataset.h = Math.max(1, t.spans.length) * 18 + 16;
      cv.style.height = cv.dataset.h + "px";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", t.spans.map(s => s.label + " " + fmtT(s.t0) + " – " + fmtT(s.t1)).join(", ") || sp.textContent);
      charts.push({cv, spans: t.spans, alt: lane === lanes[1]});
      const chips = add(row, "div", "chips");
      for (const chip of t.chips) add(chips, "span", "", chip);
      limit = Math.max(limit, 4 * niceStep(t.end / 4));
    }
    paint();
  }

  function toolbar() {
    $("step").disabled = !!gate || !!active || n === count;
    $("pause").disabled = !active;
    $("pause").textContent = paused ? L("▶ Resume", "▶ 恢复") : L("Ⅱ Pause", "Ⅱ 暂停");
    $("skip").disabled = n === count;
    $("clock").textContent = n === count ? L("Run complete", "回放结束") :
      L(`Turn ${active || gate ? n + 1 : n}`, `第 ${active || gate ? n + 1 : n} 轮`) +
      (paused ? L(" · paused", " · 已暂停") : gate ? L(" · predict first", " · 先预测") : "");
  }
  function ask(judge, lane) {
    gate = judge; prediction = null;
    const host = $("ask");
    $("feedback").textContent = "";
    host.replaceChildren();
    add(host, "b", "", (compare ? lane.name + " · " : "") + judge.ask);
    const pick = add(host, "div", "pick");
    [...judge.options, L("Skip prediction", "跳过预测")].forEach((label, i) => {
      const b = add(pick, "button", i === 3 ? "skip" : "", label);
      b.onclick = () => {
        prediction = { judge, lane, choice: i };
        gate = null; host.replaceChildren(); begin();
      };
    });
    toolbar();
  }
  function currentLane() {
    return lanes[selected].turns[n] ? lanes[selected] : lanes[1 - selected];
  }
  function advance() {
    if (gate || active || n === count) return;
    const lane = currentLane();
    const j = lane.turns[n].judge;
    if (j) ask(j, lane);
    else begin();
  }
  function card(lane, i) {
    lane.title.textContent = lane.name + " · " + L(`Turn ${i + 1}`, `第 ${i + 1} 轮`);
    lane.terminal.textContent = ""; lane.art.textContent = "";
    lane.art.style.opacity = ""; lane.art.style.transform = "";
  }
  function begin() {
    $("feedback").textContent = "";
    const lane = currentLane();
    card(lane, n);
    const lines = lane.turns[n].lines;
    active = { lane, lines, ms: 0, shown: 0, duration: LINE * lines.length + 180 };
    paused = false; last = null;
    toolbar();
    if (reduced.matches) finish();
    else schedule();
  }
  function finish() {
    active = null; paused = false; last = null; n++;
    completed();
    if (prediction) {
      const {judge, lane, choice} = prediction;
      const prefix = choice === 3 ? "" : choice === judge.answer ? L("You called it. ", "你猜对了。")
        : L(`You chose “${judge.options[choice]}”. `, `你选了“${judge.options[choice]}”。`);
      $("feedback").textContent = prefix + (compare ? lane.name + " · " : "") + L("Observed · ", "实际结果 · ") + judge.options[judge.answer];
      prediction = null;
    }
    toolbar();
  }
  function completed(seeking = false) {
    for (const lane of lanes) {
      const number = seeking ? Math.min(n, lane.turns.length) : n;
      const t = lane.turns[number - 1];
      if (!t) continue;   // keep the last report when one policy finishes earlier
      card(lane, number - 1);
      lane.terminal.textContent = t.lines.join("\n");
      lane.art.textContent = t.artifact;
      const result = T.result(t, number);
      lane.result.textContent = result;
      lane.host.setAttribute("aria-label", lane.title.textContent + ". " + result);
    }
    trace();
    $("claim").textContent = n === count && preset ? preset.claim : "";
    if (T.extra) T.extra($("extra"), { p, lanes, n, count });   // a page's own figure, redrawn after each turn
  }
  function type(ms) {
    const k = Math.min(active.lines.length, Math.floor(ms / LINE) + 1);
    if (k !== active.shown) {
      active.lane.terminal.textContent = active.lines.slice(0, k).join("\n");
      active.shown = k;
    }
    const pop = (ms - active.lines.length * LINE) / 180;
    if (pop >= 0) {
      const {art, turns} = active.lane;
      if (!art.textContent) art.textContent = turns[n].artifact;
      art.style.transform = `translateY(${-6 * (1 - pop) ** 2}px)`;
      art.style.opacity = String(1 - (1 - pop) ** 2);
    }
  }
  function schedule() {
    if (!raf && active && !paused && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    raf = 0;
    if (!active || paused || !visible || document.hidden) return;
    if (last !== null) active.ms += Math.min(120, now - last);
    last = now;
    if (active.ms >= active.duration) finish();
    else { type(active.ms); schedule(); }
  }
  function pause() {
    if (!active) return;
    paused = !paused; last = null; toolbar(); schedule();
  }

  function reset() {
    n = 0; limit = 0; active = gate = prediction = last = null; paused = false;
    for (const id of ["ask", "feedback", "claim", "cards", "trace"]) $(id).replaceChildren();
    charts = [];
    for (const id of ["cards", "trace"]) $(id).classList.toggle("pair", !!compare);
    for (const [b, q] of buttons) b.setAttribute("aria-pressed", String(preset === q));
    for (const [input, id, value] of radios) input.checked = p[id] === value;
    selected = compare ? compare.options.findIndex(o => o[0] === p[compare.id]) : 0;
    lanes = (compare ? compare.options : [[null, L("Agent", "Agent")]]).map(([value, label], i) => {
      const settings = compare ? { ...p, [compare.id]: value } : { ...p };
      const turns = T.run(settings, T.seed), cls = i ? "lane b" : "lane", letter = i ? "B" : "A";
      const name = compare ? letter + " · " + label : label;
      const host = add($("cards"), "section", cls), title = add(host, "div", "name", name);
      const terminal = add(host, "pre", "terminal", L("Waiting for the first turn…", "等待第一轮…"));
      const art = add(host, "code", "art"), result = add(host, "div", "result");
      result.setAttribute("aria-live", "polite");
      return {turns, cls, letter, name, host, title, terminal, art, result};
    });
    count = Math.max(...lanes.map(l => l.turns.length));
  }
  function restart() { reset(); advance(); }
  function choose(q) {
    preset = q;
    p = Object.assign({}, defaults, q && q.set);
    compare = q && T.controls.find(c => c.id === q.compare);
    restart();
  }
  function seek(value) {
    reset();
    const t = clamp(value, 0, count);
    n = Math.floor(t);
    if (n) completed(true);
    if (t > n) {
      begin();
      if (active) { paused = true; active.ms = (t - n) * active.duration; type(active.ms); }
    }
    toolbar();
  }
  window.__seek = seek;
  $("lede").textContent = T.lede;
  $("scenario").textContent = T.input;
  MAP.forEach((m, i) => {
    if (i) $("where").append("→");
    add($("where"), "span", HERE.includes(m.id) ? "here" : "", m.label);
  });
  for (const [title, text] of T.how) {
    const li = add($("how"), "li", "");
    add(li, "b", "", title); li.append(text);
  }
  $("fine").textContent = T.fine;
  for (const q of T.questions) {
    const b = add($("qs"), "button", "q");
    add(b, "small", "", q.k); b.append(q.q);
    b.onclick = () => choose(q); buttons.push([b, q]);
  }
  for (const c of T.controls) {
    defaults[c.id] = c.options[0][0];
    const group = add($("controls"), "fieldset", "");
    add(group, "legend", "", c.label);
    for (const [value, label] of c.options) {
      const el = add(group, "label", ""), input = add(el, "input", "");
      input.type = "radio"; input.name = c.id; el.append(label);
      radios.push([input, c.id, value]);
      input.onchange = () => {
        p[c.id] = value; compare = c; preset = null; restart();
      };
    }
  }
  $("step").onclick = advance;
  $("restart").onclick = restart;
  $("pause").onclick = pause;
  $("skip").onclick = () => seek(count);
  document.addEventListener("keydown", e => {
    if (e.code !== "Space" || e.repeat || e.target.closest("input,button,select,textarea,summary,a")) return;
    e.preventDefault(); pause();
  });
  function wake() { last = null; paint(); schedule(); }
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; wake(); }).observe($("cards"));
  document.addEventListener("visibilitychange", wake);
  addEventListener("resize", paint);
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
  reduced.addEventListener("change", () => { if (reduced.matches) seek(count); });
  const rq = new URLSearchParams(location.search).get("q");
  choose(rq !== null && T.questions[+rq] || null);
  if (reduced.matches) seek(count);
})();

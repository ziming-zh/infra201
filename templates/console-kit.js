/* Optional CONSOLE.extra(el, ctx): the page's own figure for what the kit can't draw. The kit calls it after each redraw with #extra (an empty div inside the view) and the current state; build a canvas or table in el once and redraw it. Use the theme colors from getComputedStyle, size the canvas with devicePixelRatio, and keep it to one figure. */
/* ---------- console runtime: templates/console-kit.js ----------
   An on-call console: what an engineer watches while a service runs. Time moves in scrape windows (one point per
   window on every panel), alerts go pending before they fire, logs arrive grouped with counts, and a few traces
   per window are sampled by a stated rule. The reader's changes and the alerts' transitions are annotations across
   every panel. One request can be followed on the service map at a slowed-down pace (the console waits meanwhile).

   The episode's console.js supplies CONSOLE (no DOM in it; scripts/console_check.py runs it headless):
     lede, start, mapTitle, panelTitle      text (HTML allowed in lede and start)
     window (simulated s per window), speeds ([windows per wall second]), span (windows on the panels), recent
       (windows the result sentence and the checks summarise)
     controls  [{id, type: range|seg|select, label, short, value, steps|options, fmt, hint(p), group, node, annot(v, p)}]
               node: the map node that flashes when it changes; annot: the annotation text (else "You set …")
     makeSim(p) -> {advance(sec), set(p, id), scrape() -> W (the window just ended; W.n requests), t}
     summary(Ws, p) -> A                     what the last `recent` windows add up to
     result(A, p) -> {head, cls, text}       the live sentence, recomputed once per window
     map {nodes: [{id, label, x, y, color}], edges: [{id, from, to, bend, dash}]}, mapText(A, W, p) -> {id: "a\nb"}
     panels [{id, title, series: [{key, label, color, dash, stack}], lines(p) -> [{v, label, color}], max, min, fmt, head(W, p)}]
     sample(W, p) -> {key: number}           one point per window
     alerts [{id, name, expr, for, keep, test(W, p), value(W, p)}]
     logs(W, p) -> [{lvl: INFO|WARN|ERROR, text, n, note}]
     traces(W, p) -> [{rule, id, end, rows: [{label, color}], spans: [{row, at, kind: queue|run|orphan|cancel, t0, t1, label}],
                       marks: [{t, row, label, color}], say: [{t, text}]}]   times in ms from the request's arrival
     traceLines(p) -> [{t, label, color}], traceLegend
     questions [{k, q, set, speed, predict: {ask, options, answer}, try, ans(p, A), pauses: [{when(A, W, p), say}], checks}]
     how [[title, text]], fine */
(function () {
  const $ = id => document.getElementById(id);
  const CO = CONSOLE, CTL = CO.controls, SPEEDS = CO.speeds || [1, 4], WIN = CO.window || 1, SPAN = CO.span || 90, RECENT = CO.recent || 10;
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches, SLOW = CO.slow || 25;   // following a request: 1 ms takes SLOW ms on screen
  let P = {}, SIM = null, Ws = [], SM = [], A = null, W = null, wi = 0, acc = 0, paused = false, visible = true, C = {};
  let AL = {}, M = [], Q = null, said = null, fired = new Set(), ymax = {}, TR = [], LOGS = [], flash = null, FOLLOW = null, dirty = true;

  /* ---------- controls ---------- */
  const values = c => c.type === "range" ? c.steps : c.type === "check" ? [false, true] : c.options.map(o => o[0]);
  function idx(c, v) {
    const a = values(c); let k = a.findIndex(x => x === v);
    if (k < 0 && typeof v === "number") { k = 0; a.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(a[k] - v)) k = i; }); }
    return Math.max(0, k);
  }
  function html(c, i) {
    const hint = `<div class="hint" id="h-${c.id}"></div>`, g = c.group && (i === 0 || CTL[i - 1].group !== c.group) ? `<div class="grp">${c.group}</div>` : "";
    if (c.type === "select") return g + `<div class="field"><label for="c-${c.id}">${c.label}</label><select id="c-${c.id}">${c.options.map((o, i) => `<option value="${i}">${o[1]}</option>`).join("")}</select>${hint}</div>`;
    if (c.type === "seg") return g + `<div class="field"><span class="lbl">${c.label}</span><div class="seg">${c.options.map((o, i) => `<label><input type="radio" name="c-${c.id}" value="${i}">${o[1]}</label>`).join("")}</div>${hint}</div>`;
    if (c.type === "range") return g + `<div class="field"><label for="c-${c.id}">${c.label}<output id="o-${c.id}"></output></label><input type="range" id="c-${c.id}" min="0" max="${c.steps.length - 1}" step="1">${hint}</div>`;
    throw new Error("control type " + c.type);
  }
  function write(c, v) {
    const i = idx(c, v);
    if (c.type === "seg") document.querySelector(`input[name="c-${c.id}"][value="${i}"]`).checked = true;
    else $("c-" + c.id).value = i;
  }
  function read(c) {
    const i = c.type === "seg" ? +document.querySelector(`input[name="c-${c.id}"]:checked`).value : +$("c-" + c.id).value;
    return values(c)[i];
  }
  function shown(c, v) {
    if (c.type === "range") return c.fmt ? c.fmt(v) : String(v);
    const o = c.options.find(o => o[0] === v); return o ? o[1] : String(v);
  }
  function labels() {
    for (const c of CTL) {
      if (c.type === "range") $("o-" + c.id).textContent = shown(c, read(c));
      $("h-" + c.id).textContent = c.hint ? c.hint(P) : "";
    }
  }
  function setAll(set) { for (const c of CTL) { const v = set && c.id in set ? set[c.id] : c.value; write(c, v); P[c.id] = values(c)[idx(c, v)]; } }
  function setSpeed(s) { P.speed = s; const k = Math.max(0, SPEEDS.indexOf(s)); document.querySelector(`input[name=speed][value="${k}"]`).checked = true; }

  /* ---------- runs, windows, annotations ---------- */
  function restart() {
    P.seed = (Math.random() * 2 ** 31) | 0;
    SIM = CO.makeSim(Object.assign({}, P));
    Ws = []; SM = []; A = null; W = null; wi = 0; acc = 0; AL = {}; M = []; fired = new Set(); ymax = {}; TR = []; LOGS = []; FOLLOW = null;
    banner(null); labels(); render();
  }
  function change(c) {
    const v = read(c); if (v === P[c.id]) return;
    P[c.id] = v; SIM.set(Object.assign({}, P), c.id);
    const what = c.short || c.label;
    mark("you", c.annot ? c.annot(v, P) : L("You set " + what + " to ", "你把" + (/^[A-Za-z0-9]/.test(what) ? " " : "") + what + "改成 ") + shown(c, v));
    if (c.node) flash = { id: c.node, until: performance.now() + 1400 };
    labels(); dirty = true;
  }
  function mark(kind, text) {   // one annotation per window and kind: a second change in the same window joins the first
    const last = M[M.length - 1];
    if (last && last.w === wi && last.kind === kind) last.text += " · " + text;
    else M.push({ kind, text, w: wi, t: SIM ? SIM.t : 0, n: M.length + 1 });
    marks();
  }
  function marks() {
    $("marks").innerHTML = M.map(m => `<li class="${m.kind}"><i>${m.n}</i><time>${fmtClock(m.w * WIN)}</time>${m.text}</li>`).join("");
  }
  function tick(sec, force) {   // advance simulated time, scraping at every window boundary
    while (sec > 1e-9) {
      const d = Math.min(sec, WIN - acc); SIM.advance(d); acc += d; sec -= d;
      if (acc >= WIN - 1e-9) { acc = 0; scrape(); if (paused && !force) break; }
    }
  }
  function scrape() {
    W = SIM.scrape(); W.i = wi; Ws.push(W); if (Ws.length > RECENT) Ws.shift();
    SM.push({ i: wi, v: CO.sample(W, P) }); if (SM.length > SPAN + 1) SM.shift();
    wi++;
    A = CO.summary(Ws, P); A.alerts = {};
    for (const r of CO.alerts) {
      const [st, tr] = alertStep(AL[r.id], !!r.test(W, P), r); AL[r.id] = st; A.alerts[r.id] = st.state;
      if (tr) mark(tr, r.name + (tr === "fire" ? L(" firing", " 触发") : L(" resolved", " 恢复")));
    }
    TR = CO.traces(W, P) || []; LOGS = CO.logs(W, P) || [];
    if (Q && Q.pauses) for (let k = 0; k < Q.pauses.length; k++) {   // the run stops itself at the states the question is about
      if (fired.has(k) || !Q.pauses[k].when(A, W, P)) continue;
      fired.add(k); paused = true; banner(typeof Q.pauses[k].say === "function" ? Q.pauses[k].say(A, W, P) : Q.pauses[k].say); break;
    }
    dirty = true;
  }
  function banner(text) { $("banner").classList.toggle("on", !!text); $("btext").textContent = text || ""; pauseText(); }

  /* ---------- reading the state ---------- */
  function render() {
    const r = A ? CO.result(A, P) : { head: L("Waiting for the first window", "在等第一个窗口"), cls: "", text: L(`Each window is ${WIN} simulated second${WIN === 1 ? "" : "s"}. The panels get one point per window.`, `每个窗口是 ${WIN} 秒模拟时间，面板每个窗口多一个点。`) };
    $("rhead").textContent = r.head; $("rhead").className = r.cls || ""; $("rtext").textContent = r.text || "";
    $("alerts").innerHTML = CO.alerts.map(a => {
      const st = (AL[a.id] || {}).state || "inactive", name = { inactive: L("OK", "正常"), pending: L("PENDING", "待定"), firing: L("FIRING", "触发") }[st];
      return `<div class="al ${st}"><span class="dot"></span><b>${a.name}</b><span class="st">${name}</span><code>${a.expr} · ${L("for", "持续")} ${a.for} · ${L("now", "当前")} ${W ? a.value(W, P) : "—"}</code></div>`;
    }).join("");
    $("logcap").textContent = W ? L(`LOGS · WINDOW ${fmtClock(W.i * WIN)} · GROUPED BY MESSAGE`, `日志 · 窗口 ${fmtClock(W.i * WIN)} · 按消息合并`) : L("LOGS · GROUPED BY MESSAGE", "日志 · 按消息合并");
    $("logs").innerHTML = LOGS.length ? LOGS.map(l => `<tr><td class="lv ${l.lvl}">${l.lvl}</td><td class="msg">${l.text}${l.note ? `<small>${l.note}</small>` : ""}</td><td class="n">×${fmtN(l.n)}</td></tr>`).join("")
      : `<tr><td class="empty">${W ? L("Nothing above INFO in this window.", "这个窗口没有 INFO 以上的日志。") : L("No window yet.", "还没有窗口。")}</td></tr>`;
    $("tracecap").textContent = W ? L(`SAMPLED TRACES · ${TR.length} OF ${fmtN(W.n)} REQUESTS IN THIS WINDOW`, `抽样追踪 · 这个窗口 ${fmtN(W.n)} 条请求里抽了 ${TR.length} 条`) : L("SAMPLED TRACES", "抽样追踪");
    $("follow").disabled = !TR.length; $("follow").style.opacity = TR.length ? 1 : .45;
    if (CO.extra) CO.extra($("extra"), { A, W, P, Ws, C, wi });   // a page's own figure, redrawn each window
    clock();
  }
  function clock() {
    $("clock").textContent = L(`window ${fmtClock(wi * WIN)} · 1 window = ${WIN} s`, `窗口 ${fmtClock(wi * WIN)} · 每窗口 ${WIN} 秒`) + (FOLLOW ? L(" · following one request", " · 正在跟踪一条请求") : paused ? L(" · paused", " · 已暂停") : !visible ? L(" · off screen", " · 不在屏幕上") : "");
  }

  /* ---------- drawing ---------- */
  function colors() {
    const s = getComputedStyle(document.documentElement), g = n => s.getPropertyValue("--" + n).trim(), was = C.ink;
    for (const n of ["ink", "ink-2", "ink-3", "line", "line-2", "fill", "paper", "panel", "grid", "blue", "blue-soft", "blue-ink", "orange", "orange-soft", "green", "green-soft", "red", "red-soft", "amber", "amber-soft"]) C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] = g(n);
    if (was !== C.ink) dirty = true;
  }
  const col = n => C[(n || "ink-3").replace(/-(\w)/g, (_, a) => a.toUpperCase())] || n;
  function fit(cv, h) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; h = h || +cv.dataset.h;   // the height is fixed, so the canvas never grows itself
    if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(h * d); cv.style.height = h + "px"; }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, h); return [g, r.width, h];
  }
  function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function clip(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; }
  const MONO = "ui-monospace,Menlo,monospace", SANS = "Inter,system-ui,sans-serif";

  function boxes(w, h) {
    const small = w < 560, bw = clamp(w * (small ? .2 : .17), small ? 60 : 78, 172), bh = small ? 56 : 62, out = {};
    for (const n of CO.map.nodes) out[n.id] = { x: clamp(n.x * w - bw / 2, 2, w - bw - 2), y: clamp(n.y * h - bh / 2, 2, h - bh - 2), w: bw, h: bh, n };
    return out;
  }
  const mid = b => [b.x + b.w / 2, b.y + b.h / 2];
  function edgePt(b, tx, ty) {   // where the line from the box's centre toward (tx, ty) leaves the box
    const [cx, cy] = mid(b), dx = tx - cx, dy = ty - cy, s = Math.min(Math.abs((b.w / 2) / (dx || 1e-9)), Math.abs((b.h / 2) / (dy || 1e-9)));
    return [cx + dx * s, cy + dy * s];
  }
  function drawMap(now) {
    const [g, w, h] = fit($("map")), B = boxes(w, h), T = A ? CO.mapText(A, W, P) : {}, small = w < 560;
    for (const e of CO.map.edges) {
      const a = B[e.from], b = B[e.to], [ax0, ay0] = mid(a), [bx0, by0] = mid(b), bend = e.bend || 0;
      const qx = (ax0 + bx0) / 2 - (by0 - ay0) * bend, qy = (ay0 + by0) / 2 + (bx0 - ax0) * bend;
      const [ax, ay] = edgePt(a, bend ? qx : bx0, bend ? qy : by0), [bx, by] = edgePt(b, bend ? qx : ax0, bend ? qy : ay0);
      g.strokeStyle = col(e.color || "line-2"); g.lineWidth = 1.6; g.setLineDash(e.dash ? [5, 4] : []);
      g.beginPath(); g.moveTo(ax, ay); bend ? g.quadraticCurveTo(qx, qy, bx, by) : g.lineTo(bx, by); g.stroke(); g.setLineDash([]);
      const ang = bend ? Math.atan2(by - qy, bx - qx) : Math.atan2(by - ay, bx - ax);
      g.fillStyle = col(e.color || "line-2"); g.beginPath(); g.moveTo(bx, by); g.lineTo(bx - 8 * Math.cos(ang - .4), by - 8 * Math.sin(ang - .4)); g.lineTo(bx - 8 * Math.cos(ang + .4), by - 8 * Math.sin(ang + .4)); g.fill();
      if (T[e.id]) {
        const lx = bend ? .25 * ax + .5 * qx + .25 * bx : (ax + bx) / 2, ly = bend ? .25 * ay + .5 * qy + .25 * by : (ay + by) / 2;
        g.font = `600 ${small ? 10 : 11}px ${MONO}`; const t = String(T[e.id]), tw = g.measureText(t).width;
        g.fillStyle = C.paper; g.fillRect(lx - tw / 2 - 4, ly - 9, tw + 8, 16); g.fillStyle = C.ink2; g.textAlign = "center"; g.fillText(t, lx, ly + 3);
      }
    }
    for (const id in B) {
      const b = B[id], on = flash && flash.id === id && now < flash.until;
      g.fillStyle = C.paper; g.strokeStyle = on ? C.blue : col(b.n.color || "line-2"); g.lineWidth = on ? 3 : b.n.color ? 2 : 1.2;
      round(g, b.x, b.y, b.w, b.h, 10); g.fill(); g.stroke();
      g.fillStyle = C.ink; g.font = `700 ${small ? 11 : 12.5}px ${SANS}`; g.textAlign = "center"; g.fillText(clip(g, b.n.label, b.w - 10), b.x + b.w / 2, b.y + 17);
      if (T[id]) { g.fillStyle = C.ink2; g.font = `600 ${small ? 10 : 11.5}px ${MONO}`; String(T[id]).split("\n").slice(0, 2).forEach((t, k) => g.fillText(clip(g, t, b.w - 8), b.x + b.w / 2, b.y + 34 + k * 14)); }
    }
    if (flash && now >= flash.until) flash = null;
    if (FOLLOW) drawFollow(g, B, now, small);
  }

  /* following one request: its spans replayed on the map, SLOW times slower than real time */
  function follow() {
    if (FOLLOW) { FOLLOW = null; paused = FOLLOW_WAS; $("follow").textContent = L("Follow one request ▸", "跟踪一条请求 ▸"); $("followcap").textContent = ""; clock(); return; }
    const tr = TR.find(t => t.rows.length > 1) || TR[0]; if (!tr) return;
    FOLLOW_WAS = paused; paused = true;
    FOLLOW = { tr, start: performance.now(), end: tr.end };
    $("follow").textContent = L("Back to the console ▸", "回到值班台 ▸"); clock();
  }
  let FOLLOW_WAS = false;
  function drawFollow(g, B, now, small) {
    const F = FOLLOW, hop = 400 / SLOW, tt = RM ? F.end + hop : Math.min(F.end + hop, (now - F.start) / SLOW), home = CO.map.nodes[0].id;
    F.tr.rows.forEach((row, r) => {
      const sp = F.tr.spans.filter(s => s.row === r); if (!sp.length || tt < sp[0].t0) return;
      let k = sp.findIndex(s => tt >= s.t0 && tt < s.t1); const done = k < 0; if (done) k = sp.length - 1;
      const s = sp[k], prevAt = k ? sp[k - 1].at : home, [px, py] = mid(B[prevAt]), [nx, ny] = mid(B[s.at]);
      let f = clamp((tt - s.t0) / hop, 0, 1); if (prevAt === s.at) f = 1;
      const off = (B[s.at].h / 2 + 9) * (r ? 1 : -1);   // first attempt above the box, a retry below it, so no dot covers a label
      let x = px + (nx - px) * f, y = py + (ny - py) * f + off * f;
      const c = col(row.color), back = done && s.kind === "run";
      if (back) { const [hx, hy] = mid(B[home]), fb = clamp((tt - s.t1) / hop, 0, 1), ho = (B[home].h / 2 + 9) * (r ? 1 : -1); x += (hx - x) * fb; y += (hy + ho - y) * fb; }
      g.lineWidth = 2.4; g.setLineDash(s.kind === "orphan" ? [3, 2] : []);
      g.beginPath(); g.arc(x, y, small ? 6 : 7.5, 0, 7);
      if (s.kind === "run") { g.fillStyle = c; g.fill(); } else if (s.kind === "cancel") { g.fillStyle = C.red; g.fill(); } else { g.fillStyle = C.paper; g.fill(); g.strokeStyle = s.kind === "queue" ? C.ink3 : c; g.stroke(); }
      g.setLineDash([]);
      if (done && s.kind === "orphan") { g.fillStyle = C.ink3; g.font = `600 11px ${MONO}`; g.textAlign = "center"; g.textAlign = "left"; g.fillText(L("thrown away", "丢掉"), x + 12, y + 4); }
    });
    const say = F.tr.say.filter(s => s.t <= tt).pop();
    $("followcap").textContent = L(`t = ${Math.round(Math.min(tt, F.end))} ms of ${Math.round(F.end)} · shown ${SLOW}× slower · `, `t = ${Math.round(Math.min(tt, F.end))} ms / ${Math.round(F.end)} ms · 放慢 ${SLOW} 倍 · `) + (say ? say.text : "");
  }

  function drawPanels() {
    const host = $("panels");
    if (host.children.length !== CO.panels.length) host.innerHTML = CO.panels.map((p, k) => `<div class="panel"><div class="ph"><span>${p.title}</span><b id="ph-${p.id}"></b></div><canvas id="pc-${p.id}" data-h="${k ? 92 : 112}"></canvas><div class="legend">${p.series.map(s => `<span>${sw(s)}${s.label}</span>`).join("")}${(p.lines ? p.lines(P) : []).map(l => `<span>${sw({ color: l.color, dash: true })}${l.label}</span>`).join("")}</div></div>`).join("");
    const lo = Math.max(0, wi - SPAN), hi = Math.max(lo + Math.min(30, SPAN), wi), x0 = (w, L0) => i => L0 + (w - L0 - 8) * (i - lo) / (hi - lo);   // the first 30 windows fill the width, then the range grows to SPAN and scrolls
    CO.panels.forEach((p, k) => {
      const [g, w, h] = fit($("pc-" + p.id)), small = w < 560, L0 = small ? 38 : 48, T0 = k ? 8 : 28, B0 = k === CO.panels.length - 1 ? 16 : 6, x = x0(w, L0), Hh = h - T0 - B0;
      const lines = p.lines ? p.lines(P) : [], stack = p.series.filter(s => s.stack);
      let need = 0;
      for (const s of SM) { let acc = 0; for (const se of p.series) { const v = s.v[se.key]; if (!isFinite(v)) continue; if (se.stack) acc += v; else need = Math.max(need, v); } need = Math.max(need, acc); }
      for (const l of lines) need = Math.max(need, l.v);
      const fixed = typeof p.max === "function" ? p.max(P) : p.max;
      const top = fixed || Math.max(ymax[p.id] || 0, 4 * niceStep(Math.max(need * 1.08, p.min || 1) / 4)); if (!fixed) ymax[p.id] = top;   // grows in steps, never shrinks during a run
      const y = v => T0 + Hh * (1 - clamp(v / top, 0, 1.02));
      g.font = `500 ${small ? 9.5 : 10.5}px ${MONO}`; g.lineWidth = 1;
      for (let j = 0; j <= 2; j++) {
        const v = top * j / 2, yy = y(v); g.strokeStyle = C.line; g.beginPath(); g.moveTo(L0, yy); g.lineTo(w - 8, yy); g.stroke();
        g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(p.fmt ? p.fmt(v) : fmtN(v), L0 - 5, yy + 3.5);
      }
      if (k === CO.panels.length - 1) { g.textAlign = "center"; g.fillStyle = C.ink3; for (const i of [lo, (lo + hi) / 2, hi]) g.fillText(fmtClock(i * WIN), clamp(x(i), L0 + 14, w - 22), h - 3); }
      if (stack.length) {   // stacked areas, bottom series first
        let base = SM.map(() => 0);
        for (const se of stack) {
          const topv = SM.map((s, j) => base[j] + (isFinite(s.v[se.key]) ? s.v[se.key] : 0));
          if (SM.length) {
            g.beginPath(); SM.forEach((s, j) => { const X = x(s.i), Y = y(topv[j]); j ? g.lineTo(X, Y) : g.moveTo(X, Y); });
            for (let j = SM.length - 1; j >= 0; j--) g.lineTo(x(SM[j].i), y(base[j]));
            g.closePath(); g.globalAlpha = .55; g.fillStyle = col(se.color); g.fill(); g.globalAlpha = 1;
          }
          base = topv;
        }
      }
      for (const se of p.series) if (!se.stack) {
        g.strokeStyle = col(se.color); g.lineWidth = se.dash ? 1.5 : 2; g.setLineDash(se.dash ? [5, 4] : []); g.beginPath(); let on = false;
        for (const s of SM) { const v = s.v[se.key]; if (!isFinite(v)) { on = false; continue; } on ? g.lineTo(x(s.i), y(v)) : g.moveTo(x(s.i), y(v)); on = true; }
        g.stroke(); g.setLineDash([]);
      }
      for (const l of lines) {
        g.strokeStyle = col(l.color); g.lineWidth = 1.3; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(L0, y(l.v)); g.lineTo(w - 8, y(l.v)); g.stroke(); g.setLineDash([]);
        g.fillStyle = col(l.color); g.textAlign = "right"; g.font = `600 ${small ? 9.5 : 10.5}px ${MONO}`; g.fillText(l.label, w - 10, y(l.v) - 4);
      }
      let last = -Infinity;
      for (const m of M) {
        if (m.w < lo) continue;
        const X = x(m.w), c = m.kind === "fire" ? C.red : m.kind === "resolve" ? C.green : C.ink;
        g.strokeStyle = c; g.lineWidth = m.kind === "you" ? 1.5 : 1.1; g.setLineDash(m.kind === "you" ? [] : [3, 3]);
        g.beginPath(); g.moveTo(X, T0); g.lineTo(X, T0 + Hh); g.stroke(); g.setLineDash([]);
        if (!k) {   // numbered on the top panel only; a circle that would overlap the last one moves right, with a leader
          const cx = Math.min(w - 16, Math.max(X, last + 18)); last = cx;
          if (cx !== X) { g.beginPath(); g.moveTo(X, T0); g.lineTo(cx, T0 - 4); g.stroke(); }
          g.fillStyle = c; g.beginPath(); g.arc(cx, T0 - 12, 8, 0, 7); g.fill();
          g.fillStyle = C.paper; g.font = `700 10px ${MONO}`; g.textAlign = "center"; g.fillText(m.n, cx, T0 - 8.5);
        }
      }
      const last1 = SM.length ? SM[SM.length - 1].v : null;
      $("ph-" + p.id).textContent = W && p.head ? p.head(W, P) : last1 && isFinite(last1[p.series[0].key]) ? (p.fmt || fmtN)(last1[p.series[0].key]) : "—";
    });
  }
  function sw(s) { return `<i class="line${s.dash ? " dash" : ""}" style="${s.dash ? `color:var(--${s.color})` : `background:var(--${s.color})`}${s.stack ? ";height:11px;width:11px;opacity:.7;vertical-align:-1px" : ""}"></i>`; }

  function drawTraces() {
    const rowsH = TR.reduce((a, t) => a + 22 + t.rows.length * 17 + 8, 0), H = Math.max(70, rowsH + 20);
    const [g, w, h] = fit($("traces"), H), small = w < 480, L0 = small ? 74 : 96;
    if (!TR.length) { g.fillStyle = C.ink3; g.font = `500 12px ${SANS}`; g.textAlign = "center"; g.fillText(L("No window yet.", "还没有窗口。"), w / 2, h / 2); return; }
    const lines = CO.traceLines ? CO.traceLines(P) : [];
    const end = Math.max(...TR.map(t => t.end), ...lines.map(l => l.t)), span = 4 * niceStep(end * 1.06 / 4), x = t => L0 + (w - L0 - 10) * t / span;
    let y = 4;
    for (const t of TR) {
      g.fillStyle = C.ink2; g.font = `650 ${small ? 10.5 : 11.5}px ${SANS}`; g.textAlign = "left";
      g.fillText(clip(g, `${t.rule} · #${t.id} · ${Math.round(t.end)} ms`, w - 8), 2, y + 13);
      const y0 = y + 20;
      t.rows.forEach((r, k) => { g.fillStyle = col(r.color); g.font = `600 ${small ? 9.5 : 10.5}px ${MONO}`; g.fillText(clip(g, r.label, L0 - 8), 4, y0 + k * 17 + 11); });
      for (const s of t.spans) {
        const yy = y0 + s.row * 17 + 2, x0 = x(s.t0), x1 = Math.max(x0 + 2, x(s.t1)), c = col(t.rows[s.row].color);
        if (s.kind === "queue") { g.fillStyle = C.fill; g.fillRect(x0, yy, x1 - x0, 11); g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(x0 + .5, yy + .5, x1 - x0 - 1, 10); }
        else if (s.kind === "run") { g.fillStyle = c; g.fillRect(x0, yy, x1 - x0, 11); }
        else if (s.kind === "orphan") { g.strokeStyle = c; g.lineWidth = 1.6; g.setLineDash([3, 2]); g.strokeRect(x0 + .8, yy + .8, x1 - x0 - 1.6, 9.4); g.setLineDash([]); }
        else if (s.kind === "cancel") { g.fillStyle = C.red; g.fillRect(x0, yy, Math.max(3, x1 - x0), 11); }
        if (s.label && x1 - x0 > 40) { g.fillStyle = s.kind === "run" ? C.paper : C.ink2; g.font = `600 ${small ? 9 : 10}px ${SANS}`; g.textAlign = "left"; g.fillText(clip(g, s.label, x1 - x0 - 6), x0 + 4, yy + 9); }
        else if (s.label && s.kind === "orphan") { g.fillStyle = C.ink2; g.font = `600 ${small ? 9 : 10}px ${SANS}`; g.textAlign = "left"; g.fillText(clip(g, s.label, w - x1 - 6), x1 + 4, yy + 9); }
      }
      for (const m of t.marks || []) {
        const X = x(m.t), r0 = m.row == null ? 0 : m.row, r1 = m.row == null ? t.rows.length : m.row + 1;
        g.strokeStyle = col(m.color || "ink"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X, y0 + r0 * 17 - 1); g.lineTo(X, y0 + r1 * 17 - 3); g.stroke();
      }
      for (const l of lines) { const X = x(l.t); g.strokeStyle = col(l.color); g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X, y0 - 3); g.lineTo(X, y0 + t.rows.length * 17); g.stroke(); g.setLineDash([]); }
      y = y0 + t.rows.length * 17 + 8;
    }
    g.fillStyle = C.ink3; g.font = `500 ${small ? 9.5 : 10.5}px ${MONO}`; g.textAlign = "center";
    for (let k = 0; k <= 4; k++) g.fillText(Math.round(span * k / 4) + (k === 4 ? " ms" : ""), clamp(x(span * k / 4), L0 + 10, w - 20), h - 3);
  }

  /* ---------- the loop ---------- */
  let prev = performance.now(), themeAt = 0;
  function frame(now) {
    const dt = Math.min(.25, (now - prev) / 1000); prev = now;
    if (now - themeAt > 800) { colors(); themeAt = now; }
    if (!paused && !FOLLOW && visible && !document.hidden) tick(dt * P.speed * WIN);
    if (dirty) { render(); drawPanels(); drawTraces(); }
    if (dirty || FOLLOW || flash) drawMap(now);
    dirty = false;
    requestAnimationFrame(frame);
  }

  /* ---------- page ---------- */
  $("lede").innerHTML = CO.lede;
  $("where").innerHTML = MAP.map(m => `<span class="${HERE.includes(m.id) ? "here" : ""}">${m.label}</span>`).join("→");
  $("how").innerHTML = CO.how.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join("");
  $("fine").textContent = CO.fine;
  $("mapcap").textContent = CO.mapTitle; $("panelcap").textContent = CO.panelTitle;
  $("alertnote").textContent = L("pending until the condition holds for its window count, then firing", "条件持续够窗口数之前是待定，之后才触发");
  $("tracelegend").innerHTML = (CO.traceLegend || []).map(([c, t, kind]) => `<span><i style="${kind === "hollow" ? `border:1.5px dashed var(--${c})` : kind === "queue" ? "background:var(--fill);border:1px solid var(--line-2)" : `background:var(--${c})`}"></i>${t}</span>`).join("");
  $("controls").innerHTML = CTL.map(html).join("");
  $("speeds").innerHTML = SPEEDS.map((s, i) => `<label title="${L("windows a second", "每秒几个窗口")}"><input type="radio" name="speed" value="${i}">${s}×</label>`).join("");
  $("qs").innerHTML = CO.questions.map((x, i) => `<button type="button" class="q" data-i="${i}" aria-pressed="false"><small>${x.k}</small>${x.q}</button>`).join("");
  function choose(i) {
    Q = CO.questions[i]; said = null;
    document.querySelectorAll(".q").forEach(b => b.setAttribute("aria-pressed", +b.dataset.i === i));
    setAll(Q.set); setSpeed(Q.speed || CO.speed || SPEEDS[0]); restart(); paused = true; pauseText();
    $("scenario").innerHTML = `<b>${Q.q}</b> ${Q.predict.ask}<div class="pick">${Q.predict.options.map((o, k) => `<button type="button" data-k="${k}">${o}</button>`).join("")}<button type="button" class="skip" data-k="-1">${L("Skip, just run it", "跳过，直接运行")}</button></div>`;
    $("scenario").querySelector(".pick").onclick = e => { const b = e.target.closest("button"); if (b) begin(+b.dataset.k); };
  }
  function begin(k) {
    said = k >= 0 ? k : null;
    $("scenario").innerHTML = `<b>${Q.q}</b>${said != null ? `<span class="said">${L("You predicted: ", "你的预测：")}${Q.predict.options[said]}</span>` : ""} ${Q.try}<details><summary>${L("Show the answer", "看答案")}</summary><p></p></details>`;
    $("scenario").querySelector("details").ontoggle = e => {
      const p = e.target.querySelector("p"), ok = said == null ? "" : said === Q.predict.answer ? L("Your prediction was right. ", "你的预测对了。") : L(`The answer was “${Q.predict.options[Q.predict.answer]}”. `, `答案是“${Q.predict.options[Q.predict.answer]}”。`);
      p.textContent = ok + Q.ans(P, A || {});
    };
    paused = RM; pauseText();
  }
  $("qs").onclick = e => { const b = e.target.closest(".q"); if (b) choose(+b.dataset.i); };
  $("form").addEventListener("input", e => { const c = CTL.find(c => "c-" + c.id === e.target.id); if (c && c.type === "range") $("o-" + c.id).textContent = shown(c, read(c)); });
  $("form").addEventListener("change", e => { const c = CTL.find(c => "c-" + c.id === e.target.id || "c-" + c.id === e.target.name); if (c) change(c); });
  document.querySelector(".tool").addEventListener("change", e => { if (e.target.name === "speed") P.speed = SPEEDS[+e.target.value]; });
  function pauseText() { $("pause").textContent = paused ? "▶ " + L("Play", "继续") : "❚❚ " + L("Pause", "暂停"); clock(); }
  function play() { if (FOLLOW) follow(); paused = !paused; banner(null); }
  $("pause").onclick = play;
  $("bgo").onclick = () => { paused = false; banner(null); };
  $("step").onclick = () => { if (FOLLOW) follow(); paused = true; banner(null); tick(WIN - acc, true); pauseText(); };
  $("restart").onclick = () => { restart(); if (Q) choose(CO.questions.indexOf(Q)); };
  $("follow").onclick = follow;
  document.addEventListener("keydown", e => {
    if (e.code !== "Space" || e.target.closest("input,select,textarea,button,summary,a")) return;
    e.preventDefault(); play();
  });
  new IntersectionObserver(es => { visible = es[0].isIntersecting; clock(); }, { threshold: .15 }).observe($("console"));
  addEventListener("resize", () => { dirty = true; });
  document.addEventListener("visibilitychange", () => { prev = performance.now(); });
  window.__seek = n => { paused = true; tick(n * WIN, true); pauseText(); dirty = true; };   // run n windows at once, for review stills
  window.KIT = {   // the moves a reader makes, for the walkthrough (TOUR in console.js): its set-ups and "Show me" buttons
    setup: set => { Q = null; document.querySelectorAll(".q").forEach(b => b.setAttribute("aria-pressed", "false")); $("scenario").innerHTML = ""; setAll(set); setSpeed(CO.speed || SPEEDS[0]); restart(); paused = true; pauseText(); },
    set: (id, v) => { const c = CTL.find(c => c.id === id); write(c, v); if (c.type === "range") $("o-" + c.id).textContent = shown(c, values(c)[idx(c, v)]); change(c); },
    p: id => P[id], play: () => { if (paused) play(); }, pause: () => { if (!paused) play(); }, paused: () => paused, windows: () => wi, A: () => A || {},
    run: n => { if (n > 0) window.__seek(n); },   // n windows at once (and paused)
    panel: id => { const c = $("pc-" + id); return c && c.parentElement; },
    field: id => { const e = $("c-" + id) || document.querySelector(`input[name="c-${id}"]`); return e && e.closest(".field"); },
  };
  colors();
  const rq = new URLSearchParams(location.search).get("q");
  if (rq !== null && CO.questions[+rq]) choose(+rq);
  else { setAll(null); setSpeed(CO.speed || SPEEDS[0]); $("scenario").innerHTML = CO.start; restart(); paused = RM; if (RM) banner(L("Reduced motion is on, so the console waits: press Play, or step one window at a time.", "系统开启了减少动态效果，值班台先停着：点继续，或者一次走一个窗口。")); }
  requestAnimationFrame(frame);
})();
/* ---------- /console runtime ---------- */

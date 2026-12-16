/* ---------- lab runtime: templates/lab-kit.js ----------
   Everything with the DOM lives here: the controls, the questions, the whole-job flow on the chapter's map,
   the close-up, the record over time with your changes marked on it, and the loop. The episode's lab.js
   supplies LAB (see sources/BRIEF-labs.md); it never touches the page itself. */
(function () {
  const $ = id => document.getElementById(id);
  const CTL = LAB.controls, SPEEDS = LAB.speeds || [1, 4, 16];
  let P = {}, SIM = null, VIEW = null, paused = false, C = {}, hot = null;
  let H = [], hStep = LAB.chart.every || 0.5, hLast = -Infinity, M = [], lastHead = null, pend = null, pendAt = 0;
  const dots = new Map();

  /* ---------- controls ---------- */
  const values = c => c.type === "range" ? c.steps : c.type === "check" ? [false, true] : c.options.map(o => o[0]);
  function idx(c, v) {
    const a = values(c); let k = a.findIndex(x => x === v);
    if (k < 0 && typeof v === "number") { k = 0; a.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(a[k] - v)) k = i; }); }
    return Math.max(0, k);
  }
  function html(c) {
    const hint = `<div class="hint" id="h-${c.id}"></div>`;
    if (c.type === "select") return `<div class="field"><label for="c-${c.id}">${c.label}</label><select id="c-${c.id}">${c.options.map((o, i) => `<option value="${i}">${o[1]}</option>`).join("")}</select>${hint}</div>`;
    if (c.type === "seg") return `<div class="field"><span class="lbl">${c.label}</span><div class="seg">${c.options.map((o, i) => `<label><input type="radio" name="c-${c.id}" value="${i}">${o[1]}</label>`).join("")}</div>${hint}</div>`;
    if (c.type === "range") return `<div class="field"><label for="c-${c.id}">${c.label}<output id="o-${c.id}"></output></label><input type="range" id="c-${c.id}" min="0" max="${c.steps.length - 1}" step="1">${hint}</div>`;
    if (c.type === "check") return `<div class="field"><label class="check"><input type="checkbox" id="c-${c.id}">${c.label}</label>${hint}</div>`;
    throw new Error("control type " + c.type);
  }
  function write(c, v) {
    const i = idx(c, v);
    if (c.type === "seg") document.querySelector(`input[name="c-${c.id}"][value="${i}"]`).checked = true;
    else if (c.type === "check") $("c-" + c.id).checked = !!v;
    else $("c-" + c.id).value = i;
  }
  function read(c) {
    if (c.type === "check") return $("c-" + c.id).checked;
    const i = c.type === "seg" ? +document.querySelector(`input[name="c-${c.id}"]:checked`).value : +$("c-" + c.id).value;
    return values(c)[i];
  }
  function shown(c, v) {
    if (c.type === "range") return c.fmt ? c.fmt(v) : String(v);
    if (c.type === "check") return v ? L("on", "开") : L("off", "关");
    const o = c.options.find(o => o[0] === v); return o ? o[1] : String(v);
  }
  function labels() {
    for (const c of CTL) {
      if (c.type === "range") $("o-" + c.id).textContent = shown(c, read(c));
      $("h-" + c.id).textContent = c.hint ? c.hint(P) : "";
    }
  }

  /* ---------- runs, questions, changes ---------- */
  function restart() {
    P.seed = (Math.random() * 2 ** 31) | 0;
    SIM = LAB.makeSim(Object.assign({}, P)); VIEW = SIM.view();
    H = []; hStep = LAB.chart.every || 0.5; hLast = -Infinity; M = []; lastHead = null; pend = null; dots.clear();
    labels(); log(); ui();
  }
  function change(c) {
    const v = read(c); if (v === P[c.id]) return;
    P[c.id] = v; SIM.set(Object.assign({}, P), c.id); VIEW = SIM.view();
    const what = c.short || c.label;   // Chinese puts a space between a Chinese character and a Latin word
    mark("you", L("You set " + what + " to ", "你把" + (/^[A-Za-z0-9]/.test(what) ? " " : "") + what + "改成 ") + shown(c, v), SIM.t);
    labels(); ui();
  }
  function setAll(set) { for (const c of CTL) { const v = set && c.id in set ? set[c.id] : c.value; write(c, v); P[c.id] = values(c)[idx(c, v)]; } }
  function setSpeed(s) { P.speed = s; const k = Math.max(0, SPEEDS.indexOf(s)); document.querySelector(`input[name=speed][value="${k}"]`).checked = true; }
  function choose(i) {
    const q = LAB.questions[i];
    document.querySelectorAll(".q").forEach(b => b.setAttribute("aria-pressed", +b.dataset.i === i));
    setAll(q.set); setSpeed(q.speed || LAB.speed || SPEEDS[1]);
    $("scenario").innerHTML = `<b>${q.q}</b> ${q.try}<details><summary>${L("Show the answer", "看答案")}</summary><p></p></details>`;
    $("scenario").querySelector("details").ontoggle = e => { e.target.querySelector("p").textContent = q.ans(P, SIM.view()); };
    restart();
  }
  function mark(kind, text, t) { M.push({ kind, text, t, n: M.length + 1 }); log(); }
  function log() {
    $("log").innerHTML = M.map(m => `<li class="${m.kind}"><i>${m.n}</i><time>${fmtClock(m.t)}</time><span>${m.text}</span></li>`).join("");
    $("log").scrollTop = 1e9;
  }

  /* ---------- reading the state ---------- */
  function ui() {
    const v = VIEW, d = LAB.verdict(v, P);
    hot = d.cls === "warn" || d.cls === "bad" ? d.hot || null : null;   // a stage turns red only while something is wrong
    $("vhead").textContent = d.head; $("vhead").className = d.cls || ""; $("vtext").textContent = d.text || "";
    /* the moments the state changes go on the curve, once a new state has held for `settle` simulated seconds */
    if (lastHead === null) lastHead = d.head;
    else if (d.head === lastHead) pend = null;
    else if (!pend || pend.head !== d.head) pend = { head: d.head, cls: d.cls, at: SIM.t };
    else if (SIM.t - pend.at >= (typeof LAB.settle === "function" ? LAB.settle(P) : LAB.settle || 3)) { mark(pend.cls || "", pend.head, pend.at); lastHead = pend.head; pend = null; }
    $("clock").textContent = L("simulated time ", "模拟时间 ") + fmtClock(SIM.t) + (paused ? L(" · paused", " · 已暂停") : "");
    $("metrics").innerHTML = LAB.metrics(v, P).map(([a, b, c]) => `<div class="m"><span>${a}</span><b>${b}</b><small>${c || ""}</small></div>`).join("");
    $("formula").textContent = LAB.formula ? LAB.formula(P, v) : "";
    $("zoomcap").textContent = LAB.zoom.caption(P, v); $("zoomnote").textContent = LAB.zoom.note ? LAB.zoom.note(P, v) : "";
  }

  /* ---------- drawing ---------- */
  function colors() {
    const s = getComputedStyle(document.documentElement), g = n => s.getPropertyValue("--" + n).trim();
    for (const n of ["ink", "ink-2", "ink-3", "line", "line-2", "fill", "paper", "panel", "grid", "blue", "blue-soft", "blue-ink", "orange", "orange-soft", "green", "green-soft", "red", "red-soft", "amber", "amber-soft"]) C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] = g(n);
    C.req = [C.blue, C.orange, C.green, C.red, C.amber];
  }
  function fit(cv, h) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; h = h || +cv.dataset.h;   // cv.height holds device pixels
    if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(h * d); cv.style.height = h + "px"; }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, h); return [g, r.width, h];
  }
  function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function clip(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; }
  function lines(g, s, w) {   // at most two lines; Chinese breaks between characters
    if (g.measureText(s).width <= w) return [s];
    const sp = s.includes(" ") ? " " : "", ws = sp ? s.split(" ") : [...s]; let a = ws[0], i = 1;
    while (i < ws.length && g.measureText(a + sp + ws[i]).width <= w) a += sp + ws[i++];
    return [clip(g, a, w), clip(g, ws.slice(i).join(sp), w)].filter(Boolean);
  }
  const col = n => C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] || n;   // a palette name such as "ink-3"
  const K = { round, clip, lines, col };

  function drawFlow() {
    const [g, w, h] = fit($("flow")), F = LAB.flow(VIEW, P), n = MAP.length, small = w < 600;
    const gap = small ? 6 : 12, bw = (w - gap * (n - 1)) / n, top = 6, bh = h - 12, r = small ? 3 : 4;
    const seen = new Set(), enter = MAP.findIndex(m => m.id === (LAB.enter || MAP[0].id));
    const box = i => ({ x: i * (bw + gap), y: top, w: bw, h: bh });
    MAP.forEach((node, i) => {
      const b = box(i), s = F[node.id] || {}, isHot = hot === node.id, here = HERE.includes(node.id);
      g.fillStyle = isHot ? C.redSoft : here ? C.blueSoft : C.paper; g.strokeStyle = isHot ? C.red : here ? C.blue : C.line2; g.lineWidth = isHot || here ? 2 : 1;
      round(g, b.x, b.y, b.w, b.h, 10); g.fill(); g.stroke();
      g.fillStyle = C.ink2; g.font = `600 ${small ? 10 : 12}px Inter,system-ui,sans-serif`; g.textAlign = "center";
      lines(g, node.label, b.w - 10).forEach((t, k) => g.fillText(t, b.x + b.w / 2, b.y + 16 + k * 14));
      if (i < n - 1) { g.fillStyle = C.line2; const ax = b.x + b.w + 1, ay = b.y + b.h / 2; g.beginPath(); g.moveTo(ax, ay - 4); g.lineTo(ax + gap - 2, ay); g.lineTo(ax, ay + 4); g.fill(); }
      if (s.text != null) {
        g.fillStyle = C.ink3; g.font = `600 ${small ? 10 : 12}px ui-monospace,Menlo,monospace`;
        String(s.text).split("\n").forEach((t, k, a) => g.fillText(clip(g, t, b.w - 6), b.x + b.w / 2, b.y + b.h / 2 + 8 + (k - (a.length - 1) / 2) * 14));
      }
      if (s.gauge != null) {
        const gx = b.x + 8, gw = b.w - 16, gy = b.y + b.h - 22, f = clamp(s.gauge, 0, 1);
        g.fillStyle = C.fill; round(g, gx, gy, gw, 11, 5); g.fill();
        g.fillStyle = f > .95 ? C.red : here ? C.blue : C.ink3; round(g, gx, gy, Math.max(0, gw * f), 11, 5); g.fill();
        g.fillStyle = C.ink; g.font = `700 ${small ? 11 : 13}px ui-monospace,Menlo,monospace`;
        const gl = s.gaugeLabel != null ? String(s.gaugeLabel) : Math.round(f * 100) + "%";
        if (s.count != null) {   // both: the gauge's label on the left above it, the count on the right
          const c = fmtN(s.count); g.textAlign = "right"; g.fillText(c, b.x + b.w - 7, gy - 6);
          g.textAlign = "left"; g.fillText(clip(g, gl, b.w - 20 - g.measureText(c).width), b.x + 7, gy - 6);
        } else g.fillText(clip(g, gl, b.w - 8), b.x + b.w / 2, gy - 7);
      } else if (s.count != null) { g.fillStyle = C.ink; g.font = `700 ${small ? 13 : 16}px ui-monospace,Menlo,monospace`; g.textAlign = "right"; g.fillText(clip(g, fmtN(s.count), b.w - 10), b.x + b.w - 7, b.y + b.h - 8); }
      if (s.dots) {
        const cap = small ? 18 : 40, cols = Math.max(1, Math.floor((b.w - 14) / (r * 2 + 4)));
        s.dots.slice(0, cap).forEach(([id, c, from], k) => {   // from: the stage a new dot starts at, if not LAB.enter
          const tx = b.x + 7 + r + (k % cols) * (r * 2 + 4), ty = b.y + 40 + r + Math.floor(k / cols) * (r * 2 + 4);
          let p = dots.get(id); if (!p) { const fi = from ? MAP.findIndex(m => m.id === from) : -1, e = box(fi >= 0 ? fi : enter < 0 ? 0 : enter); p = { x: e.x + e.w / 2, y: e.y + e.h / 2 }; dots.set(id, p); }
          p.x += (tx - p.x) * .18; p.y += (ty - p.y) * .18; seen.add(id);
          g.fillStyle = C.req[((c % 5) + 5) % 5]; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
        });
      }
    });
    for (const k of dots.keys()) if (!seen.has(k)) dots.delete(k);
  }
  function drawZoom() { const [g, w, h] = fit($("zoom"), LAB.zoom.height || 190); LAB.zoom.draw(g, w, h, C, VIEW, P, K); }

  function nice(x) { const e = 10 ** Math.floor(Math.log10(x || 1)), f = x / e; return [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find(k => f <= k) * e; }   // a round step, so every tick is a round number
  function sample() {
    if (SIM.t - hLast < hStep) return;
    H.push({ t: SIM.t, v: LAB.chart.sample(VIEW, P) }); hLast = SIM.t;
    if (H.length > 600) {   // keep the whole run: halve the resolution instead of dropping the start
      const out = []; for (let i = 0; i + 1 < H.length; i += 2) { const a = H[i], b = H[i + 1], v = {}; for (const k in b.v) v[k] = (a.v[k] + b.v[k]) / 2; out.push({ t: b.t, v }); }
      H = out; hStep *= 2;
    }
  }
  function drawChart() {
    const [g, w, h] = fit($("chart")), CH = LAB.chart, S = CH.series, small = w < 600;
    const right = S.some(s => s.axis === "right"), L0 = small ? 36 : 46, R0 = right ? (small ? 34 : 44) : 10, T0 = 22, B0 = 18;
    const W = w - L0 - R0, Hh = h - T0 - B0, tmax = Math.max(CH.span || 60, SIM.t), x = t => L0 + W * t / tmax;
    const top = axis => {   // four steps from 0; a series of whole numbers (a count) gets whole-number ticks
      let m = 0, whole = true;
      for (const p of H) for (const s of S) if ((s.axis === "right") === (axis === "right")) { const y = p.v[s.key]; if (isFinite(y)) { if (y > m) m = y; if (y !== Math.round(y)) whole = false; } }
      const st = nice(Math.max(m * 1.1, axis === "right" ? (CH.rightMin || 1) : (CH.min || 1)) / 4);
      return 4 * (whole ? Math.max(1, Math.ceil(st)) : st);
    };
    /* chart.base (a number or p => number) starts the left axis above 0, for a quantity that only moves near its top */
    const b0 = typeof CH.base === "function" ? CH.base(P) : CH.base || 0;
    const yl0 = b0 ? (() => { let m = b0; for (const p of H) for (const s of S) if (s.axis !== "right") { const v = p.v[s.key]; if (isFinite(v) && v > m) m = v; } return b0 + 4 * nice(Math.max((m - b0) * 1.1, CH.min || 1) / 4); })() : top("left");
    const fixed = (k, auto) => { const m = typeof CH[k] === "function" ? CH[k](P) : CH[k]; return m != null ? m : auto; };   // chart.max / chart.rightMax pin an axis's top, e.g. 100 for a percentage
    const yl = fixed("max", yl0), yr = right ? fixed("rightMax", top("right")) : 1, y = (val, ax) => ax === "right" ? T0 + Hh * (1 - val / yr) : T0 + Hh * (1 - (val - b0) / (yl - b0));
    g.font = `500 ${small ? 10 : 11}px ui-monospace,Menlo,monospace`; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const yy = T0 + Hh * k / 4; g.strokeStyle = C.line; g.beginPath(); g.moveTo(L0, yy); g.lineTo(L0 + W, yy); g.stroke();
      g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(fmtN(b0 + (yl - b0) * (1 - k / 4)), L0 - 5, yy + 4);
      if (right) { g.textAlign = "left"; g.fillText(fmtN(yr * (1 - k / 4)), L0 + W + 5, yy + 4); }
    }
    g.textAlign = "center"; g.fillStyle = C.ink3;
    [0, .5, 1].forEach(f => g.fillText(fmtClock(tmax * f), clamp(x(tmax * f), L0 + 14, L0 + W - 14), h - 4));
    g.save(); g.beginPath(); g.rect(L0, T0 - 1, W, Hh + 2); g.clip();   // a value under chart.base or over chart.max stays inside the plot
    for (const s of S) {
      g.strokeStyle = col(s.color); g.lineWidth = s.dash ? 1.5 : 2.2; g.setLineDash(s.dash ? [5, 4] : []);
      g.beginPath(); let on = false;
      for (const p of H) { const val = p.v[s.key]; if (!isFinite(val)) { on = false; continue; } const X = x(p.t), Y = y(val, s.axis); on ? g.lineTo(X, Y) : g.moveTo(X, Y); on = true; }
      g.stroke();
    }
    g.restore(); g.setLineDash([]);
    if (CH.ticks) for (const [t, c] of CH.ticks(VIEW, P)) {   // one-off events (a failure, a retry): a small mark on the time axis, not a state
      const X = x(t); if (X < L0 || X > L0 + W) continue;
      g.fillStyle = col(c || "red"); g.beginPath(); g.moveTo(X, T0 + Hh - 7); g.lineTo(X - 4, T0 + Hh); g.lineTo(X + 4, T0 + Hh); g.fill();
    }
    let last = -Infinity;   // numbered circles never overlap: one that would is nudged right, with a short leader to its line
    for (const m of M) {
      const X = x(m.t), cx = Math.min(L0 + W, Math.max(X, last + 18)), col = m.kind === "you" ? C.ink : m.kind === "bad" ? C.red : m.kind === "warn" ? C.amber : m.kind === "good" ? C.green : C.ink3;
      last = cx;
      g.strokeStyle = col; g.lineWidth = m.kind === "you" ? 1.6 : 1; g.setLineDash(m.kind === "you" ? [] : [3, 3]);
      g.beginPath(); g.moveTo(X, T0 + 1); g.lineTo(X, T0 + Hh); g.stroke(); g.setLineDash([]);
      if (cx !== X) { g.beginPath(); g.moveTo(X, T0 + 1); g.lineTo(cx, T0 - 3); g.stroke(); }
      g.fillStyle = col; g.beginPath(); g.arc(cx, T0 - 10, 8, 0, 7); g.fill();
      g.fillStyle = C.paper; g.font = "700 10px ui-monospace,Menlo,monospace"; g.textAlign = "center"; g.fillText(m.n, cx, T0 - 6.5);
    }
  }

  /* ---------- the loop ---------- */
  let prev = performance.now(), lastUI = 0, themeAt = 0, visible = true;
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; prev = performance.now(); }, { threshold: .1 }).observe(document.querySelector("section.lab"));   // nothing runs off screen
  function frame(now) {
    const dt = Math.min(.1, (now - prev) / 1000); prev = now;
    if (!visible || document.hidden) { requestAnimationFrame(frame); return; }
    if (now - themeAt > 800) { colors(); themeAt = now; }
    if (!paused) { SIM.advance(dt * P.speed); VIEW = SIM.view(); sample(); }
    drawFlow(); drawZoom(); drawChart();
    if (now - lastUI > 250) { ui(); lastUI = now; }
    requestAnimationFrame(frame);
  }

  /* ---------- page ---------- */
  $("lede").innerHTML = LAB.lede;
  $("how").innerHTML = LAB.how.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join("");
  $("fine").textContent = LAB.fine;
  $("flowcap").textContent = LAB.flowTitle;
  $("chartcap").textContent = LAB.chart.title;
  $("zoom").dataset.h = LAB.zoom.height || 190;
  const sw = (c, kind) => `<i class="${kind || ""}" style="${kind === "hatch" ? `background:repeating-linear-gradient(45deg,var(--line) 0 2px,transparent 2px 4px);border:1px solid var(--line-2)` : /dash/.test(kind || "") ? `color:var(--${c})` : `background:var(--${c})`}"></i>`;
  $("zoomlegend").innerHTML = LAB.zoom.legend.map(([c, t, kind]) => `<span>${sw(c, kind)}${t}</span>`).join("");
  $("chartlegend").innerHTML = LAB.chart.series.map(s => `<span>${sw(s.color, s.dash ? "line dash" : "line")}${s.label}${s.axis === "right" ? L(" (right axis)", "（右轴）") : ""}</span>`).join("")
    + (LAB.chart.ticks ? (LAB.chart.tickLegend || [[LAB.chart.tickColor || "red", LAB.chart.tickLabel || L("an event", "事件")]])   // one swatch per kind of event
      .map(([c, t]) => `<span><i style="background:var(--${c});width:8px;height:8px;clip-path:polygon(50% 0,0 100%,100% 100%)"></i>${t}</span>`).join("") : "")
    + `<span><i style="background:var(--ink);width:3px"></i>${L("your change", "你的改动")}</span><span><i style="background:var(--red);width:3px"></i>${L("the state changed", "状态变化")}</span>`;
  $("controls").innerHTML = CTL.map(html).join("");
  $("speeds").innerHTML = SPEEDS.map((s, i) => `<label><input type="radio" name="speed" value="${i}">${s}×</label>`).join("");
  $("qs").innerHTML = LAB.questions.map((x, i) => `<button type="button" class="q" data-i="${i}" aria-pressed="false"><small>${x.k}</small>${x.q}</button>`).join("");
  $("qs").onclick = e => { const b = e.target.closest(".q"); if (b) choose(+b.dataset.i); };
  $("form").addEventListener("input", e => { const c = CTL.find(c => "c-" + c.id === e.target.id); if (c && c.type === "range") $("o-" + c.id).textContent = shown(c, read(c)); });
  $("form").addEventListener("change", e => {
    if (e.target.name === "speed") { P.speed = SPEEDS[+e.target.value]; return; }
    const c = CTL.find(c => "c-" + c.id === e.target.id || "c-" + c.id === e.target.name); if (c) change(c);
  });
  const pauseText = () => { $("pause").textContent = paused ? "▶ " + L("Play", "继续") : "❚❚ " + L("Pause", "暂停"); };
  $("pause").onclick = () => { paused = !paused; pauseText(); ui(); }; pauseText();
  document.addEventListener("keydown", e => { if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) { e.preventDefault(); $("pause").click(); } });
  $("restart").onclick = restart;
  document.addEventListener("visibilitychange", () => { prev = performance.now(); });
  colors();
  const rq = new URLSearchParams(location.search).get("q");
  if (rq !== null && LAB.questions[+rq]) choose(+rq);
  else { setAll(null); setSpeed(LAB.speed || SPEEDS[1]); $("scenario").innerHTML = LAB.start; restart(); }
  if (RM) { paused = true; pauseText(); $("scenario").innerHTML += " " + L("Reduced motion is on, so the simulation waits until you press Play.", "系统开启了减少动态效果，模拟先停着，点继续再开始。"); }   // reduced motion: nothing moves until asked
  requestAnimationFrame(frame);
})();
/* ---------- /lab runtime ---------- */

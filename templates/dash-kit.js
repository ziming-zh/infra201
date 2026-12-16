/* ---------- read-the-dashboards runtime: templates/dash-kit.js ----------
   Reads DASH (sources/<slug>/dash.js): incidents that fire the same alert, each a frozen set of dashboard panels on one
   shared x axis (DASH.data(k) → D), the marks drawn across every panel (restarts, code and data changes), a batch view for
   any clicked step (DASH.inspect), and the suspects (DASH.hypotheses), each with the checks it predicts on the panels.
   The reader hovers (one crosshair on every panel), drags to zoom, splits a panel, opens a step, and checks suspects;
   a check that fails rules its suspect out, and the cause is the suspect whose checks all pass.
   scripts/dash_check.py runs every check of every incident headless. */
(function () {
  const $ = id => document.getElementById(id), C = {};
  const P = DASH.panels, HY = DASH.hypotheses, XA = DASH.x.from, XB = DASH.x.to, PH = 118, M = { l: 40, r: 10, t: 8, b: 18 };
  const mem = {};
  let k = null, D = null, st = null, hover = null, drag = null, raf = 0;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function colors() {
    const s = getComputedStyle(document.documentElement), g = n => s.getPropertyValue("--" + n).trim();
    for (const n of ["ink", "ink-2", "ink-3", "line", "line-2", "paper", "panel", "grid", "blue", "blue-soft", "blue-ink", "orange", "green", "red", "red-soft", "red-ink", "amber"]) C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] = g(n);
  }
  const col = n => C[n] || n;
  const every = kind => (DASH.marks[kind] || [])[2];   // a mark that repeats (checkpoints, a periodic call): one chip, thin dotted lines
  function fit(cv, h) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(h * d); cv.style.height = h + "px"; }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, h); return [g, r.width, h];
  }
  const state = key => mem[key] || (mem[key] = { view: [XA, XB], pin: null, split: {}, open: null, res: {}, out: new Set(), band: null, solved: false });
  const splitOf = p => st.split[p.k] || (p.split ? p.split[0][0] : undefined);
  const series = p => p.series(D, splitOf(p));
  const xsOf = s => s.xs || null;
  function valueAt(s, x) {   // a series' value at step x: its own point there, or the last one before it
    if (!s.xs) return s.ys[Math.round(x) - XA];
    let v; for (let i = 0; i < s.xs.length && s.xs[i] <= x; i++) v = s.ys[i]; return v;
  }

  /* ---------- one panel ---------- */
  function range(p, ser) {
    const [v0, v1] = st.view; let lo = Infinity, hi = -Infinity;
    if (p.stack) { lo = 0; hi = 1; }
    else for (const s of ser) (s.xs || s.ys.map((_, i) => XA + i)).forEach((x, i) => { if (x >= v0 && x <= v1) { lo = Math.min(lo, s.ys[i]); hi = Math.max(hi, s.ys[i]); } });
    for (const l of (p.lines ? p.lines(D) : [])) hi = Math.max(hi, l.y);
    if (p.y && p.y.min != null) lo = Math.min(lo, p.y.min);
    if (p.y && p.y.max != null) hi = Math.max(hi, p.y.max);
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-9) hi = lo + 1;
    const fixed = p.y && p.y.max != null; let step = niceStep((hi - lo) / 3);
    if (p.y && p.y.int) step = Math.max(1, Math.round(step));   // counts: whole-number ticks
    if (!fixed) hi = Math.ceil((hi + (hi - lo) * .04) / step) * step;   // headroom relative to the range, not to the value
    lo = Math.floor(lo / step) * step;
    return [lo, hi, step];
  }
  function drawPanel(p) {
    const cv = $("c-" + p.k), [g, w, h] = fit(cv, p.h || PH), [v0, v1] = st.view, ser = series(p), [lo, hi, step] = range(p, ser);
    const sx = x => M.l + (x - v0) / (v1 - v0) * (w - M.l - M.r), sy = y => h - M.b - (y - lo) / (hi - lo) * (h - M.t - M.b);
    const top = M.t, bot = h - M.b;
    g.font = "10.5px ui-monospace,Menlo,monospace"; g.textBaseline = "middle";
    for (let y = lo; y <= hi + step / 100; y += step) {   // y grid
      g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(M.l, Math.round(sy(y)) + .5); g.lineTo(w - M.r, Math.round(sy(y)) + .5); g.stroke();
      g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(p.fmt ? p.fmt(y) : String(y), M.l - 5, sy(y));
    }
    const xs = niceStep((v1 - v0) / Math.max(2, Math.floor((w - M.l) / 80)));   // x ticks
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    for (let x = Math.ceil(v0 / xs) * xs; x <= v1; x += xs) { const X = sx(x), t = String(x), tw = g.measureText(t).width; g.fillStyle = C.ink3; g.fillText(t, clamp(X, M.l + tw / 2, w - tw / 2 - 1), h - 4); }
    g.save(); g.beginPath(); g.rect(M.l, 0, w - M.l - M.r, h); g.clip();
    if (p.alert) for (const [a, b] of D.firing) { g.fillStyle = C.redSoft; g.globalAlpha = .55; g.fillRect(sx(a - .5), top, Math.max(2, sx(b + .5) - sx(a - .5)), bot - top); g.globalAlpha = 1; g.fillStyle = C.red; g.fillRect(sx(a - .5), top, Math.max(2, sx(b + .5) - sx(a - .5)), 3); }   // light fill, a solid strip on top: a long firing window doesn't drown the curve
    if (st.band && st.band.panel === p.k) { g.globalAlpha = .55; g.fillStyle = C.blueSoft; g.fillRect(sx(st.band.x0), top, sx(st.band.x1) - sx(st.band.x0), bot - top); g.globalAlpha = 1; }
    for (const m of D.marks) {   // the marks, on every panel
      if (m.x < v0 || m.x > v1) continue;
      const [c] = DASH.marks[m.kind] || ["ink3"], X = Math.round(sx(m.x)) + .5;
      g.strokeStyle = col(c); g.lineWidth = every(m.kind) ? 1 : 1.6; g.setLineDash(every(m.kind) ? [2, 3] : [5, 3]);
      g.beginPath(); g.moveTo(X, top); g.lineTo(X, bot); g.stroke(); g.setLineDash([]);
      if (!every(m.kind)) { g.fillStyle = col(c); g.beginPath(); g.moveTo(X - 4, top); g.lineTo(X + 4, top); g.lineTo(X, top + 6); g.fill(); }
    }
    for (const l of (p.lines ? p.lines(D) : [])) {   // thresholds
      g.strokeStyle = C.red; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(M.l, sy(l.y)); g.lineTo(w - M.r, sy(l.y)); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.redInk; g.textAlign = "right"; g.font = "10.5px Inter,system-ui,sans-serif"; g.fillText(l.label, w - M.r - 4, sy(l.y) - 4);
    }
    const i0 = Math.max(0, Math.floor(v0) - XA - 1), i1 = Math.min(XB - XA, Math.ceil(v1) - XA + 1);
    if (p.stack) {   // shares stacked to 100%
      const acc = new Array(XB - XA + 1).fill(0);
      ser.forEach(s => {
        g.beginPath();
        for (let i = i0; i <= i1; i++) g.lineTo(sx(XA + i), sy(acc[i] + s.ys[i]));
        for (let i = i1; i >= i0; i--) g.lineTo(sx(XA + i), sy(acc[i]));
        g.closePath(); g.fillStyle = col(s.color); g.globalAlpha = .75; g.fill(); g.globalAlpha = 1;
        for (let i = i0; i <= i1; i++) acc[i] += s.ys[i];
      });
    } else ser.forEach(s => {
      g.strokeStyle = g.fillStyle = col(s.color); g.lineWidth = s.w || 1.4; g.lineJoin = "round";
      if (p.bars) { const bw = Math.max(1, (w - M.l - M.r) / (v1 - v0) * .7); for (let i = i0; i <= i1; i++) if (s.ys[i] > 0) g.fillRect(sx(XA + i) - bw / 2, sy(s.ys[i]), bw, sy(0) - sy(s.ys[i])); return; }
      if (s.dash) g.setLineDash([5, 4]);   // a limit, not a measurement
      g.beginPath(); (s.xs || null) ? s.xs.forEach((x, i) => g.lineTo(sx(x), sy(s.ys[i]))) : (() => { for (let i = i0; i <= Math.min(i1, s.ys.length - 1); i++) g.lineTo(sx(XA + i), sy(s.ys[i])); })(); g.stroke(); g.setLineDash([]);
      if (s.dots) s.xs.forEach((x, i) => { g.beginPath(); g.arc(sx(x), sy(s.ys[i]), 3, 0, 7); g.fill(); });
    });
    for (const [x, c, wd] of [[st.pin, C.ink2, 1.5], [hover, C.ink3, 1]]) {   // the pinned step and the crosshair
      if (x == null || x < v0 || x > v1) continue;
      g.strokeStyle = c; g.lineWidth = wd; g.beginPath(); g.moveTo(Math.round(sx(x)) + .5, top); g.lineTo(Math.round(sx(x)) + .5, bot); g.stroke();
      if (!p.stack && !p.bars) ser.forEach(s => { const v = valueAt(s, x); if (v == null) return; g.fillStyle = col(s.color); g.beginPath(); g.arc(sx(s.xs ? s.xs.filter(a => a <= x).pop() : x), sy(v), 3.2, 0, 7); g.fill(); });
    }
    if (drag && drag.p === p.k && Math.abs(drag.x1 - drag.x0) > 0) { g.fillStyle = C.blueSoft; g.globalAlpha = .6; g.fillRect(sx(Math.min(drag.x0, drag.x1)), top, Math.abs(sx(drag.x1) - sx(drag.x0)), bot - top); g.globalAlpha = 1; }
    g.restore();
    cv._sx = { v0, v1, w };
  }
  function values() {   // the numbers at the crosshair (or the pinned step) in each panel's header and legend
    const x = hover != null ? hover : st.pin;
    P.forEach(p => {
      const ser = series(p), out = $("v-" + p.k), lg = $("l-" + p.k);
      if (ser.length === 1 && !p.stack) { const v = x == null ? null : valueAt(ser[0], x); out.textContent = v == null ? "" : `${DASH.x.name} ${x} · ${p.fmt(v)}`; lg.innerHTML = ""; }
      else { out.textContent = x == null ? "" : `${DASH.x.name} ${x}`; lg.innerHTML = ser.map(s => { const v = x == null ? null : valueAt(s, x); return `<span><i class="sw" style="background:${col(s.color)}"></i>${s.label}${v == null ? "" : `<b>${p.fmt(v)}</b>`}</span>`; }).join(""); }
    });
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; P.forEach(drawPanel); values(); }); };

  /* ---------- the board around the panels ---------- */
  function buildGrid() {
    $("grid").innerHTML = P.map(p => `<div class="panel${p.wide ? " wide" : ""}" id="p-${p.k}"><header><b>${p.title}</b>${p.split ? `<span class="seg" role="group">${p.split.map(([v, l]) => `<button type="button" data-p="${p.k}" data-s="${v}">${l}</button>`).join("")}</span>` : ""}<output id="v-${p.k}"></output></header><canvas id="c-${p.k}" height="${p.h || PH}" aria-label="${esc(p.title)}"></canvas><div class="lg" id="l-${p.k}"></div></div>`).join("");
    P.forEach(p => {
      const cv = $("c-" + p.k), xAt = e => { const r = cv.getBoundingClientRect(), s = cv._sx || { v0: st.view[0], v1: st.view[1], w: r.width }; return clamp(s.v0 + (e.clientX - r.left - M.l) / (s.w - M.l - M.r) * (s.v1 - s.v0), s.v0, s.v1); };
      cv.addEventListener("pointermove", e => { hover = Math.round(xAt(e)); if (drag) drag.x1 = xAt(e); redraw(); });
      cv.addEventListener("pointerleave", () => { hover = null; redraw(); });
      cv.addEventListener("pointerdown", e => { drag = { p: p.k, x0: xAt(e), x1: xAt(e), px: e.clientX }; if (e.pointerType !== "touch") cv.setPointerCapture(e.pointerId); });
      cv.addEventListener("pointerup", e => {
        if (!drag) return;
        const d = drag; drag = null;
        if (Math.abs(e.clientX - d.px) > 6 && Math.abs(d.x1 - d.x0) >= 4) zoom(Math.min(d.x0, d.x1), Math.max(d.x0, d.x1));
        else { st.pin = Math.round(xAt(e)); inspect(); }
        redraw();
      });
      cv.addEventListener("pointercancel", () => { drag = null; redraw(); });
      cv.addEventListener("dblclick", () => zoom(XA, XB));
    });
    $("grid").addEventListener("click", e => { const b = e.target.closest(".seg button"); if (!b) return; st.split[b.dataset.p] = b.dataset.s; segs(); redraw(); });
  }
  const segs = () => document.querySelectorAll(".seg button").forEach(b => b.setAttribute("aria-pressed", String(splitOf(P.find(p => p.k === b.dataset.p)) === b.dataset.s)));
  function zoom(a, b) {
    a = Math.max(XA, Math.floor(a)); b = Math.min(XB, Math.ceil(b));
    if (b - a < 10) { const c = (a + b) / 2; a = Math.max(XA, Math.round(c - 5)); b = Math.min(XB, a + 10); }
    st.view = [a, b];
    $("zoomnote").textContent = a === XA && b === XB ? L("Drag across any panel to zoom; double-click to show all", "在任一面板上横向拖动可以放大，双击还原") : (DASH.x.span ? DASH.x.span(a, b) : L(`Steps ${a}–${b}`, `第 ${a}–${b} 步`));   // a sweep names its own unit
    $("reset").hidden = a === XA && b === XB;
    redraw();
  }
  function inspect() {
    if (st.pin == null) { $("inspect").innerHTML = `<p class="hint">${DASH.inspectHint || L("Click any panel to open that step's batch.", "点任一面板上的某一步，可以打开那一批数据。")}</p>`; return; }
    const r = DASH.inspect(D, st.pin);
    $("inspect").innerHTML = `<div class="cap">${DASH.inspectCap || L("The batch at the pinned step", "钉住的这一步的数据")}</div><h3>${r.title}</h3>${r.html}`;
    $("inspect").querySelectorAll("i.sw").forEach(i => { const c = [...i.classList].find(x => x !== "sw"); if (c) i.style.background = col(c); });   // swatches named by palette colour
  }
  function marks() {
    const seen = new Set();
    $("marks").innerHTML = D.marks.filter(m => !every(m.kind) || (!seen.has(m.kind) && seen.add(m.kind))).map(m => {
      const [c, kind] = DASH.marks[m.kind] || ["ink3", ""];
      return every(m.kind) ? `<span class="mark" style="cursor:default"><i style="background:${col(c)}"></i>${every(m.kind)}</span>`
        : `<button type="button" class="mark" data-x="${m.x}"><i style="background:${col(c)}"></i>${m.x} · ${m.label}</button>`;
    }).join("");
  }
  $("marks").addEventListener("click", e => { const b = e.target.closest("button.mark"); if (b) zoom(+b.dataset.x - 40, +b.dataset.x + 60); });
  $("reset").addEventListener("click", () => zoom(XA, XB));
  $("toalert").addEventListener("click", () => zoom(...(DASH.alertView ? DASH.alertView(D) : [D.onset - 60, D.onset + 60])));   // a crash has nothing after it

  /* ---------- the suspects ---------- */
  function renderHyps() {
    $("hyps").innerHTML = HY.map(h => {
      const out = st.out.has(h.k), open = st.open === h.k, fits = st.solved && DASH.cause[k] === h.k;
      const checks = h.checks.map((c, i) => { const r = st.res[h.k + i];
        return `<li class="${r ? (r.ok ? "ok" : "no") : ""}"><button type="button" class="chk" data-h="${h.k}" data-i="${i}"><span class="mk">${r ? (r.ok ? "✓" : "✗") : "?"}</span><span>${c.text}</span>${r ? "" : `<span class="go">${L("check", "核对")} →</span>`}</button>${r ? `<small>${r.text}</small>` : ""}</li>`; }).join("");
      return `<li class="hyp${out ? " out" : ""}${open ? " open" : ""}${fits ? " fits" : ""}"><button type="button" class="hb" data-h="${h.k}" aria-expanded="${open}">${h.name}${out ? `<small>${L("ruled out", "已排除")}</small>` : fits ? `<small>${L("fits every panel", "每个面板都对得上")}</small>` : ""}</button>` +
        (open ? `<div class="pred"><p>${L("If it were this, the boards would show", "如果是它，看板上应该看到")}</p><ol>${checks}</ol></div>` : "") + `</li>`;
    }).join("");
    const h = HY.find(x => x.k === DASH.cause[k]), more = DASH.incidents.find(I => !(mem[I.k] && mem[I.k].solved));
    $("verdict").innerHTML = st.solved ? `<b>${L("Found it", "查清了")} · ${h.name}</b><p>${DASH.solved(D)}</p><p><b style="display:inline;color:var(--ink)">${L("Takeaway", "要点")}</b> · ${TAKEAWAY}</p>` +
      (more ? `<button type="button" class="tb" id="next">${L(`Next: ${more.name}`, `下一个：${more.name}`)} →</button>` : `<p>${L("All incidents solved. Same alert every time, and a different panel gave each one away.", "全部查清了。每次都是同一个告警，暴露原因的却是不同的面板。")}</p>`) : "";
    if ($("next")) $("next").onclick = () => select(more.k);
  }
  function look(hk, i) {
    const h = HY.find(x => x.k === hk), c = h.checks[i], r = c.read(D), [a, b] = c.at(D);
    st.res[hk + i] = r;
    if (c.split) st.split[c.panel] = c.split;
    st.band = { panel: c.panel, x0: Math.max(XA, a), x1: Math.min(XB, b) };
    zoom(a - (b - a) * .6, b + (b - a) * .6); segs();
    if (!r.ok) st.out.add(hk);
    if (h.checks.every((_, j) => st.res[hk + j] && st.res[hk + j].ok) && DASH.cause[k] === hk) { st.solved = true; renderIncidents(); }
    document.querySelectorAll(".panel.look").forEach(el => el.classList.remove("look", "flash"));
    const el = $("p-" + c.panel); el.classList.add("look"); void el.offsetWidth; el.classList.add("flash");
    const r2 = el.getBoundingClientRect(); if (r2.top < 0 || r2.bottom > innerHeight) el.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    renderHyps(); redraw();
  }
  $("hyps").addEventListener("click", e => {
    const c = e.target.closest(".chk"); if (c) return look(c.dataset.h, +c.dataset.i);
    const b = e.target.closest(".hb"); if (b) { st.open = st.open === b.dataset.h ? null : b.dataset.h; renderHyps(); }
  });

  /* ---------- incidents ---------- */
  function renderIncidents() {
    $("incidents").innerHTML = DASH.incidents.map(I => `<button type="button" class="inc" data-k="${I.k}" aria-pressed="${I.k === k}">${I.name}${mem[I.k] && mem[I.k].solved ? `<small>✓</small>` : ""}</button>`).join("");
  }
  $("incidents").addEventListener("click", e => { const b = e.target.closest(".inc"); if (b) select(b.dataset.k); });
  function select(key) {
    k = key; D = DASH.data(key); st = state(key); hover = null; drag = null;
    renderIncidents(); $("alerttext").innerHTML = DASH.alert(D); marks(); segs(); inspect(); renderHyps();
    document.querySelectorAll(".panel.look").forEach(el => el.classList.remove("look", "flash"));
    if (st.band) $("p-" + st.band.panel).classList.add("look");
    zoom(...st.view);
    try { history.replaceState(null, "", "#" + key); } catch (e) {}
  }

  /* ---------- once ---------- */
  $("lede").innerHTML = DASH.lede;
  if (DASH.status) { $("firelab").textContent = "● " + DASH.status[0]; $("toalert").textContent = DASH.status[1]; }   // e.g. a crash instead of an alert
  $("where").innerHTML = `<li class="lbl">${L("THE WHOLE JOB", "整个任务")}</li>` + MAP.map(m => `<li${HERE.includes(m.id) ? ' class="here"' : ""}>${m.label}</li>`).join('<li class="arr" aria-hidden="true">→</li>');
  $("how").innerHTML = DASH.how.map(([b, t]) => `<li><b>${b}</b>${t}</li>`).join("");
  $("fine").innerHTML = DASH.fine;
  colors(); buildGrid();
  window.KIT = {   // the moves a reader makes, for the walkthrough (TOUR in dash.js): its "Show me" buttons and set-ups
    incident: key => select(key), D: () => D, k: () => k, pinned: () => st.pin,
    pin: x => { st.pin = Math.round(x); inspect(); redraw(); },
    split: (p, s) => { st.split[p] = s; segs(); redraw(); },
    zoom: (a, b) => zoom(a, b), toAlert: () => $("toalert").click(),
    open: h => { st.open = h; renderHyps(); },
    solve: h => { st.open = h; HY.find(x => x.k === h).checks.forEach((_, i) => look(h, i)); },
  };
  const first = (location.hash || "").slice(1);
  select(DASH.incidents.some(I => I.k === first) ? first : DASH.incidents[0].k);
  addEventListener("resize", redraw);
  new MutationObserver(() => { colors(); marks(); redraw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { colors(); marks(); redraw(); });
})();

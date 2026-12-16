/* ---------- investigation board runtime: templates/case-kit.js ----------
   Reads CASE (sources/<slug>/case.js): a checklist of steps, each with its decisions (picks) and a run(S, picks) that
   records evidence in S and returns {cls, head, text, pass}; a step opens once the one before it passes.
   Draws CASE.evidence (the picture an engineer would look at), CASE.panels (HTML that appears as the steps go on)
   and the numbered investigation notes. scripts/case_check.py runs the same steps headless. */
(function () {
  const $ = id => document.getElementById(id);
  const STEPS = CASE.steps, EV = CASE.evidence, C = {};
  let S = null, cause = null, open = 0, reached = 0, notes = [], last = {}, done = new Set(), picks = {}, animAt = -1e9, playing = false;
  const solved = new Set();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /* ---------- drawing helpers, as in the live simulations ---------- */
  function colors() {
    const s = getComputedStyle(document.documentElement), g = n => s.getPropertyValue("--" + n).trim();
    for (const n of ["ink", "ink-2", "ink-3", "line", "line-2", "fill", "paper", "panel", "grid", "blue", "blue-soft", "blue-ink", "orange", "orange-soft", "green", "green-soft", "green-ink", "red", "red-soft", "red-ink", "amber", "amber-soft", "amber-ink"]) C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] = g(n);
  }
  function fit(cv, h) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(h * d); cv.style.height = h + "px"; }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, h); return [g, r.width, h];
  }
  function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function clip(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; }
  function lines(g, s, w) {
    if (g.measureText(s).width <= w) return [s];
    const sp = s.includes(" ") ? " " : "", ws = sp ? s.split(" ") : [...s]; let a = ws[0], i = 1;
    while (i < ws.length && g.measureText(a + sp + ws[i]).width <= w) a += sp + ws[i++];
    return [clip(g, a, w), clip(g, ws.slice(i).join(sp), w)].filter(Boolean);
  }
  const col = n => C[n.replace(/-(\w)/g, (_, a) => a.toUpperCase())] || n;
  const K = { round, clip, lines, col };

  /* ---------- state ---------- */
  function begin(k) {
    cause = k; S = CASE.start(k); open = 0; reached = 0; notes = []; last = {}; done = new Set(); picks = {};
    for (const st of STEPS) { picks[st.k] = {}; for (const p of st.picks || []) picks[st.k][p.id] = p.value !== undefined ? p.value : p.opts[0][0]; }
    preview(); render();
  }
  function preview() { const st = STEPS[open]; if (st && st.preview) st.preview(S, picks[st.k]); }
  function summary(st, pk) { return (st.picks || []).map(p => { const o = p.opts.find(o => o[0] === pk[p.id]); return o ? o[1] : ""; }).filter(Boolean).join(" · "); }
  function run(i) {
    const st = STEPS[i], pk = { ...picks[st.k] }, n = notes.length + 1;
    S.n = n;
    const r = st.run(S, pk) || {};
    last[st.k] = r;
    notes.push({ n, cls: r.cls || "info", step: st.short || st.title, what: r.what || summary(st, pk), head: r.head || "", text: r.note || "" });
    if (r.pass) {
      done.add(st.k);
      if (i === reached && i < STEPS.length - 1) { reached = i + 1; open = i + 1; preview(); }
      if (i === STEPS.length - 1) solved.add(cause);
    }
    animAt = performance.now(); render();
    if (r.pass && i === STEPS.length - 1) $("solved").scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (r.pass && i < STEPS.length - 1 && innerWidth > 900) { const el = document.querySelector(`.step[data-i="${open}"]`); if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  }

  /* ---------- page ---------- */
  function renderCases() {
    $("cases").innerHTML = CASE.cases.map(c => `<button type="button" class="case" data-k="${c.k}" aria-pressed="${c.k === cause}">${c.name}${solved.has(c.k) ? `<small>✓ ${c.found}</small>` : ""}</button>`).join("");
  }
  function renderSteps() {
    $("steps").innerHTML = STEPS.map((st, i) => {
      const r = last[st.k], state = i === open ? "open" : done.has(st.k) ? "done" : i > reached ? "locked" : "";
      const em = r && i !== open ? `<em class="${r.cls || ""}">${r.head}</em>` + (r.pass && i === open - 1 && r.text ? `<small>${r.text}</small>` : "")   // the step just passed keeps its explanation in view
        : i > reached ? `<em>${L("Opens once the step above passes", "上一步过关后打开")}</em>` : "";
      let body = "";
      if (i === open) {
        const fields = (st.picks || []).map(p => `<div class="field"><span class="lbl">${p.label}</span><div class="seg" role="radiogroup" aria-label="${esc(p.label)}">${p.opts.map(([v, t]) =>
          `<label><input type="radio" name="p-${st.k}-${p.id}" value="${esc(v)}"${picks[st.k][p.id] === v ? " checked" : ""}>${t}</label>`).join("")}</div>${p.hint ? `<div class="hint">${p.hint}</div>` : ""}</div>`).join("");
        const res = r ? `<p class="res"><b class="${r.cls || ""}">${r.head}</b>${r.text || ""}</p>` : "";
        body = `<div class="sb"><p class="why">${st.why}</p>${fields}<button type="button" class="act" data-run="${i}">${st.act}</button>${res}</div>`;
      }
      return `<li class="step ${state}" data-i="${i}"><button type="button" aria-expanded="${i === open}"${i > reached ? ' aria-disabled="true"' : ""}><i>${done.has(st.k) ? "✓" : i + 1}</i><span>${st.title}</span>${em}</button>${body}</li>`;
    }).join("");
  }
  function renderPanels() {
    $("panels").innerHTML = (CASE.panels || []).filter(p => p.show(S, open, reached)).map(p => `<section class="panel"><h3>${p.title(S)}</h3>${p.html(S)}</section>`).join("");
  }
  function renderNotes() {
    $("notes").innerHTML = notes.map(x => `<li class="${x.cls}"><i>${x.n}</i><span>${x.step}${x.what ? " · " + x.what : ""} → <b class="${x.cls}">${x.head}</b>${x.text ? " " + x.text : ""}</span></li>`).join("");
    const c = CASE.cases.find(c => c.k === cause);
    $("solved").className = solved.has(cause) ? "on" : "";
    $("solved").innerHTML = solved.has(cause) ? `<b>${L("Solved", "查清了")} · ${c.found}</b><p>${CASE.solved(S)}</p><p><b style="display:inline;font-size:inherit">${L("Takeaway", "要点")}</b> · ${TAKEAWAY}</p>` +
      (CASE.cases.some(x => !solved.has(x.k)) ? `<button type="button" id="nextcase">${L("Try another case with the same symptom", "换一个症状相同的案例")} →</button>` : "") : "";
  }
  function render() { renderCases(); renderSteps(); renderPanels(); renderNotes(); syncScrub(); draw(); }

  function syncScrub() {
    if (!EV.scrub) return;
    $("scrub").hidden = EV.scrub.on ? !EV.scrub.on(S) : false;
    const n = EV.scrub.n(S), cur = clamp(S.cursor || 0, 0, Math.max(0, n - 1)); S.cursor = cur;
    $("cursor").max = Math.max(0, n - 1); $("cursor").value = cur; $("curlabel").textContent = EV.scrub.label(S, cur);
  }
  function draw(now) {
    now = now || performance.now();
    const a = clamp((now - animAt) / 700, 0, 1), e = 1 - (1 - a) ** 3;
    $("evcap").textContent = EV.title(S); $("evnote").textContent = EV.note ? EV.note(S) : "";
    const [g, w, h] = fit($("ev"), typeof EV.height === "function" ? EV.height(innerWidth) : EV.height || 260);
    EV.draw(g, w, h, C, S, K, e);
    if (a < 1) requestAnimationFrame(draw);
  }

  /* ---------- wiring ---------- */
  $("lede").innerHTML = CASE.lede;
  $("symptom").innerHTML = CASE.symptom;
  $("where").innerHTML = `<li class="lbl">${L("THE WHOLE JOB", "整个任务")}</li>` + MAP.map(m => `<li${HERE.includes(m.id) ? ' class="here"' : ""}>${m.label}</li>`).join('<li class="arr" aria-hidden="true">→</li>');
  $("evlegend").innerHTML = (EV.legend || []).map(([c, t, k]) => `<span><i class="${k || ""}" style="background:var(--${c});color:var(--${c})"></i>${t}</span>`).join("");
  $("how").innerHTML = CASE.how.map(([b, t]) => `<li><b>${b}</b>${t}</li>`).join("");
  $("fine").innerHTML = CASE.fine;
  $("cases").onclick = e => { const b = e.target.closest(".case"); if (b) begin(b.dataset.k); };
  $("steps").onclick = e => {
    const go = e.target.closest("[data-run]"); if (go) { run(+go.dataset.run); return; }
    const h = e.target.closest(".step>button"); if (!h) return;
    const i = +h.parentNode.dataset.i; if (i > reached || i === open) return;
    open = i; preview(); render();
  };
  $("steps").onchange = e => {
    const m = /^p-(.+)-([^-]+)$/.exec(e.target.name || ""); if (!m) return;
    const st = STEPS.find(s => s.k === m[1]), p = st && (st.picks || []).find(p => p.id === m[2]); if (!p) return;
    picks[st.k][p.id] = p.opts.find(o => String(o[0]) === e.target.value)[0];
    if (st.preview) { st.preview(S, picks[st.k]); renderPanels(); draw(); }
  };
  $("solved").onclick = e => { if (e.target.id === "nextcase") { const c = CASE.cases.find(x => !solved.has(x.k)); if (c) { begin(c.k); $("symptom").scrollIntoView({ behavior: "smooth", block: "start" }); } } };
  if (EV.scrub) {
  
    $("cursor").oninput = () => { S.cursor = +$("cursor").value; $("curlabel").textContent = EV.scrub.label(S, S.cursor); renderPanels(); draw(); };
    $("play").onclick = () => {
      playing = !playing; $("play").textContent = playing ? "❚❚" : "▶";
      if (playing && S.cursor >= EV.scrub.n(S) - 1) S.cursor = 0;
      let t0 = performance.now();
      const tick = now => {
        if (!playing) return;
        if (now - t0 > (EV.scrub.ms || 120)) { t0 = now; S.cursor++; if (S.cursor >= EV.scrub.n(S) - 1) { S.cursor = EV.scrub.n(S) - 1; playing = false; $("play").textContent = "▶"; } syncScrub(); renderPanels(); draw(); }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
  }
  addEventListener("resize", () => draw());
  new MutationObserver(() => { colors(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { colors(); draw(); });
  colors();
  const q = new URLSearchParams(location.search).get("case");
  begin(CASE.cases.some(c => c.k === q) ? q : CASE.cases[0].k);
})();
/* ---------- /case runtime ---------- */

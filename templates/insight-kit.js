/* ---------- one question, one action: templates/insight-kit.js ----------
   Runs the page's INSIGHT (sources/<slug>/insight.js; sources/BRIEF-insight.md):
     question, setup:  L(en, zh): the one question, and one sentence of situation;
     choices, answer:  2–4 predictions, L(en, zh) each, and the index of the right one;
     reveal:           L(en, zh) or () => text: the result at the question's point, and why;
     x:                the one control: { label, steps: [values], value, fmt: v => text, log: bool };
     plot:             { fmt: v => text, unit: the size of one tick unit (GiB), min: where the axis starts (default 0),
                         lines: [{ label, color, dash, f: x => y }],
                         marks: [{ y, label, color }] horizontal limits, optional; smooth: sample between steps };
     read:             x => text: what the figure shows at the current value, with its numbers;
     act:              L(en, zh): one line saying what to drag and what to look for;
     fine:             L(en, zh): the simulated case's assumptions, folded.
   The figure stays hidden until the reader predicts, so the answer is never on screen before the guess. */
(function () {
  const $ = id => document.getElementById(id), I = INSIGHT, X = I.x, S = X.steps;
  let k = Math.max(0, S.indexOf(X.value)), picked = null;
  const cur = () => S[k];
  $("q").innerHTML = I.question; $("setup").innerHTML = I.setup; $("fine").innerHTML = I.fine || "";
  $("act").innerHTML = I.act; $("xlabel").textContent = X.label;
  $("choices").innerHTML = I.choices.map((c, i) => `<button type="button" class="choice" data-i="${i}">${c}</button>`).join("");
  $("legend").innerHTML = I.plot.lines.map(l => `<span style="color:var(--${l.color})"><i class="${l.dash ? "dash" : ""}" style="background:var(--${l.color})"></i><span style="color:var(--ink-2)">${l.label}</span></span>`).join("");
  Object.assign($("x"), { min: 0, max: S.length - 1, step: 1, value: k });

  function reveal() {
    document.querySelectorAll(".choice").forEach((b, i) => { b.disabled = true; if (i === I.answer) b.classList.add("right"); else if (i === picked) b.classList.add("wrong"); });
    $("verdict").innerHTML = `<b>${picked === I.answer ? L("Right.", "猜对了。") : L("Not quite.", "不对。")}</b> ` + (typeof I.reveal === "function" ? I.reveal() : I.reveal);
    $("hint").hidden = true; $("result").hidden = false; draw();
    const r = $("result").getBoundingClientRect();
    if (r.top > innerHeight * 0.7) $("result").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  $("choices").onclick = e => { const b = e.target.closest(".choice"); if (b && picked == null) { picked = +b.dataset.i; reveal(); } };
  $("x").oninput = () => { k = +$("x").value; draw(); };

  /* ---------- the figure: every line across the control's range, the current value marked ---------- */
  const fit = v => X.log ? Math.log(v) : v;
  function draw() {
    const x = cur(), svg = $("plot"), W = Math.max(280, Math.floor(svg.getBoundingClientRect().width || 600)), H = W < 460 ? 210 : 250;
    const L0 = 58, R0 = W - 14, T0 = 12, B0 = H - 26, x0 = fit(S[0]), x1 = fit(S[S.length - 1]);
    const xs = I.plot.smooth ? Array.from({ length: 121 }, (_, i) => X.log ? Math.exp(x0 + (x1 - x0) * i / 120) : x0 + (x1 - x0) * i / 120) : S;
    const ys = I.plot.lines.flatMap(l => xs.map(l.f)).concat((I.plot.marks || []).map(m => typeof m.y === "function" ? m.y(x) : m.y)).filter(isFinite);
    const u = I.plot.unit || 1, base = I.plot.min != null ? I.plot.min / u : Math.min(0, ...ys.map(v => v / u));   // ticks fall on round numbers of the unit shown
    const st = niceStep((Math.max(...ys) / u - base) / 4) || 1, lo = Math.floor(base / st) * st * u, top = lo + Math.ceil((Math.max(...ys) / u - lo / u) / st) * st * u || u;
    const PX = v => L0 + (R0 - L0) * (fit(v) - x0) / (x1 - x0 || 1), PY = v => B0 - (B0 - T0) * (v - lo) / (top - lo);
    let g = "";
    for (let i = 0, n = Math.round((top - lo) / u / st); i <= n; i++) { const v = +(lo + st * u * i).toPrecision(10); g += `<line class="grid" x1="${L0}" x2="${R0}" y1="${PY(v)}" y2="${PY(v)}"/><text class="axis" x="${L0 - 8}" y="${PY(v) + 4}" text-anchor="end">${I.plot.fmt(v)}</text>`; }
    const ticks = S.length <= 8 ? S : [S[0], S[Math.floor(S.length / 2)], S[S.length - 1]];
    ticks.forEach((v, i) => { g += `<text class="axis" x="${PX(v)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}">${X.fmt(v)}</text>`; });
    for (const m of I.plot.marks || []) { const y = PY(typeof m.y === "function" ? m.y(x) : m.y); g += `<line x1="${L0}" x2="${R0}" y1="${y}" y2="${y}" stroke="var(--${m.color || "red"})" stroke-dasharray="5 4" stroke-width="1.5"/><text class="mark" x="${R0}" y="${y + 15}" text-anchor="end">${m.label}</text>`; }   // under the line, where the curves have left it
    for (const l of I.plot.lines) g += `<polyline fill="none" stroke="var(--${l.color})" stroke-width="2.6" stroke-linejoin="round" ${l.dash ? 'stroke-dasharray="7 5"' : ""} points="${xs.map(v => PX(v).toFixed(1) + "," + PY(l.f(v)).toFixed(1)).join(" ")}"/>`;
    g += `<line x1="${PX(x)}" x2="${PX(x)}" y1="${T0}" y2="${B0}" stroke="var(--ink-2)" stroke-dasharray="3 3"/>`;
    for (const l of I.plot.lines) g += `<circle cx="${PX(x)}" cy="${PY(l.f(x))}" r="5.5" fill="var(--${l.color})" stroke="var(--paper)" stroke-width="1.5"/>`;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.innerHTML = g;
    $("xval").textContent = X.fmt(x);
    const r = I.read(x); $("read").innerHTML = r; svg.setAttribute("aria-label", r.replace(/<[^>]+>/g, ""));
  }
  addEventListener("resize", () => { if (picked != null) draw(); });
  if (/[?&]reveal=1/.test(location.search)) { picked = I.answer; reveal(); }   // for review: show the result without predicting
})();
/* ---------- /one question ---------- */

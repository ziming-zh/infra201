/* Optional PROFILE.extra(el, ctx): the page's own figure for what the kit can't draw. The kit calls it after each redraw with #extra (an empty div inside the view) and the current state; build a canvas or table in el once and redraw it. Use the theme colors from getComputedStyle, size the canvas with devicePixelRatio, and keep it to one figure. */
/* ---------- Profiler view · PROFILE contract (sources/<slug>/profile.js) ----------
   The source is DOM-free. All reader-facing text uses L(en, zh).
   lede, head, read, how:[[title, text]], fine, optional problem:{ask, answer}.
   controls:[{id,label,value:boolean,options:[offLabel,onLabel]}]. Order is false then true.
   questions:[{k,q,set,compare?,predict:{ask,options:[a,b,c],answer:zeroBasedIndex},
               says,check(model)->boolean}]. set overrides defaults, compare names the choice to isolate.
   model(p,compare) is deterministic (p.seed fixed). Return {guide,result,active:0|1,...}:
   - view:"lanes", unit, span, ticks. Fixed shared time range [0,span], ticks intervals.
     traces:[{label,end,total?,rows:[{label,boxes:[{t0,t1,name,why,color,dashed?,critical?,highlight?}]}]}].
     total (or model.total, or PROFILE.total) names the number at the right of each trace header; the default is "Step" / "整步".
     Compare false/true for the last changed control, holding others fixed. active marks the selected trace.
     Times use unit. color is a site palette name or "idle". critical underlines the dependency chain,
     highlight:[start,end] fills its exposed portion. Rows can represent any stream, rank or host.
     For a memory row, give the row a fixed capacity in bytes and each consecutive interval a
     bands:[{name,color,bytes}] array instead of color. The inspector lists the allocation sizes.
     Optional model.stops specifies the time boundaries for stepping through a dense trace.
   - view:"roofline", format (control id), x,y:[min,max] fixed positive log domains.
     panels:[{name,bandwidth (TB/s),peaks:[TFLOP/s,TFLOP/s],note,
              points:[{label,intensity (FLOP/B),rate (TFLOP/s),time (layer units)}, ...]}].
     One pair per workload in format order. active selects the format. Only one point travels at once.
   window.__seek(t) pauses at wall time t in seconds from the start of the sweep.
   scripts/profile_check.py exercises both the model and this renderer without a browser. */
(function () {
  const $ = id => document.getElementById(id), F = PROFILE, lanes = F.view === "lanes";
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const mono = "ui-monospace,Menlo,monospace", sans = "Inter,system-ui,sans-serif";
  const C = {}, defaults = {seed:11};
  for (const c of F.controls) defaults[c.id] = c.value;
  let p, m, stops, duration, t, paused, visible = false, frameID = 0, last = null;
  let hits = [], selected = -1, question = null, offsets = [];
  const beat = lanes ? .8 : .6;

  function colors() {
    const css = getComputedStyle(document.documentElement);
    for (const key of ["ink","ink-2","ink-3","paper","line","line-2","fill"]) C[key] = css.getPropertyValue("--" + key).trim();
    for (const key of ["blue","orange","green","amber","red"]) {
      C[key] = css.getPropertyValue("--" + key).trim();
      for (const suffix of ["-soft","-ink"]) C[key + suffix] = css.getPropertyValue("--" + key + suffix).trim();
    }
  }
  function fit(cv, h) {
    const w = cv.getBoundingClientRect().width, d = devicePixelRatio || 1;
    cv.style.height = h + "px";  // never measure height from the canvas itself
    if (cv.width !== Math.round(w*d) || cv.height !== Math.round(h*d)) {
      cv.width = Math.round(w*d); cv.height = Math.round(h*d);
    }
    const g = cv.getContext("2d");
    g.setTransform(d,0,0,d,0,0); g.clearRect(0,0,w,h);
    return [g,w,h];
  }
  function line(g, x, y, u, v, color, width = 1, dash = []) {
    g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
    g.beginPath(); g.moveTo(x,y); g.lineTo(u,v); g.stroke(); g.setLineDash([]);
  }
  function text(g, s, x, y, align = "left", color = C["ink-2"], font = "500 11px " + mono) {
    g.textAlign = align; g.font = font; g.fillStyle = color; g.fillText(s,x,y);
  }
  const time = n => +n.toFixed(2) + " " + F.unit;
  function playhead() {
    const pos = t / beat, i = Math.min(stops.length-2, Math.floor(pos));
    return stops[i] + (stops[i+1]-stops[i]) * (pos-i);
  }

  /* Lane geometry is shared by hit testing, the keyboard inspector and drawing. */
  const rowHeight = row => row.capacity ? 98 : 42;
  function drawLanes() {
    const height = 34 + m.traces.reduce((h,a) => h + 44 + a.rows.reduce((s,r) => s + rowHeight(r),0),0);
    const [g,w,h] = fit($("trace"), height), small = w < 520;
    const left = small ? 62 : 100, right = w - 19, x = v => left + (right-left)*v/F.span;
    const cursor = x(playhead()), font = "600 " + (small ? 11 : 13) + "px " + sans;
    hits = [];
    text(g, F.unit, 3, 16);
    for (let i=0; i<=F.ticks; i++) {
      const v = F.span*i/F.ticks;
      line(g,x(v),24,x(v),h-8,C.line);
      text(g,fmtN(v),x(v),16,"center");
    }
    // Draw behind the trace headers so the cursor never obscures their text.
    line(g,cursor,26,cursor,h-6,C.ink,1.4);
    let top = 32;
    m.traces.forEach((a,j) => {
      const on = j === m.active, y0 = top+31;
      let y = y0;
      g.fillStyle = C.paper; g.fillRect(0,top,w,24);
      text(g,(on ? "●  " : "○  ") + a.label,3,top+16,"left",on ? C["blue-ink"] : C.ink,"700 14px " + sans);
      text(g,(a.total || m.total || F.total || L("Step","整步")) + " " + time(a.end),w-3,top+16,"right",C.ink,"700 13px " + mono);   // a trace or the model may name its total (TTFT, both done...)
      for (const row of a.rows) {
        const bh = rowHeight(row)-12;
        text(g,row.label,left-8,y+19,"right",C["ink-2"],font);
        if (row.capacity) text(g,fmtB(row.capacity),left-8,y+36,"right");
        for (const b of row.boxes) {
          const u = x(b.t0), v = x(b.t1), width = v-u, idle = b.color === "idle";
          if (selected === hits.length) {
            g.strokeStyle = C.ink; g.lineWidth = 2; g.strokeRect(u-2,y-2,width+4,bh+4);
          }
          hits.push({u,v,y,bh});
          if (row.capacity) {
            let bottom = y+bh;
            for (const band of b.bands) {
              const size = band.bytes/row.capacity*bh;
              bottom -= size;
              g.fillStyle = C[band.color]; g.fillRect(u,bottom,width,size);
            }
            continue;
          }
          const ink = idle ? C["ink-2"] : C[b.color+"-ink"];
          g.fillStyle = idle ? C.fill : C[b.color+"-soft"]; g.fillRect(u,y,width,30);
          if (b.highlight) {
            const [s,e] = b.highlight;
            g.fillStyle = C[b.color]; g.fillRect(x(s),y,x(e)-x(s),30);
          }
          if (!idle) {
            g.strokeStyle = ink; g.lineWidth = 1.5; g.setLineDash(b.dashed ? [5,3] : []);
            g.strokeRect(u+.75,y+.75,Math.max(0,width-1.5),28.5); g.setLineDash([]);
          }
          if (b.critical) line(g,u,y+34,v,y+34,ink,3);
          const d = time(b.t1-b.t0);
          g.font = font;
          const s = [b.name+" · "+d,d,fmtN(b.t1-b.t0)].find(label => g.measureText(label).width <= width-6);
          if (s) {
            const mid = (u+v)/2, size = g.measureText(s).width;
            if (b.highlight) { g.fillStyle = C.paper; g.fillRect(mid-size/2-2,y+5,size+4,20); }
            text(g,s,mid,y+19,"center",ink,font);
          }
        }
        y += rowHeight(row);
      }
      line(g,cursor,y0,cursor,y-8,C.ink,1.4);
      line(g,x(a.end),y0-5,x(a.end),y-4,C.ink,1.7);
      top = y+13;
    });
    // One cursor spans both traces, with a triangular handle above the first row.
    g.fillStyle = C.ink; g.beginPath(); g.moveTo(cursor-5,22); g.lineTo(cursor+5,22); g.lineTo(cursor,30); g.fill();
  }
  function inspect(i) {
    selected = i; $("box").selectedIndex = i+1;
    const b = m.traces.flatMap(a => a.rows.flatMap(r => r.boxes))[i];
    $("why").textContent = b ? [b.why,...(b.bands || []).map(s => s.name+" "+fmtB(s.bytes))].join(" · ") : "";
    if (i >= 0) paused = true;
    render();
  }
  function laneLayout() {
    const opts = [], times = new Set([0]);
    for (const a of m.traces) {
      times.add(a.end);
      for (const r of a.rows) for (const b of r.boxes) {
        times.add(b.t0); times.add(b.t1);
        opts.push(`<option>${a.label} · ${b.name} · ${time(b.t1-b.t0)}</option>`);
      }
    }
    stops = m.stops || [...times].sort((a,b) => a-b);
    $("plots").innerHTML = '<canvas id="trace"></canvas>';
    $("trace").setAttribute("aria-label",m.result);
    $("trace").onclick = e => {
      const r = $("trace").getBoundingClientRect(), x = e.clientX-r.left, y = e.clientY-r.top;
      inspect(hits.findIndex(b => x>=b.u && x<=b.v && y>=b.y && y<=b.y+b.bh));
    };
    $("inspect").hidden = false;
    $("box").innerHTML = "<option>" + L("Inspect a box","查看方块") + "</option>" + opts.join("");
    $("box").onchange = () => inspect($("box").selectedIndex-1);
    $("why").textContent = ""; selected = -1;
  }

  /* Both formats share the bandwidth line up to the lower ridge. Only the
     selected format determines the shading. Log interpolation is linear on screen. */
  const symbols = ["●","◆"], inks = ["blue-ink","orange-ink"];
  function roofLayout() {
    stops = [0]; offsets = [];
    $("legend").innerHTML = [["red",L("Memory-bound","受显存带宽限制")],["amber",L("Near the ridge","接近拐点")],["green",L("Compute-bound","受算力限制")]]
      .map(([c,s]) => `<span><i style="background:var(--${c}-soft);border:1px solid var(--${c})"></i>${s}</span>`).join("");
    $("plots").innerHTML = m.panels.map((d,j) => {
      offsets.push(stops.length-1);
      const rows = d.points.map((pt,i) => {
        if (i%2) stops.push(stops.length);
        return `<tr class="${i%2 === m.active ? "active" : ""}"><th style="color:var(--${inks[i%2]})">${symbols[i%2]} ${pt.label}</th><td>${Math.round(pt.intensity)}</td><td>${Math.round(pt.rate)}</td><td>${pt.time}</td></tr>`;
      }).join("");
      const ridge = Math.round(d.peaks[m.active]/d.bandwidth);
      return `<div class="plot"><h3>${d.name}</h3><div class="note">${d.bandwidth} TB/s · ${d.points[m.active].label} ${L("ridge","拐点")} ≈ ${ridge} FLOP/B</div>
        <canvas id="roof-${j}"></canvas>
        <table><thead><tr><th>${L("Format","精度")}</th><th>FLOP/B</th><th>TFLOP/s</th><th>${L("Units","时间单位")}</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="note">${d.note}</div></div>`;
    }).join("");
    m.panels.forEach((d,i) => $("roof-"+i).setAttribute("aria-label", d.name + " · " + m.result));
  }
  function drawRoof(d,j) {
    const [g,w,h] = fit($("roof-"+j), 274), left = 40, right = w-18, top = 27, bottom = h-45;
    const log = (v,[a,b]) => Math.log(v/a)/Math.log(b/a);
    const x = v => left + log(v,F.x)*(right-left), y = v => bottom - log(v,F.y)*(bottom-top);
    const ridge = d.peaks[m.active]/d.bandwidth;
    const cuts = [left,clamp(x(.8*ridge),left,right),clamp(x(1.25*ridge),left,right),right];
    ["red","amber","green"].forEach((c,i) => {
      g.fillStyle = C[c+"-soft"]; g.fillRect(cuts[i],top,cuts[i+1]-cuts[i],bottom-top);
      g.fillStyle = C[c]; g.fillRect(cuts[i],top,cuts[i+1]-cuts[i],3);
    });
    text(g,L("Achieved TFLOP/s","实际吞吐量 TFLOP/s"),left,16);
    text(g,L("Arithmetic intensity · FLOP/B","算术强度 · FLOP/B"),(left+right)/2,h-6,"center");
    for (let v=F.x[0]; v<=F.x[1]; v*=2) {
      line(g,x(v),top+3,x(v),bottom,C["line-2"]);
      text(g,String(v),x(v),bottom+16,"center");
    }
    for (let v=F.y[0]; v<=F.y[1]; v*=2) {
      line(g,left,y(v),right,y(v),C["line-2"]);
      text(g,String(v),left-6,y(v)+4,"right");
    }
    const high = Math.max(...d.peaks), knee = high/d.bandwidth;
    line(g,left,y(F.x[0]*d.bandwidth),x(knee),y(high),C.ink,2);
    d.peaks.forEach((peak,i) => {
      const k = x(peak/d.bandwidth), c = C[inks[i]];
      line(g,k,y(peak),right,y(peak),c,2.2,i ? [6,3] : []);
      text(g,d.points[i].label+" "+peak,right-3,y(peak)-6,"right",c,"650 11px "+mono);
      g.fillStyle = c; g.fillRect(k-2.5,y(peak)-2.5,5,5);
    });
    for (let i=0; i<d.points.length; i+=2) {
      const pair = d.points.slice(i,i+2), a = pair[1-m.active], b = pair[m.active];
      const f = clamp(t/beat-offsets[j]-i/2,0,1), u = f*f*(3-2*f);
      const xx = x(a.intensity)*(1-u)+x(b.intensity)*u, yy = y(a.rate)*(1-u)+y(b.rate)*u;
      line(g,x(a.intensity),y(a.rate),x(b.intensity),y(b.rate),C["ink-2"],1,[2,2]);
      pair.forEach((pt,k) => {
        const px = x(pt.intensity), py = y(pt.rate);
        g.strokeStyle = C[inks[k]]; g.lineWidth = 2; g.beginPath();
        if (k) { g.moveTo(px,py-5); g.lineTo(px+5,py); g.lineTo(px,py+5); g.lineTo(px-5,py); }
        else g.arc(px,py,4,0,2*Math.PI);
        g.closePath(); g.stroke();
      });
      g.fillStyle = C.ink; g.beginPath(); g.arc(xx,yy,3,0,2*Math.PI); g.fill();
      g.strokeStyle = C.ink; g.lineWidth = 1.6; g.beginPath(); g.arc(xx,yy,7,0,2*Math.PI); g.stroke();
    }
  }

  /* A single wall clock. No callbacks while paused, hidden, off screen or done. */
  let observer, canvases = [], inView = new Set();
  function schedule() {
    const i = lanes ? 0 : offsets.reduce((k,start,j) => start <= t/beat ? j : k,0);
    visible = inView.has(canvases[i]);
    if (paused || !visible || document.hidden || $("profile").hidden || t >= duration) {
      if (frameID) cancelAnimationFrame(frameID);
      frameID = 0; last = null;
    } else if (!frameID) frameID = requestAnimationFrame(frame);
  }
  function render() {
    if (!m || $("profile").hidden) return;
    if (lanes) drawLanes(); else m.panels.forEach(drawRoof);
    if (F.extra) F.extra($("extra"), { p, m, t, duration, C });   // a page's own figure, redrawn with the profile
    const done = t >= duration;
    $("clock").textContent = (lanes ? time(playhead()) : L("Format change","切换精度")) +
      (done ? L(" · complete"," · 已结束") : paused ? L(" · paused"," · 已暂停") : "");
    $("pause").textContent = paused && !done ? L("▶ Play","▶ 继续") : L("Ⅱ Pause","Ⅱ 暂停");
    $("pause").disabled = $("skip").disabled = done;
    schedule();
  }
  function frame(now) {
    frameID = 0;
    if (last !== null) t = Math.min(duration,t+(now-last)/1000);
    last = now; render();
  }
  function seek(seconds, hold = true) {
    t = clamp(seconds,0,duration); last = null; paused = hold; render();
  }
  function replay() { seek(motion.matches ? duration : 0, motion.matches); }
  function pause() { if (m && t < duration) seek(t,!paused); }
  window.__seek = seek;
  $("pause").onclick = pause;
  $("step").onclick = () => seek(t >= duration ? beat : (Math.floor(t/beat+1e-8)+1)*beat);
  $("restart").onclick = replay;
  $("skip").onclick = () => seek(duration);
  document.addEventListener("keydown",e => {
    if (e.code !== "Space" || e.repeat || $("profile").hidden || e.target.closest("input,select,textarea,button,summary,a")) return;
    e.preventDefault(); pause();
  });
  document.addEventListener("visibilitychange",() => { if (m) schedule(); });
  motion.addEventListener("change",() => { if (m && motion.matches) seek(duration); });
  function refresh() { colors(); render(); }
  addEventListener("resize",refresh);
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change",refresh);

  function update(compare, animate) {
    m = F.model(p,compare);
    $("guide").textContent = m.guide;
    $("result").textContent = m.result;
    $("figure").setAttribute("aria-label",m.result);
    if (lanes) laneLayout(); else roofLayout();
    duration = (stops.length-1)*beat;
    if (observer) observer.disconnect();
    inView.clear();
    canvases = lanes ? [$("trace")] : m.panels.map((_,j) => $("roof-"+j));
    observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio >= .3) inView.add(e.target);
        else inView.delete(e.target);
      }
      schedule();
    },{threshold:.3});
    canvases.forEach(cv => observer.observe(cv));
    if (animate) replay(); else seek(duration);
  }

  /* A default example plays without interaction. Presets never render their answer
     until a prediction (or an explicit skip). Keep the explanation tied to that run. */
  $("lede").textContent = F.lede;
  $("where").innerHTML = MAP.map(n => `<span class="${HERE.includes(n.id) ? "here" : ""}">${n.label}</span>`).join("→");
  for (const key of ["head","read","fine"]) $(key).textContent = F[key];
  $("how").innerHTML = F.how.map(([a,b]) => `<li><b>${a}</b>${b}</li>`).join("");
  if (F.problem) {
    $("exercise").textContent = F.problem.ask;
    $("solution").textContent = F.problem.answer;
  }
  $("qs").innerHTML = F.questions.map((q,i) =>
    `<button type="button" class="q" data-i="${i}" aria-pressed="false"><small>${q.k}</small>${q.q}</button>`).join("");
  $("controls").innerHTML = F.controls.map(c =>
    `<div role="group" aria-labelledby="label-${c.id}"><span id="label-${c.id}">${c.label}</span><div class="seg">${c.options.map((label,i) =>
      `<label><input type="radio" name="${c.id}" value="${i}">${label}</label>`).join("")}</div></div>`).join("");
  function run(q) {
    p = Object.assign({},defaults,q && q.set);
    for (const c of F.controls) document.querySelector(`input[name="${c.id}"][value="${+p[c.id]}"]`).checked = true;
    $("profile").hidden = false; $("problem").hidden = !F.problem;
    update(q && q.compare || F.controls[0].id, true);
  }
  function mark(i) {
    document.querySelectorAll(".q").forEach(b => b.setAttribute("aria-pressed",+b.dataset.i === i));
  }
  function intro() {
    question = null; mark(-1);
    $("scenario").textContent = L("Pick a question to predict the outcome, or explore the example below.","选一道题先猜结果，也可以直接试试下方的例子。");
  }
  $("controls").onchange = e => {
    const id = e.target.name;
    if (question) intro();
    p[id] = !!+e.target.value;
    update(id,lanes || id === F.format);
  };
  function choose(i) {
    question = F.questions[i]; mark(i);
    $("profile").hidden = $("problem").hidden = true;
    if (m) schedule();
    const {q,predict} = question;
    $("scenario").innerHTML = `<b>${q}</b> ${predict.ask}<div class="pick">${predict.options.map((o,k) =>
      `<button type="button" data-k="${k}">${o}</button>`).join("")}<button class="skip" type="button" data-k="-1">${L("Skip and reveal","跳过，直接看")}</button></div>`;
  }
  $("qs").onclick = e => { const b = e.target.closest(".q"); if (b) choose(+b.dataset.i); };
  $("scenario").onclick = e => {
    const b = e.target.closest("button");
    if (!b || !question) return;
    const {q,predict,says} = question, k = +b.dataset.k;
    const said = k < 0 ? "" : L("You chose ","你选了") + predict.options[k];
    const answer = k === predict.answer ? L("You got it. ","猜对了。") : L("The answer is ","答案是") + predict.options[predict.answer] + L(". ","。");
    $("scenario").innerHTML = `<b>${q}</b><span class="said">${said}</span><details><summary>${L("Show the answer","看答案")}</summary><p>${answer}${says}</p></details>`;
    run(question);
  };
  colors();
  const rq = new URLSearchParams(location.search).get("q");
  if (rq !== null && F.questions[+rq]) choose(+rq);
  else { intro(); run(null); }
})();

/* Optional BENCH.extra(el, ctx): the page's own figure for what the kit can't draw. The kit calls it after each redraw with #extra (an empty div inside the view) and the current state; build a canvas or table in el once and redraw it. Use the theme colors from getComputedStyle, size the canvas with devicePixelRatio, and keep it to one figure. */
/* BENCH contract (pure data and functions, localized with L in the episode).
   kinds[id] = {label,color} uses a theme color. formats[id] = {label,pattern}
   uses solid, hatch or dots. parts in reading order have id, label, kind, shape,
   why and choices (format ids). One choice means fixed. An operation can omit
   id and provide note instead. Optional fold = {first,last,label} brackets a run.
   groups = [[label,partIds]]. recipes = [{label,set}] patch a partId -> formatId
   state. Recipe 0 is complete. devices = [{label,...}]. A preset has k, q, ask,
   choices, answer index, recipe and device indices, optional open part id, says,
   check(model) and explain(model). Presets start from recipe 0.
   model(state, deviceIndex) returns
     sizes by part, summary, optional details by part, stores [{id,values:[amount per point]}] drawn below
     the main parts, optional lanes by part {title,note,rows:[[label,value]],
     reference,result}, and two rows, each with point {label,detail}, reads by
     kind, total, duration, fits, view {headline,breakdown:[[kind,text]],estimate,
     formula,fit,result}. limits fixes part, store, total and duration scales.
   bytes(amount), time(seconds) and laneValue(value) format quantities. Text fields match the
   shell ids plus hint, common, mode, cost, duration, hypothetical, worked [question,solution],
   how [[heading,body]], fine [paragraphs], links [[label,href]]. No HTML needed. */
(function (B) {
  const $ = id => document.getElementById(id);
  const el = (tag, parent, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  function button(parent, text, click, cls) {
    const b = el("button", parent, cls, text);
    b.type = "button";
    b.onclick = click;
    return b;
  }
  const press = (b, on) => b.setAttribute("aria-pressed", String(on));
  const label = (e, text) => e.setAttribute("aria-label", text);
  const percent = f => 100 * f + "%";
  const part = id => B.parts.find(p => p.id === id);
  const byId = {}, shapes = {}, tags = {}, inventories = {}, strips = {};
  let state = { ...B.recipes[0].set }, device = 0, view, active = null;
  let trigger = null, question = null;

  // SVG stays sharp at any pixel ratio. Theme variables update even while idle.
  function colors(e, kind) {
    const c = B.kinds[kind].color;
    e.style.setProperty("--tone", "var(--" + c + ")");
    e.style.setProperty("--tone-ink", "var(--" + c + "-ink)");
  }
  function svg(tag, parent, attrs) {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  function patterns() {
    for (const [kind, k] of Object.entries(B.kinds)) {
      const s = el("span", $("key"));
      colors(el("i", s, "swatch"), kind);
      el("span", s, "", k.label);
      for (const type of ["hatch", "dots"]) {
        const pat = svg("pattern", $("patterns"), { id: kind + "-" + type, patternUnits: "userSpaceOnUse", width: 6, height: 6 });
        svg("rect", pat, { width: 6, height: 6, fill: "var(--" + k.color + "-soft)" });
        if (type === "dots") svg("circle", pat, { cx: 3, cy: 3, r: 1.5, fill: "var(--" + k.color + ")" });
        else svg("path", pat, { d: "M-1 1L1 -1 M0 6L6 0 M5 7L7 5", stroke: "var(--" + k.color + ")", "stroke-width": 2 });
      }
    }
    for (const f of Object.values(B.formats)) {
      const s = el("span", $("key"));
      el("i", s, "swatch " + f.pattern);
      el("span", s, "", f.label);
    }
  }

  function detail(p) {
    return view.details && view.details[p.id] || B.bytes(view.sizes[p.id]);
  }
  function hint(p) {
    $("note").textContent = p ? p.label + (p.id ? " · " + detail(p) : "") + "　" + p.why : B.hint;
  }
  function explain(b, p) {
    b.onmouseenter = b.onfocus = () => hint(p);
    b.onmouseleave = b.onblur = () => hint(active && active.ids.length === 1 ? part(active.ids[0]) : null);
    b.title = p.why;
  }
  function wire(b, p) {
    byId[p.id] = b;
    colors(b, p.kind);
    explain(b, p);
    b.setAttribute("aria-controls", "editor");
    b.onclick = () => select(b, p.label, [p.id]);
  }
  function map() {
    const main = B.parts.filter(p => !view.stores.some(s => s.id === p.id));
    const grid = $("map");
    grid.style.setProperty("--count", main.length);
    if (B.fold) {
      const fold = el("div", grid, "fold", B.fold.label);
      fold.style.setProperty("--start", main.findIndex(p => p.id === B.fold.first) + 1);
      fold.style.setProperty("--end", main.findIndex(p => p.id === B.fold.last) + 2);
    }
    for (const p of main) {
      if (!p.id) {
        const op = el("div", grid, "part op");
        op.tabIndex = 0;
        explain(op, p);
        el("b", op, "", p.label);
        el("span", op, "dim", p.note);
        label(op, p.label + " " + p.why);
        continue;
      }
      const b = button(grid, "", null, "part");
      wire(b, p);
      el("b", b, "", p.label);
      el("span", b, "dim", p.shape);
      const chart = svg("svg", b, { "aria-hidden": "true" });
      shapes[p.id] = svg("rect", chart, { width: "100%" });
      tags[p.id] = el("span", b, "tag");
    }
    // The magnified parts above and the two stores below share a common
    // reference here. The small segments duplicate the keyboard targets above.
    const common = el("div", $("stores"), "store common");
    el("span", common, "", B.common);
    for (const m of view.rows) {
      const col = el("span", common);
      el("span", col, "", m.point.label + " · " + m.point.detail);
      const rail = el("span", col, "rail");
      rail.setAttribute("aria-hidden", "true");
      for (const p of main.filter(p => p.id)) {
        const segment = el("i", rail);
        colors(segment, p.kind);
        segment.onclick = () => byId[p.id].click();
        segment.onmouseenter = () => hint(p);
        segment.onmouseleave = () => hint(null);
        if (!strips[p.id]) strips[p.id] = [];
        strips[p.id].push(segment);
      }
    }
    for (const s of view.stores) {
      const p = part(s.id), b = button($("stores"), "", null, "store");
      wire(b, p);
      const head = el("span", b);
      el("b", head, "", p.label + " · ");
      tags[p.id] = el("span", head, "tag");
      el("small", head, "", p.shape);
      inventories[p.id] = view.rows.map(() => {
        const col = el("span", b), number = el("b", col);
        return { number, fill: el("i", el("span", col, "rail")) };
      });
    }
  }
  function draw() {
    $("summary").textContent = view.summary;
    for (const [id, b] of Object.entries(byId)) {
      const p = part(id), f = B.formats[state[id]], fixed = p.choices.length === 1;
      const t = tags[id];
      t.textContent = "";
      el("i", t, "swatch " + f.pattern);
      el("span", t, "", f.label + (fixed ? " · " + L("fixed", "固定") : ""));
      const r = shapes[id];
      if (r) {
        const ratio = view.sizes[id] / B.limits.part;
        r.setAttribute("height", percent(ratio));
        r.setAttribute("y", percent(1 - ratio));
        r.setAttribute("fill", f.pattern === "solid" ? "var(--tone)" : "url(#" + p.kind + "-" + f.pattern + ")");
        for (const s of strips[id]) {
          s.title = [p.label, f.label, B.bytes(view.sizes[id])].join(" · ");
          s.className = f.pattern;
          s.style.width = percent(view.sizes[id] / B.limits.store);
        }
      }
      const store = view.stores.find(s => s.id === id);
      if (store) store.values.forEach((v, i) => {
        const item = inventories[id][i];
        item.number.textContent = B.bytes(v);
        item.fill.style.width = percent(v / B.limits.store);
        item.fill.className = f.pattern;
      });
      const size = store ? store.values.map((v, i) => view.rows[i].point.label + " " + B.bytes(v)).join(" / ") : detail(p);
      label(b, [p.label, p.shape, t.textContent, size, p.why].join(" · "));
    }
  }

  // Focus the choices. Escape returns to the originating part or group.
  function select(b, name, ids) {
    if (trigger === b) return closeEditor();
    trigger = b;
    active = { name, ids };
    edit();
    $("formats").firstElementChild.focus({ preventScroll: true });
    $("editor").scrollIntoView({ block: "nearest" });
  }
  function closeEditor(back = true) {
    const b = trigger;
    trigger = active = null;
    edit();
    if (back && b) b.focus();
  }
  function edit() {
    $("diagram").classList.toggle("picking", !!active);
    for (const [id, b] of Object.entries(byId)) b.setAttribute("aria-expanded", String(!!active && active.ids.includes(id)));
    groups.forEach(b => b.setAttribute("aria-expanded", String(b === trigger)));
    $("editor").hidden = !active;
    const p = active && part(active.ids[0]);
    hint(active && active.ids.length === 1 ? p : null);
    if (!active) return;
    const ids = active.ids, single = ids.length === 1;
    $("selection").textContent = active.name + " · " + (single ? detail(p) : B.bytes(ids.reduce((a, id) => a + view.sizes[id], 0)));
    $("formats").textContent = "";
    if (p.choices.length > 1) {
      for (const f of p.choices.filter(x => ids.every(id => part(id).choices.includes(x)))) {
        const b = button($("formats"), B.formats[f].label, () => {
          const set = Object.fromEntries(ids.map(id => [id, f]));
          apply(set, device, true);
          $("formats").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
        });
        press(b, ids.every(id => state[id] === f));
      }
    }
    button($("formats"), L("Done", "完成"), () => closeEditor()).id = "close";
    lane(single && view.lanes && view.lanes[p.id]);
  }
  function lane(l) {
    const box = $("lane");
    box.hidden = !l;
    if (!l) return;
    box.textContent = "";
    el("b", box, "", l.title);
    el("p", box, "muted", l.note);
    const max = Math.max(l.reference, ...l.rows.map(r => r[1]));
    for (const [title, n] of l.rows) {
      el("span", box, "cap", title + " · " + B.laneValue(n));
      const rail = el("div", box, "rail");
      el("i", rail).style.width = percent(n / max);
      el("span", rail, "tick").style.left = percent(l.reference / max);
    }
    el("p", box, "", l.result);
  }

  // Only the budget changes over time. One 600 ms ease-out, with no idle loop.
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const tracks = [];
  let frameId = 0, moving = [];
  function visible(e) {
    const r = e.getBoundingClientRect();
    return !document.hidden && r.bottom > 0 && r.top < innerHeight && r.width > 0;
  }
  function frame(t) {
    const eased = 1 - Math.pow(1 - clamp(t / .6, 0, 1), 3);
    for (const a of moving) {
      if (!a.done && (reduced.matches || !visible(a.rail))) a.done = true;
      a.fill.style.width = percent(a.from + (a.to - a.from) * (a.done ? 1 : eased));
    }
  }
  window.__seek = t => { cancelAnimationFrame(frameId); frame(t); };
  function finish() { window.__seek(.6); }
  document.addEventListener("visibilitychange", finish);
  reduced.addEventListener("change", finish);
  function animate() {
    cancelAnimationFrame(frameId);
    moving = [];
    for (const { rail, fill, to } of tracks) {
      const from = parseFloat(fill.style.width) / 100;
      if (Number.isFinite(from) && from !== to && !reduced.matches && visible(rail)) moving.push({ rail, fill, from, to });
      else fill.style.width = percent(to);
    }
    if (!moving.length) return;
    const start = performance.now();
    function tick(now) {
      const t = (now - start) / 1000;
      frame(t);
      if (t < .6 && moving.some(a => !a.done)) frameId = requestAnimationFrame(tick);
    }
    frameId = requestAnimationFrame(tick);
  }
  function track(rail, kind) {
    const fill = el("i", rail);
    if (kind) colors(fill, kind);
    const item = { rail, fill, to: 0 };
    tracks.push(item);
    return item;
  }
  function scale(parent, max) {
    const line = el("div", parent, "scale");
    el("span", line, "", "0");
    el("span", line, "", max);
  }
  function panel(m) {
    const box = el("section", $("results"), "point");
    el("h3", box, "", m.point.label);
    el("div", box, "muted", m.point.detail);
    const row = el("div", box, "readout");
    el("span", row, "", B.cost);
    const total = el("b", row), rail = el("div", box, "rail");
    const bars = m.view.breakdown.map(([k]) => track(rail, k));
    scale(box, B.bytes(B.limits.total));
    const key = el("div", box, "key");
    const amounts = m.view.breakdown.map(([k]) => {
      const s = el("span", key, "item");
      colors(s, k);
      el("i", s, "swatch");
      el("span", s, "", B.kinds[k].label);
      return el("b", s);
    });
    const line = el("div", box, "readout"), title = el("span", line), time = el("b", line);
    const duration = track(el("div", box, "rail"));
    scale(box, B.time(B.limits.duration));
    const formula = el("div", box, "muted"), fit = el("div", box), result = el("p", box, "result");
    return data => {
      const v = data.view;
      total.textContent = v.headline;
      v.breakdown.forEach(([k, text], i) => {
        bars[i].to = data.reads[k] / B.limits.total;
        amounts[i].textContent = text;
      });
      duration.to = data.duration / B.limits.duration;
      title.textContent = data.fits ? B.duration : B.hypothetical;
      time.textContent = v.estimate;
      formula.textContent = v.formula;
      fit.className = data.fits ? "fit" : "fit loss";
      fit.textContent = v.fit;
      result.textContent = v.result;
      const breakdown = v.breakdown.map(([k, value]) => B.kinds[k].label + " " + value);
      label(box, [data.point.label, data.point.detail, v.result, ...breakdown, title.textContent, v.estimate, v.fit].join(" · "));
    };
  }

  function render() {
    draw();
    edit();
    devices.forEach((b, i) => press(b, device === i));
    recipes.forEach((b, i) => press(b, Object.entries(B.recipes[i].set).every(([id, f]) => state[id] === f)));
    view.rows.forEach((row, i) => panels[i](row));
    animate();
    if (B.extra) B.extra($("extra"), { state, device, view });   // a page's own figure, redrawn with the bench
  }
  function reveal() {
    $("bench").classList.remove("blind");
    $("prediction").hidden = true;
  }
  function apply(set, nextDevice, keep) {
    // Editing directly also skips the prediction. Only a submitted prediction
    // loads its preset, so opening a question never changes the current recipe.
    reveal();
    $("feedback").textContent = "";
    cards.forEach(b => press(b, false));
    if (!keep) closeEditor(false);
    if (device === nextDevice && Object.keys(set).every(id => state[id] === set[id])) return;
    state = { ...state, ...set };
    device = nextDevice;
    view = B.model(state, device);
    render();
  }
  function predict(i, focus) {
    question = B.presets[i];
    closeEditor(false);
    cards.forEach((b, n) => press(b, n === i));
    $("feedback").textContent = "";
    $("prediction").hidden = false;
    $("bench").classList.add("blind");
    $("ask").textContent = question.ask;
    const list = $("answers");
    list.textContent = "";
    question.choices.forEach((choice, j) => button(list, choice, () => answer(j)));
    button(list, L("Skip", "跳过"), () => answer(-1)).id = "skip";
    if (focus) list.firstElementChild.focus();
  }
  function answer(choice) {
    const q = question;
    reveal();
    closeEditor(false);
    device = q.device;
    state = { ...B.recipes[0].set, ...B.recipes[q.recipe].set };
    view = B.model(state, device);
    const feedback = $("feedback");
    const prefix = choice === q.answer ? L("Yes. ", "猜对了。") : "";
    el("b", feedback, "", prefix + q.says + " ");
    el("span", feedback, "", q.explain(view));
    if (q.open) {
      active = { name: part(q.open).label, ids: [q.open] };
      trigger = byId[q.open];
    }
    render();
    feedback.focus({ preventScroll: true });
  }

  for (const id of ["lede", "mapTitle", "guide", "storeTitle", "budgetTitle", "budgetHint"]) $(id).textContent = B[id];
  $("problem").textContent = B.worked[0];
  $("solution").textContent = B.worked[1];
  for (const [title, text] of B.how) {
    const li = el("li", $("how"));
    el("b", li, "", title);
    el("span", li, "", text);
  }
  for (const text of B.fine) el("p", $("fine"), "", text);
  const links = el("div", $("fine"), "key");
  for (const [title, url] of B.links) el("a", links, "", title).href = url;
  const cards = B.presets.map((q, i) => {
    const b = button($("qs"), "", () => predict(i, true), "q");
    el("small", b, "", q.k);
    el("span", b, "", q.q);
    return b;
  });
  const recipes = B.recipes.map(r => button($("recipes"), r.label, () => apply(r.set, device, false)));
  const groups = B.groups.map(([name, ids]) => {
    const b = button($("groups"), name, () => select(b, name, ids));
    b.setAttribute("aria-controls", "editor");
    return b;
  });
  label($("device"), B.mode);
  const devices = B.devices.map((g, i) => button($("device"), g.label, () => apply({}, i, true)));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && active) closeEditor();
  });
  view = B.model(state, device);
  patterns();
  map();
  const panels = view.rows.map(panel);
  const q = new URLSearchParams(location.search).get("q");
  predict(q !== null && B.presets[+q] ? +q : 0, false);
  render();
})(BENCH);

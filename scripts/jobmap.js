/* The map of one job, drawn the same way in a chapter's overview (scripts/topic.py) and at the start
   and end of each episode (scripts/where.py). Uses the template's B, G, T, AR and ARC. */
// the job the chapter lives in, as a row of stages: mode "where" lights the question's stages and, at step 1,
// pushes the camera into them (the rest fade); mode "take" shows the whole row again with the takeaway under it
function jobMap(M, hi, mode, take, kicker) {
  const n = M.nodes.length, gap = 48, w = Math.min(176, (1110 - (n - 1) * gap) / n), h = 104;
  const y = mode === "take" ? 150 : 250, total = n * w + (n - 1) * gap, x0 = 600 - total / 2;
  const X = i => x0 + i * (w + gap), at = id => M.nodes.findIndex(d => d.id === id);
  const lit = new Set(hi);
  let row = "";
  M.nodes.forEach((d, i) => {
    const on = lit.has(d.id);
    const box = B(X(i), y, w, h, d.label, { k: on ? "solid-blue" : "card", size: 19, r: 14 });
    row += G(box, { s: 0, d: 0.1 + 0.07 * i, fx: "rise", ...(mode === "where" && !on ? { x: 1 } : {}) });
    // an arrow or a loop stays when the camera pushes in only if both of its stages are lit
    const both = i < n - 1 && on && lit.has(M.nodes[i + 1].id);
    if (i < n - 1) row += G(AR(X(i) + w + 6, y + h / 2, X(i + 1) - 6, y + h / 2, { col: both ? "blue" : "line2", sw: 2 }),
      { s: 0, d: 0.15 + 0.07 * i, ...(mode === "where" && !both ? { x: 1 } : {}) });
  });
  (M.back || []).forEach(([a, b, label]) => {
    const ax = X(at(a)) + w / 2, bx = X(at(b)) + w / 2, yb = y + h + 4;
    row += G(ARC([ax, yb, ax, yb + 74, bx, yb + 74, bx, yb], { col: "line2", sw: 2, dash: true }) +
      (label ? T((ax + bx) / 2, yb + 86, label, { size: 16, col: "ink3", a: "middle" }) : ""),
      { s: 0, d: 0.5, ...(mode === "where" && !(lit.has(a) && lit.has(b)) ? { x: 1 } : {}) });
  });
  let s = T(600, y - 46, M.caption, { f: "mono", size: 16, col: "blue-ink", a: "middle", ls: 1.6, s: 0, ...(mode === "where" ? { x: 1 } : {}) });
  if (mode === "where") {
    // the camera: scale the row about the stage's centre so the lit stages land in the middle
    const xs = hi.map(id => X(at(id)) + w / 2), tx = (Math.min(...xs) + Math.max(...xs)) / 2, ty = y + h / 2;
    const span = Math.max(...xs) - Math.min(...xs) + w, ms = Math.min(2.1, 1040 / span);
    const frame = '<rect x="0" y="0" width="1200" height="675" style="fill:none;stroke:none"/>';
    s += G(frame + row, { m: 1, mx: Math.round(-ms * (tx - 600)), my: Math.round(270 - 337.5 - ms * (ty - 337.5)), ms });
    return s;
  }
  s += row;
  s += T(150, 392, kicker, { f: "mono", size: 15, col: "blue-ink", ls: 1.6, s: 0, d: 0.5 });
  s += T(150, 440, take, { f: "disp", size: take.length > 2 ? 30 : 34, lh: 1.25, w: 600, col: "ink", s: 0, d: 0.65, fx: "rise" });
  return s;
}

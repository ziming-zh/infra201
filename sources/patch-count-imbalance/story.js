/* ---------- the story ---------- */
const ACTS = ["Patches and pairs", "Work per GPU", "The answer"];
const RAIL = ["Patches", "Work", "Answer"];
const PARTS = [], SCENES = [];
const scene = item => SCENES.push(item);
function chapter(n) { return ""; }

scene({
  id: "start", act: 0, title: "Can equal patch counts still leave one GPU waiting?",
  steps: [
    "If two GPUs get the same number of image patches, can one of them still end up waiting for the other?"
  ],
  svg() {
    const button = B(80, 440, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      '<path d="M104 457v24l20-12z" class="c-paper"/>';
    return T(80, 211, ["Can equal patch counts", "still leave one GPU waiting?"], { f: "disp", size: 60, w: 750, lh: 1.19, s: 0, d: 0.1, fx: "rise" }) +
      T(83, 363, "Infra 201 · model training", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 }) +
      G(button, { s: 0, d: 0.6, act: "play", c: "cta" });
  }
});

scene({
  id: "split", act: 0, title: "Both GPUs get the same number of patches",
  steps: [
    "A vision model cuts each image into patches, small squares that it reads as one token each. So that every patch fits on screen, shrink the batch to two GPUs, A and B, with 8 patches each.",
    "On GPU A, 7 of those patches come from one image, and the other image has only 1.",
    "GPU B holds 2 images of 4 patches each. The patch counts match, but does the way they're split change how much work each GPU has?"
  ],
  svg() {
    return drawSplit();
  }
});

scene({
  cont: true, id: "row", act: 0, title: "A query sees every key in its own image",
  steps: [
    "Start with the larger image on GPU A. In any one attention head, each patch brings both a query and a key.",
    "Follow the first query. It scores every key in its image, its own included, so that's 7 pairs.",
    "Each image runs its own dense attention, where every patch looks both ways but only within its image. So the key on the far side of the boundary never gets scored."
  ],
  svg() {
    return drawRow();
  }
});

scene({
  cont: true, id: "square", act: 0, title: "Each image contributes a square of pairs",
  steps: [
    "That row belongs to a single query, and every other query in the image gets a row of the same length.",
    "So the image makes a square, 7 rows by 7 columns, which is 49 query and key pairs.",
    "The tiny image adds 1 pair, its one patch scored against itself, so GPU A has 50 pairs in all."
  ],
  svg() {
    return drawSquare();
  }
});

scene({
  cont: true, id: "compare", act: 1, title: "Equal totals can hide different square sizes",
  steps: [
    "Now put GPU B beside it. Each of B's images has 4 queries and 4 keys.",
    "So each of its squares holds 16 pairs, and the two together give GPU B 32."
  ],
  svg() {
    return drawCompare();
  }
});

scene({
  cont: true, id: "gap", act: 1, title: "The larger image adds work in both directions",
  steps: [
    "Where does the gap come from? Compare the big square on A with one of B's. Each extra patch on A brings another query, and with it a whole new row.",
    "It brings another key as well, which every earlier query has to score, so a new column too. Together they outweigh what A saves on its tiny image.",
    "Across the whole batch, that leaves GPU A with 18 more pairs to score in every head."
  ],
  svg() {
    return drawGap();
  }
});

scene({
  cont: true, id: "sync", act: 1, title: "A GPU that finishes early can wait at a barrier",
  steps: [
    "The pair counts tell you how much attention work each GPU's inputs ask for. How long that work takes also depends on padding and on how well the kernel runs.",
    "So suppose A does take longer, and the GPUs have to synchronize at the end of the step. B finishes first and sits idle until A gets there."
  ],
  svg() {
    return drawSync();
  }
});

scene({
  id: "takeaways", act: 2, title: "Equal patch counts can hide unequal attention work",
  steps: [
    "So yes. Even with 8 patches each, one GPU can reach the barrier well before the other.",
    "When each image runs its own dense attention, its work grows with the square of its patch count. So add up those squares on each GPU to balance the batch, then check the estimate against measured times."
  ],
  svg() {
    return drawTakeaways();
  }
});

/* Image sizes are the only inputs.  One matrix cell is an ordered
   query/key pair, including the diagonal.  No pairs cross images. */
const lengths = [[7, 1], [4, 4]];
const sum = xs => xs.reduce((a, b) => a + b, 0);
const patches = lengths.map(sum);
const areas = lengths.map(row => row.map(n => n * n));
const pairs = areas.map(sum);
const gap = pairs[0] - pairs[1];
const extra = lengths[0][0] - lengths[1][0];
const cx = i => 330 + 540 * i, side = 38;
const origin = i => cx(i) - side * patches[i] / 2;
const tint = j => j ? "orange" : "blue";
const label = (x, y, str, o = {}) => T(x, y, str, { a: "middle", size: 23, w: 600, ...o });
const gpu = i => ["GPU A", "GPU B"][i];
const dual = f => lengths.map((ns, i) => f(i)).join("");

function strip(i, y, split = true) {
  let s = "";
  for (let k = 0; k < patches[i]; k++) {
    const color = split ? tint(+(k >= lengths[i][0])) : "tile";
    s += B(origin(i) + k * side + 2, y, side - 4, side - 4, String(k + 1),
      { k: color, r: 7, f: "mono", size: 18 });
  }
  return s;
}
function splitHeader(i) {
  return label(cx(i), 196, gpu(i), { f: "disp", size: 32, w: 750 }) +
    label(cx(i), 389, patches[i] + " patches", { size: 28 });
}
function brackets(i) {
  return lengths[i].map((n, j) => {
    const x = origin(i) + side * (j ? lengths[i][0] : 0);
    return P(`M${x+3} 264 v-10 h${side*n-6} v10`, { col: tint(j), sw: 2.5 }) +
      label(x + side * n / 2, 238, String(n), { col: tint(j) + "-ink" });
  }).join("");
}
function drawSplit() {
  return dual(i => {
    const step = i + 1;
    return G(splitHeader(i), { s: 0, fx: "rise" }) +
      G(strip(i, 280, false), { s: 0, x: step, fx: "grow-x", d: .25 }) +
      G(strip(i, 280) + brackets(i), { s: step, fx: "pop" });
  });
}

// Positions are shared by the query demonstration, both matrices and the difference.
function axis(i) {
  return label(cx(i), 66, gpu(i) + "   ·   " + patches[i] + " patches", { size: 25 }) + strip(i, 92);
}
function tile(i, r, c, j, o = {}) {
  const x = origin(i) + side * c, y = 139 + side * r;
  return G(`<rect class="c-${tint(j)}" x="${x+3}" y="${y+3}" width="${side-6}" height="${side-6}" rx="6" opacity="${r===c ? 1 : .69}"/>`, o);
}
function matrix(i, anim = () => ({})) {
  let cells = "", offset = 0;
  lengths[i].forEach((n, j) => {
    for (let row = 0; row < n; row++)
      for (let col = 0; col < n; col++)
        cells += tile(i, row + offset, col + offset, j, anim(row, col, j));
    offset += n;
  });
  return cells;
}
function total(i) {
  return label(cx(i), 505, areas[i].join(" + ") + " = " + pairs[i] + " pairs",
    { f: "disp", size: 29, w: 760 });
}
function drawRow() {
  const n = lengths[0][0], end = origin(0) + n * side;
  let s = G(strip(0, 280), { m: 0, my: -188, md: .5 }) +
    G(splitHeader(0) + brackets(0) + splitHeader(1) + strip(1, 280) + brackets(1), { x: 0, xd: .42 });
  s += label(cx(0), 66, gpu(0) + "   ·   " + patches[0] + " patches", { s: 0, d: 1.25, size: 25 });
  s += label(115, 116, "Keys", { s: 0, d: 1.25, col: "ink2" });
  s += B(62, 141, 104, 34, "Query " + 1, { k: "blue", size: 18, s: 0, d: 1.55 });
  s += G(B(665, 78, 395, 118, "Patch", { k: "panel", size: 25, sub: "Query   +   Key", ss: 23 }),
    { s: 0, d: 1.4, fx: "rise" });
  for (let c = 0; c < n; c++) s += tile(0, 0, c, 0, { s: 1, fx: "pop", d: .13 * c });
  s += label(862, 296, n + " pairs", { s: 1, d: 1, size: 43, w: 750, f: "disp", col: "blue-ink" });
  s += P(`M${end} 82 V212`, { s: 2, fx: "draw", sw: 3, col: "orange" });
  s += XX(end + side / 2, 158, 11, "orange", { s: 2, d: .4 });
  s += label(862, 392, "No cross-image pairs", { s: 2, col: "orange-ink", d: .45, fx: "rise" });
  return s;
}
function formula(i) {
  const n = lengths[i][0];
  return n + " × " + n + " = " + areas[i][0];
}
function drawSquare() {
  const n = lengths[0][0];
  return axis(0) + matrix(0, (r, c, j) => j ? { s: 2, fx: "pop" }
    : r ? { s: 0, fx: "pop", d: .38 + .15 * r + .03 * c } : {}) +
    label(116, 294, "Queries", { s: 0, d: .6, col: "ink2" }) +
    label(838, 230, formula(0), { s: 1, fx: "rise", size: 43, f: "disp", col: "blue-ink" }) +
    label(838, 329, "+ " + areas[0][1], { s: 2, fx: "rise", size: 43, f: "disp", col: "orange-ink" }) +
    G(total(0), { s: 2, fx: "rise", d: .7 });
}
function compareSide(i) { return axis(i) + matrix(i) + total(i); }
function drawCompare() {
  return compareSide(0) + G(axis(1), { s: 0, d: .38, fx: "rise" }) +
    matrix(1, (r, c, j) => ({ s: 0, d: .7 + Math.max(r, c) * .23 + j * .08, fx: "pop" })) +
    G(total(1), { s: 1, fx: "rise" });
}
function drawGap() {
  const n = lengths[1][0], z = lengths[0][0], x = origin(0), y = 139, w = side * n, d = side * extra;
  const band = (u,v,b,h,step) => P(`M${u} ${v}h${b}v${h}h-${b}Z`, { sw: 4, col: "ink", fx: "draw", s: step, x: 2, d: .42 });
  return dual(compareSide) + band(x,y+w,z*side,d,0) + band(x+w,y,w,d,1) +
    label(590, 359, "+ " + extra + " rows", { s: 0, x: 2, d: .9 }) +
    label(590, 229, "+ " + extra + " columns", { s: 1, x: 2, d: .9 }) +
    label(600, 304, "+" + gap, { s: 2, size: 55, f: "disp", col: "orange-ink", fx: "pop" }) +
    label(600, 345, "pairs per head", { s: 2, d: .2 });
}
function drawSync() {
  let s = dual(i => G(total(i), { m: 0, md: .45, my: -390 }) +
    label(cx(i), 71, gpu(i), { s: 0, d: 1.12 }));
  s += label(600, 218, "Padding  ·  Kernel efficiency", { s: 0, d: 1.4, col: "ink2", x: 1 });
  // Intentionally schematic, without a scale derived from the pair counts.
  s += label(600, 216, "Possible timing", { s: 1, col: "ink2" });
  s += dual(i => {
    const y = 268 + i * 100, end = i ? 715 : 990;
    return label(155, y+40, gpu(i), { s: 1 }) +
      B(237, y, end-237, 62, "Compute", { k: "blue", s: 1, fx: "grow-x", d: .27, tt: i ? .92 : 1.55 });
  });
  s += B(715, 368, 275, 62, "Waiting for A", { k: "orange", s: 1, fx: "grow-x", d: 1.16 });
  s += L(993, 250, 993, 461, { col: "ink", s: 1, sw: 3, fx: "draw", d: .28 });
  return s + label(993, 499, "Barrier", { s: 1, d: .68 });
}
function drawTakeaways() {
  return dual(i => G(compareSide(i), { s: 0, fx: "rise" })) +
    label(600, 262, "Σ nᵢ²", { s: 1, fx: "pop", f: "disp", size: 52, col: "blue-ink" }) +
    label(600, 314, "Estimate work", { s: 1, d: .25 }) +
    AR(600, 337, 600, 373, { s: 1, d: .4, col: "ink2" }) +
    label(600, 416, "Measure time", { s: 1, d: .85 });
}

(function checkNarration() {
  const [[a, b], [c, d]] = lengths;
  if (patches[0] !== patches[1] || c !== d || gap <= 0) throw Error('invalid example');
  // The highlighted rows and columns, less the lost cells on the smaller image.
  if (extra * (a+c) - (d*d - b*b) !== gap) throw Error('area mismatch');
  const expected = {
    split: [[patches[0]], [a,b], [lengths[1].length,c]],
    row: [[],[a]], square: [[],[a,a,areas[0][0]],[areas[0][1],pairs[0]]],
    compare: [[c,c],[areas[1][0],pairs[1]]], gap: [[],[],[gap]], takeaways: [[patches[0]]]
  };
  for (const sc of SCENES) sc.steps.forEach((line,k) => {
    const found = (line.match(/\d+/g) || []).map(Number);
    if (String(found) !== String((expected[sc.id] || [])[k] || [])) throw Error(sc.id+'-'+k+' narration mismatch');
  });
})();

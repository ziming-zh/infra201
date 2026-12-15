/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The tile loop", "When it doesn't help", "The answer"];
const RAIL = ["Loop", "Limits", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. The running example: one thread block walks
   along K, loading 8 tiles. A load takes L = 4 units of time, a compute C = 3. */
const L0 = 4, C0 = 3, N0 = 8;
/* A small schedule simulator. Each block loads tile k, then computes it on the SM's math units,
   which serve one compute at a time. With one buffer, the next load starts when the compute ends;
   with two, it starts when the compute starts. Loads in flight do not slow each other. */
function sim({ L = L0, C = C0, n = N0, blocks = 1, bufs = 1 } = {}) {
  const loads = [], comps = [];
  const st = [];
  for (let b = 0; b < blocks; b++) { st.push({ k: 0, ready: L, last: 0 }); loads.push({ b, k: 0, s: 0, e: L }); }
  let free = 0, left = blocks * n;
  while (left > 0) {
    let pick = -1, at = Infinity;
    st.forEach((q, b) => { if (q.k < n) { const r = Math.max(q.ready, q.last); if (r < at) { at = r; pick = b; } } });
    const q = st[pick], s = Math.max(at, free), e = s + C;
    comps.push({ b: pick, k: q.k, s, e });
    free = e; q.last = e;
    if (q.k + 1 < n) { const ls = bufs === 2 ? s : e; loads.push({ b: pick, k: q.k + 1, s: ls, e: ls + L }); q.ready = ls + L; }
    q.k++; left--;
  }
  const total = Math.max(...comps.map(c => c.e));
  return { loads, comps, total, L, C, n };
}
/* time per tile once the loop is running: spacing of compute starts over a long run */
const perTile = o => { const r = sim({ ...o, n: 200 }); const c = r.comps.map(x => x.s).sort((a, b) => a - b); return (c[c.length - 1] - c[c.length - 101]) / 100; };
const r2 = v => Math.round(v * 100) / 100;
const fx = v => String(r2(v));
const SER = sim(), DBL = sim({ bufs: 2 });
const TS = SER.total, TD = DBL.total, SPEED = TS / TD;
const SPLITS = [[4, 3], [3.5, 3.5], [6, 1]];                       // per-tile cases, each with L + C = 7
const NCOUNTS = [1, 2, 4, 8, 16, 64];                                   // tile counts for the fill-and-drain curve
const gain = n => sim({ n }).total / sim({ n, bufs: 2 }).total;
const LIMIT = (L0 + C0) / Math.max(L0, C0);
const TWO = sim({ blocks: 2 });                                    // two single-buffered blocks on one SM
const PT_DBL = perTile({ bufs: 2 }), PT_2B = perTile({ blocks: 2 }), PT_3B = perTile({ blocks: 3 });
const SMEM = 160, BUF = 48;                                        // KiB: shared memory per SM, one tile buffer (an example)
const FIT1 = Math.floor(SMEM / BUF), FIT2 = Math.floor(SMEM / (2 * BUF));
const PT_FIT1 = perTile({ blocks: FIT1 }), PT_FIT2 = perTile({ blocks: FIT2, bufs: 2 });
const SLOWER = Math.round((PT_FIT2 / PT_FIT1 - 1) * 100);
/* the narration states these numbers in words: stop if they ever disagree */
const must = (ok, what) => { if (!ok) throw new Error("narration out of date: " + what); };
must(TS === 56 && TD === 35 && fx(SPEED) === "1.6", "totals 56, 35, 1.6x");
must(fx(gain(2)) === "1.27" && fx(gain(8)) === "1.6" && fx(gain(64)) === "1.73" && LIMIT === 1.75 && sim({ n: 2 }).total === 14 && sim({ n: 2, bufs: 2 }).total === 11, "fill and drain");
must(PT_DBL === 4 && PT_2B === 3.5 && PT_3B === 3, "per tile 4, 3.5, 3");
must(TWO.comps.filter(c => c.b === 0).every((c, k) => c.s === SER.comps[k].s), "block 1 keeps its serial timeline");
must(FIT1 === 3 && FIT2 === 1 && PT_FIT1 === 3 && PT_FIT2 === 4 && SLOWER === 33, "occupancy");

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const PX = 17, X0 = 150, LH = 32, LP = 40;                          // timeline: px per unit, origin, lane height, lane pitch
const tx = t => X0 + t * PX;
const LANES = ["load", "compute"];
function laneNames(y, o = {}) {
  return T(X0 - 12, y + 21, LANES[0], { size: 15, a: "end", col: "ink3", ...o }) + T(X0 - 12, y + LP + 21, LANES[1], { size: 15, a: "end", col: "ink3", ...o });
}
/* one block's timeline: loads at y, computes at y + LP. f(item, kind) adds options per box. */
function timeline(r, y, f = () => ({}), b = 0, letters = false) {
  let s = "";
  r.loads.filter(l => l.b === b).forEach(l => {
    s += B(tx(l.s), y, (l.e - l.s) * PX, LH, "L" + l.k, { k: "blue", r: 5, size: 14, ...f(l, "L") });
    if (letters) s += T(tx(l.s) + (l.e - l.s) * PX / 2, y - 6, ["A", "B"][l.k % 2], { size: 13, a: "middle", col: "ink3", ...f(l, "L") });
  });
  r.comps.filter(c => c.b === b).forEach(c => { s += B(tx(c.s), y + LP, (c.e - c.s) * PX, LH, "C" + c.k, { k: "amber", r: 5, size: 14, ...f(c, "C") }); });
  return s;
}
const pop = (base, step) => (it => ({ s: step, d: base + it.s * 0.045, fx: "pop" }));
function diagram(two, o = {}) {
  let s = T(150, 84, "global memory", { size: 16, col: "ink3", ...o });
  for (let i = 0; i < N0; i++) s += B(150 + i * 46, 96, 40, 40, String(i), { k: "tile", r: 4, size: 15, ...o });
  s += AR(530, 116, 640, 116, { col: "blue", sw: 2.5, ...o }) + T(585, 104, "load · L", { size: 16, a: "middle", col: "blue-ink", ...o });
  s += T(740, 78, "shared memory", { size: 16, a: "middle", col: "ink3", ...o });
  if (!two) s += B(650, 86, 180, 60, "1 buffer", { k: "card", size: 19, ...o });
  s += AR(840, 116, 950, 116, { col: "amber", sw: 2.5, ...o }) + T(895, 104, "compute · C", { size: 16, a: "middle", col: "amber-ink", ...o });
  s += B(960, 86, 140, 60, "math units", { k: "card", size: 18, ...o });
  return s;
}
const twoBufs = (o = {}) => B(650, 86, 86, 60, "A", { k: "card", size: 22, ...o }) + B(744, 86, 86, 60, "B", { k: "card", size: 22, ...o });
/* the total formula, monospaced, so a term can be ringed by its character position */
const FORM = "L + (n − 1) · max(L, C) + C", FS = 28, FCW = FS * 0.6, FX = 600 - FORM.length * FCW / 2;
const formula = (y, o = {}) => T(FX, y, FORM, { f: "mono", size: FS, ...o });
const termRing = (y, i, len, o = {}) => B(FX + i * FCW - 7, y - FS + 2, len * FCW + 14, FS + 12, "", { k: "ring-amber", r: 8, ...o });
/* per-tile results that scene 8 ends on and scene 9 opens with */
const PTB = [["1 block, 2 buffers", `${fx(PT_DBL)} per tile`, "blue"], ["2 blocks, 1 buffer", `${fx(PT_2B)} per tile`, "card"], ["3 blocks, 1 buffer", `${fx(PT_3B)} per tile`, "green"]];
const roundRing = (x, y, w, h, o = {}, r = 14) => P(`M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`, o);
const perTileBoxes = (y, f = () => ({})) => PTB.map(([t, sub, k], i) => B(150 + i * 320, y, 300, 60, t, { k, size: 19, sub, ss: 17, ...f(i) })).join("");

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "When does double buffering hide memory latency, and when doesn't it?",
  steps: [
    "Double buffering is a common way to hide memory latency in a GPU kernel. So when does it hide the wait, and when doesn't it?"
  ],
  svg() {
    let s = "";
    s += T(80, 190, ["When does double buffering", "hide memory latency,", "and when doesn't it?"], { f: "disp", size: 58, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the serial loop */
scene({
  id: "serial", act: 0, title: "With one buffer, each tile costs L plus C",
  steps: [
    "Take one such block in the matrix multiply of a linear layer, though any kernel that walks through its data tile by tile behaves the same way. Here its share of the inputs is eight tiles, few enough to count by hand. Let L be the time to load one tile from global memory, and C the time to compute on it.",
    "Say a load takes 4 units of time and a compute takes 3. With one buffer the two take turns, so each tile costs 7, and whichever side isn't working sits idle.",
    "So 8 tiles take 8 times 7, which is 56 units."
  ],
  svg() {
    let s = diagram(false, { s: 0, d: 0.2, fx: "rise" });
    s += laneNames(225, { s: 1 });
    s += timeline(SER, 225, pop(0.2, 1));
    s += T(tx(5.5), 252, "idle", { size: 14, a: "middle", col: "red", s: 1, d: 2.2 });
    s += T(tx(9), 292, "idle", { size: 14, a: "middle", col: "red", s: 1, d: 2.4 });
    s += P(`M${tx(0)} 318v8H${tx(TS)}v-8`, { col: "ink3", sw: 2, s: 2, fx: "draw" });
    s += T(600, 362, `${N0} × (${L0} + ${C0}) = ${TS}`, { f: "disp", size: 30, w: 700, a: "middle", s: 2, d: 0.6, fx: "rise" });
    return s;
  }
});

/* 2 · two buffers */
scene({
  cont: true, id: "overlap", act: 0, title: "Two buffers overlap the next load with this compute",
  steps: [
    "Now give shared memory a second buffer. While the math units work on the tile in buffer A, the next tile loads into buffer B, and then the two swap roles.",
    "Each load now runs while the previous tile computes. So after the first load, a tile finishes every 4 units, because the slower of the two, here the load, sets the pace.",
    "Adding it up, the first load, seven steps of 4 and the last compute come to 35 units instead of 56, which is 1.6 times faster. In general, the loop takes L, plus n minus 1 times the larger of L and C, plus C."
  ],
  svg() {
    let s = diagram(true) + laneNames(225) + timeline(SER, 225);
    s += twoBufs({ s: 0, d: 0.1, fx: "pop" });
    s += T(X0, 213, "1 buffer", { size: 15, w: 700, col: "ink2", s: 0, d: 0.5 });
    s += T(tx(TS) + 10, 289, String(TS), { f: "disp", size: 24, w: 700, s: 0, d: 0.6 });
    s += T(X0, 340, "2 buffers", { size: 15, w: 700, col: "ink2", s: 1 });
    s += laneNames(365, { s: 1 });
    s += timeline(DBL, 365, pop(0.2, 1), 0, true);
    s += P(`M${tx(8)} 446v8H${tx(12)}v-8`, { col: "orange", sw: 2.5, s: 1, d: 2.2, fx: "draw" });
    s += T(tx(10), 476, `every ${fx(PT_DBL)}`, { size: 16, a: "middle", col: "orange-ink", s: 1, d: 2.4 });
    s += T(tx(TD) + 10, 429, String(TD), { f: "disp", size: 24, w: 700, s: 2 });
    s += T(1000, 425, `${fx(SPEED)}× faster`, { f: "disp", size: 34, w: 750, a: "middle", col: "orange", s: 2, d: 0.4, fx: "pop" });
    s += T(600, 528, `${FORM} = ${L0} + ${N0 - 1} × ${Math.max(L0, C0)} + ${C0} = ${TD}`, { f: "mono", size: 22, a: "middle", s: 2, d: 0.9, type: true, tdur: 1400 });
    return s;
  }
});

/* 3 · what the overlap needs */
scene({
  cont: true, id: "async", act: 0, title: "The load must be issued early and waited on late",
  steps: [
    "That overlap only happens if the load keeps running while the warps compute. In the simple loop it can't, because each thread loads a value and stores it into shared memory right away, so the warp stalls until the data arrives. The load and the compute still take turns.",
    "The double-buffered loop starts the load for the next tile first, then computes on the current buffer, and only waits for the load after that. Because the load is issued early and waited on late, the two overlap.",
    "GPUs give you three ways to do that. A plain load into registers stalls the warp only when the register is read, so the next tile can sit in registers until the compute ends. cp.async, on Ampere and newer, copies from global into shared memory without going through registers. And TMA, on Hopper and newer, lets a single thread start the copy of a whole tile.",
    "The same pattern works between the host and the GPU. While a kernel works on the current batch, a copy engine moves the next one from pinned memory, in a stream of its own."
  ],
  svg() {
    let s = G(laneNames(365) + timeline(DBL, 365, () => ({}), 0, true), { m: 0, md: 0.2, my: -275 });
    const code = (x, lines, o) => {
      let c = B(x, 190, 500, 180, "", { k: "code", r: 12 });
      lines.forEach(([t, col], i) => { c += T(x + 24, 224 + i * 31, t, { f: "mono", size: 16, col }); });
      return G(c, o);
    };
    s += code(80, [["for k in tiles:", "code-fg"], ["  smem ← load(tile k)", "code-fg"], ["  __syncthreads()", "code-fg"], ["  compute(smem)", "code-fg"]], { s: 0, d: 0.9, fx: "rise" });
    s += T(330, 255, "// stalls here", { f: "mono", size: 16, col: "code-bad", s: 0, d: 1.7 });
    s += XX(552, 214, 22, "red", { s: 0, d: 1.9, sw: 4 });
    s += code(620, [["issue load(tile 0 → buf 0)", "code-fg"], ["for k in tiles:", "code-fg"], ["  issue load(tile k+1 → other buf)", "code-str"], ["  compute(this buf)", "code-fg"], ["  wait(tile k+1); __syncthreads()", "code-warn"]], { s: 1, fx: "rise" });
    s += CK(1092, 214, 26, "green", { s: 1, d: 1.2, fx: "draw", sw: 4.5 });
    [["plain load → registers", "stalls only when the register is read"], ["cp.async", "global → shared, no registers · Ampere+"], ["TMA", "a whole tile from one thread · Hopper+"]].forEach(([t, sub], i) => {
      s += B(80 + i * 353, 400, 334, 92, t, { k: "blue", size: 21, sub, ss: 15, s: 2, d: 0.2 + i * 0.9, fx: "pop" });
    });
    s += T(600, 535, "host ↔ GPU: a copy engine, its own stream, pinned memory", { size: 18, a: "middle", col: "ink2", s: 3 });
    return s;
  }
});

/* 4 · only the shorter one is hidden */
scene({
  cont: true, id: "ratio", act: 1, title: "Only the shorter of L and C is hidden",
  steps: [
    "Look at the middle term of the formula. Each tile now costs the larger of L and C, which means double buffering hides only the smaller one. With L at 4 and C at 3, a tile drops from 7 units to 4.",
    "The best case is when L equals C, because then the time per tile halves. Two times is the most that two buffers can ever give.",
    "When loads take most of the time, there's little left to hide. With L at 6 and C at 1, a tile only drops from 7 units to 6, and the loop still spends most of its time waiting on memory.",
    "What helps then depends on why the load is slow. If it's mostly latency, keeping more loads in flight will help. But if the memory bus is already full, no schedule can help, and only moving fewer bytes will."
  ],
  svg() {
    let s = laneNames(90) + timeline(DBL, 90, () => ({}), 0, true);
    s += formula(215, { s: 0, fx: "rise" }) + termRing(215, 14, 9, { s: 0, d: 0.6, fx: "pop" });
    s += T(195, 314, "1 buffer", { size: 16, a: "end", col: "ink2", s: 0, d: 0.9 });
    s += T(195, 378, "2 buffers", { size: 16, a: "end", col: "ink2", s: 0, d: 0.9 });
    const U = 40;
    SPLITS.forEach(([l, c], i) => {
      const x = 210 + i * 330, o = { s: i, d: i ? 0.2 : 1 };
      const hd = l === c ? `L = C = ${l}` : `L = ${l}, C = ${c}`;
      s += T(x, 274, hd, { f: "disp", size: 21, w: 700, ...o });
      s += B(x, 292, l * U, 30, "L", { k: "blue", r: 5, size: 14, ...o, fx: "grow-x" }) + B(x + l * U, 292, c * U, 30, "C", { k: "amber", r: 5, size: 14, ...o, d: o.d + 0.3, fx: "grow-x" });
      s += T(x + (l + c) * U + 8, 314, fx(l + c), { size: 18, w: 700, ...o, d: o.d + 0.5 });
      s += B(x, 340, l * U, 30, "L", { k: "blue", r: 5, size: 14, ...o, d: o.d + 0.6, fx: "grow-x" }) + B(x, 376, c * U, 30, "C", { k: "amber", r: 5, size: 14, ...o, d: o.d + 0.6, fx: "grow-x" });
      s += T(x + Math.max(l, c) * U + 8, 380, fx(Math.max(l, c)), { size: 18, w: 700, ...o, d: o.d + 1 });
      s += T(x, 450, fx((l + c) / Math.max(l, c)) + "×", { f: "disp", size: 34, w: 750, col: i === 1 ? "green" : i === 2 ? "red" : "orange", ...o, d: o.d + 1.3, fx: "pop" });
    });
    s += B(870, 474, 280, 32, "latency: more loads in flight", { k: "blue", size: 15, s: 3, d: 0.3, fx: "rise" });
    s += B(870, 514, 280, 32, "bus full: move fewer bytes", { k: "red", size: 15, s: 3, d: 1.6, fx: "rise" });
    return s;
  }
});

/* 5 · filling and draining */
scene({
  cont: true, id: "fill", act: 1, title: "With few tiles, filling and draining the pipeline dominates",
  steps: [
    "The two ends of the formula matter too. The first load has no compute to hide under, and the last compute has no load to cover, so with only 2 tiles, the loop drops from 14 units to 11.",
    "The more tiles a block has, the larger the gain. It's 1.27 times at 2 tiles, 1.6 at 8 and 1.73 at 64. It creeps toward L plus C over the larger of the two, which is 1.75, but never reaches it.",
    "So a matrix multiply with a short K, or a split-K kernel that gives each block only a few tiles, sits at the left of this curve, where the gain is smallest."
  ],
  svg() {
    let s = G(formula(215), { m: 0, md: 0.2, my: -145 });
    s += termRing(70, 0, 1, { s: 0, d: 1.1, fx: "pop" }) + termRing(70, FORM.length - 1, 1, { s: 0, d: 1.3, fx: "pop" });
    const U = 24, x0 = 200, two = sim({ n: 2 }), twoD = sim({ n: 2, bufs: 2 });
    const mini = (r, y, o) => {
      let m = "";
      r.loads.forEach(l => { m += B(x0 + l.s * U, y, (l.e - l.s) * U, 28, "L" + l.k, { k: "blue", r: 5, size: 13, ...o }); });
      r.comps.forEach(c => { m += B(x0 + c.s * U, y + 34, (c.e - c.s) * U, 28, "C" + c.k, { k: "amber", r: 5, size: 13, ...o }); });
      return m + T(x0 + r.total * U + 10, y + 56, String(r.total), { f: "disp", size: 22, w: 700, ...o });
    };
    s += T(x0, 146, "1 buffer", { size: 15, w: 700, col: "ink2", s: 0, d: 1.5 }) + mini(two, 156, { s: 0, d: 1.6 });
    s += T(x0, 266, "2 buffers", { size: 15, w: 700, col: "ink2", s: 0, d: 2.2 }) + mini(twoD, 276, { s: 0, d: 2.3 });
    // the curve: gain against the number of tiles
    const gx = i => 680 + i * 80, gy = v => 440 - (v - 1) * 300;
    s += L(650, 440, 1110, 440, { col: "line2", s: 1 }) + L(650, 140, 650, 440, { col: "line2", s: 1 });
    s += T(640, 446, "1×", { size: 15, a: "end", col: "ink3", s: 1 }) + T(640, 146, "2×", { size: 15, a: "end", col: "ink3", s: 1 });
    s += L(650, gy(LIMIT), 1110, gy(LIMIT), { col: "orange", dash: true, s: 1, d: 0.3 });
    s += T(660, gy(LIMIT) - 10, `limit ${fx(LIMIT)}× = (L + C) / max(L, C)`, { size: 15, col: "orange-ink", s: 1, d: 0.4 });
    s += T(880, 498, "tiles per block", { size: 15, a: "middle", col: "ink3", s: 1 });
    NCOUNTS.forEach((n, i) => {
      const g = gain(n), o = { s: 1, d: 0.6 + i * 0.35 };
      s += T(gx(i), 468, String(n), { size: 16, a: "middle", col: "ink2", s: 1 });
      s += circ(gx(i), gy(g), 8, { col: "blue", ...o, fx: "pop" });
      s += T(gx(i), gy(g) + (i ? 26 : -14), fx(g) + "×", { size: 14, a: "middle", col: "ink2", ...o });
    });
    s += P(`M${gx(0) - 14} 512v8H${gx(2) + 14}v-8`, { col: "red", sw: 2.5, s: 2, fx: "draw" });
    s += T(gx(1), 546, "short K, split-K", { size: 16, a: "middle", col: "red", s: 2, d: 0.5 });
    return s;
  }
});

/* 6 · a load that depends on the result */
scene({
  cont: true, id: "depend", act: 1, title: "A load that depends on this tile can't start early",
  steps: [
    "Everything so far assumed the next load could be issued before the current compute starts, and that means knowing the next tile's address.",
    "But say each tile holds the address of the next one, as in a linked list of blocks, or a search that picks its next node from what it has read. Then the address is known only when the compute ends.",
    "So each load has to wait for the previous compute. The loads slide back, and the loop is serial again, taking 56 units as if there were only one buffer.",
    "If the addresses come from a list of indices instead, load the list first, and the tile loads can be issued early again."
  ],
  svg() {
    let s = formula(70);
    const shift = it => (SER[it.kind === "L" ? "loads" : "comps"][it.k].s - it.s) * PX;
    const mv = (it, kind) => ({ s: 0, d: 0.2 + it.s * 0.04, fx: "pop", m: 2, md: 0.1 + it.k * 0.12, mx: shift({ ...it, kind }) });
    s += laneNames(170, { s: 0 }) + timeline(DBL, 170, mv, 0, true);
    s += T(tx(TD) + 10, 233, String(TD), { f: "disp", size: 24, w: 700, s: 0, x: 2, d: 1.8 });
    DBL.comps.slice(0, -1).forEach(c => {
      s += L(tx(c.e), 160, tx(c.e), 252, { col: "red", sw: 2.5, dash: true, s: 1, d: 0.6 + c.k * 0.12, m: 2, md: 0.1 + (c.k + 1) * 0.12, mx: (SER.comps[c.k].e - c.e) * PX });
    });
    s += T(tx(DBL.comps[0].e) - 8, 280, "next address known only here", { size: 16, col: "red", s: 1, d: 0.5 });
    s += T(tx(TS) + 10, 233, String(TS), { f: "disp", size: 24, w: 700, col: "red", s: 2, d: 1.6 });
    s += B(150, 330, 560, 56, "a list of indices → load it first, prefetch again", { k: "green", size: 19, s: 3, fx: "rise" });
    return s;
  }
});

/* 7 · other blocks already hide the wait */
scene({
  cont: true, id: "warps", act: 1, title: "Other blocks on the SM may already hide the wait",
  steps: [
    "The serial loop was our baseline, but it assumed one block alone on the SM, and an SM usually runs several. Here's a second block that starts at the same time. It waits for the math units once, then falls into step.",
    "The two blocks share the SM's math units, so while block 1 loads, block 2 computes. As long as memory has bandwidth to spare, the math units are now busy 6 of every 7 units. That's two tiles every 7, or 3.5 per tile, which already beats the 4 per tile of one double-buffered block.",
    "A third block would fill the remaining gaps and bring it down to 3 per tile, which is C, as fast as the math units allow. So with enough blocks or warps resident on the SM, the latency is already hidden, and double buffering has nothing left to hide."
  ],
  svg() {
    let s = laneNames(170) + timeline(SER, 170);
    s += T(X0, 162, "block 1", { size: 15, w: 700, col: "ink2", s: 0 });
    s += T(X0, 272, "block 2", { size: 15, w: 700, col: "ink2", s: 0, d: 0.4 });
    s += laneNames(280, { s: 0, d: 0.4 }) + timeline(TWO, 280, pop(0.5, 0), 1);
    s += T(X0 - 12, 411, "math units", { size: 15, a: "end", col: "ink3", s: 1 });
    TWO.comps.forEach(c => { s += B(tx(c.s), 390, (c.e - c.s) * PX, LH, String(c.b + 1), { k: c.b ? "orange" : "amber", r: 5, size: 14, s: 1, d: 0.2 + c.s * 0.03, fx: "pop" }); });
    s += T(600, 466, `2 tiles every ${L0 + C0} units → ${fx(PT_2B)} per tile`, { f: "disp", size: 22, w: 700, a: "middle", s: 1, d: 2.2 });
    s += perTileBoxes(485, i => ({ s: 2, d: [0.2, 0.5, 1.2][i], fx: "rise" }));
    return s;
  }
});

/* 8 · the cost of the second buffer */
scene({
  cont: true, id: "occupancy", act: 1, title: "The second buffer can crowd out other blocks",
  steps: [
    "And double buffering isn't free, because two buffers take twice the shared memory per block. Say a tile buffer is 48 KiB, and each SM on this GPU has 160 KiB of shared memory. With one buffer, three blocks fit, but with two, only one does.",
    "So the real choice here is between three single-buffered blocks at 3 per tile and one double-buffered block at 4 per tile. The second buffer makes this loop a third slower.",
    "Every tile also adds a wait for the copy and a barrier, so even when occupancy stays the same, the gain has to cover those."
  ],
  svg() {
    let s = G(perTileBoxes(485), { m: 0, md: 0.2, my: -405 });
    const K = 5, x0 = 200;
    s += T(x0, 196, `shared memory per SM: ${SMEM} KiB`, { size: 17, w: 700, col: "ink2", s: 0, d: 0.8 });
    s += T(185, 241, "1 buffer", { size: 16, a: "end", col: "ink2", s: 0, d: 0.9 }) + T(185, 331, "2 buffers", { size: 16, a: "end", col: "ink2", s: 0, d: 1.6 });
    for (let i = 0; i < FIT1; i++) s += B(x0 + i * BUF * K, 210, BUF * K - 4, 50, `block ${i + 1}`, { k: "green", r: 6, size: 16, s: 0, d: 1 + i * 0.2, fx: "grow-x" });
    s += B(x0 + FIT1 * BUF * K, 210, (SMEM - FIT1 * BUF) * K, 50, "", { k: "ghost", r: 6, s: 0, d: 1.6 });
    s += B(x0, 300, BUF * K - 4, 50, "block 1 · A", { k: "blue", r: 6, size: 16, s: 0, d: 1.8, fx: "grow-x" }) + B(x0 + BUF * K, 300, BUF * K - 4, 50, "block 1 · B", { k: "blue", r: 6, size: 16, s: 0, d: 2, fx: "grow-x" });
    s += B(x0 + 2 * BUF * K, 300, (SMEM - 2 * BUF) * K, 50, `${SMEM - 2 * BUF} KiB left: no room`, { k: "ghost", r: 6, size: 15, s: 0, d: 2.3 });
    s += T(1015, 241, `${FIT1} blocks fit`, { size: 18, w: 700, col: "green-ink", s: 0, d: 1.5 }) + T(1015, 331, `${FIT2} block fits`, { size: 18, w: 700, col: "red", s: 0, d: 2.5 });
    s += B(144, 74, 312, 72, "", { k: "ring-red", r: 14, s: 1, d: 0.2 }) + roundRing(784, 74, 312, 72, { col: "green", sw: 3, s: 1, d: 0.4 });
    s += T(600, 440, `here, a second buffer makes it ${SLOWER}% slower`, { f: "disp", size: 32, w: 750, a: "middle", col: "red", s: 1, d: 0.9, fx: "rise" });
    s += T(600, 500, "+ a wait and a barrier on every tile", { size: 20, a: "middle", col: "ink2", s: 2 });
    return s;
  }
});

/* 9 · the answer */
scene({
  id: "takeaways", act: 2, title: "It hides the shorter step, if nothing else does",
  steps: [
    "So when does double buffering hide the wait? It turns L plus C per tile into the larger of L and C, but only when the next load can be issued a tile early. That takes a known address, and an asynchronous copy or a prefetch into registers.",
    "Even then, how much it gains depends on three things. The closer L and C are, the bigger the gain, up to two times when they're equal. With few tiles, filling and draining the pipeline takes most of the time. And if enough warps are resident, they already hide the latency, and a second buffer may cost you some of them.",
    "Deeper pipelines, with three or more stages, follow the same logic. They keep more loads in flight, which helps when a load takes longer than a compute, but each stage costs another buffer, and no number of stages gets past the memory bandwidth."
  ],
  svg() {
    let s = "";
    [
      ["Two buffers turn L + C per tile into max(L, C).", "Only if the next load can be issued a tile early.", "orange"],
      ["Check L : C, the tile count and the occupancy.", "At most 2×, at L = C, and resident warps may already hide the wait.", "blue"],
      ["More stages: more loads in flight, more buffers.", "They help when L > C, but none gets past the bandwidth.", "green"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The question", "Sharding a group of weights", "Where the copies come from", "The other layout", "RaggedShard", "The answer"];
const RAIL = ["Question", "Shard", "Copies", "Flat", "Ragged", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* ---- the example: four GPUs and one layer's three weights, counted in rows.
       The numbers are small so the buffer fits on the stage. ---- */
const R = 4;                                            // GPUs
const WN = ["W1", "W2", "W3"], WROWS = [12, 8, 8];      // the group's weights, in rows
const WCOL = ["blue", "green", "amber"];                // one colour per weight, kept across scenes
const NW = WROWS.length, TOT = WROWS.reduce((a, b) => a + b, 0);     // 28 rows in the group
const CH = WROWS.map(n => n / R);                       // rows per rank under Shard(0): 3, 2, 2
const LOC = CH.reduce((a, b) => a + b, 0);              // 7 rows on each rank
const CUM = WROWS.map((_, i) => WROWS.slice(0, i).reduce((a, b) => a + b, 0));   // 0, 12, 20
const BLK = 4, NB = TOT / BLK;                          // a quantization block is 4 rows; 7 of them
const EVEN = TOT / R;                                   // 7 rows per rank in the flat layout
const ECUT = [1, 2, 3].map(i => i * EVEN);              // 7, 14, 21
const SPLITB = ECUT.filter(c => c % BLK !== 0).map(c => Math.floor(c / BLK));    // blocks they split: 1, 3, 5
const UNITS = [2, 2, 2, 1];                             // blocks per rank, ragged
const RROWS = UNITS.map(u => u * BLK);                  // 8, 8, 8, 4
const RCUT = [0, 1, 2].map(i => RROWS.slice(0, i + 1).reduce((a, b) => a + b, 0));   // 8, 16, 24
const PCT = RROWS.map(n => n / TOT * 100);              // each rank's share of the elements
/* bytes moved around one all-gather, in units of the group's weights P */
const CIN = 2 / R, NET = (R - 1) / R, COUT = 2, BWD = 2, MEM = CIN + COUT + BWD;
/* one split block: the largest magnitude in each of its four rows */
const RMAX = [0.3, 0.9, 0.4, 2.4], KEEP = 3;            // rank 0 keeps the first three rows
const BMAX = Math.max(...RMAX), AMAX = Math.max(...RMAX.slice(0, KEEP)), RATIO = BMAX / AMAX;
const nf = v => String(+v.toFixed(2));
const nf1 = v => String(+v.toFixed(1));

/* ---- geometry ---- */
const RH = 21, RP = 26, RW = 185;                       // a weight's row: height, pitch, width
const SX = 507, SY = 200;                               // the lone W1 stack
const CX = g => 350 + g * 198, CW = 185;                // a rank's column
const COLY = 206, GAPY = 20;
const chunkY = w => COLY + CH.slice(0, w).map(n => n * RP + GAPY).reduce((a, b) => a + b, 0);
const CELL = 24, CP = 26, BARX = 236, BARY = 190;       // the gathered buffer, as 28 cells
const bx = i => BARX + i * CP;
const STRY = 468;                                       // each rank's contiguous buffer, under its column
const sx = (g, j) => CX(g) + j * CP;
const OUT_R = { m: 0, mx: 1300, md: 0.1 }, OUT_L = { m: 0, mx: -1300, md: 0.1 }, UP = { m: 0, my: -900, md: 0.1 };
const GONE = { m: 0, ms: 0.01, md: 0.1 };
const stg = (o, i, k = 0.06) => (o.s != null ? { ...o, d: (o.d || 0) + i * k } : o);

/* rank-major: the buffer an all-gather returns. weight-major: the weights laid end to end. */
const RM = [];
for (let g = 0; g < R; g++) for (let w = 0; w < NW; w++) for (let j = 0; j < CH[w]; j++) RM.push({ w, row: CH[w] * g + j });
const WM = [];
for (let w = 0; w < NW; w++) for (let r = 0; r < WROWS[w]; r++) WM.push({ w, row: r });
const wmi = c => CUM[c.w] + c.row;                      // where a cell belongs in weight-major order

/* ---- shared drawing: one element, one function, one place ---- */
const cell = (x, y, c, o = {}) => B(x, y, CELL, CELL, "", { k: WCOL[c.w], r: 4, ...o });
const stack = (x, y, w, n, o = i => ({})) =>
  Array.from({ length: n }, (_, i) => B(x, y + i * RP, RW, RH, "", { k: WCOL[w], r: 3, ...o(i) })).join("");
const chips = (o = {}) => Array.from({ length: R }, (_, g) =>
  B(CX(g), 140, CW, 44, "GPU " + g, { k: "card", size: 20, ...stg(o, g, 0.08) })).join("");
const column = (g, o = w => ({})) => WROWS.map((_, w) => stack(CX(g), chunkY(w), w, CH[w], () => o(w))).join("");
const allColumns = (o = (g, w) => ({})) => Array.from({ length: R }, (_, g) => column(g, w => o(g, w))).join("");
const colLabs = (o = w => ({})) => WN.map((n, w) =>
  T(CX(0) - 22, chunkY(w) + CH[w] * RP / 2 - 2, n, { a: "end", size: 19, w: 700, col: WCOL[w] + "-ink", ...o(w) })).join("");
const copyIn = (o = {}) => B(60, 250, 232, 120, "copy-in", { k: "orange", size: 23, sub: ["shards into", "one buffer"], ...o });
/* each rank's seven rows, copied into one contiguous buffer under its column */
const strip = (g, o = j => ({})) => Array.from({ length: LOC }, (_, j) => cell(sx(g, j), STRY, RM[g * LOC + j], o(j))).join("");
const strips = (o = (g, j) => ({})) => Array.from({ length: R }, (_, g) => strip(g, j => o(g, j))).join("");
const stripLab = (o = {}) => Array.from({ length: R }, (_, g) =>
  T(CX(g) + CW / 2, STRY + CELL + 26, LOC + " rows", { a: "middle", size: 18, col: "ink2", ...stg(o, g, 0.08) })).join("");

/* the gathered buffer, in either order */
const barCells = (cells, o = (i, c) => ({})) => cells.map((c, i) => cell(bx(i), BARY, c, o(i, c))).join("");
const rankTags = (cuts, o = {}) => {
  const ends = [...cuts, TOT];
  return ends.map((e, g) => {
    const s0 = g === 0 ? 0 : ends[g - 1];
    return T(bx(s0) + (e - s0) * CP / 2 - 1, BARY + CELL + 22, "rank " + g, { a: "middle", size: 17, col: "ink2", ...stg(o, g, 0.08) });
  }).join("");
};
const cutLines = (cuts, o = i => ({})) => cuts.map((k, i) =>
  L(bx(k) - 1, BARY - 8, bx(k) - 1, BARY + CELL + 8, { col: k % BLK ? "red" : "ink", sw: 3, ...o(i) })).join("");
const wTags = (o = w => ({})) => WROWS.map((n, w) =>
  T(bx(CUM[w]) + n * CP / 2 - 1, BARY - 34, WN[w] + " · " + n + " rows", { a: "middle", size: 18, w: 600, col: WCOL[w] + "-ink", ...o(w) })).join("");
const blockTicks = (o = {}) => Array.from({ length: NB + 1 }, (_, b) =>
  L(bx(b * BLK) - 1, BARY - 80, bx(b * BLK) - 1, BARY - 66, { col: "amber", sw: 3, ...stg(o, b, 0.05) })).join("") +
  L(bx(0) - 1, BARY - 73, bx(NB * BLK) - 1, BARY - 73, { col: "amber", sw: 2, dash: true, ...o }) +
  T(bx(0) - 1, BARY - 92, "blocks of " + BLK + " rows", { size: 17, col: "amber-ink", ...o });
const splitRings = (o = i => ({})) => SPLITB.map((b, i) =>
  B(bx(b * BLK) - 4, BARY - 4, BLK * CP + 2, CELL + 8, "", { k: "ring-red", r: 7, ...o(i) })).join("");

/* the three weights, laid out contiguously under the gathered buffer */
const DSTY = 430, DGAP = 40;
const dstX = w => 196 + CUM[w] * CP + w * DGAP;
const dstBar = (o = (w, r) => ({})) => WROWS.map((n, w) =>
  Array.from({ length: n }, (_, r) => cell(dstX(w) + r * CP, DSTY, { w, row: r }, o(w, r))).join("")).join("");
const dstTags = (o = w => ({})) => WROWS.map((n, w) =>
  T(dstX(w) + n * CP / 2 - 1, DSTY + CELL + 26, WN[w], { a: "middle", size: 19, w: 700, col: WCOL[w] + "-ink", ...o(w) })).join("");
const moveArrows = (o = g => ({})) => Array.from({ length: R }, (_, g) =>
  AR(bx(g * LOC) + CH[0] * CP / 2 - 1, BARY + CELL + 40, dstX(0) + CH[0] * g * CP + CH[0] * CP / 2 - 1, DSTY - 12,
    { col: "orange", sw: 2.5, ...o(g) })).join("");
const w1Rings = (o = (g, j) => ({})) => Array.from({ length: R }, (_, g) =>
  Array.from({ length: CH[0] }, (_, j) =>
    B(bx(g * LOC + j) - 3, BARY - 3, CELL + 6, CELL + 6, "", { k: "ring-red", r: 6, ...o(g, j) })).join("")).join("");
const apart = (o = {}) => AR(bx(CH[0]) + 6, BARY + CELL + 66, bx(LOC) - 8, BARY + CELL + 66, { col: "ink2", sw: 2, ...o }) +
  T(bx(CH[0] + 2) - 1, BARY + CELL + 94, "every " + LOC + " rows", { a: "middle", size: 18, w: 600, col: "ink2", ...o });
const copyOut = (o = {}) => B(876, 500, 250, 54, "copy-out", { k: "orange", size: 22, ...o });

/* the traffic bars of scene cost */
const LX = 120, BX0 = 430, SC = 250, TY = [300, 352, 404, 462];
const tbar = (i, v, k, label, sub, o = {}) =>
  T(LX, TY[i] + 8, label, { size: 20, w: 600, ...o }) + T(LX, TY[i] + 32, sub, { size: 16, col: "ink3", ...o }) +
  B(BX0, TY[i] - 16, v * SC, 36, "", { k, r: 5, ...o }) +
  T(BX0 + v * SC + 14, TY[i] + 8, nf(v) + " × P", { size: 19, w: 700, col: k === "solid-ink" ? "ink2" : "orange-ink", ...o });
const traffic = (o = i => ({})) =>
  T(LX, 268, "bytes moved around one all-gather", { f: "disp", size: 26, w: 700, ...o(0) }) +
  tbar(0, CIN, "orange", "copy-in", "shards into one buffer", o(1)) +
  tbar(1, NET, "solid-ink", "all-gather", "over the network", o(2)) +
  tbar(2, COUT, "orange", "copy-out", "buffer into three weights", o(3)) +
  tbar(3, BWD, "orange", "backward", "weights back into rank order", o(4)) +
  T(LX, 528, "every group, every step: " + nf(MEM) + " × P through memory", { f: "disp", size: 25, w: 700, col: "orange-ink", ...o(5) });

/* the zoomed split block of scene bits */
const ZX = 124, ZY = 276, ZW = 226, ZH = 28, ZP = 33;
const zoomLink = (o = {}) => L(bx(SPLITB[0] * BLK) - 1, BARY + CELL + 2, ZX, ZY - 2, { col: "ink3", sw: 1.5, dash: true, ...o }) +
  L(bx(SPLITB[0] * BLK + BLK) - 1, BARY + CELL + 2, ZX + ZW, ZY - 2, { col: "ink3", sw: 1.5, dash: true, ...o });
const zoomBlock = (o = i => ({})) =>
  T(ZX, ZY - 10, "one block · " + BLK + " rows", { size: 19, w: 600, col: "amber-ink", ...o(0) }) +
  Array.from({ length: BLK }, (_, i) => B(ZX, ZY + i * ZP, ZW, ZH, "", { k: "amber", r: 5, ...o(i + 1) })).join("") +
  Array.from({ length: BLK }, (_, i) => T(ZX + ZW + 16, ZY + i * ZP + 20, nf1(RMAX[i]), { f: "mono", size: 19, w: 700, col: "ink2", ...o(i + 1) })).join("") +
  L(ZX - 18, ZY + KEEP * ZP - 3, ZX + ZW + 62, ZY + KEEP * ZP - 3, { col: "red", sw: 3, ...o(5) }) +
  T(ZX - 26, ZY + 44, ["rank 0", KEEP + " rows"], { a: "end", size: 17, lh: 1.25, col: "ink2", ...o(5) }) +
  T(ZX - 26, ZY + KEEP * ZP + 24, ["rank 1", "1 row"], { a: "end", size: 17, lh: 1.25, col: "ink2", ...o(5) });
const optA = (o = {}) => B(448, 268, 300, 160, "", { k: "panel", r: 12, ...o }) +
  T(598, 302, "agree on the scale", { a: "middle", size: 21, w: 700, ...o }) +
  T(598, 334, "one small collective", { a: "middle", size: 19, col: "ink2", ...o }) +
  CK(486, 366, 13, "green", o) + T(510, 374, "numbers unchanged", { size: 18, ...o }) +
  XX(486, 404, 13, "red", o) + T(510, 412, "every step, every block", { size: 18, ...o });
const optB = (o = {}) => B(800, 268, 318, 160, "", { k: "panel", r: 12, ...o }) +
  T(959, 302, "scale what you hold", { a: "middle", size: 21, w: 700, ...o }) +
  T(959, 340, nf1(AMAX) + "   vs   " + nf1(BMAX), { a: "middle", f: "mono", size: 26, w: 700, col: "red", ...o }) +
  CK(838, 366, 13, "green", o) + T(862, 374, "nothing to send", { size: 18, ...o }) +
  XX(838, 404, 13, "red", o) + T(862, 412, "scale off by " + nf(RATIO) + "×", { size: 18, ...o });
const bitsLine = (o = {}) => T(600, 480, "the block follows the number of GPUs", { f: "disp", size: 27, w: 700, a: "middle", col: "red", ...o }) +
  T(600, 526, "a property of your cluster, not of your model", { size: 22, col: "ink2", a: "middle", ...o });

/* the placement, as code */
const codeBox = (o = {}) => G(B(300, 366, 600, 66, "", { k: "code", r: 10 }) +
  T(326, 394, "RaggedShard(dims=(0,),", { f: "mono", size: 19, col: "code-fg" }) +
  T(326, 420, "local_units=(" + UNITS.join(", ") + "))", { f: "mono", size: 19, col: "code-fg" }), o);
const raggedNote = (o = {}) => T(600, 330, "read the buffer as " + NB + " blocks of " + BLK + " rows, then shard dimension 0", { size: 21, a: "middle", col: "ink2", ...o });
const raggedLines = (o = {}) =>
  T(378, 480, "Shard: every unit equal", { size: 20, a: "middle", col: "ink3", ...o }) +
  T(600, 480, "·", { size: 20, a: "middle", col: "ink3", ...o }) +
  T(830, 480, "FSDP1: one unit = one element", { size: 20, a: "middle", col: "ink3", ...o }) +
  T(600, 528, "both are RaggedShard with a particular unit", { f: "disp", size: 25, w: 700, a: "middle", ...o });

/* the pictures a scene opens on */
const shardLine = (o = {}) => T(600, 524, "Shard(0): equal pieces of dimension 0", { f: "disp", size: 26, w: 700, a: "middle", ...o });
const batchedKept = () => chips() + allColumns() + colLabs() + copyIn();
const permuteBar = () => barCells(RM) + rankTags(ECUT.map((_, i) => (i + 1) * LOC));
const permuteDrop = () => w1Rings() + dstTags() + dstBar() + moveArrows() + copyOut();
const blockHdr = () => barCells(WM) + wTags() + blockTicks();
const blockCuts = () => cutLines(ECUT) + rankTags(ECUT) + splitRings();
const bitsZoom = () => zoomLink() + zoomBlock() + optA() + optB() + bitsLine();
const raggedEnd = () => blockHdr() + cutLines(RCUT) + rankTags(RCUT) + raggedNote() + raggedLines();

/* ---- the scenes ----
   each one is a scene call with id, act, title, steps (one narration string per step) and svg().
   cont: true goes before id, on the same line: the scene opens on the last one's picture. */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "FSDP already shards every weight evenly. Why ask for an uneven one?",
  steps: [
    "FSDP already splits every weight evenly across the GPUs, and DTensor has a placement that says exactly that, Shard along dimension zero. Yet an uneven placement called RaggedShard is meant to take two copies out of FSDP and keep quantization blocks whole. Why would an uneven split do either?"
  ],
  svg() {
    let s = "";
    s += T(80, 188, ["FSDP already shards", "every weight evenly.", "Why ask for an uneven one?"], { f: "disp", size: 56, w: 750, lh: 1.14, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 416, "Infra 201 · parallelism and communication", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 466, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 483v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · what Shard(0) says */
scene({
  id: "shard", act: 1, title: "Shard(0) cuts one dimension into equal pieces",
  steps: [
    "Between those all-gathers, FSDP keeps only a slice of each weight on every GPU. Take one weight of a transformer layer, W1, with 12 rows here so it fits on screen. DTensor calls this slicing Shard along dimension 0, which means equal pieces, one per rank, so with 4 GPUs each holds 3 rows.",
    "That's the whole idea, one tensor cut into equal pieces along one dimension. Before the layer runs, an all-gather brings all 12 rows back to every GPU, and after the layer, each GPU drops the rows it doesn't own."
  ],
  svg() {
    let s = "";
    s += T(SX + RW / 2, SY - 24, WN[0] + " · " + WROWS[0] + " rows", { a: "middle", size: 20, w: 600, col: "blue-ink", s: 0, d: 0.1, x: 1 });
    s += stack(SX, SY, 0, WROWS[0], i => {
      const g = Math.floor(i / CH[0]);
      return { s: 0, d: 0.2 + i * 0.05, fx: "grow-x", m: 1, mx: CX(g) - SX, my: chunkY(0) + (i % CH[0]) * RP - (SY + i * RP), md: 0.4 + g * 0.14 };
    });
    s += Array.from({ length: R - 1 }, (_, k) =>
      L(SX - 22, SY + (k + 1) * CH[0] * RP - 1.5, SX + RW + 22, SY + (k + 1) * CH[0] * RP - 1.5, { col: "ink", sw: 3, x: 1, s: 0, d: 0.9 + k * 0.12 })).join("");
    s += T(SX + RW + 34, SY + 142, [CH[0] + " rows", "each"], { size: 20, w: 600, lh: 1.25, x: 1, s: 0, d: 1.3 });
    s += chips({ s: 1, d: 0.8, fx: "pop" });
    s += shardLine({ s: 1, d: 1.2 });
    return s;
  }
});

/* 2 · a whole group in one collective */
scene({
  cont: true, id: "batched", act: 1, title: "FSDP gathers a whole group of weights in one call",
  steps: [
    "But W1 doesn't travel alone. A layer has several weights, so take 3 of them, W1 with 12 rows and W2 and W3 with 8 each. Each is sharded the same way, which leaves every GPU with 3 rows of W1 and 2 rows each of W2 and W3.",
    "FSDP doesn't all-gather them one at a time, because a collective on a few hundred kilobytes spends most of its time on launch and latency. So it gathers a whole group of weights in one call.",
    "One call takes one contiguous input, but the three shards sit in three separate tensors. So FSDP first copies them into one buffer, 7 rows per GPU. That's the copy-in, and it runs before every all-gather."
  ],
  svg() {
    let s = chips();
    s += G(shardLine(), GONE);
    s += allColumns((g, w) => (w === 0 ? {} : { s: 0, d: 0.2 + w * 0.2 + g * 0.08, fx: "grow-x" }));
    s += colLabs(w => ({ s: 0, d: 0.3 + w * 0.2 }));
    s += B(60, 250, 232, 120, "one all-gather", { k: "solid-ink", size: 23, sub: ["for the whole", "group"], s: 1, d: 0.3, fx: "pop", x: 2 });
    s += strips((g, j) => ({ s: 2, d: 0.4 + g * 0.18 + j * 0.03, fx: "pop" }));
    s += stripLab({ s: 2, d: 1.3 });
    s += copyIn({ s: 2, d: 0.2, fx: "pop" });
    return s;
  }
});

/* 3 · the permutation */
scene({
  cont: true, id: "permute", act: 2, title: "The gathered buffer is ordered by rank, not by weight",
  steps: [
    "Follow those four buffers into the collective. An all-gather puts them end to end in rank order, rank 0's 7 rows first, then rank 1's, rank 2's and rank 3's.",
    "Now look at where W1's rows landed. Each GPU contributed 3 of them, so they sit in 4 groups, 7 rows apart, with W2's and W3's rows in between. The buffer is ordered by rank, but the layer needs each weight's rows together.",
    "So FSDP copies a second time, after the collective, in one pass that reads all 28 rows and writes them out as 3 contiguous weights. That's the copy-out, and it's the price of doing one collective instead of 3."
  ],
  svg() {
    let s = "";
    s += G(chips() + allColumns() + colLabs() + copyIn() + stripLab(), OUT_L);
    s += strips((g, j) => ({ m: 0, mx: bx(g * LOC + j) - sx(g, j), my: BARY - STRY, md: 0.3 + g * 0.14 }));
    s += rankTags(ECUT.map((_, i) => (i + 1) * LOC), { s: 0, d: 1.2 });
    s += w1Rings((g, j) => ({ s: 1, d: 0.2 + g * 0.1 + j * 0.03 }));
    s += apart({ s: 1, d: 0.9, x: 2 });
    s += dstTags(w => ({ s: 2, d: 0.2 + w * 0.08 }));
    s += dstBar((w, r) => ({ s: 2, d: 0.3 + w * 0.1 + r * 0.02, fx: "pop" }));
    s += moveArrows(g => ({ s: 2, d: 0.9 + g * 0.12 }));
    s += copyOut({ s: 2, d: 1.6, fx: "pop" });
    return s;
  }
});

/* 4 · what the copies cost */
scene({
  cont: true, id: "cost", act: 2, title: "Every collective needs two copies, in both passes",
  steps: [
    "Now count the bytes those two copies move. If the group's weights take P bytes, the copy-in on each GPU reads and writes a quarter of P, and the copy-out reads all of P and writes all of it again.",
    "The backward pass does the same in reverse, because the gradients come out as whole weights and have to be laid back out in rank order before the reduce-scatter. So each group moves about 4.5 times its own size through memory every step. That traffic sits on the critical path, on top of the collectives, and it takes memory bandwidth the compute kernels want without doing any arithmetic the model needs."
  ],
  svg() {
    let s = permuteBar();
    s += G(permuteDrop(), OUT_R);
    s += traffic(i => (i <= 3 ? { s: 0, d: 0.3 + i * 0.3, fx: i === 0 ? null : "grow-x" } : { s: 1, d: (i - 4) * 0.8 + 0.3, fx: i === 4 ? "grow-x" : null }));
    return s;
  }
});

/* 5 · the other layout */
scene({
  cont: true, id: "flat", act: 3, title: "Sharding one flat buffer needs no copies",
  steps: [
    "FSDP's first version used a different layout. Put the group's weights end to end in one buffer first, W1's 12 rows, then W2's 8, then W3's 8.",
    "Then cut that buffer into 4 equal pieces of 7 rows each, and the all-gather has nothing left to undo. Each GPU's piece is already a contiguous span, the 4 pieces end to end are the buffer itself, and every weight is a view into it. So there's no copy before the collective and none after.",
    "So why did FSDP's second version give this up? Because of where the cut falls. Rank 0's piece ends in the middle of W1, and rank 1's begins there. AdamW doesn't mind, since it treats every element the same, but trouble starts once you want the collective to carry fewer bytes."
  ],
  svg() {
    let s = "";
    s += G(traffic(), OUT_L);
    s += G(rankTags(ECUT.map((_, i) => (i + 1) * LOC)), GONE);
    s += barCells(RM, (i, c) => ({ m: 0, mx: bx(wmi(c)) - bx(i), md: 0.3 + i * 0.03 }));
    s += wTags(w => ({ s: 0, d: 1.5 + w * 0.1 }));
    s += cutLines(ECUT, i => ({ s: 1, d: 0.2 + i * 0.12 }));
    s += rankTags(ECUT, { s: 1, d: 0.5 });
    s += T(600, 330, "each piece: " + EVEN + " contiguous rows", { f: "disp", size: 26, w: 700, a: "middle", s: 1, d: 0.9, x: 2 });
    s += T(600, 368, "the all-gather returns the buffer; every weight is a view", { size: 20, col: "ink2", a: "middle", s: 1, d: 1.2, x: 2 });
    s += B(bx(ECUT[0]) - 125, 330, 250, 60, "ends inside W1", { k: "ring-red", size: 20, s: 2, d: 0.3, fx: "pop" });
    s += AR(bx(ECUT[0]) - 1, 326, bx(ECUT[0]) - 1, BARY + CELL + 44, { col: "red", sw: 2.5, s: 2, d: 0.6 });
    s += T(600, 452, "fine for AdamW, which treats every element the same", { size: 22, col: "ink2", a: "middle", s: 2, d: 1 });
    s += T(600, 508, "the trouble starts when the collective should carry fewer bytes", { f: "disp", size: 25, w: 700, a: "middle", s: 2, d: 1.4 });
    return s;
  }
});

/* 6 · the block */
scene({
  cont: true, id: "block", act: 3, title: "An equal cut lands inside a quantization block",
  steps: [
    "The way to carry fewer bytes is to quantize the weights before the all-gather, so it moves half as many, or a quarter. To avoid an extra pass over the whole weight, each GPU quantizes its own piece, and the collective moves the codes.",
    "Block-wise quantization gives each block of values one scale, taken from the largest magnitude in that block. Say a block is 4 rows, so this buffer holds 7 of them.",
    "Now look at the cuts again. They fall at rows 7, 14 and 21, but the block boundaries sit at multiples of 4. So 3 of the 7 blocks are split across two GPUs, and neither side can work out the block's scale from what it holds."
  ],
  svg() {
    let s = barCells(WM) + wTags() + cutLines(ECUT) + rankTags(ECUT);
    s += G(B(bx(ECUT[0]) - 125, 330, 250, 60, "ends inside W1", { k: "ring-red", size: 20 }) +
      AR(bx(ECUT[0]) - 1, 326, bx(ECUT[0]) - 1, BARY + CELL + 44, { col: "red", sw: 2.5 }) +
      T(600, 452, "fine for AdamW, which treats every element the same", { size: 22, col: "ink2", a: "middle" }) +
      T(600, 508, "the trouble starts when the collective should carry fewer bytes", { f: "disp", size: 25, w: 700, a: "middle" }), OUT_L);
    s += B(96, 334, 296, 92, "quantize, then gather", { k: "green", size: 22, sub: "the collective moves codes", s: 0, d: 0.4, fx: "pop", x: 1 });
    s += B(808, 334, 296, 92, "each GPU quantizes", { k: "green", size: 22, sub: "only its own piece", s: 0, d: 0.6, fx: "pop", x: 1 });
    s += blockTicks({ s: 1, d: 0.2 });
    s += T(600, 372, "one scale per block, from its largest magnitude", { f: "disp", size: 25, w: 700, a: "middle", s: 1, d: 0.8, x: 2 });
    s += splitRings(i => ({ s: 2, d: 0.2 + i * 0.15, fx: "pop" }));
    s += T(600, 372, SPLITB.length + " of the " + NB + " blocks are split across two GPUs", { f: "disp", size: 25, w: 700, col: "red", a: "middle", s: 2, d: 0.8 });
    s += T(600, 424, "neither side can work out the block's scale alone", { size: 21, col: "ink2", a: "middle", s: 2, d: 1.2 });
    return s;
  }
});

/* 7 · what a split block costs */
scene({
  cont: true, id: "bits", act: 3, title: "A local scale makes the codes depend on the GPU count",
  steps: [
    "Take the first of those three, the block at rows 4 to 7. Rank 0 holds 3 of its rows and rank 1 holds the fourth. There are two ways out, and both cost something.",
    "The first is to agree on the scale with a small collective every step. A maximum comes out the same in any order, so the numbers don't change. But that's one more collective for every split block, in the tightest part of the step.",
    "The second is to let each side scale what it holds, which sends nothing extra. But say the largest magnitude in the whole block is 2.4, and in rank 0's 3 rows it's 0.9. Then the same weight gets divided by 0.9 instead of 2.4, so its scale is off by a factor of 2.67.",
    "Those numbers come from where the cut fell, and the cut fell there because there are 4 GPUs. Run the same model on 8 GPUs and on 64, and its weights quantize to different codes, so the two runs drift apart. The block now depends on your cluster, when it should depend only on your model."
  ],
  svg() {
    let s = blockHdr() + blockCuts();
    s += G(T(600, 372, SPLITB.length + " of the " + NB + " blocks are split across two GPUs", { f: "disp", size: 25, w: 700, col: "red", a: "middle" }) +
      T(600, 424, "neither side can work out the block's scale alone", { size: 21, col: "ink2", a: "middle" }), OUT_L);
    s += zoomLink({ s: 0, d: 0.25 });
    s += zoomBlock(i => ({ s: 0, d: 0.3 + i * 0.09, fx: i > 0 && i <= BLK ? "grow-x" : null }));
    s += optA({ s: 1, d: 0.3, fx: "pop" });
    s += optB({ s: 2, d: 0.3, fx: "pop" });
    s += bitsLine({ s: 3, d: 0.3, fx: "rise" });
    return s;
  }
});

/* 8 · the placement */
scene({
  cont: true, id: "ragged", act: 4, title: "Unequal pieces put every cut where you need it",
  steps: [
    "Both problems ask for the same kind of layout. Avoiding the copies needs each GPU's piece to be one contiguous span of the buffer, and a local scale needs every cut to land on a block boundary. Equal pieces give you the first, but the second only by luck.",
    "So give up on equal pieces. Move the cuts to rows 8, 16 and 24, all multiples of 4, and the ranks get 2, 2, 2 and 1 blocks. Every piece is still one contiguous span, and no block is split.",
    "That's RaggedShard. Its dims argument says which view to cut, one where each row is a unit that mustn't be split, so here you read the buffer as 7 blocks of 4 rows and shard dimension zero of that. Its local units argument gives each rank its share counted in those units, here 2, 2, 2 and 1.",
    "Shard's equal split and FSDP1's split by element are both special cases of it, each with its own unit. How much faster training gets without the copies depends on how much of the copying was already hidden behind compute."
  ],
  svg() {
    let s = blockHdr();
    s += G(bitsZoom(), OUT_L);
    s += G(blockCuts(), { x: 1 });
    s += B(142, 304, 420, 84, "contiguous spans", { k: "green", size: 22, sub: "so the collective needs no copy", s: 0, d: 0.3, fx: "pop", x: 1 });
    s += B(638, 304, 420, 84, "cuts on block boundaries", { k: "green", size: 22, sub: "so the scale stays local", s: 0, d: 0.5, fx: "pop", x: 1 });
    s += cutLines(RCUT, i => ({ s: 1, d: 0.3 + i * 0.12 }));
    s += rankTags(RCUT, { s: 1, d: 0.7 });
    s += T(600, 326, UNITS.join("  ·  ") + "   blocks", { f: "disp", size: 30, w: 700, a: "middle", s: 1, d: 1, x: 2 });
    s += T(600, 372, "no block split, every piece one contiguous span", { size: 21, col: "green-ink", a: "middle", s: 1, d: 1.3, x: 2 });
    s += raggedNote({ s: 2, d: 0.3 });
    s += codeBox({ s: 2, d: 0.6, fx: "rise" });
    s += raggedLines({ s: 3, d: 0.3 });
    return s;
  }
});

/* 9 · what it costs DTensor */
scene({
  cont: true, id: "price", act: 4, title: "A placement over memory needs new operator rules",
  steps: [
    "None of this is free, though the cost isn't in the kernels. Shard along dimension zero names a tensor dimension, so one rule per operator covers it without knowing any sizes. An element-wise op keeps it, a sum over dimension zero turns it into Partial, and a matmul knows which operand to gather first.",
    "RaggedShard names a span of memory instead, a number of units on one rank. Dimension zero of a reshaped view isn't dimension zero of the tensor the user wrote, so those rules don't carry over. One way through is to change the dispatch of every operator that sees one, and a cleaner way would be for PyTorch to let a new placement register its own rules.",
    "And since the pieces are unequal, so are the optimizer's work and its state. Here one rank holds half of what the others do, because 7 blocks don't divide by 4. A real buffer has thousands of units, so the imbalance is small, but someone now has to choose it."
  ],
  svg() {
    let s = "";
    s += G(raggedEnd(), OUT_L);
    s += codeBox({ m: 0, my: -254, ms: 0.78, md: 0.1 });
    s += B(80, 208, 498, 230, "", { k: "panel", r: 14, s: 0, d: 0.2, fx: "pop" });
    s += T(329, 250, "Shard(0)", { a: "middle", f: "mono", size: 26, w: 700, col: "blue-ink", s: 0, d: 0.3 });
    s += T(329, 282, "names a tensor dimension", { a: "middle", size: 20, col: "ink2", s: 0, d: 0.4 });
    s += T(108, 330, "element-wise op", { size: 19, s: 0, d: 0.6 }) + T(550, 330, "keeps it", { a: "end", size: 19, col: "green-ink", s: 0, d: 0.6 });
    s += T(108, 370, "sum over dim 0", { size: 19, s: 0, d: 0.8 }) + T(550, 370, "becomes Partial", { a: "end", size: 19, col: "green-ink", s: 0, d: 0.8 });
    s += T(108, 410, "matmul", { size: 19, s: 0, d: 1 }) + T(550, 410, "gather that operand", { a: "end", size: 19, col: "green-ink", s: 0, d: 1 });
    s += B(622, 208, 498, 230, "", { k: "panel", r: 14, s: 1, d: 0.2, fx: "pop" });
    s += T(871, 250, "RaggedShard", { a: "middle", f: "mono", size: 26, w: 700, col: "amber-ink", s: 1, d: 0.3 });
    s += T(871, 282, "names a span of memory", { a: "middle", size: 20, col: "ink2", s: 1, d: 0.4 });
    s += T(871, 334, "dim 0 of a reshaped view", { a: "middle", size: 20, s: 1, d: 0.6 });
    s += T(871, 366, "is not dim 0 of the tensor", { a: "middle", size: 20, s: 1, d: 0.7 });
    s += T(871, 414, "one new rule per operator", { a: "middle", size: 21, w: 700, col: "red", s: 1, d: 0.9 });
    s += Array.from({ length: R }, (_, g) =>
      B(286 + g * 156, 522 - RROWS[g] * 8, 128, RROWS[g] * 8, RROWS[g] + " rows", { k: g === R - 1 ? "orange" : "card", size: 18, s: 2, d: 0.3 + g * 0.1, fx: "grow-y" })).join("");
    s += T(930, 496, nf(PCT[R - 1]) + "% of the elements", { size: 19, w: 600, col: "orange-ink", s: 2, d: 0.8 });
    s += T(930, 522, "on the last rank", { size: 19, col: "ink3", s: 2, d: 0.8 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "answer", act: 5, title: "The cuts have to fall where the layout needs them",
  steps: [
    "So the uneven split was never about balance. FSDP already shards every weight evenly, and the copies around its all-gather are the price of gathering a whole group in one collective, because the result comes back ordered by rank and each weight's rows then have to be pulled back together.",
    "Shard one flat buffer instead and there's nothing to pull together, but an equal cut lands wherever the arithmetic puts it. Choosing where to cut takes a placement that names memory rather than a tensor dimension, and what that means for every operator's sharding rule is still an open question.",
    "Skipping the copies and keeping each block's scale local both need the same thing, contiguous pieces whose cut points you choose, and that's what RaggedShard gives you."
  ],
  svg() {
    const Y = [160, 300, 430];
    const take = (i, icon, head, sub) =>
      G(icon, { s: i, d: 0.2, fx: "pop" }) +
      T(250, Y[i] + 26, head, { f: "disp", size: 27, w: 700, s: i, d: 0.35 }) +
      T(250, Y[i] + 62, sub, { size: 20, col: "ink2", s: i, d: 0.55 });
    let s = "";
    const ic0 = [0, 1, 2, 3].map(g => B(120 + (g % 2) * 34, Y[0] + Math.floor(g / 2) * 34, 30, 30, "", { k: WCOL[g % NW], r: 4 })).join("");
    s += take(0, ic0, "The copies are the price of batching", "One collective for a group returns the rows ordered by rank.");
    const ic1 = B(120, Y[1] + 8, 64, 62, "?", { k: "ring-amber", r: 10, size: 30 });
    s += take(1, ic1, "What is open is the type system, not the usefulness", "A placement that names memory needs a rule in every operator.");
    const ic2 = [0, 1, 2, 3, 4, 5].map(k => B(112 + k * 18, Y[2] + 22, 16, 30, "", { k: k < 3 ? "green" : "amber", r: 3 })).join("") +
      L(112 + 54 - 3, Y[2] + 14, 112 + 54 - 3, Y[2] + 60, { col: "ink", sw: 3 });
    s += take(2, ic2, "Zero copy and a local scale want the same thing", "Contiguous pieces whose cut points you choose.");
    return s;
  }
});

/* The narration states numbers too: check each against the value computed above. */
(function checkNarration() {
  const step = (id, k) => SCENES.find(x => x.id === id).steps[k];
  const num = t => new RegExp("(^|[^\\d.])" + String(t).replace(/\./g, "\\.") + "(?![\\d]|\\.\\d)");
  const need = [
    ["shard", 0, [String(WROWS[0]), String(R), String(CH[0])]],
    ["batched", 0, [String(WROWS[0]), String(WROWS[1]), String(CH[0]), String(CH[1])]],
    ["batched", 2, [String(LOC)]],
    ["permute", 0, [String(LOC)]],
    ["permute", 1, [String(CH[0]), String(LOC)]],
    ["cost", 1, [nf(MEM)]],
    ["flat", 0, [String(WROWS[0]), String(WROWS[1]), String(WROWS[2])]],
    ["flat", 1, [String(R), String(EVEN)]],
    ["block", 1, [String(BLK), String(NB)]],
    ["block", 2, [...ECUT.map(String), String(BLK), String(SPLITB.length), String(NB)]],
    ["bits", 0, [String(BLK), String(BLK + BLK - 1), String(KEEP)]],
    ["bits", 2, [nf1(BMAX), String(KEEP), nf1(AMAX), nf(RATIO)]],
    ["bits", 3, [String(R)]],
    ["ragged", 1, [...RCUT.map(String), String(BLK), ...UNITS.map(String)]],
    ["ragged", 2, [String(NB), String(BLK), ...UNITS.map(String)]],
    ["price", 2, [String(NB), String(R)]]
  ];
  const bad = [];
  need.forEach(([id, k, ts]) => ts.forEach(t => { if (!num(t).test(step(id, k))) bad.push(id + ' ' + k + ': ' + t); }));
  const claims = [
    [WROWS.every(n => n % R === 0), 'shard-divides'],
    [TOT % BLK === 0 && NB === 7, 'whole-blocks'],
    [RM.length === TOT && WM.length === TOT, 'cells-count'],
    [new Set(RM.map(wmi)).size === TOT, 'reorder-is-a-permutation'],
    [SPLITB.length === 3 && SPLITB[0] === 1, 'three-split-blocks'],
    [RCUT.every(c => c % BLK === 0), 'ragged-cuts-aligned'],
    [UNITS.reduce((a, b) => a + b, 0) === NB && RROWS.reduce((a, b) => a + b, 0) === TOT, 'units-sum'],
    [AMAX < BMAX && RMAX.indexOf(BMAX) >= KEEP, 'split-block-max'],
    [Math.abs(MEM - 4.5) < 1e-9, 'memory-traffic'],
    [Math.abs(PCT[R - 1] * 2 - PCT[0]) < 1e-9, 'last-rank-holds-half'],
    [bx(TOT - 1) + CELL < 1180 && dstX(NW - 1) + WROWS[NW - 1] * CP < 1180, 'bar-fits'],
    [CX(R - 1) + CW < 1180 && BX0 + COUT * SC + 110 < 1180, 'columns-fit']
  ];
  claims.forEach(([ok, what]) => { if (!ok) bad.push('claim: ' + what); });
  if (bad.length) { if (typeof window === "undefined") throw new Error('narration disagrees: ' + bad.join('; ')); else console.error('narration disagrees', bad); }
})();

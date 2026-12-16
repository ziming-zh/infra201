/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["Why store only the non-zeros", "Formats built around rows", "Blocks, operations, trade-offs", "The answer"];
const RAIL = ["Setup", "Row formats", "Trade-offs", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here, and the numbers the narration says are checked. */
const must = (ok, what) => { if (!ok) throw new Error("number check failed: " + what); };
const NR = 6, NC = 8, LONG = 2;                          // the running example: 6 x 8, row 2 is the long one
const NZ = [[0, 0], [0, 1], [1, 4], [2, 0], [2, 1], [2, 2], [2, 3], [2, 5], [2, 6], [2, 7], [3, 2], [3, 3], [4, 5], [5, 7]];
const VAL = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7];
const NNZ = NZ.length;
const nzAt = (r, c) => NZ.findIndex(e => e[0] === r && e[1] === c);
const LEN = Array.from({ length: NR }, (_, r) => NZ.filter(e => e[0] === r).length);
const OFF = LEN.reduce((a, n) => (a.push(a[a.length - 1] + n), a), [0]);
const MAXL = Math.max(...LEN), MEAN = NNZ / NR, IMB = MAXL / MEAN;
const VB = 4, IB = 4;                                     // FP32 values, 32-bit indices
const DENSE = { slots: NR * NC, zeros: NR * NC - NNZ, bytes: NR * NC * VB };
const COO = { per: VB + 2 * IB, bytes: NNZ * (VB + 2 * IB) };
const CSR = { bytes: NNZ * (VB + IB) + (NR + 1) * IB };
const ELL = { w: MAXL, slots: NR * MAXL, pad: NR * MAXL - NNZ, bytes: NR * MAXL * (VB + IB) };
const HK = 2;                                             // HYB's ELL width: every row but the long one fits
const HYB = { slots: NR * HK, used: LEN.reduce((a, n) => a + Math.min(n, HK), 0) };
HYB.pad = HYB.slots - HYB.used; HYB.over = NNZ - HYB.used; HYB.bytes = HYB.slots * (VB + IB) + HYB.over * (VB + 2 * IB);
const BS = 2;                                             // BSR tiles of 2 x 2
const TILES = [];
NZ.forEach(([r, c]) => { const t = [Math.floor(r / BS), Math.floor(c / BS)]; if (!TILES.some(u => u[0] === t[0] && u[1] === t[1])) TILES.push(t); });
TILES.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const TROWS = NR / BS, TOFF = [0];
for (let br = 0; br < TROWS; br++) TOFF.push(TOFF[br] + TILES.filter(t => t[0] === br).length);
const BSR = { tiles: TILES.length, stored: TILES.length * BS * BS };
BSR.zeros = BSR.stored - NNZ; BSR.fill = NNZ / BSR.stored; BSR.bytes = BSR.stored * VB + BSR.tiles * IB + (TROWS + 1) * IB;
const BREAK = (BS * BS * VB + IB) / (BS * BS * (VB + IB));  // tile fill above which BSR beats CSR's bytes per non-zero
const per = b => (b / NNZ).toFixed(1);
const pct = f => Math.round(f * 100) + "%";
const INS = { shift: NNZ - OFF[1], bump: NR };          // add one entry at the end of row 0 in CSR
const READS = OFF.slice(0, NR);                           // CSR, one thread per row: what step 1 reads
const GROUPS = Array.from({ length: NR }, (_, r) => [0, 1].map(g => NZ.filter(e => e[0] === r && Math.floor(e[1] / 4) === g).length));
const FLOPB = 2 / (VB + IB);
must(NNZ === 14 && LEN[LONG] === 7 && MAXL === 7, "matrix");
must(DENSE.slots === 48 && DENSE.zeros === 34 && DENSE.bytes === 192, "dense");
must(FLOPB === 0.25 && COO.per === 12 && COO.bytes === 168 && VB === IB, "coo");
must(OFF.length === 7 && OFF[2] === 3 && OFF[3] === 10 && CSR.bytes === 140 && per(CSR.bytes) === "10.0", "csr");
must(INS.shift === 12 && INS.bump === 6, "insert");
must(NR * MAXL === 42 && IMB.toFixed(1) === "3.0" && READS.join() === "0,2,3,10,12,13", "warp");
must(ELL.slots === 42 && ELL.pad === 28 && ELL.bytes === 336 && per(ELL.bytes) === "24.0", "ell");
must(HYB.slots === 12 && HYB.used === 9 && HYB.pad === 3 && HYB.over === 5 && HYB.bytes === 156 && per(HYB.bytes) === "11.1", "hyb");
must(BSR.tiles === 8 && BSR.stored === 32 && BSR.zeros === 18 && BSR.bytes === 176 && pct(BSR.fill) === "44%" && BREAK === 0.625, "bsr");
must(GROUPS[LONG].join() === "4,3", "2:4");

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const kindOf = i => (NZ[i][0] === LONG ? "orange" : "blue");
const chip = (cx, cy, w, i, o = {}) => B(cx - w / 2, cy - w / 2, w, w, String(VAL[i]), { k: kindOf(i), r: w * 0.14, size: w * 0.55, f: "mono", ...o });
const ring = (x, y, w, h, col, o = {}) => P(`M${x} ${y}h${w}v${h}h${-w}Z`, { col, sw: 2.5, ...o });
/* the matrix at (X, Y) with cell c; the invisible frame fixes its box, so a move by toward() lands exactly */
function matrix(X, Y, c, o = {}, zeros = null) {
  let s = `<rect x="${X - c}" y="${Y - 0.8 * c}" width="${9.2 * c}" height="${7 * c}" fill="none"/>`;
  let d = "";
  for (let r = 0; r <= NR; r++) d += `M${X} ${Y + r * c}H${X + NC * c}`;
  for (let k = 0; k <= NC; k++) d += `M${X + k * c} ${Y}V${Y + NR * c}`;
  s += P(d, { col: "line2", sw: c / 30 });
  for (let r = 0; r < NR; r++) s += T(X - 0.5 * c, Y + (r + 0.64) * c, String(r), { size: 0.4 * c, a: "middle", f: "mono", col: r === LONG ? "orange-ink" : "ink3" });
  for (let k = 0; k < NC; k++) s += T(X + (k + 0.5) * c, Y - 0.3 * c, String(k), { size: 0.4 * c, a: "middle", f: "mono", col: "ink3" });
  NZ.forEach(([r, k], i) => { s += chip(X + (k + 0.5) * c, Y + (r + 0.5) * c, 0.88 * c, i); });
  if (zeros) for (let r = 0; r < NR; r++) for (let k = 0; k < NC; k++) if (nzAt(r, k) < 0)
    s += T(X + (k + 0.5) * c, Y + (r + 0.66) * c, "0", { size: 0.42 * c, a: "middle", f: "mono", col: "ink3", ...zeros });
  return G(s, o);
}
const toward = (a, b) => ({ mx: b[0] + 3.6 * b[2] - (a[0] + 3.6 * a[2]), my: b[1] + 2.7 * b[2] - (a[1] + 2.7 * a[2]), ms: b[2] / a[2] });
const HOME = [96, 84, 30], BIG = [170, 130, 56], TILE = [150, 140, 50];
const home = (o = {}) => matrix(...HOME, o);
/* the left column under the small matrix holds each format's numbers */
function score(big, lines, o = {}) {
  let s = T(70, 352, big, { f: "disp", size: 40, w: 750, ...o, ...(o.big || {}) });
  lines.forEach(([t, col], j) => { s += T(70, 386 + j * 30, t, { size: 18, col: col || "ink2", ...o, d: (o.d || 0) + 0.2 + j * 0.15 }); });
  return s;
}
/* COO and CSR arrays */
const AX = 420, AP = 44, AW = 40, VY = 84, CY = 134, RY = 184;
const ax = k => AX + k * AP;
const label = (y, t, o = {}) => T(AX - 12, y + 26, t, { size: 16, a: "end", f: "mono", col: "ink3", ...o });
const valArray = (o = {}) => NZ.map((_, i) => chip(ax(i) + AW / 2, VY + AW / 2, AW, i, o)).join("") + label(VY, "val", o);
const cell = (x, y, w, t, o = {}) => B(x, y, w, w, t, { k: "card", r: w * 0.14, size: w * 0.5, f: "mono", ...o });
const colArray = (o = {}) => NZ.map((e, i) => cell(ax(i), CY, AW, String(e[1]), o)).join("") + label(CY, "col", o);
const rowArray = (o = {}) => NZ.map((e, i) => cell(ax(i), RY, AW, String(e[0]), o)).join("") + label(RY, "row", o);
const offArray = (o = {}) => OFF.map((v, k) => cell(ax(k), RY, AW, String(v), { k: "blue", ...o, d: (o.d || 0) + k * 0.08 })).join("") + label(RY, "offsets", o);
const ticks = (o = {}) => OFF.map((v, k) => { const x = ax(v) - 2; return L(x, 78, x, 180, { col: "blue", sw: 1.5, dash: true, ...o, d: (o.d || 0) + k * 0.08 }) + T(x, 70, String(v), { size: 14, a: "middle", f: "mono", col: "blue-ink", ...o, d: (o.d || 0) + k * 0.08 }); }).join("");
const csrArrays = () => valArray() + colArray() + offArray() + ticks();
/* one lane per thread, one cell per step: the warp picture, which ELL turns into storage */
const LX = 470, LY = 300, LP = 40, LW = 34;
const lane = (k, r) => [LX + k * LP, LY + r * LP];
const threads = (o = {}) => Array.from({ length: NR }, (_, r) => T(LX - 14, LY + r * LP + 23, "t" + r, { size: 16, a: "end", f: "mono", col: r === LONG ? "orange-ink" : "ink2", ...o })).join("");
const work = (r, k, o = {}) => { const [x, y] = lane(k, r); return chip(x + LW / 2, y + LW / 2, LW, OFF[r] + k, o); };
const idle = (r, k, o = {}) => { const [x, y] = lane(k, r); return B(x, y, LW, LW, "", { k: "ghost", r: LW * 0.14, ...o }); };
const pad = (r, k, o = {}) => { const [x, y] = lane(k, r); return B(x, y, LW, LW, "–", { k: "tile", r: LW * 0.14, size: 16, ...o }); };
function lanes(fill, o = {}) {                            // fill: idle or pad, for the cells past each row's end
  let s = "";
  for (let r = 0; r < NR; r++) for (let k = 0; k < MAXL; k++) s += k < LEN[r] ? work(r, k, o) : fill(r, k, o);
  return s;
}
const header = (t, o = {}) => Array.from({ length: MAXL }, (_, k) => T(LX + k * LP + LW / 2, LY - 10, t(k), { size: 13, a: "middle", f: "mono", col: "ink3", ...o })).join("");
const stepHead = o => header(k => String(k + 1), o);
const slotHead = o => header(k => String(k), o);

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "What does each sparse matrix format trade off?",
  steps: [
    "A sparse matrix can be stored as COO, CSR, ELL, in blocks, or in many other formats. What does each one give up for what it gains?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["What does each", "sparse matrix format", "trade off?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the matrix, stored densely */
scene({
  id: "zeros", act: 0, title: "Most of a sparse matrix is zeros",
  steps: [
    "Real sparse matrices come from graphs and simulations, often with millions of rows, and some rows are far longer than the rest. A six by eight matrix keeps that pattern while staying small enough to count every byte. It has fourteen non-zero values, one or two in most rows, but seven in row 2.",
    "Stored densely, as a plain six by eight array, it takes forty-eight numbers, and thirty-four of them are zeros. In FP32, that's 192 bytes.",
    "Real sparse matrices are usually well over ninety-nine percent zeros, so storing them densely wastes almost every byte. A sparse format stores only the non-zeros, plus indices that say where each one sits."
  ],
  svg() {
    let s = matrix(...BIG, { s: 0, d: 0.1, fx: "rise" }, { s: 1, x: 2, d: 0.3 });
    s += T(660, 170, "6 × 8 matrix", { f: "disp", size: 30, w: 700, s: 0, d: 0.5 });
    s += T(660, 208, `${NNZ} non-zeros`, { size: 22, col: "ink2", s: 0, d: 0.7 });
    s += T(BIG[0] + 8 * BIG[2] + 18, BIG[1] + (LONG + 0.62) * BIG[2], `◀ row ${LONG}: ${LEN[LONG]} non-zeros`, { size: 20, col: "orange-ink", w: 600, s: 0, d: 1.1 });
    s += T(660, 360, `dense: all ${DENSE.slots} stored`, { size: 22, w: 600, s: 1, d: 0.2 });
    s += T(660, 394, `${DENSE.zeros} zeros (${pct(DENSE.zeros / DENSE.slots)})`, { size: 22, col: "red", s: 1, d: 0.6 });
    s += T(660, 428, `${DENSE.slots} × ${VB} B = ${DENSE.bytes} B`, { size: 20, f: "mono", col: "ink2", s: 1, d: 0.9 });
    s += T(660, 482, "real matrices: often > 99% zeros", { size: 20, col: "ink2", s: 2, d: 0.4 });
    s += T(660, 516, "→ store only the non-zeros", { size: 21, w: 600, col: "blue-ink", s: 2, d: 0.9 });
    return s;
  }
});

/* 2 · SpMV, and why bytes per non-zero matter */
scene({
  cont: true, id: "spmv", act: 0, title: "SpMV reads eight bytes for every two flops",
  steps: [
    "A format exists to serve an operation, and the most common one is SpMV, where y equals the matrix times a vector x. Each non-zero, in row i and column j, multiplies x of j and adds the product into y of i.",
    "That's two flops per non-zero, one multiply and one add. To do them, the GPU reads at least eight bytes, a four-byte value and its four-byte column index, which comes to a quarter of a flop per byte.",
    "Current GPUs can do on the order of ten or more FP32 flops for each byte they read from memory. So SpMV spends its time waiting on memory, and its speed is set by how many bytes each non-zero costs. That's the first thing a format trades."
  ],
  svg() {
    let s = matrix(...BIG, { m: 0, md: 0.2, ...toward(BIG, HOME) });
    const [gx, gy, gc] = HOME, j = 5;
    s += ring(gx + j * gc - 2, gy + LONG * gc - 2, gc + 4, gc + 4, "ink", { s: 0, d: 1.4 });
    s += T(420, 120, "y[i] += a[i][j] × x[j]", { f: "mono", size: 30, w: 600, s: 0, d: 0.9 });
    s += T(420, 162, `y[${LONG}] += ${VAL[nzAt(LONG, j)]} × x[${j}]`, { f: "mono", size: 24, col: "orange-ink", s: 0, d: 1.5 });
    s += T(420, 196, "for every non-zero (i, j)", { size: 18, col: "ink3", s: 0, d: 1.7 });
    s += B(420, 236, 320, 86, "2 flops", { k: "green", size: 26, sub: "one multiply, one add", s: 1, d: 0.2, fx: "pop" });
    s += B(780, 236, 360, 86, `≥ ${VB + IB} bytes read`, { k: "blue", size: 26, sub: `${VB} B value + ${IB} B column index`, s: 1, d: 0.6, fx: "pop" });
    s += T(780, 368, `= ${FLOPB} flop per byte`, { f: "disp", size: 26, w: 700, a: "middle", s: 1, d: 1.1 });
    s += T(600, 418, "SpMV needs", { size: 18, a: "end", col: "ink2", s: 2 });
    s += B(610, 398, FLOPB * 40, 26, "", { k: "solid-ink", r: 3, s: 2, d: 0.2, fx: "grow-x" });
    s += T(630, 418, `${FLOPB} flop/B`, { size: 18, f: "mono", s: 2, d: 0.4 });
    s += T(600, 458, "a GPU offers", { size: 18, a: "end", col: "ink2", s: 2, d: 0.5 });
    s += B(610, 438, 400, 26, "", { k: "solid-blue", r: 3, s: 2, d: 0.6, fx: "grow-x" });
    s += T(1020, 458, "~10+ flop/B", { size: 18, f: "mono", s: 2, d: 1.2 });
    s += B(420, 486, 720, 56, "memory-bound: fewer bytes per non-zero → faster", { k: "amber", size: 22, s: 2, d: 1.6, fx: "rise" });
    return s;
  }
});

/* 3 · COO */
scene({
  cont: true, id: "coo", act: 1, title: "COO stores one triple per non-zero",
  steps: [
    "The simplest format is COO, short for coordinate. For each of the fourteen non-zeros, it stores the value, its column and its row, in three separate arrays.",
    "That's three four-byte numbers per non-zero, twelve bytes each and 168 in all. In return, it's easy to build, because a new entry goes on the end.",
    "For SpMV, a kernel can give each thread one non-zero, so every thread does the same work. But seven of them add into y of 2 at the same time, so the adds need atomics, or the triples have to be sorted by row and summed one run at a time."
  ],
  svg() {
    let s = home();
    const [gx, gy, gc] = HOME, w = 0.88 * gc;
    NZ.forEach(([r, k], i) => {
      const cx = gx + (k + 0.5) * gc, cy = gy + (r + 0.5) * gc;
      s += G(chip(cx, cy, w, i), { s: 0, d: 0.2, m: 0, md: 0.4 + i * 0.07, mx: ax(i) + AW / 2 - cx, my: VY + AW / 2 - cy, ms: AW / w });
    });
    s += label(VY, "val", { s: 0, d: 0.4 });
    s += NZ.map((e, i) => cell(ax(i), CY, AW, String(e[1]), { s: 0, d: 1.3 + i * 0.07 }) + cell(ax(i), RY, AW, String(e[0]), { s: 0, d: 1.45 + i * 0.07 })).join("");
    s += label(CY, "col", { s: 0, d: 1.3 }) + label(RY, "row", { s: 0, d: 1.45 });
    s += score(`${per(COO.bytes)} B`, [[`per non-zero (3 × ${VB} B)`], [`${COO.bytes} B in all`]], { s: 1, d: 0.2 });
    s += G([VY, CY, RY].map(y => B(ax(NNZ), y, AW, AW, "", { k: "ghost", r: AW * 0.14 })).join(""), { s: 1, d: 0.9, fx: "rise" });
    s += T(ax(NNZ) + AW / 2, RY + 70, "append", { size: 18, a: "middle", col: "green-ink", w: 600, s: 1, d: 1.2 });
    const yx = (ax(OFF[LONG]) + ax(OFF[LONG + 1] - 1) + AW) / 2;
    for (let i = OFF[LONG]; i < OFF[LONG + 1]; i++)
      s += AR(ax(i) + AW / 2, RY + AW + 8, yx, 322, { col: "orange", sw: 2, hs: 10, s: 2, d: 0.3 + (i - OFF[LONG]) * 0.08 });
    s += B(yx - 60, 326, 120, 48, `y[${LONG}]`, { k: "orange", size: 22, f: "mono", s: 2, d: 1.0, fx: "pop" });
    s += T(AX, 300, "1 thread per non-zero", { size: 18, col: "ink2", s: 2 });
    s += T(yx + 80, 357, `${LEN[LONG]} adds collide`, { size: 20, w: 600, col: "orange-ink", s: 2, d: 1.3 });
    s += T(AX, 440, "→ atomic adds, or sort by row and sum each run", { size: 20, s: 2, d: 1.8 });
    return s;
  }
});

/* 4 · CSR */
scene({
  cont: true, id: "csr", act: 1, title: "CSR replaces the row array with row offsets",
  steps: [
    "Once the entries are sorted by row, COO's row array does little but repeat each row number. It reads zero, zero, one, then 2, seven times over.",
    "CSR, compressed sparse row, keeps only where each row starts. That's seven offsets for six rows, one more than the rows, so the last offset marks where the data ends.",
    "Row i holds the entries from offset i up to offset i plus one, so row 2 runs from 3 up to 10, seven entries side by side. With two numbers per non-zero and one per row, CSR takes 140 bytes, ten per non-zero, the fewest so far.",
    "The price comes when the matrix changes. Adding one entry to row 0 shifts the twelve entries after it, and adds one to six offsets."
  ],
  svg() {
    let s = home() + valArray() + colArray() + rowArray({ x: 1 });
    for (let r = 0; r < NR; r++) {
      const x1 = ax(OFF[r]) + 2, x2 = ax(OFF[r + 1] - 1) + AW - 2, y = RY + AW + 6;
      s += P(`M${x1} ${y}v7H${x2}v-7`, { col: r === LONG ? "orange" : "ink3", sw: 2, s: 0, x: 1, d: 0.4 + r * 0.15, fx: "draw" });
    }
    s += T((ax(OFF[LONG]) + ax(OFF[LONG + 1] - 1) + AW) / 2, RY + AW + 34, `row ${LONG} × ${LEN[LONG]}`, { size: 17, a: "middle", col: "orange-ink", s: 0, x: 1, d: 1.4 });
    s += offArray({ s: 1, d: 0.4, fx: "pop" }) + ticks({ s: 1, d: 1.0 });
    s += T(AX, 262, `n + 1 = ${OFF.length} offsets: where each row starts`, { size: 18, col: "blue-ink", s: 1, d: 1.7 });
    s += ring(ax(OFF[LONG]) - 5, 78, ax(OFF[LONG + 1] - 1) + AW + 5 - (ax(OFF[LONG]) - 5), 104, "orange", { s: 2, x: 3, d: 0.2 });
    s += T(AX, 298, `row ${LONG} = entries ${OFF[LONG]} … ${OFF[LONG + 1] - 1}, side by side`, { size: 18, col: "orange-ink", s: 2, x: 3, d: 0.5 });
    s += score(`${per(CSR.bytes)} B`, [["per non-zero"], [`${CSR.bytes} B in all`]], { s: 2, d: 1.0 });
    s += ring(ax(OFF[1]) - 5, 78, ax(NNZ - 1) + AW + 5 - (ax(OFF[1]) - 5), 104, "red", { s: 3, d: 0.2 });
    s += ring(ax(1) - 4, RY - 4, ax(NR) + AW + 4 - (ax(1) - 4), AW + 8, "red", { s: 3, d: 0.5 });
    s += T(AX, 298, `add 1 entry to row 0: shift ${INS.shift} entries, +1 on ${INS.bump} offsets`, { size: 18, w: 600, col: "red", s: 3, d: 0.8 });
    return s;
  }
});

/* 5 · one thread per row */
scene({
  cont: true, id: "warp", act: 1, title: "One thread per row waits for the longest row",
  steps: [
    "The natural CSR kernel gives each row its own thread. Picture a warp of six threads, one per row. A real warp has thirty-two, but six fit this matrix.",
    "Each thread loops over its own row, but the warp moves in lockstep, so it takes seven steps, as long as row 2. Of the forty-two lane-steps, only fourteen do work. That's one third, because the longest row is three times the mean.",
    "The reads are scattered too. On the first step, the six threads read entries 0, 2, 3, 10, 12 and 13, which aren't next to each other, so the loads can't be coalesced.",
    "Kernels work around this by giving a long row a whole warp, or by splitting the non-zeros evenly instead of the rows. CSR makes each row easy to find, but it leaves balancing the work to the kernel."
  ],
  svg() {
    let s = home() + csrArrays();
    s += threads({ s: 0, d: 0.3 }) + stepHead({ s: 0, d: 0.6 });
    for (let k = 0; k < MAXL; k++) for (let r = 0; r < NR; r++) s += k < LEN[r] ? work(r, k, { s: 1, d: 0.2 + k * 0.28 }) : idle(r, k, { s: 1, d: 0.2 + k * 0.28 });
    s += score(`${MAXL} steps`, [[`busy: ${NNZ} of ${NR * MAXL} lane-steps (${pct(MEAN / MAXL)})`], [`longest ÷ mean = ${MAXL} ÷ ${MEAN.toFixed(2)} = ${IMB.toFixed(1)}`, "orange-ink"]], { s: 1, d: 2.2 });
    READS.forEach((v, r) => { s += ring(ax(v) - 3, VY - 3, AW + 6, AW + 6, "orange", { s: 2, d: 0.3 + r * 0.1 }); });
    s += ring(LX - 4, LY - 4, LW + 8, (NR - 1) * LP + LW + 8, "orange", { s: 2, d: 0.2 });
    s += T(800, 330, "step 1 reads entries", { size: 19, col: "ink2", s: 2, d: 0.9 });
    s += T(800, 362, READS.join(", "), { size: 22, f: "mono", w: 600, col: "orange-ink", s: 2, d: 1.1 });
    s += T(800, 396, "not adjacent: not coalesced", { size: 19, w: 600, col: "red", s: 2, d: 1.4 });
    s += T(800, 456, "fixes in the kernel:", { size: 19, col: "ink2", s: 3, d: 0.2 });
    s += T(800, 488, "· a warp per long row", { size: 19, s: 3, d: 0.6 });
    s += T(800, 520, "· split non-zeros evenly", { size: 19, s: 3, d: 1.0 });
    return s;
  }
});

/* 6 · ELL */
scene({
  cont: true, id: "ell", act: 1, title: "ELL pads every row to the longest one",
  steps: [
    "ELL takes that idle picture and stores it. It pads every row to the length of the longest, seven, so every thread runs the same seven steps.",
    "It lays the slots out column by column, the first slot of every row, then the second, and so on. So at each step the six threads read six neighbouring slots, and every load is coalesced.",
    "The price is the padding. Forty-two slots hold fourteen non-zeros, so twenty-eight are padding, the same two thirds that sat idle in CSR. With a value and a column index in every slot, that's 336 bytes, more than the dense matrix takes."
  ],
  svg() {
    let s = home() + threads() + lanes(idle);
    s += slotHead({ s: 0, d: 0.3 });
    for (let r = 0; r < NR; r++) for (let k = LEN[r]; k < MAXL; k++) s += pad(r, k, { s: 0, d: 0.4 + (r + k) * 0.05, fx: "pop" });
    s += T(LX + 7 * LP + 10, LY + 0.6 * LP, `width ${MAXL} = longest row`, { size: 18, col: "orange-ink", s: 0, d: 1.2 });
    const SX = 420, SP = 16, SW = 14, GAP = 10, gw = NR * SP + GAP;
    s += T(SX, 76, "in memory, slot by slot:", { size: 16, col: "ink3", s: 1, d: 0.2 });
    for (let k = 0; k < MAXL; k++) {
      s += T(SX + k * gw + (NR * SP - 2) / 2, 100, "slot " + k, { size: 14, a: "middle", f: "mono", col: "ink3", s: 1, d: 0.3 + k * 0.12 });
      for (let r = 0; r < NR; r++) {
        const o = { s: 1, d: 0.3 + (k * NR + r) * 0.03, r: 2.5 };
        s += k < LEN[r] ? B(SX + k * gw + r * SP, 110, SW, 34, "", { k: kindOf(OFF[r] + k), ...o }) : B(SX + k * gw + r * SP, 110, SW, 34, "", { k: "ghost", ...o });
      }
    }
    s += ring(SX - 4, 106, NR * SP + 6, 42, "green", { s: 1, d: 1.8 });
    s += ring(LX - 4, LY - 4, LW + 8, (NR - 1) * LP + LW + 8, "green", { s: 1, d: 1.8 });
    s += T(SX, 186, "step 1: six neighbouring slots → one coalesced read", { size: 19, w: 600, col: "green-ink", s: 1, d: 2.1 });
    s += score(`${per(ELL.bytes)} B`, [["per non-zero"], [`${ELL.slots} slots, ${ELL.pad} padding (${pct(ELL.pad / ELL.slots)})`, "red"], [`${ELL.bytes} B in all`, "red"], [`dense: ${DENSE.bytes} B`]], { s: 2, d: 0.2 });
    return s;
  }
});

/* 7 · HYB */
scene({
  cont: true, id: "hyb", act: 1, title: "HYB keeps ELL narrow and sends the overflow to COO",
  steps: [
    "All that padding comes from one long row. So HYB, the hybrid format, picks a width that most rows fit in, here two, and keeps the ELL part only that wide.",
    "Row 2's five extra entries move to a small COO list, one thread per entry, and the padding past the cut is gone.",
    "Now twelve ELL slots hold nine values and three padding, and five COO triples hold the rest. That's 156 bytes, about eleven per non-zero, and the reads stay coalesced. Sliced ELL fixes the same problem another way, by padding each small group of rows only to that group's longest row."
  ],
  svg() {
    let s = home() + threads() + slotHead();
    for (let r = 0; r < NR; r++) for (let k = 0; k < MAXL; k++) {
      if (k < HK) s += k < LEN[r] ? work(r, k) : pad(r, k);
      else if (r !== LONG) s += pad(r, k, { x: 1 });
    }
    const HX = 880, HY = 310, HP = 40;
    for (let k = HK; k < MAXL; k++) {
      const [x, y] = lane(k, LONG), j = k - HK, i = OFF[LONG] + k;
      s += G(work(LONG, k), { m: 1, md: 0.2 + j * 0.1, mx: HX + j * HP - x, my: HY - y });
      s += B(HX + j * HP, HY + 40, LW, LW, String(NZ[i][1]), { k: "card", r: LW * 0.14, size: 17, f: "mono", s: 1, d: 1.3 + j * 0.06 });
      s += B(HX + j * HP, HY + 80, LW, LW, String(LONG), { k: "card", r: LW * 0.14, size: 17, f: "mono", s: 1, d: 1.4 + j * 0.06 });
    }
    s += T(HX - 12, HY + 23, "val", { size: 16, a: "end", f: "mono", col: "ink3", s: 1, d: 1.2 });
    s += T(HX - 12, HY + 63, "col", { size: 16, a: "end", f: "mono", col: "ink3", s: 1, d: 1.3 });
    s += T(HX - 12, HY + 103, "row", { size: 16, a: "end", f: "mono", col: "ink3", s: 1, d: 1.4 });
    s += T(HX, HY - 16, `COO: ${HYB.over} triples`, { size: 19, w: 600, s: 1, d: 1.1 });
    const cx = LX + HK * LP - 3;
    s += L(cx, LY - 30, cx, LY + 5 * LP + LW + 8, { col: "red", sw: 2.5, dash: true, s: 0, d: 0.4 });
    s += T(cx + 10, LY - 30, `width ${HK}`, { size: 18, w: 600, col: "red", s: 0, d: 0.6 });
    s += score(`${per(HYB.bytes)} B`, [["per non-zero"], [`ELL: ${HYB.slots} slots, ${HYB.pad} padding`], [`COO: ${HYB.over} triples`], [`${HYB.bytes} B in all`]], { s: 2, d: 0.2 });
    s += T(HX - 40, 490, "sliced ELL: pad each group", { size: 17, col: "ink2", s: 2, d: 1.4 });
    s += T(HX - 40, 516, "of rows to its own longest", { size: 17, col: "ink2", s: 2, d: 1.4 });
    return s;
  }
});

/* 8 · blocks, and 2:4 */
scene({
  cont: true, id: "bsr", act: 2, title: "Blocks trade stored zeros for dense tiles",
  steps: [
    "Block formats such as BSR take another approach. They cut the whole matrix into small dense tiles, here two by two, and keep every tile that holds a non-zero.",
    "Eight tiles qualify, and each is stored whole, four values, with one column index per tile and one offset per row of tiles. That's thirty-two values for fourteen non-zeros, so eighteen stored zeros, and 176 bytes in all.",
    "Since one index now covers four values, tiles pay off when they're full. With FP32 values, a two by two tile has to be more than five eighths full to beat CSR's eight bytes per non-zero, and these are only 44 percent full. But when the non-zeros cluster, the tiles fill up, and dense tiles can run on tensor cores.",
    "2:4 sparsity goes further. The hardware fixes the pattern, at most two non-zeros in every group of four along a row, and in return sparse tensor cores can run the math up to twice as fast. Row 2 has four and three in its two groups, so this matrix would have to be pruned to fit. That's why 2:4 is used for weights, which a model can be trained to fit."
  ],
  svg() {
    let s = matrix(...HOME, { m: 0, md: 0.2, ...toward(HOME, TILE) });
    const [X, Y, c] = TILE;
    let d = "";
    for (let k = 2; k < NC; k += 2) d += `M${X + k * c} ${Y}V${Y + NR * c}`;
    for (let r = 2; r < NR; r += 2) d += `M${X} ${Y + r * c}H${X + NC * c}`;
    s += P(d, { col: "ink3", sw: 1.5, dash: true, s: 0, x: 3, d: 1.0 });
    TILES.forEach(([br, bc], j) => { s += ring(X + 2 * bc * c - 3, Y + 2 * br * c - 3, 2 * c + 6, 2 * c + 6, "blue", { s: 0, x: 3, d: 1.3 + j * 0.1 }); });
    TILES.forEach(([br, bc]) => {
      for (let r = 2 * br; r < 2 * br + 2; r++) for (let k = 2 * bc; k < 2 * bc + 2; k++)
        if (nzAt(r, k) < 0) s += T(X + (k + 0.5) * c, Y + (r + 0.66) * c, "0", { size: 0.42 * c, a: "middle", f: "mono", col: "red", w: 700, s: 1, x: 3, d: 0.2 });
    });
    const SX = 640, TP = 62, MC = 24;
    s += T(SX, 136, "values, tile by tile", { size: 16, col: "ink3", s: 1, x: 3, d: 0.4 });
    TILES.forEach(([br, bc], j) => {
      let t = "";
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const i = nzAt(2 * br + a, 2 * bc + b), x = SX + j * TP + b * MC, y = 148 + a * MC;
        t += i >= 0 ? chip(x + MC / 2, y + MC / 2, MC - 2, i) : B(x + 1, y + 1, MC - 2, MC - 2, "0", { k: "red", r: 3, size: 13, f: "mono" });
      }
      s += G(t, { s: 1, x: 3, d: 0.4 + j * 0.08, fx: "pop" });
      s += cell(SX + j * TP, 212, 2 * MC, String(bc), { s: 1, x: 3, d: 1.0 + j * 0.05 });
    });
    TOFF.forEach((v, j) => { s += cell(SX + j * TP, 270, 2 * MC, String(v), { k: "blue", s: 1, x: 3, d: 1.4 + j * 0.05 }); });
    s += T(SX - 12, 242, "col", { size: 16, a: "end", f: "mono", col: "ink3", s: 1, x: 3, d: 1.0 });
    s += T(SX - 12, 300, "offsets", { size: 16, a: "end", f: "mono", col: "ink3", s: 1, x: 3, d: 1.4 });
    s += T(SX, 362, `${BSR.stored} values for ${NNZ} non-zeros: ${BSR.zeros} zeros`, { size: 20, s: 1, x: 3, d: 1.8 });
    s += T(SX, 394, `${BSR.bytes} B in all · ${per(BSR.bytes)} B per non-zero`, { size: 20, w: 600, s: 1, x: 3, d: 2.1 });
    s += T(SX, 444, `beats CSR only above ${(BREAK * 100).toFixed(1)}% full`, { size: 20, s: 2, x: 3, d: 0.3 });
    s += T(SX, 476, `these tiles: ${pct(BSR.fill)} full`, { size: 20, w: 600, col: "red", s: 2, x: 3, d: 0.9 });
    s += T(SX, 516, "full tiles → tensor cores", { size: 20, w: 600, col: "green-ink", s: 2, x: 3, d: 1.6 });
    GROUPS.forEach((g, r) => {
      g.forEach((n, j) => {
        const e = n > 2 ? -4 : 3;
        s += ring(X + 4 * j * c + e, Y + r * c + e, 4 * c - 2 * e, c - 2 * e, n > 2 ? "red" : "green", { sw: n > 2 ? 3.5 : 2, s: 3, d: 0.3 + r * 0.08 });
      });
      s += T(X + NC * c + 42, Y + (r + 0.62) * c, g.join(" | "), { size: 17, a: "middle", f: "mono", w: 600, col: g.some(n => n > 2) ? "red" : "ink3", s: 3, d: 0.5 + r * 0.08 });
    });
    s += T(SX, 170, "2:4 sparsity", { f: "disp", size: 30, w: 700, s: 3, d: 0.2 });
    s += T(SX, 210, "≤ 2 non-zeros in every 4 along a row", { size: 20, s: 3, d: 0.5 });
    s += T(SX, 250, "up to 2× tensor-core math", { size: 20, col: "green-ink", s: 3, d: 0.9 });
    s += T(SX, 320, `row ${LONG}: ${GROUPS[LONG][0]} and ${GROUPS[LONG][1]} → must be pruned`, { size: 20, w: 600, col: "red", s: 3, d: 1.4 });
    s += T(SX, 360, "used for weights trained to fit", { size: 20, col: "ink2", s: 3, d: 1.9 });
    return s;
  }
});

/* 9 · the operation */
scene({
  cont: true, id: "ops", act: 2, title: "The operation decides which costs matter",
  steps: [
    "Which format wins also depends on the operation. In SpMV, each stored byte is used once, so the format with the fewest bytes per non-zero wins, CSR or HYB, or ELL when the rows are even.",
    "In SpMM, the matrix times a dense matrix with k columns, each non-zero is used k times. So its index is paid for once and spread over k times the work, and dense tiles can feed tensor cores, which is where block formats pay off.",
    "To multiply by the transpose, CSR's rows become columns, so threads would scatter into y with atomics unless the matrix is converted first, while COO only swaps its row and column arrays. And while a matrix is being built entry by entry, COO's cheap appends win, and the finished matrix is converted to CSR."
  ],
  svg() {
    let s = matrix(...TILE, { m: 0, md: 0.2, ...toward(TILE, HOME) });
    [["SpMV · y = A·x", "each stored byte is read once, for 2 flops", "favours fewest bytes: CSR, HYB; ELL if rows are even"],
     ["SpMM · Y = A·X, X with k columns", "each non-zero is used k times: its index is paid once", "favours dense tiles on tensor cores: BSR, blocked ELL"],
     ["transpose · Aᵀ·x", "CSR's rows become columns: scatter with atomics, or convert", "COO: swap the row and col arrays"]
    ].forEach(([t, a, b], i) => {
      const y = 64 + i * 160;
      s += G(B(400, y, 750, 140, "", { k: "card", r: 14 }) + T(426, y + 44, t, { f: "mono", size: 22, w: 600 }) +
        T(426, y + 82, a, { size: 19, col: "ink2" }) + T(426, y + 116, b, { size: 19, w: 600, col: "green-ink" }), { s: i, d: i ? 0.1 : 1.0, fx: "rise" });
    });
    s += T(70, 340, "building a matrix:", { size: 18, col: "ink2", s: 2, d: 1.2 });
    s += T(70, 370, "append in COO,", { size: 18, w: 600, s: 2, d: 1.4 });
    s += T(70, 400, "convert to CSR once", { size: 18, w: 600, s: 2, d: 1.6 });
    return s;
  }
});

/* 10 · side by side */
const ROWS = [
  ["dense", (DENSE.bytes / NNZ).toFixed(1), String(DENSE.zeros), "yes", "in place"],
  ["COO", per(COO.bytes), "0", "yes", "append"],
  ["CSR", per(CSR.bytes), "0", "no", `shift ${INS.shift}`],
  ["ELL", per(ELL.bytes), String(ELL.pad), "yes", "into padding"],
  ["HYB", per(HYB.bytes), String(HYB.pad), "yes", "append to COO"],
  ["BSR", per(BSR.bytes), String(BSR.zeros), "yes", "fill or add a tile"]
];
const BEST = Math.min(...ROWS.map(r => +r[1])), WORST = Math.max(...ROWS.map(r => +r[1]));
scene({
  cont: true, id: "compare", act: 2, title: "Every format pays for the long row somewhere",
  steps: [
    "Here are the formats side by side for this matrix. CSR stores the fewest bytes, ten per non-zero, and ELL stores the most because of its padding, while BSR's tiles carry eighteen zeros.",
    "But bytes are only one column. COO and ELL read memory in order, and CSR's one-thread-per-row kernel doesn't. When an entry is added, COO appends it, while CSR shifts everything after it.",
    "And row 2, three times as long as the mean row, costs something in every format. COO pays in atomics and CSR in idle threads, while ELL pays in padding and HYB in a second structure."
  ],
  svg() {
    let s = home();
    const CXS = [600, 760, 915, 1070], top = 96;
    s += T(70, 330, "FP32 values,", { size: 17, col: "ink3", s: 0, d: 0.3 }) + T(70, 356, "32-bit indices", { size: 17, col: "ink3", s: 0, d: 0.3 });
    ["B / non-zero", "stored zeros", "coalesced", "add an entry"].forEach((h, j) => {
      s += T(CXS[j], top, h, { size: 16, a: "middle", col: "ink3", s: j < 2 ? 0 : 1, d: 0.2 });
    });
    ROWS.forEach((row, i) => {
      const y = 140 + i * 52;
      s += L(400, y - 30, 1150, y - 30, { col: "line", sw: 1, s: 0, d: 0.1 + i * 0.08 });
      s += T(410, y, row[0], { f: "mono", size: 21, w: 600, col: i ? "ink" : "ink3", s: 0, d: 0.2 + i * 0.1 });
      const bc = +row[1] === BEST ? "green-ink" : +row[1] === WORST ? "red" : i ? "ink" : "ink3";
      s += T(CXS[0], y, row[1], { f: "mono", size: 21, w: 600, a: "middle", col: bc, s: 0, d: 0.4 + i * 0.1 });
      s += T(CXS[1], y, row[2], { f: "mono", size: 21, a: "middle", col: row[2] === "0" ? "ink" : "red", s: 0, d: 0.6 + i * 0.1 });
      s += T(CXS[2], y, row[3], { size: 20, a: "middle", col: row[3] === "no" ? "red" : "green-ink", w: 600, s: 1, d: 0.2 + i * 0.1 });
      s += T(CXS[3], y, row[4], { size: 19, a: "middle", col: row[0] === "CSR" ? "red" : "ink", s: 1, d: 0.5 + i * 0.1 });
    });
    s += T(70, 452, `row ${LONG} = ${IMB.toFixed(0)} × the mean row`, { size: 18, w: 600, col: "orange-ink", s: 2, d: 0.2 });
    s += T(70, 480, "costs:", { size: 18, col: "ink2", s: 2, d: 0.3 });
    [["COO", "atomics"], ["CSR", "idle threads"], ["ELL", "padding"], ["HYB", "a COO tail"]].forEach(([f, c], j) => {
      s += B(400 + j * 190, 448, 178, 62, f, { k: "orange", size: 19, sub: c, f: "mono", s: 2, d: 0.5 + j * 0.25, fx: "pop" });
    });
    return s;
  }
});

/* 11 · the answer */
scene({
  id: "takeaways", act: 3, title: "Choose by your matrix and your operation",
  steps: [
    "So what does each format trade? Each one wins on some of the table's columns, like fewer bytes, reads in order or cheap updates, and loses others. None of them wins on everything.",
    "Which one to choose depends on the matrix and the operation. For SpMV on uneven rows, CSR or HYB keep the bytes down, and ELL works when the rows are even. Blocks pay off when the non-zeros cluster or the operation is SpMM, and COO is the one to build a matrix in.",
    "Two numbers from your own matrix show where each format will pay, so measure them before you choose. One is the bytes per non-zero of each candidate, and the other is the longest row divided by the mean."
  ],
  svg() {
    let s = "";
    [
      ["No format wins everywhere.", "Each gains on bytes, balance or read order, and pays elsewhere.", "orange"],
      ["Pick by the sparsity pattern and the operation.", "SpMV: fewest bytes. SpMM: dense tiles. Building: COO, then convert.", "green"],
      ["Measure your own matrix first.", "Bytes per non-zero, and the longest row ÷ the mean row.", "blue"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

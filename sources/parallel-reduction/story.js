/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The naive sum and its cost", "Three fixes inside a block", "Across blocks", "The answer"];
const RAIL = ["Naive", "Block", "Grid", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here, and the numbers the narration says are checked. */
const must = (ok, what) => { if (!ok) throw new Error("number check failed: " + what); };
const fmtN = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const N = 2 ** 24, FB = 4, BYTES = N * FB;                 // the running example: 2^24 FP32 values
const MB = BYTES / 1e6, BW = 3e12, FLOOR_US = BYTES / BW * 1e6; // an assumed 3 TB/s of memory bandwidth
const BT = 256, WARP = 32, WPB = BT / WARP;                // threads per block, lanes per warp, warps per block
const ROUNDS = Math.log2(BT), SYNC_NAIVE = ROUNDS + 1;     // one barrier after the load, one per round
const ADDS = BT - 1, BUSY = ADDS / (ROUNDS * BT);
const PASSES = [];                                         // naive: one block per 256 values, again and again
for (let n = N; n > 1; n = Math.ceil(n / BT)) PASSES.push(Math.ceil(n / BT));
const NAIVE = { syncs: SYNC_NAIVE * PASSES.reduce((a, b) => a + b, 0), writes: PASSES.reduce((a, b) => a + b, 0), launches: PASSES.length };
const GRID = 1024, THREADS = GRID * BT, VEC = 4;           // fix 1: a grid that fills the GPU, 128-bit loads
const PER_THREAD = N / THREADS, LOADS = PER_THREAD / VEC, PER_BLOCK = N / GRID, WARP_BYTES = WARP * VEC * FB;
const FIX1 = { syncs: SYNC_NAIVE * (GRID + 1), writes: GRID + 1, launches: 2 };
const SHFL = Math.log2(WARP), OFFS = Array.from({ length: SHFL }, (_, k) => WARP >> (k + 1));
const FIX3 = { syncs: 1 * (GRID + 1), writes: GRID + 1, launches: 2 };
/* four block sums, added in different orders in FP32 */
const PART = [8152.27, 8206.23, 8179.03, 8176.80].map(Math.fround);
const add32 = (a, b) => Math.fround(a + b);
const inOrder = o => o.reduce((s, i) => add32(s, PART[i]), 0);
const ORD1 = [0, 1, 2, 3], ORD2 = [3, 2, 1, 0];
const RUN1 = inOrder(ORD1), RUN2 = inOrder(ORD2), TREE = add32(add32(PART[0], PART[1]), add32(PART[2], PART[3]));
const bits = f => { const b = new Float32Array([f]); return "0x" + new Uint32Array(b.buffer)[0].toString(16).toUpperCase(); };
must(N === 16777216 && MB.toFixed(0) === "67" && FLOOR_US.toFixed(0) === "22", "input");
must(PASSES.join() === "65536,256,1" && SYNC_NAIVE === 9 && ROUNDS === 8 && ADDS === 255 && Math.round(BUSY * 100) === 12, "naive block");
must(NAIVE.syncs === 592137 && NAIVE.writes === 65793 && NAIVE.launches === 3, "naive totals");
must(THREADS === 262144 && PER_THREAD === 64 && LOADS === 16 && WARP_BYTES === 512 && PER_BLOCK === 16384, "grid-stride");
must(FIX1.syncs === 9225 && FIX1.writes === 1025, "fix 1 totals");
must(SHFL === 5 && OFFS.join() === "16,8,4,2,1" && WPB === 8 && FIX3.syncs === 1025, "shuffles");
must(RUN1 !== RUN2 && TREE === RUN2 && bits(RUN1) === "0x46FF94A8" && bits(RUN2) === "0x46FF94A9", "order");

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const SX = 60, SWD = 1080, SH = 44, STRIP_Y = 220, HOME_Y = 64;
function strip(y, o = {}) {                                // the input array
  let d = "";
  for (let k = 1; k < 64; k++) d += `M${SX + k * SWD / 64} ${y + 10}V${y + SH - 10}`;
  return G(B(SX, y, SWD, SH, "", { k: "blue", r: 6 }) + P(d, { col: "blue", sw: 1 }), o);
}
const atHome = (o = {}) => strip(HOME_Y, o);
/* the naive block's tree: one bar per round, a barrier under each */
const FC = 400, FW = 640, FY = 182, FP = 38, FH = 22;
const fy = r => FY + r * FP;
const roundLabel = r => r === 0 ? `load ${BT} values` : `round ${r} · ${BT >> r} ${BT >> r > 1 ? "adds" : "add"}`;
function funnel(o = {}, at = () => ({})) {
  let s = `<rect x="60" y="160" width="860" height="360" fill="none"/>`;
  for (let r = 0; r <= ROUNDS; r++) {
    const w = Math.max(FW / 2 ** r, 3), y = fy(r) + FH + 8;
    s += B(FC - w / 2, fy(r), w, FH, "", { k: r ? "green" : "blue", r: 4, ...at(r, 0) });
    s += L(FC - FW / 2, y, FC + FW / 2, y, { col: "red", sw: 2, dash: true, ...at(r, 1) });
    s += T(FC + FW / 2 + 20, fy(r) + 17, roundLabel(r), { size: 16, col: "ink2", ...at(r, 2) });
  }
  return G(s, o);
}
const THUMB = { mx: 215 - 490, my: 205 - 340, ms: 0.36 };   // the funnel's frame, shrunk into the top-left corner
const thumb = () => `<g transform="translate(${490 + THUMB.mx - THUMB.ms * 490} ${340 + THUMB.my - THUMB.ms * 340}) scale(${THUMB.ms})">${funnel()}</g>`;
/* the tally on the right, for the whole sum */
const TROWS = ["barriers", "partial writes", "launches", "input read"];
const tallyPanel = (o = {}) => B(880, 130, 270, 300, "", { k: "panel", r: 14, ...o }) + T(900, 160, "for the whole sum", { size: 16, col: "ink3", ...o }) +
  TROWS.map((t, j) => T(900, 194 + j * 62, t, { size: 17, col: "ink2", ...o })).join("");
const tvals = v => [v.syncs, v.writes, v.launches];
function tallyVals(v, o = {}, live = false) {
  return tvals(v).map((n, j) => live ? T(900, 224 + j * 62, "0", { f: "mono", size: 26, w: 600, count: n, ...o, d: (o.d || 0) + j * 0.2 })
    : T(900, 224 + j * 62, fmtN(n), { f: "mono", size: 26, w: 600, ...o })).join("") +
    T(900, 224 + 3 * 62, "once", { f: "mono", size: 26, w: 600, col: "green-ink", ...o });
}
const tally = (v, o = {}) => tallyPanel(o) + tallyVals(v, o);
/* the warp's shuffles: one row of 32 lanes per step */
const LX0 = 140, LP = 22, LW = 20, RY0 = 150, RP = 66, RH = 26;
const lx = i => LX0 + i * LP, ry = k => RY0 + k * RP;
function shuffles(o = {}, at = () => ({})) {
  let s = `<rect x="100" y="118" width="760" height="400" fill="none"/>`;
  s += T(LX0, 136, "__shfl_down_sync(mask, v, offset)", { f: "mono", size: 17, col: "ink2", ...at(0) });
  for (let k = 0; k <= SHFL; k++) {
    const act = WARP >> k;
    let row = "";
    for (let i = 0; i < WARP; i++) row += B(lx(i), ry(k), LW, RH, "", { k: i < act ? (k === SHFL ? "orange" : k ? "green" : "blue") : "tile", r: 3 });
    s += G(row, at(k));
    if (k < SHFL) {
      let d = "";
      for (let i = 0; i < act / 2; i++) d += `M${lx(i + act / 2) + LW / 2} ${ry(k) + RH}L${lx(i) + LW / 2} ${ry(k + 1)}`;
      s += P(d, { col: "blue", sw: 1.2, ...at(k + 1) });
      s += T(LX0 - 14, (ry(k) + RH + ry(k + 1)) / 2 + 6, "+" + OFFS[k], { size: 16, a: "end", f: "mono", w: 600, col: "blue-ink", ...at(k + 1) });
    }
  }
  return G(s, o);
}
const WBX = 60, WBP = 98, WBW = 86, WBY = 160, WBH = 64;  // the block's eight warps
const SLOT_Y = 300;

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "How do you cut the syncs and memory traffic of a parallel sum on a GPU?",
  steps: [
    "Summing an array is the simplest parallel job on a GPU, and the naive way to do it stops at a barrier after every step and writes tens of thousands of partial sums. How do you cut those syncs, and that memory traffic?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["How do you cut the syncs", "and memory traffic of a", "parallel sum on a GPU?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the input, and the floor */
scene({
  id: "input", act: 0, title: "Memory sets the speed of the sum",
  steps: [
    "Computing a loss or a norm ends the same way, with one large array added up into a single number. Say the array holds N floats, where N is two to the twenty-fourth, about 16.8 million. At four bytes each, that's 67 megabytes.",
    "Each float is read once and used in one add, which is a quarter of an add per byte. Current GPUs can do on the order of ten or more FP32 operations for every byte they read, so the adds are nearly free, and the sum waits on memory.",
    "So the fastest possible sum reads 67 megabytes once. At three terabytes per second, about what a recent data-center GPU reaches, that takes about 22 microseconds, and every barrier, extra write and extra launch adds time on top."
  ],
  svg() {
    let s = strip(STRIP_Y, { s: 0, d: 0.2, fx: "grow-x" });
    s += T(SX, STRIP_Y - 24, `N = 2²⁴ = ${fmtN(N)} floats`, { f: "disp", size: 28, w: 700, s: 0, d: 0.7 });
    s += T(SX + SWD, STRIP_Y - 24, `× ${FB} B = ${MB.toFixed(0)} MB`, { f: "disp", size: 28, w: 700, a: "end", s: 0, d: 1.1 });
    s += T(SX, STRIP_Y + SH + 26, "x[0]", { f: "mono", size: 17, col: "ink3", s: 0, d: 0.7 });
    s += T(SX + SWD, STRIP_Y + SH + 26, "x[N−1]", { f: "mono", size: 17, a: "end", col: "ink3", s: 0, d: 0.7 });
    s += B(SX, 330, 500, 90, `1 add per ${FB}-byte float`, { k: "green", size: 24, sub: `${1 / FB} add per byte`, s: 1, d: 0.2, fx: "pop" });
    s += B(640, 330, 500, 90, "GPU: ~10+ flops per byte", { k: "blue", size: 24, sub: "of memory bandwidth", s: 1, d: 0.7, fx: "pop" });
    s += B(SX, 450, SWD, 70, `floor: read ${MB.toFixed(0)} MB once · at ${BW / 1e12} TB/s ≈ ${FLOOR_US.toFixed(0)} µs`, { k: "amber", size: 24, s: 2, d: 0.2, fx: "rise" });
    return s;
  }
});

/* 2 · the naive block */
scene({
  cont: true, id: "tree", act: 0, title: "Each block adds in a tree, one barrier per round",
  steps: [
    "The naive kernel splits the array across blocks of 256 threads, which takes 65,536 blocks. Each thread loads one float into the block's shared memory, then the block waits at a barrier, __syncthreads, until every value is in place.",
    "Then it adds in a tree. In each round, half of the remaining threads add two values each, and the block waits at a barrier before the next round starts, so 256 values take eight rounds.",
    "That's nine barriers per block, one after the load and one per round. Most threads sit idle, too, since 255 adds spread over eight rounds of 256 threads keep only 12 percent of them busy. At the end, thread 0 writes the block's sum to global memory."
  ],
  svg() {
    let s = strip(STRIP_Y, { m: 0, md: 0.1, my: HOME_Y - STRIP_Y });
    s += B(SX + 2, HOME_Y - 4, 12, SH + 8, "", { k: "orange", r: 3, s: 0, d: 1.0, fx: "pop" });
    s += L(SX + 2, HOME_Y + SH + 4, FC - FW / 2, fy(0), { col: "orange", sw: 1.5, dash: true, s: 0, d: 1.2 }) + L(SX + 14, HOME_Y + SH + 4, FC + FW / 2, fy(0), { col: "orange", sw: 1.5, dash: true, s: 0, d: 1.2 });
    s += T(740, 150, `1 block = ${BT} floats · ${fmtN(PASSES[0])} blocks`, { size: 18, w: 600, col: "orange-ink", s: 0, d: 1.2 });
    s += funnel({}, (r, kind) => ({ s: r ? 1 : 0, d: r ? 0.3 + (r - 1) * 0.45 + kind * 0.2 : 1.5 + kind * 0.3 }));
    s += L(960, fy(0) + FH + 8, 990, fy(0) + FH + 8, { col: "red", sw: 2, dash: true, s: 0, d: 2.0 }) + T(998, fy(0) + FH + 14, "__syncthreads()", { f: "mono", size: 16, col: "red", s: 0, d: 2.0 });
    s += T(960, 330, "0", { f: "disp", size: 44, w: 750, col: "red", count: SYNC_NAIVE, s: 2, d: 0.2 });
    s += T(960, 358, "barriers per block", { size: 17, col: "ink2", s: 2, d: 0.3 });
    s += T(960, 420, `${Math.round(BUSY * 100)}%`, { f: "disp", size: 44, w: 750, col: "orange-ink", s: 2, d: 0.8 });
    s += T(960, 448, "of threads busy", { size: 17, col: "ink2", s: 2, d: 0.9 });
    s += T(FC, fy(ROUNDS) + FH + 34, "thread 0 writes the block's sum", { size: 17, a: "middle", w: 600, col: "amber-ink", s: 2, d: 1.4 });
    return s;
  }
});

/* 3 · which threads stay active */
scene({
  cont: true, id: "lanes", act: 0, title: "Which threads stay active decides how the warps run",
  steps: [
    "Look closer at round one, where 128 threads add. With interleaved addressing, the active threads are every second thread, and in the next round every fourth. So all eight warps keep running with half their lanes idle, because the branch diverges inside every warp.",
    "Packing the active threads together while the data stays interleaved trades that for bank conflicts, with threads hitting the same shared-memory banks. Sequential addressing fixes both. Thread t adds values t and t plus 128, so four warps are full, four have nothing to do, and neighbouring threads read neighbouring words."
  ],
  svg() {
    let s = atHome() + funnel({ m: 0, md: 0.2, ...THUMB });
    s += T(SX, 300, `zoom: round 1, ${BT / 2} adds`, { size: 17, col: "ink2", s: 0, d: 1.2 });
    const panel = (y0, title, on, o) => {
      let p = T(470, y0 - 12, title, { size: 18, w: 600, ...o });
      for (let w = 0; w < WPB; w++) {
        let row = "";
        for (let l = 0; l < WARP; l++) row += B(520 + l * 11, y0 + w * 20, 9, 14, "", { k: on(w * WARP + l) ? "solid-blue" : "tile", r: 2 });
        p += T(510, y0 + w * 20 + 12, "w" + w, { size: 12, a: "end", f: "mono", col: "ink3", ...o }) + G(row, { ...o, d: (o.d || 0) + w * 0.06 });
      }
      return p;
    };
    s += panel(178, "interleaved: threads 0, 2, 4 … add", t => t % 2 === 0, { s: 0, d: 1.0 });
    s += T(895, 232, `${WPB} warps run,`, { size: 18, s: 0, d: 1.8 }) + T(895, 256, "each half idle", { size: 18, w: 600, col: "red", s: 0, d: 1.9 });
    s += T(895, 296, "packed instead:", { size: 18, s: 1, d: 0.2 }) + T(895, 320, "bank conflicts", { size: 18, w: 600, col: "red", s: 1, d: 0.4 });
    s += panel(388, `sequential: threads 0 … ${BT / 2 - 1} add`, t => t < BT / 2, { s: 1, d: 0.8 });
    s += T(895, 440, `${WPB / 2} full warps,`, { size: 18, s: 1, d: 1.6 }) + T(895, 464, `${WPB / 2} warps skip`, { size: 18, w: 600, col: "green-ink", s: 1, d: 1.7 });
    s += T(895, 504, "no bank conflicts", { size: 18, w: 600, col: "green-ink", s: 1, d: 2.0 });
    return s;
  }
});

/* 4 · the other passes */
scene({
  cont: true, id: "passes", act: 0, title: "65,536 partial sums need two more launches",
  steps: [
    "Now step back to the whole array. Each of the 65,536 blocks writes one partial sum to global memory.",
    "Those partial sums need adding up too, so a second launch runs 256 blocks, and a third runs one. Each launch costs on the order of microseconds before any work starts, which matters next to a floor of 22 microseconds.",
    "Altogether that's three launches, 65,793 partial writes and 592,137 barriers. The input is already read only once, so everything else the naive kernel does is overhead on top of that read."
  ],
  svg() {
    let s = atHome() + thumb();
    const xs = [60, 345, 630], labels = [`${fmtN(PASSES[0])} partials`, `${fmtN(PASSES[1])} partials`, "1 sum"];
    xs.forEach((x, j) => {
      const o = j ? { s: 1, d: 0.3 + (j - 1) * 0.9 } : { s: 0, d: 0.9 };
      s += B(x, 330, 220, 84, labels[j], { k: j === 2 ? "green" : "amber", size: 23, sub: `launch ${j + 1} · ${fmtN(PASSES[j])} block${PASSES[j] > 1 ? "s" : ""}`, ...o, fx: "pop" });
      if (j) s += AR(xs[j - 1] + 226, 372, x - 6, 372, { col: "ink2", sw: 2, ...o, d: o.d - 0.2 });
    });
    s += AR(215, 282, 170, 326, { col: "amber", sw: 2, s: 0, d: 0.5 });
    s += T(234, 306, "1 partial per block", { size: 17, col: "amber-ink", s: 0, d: 0.6 });
    s += T(60, 470, `each launch: on the order of µs · the floor: ${FLOOR_US.toFixed(0)} µs`, { size: 18, col: "ink2", s: 1, d: 2.2 });
    s += tallyPanel({ s: 2, d: 0.1, fx: "rise" }) + tallyVals(NAIVE, { s: 2, d: 0.5 }, true);
    return s;
  }
});

/* 5 · fix 1: more work per thread */
scene({
  cont: true, id: "gridstride", act: 1, title: "Each thread first sums 64 floats on its own",
  steps: [
    "The first fix gives each thread more work. Launch only enough blocks to fill the GPU, here 1,024, and let each thread walk the array in steps the size of the whole grid.",
    "With 128-bit loads, each thread reads four floats per instruction, and a warp reads 512 bytes in a row, so every load is coalesced. Sixteen loads give each thread 64 floats, which it sums in a register, and the input is still read exactly once.",
    "Now the tree runs once per block, over 16,384 values instead of 256. That alone cuts the barriers to 9,225 and the partial writes to 1,025, in two launches."
  ],
  svg() {
    let s = atHome() + tallyPanel() + tallyVals(NAIVE, { x: 2 }) + tallyVals(FIX1, { s: 2, d: 0.6 }, true);
    let d = "";
    for (let k = 1; k < LOADS; k++) d += `M${SX + k * SWD / LOADS} ${HOME_Y - 6}V${HOME_Y + SH + 6}`;
    s += P(d, { col: "ink", sw: 2, s: 0, d: 0.3 });
    for (let k = 0; k < LOADS; k++) s += B(SX + k * SWD / LOADS + 2, HOME_Y + 4, 6, SH - 8, "", { k: "solid-ink", r: 1, s: 0, d: 0.8 + k * 0.06 });
    s += T(SX, HOME_Y + SH + 26, `thread 0 reads once per sweep: ${LOADS} sweeps`, { size: 17, w: 600, s: 0, d: 1.3 });
    s += T(SX, 196, `${fmtN(GRID)} blocks × ${BT} threads = ${fmtN(THREADS)} threads`, { size: 22, w: 600, s: 0, d: 1.6 });
    for (let t = 0; t < 8; t++) s += B(SX + t * 80, 226, 76, 60, "t" + t, { k: t ? "blue" : "solid-ink", size: 20, f: "mono", sub: `${VEC * FB} B`, s: 1, d: 0.2 + t * 0.08, fx: "pop" });
    s += T(SX + 8 * 80 + 16, 264, `… t${WARP - 1}`, { size: 20, f: "mono", col: "ink3", s: 1, d: 0.9 });
    s += P(`M${SX} 298v8H${SX + 760}v-8`, { col: "green", sw: 2, s: 1, d: 1.0, fx: "draw" });
    s += T(SX, 334, `one warp: ${WARP} × ${VEC * FB} B = ${WARP_BYTES} B in a row → coalesced`, { size: 19, w: 600, col: "green-ink", s: 1, d: 1.3 });
    s += T(SX, 380, `${LOADS} loads × ${VEC} floats = ${PER_THREAD} floats per thread, summed in a register`, { size: 19, s: 1, d: 1.8 });
    s += T(SX, 410, "input still read exactly once", { size: 19, w: 600, col: "green-ink", s: 1, d: 2.1 });
    s += B(SX, 450, 780, 64, `the tree runs once per ${fmtN(PER_BLOCK)} values, not per ${BT}`, { k: "amber", size: 22, s: 2, d: 0.1, fx: "rise" });
    return s;
  }
});

/* 6 · fix 2: shuffles */
scene({
  cont: true, id: "shuffle", act: 1, title: "A warp sums 32 registers in five shuffles",
  steps: [
    "The second fix does the top of the tree in registers. Each thread now holds one sum, and a shuffle lets a lane read a register from another lane in the same warp. With an offset of 16, lane i adds the value held by lane i plus 16.",
    "Then come offsets 8, 4, 2 and 1, and after five shuffles, lane 0 holds the sum of the whole warp. That needed no shared memory and no block-wide barrier, because the lanes of a warp exchange registers directly."
  ],
  svg() {
    let s = atHome() + tally(FIX1);
    s += shuffles({}, k => k <= 1 ? { s: 0, d: 0.3 + k * 0.7 } : { s: 1, d: (k - 2) * 0.5 });
    s += T(LX0, 544, `${SHFL} shuffles · registers only · no shared memory · no barrier`, { size: 18, w: 600, col: "green-ink", s: 1, d: 2.0 });
    s += T(lx(0) + LW + 10, ry(SHFL) + 19, "lane 0: the warp's sum", { size: 17, w: 600, col: "orange-ink", s: 1, d: 1.8 });
    return s;
  }
});

/* 7 · fix 3: one slot per warp */
scene({
  cont: true, id: "slots", act: 1, title: "One slot per warp, one barrier per block",
  steps: [
    "The third fix combines the warps. Each of the block's eight warps ends with one sum in lane 0 and writes it to its own slot in shared memory, so the block shares eight values instead of 256.",
    "One __syncthreads makes sure all eight slots are written. Then warp 0 reads them and shuffles once more, and thread 0 writes the block's sum to global memory, once.",
    "So each block now waits at one barrier instead of nine. That's 1,025 barriers for the whole sum, and still 1,025 partial writes."
  ],
  svg() {
    let s = atHome() + tallyPanel() + tallyVals(FIX1, { x: 2 }) + tallyVals(FIX3, { s: 2, d: 0.4 }, true);
    s += shuffles({ m: 0, md: 0.2, mx: WBX + WBW / 2 - 480, my: WBY + WBH / 2 - 318, ms: WBW / 760 });
    for (let w = 0; w < WPB; w++) {
      const x = WBX + w * WBP, o = { s: 0, d: 1.0 + w * 0.08 };
      s += B(x, WBY, WBW, WBH, "warp " + w, { k: "card", size: 17, f: "mono", ...o, fx: "pop" });
      s += AR(x + WBW / 2, WBY + WBH + 4, x + WBW / 2, SLOT_Y - 4, { col: "green", sw: 2, ...o, d: o.d + 0.5 });
      s += B(x + 13, SLOT_Y, 60, 40, "Σ" + w, { k: "green", size: 17, f: "mono", ...o, d: o.d + 0.8, fx: "pop" });
    }
    s += T(SX, 364, `shared memory: ${WPB} slots, one per warp`, { size: 17, col: "ink2", s: 0, x: 1, d: 2.0 });
    s += L(SX, 388, 840, 388, { col: "red", sw: 2.5, dash: true, s: 1, d: 0.2 });
    s += T(840, 380, "one __syncthreads()", { size: 16, f: "mono", a: "end", col: "red", s: 1, d: 0.3 });
    for (let w = 0; w < WPB; w++) s += L(WBX + w * WBP + 43, SLOT_Y + 44, 225, 430, { col: "green", sw: 1.3, s: 1, d: 0.7 + w * 0.05 });
    s += B(SX, 430, 330, 60, `warp 0: shuffle the ${WPB} sums`, { k: "green", size: 19, s: 1, d: 1.0, fx: "pop" });
    s += AR(396, 460, 464, 460, { col: "amber", sw: 2, s: 1, d: 1.5 });
    s += B(470, 430, 370, 60, "thread 0: 1 write to global", { k: "amber", size: 19, s: 1, d: 1.7, fx: "pop" });
    return s;
  }
});

/* 8 · across blocks */
scene({
  cont: true, id: "across", act: 2, title: "Blocks combine by an atomic, or by a second pass",
  steps: [
    "That leaves 1,024 block sums. One way to combine them is for each block to do one atomicAdd into a single total, which needs one launch, once the total is set to zero.",
    "The other way is for each block to write its partial sum, and for a second launch, with one block, to add up the 1,024 partials in a fixed order. A single kernel can do the same, if the last block to finish adds them.",
    "Compared with the naive kernel, barriers fall from 592,137 to 1,025, partial writes from 65,793 to 1,025, and launches from three to two, or to one with atomics. Either way, the input is read once."
  ],
  svg() {
    let s = atHome() + tally(FIX3);
    const row = (y, o) => Array.from({ length: 14 }, (_, j) => B(SX + j * 44, y, 36, 30, "", { k: "green", r: 4, ...o, d: (o.d || 0) + j * 0.03 })).join("") +
      T(SX + 14 * 44 + 4, y + 22, "…", { size: 20, col: "ink3", ...o });
    s += T(SX, 168, "A · one atomicAdd per block", { size: 21, w: 600, s: 0, d: 0.2 });
    s += row(186, { s: 0, d: 0.4 });
    for (let j = 0; j < 14; j++) s += L(SX + j * 44 + 18, 220, 360, 262, { col: "orange", sw: 1.2, s: 0, d: 0.9 + j * 0.03 });
    s += B(290, 262, 140, 40, "total", { k: "orange", size: 19, f: "mono", s: 0, d: 1.3, fx: "pop" });
    s += T(460, 280, `1 launch · ${fmtN(GRID)} atomic adds`, { size: 18, s: 0, d: 1.5 }) + T(460, 302, "(total set to 0 first)", { size: 15, col: "ink3", s: 0, d: 1.6 });
    s += T(SX, 362, "B · one partial per block, then a second pass", { size: 21, w: 600, s: 1, d: 0.2 });
    s += row(380, { s: 1, d: 0.4 });
    s += T(SX + 14 * 44 + 30, 402, `${fmtN(GRID)} partials`, { size: 17, col: "ink2", s: 1, d: 0.8 });
    s += AR(360, 416, 360, 446, { col: "ink2", sw: 2, s: 1, d: 1.0 });
    s += B(170, 450, 380, 46, "launch 2: 1 block, fixed order", { k: "blue", size: 18, s: 1, d: 1.2, fx: "pop" });
    s += T(570, 480, "or: the last block to finish", { size: 16, col: "ink3", s: 1, d: 1.8 }) + T(570, 500, "sums them, in one kernel", { size: 16, col: "ink3", s: 1, d: 1.8 });
    [NAIVE.syncs, NAIVE.writes, NAIVE.launches].forEach((n, j) => { s += T(1135, 224 + j * 62, "was " + fmtN(n), { size: 15, a: "end", col: "red", s: 2, d: 0.3 + j * 0.3 }); });
    s += T(1135, 224 + 3 * 62, "same", { size: 15, a: "end", col: "ink3", s: 2, d: 1.2 });
    return s;
  }
});

/* 9 · the order of atomics */
scene({
  cont: true, id: "order", act: 2, title: "Atomic order can change the last bit",
  steps: [
    "But the two ways don't always give the same bits. Float addition rounds after every add, so the order of the adds can change the result. Say four blocks finish with these sums.",
    "With atomicAdd, the order depends on which block finishes first. One run adds them in the order 0, 1, 2, 3, and another adds them 3, 2, 1, 0. The two totals differ in the last bit.",
    "The two-pass version adds them in the same tree every time, so it gives the same bits on every run, as long as the GPU and the code stay the same. That's why a library reduction such as CUB's is run-to-run deterministic by default, and offers atomics as a faster option for when the bits may vary."
  ],
  svg() {
    let s = atHome() + tally(FIX3);
    s += T(SX, 168, "FP32 rounds after every add", { size: 22, w: 600, s: 0, d: 0.3 });
    PART.forEach((p, j) => { s += B(SX + j * 195, 190, 175, 62, p.toFixed(2), { k: "card", size: 22, f: "mono", sub: "block " + j, s: 0, d: 0.6 + j * 0.15, fx: "pop" }); });
    const line = (y, head, v, col, o) => T(SX, y, head, { size: 19, ...o }) +
      T(SX, y + 34, `${v.toFixed(6)}   ${bits(v)}`, { f: "mono", size: 24, w: 600, col, ...o, d: (o.d || 0) + 0.4 });
    s += line(300, `run 1 · atomics arrive ${ORD1.join(", ")}`, RUN1, "red", { s: 1, d: 0.2 });
    s += line(384, `run 2 · atomics arrive ${ORD2.join(", ")}`, RUN2, "red", { s: 1, d: 1.0 });
    s += T(620, 352, "last bit differs", { size: 18, w: 600, col: "red", s: 1, d: 1.8 });
    s += line(468, "two passes · always (0 + 1) + (2 + 3)", TREE, "green-ink", { s: 2, d: 0.2 });
    s += T(620, 502, "every run", { size: 18, w: 600, col: "green-ink", s: 2, d: 1.0 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "takeaways", act: 3, title: "Read once, add in registers, write once per block",
  steps: [
    "So how do you cut the syncs and the traffic? The sum is memory-bound, so first make sure the input is read once at full bandwidth, with many floats per thread, 128-bit coalesced loads and about a thousand blocks.",
    "Then keep the adds in registers, first each thread's own sum, then shuffles inside each warp. That leaves one barrier per block, where the warps combine through one shared slot each.",
    "And write once per block. If every run must give the same bits, write one partial per block and add them in a fixed-order second pass. If the last bit may vary, one atomicAdd per block is enough."
  ],
  svg() {
    let s = "";
    [
      ["Read the input once, at full bandwidth.", "Many floats per thread, 128-bit coalesced loads, ~1,000 blocks.", "blue"],
      ["Add in registers, and sync once per block.", "Per-thread sums, warp shuffles, one shared slot per warp.", "green"],
      ["Write once per block.", "One atomicAdd, or one partial and a fixed-order second pass for the same bits.", "orange"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

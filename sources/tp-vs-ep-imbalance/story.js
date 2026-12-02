/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["Waiting at a collective", "Tensor parallelism", "Expert parallelism", "Telling them apart", "Fixing each one", "The answer"];
const RAIL = ["Waiting", "Tensor", "Expert", "Tell apart", "Fix", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. The example is made up: four GPUs, four steps, times in ms. */
const GPUS = [0, 1, 2, 3];
const nf = v => String(+v.toFixed(2));                    // 12.5 -> "12.5", 10 -> "10"
const msL = v => nf(v) + " ms";
const sum = a => a.reduce((x, y) => x + y, 0);
const late = c => c.indexOf(Math.max(...c));              // the GPU that finishes computing last
const COLL = 1.5;                                          // the collective's own transfer, once every GPU has joined
const W1 = [9.5, 11, 12.5, 10];                            // any four compute times, to show the wait
const M1 = Math.max(...W1), INC1 = W1.map(v => M1 - v + COLL);   // what a profiler shows as time in the collective
// tensor parallel: every GPU multiplies all of the step's tokens by its quarter of the weights
const TPTOK = [4000, 3200, 4800, 3600];                    // tokens in each of four steps
const TPRATE = 2.5;                                        // ms per 1000 tokens for a quarter of the layer, healthy GPU
const SPEED = 0.8, SLOW = 2;                               // GPU 2 runs at 80% of the others' speed
const TPC = TPTOK.map(n => GPUS.map(g => n * TPRATE / 1000 / (g === SLOW ? SPEED : 1)));
const TP1 = TPC[0], TPW = Math.max(...TP1) - TP1[0];       // step 1, and how long the healthy GPUs wait
const EXTRA = (1 / SPEED - 1) * 100;                       // percent more time for the same work
// expert parallel: eight experts, two per GPU, one expert per token; tokens per expert in four steps
const EPRATE = 10;                                         // ms per 1000 tokens, the same on every GPU
const TOTAL = 4000, NEXP = 8, EVEN = TOTAL / GPUS.length;
const MOVE = [[450, 450, 880, 520, 500, 500, 350, 350], [520, 480, 430, 420, 400, 400, 560, 790],
              [820, 480, 450, 450, 520, 480, 420, 380], [430, 420, 500, 450, 650, 800, 380, 370]];   // the popular expert changes
const STAY = [[480, 500, 470, 500, 600, 800, 330, 320], [520, 480, 430, 420, 600, 750, 420, 380],
              [470, 480, 450, 450, 580, 720, 400, 450], [430, 420, 500, 450, 650, 800, 380, 370]];   // expert 5 stays popular
const HOT = 5, HG = Math.floor(HOT / 2);                   // the popular expert, and the GPU that holds it
const perGpu = ex => GPUS.map(g => ex[2 * g] + ex[2 * g + 1]);
const epC = ex => perGpu(ex).map(n => n * EPRATE / 1000);
const MOVEC = MOVE.map(epC), STAYC = STAY.map(epC), EP1 = MOVEC[0], TOK1 = perGpu(MOVE[0]);
const EPW = EP1.map(v => Math.max(...EP1) - v);            // how long each GPU waits in step 1
// the first all-to-all, in dots of 100 tokens: row = the GPU a token starts on, column = the GPU of its expert
const DOT = 100, DM = [[3, 3, 2, 2], [2, 4, 3, 1], [2, 3, 3, 2], [2, 4, 2, 2]];
// the fixes, on step 1 of the stay-popular pattern
const EX = STAY[0], GT = perGpu(EX), RG = GT.indexOf(Math.min(...GT));   // RG: the GPU with the most room
const CF = 1.25, CAP = TOTAL / NEXP * CF, DROP = EX[HOT] - CAP, GT_CAP = GT[HG] - DROP;
const HALF = EX[HOT] / 2, GT_REP = GT.map((n, g) => g === HG ? n - HALF : g === RG ? n + HALF : n);

/* the timeline: one row per GPU */
const TX0 = 310, PX = 42, RY = [140, 235, 330, 425], BH = 20;
const tx = t => TX0 + t * PX;
const dur = c => Math.max(...c) + COLL;
const stg = (o, i, k = 0.12) => (o.s != null ? { ...o, d: (o.d || 0) + i * k } : o);   // stagger entrances
// a bar whose stroke width is set on the rect, so a bar drawn small matches a big one scaled down
const bar = (x, y, w, h, k, z, o = {}) =>
  `<g${at(o, "k-" + k)}><rect x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" width="${+w.toFixed(2)}" height="${+h.toFixed(2)}" rx="${+(4 * z).toFixed(2)}" style="stroke-width:${+(1.5 * z).toFixed(2)}px"/></g>`;
const BIG = { x: tx, y: g => RY[g], z: 1 };
function stepBars(c, t0 = 0, oc = {}, ow = {}, ox = {}, geo = BIG) {   // compute, then waiting in the collective, then its transfer
  const M = Math.max(...c), z = geo.z, h = 2 * BH * z, X = geo.x;
  let s = "";
  c.forEach((v, g) => {
    const y = geo.y(g) - BH * z;
    s += bar(X(t0), y, X(t0 + v) - X(t0), h, "solid-blue", z, stg(oc, g));
    if (M - v > 1e-9) s += bar(X(t0 + v), y, X(t0 + M) - X(t0 + v), h, "amber", z, stg(ow, g));
    s += bar(X(t0 + M), y, X(t0 + M + COLL) - X(t0 + M), h, "solid-ink", z, stg(ox, g));
  });
  return s;
}
const cLab = (c, o = {}) => c.map((v, g) => T(tx(v) - 10, RY[g] + 7, msL(v), { a: "end", size: 19, w: 700, col: "paper", ...stg(o, g) })).join("");
const wLab = (c, o = {}) => {
  const M = Math.max(...c);
  return c.map((v, g) => M - v > 1e-9 ? T(tx((v + M) / 2), RY[g] + 6, nf(M - v), { a: "middle", size: 17, w: 700, col: "amber-ink", ...stg(o, g) }) : "").join("");
};
const syncL = (M, o = {}) => L(tx(M), 106, tx(M), 452, { col: "ink3", dash: true, ...o }) + T(tx(M), 96, "last GPU joins", { a: "middle", size: 16, col: "ink3", ...o });
function axis(o = {}) {
  let s = L(tx(0), 468, tx(16), 468, { col: "line2", ...o });
  [0, 5, 10, 15].forEach(t => { s += L(tx(t), 462, tx(t), 474, { col: "line2", ...o }) + T(tx(t), 494, String(t), { a: "middle", size: 16, col: "ink3", ...o }); });
  return s + T(tx(16) + 8, 494, "ms", { size: 16, col: "ink3", ...o });
}
function legend(o = [{}, {}, {}]) {
  const it = (x, k, label, oo) => G(B(x, 51, 18, 18, "", { k, r: 3 }) + T(x + 26, 66, label, { size: 17, col: "ink2" }), oo);
  return it(310, "solid-blue", "compute", o[0]) + it(430, "amber", "waiting", o[1]) + it(545, "solid-ink", "data transfer", o[2]);
}
const chips = (o = {}) => GPUS.map(g => B(40, RY[g] - 30, 130, 60, "GPU " + g, { k: "card", size: 21, ...stg(o, g, 0.1) })).join("");
const slowMark = (o = {}) => G(P(`M34 ${RY[SLOW] - 36}h142v72h-142z`, { col: "orange", sw: 3 }) +
  T(240, RY[SLOW] + 6, `${nf(SPEED * 100)}% speed`, { a: "middle", size: 17, w: 700, col: "orange-ink" }), o);
const VANISH = { m: 0, ms: 0.01, md: 0.1 }, OUT_R = { m: 0, mx: 1250, md: 0.1 }, OUT_L = { m: 0, mx: -1250, md: 0.1 };

/* scene 1's picture, as it ends */
const incCol = (o = k => ({})) => T(1085, 100, "in the collective", { a: "middle", size: 18, col: "ink2", ...o(0) }) +
  GPUS.map(g => T(1085, RY[g] + 8, msL(INC1[g]), { a: "middle", size: 24, w: 700, col: g === late(W1) ? "orange" : "ink", ...o(g + 1) })).join("");
const stepSpan = (o = {}) => L(tx(0), 516, tx(M1 + COLL), 516, { col: "ink2", sw: 2, ...o }) + L(tx(0), 508, tx(0), 524, { col: "ink2", sw: 2, ...o }) +
  L(tx(M1 + COLL), 508, tx(M1 + COLL), 524, { col: "ink2", sw: 2, ...o }) +
  T(tx((M1 + COLL) / 2), 545, `one step: ${nf(M1)} + ${nf(COLL)} = ${nf(M1 + COLL)} ms`, { a: "middle", size: 18, w: 600, ...o });
const scene1End = () => legend() + axis() + stepBars(W1) + cLab(W1) + syncL(M1) + incCol() + stepSpan();

/* tensor parallelism: the same tokens times a quarter of the weights, then an all-reduce */
const SUB = ["₀", "₁", "₂", "₃"];
function tpDiagram(live) {
  const o = (step, d, more = {}) => (live ? { s: step, d, ...more } : {});
  let s = "";
  GPUS.forEach(g => {
    const x0 = 420 + g * 60, y0 = 30, x1 = 390, y1 = RY[g] - 28;
    if (live) s += G(B(x0, y0, 60, 56, "W" + SUB[g], { k: "blue", r: 6, size: 21 }), { s: 0, d: 0.6, fx: "pop", m: 0, mx: x1 - x0, my: y1 - y0, md: 1.5 + g * 0.15 });
    else s += B(x1, y1, 60, 56, "W" + SUB[g], { k: "blue", r: 6, size: 21 });
  });
  if (live) s += T(680, 66, "one layer's weights, in four slices", { size: 19, col: "ink2", s: 0, x: 1, d: 0.8 });
  GPUS.forEach(g => {
    const y = RY[g] - 28;
    s += B(200, y, 140, 56, "tokens", { k: "card", size: 19, ...o(1, 0.1 + g * 0.1, { fx: "pop" }) });
    s += T(365, RY[g] + 10, "×", { f: "disp", size: 30, a: "middle", ...o(1, 0.5) });
    s += T(475, RY[g] + 10, "=", { f: "disp", size: 30, a: "middle", ...o(1, 0.7) });
    s += B(500, y, 150, 56, "partial sum", { k: "blue", size: 19, ...o(1, 0.9 + g * 0.1, { fx: "pop" }) });
  });
  s += T(600, 520, "same tokens, same shapes: equal work", { f: "disp", size: 24, w: 700, a: "middle", ...o(1, 1.5) });
  s += B(745, 110, 130, 345, ["all-", "reduce"], { k: "solid-ink", size: 22, ...o(2, 0.6, { fx: "pop" }) });
  GPUS.forEach(g => {
    s += AR(655, RY[g], 740, RY[g], { col: "ink3", ...o(2, 0.2) });
    s += AR(880, RY[g], 950, RY[g], { col: "ink3", ...o(2, 1.1) });
    s += B(955, RY[g] - 28, 170, 56, "full output", { k: "green", size: 19, ...o(2, 1.4 + g * 0.1, { fx: "pop" }) });
  });
  s += T(810, 96, "the GPUs meet here", { a: "middle", size: 18, col: "ink2", ...o(2, 0.9) });
  return s;
}

/* scene 3's picture, as it ends */
const causes = (o = i => ({})) =>
  T(925, 150, "same work, more time:", { size: 18, w: 700, col: "orange-ink", ...o(0) }) +
  B(925, 170, 245, 66, "lower clock", { k: "orange", size: 20, sub: "heat or power limit", ...o(1) }) +
  B(925, 250, 245, 66, "a failing part", { k: "orange", size: 20, ...o(2) }) +
  B(925, 330, 245, 66, "busy host CPU", { k: "orange", size: 20, sub: "kernels launch late", ...o(3) });
const sameTok = (o = {}) => T(310, 100, `every GPU: the same ${TPTOK[0]} tokens`, { size: 18, col: "ink2", ...o });
const scene3End = () => legend() + axis() + sameTok() + stepBars(TP1) + cLab(TP1) + syncL(Math.max(...TP1)) + wLab(TP1) + causes();

/* expert parallelism: two experts per GPU, tokens as dots of 100 */
const GCOL = ["blue", "green", "amber", "ink3"], GK = ["blue", "green", "amber", "tile"];
const experts = (o = {}) => GPUS.map(g => [0, 1].map(j =>
  B(190 + j * 54, RY[g] - 22, 46, 44, "E" + (2 * g + j), { k: GK[g], size: 17, r: 8, ...stg(o, 2 * g + j, 0.06) })).join("")).join("");
const DOTS = (() => {
  const out = [], fill = [0, 0, 0, 0];
  DM.forEach((row, r) => {
    const left = row.slice(), seq = [];
    const turn = [[0, 1, 2, 3], [2, 0, 3, 1], [1, 3, 0, 2], [3, 2, 1, 0]][r];   // a different order on each GPU
    while (seq.length < sum(row)) turn.forEach(g => { if (left[g] > 0) { seq.push(g); left[g]--; } });
    seq.forEach((g, j) => out.push({ r, j, g, k: fill[g]++ }));
  });
  return out;
})();
const srcX = j => 330 + j * 24, dstX = k => 640 + k * 24;
const tokL = n => n + " tokens";
const counts = (o = {}) => GPUS.map(g => T(1170, RY[g] + 7, tokL(TOK1[g]), { a: "end", size: 20, w: 600, ...stg(o, g, 0.12) })).join("");
const dotsEnd = () => DOTS.map(q => circ(dstX(q.k), RY[q.g], 9, { col: GCOL[q.g] })).join("") +
  T(330, 96, "each GPU's own tokens", { size: 18, col: "ink2" }) + T(640, 96, "after the all-to-all", { size: 18, col: "ink2" });
const evenX = tx(EVEN * EPRATE / 1000);
const evenL = (o = {}) => L(evenX, 106, evenX, 452, { col: "green", dash: true, ...o }) + T(evenX, 96, `even share: ${EVEN} tokens`, { a: "middle", size: 16, col: "green-ink", ...o });
const countRing = (o = {}) => P(`M1036 ${RY[late(EP1)] - 22}h140v44h-140z`, { col: "orange", sw: 2.5, ...o });

/* the small traces: four steps of each group, drawn at one third of the timeline's size */
const FR = { x: 300, y: 110, w: 700, h: 345 }, SC = 0.4, FCX = FR.x + FR.w / 2, FCY = FR.y + FR.h / 2;
const bigFrame = `<rect x="${FR.x}" y="${FR.y}" width="${FR.w}" height="${FR.h}" fill="none"/>`;
const TR0 = 120, TPY = 152, EPY = 376, SROW = (RY[1] - RY[0]) * SC, SPX = PX * SC;
const trMx = TR0 - (FCX + (TX0 - FCX) * SC), trMy = y0 => y0 - (FCY + (RY[0] - FCY) * SC);
// the big timeline's geometry scaled by SC about the frame's centre and moved so row 0 lands at y0
const smallGeo = y0 => ({ x: t => FCX + (tx(t) - FCX) * SC + trMx, y: g => FCY + (RY[g] - FCY) * SC + trMy(y0), z: SC });
const starts = cs => cs.map((c, k) => sum(cs.slice(0, k).map(dur)));
const trace = (cs, y0, os = []) => { const t0 = starts(cs); return cs.map((c, k) => os[k] === null ? "" : G(stepBars(c, t0[k], {}, {}, {}, smallGeo(y0)), os[k] || {})).join(""); };
function lateMarks(cs, y0, yl, o = {}) {
  const t0 = starts(cs);
  let s = "";
  cs.forEach((c, k) => {
    const g = late(c), x = TR0 + t0[k] * SPX, y = y0 + g * SROW, h = 2 * BH * SC, w = c[g] * SPX;
    s += P(`M${(x - 3).toFixed(1)} ${(y - h / 2 - 3).toFixed(1)}h${(w + 6).toFixed(1)}v${(h + 6).toFixed(1)}h${(-w - 6).toFixed(1)}z`, { col: "orange", sw: 2.5, ...stg(o, k, 0.35) });
    s += T(TR0 + (t0[k] + dur(c) / 2) * SPX, yl, "GPU " + g, { a: "middle", size: 15, w: 700, col: "orange-ink", ...stg(o, k, 0.35) });
  });
  return s;
}
const STEPL = ["step 1", "step 2", "step 3", "step 4"];
const stepLabels = (cs, y, o = {}) => starts(cs).map((t, k) => T(TR0 + (t + dur(cs[k]) / 2) * SPX, y, STEPL[k], { a: "middle", size: 15, col: "ink3", ...stg(o, k, 0.3) })).join("");
const gpuLabels = (y0, o = {}) => GPUS.map(g => T(105, y0 + g * SROW + 5, "GPU " + g, { a: "end", size: 15, col: "ink2", ...o })).join("");
const groupTitle = (title, y0, o = {}) => T(30, y0 - 40, title, { size: 19, w: 700, ...o });
const TPT = "tensor parallel", EPT = "expert parallel", LATEY = 146;
const record = (o = {}) => T(1170, 66, "recorded per GPU, per step: compute · wait · tokens", { a: "end", size: 16, col: "ink2", ...o });
const tpTrack = () => groupTitle(TPT, TPY) + gpuLabels(TPY) + stepLabels(TPC, TPY - 22) + trace(TPC, TPY) + lateMarks(TPC, TPY, TPY + LATEY);
const epFrame = () => groupTitle(EPT, EPY) + gpuLabels(EPY) + stepLabels(MOVEC, EPY - 22);

/* compute time against tokens, one point per GPU per step */
const SY0 = 470, SH = 330, SW = 400, YMAX = 16;
const PTP = { x0: 150, xmax: 5000, ticks: [0, 2500, 5000] }, PEP = { x0: 690, xmax: 1600, ticks: [0, 800, 1600] };
const sx = (p, n) => p.x0 + n / p.xmax * SW, sy = v => SY0 - v / YMAX * SH;
function panel(p, title, o = {}) {
  let s = T(p.x0, 100, title, { size: 20, w: 700, ...o });
  s += L(p.x0, SY0, p.x0 + SW + 10, SY0, { col: "line2", ...o }) + L(p.x0, SY0, p.x0, SY0 - SH - 10, { col: "line2", ...o });
  p.ticks.forEach(n => { s += T(sx(p, n), SY0 + 24, String(n), { a: "middle", size: 15, col: "ink3", ...o }); });
  [0, YMAX / 2, YMAX].forEach(v => { s += T(p.x0 - 10, sy(v) + 5, v === YMAX ? `${YMAX} ms` : String(v), { a: "end", size: 15, col: "ink3", ...o }); });
  return s + T(p.x0 + SW / 2, SY0 + 50, "tokens on this GPU", { a: "middle", size: 16, col: "ink2", ...o });
}
const rateLine = (p, rate, o = {}) => L(sx(p, 0), sy(0), sx(p, p.xmax), sy(p.xmax * rate / 1000), { col: "ink3", sw: 2, ...o });
const PTS_TP = TPC.flatMap((c, k) => GPUS.map(g => ({ n: TPTOK[k], v: c[g], g })));
const PTS_EP = STAY.flatMap((ex, k) => GPUS.map(g => ({ n: perGpu(ex)[g], v: STAYC[k][g], g })));
const points = (p, pts, o = {}) => pts.map((q, i) => circ(sx(p, q.n), sy(q.v), 7, { col: q.g === SLOW ? "orange" : "blue", ...stg(o, i, 0.04) })).join("");
const tpNote = (o = {}) => T(165, 140, `GPU ${SLOW}: ${nf(EXTRA)}% more time, same tokens`, { size: 17, w: 700, col: "orange-ink", ...o });
const epNote = (o = {}) => T(705, 140, `${EPRATE} ms per 1000 tokens on every GPU`, { size: 17, w: 700, col: "blue-ink", ...o });
const tpPanel = () => panel(PTP, "tensor parallel") + rateLine(PTP, TPRATE) + points(PTP, PTS_TP) + tpNote();
const epPanel = () => panel(PEP, "expert parallel") + rateLine(PEP, EPRATE) + points(PEP, PTS_EP) + epNote();
// the tensor-parallel panel, shrunk into the left column for the hardware checks
const TPF = { x: 90, y: 80, w: 480, h: 450 }, TPS = 0.7, TPX = 30, TPYT = 140;
const tpfr = `<rect x="${TPF.x}" y="${TPF.y}" width="${TPF.w}" height="${TPF.h}" fill="none"/>`;
const TPMX = TPX - (TPF.x + TPF.w / 2 - TPF.w * TPS / 2), TPMY = TPYT - (TPF.y + TPF.h / 2 - TPF.h * TPS / 2);
const tpThumb = () => `<g transform="translate(${((TPF.x + TPF.w / 2) * (1 - TPS) + TPMX).toFixed(3)} ${((TPF.y + TPF.h / 2) * (1 - TPS) + TPMY).toFixed(3)}) scale(${TPS})">${tpfr + tpPanel()}</g>`;
const CHECKS = ["clocks, and why the driver lowered them", "temperature and power draw", "error counters: ECC memory, Xid",
  "links: NVLink and PCIe width and speed", "per-rank logs, e.g. a straggler detector", "then drain or replace the GPU"];
const gpuCard = (o = {}) => B(400, 100, 770, 64, `GPU ${SLOW}: same work, ${nf(EXTRA)}% more time`, { k: "orange", size: 22, ...o });
const checkRow = (i, o = {}) => G(B(400, 186 + i * 58, 770, 48, CHECKS[i], { k: "card", size: 19, a: "start", pad: 52 }) + circ(426, 210 + i * 58, 7, { col: "orange" }), o);

/* tokens per expert, stacked by GPU */
const SUBI = `<tspan dy="6" font-size="15">i</tspan><tspan dy="-6"> </tspan>`;
const COLX = [250, 470, 690, 910], CW = 140, YB = 470, PXT = 0.22;
const segY = (base, n) => YB - (base + n) * PXT;
const seg = (g, base, n, label, sub, k, o = {}) => B(COLX[g], segY(base, n), CW, n * PXT, label, { k, size: 18, sub, ss: 16, r: 4, ...o });
const colTot = (g, n, o = {}) => T(COLX[g] + CW / 2, segY(0, n) - 12, String(n), { a: "middle", size: 22, w: 700, ...o });

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "A step is slow and one GPU is behind: is it tensor or expert parallelism?",
  steps: [
    "This episode asks one question. A step of a training or inference job is slow, and the trace shows one GPU finishing late while the others wait. The model uses both tensor parallelism and expert parallelism. Which one is unbalanced, and how can you tell from measurements?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["A step is slow and", "one GPU is behind:", "tensor or expert parallelism?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · parallelism and communication", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · a collective waits for the last GPU */
scene({
  id: "wait", act: 0, title: "A collective waits for the slowest GPU",
  steps: [
    "Start with what every parallel step has in common. Each GPU computes its share, then all of them meet in a collective, such as an all-reduce or an all-to-all. Here four GPUs finish computing after 9.5, 11, 12.5 and 10 milliseconds.",
    "A collective can't finish until every GPU has joined it. So the GPUs that finish early sit inside it, waiting for GPU 2.",
    "A profiler counts that waiting as time spent in the collective. So the late GPU shows the least of it, 1.5 milliseconds, while GPU 0 shows 4.5. The step lasts as long as the slowest GPU's compute, plus the collective itself."
  ],
  svg() {
    let s = chips({ s: 0, fx: "pop" });
    s += legend([{ s: 0, d: 0.4 }, { s: 1, d: 0.5 }, { s: 1, d: 1.1 }]);
    s += axis({ s: 0, d: 0.4 });
    s += stepBars(W1, 0, { s: 0, d: 0.7, fx: "grow-x" }, { s: 1, d: 0.6, fx: "grow-x" }, { s: 1, d: 1.2, fx: "grow-x" });
    s += cLab(W1, { s: 0, d: 1.4 });
    s += syncL(M1, { s: 1, d: 0.2 });
    s += incCol(k => ({ s: 2, d: 0.2 + k * 0.15 }));
    s += stepSpan({ s: 2, d: 1.4 });
    return s;
  }
});

/* 2 · tensor parallelism: equal work by construction */
scene({
  cont: true, id: "tp", act: 1, title: "Tensor parallelism gives every GPU the same work",
  steps: [
    "Which GPU is late, and why, depends on how the work was split. Tensor parallelism splits each weight matrix of a layer into slices, one per GPU: here, four quarters.",
    "Every GPU gets the same tokens and multiplies them by its own slice. The shapes are the same on every GPU, so the work is equal by construction.",
    "Each GPU now holds only part of the result, so an all-reduce adds the parts together, and that all-reduce is where the GPUs meet. In Megatron-LM's layout, a transformer layer needs two of them in the forward pass and two in the backward pass."
  ],
  svg() {
    let s = chips();
    s += G(scene1End(), OUT_R);
    s += tpDiagram(true);
    return s;
  }
});

/* 3 · a tensor-parallel straggler */
scene({
  cont: true, id: "tp-straggler", act: 1, title: "With equal work, a late GPU is a slow GPU",
  steps: [
    "Put four tensor-parallel GPUs on that timeline. This step has 4000 tokens, and a healthy GPU needs 10 milliseconds for its share. Say GPU 2 runs at 80 percent of the others' speed: it needs 12.5.",
    "The other three wait 2.5 milliseconds in the all-reduce. The work is the same on every GPU, so the data can't be the cause. The cause is GPU 2 itself.",
    "Equal work can take longer on one GPU for a few reasons: heat or a power limit has lowered its clock, a part is failing, or its host CPU is busy and launches kernels late. Each of these stays with that GPU or its node, so the same GPU is late step after step."
  ],
  svg() {
    let s = chips();
    s += G(tpDiagram(false), OUT_R);
    s += legend([{ s: 0, d: 0.7 }, { s: 1, d: 0.5 }, { s: 1, d: 1.1 }]);
    s += axis({ s: 0, d: 0.7 }) + sameTok({ s: 0, d: 0.9 });
    s += stepBars(TP1, 0, { s: 0, d: 1.1, fx: "grow-x" }, { s: 1, d: 0.6, fx: "grow-x" }, { s: 1, d: 1.2, fx: "grow-x" });
    s += cLab(TP1, { s: 0, d: 1.9 });
    s += slowMark({ s: 0, d: 2.3, fx: "pop" });
    s += syncL(Math.max(...TP1), { s: 1, d: 0.2 }) + wLab(TP1, { s: 1, d: 1.4 });
    s += causes(i => ({ s: 2, d: 0.2 + i * 0.35, fx: "rise" }));
    return s;
  }
});

/* 4 · expert parallelism: tokens go to their experts */
scene({
  cont: true, id: "ep", act: 2, title: "Expert parallelism sends each token to its expert's GPU",
  steps: [
    "Now the same four GPUs run a mixture-of-experts layer with expert parallelism. Each GPU holds two of the eight experts, and starts with its own 1000 tokens.",
    "A router picks an expert for each token, shown here by the color of the GPU that holds it. In this example each token goes to one expert; many models send each token to several, and then each copy counts.",
    "An all-to-all sends every token to the GPU that holds its expert. Now the GPUs hold 900, 1400, 1000 and 700 tokens. A GPU's work is the number of tokens it received, and the router decides that."
  ],
  svg() {
    let s = chips();
    s += G(scene3End(), OUT_R) + G(slowMark(), VANISH);
    s += experts({ s: 0, d: 0.6, fx: "pop" });
    s += T(330, 96, "each GPU's own tokens", { size: 18, col: "ink2", s: 0, d: 1.0 });
    DOTS.forEach((q, i) => {
      s += circ(srcX(q.j), RY[q.r], 9, { col: "line2", s: 0, x: 1, d: 1.1 + q.j * 0.03 + q.r * 0.05, fx: "pop" });
      s += G(circ(srcX(q.j), RY[q.r], 9, { col: GCOL[q.g] }), { s: 1, d: 0.2 + i * 0.03, fx: "pop", m: 2, mx: dstX(q.k) - srcX(q.j), my: RY[q.g] - RY[q.r], md: 0.3 + i * 0.025 });
    });
    s += T(640, 96, "after the all-to-all", { size: 18, col: "ink2", s: 2, d: 0.2 });
    s += counts({ s: 2, d: 1.9 });
    return s;
  }
});

/* 5 · expert-parallel imbalance: time follows tokens */
scene({
  cont: true, id: "ep-imbalance", act: 2, title: "In expert parallelism, compute time follows the token count",
  steps: [
    "Put these four on the same timeline. All four run at the same speed, 10 milliseconds per 1000 tokens, so their compute times are 9, 14, 10 and 7 milliseconds.",
    "After the experts run, a second all-to-all sends the results back, and it can't finish until GPU 1 is done. So the other three wait in it, GPU 3 for 7 milliseconds.",
    "Nothing is wrong with GPU 1. The router sent it 1400 tokens, against an even share of 1000, and its time grew with them."
  ],
  svg() {
    let s = chips() + counts();
    s += G(experts(), VANISH) + G(dotsEnd(), { m: 0, my: -560, md: 0.1 });
    s += legend([{ s: 0, d: 0.7 }, { s: 1, d: 0.5 }, { s: 1, d: 1.1 }]);
    s += axis({ s: 0, d: 0.7 });
    s += stepBars(EP1, 0, { s: 0, d: 1.0, fx: "grow-x" }, { s: 1, d: 0.6, fx: "grow-x" }, { s: 1, d: 1.2, fx: "grow-x" });
    s += cLab(EP1, { s: 0, d: 1.8 });
    s += syncL(Math.max(...EP1), { s: 1, d: 0.2 }) + wLab(EP1, { s: 1, d: 1.4 });
    s += evenL({ s: 2, d: 0.3 }) + countRing({ s: 2, d: 1.0 });
    return s;
  }
});

/* 6 · four steps of each group */
scene({
  cont: true, id: "compare", act: 3, title: "Over several steps, one lag stays on a GPU and the other moves with the tokens",
  steps: [
    "One step can't tell these two cases apart, so record several. For each GPU and each step, record three numbers: compute time, time waiting in the collective, and tokens received. Here are four steps of each group.",
    "Mark the late GPU in each step. In the tensor-parallel group it is GPU 2 every time, though every step has a different batch.",
    "In the expert-parallel group it moves with the batch: GPU 1, then GPU 3, then GPU 0, then GPU 2. Each time, it is the GPU that received the most tokens."
  ],
  svg() {
    let s = legend();
    s += G(chips(), { m: 0, mx: -400, md: 0.1 }) + G(counts() + countRing(), { m: 0, mx: 400, md: 0.1 });
    s += G(bigFrame + stepBars(EP1), { m: 0, mx: trMx, my: trMy(EPY), ms: SC, md: 0.4 });
    s += G(axis(), VANISH) + cLab(EP1, VANISH) + wLab(EP1, VANISH) + syncL(Math.max(...EP1), VANISH) + evenL(VANISH);
    s += groupTitle(TPT, TPY, { s: 0, d: 1.2 }) + gpuLabels(TPY, { s: 0, d: 1.2 }) + stepLabels(TPC, TPY - 18, { s: 0, d: 1.4 });
    s += groupTitle(EPT, EPY, { s: 0, d: 1.3 }) + gpuLabels(EPY, { s: 0, d: 1.3 }) + stepLabels(MOVEC, EPY - 18, { s: 0, d: 1.4 });
    s += trace(TPC, TPY, [0, 1, 2, 3].map(k => ({ s: 0, d: 1.5 + k * 0.3 })));
    s += trace(MOVEC, EPY, [null, 1, 2, 3].map(k => (k === null ? null : { s: 0, d: 1.6 + k * 0.3 })));
    s += record({ s: 0, d: 2.8 });
    s += lateMarks(TPC, TPY, TPY + LATEY, { s: 1, d: 0.3 });
    s += lateMarks(MOVEC, EPY, EPY + LATEY, { s: 2, d: 0.3 });
    return s;
  }
});

/* 7 · time per token */
scene({
  cont: true, id: "per-token", act: 3, title: "Time per token separates routing from a slow GPU",
  steps: [
    "But which GPU is late is not proof. Some experts stay popular over many steps, which is why expert load balancers can plan from past counts. Say expert 5, on GPU 2, is popular in every batch: now GPU 2 is late in every step of both groups.",
    "So compare each GPU's compute time with the tokens it processed, one point per GPU per step.",
    "In the expert-parallel group, every point lies on one line: 10 milliseconds per 1000 tokens on every GPU, GPU 2 included. GPU 2 is late only because it has more tokens.",
    "In the tensor-parallel group, all four GPUs process the same tokens, yet GPU 2's points sit above the line: 25 percent more time for the same work. That is a slow GPU."
  ],
  svg() {
    let tr = legend() + record() + tpTrack() + epFrame();
    tr += G(trace(MOVEC, EPY) + lateMarks(MOVEC, EPY, EPY + LATEY), OUT_R);
    tr += trace(STAYC, EPY, [0, 1, 2, 3].map(k => ({ s: 0, d: 0.9 + k * 0.25 })));
    tr += lateMarks(STAYC, EPY, EPY + LATEY, { s: 0, d: 1.9 });
    tr += T(200, EPY - 40, `say expert ${HOT}, on GPU ${HG}, is popular in every step`, { size: 16, w: 700, col: "orange-ink", s: 0, d: 0.7 });
    let s = G(tr, { m: 1, my: -640, md: 0.1 });
    s += panel(PTP, "tensor parallel", { s: 1, d: 0.8 }) + panel(PEP, "expert parallel", { s: 1, d: 1.0 });
    s += rateLine(PEP, EPRATE, { s: 2, d: 0.2, fx: "draw" }) + points(PEP, PTS_EP, { s: 2, d: 0.6 }) + epNote({ s: 2, d: 1.6 });
    s += rateLine(PTP, TPRATE, { s: 3, d: 0.2, fx: "draw" }) + points(PTP, PTS_TP, { s: 3, d: 0.6 }) + tpNote({ s: 3, d: 1.6 });
    return s;
  }
});

/* 8 · fixing a slow GPU */
scene({
  cont: true, id: "fix-gpu", act: 4, title: "A slow GPU is fixed on the GPU, not in the router",
  steps: [
    "That is the hardware case, and moving tokens won't fix it: GPU 2 already has the same work as the others. The fix is to find out why that one GPU is slow.",
    "Check its clocks, and the reasons the driver reports for lowering them, such as a thermal slowdown or a power cap. Check its temperature and power draw.",
    "Check its error counters, such as ECC memory errors and the driver's Xid errors. Check its links too: an NVLink or PCIe link running below its normal width or speed slows every collective that crosses it.",
    "Some frameworks report this per rank. Megatron-Core's straggler detector, for example, measures each rank's timing, power, temperature and clock, and logs which ranks are fastest and slowest. Once found, the GPU is drained or replaced."
  ],
  svg() {
    let s = G(epPanel(), { m: 0, mx: 700, md: 0.1 });
    s += G(tpfr + tpPanel(), { m: 0, mx: TPMX, my: TPMY, ms: TPS, md: 0.3 });
    s += gpuCard({ s: 0, d: 1.2, fx: "rise" });
    s += checkRow(0, { s: 1, d: 0.2, fx: "rise" }) + checkRow(1, { s: 1, d: 1.6, fx: "rise" });
    s += checkRow(2, { s: 2, d: 0.2, fx: "rise" }) + checkRow(3, { s: 2, d: 1.6, fx: "rise" });
    s += checkRow(4, { s: 3, d: 0.2, fx: "rise" }) + checkRow(5, { s: 3, d: 2.4, fx: "rise" });
    return s;
  }
});

/* 9 · fixing routing imbalance */
scene({
  cont: true, id: "fix-routing", act: 4, title: "Routing imbalance is fixed in the router or the placement",
  steps: [
    "In the routing case the GPUs are fine, so the fix is to change where the tokens go. Here is one step's count for each of the eight experts, stacked by GPU. Expert 5 got 800 tokens, so GPU 2 has 1400, against an even share of 1000.",
    "During training, the usual fix is an auxiliary load-balancing loss that teaches the router to spread tokens out. The Switch Transformer's version is smallest when every expert gets an equal share of the tokens and of the router's probability. DeepSeek-V3 relies mainly on a routing bias for each expert instead, nudged up or down, and keeps only a very small auxiliary loss.",
    "A capacity factor caps what each expert takes in one step. With a factor of 1.25, each expert takes at most 625 tokens. Expert 5's other 175 tokens skip the expert and continue through the residual connection, so GPU 2 drops to 1225 tokens, but those tokens miss this layer's expert.",
    "In serving, a third fix is an expert-placement load balancer, such as DeepSeek's EPLB: it copies popular experts and re-places them, using token counts from the past. Copy expert 5 to GPU 3 and split its tokens: GPU 2 has 1000 and GPU 3 has 1050."
  ],
  svg() {
    let s = G(tpThumb() + gpuCard() + [0, 1, 2, 3, 4, 5].map(i => checkRow(i)).join(""), OUT_L);
    const o0 = (i, more = {}) => ({ s: 0, d: 0.7 + i * 0.12, fx: "grow-y", ...more });
    s += L(230, YB, 1070, YB, { col: "line2", s: 0, d: 0.6 });
    GPUS.forEach(g => {
      const lo = 2 * g, hi = 2 * g + 1;
      s += seg(g, 0, EX[lo], "E" + lo, String(EX[lo]), "tile", o0(lo));
      if (hi !== HOT) s += seg(g, EX[lo], EX[hi], "E" + hi, String(EX[hi]), "tile", o0(hi));
      s += T(COLX[g] + CW / 2, 500, "GPU " + g, { a: "middle", size: 18, col: "ink2", s: 0, d: 0.6 });
    });
    // expert 5: whole (steps 0-1), capped (step 2), split into two copies (step 3)
    s += seg(HG, EX[HOT - 1], EX[HOT], "E" + HOT, String(EX[HOT]), "orange", o0(HOT, { x: 2 }));
    s += seg(HG, EX[HOT - 1], CAP, "E" + HOT, String(CAP), "orange", { s: 2, x: 3 });
    s += G(seg(HG, EX[HOT - 1] + CAP, DROP, String(DROP), null, "red", {}), { s: 2, x: 3, d: 0.3, fx: "pop", m: 2, mx: COLX[RG] - COLX[HG] + 10, md: 1.2 });
    s += seg(HG, EX[HOT - 1], HALF, "E" + HOT, String(HALF), "orange", { s: 3 });
    s += G(seg(HG, EX[HOT - 1] + HALF, HALF, "E" + HOT + " copy", String(HALF), "orange", {}), { s: 3, fx: "pop", m: 3, mx: COLX[RG] - COLX[HG], my: segY(GT[RG], HALF) - segY(EX[HOT - 1] + HALF, HALF), md: 0.5 });
    // totals per GPU
    GPUS.forEach(g => {
      if (g === HG) s += colTot(g, GT[g], { s: 0, x: 2, d: 1.6 }) + colTot(g, GT_CAP, { s: 2, x: 3, d: 2.3, col: "orange-ink" }) + colTot(g, GT_REP[g], { s: 3, d: 1.6, col: "green-ink" });
      else if (g === RG) s += colTot(g, GT[g], { s: 0, x: 3, d: 1.6 }) + colTot(g, GT_REP[g], { s: 3, d: 1.6, col: "green-ink" });
      else s += colTot(g, GT[g], { s: 0, d: 1.6 });
    });
    s += L(230, segY(0, EVEN), 1056, segY(0, EVEN), { col: "green", dash: true, s: 0, d: 1.9 });
    s += T(222, segY(0, EVEN) - 5, ["even share", String(EVEN)], { a: "end", size: 16, lh: 1.2, col: "green-ink", s: 0, d: 2.0 });
    // step 1: an auxiliary loss
    s += T(250, 112, `aux loss = α · N · Σ f${SUBI}· P${SUBI}`, { f: "mono", size: 22, raw: true, s: 1, x: 2, d: 0.3 });
    s += T(250, 142, "smallest when the load is even", { size: 17, col: "ink2", s: 1, x: 2, d: 1.2 });
    s += AR(COLX[HG] + CW + 18, segY(0, GT[HG]) + 6, COLX[HG] + CW + 18, segY(0, EVEN) - 6, { col: "blue", s: 1, x: 2, d: 1.6 });
    s += AR(COLX[RG] + CW + 12, segY(0, GT[RG]) - 6, COLX[RG] + CW + 12, segY(0, EVEN) + 8, { col: "blue", s: 1, x: 2, d: 1.8 });
    // step 2: a capacity factor
    s += T(250, 112, `capacity factor ${nf(CF)}: at most ${CAP} per expert`, { size: 20, w: 700, s: 2, x: 3, d: 0.2 });
    s += T(250, 142, "extra tokens skip the expert", { size: 17, col: "ink2", s: 2, x: 3, d: 0.5 });
    s += L(COLX[HG] - 10, segY(EX[HOT - 1], CAP), COLX[HG] + CW + 10, segY(EX[HOT - 1], CAP), { col: "red", dash: true, sw: 2.5, s: 2, x: 3, d: 0.6 });
    s += T(COLX[HG] + CW + 16, segY(EX[HOT - 1], CAP) + 22, `cap ${CAP}`, { size: 16, w: 700, col: "red-ink", s: 2, x: 3, d: 0.7 });
    s += T(COLX[RG] + 10 + CW / 2, segY(EX[HOT - 1] + CAP, DROP) - 10, `${DROP} dropped`, { a: "middle", size: 17, w: 700, col: "red-ink", s: 2, x: 3, d: 2.1 });
    // step 3: copy the popular expert
    s += T(250, 112, "serving: copy popular experts, e.g. EPLB", { size: 20, w: 700, s: 3, d: 0.2 });
    s += T(250, 142, "placed using past token counts", { size: 17, col: "ink2", s: 3, d: 0.5 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "answer", act: 5, title: "Time that follows the tokens is routing; a GPU slow at equal work is hardware",
  steps: [
    "So, back to the question. If the late GPU is the one with the most tokens, and every GPU spends the same time per token, expert parallelism is unbalanced: fix the routing or the placement.",
    "If the late GPU is slower at the same work, it is a slow GPU. Tensor parallelism shows this most plainly, because its work is equal by construction; a slow GPU in an expert-parallel group also sits above the line.",
    "To tell them apart, record compute time, collective wait and tokens for every GPU at every step, and compare time per token. Which GPU is late is not enough, because a popular expert can keep the same GPU late too."
  ],
  svg() {
    let s = "";
    [
      ["More tokens, same time per token: expert routing.", "Fix the router or the expert placement.", "blue"],
      ["Same work, more time: a slow GPU.", "Check its clocks, heat, error counters and links.", "orange"],
      ["Record compute, wait and tokens per GPU, per step.", "Which GPU is late is not enough: divide time by tokens.", "green"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

/* The narration states numbers too: check each against the value computed above, and check the example's claims. */
(function checkNarration() {
  const step = (id, k) => SCENES.find(x => x.id === id).steps[k];
  const num = t => new RegExp("(^|[^\\d.])" + t.replace(/\./g, "\\.") + "(?![\\d]|\\.\\d)");
  const inOrder = (str, parts) => { let i = 0; for (const p of parts) { const j = str.indexOf(p, i); if (j < 0) return false; i = j + p.length; } return true; };
  const need = [
    ["wait", 0, W1.map(nf)], ["wait", 2, [nf(INC1[late(W1)]), nf(INC1[0])]],
    ["tp-straggler", 0, [String(TPTOK[0]), nf(TP1[0]), nf(SPEED * 100), nf(TP1[SLOW])]], ["tp-straggler", 1, [nf(TPW)]],
    ["ep", 0, [String(EVEN)]], ["ep", 2, TOK1.map(String)],
    ["ep-imbalance", 0, [String(EPRATE), "1000", ...EP1.map(nf)]], ["ep-imbalance", 1, [nf(EPW[3])]],
    ["ep-imbalance", 2, [String(TOK1[late(EP1)]), String(EVEN)]],
    ["per-token", 0, [String(HOT)]], ["per-token", 2, [String(EPRATE), "1000"]], ["per-token", 3, [nf(EXTRA)]],
    ["fix-routing", 0, [String(HOT), String(EX[HOT]), String(GT[HG]), String(EVEN)]],
    ["fix-routing", 2, [nf(CF), String(CAP), String(DROP), String(GT_CAP)]],
    ["fix-routing", 3, [String(HOT), String(GT_REP[HG]), String(GT_REP[RG])]]
  ];
  const bad = [];
  need.forEach(([id, k, ts]) => ts.forEach(t => { if (!num(t).test(step(id, k))) bad.push(`${id} ${k}: ${t}`); }));
  const g = n => "GPU " + n;
  const lateMove = MOVEC.map(late);
  [["wait", 1, [g(late(W1))]], ["tp-straggler", 0, [g(SLOW)]], ["ep-imbalance", 1, [g(late(EP1)), g(3)]],
   ["compare", 1, [g(SLOW)]], ["compare", 2, lateMove.map(g)], ["per-token", 0, [g(HG)]],
   ["fix-routing", 0, [g(HG)]], ["fix-routing", 3, [g(RG), g(HG), g(RG)]]].forEach(([id, k, ps]) => {
    if (!inOrder(step(id, k), ps)) bad.push(`${id} ${k}: ${ps.join(", ")}`);
  });
  const claims = [
    [MOVE.concat(STAY).every(r => sum(r) === TOTAL), "tokens-per-step"],
    [TPC.every(c => late(c) === SLOW), "tp-late-gpu-fixed"],
    [new Set(lateMove).size === 4 && lateMove.every((x, k) => perGpu(MOVE[k]).indexOf(Math.max(...perGpu(MOVE[k]))) === x), "ep-late-gpu-moves"],
    [STAYC.every(c => late(c) === HG) && STAY.every(r => r.indexOf(Math.max(...r)) === HOT), "ep-hot-expert-stays"],
    [MOVEC.every((c, k) => dur(c) === dur(STAYC[k])), "same-step-lengths"],
    [DM.every(r => sum(r) * DOT === EVEN) && GPUS.every(c => sum(DM.map(r => r[c])) * DOT === TOK1[c]), "dots-match-counts"],
    [INC1[late(W1)] === Math.min(...INC1) && late(EPW) === 3, "late-gpu-waits-least"],
    [EX.every((n, i) => i === HOT || n <= CAP) && RG === 3 && Math.max(...GT_REP) < GT[HG], "cap-and-copy"],
    [TR0 + sum(MOVEC.map(dur)) * SPX < 1170 && TR0 + sum(TPC.map(dur)) * SPX < 1170, "traces-fit"]
  ];
  claims.forEach(([ok, what]) => { if (!ok) bad.push("claim: " + what); });
  if (bad.length) { if (typeof window === "undefined") throw new Error(`narration disagrees: ${bad.join("; ")}`); else console.error(`narration disagrees`, bad); }
})();

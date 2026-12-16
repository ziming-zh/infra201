/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The hit rate and the floor", "Why data is read twice", "The answer"];
const RAIL = ["Floor", "Causes", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. The running example: Y = X · W in FP16,
   512 tokens of activations X (512 × 8192) times a weight W (8192 × 8192), cut into 64 × 128 tiles of Y. */
const M = 512, K = 8192, N = 8192, EB = 2, BM = 64, BN = 128, MIB = 1 << 20;
const MT = M / BM, NT = N / BN, BLOCKS = MT * NT;                  // 8 × 64 tiles, one block each
const XS = M * K * EB / MIB, WS = K * N * EB / MIB, YS = M * N * EB / MIB;   // 8, 128, 8 MiB
const XP = BM * K * EB / MIB, WP = K * BN * EB / MIB;               // a block's panels: 1 and 2 MiB
const REQ = BLOCKS * (XP + WP);                                     // reads requested from L2
const FLOOR = XS + WS + YS, FLOOR_R = XS + WS;                      // compulsory traffic, and its reads
/* Assumptions, stated as such on the stage: */
const WAVE = 128, L2 = 50;                                          // blocks running at a time; L2 size in MiB
const TFLOPS = 1000, TBS = 3.3;                                     // FP16 math and DRAM bandwidth, about a recent data-centre GPU
/* A panel-level model of the L2: blocks run in waves; a panel read again is a hit if the bytes touched
   since its last use, plus itself, fit in the L2 (LRU). `other` adds another kernel's bytes per wave. */
function traffic(order, other = 0) {
  const stack = []; let reads = 0, xr = 0, wr = 0, dist = {};
  for (let w = 0; w < BLOCKS / WAVE; w++) {
    const xs = new Set(), ws = new Set();
    for (let b = w * WAVE; b < (w + 1) * WAVE; b++) { const [r, c] = order(b); xs.add(r); ws.add(c); }
    const keys = [...[...xs].map(r => ["X" + r, XP]), ...[...ws].map(c => ["W" + c, WP])];
    if (other) keys.unshift(["other" + w, other]);
    for (const [key, size] of keys) {
      const i = stack.findIndex(p => p[0] === key);
      let d = Infinity;
      if (i >= 0) { d = stack.slice(i + 1).reduce((a, p) => a + p[1], 0) + size; stack.splice(i, 1); dist[key[0]] = d; }
      if (d > L2 && !key.startsWith("other")) { reads += size; if (key[0] === "X") xr += size; else wr += size; }
      stack.push([key, size]);
    }
  }
  return { reads, xr, wr, total: reads + YS, dist };
}
const rowMajor = b => [Math.floor(b / NT), b % NT], colFirst = b => [b % MT, Math.floor(b / MT)];
const RM = traffic(rowMajor), CF = traffic(colFirst), EV = traffic(colFirst, 20);
const ROWS_PER_WAVE = WAVE / NT, COLS_PER_WAVE = WAVE / MT, WAVES = BLOCKS / WAVE;
const HIT_RM = 1 - RM.reads / REQ, HIT_MAX = 1 - FLOOR_R / REQ;
const RATIO = RM.total / FLOOR, EXCESS = RM.total - FLOOR;
const FLOP = 2 * M * K * N, T_MATH = FLOP / (TFLOPS * 1e12) * 1e6;  // µs
const T_RM = RM.total * MIB / (TBS * 1e12) * 1e6, T_FL = FLOOR * MIB / (TBS * 1e12) * 1e6, SPEEDUP = T_RM / Math.max(T_MATH, T_FL);
const pct = v => Math.round(v * 100) + "%";
const fx = (v, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d);
const num = v => v.toLocaleString("en-US");
/* the narration states these numbers in words: stop if they ever disagree */
const must = (ok, what) => { if (!ok) throw new Error("narration out of date: " + what); };
must(XS === 8 && WS === 128 && YS === 8 && XP === 1 && WP === 2 && REQ === 1536 && FLOOR === 144 && FLOOR_R === 136, "sizes");
must(RM.reads === 520 && RM.total === 528 && pct(HIT_RM) === "66%" && pct(HIT_MAX) === "91%" && fx(RATIO) === "3.7" && EXCESS === 384 && RM.wr === 512, "row by row");
must(ROWS_PER_WAVE === 2 && WAVES === 4 && COLS_PER_WAVE === 16 && RM.dist.W === 130 && CF.dist.X === 40 && CF.total === FLOOR, "waves and reuse distance");
must(EV.total === 168 && EV.xr === 32, "evicted by another kernel");
must(fx(FLOP / 1e9, 0) === "69" && fx(T_RM, 0) === "168" && fx(T_MATH, 0) === "69" && fx(T_FL, 0) === "46" && fx(SPEEDUP) === "2.4", "roofline");

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
/* the multiply, as tiles (scenes 1-2) */
const GX = 300, GY = 288, CW = 13, RH = 18, HL = [2, 5];
function gemmPic(o = {}, h = {}) {
  let s = B(GX, 118, NT * CW, 150, "", { k: "tile", r: 4, ...o }) + B(130, GY, 150, MT * RH, "", { k: "tile", r: 4, ...o }) + B(GX, GY, NT * CW, MT * RH, "", { k: "card", r: 4, ...o });
  let g = "";
  for (let c = 1; c < NT; c++) g += `<path d="M${GX + c * CW} 118V268M${GX + c * CW} ${GY}V${GY + MT * RH}" class="ln s-line" stroke-width="1"/>`;
  for (let r = 1; r < MT; r++) g += `<path d="M130 ${GY + r * RH}H280M${GX} ${GY + r * RH}H${GX + NT * CW}" class="ln s-line" stroke-width="1"/>`;
  s += G(g, o);
  s += T(GX + NT * CW / 2, 106, `W · ${K} × ${N} · ${WS} MiB`, { size: 17, a: "middle", w: 600, ...o });
  s += T(205, 458, `X · ${M} × ${K} · ${XS} MiB`, { size: 15, a: "middle", w: 600, ...o });
  s += T(GX + NT * CW / 2, 458, `Y · ${MT} × ${NT} tiles · ${YS} MiB`, { size: 17, a: "middle", w: 600, ...o });
  const [r, c] = HL;
  s += B(130, GY + r * RH, 150, RH, `${XP} MiB`, { k: "amber", r: 3, size: 13, ...h });
  s += B(GX + c * CW, 118, CW, 150, "", { k: "solid-blue", r: 3, ...h }) + T(GX + c * CW + 20, 140, `${WP} MiB`, { size: 15, w: 700, col: "blue-ink", ...h });
  s += B(GX + c * CW, GY + r * RH, CW, RH, "", { k: "solid-amber", r: 3, ...h });
  s += B(130, 140, 150, 110, "L2", { k: "card", size: 22, sub: [`${num(REQ)} MiB`, "requested"], ss: 15, ...h });
  return s;
}
/* reads requested from L2, split into hits and misses (scenes 2-3) */
const RX = 150, RW = 900, rq = v => v / REQ * RW;
function requests(o = {}, h = {}) {
  let s = T(RX, 238, `reads requested from L2: ${num(REQ)} MiB`, { size: 17, w: 700, col: "ink2", ...o });
  s += B(RX, 250, rq(REQ - RM.reads), 48, `hits · ${num(REQ - RM.reads)} MiB · ${pct(HIT_RM)}`, { k: "green", r: 6, size: 17, ...o, ...h.hit });
  s += B(RX + rq(REQ - RM.reads), 250, rq(RM.reads), 48, `misses · ${RM.reads} MiB`, { k: "red", r: 6, size: 17, ...o, ...h.miss });
  return s;
}
const DX = RX + rq(REQ - RM.reads) + rq(RM.reads) / 2;
const dram = (o = {}) => AR(DX, 302, DX, 368, { col: "red", sw: 2.5, ...o }) + B(DX - 100, 372, 200, 66, "DRAM", { k: "card", size: 21, sub: `${RM.reads} MiB read`, ss: 15, ...o });
/* traffic against the floor (scenes 3-10): one scale for both bars */
const SX = 800 / RM.total, BX = 150;
function floorRow(y, o = {}) {
  return T(BX - 10, y + 28, "floor", { size: 22, a: "end", w: 700, col: "ink2", ...o }) +
    B(BX, y, XS * SX, 40, "", { k: "amber", r: 3, ...o }) + B(BX + XS * SX, y, WS * SX, 40, "W", { k: "blue", r: 3, size: 18, ...o }) +
    B(BX + (XS + WS) * SX, y, YS * SX, 40, "", { k: "green", r: 3, ...o }) + T(BX + FLOOR * SX + 12, y + 28, `${FLOOR} MiB`, { size: 22, w: 700, ...o });
}
/* the measured bar. mode: "measured" (with the re-reads), "fixing" (the re-reads go at a step), "fixed" (at the floor).
   f(part) adds options to the parts: "base", "excess", "y", "label", "fixed" */
function measuredRow(y, f = () => ({}), mode = "measured") {
  let s = T(BX - 10, y + 28, "measured", { size: 22, a: "end", w: 700, col: "ink2", ...f("base") });
  s += B(BX, y, XS * SX, 40, "", { k: "amber", r: 3, ...f("base") }) + B(BX + XS * SX, y, WS * SX, 40, "W", { k: "blue", r: 3, size: 18, ...f("base") });
  if (mode !== "fixed") {
    s += B(BX + (XS + WS) * SX, y, (RM.wr - WS) * SX, 40, `W again · ${RM.wr - WS} MiB`, { k: "red", r: 3, size: 18, ...f("excess") });
    s += T(BX + RM.total * SX + 12, y + 28, `${RM.total} MiB · ${fx(RATIO)}×`, { size: 22, w: 700, col: "red", ...f("label") });
  }
  s += B(BX + ((mode === "fixed" ? WS : RM.wr) + XS) * SX, y, YS * SX, 40, "", { k: "green", r: 3, ...f("y") });
  if (mode !== "measured") s += T(BX + FLOOR * SX + 12, y + 28, `${CF.total} MiB · ${(CF.total / FLOOR).toFixed(1)}×`, { size: 22, w: 700, col: "green-ink", ...f("fixed") });
  return s;
}
/* the two bars, shrunk into the top-left corner from scene 5 on (HBOX fixes the group's box, so the move lands exactly) */
const HBOX = `<rect x="30" y="165" width="1140" height="150" fill="none" stroke="none"/>`, HS = 0.55, HMX = -240, HMY = -170;
const header = inner => `<g transform="translate(${600 * (1 - HS) + HMX} ${240 * (1 - HS) + HMY}) scale(${HS})">${inner}</g>`;
const fixedMeasured = () => measuredRow(260, () => ({}), "fixed");
const assume = (t, o = {}) => T(1150, 62, t, { size: 16, a: "end", col: "ink3", ...o });
/* the tile grid with its W and X panels (scenes 5-6) */
const TX0 = 200, TY0 = 200, TCW = 14, TRH = 24;
function tileGrid(o = {}) {
  let s = B(TX0, TY0, NT * TCW, MT * TRH, "", { k: "card", r: 3, ...o }) + B(TX0, 160, NT * TCW, 28, "", { k: "tile", r: 3, ...o }) + B(166, TY0, 28, MT * TRH, "", { k: "tile", r: 3, ...o });
  s += T(TX0 - 8, 180, "W", { size: 17, w: 700, a: "end", col: "blue-ink", ...o }) + T(158, TY0 + MT * TRH / 2 + 6, "X", { size: 17, w: 700, a: "end", col: "amber-ink", ...o });
  return s;
}
function gridLines(o = {}) {
  let g = "";
  for (let c = 1; c < NT; c++) g += `M${TX0 + c * TCW} 160V188M${TX0 + c * TCW} ${TY0}V${TY0 + MT * TRH}`;
  for (let r = 1; r < MT; r++) g += `M166 ${TY0 + r * TRH}H194M${TX0} ${TY0 + r * TRH}H${TX0 + NT * TCW}`;
  return G(`<path d="${g}" class="ln s-line" stroke-width="1"/>`, o);
}
const shade = (x, y, w, h, col, op, o = {}) => G(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" class="c-${col}" fill-opacity="${op}"/>`, o);
/* the reuse-distance meter (scenes 5, 6, 8) */
const MX = 200, MPX = 4, MY = 415;
function meterAxis(o = {}) {
  return T(MX - 10, MY + 21, "reuse distance", { size: 15, a: "end", col: "ink2", ...o }) +
    L(MX + L2 * MPX, MY - 10, MX + L2 * MPX, MY + 42, { col: "ink", sw: 2.5, dash: true, ...o }) + T(MX + L2 * MPX, MY + 62, `L2 · ${L2} MiB`, { size: 15, a: "middle", w: 700, ...o });
}
const meterBar = (from, mib, k, label, o = {}) => B(MX + from * MPX, MY, mib * MPX, 32, label, { k, r: 4, size: 15, ...o });

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "Can this kernel's cache hit rate still go up?",
  steps: [
    "A profiler reports a kernel's L2 hit rate. Can that number still go up, and how would you know?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["Can this kernel's", "cache hit rate", "still go up?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the kernel */
scene({
  id: "kernel", act: 0, title: "Each block reads one panel of X and one of W",
  steps: [
    "The kernel here is the matrix multiply of a linear layer, the kind that does most of a model step's math. It multiplies the activations of a batch of tokens, X, by the layer's weight, W. In this inference step, that's 512 tokens times an 8192 by 8192 weight, in FP16. The output, Y, is cut into 8 rows and 64 columns of tiles, and each tile gets its own thread block.",
    "To compute its tile, each block reads a row panel of X, 1 MiB, and a column panel of W, 2 MiB, through the L2 cache. Over all 512 blocks, that adds up to 1,536 MiB of reads requested from L2.",
    "Say the profiler reports that 66 percent of these reads hit in the L2. Can that go higher?"
  ],
  svg() {
    let s = gemmPic({ s: 0, d: 0.2, fx: "rise" }, { s: 1, d: 0.3, fx: "pop" });
    s += T(600, 528, `L2 hit rate on these reads: ${pct(HIT_RM)}`, { f: "disp", size: 32, w: 750, a: "middle", s: 2, fx: "rise" });
    return s;
  }
});

/* 2 · hits and misses */
scene({
  cont: true, id: "misses", act: 0, title: "Only misses reach DRAM, and DRAM bytes cost time",
  steps: [
    "Of those 1,536 MiB, the L2 serves the hits, and only the misses go on to DRAM. At 66 percent hits, that's 520 MiB.",
    "A memory-bound kernel spends its time moving DRAM bytes, so those bytes are the number that matters. The hit rate is only hits divided by requests, so it also moves when the number of requests changes. Treat it as a symptom, and watch the bytes."
  ],
  svg() {
    let s = G(`<rect x="110" y="95" width="1040" height="390" fill="none" stroke="none"/>` + gemmPic(), { m: 0, md: 0.2, ms: 0.42, mx: -30, my: -185 });
    s += requests({ s: 0, d: 0.9 }, { hit: { fx: "grow-x" }, miss: { d: 1.4, fx: "grow-x" } });
    s += dram({ s: 0, d: 2 });
    s += T(RX, 488, "time ≈ DRAM bytes ÷ bandwidth", { f: "mono", size: 20, s: 1 });
    s += T(RX, 528, "hit rate = hits ÷ requests", { f: "mono", size: 20, col: "ink2", s: 1, d: 0.8 });
    return s;
  }
});

/* 3 · the floor */
scene({
  cont: true, id: "compulsory", act: 0, title: "Every byte crosses once, a floor of 144 MiB",
  steps: [
    "Some misses can't be avoided, because every byte of X and W has to come from DRAM at least once, and every byte of Y has to go back once. That's 8 plus 128 plus 8, or 144 MiB, and it's called the compulsory traffic, the floor.",
    "So at least 136 MiB of the reads must miss, which means the read hit rate can't go above 91 percent, however the blocks are ordered."
  ],
  svg() {
    let s = requests() + dram();
    s += floorRow(455, { s: 0, d: 0.3, fx: "rise" });
    s += T(BX, 530, `X ${XS} + W ${WS} + Y ${YS}: each byte crosses once`, { size: 17, col: "ink2", s: 0, d: 0.9 });
    const fl = RX + rq(REQ - FLOOR_R);
    s += L(fl, 236, fl, 312, { col: "ink", sw: 3, dash: true, s: 1 });
    s += T(fl, 228, `${FLOOR_R} MiB must miss`, { size: 15, a: "middle", w: 700, s: 1, d: 0.3 });
    s += T(RX, 350, `read hit rate ≤ ${pct(HIT_MAX)}`, { f: "disp", size: 30, w: 750, col: "green-ink", s: 1, d: 0.7, fx: "rise" });
    return s;
  }
});

/* 4 · measured against the floor */
scene({
  cont: true, id: "gap", act: 0, title: "Measured traffic is 3.7 times the floor",
  steps: [
    "That's the least the kernel could move. To see what it does move, Nsight Compute reports the DRAM bytes read and written, here 520 MiB read and 8 written, 528 MiB in all.",
    "That's 3.7 times the floor. The 384 MiB above it is data read from DRAM more than once, and only that part can still turn into hits.",
    "If the measurement had been close to the floor, the hit rate would have nowhere to go, because every remaining miss would be a first read. Then the only ways forward would be moving fewer bytes, by fusing kernels or using smaller types, or making the math faster."
  ],
  svg() {
    let s = G(floorRow(455), { m: 0, md: 0.2, my: -275 });
    s += measuredRow(260, p => (p === "excess" ? { s: 0, d: 1.2, fx: "grow-x" } : p === "label" ? { s: 1 } : { s: 0, d: 0.8, fx: "grow-x" }));
    s += B(BX + (XS + WS) * SX, 255, (RM.wr - WS) * SX, 50, "", { k: "ring-red", r: 6, s: 1, d: 0.4 });
    s += T(BX + (XS + WS + (RM.wr - WS) / 2) * SX, 340, "only this part can become hits", { size: 18, a: "middle", col: "red", s: 1, d: 0.8 });
    s += B(BX, 400, FLOOR * 1.05 * SX, 40, "", { k: "ghost", r: 3, s: 2 }) + T(BX - 10, 428, "if", { size: 22, a: "end", col: "ink3", s: 2 });
    s += T(BX + FLOOR * 1.05 * SX + 12, 428, "≈ floor: nothing left for the cache", { size: 19, col: "ink2", s: 2, d: 0.3 });
    s += T(BX, 500, "→ move fewer bytes (fusion, smaller types), or faster math", { size: 19, w: 600, s: 2, d: 1 });
    return s;
  }
});

/* 5 · reuse distance */
scene({
  cont: true, id: "reuse", act: 1, title: "W panels come back after leaving the L2",
  steps: [
    "So why is W read more than once? It comes down to the order the blocks run in. Say the GPU runs 128 blocks at a time, launched row by row. Then each wave covers 2 rows of tiles and needs all 64 panels of W.",
    "The next wave needs the same W panels again, but in between, the first wave has pulled 130 MiB through an L2 of, say, 50 MiB. That amount, the distinct data touched between two uses of the same bytes, is called the reuse distance. When it's larger than the cache, the data has usually been evicted before its second use.",
    "So each of the 4 waves reads all of W from DRAM again, 512 MiB instead of 128, and that's the whole gap."
  ],
  svg() {
    let s = G(HBOX + floorRow(180) + measuredRow(260), { m: 0, md: 0.2, ms: HS, mx: HMX, my: HMY });
    s += assume(`say: ${WAVE} blocks at a time · L2 ${L2} MiB`, { s: 0, d: 1 });
    s += tileGrid({ s: 0, d: 0.7 });
    const band = w => shade(TX0, TY0 + w * ROWS_PER_WAVE * TRH, NT * TCW, ROWS_PER_WAVE * TRH, "orange", 0.28, { s: w ? (w === 1 ? 1 : 2) : 0, d: w > 1 ? (w - 2) * 0.5 + 0.2 : 1.3 });
    for (let w = 0; w < WAVES; w++) {
      s += band(w);
      s += T(TX0 + NT * TCW + 10, TY0 + (w + 0.5) * ROWS_PER_WAVE * TRH + 6, `wave ${w + 1}`, { size: 15, w: 700, col: "orange-ink", s: w ? (w === 1 ? 1 : 2) : 0, d: w > 1 ? (w - 2) * 0.5 + 0.3 : 1.4 });
    }
    s += shade(TX0, 160, NT * TCW, 28, "blue", 0.45, { s: 0, d: 1.6 }) + shade(166, TY0, 28, ROWS_PER_WAVE * TRH, "amber", 0.5, { s: 0, d: 1.6 });
    s += shade(TX0, 160, NT * TCW, 28, "red", 0.6, { s: 1, d: 0.4 }) + T(TX0 + NT * TCW, 150, "from DRAM again", { size: 15, w: 700, a: "end", col: "red", s: 1, d: 0.5 });
    s += gridLines({ s: 0, d: 0.7 });
    s += meterAxis({ s: 1, d: 1 }) + meterBar(0, RM.dist.W, "orange", `${RM.dist.W} MiB between two uses`, { s: 1, d: 1.6, fx: "grow-x" });
    s += T(600, 535, `${WAVES} waves × ${WS} MiB of W = ${RM.wr} MiB from DRAM`, { f: "disp", size: 28, w: 750, a: "middle", col: "red", s: 2, d: 1.4, fx: "rise" });
    return s;
  }
});

/* 6 · change the order */
scene({
  cont: true, id: "order", act: 1, title: "Blocks that share a panel should run together",
  steps: [
    "So the fix is in the order, and the cache can stay as it is. Launch the blocks column by column instead. Then a wave covers all 8 rows and 16 columns, so the 8 blocks that share a W panel run together and read it from DRAM once.",
    "Every wave still needs all of X, which is 8 MiB, but its reuse distance is now one wave, 40 MiB, and that fits in the L2. So traffic drops to the floor, 144 MiB, and the read hit rate rises from 66 to 91 percent, as high as it can go. On real hardware, expect to land a few percent above the floor.",
    "The general fix is to shrink the reuse distance until it fits in the cache, by tiling the loops or by reordering or swizzling the blocks. On NVIDIA GPUs since Ampere, an L2 persistence window can also keep a hot buffer from being evicted by data streaming past it."
  ],
  svg() {
    let s = header(floorRow(180) + measuredRow(260, p => (p === "excess" || p === "label" ? { x: 1, d: 0.2 } : p === "y" ? { m: 1, md: 0.6, mx: -(RM.wr - WS) * SX } : p === "fixed" ? { s: 1, d: 1.4 } : {}), "fixing"));
    s += assume(`say: ${WAVE} blocks at a time · L2 ${L2} MiB`);
    s += tileGrid();
    for (let w = 0; w < WAVES; w++) {
      const x = TX0 + w * COLS_PER_WAVE * TCW, wd = COLS_PER_WAVE * TCW;
      s += w ? B(x + 2, TY0 + 2, wd - 4, MT * TRH - 4, "", { k: "ghost", r: 3, s: 0, d: 1.2 + w * 0.25 }) : shade(x, TY0, wd, MT * TRH, "green", 0.3, { s: 0, d: 0.5 });
    }
    s += shade(TX0, 160, COLS_PER_WAVE * TCW, 28, "blue", 0.45, { s: 0, d: 0.8 }) + shade(166, TY0, 28, MT * TRH, "amber", 0.5, { s: 0, d: 0.8 });
    s += gridLines();
    for (let w = 0; w < WAVES; w++) s += T(TX0 + (w + 0.5) * COLS_PER_WAVE * TCW, TY0 + MT * TRH / 2 + 7, `wave ${w + 1}`, { size: 17, w: 700, a: "middle", col: w ? "ink3" : "green-ink", s: 0, d: w ? 1.3 + w * 0.25 : 0.6 });
    s += meterAxis({ s: 1 }) + meterBar(0, CF.dist.X, "green", `X: ${CF.dist.X} MiB`, { s: 1, d: 0.5, fx: "grow-x" });
    s += T(1096, 444, `read hit rate ${pct(HIT_RM)} → ${pct(1 - CF.reads / REQ)}`, { f: "disp", size: 28, w: 750, a: "end", col: "green-ink", s: 1, d: 1.6, fx: "rise" });
    [["tile or block the loops", 150], ["reorder or swizzle the blocks", 470], ["L2 persistence window", 820]].forEach(([t, x], i) => {
      s += B(x, 500, i === 1 ? 320 : i === 2 ? 280 : 290, 44, t, { k: "blue", size: 17, s: 2, d: 0.2 + i * 1.1, fx: "pop" });
    });
    return s;
  }
});

/* 7 · sectors */
scene({
  cont: true, id: "sectors", act: 1, title: "A request moves whole 32-byte sectors",
  steps: [
    "A second cause is bytes that are fetched but never used. The caches and DRAM move data in 32-byte sectors, so when the 32 threads of a warp read 32 neighbouring 2-byte values, the request touches 2 sectors and uses every byte it fetches.",
    "But when each thread reads a value 16 KiB away from its neighbour's, as when you walk down a column of a row-major matrix, the same request touches 32 sectors and uses 2 bytes of each. Unless other requests use the rest before it's evicted, 16 times as many bytes cross from DRAM.",
    "Nsight Compute shows this as sectors per request. When the access is coalesced, that's the warp's bytes divided by 32, and when it's more, the warp is fetching bytes it doesn't use. Our multiply reads contiguous rows, so this isn't its problem."
  ],
  svg() {
    let s = header(floorRow(180) + fixedMeasured()) + assume(`say: ${WAVE} blocks at a time · L2 ${L2} MiB`);
    const VB = 2, SEC = 32, TH = 32, x = i => 214 + i * 28;
    s += T(200, 168, "a warp: 32 threads", { size: 16, w: 700, col: "ink2", s: 0, d: 0.3 });
    for (let i = 0; i < TH; i++) s += circ(x(i), 190, 7, { col: "ink2", s: 0, d: 0.4 + i * 0.015, fx: "pop" });
    // coalesced: 32 neighbouring 2-byte values, two sectors
    let co = "";
    for (let i = 0; i < TH; i++) co += L(x(i), 199, x(i), 258, { col: "line2", sw: 1.5 }) + B(x(i) - 13, 262, 26, 26, "", { k: "green", r: 2 });
    co += B(198, 256, 16 * 28 - 4, 38, "", { k: "ring-amber", r: 6 }) + B(198 + 16 * 28, 256, 16 * 28 - 4, 38, "", { k: "ring-amber", r: 6 });
    co += T(600, 330, `2 sectors · ${TH * VB} B fetched, ${TH * VB} B used`, { size: 19, w: 700, a: "middle", col: "green-ink" });
    s += G(co, { s: 0, x: 1, d: 1.1 });
    // strided: one value from each of 32 sectors
    let st = "";
    for (let i = 0; i < TH; i++) {
      st += L(x(i), 199, x(i), 258, { col: "line2", sw: 1.5 }) + B(x(i) - 11, 262, 22, 22, "", { k: "card", r: 2 });
      st += `<path d="M${x(i) - 11} 267.5H${x(i) + 11}M${x(i) - 11} 273H${x(i) + 11}M${x(i) - 11} 278.5H${x(i) + 11}M${x(i) - 5.5} 262V284M${x(i)} 262V284M${x(i) + 5.5} 262V284" class="ln s-line2" stroke-width=".8"/>`;
      st += `<rect x="${x(i) - 11}" y="262" width="5.5" height="5.5" class="c-red"/>`;
    }
    st += T(600, 330, `${TH} sectors · ${num(TH * SEC)} B fetched, ${TH * VB} B used: ${TH * SEC / (TH * VB)}×`, { size: 19, w: 700, a: "middle", col: "red" });
    s += G(st, { s: 1, d: 0.2 });
    s += T(200, 405, "sectors per request", { size: 18, w: 700, col: "ink2", s: 2 });
    s += B(200, 420, 260, 56, "coalesced: 2", { k: "green", size: 19, s: 2, d: 0.3, fx: "pop" }) + B(480, 420, 260, 56, "strided: 32", { k: "red", size: 19, s: 2, d: 0.6, fx: "pop" });
    s += CK(790, 448, 24, "green", { s: 2, d: 1.4, fx: "draw", sw: 4 }) + T(812, 455, "our multiply: contiguous rows", { size: 18, w: 600, s: 2, d: 1.5 });
    return s;
  }
});

/* 8 · other work in the same L2 */
scene({
  cont: true, id: "evict", act: 1, title: "Other work in the same L2 can evict the data",
  steps: [
    "A third cause is other work evicting the data. Everything running on the GPU shares the L2, so a kernel running alongside in another stream pulls its own bytes through the same cache.",
    "With the column-by-column order, X survives because only 40 MiB pass between its uses. But if another kernel streams 20 MiB through in that time, the distance grows to 60 MiB, more than the L2 holds. Then X misses on every wave, and traffic rises to 168 MiB.",
    "To protect X, either keep such kernels from overlapping, or mark X as persisting with an access policy window, so the streamed data is evicted first."
  ],
  svg() {
    let s = header(floorRow(180) + fixedMeasured()) + assume(`say: ${WAVE} blocks at a time · L2 ${L2} MiB`);
    s += B(450, 170, 300, 120, "L2", { k: "card", size: 26, sub: `${L2} MiB, shared`, ss: 16, s: 0, d: 0.2, fx: "pop" });
    s += B(150, 195, 210, 70, "our multiply", { k: "blue", size: 19, s: 0, d: 0.5, fx: "pop" }) + AR(362, 230, 446, 230, { col: "blue", sw: 2.5, s: 0, d: 0.8 });
    s += B(840, 195, 250, 70, "another kernel", { k: "orange", size: 19, sub: "another stream", ss: 15, s: 0, d: 1.2, fx: "pop" }) + AR(838, 230, 754, 230, { col: "orange", sw: 2.5, s: 0, d: 1.5 });
    s += meterAxis({ s: 1 }) + meterBar(0, CF.dist.X, "green", `X: ${CF.dist.X} MiB`, { s: 1, d: 0.3, fx: "grow-x" });
    s += meterBar(CF.dist.X, 20, "orange", "+20", { s: 1, d: 1.2, fx: "grow-x" });
    s += T(1096, 444, `X misses: ${EV.total} MiB, ${fx(EV.total / FLOOR, 2)}×`, { f: "disp", size: 28, w: 750, a: "end", col: "red", s: 1, d: 2.2, fx: "rise" });
    s += B(150, 500, 360, 44, "don't overlap the kernels", { k: "blue", size: 17, s: 2, d: 0.2, fx: "pop" });
    s += B(530, 500, 520, 44, "persisting window on X: streamed data leaves first", { k: "blue", size: 17, s: 2, d: 1.2, fx: "pop" });
    return s;
  }
});

/* 9 · is memory the limit at all? */
scene({
  cont: true, id: "roofline", act: 1, title: "More hits help only while the kernel is memory-bound",
  steps: [
    "There's one more check, and it's the one to make first. Is memory the limit at all? This multiply does 69 billion floating-point operations. Say the GPU does 1,000 teraflops in FP16 and reads 3.3 terabytes per second from DRAM, roughly what a recent data-centre GPU does.",
    "With 528 MiB of traffic, moving the bytes takes at least 168 microseconds, while the math takes only 69. So the kernel is memory-bound, and the re-reads cost real time.",
    "At the floor, the bytes take 46 microseconds, less than the math, so the kernel turns compute-bound at about 69 microseconds, up to 2.4 times faster. From there, a higher hit rate, or even fewer bytes, won't make it any faster."
  ],
  svg() {
    let s = header(floorRow(180) + fixedMeasured());
    s += assume(`say: ${num(TFLOPS)} TFLOP/s FP16 · ${TBS} TB/s`, { s: 0, d: 0.2 });
    s += T(150, 172, `2 × ${M} × ${K} × ${N} ≈ ${fx(FLOP / 1e9, 0)} GFLOP`, { f: "mono", size: 20, s: 0, d: 0.3, type: true });
    const U = 4.5, X = 330, row = (y, lab, us, k, o) => T(X - 12, y + 26, lab, { size: 17, a: "end", col: "ink2", ...o }) +
      B(X, y, us * U, 38, "", { k, r: 5, ...o, fx: "grow-x" }) + T(X + us * U + 12, y + 26, `${fx(us, 0)} µs`, { size: 19, w: 700, ...o, d: (o.d || 0) + 0.6 });
    s += row(215, "math", T_MATH, "blue", { s: 0, d: 0.9 });
    s += row(280, `bytes: ${RM.total} MiB`, T_RM, "red", { s: 1 });
    s += row(345, `bytes: ${FLOOR} MiB`, T_FL, "green", { s: 2 });
    s += T(X, 450, "row by row: memory-bound", { f: "disp", size: 24, w: 750, col: "red", s: 1, d: 1 });
    s += T(X, 495, `at the floor: compute-bound, up to ${fx(SPEEDUP)}× faster`, { f: "disp", size: 24, w: 750, col: "green-ink", s: 2, d: 1 });
    s += T(X, 535, "from here, more hits buy nothing", { size: 19, col: "ink2", s: 2, d: 1.8 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "takeaways", act: 2, title: "Only as far as the traffic is above the floor",
  steps: [
    "So, can the hit rate still go up? Only as far as the measured traffic sits above the floor, where every input byte is read once and every output byte is written once. Here, that means from 66 to at most 91 percent.",
    "If there's a gap, find out what makes it, because each cause has its own fix. Data reused only after it has left the cache needs a new order or tiling. Sectors that are only partly used need a different access pattern. And data that other work evicts from the same L2 needs protecting.",
    "And before any of this, check that the kernel is memory-bound at all. If it's compute-bound, the cache won't speed it up. If it's memory-bound and already at the floor, only moving fewer bytes helps, by fusing kernels or using smaller types."
  ],
  svg() {
    let s = "";
    [
      ["The hit rate can rise only as far as traffic is above the floor.", "Floor: each input byte read once, each output byte written once.", "orange"],
      ["Find what makes the gap.", "Reuse after eviction, partly used sectors, other work in the same L2.", "blue"],
      ["At the floor, or compute-bound, stop tuning the cache.", "Then only fewer bytes (fusion, smaller types) or faster math help.", "green"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 28, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

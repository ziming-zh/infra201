/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The arithmetic", "What could explain the gap", "The answer"];
const RAIL = ["Arithmetic", "Checks", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. GB, MB and KB are decimal, as in bandwidth specs. */
const NV = 100e6, BPV = 4;                         // the kernel: sum of squares of 100 million FP32 values
const BYTES = NV * BPV, MB = BYTES / 1e6;          // 400 MB read
const T_MS = 2;
const BW = BYTES / (T_MS / 1000) / 1e9;            // 200 GB/s
const PINS = 320, GBPS = 12.5, NOM = PINS * GBPS / 8;   // a 500 GB/s memory: bus width × data rate
const PCT_NOM = BW / NOM * 100;                    // 40%
const MIB = 400 * 2 ** 20, BW_MIB = MIB / (T_MS / 1000) / 1e9;   // if "400 MB" meant 400 MiB
const ACH = 0.9 * NOM;                             // a streaming copy measured on this GPU (illustrative): 450 GB/s
const PCT_ACH = BW / ACH * 100;                    // 44%
const PEAK_TF = 20, RIDGE = PEAK_TF * 1000 / NOM;  // 20 TFLOP/s (illustrative) → ridge at 40 FLOPs per byte
const FPV = 2, AI = FPV / BPV;                     // a multiply and an add per 4-byte value: 0.5 FLOPs per byte
const GFLOPS = FPV * NV / (T_MS / 1000) / 1e9;     // 100 GFLOP/s achieved
const WARP = 32, SECTOR = 32, COAL = WARP * BPV, COAL_S = COAL / SECTOR, SCAT = WARP * SECTOR;   // 128 B in 4 sectors; 1,024 B
const FIX = 5, FIX_PCT = FIX / (T_MS * 1000) * 100;    // µs of launch and tail (illustrative); 0.25% of 2 ms
const SMALL_MB = 4, T_SMALL = SMALL_MB * 1e6 / (ACH * 1e9) * 1e6, BW_SMALL = SMALL_MB * 1e6 / ((T_SMALL + FIX) / 1e6) / 1e9;   // 8.9 µs; 288 GB/s
const LAT = 500;                                   // ns, illustrative DRAM latency
const INFL = ACH * LAT, INFL_NOW = BW * LAT;       // GB/s × ns = bytes: 225 KB and 100 KB in flight
const SMS = 40, PER_SM = INFL / SMS, THR4 = PER_SM / 4, THR16 = PER_SM / 16;   // 5.6 KB per SM; 1,406 or 352 threads
const PKT = 12500, NPK = Math.round(INFL / PKT), NPK_NOW = Math.round(INFL_NOW / PKT);   // packets drawn in the pipe
const f1 = v => String(Math.round(v * 10) / 10), f0 = v => String(Math.round(v));
const kb = b => f1(b / 1000) + " KB", nice = v => Math.round(v).toLocaleString("en-US");

/* Pictures that carry over are drawn by one function, at one place. A main picture that is done
   shrinks into the corner slot; FRAME pins a moving group's box to the stage, so it scales about the centre. */
const FRAME = '<rect x="0" y="0" width="1200" height="675" fill="none" stroke="none"/>';
const dl = (o, dd) => (o.s != null ? { ...o, d: (o.d || 0) + dd } : o);
const thick = n => ({ st: "stroke-width:" + n + "px" });
function thumb(r) {                                // fit region r into the slot at (20, 16), 360 × 134
  const s = Math.min(360 / r.w, 134 / r.h);
  return { ms: s, mx: 20 - ((r.x - 600) * s + 600), my: 16 - ((r.y - 337.5) * s + 337.5) };
}
const moveAway = (inner, r, o = {}) => G(inner + FRAME, { m: 0, md: 0.15, ...thumb(r), ...o });

/* the checks, collected along the top as the talk rules each cause in or out */
const CHIPS = [["memory-bound", "ok"], ["no wasted bytes", "ok"], ["fixed costs small", "ok"], ["bytes in flight", "bad"]];
const chip = (i, o = {}) => G(B(420 + i * 186, 28, 178, 44, CHIPS[i][0], { k: CHIPS[i][1] === "ok" ? "green" : "red", size: 15, a: "start", pad: 42 }) +
  badge(442 + i * 186, 50, 11, CHIPS[i][1]), o);
const chips = n => [0, 1, 2, 3].slice(0, n).map(i => chip(i)).join("");

/* the bandwidth gauge: 0 to 500 GB/s */
const gx = v => 150 + v / NOM * 900;
const R_GAUGE = { x: 140, y: 280, w: 920, h: 250 };
function gauge(stage, o = {}) {
  let s = T(150, 356, "memory bandwidth, GB/s", { size: 16, col: "ink3", ...o });
  s += B(150, 370, 900, 42, "", { k: "tile", r: 8, ...o });
  s += L(gx(NOM), 360, gx(NOM), 422, { col: "ink", ...thick(3), ...o }) + T(gx(NOM), 446, f0(NOM) + " rated", { size: 16, a: "middle", col: "ink2", ...o });
  s += T(150, 446, "0", { size: 16, a: "middle", col: "ink3", ...o });
  s += B(150, 370, gx(BW) - 150, 42, "", { k: "blue", r: 8, ...dl(o, 0.2), ...(o.s != null ? { fx: "grow-x" } : {}) });
  s += T(gx(BW) + 14, 399, f0(BW) + " GB/s · " + f0(PCT_NOM) + "%", { f: "disp", size: 22, w: 750, col: "blue-ink", ...dl(o, 0.8) });
  if (stage > 1) {
    s += L(gx(ACH), 356, gx(ACH), 426, { col: "green", ...thick(4) }) + T(gx(ACH), 344, "copy: " + f0(ACH), { size: 16, a: "middle", col: "green-ink" });
    s += T(600, 506, f0(BW) + " ÷ " + f0(ACH) + " = " + f0(PCT_ACH) + "% of what this GPU can stream", { f: "disp", size: 26, w: 750, a: "middle" });
  }
  return s;
}

/* the roofline: intensity 0.1 … 1000 FLOPs per byte, 10 … 100,000 GFLOP/s, both on log scales */
const rpx = i => 160 + (Math.log10(i) + 1) * 150, rpy = p => 490 - (Math.log10(p) - 1) * 75;
const R_ROOF = { x: 100, y: 160, w: 700, h: 390 };
function roof(o = {}, ridge = {}, dot = {}) {
  let s = L(160, 190, 160, 490, { col: "ink3", ...o }) + L(160, 490, 760, 490, { col: "ink3", ...o });
  [0.1, 1, 10, 100, 1000].forEach(v => { s += T(rpx(v), 514, String(v), { size: 15, a: "middle", col: "ink3", ...o }); });
  [[10, "10"], [100, "100"], [1000, "1k"], [1e4, "10k"], [1e5, "100k"]].forEach(([v, t]) => { s += T(150, rpy(v) + 5, t, { size: 15, a: "end", col: "ink3", ...o }); });
  s += T(160, 176, "GFLOP/s", { size: 15, col: "ink3", ...o }) + T(460, 544, "FLOPs per byte", { size: 16, a: "middle", col: "ink2", ...o });
  const ridgeP = PEAK_TF * 1000;
  s += P(`M${rpx(0.1)} ${rpy(NOM * 0.1)}L${rpx(RIDGE)} ${rpy(ridgeP)}`, { col: "blue", ...thick(4), ...dl(o, 0.3), ...(o.s != null ? { fx: "draw" } : {}) });
  s += P(`M${rpx(RIDGE)} ${rpy(ridgeP)}L${rpx(1000)} ${rpy(ridgeP)}`, { col: "ink", ...thick(4), ...dl(o, 1), ...(o.s != null ? { fx: "draw" } : {}) });
  s += T(372, 312, "bandwidth × intensity", { size: 16, a: "end", col: "blue-ink", ...dl(o, 0.8) });
  s += T(655, 226, "peak FLOPs", { size: 16, a: "middle", col: "ink2", ...dl(o, 1.4) });
  s += L(rpx(RIDGE), rpy(ridgeP), rpx(RIDGE), 490, { col: "ink3", dash: true, ...ridge }) + T(rpx(RIDGE) + 10, 300, "ridge: " + f0(RIDGE), { size: 16, col: "ink2", ...dl(ridge, 0.3) });
  s += T(176, 474, "memory-bound", { size: 15, col: "blue-ink", ...dl(dot, 1.2) }) + T(744, 474, "compute-bound", { size: 15, a: "end", col: "ink3", ...dl(dot, 1.2) });
  s += circ(rpx(200), rpy(15000), 8, { col: "ink3", ...dl(dot, 1.6) }) + T(rpx(200), 276, "large matrix multiply", { size: 15, a: "middle", col: "ink3", ...dl(dot, 1.6) });
  s += circ(rpx(AI), rpy(GFLOPS), 10, { col: "orange", ...dot, ...(dot.s != null ? { fx: "pop" } : {}) }) + T(rpx(AI) + 18, 432, "our kernel", { size: 16, col: "orange-ink", ...dl(dot, 0.3) });
  return s;
}

/* coalesced and scattered reads */
const R_SECT = { x: 50, y: 180, w: 1110, h: 345 };
const thx = k => 313 + 26 * k;
function sectors(o = {}, row1 = {}, row2 = {}) {
  let s = T(60, 222, ["neighbouring", "addresses"], { size: 17, col: "ink2", lh: 1.3, ...row1 });
  s += T(300, 192, "8 of a warp's " + WARP + " threads", { size: 14, col: "ink3", ...row1 });
  for (let k = 0; k < 8; k++) {
    s += B(300 + 26 * k, 270, 26, 30, "", { k: "tile", r: 0, ...o });
    s += L(thx(k), 222, thx(k), 270, { col: "green", ...dl(row1, 0.3 + 0.04 * k) }) + circ(thx(k), 214, 7, { col: "ink", ...row1 });
    s += B(300 + 26 * k, 270, 26, 30, "", { k: "green", r: 0, ...dl(row1, 0.6 + 0.04 * k) });
  }
  s += B(300, 270, 208, 30, "", { k: "ring-amber", r: 3, ...o });
  s += T(60, 382, ["scattered", "addresses"], { size: 17, col: "ink2", lh: 1.3, ...row2 });
  for (let k = 0; k < 8; k++) {
    const sx = 80 + 135 * k, used = (k * 3 + 2) % 8;
    for (let c = 0; c < 8; c++) s += B(sx + 13 * c, 450, 13, 24, "", { k: c === used ? "orange" : "tile", r: 0, ...dl(row2, 0.4 + 0.05 * k) });
    s += B(sx, 450, 104, 24, "", { k: "ring-amber", r: 3, ...dl(row2, 0.4 + 0.05 * k) });
    s += L(thx(k), 381, sx + 13 * used + 6.5, 450, { col: "orange", ...dl(row2, 0.2 + 0.05 * k) }) + circ(thx(k), 374, 7, { col: "ink", ...row2 });
  }
  return s;
}

/* the kernel's time, with its fixed costs */
const R_TIME = { x: 150, y: 195, w: 920, h: 270 };
function timeline(o = {}, small = {}) {
  let s = T(160, 214, "our kernel: " + f0(MB) + " MB in " + T_MS + " ms", { size: 18, col: "ink2", ...o });
  s += B(160, 228, 900, 44, "", { k: "blue", r: 6, ...o, ...(o.s != null ? { fx: "grow-x" } : {}) }) + B(160, 228, Math.max(3, 900 * FIX / (T_MS * 1000)), 44, "", { k: "red", r: 1, ...dl(o, 0.8) });
  s += T(160, 304, "fixed costs ≈ " + FIX + " µs: " + FIX_PCT + "% of the time", { size: 18, col: "red-ink", ...dl(o, 1) });
  const tot = T_SMALL + FIX, wb = 900 * T_SMALL / tot;
  s += T(160, 360, "a " + SMALL_MB + " MB kernel, zoomed in", { size: 18, col: "ink2", ...small });
  s += B(160, 374, wb, 44, "bytes: " + f1(T_SMALL) + " µs", { k: "blue", r: 6, size: 17, ...dl(small, 0.2) }) + B(160 + wb, 374, 900 - wb, 44, "fixed: " + FIX + " µs", { k: "red", r: 6, size: 17, ...dl(small, 0.6) });
  s += T(160, 456, "best possible: " + f0(BW_SMALL) + " GB/s, " + f0(BW_SMALL / ACH * 100) + "% of " + f0(ACH), { f: "disp", size: 22, w: 750, col: "red-ink", ...dl(small, 1) });
  return s;
}

/* Little's law: a pipe from the SMs to memory, with the loads in flight inside it */
const R_PIPE = { x: 70, y: 240, w: 1060, h: 300 };
function pipe(o = {}, need = {}, now = {}, done = false) {   // done: as it ends, with only our kernel's loads
  let s = B(80, 250, 170, 110, "SMs", { k: "core", size: 22, ...o }) + B(950, 250, 170, 110, "memory", { k: "tile", size: 22, ...o });
  s += L(250, 286, 950, 286, { col: "ink3", ...thick(2) , ...o }) + L(250, 324, 950, 324, { col: "ink3", ...thick(2), ...o });
  s += T(600, 274, "loads →", { size: 16, a: "middle", col: "ink3", ...o }) + T(600, 350, "← data", { size: 16, a: "middle", col: "ink3", ...o });
  s += T(600, 394, "round trip ≈ " + LAT + " ns", { f: "disp", size: 22, w: 700, a: "middle", ...dl(o, 0.5) });
  if (!done) for (let k = 0; k < NPK; k++) s += B(262 + k * 38, 293, 24, 24, "", { k: "green", r: 4, ...dl(need, 0.4 + 0.05 * k), ...(need.s != null ? { fx: "pop" } : {}), ...(now.s != null ? { x: now.s } : {}) });
  for (let k = 0; k < NPK_NOW; k++) s += B(262 + k * 38, 293, 24, 24, "", { k: "orange", r: 4, ...dl(now, 0.2 + 0.05 * k), ...(now.s != null ? { fx: "pop" } : {}) });
  s += T(600, 452, "bandwidth = bytes in flight ÷ latency", { f: "disp", size: 28, w: 750, a: "middle", ...need });
  s += T(600, 494, f0(ACH) + " GB/s × " + LAT + " ns = " + kb(INFL) + " in flight", { f: "mono", size: 22, a: "middle", ...dl(need, 0.6) });
  s += T(600, 534, "our kernel: " + f0(BW) + " GB/s × " + LAT + " ns = " + kb(INFL_NOW), { f: "mono", size: 22, a: "middle", col: "orange-ink", ...dl(now, 0.6) });
  return s;
}

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "A kernel moves 400 MB in 2 ms on a 500 GB/s GPU. Is that good?",
  steps: [
    "A kernel moves 400 MB in 2 ms, on a GPU whose memory is rated at 500 GB/s. Is that good?"
  ],
  svg() {
    let s = "";
    s += T(80, 190, ["A kernel moves 400 MB", "in 2 ms on a 500 GB/s GPU.", "Is that good?"], { f: "disp", size: 58, w: 750, lh: 1.14, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and memory", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the arithmetic */
scene({
  id: "rate", act: 0, title: "400 MB in 2 ms is 200 GB/s: 40% of the rated 500",
  steps: [
    "Norms and activations do almost no math per byte, so memory alone sets their speed: they are memory-bound. Take the core of a norm, the sum of the squares of 100 million FP32 values. It reads 400 MB from memory and writes back a single number.",
    "400 MB is 0.4 GB, and 2 ms is 0.002 seconds. Divided, that is 200 GB/s: 40% of the 500 on the spec sheet.",
    "Check the units first. If your tool's 400 MB really means 400 MiB, the kernel read 419 million bytes, and the rate is about 210 GB/s. Bandwidth specs count in decimal gigabytes."
  ],
  svg() {
    let s = "";
    s += B(90, 110, 280, 100, "GPU memory", { k: "tile", size: 22, sub: f0(NV / 1e6) + " million FP32 values", ss: 16, s: 0, fx: "pop" });
    s += AR(370, 160, 520, 160, { col: "blue", ...thick(3), s: 0, d: 0.4 }) + T(445, 146, "reads " + f0(MB) + " MB", { size: 17, a: "middle", col: "blue-ink", s: 0, d: 0.5 });
    s += B(520, 110, 220, 100, "kernel", { k: "core", size: 22, sub: "sum of x²", ss: 17, s: 0, d: 0.6, fx: "pop" });
    s += AR(740, 160, 870, 160, { col: "ink3", s: 0, d: 0.9 }) + T(805, 146, "1 number", { size: 17, a: "middle", col: "ink2", s: 0, d: 1 });
    s += B(870, 128, 150, 64, "result", { k: "card", size: 20, s: 0, d: 1.1, fx: "pop" });
    s += T(600, 300, MB / 1000 + " GB ÷ " + T_MS / 1000 + " s = " + f0(BW) + " GB/s", { f: "mono", size: 34, w: 600, a: "middle", s: 1, type: true });
    s += gauge(1, { s: 1, d: 0.8 });
    s += T(600, 506, "if “400 MB” means 400 MiB: " + f0(MIB / 1e6) + " MB ÷ " + T_MS + " ms ≈ " + f0(BW_MIB) + " GB/s", { size: 20, a: "middle", col: "amber-ink", s: 2 });
    return s;
  }
});

/* 2 · the peak */
scene({
  cont: true, id: "peak", act: 0, title: "500 GB/s is a peak that no real access pattern reaches",
  steps: [
    "So the kernel runs at 40% of 500. But where does 500 come from? It is the bus width times the data rate, here 320 pins at 12.5 Gb/s each: what the pins could carry if every cycle moved data.",
    "Real memory loses cycles to refresh, to switching rows, and to turning around between reads and writes. So even a plain copy kernel reaches only part of the peak, often 85 to 95%, depending on the device.",
    "Measure that figure on your own GPU, with a streaming copy. Say it gives 450 GB/s here. Against that, our kernel's 200 is 44%: less than half of what the memory can actually deliver."
  ],
  svg() {
    let s = gauge(1);
    s += T(600, 140, PINS + " pins × " + GBPS + " Gb/s ÷ 8 = " + f0(NOM) + " GB/s", { f: "mono", size: 28, a: "middle", s: 0, d: 0.3, type: true });
    s += T(600, 178, "if every cycle moved data", { size: 18, a: "middle", col: "ink3", s: 0, d: 1.2 });
    s += T(600, 248, "cycles lost to", { size: 17, a: "middle", col: "ink3", s: 1 });
    [["refresh", 300, 150], ["row switches", 470, 180], ["read ↔ write turnarounds", 670, 240]].forEach(([t, x, w], i) => {
      s += B(x, 264, w, 38, t, { k: "orange", size: 17, r: 19, s: 1, d: 0.3 + 0.3 * i, fx: "pop" });
    });
    s += B(gx(0.85 * NOM), 362, gx(0.95 * NOM) - gx(0.85 * NOM), 58, "", { k: "green", r: 4, s: 1, x: 2, d: 1.4 });
    s += T(gx(0.9 * NOM), 344, "a copy: often 85–95%", { size: 16, a: "middle", col: "green-ink", s: 1, x: 2, d: 1.6 });
    s += G(L(gx(ACH), 356, gx(ACH), 426, { col: "green", ...thick(4) }) + T(gx(ACH), 344, "copy: " + f0(ACH), { size: 16, a: "middle", col: "green-ink" }), { s: 2, fx: "pop" });
    s += T(600, 506, f0(BW) + " ÷ " + f0(ACH) + " = " + f0(PCT_ACH) + "% of what this GPU can stream", { f: "disp", size: 26, w: 750, a: "middle", s: 2, d: 0.6 });
    return s;
  }
});

/* 3 · the roofline */
scene({
  cont: true, id: "roofline", act: 1, title: "Judge by bandwidth only if the kernel is memory-bound",
  steps: [
    "That comparison assumes memory is what limits the kernel. The roofline shows both limits: a kernel can't run faster than the GPU's peak FLOPs, or than its bandwidth times the kernel's arithmetic intensity, the FLOPs it does per byte.",
    "Say this GPU peaks at 20 TFLOP/s. Divided by 500 GB/s, the two lines meet at 40 FLOPs per byte: the ridge point. Left of it, memory sets the limit.",
    "Our kernel does a multiply and an add per 4-byte value: 0.5 FLOPs per byte, far left of the ridge. It is memory-bound, so bandwidth is the right yardstick. A large matrix multiply sits right of the ridge, and is judged by its FLOPs instead."
  ],
  svg() {
    let s = moveAway(gauge(2), R_GAUGE);
    s += roof({ s: 0, d: 0.6 }, { s: 1 }, { s: 2 });
    s += T(820, 250, PEAK_TF + " TFLOP/s ÷ " + f0(NOM) + " GB/s", { f: "mono", size: 20, s: 1, d: 0.4 });
    s += T(820, 288, "= " + f0(RIDGE) + " FLOPs per byte", { f: "disp", size: 26, w: 750, s: 1, d: 0.8 });
    s += T(820, 372, FPV + " FLOPs ÷ " + BPV + " bytes", { f: "mono", size: 20, s: 2, d: 0.4 });
    s += T(820, 410, "= " + AI + " FLOPs per byte", { f: "disp", size: 26, w: 750, col: "orange-ink", s: 2, d: 0.8 });
    s += chip(0, { s: 2, d: 2.2, fx: "pop" });
    return s;
  }
});

/* 4 · the bytes */
scene({
  cont: true, id: "bytes", act: 1, title: "Check that memory moved only the bytes the kernel needs",
  steps: [
    "Both the rate and the intensity assume the kernel moved 400 MB. That is the logical count, the bytes the kernel needs. But memory moves data in whole 32-byte sectors.",
    "When a warp's 32 threads read 32 neighbouring floats, that is 128 bytes in 4 sectors: every byte moved is used.",
    "When each thread reads from a different place, each 4-byte float pulls in its own sector: 1,024 bytes moved for 128 used, 8 times the traffic. A cache can go the other way, serving reads so that memory moves fewer bytes.",
    "A profiler such as Nsight Compute counts the bytes that actually crossed the memory bus. Say it reports about 400 MB here: no bytes are wasted."
  ],
  svg() {
    let s = moveAway(roof(), R_ROOF) + chips(1);
    s += sectors({ s: 0, d: 0.7 }, { s: 1 }, { s: 2 });
    s += T(528, 291, "one sector: " + SECTOR + " bytes", { size: 17, col: "amber-ink", s: 0, x: 1, d: 1 });
    s += T(528, 291, COAL + " B moved, all used", { size: 18, col: "green-ink", s: 1, d: 1 });
    s += T(600, 516, nice(SCAT) + " B moved for " + COAL + " B used: " + SCAT / COAL + "× the traffic", { size: 19, a: "middle", col: "red-ink", s: 2, d: 1.2 });
    s += B(880, 180, 280, 106, "profiler: DRAM bytes", { k: "term", f: "mono", size: 16, sub: "≈ " + f0(MB) + " MB", ss: 26, sf: "mono", s: 3, fx: "pop" });
    s += chip(1, { s: 3, d: 1, fx: "pop" });
    return s;
  }
});

/* 5 · the time */
scene({
  cont: true, id: "launch", act: 1, title: "At 2 ms, the fixed costs are a rounding error",
  steps: [
    "The other half of the division is the time. Every kernel pays fixed costs: launching, and a tail when the last blocks run on a mostly idle GPU. They are on the order of microseconds; at 5 µs, that is 0.25% of 2 ms.",
    "For a small kernel they would decide the answer. Reading 4 MB at 450 GB/s takes about 9 µs; add 5 more, and the best possible rate is 288 GB/s. Our kernel is long enough that this isn't the gap."
  ],
  svg() {
    let s = moveAway(sectors(), R_SECT) + chips(2);
    s += timeline({ s: 0, d: 0.6 }, { s: 1 });
    s += chip(2, { s: 1, d: 1.8, fx: "pop" });
    return s;
  }
});

/* 6 · Little's law */
scene({
  cont: true, id: "inflight", act: 1, title: "Bandwidth = bytes in flight ÷ latency",
  steps: [
    "So the bytes and the time are right, and the kernel still reaches only 44%. The next suspect is latency. A load takes several hundred nanoseconds to come back from memory; say 500 ns.",
    "Little's law ties these together: bandwidth equals bytes in flight divided by latency. To stream 450 GB/s with 500 ns of latency, the GPU must keep 225 KB of loads in flight at every moment.",
    "Run it backwards on our kernel. 200 GB/s at 500 ns means only about 100 KB in flight. So the first thing to check is whether the kernel keeps enough loads in flight."
  ],
  svg() {
    let s = moveAway(timeline(), R_TIME) + chips(3);
    s += pipe({ s: 0, d: 0.6 }, { s: 1 }, { s: 2 });
    s += chip(3, { s: 2, d: 1.4, fx: "pop" });
    return s;
  }
});

/* 7 · per SM */
const smx = i => 80 + (i % 10) * 40, smy = i => 200 + Math.floor(i / 10) * 40, tw = n => n / 2048 * 560;
scene({
  cont: true, id: "per-sm", act: 1, title: "Wider loads put more bytes in flight per thread",
  steps: [
    "Those bytes in flight come from threads waiting on loads, spread over the GPU's SMs. Say it has 40: each SM then needs about 5.6 KB in flight.",
    "With one 4-byte load per thread, that is about 1,400 threads per SM, all waiting at once. An SM holds at most 2,048 threads, fewer on many GPUs, and registers or shared memory often allow fewer still.",
    "Load 16 bytes at a time, four floats per instruction, and about 350 threads are enough. So: wider loads, several loads issued before the first is used, and enough occupancy. Latency grows as memory gets busy, so treat these counts as a lower bound."
  ],
  svg() {
    let s = moveAway(pipe({}, {}, {}, true), R_PIPE) + chips(4);
    for (let i = 0; i < SMS; i++) s += B(smx(i), smy(i), 34, 34, "", { k: "core", r: 5, s: 0, d: 0.6 + 0.015 * i, fx: "pop" });
    s += T(80, 386, SMS + " SMs", { size: 18, col: "ink2", s: 0, d: 1.2 });
    s += T(560, 230, kb(INFL) + " ÷ " + SMS + " SMs", { f: "mono", size: 22, s: 0, d: 1.2 });
    s += T(560, 270, "≈ " + kb(PER_SM) + " in flight per SM", { f: "disp", size: 28, w: 750, s: 0, d: 1.6 });
    s += T(560, 326, "threads waiting on loads, per SM", { size: 16, col: "ink3", s: 1 });
    s += L(560 + tw(2048), 340, 560 + tw(2048), 486, { col: "red", dash: true, s: 1, d: 0.2 });
    s += T(560 + tw(2048), 506, "most an SM holds: " + nice(2048), { size: 15, a: "end", col: "red-ink", s: 1, d: 0.3 });
    s += T(560, 362, "one 4-byte load each: ≈ " + nice(Math.round(THR4 / 100) * 100) + " threads", { size: 18, w: 600, s: 1, d: 0.4 });
    s += B(560, 372, tw(THR4), 34, "", { k: "amber", r: 6, s: 1, d: 0.6, fx: "grow-x" });
    s += T(560, 438, "one 16-byte load each: ≈ " + nice(Math.round(THR16 / 10) * 10) + " threads", { size: 18, w: 600, s: 2 });
    s += B(560, 448, tw(THR16), 34, "", { k: "green", r: 6, s: 2, d: 0.3, fx: "grow-x" });
    s += T(80, 540, "latency grows as memory gets busy: treat these as lower bounds", { size: 16, col: "ink3", s: 2, d: 1.6 });
    return s;
  }
});

/* 8 · the answer */
scene({
  id: "takeaways", act: 2, title: "Not yet: 44% of what this GPU can actually stream",
  steps: [
    "So, is 200 GB/s good? It is 40% of the rated 500, and 44% of the 450 a copy reaches. For a memory-bound kernel, that leaves more than half of the deliverable bandwidth unused.",
    "Judge a kernel's bandwidth against a measured copy on the same GPU, and only when the kernel is memory-bound. Right of the ridge, count FLOPs instead.",
    "Then use the gap to decide where to look: bytes moved against bytes needed, fixed costs against the kernel's length, and bytes in flight against what Little's law asks for."
  ],
  svg() {
    let s = "";
    [
      ["Not yet: " + f0(PCT_ACH) + "% of what this GPU can stream.", f0(PCT_NOM) + "% of the rated " + f0(NOM) + " GB/s; " + f0(PCT_ACH) + "% of a measured copy's " + f0(ACH) + ".", "orange"],
      ["Judge bandwidth only for memory-bound kernels.", AI + " FLOPs per byte, far left of the ridge at " + f0(RIDGE) + ".", "blue"],
      ["Let the gap tell you where to look.", "bytes moved vs needed · fixed costs · bytes in flight", "green"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});


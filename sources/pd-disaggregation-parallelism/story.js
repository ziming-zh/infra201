/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["Two phases, two bottlenecks", "Fit first", "The prefill pool", "The decode pool", "Sizing the pools", "The answer"];
const RAIL = ["Phases", "Fit", "Prefill", "Decode", "Size", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. The inputs are illustrative round numbers, not one product. */
const PARAMS = 70e9, BYTES = 2;                  // a dense model: 70 billion parameters in BF16
const W = PARAMS * BYTES / 1e9;                  // 140 GB of weights
const KV_MB = 0.25;                              // KV cache per token, in MB
const PROMPT = 3000, ANSWER = 1000, SEQ = PROMPT + ANSWER;
const KV_SEQ = SEQ * KV_MB / 1000;               // 1 GB per sequence at full length
const MEM = 80, BW = 3, TFLOPS = 1000;           // per GPU: GB of memory, TB/s, TFLOP/s (peak)
const NODE = 8, LINK = 400;                      // GPUs per node; GB/s per GPU on the links inside a node
const HID = 8192, LAYERS = 80, ARS = 2 * LAYERS; // hidden size; TP all-reduces twice per layer
const TTFT_T = 500, TPOT_T = 50;                 // latency targets, ms
const RATE = 50;                                 // requests per second
const LONG = 30000;                              // a long prompt, in tokens
const EXPERTS = 256, TOPK = 8, SHARE = EXPERTS / TOPK;   // mixture-of-experts: each expert sees one token in 32

const BAL = TFLOPS / BW;                         // 333 FLOPs per byte: the GPU's balance point
const PF_GS = 2 * PARAMS * PROMPT / (TFLOPS * 1e12);     // 0.42 GPU-seconds of compute per prompt, at peak
const DEC1 = W / BW;                             // ms to read 140 GB at 3 TB/s (GB ÷ TB/s = ms)
const TPS = [1, 2, 4, 8];
const free = t => MEM - W / t;                   // GB per GPU left after the weights
const seqs = t => (free(t) > 0 ? free(t) * t / KV_SEQ : 0);   // full-length sequences per instance
const perGpu = t => seqs(t) / t;
const arMs = (t, tok) => (t > 1 ? ARS * 2 * (t - 1) / t * tok * HID * BYTES / (LINK * 1e9) * 1000 : 0);   // ring all-reduce, bandwidth term only
const pfC = t => PF_GS / t * 1000, pfA = t => arMs(t, PROMPT), pfT = t => pfC(t) + pfA(t);   // ms per prompt
const pfGS = t => pfT(t) * t / 1000;             // GPU-seconds per prompt
const longS = t => 2 * PARAMS * LONG / (TFLOPS * 1e12) / t;  // seconds of compute alone, long prompt
const FULL = MEM / BW;                           // ms to read a full GPU once: 26.7
const stepMs = t => FULL + arMs(t, seqs(t));     // decode step with the cache full
const tokS = t => perGpu(t) / stepMs(t) * 1000;  // tokens per second per GPU
const PF_TP = 2, DEC_TP = 8;                     // what the example picks
const pfCap = 1000 / pfT(PF_TP);                 // prompts per second per prefill instance
const decCap = seqs(DEC_TP) / (ANSWER * stepMs(DEC_TP) / 1000);   // requests per second per decode instance
const pfInst = RATE / pfCap, decInst = RATE / decCap;
const pfGpus = pfInst * PF_TP, decGpus = decInst * DEC_TP;
const XFER_GB = PROMPT * KV_MB / 1000, XFER = XFER_GB * RATE;      // 0.75 GB per request; GB/s between the pools
const perExp = seqs(DEC_TP) / SHARE;             // tokens per expert per step from one decode instance
const needTok = SHARE * BAL;                     // tokens per step for every expert to reach the balance point
const needGpus = needTok / perGpu(DEC_TP);
const pfPerExp = PROMPT / SHARE, pfPrompts = Math.ceil(BAL / pfPerExp);

const cm = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const r0 = v => cm(Math.round(v));
const f1 = v => (Math.round(v * 10) / 10).toFixed(1), f2 = v => (Math.round(v * 100) / 100).toFixed(2);
const gbs = v => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));   // 70, 17.5, 62.5

/* ---- drawing helpers ---- */
const frameR = f => `<rect x="${f[0]}" y="${f[1]}" width="${f[2]}" height="${f[3]}" fill="none" stroke="none"/>`;
/* a framed drawing, drawn where a move by (mx, my, ms) about its frame's centre leaves it */
function placed(inner, f, mv) {
  const cx = f[0] + f[2] / 2, cy = f[1] + f[3] / 2;
  return `<g transform="translate(${cx + mv.mx} ${cy + mv.my}) scale(${mv.ms}) translate(${-cx} ${-cy})">${inner}</g>`;
}
const moveTo = (f, g) => ({ mx: g[0] + g[2] / 2 - (f[0] + f[2] / 2), my: g[1] + g[3] / 2 - (f[1] + f[3] / 2), ms: g[2] / f[2] });
const dl = (o, dd) => (o.s != null ? { ...o, d: (o.d || 0) + dd } : o);
const fxo = (o, fx) => (o.s != null ? { ...o, fx } : o);

/* a GPU, and an instance: a group of t GPUs that serves one copy of the model */
const gsq = (x, y, z, o = {}) => B(x, y, z, z, "", { k: "core", r: 4, ...o });
const instW = t => t * 26 + 12;
function inst(x, y, t, o = {}) {
  let s = B(x, y, instW(t), 38, "", { k: o.ghost ? "ghost" : "card", r: 8 });
  for (let i = 0; i < t; i++) s += o.ghost ? "" : gsq(x + 8 + i * 26, y + 8, 22);
  if (o.ghost) s += T(x + instW(t) / 2, y + 25, r0(o.ghost * 100) + "%", { size: 14, w: 600, a: "middle", col: "ink3" });
  const { ghost, ...rest } = o;
  return G(s, rest);
}

/* 1 · the two pools: prompt → prefill → KV cache → decode → answer */
const POOLF = [30, 140, 1140, 220];
function poolBox(x, name, sub, o) {
  let s = B(x, 150, 300, 200, "", { k: "panel", r: 16, ...o });
  s += T(x + 150, 182, name, { f: "disp", size: 23, w: 700, a: "middle", ...o });
  for (let i = 0; i < 4; i++) s += gsq(x + 33 + i * 62, 208, 48, dl(o, 0.1 + i * 0.06));
  return s;
}
function poolsPic(o = {}) {
  let s = frameR(POOLF);
  s += B(40, 205, 150, 80, "prompt", { k: "card", size: 21, sub: cm(PROMPT) + " tokens", ...fxo(o, "rise") });
  s += AR(196, 245, 254, 245, dl(o, 0.3));
  s += poolBox(260, "prefill pool", "", dl(o, 0.4));
  s += AR(566, 245, 634, 245, { col: "amber", ...dl(o, 1.0) });
  s += T(600, 232, "KV cache", { size: 15, a: "middle", col: "amber-ink", ...dl(o, 1.0) });
  s += poolBox(640, "decode pool", "", dl(o, 1.3));
  s += AR(946, 245, 1000, 245, dl(o, 1.8));
  s += B(1006, 195, 158, 100, "answer", { k: "card", size: 21, sub: [cm(ANSWER) + " tokens,", "one at a time"], ...fxo(dl(o, 1.9), "rise") });
  return s;
}
const latLabels = (o = {}) =>
  T(410, 318, "time to first token", { size: 18, a: "middle", col: "blue-ink", ...o }) +
  T(790, 318, "time per output token", { size: 18, a: "middle", col: "blue-ink", ...dl(o, 0.3) });
const POOL_UP = { mx: 0, my: -156, ms: 0.55 };

/* 2 · the gauge: FLOPs per byte of weights read, on a log scale */
const GY = 330;
const gx = v => 150 + Math.log10(v) / 4 * 900;
function gaugeAxis(o = {}) {
  let s = L(150, GY, 1050, GY, { col: "line2", sw: 2, ...o });
  [1, 10, 100, 1000, 10000].forEach(v => {
    s += L(gx(v), GY - 7, gx(v), GY + 7, { col: "line2", sw: 2, ...o });
    s += T(gx(v), GY + 30, cm(v), { size: 16, a: "middle", col: "ink3", ...o });
  });
  s += T(600, GY + 62, "FLOPs per byte of weights read", { size: 17, a: "middle", col: "ink3", ...o });
  return s;
}
function gaugeBal(o = {}) {
  return L(gx(BAL), GY - 74, gx(BAL), GY + 8, { col: "amber", sw: 2.5, dash: true, ...o }) +
    T(gx(BAL), GY - 88, "GPU balance: " + r0(BAL), { size: 18, w: 600, a: "middle", col: "amber-ink", ...o }) +
    T(gx(BAL) - 18, GY - 34, "← waits on memory", { size: 17, a: "end", col: "ink2", ...dl(o, 0.3) }) +
    T(gx(BAL) + 18, GY - 34, "waits on compute →", { size: 17, col: "ink2", ...dl(o, 0.3) });
}
const dotP = (o = {}) => circ(gx(PROMPT), GY, 12, { col: "blue", ...o });
const dotD = (o = {}) => circ(gx(1), GY, 12, { col: "orange", ...o });

/* 3–7 · memory per GPU: one row per TP size */
const MX0 = 200, SC = 6, RH = 44;
const RY = { 1: 110, 2: 200, 4: 290, 8: 380 };
const MEMF = [100, 78, 960, 362];
function memRow(y, t, o = {}) {
  const w = W / t, inside = Math.min(w, MEM);
  let s = T(MX0 - 16, y + 29, t === 1 ? "1 GPU" : "TP" + t, { f: "disp", size: 22, w: 700, a: "end", ...o });
  s += T(MX0 + MEM * SC, y - 8, MEM + " GB", { size: 14, a: "middle", col: "ink3", ...o });
  s += B(MX0, y, MEM * SC, RH, "", { k: "card", r: 6, ...o });
  s += B(MX0, y, inside * SC, RH, (inside * SC > 140 ? "weights " : "") + gbs(w) + " GB", { k: "blue", r: 6, size: 16, ...dl(o, 0.2) });
  if (w > MEM) {
    s += B(MX0 + MEM * SC, y, (w - MEM) * SC, RH, gbs(w - MEM) + " GB over", { k: "red", r: 6, size: 16, dash: true, ...dl(o, 0.5) });
  } else {
    s += T(MX0 + (w + free(t) / 2) * SC, y + 28, gbs(free(t)) + " GB", { size: 16, w: 600, a: "middle", col: "ink2", ...dl(o, 0.4) });
  }
  return s;
}
const memRows = (o = {}) => frameR(MEMF) + TPS.map(t => memRow(RY[t], t, o)).join("");
const THUMB = [40, 72, MEMF[2] * 0.36, MEMF[3] * 0.36];
const TO_THUMB = moveTo(MEMF, THUMB), FROM_THUMB = { mx: -TO_THUMB.mx, my: -TO_THUMB.my, ms: 1 / TO_THUMB.ms };
const MB_Y = 440;                                // the one-GPU row, where the batch scene draws it

/* 5–6 · prefill time per prompt, per TP size */
const CX0 = 260, PXMS = 1.3, CY = { 2: 300, 4: 380, 8: 460 };
const tx = ms => CX0 + ms * PXMS;
function prefillChart(o = {}, show = { ar: true, gs: true }) {
  let s = T(CX0, 262, "compute", { size: 15, col: "ink2", ...o }) + B(CX0 - 22, 250, 14, 14, "", { k: "blue", r: 3, ...o });
  s += L(CX0, 276, CX0, 516, { col: "line2", sw: 2, ...o });
  [2, 4, 8].forEach((t, i) => {
    const y = CY[t];
    s += T(CX0 - 16, y + 29, "TP" + t, { f: "disp", size: 22, w: 700, a: "end", ...o });
    s += B(CX0, y, pfC(t) * PXMS, RH, r0(pfC(t)) + " ms", { k: "blue", r: 4, size: 15, ...fxo(dl(o, 0.3 + i * 0.25), "grow-x") });
  });
  return s;
}
function prefillAr(o = {}) {
  let s = T(CX0 + 110, 262, "all-reduce", { size: 15, col: "ink2", ...o }) + B(CX0 + 88, 250, 14, 14, "", { k: "orange", r: 3, ...o });
  [2, 4, 8].forEach((t, i) => {
    const y = CY[t];
    s += B(tx(pfC(t)), y, pfA(t) * PXMS, RH, "", { k: "orange", r: 4, ...fxo(dl(o, 0.2 + i * 0.25), "grow-x") });
    s += T(tx(pfT(t)) + 10, y + 28, r0(pfT(t)) + " ms", { size: 17, w: 600, col: "ink", ...dl(o, 0.5 + i * 0.25) });
  });
  return s;
}
const gsCol = (o = {}) => T(1100, 262, "GPU·s per prompt", { size: 15, a: "middle", col: "ink3", ...o }) +
  [2, 4, 8].map((t, i) => T(1100, CY[t] + 29, f2(pfGS(t)), { f: "disp", size: 22, w: 700, a: "middle", col: i ? "orange-ink" : "ink", ...dl(o, 0.9 + i * 0.25) })).join("");
const target = (o = {}) => L(tx(TTFT_T), 272, tx(TTFT_T), 520, { col: "amber", sw: 2.5, dash: true, ...o }) +
  T(tx(TTFT_T), 240, "target " + TTFT_T + " ms", { size: 16, w: 600, a: "middle", col: "amber-ink", ...o });
const copies = (t, n, x, y, label, o = {}) => T(x, y - 10, label, { size: 16, col: "ink2", ...o }) +
  Array.from({ length: n }, (_, k) => inst(x + k * (instW(t) + 22), y, t, dl(o, 0.2 + k * 0.12))).join("") +
  T(x + n * (instW(t) + 22) + 4, y + 26, "…", { size: 22, col: "ink3", ...dl(o, 0.2 + n * 0.12) });

/* 8–10 · the decode instance that carries on: TP8 */
const DI = [60, 484];                             // where the decode scene leaves it
const DI_UP = [60, 110];                          // where the experts scene puts it
function decGlyph(x, y, o = {}) {
  return inst(x, y, DEC_TP, o) + T(x + instW(DEC_TP) / 2, y + 60, r0(seqs(DEC_TP)) + " sequences", { size: 16, a: "middle", col: "ink2", ...o });
}
const DIF = [DI[0] - 4, DI[1] - 4, instW(DEC_TP) + 8, 72];

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "Prefill and decode on separate GPUs: how do you choose tensor, data and expert parallel sizes for each?",
  steps: [
    "A disaggregated LLM service runs prefill and decode on separate pools of GPUs. How do you choose the tensor, data and expert parallel sizes for each pool?"
  ],
  svg() {
    let s = "";
    s += T(80, 180, ["Prefill and decode on separate GPUs:", "how do you choose tensor, data", "and expert parallel sizes for each?"], { f: "disp", size: 50, w: 750, lh: 1.16, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 400, "Infra 201 · serving", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 460, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 477v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the running example */
scene({
  id: "pools", act: 0, title: "One model, served by two pools of GPUs",
  steps: [
    "Take one model served by two such pools. While prefill reads the prompt, it also builds the KV cache, the keys and values of every prompt token, and it produces the first token of the answer. Then the decode pool takes that cache over and writes the rest.",
    "Each pool answers to its own latency target. Prefill decides how long the user waits for the first token, and decode decides how quickly each token after it follows. Because the pools are separate, each one can split the model across GPUs in its own way.",
    "To keep the arithmetic easy to follow, the numbers here are round and made up. The model has 70 billion parameters in BF16, which comes to 140 GB of weights, and its KV cache takes 0.25 MB per token. Every request brings a 3,000-token prompt and gets a 1,000-token answer.",
    "Each GPU is roughly a recent data-centre part. It has 80 GB of memory that it reads at 3 TB/s, and it computes 1,000 TFLOP/s. Eight of them share a node, where fast links give each GPU 400 GB/s."
  ],
  svg() {
    let s = poolsPic({ s: 0 });
    s += latLabels({ s: 1 });
    s += T(600, 394, "illustrative numbers", { f: "mono", size: 14, col: "ink3", a: "middle", ls: 1.2, s: 2 });
    s += B(60, 408, 520, 140, "", { k: "card", r: 14, s: 2, fx: "rise" });
    s += T(84, 438, "model", { f: "mono", size: 14, col: "ink3", s: 2 });
    s += T(84, 476, W + " GB of weights", { f: "disp", size: 27, w: 700, s: 2, d: 0.2 });
    s += T(84, 506, PARAMS / 1e9 + " billion parameters × " + BYTES + " bytes (BF16)", { size: 17, col: "ink2", s: 2, d: 0.35 });
    s += T(84, 532, "KV cache: " + KV_MB + " MB per token", { size: 17, col: "ink2", s: 2, d: 0.5 });
    s += B(620, 408, 520, 140, "", { k: "card", r: 14, s: 3, fx: "rise" });
    s += T(644, 438, "GPU", { f: "mono", size: 14, col: "ink3", s: 3 });
    s += T(644, 476, MEM + " GB · " + BW + " TB/s · " + cm(TFLOPS) + " TFLOP/s", { f: "disp", size: 27, w: 700, s: 3, d: 0.2 });
    s += T(644, 506, NODE + " GPUs per node, " + LINK + " GB/s links inside it", { size: 17, col: "ink2", s: 3, d: 0.35 });
    return s;
  }
});

/* 2 · compute-bound and memory-bound */
scene({
  cont: true, id: "bound", act: 0, title: "Prefill is limited by compute, decode by memory bandwidth",
  steps: [
    "Both pools read the same weights, but they do very different amounts of work with them. A BF16 weight takes 2 bytes and costs 2 FLOPs for each token that uses it, so every byte you read does one FLOP per token. And in the time it takes to read one byte, this GPU could do 333 FLOPs. That's its balance point.",
    "Prefill uses each weight for all 3,000 prompt tokens at once, which makes 3,000 FLOPs per byte, far past the balance point. So prefill spends its time computing, and even at full speed a prompt costs 0.42 GPU-seconds.",
    "Decode is the opposite. Each step makes one token per sequence, yet it reads all 140 GB of weights. With one sequence that's one FLOP per byte, so the GPU mostly waits on memory. Reading 140 GB at 3 TB/s takes 47 ms, and all it yields is a single token."
  ],
  svg() {
    let s = G(poolsPic() + latLabels(), { m: 0, md: 0.2, ...POOL_UP });
    s += T(600, 200, "BF16 weight: " + BYTES + " bytes, " + BYTES + " FLOPs per token", { size: 19, a: "middle", col: "ink2", s: 0, d: 0.9 });
    s += gaugeAxis({ s: 0, d: 1.2 });
    s += gaugeBal({ s: 0, d: 1.8 });
    s += dotP({ s: 1, fx: "pop" });
    s += T(gx(PROMPT), GY + 104, "prefill: " + cm(PROMPT) + " FLOPs per byte", { size: 19, w: 600, a: "middle", col: "blue-ink", s: 1, d: 0.3 });
    s += T(gx(PROMPT), GY + 130, "compute-bound: " + f2(PF_GS) + " GPU·s per prompt", { size: 17, a: "middle", col: "ink2", s: 1, d: 0.6 });
    s += dotD({ s: 2, fx: "pop" });
    s += T(120, GY + 104, "decode, one sequence: 1 FLOP per byte", { size: 19, w: 600, col: "orange-ink", s: 2, d: 0.3 });
    s += T(120, GY + 130, "memory-bound: " + r0(DEC1) + " ms per token", { size: 17, col: "ink2", s: 2, d: 0.6 });
    return s;
  }
});

/* 3 · decode needs a batch, and the KV cache caps it */
scene({
  cont: true, id: "batch", act: 0, title: "The KV cache caps the batch decode needs",
  steps: [
    "That's why decode runs many sequences in one batch. One read of the weights then serves all of them, so every sequence you add makes one more token per step without reading the weights again. The compute keeps up until the batch reaches about 333 sequences.",
    "But each sequence brings its own KV cache, which stays in memory and gets read again at every step. At its full length of 4,000 tokens, that's 1 GB per sequence.",
    "So the batch can only grow into whatever memory the weights leave free. On a single 80 GB GPU nothing is left, because the 140 GB of weights don't even fit on their own."
  ],
  svg() {
    let g = gaugeAxis() + gaugeBal() + dotP();
    g += G(dotD(), { m: 0, md: 0.5, mx: gx(BAL) - gx(1) });
    g += T(gx(BAL) - 40, GY + 104, "batch of B sequences: B FLOPs per byte", { size: 19, w: 600, a: "end", col: "orange-ink", s: 0, d: 1.2 });
    let s = G(g, { m: 1, my: -190 });
    s += B(300, 290, 600, 80, "KV cache of one sequence", { k: "amber", size: 21, sub: cm(SEQ) + " tokens × " + KV_MB + " MB = " + KV_SEQ + " GB", s: 1, d: 0.8, fx: "pop" });
    s += memRow(MB_Y, 1, { s: 2 });
    s += T(MX0 + MEM * SC + 10, MB_Y + 72, "no room left for the KV cache", { size: 18, col: "red", a: "middle", s: 2, d: 1 });
    return s;
  }
});

/* 4 · fit first: tensor parallelism */
scene({
  cont: true, id: "fit", act: 1, title: "First make it fit with tensor parallelism",
  steps: [
    "In both pools, then, the first job is to make the model fit. Tensor parallelism splits every weight matrix across a group of GPUs. At TP4, each GPU holds a quarter of every matrix, and because it also owns a quarter of the attention heads, it keeps a quarter of every sequence's KV cache too.",
    "Here's what that does to each GPU's memory, leaving aside the few GB that activations and the runtime need. At TP2, each GPU holds 70 GB of weights and has 10 GB to spare. At TP4, 35 GB of weights leave 45 free, and at TP8, 17.5 GB leave 62.5.",
    "What it costs is communication. Twice in every layer, the GPUs all-reduce their activations, and none of them can go on until that's done. That's why tensor parallelism stays on one node's fast links, which here means eight GPUs at most."
  ],
  svg() {
    let s = G(memRow(MB_Y, 1), { m: 0, my: RY[1] - MB_Y, md: 0.2 });
    /* the pictogram: one weight matrix cut into four column strips, one per GPU */
    s += T(380, 236, "one weight matrix", { size: 17, a: "middle", col: "ink2", s: 0, x: 1, d: 1.0 });
    s += B(300, 250, 160, 160, "", { k: "ghost", r: 2, s: 0, x: 1, d: 1.0 });
    for (let k = 0; k < 4; k++) {
      s += B(620 + k * 120, 280, 100, 100, "", { k: "card", r: 10, s: 0, x: 1, d: 1.3 + k * 0.08 });
      s += T(670 + k * 120, 404, "GPU " + (k + 1), { size: 15, a: "middle", col: "ink3", s: 0, x: 1, d: 1.3 + k * 0.08 });
    }
    for (let k = 0; k < 4; k++) s += G(B(300 + k * 40, 250, 40, 160, "", { k: "blue", r: 2 }), { s: 0, x: 1, d: 1.0, m: 0, md: 1.8 + k * 0.15, mx: 350 + k * 80, my: 0, ms: 0.6 });
    s += T(850, 266, "TP4", { f: "disp", size: 22, w: 700, a: "middle", s: 0, x: 1, d: 1.3 });
    s += T(850, 440, "each: ¼ of every matrix, ¼ of every KV cache", { size: 18, a: "middle", col: "blue-ink", s: 0, x: 1, d: 2.6 });
    [2, 4, 8].forEach((t, i) => { s += memRow(RY[t], t, { s: 1, d: 0.2 + i * 0.5 }); });
    /* the node: TP stays on its fast links */
    s += T(600, 462, "TP all-reduce: twice per layer, inside one node", { size: 17, a: "middle", col: "orange-ink", s: 2, d: 0.6 });
    s += B(220, 474, 760, 74, "", { k: "panel", r: 12, s: 2 });
    s += T(236, 494, "one node", { f: "mono", size: 13, col: "ink3", s: 2 });
    s += L(330, 511, 870, 511, { col: "orange", sw: 4, s: 2, d: 0.4, fx: "draw" });
    for (let k = 0; k < NODE; k++) s += gsq(330 + k * 70, 491, 40, { s: 2, d: 0.1 + k * 0.05 });
    return s;
  }
});

/* 5 · prefill: the smallest TP that meets the target */
scene({
  cont: true, id: "prefill", act: 2, title: "Prefill takes the smallest TP that meets its target",
  steps: [
    "Start with the prefill pool. A prompt's KV cache is small, so every size from TP2 up fits, and the choice comes down to speed. More GPUs share the compute, so at full speed a 3,000-token prompt takes 210 ms at TP2, 105 at TP4 and 53 at TP8.",
    "The all-reduce doesn't shrink that way, though. However many GPUs share the work, each one still exchanges at least the whole activation twice per layer, and unless that overlaps with compute it adds 20, 29 and 34 ms. So each step up in TP saves less time while the GPU time per prompt grows, from 0.46 to 0.54, then 0.70 GPU-seconds.",
    "Say the first token has to arrive within 500 ms. TP2 meets that with room left over for queueing, and it spends the least GPU time per prompt. So this prefill pool runs TP2, and when traffic grows it adds more TP2 copies, which is data parallelism."
  ],
  svg() {
    let s = G(memRows(), { m: 0, md: 0.2, ...TO_THUMB });
    s += prefillChart({ s: 0, d: 1.0 });
    s += prefillAr({ s: 1 });
    s += gsCol({ s: 1 });
    s += target({ s: 2 });
    s += circ(tx(pfT(2)) + 108, CY[2] + 22, 13, { col: "green", s: 2, d: 0.6, fx: "pop" }) + CK(tx(pfT(2)) + 108, CY[2] + 22, 13, "paper", { s: 2, d: 0.6 });
    s += copies(PF_TP, 6, 470, 120, "more traffic: more TP2 copies", { s: 2, d: 1.0 });
    return s;
  }
});

/* 6 · long prompts */
scene({
  cont: true, id: "longprompt", act: 2, title: "Long prompts push prefill onto more GPUs",
  steps: [
    "Long prompts change that. A 30,000-token prompt needs at least ten times the compute, so it takes 2.1 seconds at TP2, and even TP8 needs 0.53, which misses the 500 ms target before any all-reduce. On top of that, attention's cost grows with the square of the prompt's length.",
    "So the longest prompts you have to serve decide the prefill TP, up to the eight GPUs in a node. Beyond that, context parallelism splits the prompt's tokens across GPUs, even across nodes. Each GPU works on its own chunk, and for attention only the keys and values travel around a ring, which is little traffic next to the compute a long prompt needs."
  ],
  svg() {
    let s = placed(memRows(), MEMF, TO_THUMB);
    s += prefillChart() + prefillAr() + target();
    s += circ(tx(pfT(2)) + 108, CY[2] + 22, 13, { col: "green" }) + CK(tx(pfT(2)) + 108, CY[2] + 22, 13, "paper");
    s += copies(PF_TP, 6, 470, 120, "more traffic: more TP2 copies", { s: 0, x: 1 });
    /* the long prompt: compute alone, drawn under each bar */
    s += B(640, 250, 14, 14, "", { k: "red", r: 3, s: 0, d: 0.2 }) + T(662, 262, cm(LONG) + "-token prompt", { size: 15, col: "red-ink", s: 0, d: 0.2 });
    [2, 4, 8].forEach((t, i) => {
      const y = CY[t] + 50, end = tx(longS(t) * 1000), cut = end > 1150;
      const v = longS(t), lab = (v >= 1 ? String(Math.round(v * 100) / 100) : f2(v)) + " s";
      s += B(CX0, y, (cut ? 1150 : end) - CX0, 18, "", { k: "red", r: 3, s: 0, d: 0.4 + i * 0.3, fx: "grow-x" });
      s += T(cut ? 1142 : end + 8, y + 14, cut ? lab + " →" : lab, { size: 14, w: 600, a: cut ? "end" : "start", col: "red-ink", s: 0, d: 0.9 + i * 0.3 });
    });
    /* context parallelism: the prompt's tokens split across GPUs in two nodes, K and V passed around a ring */
    s += T(470, 92, "context parallelism", { size: 16, w: 600, col: "ink2", s: 1 });
    for (let k = 0; k < 4; k++) {
      s += B(470 + k * 165, 104, 155, 22, "", { k: "red", r: 3, s: 1, d: 0.2 + k * 0.1 });
      s += AR(547 + k * 165, 130, 547 + k * 165, 150, { s: 1, d: 0.5 + k * 0.1, hs: 8 });
      s += gsq(527 + k * 165, 152, 40, { s: 1, d: 0.6 + k * 0.1 });
    }
    s += B(510, 146, 290, 52, "", { k: "ghost", r: 8, s: 1, d: 0.8 }) + B(840, 146, 290, 52, "", { k: "ghost", r: 8, s: 1, d: 0.8 });
    [[569, 690], [734, 855], [899, 1020]].forEach(([a, b], i) => {
      s += AR(a, 172, b, 172, { col: "orange", sw: 2.5, hs: 9, s: 1, d: 1.2 + i * 0.15 });
      s += T((a + b) / 2, 164, "K, V", { size: 13, a: "middle", col: "orange-ink", s: 1, d: 1.2 + i * 0.15 });
    });
    s += ARC([1042, 194, 1042, 216, 547, 216, 547, 196], { col: "orange", sw: 2.5, hs: 9, s: 1, d: 1.7 });
    return s;
  }
});

/* 7 · decode: room for the batch */
scene({
  cont: true, id: "decode", act: 3, title: "Decode picks a TP that leaves room to batch",
  steps: [
    "Now the decode pool, where memory decides. Go back to the memory on each GPU. Whatever the weights leave free holds the batch's KV cache, at 1 GB per sequence.",
    "A copy of the model at TP2 has room for only 20 sequences, which is 10 per GPU. At TP4 a copy holds 180, or 45 per GPU, and at TP8 it holds 500, or 62.5 per GPU.",
    "When the cache is full, each step reads nearly all 80 GB on every GPU, which takes about 27 ms, well inside a 50 ms target per token. So the tokens a GPU makes each second grow with the sequences it holds, and at TP4 a GPU makes about four times as many as at TP2.",
    "TP8 holds 39% more sequences per GPU than TP4, but now its all-reduces span eight GPUs, in every layer of every step. So decode takes TP8 here, as long as those all-reduces stay cheap, and keeps TP4 as the candidate to measure it against. When traffic grows, the pool adds more TP8 copies."
  ],
  svg() {
    let s = G(placed(memRows(), MEMF, TO_THUMB), { m: 0, md: 0.2, ...FROM_THUMB });
    [2, 4, 8].forEach((t, i) => {
      const y = RY[t], x0 = MX0 + W / t * SC;
      s += B(x0, y, free(t) * SC, RH, (free(t) * SC > 150 ? "KV cache " : "") + gbs(free(t)) + " GB", { k: "amber", r: 6, size: 15, s: 0, d: 1.3 + i * 0.2, fx: "grow-x" });
      s += T(720, y + 20, r0(seqs(t)) + " sequences · " + gbs(perGpu(t)) + " per GPU", { size: 18, w: 600, s: 1, d: 0.2 + i * 0.4 });
      s += T(720, y + 43, cm(Math.round(tokS(t) / 10) * 10) + " tokens/s per GPU", { size: 16, col: "green-ink", s: 2, d: 0.8 + i * 0.3 });
    });
    s += T(600, 478, "cache full: each step reads ~" + MEM + " GB per GPU → " + r0(FULL) + " ms, target " + TPOT_T + " ms", { size: 18, a: "middle", col: "ink2", s: 2, x: 3, d: 0.2 });
    s += B(700, RY[8] - 6, 400, RH + 12, "", { k: "ring-amber", r: 10, s: 3, d: 0.2 });
    s += T(1100, RY[8] - 14, "+" + r0((perGpu(8) / perGpu(4) - 1) * 100) + "% per GPU over TP4", { size: 15, w: 600, a: "end", col: "amber-ink", s: 3, d: 0.4 });
    s += decGlyph(DI[0], DI[1], { s: 3, d: 0.6, fx: "rise" });
    s += T(DI[0] + instW(DEC_TP) + 30, DI[1] - 10, "more traffic: more TP8 copies", { size: 16, col: "ink2", s: 3, d: 0.9 });
    for (let k = 1; k < 4; k++) s += inst(DI[0] + k * (instW(DEC_TP) + 30), DI[1], DEC_TP, { s: 3, d: 0.9 + k * 0.15 });
    return s;
  }
});

/* 8 · experts: pool many GPUs' batches */
scene({
  cont: true, id: "experts", act: 3, title: "With experts, decode spreads them across many GPUs",
  steps: [
    "Now suppose the model is a mixture of experts, and take that decode copy with its 500 sequences. If each feed-forward layer had 256 experts and each token used 8 of them, every expert would see one token in 32, which is only about 16 tokens per step.",
    "An expert's weights are only used well near the balance point of 333 tokens per read. Getting every expert there takes about 10,700 tokens per step, and at TP8's 62.5 sequences per GPU, that's about 170 GPUs' worth. So attention runs data-parallel, with each GPU keeping its own sequences and KV cache, while the experts are spread across all of those GPUs. That's expert parallelism.",
    "In every layer, an all-to-all sends each token to the GPUs that hold its 8 experts, and back again. Unlike TP's all-reduce, this exchange often crosses nodes, which it can afford because each GPU sends only its own tokens, and the transfer can overlap with another micro-batch's compute.",
    "Prefill needs much less of this. A single 3,000-token prompt already gives each expert about 94 tokens, and 4 prompts in one step pass the balance point. So a prefill pool gets by with a modest expert-parallel size, while a decode pool uses one that's often several times larger."
  ],
  svg() {
    let s = G(decGlyph(DI[0], DI[1]) + frameR(DIF), { m: 0, md: 0.2, mx: DI_UP[0] - DI[0], my: DI_UP[1] - DI[1] });
    /* 256 experts: 32 × 8; one token lights 8 of them */
    const EX = 470, EY = 84, lit = [3, 37, 70, 101, 142, 175, 203, 250];
    for (let i = 0; i < EXPERTS; i++) {
      const c = i % 32, r = Math.floor(i / 32), on = lit.includes(i);
      s += B(EX + c * 20, EY + r * 18, 15, 13, "", { k: on ? "orange" : "tile", r: 2, s: 0, d: on ? 1.6 : 0.8 + c * 0.012 });
    }
    s += T(EX, 74, EXPERTS + " experts per layer · " + TOPK + " per token", { size: 16, col: "ink2", s: 0, d: 0.8 });
    s += T(DI_UP[0] + instW(DEC_TP) / 2, 210, "≈ " + r0(perExp) + " tokens per expert", { size: 18, w: 600, a: "middle", col: "red", s: 0, d: 2.0 });
    /* many GPUs, each with its own attention batch and a share of the experts */
    s += T(600, 252, "≈ " + cm(Math.round(needTok / 100) * 100) + " tokens per step → ≈ " + Math.round(needGpus / 10) * 10 + " GPUs", { f: "disp", size: 22, w: 700, a: "middle", s: 1, d: 0.2 });
    for (let k = 0; k < 11; k++) {
      const x = 60 + k * 96;
      s += B(x, 296, 84, 100, "", { k: "card", r: 8, s: 1, d: 0.8 + k * 0.06 });
      s += B(x + 6, 302, 72, 42, "attention", { k: "blue", r: 5, size: 12, sub: "own KV", s: 1, d: 1.0 + k * 0.06 });
      s += B(x + 9, 352, 30, 36, "", { k: "orange", r: 4, s: 1, d: 1.6 + k * 0.06 }) + B(x + 45, 352, 30, 36, "", { k: "orange", r: 4, s: 1, d: 1.65 + k * 0.06 });
    }
    s += T(1120, 352, "…", { size: 28, a: "middle", col: "ink3", s: 1, d: 1.9 });
    s += B(300, 270, 14, 14, "", { k: "blue", r: 3, s: 1, d: 2.2 }) + T(322, 282, "attention: data parallel", { size: 16, w: 600, col: "blue-ink", s: 1, d: 2.2 });
    s += B(640, 270, 14, 14, "", { k: "orange", r: 3, s: 1, d: 2.4 }) + T(662, 282, "experts: expert parallel", { size: 16, w: 600, col: "orange-ink", s: 1, d: 2.4 });
    /* the all-to-all */
    [[0, 3], [1, 6], [2, 9], [4, 8], [5, 10], [7, 2]].forEach(([a, b], i) => {
      const xa = 102 + a * 96, xb = 102 + b * 96, h = 22 + Math.abs(b - a) * 4;
      s += ARC([xa, 398, xa, 398 + h, xb, 398 + h, xb, 400], { col: "orange", sw: 2, hs: 9, s: 2, d: 0.2 + i * 0.12 });
    });
    s += T(600, 488, "all-to-all: each token to its experts' GPUs, and back", { size: 17, a: "middle", col: "orange-ink", s: 2, d: 1.0 });
    s += B(90, 504, 495, 48, "prefill: ≈ " + r0(pfPerExp) + " per expert from one prompt → modest EP", { k: "blue", r: 10, size: 16, s: 3, fx: "rise" });
    s += B(615, 504, 495, 48, "decode: ≈ " + r0(perExp) + " per expert from one instance → wide EP", { k: "orange", r: 10, size: 16, s: 3, d: 0.3, fx: "rise" });
    return s;
  }
});

/* 9 · how many of each */
scene({
  cont: true, id: "ratio", act: 4, title: "Pool sizes follow the lengths and request rate",
  steps: [
    "Back to the dense model. The last thing to settle is how many copies each pool needs. A TP2 prefill copy spends 230 ms per prompt, so it handles about 4.4 prompts a second. A TP8 decode copy holds 500 sequences through 1,000 steps of 32 ms, so it finishes about 15 requests a second.",
    "Say 50 requests arrive every second. Running flat out, that takes 23 GPUs of prefill and 26 of decode, and you'd add headroom on top, because a prompt that waits in a queue adds to the time to first token. Longer prompts shift GPUs toward prefill, and longer answers shift them toward decode.",
    "Then each request's KV cache, 0.75 GB of it, has to cross the network from one pool to the other, which adds up to 37.5 GB per second at this rate. It leaves prefill split two ways but has to arrive split eight ways, so the transfer also re-splits it.",
    "These estimates assume full speed and ignore queueing and uneven lengths, so all they do is narrow the candidates to prefill at TP2 or TP4, decode at TP4 or TP8, and a range of pool sizes. Run each candidate on real traffic, and keep the one that serves the most requests per GPU while both latency targets hold."
  ],
  svg() {
    const D0 = [672, 186];
    let s = B(50, 96, 510, 330, "", { k: "panel", r: 16, s: 0 }) + B(640, 96, 510, 330, "", { k: "panel", r: 16, s: 0 });
    s += G(decGlyph(DI_UP[0], DI_UP[1]) + frameR([DI_UP[0] - 4, DI_UP[1] - 4, DIF[2], DIF[3]]), { m: 0, md: 0.5, mx: D0[0] - DI_UP[0], my: D0[1] - DI_UP[1] });
    s += T(70, 128, "prefill pool · TP" + PF_TP, { f: "disp", size: 22, w: 700, s: 0 }) + T(660, 128, "decode pool · TP" + DEC_TP, { f: "disp", size: 22, w: 700, s: 0 });
    s += T(70, 156, r0(pfT(PF_TP)) + " ms per prompt → " + f1(pfCap) + " prompts/s each", { size: 16, col: "ink2", s: 0, d: 0.6 });
    s += T(660, 156, r0(stepMs(DEC_TP)) + " ms × " + cm(ANSWER) + " steps → " + r0(decCap) + " requests/s each", { size: 16, col: "ink2", s: 0, d: 1.2 });
    s += T(600, 78, RATE + " requests per second, at full load", { size: 17, w: 600, a: "middle", s: 1 });
    const nP = Math.ceil(pfInst), nD = Math.ceil(decInst);
    /* whole instances, and the last one only partly used at this rate */
    for (let k = 0; k < nP; k++) s += inst(76 + (k % 4) * 118, 186 + Math.floor(k / 4) * 58, PF_TP, { s: k ? 1 : 0, d: k ? 0.2 + k * 0.08 : 0.4, fx: k ? undefined : "pop", ghost: k === nP - 1 ? pfInst - (nP - 1) : 0 });
    for (let k = 1; k < nD; k++) s += inst(D0[0] + (k % 2) * 238, D0[1] + Math.floor(k / 2) * 92, DEC_TP, { s: 1, d: 0.6 + k * 0.15, ghost: k === nD - 1 ? decInst - (nD - 1) : 0 });
    s += T(305, 404, "≈ " + r0(pfGpus) + " GPUs", { f: "disp", size: 24, w: 700, a: "middle", s: 1, d: 1.4 });
    s += T(895, 404, "≈ " + r0(decGpus) + " GPUs", { f: "disp", size: 24, w: 700, a: "middle", s: 1, d: 1.6 });
    s += AR(562, 300, 638, 300, { col: "amber", sw: 3, s: 2 });
    s += T(600, 286, XFER_GB + " GB", { size: 14, w: 600, a: "middle", col: "amber-ink", s: 2, d: 0.3 });
    s += T(600, 324, f1(XFER) + " GB/s", { size: 14, w: 600, a: "middle", col: "amber-ink", s: 2, d: 0.5 });
    s += T(600, 344, "÷" + PF_TP + " → ÷" + DEC_TP, { size: 14, a: "middle", col: "ink2", s: 2, d: 0.8 });
    [["prefill TP2", "blue"], ["prefill TP4", "blue"], ["decode TP4", "orange"], ["decode TP8", "orange"], ["pool sizes", "card"]].forEach(([l, k], i) => {
      s += B(70 + i * 214, 448, 196, 44, l, { k, r: 22, size: 17, s: 3, d: 0.1 + i * 0.1, fx: "pop" });
    });
    s += T(600, 530, "keep the one serving the most requests per GPU within both targets", { size: 18, w: 600, a: "middle", col: "green-ink", s: 3, d: 0.9 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "takeaways", act: 5, title: "Size each pool from its own bottleneck and target",
  steps: [
    "So, back to the question. Prefill and decode hit different limits, so decide each pool on its own, from its own bottleneck and its own latency target. Start by making the model fit. The weights plus the KV cache set the smallest tensor- or expert-parallel size, and tensor parallelism stays inside one node.",
    "Prefill is limited by compute, so it takes the smallest TP that meets the first-token target, a larger one for long prompts, and context parallelism once a node isn't enough. Decode is limited by memory, so it takes a TP that leaves room for a large batch, and with experts, a wide expert-parallel group behind data-parallel attention.",
    "After that, the number of copies and the size of each pool follow from the request rate and the lengths. Estimates only narrow the field, so benchmark the candidates and keep the one that serves the most requests per GPU within both targets."
  ],
  svg() {
    let s = "";
    [
      ["Make it fit first.", "Weights plus KV cache set the smallest TP or EP, and TP stays inside a node.", "blue"],
      ["Size each pool from its own bottleneck.", "Prefill: the smallest TP that meets its target. Decode: room for a big batch, wide EP.", "orange"],
      ["Then add copies, size the pools, measure.", "Copies and pool sizes follow the traffic. Keep what serves the most per GPU.", "green"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

/* The narration says numbers too: each step must say exactly the numbers computed for it (digits only;
   a number glued to a letter, as in TP8 or BF16, is a name, not a number). Runs on both languages. */
(function checkNarration() {
  const need = {
    start: [[]],
    pools: [[], [], [PARAMS / 1e9, W, KV_MB, cm(PROMPT), cm(ANSWER)], [MEM, BW, cm(TFLOPS), LINK]],
    bound: [[BYTES, BYTES, r0(BAL)], [cm(PROMPT), f2(PF_GS)], [W, BW, r0(DEC1)]],
    batch: [[r0(BAL)], [cm(SEQ), KV_SEQ], [MEM, W]],
    fit: [[], [gbs(W / 2), gbs(free(2)), gbs(W / 4), gbs(free(4)), gbs(W / 8), gbs(free(8))], []],
    prefill: [[cm(PROMPT), r0(pfC(2)), r0(pfC(4)), r0(pfC(8))], [r0(pfA(2)), r0(pfA(4)), r0(pfA(8)), f2(pfGS(2)), f2(pfGS(4)), f2(pfGS(8))], [TTFT_T]],
    longprompt: [[cm(LONG), f1(longS(2)), f2(longS(8)), TTFT_T], []],
    decode: [[KV_SEQ], [r0(seqs(2)), gbs(perGpu(2)), r0(seqs(4)), gbs(perGpu(4)), r0(seqs(8)), gbs(perGpu(8))], [MEM, r0(FULL), TPOT_T], [r0((perGpu(8) / perGpu(4) - 1) * 100)]],
    experts: [[EXPERTS, TOPK, SHARE, r0(seqs(DEC_TP)), r0(perExp)], [r0(BAL), cm(Math.round(needTok / 100) * 100), gbs(perGpu(DEC_TP)), Math.round(needGpus / 10) * 10], [TOPK], [cm(PROMPT), r0(pfPerExp), pfPrompts]],
    ratio: [[r0(pfT(PF_TP)), f1(pfCap), r0(seqs(DEC_TP)), cm(ANSWER), r0(stepMs(DEC_TP)), r0(decCap)], [RATE, r0(pfGpus), r0(decGpus)], [XFER_GB, f1(XFER)], []],
    takeaways: [[], [], []]
  };
  const norm = v => String(v).replace(/,/g, "");
  const said = t => { const out = []; const re = /(?:^|[^A-Za-z0-9.])(\d[\d,]*(?:\.\d+)?)/g; let m; while ((m = re.exec(t))) out.push(norm(m[1].replace(/,$/, ""))); return out; };
  const bad = [];
  SCENES.forEach(sc => {
    const want = need[sc.id];
    if (!want || want.length !== sc.steps.length) { bad.push(sc.id + ': no number list for every step'); return; }
    sc.steps.forEach((t, k) => {
      const uniq = xs => [...new Set(xs)].sort().join(" ");
      const a = uniq(said(t)), b = uniq(want[k].map(norm));
      if (a !== b) bad.push(`${sc.id}-${k}: says [${a}], computed [${b}]`);
    });
  });
  /* the claims the narration makes in words */
  if (Math.round(tokS(4) / tokS(2)) !== 4) bad.push('TP4 makes about four times TP2\'s tokens per GPU');
  if (!(pfT(2) < TTFT_T && longS(8) * 1000 > TTFT_T && LONG / PROMPT === 10)) bad.push('TTFT claims');
  if (!(FULL < TPOT_T && stepMs(DEC_TP) < TPOT_T && tokS(8) > tokS(4) && pfGS(2) < pfGS(4))) bad.push('decode claims');
  if (!(W > MEM && W / 2 < MEM && seqs(DEC_TP) > BAL && seqs(4) < BAL)) bad.push('fit claims');
  if (bad.length) { if (typeof window === "undefined") throw new Error('narration disagrees: ' + bad.join("; ")); else console.error('narration disagrees:', bad); }
})();


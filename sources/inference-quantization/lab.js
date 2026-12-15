/* Which part of inference to quantize: one GPU serving one model, live, with the weights in BF16, INT4 or FP8.
   Built by scripts/lab.py into episodes/inference-quantization/interactive.html; checked headless by scripts/lab_check.py.
   Model shapes: config.json on Hugging Face; parameter counts: model cards. GPUs: NVIDIA datasheets (capacity, memory
   bandwidth, dense BF16 and FP8 tensor throughput, FP32 throughput). The INT4 layout (4-bit codes, a 2-byte scale per
   128 weights) is the episode's. Efficiencies and the unpacking cost are assumptions, stated in LAB.fine. */
const MODELS = [
  { id: "llama31-8b", name: "Llama 3.1 8B", layers: 32, hidden: 4096, q: 32, kv: 8, hd: 128, vocab: 128256, params: 8.03e9 },
  { id: "qwen25-32b", name: "Qwen2.5 32B", layers: 64, hidden: 5120, q: 40, kv: 8, hd: 128, vocab: 152064, params: 32.5e9 }];
const GPUS = [   // alu: FP32 FLOPS on the regular cores, where unpacking runs
  { id: "l4", name: "L4 · 24 GB", mem: 24 * GB, bw: 300e9, flops: 121e12, alu: 30.3e12 },
  { id: "l40s", name: "L40S · 48 GB", mem: 48 * GB, bw: 864e9, flops: 362e12, alu: 91.6e12 },
  { id: "h100", name: "H100 SXM · 80 GB", mem: 80 * GB, bw: 3.35e12, flops: 989e12, alu: 67e12 }];
const FMTS = { bf16: { b: 2, x: 1, name: "BF16" }, int4: { b: 0.5 + 2 / 128, x: 1, name: "INT4" }, fp8: { b: 1, x: 2, name: "FP8" } };   // b: bytes per weight, x: tensor rate over BF16
const UTIL = 0.9, ACT = 1.5 * GB, BLOCK = 16, MAXSEQ = 256, QCAP = 3000, LOAD = 2 * GB, BUDGET = 8192;
const BWEFF = 0.8, MFU = 0.5, ALUEFF = 0.5, UNPACK = 2, TILE = 64, OVER = 3e-4, WIN = 3;   // UNPACK: instructions per weight, once per TILE rows
const model = p => MODELS.find(m => m.id === p.model) || MODELS[0], gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[0];
const gb = b => (b / GB).toFixed(b < 9.95 * GB ? 1 : 0) + " GB";
const ms = s => !isFinite(s) ? "—" : s >= 1 ? fmtT(s) : s < 0.01995 ? (s * 1e3).toFixed(1) + " ms" : Math.round(s * 1e3) + " ms";
const short = s => !isFinite(s) ? "—" : s >= 60 ? Math.round(s / 60) + " min" : fmtT(s);
const bws = b => b >= 1e12 ? (b / 1e12).toFixed(2) + " TB/s" : Math.round(b / 1e9) + " GB/s";
const fname = p => p.fmt === "int4" ? (p.unpack === "separate" ? L("INT4, separate pass", "INT4，单独解包") : L("INT4, fused", "INT4，融合解包")) : FMTS[p.fmt].name;

/* what a deployment holds: weights, the KV pool, and the constants a step's cost needs */
function setup(p) {
  const m = model(p), g = gpu(p), f = FMTS[p.fmt] || FMTS.bf16, sep = p.fmt === "int4" && p.unpack === "separate";
  const emb = m.vocab * m.hidden, lin = m.params - 2 * emb;   // embedding and output layer are separate tables
  const W = lin * f.b + 2 * emb * 2, scratch = sep ? lin / m.layers * 2 : 0, use = g.mem * UTIL;
  const pool = use - W - ACT - scratch, kt = 2 * m.layers * m.kv * m.hd * 2;
  return { m, g, f, sep, emb, lin, W, scratch, use, pool, kt, read: lin * f.b + emb * 2, blocks: pool > 0 ? Math.floor(pool / (kt * BLOCK)) : 0 };
}
/* one pass through the model for `rows` tokens: the larger of memory time and SM time, or for a separate unpack pass,
   first the copy and then a BF16 multiply. Returns the parts too, for the close-up. */
function part(d, fmt, sep, rows, heads, kvB, attn) {
  const g = d.g, f = FMTS[fmt], bw = g.bw * BWEFF, tc = g.flops * MFU, alu = g.alu / 2 * ALUEFF;
  const kv = kvB / bw, headR = d.emb * 2 / bw, other = (2 * d.emb * heads + attn) / tc;   // the output layer and attention stay in BF16
  if (fmt === "int4" && sep) {
    const cp = d.lin * (f.b + 2) / bw, cpU = d.lin * UNPACK / alu, d1 = Math.max(cp, cpU);
    const rd = d.lin * 2 / bw, math = 2 * d.lin * rows / tc + other, d2 = Math.max(rd + headR + kv, math);
    return { dur: d1 + d2 + OVER, w: headR, copy: cp + rd, kv, math, un: cpU,
      ph: [{ dur: d1, mem: [["copy", cp]], sm: [["un", cpU]] }, { dur: d2, mem: [["copy", rd], ["w", headR], ["kv", kv]], sm: [["math", math]] }] };
  }
  const w = d.lin * f.b / bw + headR, math = 2 * d.lin * rows / (tc * f.x) + other, un = fmt === "int4" ? d.lin * UNPACK * Math.ceil(rows / TILE) / alu : 0;
  const dd = Math.max(w + kv, math + un);
  return { dur: dd + OVER, w, copy: 0, kv, math, un, ph: [{ dur: dd, mem: [["w", w], ["kv", kv]], sm: [["math", math], ["un", un]] }] };
}
/* a decode step of B requests that each hold ctx tokens: this format and BF16 */
function est(p, B, ctx) {
  const d = setup(p), A = 4 * d.m.layers * d.m.q * d.m.hd;
  return { d, c: part(d, p.fmt, d.sep, B, B, B * ctx * d.kt, A * B * ctx), r: part(d, "bf16", false, B, B, B * ctx * d.kt, A * B * ctx) };
}
const fits = (p, d) => d.pool > 0 ? Math.min(MAXSEQ, Math.floor(d.blocks / Math.ceil((p.prompt + p.out) / BLOCK))) : 0;

function makeSim(p0) {
  const R = makeRng(p0.seed), need = t => Math.ceil(t / BLOCK);
  const S = { t: 0, goal: 0, p: p0, next: 0, queue: [], run: [], recent: [], firsts: [], toks: [], qhist: [], decs: [], last: null, evs: [], pre: 0, rej: 0, id: 0, readyAt: 0, free: 0, memWait: false };
  function deploy(reload) {
    S.d = setup(S.p); S.ok = S.d.pool > 0;
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; r.redo = r.P + r.gen; r.nb = 0; r.stage = 1; S.queue.unshift(r); }   // a redeploy drops the running batch back into the queue
    S.run = []; S.free = S.d.blocks; S.decs = []; S.last = null;
    if (reload) S.readyAt = S.t + S.d.W / LOAD;
  }
  const vary = x => Math.max(1, Math.round(x * (0.5 + R())));
  const alloc = (r, n) => { S.free -= n - r.nb; r.nb = n; };
  const release = r => { S.free += r.nb; r.nb = 0; };
  function arrive() {
    const r = { id: S.id++, arr: S.next, P: vary(S.p.prompt), O: vary(S.p.out), gen: 0, nb: 0, first: null, stage: 1 };
    r.redo = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt || !S.ok) { S.t = Math.min(target, S.next, S.t < S.readyAt ? S.readyAt : Infinity); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    /* every running request needs room for its next token; when memory runs out the newest is evicted and recomputed later */
    for (let i = 0; i < S.run.length; i++) {
      const r = S.run[i], n = need(r.P + r.gen + 1);
      while (n - r.nb > S.free) { const v = S.run.pop(); release(v); v.redo = v.P + v.gen; v.stage = 1; S.queue.unshift(v); S.pre++; S.evs.push(S.t); if (v === r) break; }
      if (S.run[i] === r) alloc(r, n);
    }
    /* admit from the queue while a prompt's blocks fit, keeping 1% spare */
    const adm = [], spare = Math.ceil(S.d.blocks * 0.01); let budget = BUDGET;
    while (S.queue.length && S.run.length + adm.length < MAXSEQ) {
      const r = S.queue[0], n = need(r.redo + 1);
      if (S.free - n < spare || (adm.length && budget < r.redo)) break;
      S.queue.shift(); alloc(r, n); budget -= r.redo; adm.push(r); r.stage = 2;
    }
    S.memWait = S.queue.length > 0 && S.free - need(S.queue[0].redo + 1) < spare;
    if (!S.run.length && !adm.length) {
      if (S.queue.length && need(S.queue[0].redo + 1) > S.d.blocks - spare) { S.queue.shift(); S.rej++; }   // can never fit
      S.t = Math.min(target, S.next); return;
    }
    /* decode for the running requests, then prefill for the admitted ones, each one pass through the model */
    const d = S.d, fmt = S.p.fmt, A = 4 * d.m.layers * d.m.q * d.m.hd;
    let dec = null, pre = null;
    if (S.run.length) {
      let ctx = 0; for (const r of S.run) ctx += r.P + r.gen;
      dec = part(d, fmt, d.sep, S.run.length, S.run.length, ctx * d.kt, A * ctx);
      const ref = part(d, "bf16", false, S.run.length, S.run.length, ctx * d.kt, A * ctx);
      S.last = { B: S.run.length, c: dec, r: ref };
    }
    if (adm.length) { let m = 0, att = 0; for (const r of adm) { m += r.redo; att += r.redo * r.redo / 2; } pre = part(d, fmt, d.sep, m, adm.length, m * d.kt, A * att); }
    S.t += (dec ? dec.dur : 0) + (pre ? pre.dur : 0);
    if (dec) S.decs.push([S.t, dec, S.last.r]);
    let n = 0;
    for (const r of S.run) { r.gen++; n++; }
    for (const r of adm) { r.gen = Math.max(r.gen, 1); if (r.first === null) { r.first = S.t; S.firsts.push([S.t, S.t - r.arr]); } n++; S.run.push(r); }
    S.toks.push([S.t, n]);
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; if (r.gen >= r.O) { S.run.splice(i, 1); release(r); r.end = S.t; S.recent.push(r); } }
    if (S.recent.length > 8) S.recent.splice(0, S.recent.length - 8);
  }
  deploy(false);
  S.next = expo(R, S.p.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - Math.max(60, 30 / S.p.rate)) S.qhist.shift();
      while (S.toks.length && S.toks[0][0] < S.t - 5) S.toks.shift();
      while (S.decs.length && S.decs[0][0] < S.t - WIN) S.decs.shift();
      while (S.firsts.length && S.firsts[0][0] < S.t - 30) S.firsts.shift();
      if (S.evs.length > 300) S.evs.splice(0, S.evs.length - 300);
    },
    set(p, id) {
      S.p = p;
      if (id === "model" || id === "gpu" || id === "fmt" || id === "unpack") deploy(true);   // new weights or a new kernel: restart the server
    },
    view() {
      const d = S.d, used = d.blocks - S.free, span = S.toks.length > 1 ? S.t - S.toks[0][0] : 0;
      let n = 0; for (const x of S.toks) n += x[1];
      /* decode steps over the last 3 s: their average time, the same steps with BF16 weights, and where the time went */
      let k = 0, sd = 0, sr = 0; const a = { w: 0, kv: 0, math: 0, un: 0, copy: 0 };
      for (const [, c, r] of S.decs) { k++; sd += c.dur; sr += r.dur; for (const x in a) a[x] += c[x]; }
      const src = k ? a : S.last ? S.last.c : null;
      const lim = !src ? null : d.sep ? "copy" : src.math + src.un > src.w + src.kv ? "math" : src.w >= src.kv ? "w" : "kv";
      const tt = S.firsts.map(x => x[1]), tput = span > 0 ? n / span : 0, demand = S.p.rate * S.p.out, q = S.queue.length;
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && S.t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * demand));
      const shrinking = !growing && q > 3 && (known ? q < qh[0][1] - 2 : tput > demand);
      const step = k ? sd / k : NaN, ref = k ? sr / k : NaN;
      return { S, d, used, frac: d.blocks ? used / d.blocks : 0, tput, ttft: pct(tt, .5), step, ref, lim, n: k,
        slower: k > 0 && S.p.fmt !== "bf16" && sd > 1.03 * sr, growing, shrinking, down: S.t < S.readyAt };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Which part of inference should you quantize, and when does it make serving faster? One GPU serves one model, and every decode step reads all of its weights plus the KV cache of each running request, so the format of the weights changes both how long a step takes and how much memory is left for requests. Choose how the weights are stored and unpacked, and the close-up times each step against the same step with BF16 weights. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "推理时量化哪部分，服务才真的变快？一张 GPU 服务一个模型。decode 每走一步，都要读完全部权重，再读每条在跑请求的 KV cache，所以权重用什么格式，既决定每一步多久，也决定还剩多少显存放请求。选好权重怎么存、怎么解包，放大图会把每一步和同样一步换成 BF16 权重的耗时放在一起比。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the weight format on the left and watch the blue line against the dashed BF16 line.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换一种权重格式，看蓝线落在 BF16 虚线的上方还是下方。"),
  flowTitle: L("THE WHOLE JOB · ONE INFERENCE SERVER", "整个任务 · 一台推理服务器"),
  enter: "ctx",
  speed: 4,
  settle: p => Math.max(5, 8 / p.rate),   // a new state is marked once it has held this long: about eight arrivals
  controls: [
    { id: "model", type: "select", label: L("Model", "模型"), short: L("the model", "模型"), value: "llama31-8b", options: MODELS.map(m => [m.id, m.name]),
      hint: p => { const d = setup(p); return L(`${(d.m.params / 1e9).toFixed(1)}B parameters · ${gb(d.W)} of weights in ${FMTS[p.fmt].name}`, `${(d.m.params / 1e9).toFixed(1)}B 参数 · ${FMTS[p.fmt].name} 权重共 ${gb(d.W)}`); } },
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "l4", options: GPUS.map(g => [g.id, g.name]),
      hint: p => { const g = gpu(p); return L(`${bws(g.bw)} · ${Math.round(g.flops / 1e12)} TFLOPS in BF16, twice that in FP8`, `带宽 ${bws(g.bw)} · BF16 ${Math.round(g.flops / 1e12)} TFLOPS，FP8 翻倍`); } },
    { id: "fmt", type: "seg", label: L("Weight format", "权重格式"), short: L("the weight format", "权重格式"), value: "bf16", options: [["bf16", "BF16"], ["int4", "INT4"], ["fp8", "FP8"]],
      hint: p => p.fmt === "int4" ? L("4-bit codes plus a 2-byte scale per 128 weights. The multiply still runs in BF16.", "4 bit 编码，每 128 个权重再加一个 2 字节的 scale。乘法仍按 BF16 算。")
        : p.fmt === "fp8" ? L("1 byte per weight, and the activations go to FP8 too, so the tensor cores run at twice the BF16 rate.", "每个权重 1 字节，激活也转成 FP8，tensor core 按 BF16 的两倍速度算。")
        : L("2 bytes per weight, nothing to unpack.", "每个权重 2 字节，不用解包。") },
    { id: "unpack", type: "seg", label: L("Unpacking INT4", "INT4 怎么解包"), short: L("the unpacking", "解包方式"), value: "fused", options: [["fused", L("Fused", "融合进乘法")], ["separate", L("Separate pass", "单独一遍")]],
      hint: p => (p.fmt !== "int4" ? L("Only INT4 weights need unpacking. ", "只有 INT4 权重需要解包。")
        : p.unpack === "fused" ? L("The multiply unpacks each tile on chip, again for every 64 rows of the batch. ", "乘法在片上逐块解包，batch 每多 64 行就再解一遍。")
        : L("A separate kernel writes a BF16 copy of each layer to memory, and the multiply reads it back. ", "先用一个单独的 kernel 把每层展开成 BF16 副本写回显存，乘法再读回来。"))
        + L("Changing the model, the GPU, the format or the unpacking redeploys the server.", "改模型、GPU、格式或解包方式，都会让服务重新部署。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 0.3, steps: [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40, 50, 60, 70, 80], fmt: v => v + L(" req/s", " 条/秒") },
    { id: "prompt", type: "range", label: L("Prompt length", "提示长度"), short: L("the prompt length", "提示长度"), value: 1000, steps: [128, 256, 512, 1000, 2000, 4000, 8000, 16000], fmt: v => fmtN(v) + " tok", heavy: 128 },
    { id: "out", type: "range", label: L("Output length", "输出长度"), short: L("the output length", "输出长度"), value: 300, steps: [32, 64, 128, 256, 300, 500, 1000, 2000], fmt: v => fmtN(v) + " tok", heavy: 128,
      hint: () => L("Each request varies by up to half either way.", "每条请求的长度在这个值上下浮动一半以内。") }],
  questions: [
    { k: L("A QUIET SERVER", "不忙的服务"), q: L("Will 4-bit weights make each reply faster?", "权重换成 4 bit，每条回答会更快吗？"),
      set: { model: "llama31-8b", gpu: "l4", fmt: "bf16", unpack: "fused", rate: 0.3, prompt: 1000, out: 300 }, speed: 4,
      try: L("Only a few requests decode together here, so each step mostly reads the weights. Switch the weight format to INT4 and watch the blue line drop below the dashed BF16 line. Then switch the unpacking to a separate pass and see where the blue line goes.",
        "这里同时 decode 的请求只有几条，所以每一步主要花在读权重上。把权重格式换成 INT4，看蓝线落到 BF16 虚线下方。再把解包方式换成单独一遍，看蓝线跑到哪里去。"),
      ans: p => { const ctx = p.prompt + p.out / 2, one = est(Object.assign({}, p, { fmt: "bf16" }), 1, ctx).c.dur, B = clamp(Math.round(p.rate * p.out * one), 1, MAXSEQ);   // about how many decode at once in BF16
        const q = o => est(Object.assign({}, p, o), B, ctx), b = q({ fmt: "bf16" }), i = q({ fmt: "int4", unpack: "fused" }), s = q({ fmt: "int4", unpack: "separate" }), g = gpu(p);
        return L(`With about ${B} request${B > 1 ? "s" : ""} in a step there's very little math, so a BF16 step is mostly the time to read ${gb(b.d.read)} of weights, about ${ms(b.c.dur)} on this ${g.name.split(" ·")[0]}. Packed into 4 bits with a 2-byte scale for every 128 weights, and with the output layer kept in BF16, a step reads ${gb(i.d.read)}, which takes about ${ms(i.c.dur)}. The fused kernel unpacks each tile on chip while the next one loads, so its ${ms(i.c.un)} of unpacking hides behind the read. A separate pass reads the packed weights, writes a full BF16 copy and reads it back, which is 4.5 bytes per weight instead of 2, so a step takes about ${ms(s.c.dur)}, slower than plain BF16. When reading the weights limits the step, packed weights pay off, but only with a kernel that unpacks them where they're used.`,
          `一步里只有 ${B} 条左右的请求，计算量很小，所以 BF16 的一步基本就是读 ${gb(b.d.read)} 权重的时间，在这张 ${g.name.split(" ·")[0]} 上约 ${ms(b.c.dur)}。压成 4 bit、每 128 个权重配一个 2 字节的 scale，输出层仍留 BF16，一步只读 ${gb(i.d.read)}，约 ${ms(i.c.dur)}。融合 kernel 在片上逐块解包，同时下一块已经在读，所以那 ${ms(i.c.un)} 的解包藏在读取后面。单独解包要先读打包的权重，写出一整份 BF16 副本，再读回来，每个权重是 4.5 字节而不是 2 字节，于是一步要 ${ms(s.c.dur)} 左右，比直接用 BF16 还慢。如果卡住这一步的是读权重，打包权重就划算，前提是 kernel 在用到权重的地方就地解包。`); },
      checks: [{ run: 90, expect: v => v.lim === "w" && !v.growing && v.step > 0.055 && v.step < 0.075, says: "BF16 on an L4: weight reads set each step at about 64 ms",
        then: { set: { fmt: "int4" }, run: 90, expect: v => !v.slower && v.step < 0.4 * v.ref && v.lim === "w" && !v.growing, says: "INT4 with a fused kernel: each step under 40% of the BF16 step",
          then: { set: { unpack: "separate" }, run: 120, expect: v => v.slower && v.step > 1.8 * v.ref && v.lim === "copy", says: "a separate unpack pass: each step about twice the BF16 step" } } }] },
    { k: L("A FULL BATCH", "batch 满了"), q: L("Do 4-bit weights still pay when 256 requests share each step?", "256 条请求挤在一步里，4 bit 权重还划算吗？"),
      set: { model: "llama31-8b", gpu: "h100", fmt: "int4", unpack: "fused", rate: 70, prompt: 256, out: 128 }, speed: 4,
      try: L("Here the H100 is busy, so the batch is full, the blue line sits above the dashed BF16 line, and the queue grows. Switch the weight format to FP8, which stores the weights and the activations in 8 bits, and watch both lines and the queue.",
        "这里 H100 很忙，batch 是满的，蓝线在 BF16 虚线上方，队列在涨。把权重格式换成 FP8，也就是权重和激活都存成 8 bit，看两条线和队列怎么变。"),
      ans: p => { const B = MAXSEQ, ctx = p.prompt + p.out / 2, q = o => est(Object.assign({}, p, o), B, ctx);   // a busy server runs a full batch
        const b = q({ fmt: "bf16" }), i = q({ fmt: "int4", unpack: "fused" }), f = q({ fmt: "fp8" });
        return L(`With ${B} requests in a step, a BF16 step reads the weights and the KV cache in ${ms(b.c.w + b.c.kv)} and needs ${ms(b.c.math)} of tensor-core math, so the two are close. INT4 cuts the weight read to ${ms(i.c.w)}, but then the math sets the pace, because the multiply still runs in BF16, and the fused kernel unpacks every weight again for each 64 rows, which adds ${ms(i.c.un)} on the SMs. So an INT4 step takes ${ms(i.c.dur)} where BF16 takes ${ms(b.c.dur)}, and prefill, with thousands of rows, loses even more. FP8 stores the weights and the activations in 8 bits, and FP8 tensor cores run twice as fast as BF16 ones, so the math falls to ${ms(f.c.math)}, the weight read to ${ms(f.c.w)}, and a step takes ${ms(f.c.dur)}. When the matrix math limits the step, or would once the weights shrink, quantize the weights and the activations together, in a format your GPU's tensor cores support.`,
          `一步里有 ${B} 条请求，BF16 读权重加 KV cache 要 ${ms(b.c.w + b.c.kv)}，tensor core 要算 ${ms(b.c.math)}，两者差不多。INT4 把读权重缩到 ${ms(i.c.w)}，可这样一来定节奏的就成了计算，因为乘法仍按 BF16 算，融合 kernel 还要每 64 行把全部权重再解一遍，在 SM 上多花 ${ms(i.c.un)}。所以 INT4 的一步要 ${ms(i.c.dur)}，BF16 只要 ${ms(b.c.dur)}，行数上千的 prefill 亏得更多。FP8 把权重和激活都存成 8 bit，FP8 的 tensor core 比 BF16 快一倍，计算降到 ${ms(f.c.math)}，读权重降到 ${ms(f.c.w)}，一步只要 ${ms(f.c.dur)}。如果卡住这一步的是矩阵乘法，或者权重一压小就会轮到它，那就把权重和激活一起量化，用 GPU 的 tensor core 支持的格式。`); },
      checks: [{ run: 60, expect: v => v.slower && v.step > 1.08 * v.ref && v.lim === "math" && v.growing && v.S.run.length >= MAXSEQ - 4, says: "INT4 with a full batch on an H100: each step slower than BF16, and the queue grows",
        then: { set: { fmt: "fp8" }, run: 120, expect: v => !v.slower && v.step < 0.8 * v.ref && !v.growing && v.S.queue.length < 10, says: "FP8: each step well under BF16, and the queue drains" } }] },
    { k: L("A BIGGER MODEL", "更大的模型"), q: L("Can one 48 GB GPU serve a 32B model?", "一张 48 GB 的卡，能跑 32B 的模型吗？"),
      set: { model: "qwen25-32b", gpu: "l40s", fmt: "bf16", unpack: "fused", rate: 1, prompt: 256, out: 1000 }, speed: 16,
      try: L("In BF16 the weights alone are bigger than the GPU, so the server can't start. Switch the weight format to FP8 and wait until the KV cache fills and the queue climbs. Then switch it to INT4 and watch the queue.",
        "BF16 时光是权重就比显存大，服务起不来。把权重格式换成 FP8，等 KV cache 占满、队列往上涨。再换成 INT4，看队列怎么变。"),
      ans: p => { const o = x => setup(Object.assign({}, p, x)), b = o({ fmt: "bf16" }), f = o({ fmt: "fp8" }), i = o({ fmt: "int4", unpack: "fused" }), bw = b.g.bw * BWEFF;
        const nf = fits(p, f), ni = fits(p, i);
        return L(`In BF16 the ${(b.m.params / 1e9).toFixed(1)} billion parameters need ${gb(b.W)}, more than the ${gb(b.use)} this server may use, so it can't start. FP8 stores one byte per weight, ${gb(f.W)} in all, which leaves ${gb(f.pool)} for the KV cache, room for about ${nf} requests at full length. And every step still reads ${gb(f.read)} of weights, about ${ms(f.read / bw)}. INT4 brings the weights down to ${gb(i.W)} and leaves ${gb(i.pool)} for the KV cache, room for about ${ni} requests, and each step reads ${gb(i.read)}, about ${ms(i.read / bw)}. FP8's faster math doesn't help here, because with a few dozen requests per step it's the weight reads that set the pace. So for a big model on a small GPU, pick the format that frees the most memory and reads the fewest bytes, as long as its unpacking hides behind the read.`,
          `BF16 时 ${(b.m.params / 1e9).toFixed(1)}B 参数要 ${gb(b.W)}，超过这台服务能用的 ${gb(b.use)}，所以起不来。FP8 每个权重 1 字节，一共 ${gb(f.W)}，给 KV cache 留下 ${gb(f.pool)}，满长度时约放得下 ${nf} 条请求。而且每一步还要读 ${gb(f.read)} 权重，约 ${ms(f.read / bw)}。INT4 把权重压到 ${gb(i.W)}，给 KV cache 留下 ${gb(i.pool)}，约放得下 ${ni} 条请求，每一步只读 ${gb(i.read)}，约 ${ms(i.read / bw)}。FP8 算得快在这里帮不上忙，因为每步只有几十条请求，定节奏的是读权重。所以大模型配小显存时，选那个省显存最多、每步读得最少的格式，前提是解包能藏在读取后面。`); },
      checks: [{ run: 30, expect: v => !v.S.ok && v.S.queue.length > 10, says: "BF16: 65 GB of weights don't fit, nothing runs",
        then: { set: { fmt: "fp8" }, run: 150, expect: v => v.S.ok && v.growing && (v.frac > .9 || v.S.memWait) && v.lim === "w", says: "FP8 fits, but the KV cache fills, weight reads limit each step and the queue grows",
          then: { set: { fmt: "int4" }, run: 420, expect: v => !v.growing && v.S.queue.length < 10 && v.frac < .85 && v.step < 0.7 * v.ref, says: "INT4: more room and a shorter read, so the queue drains" } } }] }],

  probe: (v, p) => ({ fmt: p.fmt + (p.fmt === "int4" ? "/" + p.unpack : ""), step: +(v.step * 1e3).toFixed(1), ref: +(v.ref * 1e3).toFixed(1), lim: v.lim, batch: v.S.run.length, queue: v.S.queue.length, kv: Math.round(v.frac * 100) + "%", tput: Math.round(v.tput), demand: Math.round(p.rate * p.out), growing: v.growing }),
  flow(v, p) {
    const S = v.S, col = r => [r.id, r.id % 5];
    return {
      ctx: { text: v.down ? L("loading\nweights", "加载\n权重") : !S.ok ? L("can't\nstart", "起不来") : p.rate + L(" req/s", " 条/秒") },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).slice(0, 4).map(col), text: "\n\n" + "TTFT " + short(v.ttft) },
      kv: { gauge: v.frac, gaugeLabel: S.ok ? gb(Math.max(0, v.d.pool)) : L("no room", "没空间") },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.recent.map(col), text: "\n\n" + fmtN(v.tput) + " tok/s" }
    };
  },
  verdict(v, p) {
    const S = v.S, d = v.d, B = S.last ? S.last.B : 0;
    if (!S.ok) return { head: L("The weights don't fit", "权重放不下"), cls: "bad", hot: "kv",
      text: L(`In ${FMTS[p.fmt].name} the weights need ${gb(d.W)}, but this server may use only ${gb(d.use)} of the GPU, so it can't start.`, `${FMTS[p.fmt].name} 权重要 ${gb(d.W)}，这台服务最多只能用这张卡的 ${gb(d.use)}，所以起不来。`) };
    if (v.down) return { head: L("Redeploying", "重新部署中"), cls: "warn", hot: "decode",
      text: L(`The server restarts and loads ${gb(d.W)} of weights, so nothing runs and new requests queue up.`, `服务在重启，加载 ${gb(d.W)} 权重，什么都不跑，新请求只能排队。`) };
    if (S.readyAt > 0 && S.t - S.readyAt < 30 && S.queue.length > 3) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), cls: "warn", hot: "prefill",
      text: L("The requests that waited through the redeploy all need prefill again, so for a while the GPU spends most steps on prompts.", "重新部署期间积下的请求都要重新 prefill，所以有一阵子 GPU 大部分时间花在读提示上。") };
    if (v.slower) return { head: L("Unpacking costs more than it saves", "解包花的比省的多"), cls: v.growing ? "bad" : "warn", hot: "decode",
      text: d.sep ? L(`Each step writes a BF16 copy of the weights and reads it back, so it takes ${ms(v.step)} where BF16 weights would take ${ms(v.ref)}.`, `每一步都要写出一份 BF16 权重副本再读回来，所以要 ${ms(v.step)}，BF16 权重只要 ${ms(v.ref)}。`)
        : L(`With ${B} requests per step, the BF16 math and the unpacking take longer than the smaller read saves, so a step takes ${ms(v.step)} where BF16 weights would take ${ms(v.ref)}.`, `一步有 ${B} 条请求，BF16 乘法加上解包，比少读的那点时间还长，所以一步要 ${ms(v.step)}，BF16 权重只要 ${ms(v.ref)}。`) };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched", text: L("Throughput is above demand, so the GPU is working through the requests that piled up.", "吞吐高于需求，GPU 正在处理之前积下的请求。") };
    if (v.growing && (v.frac > .9 || S.memWait)) return { head: L("KV cache full, requests wait", "KV cache 满了，请求在等"), cls: "bad", hot: "kv",
      text: L(`The weights leave ${gb(d.pool)} for the KV cache, and it's full, so new requests wait for memory while each step still reads ${gb(d.read)} of weights.`, `权重只给 KV cache 留下 ${gb(d.pool)}，已经占满，新请求只能等显存，而每一步照样要读 ${gb(d.read)} 权重。`) };
    if (v.growing && S.run.length >= MAXSEQ) return { head: L("Batch limit reached", "达到批大小上限"), cls: "bad", hot: "sched", text: L(`${MAXSEQ} requests already decode together, and steps aren't short enough to keep up.`, `已有 ${MAXSEQ} 条请求一起 decode，每一步还是不够快，跟不上。`) };
    if (v.growing) return { head: L("The GPU can't keep up", "GPU 算不过来"), cls: "bad", hot: "decode", text: L("There's memory to spare, but each step takes too long, so requests arrive faster than they finish.", "显存还有空，但每一步太慢，请求来得比做完得快。") };
    const faster = p.fmt !== "bf16" && v.n ? L(` That's ${ms(v.step)} a step where BF16 weights would take ${ms(v.ref)}.`, `一步 ${ms(v.step)}，BF16 权重要 ${ms(v.ref)}。`) : "";
    if (v.lim === "w") return { head: L("Weight reads limit each step", "读权重卡住每一步"), cls: "good", hot: "decode",
      text: L(`Each step reads ${gb(d.read)} of weights for ${B} request${B === 1 ? "" : "s"}, so smaller weights mean faster tokens.`, `每一步为 ${B} 条请求读 ${gb(d.read)} 权重，权重越小，token 出得越快。`) + faster };
    if (v.lim === "kv") return { head: L("KV reads limit each step", "读 KV cache 卡住每一步"), cls: "good", hot: "kv",
      text: L(`${B} requests read their whole history every step, more bytes than the weights, so a smaller weight format helps less here.`, `${B} 条请求每一步都要读完各自的历史，字节数比权重还多，所以压权重在这里帮助不大。`) + faster };
    if (v.lim === "math") return { head: L("Matrix math limits each step", "矩阵乘法卡住每一步"), cls: "good", hot: "decode",
      text: L(`${B} requests share each weight read, so the tensor cores take longer than the read. Only faster math, such as FP8, makes these steps shorter.`, `${B} 条请求共用一次读权重，tensor core 算的时间比读还长。只有算得更快，比如 FP8，才能让这样的一步变短。`) + faster };
    return { head: L("Waiting for requests", "等请求进来"), cls: "good", text: L("No request has reached decode yet.", "还没有请求走到 decode。") };
  },
  metrics(v, p) {
    const S = v.S, d = v.d;
    return [
      [L("Time per decode step", "每步 decode 耗时"), ms(v.step), !v.n ? L("no decode step in the last 3 s", "最近 3 秒没有 decode") : p.fmt === "bf16" ? L(`${fmtN(1 / v.step)} tokens a second per request`, `每条请求每秒 ${fmtN(1 / v.step)} 个 token`) : L(`BF16 weights: ${ms(v.ref)}`, `BF16 权重：${ms(v.ref)}`)],
      [L("Decoding together", "同时 decode"), S.run.length, fmtN(S.queue.length) + L(" waiting · ", " 条在排队 · ") + (v.growing ? L("growing", "在增长") : L("steady", "平稳")) + (S.rej ? L(` · ${S.rej} dropped`, ` · ${S.rej} 条被拒`) : "")],
      [L("Output tokens per second", "每秒输出 token"), fmtN(v.tput), L(`demand is about ${fmtN(p.rate * p.out)}`, `需求约 ${fmtN(p.rate * p.out)}`)],
      [L("Weights in memory", "权重占显存"), gb(d.W), S.ok ? L(`leaves ${gb(d.pool)} for the KV cache`, `给 KV cache 留下 ${gb(d.pool)}`) : L(`this server may use ${gb(d.use)}`, `这台服务最多用 ${gb(d.use)}`)]];
  },
  formula(p, v) {
    const B = Math.max(1, v.S.last ? v.S.last.B : 1), e = est(p, B, p.prompt + p.out / 2), d = e.d, g = d.g, c = e.c, lin = (d.lin / 1e9).toFixed(2) + "B";
    const bw = `${bws(g.bw)} × 80%`, tf = `${Math.round(g.flops * FMTS[p.fmt].x / 1e12)} TFLOPS × 50%`;
    const bytes = p.fmt === "int4" ? "(0.5 + 2/128) B" : FMTS[p.fmt].b + " B";
    const L1 = L(`weights read per step = ${lin} × ${bytes} + output layer ${gb(d.emb * 2)} = ${gb(d.read)}`, `每步读权重 = ${lin} × ${bytes} + 输出层 ${gb(d.emb * 2)} = ${gb(d.read)}`);
    if (d.sep) return L1 + "\n" + L(`separate pass: read ${gb(d.lin * d.f.b)} + write and read back a ${gb(d.lin * 2)} BF16 copy ÷ (${bw}) = ${ms(c.copy)}\nthen a BF16 multiply for ${B} rows, plus ${ms(c.kv)} of KV reads → ${ms(c.dur)} a step, against ${ms(e.r.dur)} in BF16`,
      `单独解包：读 ${gb(d.lin * d.f.b)}，再写出并读回 ${gb(d.lin * 2)} 的 BF16 副本 ÷（${bw}）= ${ms(c.copy)}\n然后为 ${B} 行做 BF16 乘法，加上读 KV ${ms(c.kv)} → 一步 ${ms(c.dur)}，BF16 是 ${ms(e.r.dur)}`);
    return L1 + "\n" + L(`memory: ${gb(d.read)} + KV ${gb(c.kv * g.bw * BWEFF)} ÷ (${bw}) = ${ms(c.w + c.kv)}\nSMs ≈ 2 × ${(d.m.params / 1e9).toFixed(1)}B × ${B} rows ÷ (${tf}) = ${ms(c.math)}${p.fmt === "int4" ? ` + unpacking ${ms(c.un)}` : ""}\nstep ≈ the larger + 0.3 ms = ${ms(c.dur)}, against ${ms(e.r.dur)} in BF16`,
      `显存：${gb(d.read)} + KV ${gb(c.kv * g.bw * BWEFF)} ÷（${bw}）= ${ms(c.w + c.kv)}\nSM ≈ 2 × ${(d.m.params / 1e9).toFixed(1)}B × ${B} 行 ÷（${tf}）= ${ms(c.math)}${p.fmt === "int4" ? ` + 解包 ${ms(c.un)}` : ""}\n一步 ≈ 两者取大 + 0.3 ms = ${ms(c.dur)}，BF16 是 ${ms(e.r.dur)}`);
  },
  chart: {
    title: L("TIME PER DECODE STEP IN MS, AGAINST THE SAME STEPS WITH BF16 WEIGHTS", "每步 decode 耗时（ms），和同样的步换成 BF16 权重相比"), every: 0.5, span: 60, min: 10,
    series: [
      { key: "step", label: L("time per decode step", "每步 decode 耗时"), color: "blue" },
      { key: "ref", label: L("the same steps with BF16 weights", "同样的步换成 BF16 权重"), color: "ink-3", dash: true },
      { key: "queue", label: L("requests waiting", "排队的请求"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ step: v.n ? v.step * 1e3 : undefined, ref: v.n ? v.ref * 1e3 : undefined, queue: v.S.queue.length }),
    ticks: v => v.S.evs.map(t => [t, "red"]), tickLabel: L("a request evicted for lack of KV memory", "有请求因 KV 显存不够被逐出")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO DECODE · WHERE ONE STEP'S TIME GOES, AND ALL OF THIS GPU'S MEMORY", "放大 decode 这一环 · 一步的时间花在哪，和整张卡的显存"),
    note: (p, v) => v.S.last ? L(`${v.S.last.B} request${v.S.last.B === 1 ? "" : "s"} in this step`, `这一步 ${v.S.last.B} 条请求`) : L("no step yet · estimated for one request", "还没跑过一步 · 按一条请求估算"),
    legend: [["blue", L("weights", "权重")], ["red", L("BF16 copy, written and read back", "展开的 BF16 副本，写出再读回")], ["green", L("KV cache", "KV cache")], ["ink-3", L("tensor-core math", "tensor core 计算")], ["orange", L("unpacking", "解包")], ["fill", L("idle or free", "空闲")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, d = v.d, small = w < 500, fs = small ? 9.5 : 10.5, padL = small ? 40 : 52, padR = 8, W = w - padL - padR;
      const last = S.last || (() => { const e = est(p, 1, p.prompt); return { B: 1, c: e.c, r: e.r, guess: true }; })();
      const rows = [[last.c, fname(p), 1], [last.r, L("BF16, the same step", "同样的一步，BF16"), .5]];
      const tmax = Math.max(last.c.dur, last.r.dur) * 1.04, X = s => padL + W * s / tmax;
      const COL = { w: C.blue, copy: C.red, kv: C.green, math: C.ink3, un: C.orange };
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textBaseline = "alphabetic";
      rows.forEach(([c, name, a], k) => {
        const y0 = 14 + k * 64, lane = 17;
        g.fillStyle = C.ink; g.textAlign = "left"; g.globalAlpha = 1;
        g.fillText(K.clip(g, `${name} · ${ms(c.dur)}`, W), padL, y0);
        g.fillStyle = C.ink3; g.textAlign = "right";
        g.fillText(L("memory", "显存"), padL - 5, y0 + 6 + lane - 5); g.fillText("SMs", padL - 5, y0 + 10 + 2 * lane - 5);
        let t = 0;
        for (const ph of c.ph) {
          [[ph.mem, y0 + 6], [ph.sm, y0 + 10 + lane]].forEach(([segs, y]) => {
            g.globalAlpha = a; g.fillStyle = C.fill; g.fillRect(X(t), y, Math.max(1, X(t + ph.dur) - X(t) - 1), lane);
            let x = t;
            for (const [kind, s] of segs) { if (s <= 0) continue; g.fillStyle = COL[kind]; g.fillRect(X(x), y, Math.max(1, X(x + s) - X(x)), lane); x += s; }
          });
          t += ph.dur;
        }
        g.globalAlpha = 1; g.strokeStyle = C.ink2; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(X(c.dur), y0 + 3); g.lineTo(X(c.dur), y0 + 13 + 2 * lane); g.stroke();
      });
      /* a time axis with round ticks */
      const ay = 14 + 2 * 64 - 4, stp = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].map(x => x / 1e3).find(x => tmax / x <= (small ? 4 : 7)) || 1;
      g.fillStyle = C.ink3; g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.strokeStyle = C.line2; g.lineWidth = 1;
      for (let s = 0; s <= tmax + 1e-12; s += stp) { const x = X(s); g.beginPath(); g.moveTo(x, ay - 6); g.lineTo(x, ay - 2); g.stroke(); g.fillText(ms(s).replace(".0 ms", " ms"), clamp(x, padL + 14, padL + W - 16), ay + 8); }
      /* all of this GPU's memory: weights, activations, the BF16 copy, KV used and free, and the 10% held back */
      const my = h - 26, mh = 18, G0 = d.g.mem, Xm = b => W * b / G0, kvUsed = S.ok ? v.used * d.kt * BLOCK : 0;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink3;
      g.fillText(K.clip(g, L(`GPU memory · ${gb(G0)}`, `显存 · ${gb(G0)}`), W * .5), padL, my - 5);
      if (S.ok) { g.textAlign = "right"; g.fillText(K.clip(g, L(`KV cache ${gb(kvUsed)} of ${gb(d.pool)}`, `KV cache 用了 ${gb(kvUsed)}，共 ${gb(d.pool)}`), W * .5), padL + W, my - 5); }
      let x = padL;
      const seg = (b, col, alpha, label) => { const ww = Math.max(0, Math.min(Xm(b), padL + W - x)); g.globalAlpha = alpha; g.fillStyle = col; g.fillRect(x, my, ww, mh); g.globalAlpha = 1;
        if (label && ww > g.measureText(label).width + 8) { g.fillStyle = C.paper; g.textAlign = "left"; g.fillText(label, x + 4, my + mh - 5); } x += ww; };
      const loading = v.down ? clamp(1 - (S.readyAt - S.t) / (d.W / LOAD), 0, 1) : 1;
      if (!S.ok) { seg(d.use, C.red, .85, L(`weights need ${gb(d.W)}`, `权重要 ${gb(d.W)}`)); seg(G0 - d.use, C.line, .55); }
      else {
        seg(d.W * loading, C.blue, 1, L(`weights ${gb(d.W)}`, `权重 ${gb(d.W)}`)); if (loading < 1) seg(d.W * (1 - loading), C.blue, .25);
        seg(ACT, C.line2, 1); if (d.scratch) seg(d.scratch, C.red, 1);
        seg(kvUsed, C.green, 1); seg(Math.max(0, d.pool - kvUsed), C.fill, 1); seg(G0 - d.use, C.line, .55);
      }
      const banner = t => { const cy = 14 + 64 - 4; g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, cy - 20, w, 40); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, cy + 5); };
      if (!S.ok) banner(L(`The weights alone (${gb(d.W)}) don't fit in the ${gb(d.use)} this server may use.`, `单是权重（${gb(d.W)}）就超过了这台服务能用的 ${gb(d.use)}。`));
      else if (v.down) banner(L(`Redeploying · loading weights · ${fmtT(S.readyAt - S.t)} left`, `重新部署 · 正在加载权重 · 还剩 ${fmtT(S.readyAt - S.t)}`));
    }
  },
  how: [
    [L("Requests arrive and wait", "请求到达、排队"), L("Requests come in at random times, on average at the rate you set, and their prompt and output lengths vary by up to half either way. A request waits in the queue until the KV cache has free blocks for its whole prompt.",
      "请求在随机的时刻到来，平均速率就是你设的值，提示和输出长度在设定值上下浮动一半以内。KV cache 腾得出装下整段提示的空闲块之前，请求在队列里等着。")],
    [L("Prefill reads the prompt", "Prefill 读完提示"), L("An admitted request runs prefill, which pushes every prompt token through every layer at once. That's a lot of rows, so prefill runs as fast as the tensor cores allow. INT4 makes it slower, because the multiply still runs in BF16 and every weight is unpacked again for each 64 prompt tokens.",
      "放进来的请求先跑 prefill，把提示里的每个 token 一起送过每一层。行数很多，所以 prefill 的速度取决于 tensor core。INT4 会让它变慢，因为乘法仍按 BF16 算，而且提示每多 64 个 token，全部权重就要再解包一遍。")],
    [L("Each decode step reads every weight", "decode 每一步都读全部权重"), L("Then the running requests decode together, one token each per step. A step reads every weight once, however many requests there are, plus each request's KV cache. With a few requests the read sets the pace, and with hundreds of them each weight is used so many times that the tensor cores do.",
      "之后在跑的请求一起 decode，每步各出一个 token。不管有多少条请求，一步都把全部权重读一遍，再读每条请求的 KV cache。请求少的时候，读取定节奏；请求多到几百条，每个权重要用那么多次，就轮到 tensor core 定节奏。")],
    [L("INT4 weights are unpacked on chip", "INT4 权重在片上解包"), L("INT4 weights are 4-bit codes with a 2-byte scale for every 128 weights. A fused kernel unpacks each tile on the SMs right before the multiply, so the unpacking overlaps the read, but it's repeated for every 64 rows of the batch. A separate pass instead writes a BF16 copy of each layer to memory and reads it back, which moves more bytes than BF16 weights did.",
      "INT4 权重是 4 bit 编码，每 128 个权重配一个 2 字节的 scale。融合 kernel 在乘法之前就地在 SM 上逐块解包，解包和读取重叠，但 batch 每多 64 行就要再解一遍。单独解包则先把每层展开成 BF16 副本写回显存，再读回来，搬的字节比 BF16 权重还多。")],
    [L("Smaller weights leave room", "权重小了，空间就多了"), L("What the weights don't take goes to the KV cache, after 10% held back and 1.5 GB for activations. So a smaller format also lets more requests decode together, and a model that doesn't fit in BF16 may fit in 8 or 4 bits.",
      "权重不占的显存都给 KV cache，只扣掉预留的 10% 和给激活的 1.5 GB。所以格式越小，能一起 decode 的请求越多，BF16 放不下的模型，8 bit 或 4 bit 也许就放得下。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how long each decode step takes, averaged over the last 3 seconds, and the dashed line is how long the same steps would take with BF16 weights. Below the dashed line the format pays off, and above it the unpacking costs more than the smaller read saves. The orange line is the queue, which climbs when the server falls behind, and a redeploy leaves a gap. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.",
      "蓝线是每步 decode 的耗时，按最近 3 秒平均；虚线是同样的步换成 BF16 权重要多久。蓝线在虚线下方，说明这种格式划算；在上方，说明解包花的比少读省的还多。橙线是排队的请求，服务跟不上时它往上爬；重新部署时曲线会断开一段。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. Model shapes come from each model's config.json on Hugging Face and parameter counts from the model cards, and GPU memory, bandwidth, dense BF16 and FP8 tensor throughput and FP32 throughput come from NVIDIA's L4, L40S and H100 datasheets. Only the linear layers inside the transformer blocks are quantized. The embedding and the output layer stay in BF16, as published INT4 and FP8 checkpoints usually keep them, and so do attention and the KV cache. INT4 here means 4-bit codes with one 2-byte scale per group of 128 weights and no zero point, multiplied in BF16. FP8 means 1-byte weights and activations multiplied on FP8 tensor cores at twice the BF16 rate, and the small cost of scaling the activations is left out. Each pass through the model takes the larger of its memory time, at 80% of peak bandwidth, and its SM time, at 50% of peak tensor throughput, plus 0.3 ms. A fused INT4 kernel is assumed to spend 2 instructions per weight on unpacking, at half the peak rate of the FP32 cores, once for every 64 rows of the batch, and a separate pass writes a BF16 copy of each layer and reads it back. The server may use 90% of GPU memory and keeps 1.5 GB for activations. The KV cache is BF16 in blocks of 16 tokens, at most 256 requests decode together, prefill and decode run one after the other in each step, and a redeploy reloads the weights at 2 GB per second. The page doesn't model answer quality, which you have to check separately after quantizing. Real kernels differ a lot, for example in how much unpacking they overlap and how they tile a large batch, so time your own.",
    "这是一个近似模型，在浏览器里实时运行。模型结构取自各模型在 Hugging Face 上的 config.json，参数量取自模型卡；显存容量、带宽、BF16 和 FP8 稠密 tensor 算力以及 FP32 算力取自 NVIDIA 的 L4、L40S 和 H100 数据手册。只量化 Transformer 块里的线性层，embedding 和输出层留在 BF16，公开的 INT4 和 FP8 checkpoint 通常也是这样；attention 和 KV cache 同样是 BF16。这里的 INT4 指 4 bit 编码，每 128 个权重一组，配一个 2 字节的 scale，不存零点，乘法按 BF16 算。FP8 指权重和激活都是 1 字节，在 FP8 tensor core 上按 BF16 两倍的速度相乘，给激活算 scale 的那点开销不计。每过一遍模型，耗时取显存时间和 SM 时间中较大的一个，再加 0.3 ms：显存按峰值带宽的 80% 算，SM 按峰值 tensor 算力的 50% 算。假设融合的 INT4 kernel 解包每个权重花 2 条指令，按 FP32 核心峰值速度的一半执行，batch 每 64 行解一遍；单独解包则把每层写成一份 BF16 副本再读回来。服务最多用 90% 的显存，预留 1.5 GB 给激活。KV cache 为 BF16，按每块 16 个 token 分配，最多 256 条请求一起 decode，每一步先 decode 再 prefill，重新部署时按每秒 2 GB 重新加载权重。本页不模拟回答质量，量化之后要另外检查。真实 kernel 差别很大，比如解包能藏住多少、大 batch 怎么分块，所以要实测你自己的。")
};

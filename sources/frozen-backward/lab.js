/* Frozen backward: training a vision-language adapter through a frozen language model on one GPU, live.
   Built by scripts/lab.py into episodes/frozen-backward/interactive.html; checked headless by scripts/lab_check.py.
   Time and memory come from a full-size job: a 3-billion-parameter language model (28 layers, hidden 3072, vocabulary
   128,256), a 0.4-billion-parameter image encoder giving 576 image tokens, a 12.6-million-parameter adapter and 256 caption
   tokens per example. What the adapter learns is shrunk to one number, as in the episode: the encoder gives a feature x,
   the adapter multiplies it by a, the frozen model multiplies by b = 3, and the loss is half the squared error.
   GPUs: NVIDIA datasheets. Activation sizes: Korthikanti et al. 2022, scaled down for frozen layers (see `fine`).
   The no_grad error text: PyTorch's autograd. */
const LM_P = 3e9, LAYERS = 28, HID = 3072, VOCAB = 128256, IMG = 576, TXT = 256, TOK = IMG + TXT, ENC_P = 0.4e9, ADP_P = 12.6e6;
const KEEP = { train: 32, frozen: 22, nograd: 0 }, KEEP_CKPT = 2;   // bytes kept for backward per token, per layer, in units of the hidden size
const LAYER1 = 32 * HID * TOK, LOGIT = TXT * VOCAB * 6, LGRAD = TXT * VOCAB * 2;   // one layer's working set; logits in BF16 and FP32, and their gradient
const CTX = 0.5 * GiB, MFU = 0.45, BWEFF = 0.8, RELAUNCH = 10, LOAD = (LM_P + ENC_P) * 2 / 2e9, WIN = 8;
const A0 = 0.2, A_STAR = 2 / 3, B0 = 3, LR = 0.0015, LAM = 0.5, NOISE = 0.3;   // the one-number model
const EX2 = 4 * Math.exp(0.125), heldOut = (a, b) => 0.5 * (a * b - B0 * A_STAR) ** 2 * EX2 + 0.5 * NOISE ** 2;   // features are 2·e^(0.25 z), so E[x²] = 4·e^0.125
const GPUS = [
  { id: "l4", name: "L4 · 24 GB", mem: 24 * GB, bw: 300e9, flops: 121e12 },
  { id: "l40s", name: "L40S · 48 GB", mem: 48 * GB, bw: 864e9, flops: 362e12 },
  { id: "h100", name: "H100 SXM · 80 GB", mem: 80 * GB, bw: 3.35e12, flops: 989e12 }];
const gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[1];
const G = b => String(+(b / GiB).toFixed(b < GiB ? 2 : 1)) + " GiB";
const f3 = x => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3).replace("-", "−"), f1 = x => (Math.abs(x) < 0.05 ? 0 : x).toFixed(1).replace("-", "−");
const ms = s => s < 1 ? Math.round(s * 1000) + " ms" : s.toFixed(2) + " s";
const MODE = { frozen: L("frozen", "冻结"), nograd: "no_grad", train: L("trains", "训练") };
const WHERE = { fwd: L("Out of memory in forward", "前向时显存不够"), bwd: L("Out of memory in backward", "反向时显存不够") };

/* the back-of-envelope for one step: what the simulation should show */
function est(p) {
  const g = gpu(p), B = p.batch, m = p.lm, ck = p.ckpt && m !== "nograd", T = B * TOK;
  const F = g.flops * MFU * T / (T + 512);
  const tEnc = B * 2 * ENC_P * IMG / F, tAdp = B * 2 * ADP_P * IMG / F, tLM = B * (2 * LM_P * TOK + 4 * LAYERS * TOK * TOK * HID) / F;
  const dur = { batch: 0.02, fwd: tEnc + tAdp + tLM, loss: 0.02 * tLM, bwd: m === "nograd" ? (p.penalty ? 0.002 : 0) : (m === "train" ? 2 : 1) * tLM + (ck ? tLM : 0) + 2 * tAdp,
    sync: 0.002, opt: m === "train" ? LM_P * 30 / (g.bw * BWEFF) : 0.002 };
  const stat = LM_P * 2 + ENC_P * 2 + ADP_P * 16 + (m === "train" ? LM_P * 12 : 0), grads = m === "train" ? LM_P * 2 : 0;   // FP32 master copy and Adam moments for a trainable model
  const keep = m === "nograd" ? 0 : B * (ck ? KEEP_CKPT : KEEP[m]) * HID * TOK * LAYERS, tr = B * LAYER1, logit = B * LOGIT, lg = B * LGRAD;
  const fwdPeak = stat + keep + logit + tr, bwdStart = stat + keep + logit + lg + (ck ? tr : 0), bwdEnd = stat + grads;
  const bwdPeak = m === "nograd" ? stat + logit : Math.max(bwdStart, bwdEnd), limit = g.mem - CTX;
  const peak = Math.max(fwdPeak, bwdPeak);
  let fail = null, at = 0;
  if (fwdPeak > limit) { fail = "fwd"; at = dur.batch + dur.fwd * clamp((limit - stat) / (fwdPeak - stat), 0, 1); }
  else if (m === "nograd" && !p.penalty) { fail = "grad"; at = dur.batch + dur.fwd + dur.loss; }
  else if (bwdPeak > limit) { fail = "bwd"; at = dur.batch + dur.fwd + dur.loss + dur.bwd * (bwdStart > limit ? 0.02 : clamp((limit - bwdStart) / (bwdEnd - bwdStart), 0, 1)); }
  const step = dur.batch + dur.fwd + dur.loss + dur.bwd + dur.sync + dur.opt;
  return { g, B, m, ck, tLM, dur, step, stat, grads, keep, tr, logit, lg, fwdPeak, bwdStart, bwdEnd, peak: fail === "fwd" ? fwdPeak : peak, limit, fail, at, tput: B / step };
}
/* memory at a point in the step, split the way the close-up draws it */
function memAt(e, ph, f) {
  const base = e.stat - (e.m === "train" ? LM_P * 12 : 0), opt = e.m === "train" ? LM_P * 12 : 0;
  let keep = 0, temp = 0, grads = 0;
  if (ph === "fwd") { keep = e.keep * f; temp = e.tr + (f > 0.9 ? e.logit : 0); }
  else if (ph === "loss") { keep = e.keep; temp = e.logit + e.tr; }
  else if (ph === "bwd") { keep = e.keep * (1 - f); temp = e.m === "nograd" ? e.logit * (1 - f) : (e.logit + e.lg) * Math.max(0, 1 - f * 10) + (e.ck ? e.tr : 0); grads = e.grads * f; }
  else if (ph === "sync" || ph === "opt") grads = e.grads;
  return { base, opt, grads, keep, temp, tot: base + opt + grads + keep + temp };
}
const PH = ["batch", "fwd", "loss", "bwd", "sync", "opt"];

function makeSim(p0) {
  const S = { t: 0, goal: 0, p: p0, e: est(p0), mode: "run", kind: null, downEnd: 0, step: null, stepNo: 0, runs: 0, crashes: 0, imgs: 0, hist: [[0, 0]],
    a: A0, b: B0, last: null, first: null, peak: 0, bwdHigh: 0, need: 0, failAt: null, prevTput: null };
  const R = makeRng(p0.seed * 31 + 7), gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  /* every launch starts from the same adapter, so the runs compare */
  function boot() { S.a = A0; S.b = B0; S.stepNo = 0; S.last = null; S.first = null; S.runs++; S.peak = 0; S.bwdHigh = 0; S.mode = "run"; newStep(); }
  function newStep() {
    const p = S.p, e = S.e = est(p), xs = [], ts = [];
    for (let i = 0; i < p.batch; i++) { const x = 2 * Math.exp(0.25 * gauss()); xs.push(x); ts.push(B0 * A_STAR * x + NOISE * gauss()); }
    let loss = 0, ga = 0, gb = 0;
    xs.forEach((x, i) => { const y = S.b * S.a * x, r = y - ts[i]; loss += r * r / 2; ga += S.b * r * x; gb += S.a * r * x; });
    loss /= xs.length; ga /= xs.length; gb /= xs.length;
    const task = p.lm !== "nograd", pen = p.penalty ? 2 * LAM * S.a : 0;
    const x0 = xs[0], h0 = S.a * x0, y0 = S.b * h0, r0 = y0 - ts[0];
    S.step = { t0: S.t, e, xs, ts, loss, ga: task ? ga : 0, da: (task ? ga : 0) + pen, db: p.lm === "train" ? gb : 0, pen, one: { x: x0, h: h0, y: y0, t: ts[0], L: r0 * r0 / 2, dy: r0, dh: S.b * r0, da: x0 * S.b * r0 }, ends: [] };
    let c = S.t; for (const k of PH) { c += e.dur[k]; S.step.ends.push(c); }
  }
  function finish() {
    const st = S.step, e = st.e;
    const before = heldOut(S.a, S.b);
    S.a -= LR * st.da; S.b -= LR * st.db;
    S.imgs += e.B; S.stepNo++;
    S.last = { loss: heldOut(S.a, S.b), batch: st.loss, ga: st.ga, da: st.da, pen: st.pen, step: e.step, bwd: e.dur.bwd };
    if (!S.first) S.first = { loss: before };
    S.peak = e.peak; S.bwdHigh = memAt(e, "bwd", 0).tot;
  }
  function fail() {
    const st = S.step, e = st.e;
    S.crashes++; S.kind = e.fail; S.need = e.fail === "grad" ? 0 : e.peak; S.failAt = e.fail === "grad" ? "bwd" : e.fail;
    S.mode = "crash"; S.downEnd = S.t + RELAUNCH + LOAD; S.step = null; S.last = null;   // the launcher restarts the job from step 0
  }
  function done() {   // images trained, with credit for the part of a step that will finish
    const st = S.step; let x = S.imgs;
    if (st && !st.e.fail) x += st.e.B * clamp((S.t - st.t0) / st.e.step, 0, 1);
    return x;
  }
  function rate() { const h = S.hist[0], span = S.t - h[0]; return span > 0.5 ? Math.max(0, done() - h[1]) / span : 0; }
  boot();
  return {
    get t() { return S.t; },
    advance(sec) {   // goal clock: each pass ends exactly at an event or at the goal
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 5000) {
        if (S.mode !== "run") { if (S.downEnd > target) { S.t = target; break; } S.t = S.downEnd; boot(); continue; }
        const st = S.step, end = st.e.fail ? st.t0 + st.e.at : st.ends[5];
        if (end > target) { S.t = target; break; }
        S.t = end;
        if (st.e.fail) fail(); else { finish(); newStep(); }
      }
      S.hist.push([S.t, done()]);
      while (S.hist.length > 2 && S.hist[1][0] <= S.t - WIN) S.hist.shift();
    },
    set(p, id) {
      if (S.mode === "run" && S.last) S.prevTput = rate();
      S.p = p; S.e = est(p);
      S.mode = "restart"; S.kind = null; S.downEnd = S.t + RELAUNCH + LOAD; S.step = null; S.last = null; S.first = null;
    },
    view() {
      const st = S.step, e = S.e;
      let stage = null, f = 0;
      if (st) { const i = st.ends.findIndex(x => S.t < x), j = i < 0 ? 5 : i, s0 = j ? st.ends[j - 1] : st.t0; stage = PH[j]; f = clamp((S.t - s0) / Math.max(1e-9, st.ends[j] - s0), 0, 1); }
      return { S, e, st, stage, f, mem: st ? memAt(st.e, stage, f) : null, down: S.mode !== "run", crash: S.mode === "crash", has: !!S.last, tput: rate(), a: S.a, b: S.b };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("An adapter learns to turn image features into inputs for a language model whose weights are frozen. Does backward still have to go through that frozen model? This job trains the adapter on one GPU, step by step, and the close-up follows one feature through the whole path and back. Pick a question below or change how the model is frozen on the left. Each change restarts the job from the same starting adapter, and it's marked on the curve.",
    "适配器要学会把图像特征变成语言模型能用的输入，而语言模型的权重是冻住的。反向传播还得穿过这个冻结的模型吗？这个任务在一张 GPU 上一步步训练适配器，放大图沿着整条路径跟踪一个特征，先前向再反向。选下面一个问题，或者在左边改冻结的方式。每次改动都会让任务从同一个初始适配器重新开始，并标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch the language model to no_grad and watch what backward does.", "<b>从哪里开始都行。</b>选上面一个问题，或者把语言模型切到 no_grad，看反向传播会怎样。"),
  flowTitle: L("THE WHOLE JOB · ONE GPU TRAINING THE ADAPTER", "整个任务 · 一张 GPU 训练适配器"),
  enter: "batch",
  speed: 2, speeds: [1, 2, 8],
  settle: 3,
  controls: [
    { id: "lm", type: "select", label: L("How the language model is frozen", "语言模型怎么冻结"), short: L("the language model", "语言模型"), value: "frozen",
      options: [["frozen", L("Weights frozen, still recorded", "冻结权重，照常记录")], ["nograd", L("Run under no_grad", "放在 no_grad 里运行")], ["train", L("Not frozen, it trains too", "不冻结，一起训练")]],
      hint: p => p.lm === "frozen" ? L("requires_grad is off for its weights, so they get no gradient, but its operations are recorded for backward.", "权重的 requires_grad 关掉了，不会有权重梯度，但运算照常记录，留给反向传播。")
        : p.lm === "nograd" ? L("Nothing in the model is recorded, so backward has no path through it.", "模型里什么都不记录，反向传播就没有路穿过它。")
        : L("Every weight gets a gradient and optimizer state, which a 3-billion-parameter model pays for in memory.", "每个权重都有梯度和优化器状态，30 亿参数的模型要为此付出大量显存。") },
    { id: "penalty", type: "check", label: L("Weight penalty on the adapter, in the loss", "损失里加上适配器的权重惩罚"), short: L("the adapter penalty", "适配器权重惩罚"), value: false,
      hint: () => L("A small extra term that depends only on the adapter, so the loss has a gradient path even when the model has none.", "一个只和适配器有关的小附加项，即使模型那条路断了，损失也还有梯度路径。") },
    { id: "ckpt", type: "check", label: L("Activation checkpointing in the language model", "语言模型开激活检查点"), short: L("checkpointing", "激活检查点"), value: false,
      hint: () => L("Keeps only each layer's input and recomputes the rest during backward. Under no_grad there's nothing to keep anyway.", "只保留每层的输入，其余在反向时重算。no_grad 下本来就什么都不留。") },
    { id: "batch", type: "range", label: L("Images per step", "每步图片数"), short: L("the batch", "batch 大小"), value: 8, steps: [1, 2, 4, 8, 16, 32], heavy: 32, fmt: v => String(v),
      hint: () => L(`Each image gives ${IMG} image tokens, and its caption adds ${TXT} text tokens.`, `每张图片产生 ${IMG} 个图像 token，配的文字再加 ${TXT} 个 token。`) },
    { id: "gpu", type: "select", label: L("GPU", "GPU"), short: "GPU", value: "l40s", options: GPUS.map(g => [g.id, g.name]),
      hint: () => L("Every change restarts the job from step 0.", "改任何一项，任务都会从第 0 步重新开始。") }],
  questions: [
    { k: L("THROUGH THE FROZEN MODEL", "穿过冻结的模型"), q: L("If the language model is frozen, why does backward still go through it?", "语言模型都冻住了，反向传播为什么还要穿过它？"),
      set: { lm: "frozen", penalty: false, ckpt: false, batch: 8, gpu: "l40s" }, speed: 2,
      try: L("Watch the close-up during backward, where the gradient crosses the frozen model on its way to the adapter, and the loss on the curve. Then run the language model under no_grad instead.",
        "看放大图里的反向传播：梯度要先穿过冻结的模型，才能到达适配器；再看曲线上的 loss。然后改成把语言模型放在 no_grad 里运行。"),
      ans: (p, v) => { const e = est(p); return L(`The loss scores the model's prediction, so the adapter's gradient has to come back through the model. Its weights are frozen, but it still scales the gradient on the way, by 3 here, the same way it scaled the feature going forward. That's why backward still takes about as long as the model's forward pass, ${ms(e.tLM)} of a ${ms(e.step)} step here. Under no_grad nothing is recorded, so the loss has no gradient function and calling backward raises an error, and the restarted job fails at the same place every time. When you freeze part of a network, keep its operations recorded, because the layers before it learn through it.`,
        `损失给的是模型的预测打分，所以适配器的梯度只能穿过模型传回来。它的权重冻住了，可梯度经过时照样会被缩放，这里是乘 3，和前向时放大特征一样。所以反向传播仍要花上和模型前向差不多的时间，这里是 ${ms(e.tLM)}，整步 ${ms(e.step)}。放在 no_grad 里就什么都不记录，损失没有梯度函数，调用 backward 直接报错，重启后的任务每次都在同一处失败。冻结网络的一部分时，要保留它的运算记录，因为它前面的层要靠它来学习。`); },
      checks: [{ run: 40, expect: v => v.has && v.S.first && v.S.last.loss < 0.1 * v.S.first.loss && v.b === B0 && Math.abs(v.S.last.bwd / v.e.tLM - 1) < 0.05,
        says: "with the weights frozen but recorded, the adapter's loss falls below a tenth of its start, the model's weight never moves, and backward costs about one forward of the model",
        then: { set: { lm: "nograd" }, run: 40, expect: v => v.S.crashes >= 2 && v.S.kind === "grad" && v.S.stepNo === 0, says: "under no_grad every launch fails at backward and no step finishes" } }] },
    { k: L("WHAT BACKWARD COSTS", "反向传播的代价"), q: L("What does backward through the frozen model cost?", "穿过冻结模型的反向传播要付出什么？"),
      set: { lm: "frozen", penalty: false, ckpt: false, batch: 32, gpu: "l40s" }, speed: 2,
      try: L("At 32 images a step the job runs out of memory before backward even starts. Watch the close-up's memory bar fill during forward. Then turn on activation checkpointing and compare the memory and the step time.",
        "每步 32 张图时，任务还没开始反向就把显存用完了。看放大图下方的显存条在前向时怎么涨满。然后打开激活检查点，比较显存和每步时间。"),
      ans: (p, v) => { const e = est(p), c = est(Object.assign({}, p, { ckpt: true })); return L(`Backward needs some of what forward computed, so the frozen model keeps activations as it goes, ${G(e.keep)} at 32 images. Weights alone are ${G(e.stat)}, but together the job needs about ${G(e.fwdPeak)} on a GPU that has ${G(e.limit)}, so it fails partway through forward. Checkpointing keeps only each layer's input, ${G(c.keep)} in all, and recomputes the rest during backward, so the peak drops to about ${G(c.peak)} and a step takes ${ms(c.step)} instead of ${ms(e.step)}. Running the model under no_grad would save even more, but then the adapter couldn't learn, so measure peak memory on a real batch and pay for the path.`,
        `反向要用到前向算出的一部分结果，所以冻结的模型一边前向一边保存激活，32 张图时有 ${G(e.keep)}。光权重只有 ${G(e.stat)}，但合起来任务要 ${G(e.fwdPeak)} 左右，而这张 GPU 只有 ${G(e.limit)}，所以前向走到一半就失败了。激活检查点只保留每层的输入，一共 ${G(c.keep)}，其余在反向时重算，峰值降到 ${G(c.peak)} 左右，每步时间从 ${ms(e.step)} 变成 ${ms(c.step)}。放进 no_grad 能省得更多，可适配器就学不到东西了。所以要用真实的 batch 量一遍峰值显存，为这条路径付这份代价。`); },
      checks: [{ run: 40, expect: v => v.S.crashes >= 1 && v.S.kind === "fwd" && v.S.stepNo === 0 && v.S.need > v.e.limit, says: "at 32 images the frozen model's kept activations run out of memory in forward",
        then: { set: { ckpt: true }, run: 90, expect: v => v.has && v.S.peak < 0.6 * v.e.limit && v.S.last.loss < 0.2 * v.S.first.loss && Math.abs(v.S.last.step / est(Object.assign({}, v.S.p, { ckpt: false })).step - 1.47) < 0.06,
          says: "with checkpointing the peak fits with room to spare, the adapter learns, and a step takes about 1.5 times as long" } }] },
    { k: L("A SILENT CUT", "悄无声息的断路"), q: L("Backward runs without an error. Is the adapter learning?", "反向传播没报错，适配器在学吗？"),
      set: { lm: "nograd", penalty: true, ckpt: false, batch: 8, gpu: "l40s" }, speed: 2,
      try: L("The model runs under no_grad, but a weight penalty on the adapter gives the loss a gradient path, so nothing fails. Steps are fast and memory is low. Watch the loss on the curve and the gradient that reaches the adapter. Then freeze the model's weights instead of using no_grad.",
        "模型放在 no_grad 里，但适配器上的权重惩罚给了损失一条梯度路径，所以什么都没报错。每步很快，显存也低。看曲线上的 loss，以及到达适配器的梯度。然后改成冻结模型权重，不再用 no_grad。"),
      ans: (p, v) => { const e = est(p), f = est(Object.assign({}, p, { lm: "frozen" })); return L(`The penalty depends only on the adapter, so it's the only gradient backward can find. It pulls the adapter's weight toward zero, and the task's gradient, the part that would teach it, never arrives. The loss creeps up instead of falling, while steps take ${ms(e.step)} against ${ms(f.step)} with the path intact, which can look like a speed-up. A forward pass that matches can still hide a broken backward path, so check that the adapter gets a gradient from the task, and see which weights changed after one step.`,
        `惩罚项只和适配器有关，所以反向传播只找得到它的梯度。它把适配器的权重往零拉，而真正能教会它的任务梯度一直没到。loss 不降反升，每步却只要 ${ms(e.step)}，路径完整时是 ${ms(f.step)}，看上去还像是提速了。前向对得上，也可能藏着断开的反向路径。所以要核对适配器有没有拿到来自任务的梯度，再看走完一步哪些权重真的变了。`); },
      checks: [{ run: 40, expect: v => v.has && v.S.crashes === 0 && v.S.last.ga === 0 && v.S.last.pen > 0 && v.S.last.loss > v.S.first.loss && v.S.last.step < 0.6 * est(Object.assign({}, v.S.p, { lm: "frozen" })).step,
        says: "under no_grad with a penalty nothing fails, steps are fast, the task gradient is zero and the loss rises",
        then: { set: { lm: "frozen" }, run: 40, expect: v => v.has && v.S.last.ga !== 0 && v.S.last.loss < 0.1 * v.S.first.loss && v.b === B0, says: "with the weights frozen but recorded, the task gradient reaches the adapter and the loss falls" } }] }],

  probe: v => ({ steps: v.S.stepNo, crashes: v.S.crashes, kind: v.S.kind, loss0: v.S.first ? +v.S.first.loss.toFixed(3) : null, loss: v.S.last ? +v.S.last.loss.toFixed(3) : null, grad: v.S.last ? +v.S.last.ga.toFixed(3) : null, a: +v.a.toFixed(3), b: +v.b.toFixed(3),
    peak: +(v.S.peak / GiB).toFixed(1), need: v.S.need ? +(v.S.need / GiB).toFixed(1) : null, step: v.S.last ? +v.S.last.step.toFixed(3) : null, tput: +v.tput.toFixed(1) }),
  flow(v, p) {
    const S = v.S, e = v.e, F = { batch: {}, fwd: {}, loss: {}, bwd: {}, sync: {}, opt: {} };
    if (v.st) F[v.stage].dots = [[S.runs * 1e5 + S.stepNo, v.st.e.fail ? 3 : 0]];
    const left = Math.ceil(Math.max(0, S.downEnd - S.t));
    F.batch.text = v.down ? (v.crash ? L(`crashed\nback in ${left} s`, `崩溃\n${left} 秒后恢复`) : L(`restarting\nback in ${left} s`, `重启中\n${left} 秒后恢复`))
      : "\n\n" + L(`${p.batch} image${p.batch > 1 ? "s" : ""}\n${TOK} tok each`, `${p.batch} 张图\n每张 ${TOK} tok`);
    F.fwd.text = "\n\n" + L(`kept for bwd\n${G(e.keep)}`, `留给反向\n${G(e.keep)}`);
    F.loss.text = "\n\n" + L("batch loss\n", "batch loss\n") + (v.st ? f3(v.st.loss) : "—") + (p.lm === "nograd" && !p.penalty ? "\nno grad_fn" : "");
    const bh = S.peak || S.need;   // the step's peak, as in the metrics, or what a failed step needed
    F.bwd.text = "\n\n" + (p.lm === "nograd" ? L("path cut", "路径断开") : S.last ? L(`grad at a\n${f1(S.last.ga)}`, `a 的梯度\n${f1(S.last.ga)}`) : L("grad at a\n—", "a 的梯度\n—"));
    F.bwd.gauge = bh ? bh / e.limit : 0; F.bwd.gaugeLabel = bh ? G(bh) : "—";
    F.sync.text = "\n\n" + L("one GPU\nno all-reduce", "单卡\n无需同步");
    F.opt.text = "\n\n" + L(`adapter ${f3(v.a)}\nmodel b ${f3(v.b)}`, `适配器 ${f3(v.a)}\n模型 b ${f3(v.b)}`);
    return F;
  },
  verdict(v, p) {
    const S = v.S, e = v.e;
    if (v.down && !v.crash) return { head: L("Restarting with the new setting", "换了设置，正在重启"), text: L("The launcher stops the job, starts it again and reloads the frozen weights. Training starts again from the same adapter.", "启动器停掉任务、重新拉起、再加载冻结的权重。训练从同一个初始适配器重新开始。"), cls: "warn" };
    if (v.crash && S.kind === "grad") return { head: L("Backward fails, no gradient path", "反向失败，没有梯度路径"), cls: "bad", hot: "bwd",
      text: L(`Under no_grad the model records nothing, so the loss has no gradient function and loss.backward() raises "element 0 of tensors does not require grad". The launcher restarts the job, and it fails at the same place. ${S.crashes} failure${S.crashes > 1 ? "s" : ""} so far.`, `在 no_grad 里模型什么都不记录，损失没有梯度函数，loss.backward() 报错 "element 0 of tensors does not require grad"。启动器重启任务，它又在同一处失败。目前已失败 ${S.crashes} 次。`) };
    if (v.crash) return { head: WHERE[S.kind], cls: "bad", hot: S.kind,
      text: L(`The step needs about ${G(S.need)} and the GPU has ${G(e.limit)}, so it fails ${S.kind === "fwd" ? "partway through forward, as activations pile up for backward" : "during backward, as the model's gradients fill in"}. The launcher restarts it and it fails at the same place. ${S.crashes} failure${S.crashes > 1 ? "s" : ""} so far.`,
        `这一步要 ${G(S.need)} 左右，而 GPU 只有 ${G(e.limit)}，所以${S.kind === "fwd" ? "前向走到一半就失败了，留给反向的激活越堆越多" : "在反向时失败了，模型的梯度一点点占满了显存"}。启动器重启它，它又在同一处失败。目前已失败 ${S.crashes} 次。`) };
    if (!v.has) return { head: L("Running the first step", "正在跑第一步"), text: L("Nothing is measured until a step finishes.", "跑完一步之前，还没有测量值。"), cls: "warn" };
    const l = S.last, f0 = S.first;
    if (p.lm === "nograd") return { head: L("Backward runs, the adapter doesn't learn", "反向能跑，适配器却学不到"), cls: "bad", hot: "bwd",
      text: L(`The only gradient that reaches the adapter is the penalty's, ${f3(l.pen)}, so its weight shrinks toward zero and the loss has gone from ${f3(f0.loss)} to ${f3(l.loss)}. The task's gradient is zero.`, `到达适配器的只有惩罚项的梯度 ${f3(l.pen)}，所以它的权重往零缩，loss 从 ${f3(f0.loss)} 变成了 ${f3(l.loss)}。来自任务的梯度是零。`) };
    if (p.lm === "train") return { head: L("The language model changes too", "语言模型也跟着变了"), cls: "warn", hot: "opt",
      text: L(`Every weight gets a gradient now, so the job keeps ${G(LM_P * 14)} of weights, master copy and optimizer state, and backward takes twice the model's forward. The model's weight has moved from ${f3(B0)} to ${f3(v.b)}.`, `现在每个权重都有梯度，任务要放 ${G(LM_P * 14)} 的权重、主副本和优化器状态，反向时间也变成模型前向的两倍。模型的权重已经从 ${f3(B0)} 变成了 ${f3(v.b)}。`) };
    if (S.peak > 0.95 * e.limit) return { head: L("Close to the memory limit", "离显存上限很近"), cls: "warn", hot: "bwd",
      text: L(`The adapter learns, but the step peaks at ${G(S.peak)} of ${G(e.limit)}, most of it activations kept for backward through the frozen model.`, `适配器在学，但这一步峰值 ${G(S.peak)}，上限 ${G(e.limit)}，大部分是为穿过冻结模型的反向而留的激活。`) };
    return { head: L("The adapter learns through the frozen model", "适配器隔着冻结的模型在学"), cls: "good",
      text: L(`The gradient crosses the frozen model to reach the adapter, so the loss has gone from ${f3(f0.loss)} to ${f3(l.loss)} while the model's weight stays at ${f3(v.b)}.`, `梯度穿过冻结的模型到达适配器，loss 从 ${f3(f0.loss)} 降到了 ${f3(l.loss)}，模型的权重一直是 ${f3(v.b)}。`) };
  },
  metrics(v, p) {
    const S = v.S, e = v.e, l = S.last, NA = "—";
    return [
      [L("Held-out loss", "留出集上的 loss"), l ? f3(l.loss) : NA, S.first ? L(`started at ${f3(S.first.loss)} · step ${S.stepNo}`, `起点 ${f3(S.first.loss)} · 第 ${S.stepNo} 步`) : L("no step finished yet", "还没有跑完的步")],
      [L("Task gradient at the adapter", "到达适配器的任务梯度"), l ? (p.lm === "nograd" ? L("none", "没有") : f1(l.ga)) : NA, l && l.pen ? L(`plus the penalty's ${f3(l.pen)}`, `另有惩罚项 ${f3(l.pen)}`) : L(`model weight b ${f3(v.b)}`, `模型权重 b ${f3(v.b)}`)],
      [L("Peak memory", "峰值显存"), S.peak ? G(S.peak) : S.need ? G(S.need) : NA, S.peak ? L(`of ${G(e.limit)} · ${G(e.keep)} kept for backward`, `上限 ${G(e.limit)} · 留给反向 ${G(e.keep)}`) : S.need ? L(`needed, the GPU has ${G(e.limit)}`, `需要这么多，GPU 只有 ${G(e.limit)}`) : L(`about ${G(e.peak)} expected`, `预计 ${G(e.peak)} 左右`)],
      [L("Images per second", "每秒图片数"), v.tput.toFixed(1), l ? L(`step ${ms(l.step)} · backward ${ms(l.bwd)}`, `每步 ${ms(l.step)} · 反向 ${ms(l.bwd)}`) + (S.prevTput != null ? L(` · ${S.prevTput.toFixed(1)} before your change`, ` · 改之前 ${S.prevTput.toFixed(1)}`) : "") : L("no step finishes", "没有跑完的步")]];
  },
  formula(p, v) {
    const e = v.e, kf = e.ck ? KEEP_CKPT : KEEP[p.lm];
    return L(`kept for backward = ${p.batch} images × ${TOK} tokens × ${LAYERS} layers × ${kf} × ${HID} bytes = ${G(e.keep)}
peak ≈ weights ${G(e.stat)} + kept ${G(e.keep)} + logits and scratch ${G(e.logit + e.tr)} = ${G(e.peak)}, limit ${G(e.limit)}
backward = ${p.lm === "nograd" ? "nothing through the model" : `${p.lm === "train" ? 2 : 1} × the model's forward${e.ck ? " + 1 recomputed" : ""}`} · step ≈ ${ms(e.step)}`,
      `留给反向 = ${p.batch} 张图 × ${TOK} 个 token × ${LAYERS} 层 × ${kf} × ${HID} 字节 = ${G(e.keep)}
峰值 ≈ 权重 ${G(e.stat)} + 留存 ${G(e.keep)} + logits 和临时缓冲 ${G(e.logit + e.tr)} = ${G(e.peak)}，上限 ${G(e.limit)}
反向 = ${p.lm === "nograd" ? "不经过模型" : `${p.lm === "train" ? 2 : 1} × 模型前向${e.ck ? " + 1 次重算" : ""}`} · 每步 ≈ ${ms(e.step)}`);
  },
  chart: {
    title: L("HELD-OUT LOSS AFTER EACH STEP, AND IMAGES PER SECOND", "每一步之后留出集上的 loss，以及每秒训练的图片数"), every: 0.5, span: 90,
    series: [
      { key: "tput", label: L("images per second, last 8 seconds", "每秒图片数（最近 8 秒）"), color: "orange", axis: "right" },
      { key: "loss", label: L("held-out loss", "留出集上的 loss"), color: "blue" }],
    sample: v => ({ loss: v.S.last && !v.down ? v.S.last.loss : undefined, tput: v.tput })
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO BACKWARD · ONE FEATURE THROUGH THE PATH AND BACK, AND THE MEMORY IT HOLDS", "放大反向传播 · 一个特征走一遍前向和反向，以及它占的显存"),
    note: (p, v) => v.st ? L(`step ${v.S.stepNo} · ${v.stage}`, `第 ${v.S.stepNo} 步 · ${v.stage}`) : "",
    legend: [["ink-3", L("weights", "权重")], ["amber", L("optimizer state and gradients", "优化器状态和梯度")], ["blue", L("kept for backward", "留给反向")], ["orange", L("logits and scratch", "logits 和临时缓冲")], ["red", L("limit", "上限"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, st = v.st, e = v.e, small = w < 500, fs = small ? 9.5 : 11, gap = small ? 10 : 22, bw = (w - 3 * gap) / 4, bx = i => i * (bw + gap);
      const one = st ? st.one : null, bwdF = st ? (v.stage === "bwd" ? v.f : ["sync", "opt"].includes(v.stage) ? 1 : 0) : 0;
      const names = [L("Encoder", "编码器"), L("Adapter", "适配器"), L("Model", "模型"), L("Loss", "损失")];
      const tags = [L("frozen", "冻结"), L("trains", "训练"), MODE[p.lm], ""], ops = ["", "× a", "× b", "½(y−t)²"];
      const fwdVals = one ? [`x ${f3(one.x)}`, `h ${f3(one.h)}`, `y ${f3(one.y)}`, `L ${f3(one.L)}`] : ["", "", "", ""];
      /* the chain: four boxes, forward values under them */
      for (let i = 0; i < 4; i++) {
        const x = bx(i), cut = i === 2 && p.lm === "nograd", col = i === 1 ? C.green : i === 3 ? C.ink2 : cut ? C.red : p.lm === "train" && i === 2 ? C.green : C.ink3;
        g.fillStyle = C.ink3; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.textAlign = "center";
        if (tags[i]) g.fillText(K.clip(g, tags[i], bw), x + bw / 2, 11);
        K.round(g, x, 16, bw, 42, 8); g.fillStyle = i === 1 ? C.greenSoft : cut ? C.redSoft : C.paper; g.fill(); g.strokeStyle = col; g.lineWidth = i === 1 || cut ? 2 : 1; g.stroke();
        g.fillStyle = C.ink; g.font = `700 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, names[i], bw - 6), x + bw / 2, 33);
        g.fillStyle = C.ink2; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, i === 1 ? `× ${f3(v.a)}` : i === 2 ? `× ${f3(v.b)}` : ops[i], bw - 6), x + bw / 2, 50);
        if (i < 3) { g.strokeStyle = C.line2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + bw + 2, 37); g.lineTo(x + bw + gap - 4, 37); g.stroke(); g.fillStyle = C.line2; g.beginPath(); g.moveTo(x + bw + gap - 2, 37); g.lineTo(x + bw + gap - 7, 34); g.lineTo(x + bw + gap - 7, 40); g.fill(); }
        g.fillStyle = C.ink; g.font = `600 ${fs}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, fwdVals[i], bw + gap - 4), x + bw / 2, 74);
      }
      /* backward: the gradient travels right to left as the phase goes on */
      const by = 96, seg = (i, txt, col, dash, show) => {   // an arrow from box i+1 back to box i
        if (!show) return;
        const x1 = bx(i + 1) + bw / 2, x0 = bx(i) + bw / 2 + 8;
        g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ? [4, 3] : []); g.beginPath(); g.moveTo(x1, by); g.lineTo(x0, by); g.stroke(); g.setLineDash([]);
        g.fillStyle = col; g.beginPath(); g.moveTo(x0 - 4, by); g.lineTo(x0 + 3, by - 4); g.lineTo(x0 + 3, by + 4); g.fill();
        g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.fillText(K.clip(g, txt, x1 - x0 + bw / 2), (x0 + x1) / 2, by + 15);
      };
      if (one) {
        if (p.lm === "nograd") {
          g.strokeStyle = C.red; g.lineWidth = 2; const cx = bx(3) - gap / 2; g.beginPath(); g.moveTo(cx - 5, by - 5); g.lineTo(cx + 5, by + 5); g.moveTo(cx + 5, by - 5); g.lineTo(cx - 5, by + 5); g.stroke();
          g.fillStyle = C.red; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.fillText(K.clip(g, L("no grad_fn", "无 grad_fn"), bw + gap), bx(3) + bw / 2, by + 15);
          if (p.penalty && bwdF > 0) { g.fillStyle = C.amber; g.fillText(K.clip(g, L(`penalty ${f3(st.pen)}`, `惩罚 ${f3(st.pen)}`), bw + gap), bx(1) + bw / 2, by + 15); }
        } else {
          seg(2, `y−t ${f1(one.dy)}`, C.blue, false, bwdF > 0);
          seg(1, `×b ${f1(one.dh)}`, C.blue, false, bwdF > 0.85);
          if (bwdF > 0.95) { g.fillStyle = C.green; g.font = `700 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.fillText(K.clip(g, `∂a ${f1(one.da)}`, bw + gap), bx(1) + bw / 2, by + 15); }
          g.fillStyle = C.ink3; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, L("no grad needed", "不需要梯度"), bw + gap / 2), bx(0) + bw / 2, by + 15);
        }
      }
      /* memory: what the GPU holds right now, against the limit */
      const my = 132, mh = 26, need = S.need && v.down && S.kind !== "grad" ? S.need : 0, scale = Math.max(e.limit, e.peak, need) * 1.08, X = b => (w - 4) * b / scale;
      g.fillStyle = C.ink3; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`; g.textAlign = "left";
      g.fillText(K.clip(g, L("GPU MEMORY NOW", "此刻的显存"), w / 2), 2, my - 6);
      K.round(g, 2, my, w - 4, mh, 5); g.fillStyle = C.fill; g.fill();
      let x = 2;
      if (v.mem) for (const [k, c] of [["base", C.ink3], ["opt", C.amber], ["grads", C.amber], ["keep", C.blue], ["temp", C.orange]]) { const ww = X(v.mem[k]); if (ww > 0.3) { g.fillStyle = c; g.fillRect(x, my, Math.min(ww, w - 2 - x), mh); x += ww; } }
      else if (need) { g.fillStyle = C.redSoft; g.fillRect(2, my, Math.min(X(need), w - 4), mh); }
      const lx = 2 + X(e.limit);
      g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(lx, my - 4); g.lineTo(lx, my + mh + 4); g.stroke();
      g.fillStyle = C.red; g.textAlign = lx > w - 90 ? "right" : "left"; g.font = `600 ${fs - 1}px ui-monospace,Menlo,monospace`;
      g.fillText(L(`limit ${G(e.limit)}`, `上限 ${G(e.limit)}`), lx > w - 90 ? lx - 4 : lx + 4, my + mh + 14);
      g.fillStyle = C.ink2; g.textAlign = "left";
      const now = v.mem ? L(`now ${G(v.mem.tot)} · step peak ${G(e.peak)}`, `此刻 ${G(v.mem.tot)} · 本步峰值 ${G(e.peak)}`) : need ? L(`needed ${G(need)}`, `需要 ${G(need)}`) : "";
      g.fillText(K.clip(g, now, Math.max(40, (lx > w - 90 ? lx - 100 : w) - 8)), 2, my + mh + 14);
      if (v.down) {
        const left = Math.ceil(Math.max(0, S.downEnd - S.t));
        const t = v.crash ? (S.kind === "grad" ? L(`Crashed · RuntimeError: element 0 of tensors does not require grad · back in ${left} s`, `崩溃 · RuntimeError: element 0 of tensors does not require grad · ${left} 秒后恢复`) : L(`Crashed · out of memory · back in ${left} s`, `崩溃 · 显存不够 · ${left} 秒后恢复`)) : L(`Restarting with the new setting · back in ${left} s`, `换了设置，正在重启 · ${left} 秒后恢复`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, 80, w, 32); g.globalAlpha = 1;
        g.fillStyle = v.crash ? C.red : C.ink; g.font = `700 ${small ? 11 : 13}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 12), w / 2, 101);
      }
    }
  },
  how: [
    [L("One step of adapter training", "适配器训练的一步"), L(`Each image goes through the frozen encoder, which gives ${IMG} feature tokens, then the adapter, then the language model together with ${TXT} caption tokens. The loss scores the model's predictions of the caption, and only the adapter's weights are updated.`, `每张图片先过冻结的编码器，得到 ${IMG} 个特征 token，再过适配器，然后和 ${TXT} 个文字 token 一起进语言模型。损失给模型对文字的预测打分，只更新适配器的权重。`)],
    [L("What freezing changes", "冻结改变了什么"), L("With requires_grad off, the model's weights get no gradient and no optimizer state. Its operations are still recorded, so backward can carry the gradient to the model's input, which is the adapter's output.", "关掉 requires_grad 以后，模型的权重没有梯度，也没有优化器状态。它的运算照常记录，所以反向传播能把梯度送到模型的输入，也就是适配器的输出。")],
    [L("What no_grad changes", "no_grad 改变了什么"), L("Under no_grad nothing is recorded, so there's no path back through the model. If nothing else in the loss needs a gradient, backward raises an error. If something does, like a penalty on the adapter, backward runs and only that part reaches the adapter.", "在 no_grad 里什么都不记录，也就没有穿过模型的反向路径。如果损失里没有别的部分需要梯度，backward 直接报错；如果有，比如适配器上的惩罚项，backward 能跑，但到达适配器的只有那一部分。")],
    [L("What the path costs", "这条路径的代价"), L("For each layer the frozen model computes only the gradient for its input, about one forward pass of work. It keeps activations that this needs, which this page puts at about two thirds of what a trainable model keeps. Checkpointing keeps only each layer's input and recomputes the rest.", "冻结模型的每一层只算输入的梯度，工作量约等于一次前向。为此它要保留一部分激活，本页按可训练模型的三分之二左右估算。激活检查点只保留每层的输入，其余重算。")],
    [L("Failures and restarts", "失败和重启"), L("A step that runs out of memory, or a backward with no path, crashes the job, and the launcher starts it again from step 0. Changing a setting restarts it the same way, so every run starts from the same adapter.", "显存不够，或者反向没有路径，任务都会崩溃，启动器再从第 0 步拉起。改设置也一样会重启，所以每次都从同一个初始适配器开始。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the loss on held-out images after each step, and it falls only when the task's gradient gets through. The orange line, on the right axis, is images trained per second over the last 8 seconds, and it drops to zero while the job is down. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是每一步之后留出图片上的 loss，只有任务梯度传得回来它才会降。橙线看右轴，是最近 8 秒每秒训练的图片数，任务停下时降到零。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This simulation runs live in your browser. Time and memory come from a full-size job: a 3-billion-parameter language model with 28 layers and hidden size ${HID}, a 0.4-billion-parameter image encoder and a 12.6-million-parameter adapter, in BF16 at 45% of the GPU's dense BF16 throughput, less for small batches. A trainable model adds an FP32 master copy, two Adam moments and BF16 gradients, 16 bytes per parameter. Kept activations follow Korthikanti et al. at 32 times the hidden size in bytes per token per layer for a trainable model. A frozen layer doesn't need its input to pass a gradient back, so the page assumes about two thirds of that, 22 times, but the real share depends on the model and kernels, so measure it. The image encoder runs without recording, since nothing before it needs a gradient. What the adapter learns is shrunk to one number, as in the episode, with the frozen model multiplying by 3, a learning rate of ${LR} and a penalty of ${LAM} times the adapter's weight squared, so the close-up's arithmetic can be checked by hand. A relaunch takes ${RELAUNCH} s plus ${LOAD.toFixed(1)} s to load the frozen weights.`,
    `这个模拟在浏览器里实时运行。时间和显存来自一个完整规模的任务：30 亿参数的语言模型（28 层，hidden ${HID}）、4 亿参数的图像编码器和 1260 万参数的适配器，用 BF16，按 GPU 稠密 BF16 算力的 45% 计算，batch 小时更低。可训练的模型还要 FP32 主副本、两份 Adam 动量和 BF16 梯度，每个参数 16 字节。留给反向的激活按 Korthikanti 等人的估算，可训练模型每层每个 token 约 32 倍 hidden 字节。冻结的层回传梯度时用不着自己的输入，本页按三分之二左右估算，即 22 倍；真实比例取决于模型和 kernel，要实测。图像编码器不记录运算，因为它前面没有需要梯度的东西。适配器学的内容和视频里一样缩成一个数：冻结的模型乘以 3，学习率 ${LR}，惩罚项是适配器权重平方的 ${LAM} 倍，放大图里的算术都能手算核对。重新拉起任务要 ${RELAUNCH} 秒，再加 ${LOAD.toFixed(1)} 秒加载冻结的权重。`)
};

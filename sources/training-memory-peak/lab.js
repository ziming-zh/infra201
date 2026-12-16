/* Peak training memory: one GPU training a 1B model with Adam, live. Built by scripts/lab.py into
   episodes/training-memory-peak/interactive.html; checked headless by scripts/lab_check.py.
   The model is the episode's simulated one (2^30 parameters, 32 layers, hidden 2048, 16 B of state per parameter,
   4 saved tensors per layer). GPUs: NVIDIA datasheets (capacity, memory bandwidth, dense BF16 tensor throughput).
   The foreach note: PyTorch's torch.optim.Adam documentation. Activation sizes of real layers: Korthikanti et al. 2022. */
const PARAMS = 2 ** 30, LAYERS = 32, HID = 2048, VOCAB = 32768, GLOBAL = 8;   // GLOBAL: sequences per step
const FLOOR = PARAMS * 16;   // BF16 weight 2 + BF16 gradient 2 + FP32 master copy 4 + Adam m 4 + Adam v 4, all step
const CTX = 0.5 * GiB, MFU = 0.45, BWEFF = 0.8, DISK = 2e9, RELAUNCH = 10, NB = 160;
const SAVE = PARAMS * 14 / DISK, LOAD = PARAMS * 14 / DISK;   // a checkpoint keeps weights, master copy and moments, 14 B per parameter
const GPUS = [
  { id: "l4", name: "L4 · 24 GB", mem: 24 * GB, bw: 300e9, flops: 121e12 },
  { id: "l40s", name: "L40S · 48 GB", mem: 48 * GB, bw: 864e9, flops: 362e12 },
  { id: "h100", name: "H100 SXM · 80 GB", mem: 80 * GB, bw: 3.35e12, flops: 989e12 }];
const gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[0];
const mfu = T => MFU * T / (T + 512);   // small microbatches keep the GPU less busy
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const G = b => String(+(b / GiB).toFixed(b < GiB ? 2 : 1)) + " GiB";
const gib = b => +(b / GiB).toFixed(2);
const WHERE = {
  fwd: [L("Out of memory in forward", "前向时显存不够"), L("partway through forward", "在前向中途")],
  loss: [L("Out of memory at the loss", "算 loss 时显存不够"), L("at the loss", "在算 loss 时")],
  bwd: [L("Out of memory in backward", "反向时显存不够"), L("as backward starts", "在反向开始时")],
  opt: [L("Out of memory in the update", "更新参数时显存不够"), L("in the update", "在参数更新时")]};

/* the back-of-envelope for full-length microbatches: what the simulation should show */
function est(p) {
  const g = gpu(p), b = p.micro, s = p.seq, T = b * s, acc = Math.max(1, Math.round(GLOBAL / b)), keep = p.ckpt ? 1 : 4;
  const unit = T * HID * 2, saved = LAYERS * keep * unit, logits = T * VOCAB * 8, scr = p.scratch * GiB;
  const bwd = FLOOR + saved + logits, upd = FLOOR + scr, peak = Math.max(bwd, upd);
  const tF = T * (2 * PARAMS + 2 * LAYERS * s * HID) / (g.flops * mfu(T)), tMb = tF * (3 + (p.ckpt ? 15 / 16 : 0)), tUpd = (28 * PARAMS + 2 * scr) / (g.bw * BWEFF);
  const step = acc * tMb + tUpd;
  return { g, acc, T, unit, keep, saved, logits, scr, bwd, upd, peak, stage: bwd >= upd ? "bwd" : "opt", limit: g.mem - CTX, step, tput: GLOBAL * s / step };
}

/* one step's memory, binned over its duration for the close-up (computed once per drawn step) */
function bins(st) {
  if (st.bn) return st.bn;
  const a = new Float64Array(NB), m = new Float64Array(NB), s = new Float64Array(NB), tot = new Float64Array(NB);
  const failed = st.failI != null, end = failed ? st.failI - 1 : st.segs.length - 1;
  let max = 0;
  for (let j = 0; j <= end; j++) {
    const sg = st.segs[j], i0 = Math.min(NB - 1, Math.floor(sg.t0 / st.D * NB)), i1 = Math.min(NB - 1, Math.max(i0, Math.ceil((sg.t0 + sg.dur) / st.D * NB) - 1));
    for (let i = i0; i <= i1; i++) if (sg.tot >= tot[i]) { tot[i] = sg.tot; a[i] = sg.act; m[i] = sg.tmp; s[i] = sg.scr; }
    if (sg.tot > max) max = sg.tot;
  }
  return (st.bn = { a, m, s, tot, max, n: failed ? Math.min(NB, Math.floor(st.failT / st.D * NB)) : NB });
}

function makeSim(p0) {
  const RNG = makeRng(p0.seed), e0 = est(p0);
  const S = { t: 0, goal: 0, p: p0, e: e0, lim: e0.limit, W: 8, mode: "run", cfg: 0, step: null, lastDone: null, failed: null, ghost: null,
    recs: [], cum: 0, pend: 0, hist: [[0, 0]], mbId: 0, stepNo: 0, prevTput: null, downStart: 0, saveEnd: 0, downEnd: 0, dirty: false, crashes: 0 };
  /* a document's length when sequences aren't packed: log-normal, median 30% of the maximum, cut at the maximum */
  const docLen = s => { const z = Math.sqrt(-2 * Math.log(1 - RNG())) * Math.cos(2 * Math.PI * RNG()); return Math.max(32, Math.min(s, Math.round(s * 0.3 * Math.exp(0.9 * z)))); };
  const trim = () => { if (S.recs.length > 40) S.recs.splice(0, S.recs.length - 40); };

  /* plan one step: every microbatch runs forward layer by layer, the loss, backward layer by layer, then one Adam update.
     Each segment holds some saved activations (act), temporaries (tmp) and update scratch (scr) above the model state. */
  function newStep() {
    const p = S.p, g = gpu(p), b = p.micro, acc = Math.max(1, Math.round(GLOBAL / b)), keep = p.ckpt ? 1 : 4, segs = [], mbs = [];
    let t = 0, tokens = 0;
    const add = (ph, mb, dur, act, tmp, scr, last) => { segs.push({ ph, mb, t0: t, dur, act, tmp, scr, tot: act + tmp + scr, last }); t += dur; };
    for (let m = 0; m < acc; m++) {
      let len = p.seq, real = b * p.seq;
      if (p.lengths === "varied") { len = 0; real = 0; for (let k = 0; k < b; k++) { const l = docLen(p.seq); real += l; len = Math.max(len, l); } }   // padded to the longest
      const T = b * len, unit = T * HID * 2, logit = T * VOCAB * 4, jit = 0.97 + 0.06 * RNG();
      const tF = T * (2 * PARAMS + 2 * LAYERS * len * HID) / (g.flops * mfu(T)) * jit, tL = tF * 15 / 16 / LAYERS, tH = tF / 16;
      mbs.push({ id: S.mbId++, real, t0: t }); tokens += real;
      for (let l = 0; l < LAYERS; l++) add("fwd", m, tL, (l + 1) * keep * unit, 2 * unit, 0, false);
      add("loss", m, tH, LAYERS * keep * unit, logit, 0, false);              // the loss keeps FP32 logits
      add("bwd", m, 2 * tH, LAYERS * keep * unit, 2 * logit, 0, false);       // backward starts with their gradient: the step's highest point before the update
      for (let l = LAYERS - 1; l >= 0; l--) add("bwd", m, (p.ckpt ? 3 : 2) * tL, (l + 1) * keep * unit, (p.ckpt ? 6 : 2) * unit, 0, l === 0);   // recompute, then free the layer
      mbs[m].t1 = t;
    }
    const scr = p.scratch * GiB;
    add("opt", -1, (28 * PARAMS + 2 * scr) / (g.bw * BWEFF), 0, 0, scr, false);
    const st = { t0: S.t, segs, mbs, D: t, i: 0, segEnd: S.t, tokens, cfg: S.cfg, bwdHigh: 0, updHigh: null, bn: null };
    S.step = st; enter(st);
  }
  /* the step allocates what its next segment needs, or fails like a CUDA out-of-memory error */
  function enter(st) {
    const sg = st.segs[st.i], need = FLOOR + sg.tot;
    if (need > S.lim) { fail(st, sg, need); return; }
    if (sg.ph === "opt") st.updHigh = need; else if (need > st.bwdHigh) st.bwdHigh = need;
    st.segEnd = S.t + sg.dur;
  }
  function fail(st, sg, need) {
    S.recs.push({ t: S.t, cfg: st.cfg, oom: true, stage: sg.ph, need, peak: need, bwdHigh: sg.ph === "opt" ? st.bwdHigh : need, updHigh: sg.ph === "opt" ? need : null });
    st.failI = st.i; st.failT = sg.t0; st.need = need; st.bn = null;
    S.failed = st; S.step = null; S.pend = 0; S.crashes++; S.dirty = false; S.oomCfg = st.cfg;
    S.mode = "crash"; S.downStart = S.saveEnd = S.t; S.downEnd = S.t + RELAUNCH + LOAD;   // the launcher restarts it from the last checkpoint
    trim();
  }
  function finish(st) {
    S.recs.push({ t: S.t, cfg: st.cfg, oom: false, stage: st.updHigh > st.bwdHigh ? "opt" : "bwd", peak: Math.max(st.bwdHigh, st.updHigh), bwdHigh: st.bwdHigh, updHigh: st.updHigh, D: st.D });
    S.cum += st.tokens; S.pend = 0; S.lastDone = st; S.failed = null; S.stepNo++; S.dirty = true; trim();
  }
  /* tokens trained so far: finished steps, finished microbatches, and the share of the one running now */
  function done() {
    const st = S.step; let x = S.cum + S.pend;
    /* once this setting has crashed, work in flight isn't counted until a step keeps it */
    if (st && st.segs[st.i].ph !== "opt" && S.oomCfg !== S.cfg) { const mb = st.mbs[st.segs[st.i].mb]; x += mb.real * clamp((S.t - st.t0 - mb.t0) / (mb.t1 - mb.t0), 0, 1); }
    return x;
  }
  /* tokens per second over the last 8 seconds, so a restart shows as a gap */
  function rate() { const h = S.hist[0], span = S.t - h[0]; return span > 0.5 ? Math.max(0, done() - h[1]) / span : 0; }
  newStep();
  return {
    get t() { return S.t; },
    advance(sec) {   // segments have known lengths, so simulated time stops exactly on the goal clock
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 50000) {
        if (S.mode !== "run") {
          if (S.downEnd > target) { S.t = target; break; }
          S.t = S.downEnd; S.mode = "run"; newStep(); continue;
        }
        const st = S.step;
        if (st.segEnd > target) { S.t = target; break; }
        S.t = st.segEnd;
        if (st.segs[st.i].last) S.pend += st.mbs[st.segs[st.i].mb].real;   // a microbatch has its gradients
        if (++st.i >= st.segs.length) { finish(st); newStep(); } else enter(st);
      }
      S.hist.push([S.t, done()]);
      while (S.hist.length > 2 && S.hist[1][0] <= S.t - S.W) S.hist.shift();
    },
    set(p) {   // every setting here is a code or launch change, so the job restarts from a checkpoint
      if (S.mode === "run") S.prevTput = rate();
      const last = S.lastDone || S.failed; if (last) S.ghost = last;
      const saving = S.mode === "run" ? (S.dirty ? SAVE : 0) : S.mode === "restart" ? Math.max(0, S.saveEnd - S.t) : 0;
      S.lastDone = null; S.failed = null; S.step = null; S.pend = 0;
      S.p = p; S.e = est(p); S.lim = S.e.limit; S.cfg++;
      S.mode = "restart"; S.downStart = S.t; S.saveEnd = S.t + saving; S.downEnd = S.saveEnd + RELAUNCH + LOAD; S.dirty = false;
    },
    view() {
      const win = [];   // the last 8 steps since the last change, crashed ones included
      for (let i = S.recs.length - 1; i >= 0 && win.length < 8; i--) if (S.recs[i].cfg === S.cfg) win.push(S.recs[i]);
      let peak = 0, bwdHigh = 0, updHigh = null, oomRec = null, D = null;
      for (const r of win) {
        peak = Math.max(peak, r.peak); bwdHigh = Math.max(bwdHigh, r.bwdHigh);
        if (r.updHigh != null) updHigh = Math.max(updHigh || 0, r.updHigh);
        if (r.oom && !oomRec) oomRec = r;
        if (r.D && D === null) D = r.D;
      }
      const has = win.length > 0;
      return { S, e: S.e, lim: S.lim, has, peak, bwdHigh, updHigh, stage: updHigh != null && updHigh > bwdHigh ? "opt" : "bwd",
        oom: !!oomRec, oomAt: oomRec ? oomRec.stage : null, need: oomRec ? oomRec.need : null, all: has && win.every(r => r.oom),
        tput: rate(), down: S.mode !== "run", stepTime: D || S.e.step, measured: D !== null };
    }
  };
}

const near = (a, b) => a != null && Math.abs(a - b) < 0.06 * GiB;

const LAB = {
  makeSim,
  lede: L("Will a training step fit on this GPU, and which part of it sets the peak? One GPU trains a 1B model with Adam, running a few microbatches through forward and backward and then one Adam update, and the close-up draws the step's memory as it runs. Pick a question below or change anything on the left. Each change restarts the job from a checkpoint, as a real run would, and it's marked on the curve at the bottom so you can see what it did.",
    "这一步训练放得进这张 GPU 吗？显存峰值又是哪个阶段定的？一张 GPU 用 Adam 训练一个 1B 模型，每步先让几个微批依次做完前向和反向，再做一次 Adam 更新，放大图实时画出这一步的显存。选下面一个问题，或者随意改左边的设置。每次改动都会像真实训练那样从 checkpoint 重启任务，并标在底部的曲线上，方便看出它带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or turn on activation checkpointing on the left and watch which stage sets the peak.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边打开激活重算，看峰值落在哪个阶段。"),
  flowTitle: L("THE WHOLE JOB · ONE TRAINING STEP ON ONE GPU", "整个任务 · 一张 GPU 上的训练步"),
  enter: "batch",
  speed: 4,
  settle: p => clamp(1.5 * est(p).step, 4, 15),   // a new state is marked once it has held for about a step and a half
  controls: [
    { id: "ckpt", type: "check", label: L("Activation checkpointing", "激活重算"), short: L("activation checkpointing", "激活重算"), value: false,
      hint: p => p.ckpt ? L("Each layer keeps only its input, and backward recomputes the rest, one more forward's worth of compute.", "每层只留输入，其余到反向时重算，相当于多做一遍前向。") : L("Each layer keeps 4 tensors for backward.", "每层为反向保留 4 个张量。") },
    { id: "scratch", type: "range", label: L("Update scratch", "更新时的临时空间"), short: L("the update scratch", "更新临时空间"), value: 2.5, steps: [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 8], fmt: v => v + " GiB",
      hint: () => L("Memory the Adam update holds for a moment. PyTorch's foreach Adam needs about one more FP32 copy of the parameters it steps together, which is 4 GiB here.", "Adam 更新时临时占用的显存。PyTorch 的 foreach Adam 要为一起更新的参数再占一份 FP32 拷贝，这里就是 4 GiB。") },
    { id: "seq", type: "range", label: L("Tokens per sequence", "每条序列的 token 数"), short: L("the sequence length", "序列长度"), value: 2048, steps: [512, 1024, 2048, 3072, 4096, 6144, 8192], fmt: v => num(v) + " tok", heavy: 512,
      hint: p => L(`One saved tensor is ${p.micro} × ${num(p.seq)} × 2,048 × 2 B = ${fmtB(est(p).unit)}.`, `一个保存的张量是 ${p.micro} × ${num(p.seq)} × 2,048 × 2 B = ${fmtB(est(p).unit)}。`) },
    { id: "micro", type: "range", label: L("Sequences per microbatch", "每个微批的序列数"), short: L("the microbatch", "微批大小"), value: 2, steps: [1, 2, 4, 8], heavy: 1,
      fmt: v => L(v === 1 ? "1 sequence" : v + " sequences", v + " 条"),
      hint: p => L(`Each step trains on 8 sequences, so that's ${est(p).acc} microbatches per step.`, `每步训练 8 条序列，所以每步 ${est(p).acc} 个微批。`) },
    { id: "lengths", type: "seg", label: L("How sequences are batched", "序列怎么组批"), short: L("the batching", "组批方式"), value: "packed", options: [["packed", L("Packed full", "拼满")], ["varied", L("Padded", "按最长补齐")]],
      hint: p => p.lengths === "varied" ? L("Each sequence is one document of random length, and a microbatch is padded to its longest, so memory changes from step to step.", "每条序列是一篇长度随机的文档，微批按其中最长的一条补齐，所以每步的显存都不一样。") : L("Documents are packed into full-length sequences, so every microbatch needs the same memory.", "文档拼接成满长度的序列，每个微批占的显存都一样。") },
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "l4", options: GPUS.map(g => [g.id, g.name]),
      hint: p => { const e = est(p); return L(`${G(e.limit)} for tensors after the CUDA context · ${Math.round(e.g.flops / 1e12)} TFLOPS BF16. Every change on this page restarts the job from a checkpoint.`, `扣掉 CUDA 上下文后 ${G(e.limit)} 可放张量 · BF16 ${Math.round(e.g.flops / 1e12)} TFLOPS。本页每次改动都会从 checkpoint 重启任务。`); } }],
  questions: [
    { k: L("WHERE THE PEAK MOVES", "峰值挪了地方"), q: L("Why does checkpointing barely lower the peak?", "开了激活重算，峰值为什么只降了一点？"),
      set: { ckpt: false, scratch: 2.5, seq: 2048, micro: 2, lengths: "packed", gpu: "l4" }, speed: 4,
      try: L("Watch the close-up. The blue activations climb through forward, and the step's highest point comes as backward starts. Then turn on activation checkpointing, wait for the restart, and compare the green backward line with the blue peak, and the tokens per second on the right axis.",
        "先看放大图。蓝色的激活值在前向里一层层涨上去，整步的最高点出现在反向刚开始的时候。然后打开激活重算，等任务重启完，对比绿色的反向最高点和蓝色的整步峰值，再看右轴上每秒的 token 数。"),
      ans: p => { const a = est(Object.assign({}, p, { ckpt: false })), c = est(Object.assign({}, p, { ckpt: true })), cut = Math.round((1 - c.tput / a.tput) * 100);
        return L(`Without checkpointing every layer keeps 4 tensors of ${fmtB(a.unit)}, so forward leaves ${G(a.saved)} of activations on top of the ${G(FLOOR)} model state. Backward then starts with the logits and their gradient, another ${G(a.logits)}, so the step peaks at ${G(a.bwd)} right there. Checkpointing keeps one tensor per layer, ${G(c.saved)} in all, so backward's high point falls to ${G(c.bwd)}. But the update still holds ${G(c.scr)} of scratch on top of the model state, ${G(c.upd)}, and that's the new peak. So saving ${G(a.saved - c.saved)} of activations bought back only ${G(a.peak - c.peak)}, and the recompute costs ${cut}% of the tokens per second on top. Before you pay for a memory fix, measure a whole step, update included, and see which stage sets the peak.`,
          `不开重算时，每层保留 4 个 ${fmtB(a.unit)} 的张量，前向结束时激活值在 ${G(FLOOR)} 的模型状态之上又占了 ${G(a.saved)}。反向一开始还要放 logits 和它的梯度，再加 ${G(a.logits)}，整步就在这里到了 ${G(a.bwd)}。开了重算，每层只留 1 个张量，一共 ${G(c.saved)}，反向的最高点降到 ${G(c.bwd)}。可参数更新还要在模型状态之上占 ${G(c.scr)} 临时空间，到 ${G(c.upd)}，它成了新的峰值。所以少存 ${G(a.saved - c.saved)} 激活值，峰值只降了 ${G(a.peak - c.peak)}，重算还让每秒 token 数少了 ${cut}%。花力气省显存之前，先完整量一整步，连同参数更新，看清峰值落在哪个阶段。`); },
      checks: [{ run: 60, expect: v => v.has && !v.oom && v.stage === "bwd" && near(v.peak, 19 * GiB) && near(v.updHigh, 18.5 * GiB), says: "without checkpointing the step peaks at 19 GiB as backward starts, the update at 18.5",
        then: { set: { ckpt: true }, run: 120, expect: v => !v.oom && v.stage === "opt" && near(v.peak, 18.5 * GiB) && near(v.bwdHigh, 17.5 * GiB) && v.tput < 0.85 * v.S.prevTput && v.tput > 0.7 * v.S.prevTput,
          says: "with checkpointing backward falls to 17.5 GiB, the update sets the peak at 18.5, and tokens per second drop by about a quarter" } }] },
    { k: L("WHEN IT PAYS", "什么时候值得开"), q: L("Can checkpointing make room for 4,096-token sequences?", "序列加长到 4,096 个 token，激活重算能腾出地方吗？"),
      set: { ckpt: false, scratch: 2.5, seq: 4096, micro: 2, lengths: "packed", gpu: "l4" }, speed: 4,
      try: L("At 4,096 tokens the job runs out of memory as backward starts, crashes and restarts over and over. Turn on activation checkpointing and watch whether steps start to run, how high the peak sits and how long a step takes.",
        "序列到 4,096 个 token 时，任务在反向刚开始就显存不够，崩了重启，重启了又崩。打开激活重算，看训练步能不能跑起来、峰值落在多高、每步要多久。"),
      ans: p => { const a = est(Object.assign({}, p, { ckpt: false })), c = est(Object.assign({}, p, { ckpt: true }));
        return L(`At ${num(p.seq)} tokens each saved tensor is ${fmtB(a.unit)}, so forward saves ${G(a.saved)}, and the logits add ${G(a.logits)} as backward starts. That's ${G(a.bwd)}, more than the ${G(a.limit)} this GPU has for tensors, so the job crashes there every step. This time backward really is the highest stage, so checkpointing pays. It keeps ${G(c.saved)} of activations, backward starts at ${G(c.bwd)}, and the update's ${G(c.upd)} stays under it. The price is the recompute, one more forward for every layer, so a step takes ${fmtT(c.step)} where it would have taken ${fmtT(a.step)}. When saved activations are what pushes the peak over the limit, checkpointing is the right fix.`,
          `序列长 ${num(p.seq)} 个 token 时，每个保存的张量是 ${fmtB(a.unit)}，前向一共存下 ${G(a.saved)}，反向一开始 logits 又加上 ${G(a.logits)}。合计 ${G(a.bwd)}，超过这张卡能给张量用的 ${G(a.limit)}，所以每一步都在这里崩掉。这一次最高的阶段确实是反向，所以重算划得来。激活值只留 ${G(c.saved)}，反向开始时是 ${G(c.bwd)}，参数更新的 ${G(c.upd)} 也在它之下。代价是重算，每一层都要多做一遍前向，本来每步 ${fmtT(a.step)}，现在要 ${fmtT(c.step)}。如果是保存的激活值把峰值顶破了上限，开激活重算就对了。`); },
      checks: [{ run: 90, expect: v => v.oom && v.oomAt === "bwd" && v.all && near(v.need, 22 * GiB) && v.tput < 1, says: "at 4,096 tokens backward needs 22 GiB and the job crashes every step",
        then: { set: { ckpt: true }, run: 120, expect: (v, p) => !v.oom && v.stage === "bwd" && near(v.peak, 19 * GiB) && near(v.updHigh, 18.5 * GiB) && Math.abs(v.stepTime / est(p).step - 1) < 0.08,
          says: "with checkpointing the step fits, backward peaks at 19 GiB above the update's 18.5, at the predicted step time" } }] },
    { k: L("THE WRONG FIX", "修错了阶段"), q: L("The job runs out of memory in the optimizer step. Will checkpointing help?", "任务在优化器更新时显存不够，开激活重算有用吗？"),
      set: { ckpt: false, scratch: 8, seq: 2048, micro: 2, lengths: "packed", gpu: "l4" }, speed: 4,
      try: L("Here the update needs 8 GiB of scratch, and the job crashes there every step. Turn on activation checkpointing, the usual fix, and see where it fails now. Then lower the update scratch to 2 GiB. Once steps run, turn checkpointing off again and watch the tokens per second.",
        "这里参数更新要 8 GiB 临时空间，任务每一步都在这里崩。先打开激活重算这个常用办法，看现在在哪儿失败。再把更新临时空间降到 2 GiB。等训练步跑起来，把激活重算关掉，看每秒 token 数。"),
      ans: p => { const q = (ck, s) => est(Object.assign({}, p, { ckpt: ck, scratch: s })), a = q(false, 8), b = q(true, 8), c = q(true, 2), d = q(false, 2);
        return L(`Say the update copies every gradient to FP32 and then runs a foreach Adam, which keeps another FP32 copy for its intermediates. That's ${G(a.scr)} of scratch on top of the ${G(FLOOR)} model state, ${G(a.upd)}, while this GPU has ${G(a.limit)} for tensors. Checkpointing only changes what forward saves, so backward drops from ${G(a.bwd)} to ${G(b.bwd)} and the update still fails at the same ${G(b.upd)}. With ${G(c.scr)} of scratch, for example by stepping a quarter of the parameters at a time, the update needs ${G(c.upd)} and the step fits, with the update still setting the peak. Turn checkpointing off again and backward peaks at ${G(d.bwd)}, which also fits, so the recompute goes and the tokens per second come back. Look at where a step fails before you pick a fix, because a fix for another stage costs time and frees nothing that matters.`,
          `假设参数更新先把每个梯度拷成 FP32，再跑 foreach Adam，它的中间结果又要一份 FP32 拷贝。这样在 ${G(FLOOR)} 的模型状态之上还要 ${G(a.scr)} 临时空间，合计 ${G(a.upd)}，而这张卡能给张量用的只有 ${G(a.limit)}。激活重算只改前向存下的东西，反向从 ${G(a.bwd)} 降到 ${G(b.bwd)}，参数更新照样在 ${G(b.upd)} 失败。把临时空间降到 ${G(c.scr)}，比如每次只更新四分之一的参数，更新只要 ${G(c.upd)}，这一步就放得下了，峰值仍在参数更新。再把激活重算关掉，反向最高 ${G(d.bwd)}，也放得下，省掉重算，每秒 token 数就回来了。先看清一步在哪儿失败再动手，修错了阶段只会多花时间，腾不出真正需要的显存。`); },
      checks: [{ run: 90, expect: v => v.oom && v.oomAt === "opt" && v.all && near(v.need, 24 * GiB) && near(v.bwdHigh, 19 * GiB), says: "with 8 GiB of update scratch the update needs 24 GiB and the job crashes there",
        then: { set: { ckpt: true }, run: 120, expect: v => v.oom && v.oomAt === "opt" && near(v.need, 24 * GiB) && near(v.bwdHigh, 17.5 * GiB), says: "checkpointing lowers backward to 17.5 GiB but the update still fails at 24",
          then: { set: { scratch: 2 }, run: 120, expect: v => !v.oom && v.stage === "opt" && near(v.peak, 18 * GiB) && near(v.bwdHigh, 17.5 * GiB), says: "with 2 GiB of scratch the step fits and the update sets the peak at 18 GiB",
            then: { set: { ckpt: false }, run: 120, expect: v => !v.oom && v.stage === "bwd" && near(v.peak, 19 * GiB) && v.tput > 1.15 * v.S.prevTput, says: "without checkpointing it still fits at 19 GiB, set by backward, and tokens per second come back" } } } }] }],

  probe: (v, p) => ({ peak: gib(v.peak), at: v.oom ? "OOM in " + v.oomAt : v.has ? v.stage : "-", bwd: gib(v.bwdHigh), upd: v.updHigh == null ? "-" : gib(v.updHigh), need: v.need ? gib(v.need) : "-",
    tput: Math.round(v.tput), before: v.S.prevTput == null ? "-" : Math.round(v.S.prevTput), step: +v.stepTime.toFixed(2) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, e = v.e, st = S.step, col = id => [id, S.stepNo % 5], F = { batch: {}, fwd: {}, loss: {}, bwd: {}, sync: {}, opt: {} };
    let act = 0;
    if (st) {
      const sg = st.segs[st.i], ids = st.mbs.map(x => x.id);
      act = sg.act;
      if (sg.ph === "opt") F.opt.dots = ids.map(col);
      else { F.batch.dots = ids.slice(sg.mb + 1).map(col); F[sg.ph].dots = [col(ids[sg.mb])]; F.sync.dots = ids.slice(0, sg.mb).map(col); }
    }
    const left = Math.ceil(Math.max(0, S.downEnd - S.t)), upto = p.lengths === "varied" ? "≤ " : "";   // at most 13 characters a line
    F.batch.text = v.down ? (S.mode === "crash" ? L(`crashed\nback in ${left} s`, `崩溃\n${left} 秒后恢复`) : L(`restarting\nback in ${left} s`, `重启中\n${left} 秒后恢复`))
      : "\n\n" + L(`${p.micro} seq ×\n${upto}${num(p.seq)} tok`, `${p.micro} 条 ×\n${upto}${num(p.seq)} tok`);
    F.fwd.text = "\n\n" + L(`saved\n${G(act)}`, `已存激活\n${G(act)}`);
    F.loss.text = "\n\n" + L(`logits\n${G(e.logits)}`, `logits\n${G(e.logits)}`);
    F.sync.text = "\n\n" + L("one GPU\nno all-reduce", "单卡\n无需同步");
    const gauge = x => x == null ? { gauge: 0, gaugeLabel: "—" } : { gauge: x / v.lim, gaugeLabel: G(x) };
    Object.assign(F.bwd, gauge(v.has ? v.bwdHigh : null));
    Object.assign(F.opt, gauge(v.has ? v.updHigh : null));
    return F;
  },
  verdict(v, p) {
    const S = v.S;
    if (S.mode === "restart") {
      const secs = Math.round(S.downEnd - S.downStart);
      return { head: L("Restarting with the new setting", "换上新设置重启中"), cls: "warn",
        text: S.saveEnd > S.downStart ? L(`The job saves a checkpoint, relaunches with the new setting and loads it back, so no steps run for about ${secs} s.`, `任务先存 checkpoint，再用新设置重新启动、把它读回来，大约 ${secs} 秒里一步也不跑。`)
          : L(`The job relaunches with the new setting and loads its last checkpoint, so no steps run for about ${secs} s.`, `任务用新设置重新启动，读回上一个 checkpoint，大约 ${secs} 秒里一步也不跑。`) };
    }
    if (v.oom) {
      const w = WHERE[v.oomAt] || WHERE.bwd;
      return { head: w[0], cls: "bad", hot: v.oomAt,
        text: L(`The step needs ${G(v.need)} ${w[1]} but this GPU has ${G(v.lim)} for tensors, so the job crashes and restarts from its last checkpoint${v.all ? " every time" : " whenever a long batch comes"}.`,
          `这一步${w[1]}要 ${G(v.need)}，这张卡只能给张量 ${G(v.lim)}，所以任务${v.all ? "每次都" : "一遇到长批次就"}崩掉，从上一个 checkpoint 重启。`) };
    }
    if (!v.has) return { head: L("Running the first step", "正在跑第一步"), text: L("The peak is known only once a whole step, update included, has run.", "要等完整跑完一步，连同参数更新，才知道峰值。"), cls: "warn" };
    const cls = v.peak > 0.95 * v.lim ? "warn" : "good";
    if (v.stage === "bwd") return { head: L("Backward sets the peak", "峰值在反向开始时"), cls, hot: "bwd",
      text: L(`The step peaks at ${G(v.peak)} as backward starts, with every saved activation and the logits in memory at once, ${G(v.lim - v.peak)} under what this GPU has for tensors.`, `反向开始时，所有保存的激活值和 logits 同时在显存里，整步在这里到 ${G(v.peak)}，离这张卡的上限还有 ${G(v.lim - v.peak)}。`) };
    return { head: L("The update sets the peak", "峰值在参数更新"), cls, hot: "opt",
      text: L(`The update's ${G(v.e.scr)} of scratch on top of the model state reaches ${G(v.updHigh)}, above backward's ${G(v.bwdHigh)}, so saving fewer activations won't lower the peak.`, `参数更新在模型状态之上再占 ${G(v.e.scr)} 临时空间，到 ${G(v.updHigh)}，高过反向的 ${G(v.bwdHigh)}，所以再少存激活值也压不低峰值。`) };
  },
  metrics(v, p) {
    const S = v.S, e = v.e, NA = "—", full = p.lengths === "varied" ? L(" at full length", "（满长度时）") : "";
    return [
      [L("Step peak", "整步峰值"), !v.has ? NA : v.oom ? L(`needs ${G(v.need)}`, `需要 ${G(v.need)}`) : G(v.peak), L(`this GPU has ${G(v.lim)} for tensors`, `这张卡可放张量 ${G(v.lim)}`)],
      [L("Backward's high point", "反向的最高点"), v.has ? G(v.bwdHigh) : NA, L(`activations ${G(e.saved)} + logits ${G(e.logits)}`, `激活值 ${G(e.saved)} + logits ${G(e.logits)}`) + full],
      [L("Update's high point", "更新的最高点"), v.updHigh != null ? G(v.updHigh) : NA, v.has && v.updHigh == null ? L("no step has got this far", "还没有哪一步走到这里") : L(`model state + ${G(e.scr)} scratch`, `模型状态 + ${G(e.scr)} 临时空间`)],
      [L("Tokens per second", "每秒训练 token"), fmtN(v.tput), (S.prevTput != null ? L(`${fmtN(S.prevTput)} before your change · `, `改动前 ${fmtN(S.prevTput)} · `) : "") + (v.all ? L("no step finishes", "没有一步能跑完") : v.measured ? L(`a step takes ${fmtT(v.stepTime)}`, `每步 ${fmtT(v.stepTime)}`) : L(`about ${fmtT(v.stepTime)} a step`, `每步约 ${fmtT(v.stepTime)}`))]];
  },
  formula(p, v) {
    const e = est(p), over = e.peak > e.limit, where = e.stage === "bwd" ? L("as backward starts", "在反向开始时") : L("in the update", "在参数更新时");
    return L(`model state = 2³⁰ parameters × 16 B = 16 GiB
saved activations = 32 layers × ${e.keep} tensor${e.keep > 1 ? "s" : ""} × ${fmtB(e.unit)} = ${G(e.saved)}
logits = ${num(e.T)} tok × 32,768 × 8 B = ${G(e.logits)}
start of backward = 16 GiB + ${G(e.saved)} + ${G(e.logits)} = ${G(e.bwd)}
update = 16 GiB + ${G(e.scr)} scratch = ${G(e.upd)}
peak = the larger, ${G(e.peak)} ${where} · this GPU has ${G(e.limit)}${over ? " → out of memory" : ""}${p.lengths === "varied" ? "\nat full length · padded microbatches are usually shorter" : ""}`,
      `模型状态 = 2³⁰ 个参数 × 16 B = 16 GiB
保存的激活值 = 32 层 × ${e.keep} 个张量 × ${fmtB(e.unit)} = ${G(e.saved)}
logits = ${num(e.T)} tok × 32,768 × 8 B = ${G(e.logits)}
反向开始时 = 16 GiB + ${G(e.saved)} + ${G(e.logits)} = ${G(e.bwd)}
参数更新 = 16 GiB + ${G(e.scr)} 临时空间 = ${G(e.upd)}
峰值 = 两者中较大的，${where} ${G(e.peak)} · 这张卡可放 ${G(e.limit)}${over ? " → 显存不够" : ""}${p.lengths === "varied" ? "\n按满长度算 · 补齐后的微批通常更短" : ""}`);
  },
  chart: {
    title: L("PEAK MEMORY OF EACH STEP IN GiB, AND TOKENS PER SECOND", "每一步的显存峰值（GiB）与每秒训练 token 数"), every: 0.5, span: 120,
    base: FLOOR / GiB,   // the axis starts at the 16 GiB model state, which never leaves
    series: [   // drawn in this order, so the step's peak sits on top of backward's line when they coincide
      { key: "bwd", label: L("backward's high point", "反向的最高点"), color: "green" },
      { key: "limit", label: L("what this GPU can hold", "这张卡能放下的上限"), color: "red", dash: true },
      { key: "tput", label: L("tokens per second", "每秒训练 token"), color: "orange", axis: "right" },
      { key: "peak", label: L("the step's peak", "整步峰值"), color: "blue" }],
    sample: (v, p) => ({ peak: v.has ? v.peak / GiB : undefined, limit: v.lim / GiB, bwd: v.has ? v.bwdHigh / GiB : undefined, tput: v.tput })
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO ONE STEP · ITS MEMORY FROM FORWARD TO THE UPDATE", "放大一个训练步 · 从前向到参数更新的显存"),
    note: (p, v) => L(`${v.e.acc} microbatch${v.e.acc > 1 ? "es" : ""}, then the update · ${v.measured ? "" : "about "}${fmtT(v.stepTime)} a step`, `${v.e.acc} 个微批，然后更新参数 · 每步${v.measured ? "" : "约"} ${fmtT(v.stepTime)}`),
    legend: [["ink-3", L("model state, 16 GiB all step", "模型状态，整步常驻 16 GiB")], ["blue", L("saved activations", "保存的激活值")], ["orange", L("logits and backward's temporary buffers", "logits 与反向的临时缓冲区")],
      ["amber", L("update scratch", "更新的临时空间")], ["red", L("what this GPU can hold", "这张卡能放下的上限"), "line dash"], ["ink-3", L("the last step before your change", "改动前的最后一步"), "line dash"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, padL = small ? 30 : 40, padR = 6, top = 18, fh = 18, base = h - fh - 4, ph = base - top - 2, W = w - padL - padR;
      const cur = S.step || S.failed, prev = S.lastDone && S.lastDone !== cur ? S.lastDone : null, ghost = S.ghost;
      let D = 0, hi = 0;
      for (const tr of [cur, prev, ghost]) if (tr) { D = Math.max(D, tr.D); hi = Math.max(hi, bins(tr).max); }
      if (v.has) hi = Math.max(hi, v.peak - FLOOR);
      if (S.failed) hi = Math.max(hi, S.failed.need - FLOOR);
      const limA = v.lim - FLOOR; let yMax = Math.max(hi * 1.15, 0.5 * GiB);
      const showLim = limA < yMax * 2.2; if (showLim) yMax = Math.max(yMax, limA * 1.1);
      const Y = b => base - ph * clamp(b / yMax, 0, 1), X = t => padL + W * t / (D || 1);
      /* the scale above the model state, labelled in total GiB */
      const stp = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64].map(x => x * GiB).find(x => yMax / x <= 4.5) || 64 * GiB;
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.lineWidth = 1; g.textAlign = "right";
      for (let k = 0; k * stp <= yMax; k++) {
        const yy = Y(k * stp); g.strokeStyle = C.line; g.beginPath(); g.moveTo(padL, yy); g.lineTo(padL + W, yy); g.stroke();
        g.fillStyle = C.ink3; g.fillText(String(+((FLOOR + k * stp) / GiB).toFixed(2)), padL - 4, yy + 3);
      }
      g.fillText("GiB", padL - 4, top - 6);
      g.fillStyle = C.ink3; g.globalAlpha = .9; g.fillRect(padL, base + 2, W, fh); g.globalAlpha = 1;
      g.fillStyle = C.paper; g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
      g.fillText(K.clip(g, L("model state · 16 GiB all step · weights, gradients, master copy and Adam moments", "模型状态 · 整步常驻 16 GiB · 权重、梯度、主副本和 Adam 矩估计"), W - 12), padL + 6, base + 2 + fh / 2 + 4);
      /* a step as stacked columns: activations, then temporaries, then update scratch */
      const stack = (tr, alpha, upto) => {
        const b = bins(tr), n = Math.min(upto, b.n), dx = tr.D / NB;
        g.globalAlpha = alpha;
        for (let i = 0; i < n; i++) {
          if (!(b.tot[i] > 0)) continue;
          const x0 = X(i * dx), bw = Math.max(1, X((i + 1) * dx) - x0 + .4);
          let y0 = base;
          if (b.a[i] > 0) { const y1 = Y(b.a[i]); g.fillStyle = C.blue; g.fillRect(x0, y1, bw, y0 - y1); y0 = y1; }
          if (b.m[i] > 0) { const y1 = Y(b.a[i] + b.m[i]); g.fillStyle = C.orange; g.fillRect(x0, y1, bw, y0 - y1); y0 = y1; }
          if (b.s[i] > 0) { const y1 = Y(b.a[i] + b.m[i] + b.s[i]); g.fillStyle = C.amber; g.fillRect(x0, y1, bw, y0 - y1); }
        }
        g.globalAlpha = 1;
      };
      if (prev) stack(prev, .28, NB);
      if (cur) stack(cur, 1, S.step === cur ? Math.floor((S.t - cur.t0) / cur.D * NB) : NB);
      if (ghost) {   // the outline of the last step before your change
        const b = bins(ghost), dx = ghost.D / NB;
        g.strokeStyle = C.ink3; g.lineWidth = 1.3; g.setLineDash([4, 3]); g.beginPath();
        for (let i = 0; i < b.n; i++) { const yy = Y(b.tot[i]); i ? g.lineTo(X(i * dx), yy) : g.moveTo(X(0), yy); g.lineTo(X((i + 1) * dx), yy); }
        g.stroke(); g.setLineDash([]);
      }
      if (S.failed && cur === S.failed) { const y1 = Y(S.failed.need - FLOOR); g.fillStyle = C.red; g.fillRect(X(S.failed.failT), y1, Math.max(3, 1.5 * W / NB), base - y1); }   // the allocation that failed
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
      let ly = -99;
      if (showLim) {
        ly = Y(limA); g.strokeStyle = C.red; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(padL, ly); g.lineTo(padL + W, ly); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.red; g.textAlign = "right"; g.fillText(K.clip(g, L(`this GPU can hold ${G(v.lim)}`, `这张卡最多放 ${G(v.lim)}`), W * .5), padL + W - 4, ly - 4);
      } else { g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(K.clip(g, L(`this GPU can hold ${G(v.lim)}, far above`, `这张卡最多放 ${G(v.lim)}，远在上方`), W * .6), padL + W - 4, top - 6); }
      if (v.has) {
        const val = v.oom ? v.need : v.peak, py = Y(val - FLOOR);
        g.strokeStyle = C.ink; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(padL, py); g.lineTo(padL + W, py); g.stroke(); g.setLineDash([]);
        const txt = v.oom ? L(`needs ${G(v.need)} ${(WHERE[v.oomAt] || WHERE.bwd)[1]}`, `${(WHERE[v.oomAt] || WHERE.bwd)[1]}需要 ${G(v.need)}`)
          : L(`peak ${G(v.peak)} · ${v.stage === "bwd" ? "as backward starts" : "in the update"}`, `峰值 ${G(v.peak)} · ${v.stage === "bwd" ? "反向开始时" : "参数更新时"}`);
        g.fillStyle = v.oom ? C.red : C.ink; g.textAlign = "left";
        g.fillText(K.clip(g, txt, W * .48), padL + 4, Math.abs(py - ly) < 13 || py - 4 < top ? py + 12 : py - 4);
      }
      if (S.step) { const xc = X(S.t - S.step.t0); g.strokeStyle = C.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(xc, top - 2); g.lineTo(xc, base); g.stroke(); }
      if (v.down) {
        const left = fmtT(Math.max(0, S.downEnd - S.t)), phase = S.t < S.saveEnd ? L("saving a checkpoint", "正在存 checkpoint") : S.t < S.saveEnd + RELAUNCH ? L("relaunching", "正在重新启动") : L("loading the checkpoint", "正在读 checkpoint");
        const t = S.mode === "crash" ? L(`Crashed, out of memory · ${phase} · ${left} left`, `显存不够，任务崩溃 · ${phase} · 还剩 ${left}`) : L(`Restarting with the new setting · ${phase} · ${left} left`, `换上新设置重启 · ${phase} · 还剩 ${left}`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, top + ph / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, top + ph / 2 + 5);
      }
    }
  },
  how: [
    [L("A step takes 8 sequences", "一步取 8 条序列"), L("Each step trains on 8 sequences from the data loader, split into microbatches that run one after another. Their gradients add up in place, so the gradient buffer stays the same size however many microbatches there are, and like the weights and the Adam state it holds its 16 GiB share all step.",
      "每一步从数据加载器取 8 条序列，切成几个微批依次跑。各微批的梯度就地累加，所以不管分几个微批，梯度缓冲区都一样大，它和权重、Adam 状态一起，整步常驻 16 GiB。")],
    [L("Forward saves activations", "前向存下激活值"), L("Each of the 32 layers keeps 4 tensors of sequences × tokens × 2,048 × 2 bytes for backward, so the blue area climbs layer by layer. With checkpointing a layer keeps only its input.",
      "32 层每层为反向保留 4 个张量，每个是序列数 × token 数 × 2,048 × 2 字节，所以蓝色区域一层层往上涨。开了激活重算，每层只留自己的输入。")],
    [L("The loss and the start of backward", "loss 和反向的开头"), L("The loss keeps the logits in FP32, and backward starts by making their gradient, 8 bytes per token per vocabulary entry in all. At that moment every saved activation and the logits sit in memory together, which is why it's backward's highest point.",
      "loss 把 logits 存成 FP32，反向一开始又要算出它们的梯度，合计每个 token、每个词表项 8 字节。这一刻所有保存的激活值和 logits 同时在显存里，所以它是反向的最高点。")],
    [L("Backward frees as it goes", "反向边算边释放"), L("Backward walks the layers from the top. Each layer uses its saved tensors and then frees them, so the blue area shrinks. With checkpointing each layer first runs its forward again, which costs time but little memory. On one GPU there are no gradients to all-reduce.",
      "反向从最上面一层往回走。每层用完自己保存的张量就释放，蓝色区域随之缩小。开了重算，每层先把前向再跑一遍，多花时间，却几乎不多占显存。单卡训练没有梯度要 all-reduce。")],
    [L("The update", "参数更新"), L("After the last microbatch, Adam updates every parameter. It's over quickly, but its scratch sits on top of the full 16 GiB model state, and saving fewer activations can't lower it. If any allocation doesn't fit, the step fails with an out-of-memory error and the job restarts from its last checkpoint.",
      "最后一个微批做完，Adam 更新全部参数。时间很短，但它的临时空间压在整整 16 GiB 的模型状态之上，少存多少激活值都压不低它。任何一次申请放不下，这一步就报显存不够，任务从上一个 checkpoint 重启。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the step's peak and the green line is backward's highest point, in GiB on an axis that starts at the 16 GiB model state. While the green line hides under the blue one, backward sets the peak, and when it drops below, the update does. The dashed red line is what this GPU can hold, so a line above it means the job runs out of memory. The orange line is tokens per second over the last 8 seconds, and it falls to zero while the job restarts. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是整步峰值，绿线是反向的最高点，单位是 GiB，纵轴从 16 GiB 的模型状态起画。绿线藏在蓝线下面时，峰值在反向；绿线落到蓝线下方时，峰值在参数更新。红色虚线是这张卡能放下的上限，线越过它就会显存不够。橙线是最近 8 秒的每秒训练 token 数，任务重启时会掉到零。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The model is the episode's simulated one, 2³⁰ parameters in 32 layers with a hidden size of 2,048, and its vocabulary is taken to be 32,768 so that the logits have a size. Each parameter holds a BF16 weight and gradient, an FP32 master copy and two FP32 Adam moments, 16 bytes in all, and the run starts past its first step, so the moments already exist. As in the episode, each layer saves 4 tensors of tokens × 2,048 × 2 bytes, or only its input with checkpointing, and backward holds 2 more in flight, or 6 while it recomputes a layer. Real transformer layers save more, about 34 bytes per token per hidden unit when the attention scores aren't kept, from Korthikanti and colleagues' 2022 paper on activation recomputation, which makes checkpointing save more but leaves the update where it is. The logits take 8 bytes per token per vocabulary entry as backward starts, half of it kept by the loss. Memory and dense BF16 throughput for the L4, L40S and H100 SXM come from NVIDIA's datasheets. The CUDA context is assumed to take 0.5 GiB, and the fragmentation of PyTorch's caching allocator isn't counted. A microbatch of t tokens runs at 45% × t ÷ (t + 512) of peak compute, recompute adds one forward per layer, and the update moves 28 bytes per parameter plus its scratch at 80% of memory bandwidth. That a foreach Adam needs about one more copy of the parameters comes from PyTorch's optimizer documentation. A restart writes and reads a checkpoint of 14 bytes per parameter at 2 GB/s and takes 10 s to relaunch. A crash relaunches without saving, and the steps lost since the last checkpoint aren't counted. Padded batches draw each document's length from a log-normal distribution with a median of 30% of the maximum, cut at the maximum. Real setups differ, for example by keeping FP32 gradients, sharding the optimizer state across GPUs, computing the loss in chunks so the full logits never exist, or fusing the optimizer.",
    "这是一个近似模型，在浏览器里实时运行。模型沿用讲解里的模拟模型：2³⁰ 个参数，32 层，隐藏维度 2,048；为了让 logits 有个大小，词表取 32,768。每个参数存 BF16 权重和梯度、FP32 主副本和两份 FP32 Adam 矩估计，一共 16 字节；模拟从第一步之后开始，所以矩估计已经存在。和讲解一样，每层保存 4 个 token 数 × 2,048 × 2 字节的张量，开了重算只留输入；反向时另有 2 个张量在路上，重算某一层时是 6 个。真实的 Transformer 层存得更多，不保存注意力分数时每个 token、每个隐藏维度约 34 字节，出自 Korthikanti 等人 2022 年关于激活重算的论文；那样重算能省下更多，但参数更新的高度不变。反向开始时 logits 按每个 token、每个词表项 8 字节算，其中一半是 loss 留下的。L4、L40S 和 H100 SXM 的显存与 BF16 稠密算力取自 NVIDIA 数据手册。假设 CUDA 上下文占 0.5 GiB，不计 PyTorch 缓存分配器的碎片。t 个 token 的微批按峰值算力的 45% × t ÷ (t + 512) 计算，重算让每层多做一遍前向；参数更新按显存带宽的 80% 读写每个参数 28 字节，再加上临时空间。foreach Adam 要多占约一份参数大小的显存，出自 PyTorch 优化器文档。重启时按每秒 2 GB 写出和读回每个参数 14 字节的 checkpoint，重新启动另需 10 秒。崩溃后不存盘直接重启，从上一个 checkpoint 之后丢掉的步数不计。补齐组批时，每篇文档的长度取自对数正态分布，中位数是最大长度的 30%，超过最大长度的截断。真实训练的做法各不相同，比如保留 FP32 梯度、把优化器状态分片到多张卡、分块计算 loss 让完整的 logits 从不出现，或者用融合的优化器。")
};

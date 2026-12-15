/* Critical path: one data-parallel training job on many GPUs, live. Built by scripts/lab.py into
   episodes/critical-path/interactive.html; checked headless by scripts/lab_check.py.
   GPU: H100 SXM, 989 TFLOPS dense BF16 and 3.35 TB/s (NVIDIA datasheet). Links: 100 Gb/s Ethernet, InfiniBand HDR 200 Gb/s
   and NDR 400 Gb/s, one network card per GPU as in a DGX H100. Ring all-reduce traffic: 2(N-1)/N of the bytes per GPU (NCCL docs).
   Bucket size: PyTorch DDP's default bucket_cap_mb of 25. Efficiencies, latencies, noise and restart times are assumptions. */
const PARAMS = 1.3e9, GRAD = PARAMS * 2, BUCKET = 25e6, K = Math.round(GRAD / BUCKET), TOK = 8 * 2048;   // BF16 gradients, 104 buckets; tokens per GPU per step
const FLOPS = 989e12, HBM = 3.35e12, MFU = 0.45, NETEFF = 0.8;
const FWD = 2 * PARAMS * TOK / (FLOPS * MFU), BWD = 2 * FWD, OPT = 28 * PARAMS / (HBM * 0.8);   // the update reads and writes 28 B per parameter
const SAVE = PARAMS * 16 / 5e9, RELAUNCH = 10, LOAD = PARAMS * 16 / 5e9;   // a 21 GB checkpoint at 5 GB/s, and the relaunch
const SLOWRANK = 5, THROTTLE = 1.25, HICCUP = 0.005;
const LINKS = [
  { id: "eth", name: L("100 Gb/s Ethernet", "100 Gb/s 以太网"), bw: 12.5e9 },
  { id: "hdr", name: "InfiniBand HDR · 200 Gb/s", bw: 25e9 },
  { id: "ndr", name: "InfiniBand NDR · 400 Gb/s", bw: 50e9 }];
const link = p => LINKS.find(l => l.id === p.link) || LINKS[1];
const ms = s => !isFinite(s) ? "—" : s < 0.01 ? (s * 1000).toFixed(1) + " ms" : Math.round(s * 1000) + " ms";
const lat = N => 60e-6 + 2 * (N - 1) * 1e-6;   // each bucket's all-reduce: a fixed cost to launch and synchronize, plus each hop of the ring

/* the back-of-envelope without noise: what the simulation should show */
function est(p) {
  const N = p.gpus, bw = link(p).bw * NETEFF, bwd = BWD / p.kernel, tb = 2 * (N - 1) / N * BUCKET / bw + lat(N), comm = K * tb;
  const serial = p.sync === "after", over = Math.max(bwd + tb, bwd / K + comm);
  const step = FWD + (serial ? bwd + comm : over) + OPT;
  const wait = serial ? comm : Math.max(0, bwd / K + comm - bwd);
  return { N, bw, fwd: FWD, bwd, opt: OPT, tb, comm, serial, step, wait, commBound: !serial && bwd / K + comm > bwd + tb };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, e: est(p0), cfg: 0, mode: "run", downStart: 0, saveEnd: 0, downEnd: 0, step: null, last: null, ghost: null,
    recs: [], n: 0, prev: null, stalls: [] };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

  /* plan one step: every GPU runs forward and backward at its own speed; a bucket's all-reduce starts once every GPU
     has that bucket and the previous all-reduce is done; the update follows the last one */
  function newStep() {
    const p = S.p, e = S.e, N = p.gpus, F = new Float64Array(N), B = new Float64Array(N), H = new Float64Array(N), ST = new Float64Array(N), END = new Float64Array(N);
    for (let r = 0; r < N; r++) {
      const slow = p.slow === "throttled" && r === SLOWRANK ? THROTTLE : 1;
      F[r] = e.fwd * slow * clamp(1 + 0.015 * gauss(), 0.95, 1.05);
      B[r] = e.bwd * slow * clamp(1 + 0.02 * gauss(), 0.93, 1.07);
      if (p.slow === "hiccups" && R() < HICCUP) { H[r] = R(); ST[r] = 0.03 + 0.12 * R(); }   // a host-side stall partway through backward
      END[r] = F[r] + B[r] + ST[r];
    }
    const ready = new Float64Array(K), who = new Int32Array(K), cs = new Float64Array(K), ce = new Float64Array(K);
    let maxEnd = 0, slowR = 0, maxF = 0;
    for (let r = 0; r < N; r++) { if (END[r] > maxEnd) { maxEnd = END[r]; slowR = r; } if (F[r] > maxF) maxF = F[r]; }
    for (let k = 0; k < K; k++) {
      if (e.serial) { ready[k] = maxEnd; who[k] = slowR; continue; }
      const f = (k + 1) / K; let m = 0, w = 0;
      for (let r = 0; r < N; r++) { const x = F[r] + f * B[r] + (f > H[r] ? ST[r] : 0); if (x > m) { m = x; w = r; } }
      ready[k] = m; who[k] = w;
    }
    let commSum = 0;
    for (let k = 0; k < K; k++) { cs[k] = Math.max(ready[k], k ? ce[k - 1] : 0); const d = e.tb * (0.97 + 0.06 * R()); ce[k] = cs[k] + d; commSum += d; }
    const last = ce[K - 1], end = last + e.opt;
    let j = K - 1; while (j > 0 && cs[j] > ready[j] + 1e-9) j--;   // walk back from the end: where did the chain of all-reduces start?
    const waits = []; for (let r = 0; r < N; r++) waits.push(last - END[r]);
    const rec = { cfg: S.cfg, step: end, compute: maxEnd + e.opt, commCh: maxF + commSum + e.opt, wait: last - maxEnd, slack: med(waits),
      share: (last - cs[j]) / end, ratio: maxEnd / med(Array.from(END)), bwdSlow: B[slowR] + ST[slowR], bwdMed: med(Array.from(B)), commSum, slowR };
    S.step = { t0: S.t, N, F, B, H, ST, END, ready, who, cs, ce, end, last, j, cr: who[j], slowR, rec };
  }
  function finish(st) {
    S.recs.push(st.rec); if (S.recs.length > 40) S.recs.shift(); S.last = st; S.n++;
    for (let r = 0; r < st.N; r++) if (st.ST[r] > 0) S.stalls.push(st.t0 + st.F[r] + st.H[r] * st.B[r]);
    if (S.stalls.length > 200) S.stalls.splice(0, S.stalls.length - 200);
  }
  /* the last few steps since the last change: the step time over 5, which state the job is in over 12 */
  function measure() {
    let win = S.recs.filter(r => r.cfg === S.cfg);
    if (!win.length && S.step && S.mode === "run") win = [S.step.rec];
    const has = win.length > 0, w5 = win.slice(-5), w12 = win.slice(-12);
    const avg = k => has ? w5.reduce((a, r) => a + r[k], 0) / w5.length : NaN, mid = k => has ? med(w12.map(r => r[k])) : NaN;
    return { has, n: win.length, step: avg("step"), compute: avg("compute"), commCh: avg("commCh"), wait: avg("wait"), slack: avg("slack"),
      bwdSlow: avg("bwdSlow"), bwdMed: avg("bwdMed"), commSum: avg("commSum"), share: mid("share"), ratio: mid("ratio"), same: same(w12) };
  }
  /* how many of the recent steps had the same GPU finish backward last: one slow GPU is the same GPU every time */
  function same(w) { const c = {}; let m = 0; for (const r of w) { c[r.slowR] = (c[r.slowR] || 0) + 1; m = Math.max(m, c[r.slowR]); } return w.length ? m / w.length : 0; }
  newStep();
  return {
    get t() { return S.t; },
    advance(sec) {   // a step's schedule is known when it starts, so simulated time stops exactly on the goal clock
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 5000) {
        if (S.mode !== "run") {
          if (S.downEnd > target) { S.t = target; break; }
          S.t = S.downEnd; S.mode = "run"; newStep(); continue;
        }
        const end = S.step.t0 + S.step.end;
        if (end > target) { S.t = target; break; }
        S.t = end; finish(S.step); newStep();
      }
    },
    set(p, id) {
      S.p = p;
      if (id === "slow") return;   // a slow GPU is the hardware, not the job, so nothing restarts and the next step sees it
      if (S.mode === "run") { const m = measure(); if (m.has) S.prev = Object.assign(m, { e: S.e }); }
      if (S.last) S.ghost = S.last;
      const saving = S.mode === "run" ? SAVE : Math.max(0, S.saveEnd - S.t);
      S.e = est(p); S.cfg++; S.step = null; S.last = null;
      S.mode = "restart"; S.downStart = S.t; S.saveEnd = S.t + saving; S.downEnd = S.saveEnd + RELAUNCH + LOAD;   // save, relaunch with the new setting, load
    },
    view() {
      const m = measure(), down = S.mode !== "run";
      const mode = !m.has ? "none" : S.e.serial ? "serial" : m.same > 0.6 && m.ratio > 1.08 ? "slow" : m.share > 0.25 ? "comm" : "compute";
      return Object.assign(m, { S, e: S.e, down, mode, prev: S.prev });
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Will a faster backward kernel make this training step shorter? A data-parallel job trains on many GPUs. Each GPU runs forward and backward on its own tokens, and while backward goes on, every 25 MB of finished gradients is all-reduced across all of them. The step ends when both chains are done. Pick a question below or change anything on the left. A change of code or hardware restarts the job from a checkpoint, as it would for real, and every change is marked on the curve at the bottom.",
    "反向 kernel 快了，这一步训练会变短吗？一个数据并行的任务在很多张 GPU 上训练。每张卡用自己的 token 跑前向和反向；反向还在算的时候，每攒够 25 MB 算好的梯度，就在所有卡之间做一次 all-reduce。两条链都做完，这一步才结束。选下面一个问题，或者随意改左边的设置。改代码或换硬件会像真实训练那样从 checkpoint 重启任务，每次改动都标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or make backward faster on the left and see whether the step time moves.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边让反向变快，看整步用时动不动。"),
  flowTitle: L("THE WHOLE JOB · ONE TRAINING STEP ON EVERY GPU", "整个任务 · 每张 GPU 上的一步训练"),
  enter: "init",
  speed: 4,
  settle: 4,   // about ten steps
  controls: [
    { id: "kernel", type: "seg", label: L("Backward kernels", "反向 kernel"), short: L("the backward kernels", "反向 kernel"), value: 1, options: [[1, "1×"], [1.25, "1.25×"], [1.5, "1.5×"], [2, "2×"]],
      hint: p => L(`Backward takes ${ms(BWD / p.kernel)} on each GPU. A new kernel is new code, so the job restarts from a checkpoint.`, `每张卡的反向要 ${ms(BWD / p.kernel)}。换 kernel 就是换代码，所以任务要从 checkpoint 重启。`) },
    { id: "link", type: "select", label: L("Network per GPU", "每张卡的网络"), short: L("the network", "网络"), value: "hdr", options: LINKS.map(l => [l.id, l.name]),
      hint: p => L(`${link(p).bw / 1e9} GB/s each way for every GPU. Moving the job to other machines restarts it.`, `每张卡单向 ${link(p).bw / 1e9} GB/s。把任务挪到别的机器上要重启。`) },
    { id: "gpus", type: "seg", label: L("GPUs", "GPU 数"), short: L("the GPU count", "GPU 数"), value: 32, options: [[16, "16"], [32, "32"], [64, "64"]],
      hint: p => L(`${p.gpus / 8} nodes of 8 H100s, each GPU on its own 16,384 tokens a step. A new count restarts the job.`, `${p.gpus / 8} 台机器，每台 8 张 H100，每张卡每步算自己的 16,384 个 token。改卡数要重启任务。`) },
    { id: "sync", type: "seg", label: L("Gradient all-reduce", "梯度 all-reduce"), short: L("the gradient all-reduce", "梯度 all-reduce"), value: "overlap", options: [["overlap", L("During backward", "边反向边发")], ["after", L("After backward", "反向完再发")]],
      hint: p => p.sync === "after" ? L("Gradients go out only once backward is done, as in a loop that all-reduces them after backward returns.", "反向全部做完才发梯度，就像在 backward 返回后再调 all-reduce 的训练循环。")
        : L("PyTorch DDP's default. Each 25 MB bucket is all-reduced as soon as every GPU has it.", "PyTorch DDP 的默认做法：每个 25 MB 的桶一在所有卡上算好，就开始 all-reduce。") },
    { id: "slow", type: "seg", label: L("Slow GPUs", "慢卡"), short: L("the slow GPUs", "慢卡"), value: "noise", options: [["noise", L("Noise only", "只有抖动")], ["hiccups", L("Stalls", "偶尔卡顿")], ["throttled", L("One throttled", "一张降频")]],
      hint: p => (p.slow === "throttled" ? L(`GPU ${SLOWRANK} runs 25% slower every step, like a GPU that lowers its clock when it runs hot.`, `GPU ${SLOWRANK} 每步都慢 25%，就像过热降频的卡。`)
        : p.slow === "hiccups" ? L("Now and then a GPU stalls for 30 to 150 ms partway through backward, from something on its host.", "偶尔有一张卡在反向中途停顿 30 到 150 ms，原因在它的主机上。")
        : L("Each GPU's compute varies by about 2% from step to step.", "每张卡的计算时间每步上下浮动约 2%。")) + L(" This is the hardware, so nothing restarts.", " 这是硬件的状况，不用重启。") }],
  questions: [
    { k: L("FASTER KERNEL, SAME STEP", "kernel 快了，整步没变"), q: L("Why didn't a backward twice as fast shorten the step?", "反向快了一倍，这一步为什么没变短？"),
      set: { kernel: 1, link: "hdr", gpus: 32, sync: "overlap", slow: "noise" }, speed: 4,
      try: L("Watch the close-up. Every GPU finishes backward and then waits, hatched, while the orange all-reduce runs on. Set the backward kernels to 2×, wait for the restart, and compare the step time with the dashed line left from before your change.",
        "先看放大图。每张卡做完反向就开始等（斜线部分），橙色的 all-reduce 还在继续。把反向 kernel 调到 2×，等任务重启完，再拿整步用时和改动前留下的那条虚线比一比。"),
      ans: p => { const a = est(Object.assign({}, p, { kernel: 1 })), b = est(Object.assign({}, p, { kernel: 2 }));
        return L(`Each GPU spends ${ms(a.fwd)} on forward and ${ms(a.bwd)} on backward. Over ${link(p).name} one 25 MB bucket takes ${ms(a.tb)} to all-reduce, but backward finishes a new one every ${ms(a.bwd / K)}, so the all-reduce falls further behind with every bucket and ends ${ms(a.wait)} after backward. The step waits for that chain, forward, the first bucket and all ${K} all-reduces back to back, so it's the critical path, and backward isn't on it. A 2× kernel finishes backward in ${ms(b.bwd)}, but all it buys is a longer wait, about ${ms(b.wait)} instead of ${ms(a.wait)}, and the step stays at about ${ms(a.step)}. Before you speed up a kernel, follow the step back from its end and check that the kernel is on the chain it waits for.`,
          `每张卡前向 ${ms(a.fwd)}，反向 ${ms(a.bwd)}。走 ${link(p).name}，一个 25 MB 的桶 all-reduce 要 ${ms(a.tb)}，可反向每 ${ms(a.bwd / K)} 就算好一个新桶，所以 all-reduce 一桶比一桶落后得多，比反向晚 ${ms(a.wait)} 才结束。这一步等的是这条链：前向、第一个桶、再加 ${K} 次首尾相接的 all-reduce。它是关键路径，反向不在上面。kernel 快一倍，反向 ${ms(b.bwd)} 就做完了，换来的只是多等一会儿，从约 ${ms(a.wait)} 变成约 ${ms(b.wait)}，整步还是约 ${ms(a.step)}。加速一个 kernel 之前，先从这一步的终点往回追，确认它在整步等待的那条链上。`); },
      checks: [{ run: 40, expect: v => v.mode === "comm" && v.step > 0.35 && v.step < 0.41, says: "over HDR the all-reduce sets a step of about 380 ms",
        then: { set: { kernel: 2 }, run: 60, expect: v => v.mode === "comm" && Math.abs(v.step / v.prev.step - 1) < 0.02 && v.slack > v.prev.slack + 0.07 && v.bwdMed < 0.55 * v.prev.bwdMed,
          says: "with a 2× backward the step time stays within 2% and the GPUs wait about 95 ms longer" } }] },
    { k: L("THE PATH SWITCHES", "关键路径换了边"), q: L("Twice the network bandwidth halves the all-reduce. Why does the step save so much less?", "网络带宽翻倍，all-reduce 少了一半时间，这一步为什么省得少得多？"),
      set: { kernel: 1, link: "hdr", gpus: 32, sync: "overlap", slow: "noise" }, speed: 4,
      try: L("Switch the network to InfiniBand NDR and watch which dashed line the step time follows once the job is back. Then set the backward kernels to 2× and see how much of backward's saving reaches the step.",
        "把网络换成 InfiniBand NDR，等任务恢复，看整步用时贴着哪条虚线走。再把反向 kernel 调到 2×，看反向省下的时间有多少落到整步上。"),
      ans: p => { const a = est(Object.assign({}, p, { link: "hdr", kernel: 1 })), b = est(Object.assign({}, p, { link: "ndr", kernel: 1 })), c = est(Object.assign({}, p, { link: "ndr", kernel: 2 }));
        return L(`Over HDR the all-reduce of all ${K} buckets takes ${ms(a.comm)} and sets the step at about ${ms(a.step)}. NDR doubles the bandwidth, so it takes ${ms(b.comm)}, ${ms(a.comm - b.comm)} less. But backward takes ${ms(b.bwd)}, longer than the new all-reduce, so backward becomes the critical path and the step stops at about ${ms(b.step)}, only ${ms(a.step - b.step)} faster. Now a faster kernel pays, but only until the all-reduce is the longer chain again. A 2× kernel saves ${ms(b.bwd - c.bwd)} of backward and the step only ${ms(b.step - c.step)}, ending at about ${ms(c.step)}. Each speedup pays until the other chain is the longer one, so look for the critical path again after every change.`,
          `走 HDR 时，${K} 个桶的 all-reduce 一共要 ${ms(a.comm)}，整步约 ${ms(a.step)}，由它决定。NDR 带宽翻倍，all-reduce 只要 ${ms(b.comm)}，少了 ${ms(a.comm - b.comm)}。可反向要 ${ms(b.bwd)}，比新的 all-reduce 还长，于是反向成了关键路径，整步停在约 ${ms(b.step)}，只快了 ${ms(a.step - b.step)}。这时加速 kernel 有用了，但只到 all-reduce 重新变成更长的那条链为止。kernel 快一倍，反向省了 ${ms(b.bwd - c.bwd)}，整步只省 ${ms(b.step - c.step)}，到约 ${ms(c.step)}。每次加速都只在另一条链变长之前有用，所以每改一次都要重新找关键路径。`); },
      checks: [{ run: 40, expect: v => v.mode === "comm" && v.step > 0.35 && v.step < 0.41, says: "over HDR the all-reduce sets a step of about 380 ms",
        then: { set: { link: "ndr" }, run: 60, expect: v => v.mode === "compute" && v.prev.step - v.step > 0.04 && v.prev.step - v.step < 0.75 * (v.prev.commSum - v.commSum),
          says: "over NDR backward sets the step, which saves well under the 126 ms the all-reduce lost",
          then: { set: { kernel: 2 }, run: 60, expect: v => v.mode === "comm" && v.prev.step - v.step > 0.03 && v.prev.step - v.step < 0.8 * (v.prev.bwdMed - v.bwdMed),
            says: "a 2× backward then saves part of its time before the all-reduce takes over again" } } }] },
    { k: L("ONE AFTER THE OTHER", "一个接一个"), q: L("What if the gradients go out only after backward finishes?", "如果梯度要等反向全部做完才发出去呢？"),
      set: { kernel: 1, link: "hdr", gpus: 32, sync: "after", slow: "noise" }, speed: 4,
      try: L("Here the all-reduce waits for the whole backward, so the step is longer than both dashed lines. Set the backward kernels to 2× and watch how much the step drops. Then switch the all-reduce to during backward.",
        "这里 all-reduce 要等整个反向做完，所以整步比两条虚线都高。把反向 kernel 调到 2×，看整步降了多少。再把 all-reduce 改成边反向边发。"),
      ans: p => { const a = est(Object.assign({}, p, { sync: "after", kernel: 1 })), b = est(Object.assign({}, p, { sync: "after", kernel: 2 })), c = est(Object.assign({}, p, { sync: "overlap", kernel: 2 }));
        return L(`When the all-reduce starts only after backward, the two chains run one after the other, ${ms(a.fwd)} + ${ms(a.bwd)} + ${ms(a.comm)} + ${ms(a.opt)} for the update, about ${ms(a.step)}. Now backward is on the critical path, because the transfer needs its output, so the 2× kernel saves all of its ${ms(a.bwd - b.bwd)} and the step drops to about ${ms(b.step)}. Sending each bucket while backward still runs, as DDP does by default, takes backward off the critical path altogether and leaves about ${ms(c.step)}. When a transfer has to wait for a kernel's output, a faster kernel moves the finish, and starting the transfer earlier moves it further.`,
          `all-reduce 等反向做完才开始，两条链就一个接一个：${ms(a.fwd)} + ${ms(a.bwd)} + ${ms(a.comm)}，再加参数更新 ${ms(a.opt)}，约 ${ms(a.step)}。传输要用反向的输出，所以反向在关键路径上，kernel 快一倍，省下的 ${ms(a.bwd - b.bwd)} 全落到整步上，降到约 ${ms(b.step)}。像 DDP 默认那样，反向还在跑就把算好的桶发出去，反向就整段离开了关键路径，整步只剩约 ${ms(c.step)}。传输要等 kernel 的输出时，kernel 快了终点就提前；让传输早点开始，终点提前得更多。`); },
      checks: [{ run: 40, expect: v => v.mode === "serial" && v.step > 0.54 && v.step < 0.61, says: "with the all-reduce after backward the step takes about 575 ms",
        then: { set: { kernel: 2 }, run: 60, expect: v => v.prev.step - v.step > 0.9 * (v.prev.bwdSlow - v.bwdSlow) && v.prev.step - v.step > 0.08, says: "a 2× backward saves its whole 96 ms",
          then: { set: { sync: "overlap" }, run: 60, expect: v => v.mode === "comm" && v.step < 0.4 && v.prev.step - v.step > 0.08, says: "overlapping the all-reduce takes backward off the critical path, about 380 ms" } } }] }],

  probe: (v, p) => ({ step: Math.round(v.step * 1000), before: v.prev ? Math.round(v.prev.step * 1000) : "-", mode: v.mode, wait: Math.round(v.wait * 1000), slack: Math.round(v.slack * 1000),
    bwd: Math.round(v.bwdMed * 1000), comm: Math.round(v.commSum * 1000), ratio: +(v.ratio || 0).toFixed(2) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, st = S.step, F = { init: {}, gather: {}, attn: {}, moe: {}, bwd: {}, sync: {} };
    F.init.text = v.down ? L(`restarting\n${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重启中\n还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`${p.gpus} GPUs\nstep ${S.n + 1}`, `${p.gpus} 张卡\n第 ${S.n + 1} 步`);
    F.gather.text = L("no gather\nevery GPU has\nall weights", "不用收集\n每张卡都有\n全部权重");
    F.moe.text = L("dense model\nno experts", "稠密模型\n没有专家层");
    const fw = [], bw = [], wt = [];
    if (st && !v.down) {
      const now = S.t - st.t0;
      for (let r = 0; r < st.N; r++) {
        const d = ["g" + r, st.ST[r] > 0 ? 3 : p.slow === "throttled" && r === SLOWRANK ? 4 : 0];
        (now < st.F[r] ? fw : now < st.END[r] ? bw : wt).push(d);
      }
    }
    F.attn = { dots: fw, count: fw.length };
    F.bwd = { dots: bw, count: bw.length };
    F.sync = { dots: wt, count: wt.length };
    return F;
  },
  verdict(v, p) {
    const S = v.S, e = v.e;
    if (v.down) return { head: L("Restarting with the new setting", "换上新设置重启中"), cls: "warn", hot: "init",
      text: L(`The job saves a checkpoint, relaunches on ${p.gpus} GPUs and loads it back, so no steps run for about ${Math.round(S.downEnd - S.downStart)} s.`, `任务先存 checkpoint，再在 ${p.gpus} 张卡上重新启动、读回来，大约 ${Math.round(S.downEnd - S.downStart)} 秒里一步也不跑。`) };
    if (v.mode === "serial") return { head: L("Backward, then the all-reduce", "先反向，再 all-reduce"), cls: "bad", hot: "sync",
      text: L(`The gradients go out only once backward is done, so every step pays ${ms(v.bwdSlow)} of backward and then ${ms(v.commSum)} of all-reduce, one after the other.`, `梯度要等反向做完才发，所以每一步先付 ${ms(v.bwdSlow)} 反向，再付 ${ms(v.commSum)} all-reduce，一个接一个。`) };
    if (v.mode === "slow") return { head: L("One slow GPU holds everyone back", "一张慢卡拖住了所有卡"), cls: "warn", hot: "bwd",
      text: L(`Every all-reduce needs every GPU's bucket, so the whole job runs at the pace of its slowest GPU, ${Math.round((v.ratio - 1) * 100)}% behind the others.`, `每次 all-reduce 都要等所有卡交出自己的桶，所以整个任务按最慢那张卡的节奏走，它比别的卡慢 ${Math.round((v.ratio - 1) * 100)}%。`) };
    if (v.mode === "comm") return { head: L("The all-reduce sets the step", "all-reduce 决定整步"), cls: "warn", hot: "sync",
      text: L(`Every GPU finishes backward and then waits about ${ms(v.slack)} for the last buckets to cross the network, so a faster backward would only add to that wait.`, `每张卡做完反向还要等约 ${ms(v.slack)}，等最后几个桶传完，所以反向再快也只是多等一会儿。`) };
    return { head: L("Backward sets the step", "反向决定整步"), cls: "good", hot: "bwd",
      text: L(`The all-reduce keeps up with backward and only the last bucket's ${ms(e.tb)} sticks out, so a faster backward shortens the step.`, `all-reduce 跟得上反向，只有最后一个桶的 ${ms(e.tb)} 露在外面，所以反向快了，整步就短了。`) };
  },
  metrics(v, p) {
    const e = v.e;
    return [
      [L("Step time", "整步用时"), ms(v.step), v.prev ? L(`${ms(v.prev.step)} before your change`, `改动前 ${ms(v.prev.step)}`) : L(`average of the last ${Math.min(5, v.n)} steps`, `最近 ${Math.min(5, v.n)} 步的平均`)],
      [L("Backward on one GPU", "单卡反向"), ms(v.bwdMed), L(`slowest GPU ${ms(v.bwdSlow)}`, `最慢的卡 ${ms(v.bwdSlow)}`)],
      [L("All-reduce of all buckets", "所有桶的 all-reduce"), ms(v.commSum), L(`${K} buckets of 25 MB · ${ms(e.tb)} each`, `${K} 个 25 MB 的桶 · 每个 ${ms(e.tb)}`)],
      [L("Waiting after backward", "反向后的等待"), ms(v.slack), L("backward's slack on a typical GPU", "一张普通卡上反向的余量")]];
  },
  formula(p, v) {
    const e = est(p), N = p.gpus;
    const tail = e.serial ? L(`after backward: step ≈ ${ms(e.fwd)} + ${ms(e.bwd)} + ${ms(e.comm)} + ${ms(e.opt)} = ${ms(e.step)}`, `反向之后再发：整步 ≈ ${ms(e.fwd)} + ${ms(e.bwd)} + ${ms(e.comm)} + ${ms(e.opt)} = ${ms(e.step)}`)
      : L(`during backward: step ≈ ${ms(e.fwd)} + max(${ms(e.bwd)}, ${ms(e.comm)}) + ${ms(e.opt)} ≈ ${ms(e.step)} → ${e.commBound ? "the all-reduce is the critical path" : "backward is the critical path"}`,
        `边反向边发：整步 ≈ ${ms(e.fwd)} + max(${ms(e.bwd)}, ${ms(e.comm)}) + ${ms(e.opt)} ≈ ${ms(e.step)} → ${e.commBound ? "all-reduce 是关键路径" : "反向是关键路径"}`);
    return L(`on each GPU: forward ${ms(e.fwd)} + backward ${ms(e.bwd)}, then the update ${ms(e.opt)}
one bucket = 2 × ${N - 1}/${N} × 25 MB ÷ (${link(p).bw / 1e9} GB/s × 80%) + ${ms(lat(N))} = ${ms(e.tb)}
all ${K} buckets = ${ms(e.comm)}
${tail}`,
      `每张卡：前向 ${ms(e.fwd)} + 反向 ${ms(e.bwd)}，再加参数更新 ${ms(e.opt)}
一个桶 = 2 × ${N - 1}/${N} × 25 MB ÷ (${link(p).bw / 1e9} GB/s × 80%) + ${ms(lat(N))} = ${ms(e.tb)}
全部 ${K} 个桶 = ${ms(e.comm)}
${tail}`);
  },
  chart: {
    title: L("STEP TIME IN MS, AND EACH CHAIN ON ITS OWN", "整步用时（毫秒），以及每条链单独要多久"), every: 0.5, span: 120,
    series: [
      { key: "step", label: L("step time", "整步用时"), color: "blue" },
      { key: "compute", label: L("compute alone: forward, backward and update on the slowest GPU", "只算计算：最慢那张卡的前向、反向和更新"), color: "ink-3", dash: true },
      { key: "comm", label: L("all-reduce alone: forward, every bucket back to back, update", "只算 all-reduce：前向、所有桶首尾相接、更新"), color: "orange", dash: true }],
    ticks: v => v.S.stalls.map(t => [t, "red"]), tickLabel: L("a GPU stalled", "有卡卡顿"),
    sample: (v, p) => v.down || !v.has ? { step: undefined, compute: undefined, comm: undefined } : { step: v.step * 1000, compute: v.compute * 1000, comm: v.commCh * 1000 }
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO BACKWARD AND THE GRADIENT SYNC · ONE STEP, GPU BY GPU", "放大反向与梯度同步 · 一步训练，逐卡展开"),
    note: (p, v) => { const st = v.S.last || v.S.step, shown = st ? Math.min(8, st.N) : 0;
      return L(`the last step · ${shown} of ${p.gpus} GPUs shown`, `最近一步 · 显示 ${p.gpus} 张卡中的 ${shown} 张`); },
    legend: [["blue-soft", L("forward", "前向")], ["blue", L("backward", "反向")], ["red", L("a stall", "卡顿")], ["line", L("waiting for the all-reduce", "等 all-reduce"), "hatch"],
      ["green", L("update", "参数更新")], ["orange", L("all-reduce, one 25 MB bucket after another", "all-reduce，一个 25 MB 的桶接一个")], ["ink", L("the critical path", "关键路径"), "line"]],
    draw(g, w, h, C, v, p, K2) {
      const S = v.S, small = w < 500, fs = small ? 9 : 10.5, padL = small ? 46 : 64, padR = 8, top = 18, W = w - padL - padR;
      const st = v.down ? null : S.last || S.step, gh = S.ghost;
      const pick = s => {   // GPUs 0 to 5, and the slowest and the critical one if they're not among them
        const a = []; for (let r = 0; r < Math.min(6, s.N); r++) a.push(r);
        for (const r of [s.slowR, s.cr, p.slow === "throttled" ? SLOWRANK : -1]) if (r >= 0 && r < s.N && !a.includes(r) && a.length < 8) a.push(r);
        for (let r = 6; a.length < Math.min(8, s.N); r++) if (!a.includes(r)) a.push(r);
        return a.sort((x, y) => x - y);
      };
      const lanes = st ? pick(st) : [0, 1, 2, 3, 4, 5, 6, 7], nL = lanes.length, gap = 4, lh = Math.min(small ? 13 : 15, (h - top - 50) / (nL + 1) - gap);
      const yL = i => top + i * (lh + gap), yC = yL(nL) + 4, yA = yC + lh + 13, yG = yA + 14;
      let span = Math.max(v.e.step, st ? st.end : 0, gh ? gh.end : 0) * 1.08; span = Math.ceil(span / 0.1) * 0.1;
      const X = t => padL + W * clamp(t / span, 0, 1);
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.fillStyle = C.ink3; g.strokeStyle = C.line; g.lineWidth = 1;
      const tick = span > 0.6 ? 0.2 : 0.1;
      for (let t = 0; t <= span + 1e-9; t += tick) { const x = X(t); g.beginPath(); g.moveTo(x, top - 2); g.lineTo(x, yC + lh); g.stroke(); g.fillText(Math.round(t * 1000) + (t === 0 ? "" : " ms"), clamp(x, padL + 10, w - 22), yA); }
      g.textAlign = "right"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2;
      lanes.forEach((r, i) => g.fillText("GPU " + r, padL - 6, yL(i) + lh - 3));
      g.fillText(K2.clip(g, "all-reduce", padL - 8), padL - 6, yC + lh - 3);
      if (st) {
        const now = st === S.step ? S.t - st.t0 : Infinity, cut = (a, b) => [a, Math.min(b, now)];
        lanes.forEach((r, i) => {
          const y = yL(i), bar = (a, b, col, al) => { const [x0, x1] = cut(a, b); if (x1 > x0) { g.globalAlpha = al || 1; g.fillStyle = col; g.fillRect(X(x0), y, Math.max(1, X(x1) - X(x0)), lh); g.globalAlpha = 1; } };
          bar(0, st.F[r], C.blueSoft); bar(st.F[r], st.END[r], C.blue);
          if (st.ST[r] > 0) { const s0 = st.F[r] + st.H[r] * st.B[r]; bar(s0, s0 + st.ST[r], C.red); }
          const [w0, w1] = cut(st.END[r], st.last);
          if (w1 > w0) {   // waiting: hatched
            g.fillStyle = C.fill; g.fillRect(X(w0), y, X(w1) - X(w0), lh); g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath();
            for (let x = X(w0) + 3; x < X(w1); x += 6) { g.moveTo(x, y + lh); g.lineTo(Math.min(X(w1), x + lh * 0.6), y); }
            g.stroke();
          }
          bar(st.last, st.end, C.green);
        });
        g.fillStyle = C.orange;
        for (let k = 0; k < K; k++) { if (st.cs[k] >= now) break; const x0 = X(st.cs[k]), x1 = X(Math.min(st.ce[k], now)); g.fillRect(x0, yC, Math.max(0.6, x1 - x0 - 0.3), lh); }
        if (now >= st.end) {
          /* the critical path, walked back from the end: the update, the all-reduces back to back from bucket j, and the GPU that made bucket j last */
          const li = lanes.indexOf(st.cr), yr = li >= 0 ? yL(li) + lh + 1.5 : yC - 3, yc = yC + lh + 1.5;
          g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath();
          g.moveTo(X(0), yr); g.lineTo(X(st.ready[st.j]), yr); g.lineTo(X(st.cs[st.j]), yc); g.lineTo(X(st.end), yc); g.stroke();
          g.lineWidth = 2; g.beginPath(); g.moveTo(X(st.end), top - 4); g.lineTo(X(st.end), yC + lh); g.stroke();
          g.fillStyle = C.ink; g.font = `700 ${fs + 1}px Inter,system-ui,sans-serif`; g.textAlign = X(st.end) > padL + W * 0.7 ? "right" : "left";
          g.fillText(L(`step ${ms(st.end)}`, `整步 ${ms(st.end)}`), X(st.end) + (g.textAlign === "right" ? -5 : 5), top - 6);
        }
      }
      if (gh && (!st || Math.abs(X(gh.end) - X(st.end)) > 1 || v.down)) {   // where the step ended before your change
        const x = X(gh.end); g.strokeStyle = C.ink3; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, top - 4); g.lineTo(x, yC + lh); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.ink3; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = x > padL + W * 0.6 ? "right" : "left";
        g.fillText(L(`before your change ${ms(gh.end)}`, `改动前 ${ms(gh.end)}`), x + (g.textAlign === "right" ? -5 : 5), yG);
      } else if (gh && st) {
        g.fillStyle = C.ink3; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "right";
        g.fillText(L("ends where it did before your change", "和改动前在同一处结束"), padL + W - 4, yG);
      }
      if (v.down) {
        const left = fmtT(Math.max(0, S.downEnd - S.t)), phase = S.t < S.saveEnd ? L("saving a checkpoint", "正在存 checkpoint") : S.t < S.saveEnd + RELAUNCH ? L("relaunching", "正在重新启动") : L("loading the checkpoint", "正在读 checkpoint");
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, (top + yC) / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K2.clip(g, L(`Restarting with the new setting · ${phase} · ${left} left`, `换上新设置重启 · ${phase} · 还剩 ${left}`), w - 20), w / 2, (top + yC) / 2 + 5);
      }
    }
  },
  how: [
    [L("A step starts on every GPU", "每张卡同时开始一步"), L("Each GPU holds the whole model and trains on its own 16,384 tokens. Forward and backward take a little longer or shorter on each GPU every step, and a slow GPU stays slow until it's fixed.",
      "每张卡都有完整的模型，各自训练自己的 16,384 个 token。每一步里，各卡的前向和反向时间都略有长短；慢卡在修好之前一直慢。")],
    [L("Backward fills buckets", "反向一桶桶地产出梯度"), L("Backward walks the layers from the top, and every 25 MB of finished gradients makes a bucket. A bucket's all-reduce can start only once every GPU has finished that bucket, so the slowest GPU decides when.",
      "反向从最上面一层往回算，每算好 25 MB 梯度就凑成一个桶。一个桶要等所有卡都算好，它的 all-reduce 才能开始，所以开始的时刻由最慢的那张卡决定。")],
    [L("The all-reduce runs one bucket at a time", "all-reduce 一次传一个桶"), L("A ring all-reduce sends about twice the bucket over every GPU's network link, and the buckets go one after another. If a bucket takes longer to send than backward takes to make the next one, the queue grows and the last bucket goes out long after backward is done.",
      "环形 all-reduce 让每张卡的网络链路传大约两倍桶大小的数据，桶一个接一个地传。传一个桶比反向算出下一个桶还慢，队伍就越排越长，最后一个桶要在反向做完很久以后才发得出去。")],
    [L("The step ends at the join", "两条链汇合，这一步才结束"), L("The update runs once the last bucket is reduced, and then the next step starts. Walk back from that end and you find the critical path, either backward on the slowest GPU or the chain of all-reduces. The close-up draws it as a black line.",
      "最后一个桶 reduce 完，才跑参数更新，然后开始下一步。从这一步的终点往回追，就能找到关键路径：要么是最慢那张卡上的反向，要么是一串 all-reduce。放大图里用黑线把它画出来。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the step time. The grey dashed line is how long the step would take if the all-reduce cost nothing, and the orange dashed line how long it would take if backward cost nothing. Blue rides on whichever is longer, and that one is the critical path. A restart leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是整步用时。灰色虚线是假如 all-reduce 不花时间，这一步要多久；橙色虚线是假如反向不花时间要多久。蓝线贴着较长的那条走，那条就是关键路径。重启时曲线会断开一段。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. A 1.3B-parameter dense transformer trains with plain data parallelism on H100 SXM GPUs, whose 989 TFLOPS of dense BF16 compute and 3.35 TB/s of memory bandwidth come from NVIDIA's datasheet. Each GPU trains on 16,384 tokens a step at 45% of peak compute, backward costs twice forward, and the update moves 28 bytes per parameter at 80% of memory bandwidth. Gradients are all-reduced in BF16, 2 bytes per parameter, in buckets of 25 MB, which is PyTorch DDP's default bucket size. A ring all-reduce sends 2 × (N − 1) ÷ N of the bytes over each GPU's link, as NCCL documents it, and each GPU is taken to have its own network card, as in a DGX H100, running at 80% of its line rate, 100 Gb/s for Ethernet and 200 or 400 Gb/s for InfiniBand HDR and NDR. Each bucket also pays 60 µs plus 1 µs per hop of the ring to launch and synchronize. Compute varies by about 2% per GPU per step, a stall hits a GPU in one step out of 200 and lasts 30 to 150 ms, and a throttled GPU runs 25% slower. A restart saves and loads a 21 GB checkpoint at 5 GB/s and takes 10 s to relaunch. Real jobs differ, since NCCL picks rings or trees and uses NVLink inside a node, the all-reduce kernels take a few SMs away from backward while they overlap, and frameworks like FSDP also gather weights and reduce-scatter gradients.",
    "这是一个近似模型，在浏览器里实时运行。一个 1.3B 参数的稠密 Transformer 在 H100 SXM 上做纯数据并行训练，989 TFLOPS 的 BF16 稠密算力和 3.35 TB/s 的显存带宽取自 NVIDIA 数据手册。每张卡每步训练 16,384 个 token，按峰值算力的 45% 计算，反向的计算量是前向的两倍，参数更新按显存带宽的 80% 读写每个参数 28 字节。梯度按 BF16 做 all-reduce，每个参数 2 字节，每桶 25 MB，这是 PyTorch DDP 默认的桶大小。环形 all-reduce 让每张卡的链路传 2 × (N − 1) ÷ N 倍的数据，出自 NCCL 文档；假设每张卡有自己的网卡（和 DGX H100 一样），跑到线速的 80%：以太网 100 Gb/s，InfiniBand HDR 和 NDR 分别是 200 和 400 Gb/s。每个桶另有 60 µs 加上环上每一跳 1 µs 的启动和同步开销。每张卡每步的计算时间浮动约 2%；卡顿平均每 200 步落到一张卡上一次，持续 30 到 150 ms；降频的卡慢 25%。重启时按每秒 5 GB 存下并读回 21 GB 的 checkpoint，重新启动另需 10 秒。真实任务各有不同：NCCL 会在环和树之间选，节点内走 NVLink；all-reduce 和反向重叠时会占掉几个 SM，让反向变慢；FSDP 这类框架还要收集权重、对梯度做 reduce-scatter。")
};

/* Fusion or graph replay: a job runs the same pointwise chain in every layer, step after step, live.
   Built by scripts/lab.py into episodes/fusion-vs-replay/interactive.html; checked headless by scripts/lab_check.py.
   GPUs: NVIDIA datasheets (memory bandwidth). The host's cost per launch, the GPU's fixed cost per kernel, the sync and
   the restart, compile and capture times are stated assumptions. CUDA graphs and torch.compile are PyTorch's and NVIDIA's own. */
const GPUS = [
  { id: "l4", name: "L4 · 24 GB", bw: 300e9 },
  { id: "l40s", name: "L40S · 48 GB", bw: 864e9 },
  { id: "h100", name: "H100 SXM · 80 GB", bw: 3.35e12 }];
const LAYERS = 24, OPS = 3, FIX = 2e-6, EFF = 0.8, SYNC = 10e-6, RESTART = 5, COMPILE = 10, STALL = 300e-6, PSTALL = 1 / 2000, WIN = 1, KI = 1024, MI = 2 ** 20;
const MODES = {
  eager: { fused: false, graph: false, name: L("Eager, one launch per kernel", "eager，每个 kernel 下发一次"), hint: L("72 small kernels a step, each launched by the host.", "每步 72 个小 kernel，每个都由主机下发。") },
  fused: { fused: true, graph: false, name: L("Fused with torch.compile", "用 torch.compile 融合"), hint: L("One kernel per layer reads the input once and writes the output once.", "每层一个 kernel，输入读一次，输出写一次。") },
  graph: { fused: false, graph: true, name: L("Replayed as a CUDA graph", "捕获成 CUDA graph 重放"), hint: L("The same 72 kernels, launched by the host once a step.", "还是那 72 个 kernel，主机每步只下发一次。") },
  both: { fused: true, graph: true, name: L("Fused, inside a CUDA graph", "融合后再放进 CUDA graph"), hint: L("24 fused kernels, launched once a step.", "24 个融合后的 kernel，每步下发一次。") }};
const gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[2];
const mode = p => MODES[p.mode] || MODES.eager;
const fmtK = n => n >= MI ? n / MI + "M" : n >= KI ? n / KI + "K" : String(n);
const fmtBW = b => b >= 1e12 ? (b / 1e12).toFixed(2) + " TB/s" : Math.round(b / 1e9) + " GB/s";
const fmtU = s => s < 1e-5 ? (s * 1e6).toFixed(1) + " µs" : s >= 1e-3 && s < 0.1 ? (s * 1e3).toFixed(s < 0.01 ? 2 : 1) + " ms" : fmtT(s);   // a kernel’s microseconds keep one decimal
const pc = x => Math.round(x * 100) + "%";

/* the back-of-envelope for one step: the host launches, the GPU runs each kernel once it's launched and the one before it is done */
function est(p) {
  const g = gpu(p), m = mode(p), N = p.n, kernels = LAYERS * (m.fused ? 1 : OPS), launches = m.graph ? 1 : kernels, c = p.host * 1e-6;
  const bytesK = 2 * N * p.dtype, move = bytesK / (g.bw * EFF), kt = FIX + move, busy = kernels * kt, host = launches * c;
  const finish = m.graph ? c + busy : c + (kernels - 1) * Math.max(c, kt) + kt, step = finish + SYNC;
  return { g, m, N, kernels, launches, c, bytesK, bytes: kernels * bytesK, move, kt, busy, host, step, idle: 1 - busy / step, mem: move / kt, passes: kernels * 2, blocks: Math.max(1, Math.ceil(N / 1024)) };
}
const same = (p, o) => est(Object.assign({}, p, o));

function makeSim(p0) {
  const R = makeRng(p0.seed), Z = () => ({ steps: 0, time: 0, busy: 0, move: 0, bytes: 0, launches: 0 });
  const S = { t: 0, goal: 0, p: p0, e: est(p0), downUntil: 0, phases: [], cum: Z(), hist: [Object.assign({ t: 0 }, Z())], trace: null, traceAt: -1e9, capture: 0, ticks: [], prev: null, last: null };
  const launchCost = c => c * (0.8 + 0.4 * R()) + (R() < PSTALL ? STALL : 0);   // the host's own noise: Python, the dispatcher, now and then a pause
  /* one step: the host launches, the GPU runs, the host waits for the GPU at the end and copies back a small result.
     The step the close-up draws is played launch by launch. Other steps are taken k at a time, about 5 ms of them, and their
     launches add up at once: the host's total varies like a sum of independent launches, each pause lands on a random launch,
     and the GPU finishes either right after the last launch (when launches are slower than kernels) or after its kernels
     back to back (when they're faster). */
  function poisson(l) { let k = 0, q = Math.exp(-l), s = q; const u = R(); while (u > s && k < 50) { k++; q *= l / k; s += q; } return k; }
  function step() {
    const e = S.e, m = e.m, n = e.launches, c = e.c, rec = S.t - S.traceAt >= 0.5, k = rec ? 1 : clamp(Math.floor(5e-3 / e.step), 1, 128);
    const kt = e.kt * (1 + 0.04 * (R() - .5) / Math.sqrt(k)), fx = FIX / e.kt * kt;
    let h = 0, gf = 0, L1 = null, K1 = null;
    if (rec) {
      L1 = []; K1 = [];
      if (m.graph) { h = launchCost(c); gf = h + e.kernels * kt; L1.push([0, h]); for (let j = 0; j < e.kernels; j++) K1.push([h + j * kt, h + j * kt + fx, h + (j + 1) * kt]); }
      else for (let j = 0; j < e.kernels; j++) { const h0 = h; h += launchCost(c); const st = Math.max(gf, h); gf = st + kt; L1.push([h0, h]); K1.push([st, st + fx, gf]); }
    } else {
      const first = k * c + 0.231 * c * Math.sqrt(k) * (R() + R() + R() - 1.5), hn = first + k * (n - 1) * c + 0.231 * c * Math.sqrt(k * (n - 1)) * (R() + R() + R() - 1.5);
      const gpuRun = first + k * e.kernels * kt, hostBound = m.graph ? false : hn + k * kt >= gpuRun;
      h = m.graph ? first : hn; gf = m.graph ? gpuRun : Math.max(hn + k * kt, gpuRun);
      for (let q = poisson(k * n * PSTALL); q > 0; q--) {   // a pause is hidden only by the lead the host has built up within its step
        const at = Math.floor(R() * n); h += STALL; gf += m.graph || hostBound ? STALL : Math.max(0, STALL - at * (kt - c));
      }
    }
    const cap = S.capture; S.capture = 0;
    const dur = cap + Math.max(h, gf) + k * SYNC;
    if (cap) { S.ticks.push(S.t); if (S.ticks.length > 200) S.ticks.shift(); }
    S.t += dur;
    const cm = S.cum; cm.steps += k; cm.time += dur; cm.busy += k * e.kernels * kt; cm.move += k * e.kernels * (kt - fx); cm.bytes += k * e.bytes; cm.launches += k * n;
    if (rec) { S.trace = { L: L1, K: K1, h, gf, dur: Math.max(h, gf) + SYNC, cap, kernels: e.kernels, graph: m.graph }; S.traceAt = S.t; }
  }
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 20000) {
        if (S.t < S.downUntil) { S.t = Math.min(target, S.downUntil); continue; }
        step();
      }
      S.hist.push(Object.assign({ t: S.t }, S.cum));
      while (S.hist.length > 2 && S.hist[1].t <= S.t - WIN) S.hist.shift();
    },
    set(p, id) {
      const v = this.view(); if (!v.down && v.steps) S.prev = v.step;
      const old = S.p; S.p = p; S.e = est(p);
      if (id === "mode" || id === "dtype" || id === "gpu") {   // new code or a new machine: relaunch, compile the fused kernels, capture the graph
        const m = mode(p);
        S.phases = [[S.t + RESTART, "restart"]];
        if (m.fused) S.phases.push([S.t + RESTART + COMPILE, "compile"]);
        S.downUntil = S.phases[S.phases.length - 1][0]; S.traceAt = -1e9; S.capture = 0;   // the relaunch captures its graph as part of warming up
      } else if (id === "n" && mode(p).graph && p.n !== old.n) {   // a new shape needs a new graph: a warm-up step, then the capture
        S.capture = same(p, { mode: mode(p).fused ? "fused" : "eager" }).step + 1e-3; S.traceAt = -1e9;
      } else S.traceAt = -1e9;
    },
    view() {
      const h = S.hist[0], c = S.cum, dt = S.t - h.t, ds = c.steps - h.steps, down = S.t < S.downUntil;
      const step = ds ? (c.time - h.time) / ds : null, busy = ds ? (c.busy - h.busy) / ds : null;
      const ph = down ? (S.phases.find(x => x[0] > S.t) || [S.downUntil, "restart"]) : null;
      return { S, e: S.e, down, phase: ph ? ph[1] : null, left: Math.max(0, S.downUntil - S.t), steps: ds, rate: dt > 0.05 ? ds / dt : 0, step, busy,
        idle: ds ? Math.max(0, 1 - (c.busy - h.busy) / (c.time - h.time)) : null, mem: ds ? (c.move - h.move) / Math.max(1e-12, c.busy - h.busy) : null,
        bw: dt > 0.05 ? (c.bytes - h.bytes) / dt : 0, bytes: ds ? (c.bytes - h.bytes) / ds : null };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("When a chain of small operations is slow, should you fuse it or replay it as a CUDA graph? A job runs the same three pointwise kernels, a scale, a shift and a ReLU, in each of 24 layers, step after step, and the close-up shows one step's trace on the host and on the GPU. You decide how the chain runs and how big its tensors are, and every change you make is marked on the curve at the bottom.",
    "一串小运算跑得慢，该融合，还是捕获成 CUDA graph 重放？一个任务在 24 层里各跑同样三个逐元素 kernel：乘、加、ReLU，一步接一步。放大图画出一步在主机和 GPU 上的 trace。由你来定这串运算怎么跑、张量多大。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how the chain runs or the tensor size on the left and watch the trace and the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改运行方式和张量大小，看 trace 和曲线怎么变。"),
  flowTitle: L("THE WHOLE JOB · A POINTWISE CHAIN IN 24 LAYERS, STEP AFTER STEP", "整个任务 · 24 层里的逐元素运算，一步接一步"),
  enter: "format",
  speed: 4,
  settle: 3,
  controls: [
    { id: "mode", type: "select", label: L("How the chain runs", "这串运算怎么跑"), short: L("how the chain runs", "运行方式"), value: "eager", options: Object.keys(MODES).map(k => [k, MODES[k].name]),
      hint: p => mode(p).hint + L(" A change relaunches the job.", " 改了要重启任务。") },
    { id: "n", type: "range", label: L("Elements per tensor", "每个张量的元素数"), short: L("the tensor size", "张量大小"), value: MI, steps: [16 * KI, 64 * KI, 256 * KI, MI, 4 * MI, 16 * MI], fmt: fmtK, heavy: 16 * KI,
      hint: p => { const e = est(p); return L(`Each kernel reads and writes ${fmtB(e.bytesK)}.${mode(p).graph ? " A new size needs a new graph, captured on the next step." : ""}`, `每个 kernel 读写共 ${fmtB(e.bytesK)}。${mode(p).graph ? "换了大小要重新捕获一张图，在下一步完成。" : ""}`); } },
    { id: "host", type: "range", label: L("Host time per launch", "主机每次下发的耗时"), short: L("the host time per launch", "每次下发耗时"), value: 10, steps: [2, 5, 10, 20, 40], fmt: v => v + " µs", heavy: 2,
      hint: () => L("Python, PyTorch's dispatcher and the launch call itself. It varies by a fifth either way, with a rare pause.", "包括 Python、PyTorch 的分发器和下发调用本身。上下浮动五分之一，偶尔还会停顿一下。") },
    { id: "dtype", type: "seg", label: L("Number format", "数值格式"), short: L("the number format", "数值格式"), value: 4, options: [[4, "FP32 · 4 B"], [2, "BF16 · 2 B"]],
      hint: () => L("Fewer bytes per element means less traffic per kernel. A change relaunches the job.", "每个元素字节越少，每个 kernel 的流量越小。改了要重启任务。") },
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "h100", options: GPUS.map(g => [g.id, g.name]),
      hint: p => L(`${fmtBW(gpu(p).bw)}. Changing the GPU relaunches the job.`, `带宽 ${fmtBW(gpu(p).bw)}。换 GPU 要重启任务。`) }],
  questions: [
    { k: L("LAUNCH GAPS", "下发空档"), q: L("Why does the GPU sit idle when the tensors are small?", "张量小的时候，GPU 为什么老是闲着？"),
      set: { mode: "eager", n: 64 * KI, host: 10, dtype: 4, gpu: "h100" }, speed: 4,
      try: L("Each kernel here moves only 512 KiB, so it finishes long before the host has launched the next one. Look at the gaps in the GPU lane of the close-up. Switch to fused kernels and wait for the compile, then switch to CUDA graph replay, and compare the time per step and how much of it the GPU sits idle.",
        "这里每个 kernel 只搬 512 KiB，主机还没下发下一个，它早就跑完了。看放大图 GPU 那一行里的空档。先换成融合，等编译完，再换成 CUDA graph 重放，对比每步的时间，以及 GPU 闲着的比例。"),
      ans: p => { const a = same(p, { mode: "eager" }), b = same(p, { mode: "fused" }), c = same(p, { mode: "graph" }), d = same(p, { mode: "both" });
        return L(`Each kernel needs about ${fmtU(a.kt)} on the GPU, but the host spends ${p.host} µs launching each one, so the GPU waits for every launch. Eager, a step takes ${fmtU(a.step)}, and the GPU sits idle for ${pc(a.idle)} of it. Fusion cuts the 72 kernels to 24, so the step falls to ${fmtU(b.step)}, but each of those 24 still waits for its own launch, and the GPU is idle ${pc(b.idle)} of the time. Graph replay keeps all 72 kernels and launches them once, so the step takes ${fmtU(c.step)} and the idle share falls to ${pc(c.idle)}. Now the GPU is busy, though mostly with each kernel's fixed cost, so fusing inside the graph would take it to ${fmtU(d.step)}. When the trace shows the GPU waiting between kernels, fix the launches first.`,
          `每个 kernel 在 GPU 上只要约 ${fmtU(a.kt)}，主机却要花 ${p.host} µs 下发一个，所以 GPU 每次都在等下发。eager 时一步 ${fmtU(a.step)}，GPU 闲着的时间占 ${pc(a.idle)}。融合把 72 个 kernel 减到 24 个，一步降到 ${fmtU(b.step)}，可这 24 个 kernel 仍要各等各的下发，GPU 还是闲着 ${pc(b.idle)}。图重放保留全部 72 个 kernel，只下发一次，一步 ${fmtU(c.step)}，空闲降到 ${pc(c.idle)}。这时 GPU 是忙了，但忙的多是每个 kernel 的固定开销，所以在图里再做融合，能降到 ${fmtU(d.step)}。trace 里 GPU 在 kernel 之间干等时，先解决下发。`); },
      checks: [{ run: 15, expect: v => v.idle > 0.6 && LAB.verdict(v, v.S.p).hot === "launch", says: "eager with 64K elements: the GPU idles most of each step, waiting on launches",
        then: { set: { mode: "fused" }, run: 40, expect: v => v.step < 0.45 * v.S.prev && v.idle > 0.6, says: "fused: the step is about three times shorter, but the GPU still idles most of it",
          then: { set: { mode: "graph" }, run: 30, expect: v => v.step < 0.85 * v.S.prev && v.idle < 0.2, says: "graph replay: shorter than fused, and the GPU is busy" } } }] },
    { k: L("ARRAY TRAFFIC", "数组读写"), q: L("Will graph replay speed up a chain of large tensors?", "张量很大时，图重放能让这串运算变快吗？"),
      set: { mode: "eager", n: 16 * MI, host: 10, dtype: 4, gpu: "h100" }, speed: 4,
      try: L("Each kernel here reads and writes 128 MiB, so the host stays far ahead and the GPU never waits. Switch to CUDA graph replay and watch the time per step. Then switch to fused kernels, and watch the time and the traffic on the right axis.",
        "这里每个 kernel 读写 128 MiB，主机远远跑在前面，GPU 从不等待。换成 CUDA graph 重放，看每步的时间。再换成融合，看时间和右轴上的流量。"),
      ans: p => { const a = same(p, { mode: "eager" }), c = same(p, { mode: "graph" }), b = same(p, { mode: "fused" });
        return L(`Each kernel moves ${fmtB(a.bytesK)}, which takes about ${fmtU(a.move)} at 80% of this GPU's bandwidth, much longer than the ${p.host} µs the host needs to launch the next one. So the launches are hidden, and the GPU is busy for all but ${pc(a.idle)} of a ${fmtU(a.step)} step. Graph replay removes launches nobody was waiting for, so the step stays at ${fmtU(c.step)}. Fusion keeps each layer's two intermediate arrays in registers, so a layer reads and writes 2 arrays where it used to move 6, and the traffic per step falls from ${fmtB(a.bytes)} to ${fmtB(b.bytes)}. The step falls to ${fmtU(b.step)}. When the GPU is busy moving intermediate arrays, fuse the chain, because no change to the launches will help.`,
          `每个 kernel 搬 ${fmtB(a.bytesK)}，按这张卡带宽的 80% 算约 ${fmtU(a.move)}，远比主机下发下一个的 ${p.host} µs 长。所以下发都被盖住了，${fmtU(a.step)} 的一步里 GPU 只闲 ${pc(a.idle)}。图重放省掉的是没人在等的下发，一步还是 ${fmtU(c.step)}。融合把每层的两个中间数组留在寄存器里，每层只读写 2 个数组，不再是 6 个，每步流量从 ${fmtB(a.bytes)} 降到 ${fmtB(b.bytes)}，一步降到 ${fmtU(b.step)}。GPU 忙着搬中间数组时，就把这串运算融合起来，改下发方式帮不上忙。`); },
      checks: [{ run: 15, expect: v => v.idle < 0.05 && v.mem > 0.9 && LAB.verdict(v, v.S.p).hot === "memory", says: "eager with 16M elements: the GPU never waits and spends its time moving arrays",
        then: { set: { mode: "graph" }, run: 30, expect: v => Math.abs(v.step / v.S.prev - 1) < 0.03, says: "graph replay: the step time doesn't change",
          then: { set: { mode: "fused" }, run: 40, expect: (v, p) => v.step < 0.4 * v.S.prev && Math.abs(v.bytes / same(p, { mode: "eager" }).bytes - 1 / 3) < 0.01, says: "fused: a third of the traffic and about a third of the step time" } } }] },
    { k: L("BOTH AT ONCE", "两样都有"), q: L("What if the trace shows both gaps and traffic?", "如果 trace 里既有空档又有读写，怎么办？"),
      set: { mode: "eager", n: MI, host: 10, dtype: 4, gpu: "h100" }, speed: 4,
      try: L("At 1M elements the GPU waits on launches for about half of each step. Switch to CUDA graph replay, then read the verdict and the close-up again before you switch to fused kernels inside a CUDA graph.",
        "1M 个元素时，GPU 每步大约一半时间在等下发。先换成 CUDA graph 重放，再看一遍结论和放大图，然后换成融合后放进 CUDA graph。"),
      ans: p => { const a = same(p, { mode: "eager" }), c = same(p, { mode: "graph" }), d = same(p, { mode: "both" });
        return L(`Eager, each kernel needs ${fmtU(a.kt)} on the GPU while the host needs ${p.host} µs to launch it, so the GPU sits idle for ${pc(a.idle)} of a ${fmtU(a.step)} step. Replay removes those gaps and the step falls to ${fmtU(c.step)}. But now the trace looks different, because ${pc(c.mem)} of every kernel's time goes to moving its arrays, so the intermediate arrays are what's left. Fusing inside the graph cuts the traffic to a third, and the step falls to ${fmtU(d.step)}, ${(a.step / d.step).toFixed(1)} times faster than eager. Fix the cost the trace shows, then take a new trace, since the next cost often hides behind the first.`,
          `eager 时，每个 kernel 在 GPU 上要 ${fmtU(a.kt)}，主机下发要 ${p.host} µs，所以 ${fmtU(a.step)} 的一步里 GPU 闲着 ${pc(a.idle)}。重放去掉了这些空档，一步降到 ${fmtU(c.step)}。可这时 trace 变了样：每个 kernel 有 ${pc(c.mem)} 的时间在搬数组，剩下的就是中间数组。在图里再做融合，流量降到三分之一，一步降到 ${fmtU(d.step)}，比 eager 快 ${(a.step / d.step).toFixed(1)} 倍。trace 显示什么开销就先解决什么，然后再抓一次 trace，下一个开销常常藏在前一个后面。`); },
      checks: [{ run: 15, expect: v => v.idle > 0.35 && v.idle < 0.65, says: "eager with 1M elements: the GPU idles about half of each step",
        then: { set: { mode: "graph" }, run: 30, expect: v => v.idle < 0.1 && v.step < 0.6 * v.S.prev && LAB.verdict(v, v.S.p).hot === "memory", says: "graph replay: the gaps are gone and the arrays are what's left",
          then: { set: { mode: "both" }, run: 40, expect: v => v.step < 0.45 * v.S.prev && LAB.verdict(v, v.S.p).cls === "good", says: "fused inside a graph: the step falls to well under half again" } } }] }],

  probe: (v, p) => ({ step: v.step == null ? "-" : fmtU(v.step), before: v.S.prev == null ? "-" : fmtU(v.S.prev), idle: v.idle == null ? "-" : pc(v.idle), mem: v.mem == null ? "-" : pc(v.mem), traffic: v.bytes == null ? "-" : fmtB(v.bytes), head: LAB.verdict(v, p).head }),   // what lab_check prints
  flow(v, p) {
    const e = v.e, dt = p.dtype === 2 ? "BF16 · 2 B" : "FP32 · 4 B";
    return {
      format: { text: L(`${dt}\n${fmtK(p.n)} elements`, `${dt}\n${fmtK(p.n)} 个元素`) },
      launch: { text: v.down ? (v.phase === "compile" ? L(`compiling\n${fmtT(v.left)} left`, `编译中\n还剩 ${fmtT(v.left)}`) : L(`restarting\n${fmtT(v.left)} left`, `重启中\n还剩 ${fmtT(v.left)}`))
        : L(`${e.launches} launch${e.launches > 1 ? "es" : ""}\n${fmtU(e.launches * e.c)} host`, `下发 ${e.launches} 次\n主机 ${fmtU(e.launches * e.c)}`) },
      memory: { gauge: v.bw / e.g.bw, gaugeLabel: fmtBW(v.bw) },
      tiles: { text: L(`${e.kernels} kernels\nof ${fmtN(e.blocks)} blocks`, `${e.kernels} 个 kernel\n各 ${fmtN(e.blocks)} 个 block`) },
      combine: { text: L("pointwise,\nno partials", "逐元素运算\n无需合并") },
      output: { text: v.step == null ? "—" : L(`${fmtU(v.step)}/step\n${fmtN(v.rate)} steps/s`, `每步 ${fmtU(v.step)}\n每秒 ${fmtN(v.rate)} 步`) }
    };
  },
  verdict(v, p) {
    const e = v.e;
    if (v.down) return v.phase === "compile" ? { head: L("Compiling the fused kernels", "正在编译融合 kernel"), text: L(`torch.compile generates and compiles one kernel per layer, so no steps run for another ${fmtT(v.left)}.`, `torch.compile 为每层生成并编译一个 kernel，还有 ${fmtT(v.left)} 一步也不跑。`), cls: "warn", hot: "launch" }
      : { head: L("Restarting the job", "任务重启中"), text: L(`The job relaunches with the new setting, so no steps run for ${fmtT(v.left)}.`, `任务用新设置重新启动，还有 ${fmtT(v.left)} 一步也不跑。`), cls: "warn", hot: "launch" };
    if (!v.steps) return { head: L("Starting", "正在启动"), text: L("The first steps are on their way.", "第一批 step 正在路上。"), cls: "warn" };
    if (v.idle > 0.35) return { head: L("The GPU waits on launches", "GPU 在等下发"), text: L(`Each kernel needs ${fmtU(e.kt)} but the host takes about ${p.host} µs to launch it, so the GPU is idle ${pc(v.idle)} of the step.`, `每个 kernel 只要 ${fmtU(e.kt)}，主机下发却要约 ${p.host} µs，所以一步里 GPU 有 ${pc(v.idle)} 的时间闲着。`), cls: "warn", hot: "launch" };
    if (v.mem >= 0.5 && !e.m.fused) return { head: L("Intermediate arrays take the time", "时间花在中间数组上"), text: L(`The GPU spends ${pc(v.mem)} of each kernel moving arrays, and two of every three it writes are read straight back.`, `GPU 在每个 kernel 里有 ${pc(v.mem)} 的时间在搬数组，写出的数组每三个里有两个马上又被读回来。`), cls: "warn", hot: "memory" };
    if (v.mem >= 0.5) return { head: L("Each array moves once", "每个数组只搬一次"), text: L(`The GPU is busy, and the fused kernels read each input once and write each output once, which is as little traffic as this chain needs.`, `GPU 一直在忙，融合后的 kernel 输入只读一次、输出只写一次，这串运算的流量已经降到最低。`), cls: "good" };
    return { head: L("Too little work per kernel", "每个 kernel 的活太少"), text: L(`Each kernel moves its arrays in ${fmtU(e.move)} but has a fixed cost of about ${fmtU(FIX)}, so ${e.m.fused ? "only larger tensors would help" : "fewer, fused kernels would help"}.`, `每个 kernel 搬数组只要 ${fmtU(e.move)}，固定开销却有约 ${fmtU(FIX)}，${e.m.fused ? "只有更大的张量才有帮助" : "融合成更少的 kernel 会有帮助"}。`), cls: "warn", hot: "tiles" };
  },
  metrics(v, p) {
    const e = v.e, NA = "—";
    return [
      [L("Time per step", "每步时间"), v.step == null ? NA : fmtU(v.step), v.S.prev != null ? L(`${fmtU(v.S.prev)} before your change`, `改动前 ${fmtU(v.S.prev)}`) : L(`about ${fmtU(e.step)} expected`, `估计约 ${fmtU(e.step)}`)],
      [L("GPU idle", "GPU 空闲"), v.idle == null ? NA : pc(v.idle), L(`${e.launches} launch${e.launches > 1 ? "es" : ""} × ${p.host} µs on the host`, `主机下发 ${e.launches} 次 × ${p.host} µs`)],
      [L("Array traffic per step", "每步数组流量"), fmtB(e.bytes), L(`${e.passes} array passes · ${fmtBW(v.bw)}`, `数组读写 ${e.passes} 遍 · ${fmtBW(v.bw)}`)],
      [L("GPU work per step", "每步 GPU 工作量"), v.busy == null ? NA : fmtU(v.busy), L(`${e.kernels} kernels × ${fmtU(e.kt)}`, `${e.kernels} 个 kernel × ${fmtU(e.kt)}`)]];
  },
  formula(p, v) {
    const e = est(p), m = e.m, c = p.host;
    const ln = m.graph ? L(`host: 1 graph launch × ${c} µs`, `主机：下发 1 次图 × ${c} µs`) : L(`host: ${e.kernels} launches × ${c} µs = ${fmtU(e.host)}`, `主机：下发 ${e.kernels} 次 × ${c} µs = ${fmtU(e.host)}`);
    const fin = m.graph ? L(`step ≈ ${c} µs + ${fmtU(e.busy)} + 10 µs sync = ${fmtU(e.step)}`, `每步 ≈ ${c} µs + ${fmtU(e.busy)} + 10 µs 同步 = ${fmtU(e.step)}`)
      : e.kt >= e.c ? L(`kernels outlast launches, so step ≈ ${c} µs + ${fmtU(e.busy)} + 10 µs sync = ${fmtU(e.step)}`, `kernel 比下发慢，每步 ≈ ${c} µs + ${fmtU(e.busy)} + 10 µs 同步 = ${fmtU(e.step)}`)
      : L(`launches outlast kernels, so step ≈ ${fmtU(e.host)} + ${fmtU(e.kt)} + 10 µs sync = ${fmtU(e.step)}`, `下发比 kernel 慢，每步 ≈ ${fmtU(e.host)} + ${fmtU(e.kt)} + 10 µs 同步 = ${fmtU(e.step)}`);
    return L(`${LAYERS} layers × ${m.fused ? "1 fused kernel" : "3 kernels"} = ${e.kernels} kernels, each reading and writing ${fmtB(e.bytesK)}
GPU: ${e.kernels} × (2 µs + ${fmtB(e.bytesK)} ÷ 80% of ${fmtBW(e.g.bw)}) = ${e.kernels} × ${fmtU(e.kt)} = ${fmtU(e.busy)}
${ln}
${fin} → GPU idle ${pc(e.idle)}`,
      `${LAYERS} 层 × ${m.fused ? "1 个融合 kernel" : "3 个 kernel"} = ${e.kernels} 个 kernel，每个读写 ${fmtB(e.bytesK)}
GPU：${e.kernels} ×（2 µs + ${fmtB(e.bytesK)} ÷ ${fmtBW(e.g.bw)} 的 80%）= ${e.kernels} × ${fmtU(e.kt)} = ${fmtU(e.busy)}
${ln}
${fin} → GPU 空闲 ${pc(e.idle)}`);
  },
  chart: {
    title: L("TIME PER STEP AND GPU WORK PER STEP (µs), AND ARRAY TRAFFIC PER STEP (MiB)", "每步时间与每步 GPU 工作量（µs），以及每步数组流量（MiB）"), every: 0.5, span: 90,
    series: [
      { key: "step", label: L("time per step, µs", "每步时间，µs"), color: "blue" },
      { key: "busy", label: L("GPU work per step, µs", "每步 GPU 工作量，µs"), color: "ink-3", dash: true },
      { key: "mib", label: L("array traffic per step, MiB", "每步数组流量，MiB"), color: "orange", axis: "right" }],
    sample: v => ({ step: v.step == null ? undefined : v.step * 1e6, busy: v.busy == null ? undefined : v.busy * 1e6, mib: v.bytes == null ? undefined : v.bytes / MI }),
    ticks: v => v.S.ticks.map(t => [t, "orange"]), tickColor: "orange", tickLabel: L("a graph is captured for a new size", "为新大小捕获一张图")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO ONE STEP · THE TRACE ON THE HOST AND ON THE GPU", "放大一步 · 主机和 GPU 上的 trace"),
    note: (p, v) => { const tr = v.S.trace; return tr ? L(`one step · ${fmtU(tr.dur)}`, `一步 · ${fmtU(tr.dur)}`) : ""; },
    legend: [["orange", L("the host launching a kernel or a graph", "主机下发 kernel 或图")], ["line-2", L("the host waiting for the GPU", "主机等 GPU")], ["blue", L("a kernel moving its arrays", "kernel 在搬数组")],
      ["blue-soft", L("a kernel's fixed cost", "kernel 的固定开销")], ["red-soft", L("the GPU idle, waiting for a launch", "GPU 空闲，等下发")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, tr = S.trace, small = w < 500, fs = small ? 9.5 : 10.5, lab = small ? 30 : 40, W = w - lab;
      const hy = 16, hh = 26, gy = 62, gh = small ? 40 : 48, ty = gy + gh + 22, ay = ty + 18;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2; g.textAlign = "left";
      g.fillText(L("host", "主机"), 0, hy + hh / 2 + 4); g.fillText("GPU", 0, gy + gh / 2 + 4);
      if (tr) {
        const D = tr.dur, X = t => lab + W * clamp(t / D, 0, 1);
        g.fillStyle = C.line2; g.fillRect(X(tr.h), hy, Math.max(0, X(D) - X(tr.h)), hh);   // the host waits for the GPU, then syncs
        g.fillStyle = C.redSoft; g.fillRect(lab, gy, W, gh);                                   // idle unless a kernel covers it
        for (const [a, b] of tr.L) { g.fillStyle = C.orange; g.fillRect(X(a), hy, Math.max(1, X(b) - X(a) - (tr.L.length > 40 ? 0 : .6)), hh); }
        for (const [a, f, b] of tr.K) {
          g.fillStyle = C.blueSoft; g.fillRect(X(a), gy, Math.max(.8, X(f) - X(a)), gh);
          g.fillStyle = C.blue; g.fillRect(X(f), gy, Math.max(0, X(b) - X(f)), gh);
        }
        g.fillStyle = C.paper; g.fillRect(X(tr.gf), gy, Math.max(0, X(D) - X(tr.gf)), gh);   // after the last kernel: the copy back and the sync
        if (tr.K.length <= 72 && W / tr.K.length > 5) { g.fillStyle = C.paper; for (const [a] of tr.K) g.fillRect(X(a), gy, .8, gh); }   // kernel edges
        g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(lab + .5, hy + .5, W - 1, hh - 1); g.strokeRect(lab + .5, gy + .5, W - 1, gh - 1);
        let busy = 0, mv = 0; for (const [a, f, b] of tr.K) { busy += b - a; mv += b - f; }
        const idle = 1 - busy / D, txt = idle > 0.35 ? L(`The GPU is idle ${pc(idle)} of this step, waiting for the host to launch`, `这一步 GPU 有 ${pc(idle)} 的时间闲着，等主机下发`)
          : mv / busy >= 0.5 ? L(`The GPU is busy, and ${pc(mv / busy)} of its time goes to moving arrays`, `GPU 一直在忙，其中 ${pc(mv / busy)} 的时间在搬数组`)
          : L(`The GPU is busy, but mostly with each kernel's fixed cost`, `GPU 一直在忙，但忙的多是每个 kernel 的固定开销`);
        g.fillStyle = C.ink; g.font = `600 ${fs + 1}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillText(K.clip(g, txt, w - 4), 0, ty);
        g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3;
        g.fillText(K.clip(g, L(`${tr.L.length} launch${tr.L.length > 1 ? "es" : ""} · ${tr.kernels} kernels`, `下发 ${tr.L.length} 次 · ${tr.kernels} 个 kernel`), W * .6), lab, ay);
        g.textAlign = "right"; g.fillText(fmtU(D), w, ay);
      } else { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(L("waiting for the first step", "等第一步"), w / 2, gy + gh / 2); }
      if (v.down) {
        const t = v.phase === "compile" ? L(`Compiling the fused kernels · ${fmtT(v.left)} left`, `正在编译融合 kernel · 还剩 ${fmtT(v.left)}`) : L(`Restarting the job · ${fmtT(v.left)} left`, `任务重启中 · 还剩 ${fmtT(v.left)}`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A step starts on the host", "一步从主机开始"), L("Each step, Python walks through the 24 layers, and in each one it calls a scale, a shift and a ReLU on a tensor of the size you set. Eager, every call goes through PyTorch's dispatcher to a kernel launch, which costs the host the time you set.",
      "每一步，Python 依次走过 24 层，每层对你设定大小的张量调用一次乘、一次加和一次 ReLU。eager 时，每次调用都要经过 PyTorch 的分发器，变成一次 kernel 下发，花掉主机你设的那些时间。")],
    [L("The GPU runs what's been launched", "GPU 跑已下发的 kernel"), L("A kernel can start once it has been launched and the one before it is done. If the kernels are short and the launches slow, the GPU finishes each one and waits for the next, which shows as red gaps in the close-up.",
      "一个 kernel 要等它被下发、前一个也跑完，才能开始。kernel 短、下发慢时，GPU 跑完一个就得等下一个，放大图里就是红色的空档。")],
    [L("Each kernel moves arrays", "每个 kernel 都要搬数组"), L("Each of the three kernels reads one whole array and writes another, so a layer moves 6 arrays, and 4 of them are intermediates that the next kernel reads straight back. A kernel also has a fixed cost of about 2 µs however little it moves.",
      "三个 kernel 每个都读一整个数组、写另一个，所以每层搬 6 个数组，其中 4 个是中间结果，下一个 kernel 马上又读回去。不管搬得多少，每个 kernel 还有约 2 µs 的固定开销。")],
    [L("Fusion and replay change different costs", "融合和重放改的是不同的开销"), L("torch.compile fuses the three into one kernel per layer that reads the input once and writes the output once. A CUDA graph keeps all the kernels but lets the host launch the whole step at once. Each needs a restart, and the fused kernels take a while to compile.",
      "torch.compile 把三个融合成每层一个 kernel，输入只读一次，输出只写一次。CUDA graph 保留所有 kernel，但让主机一次下发整步。两种都要重启任务，融合 kernel 还要花一段时间编译。")],
    [L("The step ends with a sync", "一步以同步结束"), L("At the end of each step the host copies a small result back, so it waits for the GPU to finish. The next step starts from an empty queue, which means every step pays for its first launch.",
      "每步结束时主机要把一个小结果拷回来，所以得等 GPU 跑完。下一步从空队列开始，每一步都要为第一次下发付出时间。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the time per step, and the dashed line is the GPU's own work in that step, so the space between them is time the GPU spent waiting for launches. The orange line, on the right axis, is the array traffic per step. Each change you make is marked with a solid line, the moments the state changes with dashed ones, and each new graph capture with a small mark on the time axis.",
      "蓝线是每步的时间，虚线是这一步里 GPU 自己的工作量，两者之间的距离就是 GPU 在等下发的时间。橙线看右轴，是每步的数组流量。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出，每次重新捕获图在时间轴上有个小记号。")]],
  fine: L("This is an approximate model that runs live in your browser. Memory bandwidth comes from NVIDIA's datasheets, 300 GB/s for the L4, 864 GB/s for the L40S and 3.35 TB/s for the H100 SXM, and each kernel is assumed to move its arrays at 80% of it, on top of a fixed 2 µs per kernel for its launch latency and its first and last wave. The host's time per launch is the value you set, varying by a fifth either way, with a 300 µs pause once in about 2,000 launches. Steps are simulated a few milliseconds' worth at a time, adding up their launches from the spread of the sum rather than one by one, and the close-up traces one step launch by launch every half second. Each step ends with a 10 µs sync and copy back. Restarting the job takes 5 s, torch.compile takes another 10 s to compile the fused kernels, which are compiled for any tensor size, and a new size in a CUDA graph is captured in one warm-up step plus 1 ms. Real traces differ. Most steps also have large matrix multiplies, which hide the launches behind them, PyTorch's caching allocator and memory pools for graphs aren't modelled, and a graph's kernels can start slightly sooner one after another than launched ones.",
    "这是一个近似模型，在浏览器里实时运行。显存带宽取自 NVIDIA 数据手册，L4 为 300 GB/s，L40S 为 864 GB/s，H100 SXM 为 3.35 TB/s。假设每个 kernel 按其中 80% 的速度搬数组，另有每个 kernel 固定约 2 µs，用于下发延迟以及第一波和最后一波线程。主机每次下发的耗时就是你设的值，上下浮动五分之一，约每 2,000 次下发会停顿一次 300 µs。step 按几毫秒一组模拟，下发耗时按总和的分布一次算出，不逐个抽取；放大图每半秒逐次下发地追踪一个 step。每步结束时有 10 µs 的同步和回拷。重启任务要 5 秒，torch.compile 编译融合 kernel 另需 10 秒，编译出的 kernel 适用于任意张量大小；在 CUDA graph 里换一个新大小，要先跑一步预热再花 1 ms 捕获。真实的 trace 各有不同：多数 step 里还有大的矩阵乘法，能把后面的下发盖住；PyTorch 的缓存分配器和图的显存池没有建模；图里的 kernel 一个接一个启动，也比逐个下发的稍快一些。")
};

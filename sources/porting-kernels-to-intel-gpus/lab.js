/* A CUDA kernel ported to SYCL, checked and timed on an Intel GPU, live. Built by scripts/lab.py into
   episodes/porting-kernels-to-intel-gpus/interactive.html; checked headless by scripts/lab_check.py.
   The kernel is the episode's: C = A·B in half precision plus the sum of each row of C, 256 work-items per
   work-group, 3 stages of 32 KB tiles. Device facts: the Xe architecture table of Intel's oneAPI GPU Optimization
   Guide (2025.2). 2D block loads: Khronos's cl_intel_subgroup_2d_block_io (devices whose smallest sub-group is 16).
   The timings inside an Xe-core are a generic model in units of one full-tile multiply, not measurements. */
const GPUS = [
  { id: "max", name: "Data Center GPU Max · Xe-HPC", short: L("the Max series", "Max 系列"), ve: 8, tpe: 8, core: 128, wg: 128, sgs: "16, 32", block: true },
  { id: "arcA", name: "Arc A-series · Xe-HPG", short: L("the Arc A-series", "Arc A 系列"), ve: 16, tpe: 8, core: 128, wg: 64, sgs: "8, 16, 32", block: false }];
const TILES = {
  "3x32": { stages: 3, kb: 32, depth: 64 },
  "2x32": { stages: 2, kb: 32, depth: 64 },
  "3x16": { stages: 3, kb: 16, depth: 32 }};
const ITEMS = 256, SG = 16, KDIM = 4096, X0 = 0.1, OV = 0.1, EPI = 1.0;   // X0: XMX start-up per trip; OV: loop overhead per trip; EPI: write C and add row sums
const FMT = 0.3, LAUNCH = 0.1, RUN = 0.8, COMB = 0.12, CHK = 0.4, FAILED = 0.6, BUILD = 10, MOVE = 30, WIN = 6;
const ROWS = 16, NWG = 32, TOL = 1e-6;
const gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[0];
const f32 = Math.fround;
const pc = x => isFinite(x) ? Math.round(x * 100) + "%" : "—";

/* what the build looks like on this GPU: the launch check and how many work-groups share an Xe-core */
function kern(p) {
  const g = gpu(p), t = TILES[p.tiles] || TILES["3x32"], block = p.loads === "block";
  const slm = block ? 0 : t.stages * t.kb, thr = ITEMS / SG, slots = g.ve * g.tpe;
  const byT = Math.floor(slots / thr), byS = slm ? Math.floor(g.core / slm) : Infinity;
  const noBlock = block && !g.block, fits = slm <= g.wg;
  const n = noBlock || !fits ? 0 : Math.min(byT, byS);
  return { g, t, block, slm, thr, slots, byT, byS, n, fits, noBlock, runs: n > 0, X: t.depth / 64, L: 0.5 + t.kb / 32, trips: KDIM / t.depth, bug: p.reduce === "bfly" };
}
/* the back-of-envelope: copies that wait leave the XMX idle unless another work-group is ready */
function est(k) {
  if (!k.runs) return 0;
  const cap = k.X / (k.X + X0);
  return k.block ? cap : Math.min(cap, k.n * k.X / (k.L + k.X + X0 + OV));
}

/* one Xe-core, event by event: each work-group loops copy → XMX → loop overhead, and the XMX takes one at a time.
   With 2D block loads the next tile is prefetched while the current one multiplies. Returns the share of time the
   XMX does useful math, and a window of the schedule for the close-up. */
const TW = 14, T0 = 30, TEND = 330;
function micro(k, seed) {
  const out = { util: 0, rows: [], xmx: [] };
  if (!k.runs) return out;
  const R = makeRng(seed), j = () => 0.75 + 0.5 * R(), W = [], q = [];
  let t = 0, busy = false, useful = 0, guard = 0;
  const rec = (row, kind, a, b) => { if (b > T0 && a < T0 + TW && b > a) out.rows[row].push([Math.max(a, T0) - T0, Math.min(b, T0 + TW) - T0, kind]); };
  for (let i = 0; i < k.n; i++) { out.rows.push([]); W.push({ i, ph: "load", at: 0, until: k.L * j(), trip: 0, ready: 0 }); }
  const trip = w => {
    if (!k.block) { w.ph = "load"; w.until = t + k.L * j(); }
    else if (w.ready > t) { w.ph = "wait"; w.until = w.ready; }
    else { w.ph = "q"; w.until = Infinity; q.push(w); }
  };
  while (t < TEND && guard++ < 40000) {
    let w = null; for (const x of W) if (x.ph !== "q" && (!w || x.until < w.until)) w = x;
    if (!w) break;
    t = w.until; rec(w.i, w.ph, w.at, t);
    const was = w.ph; w.at = t;
    if (was === "load" || was === "wait") { w.ph = "q"; w.until = Infinity; q.push(w); }
    else if (was === "xmx") { busy = false; if (t > T0) useful += k.X; w.ph = "over"; w.until = t + OV; }
    else if (was === "over") { if (++w.trip >= k.trips) { w.ph = "epi"; w.until = t + EPI; } else trip(w); }
    else if (was === "epi") { w.trip = 0; w.ph = "load"; w.until = t + k.L * j(); }   // a new work-group takes the slot
    if (!busy && q.length) {
      const u = q.shift(); rec(u.i, "q", u.at, t);
      out.xmx.push([u.at = t, t + k.X + X0]); u.ph = "xmx"; u.until = t + k.X + X0; busy = true;
      if (k.block) u.ready = t + k.L * j();   // the next tile is on its way while this one multiplies
    }
  }
  out.xmx = out.xmx.filter(x => x[1] > T0 && x[0] < T0 + TW).map(x => [Math.max(x[0], T0) - T0, Math.min(x[1], T0 + TW) - T0]);
  out.util = useful / Math.max(1, t - T0);
  return out;
}
const microOf = p => micro(kern(p), 977);

/* the row sums, in float32: 32 work-groups each hold 32 lanes of partial sums for a row */
function tree(v, lo, n) { const a = v.slice(lo, lo + n); for (let o = n >> 1; o > 0; o >>= 1) for (let i = 0; i < o; i++) a[i] = f32(a[i] + a[i + o]); return a[0]; }
function atomics(R, parts) {   // atomic adds land in a random order
  for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), x = parts[i]; parts[i] = parts[j]; parts[j] = x; }
  let s = 0; for (const x of parts) s = f32(s + x); return s;
}
/* 64 rows of lane values, summed once into each order's partials: a case draws its rows from this pool and redoes
   the atomic adds, the part that changes from run to run, in a fresh random order */
const POOL = (() => {
  const R = makeRng(4242), out = [];
  for (let r = 0; r < 64; r++) {
    const cuda = [], port = [], bug = []; let ref = 0, mag = 0;
    for (let w = 0; w < NWG; w++) {
      const v = new Array(32);
      for (let i = 0; i < 32; i++) { const x = f32((R() + R() + R() + R() - 2) * 3 + 0.2); v[i] = x; ref += x; mag += Math.abs(x); }
      cuda.push(tree(v, 0, 32)); port.push(tree(v, 0, 16), tree(v, 16, 16));
      bug.push(f32(2 * tree(v, 0, 16)));   // the shuffle by 16 leaves the 16-lane sub-group: the lane gets its own value back, and only lane 0 adds
    }
    out.push({ cuda, port, bug, ref, mag });
  }
  return out;
})();
function rowSums(R, bug, rows) {
  let bits = 0, tol = 0, rerun = 0;
  for (let r = 0; r < rows; r++) {
    const row = POOL[Math.floor(R() * POOL.length)];
    const c1 = atomics(R, row.cuda.slice()), c2 = atomics(R, row.cuda.slice()), s = atomics(R, (bug ? row.bug : row.port).slice());
    if (s === c1) bits++; if (Math.abs(s - row.ref) <= TOL * row.mag) tol++; if (c1 === c2) rerun++;
  }
  return { bits, tol, rerun, rows };
}
const EST = rowSums(makeRng(2024), false, 400);   // for the answers: how often bits agree when nothing is wrong

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, cases: [], done: [], id: 0, mode: "run", downEnd: 0, downStart: 0, upAt: 0, build: 0, gpuFree: 0, prev: null, k: null, mic: null, rec: [] };
  function deploy(kind) {
    S.k = kern(S.p); S.mic = micro(S.k, 977);
    if (kind) { S.cases = []; S.mode = kind; S.downStart = S.t; S.downEnd = S.upAt = S.t + (kind === "move" ? MOVE : BUILD); S.build++; }
  }
  const start = t => S.cases.push({ id: S.id++, st: "fmt", until: t + FMT, b: S.build });
  /* a case moves fmt → ready → launch → mem → tiles → comb (on the GPU, one at a time) → chk → done */
  function finish(c) {
    const k = S.k, u = k.runs ? clamp(est1() * (1 + 0.025 * (R() + R() + R() - 1.5)), 0, 1) : 0;
    const rs = k.runs ? rowSums(R, k.bug, ROWS) : null;
    S.done.push({ id: c.id, t: S.t, b: c.b, ran: k.runs, util: u, rs, color: !k.runs ? 1 : rs.tol === ROWS && (S.p.check !== "bits" || rs.bits === ROWS) ? 2 : 3 });
    if (S.done.length > 60) S.done.splice(0, S.done.length - 60);
  }
  const est1 = () => S.mic.util;
  function event(c) {
    const k = S.k, t = c.until;
    if (c.st === "fmt") { c.st = "ready"; c.until = Infinity; }
    else if (c.st === "launch") {
      if (!k.runs) { c.st = "fail"; c.until = t + FAILED; }
      else { const m = clamp(1 - S.mic.util, 0.05, 0.95); c.st = "mem"; c.until = t + RUN * m; c.tiles = RUN * (1 - m); }
    }
    else if (c.st === "fail") { finish(c); c.st = "gone"; S.gpuFree = t; }
    else if (c.st === "mem") { c.st = "tiles"; c.until = t + c.tiles; }
    else if (c.st === "tiles") { c.st = "comb"; c.until = t + COMB; }
    else if (c.st === "comb") { c.st = "chk"; c.until = t + CHK; S.gpuFree = t; }
    else if (c.st === "chk") { finish(c); c.st = "gone"; }
  }
  function step(target) {
    if (S.mode !== "run") {
      if (S.downEnd > target) { S.t = target; return; }
      S.t = S.downEnd; S.mode = "run"; S.gpuFree = S.t; start(S.t);
    }
    /* the GPU takes the prepared case when it's free, and the host prepares the next one */
    const onGpu = S.cases.some(c => c.st === "launch" || c.st === "mem" || c.st === "tiles" || c.st === "comb" || c.st === "fail");
    const ready = S.cases.find(c => c.st === "ready");
    if (ready && !onGpu && S.gpuFree <= S.t) { ready.st = "launch"; ready.until = S.t + LAUNCH; start(S.t); }
    let c = null; for (const x of S.cases) if (x.until < Infinity && (!c || x.until < c.until)) c = x;
    if (!c || c.until > target) { S.t = target; return; }
    S.t = Math.max(S.t, c.until); event(c);
    S.cases = S.cases.filter(x => x.st !== "gone");
  }
  function stats() {
    const win = S.done.filter(d => d.b === S.build && d.t >= S.t - WIN), ran = win.filter(d => d.ran);
    let u = 0, ok = 0, rows = 0, bits = 0, tol = 0, rerun = 0;
    for (const d of ran) { u += d.util; rows += d.rs.rows; bits += d.rs.bits; tol += d.rs.tol; rerun += d.rs.rerun; }
    const pass = d => d.ran && d.rs.tol === d.rs.rows && (S.p.check !== "bits" || d.rs.bits === d.rs.rows);
    for (const d of win) if (pass(d)) ok += d.util;
    return { n: win.length, ran: ran.length, raw: ran.length ? u / ran.length : NaN, ver: win.length ? ok / win.length : NaN,
      bitsM: rows ? bits / rows : NaN, tolM: rows ? tol / rows : NaN, rerun: rows ? rerun / rows : NaN };
  }
  deploy(null); start(0);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: an event that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 400) step(target);
    },
    set(p, id) {
      S.p = p;
      if (id === "check") return;   // the test loop judges the output differently from now on, with no rebuild
      const st = stats(); S.prev = S.mode === "run" && isFinite(st.raw) ? st.raw : null;
      deploy(id === "gpu" ? "move" : "build");
    },
    view() {
      const st = stats(), match = S.p.check === "bits" ? st.bitsM : st.tolM;
      return Object.assign(st, { S, k: S.k, mic: S.mic, match, down: S.mode !== "run", has: st.n > 0 });
    }
  };
}

const LAB = {
  makeSim,
  lede: L("What do you check first when a CUDA kernel moves to an Intel GPU? A test loop runs the SYCL port of the episode’s kernel, a matrix multiply that also sums each row, on one random input after another. It checks every launch, compares the row sums with a reference and times the run, and the close-up shows one Xe-core working through it. Pick a question below or change the build on the left. Every change is marked on the curve at the bottom, and a change to the code rebuilds the kernel first, as it would for real.",
    "CUDA kernel 搬到 Intel GPU 上，先查什么？一个测试循环拿 SYCL 移植版反复跑随机输入。这个 kernel 就是讲解里那个：做矩阵乘，同时算出每一行的和。每跑一次都会检查能否启动，把行和与参考值比对，再计时；放大图显示一个 Xe-core 怎样执行它。选下面一个问题，或者在左边改构建方式。每次改动都会标在底部的曲线上；改代码会先重新编译 kernel，和真实情况一样。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the row sum, the tiles or the GPU on the left and watch the two lines on the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改行和的写法、tile 或 GPU，看曲线上两条线怎么变。"),
  flowTitle: L("THE WHOLE JOB · A PORTED KERNEL IN A TEST LOOP", "整个任务 · 测试循环里的移植 kernel"),
  enter: "format",
  speed: 4,
  settle: 5,   // about five test cases
  controls: [
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "max", options: GPUS.map(g => [g.id, g.name]),
      hint: p => { const g = gpu(p); return L(`An Xe-core has ${g.ve} vector engines × ${g.tpe} threads and ${g.core} KB of SLM. A work-group may take ${g.wg} KB, and sub-groups have ${g.sgs} lanes. Changing it moves the job to another machine.`, `每个 Xe-core 有 ${g.ve} 个向量引擎 × ${g.tpe} 个线程、${g.core} KB SLM。一个 work-group 最多 ${g.wg} KB，sub-group 宽 ${g.sgs} 个 lane。换 GPU 要把任务挪到另一台机器。`); } },
    { id: "tiles", type: "select", label: L("Tiles in SLM", "SLM 里的 tile"), short: L("the tiles", "tile 配置"), value: "3x32",
      options: [["3x32", L("3 stages × 32 KB, as in CUDA", "3 级 × 32 KB，与 CUDA 相同")], ["2x32", L("2 stages × 32 KB", "2 级 × 32 KB")], ["3x16", L("3 stages × 16 KB, half-depth tiles", "3 级 × 16 KB，K 方向减半")]],
      hint: p => { const k = kern(p); return k.block ? L(`With 2D block loads the tiles skip SLM, so only their depth matters, ${k.t.depth} along K. Changing the code rebuilds the kernel.`, `用 2D block load 时 tile 不经过 SLM，只有 K 方向的深度 ${k.t.depth} 还有影响。改代码会重新编译 kernel。`)
        : L(`A work-group asks for ${k.t.stages} × ${k.t.kb} KB = ${k.slm} KB of SLM. Changing the code rebuilds the kernel.`, `一个 work-group 要 ${k.t.stages} × ${k.t.kb} KB = ${k.slm} KB SLM。改代码会重新编译 kernel。`); } },
    { id: "loads", type: "seg", label: L("How tiles arrive", "tile 怎么读进来"), short: L("the loads", "读取方式"), value: "copy", heavy: "copy",
      options: [["copy", L("Copy into SLM", "拷进 SLM")], ["block", L("2D block loads", "2D block load")]],
      hint: p => p.loads === "block" ? L("The next tile is prefetched into cache and loaded straight into registers, skipping SLM. Only GPUs with 2D block loads can do it.", "下一块 tile 先预取进 cache，再直接读进寄存器，不经过 SLM。只有支持 2D block load 的 GPU 能这样做。")
        : L("As migrated, cp.async became a copy that waits for its data, so the stages no longer overlap anything.", "迁移时 cp.async 变成了等数据到齐的普通拷贝，多级流水不再和计算重叠。") },
    { id: "reduce", type: "seg", label: L("Row sum", "行和的写法"), short: L("the row sum", "行和的写法"), value: "bfly",
      options: [["bfly", L("32-lane butterfly", "32 lane 蝶形")], ["group", "reduce_over_group"]],
      hint: p => p.reduce === "bfly" ? L("As translated, shuffles written for a 32-lane warp, with the sub-group size left to the compiler, which picks 16.", "照原样翻译：按 32 lane 的 warp 写的 shuffle，sub-group 大小交给编译器，它选了 16。")
        : L("The kernel requires 16 lanes, each sub-group sums its own lanes, and two atomic adds per work-group combine them.", "kernel 要求 16 个 lane，每个 sub-group 先求自己的和，每个 work-group 再用两次原子加合并。") },
    { id: "check", type: "seg", label: L("Compare row sums with", "行和跟谁比"), short: L("the check", "比对方式"), value: "tol",
      options: [["tol", L("Reference ± 1e-6", "参考值 ± 1e-6")], ["bits", L("CUDA, bit for bit", "CUDA 逐位")]],
      hint: p => p.check === "bits" ? L("Each row must equal the CUDA kernel’s output bit for bit. Changing the check needs no rebuild.", "每一行都要和 CUDA kernel 的输出逐位相同。改比对方式不用重新编译。")
        : L("Each row must be within one millionth of a double-precision sum, scaled by the size of its values. Changing the check needs no rebuild.", "每一行和双精度求和的差，不能超过这些值绝对值之和的百万分之一。改比对方式不用重新编译。") }],
  questions: [
    { k: L("IT RUNS, BUT IS IT RIGHT?", "跑通了，算对了吗？"), q: L("The SYCL port runs without errors. Are its row sums right?", "SYCL 移植版跑起来没报错，每行的和算对了吗？"),
      set: { gpu: "max", tiles: "3x32", loads: "copy", reduce: "bfly", check: "tol" }, speed: 4,
      try: L("Every case runs and the dashed line shows a speed, but watch the orange line, the rows that match the double-precision reference. Then switch the row sum to reduce_over_group, wait for the rebuild and watch the orange line again. Last, switch the check to the CUDA output bit for bit.",
        "每个测试都跑完了，虚线也给出了速度，但要看橙线，也就是和双精度参考值对得上的行。然后把行和改成 reduce_over_group，等重新编译完再看橙线。最后把比对方式换成和 CUDA 输出逐位比较。"),
      ans: () => { const b = pc(EST.bits / EST.rows), r = pc(EST.rerun / EST.rows);
        return L(`The row sum is a butterfly of shuffles written for a 32-lane warp. When the kernel doesn’t ask for a sub-group size and the compiler picks 16, the first shuffle, by 16, reaches into the other sub-group, and SYCL gives back an unspecified value. Here that value is the lane’s own, so each work-group adds twice the sum of half its lanes, and no row comes near the reference. Requiring 16 lanes and letting reduce_over_group sum each sub-group fixes it, because the row’s atomic adds then combine the two halves. Every row is then within one in a million of the double-precision sum. But only about ${b} of the rows match the CUDA output bit for bit, because the port adds in another order, and even two CUDA runs agree on only about ${r}, since the atomic adds land in a different order every run. So check the facts the kernel takes for granted, like the sub-group size, and compare with a reference using a tolerance you chose in advance.`,
          `行和是一串按 32 lane 的 warp 写的 shuffle 蝶形。kernel 不指定 sub-group 大小、编译器选了 16 时，第一次按 16 的 shuffle 就跨进了另一个 sub-group，SYCL 返回的是未定义的值。这里那个值就是 lane 自己的值，于是每个 work-group 加进去的是半数 lane 之和的两倍，没有一行接近参考值。要求 16 个 lane、让 reduce_over_group 给每个 sub-group 求和，问题就解决了，因为这一行的原子加会把两半合起来。之后每一行和双精度结果的差都在百万分之一以内。可只有约 ${b} 的行和 CUDA 输出逐位相同，因为移植版的加法顺序不一样；就连 CUDA 自己跑两次，也只有约 ${r} 的行逐位一致，因为原子加每次落下的顺序都不同。所以先核对 kernel 默认的硬件事实，比如 sub-group 大小，再用事先定好的容差和参考值比对。`); },
      checks: [{ run: 30, expect: v => v.ran > 3 && v.tolM < 0.05 && v.raw > 0.3 && v.ver === 0, says: "the as-translated butterfly runs at about 37% of the XMX peak but no row sum matches",
        then: { set: { reduce: "group" }, run: 30, expect: v => v.tolM > 0.99 && Math.abs(v.ver - v.raw) < 0.01 && v.raw > 0.3, says: "with reduce_over_group every row matches and every case counts",
          then: { set: { check: "bits" }, run: 20, expect: v => v.tolM > 0.99 && v.bitsM < 0.45 && v.ver < 0.05, says: "checked bit for bit against CUDA, most rows differ though every one is within the tolerance" } } }] },
    { k: L("WON’T LAUNCH", "启动不了"), q: L("Why does the same port fail to launch on an Arc A-series GPU?", "同一个移植版，为什么在 Arc A 系列上启动不了？"),
      set: { gpu: "arcA", tiles: "3x32", loads: "copy", reduce: "group", check: "tol" }, speed: 4,
      try: L("Every launch fails here, so nothing runs and the dashed line never appears. Drop to two stages of 32 KB and watch the speed once it rebuilds. Then try three stages of half-depth tiles, which need even less SLM, and compare.",
        "这里每次启动都失败，什么也没跑，虚线一直不出现。把 tile 改成 2 级 32 KB，等重新编译完看速度。再试 3 级 K 方向减半的 tile，它要的 SLM 更少，比一比。"),
      ans: p => { const a = microOf(Object.assign({}, p, { tiles: "2x32" })).util, b = microOf(Object.assign({}, p, { tiles: "3x16" })).util;
        return L(`The CUDA kernel keeps three stages of A and B tiles, 32 KB each, so a work-group asks for 96 KB of local memory. Intel’s guide lists 64 KB per work-group for the Arc A-series, so the launch fails before any math runs. Two stages take exactly 64 KB, which fits, and two work-groups then share an Xe-core’s 128 KB, so one copies while the other multiplies and the XMX does math about ${pc(a)} of the time. Three half-depth stages need only 48 KB, but each trip through the loop does half the math for nearly the same wait, so the XMX falls to about ${pc(b)}. Query local_mem_size before you pick a candidate, then time the ones that fit on the shape you’ll run.`,
          `CUDA kernel 同时放三级 A、B tile，每级 32 KB，所以一个 work-group 要 96 KB 局部内存。Intel 的优化指南里，Arc A 系列每个 work-group 最多 64 KB，所以还没开始算，启动就失败了。两级正好 64 KB，放得下，而且一个 Xe-core 的 128 KB 能容下两个 work-group，一个在拷贝时另一个在乘，XMX 约有 ${pc(a)} 的时间在做有用的计算。三级减半的 tile 只要 48 KB，可每趟循环的计算少了一半，等待却差不多，XMX 降到约 ${pc(b)}。挑候选之前先查 local_mem_size，再拿放得下的候选在实际要跑的形状上计时。`); },
      checks: [{ run: 20, expect: v => v.n > 3 && v.ran === 0 && v.ver === 0 && !v.k.fits, says: "on the Arc A-series a 96 KB work-group fails to launch every time",
        then: { set: { tiles: "2x32" }, run: 30, expect: v => v.ran > 3 && v.tolM > 0.99 && v.k.n === 2 && v.raw > 0.6, says: "two stages fit in 64 KB, two work-groups share an Xe-core, and it runs",
          then: { set: { tiles: "3x16" }, run: 30, expect: v => v.ran > 3 && v.tolM > 0.99 && v.k.n === 2 && v.S.prev != null && v.raw < v.S.prev - 0.08, says: "half-depth tiles also fit but run slower, with more trips through the loop" } } }] },
    { k: L("THEN RETUNE", "最后才调优"), q: L("The port is right now. What makes it faster on the Max series?", "移植版已经算对了，在 Max 系列上怎样让它更快？"),
      set: { gpu: "max", tiles: "3x32", loads: "copy", reduce: "group", check: "tol" }, speed: 4,
      try: L("Watch the close-up. One work-group holds the Xe-core, and the XMX sits idle while each copy waits. Drop to two stages and watch a second work-group fill the gaps. Then switch to 2D block loads.",
        "先看放大图。一个 work-group 占着整个 Xe-core，每次拷贝等数据时 XMX 都闲着。把 tile 改成 2 级，看第二个 work-group 怎样填上空当。再换成 2D block load。"),
      ans: p => { const q = (t, l) => microOf(Object.assign({}, p, { tiles: t, loads: l })).util, a = q("3x32", "copy"), b = q("2x32", "copy"), c = q("2x32", "block");
        return L(`With three stages a work-group needs 96 KB of the Xe-core’s 128 KB of SLM, so only one fits, though the threads would allow four. The migrated copy waits for its data, so the XMX idles through every copy and does math about ${pc(a)} of the time. Two stages need 64 KB, so two work-groups fit and take turns, one copying while the other multiplies, which lifts it to about ${pc(b)}. Prefetching the next tile and loading blocks straight into registers skips SLM, so the threads allow four work-groups, the copies arrive before they’re needed, and the XMX does math about ${pc(c)} of the time. Tune only once the output matches the reference, and check it again after every change.`,
          `三级流水时，一个 work-group 要占 Xe-core 128 KB SLM 中的 96 KB，所以只放得下一个，虽然按线程数能放四个。迁移来的拷贝要等数据到齐，所以每次拷贝 XMX 都闲着，只有约 ${pc(a)} 的时间在算。两级只要 64 KB，能放两个 work-group 轮流来，一个拷贝时另一个在乘，升到约 ${pc(b)}。预取下一块 tile、把数据块直接读进寄存器，就不用 SLM 了，按线程数能放四个 work-group，数据在用到之前就已到达，XMX 约有 ${pc(c)} 的时间在算。等输出和参考值对上了再调优，每改一次都重新比对。`); },
      checks: [{ run: 30, expect: v => v.ran > 3 && v.k.n === 1 && v.raw > 0.3 && v.raw < 0.45 && v.tolM > 0.99, says: "three stages leave one work-group per Xe-core and the XMX busy under half the time",
        then: { set: { tiles: "2x32" }, run: 30, expect: v => v.k.n === 2 && v.S.prev != null && v.raw > 1.6 * v.S.prev && v.tolM > 0.99, says: "two stages let two work-groups share the Xe-core, and the speed nearly doubles",
          then: { set: { loads: "block" }, run: 30, expect: v => v.k.n === 4 && v.raw > 0.85 && v.raw > v.S.prev + 0.08 && v.tolM > 0.99, says: "2D block loads skip SLM, four work-groups fit, and the XMX stays busy" } } }] }],

  probe: (v, p) => ({ wg: v.k.n, raw: pc(v.raw), passing: pc(v.ver), rows: pc(v.match), tol: pc(v.tolM), bits: pc(v.bitsM), before: v.S.prev == null ? "-" : pc(v.S.prev), cases: v.n }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, k = v.k, at = (...st) => S.cases.filter(c => st.includes(c.st)).map(c => [c.id, c.st === "launch" || c.st === "fail" ? (k.runs ? 0 : 1) : 0]);
    const g = k.g, down = v.down, idle = L("—", "—");
    return {
      format: { dots: at("fmt", "ready"), text: "\n\n" + L("FP16 in\nFP32 sums", "FP16 输入\nFP32 求和") },
      launch: { dots: at("launch", "fail"), text: "\n\n" + (down ? (S.mode === "move" ? L("moving\nmachines", "换机器中") : L("rebuilding\nthe kernel", "重新编译")) : k.noBlock ? L("no 2D block\nloads here", "没有 2D\nblock load") : L(`SLM ${k.slm} KB\nmax ${g.wg} KB`, `SLM ${k.slm} KB\n上限 ${g.wg} KB`)) },
      memory: { dots: at("mem"), text: "\n\n" + (k.block ? L("prefetch\n2D blocks", "预取\n2D block") : L(`${k.t.kb} KB copies\nthat wait`, `${k.t.kb} KB 拷贝\n要等数据`)) },
      tiles: { dots: at("tiles"), gauge: down || !k.runs ? 0 : v.mic.util, gaugeLabel: down || !k.runs ? idle : "XMX " + pc(v.mic.util) },
      combine: { dots: at("comb"), text: "\n\n" + (k.bug ? L("32-lane tree\n16-lane group", "32 lane 蝶形\n16 lane 分组") : L("16-lane sums\n2 atomics", "16 lane 求和\n两次原子加")) },
      output: { dots: [...at("chk"), ...S.done.filter(d => d.b === S.build).slice(-6).map(d => [d.id, d.color])], text: "\n\n" + L(`rows ok\n${pc(v.match)}`, `对上的行\n${pc(v.match)}`) }
    };
  },
  verdict(v, p) {
    const S = v.S, k = v.k, g = k.g;
    if (S.mode === "build") return { head: L("Rebuilding the kernel", "重新编译 kernel"), cls: "warn", hot: "launch", text: L(`The new code compiles and the test relaunches, so no cases run for about ${BUILD} s.`, `新代码在编译，测试要重新启动，大约 ${BUILD} 秒里不跑任何测试。`) };
    if (S.mode === "move") return { head: L("Moving to the other GPU", "挪到另一张 GPU"), cls: "warn", hot: "launch", text: L(`The job moves to a machine with ${g.short}, so no cases run for about ${MOVE} s.`, `任务挪到一台装着 ${g.short} 的机器上，大约 ${MOVE} 秒里不跑任何测试。`) };
    if (k.noBlock) return { head: L("No 2D block loads on this GPU", "这张 GPU 没有 2D block load"), cls: "bad", hot: "memory", text: L("2D block loads need a GPU whose smallest sub-group is 16 lanes, and the Arc A-series also offers 8, so this build has nothing to run on.", "2D block load 要求 GPU 最小的 sub-group 是 16 个 lane，Arc A 系列还支持 8，所以这个版本跑不起来。") };
    if (!k.fits) return { head: L("Won’t launch, too much SLM", "SLM 超限，启动不了"), cls: "bad", hot: "launch", text: L(`A work-group asks for ${k.slm} KB of SLM but this GPU allows ${g.wg} KB, so every launch fails before any math runs.`, `一个 work-group 要 ${k.slm} KB SLM，这张卡只给 ${g.wg} KB，所以每次还没开始算，启动就失败了。`) };
    if (!v.has || !v.ran) return { head: L("Running the first cases", "正在跑头几个测试"), cls: "warn", text: L("Nothing is known until a case has run and been checked.", "要等一个测试跑完并比对过，才知道结果。") };
    if (v.tolM < 0.5) return { head: L("Runs, but the row sums are wrong", "能跑，但行和算错了"), cls: "bad", hot: "combine", text: L("The 32-lane shuffles reach outside each 16-lane sub-group, so the row sums are nowhere near the double-precision reference.", "32 lane 的 shuffle 跨出了 16 lane 的 sub-group，行和离双精度参考值差得很远。") };
    if (p.check === "bits" && v.bitsM < 0.99) return { head: L("Right values, different bits", "数值对，比特不同"), cls: "warn", hot: "output", text: L(`Every row is within one in a million of the reference, but only ${pc(v.bitsM)} equal the CUDA bits, because the sums add in another order.`, `每一行和参考值的差都在百万分之一以内，但只有 ${pc(v.bitsM)} 和 CUDA 的比特相同，因为加法顺序不一样。`) };
    if (v.raw < 0.5) return { head: L("Right, but the XMX mostly waits", "算对了，但 XMX 大多在等"), cls: "warn", hot: "memory", text: L(`Each copy waits for its data and only ${k.n} work-group${k.n > 1 ? "s share" : " holds"} an Xe-core, so the XMX does math ${pc(v.raw)} of the time.`, `每次拷贝都要等数据到齐，一个 Xe-core 上只有 ${k.n} 个 work-group，所以 XMX 只有 ${pc(v.raw)} 的时间在算。`) };
    if (v.raw < 0.85) return { head: L("Right, copies partly hidden", "算对了，拷贝藏住了一部分"), cls: "good", hot: "tiles", text: L(`${k.n} work-groups take turns on an Xe-core, so one copies while another multiplies, and the XMX does math ${pc(v.raw)} of the time.`, `一个 Xe-core 上有 ${k.n} 个 work-group 轮流用，一个拷贝时另一个在乘，XMX 有 ${pc(v.raw)} 的时间在算。`) };
    return { head: L("Right, and the XMX stays busy", "算对了，XMX 一直在忙"), cls: "good", text: L(`The next tiles arrive while the current ones multiply, so the XMX does math ${pc(v.raw)} of the time.`, `下一块 tile 在当前这块相乘时就到了，XMX 有 ${pc(v.raw)} 的时间在算。`) };
  },
  metrics(v, p) {
    const k = v.k, g = k.g, NA = "—";
    return [
      [L("Speed that passes the check", "通过比对的速度"), v.has ? pc(v.ver) : NA, L(`of XMX peak · every case: ${pc(v.raw)}`, `占 XMX 峰值 · 全部测试 ${pc(v.raw)}`)],
      [L("Rows that match", "对上的行"), pc(v.match), p.check === "bits" ? L(`CUDA’s bits · two CUDA runs: ${pc(v.rerun)}`, `和 CUDA 逐位比 · CUDA 两次之间 ${pc(v.rerun)}`) : L("within 1e-6 of a double sum", "和双精度求和相差 1e-6 以内")],
      [L("Work-groups per Xe-core", "每个 Xe-core 的 work-group"), k.runs ? k.n : 0, L(`threads allow ${k.byT} · SLM allows ${k.slm ? k.byS : "any"}`, `按线程能放 ${k.byT} 个 · 按 SLM ${k.slm ? k.byS + " 个" : "不限"}`)],
      [L("SLM per work-group", "每个 work-group 的 SLM"), k.slm + " KB", L(`this GPU allows ${g.wg} KB`, `这张卡最多给 ${g.wg} KB`) + (k.fits ? "" : L(" · launch fails", " · 启动失败"))]];
  },
  formula(p, v) {
    const k = kern(p), g = k.g, e = est(k), trip = (k.L + k.X + X0 + OV).toFixed(1);
    const slmLine = k.block ? L("SLM per work-group = none, tiles go to registers", "每个 work-group 的 SLM = 不用，tile 直接进寄存器") : L(`SLM per work-group = ${k.t.stages} × ${k.t.kb} KB = ${k.slm} KB · this GPU allows ${g.wg} KB${k.fits ? "" : " → launch fails"}`, `每个 work-group 的 SLM = ${k.t.stages} × ${k.t.kb} KB = ${k.slm} KB · 这张卡最多 ${g.wg} KB${k.fits ? "" : " → 启动失败"}`);
    const per = L(`work-groups per Xe-core = min(${k.slots} threads ÷ 16 = ${k.byT}, ${k.slm ? `${g.core} KB ÷ ${k.slm} KB = ${k.byS}` : "SLM no limit"}) = ${k.runs ? k.n : 0}`, `每个 Xe-core 的 work-group = min(${k.slots} 个线程 ÷ 16 = ${k.byT}, ${k.slm ? `${g.core} KB ÷ ${k.slm} KB = ${k.byS}` : "SLM 不限"}) = ${k.runs ? k.n : 0}`);
    const time = k.noBlock ? L("no 2D block loads on this GPU → nothing runs", "这张 GPU 没有 2D block load → 跑不起来") : !k.fits ? L("nothing runs", "什么也跑不了")
      : k.block ? L(`copies prefetched → the XMX is the limit, ${k.X} ÷ (${k.X} + ${X0} start-up) ≈ ${pc(e)}`, `拷贝已预取 → 瓶颈是 XMX，${k.X} ÷ (${k.X} + ${X0} 启动) ≈ ${pc(e)}`)
      : L(`one trip = copy ${k.L} + XMX ${k.X} + ${X0} start-up + ${OV} loop = ${trip} → XMX doing math ≈ ${k.n} × ${k.X} ÷ ${trip} ≈ ${pc(e)}`, `一趟 = 拷贝 ${k.L} + XMX ${k.X} + 启动 ${X0} + 循环 ${OV} = ${trip} → XMX 在算的时间 ≈ ${k.n} × ${k.X} ÷ ${trip} ≈ ${pc(e)}`);
    return L(`threads per work-group = 256 work-items ÷ 16 lanes = 16\n`, `每个 work-group 的线程 = 256 个 work-item ÷ 16 lane = 16\n`) + slmLine + "\n" + per + "\n" + time;
  },
  chart: {
    title: L("SPEED THAT PASSES THE CHECK, AS A SHARE OF THE XMX PEAK", "通过比对的速度，占 XMX 峰值的比例"), every: 0.5, span: 90, min: 80, rightMin: 80,
    series: [
      { key: "ver", label: L("cases that pass the check, % of XMX peak", "通过比对的测试，占 XMX 峰值 %"), color: "blue" },
      { key: "raw", label: L("every case that ran, right or wrong", "所有跑完的测试，不管对错"), color: "ink-3", dash: true },
      { key: "match", label: L("rows that match, %", "对上的行 %"), color: "orange", axis: "right" }],
    sample: v => { const n = x => isFinite(x) ? x * 100 : undefined; return { ver: v.down ? undefined : n(v.ver), raw: v.down ? undefined : n(v.raw), match: v.down ? undefined : n(v.match) }; }
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO TILES AND THREADS · ONE XE-CORE RUNNING THE KERNEL", "放大分块与线程 · 一个 Xe-core 上的 kernel"),
    note: (p, v) => { const k = v.k; return k.runs ? L(`${k.n} work-group${k.n > 1 ? "s" : ""} · ${k.n * k.thr} of ${k.slots} threads`, `${k.n} 个 work-group · ${k.slots} 个线程用了 ${k.n * k.thr} 个`) : L("nothing runs", "什么也没跑"); },
    legend: [["ink-3", L("thread slots a work-group holds", "work-group 占的线程槽")], ["amber", L("SLM a work-group holds", "work-group 占的 SLM")], ["orange", L("waiting for a tile copy", "等 tile 拷贝")],
      ["blue", L("multiplying on the XMX", "在 XMX 上相乘")], ["line-2", L("queued for the XMX, or loop overhead", "排队等 XMX，或循环开销")], ["green", L("writing C and the row sums", "写回 C 和行和")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, k = v.k, G = k.g, m = v.mic, small = w < 500, fs = small ? 9.5 : 10.5;
      const lw = Math.round(clamp(w * 0.32, 104, 220)), rx = lw + (small ? 12 : 22), rw = w - rx;
      g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2;
      g.fillText(K.clip(g, L(`${G.ve} engines × ${G.tpe} threads`, `${G.ve} 个引擎 × ${G.tpe} 个线程`), lw), 0, 11);
      /* the thread slots: each work-group spreads its 16 threads over all the engines */
      const slmH = 16, gridTop = 18, gridH = h - gridTop - slmH - 30, cell = Math.max(3, Math.min(Math.floor(lw / G.tpe), Math.floor(gridH / G.ve))), per = k.thr / G.ve;
      for (let r = 0; r < G.ve; r++) for (let c = 0; c < G.tpe; c++) {
        const wgi = Math.floor(c / per), held = k.runs && !v.down && wgi < k.n;
        g.fillStyle = held ? C.ink3 : C.fill; g.fillRect(c * cell, gridTop + r * cell, cell - 1.5, cell - 1.5);
      }
      /* the Xe-core's SLM, with the per-work-group limit marked */
      const sy = gridTop + G.ve * cell + 18, kx = kb => lw * kb / G.core;
      g.fillStyle = C.ink2; g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
      g.fillText(K.clip(g, L(`SLM ${G.core} KB · ${G.wg} KB max each`, `SLM ${G.core} KB · 每组最多 ${G.wg} KB`), lw), 0, sy - 5);
      g.fillStyle = C.fill; g.fillRect(0, sy, lw, slmH);
      if (!k.fits && !k.noBlock) { g.fillStyle = C.red; g.globalAlpha = .75; g.fillRect(0, sy, kx(Math.min(k.slm, G.core)), slmH); g.globalAlpha = 1; }
      else if (k.runs && k.slm) for (let i = 0; i < k.n; i++) { g.fillStyle = C.amber; g.fillRect(kx(i * k.slm) + 1, sy, kx(k.slm) - 2, slmH); }
      else if (k.block) { g.fillStyle = C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, L("tiles skip SLM", "tile 不经过 SLM"), lw - 8), 5, sy + slmH - 4); }
      g.strokeStyle = C.ink; g.lineWidth = 1.5; g.setLineDash([3, 2]); g.beginPath(); g.moveTo(kx(G.wg), sy - 3); g.lineTo(kx(G.wg), sy + slmH + 3); g.stroke(); g.setLineDash([]);
      /* the schedule of the Xe-core's work-groups and its XMX over a window of time */
      const lab = small ? 34 : 44, tx0 = rx + lab, tw = rw - lab, n = k.runs ? k.n : 0, rh = Math.min(24, (h - 40) / Math.max(2, n + 1)), top = 6;
      const X = t => tx0 + tw * t / TW, cur = (S.t * 1.2) % TW;
      const colOf = kind => kind === "load" || kind === "wait" ? C.orange : kind === "xmx" ? C.blue : kind === "epi" ? C.green : C.line2;
      const banner = t => { g.fillStyle = C.paper; g.globalAlpha = .92; g.fillRect(rx, h / 2 - 22, rw, 44); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        K.lines(g, t, rw - 16).forEach((s, i, a) => g.fillText(s, rx + rw / 2, h / 2 + 5 + (i - (a.length - 1) / 2) * 16)); g.textAlign = "left"; };
      if (n && !v.down) {
        g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
        for (let i = 0; i <= n; i++) {
          const y = top + i * rh, isX = i === n;
          g.fillStyle = C.ink2; g.fillText(isX ? "XMX" : "WG " + (i + 1), rx, y + rh / 2 + 3.5);
          g.fillStyle = C.fill; g.fillRect(tx0, y + 2, tw, rh - 5);
          const segs = isX ? m.xmx.map(s => [s[0], s[1], "xmx"]) : m.rows[i];
          for (const [a, b, kind] of segs) {   // drawn solid up to the cursor, faint beyond it
            g.fillStyle = colOf(kind);
            const cut = clamp(cur, a, b), bar = (x0, x1) => { if (x1 > x0) g.fillRect(X(x0), y + 2, Math.max(1, X(x1) - X(x0) - .6), rh - 5); };
            g.globalAlpha = 1; bar(a, cut); g.globalAlpha = .3; bar(cut, b);
          }
          g.globalAlpha = 1;
        }
        const yb = top + (n + 1) * rh + 2;
        g.strokeStyle = C.ink2; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(cur), top); g.lineTo(X(cur), yb); g.stroke();
        g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath();
        for (let t = 0; t <= TW; t++) { g.moveTo(X(t), yb); g.lineTo(X(t), yb + (t % 2 ? 3 : 5)); }
        g.stroke();
        g.fillStyle = C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`;
        g.fillText(K.clip(g, L(`time → one tick is one full-tile multiply · XMX doing math ${pc(m.util)}`, `时间 → 每格是一次整块相乘 · XMX 在算 ${pc(m.util)}`), tw), tx0, yb + 17);
      }
      if (v.down) banner(S.mode === "move" ? L(`Moving the job to ${G.short} · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `把任务挪到 ${G.short} · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`Rebuilding the kernel · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重新编译 kernel · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`));
      else if (k.noBlock) banner(L("No 2D block loads on this GPU, so this build can’t run", "这张 GPU 没有 2D block load，这个版本跑不起来"));
      else if (!k.fits) banner(L(`Launch fails · a work-group needs ${k.slm} KB of SLM and this GPU allows ${G.wg} KB`, `启动失败 · 一个 work-group 要 ${k.slm} KB SLM，这张卡只给 ${G.wg} KB`));
    }
  },
  how: [
    [L("A test case starts", "一个测试开始"), L("The test loop makes a random input, casts it to half precision and hands it to the port. The kernel is the episode’s, a matrix multiply of 4,096 × 4,096 matrices in 128 × 128 tiles that also adds up each row of its output.", "测试循环生成一份随机输入，转成半精度，交给移植版。kernel 就是讲解里那个：4,096 × 4,096 的矩阵乘，按 128 × 128 分块，同时把输出的每一行加起来。")],
    [L("The launch checks the limits", "启动时检查上限"), L("A work-group is 256 work-items in sub-groups of 16, so it takes 16 hardware threads, and it asks for the SLM its stages need. If that’s more than the GPU allows per work-group, the launch fails and nothing runs.", "一个 work-group 有 256 个 work-item，按 16 个一组分成 sub-group，所以占 16 个硬件线程；它还要申请各级 tile 需要的 SLM。超过这张 GPU 给单个 work-group 的上限，启动就会失败，什么也不跑。")],
    [L("Work-groups share an Xe-core", "work-group 共用一个 Xe-core"), L("As many work-groups sit on an Xe-core as its threads and its SLM allow. Each one loops along K, copying the next tiles and then multiplying them on the XMX. A migrated copy waits for its data, so the XMX only stays busy if another work-group has its tiles ready. With 2D block loads a work-group’s next tiles arrive while it multiplies.", "一个 Xe-core 上能放几个 work-group，由线程数和 SLM 共同决定。每个 work-group 沿 K 方向循环，先拷下一块 tile，再在 XMX 上相乘。迁移来的拷贝要等数据到齐，所以只有另一个 work-group 的 tile 已经就绪时，XMX 才不会闲着。用 2D block load，下一块 tile 在相乘时就送到了。")],
    [L("Row sums are combined", "合并行和"), L("Each sub-group adds up its lanes’ partial row sums, and an atomic add puts the result into the row’s total, in a different order on every run. The page does these sums in float32 for 16 sampled rows of every case.", "每个 sub-group 先把各 lane 的部分行和加起来，再用原子加并进这一行的总和，每次运行的顺序都不同。页面对每个测试抽 16 行，用 float32 真的算一遍这些加法。")],
    [L("The output is checked", "比对输出"), L("The row sums are compared with the check you picked, either the CUDA kernel’s output bit for bit or a double-precision sum within one in a million. A case counts toward the speed only if all its rows pass.", "行和按你选的方式比对：要么和 CUDA kernel 的输出逐位相同，要么和双精度求和相差在百万分之一以内。只有每一行都通过，这个测试的速度才算数。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the speed of the cases that pass the check, as a share of the XMX’s peak, and the dashed line is the speed of every case that ran, right or wrong. When the two part, the kernel is fast at computing the wrong thing, or the check rejects it. The orange line is the share of rows that match. A rebuild leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是通过比对的测试的速度，按占 XMX 峰值的比例画；虚线是所有跑完的测试的速度，不管对错。两条线分开，说明 kernel 在飞快地算错，或者比对方式不认它。橙线是对上的行占多少。重新编译时曲线会断开。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The device facts come from the Xe architecture table in Intel’s oneAPI GPU Optimization Guide. An Xe-core of the Max series has 8 vector engines with 8 threads each, and one of the Arc A-series has 16 with 8 each. Both have 128 KB of SLM per Xe-core, and a work-group may take up to 128 KB on the Max series but 64 KB on the Arc A-series. The 2D block loads follow Intel’s OpenCL 2D block IO extension, which Khronos lists for devices whose smallest sub-group is 16 lanes, and Intel’s table gives the Arc A-series sub-groups of 8, so this page offers them only on the Max series. The kernel is the episode’s, with 256 work-items per work-group and a 128 × 128 tile of C over K = 4,096. When the kernel doesn’t ask for a sub-group size, the page assumes the compiler picks 16, the case the episode shows, and where SYCL leaves a shuffle’s value unspecified, the page returns the lane’s own value, which is no more wrong than any other choice. The speed is a share of the XMX’s peak, from a model of one Xe-core that counts time in full-tile multiplies. A copy takes 0.5 to start plus 1 for every 32 KB, give or take a quarter, each trip through the loop costs the XMX 0.1 to start and the threads 0.1 of loop overhead, a finished work-group spends 1 writing C and its row sums, and the Xe-core’s matrix engines are treated as one shared engine. These timings are assumptions, not measurements of any Intel or NVIDIA GPU. The check samples 16 rows of every case, drawn from 64 rows computed when the page loads, and redoes their atomic adds in a fresh random order every time. Each row sum adds 32 work-groups’ partials of 32 lanes, as one 32-lane tree in CUDA and two 16-lane trees in the port, and atomic adds combine them in a random order. The tolerance is one millionth of the sum of the values’ magnitudes. A rebuild takes 10 s and moving to the other GPU 30 s. Real ports differ in more ways than this, such as the XMX tile shapes, the register mode, the compiler’s floating-point model and how fast memory is.",
    "这是一个近似模型，在浏览器里实时运行。设备参数取自 Intel oneAPI GPU 优化指南里的 Xe 架构表：Max 系列每个 Xe-core 有 8 个向量引擎、每个 8 个线程；Arc A 系列有 16 个引擎、每个 8 个线程。两者每个 Xe-core 都有 128 KB SLM，但单个 work-group 在 Max 系列上最多 128 KB，在 Arc A 系列上只有 64 KB。2D block load 依照 Intel 的 OpenCL 2D block IO 扩展，Khronos 写明它只用于最小 sub-group 为 16 个 lane 的设备，而 Intel 的表里 Arc A 系列支持 8 lane 的 sub-group，所以本页只在 Max 系列上提供它。kernel 沿用讲解里的：每个 work-group 256 个 work-item，算 C 的一块 128 × 128，K = 4,096。kernel 不指定 sub-group 大小时，本页假设编译器选 16，也就是讲解里的情形；SYCL 对越界 shuffle 返回未定义的值，本页返回 lane 自己的值，换成别的值也一样是错的。速度按占 XMX 峰值的比例算，来自一个单 Xe-core 模型，时间以一次整块相乘为单位：一次拷贝启动要 0.5，每 32 KB 再加 1，上下浮动四分之一；每趟循环 XMX 启动要 0.1，线程的循环开销 0.1；一个 work-group 做完后花 1 写回 C 和行和；一个 Xe-core 的矩阵引擎当作一个共用的引擎。这些时间都是假设，不是任何 Intel 或 NVIDIA GPU 的实测。比对时每个测试抽 16 行，取自页面加载时算好的 64 行，每次都按新的随机顺序重做原子加；每行的和由 32 个 work-group 各 32 个 lane 的部分和相加：CUDA 用一棵 32 lane 的树，移植版用两棵 16 lane 的树，再由原子加按随机顺序合并。容差是这些值绝对值之和的百万分之一。重新编译要 10 秒，换到另一张 GPU 要 30 秒。真实的移植还有更多不同，比如 XMX 的 tile 形状、寄存器模式、编译器的浮点模型和显存速度。")
};

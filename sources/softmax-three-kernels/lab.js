/* Three-kernel softmax: one GPU normalizing one long row after another, live. Built by scripts/lab.py into
   episodes/softmax-three-kernels/interactive.html; checked headless by scripts/lab_check.py.
   GPUs: NVIDIA datasheets (memory bandwidth) and architecture whitepapers (SM counts). FP32 limits: IEEE 754.
   The logits are normal with a spread of 2 around the shift. A row has millions of them, so the simulation draws each
   row's maximum, and the maxima of the blocks it shows, from the extreme-value approximation for the largest of n normals. */
const GPUS = [
  { id: "l4", name: "L4 · 24 GB", bw: 300e9, sms: 58 },
  { id: "l40s", name: "L40S · 48 GB", bw: 864e9, sms: 142 },
  { id: "h100", name: "H100 SXM · 80 GB", bw: 3.35e12, sms: 132 }];
const SIG = 2, EFF = 0.85, PER_SM = 2, GAP = 2e-6, PAIRS = 1.7e9, TREE = 1e-6, REBUILD = 8, WIN = 1;
const FMAX = Math.log(3.4028235e38), FMIN = Math.log(1.4e-45);   // exp(x) fits in FP32 up to x = 88.72; below −103.28 it is 0
const MI = 2 ** 20, KI = 1024, SHOW = 48;
const gpu = p => GPUS.find(g => g.id === p.gpu) || GPUS[2];
const num = n => (n < 0 ? "−" : "") + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const cnt = n => n < 1e4 ? num(n) : fmtN(n);
const fmtK = n => n >= MI ? n / MI + "M" : n >= KI ? n / KI + "K" : String(n);
const fmtBW = b => b >= 1e12 ? (b / 1e12).toFixed(2) + " TB/s" : Math.round(b / 1e9) + " GB/s";
const fmtY = y => y == null ? "—" : !isFinite(y) ? "nan" : y === 0 ? "0" : y >= 10 ? num(y) : Math.abs(y - 1) < 5e-4 ? "1.000" : y >= 0.1 ? y.toFixed(3) : y.toPrecision(2);
const sgn = x => x > 0 ? "+" + num(x) : num(x);
const fmtU = s => s >= 1e-3 && s < 0.1 ? (s * 1e3).toFixed(s < 0.01 ? 2 : 1) + " ms" : fmtT(s);   // kernel times keep their digits past a millisecond
const RULES = {
  rescale: [L("Rescale each sum to the row's maximum", "每个和先换到整行最大值再相加"), L("L = Σ ℓᵢ · exp(mᵢ − M), the merge from the episode.", "L = Σ ℓᵢ · exp(mᵢ − M)，就是讲解里的合并方式。")],
  add: [L("Add the block sums as they are", "直接把各块的和相加"), L("L = Σ ℓᵢ, although each ℓ was measured from its own block's maximum.", "L = Σ ℓᵢ，可每个 ℓ 都是从自己那块的最大值算起的。")],
  local: [L("Normalize each block on its own", "每块各自归一化"), L("Kernel two is skipped, and each block divides by its own ℓ.", "跳过第二个 kernel，每块除以自己的 ℓ。")],
  raw: [L("Skip the maximum, add raw exponentials", "不减最大值，直接加指数"), L("Each block adds exp(x) with no maximum subtracted, and kernel two adds those sums.", "每块直接累加 exp(x)，不减最大值，第二个 kernel 再把这些和相加。")]};

/* the largest of n standard normals, from a standard Gumbel draw g (extreme-value approximation) */
function maxOf(n, g) { const b = Math.sqrt(2 * Math.log(n)); return b - (Math.log(Math.log(n)) + Math.log(4 * Math.PI)) / (2 * b) + g / b; }
const G50 = -Math.log(Math.log(2));   // the median Gumbel draw, for the back-of-envelope
const gumbel = R => -Math.log(-Math.log(Math.min(1 - 1e-12, Math.max(1e-12, R()))));
function Phi(z) {   // the normal CDF (Abramowitz and Stegun 7.1.26)
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
/* a block of T logits whose maximum sits d spreads above the middle: ℓ = Σ exp(x − m) = 1 + (T − 1) E[exp(x − m) | x < m] */
const ell = (T, d) => 1 + (T - 1) * Math.exp(SIG * SIG / 2 - SIG * d) * Phi(d - SIG) / Math.max(1e-9, Phi(d));
const memo = {};
function blockStats(T) {   // E[ℓ] and E[ℓ · exp(m)] over a block's maximum, by quadrature over the Gumbel draw
  if (memo[T]) return memo[T];
  let El = 0, Ele = 0; const K = 64;
  for (let k = 0; k < K; k++) { const d = maxOf(T, -Math.log(-Math.log((k + .5) / K))), l = ell(T, d); El += l / K; Ele += l * Math.exp(SIG * d) / K; }
  return (memo[T] = { El, Ele });
}
/* one row: its maximum is D spreads above the middle. What kernel two adds up, and what the outputs sum to. */
function rowSums(p, D) {
  const T = Math.min(p.tile, p.n), B = Math.ceil(p.n / T), s = blockStats(T), lM = ell(T, D);
  const Lt = lM + (B - 1) * s.Ele * Math.exp(-SIG * D), La = lM + (B - 1) * s.El, M = p.shift + SIG * D, lnS = M + Math.log(Lt);
  let y = 1, kind = "ok";
  if (p.merge === "add") { y = Lt / La; if (Math.abs(y - 1) > 1e-3) kind = "low"; }
  else if (p.merge === "local") { y = B; if (B > 1) kind = "blocks"; }
  else if (p.merge === "raw") {
    if (M > FMAX) { y = NaN; kind = "nan"; }            // the largest exp(x) is inf, and inf ÷ inf is nan
    else if (lnS > FMAX) { y = 0; kind = "zero"; }      // no term overflows, but their sum does
    else if (M < FMIN) { y = NaN; kind = "under"; }     // every exp(x) is 0, and 0 ÷ 0 is nan
  }
  return { T, B, D, M, lM, Lt, La, lnS, y, kind };
}
/* the back-of-envelope: what one row costs with these settings */
function est(p) {
  const g = gpu(p), N = p.n, T = Math.min(p.tile, N), B = Math.ceil(N / T), fill = Math.min(1, B / (PER_SM * g.sms)), merges = p.merge !== "local";
  const bwK = g.bw * EFF * fill, k1 = 4 * N / bwK, k3 = 8 * N / bwK, k2 = merges ? B / PAIRS + TREE : 0, gaps = (merges ? 3 : 2) * GAP;
  const row = k1 + k2 + k3 + gaps, bytes = 12 * N + 16 * B;
  return { g, N, T, B, fill, merges, k1, k2, k3, gaps, row, bytes, bw: bytes / row, frac: bytes / row / g.bw, share2: k2 / row, d: maxOf(T, G50), D: maxOf(N, G50), r: rowSums(p, maxOf(N, G50)) };
}
const blockOver = (sn, b) => sn.shift + SIG * b.d > FMAX || sn.shift + SIG * b.d + Math.log(b.l) > FMAX;

function makeSim(p0) {
  const R = makeRng(p0.seed), Z = () => ({ rows: 0, wrong: 0, bytes: 0, k1: 0, k2: 0, k3: 0, ok: 0, low: 0, blocks: 0, nan: 0, zero: 0, under: 0 });
  const S = { t: 0, goal: 0, p: p0, e: est(p0), downUntil: 0, cfg: 0, cum: Z(), hist: [Object.assign({ t: 0 }, Z())], last: null, trace: [], snap: null, snapAt: -1e9, rebuilds: [] };
  const jit = () => 1 + 0.07 * (R() - .5);   // a kernel's time varies by about 2%
  const key = p => [p.merge, p.tile, p.n, p.shift, p.gpu].join("|");
  /* the close-up's picture of one row: SHOW of its blocks, one of them holding the row's maximum. Refreshed once a simulated second. */
  function snapshot(r) {
    const n = Math.min(r.B, SHOW), at = Math.floor(R() * Math.min(n, SHOW / 2)), blocks = [];
    for (let i = 0; i < n; i++) {
      let d = r.D;
      if (i !== at) { for (let k = 0; k < 6; k++) { d = maxOf(r.T, gumbel(R)); if (d < r.D) break; } d = Math.min(d, r.D - 0.01); }
      blocks.push({ d, l: ell(r.T, d) });
    }
    S.snap = Object.assign({}, r, { blocks, merge: S.p.merge, shift: S.p.shift, key: key(S.p) }); S.snapAt = S.t;
  }
  /* rows run back to back on one stream, three kernels each. They're simulated a few milliseconds at a time: a group of k rows
     shares one draw of the row's maximum, and the group's kernel times vary like a sum of k rows. */
  function rows() {
    const p = S.p, e = S.e, k = clamp(Math.floor(4e-3 / e.row), 1, 64), r = rowSums(p, maxOf(p.n, gumbel(R))), sd = 0.04 / Math.sqrt(k);
    const j = () => 1 + 1.73 * sd * (R() - .5), k1 = e.k1 * j(), k2 = e.k2 * j(), k3 = e.k3 * j();
    S.t += k * (k1 + k2 + k3 + e.gaps);
    const c = S.cum; c.rows += k; c.bytes += k * e.bytes; c.k1 += k * k1; c.k2 += k * k2; c.k3 += k * k3; c[r.kind] += k; if (r.kind !== "ok") c.wrong += k;
    S.last = r;
    for (let i = Math.min(k, 3); i > 0; i--) { const f = jit(); S.trace.push([k1 * f, k2 * f, k3 * f]); }   // the close-up's last rows, each with its own variation
    if (S.trace.length > 3) S.trace.splice(0, S.trace.length - 3);
    if (S.t - S.snapAt >= 1 || !S.snap || S.snap.key !== key(p)) snapshot(r);
  }
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a row that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 20000) {
        if (S.t < S.downUntil) { S.t = Math.min(target, S.downUntil); continue; }
        rows();
      }
      S.hist.push(Object.assign({ t: S.t }, S.cum));
      while (S.hist.length > 2 && S.hist[1].t <= S.t - WIN) S.hist.shift();
    },
    set(p, id) {   // the merge rule, the block size and the GPU are the kernel and where it runs: rebuild and relaunch. Data changes apply from the next row.
      S.p = p; S.e = est(p);
      if (id === "merge" || id === "tile" || id === "gpu") {
        S.downUntil = S.t + REBUILD; S.cfg++; S.trace = [];
        S.rebuilds.push(S.t); if (S.rebuilds.length > 200) S.rebuilds.shift();
      }
    },
    view() {
      const h = S.hist[0], c = S.cum, dt = S.t - h.t, dr = c.rows - h.rows, e = S.e;
      let kind = null, best = 0;
      for (const k of ["ok", "low", "blocks", "nan", "zero", "under"]) { const n = c[k] - h[k]; if (n > best) { best = n; kind = k; } }
      const k1 = dr ? (c.k1 - h.k1) / dr : e.k1, k2 = dr ? (c.k2 - h.k2) / dr : e.k2, k3 = dr ? (c.k3 - h.k3) / dr : e.k3, tRow = k1 + k2 + k3 + e.gaps;
      const down = S.t < S.downUntil;
      return { S, e, down, left: Math.max(0, S.downUntil - S.t), rows: dr, rate: dt > 0.05 ? dr / dt : 0, bw: dt > 0.05 ? (c.bytes - h.bytes) / dt : 0,
        wrong: dr ? (c.wrong - h.wrong) / dr : null, kind, k1, k2, k3, tRow, share2: k2 / tRow, y: down || !S.last ? null : S.last.y };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Can three kernels normalize a row too long for one block, and how fast? A job sends one long row of FP32 logits after another, and each row goes through three kernels on one GPU. Kernel one writes a maximum and a sum for every block, kernel two merges them in one block, and kernel three rereads the row and writes the probabilities. You decide how kernel two merges and how big the blocks are, and every change you make is marked on the curve at the bottom.",
    "一行长到一个 block 装不下，三个 kernel 能把它正确归一化吗？有多快？一个任务一行接一行地把很长的 FP32 logits 交给 GPU，每行都要过三个 kernel。第一个 kernel 为每个 block 写出一个最大值和一个和，第二个 kernel 用一个 block 把它们合并，第三个 kernel 重读整行，写出概率。由你来定第二个 kernel 怎么合并、每个 block 多大。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the merge rule, the shift or the block size on the left and watch the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改合并方式、平移量或 block 大小，看曲线怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE LONG SOFTMAX AFTER ANOTHER", "整个任务 · 一行接一行的长 softmax"),
  enter: "format",
  speed: 2, speeds: [1, 2, 4],
  settle: 2,
  controls: [
    { id: "merge", type: "select", label: L("How kernel two merges the pairs", "第二个 kernel 怎么合并统计对"), short: L("the merge rule", "合并方式"), value: "rescale",
      options: Object.keys(RULES).map(k => [k, RULES[k][0]]), hint: p => RULES[p.merge][1] },
    { id: "shift", type: "range", label: L("Shift every logit by", "每个 logit 平移"), short: L("the shift", "平移量"), value: 0, steps: [-1000, -100, 0, 50, 75, 100, 1000], fmt: sgn,
      hint: () => L("Logits are drawn around this value with a spread of 2. FP32 holds exp(x) only up to x = 88.7.", "logits 在这个值附近取，标准差为 2。FP32 只放得下 x ≤ 88.7 的 exp(x)。") },
    { id: "n", type: "range", label: L("Row length", "每行长度"), short: L("the row length", "每行长度"), value: 64 * MI, steps: [16, 32, 64, 128, 256].map(x => x * MI), heavy: 16 * MI,
      fmt: v => fmtK(v) + L(" elements", " 个元素"), hint: p => L(`${fmtB(4 * p.n)} in and the same out per row. A new length applies from the next row.`, `每行读入 ${fmtB(4 * p.n)}，写出也是这么多。新长度从下一行起生效。`) },
    { id: "tile", type: "range", label: L("Elements per block", "每个 block 的元素数"), short: L("the block size", "block 大小"), value: 16 * KI, steps: [256, KI, 4 * KI, 16 * KI, 64 * KI, 256 * KI, MI], fmt: fmtK, heavy: 16 * KI,
      hint: p => { const e = est(p); return L(`${cnt(e.B)} blocks, so kernel two merges ${cnt(e.B)} pairs. This GPU needs ${2 * e.g.sms} blocks to keep its memory busy.`, `${cnt(e.B)} 个 block，第二个 kernel 要合并 ${cnt(e.B)} 个统计对。这张卡至少要 ${2 * e.g.sms} 个 block 才能让显存忙起来。`); } },
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "h100", options: GPUS.map(g => [g.id, g.name]),
      hint: p => { const g = gpu(p); return L(`${fmtBW(g.bw)} · ${g.sms} SMs. Changing the GPU, the merge rule or the block size rebuilds the kernel and relaunches the job.`, `带宽 ${fmtBW(g.bw)} · ${g.sms} 个 SM。改 GPU、合并方式或 block 大小，都要重新编译 kernel、重启任务。`); } }],
  questions: [
    { k: L("ONE ROW, ONE DENOMINATOR", "一行只有一个分母"), q: L("Why don't the probabilities add up to one?", "为什么概率加起来不等于一？"),
      set: { merge: "add", shift: 0, n: 64 * MI, tile: 16 * KI, gpu: "h100" }, speed: 2,
      try: L("Here kernel two adds the block sums as they are. Watch the sum of a row's outputs under the numbers, and the orange line, the share of rows that come out wrong. Switch the merge rule to normalizing each block on its own, and after the relaunch switch it to rescaling each sum to the row's maximum.",
        "这里第二个 kernel 直接把各块的和相加。看指标里一行输出之和，以及橙线，也就是出错的行占多少。把合并方式换成每块各自归一化，等任务重启完，再换成每个和先换到整行最大值。"),
      ans: p => { const q = m => est(Object.assign({}, p, { merge: m })), a = q("add"), c = q("rescale"), drop = Math.exp(SIG * (a.d - a.D));
        return L(`A block's sum ℓ is measured from its own maximum. With ${fmtK(a.T)} elements, a block's maximum sits about ${(SIG * a.d).toFixed(1)} above the middle of the logits, but the row's maximum is about ${(SIG * a.D).toFixed(1)}, so before a typical block's sum is added, exp(m − M) should shrink it to about ${(drop * 100).toPrecision(2)}% of itself. Adding the sums as they are makes the denominator about ${Math.round(1 / a.r.y)} times too big, so the row sums to ${fmtY(a.r.y)}. Normalizing each block on its own is wrong the other way, because each of the ${num(a.B)} blocks then sums to one, so the row sums to ${num(a.B)}. Rescaling every sum to the row's maximum before adding gives exactly one, and it costs almost nothing, since kernel two still takes about ${fmtU(c.k2)} of a ${fmtU(c.row)} row. Whenever partial sums start from different maxima, put them on one scale before you add them.`,
          `每块的和 ℓ 都是从这块自己的最大值算起的。每块 ${fmtK(a.T)} 个元素时，块内最大值约比 logits 的中心高 ${(SIG * a.d).toFixed(1)}，而整行最大值约高 ${(SIG * a.D).toFixed(1)}，所以一块典型的和在相加之前，应该乘上 exp(m − M)，缩到原来的 ${(drop * 100).toPrecision(2)}% 左右。直接相加让分母大了约 ${Math.round(1 / a.r.y)} 倍，一行的输出加起来只有 ${fmtY(a.r.y)}。每块各自归一化则错在另一头：${num(a.B)} 个 block 各自加起来都是一，整行就加成了 ${num(a.B)}。先把每个和换到整行最大值再相加，结果正好是一，而且几乎不花时间：一行 ${fmtU(c.row)}，第二个 kernel 只占约 ${fmtU(c.k2)}。部分和只要各自从不同的最大值算起，就得先换到同一个基准再相加。`); },
      checks: [{ run: 20, expect: v => v.kind === "low" && v.wrong > 0.99 && v.y < 0.1, says: "adding the block sums as they are, every row sums to about 0.03",
        then: { set: { merge: "local" }, run: 30, expect: (v, p) => v.kind === "blocks" && v.wrong > 0.99 && v.y === est(p).B, says: "normalizing each block on its own, every row sums to the 4,096 blocks",
          then: { set: { merge: "rescale" }, run: 30, expect: v => v.kind === "ok" && v.wrong === 0 && Math.abs(v.y - 1) < 1e-9 && v.bw > 0.75 * v.e.g.bw && v.share2 < 0.02, says: "rescaling to the row's maximum, every row sums to one at over 75% of peak bandwidth" } } }] },
    { k: L("LARGE LOGITS", "很大的 logits"), q: L("Why does the softmax return nan when the logits get large?", "logits 一大，softmax 为什么就返回 nan？"),
      set: { merge: "raw", shift: 100, n: 64 * MI, tile: 16 * KI, gpu: "h100" }, speed: 2,
      try: L("This kernel skips the maximum and adds raw exponentials, and the logits sit around 100, so every row comes out nan. Lower the shift to 75 and look at the sum of a row's outputs. Then switch the merge rule to rescaling each sum to the row's maximum, and once the rows come out right, shift every logit by 1,000.",
        "这个 kernel 不减最大值，直接累加指数，而 logits 在 100 附近，所以每一行都是 nan。把平移量降到 75，看一行输出之和。再把合并方式换成先换到整行最大值，等每行都对了，把每个 logit 平移 1,000。"),
      ans: p => { const q = (m, s) => est(Object.assign({}, p, { merge: m, shift: s })), a = q("raw", 100), b = q("raw", 75);
        return L(`With the logits around 100, the row's largest value is about ${a.r.M.toFixed(0)}, and exp(${a.r.M.toFixed(0)}) is past FP32's largest number, 3.4 × 10³⁸, which is exp(88.7). So that output is inf divided by inf, which is nan. At a shift of 75 the largest value is about ${b.r.M.toFixed(0)}, so no single exponential overflows. But there are ${fmtK(p.n)} of them, and the sum kernel two builds, about exp(${b.r.lnS.toFixed(0)}), does. Every output is then a finite number divided by inf, which rounds to zero. Subtracting the maximum keeps every exponent at zero or below, so the largest term is one and the sum is at most the row length. That's also why shifting every logit by 1,000 changes nothing, because the maximum moves with them. Subtract the maximum even when your test inputs are small, because real logits won't always be.`,
          `logits 在 100 附近时，整行最大的值约为 ${a.r.M.toFixed(0)}，exp(${a.r.M.toFixed(0)}) 超过了 FP32 能表示的最大数 3.4 × 10³⁸，也就是 exp(88.7)。于是这个输出是 inf 除以 inf，得到 nan。平移 75 时最大值约为 ${b.r.M.toFixed(0)}，单个指数都不溢出。可一行有 ${fmtK(p.n)} 个指数，第二个 kernel 加出来的和约为 exp(${b.r.lnS.toFixed(0)})，溢出了。每个输出都是有限数除以 inf，舍入成零。减去最大值以后，每个指数都不超过零，最大的一项是一，和最多等于行长。所以把每个 logit 平移 1,000 也什么都不变，因为最大值跟着一起移。就算测试用的输入都很小，也要减最大值，真实的 logits 不会总那么小。`); },
      checks: [{ run: 20, expect: v => v.kind === "nan" && v.wrong > 0.99, says: "raw exponentials of logits around 100 give nan in every row",
        then: { set: { shift: 75 }, run: 15, expect: v => v.kind === "zero" && v.wrong > 0.99, says: "at 75 no term overflows but the sum does, so every output is zero",
          then: { set: { merge: "rescale" }, run: 30, expect: v => v.kind === "ok" && v.wrong === 0 && Math.abs(v.y - 1) < 1e-9, says: "subtracting the maximum, every row sums to one",
            then: { set: { shift: 1000 }, run: 15, expect: v => v.kind === "ok" && v.wrong === 0 && v.bw > 0.75 * v.e.g.bw, says: "shifting every logit by 1,000 changes nothing" } } } }] },
    { k: L("HOW MANY BLOCKS", "该开多少个 block"), q: L("How many blocks should kernel one launch?", "第一个 kernel 该开多少个 block？"),
      set: { merge: "rescale", shift: 0, n: 64 * MI, tile: 256, gpu: "h100" }, speed: 2,
      try: L("The kernel is correct, but kernel one starts a block for every 256 elements, so kernel two has 262,144 pairs to merge in one block. Watch its green bar on the stream in the close-up. Raise the elements per block to 16K, and after the relaunch to 1M, and watch the bandwidth on the curve.",
        "kernel 是对的，但第一个 kernel 每 256 个元素就开一个 block，第二个 kernel 只用一个 block 要合并 262,144 个统计对。看放大图里 stream 上那段绿色。把每个 block 的元素数提到 16K，等重启完再提到 1M，看曲线上的带宽。"),
      ans: p => { const q = t => est(Object.assign({}, p, { merge: "rescale", tile: t })), a = q(256), b = q(16 * KI), c = q(MI);
        return L(`Kernels one and three move ${fmtB(12 * p.n)} for every row, which takes about ${fmtU(b.k1 + b.k3)} at 85% of this GPU's bandwidth. With a block for every 256 elements, kernel one writes ${num(a.B)} pairs, and kernel two has to merge all of them in one block. Each of its 256 threads waits on a load and an exponential for every pair, so it takes about ${fmtU(a.k2)}, ${Math.round(a.share2 * 100)}% of the row, and the kernels reach ${Math.round(a.frac * 100)}% of peak bandwidth. With 16K elements per block there are ${num(b.B)} pairs, kernel two takes ${fmtU(b.k2)}, and the row reaches ${Math.round(b.frac * 100)}%. But with 1M elements per block there are only ${num(c.B)} blocks for ${c.g.sms} SMs, and one block can keep only part of an SM's memory traffic going, so bandwidth falls to ${Math.round(c.frac * 100)}%. Launch enough blocks to fill every SM a few times over and no more, which is what the capped grid with a stride loop in the episode's CUDA code does.`,
          `第一和第三个 kernel 每行要搬 ${fmtB(12 * p.n)}，按这张卡带宽的 85% 算约 ${fmtU(b.k1 + b.k3)}。每 256 个元素一个 block 时，第一个 kernel 写出 ${num(a.B)} 个统计对，第二个 kernel 得用一个 block 把它们全部合并。它的 256 个线程每处理一个统计对都要等一次读取和一次指数，所以要约 ${fmtU(a.k2)}，占一行的 ${Math.round(a.share2 * 100)}%，整体只达到峰值带宽的 ${Math.round(a.frac * 100)}%。每个 block 16K 个元素时只有 ${num(b.B)} 个统计对，第二个 kernel 只要 ${fmtU(b.k2)}，一行达到 ${Math.round(b.frac * 100)}%。可每个 block 1M 个元素时，只剩 ${num(c.B)} 个 block，却有 ${c.g.sms} 个 SM，一个 block 只能让一个 SM 的一部分访存跑起来，带宽掉到 ${Math.round(c.frac * 100)}%。block 数开到能把每个 SM 填满几遍就够了，不要更多，讲解里的 CUDA 代码限制网格大小、用步长循环，就是这个意思。`); },
      checks: [{ run: 20, expect: v => v.kind === "ok" && v.share2 > 0.25 && v.bw < 0.6 * v.e.g.bw, says: "a block per 256 elements: kernel two takes over a quarter of each row, bandwidth under 60% of peak",
        then: { set: { tile: 16 * KI }, run: 30, expect: v => v.share2 < 0.02 && v.bw > 0.75 * v.e.g.bw, says: "16K per block: kernel two is under 2% and bandwidth over 75% of peak",
          then: { set: { tile: MI }, run: 30, expect: v => v.e.fill < 1 && v.bw < 0.3 * v.e.g.bw && LAB.verdict(v, v.S.p).hot === "tiles", says: "1M per block: 64 blocks can't fill 132 SMs and bandwidth falls under 30%" } } }] }],

  probe: (v, p) => ({ kind: v.kind, sum: fmtY(v.y), wrong: v.wrong == null ? "-" : Math.round(v.wrong * 100) + "%", bw: Math.round(v.bw / v.e.g.bw * 100) + "% of peak", k2: Math.round(v.share2 * 100) + "%", blocks: v.e.B }),   // what lab_check prints
  flow(v, p) {
    const e = v.e;
    return {
      format: { text: `FP32 · 4 B\n${sgn(p.shift)} ± 2` },
      launch: { text: v.down ? L(`rebuilding\n${fmtT(v.left)} left`, `重新编译\n还剩 ${fmtT(v.left)}`) : L(`${e.merges ? 3 : 2} kernels\nper row`, `每行\n${e.merges ? 3 : 2} 个 kernel`) },
      memory: { gauge: v.bw / e.g.bw, gaugeLabel: fmtBW(v.bw) },
      tiles: { text: L(`${cnt(e.B)} blocks\n${fmtK(e.T)} each`, `${cnt(e.B)} 个 block\n每个 ${fmtK(e.T)}`) },
      combine: { text: e.merges ? L(`${cnt(e.B)} pairs\nK2 ${fmtU(v.k2)}`, `${cnt(e.B)} 个统计对\nK2 ${fmtU(v.k2)}`) : L("no merge\nper block", "不合并\n各块自算") },
      output: { text: `Σy = ${fmtY(v.y)}\n` + L(`${fmtN(v.rate)} rows/s`, `每秒 ${fmtN(v.rate)} 行`) }
    };
  },
  verdict(v, p) {
    const e = v.e;
    if (v.down) return { head: L("Rebuilding and relaunching", "重新编译、重启中"), text: L(`The kernel is rebuilt with the new setting and the job relaunches, so no rows run for ${fmtT(v.left)}.`, `kernel 按新设置重新编译，任务重新启动，还有 ${fmtT(v.left)} 一行也不跑。`), cls: "warn", hot: "launch" };
    if (!v.kind) return { head: L("Starting", "正在启动"), text: L("The first rows are on their way.", "第一批行正在路上。"), cls: "warn" };
    if (v.kind === "nan") return { head: L("Outputs come out nan", "输出是 nan"), text: L("The largest logit's exponential is past FP32's largest number, so its output is inf divided by inf.", "最大 logit 的指数超出了 FP32 的最大值，它的输出是 inf 除以 inf。"), cls: "bad", hot: "format" };
    if (v.kind === "under") return { head: L("Outputs come out nan", "输出是 nan"), text: L("Every exponential is below FP32's smallest number, so the sum is zero and each output is zero divided by zero.", "每个指数都小于 FP32 能表示的最小数，和为零，每个输出都是零除以零。"), cls: "bad", hot: "format" };
    if (v.kind === "zero") return { head: L("Every output rounds to zero", "每个输出都舍入成零"), text: L("No single exponential overflows, but their sum does, so every output is a finite number divided by inf.", "单个指数都不溢出，可它们的和溢出了，每个输出都是有限数除以 inf。"), cls: "bad", hot: "format" };
    if (v.kind === "low") return { head: L("The row sums to less than one", "一行加起来不到一"), text: L(`Kernel two adds sums measured from different maxima, so the denominator is too big and each row sums to ${fmtY(v.y)}.`, `第二个 kernel 把从不同最大值算起的和直接相加，分母偏大，每行只加到 ${fmtY(v.y)}。`), cls: "bad", hot: "combine" };
    if (v.kind === "blocks") return { head: L("Each block sums to one", "每块各自加成一"), text: L(`Each block divides by its own sum, so the row sums to the number of blocks, ${num(e.B)}.`, `每块除以自己的和，整行就加成了 block 的个数 ${num(e.B)}。`), cls: "bad", hot: "combine" };
    if (v.share2 > 0.15) return { head: L("Kernel two holds up each row", "第二个 kernel 拖慢每一行"), text: L(`One block merges ${cnt(e.B)} pairs, which takes ${Math.round(v.share2 * 100)}% of every row while the rest of the GPU waits.`, `一个 block 要合并 ${cnt(e.B)} 个统计对，占每行 ${Math.round(v.share2 * 100)}% 的时间，GPU 的其余部分都在等。`), cls: "warn", hot: "combine" };
    if (e.fill < 1) return { head: L("Too few blocks to fill the GPU", "block 太少，填不满 GPU"), text: L(`${num(e.B)} blocks for ${e.g.sms} SMs can't keep memory busy, so kernels one and three run at ${Math.round(e.fill * 100)}% of their speed.`, `${num(e.B)} 个 block 对 ${e.g.sms} 个 SM，显存忙不起来，第一和第三个 kernel 只有应有速度的 ${Math.round(e.fill * 100)}%。`), cls: "warn", hot: "tiles" };
    return { head: L("Correct, and memory-bound", "结果正确，卡在显存带宽"), text: L("Every row sums to one, and the time goes to reading the row twice and writing it once.", "每行都加起来等于一，时间花在把整行读两遍、写一遍上。"), cls: "good" };
  },
  metrics(v, p) {
    const e = v.e;
    return [
      [L("Sum of a row's outputs", "一行输出之和"), fmtY(v.y), v.wrong == null ? L("should be 1", "应该是 1") : L(`should be 1 · ${Math.round(v.wrong * 100)}% of rows wrong`, `应为 1 · ${Math.round(v.wrong * 100)}% 的行出错`)],
      [L("Memory bandwidth", "显存带宽"), fmtBW(v.bw), L(`${Math.round(v.bw / e.g.bw * 100)}% of the ${fmtBW(e.g.bw)} peak`, `峰值 ${fmtBW(e.g.bw)} 的 ${Math.round(v.bw / e.g.bw * 100)}%`)],
      [L("Time per row", "每行用时"), fmtU(v.tRow), `K1 ${fmtU(v.k1)} · K3 ${fmtU(v.k3)}`],
      [L("Kernel two", "第二个 kernel"), e.merges ? fmtU(v.k2) : L("skipped", "跳过"), e.merges ? L(`${cnt(e.B)} pairs in one block · ${Math.round(v.share2 * 100)}%`, `一个 block 合并 ${cnt(e.B)} 对 · 占 ${Math.round(v.share2 * 100)}%`) : L("each block divides by its own ℓ", "每块除以自己的 ℓ")]];
  },
  formula(p, v) {
    const e = est(p), slow = e.fill < 1;
    return L(`traffic per row = 4 B × ${fmtK(e.N)} read twice and written once = ${fmtB(12 * e.N)}${slow ? `\n${num(e.B)} blocks for ${e.g.sms} SMs, where memory needs 2 per SM → ${Math.round(e.fill * 100)}% busy` : ""}
kernels one and three ≈ ${fmtB(12 * e.N)} ÷ (85%${slow ? ` × ${Math.round(e.fill * 100)}%` : ""} of ${fmtBW(e.g.bw)}) = ${fmtU(e.k1 + e.k3)}
${e.merges ? `kernel two ≈ ${num(e.B)} pairs ÷ 1.7 G/s in one block = ${fmtU(e.k2)}` : "kernel two is skipped"} · launches ${fmtT(e.gaps)}
row ≈ ${fmtU(e.row)} → ${fmtBW(e.bw)}, ${Math.round(e.frac * 100)}% of peak
M = max mᵢ · L = Σ ℓᵢ · exp(mᵢ − M) · yᵢ = exp(xᵢ − M) ÷ L`,
      `每行流量 = 4 B × ${fmtK(e.N)}，读两遍、写一遍 = ${fmtB(12 * e.N)}${slow ? `\n${num(e.B)} 个 block 对 ${e.g.sms} 个 SM，显存要每个 SM 2 个 → 只忙 ${Math.round(e.fill * 100)}%` : ""}
第一和第三个 kernel ≈ ${fmtB(12 * e.N)} ÷（${fmtBW(e.g.bw)} 的 85%${slow ? ` × ${Math.round(e.fill * 100)}%` : ""}）= ${fmtU(e.k1 + e.k3)}
${e.merges ? `第二个 kernel ≈ ${num(e.B)} 对 ÷ 每秒 1.7 G 对（一个 block）= ${fmtU(e.k2)}` : "跳过第二个 kernel"} · 下发间隔 ${fmtT(e.gaps)}
每行 ≈ ${fmtU(e.row)} → ${fmtBW(e.bw)}，峰值的 ${Math.round(e.frac * 100)}%
M = max mᵢ · L = Σ ℓᵢ · exp(mᵢ − M) · yᵢ = exp(xᵢ − M) ÷ L`);
  },
  chart: {
    title: L("MEMORY BANDWIDTH THE KERNELS REACH (GB/s), AND ROWS THAT COME OUT WRONG", "kernel 达到的显存带宽（GB/s）与出错的行"), every: 0.25, span: 60, rightMin: 100,
    series: [
      { key: "bw", label: L("bandwidth reached, GB/s", "达到的带宽，GB/s"), color: "blue" },
      { key: "peak", label: L("the GPU's peak bandwidth", "GPU 的峰值带宽"), color: "ink-3", dash: true },
      { key: "wrong", label: L("rows whose outputs don't sum to one, %", "输出之和不为一的行，%"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ bw: v.bw / 1e9, peak: v.e.g.bw / 1e9, wrong: v.wrong == null ? undefined : v.wrong * 100 }),
    ticks: v => v.S.rebuilds.map(t => [t, "ink-3"]), tickColor: "ink-3", tickLabel: L("a rebuild starts", "开始重新编译")
  },
  zoom: {
    height: 205,
    caption: () => L("ZOOM INTO KERNEL TWO · ONE ROW'S BLOCK SUMS, AND THE STREAM", "放大第二个 kernel · 一行里各块的和，以及 stream"),
    note: (p, v) => { const sn = v.S.snap; return sn ? L(`${Math.min(sn.B, SHOW)} of ${num(sn.B)} blocks`, `${num(sn.B)} 个 block 中的 ${Math.min(sn.B, SHOW)} 个`) : ""; },
    legend: [["line-2", L("a block's sum ℓ, from its own maximum", "每块的和 ℓ，从自己的最大值算起")], ["green", L("what kernel two adds up, and its time", "第二个 kernel 加进去的部分，及其用时")],
      ["ink", L("that sum rescaled to the row's maximum", "换到整行最大值后的和"), "line"], ["amber", L("divided by its own sum", "除以自己的和")], ["red", L("past FP32's largest number", "超出 FP32 最大值")],
      ["blue", L("kernel one", "第一个 kernel")], ["orange", L("kernel three", "第三个 kernel")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, sn = S.snap, small = w < 500, fs = small ? 9.5 : 10.5;
      const top = 6, bh = 112, base = top + bh, ty = base + 17, ly = ty + 12, lh = small ? 22 : 26, ay = ly + lh + 14;
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.lineWidth = 1;
      if (sn) {
        const n = Math.min(sn.blocks.length, small ? SHOW / 2 : SHOW), gap = small ? 2 : 3, bw = (w - gap * (n - 1)) / n, raw = sn.merge === "raw";
        let hi = 0; for (let i = 0; i < n; i++) hi = Math.max(hi, sn.blocks[i].l);
        for (let i = 0; i < n; i++) {
          const b = sn.blocks[i], x = i * (bw + gap), H = Math.max(2, bh * b.l / hi), Hs = Math.max(1, H * Math.exp(SIG * (b.d - sn.D)));
          if (raw) {   // raw sums carry no maximum: drawn at their size relative to the largest block, or red when they overflow
            if (blockOver(sn, b)) { g.fillStyle = C.red; g.fillRect(x, top, bw, bh); }
            else if (sn.kind !== "under") { g.fillStyle = C.green; g.fillRect(x, base - Hs, bw, Hs); }
            continue;
          }
          g.fillStyle = C.fill; g.fillRect(x, base - H, bw, H); g.strokeStyle = C.line2; g.strokeRect(x + .5, base - H + .5, Math.max(0, bw - 1), H - 1);
          if (sn.merge === "local") { g.fillStyle = C.amber; g.fillRect(x, base - H, bw, H); }
          else if (sn.merge === "add") { g.fillStyle = C.green; g.fillRect(x, base - H, bw, H); g.fillStyle = C.ink; g.fillRect(x, base - Hs - 1, bw, 2); }
          else { g.fillStyle = C.green; g.fillRect(x, base - Hs, bw, Hs); }
        }
        g.fillStyle = C.line2; g.fillRect(0, base, w, 1);
        if (raw && sn.kind === "zero") { g.fillStyle = C.red; g.fillRect(0, top, w, 5); }   // the sum overflows although no block does
        const lnS = Math.round(sn.lnS), M = Math.round(sn.M);
        const txt = sn.merge === "rescale" ? L(`Kernel two adds the green parts, L ≈ ${fmtN(sn.Lt)}, so the row sums to ${fmtY(sn.y)}`, `第二个 kernel 加的是绿色部分，L ≈ ${fmtN(sn.Lt)}，一行加起来是 ${fmtY(sn.y)}`)
          : sn.merge === "add" ? L(`Kernel two adds whole bars, ${fmtN(sn.La)}, where the row needs ${fmtN(sn.Lt)}, so Σy = ${fmtY(sn.y)}`, `第二个 kernel 加的是整根柱子 ${fmtN(sn.La)}，可这一行只该是 ${fmtN(sn.Lt)}，Σy = ${fmtY(sn.y)}`)
          : sn.merge === "local" ? L(`No merge. Each block divides by its own ℓ, so the row sums to ${num(sn.B)}`, `不合并，每块除以自己的 ℓ，一行加成 ${num(sn.B)}`)
          : sn.kind === "nan" ? L(`exp(${M}) is past FP32's largest number, so the outputs are nan`, `exp(${M}) 超出 FP32 的最大值，输出是 nan`)
          : sn.kind === "zero" ? L(`No exp(x) overflows, but their sum, exp(${lnS}), does, so every output is 0`, `单个 exp(x) 不溢出，和 exp(${lnS}) 却溢出了，每个输出都是 0`)
          : sn.kind === "under" ? L("Every exp(x) is below FP32's smallest number, so each output is 0 ÷ 0", "每个 exp(x) 都小于 FP32 的最小数，每个输出都是 0 ÷ 0")
          : L(`Raw exponentials add up to exp(${lnS}), still inside FP32, so the row sums to 1.000`, `直接累加的指数和是 exp(${lnS})，还在 FP32 范围内，一行加起来是 1.000`);
        g.fillStyle = sn.kind === "ok" ? C.ink2 : C.red; g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, txt, w - 4), 0, ty);
      } else { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(L("waiting for the first row", "等第一行"), w / 2, top + bh / 2); }
      /* the stream: the last rows' kernels back to back, in microseconds */
      const tr = S.trace;
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`;
      if (tr.length) {
        let tot = 0; for (const [a, b, c] of tr) tot += a + b + c + (b > 0 ? 3 : 2) * GAP;
        const sx = w / tot; let x = 0;
        for (const [a, b, c] of tr) for (const [d, col, name] of [[a, C.blue, "K1"], [b, C.green, "K2"], [c, C.orange, "K3"]]) {
          if (!(d > 0)) continue;
          const ww = d * sx; g.fillStyle = col; g.fillRect(x, ly, Math.max(1, ww), lh);
          if (ww > 64) { g.fillStyle = C.paper; g.textAlign = "left"; g.fillText(K.clip(g, `${name} ${fmtU(d)}`, ww - 8), x + 4, ly + lh / 2 + 4); }
          x += ww + GAP * sx;
        }
        g.fillStyle = C.ink3; g.textAlign = "left"; g.fillText(K.clip(g, L(`the last ${tr.length} rows on the stream`, `stream 上最近 ${tr.length} 行`), w * .7), 0, ay);
        g.textAlign = "right"; g.fillText(fmtU(tot), w, ay);
      }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Rebuilding the kernel and relaunching · ${fmtT(v.left)} left`, `重新编译 kernel、重启任务 · 还剩 ${fmtT(v.left)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A row of logits comes in", "一行 logits 进来"), L("The job hands the GPU one row after another, each of millions of FP32 logits at 4 bytes apiece. Every logit is drawn around the shift you set with a spread of 2, so each row has a slightly different maximum.",
      "任务一行接一行地把数据交给 GPU，每行是几百万个 FP32 logits，每个 4 字节。每个 logit 都在你设的平移量附近取，标准差为 2，所以每行的最大值都略有不同。")],
    [L("Kernel one writes a pair per block", "第一个 kernel 每块写一个统计对"), L("Kernel one splits the row into blocks of the size you set. Each block finds its maximum m, adds up exp(x − m) over its elements to get ℓ, and writes only that pair. The GPU keeps its memory busy only when there are at least two blocks for every SM.",
      "第一个 kernel 按你设的大小把一行切成 block。每个 block 找出自己的最大值 m，把块内的 exp(x − m) 加起来得到 ℓ，只写出这一对数。每个 SM 至少分到两个 block，显存才忙得起来。")],
    [L("Kernel two merges the pairs", "第二个 kernel 合并统计对"), L("Kernel two runs as one block of 256 threads that stride over all the pairs. With the right rule it takes the largest maximum M and multiplies each ℓ by exp(m − M) before adding. One block can only merge so fast, so its time grows with the number of pairs.",
      "第二个 kernel 只用一个 256 线程的 block，按步长扫过所有统计对。用对的规则时，它取最大的那个最大值 M，把每个 ℓ 乘上 exp(m − M) 再相加。一个 block 合并得再快也有限，统计对越多，它花的时间越长。")],
    [L("Kernel three rereads and writes", "第三个 kernel 重读并写出"), L("Kernel three reads every logit again and writes exp(x − M) divided by L. With kernel one's read, that's 12 bytes of memory traffic for every element, and it's what sets the time of a long row.",
      "第三个 kernel 再读一遍每个 logit，写出 exp(x − M) 除以 L。加上第一个 kernel 的那遍读，每个元素要 12 字节的显存流量，长行的耗时就由它决定。")],
    [L("Checking each row", "检查每一行"), L("The simulation adds up each row's outputs. A correct softmax gives one, so any other sum, a zero or a nan counts the row as wrong. A change to the kernel or the GPU rebuilds the kernel and relaunches the job, so no rows run for a few seconds.",
      "模拟会把每行的输出加起来。正确的 softmax 得到一，所以加出别的数、零或 nan，这一行都算错。改 kernel 或 GPU 会重新编译 kernel、重启任务，几秒钟里一行也不跑。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the memory bandwidth the three kernels reach, and the dashed line is the GPU's peak, which no real kernel reaches. The orange line, on the right axis, is the share of rows whose outputs don't sum to one. Each change you make is marked with a solid line, the moments the state changes with dashed ones, and each rebuild with a small mark on the time axis.",
      "蓝线是三个 kernel 达到的显存带宽，虚线是 GPU 的峰值，真实 kernel 都到不了。橙线看右轴，是输出之和不为一的行所占的比例。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出，每次重新编译在时间轴上有个小记号。")]],
  fine: L("This is an approximate model that runs live in your browser. Memory bandwidth comes from NVIDIA's datasheets, 300 GB/s for the L4, 864 GB/s for the L40S and 3.35 TB/s for the H100 SXM, and the SM counts, 58, 142 and 132, from NVIDIA's architecture documents. FP32's largest number, 3.4 × 10³⁸, is exp(88.7), and its smallest, 1.4 × 10⁻⁴⁵, is exp(−103.3). The logits are normal with a spread of 2 around the shift. A row has millions of them, so instead of drawing each one, the simulation draws each row's maximum, and the maxima of the blocks it shows, from the extreme-value approximation for the largest of n normals, and computes each block's sum from the normal distribution. Rows are simulated a few milliseconds' worth at a time, and the rows in such a group share one draw of the maximum. Kernels one and three are assumed to reach 85% of peak bandwidth when there are at least two blocks for every SM, and proportionally less with fewer. Kernel two's single block of 256 threads is assumed to merge about 1.7 billion pairs a second, because each thread keeps only a few loads in flight against roughly 600 ns of memory latency. Kernels on the stream start 2 µs apart, each kernel's time varies by about 2%, and rebuilding the kernel and relaunching the job takes 8 s. Real kernels differ. A row that fits in one block is usually done in a single kernel with an online softmax, kernel two can add a second level of reduction, and a row that fits in the H100's 50 MB L2 cache makes kernel three's reread cheaper.",
    "这是一个近似模型，在浏览器里实时运行。显存带宽取自 NVIDIA 数据手册（L4 300 GB/s，L40S 864 GB/s，H100 SXM 3.35 TB/s），SM 个数取自 NVIDIA 的架构文档（分别为 58、142 和 132）。FP32 能表示的最大数 3.4 × 10³⁸ 是 exp(88.7)，最小的 1.4 × 10⁻⁴⁵ 是 exp(−103.3)。logits 服从正态分布，以平移量为中心，标准差为 2。一行有几百万个值，模拟不逐个去取，而是用 n 个正态值最大值的极值近似，取出每行的最大值和放大图里各块的最大值，再按正态分布算出每块的和。行是按几毫秒一组模拟的，同一组的行共用一次最大值的抽样。假设每个 SM 至少分到两个 block 时，第一和第三个 kernel 能达到峰值带宽的 85%，block 更少时按比例降低。假设第二个 kernel 那个 256 线程的 block 每秒约合并 17 亿个统计对，因为每个线程只能挂几次读取，而显存延迟约 600 ns。stream 上相邻 kernel 间隔 2 µs，每个 kernel 的用时有约 2% 的起伏，重新编译 kernel 并重启任务要 8 秒。真实的 kernel 各有不同：一个 block 装得下的行，通常用 online softmax 一个 kernel 做完；第二个 kernel 可以再加一层归约；整行能放进 L2 缓存时（H100 上是 50 MB），第三个 kernel 的重读会便宜得多。")
};

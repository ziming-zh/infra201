/* Ulysses and Ring: one attention layer of a long sequence split across GPUs by position, run layer after layer, live.
   Built by scripts/lab.py into episodes/dit-ar-sequence/interactive.html; checked headless by scripts/lab_check.py.
   GPU: H100 SXM, 989 TFLOPS dense BF16 (NVIDIA datasheet), NVLink 4 at 450 GB/s each way inside a node of 8, one
   400 Gb/s InfiniBand NDR card per GPU between nodes, as in a DGX H100. Models: HunyuanVideo (hidden 3,072 = 24 heads
   of 128), Wan 2.1 14B (5,120 = 40 heads of 128), Llama 3.1 70B (64 query heads, 8 K/V heads, 128 wide). Ulysses:
   DeepSpeed-Ulysses. Ring: ring attention with a send and a receive at each step, as in ring-flash-attention, and its
   zigzag layout. Ulysses + Ring: USP. The attention kernel's efficiency, the jitter and the relaunch time are assumptions. */
const D = 128, FLOPS = 989e12, MFU = 0.55, F = FLOPS * MFU, NV = 450e9 * 0.8, IB = 50e9 * 0.8, PER = 8;
const LAT = 15e-6, A2A = 30e-6, KOV = 10e-6, RESTART = 20, WORK = 4000;
const MODELS = {
  hy: { H: 24, KV: 24, causal: false, name: L("the 24-head video DiT", "24 头的视频 DiT") },
  wan: { H: 40, KV: 40, causal: false, name: L("the 40-head video DiT", "40 头的视频 DiT") },
  llama: { H: 64, KV: 8, causal: true, name: L("Llama 3.1 70B", "Llama 3.1 70B") } };
const ms = s => !isFinite(s) ? "—" : (s * 1000).toFixed(s < 0.001 ? 2 : s < 0.01 ? 1 : 0) + " ms";
const MB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e7 ? Math.round(b / 1e6) + " MB" : (b / 1e6).toFixed(1) + " MB";
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","), hds = n => n + (n === 1 ? " head" : " heads");
const kpos = n => n >= 1024 ? Math.round(n / 1024) + "k" : String(n);

/* the layout of one setting and its back-of-envelope: u GPUs share the heads (Ulysses), r groups pass K/V blocks (Ring) */
function plan(p) {
  const m = MODELS[p.model], N = p.gpus, S = p.seq;
  const u = p.strategy === "ring" ? 1 : p.strategy === "ulysses" ? N : Math.min(PER, N), r = N / u;
  const hlo = Math.floor(m.H / u), extra = m.H % u, hq = hlo + (extra ? 1 : 0), heads = j => hlo + (j < extra ? 1 : 0);
  const hk = u === 1 ? m.KV : Math.max(1, Math.ceil(m.KV / u));   // more GPUs than K/V heads: each gets a copy of the one it needs
  const Sr = S / r, zig = p.layout === "zigzag" && m.causal;
  /* all-to-all: what the GPU with the most heads receives; with more than 8 in the group, most peers sit in other nodes */
  const share = (u - 1) / u, ibFrac = u > PER ? (u - PER) / (u - 1) : 0;
  const a2a = b => u === 1 ? 0 : Math.max(b * ibFrac / IB, b * (1 - ibFrac) / NV) + A2A;
  const bytesA = u === 1 ? 0 : Sr * D * 2 * (hq + 2 * hk) * share, bytesO = u === 1 ? 0 : Sr * D * 2 * hq * share;
  /* ring: a K/V block of Sr positions passes r - 1 times; a hop between nodes goes over InfiniBand */
  const blk = 2 * Sr * hk * D * 2, anyIB = r > 1 && (u > 1 || N > PER);
  const hopIB = k => r > 1 && (u > 1 || Math.floor(k / PER) !== Math.floor(((k + 1) % N) / PER));
  const hop = k => blk / (hopIB(k) ? IB : NV) + LAT, x = r > 1 ? blk / (anyIB ? IB : NV) + LAT : 0;
  const cFull = h => 4 * Sr * Sr * h * D / F;   // QKᵀ and PV for one block of queries against one block of keys
  /* the causal mask: a block of keys after the queries is skipped, the diagonal is half; zigzag gives every pair half */
  const wt = (k, src) => !m.causal ? 1 : zig ? 0.5 : src < k ? 1 : src === k ? 0.5 : 0;
  const wmax = t => !m.causal ? 1 : zig ? 0.5 : t === 0 ? 0.5 : 1;   // the busiest GPU's share of a block at step t
  const c = cFull(hq) + KOV;
  let ring = 0; for (let t = 0; t < r; t++) ring += t < r - 1 ? Math.max(c * wmax(t), x) : c * wmax(t);
  const tA = a2a(bytesA), tO = a2a(bytesO), T = tA + ring + tO, mathAvg = 4 * S * S * m.H * D * (m.causal ? 0.5 : 1) / F / N + KOV * (m.causal && !zig && r > 1 ? (r + 1) / 2 : r);
  const nl = Math.min(8, N), lanes = [...new Set(Array.from({ length: nl }, (_, i) => Math.round(i * (N - 1) / Math.max(1, nl - 1))))];
  return { m, N, S, u, r, hlo, extra, hq, heads, hk, Sr, zig, tA, tO, bytesA, bytesO, blk, anyIB, hop, x, cFull, c, wt, wmax, ring, T, mathAvg,
    busy: mathAvg / T, bytes: bytesA + bytesO + (r - 1) * blk, uneven: extra > 0, lanes };
}
const linkName = P => P.anyIB ? L("40 GB/s InfiniBand", "40 GB/s 的 InfiniBand") : L("360 GB/s NVLink", "360 GB/s 的 NVLink");

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const GT = new Float64Array(4096); for (let i = 0; i < 4096; i++) GT[i] = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const gauss = () => GT[(R() * 4096) | 0];   // normal draws from a table: a ring layer needs a couple of thousand
  const S = { t: 0, goal: 0, p: p0, plan: plan(p0), cfg: 0, mode: "run", downEnd: 0, downStart: 0, recs: [], cur: null, last: null, ghost: null, n: 0, prev: null };

  /* one layer: the all-to-all in, r steps of block math while K/V blocks go around each ring, the all-to-all out.
     Each GPU's kernels and each link run a little faster or slower from layer to layer. */
  function runLayer() {
    const P = S.plan, N = P.N, u = P.u, r = P.r, cm = !P.m.causal ? 0 : P.zig ? 2 : 1;
    const tA = u > 1 ? P.tA * Math.exp(0.05 * gauss()) : 0, tO = u > 1 ? P.tO * Math.exp(0.05 * gauss()) : 0;
    const CS = new Float64Array(N * r * 2), XS = new Float64Array(N * r * 2), math = new Float64Array(N), gEnd = new Float64Array(r);
    const st = new Float64Array(r), ce = new Float64Array(r), sd = new Float64Array(r), nx = new Float64Array(r), cg = new Float64Array(r), hopT = new Float64Array(r);
    for (let j = 0; j < u; j++) {   // one ring for each Ulysses rank j, through GPU k*u + j of every group k
      const h = P.heads(j), cf = h ? P.cFull(h) : 0;
      for (let k = 0; k < r; k++) { cg[k] = cf * Math.exp(0.03 * gauss()); hopT[k] = r > 1 ? P.hop(k) * Math.exp(0.05 * gauss()) : 0; }
      st.fill(tA);
      for (let t = 0; t < r; t++) {
        for (let k = 0; k < r; k++) {
          const src = (k - t + r) % r, w = cm === 0 ? 1 : cm === 2 ? 0.5 : src < k ? 1 : src === k ? 0.5 : 0;
          const c = w > 0 && h ? w * cg[k] + KOV : 0, g = k * u + j, i = (g * r + t) * 2;
          ce[k] = st[k] + c; math[g] += c; CS[i] = st[k]; CS[i + 1] = ce[k];
        }
        if (t < r - 1) {   // each GPU sends the block it holds to the next and receives one from the last; the step ends when both are done
          for (let k = 0; k < r; k++) { const s0 = Math.max(st[k], st[(k + 1) % r]), i = ((k * u + j) * r + t) * 2; sd[k] = s0 + hopT[k]; XS[i] = s0; XS[i + 1] = sd[k]; }
          for (let k = 0; k < r; k++) nx[k] = Math.max(ce[k], sd[k], sd[(k - 1 + r) % r]);
        } else for (let k = 0; k < r; k++) nx[k] = ce[k];
        st.set(nx);
      }
      for (let k = 0; k < r; k++) if (st[k] > gEnd[k]) gEnd[k] = st[k];
    }
    let end = 0; for (let k = 0; k < r; k++) end = Math.max(end, gEnd[k] + tO);
    let mx = 0, sum = 0; for (let g = 0; g < N; g++) { sum += math[g]; if (math[g] > mx) mx = math[g]; }
    return { cfg: S.cfg, t0: S.t, end, tA, tO, gEnd, CS, XS, N, u, r, lanes: P.lanes, heads: P.lanes.map(g => P.heads(g % u)), math: mx, avg: sum / N, bytes: P.bytes };
  }
  function measure() {
    const win = []; for (let i = S.recs.length - 1; i >= 0 && win.length < 20; i--) if (S.recs[i].cfg === S.cfg) win.push(S.recs[i]);
    const has = win.length > 0, avg = k => has ? win.reduce((a, r) => a + r[k], 0) / win.length : NaN;
    const layer = avg("end"), math = avg("math"), mean = avg("avg");
    return { has, layer, math, mean, busy: mean / layer, wait: layer - math, bytes: avg("bytes") };
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let work = 0;
      const keep = c => { S.recs.push({ cfg: c.cfg, end: c.end, math: c.math, avg: c.avg, bytes: c.bytes }); if (S.recs.length > 40) S.recs.shift(); };
      while (S.t < target) {
        if (S.mode !== "run") { if (S.downEnd > target) { S.t = target; break; } S.t = S.downEnd; S.mode = "run"; continue; }
        if (!S.cur) {
          /* a frame simulates at most WORK blocks; at top speed with short layers, the rest of the frame's layers repeat the last one */
          if (work > WORK && S.last && S.last.cfg === S.cfg) {
            const n = Math.floor((target - S.t) / S.last.end);
            if (n > 0) { S.t += n * S.last.end; for (let i = 0; i < Math.min(n, 20); i++) keep(S.last); S.n += n; }
          }
          S.cur = runLayer(); work += S.cur.N * S.cur.r;
        }
        const end = S.cur.t0 + S.cur.end;
        if (end > target) { S.t = target; break; }
        S.t = end; keep(S.cur); S.last = S.cur; S.cur = null; S.n++;
      }
    },
    set(p, id) {
      if (S.mode === "run") { const m = measure(); if (m.has) S.prev = m; }
      if (S.last) S.ghost = S.last;
      S.p = p; S.plan = plan(p); S.cfg++;
      if (id === "seq") return;   // the next request is longer or shorter: the job keeps running, and the layer in flight finishes as it was
      S.cur = null; S.last = null;
      S.mode = "restart"; S.downStart = S.t; S.downEnd = S.t + RESTART;   // a new model, layout or GPU count relaunches the job
    },
    view() {
      const m = measure(), down = S.mode !== "run", P = S.plan, imb = m.math / m.mean, exposed = m.wait / m.layer;
      const mode = !m.has ? "none" : imb > 1.12 ? (P.uneven ? "uneven" : "skew") : exposed > 0.25 ? "exposed" : "good";
      return Object.assign(m, { S, P, down, mode, imb, exposed, prev: S.prev });
    }
  };
}

const LAB = {
  makeSim,
  lede: L("What moves between the GPUs when one long sequence is split across them? Here one attention layer of a video DiT, or of a language model reading a long prompt, runs on many GPUs, layer after layer. Each GPU starts with a slice of the positions. Ulysses trades them for a share of the heads, and Ring passes blocks of keys and values from GPU to GPU. Pick a question below or change anything on the left. A new model, layout or GPU count relaunches the job, as it would for real, and every change is marked on the curve at the bottom.",
    "把一条很长的序列切到多张卡上，卡之间要传什么？这里视频 DiT 的一个注意力层，或者语言模型读长 prompt 时的一个注意力层，跑在很多张 GPU 上，一层接一层。每张卡开始时拿着一段位置。Ulysses 把它们换成一部分头，Ring 则让 key 和 value 的块在卡之间一张张传过去。选下面一个问题，或者随意改左边的设置。换模型、换切法或换卡数，都会像真实任务那样重新启动，每次改动都标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch between Ulysses and Ring on the left and watch the lanes in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边切换 Ulysses 和 Ring，看放大图里每张卡的那一行。"),
  flowTitle: L("THE WHOLE JOB · ONE ATTENTION LAYER ON EVERY GPU", "整个任务 · 每张 GPU 上的一个注意力层"),
  enter: "attn",
  speed: 4,
  settle: 3,
  controls: [
    { id: "model", type: "select", label: L("Model", "模型"), short: L("the model", "模型"), value: "hy",
      options: [["hy", L("Video DiT · 24 heads", "视频 DiT · 24 个头")], ["wan", L("Video DiT · 40 heads", "视频 DiT · 40 个头")], ["llama", L("Llama 3.1 70B prefill", "Llama 3.1 70B 预填充")]],
      hint: p => (p.model === "llama" ? L("64 query heads share 8 K/V heads, and a causal mask lets each query see only earlier positions.", "64 个查询头共用 8 个 K/V 头，因果掩码让每个查询只看前面的位置。")
        : L(`${MODELS[p.model].H} heads of 128 with full attention, shaped like ${p.model === "hy" ? "HunyuanVideo" : "Wan 2.1 14B"}.`, `${MODELS[p.model].H} 个 128 宽的头，全注意力，形状同 ${p.model === "hy" ? "HunyuanVideo" : "Wan 2.1 14B"}。`))
        + L(" A new model is a redeploy.", "换模型要重新部署。") },
    { id: "strategy", type: "seg", label: L("Split attention with", "注意力怎么切"), short: L("the split", "切法"), value: "ulysses", heavy: "ring",
      options: [["ulysses", "Ulysses"], ["ring", "Ring"], ["hybrid", L("Ulysses + Ring", "Ulysses + Ring")]],
      hint: p => (p.strategy === "ulysses" ? L(`All-to-alls give each GPU every position for ${MODELS[p.model].H} ÷ ${p.gpus} of the heads.`, `all-to-all 让每张卡拿到全部位置、${MODELS[p.model].H} ÷ ${p.gpus} 个头。`)
        : p.strategy === "ring" ? L(`Queries stay put, and K/V blocks go around a ring of ${p.gpus} GPUs.`, `查询留在原地，K/V 块沿 ${p.gpus} 张卡的环传一圈。`)
        : p.gpus > PER ? L(`Ulysses inside each node of 8, and a ring across the ${p.gpus / PER} nodes.`, `每台机器的 8 张卡内用 Ulysses，${p.gpus / PER} 台机器之间用 Ring。`) : L("On one node this is plain Ulysses.", "只有一台机器时，这就是 Ulysses。"))
        + L(" A new split relaunches the job.", "换切法要重启任务。") },
    { id: "gpus", type: "seg", label: L("GPUs", "GPU 数"), short: L("the GPU count", "卡数"), value: 8, options: [[8, "8"], [16, "16"], [32, "32"]],
      hint: p => (p.gpus === PER ? L("One node, so every transfer goes over NVLink at 450 GB/s each way.", "一台机器，所有传输都走 NVLink，单向 450 GB/s。")
        : L(`${p.gpus / PER} nodes of 8, joined by InfiniBand at 50 GB/s per GPU.`, `${p.gpus / PER} 台机器，每台 8 张卡，机器之间每张卡 50 GB/s 的 InfiniBand。`)) + L(" The job relaunches.", "任务要重启。") },
    { id: "seq", type: "seg", label: L("Sequence length", "序列长度"), short: L("the sequence length", "序列长度"), value: 131072, heavy: 32768,
      options: [[32768, "32k"], [131072, "128k"], [524288, "512k"]],
      hint: p => (p.model === "llama" ? (p.seq > 131072 ? L("Longer than Llama 3.1's 128k context, as for a long-context variant.", "超过 Llama 3.1 的 128k 上下文，相当于长上下文版本。") : L(`A prompt of ${num(p.seq)} tokens.`, `一个 ${num(p.seq)} token 的 prompt。`))
        : L(`${num(p.seq)} patches. A 5-second 720p clip in HunyuanVideo has about 119,000.`, `${num(p.seq)} 个 patch。HunyuanVideo 里一段 5 秒的 720p 视频约 119,000 个。`)) + L(" The next request has this length, so nothing restarts.", "下一个请求就是这个长度，不用重启。") },
    { id: "layout", type: "seg", label: L("Positions on each GPU", "每张卡上的位置"), short: L("the layout", "位置排法"), value: "contig", options: [["contig", L("Contiguous", "连续一段")], ["zigzag", L("Zigzag", "之字形")]],
      hint: p => (p.layout === "zigzag" ? L("Each GPU holds a slice from the front and its mirror from the back.", "每张卡拿前面一段，再拿后面对称的一段。") : L("Each GPU holds one contiguous slice.", "每张卡拿连续的一段。"))
        + L(" It matters only for a ring with a causal mask. The job relaunches.", "只在有因果掩码的环上起作用。任务要重启。") }],
  questions: [
    { k: L("UNEVEN HEADS", "头数分不匀"), q: L("Why does Ulysses stall when the heads don't divide across the GPUs?", "头数不能被卡数整除时，Ulysses 为什么会卡住？"),
      set: { model: "hy", strategy: "ulysses", gpus: 16, seq: 131072, layout: "contig" }, speed: 4,
      try: L("A video DiT with 24 heads runs Ulysses on 16 GPUs. In the close-up, some GPUs get two heads and some one. Switch to Ulysses + Ring, wait for the relaunch, and watch the layer time. Then try 32 GPUs.",
        "一个 24 头的视频 DiT 在 16 张卡上跑 Ulysses。放大图里，有的卡分到两个头，有的只有一个。把切法改成 Ulysses + Ring，等重启完，看这一层的用时。然后试试 32 张卡。"),
      ans: p => { const q = Object.assign({}, p, { model: "hy", seq: 131072 }), a = plan(Object.assign({}, q, { strategy: "ulysses", gpus: 16 })), b = plan(Object.assign({}, q, { strategy: "hybrid", gpus: 16 })), c = plan(Object.assign({}, q, { strategy: "hybrid", gpus: 32 }));
        return L(`Ulysses gives each GPU every position for some of the heads, so 24 heads on 16 GPUs leave eight GPUs with two heads and eight with one. The ones with one head finish early and wait, so the layer takes about ${ms(a.T)}, as long as if every GPU had two, and the GPUs do math only ${Math.round(a.busy * 100)}% of the time. Run Ulysses inside each node instead, where 8 GPUs take 3 heads each, and pass K/V blocks around a ring between the 2 nodes. A block takes ${ms(b.c)} of math and its transfer only ${ms(b.x)}, so the transfer stays hidden and the layer drops to about ${ms(b.T)}. On 32 GPUs plain Ulysses would leave 8 GPUs with no head at all, but the hybrid just gets a longer ring, about ${ms(c.T)}. So check that the heads divide by the Ulysses group, and let a ring cover the rest.`,
          `Ulysses 让每张卡拿到全部位置、一部分头，所以 24 个头分到 16 张卡上，8 张卡各两个头，另 8 张各一个。只有一个头的卡早早算完，只能干等，这一层要约 ${ms(a.T)}，和每张卡都算两个头一样长，GPU 只有 ${Math.round(a.busy * 100)}% 的时间在算。改成每台机器内用 Ulysses，8 张卡各分 3 个头，两台机器之间用环传 K/V 块。一块的计算要 ${ms(b.c)}，传输只要 ${ms(b.x)}，传输藏得住，这一层降到约 ${ms(b.T)}。到 32 张卡，单用 Ulysses 会有 8 张卡一个头都分不到，混合切法只是环变长了，约 ${ms(c.T)}。所以先看头数能不能被 Ulysses 组整除，剩下的交给环。`); },
      checks: [{ run: 30, expect: v => v.mode === "uneven" && v.busy < 0.8, says: "24 heads on 16 GPUs leave half of them with one head, and the GPUs do math about 65% of the time",
        then: { set: { strategy: "hybrid" }, run: 40, expect: v => v.mode === "good" && v.layer < 0.8 * v.prev.layer, says: "Ulysses inside each node and a ring between the two nodes bring the layer from about 37 to 26 ms",
          then: { set: { gpus: 32 }, run: 40, expect: v => v.mode === "good" && v.layer < 0.6 * v.prev.layer, says: "on 32 GPUs the hybrid's ring gets longer and the layer drops to about 13 ms" } } }] },
    { k: L("HIDING THE TRANSFER", "藏起传输"), q: L("When does Ring hide its transfers behind the math?", "Ring 什么时候能把传输藏在计算后面？"),
      set: { model: "hy", strategy: "ring", gpus: 8, seq: 131072, layout: "contig" }, speed: 4,
      try: L("Ring runs on one node of 8 GPUs, and each K/V block crosses NVLink while the GPU works on the last one. Set the GPUs to 32, so the ring crosses InfiniBand between nodes, and watch the layer time after the relaunch. Then make the sequence 512k.",
        "Ring 跑在一台机器的 8 张卡上，每个 K/V 块在卡算上一块时走 NVLink 传过来。把卡数调到 32，环就要跨机器走 InfiniBand，重启后看这一层的用时。然后把序列调到 512k。"),
      ans: p => { const q = Object.assign({}, p, { model: "hy", strategy: "ring" }), a = plan(Object.assign({}, q, { gpus: 8, seq: 131072 })), b = plan(Object.assign({}, q, { gpus: 32, seq: 131072 })), c = plan(Object.assign({}, q, { gpus: 32, seq: 524288 }));
        return L(`On 8 GPUs each one holds ${num(a.Sr)} positions, so a block takes ${ms(a.c)} of math, and the next K/V block, ${MB(a.blk)}, crosses NVLink in ${ms(a.x)}. On 32 GPUs the blocks shrink to ${num(b.Sr)} positions. The math on a block falls with the square of its length, to ${ms(b.c)}, but the transfer falls only in proportion, and some hops now cross InfiniBand at 40 GB/s, ${ms(b.x)}. Every step waits for the slowest hop, so four times the GPUs only bring the layer from about ${ms(a.T)} to ${ms(b.T)}. A longer sequence makes the blocks bigger again. At 512k a block has ${ms(c.c)} of math against ${ms(c.x)} of transfer, and the ring is back to computing. Ring pays off when a block's math takes longer than its transfer, so compare the two before you add GPUs.`,
          `8 张卡时每张拿 ${num(a.Sr)} 个位置，一块的计算要 ${ms(a.c)}，下一个 K/V 块 ${MB(a.blk)}，走 NVLink 只要 ${ms(a.x)}。到 32 张卡，块缩到 ${num(b.Sr)} 个位置。一块的计算量随长度的平方下降，只剩 ${ms(b.c)}；传输只按比例下降，而且有几跳要走 40 GB/s 的 InfiniBand，要 ${ms(b.x)}。每一步都要等最慢的那一跳，所以卡数翻了四倍，这一层只从约 ${ms(a.T)} 降到 ${ms(b.T)}。序列更长，块又变大了。到 512k，一块有 ${ms(c.c)} 的计算，传输是 ${ms(c.x)}，环又回到了一直在算的状态。一块的计算比它的传输更久，Ring 才划算，所以加卡之前先比一比这两个数。`); },
      checks: [{ run: 30, expect: v => v.mode === "good" && v.exposed < 0.1, says: "on one node every K/V block arrives while the GPU is still computing, about 51 ms a layer",
        then: { set: { gpus: 32 }, run: 40, expect: v => v.mode === "exposed" && v.layer > 0.6 * v.prev.layer, says: "on 32 GPUs the blocks cross InfiniBand and the layer only drops to about 42 ms",
          then: { set: { seq: 524288 }, run: 40, expect: v => v.mode === "good" && v.exposed < 0.1, says: "at 512k each block's math hides its transfer again" } } }] },
    { k: L("THE CAUSAL MASK", "因果掩码"), q: L("Why does Ring leave GPUs idle on a causal prefill?", "为什么在因果预填充上，Ring 会让卡闲着？"),
      set: { model: "llama", strategy: "ring", gpus: 8, seq: 131072, layout: "contig" }, speed: 4,
      try: L("Llama 3.1 70B reads a 128k prompt with Ring on 8 GPUs, each holding a contiguous slice. Compare the lanes from GPU 0 to GPU 7 in the close-up. Switch the positions to zigzag, then try Ulysses.",
        "Llama 3.1 70B 在 8 张卡上用 Ring 读一个 128k 的 prompt，每张卡拿连续的一段。在放大图里从 GPU 0 看到 GPU 7。把位置排法改成之字形，再试试 Ulysses。"),
      ans: p => { const q = Object.assign({}, p, { model: "llama", gpus: 8, seq: 131072 }), a = plan(Object.assign({}, q, { strategy: "ring", layout: "contig" })), b = plan(Object.assign({}, q, { strategy: "ring", layout: "zigzag" })), c = plan(Object.assign({}, q, { strategy: "ulysses" }));
        return L(`The causal mask lets each query see only earlier positions. With contiguous slices, GPU 0's queries see only their own block while GPU 7's see all 8, so every step after the first waits for the last GPU. The layer takes about ${ms(a.T)}, and the GPUs do math only ${Math.round(a.busy * 100)}% of the time. Zigzag gives each GPU one slice from the front and its mirror from the back, so every GPU has half a block of work at every step, and the layer drops to about ${ms(b.T)}. Ulysses doesn't have this problem, because each GPU holds every position for ${c.hq} of the 64 heads, so the mask halves everyone's work alike, about ${ms(c.T)}. Its all-to-alls stay small too, since the 64 query heads share 8 K/V heads. With a causal mask, check how the work is spread across the GPUs before you look at the links.`,
          `因果掩码让每个查询只能看前面的位置。按连续切分，GPU 0 的查询只看自己那一块，GPU 7 的要看全部 8 块，所以第一步之后的每一步都在等最后那张卡。这一层要约 ${ms(a.T)}，GPU 只有 ${Math.round(a.busy * 100)}% 的时间在算。之字形让每张卡拿前面一段和后面对称的一段，每一步每张卡都有半块的活，这一层降到约 ${ms(b.T)}。Ulysses 没有这个问题，因为每张卡拿的是 64 个头里 ${c.hq} 个头的全部位置，掩码让每张卡的活同样减半，约 ${ms(c.T)}。它的 all-to-all 也不大，因为 64 个查询头只共用 8 个 K/V 头。有因果掩码时，先看活在卡之间分得匀不匀，再去看链路。`); },
      checks: [{ run: 30, expect: v => v.mode === "skew" && v.busy < 0.6, says: "with contiguous slices the last GPU sets the pace, and the GPUs do math about 54% of the time",
        then: { set: { layout: "zigzag" }, run: 40, expect: v => v.mode === "good" && v.layer < 0.6 * v.prev.layer, says: "zigzag gives every GPU half a block per step, and the layer drops from about 120 to 67 ms",
          then: { set: { strategy: "ulysses" }, run: 40, expect: v => v.mode === "good" && Math.abs(v.layer / v.prev.layer - 1) < 0.1, says: "Ulysses halves every GPU's work alike and takes about as long, about 69 ms" } } }] }],

  probe: (v, p) => ({ layer: +(v.layer * 1000).toFixed(2), before: v.prev ? +(v.prev.layer * 1000).toFixed(2) : "-", mode: v.mode, busy: Math.round(v.busy * 100), math: +(v.math * 1000).toFixed(2), wait: +(v.wait * 1000).toFixed(2), imb: +(v.imb || 0).toFixed(2) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, P = v.P, F = { init: {}, gather: {}, attn: {}, moe: {}, bwd: {}, sync: {} };
    F.init.text = v.down ? L(`relaunching\n${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重启中\n还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`${p.gpus} GPUs\n${p.gpus / PER} node${p.gpus > PER ? "s" : ""}`, `${p.gpus} 张卡\n${p.gpus / PER} 台机器`);
    F.gather.text = L("every GPU\nholds all\nthe weights", "每张卡\n都有全部\n权重");
    /* every GPU as a dot: computing, in an all-to-all, or waiting, at this moment of the layer in flight */
    const st = v.down ? null : S.cur || S.last, dots = []; let busy = 0;
    if (st) {
      const now = S.cur ? S.t - st.t0 : st.end;
      for (let g = 0; g < st.N; g++) {
        const k = Math.floor(g / st.u); let s = 4;
        if (st.u > 1 && (now < st.tA || (now >= st.gEnd[k] && now < st.gEnd[k] + st.tO))) s = 1;
        else for (let t = 0; t < st.r; t++) { const i = (g * st.r + t) * 2; if (now >= st.CS[i] && now < st.CS[i + 1]) { s = 0; busy++; break; } }
        dots.push(["g" + g, s]);
      }
    }
    F.attn = { dots, count: busy };
    F.moe.text = L("dense MLP\non each GPU's\nown positions", "稠密 MLP\n各算各的\n位置");
    F.bwd.text = L("inference\nno backward", "推理\n没有反向");
    F.sync.text = L("no gradients\nto sync", "没有梯度\n要同步");
    return F;
  },
  verdict(v, p) {
    const S = v.S, P = v.P, pc = Math.round(v.busy * 100);
    if (v.down) return { head: L("Relaunching with the new setting", "换上新设置重启中"), cls: "warn", hot: "init",
      text: L(`The job reloads the model and splits the sequence the new way, so no layers run for about ${RESTART} s.`, `任务重新加载模型，按新的方式切分序列，大约 ${RESTART} 秒里没有层在跑。`) };
    if (!v.has) return { head: L("Starting", "启动中"), cls: "warn", hot: "attn", text: L("The first layer is running.", "第一层正在跑。") };
    if (v.mode === "uneven") return { head: L("The heads don't divide across the GPUs", "头数在卡之间分不匀"), cls: "bad", hot: "attn",
      text: P.hlo === 0 ? L(`${P.m.H} heads on ${P.u} GPUs leave ${P.u - P.m.H} GPUs with no head at all, so they only wait, and the GPUs do math ${pc}% of the time.`, `${P.m.H} 个头分到 ${P.u} 张卡，有 ${P.u - P.m.H} 张卡一个头也没有，只能干等，GPU 只有 ${pc}% 的时间在算。`)
        : L(`${P.m.H} heads on ${P.u} GPUs leave some with ${P.hq} heads and the rest with ${P.hlo}, so the rest wait, and the GPUs do math ${pc}% of the time.`, `${P.m.H} 个头分到 ${P.u} 张卡，有的卡 ${P.hq} 个头，其余 ${P.hlo} 个，其余的卡只能等，GPU 只有 ${pc}% 的时间在算。`) };
    if (v.mode === "skew") return { head: P.u > 1 ? L("The last node does most of the work", "最后一台机器干了大部分活") : L("The last GPU does most of the work", "最后一张卡干了大部分活"), cls: "warn", hot: "attn",
      text: L(`With a causal mask and contiguous slices, the last ${P.u > 1 ? "node's" : "GPU's"} queries see every earlier block and the first ${P.u > 1 ? "node's" : "GPU's"} only their own, so every step waits, and the GPUs do math ${pc}% of the time.`,
        `有因果掩码又按连续切分，最后一${P.u > 1 ? "台机器" : "张卡"}的查询要看前面所有块，第一${P.u > 1 ? "台机器" : "张卡"}的只看自己那块，每一步都要等，GPU 只有 ${pc}% 的时间在算。`) };
    if (v.mode === "exposed") return P.r > 1 && P.x > P.c * P.wmax(1) ? { head: L("The transfers aren't hidden", "传输没藏住"), cls: "bad", hot: "attn",
      text: L(`A K/V block takes ${ms(P.x)} to cross ${linkName(P)}, longer than the ${ms(P.c * P.wmax(1))} of math on it, so every step waits for the link.`, `一个 K/V 块走 ${linkName(P)} 要 ${ms(P.x)}，比在它上面算的 ${ms(P.c * P.wmax(1))} 还久，每一步都在等链路。`) }
      : { head: L("The all-to-alls take a big share", "all-to-all 占了一大块"), cls: "warn", hot: "attn",
        text: L(`The two all-to-alls take about ${ms(P.tA + P.tO)} of the ${ms(v.layer)} layer, and no math runs while they do.`, `两次 all-to-all 占了 ${ms(v.layer)} 里的约 ${ms(P.tA + P.tO)}，这段时间里没有计算。`) };
    return { head: L("The GPUs are busy with attention math", "GPU 都在算注意力"), cls: "good", hot: "attn",
      text: P.r > 1 ? L(`Each K/V block arrives while the GPU is still working on the last one, so the busiest GPU waits only ${ms(v.wait)} a layer.`, `每个 K/V 块都在卡还算着上一块时就到了，最忙的那张卡每层只等 ${ms(v.wait)}。`)
        : L(`Every GPU has ${P.hq} heads, and the busiest one waits only ${ms(v.wait)} a layer, on the all-to-alls.`, `每张卡 ${P.hq} 个头，最忙的那张每层只在 all-to-all 上等 ${ms(v.wait)}。`) };
  },
  metrics(v, p) {
    const P = v.P;
    return [
      [L("Attention layer", "注意力层用时"), ms(v.layer), v.prev ? L(`${ms(v.prev.layer)} before your change`, `改动前 ${ms(v.prev.layer)}`) : L("transfers, math and waits", "传输、计算和等待")],
      [L("GPU time on math", "GPU 在算的时间"), isFinite(v.busy) ? Math.round(v.busy * 100) + "%" : "—", L(`busiest GPU ${ms(v.math)} · mean ${ms(v.mean)}`, `最忙的卡 ${ms(v.math)} · 平均 ${ms(v.mean)}`)],
      [L("Busiest GPU waits", "最忙的卡在等"), isFinite(v.wait) ? ms(Math.max(0, v.wait)) : "—",
        P.r === 1 ? L("on the two all-to-alls", "等两次 all-to-all") : P.u > 1 ? L(`all-to-alls and ${P.r} ring steps`, `all-to-all 和 ${P.r} 步环`) : L(`${P.r} steps · a K/V block takes ${ms(P.x)}`, `${P.r} 步 · 一个 K/V 块 ${ms(P.x)}`)],
      [L("Moved per GPU", "每张卡每层传"), isFinite(v.bytes) ? MB(v.bytes) : "—",
        P.r === 1 ? L("Q, K, V in and the output back", "Q、K、V 进来，输出回去") : P.u > 1 ? L(`all-to-alls + ${P.r - 1} K/V blocks`, `all-to-all + ${P.r - 1} 个 K/V 块`) : L(`${P.r - 1} K/V blocks of ${MB(P.blk)}`, `${P.r - 1} 个 ${MB(P.blk)} 的 K/V 块`)]];
  },
  formula(p, v) {
    const P = plan(p), m = P.m, out = [];
    const grp = [P.u > 1 ? L(`Ulysses over ${P.u}`, `${P.u} 张卡的 Ulysses`) : "", P.r > 1 ? L(`a ring of ${P.r}`, `${P.r} 站的环`) : ""].filter(Boolean).join(" · ");
    out.push(L(`${num(P.S)} positions on ${P.N} GPUs · ${grp}`, `${num(P.S)} 个位置，${P.N} 张卡 · ${grp}`));
    if (P.u > 1) {
      out.push(L(`heads per GPU = ${m.H} ÷ ${P.u} = ${+(m.H / P.u).toFixed(2)}${P.uneven ? ` → ${P.hq} on some, ${P.hlo} on the rest` : ""} · K/V heads ${P.hk}`, `每张卡的头 = ${m.H} ÷ ${P.u} = ${+(m.H / P.u).toFixed(2)}${P.uneven ? ` → 有的 ${P.hq} 个，其余 ${P.hlo} 个` : ""} · K/V 头 ${P.hk} 个`));
      out.push(L(`all-to-all in = ${num(P.Sr)} × 128 × 2 B × (${P.hq} + 2 × ${P.hk}) × ${P.u - 1}/${P.u} = ${MB(P.bytesA)} → ${ms(P.tA)}, out ${ms(P.tO)}`, `all-to-all 进 = ${num(P.Sr)} × 128 × 2 B × (${P.hq} + 2 × ${P.hk}) × ${P.u - 1}/${P.u} = ${MB(P.bytesA)} → ${ms(P.tA)}，出 ${ms(P.tO)}`));
    }
    out.push(L(`${P.r > 1 ? "one block" : "attention"} = 4 × ${num(P.Sr)}² × ${hds(P.hq)} × 128 ÷ (989 TFLOPS × 55%) = ${ms(P.c)}${m.causal ? " before the mask" : ""}`, `${P.r > 1 ? "一块" : "注意力"} = 4 × ${num(P.Sr)}² × ${P.hq} 个头 × 128 ÷ (989 TFLOPS × 55%) = ${ms(P.c)}${m.causal ? "（未计掩码）" : ""}`));
    if (P.r > 1) out.push(L(`K/V block = 2 × ${num(P.Sr)} × ${hds(P.hk)} × 128 × 2 B = ${MB(P.blk)} ÷ ${P.anyIB ? "40 GB/s InfiniBand" : "360 GB/s NVLink"} = ${ms(P.x)}`, `K/V 块 = 2 × ${num(P.Sr)} × ${P.hk} 个头 × 128 × 2 B = ${MB(P.blk)} ÷ ${P.anyIB ? "40 GB/s InfiniBand" : "360 GB/s NVLink"} = ${ms(P.x)}`));
    const mid = P.r === 1 ? ms(P.ring) : m.causal && !P.zig ? L(`${P.r} steps paced by the last ${P.u > 1 ? "node" : "GPU"}'s full blocks`, `${P.r} 步，按最后一${P.u > 1 ? "台机器" : "张卡"}的整块走`) : L(`${P.r} steps of max(${ms(P.c * P.wmax(1))}, ${ms(P.x)})`, `${P.r} 步，每步 max(${ms(P.c * P.wmax(1))}, ${ms(P.x)})`);
    out.push(L(`layer ≈ ${P.u > 1 ? ms(P.tA) + " + " : ""}${mid}${P.u > 1 ? " + " + ms(P.tO) : ""} = ${ms(P.T)}`, `整层 ≈ ${P.u > 1 ? ms(P.tA) + " + " : ""}${mid}${P.u > 1 ? " + " + ms(P.tO) : ""} = ${ms(P.T)}`));
    out.push(L(`GPU time on math ≈ ${ms(P.mathAvg)} per GPU on average ÷ ${ms(P.T)} = ${Math.round(P.busy * 100)}%`, `GPU 在算的时间 ≈ 平均每张卡 ${ms(P.mathAvg)} ÷ ${ms(P.T)} = ${Math.round(P.busy * 100)}%`));
    return out.join("\n");
  },
  chart: {
    title: L("ATTENTION LAYER TIME IN MS, AND THE SHARE OF GPU TIME SPENT ON MATH", "注意力层用时（毫秒）与 GPU 在算的时间占比"), every: 0.5, span: 120, rightMax: 100,
    series: [
      { key: "layer", label: L("layer time", "这一层的用时"), color: "blue" },
      { key: "math", label: L("the busiest GPU's math alone", "只算最忙那张卡的计算"), color: "ink-3", dash: true },
      { key: "busy", label: L("GPU time on math, %", "GPU 在算的时间，%"), color: "orange", axis: "right" }],
    sample: v => v.down || !v.has ? { layer: undefined, math: undefined, busy: undefined } : { layer: v.layer * 1000, math: v.math * 1000, busy: v.busy * 100 }
  },
  zoom: {
    height: 212,
    caption: () => L("ZOOM INTO ATTENTION · ONE LAYER, GPU BY GPU, AS IT RUNS", "放大注意力 · 逐卡展开的一层，边跑边画"),
    note: (p, v) => L(`${Math.min(8, p.gpus)} of ${p.gpus} GPUs shown`, `显示 ${p.gpus} 张卡中的 ${Math.min(8, p.gpus)} 张`),
    legend: [["orange", L("all-to-all", "all-to-all")], ["blue", L("attention math, paler for half a block", "注意力计算，浅色是半块")], ["amber", L("a K/V block on the link", "链路上的 K/V 块")],
      ["line", L("waiting", "等待"), "hatch"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9 : 10.5, padL = small ? 42 : 60, W = w - padL - 10;
      const st = v.down ? null : S.cur || S.last, gh = S.ghost, now = st ? (st === S.cur ? S.t - st.t0 : st.end) : 0;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink2;
      const P = v.P, what = P.r === 1 ? L(`Ulysses · ${P.hq} head${P.hq > 1 ? "s" : ""} on the busiest GPU`, `Ulysses · 最忙的卡 ${P.hq} 个头`) : L(`${P.u > 1 ? "Ulysses + " : ""}Ring · ${P.r} steps, a block of ${kpos(P.Sr)} positions each`, `${P.u > 1 ? "Ulysses + " : ""}Ring · ${P.r} 步，每块 ${kpos(P.Sr)} 个位置`);
      g.fillText(K.clip(g, L(`One attention layer · ${what}`, `一个注意力层 · ${what}`), w - 8), 4, 11);
      const lanes = st ? st.lanes : P.lanes, nL = Math.max(1, lanes.length), lh = small ? 12 : 13, gap = small ? 6 : 5, y0 = 22, yL = i => y0 + i * (lh + gap), yA = yL(nL) + 8;
      let span = Math.max(st ? st.end : 0, gh ? gh.end : 0, P.T) * 1.04;
      const stp = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1].find(s => span / s <= (small ? 4 : 7)) || 1; span = Math.ceil(span / stp) * stp;
      const X = t => padL + W * clamp(t / span, 0, 1);
      g.strokeStyle = C.line; g.lineWidth = 1; g.font = `500 ${fs - .5}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let t = 0; t <= span + 1e-9; t += stp) { const x = X(t); g.beginPath(); g.moveTo(x, y0 - 3); g.lineTo(x, yL(nL) - gap + 2); g.stroke(); g.fillText(+(t * 1000).toFixed(1) + (t ? " ms" : ""), clamp(x, padL + 8, w - 24), yA + 4); }
      if (st) {
        const seg = (a, b, y, hh, col, alpha) => { if (b <= a) return; const fut = a >= now ? .28 : 1; g.globalAlpha = alpha * fut; g.fillStyle = col; g.fillRect(X(a), y, Math.max(1, X(b) - X(a) - (b - a > span / 200 ? 1 : 0)), hh); g.globalAlpha = 1; };
        lanes.forEach((gpu, li) => {
          const y = yL(li), k = Math.floor(gpu / st.u), hd = st.heads[li];
          g.textAlign = "right"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = st.u > 1 && hd === 0 ? C.red : C.ink2;
          g.fillText((small ? "G" : "GPU ") + gpu, padL - 6, y + lh - 3);
          const fin = st.u > 1 ? st.gEnd[k] + st.tO : st.gEnd[k];
          g.fillStyle = C.fill; g.fillRect(X(0), y, X(fin) - X(0), lh - 4);   // waiting, unless something is drawn over it
          g.strokeStyle = C.line2; g.beginPath(); for (let x = X(0) + 3; x < X(fin); x += 6) { g.moveTo(x, y + lh - 4); g.lineTo(Math.min(X(fin), x + (lh - 4) * .6), y); } g.stroke();
          if (st.u > 1) { seg(0, st.tA, y, lh - 4, C.orange, 1); seg(st.gEnd[k], st.gEnd[k] + st.tO, y, lh - 4, C.orange, 1); }
          for (let t = 0; t < st.r; t++) {
            const i = (gpu * st.r + t) * 2, a = st.CS[i], b = st.CS[i + 1], full = st.r === 1 || P.wt(k, (k - t + st.r) % st.r) >= 1;
            seg(a, b, y, lh - 4, full ? C.blue : C.blueSoft, 1);
            if (t < st.r - 1) seg(st.XS[i], st.XS[i + 1], y + lh - 3, 3, C.amber, 1);
          }
          if (st.u > 1 && !small && hd > 0 && X(st.gEnd[k]) - X(st.tA) > 50) { g.fillStyle = C.paper; g.textAlign = "left"; g.font = `600 8.5px Inter,system-ui,sans-serif`; g.fillText(L(hds(hd), `${hd} 个头`), X(st.tA) + 4, y + 8); }
        });
        if (st === S.cur) { const x = X(now); g.strokeStyle = C.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y0 - 5); g.lineTo(x, yL(nL) - gap + 2); g.stroke(); }
        g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(X(st.end), y0 - 5); g.lineTo(X(st.end), yL(nL) - gap + 2); g.stroke();
        g.fillStyle = C.ink; g.font = `700 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = X(st.end) > padL + W * .7 ? "right" : "left";
        g.fillText(L(`layer ${ms(st.end)}`, `整层 ${ms(st.end)}`), X(st.end) + (g.textAlign === "right" ? -5 : 5), yA + 18);
      }
      if (gh && (v.down || (st && Math.abs(X(gh.end) - X(st.end)) > 2))) {
        const x = X(gh.end); g.strokeStyle = C.ink3; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, y0 - 5); g.lineTo(x, yL(nL) - gap + 2); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.ink3; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = x > padL + W * .6 ? "right" : "left";
        g.fillText(L(`before your change ${ms(gh.end)}`, `改动前 ${ms(gh.end)}`), x + (g.textAlign === "right" ? -5 : 5), yA + 32);
      }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Relaunching with the new setting · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `换上新设置重启 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("The sequence is split by position", "序列按位置切开"), L("Each GPU starts with an equal slice of the positions, with every head. But every query has to meet every key it's allowed to see, and most of those keys sit on other GPUs, so something has to move.",
      "每张卡开始时拿着同样长的一段位置，带着全部的头。可每个查询都要和它能看的每个 key 碰面，而大多数 key 在别的卡上，所以总得有东西在卡之间搬。")],
    [L("Ulysses moves heads", "Ulysses 搬头"), L("An all-to-all trades the slices for heads, so each GPU gets every position for its share of the heads and runs attention on them alone. A second all-to-all sends the outputs back. No math runs during either, and the heads have to divide evenly, or some GPUs wait for the others.",
      "一次 all-to-all 把位置换成头，每张卡拿到自己那份头的全部位置，独自算注意力；第二次 all-to-all 再把输出送回去。两次 all-to-all 期间都没有计算，而且头数要能分匀，不然有的卡要等别的卡。")],
    [L("Ring moves K/V blocks", "Ring 搬 K/V 块"), L("Queries stay where they are. At each step a GPU runs its queries against one block of keys and values while it sends that block on to the next GPU and receives the next one. A step ends when both are done, and a running maximum and sum merge the blocks into the right softmax.",
      "查询留在原地。每一步，卡用自己的查询算一块 key 和 value，同时把这块发给下一张卡，再收下一块。计算和收发都完成，这一步才结束；用一个滚动的最大值和求和，把各块合成正确的 softmax。")],
    [L("Ulysses + Ring", "Ulysses + Ring"), L("Ulysses runs inside each node over NVLink, where the heads divide by 8, and the ring runs between nodes over InfiniBand, where each block's math has to cover the slower transfer.",
      "每台机器内用 Ulysses 走 NVLink，头数只要能被 8 整除；机器之间用环走 InfiniBand，每一块的计算要盖得住更慢的传输。")],
    [L("The causal mask", "因果掩码"), L("In a prefill each query sees only earlier positions, so a block of keys after the queries is skipped and one on the diagonal is half the work. Zigzag gives each GPU a slice from the front and one from the back, so the work comes out even.",
      "预填充时每个查询只看前面的位置，所以在查询之后的 key 块直接跳过，对角线上的块只有一半的活。之字形让每张卡拿前面一段、后面一段，活就分匀了。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the time one attention layer takes, and the dashed line is how long the busiest GPU's math alone would take, so the gap between them is time spent waiting for transfers. The orange line, on the right axis, is the share of GPU time spent on attention math. A relaunch leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是一个注意力层的用时，虚线是只算最忙那张卡的计算要多久，两者之间的差就是在等传输。橙线看右轴，是 GPU 时间里花在注意力计算上的比例。重启时曲线断开一段。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. One attention layer's forward pass, without the projections around it, runs on H100 SXM GPUs, 8 to a node, at 55% of the 989 TFLOPS of dense BF16 in NVIDIA's datasheet, which FlashAttention-class kernels reach on long sequences. Heads are 128 wide and everything is in BF16. The 24-head model is shaped like HunyuanVideo, the 40-head one like Wan 2.1 14B, and Llama 3.1 70B has 64 query heads that share 8 K/V heads. Inside a node transfers go over NVLink at 450 GB/s each way, and between nodes over one 400 Gb/s InfiniBand NDR card per GPU, as in a DGX H100, both at 80% of the line rate, plus 30 µs per all-to-all, 15 µs per block sent and 10 µs per kernel. Each block's math varies by about 3% and each transfer by about 5%. Ring follows ring attention with a send and a receive posted at each step, as in ring-flash-attention, and zigzag is its balanced layout. Ulysses follows DeepSpeed-Ulysses, which needs the heads to divide evenly. Here the extra heads go to some of the GPUs, which costs the same as padding. When there are more GPUs than K/V heads, each GPU gets a copy of the one it needs. Ulysses + Ring follows USP. A relaunch takes 20 s. Decode isn't simulated, since one new query leaves no math to hide a transfer behind, so systems like Meta's context-parallel inference send the query to the cache instead. Real systems differ, since they overlap the all-to-alls with the projections, send FP8, and lose some speed when transfers and kernels share a GPU.",
    "这是一个近似模型，在浏览器里实时运行。只算一个注意力层的前向，不含前后的投影，跑在 H100 SXM 上，每台机器 8 张卡，按 NVIDIA 数据手册里 989 TFLOPS BF16 稠密算力的 55% 计，这是 FlashAttention 一类 kernel 在长序列上能达到的水平。头宽 128，全部用 BF16。24 头的模型形状同 HunyuanVideo，40 头的同 Wan 2.1 14B；Llama 3.1 70B 有 64 个查询头，共用 8 个 K/V 头。机器内走 NVLink，单向 450 GB/s；机器之间每张卡一块 400 Gb/s 的 InfiniBand NDR 网卡（同 DGX H100），都按线速的 80% 算；每次 all-to-all 另加 30 µs，每发一块另加 15 µs，每个 kernel 另加 10 µs。每块的计算浮动约 3%，每次传输浮动约 5%。Ring 参照 ring attention，每一步同时发一块、收一块，同 ring-flash-attention；之字形是它的均衡排法。Ulysses 参照 DeepSpeed-Ulysses，它要求头数能分匀；这里多出来的头分给部分卡，代价和补齐一样。卡比 K/V 头多时，每张卡复制一份自己要用的那个。Ulysses + Ring 参照 USP。重启要 20 秒。这里不模拟解码：一个新查询没有计算可以拿来藏传输，所以像 Meta 的 context parallel 推理那样，是把查询发到缓存那边。真实系统各有不同：会让 all-to-all 和投影重叠，用 FP8 传输，传输和 kernel 共用一张卡时还会慢一些。")
};

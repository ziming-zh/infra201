/* MoE dispatch: one mixture-of-experts layer spread over many GPUs, run back to back, live. Built by scripts/lab.py
   into episodes/moe-dispatch/interactive.html; checked headless by scripts/lab_check.py.
   GPU: H100 SXM, 989 TFLOPS dense BF16 (NVIDIA datasheet), NVLink 4 at 450 GB/s each way inside a node of 8,
   one 400 Gb/s InfiniBand NDR card per GPU between nodes, as in a DGX H100. Device-limited routing: DeepSeek-V2
   (at most 3 devices per token); node-limited routing: DeepSeek-V3 (at most 4 nodes). Efficiencies, latencies,
   the router's noise and the restart time are assumptions. */
const HID = 4096, COPY = HID * 2, FFN = 2048, E = 128, TOK = 4096, PER = 8;   // a copy is one BF16 vector of 4,096: 8 KiB
const FLOP = 2 * 3 * HID * FFN, FLOPS = 989e12, MFU = 0.45, NV = 450e9 * 0.8, IB = 50e9 * 0.8, LAT = 40e-6, KOV = 20e-6;
const HOT = 3, HOTW = 2, RESTART = 20;
const limitOf = p => p.limit === "any" ? p.gpus : Math.min(p.gpus, +p.limit);
const ms = s => !isFinite(s) ? "—" : (s * 1000).toFixed(s < 0.01 ? 1 : 0) + " ms";
const MB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.round(b / 1e6) + " MB";

/* per-token odds for one layer: q[d] is GPU d's share of the picks; cp[d] is how many copies a token sends to d */
function odds(p, w) {
  const G = p.gpus, k = p.k, M = limitOf(p), q = new Float64Array(G), cp = new Float64Array(G); let sw = 0;
  for (let d = 0; d < G; d++) sw += w[d];
  for (let d = 0; d < G; d++) {
    q[d] = w[d] / sw;
    const P = M >= G ? 1 - Math.pow(1 - q[d], k) : Math.min(1, M * q[d]) * (1 - Math.pow(1 - 1 / M, k));   // has at least one of its experts on d
    cp[d] = p.dispatch === "gpu" ? P : k * q[d];
  }
  return { q, cp };
}
/* the busiest of G GPUs, when each GPU's share of the picks varies by 6%: about two standard deviations above the mean for 32 */
const busiest = G => 1 + 0.06 * (G >= 32 ? 2.07 : G >= 16 ? 1.77 : 1.42);
/* the back-of-envelope with an even router */
function est(p) {
  const G = p.gpus, w = new Float64Array(G).fill(1), o = odds(p, w), node = Math.min(G, PER);
  const cp = o.cp[0], total = cp * G, inter = cp * (G - node), intra = cp * (node - 1);
  const busy = busiest(G), tDisp = busy * Math.max(TOK * inter * COPY / IB, TOK * intra * COPY / NV), tComp = busy * TOK * p.k * FLOP / (FLOPS * MFU);
  return { G, busy, cp: total - cp, inter, tDisp, tComp, serial: 2 * tDisp + tComp, bytes: TOK * (total - cp) * COPY };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const GT = new Float64Array(4096); for (let i = 0; i < 4096; i++) GT[i] = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const gauss = () => GT[(R() * 4096) | 0];   // normal draws from a table: a layer needs a few hundred of them
  const S = { t: 0, goal: 0, p: p0, e: est(p0), cfg: 0, mode: "run", downEnd: 0, downStart: 0, recs: [], last: null, ghost: null, n: 0, prev: null, toks: [], tokAt: -1, lid: 0 };

  /* sample a few of GPU 0's tokens for real: the GPUs a token may use, then k different experts among them */
  function sampleTokens(p, w) {
    const G = p.gpus, M = limitOf(p), e = E / G, out = [];
    for (let t = 0; t < 4; t++) {
      let gpus = [];
      if (M >= G) for (let d = 0; d < G; d++) gpus.push(d);
      else { const pool = Array.from({ length: G }, (_, d) => d); for (let m = 0; m < M; m++) { let s = 0; for (const d of pool) s += w[d]; let r = R() * s, i = 0; while (i < pool.length - 1 && (r -= w[pool[i]]) > 0) i++; gpus.push(pool.splice(i, 1)[0]); } }
      const cand = []; for (const d of gpus) for (let j = 0; j < e; j++) cand.push(d);
      const picks = [];
      for (let m = 0; m < p.k && cand.length; m++) { let s = 0; for (const d of cand) s += w[d]; let r = R() * s, i = 0; while (i < cand.length - 1 && (r -= w[cand[i]]) > 0) i++; picks.push(cand.splice(i, 1)[0]); }
      picks.sort((a, b) => a - b);
      const remote = picks.filter(d => d !== 0), copies = p.dispatch === "gpu" ? new Set(remote).size : remote.length;
      out.push({ id: S.lid * 4 + t, picks, copies });
    }
    return out;
  }
  /* one layer: the router's choices this time, then each GPU's traffic and its experts' work, then the chunks in order */
  function runLayer() {
    const p = S.p, G = p.gpus, C = p.chunks, node = Math.min(G, PER), nodes = G / node, w = new Float64Array(G);
    for (let d = 0; d < G; d++) w[d] = (p.balance === "hot" && d === HOT ? HOTW : 1) * Math.exp(0.06 * gauss());   // the batch shifts the router a little every layer
    const { q, cp } = odds(p, w);
    const nodeSum = new Float64Array(nodes); let total = 0;
    for (let d = 0; d < G; d++) { nodeSum[Math.floor(d / node)] += cp[d]; total += cp[d]; }
    const noisy = x => Math.max(0, x + Math.sqrt(x) * gauss());
    let tDisp = 0, sent = 0, ibSent = 0, maxPairs = 0, sumPairs = 0;
    const pairs = new Float64Array(G);
    for (let g = 0; g < G; g++) {
      const n = Math.floor(g / node), sIntra = noisy(TOK * (nodeSum[n] - cp[g])), sInter = noisy(TOK * (total - nodeSum[n]));
      const rIntra = noisy(TOK * (node - 1) * cp[g]), rInter = noisy(TOK * (G - node) * cp[g]);
      const t = Math.max(Math.max(sInter, rInter) * COPY / IB, Math.max(sIntra, rIntra) * COPY / NV);
      if (t > tDisp) tDisp = t;
      sent += (sIntra + sInter) * COPY; ibSent += sInter * COPY;
      pairs[g] = noisy(TOK * G * p.k * q[g]); sumPairs += pairs[g]; if (pairs[g] > maxPairs) maxPairs = pairs[g];
    }
    /* chunks: the network runs every dispatch first, then each combine once every GPU has finished that chunk */
    const d = tDisp / C + LAT, D = [], B = [], comp = [];
    let net = 0;
    for (let i = 0; i < C; i++) { D.push([net, net + d]); net += d; }
    const show = [0, 1, 2, 3, 4, 5, 6, 7].filter(x => x < G); if (p.balance === "hot" && G > HOT && !show.includes(HOT)) show[show.length - 1] = HOT;
    const ce = new Float64Array(G), shown = new Uint8Array(G); let compAlone = 0;
    for (const x of show) shown[x] = 1;
    for (let i = 0; i < C; i++) {
      let ready = 0; const row = [];
      for (let g = 0; g < G; g++) {
        const c = pairs[g] / C * FLOP / (FLOPS * MFU) + KOV, s = Math.max(D[i][1], ce[g]);
        ce[g] = s + c; if (ce[g] > ready) ready = ce[g];
        if (shown[g]) row.push([g, s, ce[g]]);
      }
      comp.push(row);
      const s = Math.max(net, ready); B.push([s, s + d]); net = s + d;
    }
    for (let g = 0; g < G; g++) compAlone = Math.max(compAlone, pairs[g] * FLOP / (FLOPS * MFU) + C * KOV);
    const end = net, mean = sumPairs / G, busiest = pairs.indexOf(maxPairs);
    S.lid++;
    if (S.t - S.tokAt >= 0.2) { S.toks = sampleTokens(p, w); S.tokAt = S.t; }
    return { cfg: S.cfg, t0: S.t, end, D, B, comp, show, C, compAlone, comm: 2 * C * d, copies: total - total / G, bytes: sent / G, ib: ibSent / G,
      ratio: maxPairs / mean, busiest, busy: maxPairs * FLOP / (FLOPS * MFU), avg: mean * FLOP / (FLOPS * MFU) };
  }
  function measure() {
    let win = []; for (let i = S.recs.length - 1; i >= 0 && win.length < 30; i--) if (S.recs[i].cfg === S.cfg) win.push(S.recs[i]);
    const has = win.length > 0, avg = k => has ? win.reduce((a, r) => a + r[k], 0) / win.length : NaN;
    return { has, layer: avg("end"), compAlone: avg("compAlone"), comm: avg("comm"), copies: avg("copies"), bytes: avg("bytes"), ib: avg("ib"), ratio: avg("ratio"), busy: avg("busy"), avgComp: avg("avg") };
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 3000) {
        if (S.mode !== "run") { if (S.downEnd > target) { S.t = target; break; } S.t = S.downEnd; S.mode = "run"; continue; }
        if (!S.cur) {
          /* at top speed a frame simulates at most 24 layers, and the rest of the frame's layers repeat the last one's timing */
          if (k > 24 && S.last && S.last.cfg === S.cfg) {
            const n = Math.floor((target - S.t) / S.last.end);
            if (n > 0) { S.t += n * S.last.end; for (let i = 0; i < Math.min(n, 30); i++) { S.recs.push(S.last); if (S.recs.length > 60) S.recs.shift(); } S.n += n; }
          }
          S.cur = runLayer();
        }
        const end = S.cur.t0 + S.cur.end;
        if (end > target) { S.t = target; break; }
        S.t = end; S.recs.push(S.cur); if (S.recs.length > 60) S.recs.shift(); S.last = S.cur; S.cur = null; S.n++;
      }
    },
    set(p, id) {
      if (S.mode === "run") { const m = measure(); if (m.has) S.prev = m; }
      if (S.last) S.ghost = S.last;
      S.p = p;
      if (id === "balance") { S.cfg++; return; }   // the router changes, the job doesn't: the next layer sees it
      S.e = est(p); S.cfg++; S.cur = null; S.last = null; S.toks = []; S.tokAt = -1;
      S.mode = "restart"; S.downStart = S.t; S.downEnd = S.t + RESTART;   // a new routing rule, dispatch or chunking is a relaunch from the last checkpoint
    },
    view() {
      const m = measure(), down = S.mode !== "run", p = S.p;
      const mode = !m.has ? "none" : m.ratio > 1.4 ? "hot" : p.dispatch === "expert" && est(Object.assign({}, p, { dispatch: "gpu" })).cp < 0.85 * S.e.cp ? "dupe"
        : p.chunks === 1 && m.layer - m.compAlone > 0.25 * m.layer ? "turns" : m.comm > m.compAlone ? "comm" : "experts";
      return Object.assign(m, { S, e: S.e, down, mode, prev: S.prev });
    }
  };
}

const LAB = {
  makeSim,
  lede: L("How many copies of each token cross the network, and how long does the layer wait for them? Here an MoE layer runs on many GPUs, one batch after another. The router picks experts for every token, the dispatch sends each token to the GPUs that hold them, the experts compute, and the combine sends the results back. Pick a question below or change anything on the left. A change of code or routing relaunches the job from a checkpoint, as it would for real, and every change is marked on the curve at the bottom.",
    "每个 token 要在网络上传几份？这一层又要为它们等多久？这里一个 MoE 层跑在很多张 GPU 上，一个 batch 接一个 batch。router 给每个 token 挑专家，dispatch 把 token 发到放着这些专家的卡上，专家算完，combine 再把结果送回来。选下面一个问题，或者随意改左边的设置。改代码或路由规则会像真实训练那样从 checkpoint 重启任务，每次改动都标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch the dispatch to one copy per GPU on the left and watch the copies per token.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边把 dispatch 改成每张卡一份，看每个 token 的份数。"),
  flowTitle: L("THE WHOLE JOB · ONE MoE LAYER ON EVERY GPU", "整个任务 · 每张 GPU 上的一个 MoE 层"),
  enter: "attn",
  speed: 4,
  settle: 3,
  controls: [
    { id: "k", type: "seg", label: L("Experts per token", "每个 token 选几位专家"), short: L("the experts per token", "每个 token 的专家数"), value: 8, options: [[2, "2"], [4, "4"], [8, "8"]],
      hint: p => L(`The router picks ${p.k} of 128 experts for every token. A new count is a new model, so the job relaunches.`, `router 给每个 token 从 128 位专家里挑 ${p.k} 位。改这个数就是换模型，任务要重启。`) },
    { id: "dispatch", type: "seg", label: L("Dispatch sends", "dispatch 发几份"), short: L("the dispatch", "dispatch"), value: "gpu", options: [["expert", L("A copy per expert", "每位专家一份")], ["gpu", L("A copy per GPU", "每张卡一份")]],
      hint: p => p.dispatch === "gpu" ? L("Experts on one GPU share a copy, and that GPU hands it to each of them.", "同一张卡上的专家共用一份，由那张卡在本地分给它们。") : L("Each expert a token picks gets its own copy, even when two sit on the same GPU.", "token 选中的每位专家各发一份，哪怕两位在同一张卡上。") },
    { id: "limit", type: "seg", label: L("A token's experts may sit on", "一个 token 的专家可以分布在"), short: L("the routing limit", "路由限制"), value: "any", options: [["any", L("Any GPU", "任意卡")], ["4", L("At most 4", "至多 4 张")], ["2", L("At most 2", "至多 2 张")]],
      hint: p => p.limit === "any" ? L("The router picks the best experts wherever they are.", "router 不管专家在哪张卡，挑最合适的。") : L(`The router first picks ${p.limit} GPUs for a token, then its experts among theirs, like DeepSeek-V2's device-limited routing.`, `router 先给 token 挑 ${p.limit} 张卡，再从这些卡上的专家里挑，类似 DeepSeek-V2 的按设备限制路由。`) },
    { id: "gpus", type: "seg", label: L("GPUs", "GPU 数"), short: L("the GPU count", "卡数"), value: 32, options: [[8, "8"], [16, "16"], [32, "32"]],
      hint: p => p.gpus === 8 ? L("One node, so every copy goes over NVLink. 16 experts on each GPU.", "一台机器，所有拷贝都走 NVLink。每张卡 16 位专家。")
        : L(`${p.gpus / 8} nodes of 8, so most copies cross InfiniBand at 50 GB/s per GPU. ${E / p.gpus} experts on each GPU.`, `${p.gpus / 8} 台机器，每台 8 张卡，大多数拷贝要走 InfiniBand，每张卡 50 GB/s。每张卡 ${E / p.gpus} 位专家。`) },
    { id: "chunks", type: "seg", label: L("Chunks per batch", "每个 batch 切几块"), short: L("the chunks", "分块数"), value: 1, options: [[1, "1"], [2, "2"], [4, "4"]],
      hint: p => p.chunks === 1 ? L("The experts wait for the whole dispatch, and the combine waits for the experts.", "专家等整个 dispatch 做完，combine 再等专家算完。") : L(`The batch goes out in ${p.chunks} chunks, so the experts work on one while the next is still on its way.`, `batch 分 ${p.chunks} 块发出，专家算这一块时，下一块还在路上。`) },
    { id: "balance", type: "seg", label: L("Router load", "router 的负载"), short: L("the router load", "router 负载"), value: "even", options: [["even", L("Balanced", "均衡")], ["hot", L("One hot GPU", "一张热卡")]],
      hint: p => (p.balance === "hot" ? L(`The experts on GPU ${HOT} are picked twice as often, as when load balancing hasn't caught up.`, `GPU ${HOT} 上的专家被选中的次数是别的两倍，就像负载均衡还没跟上时那样。`) : L("Every expert is picked about equally often, give or take the batch.", "每位专家被选中的次数大致相同，随 batch 略有浮动。")) + L(" This is the router, so nothing restarts.", "这是 router 的行为，不用重启。") }],
  questions: [
    { k: L("TWO GPUS, EIGHT COPIES", "两张卡，八份拷贝"), q: L("A token's eight experts sit on two GPUs. Why does it send eight copies?", "一个 token 的八位专家只在两张卡上，为什么要发八份？"),
      set: { k: 8, dispatch: "expert", limit: "2", gpus: 32, chunks: 1, balance: "even" }, speed: 4,
      try: L("The router already keeps each token's experts on at most 2 GPUs, but look at the close-up. Every pick gets its own orange copy. Switch the dispatch to a copy per GPU, wait for the restart, and watch the copies per token on the right axis and the layer time.",
        "router 已经把每个 token 的专家限制在至多 2 张卡上，可看放大图，每个被选中的专家都单独占一份橙色的拷贝。把 dispatch 改成每张卡一份，等任务重启完，看右轴上每个 token 的份数和这一层的用时。"),
      ans: p => { const a = est(Object.assign({}, p, { dispatch: "expert" })), b = est(Object.assign({}, p, { dispatch: "gpu" }));
        return L(`Each token picks ${p.k} experts, so a dispatch that sends one copy per expert puts about ${a.cp.toFixed(1)} copies of its 8 KiB vector on the network, ${MB(a.bytes)} per GPU per layer, and each direction takes about ${ms(a.tDisp)}. But all ${p.k} experts live on at most ${p.limit} GPUs, and experts on one GPU can share a copy, because they all read the same x. Sending one copy per destination GPU cuts that to about ${b.cp.toFixed(1)}, ${MB(b.bytes)}, and each direction to ${ms(b.tDisp)}. The receiving GPU keeps both routes and both weights and hands each expert the vector locally. To estimate dispatch traffic, count the different GPUs a token goes to, since that's what crosses the link.`,
          `每个 token 选 ${p.k} 位专家，按每位专家一份来发，每个 token 有约 ${a.cp.toFixed(1)} 份 8 KiB 的向量上网，每张卡每层 ${MB(a.bytes)}，每个方向约 ${ms(a.tDisp)}。可这 ${p.k} 位专家最多只在 ${p.limit} 张卡上，同一张卡上的专家读的是同一个 x，完全可以共用一份。改成每张目的卡发一份，就降到约 ${b.cp.toFixed(1)} 份、${MB(b.bytes)}，每个方向 ${ms(b.tDisp)}。收到的卡保留两条路由和各自的权重，在本地把向量分给每位专家。估算 dispatch 流量，要数一个 token 去了几张不同的卡，因为过链路的是这个数。`); },
      checks: [{ run: 30, expect: v => v.mode === "dupe" && v.copies > 7.5 && v.layer > 0.012, says: "a copy per expert sends about 7.8 copies per token even though they go to 2 GPUs",
        then: { set: { dispatch: "gpu" }, run: 40, expect: v => v.copies < 2.1 && v.layer < 0.6 * v.prev.layer && v.mode !== "dupe", says: "a copy per GPU sends about 1.9 copies and the layer gets much shorter" } }] },
    { k: L("HIDING THE DISPATCH", "藏起 dispatch"), q: L("Can splitting the batch into chunks hide the all-to-all?", "把 batch 切成几块，能把 all-to-all 藏起来吗？"),
      set: { k: 8, dispatch: "gpu", limit: "any", gpus: 32, chunks: 1, balance: "even" }, speed: 4,
      try: L("With one chunk, the experts wait for the whole dispatch and the combine waits for the experts. Set the chunks to 2 and watch the layer time, then try 4. After that, limit each token to at most 2 GPUs.",
        "只切一块时，专家要等整个 dispatch，combine 要等专家。把分块数调到 2，看这一层的用时，再试 4。之后把每个 token 限制在至多 2 张卡上。"),
      ans: p => { const a = est(Object.assign({}, p, { chunks: 1, limit: "any" })), c = est(Object.assign({}, p, { limit: "2" }));
        return L(`With one chunk the layer pays all three in turn, about ${ms(a.tDisp)} of dispatch, ${ms(a.tComp)} of experts and ${ms(a.tDisp)} of combine, ${ms(a.serial)}. In two chunks the experts work on the first while the second is on its way, so the layer drops to about ${ms(2 * a.tDisp)}, which is the time the network needs for both directions. That's also why 4 chunks barely help, since the network is busy the whole time, and the first dispatch and the last combine can't be hidden anyway. To go further you have to send fewer copies. At most 2 GPUs per token brings them from about ${a.cp.toFixed(1)} to ${c.cp.toFixed(1)}, and then the experts set the pace. Overlap hides the shorter of the two, so before you count on it, check which one is longer.`,
          `只切一块时，三段依次进行：约 ${ms(a.tDisp)} dispatch、${ms(a.tComp)} 专家计算、${ms(a.tDisp)} combine，共 ${ms(a.serial)}。切成两块，专家算第一块时第二块还在路上，这一层降到约 ${ms(2 * a.tDisp)}，正好是网络来回两个方向要的时间。所以切成 4 块几乎没再快，网络一直满着，第一块 dispatch 和最后一块 combine 本来就藏不住。想再快，就得少发几份。限制每个 token 至多 2 张卡，份数从约 ${a.cp.toFixed(1)} 降到 ${c.cp.toFixed(1)}，这时专家计算才成了瓶颈。重叠只能藏住较短的那一段，指望它之前，先看清哪段更长。`); },
      checks: [{ run: 30, expect: v => v.mode === "turns" && v.layer > 0.011, says: "one chunk: dispatch, experts and combine in turn, about 14 ms",
        then: { set: { chunks: 2 }, run: 40, expect: v => v.layer < 0.8 * v.prev.layer && v.mode === "comm", says: "two chunks hide the experts, and the all-to-alls set the pace",
          then: { set: { chunks: 4 }, run: 40, expect: v => v.layer > 0.93 * v.prev.layer && v.mode === "comm", says: "four chunks barely help, since the network is busy all the time",
            then: { set: { limit: "2" }, run: 40, expect: v => v.layer < 0.6 * v.prev.layer && v.copies < 2.1 && v.mode === "experts", says: "at most 2 GPUs per token cuts the copies to about 2 and the experts set the pace" } } } }] },
    { k: L("THE SLOWEST GPU", "最慢的那张卡"), q: L("Why does one GPU with popular experts slow the whole layer?", "为什么一张卡上的专家热门了，整层都会变慢？"),
      set: { k: 8, dispatch: "gpu", limit: "4", gpus: 32, chunks: 4, balance: "hot" }, speed: 4,
      try: L(`The experts on GPU ${HOT} are picked twice as often as the others, and the batch already goes out in 4 chunks. Watch GPU ${HOT}'s lane in the close-up and what the other GPUs do meanwhile. Then set the router load back to balanced.`,
        `GPU ${HOT} 上的专家被选中的次数是别人的两倍，batch 也已经切成了 4 块。看放大图里 GPU ${HOT} 那一行，再看别的卡这时在干什么。然后把 router 的负载改回均衡。`),
      ans: p => L(`GPU ${HOT} receives about twice the copies and runs about twice the expert work of an average GPU. Its network card has to take in twice the bytes, so every all-to-all lasts until it's done, and every combine waits for its experts to finish the chunk. So the whole layer runs at that one GPU's pace while the others sit idle, and the chunks only overlap that GPU's work with its own transfers. Once the router spreads the load again, every GPU finishes at about the same time and the layer gets back its speed. That's why MoE training balances the router's load, with an auxiliary loss or a bias per expert, and why a speedup from overlap has to be checked on the slowest GPU.`,
        `GPU ${HOT} 收到的拷贝和要算的专家工作量都约是平均的两倍。它的网卡要收两倍的字节，所以每次 all-to-all 都要等它收完；每次 combine 也要等它的专家算完这一块。于是整层按这一张卡的节奏走，别的卡只能干等，分块也只是让这张卡的计算和它自己的传输重叠。等 router 把负载重新摊匀，各卡差不多同时做完，这一层就快回来了。所以 MoE 训练要平衡 router 的负载，用辅助 loss 或者给每位专家加偏置；重叠带来的加速，也要在最慢的那张卡上核对。`),
      checks: [{ run: 30, expect: v => v.mode === "hot" && v.ratio > 1.6 && v.layer > 0.008, says: "with 4 chunks a hot GPU still gets about twice the work and holds the layer above 9 ms",
        then: { set: { balance: "even" }, run: 10, expect: v => v.mode !== "hot" && v.layer < 0.7 * v.prev.layer, says: "a balanced router brings the layer time down to about 5.6 ms" } }] }],

  probe: (v, p) => ({ layer: +(v.layer * 1000).toFixed(2), before: v.prev ? +(v.prev.layer * 1000).toFixed(2) : "-", mode: v.mode, copies: +(v.copies || 0).toFixed(2), comm: +(v.comm * 1000).toFixed(2), experts: +(v.compAlone * 1000).toFixed(2), ratio: +(v.ratio || 0).toFixed(2) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, F = { init: {}, gather: {}, attn: {}, moe: {}, bwd: {}, sync: {} };
    F.init.text = v.down ? L(`restarting\n${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重启中\n还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`${p.gpus} GPUs\n${p.gpus / 8} node${p.gpus > 8 ? "s" : ""}`, `${p.gpus} 张卡\n${p.gpus / 8} 台机器`);
    F.gather.text = L(`${E / p.gpus} experts\non each GPU`, `每张卡\n${E / p.gpus} 位专家`);
    const toks = v.down ? [] : S.toks;
    F.attn = { dots: toks.map((x, i) => ["t" + i, i]), text: "\n\n" + L(`${fmtN(TOK)} tokens\nper GPU`, `每张卡\n${fmtN(TOK)} 个 token`) };
    const dots = []; toks.forEach((x, i) => { for (let j = 0; j < x.copies; j++) dots.push(["c" + i + "-" + j, i, "attn"]); });
    F.moe = { dots, count: v.has && !v.down ? +v.copies.toFixed(1) : 0 };
    F.bwd.text = L("backward\nsends them\nagain", "反向时\n再传一遍");
    F.sync.text = L("expert grads\nstay on\ntheir GPU", "专家梯度\n留在\n本卡");
    return F;
  },
  verdict(v, p) {
    const S = v.S, e = v.e;
    if (v.down) return { head: L("Restarting with the new setting", "换上新设置重启中"), cls: "warn", hot: "init",
      text: L(`The job relaunches from its last checkpoint with the new setting, so no layers run for about ${RESTART} s.`, `任务用新设置从上一个 checkpoint 重新启动，大约 ${RESTART} 秒里这一层不跑。`) };
    if (!v.has) return { head: L("Starting", "启动中"), cls: "warn", hot: "moe", text: L("The first layer is running.", "第一层正在跑。") };
    if (v.mode === "hot") return { head: L("A hot GPU holds up the layer", "一张热卡拖住了整层"), cls: "bad", hot: "moe",
      text: L(`The busiest GPU gets ${v.ratio.toFixed(1)}× the average expert work and the most copies, and every all-to-all and combine waits for it.`, `最忙的那张卡分到平均 ${v.ratio.toFixed(1)} 倍的专家计算，收的拷贝也最多，每次 all-to-all 和 combine 都要等它。`) };
    if (v.mode === "dupe") return { head: L("Copies a GPU already has", "发了对方已有的拷贝"), cls: "bad", hot: "moe",
      text: L(`Each token sends a copy per expert, ${v.copies.toFixed(1)} of them, though its experts sit on far fewer GPUs.`, `每个 token 按专家发拷贝，一共 ${v.copies.toFixed(1)} 份，可它的专家只在少得多的几张卡上。`) };
    if (v.mode === "turns") return { head: L("Dispatch and experts take turns", "dispatch 和专家轮流干活"), cls: "warn", hot: "moe",
      text: L(`With one chunk the experts wait for the whole dispatch and the combine waits for them, so ${ms(v.layer - v.compAlone)} of every layer only moves tokens.`, `只切一块时，专家等整个 dispatch，combine 再等专家，每层有 ${ms(v.layer - v.compAlone)} 只在搬 token。`) };
    if (v.mode === "comm") return { head: L("The all-to-alls set the pace", "all-to-all 决定快慢"), cls: "warn", hot: "moe",
      text: L(`Sending the tokens out and back takes ${ms(v.comm)}, longer than the experts' ${ms(v.compAlone)}, so overlap can't hide it.`, `把 token 发出去再收回来要 ${ms(v.comm)}，比专家计算的 ${ms(v.compAlone)} 还长，重叠藏不住它。`) };
    return { head: L("The experts set the pace", "专家计算决定快慢"), cls: "good", hot: "moe",
      text: L(`The experts compute for ${ms(v.compAlone)} and the chunks hide most of the ${ms(v.comm)} of all-to-all behind them.`, `专家计算 ${ms(v.compAlone)}，分块把 ${ms(v.comm)} 的 all-to-all 大多藏在了它后面。`) };
  },
  metrics(v, p) {
    const e = v.e;
    return [
      [L("MoE layer time", "MoE 层用时"), ms(v.layer), v.prev ? L(`${ms(v.prev.layer)} before your change`, `改动前 ${ms(v.prev.layer)}`) : L("dispatch, experts and combine", "dispatch、专家计算和 combine")],
      [L("Copies per token", "每个 token 的拷贝数"), isFinite(v.copies) ? v.copies.toFixed(1) : "—", L(`leave the GPU · ${p.k} experts picked`, `离开本卡 · 选了 ${p.k} 位专家`)],
      [L("Sent per GPU per layer", "每张卡每层发出"), isFinite(v.bytes) ? MB(v.bytes) : "—", p.gpus > 8 ? L(`${isFinite(v.ib) ? MB(v.ib) : "—"} of it over InfiniBand`, `其中 ${isFinite(v.ib) ? MB(v.ib) : "—"} 走 InfiniBand`) : L("all over NVLink", "全走 NVLink")],
      [L("Busiest GPU's experts", "最忙那张卡的专家计算"), ms(v.busy), L(`the average GPU ${ms(v.avgComp)}`, `平均每张卡 ${ms(v.avgComp)}`)]];
  },
  formula(p, v) {
    const e = est(p), node = Math.min(p.gpus, PER);
    return L(`one copy = 4,096 × 2 B = 8 KiB · ${p.k} experts per token
copies that leave a GPU ≈ ${e.cp.toFixed(2)} per token, ${e.inter.toFixed(2)} of them to other nodes
dispatch ≈ ${fmtN(TOK)} × ${(p.gpus > node ? e.inter : e.cp).toFixed(2)} × 8 KiB ÷ ${p.gpus > node ? "40 GB/s InfiniBand" : "360 GB/s NVLink"} × ${e.busy.toFixed(2)} = ${ms(e.tDisp)}, the combine the same
experts ≈ ${fmtN(TOK)} × ${p.k} × ${Math.round(FLOP / 1e6)} MFLOP ÷ (989 TFLOPS × 45%) × ${e.busy.toFixed(2)} = ${ms(e.tComp)}
× ${e.busy.toFixed(2)} because the busiest of ${p.gpus} GPUs gets more than the average
one chunk ≈ ${ms(e.tDisp)} + ${ms(e.tComp)} + ${ms(e.tDisp)} = ${ms(e.serial)} · chunks can't beat max(${ms(2 * e.tDisp)}, ${ms(e.tComp)})`,
      `一份拷贝 = 4,096 × 2 B = 8 KiB · 每个 token 选 ${p.k} 位专家
离开本卡的拷贝 ≈ 每个 token ${e.cp.toFixed(2)} 份，其中 ${e.inter.toFixed(2)} 份去别的机器
dispatch ≈ ${fmtN(TOK)} × ${(p.gpus > node ? e.inter : e.cp).toFixed(2)} × 8 KiB ÷ ${p.gpus > node ? "40 GB/s InfiniBand" : "360 GB/s NVLink"} × ${e.busy.toFixed(2)} = ${ms(e.tDisp)}，combine 一样
专家计算 ≈ ${fmtN(TOK)} × ${p.k} × ${Math.round(FLOP / 1e6)} MFLOP ÷ (989 TFLOPS × 45%) × ${e.busy.toFixed(2)} = ${ms(e.tComp)}
乘 ${e.busy.toFixed(2)}，是因为 ${p.gpus} 张卡里最忙的那张比平均多
切一块 ≈ ${ms(e.tDisp)} + ${ms(e.tComp)} + ${ms(e.tDisp)} = ${ms(e.serial)} · 分块也快不过 max(${ms(2 * e.tDisp)}, ${ms(e.tComp)})`);
  },
  chart: {
    title: L("MoE LAYER TIME IN MS, AND COPIES PER TOKEN", "MoE 层用时（毫秒）与每个 token 的拷贝数"), every: 0.5, span: 120,
    series: [
      { key: "layer", label: L("layer time", "这一层的用时"), color: "blue" },
      { key: "experts", label: L("the busiest GPU's experts alone", "只算最忙那张卡的专家计算"), color: "ink-3", dash: true },
      { key: "copies", label: L("copies per token that leave the GPU", "每个 token 离开本卡的拷贝数"), color: "orange", axis: "right" }],
    sample: v => v.down || !v.has ? { layer: undefined, experts: undefined, copies: undefined } : { layer: v.layer * 1000, experts: v.compAlone * 1000, copies: v.copies }
  },
  zoom: {
    height: 262,
    caption: () => L("ZOOM INTO THE EXPERT LAYER · WHERE TOKENS GO, AND ONE LAYER GPU BY GPU", "放大专家层 · token 去了哪，以及逐卡展开的一层"),
    note: (p, v) => L(`${Math.min(8, p.gpus)} of ${p.gpus} GPUs shown`, `显示 ${p.gpus} 张卡中的 ${Math.min(8, p.gpus)} 张`),
    legend: [["blue-soft", L("an expert the token picked, by GPU", "token 选中的专家，标着所在的卡")], ["orange", L("a copy sent over the link", "过链路的一份拷贝")], ["blue", L("expert compute", "专家计算")],
      ["amber", L("dispatch and combine", "dispatch 与 combine")], ["line", L("waiting", "等待"), "hatch"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9 : 10.5, padL = small ? 44 : 64, W = w - padL - 8;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink2;
      g.fillText(K.clip(g, L("Four of GPU 0's tokens · the GPUs their experts sit on · the copies that leave", "GPU 0 的四个 token · 它们的专家所在的卡 · 发出去的拷贝"), w - 8), 4, 11);
      /* the tokens: each pick labelled with its GPU, picks on one GPU side by side, an orange bar per copy */
      const toks = v.down ? [] : S.toks, cw = Math.min(small ? 26 : 34, (W - (small ? 46 : 70)) / Math.max(8, p.k + 3)), rh = 22;
      toks.forEach((tk, i) => {
        const y = 20 + i * rh; let x = padL;
        g.fillStyle = C.req[i % 5]; g.beginPath(); g.arc(padL - 14, y + 7, 5, 0, 7); g.fill();
        g.fillStyle = C.ink3; g.textAlign = "right"; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; if (!small) g.fillText("x" + (i + 1), padL - 24, y + 11);
        let prevG = -1, gs = x;
        tk.picks.forEach((d, j) => {
          if (d !== prevG && j) x += 5;
          if (d !== prevG) gs = x;
          g.fillStyle = d === 0 ? C.fill : C.blueSoft; g.fillRect(x, y, cw - 2, 13);
          g.fillStyle = C.ink2; g.textAlign = "center"; g.font = `600 ${small ? 8 : 9.5}px ui-monospace,Menlo,monospace`; g.fillText((small ? "" : "G") + d, x + cw / 2 - 1, y + 10);
          if (d !== 0 && p.dispatch === "expert") { g.fillStyle = C.orange; g.fillRect(x, y + 15, cw - 2, 3); }
          const last = j === tk.picks.length - 1 || tk.picks[j + 1] !== d;
          if (last && d !== 0 && p.dispatch === "gpu") { g.fillStyle = C.orange; g.fillRect(gs, y + 15, x + cw - 2 - gs, 3); }
          prevG = d; x += cw;
        });
        g.fillStyle = C.ink; g.textAlign = "left"; g.font = `700 ${fs}px Inter,system-ui,sans-serif`;
        g.fillText(L(`${tk.copies} cop${tk.copies === 1 ? "y" : "ies"}`, `${tk.copies} 份`), x + 8, y + 11);
      });
      /* one layer, GPU by GPU: the network row on top, then each GPU's expert compute */
      const st = v.down ? null : S.last, gh = S.ghost, y0 = 20 + 4 * rh + 14;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2; g.textAlign = "left";
      g.fillText(K.clip(g, L("One layer · the network, then each GPU's experts", "一层 · 网络，以及每张卡的专家计算"), w - 8), 4, y0 - 4);
      const lanes = st ? st.show : [], nL = Math.max(1, Math.min(8, p.gpus)), lh = small ? 10 : 11, gap = 3, yN = y0 + 4, yL = i => yN + lh + 6 + i * (lh + gap), yA = yL(nL) + 10;
      let span = Math.max(st ? st.end : 0, gh ? gh.end : 0, v.e.serial) * 1.05;
      const stp = span > 0.02 ? 0.005 : span > 0.008 ? 0.002 : 0.001; span = Math.ceil(span / stp) * stp;
      const X = t => padL + W * clamp(t / span, 0, 1);
      g.strokeStyle = C.line; g.lineWidth = 1; g.font = `500 ${fs - .5}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let t = 0; t <= span + 1e-9; t += stp) { const x = X(t); g.beginPath(); g.moveTo(x, yN - 2); g.lineTo(x, yL(nL) - gap); g.stroke(); g.fillText(Math.round(t * 1000) + (t ? " ms" : ""), clamp(x, padL + 8, w - 22), yA); }
      g.textAlign = "right"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2;
      g.fillText(L("network", "网络"), padL - 6, yN + lh - 2);
      if (st) {
        for (const [a, b] of st.D) { g.fillStyle = C.amber; g.fillRect(X(a), yN, Math.max(1, X(b) - X(a) - 1), lh); }
        for (const [a, b] of st.B) { g.fillStyle = C.amber; g.globalAlpha = .6; g.fillRect(X(a), yN, Math.max(1, X(b) - X(a) - 1), lh); g.globalAlpha = 1; }
        lanes.forEach((gpu, i) => {
          const y = yL(i); g.fillStyle = gpu === HOT && p.balance === "hot" ? C.red : C.ink2; g.fillText("GPU " + gpu, padL - 6, y + lh - 2);
          g.fillStyle = C.fill; g.fillRect(X(0), y, X(st.end) - X(0), lh);   // waiting, unless something is drawn over it
          g.strokeStyle = C.line2; g.beginPath(); for (let x = X(0) + 3; x < X(st.end); x += 6) { g.moveTo(x, y + lh); g.lineTo(Math.min(X(st.end), x + lh * .6), y); } g.stroke();
          for (const row of st.comp) for (const [gg, a, b] of row) if (gg === gpu) { g.fillStyle = C.blue; g.fillRect(X(a), y, Math.max(1, X(b) - X(a) - 1), lh); }
        });
        g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(X(st.end), yN - 4); g.lineTo(X(st.end), yL(nL) - gap); g.stroke();
        g.fillStyle = C.ink; g.font = `700 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = X(st.end) > padL + W * .7 ? "right" : "left";
        g.fillText(L(`layer ${ms(st.end)}`, `整层 ${ms(st.end)}`), X(st.end) + (g.textAlign === "right" ? -5 : 5), yN + lh - 1);
      }
      if (gh && (v.down || (st && Math.abs(X(gh.end) - X(st.end)) > 2))) {
        const x = X(gh.end); g.strokeStyle = C.ink3; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, yN - 4); g.lineTo(x, yL(nL) - gap); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.ink3; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = x > padL + W * .6 ? "right" : "left";
        g.fillText(L(`before your change ${ms(gh.end)}`, `改动前 ${ms(gh.end)}`), x + (g.textAlign === "right" ? -5 : 5), yA + 13);
      }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Restarting with the new setting · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `换上新设置重启 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("The router picks experts", "router 挑专家"), L("Every GPU holds 4,096 tokens. For each one the router picks some of the 128 experts, and with a routing limit it first picks a few GPUs and then the experts among theirs. Which experts are popular shifts a little from batch to batch.",
      "每张卡上有 4,096 个 token。router 给每个 token 从 128 位专家里挑几位；有路由限制时，先挑几张卡，再从这些卡的专家里挑。哪些专家热门，每个 batch 都会略有变化。")],
    [L("The dispatch sends copies", "dispatch 发出拷贝"), L("A token's vector has to reach every GPU that holds one of its experts. A copy per expert sends it once for each pick, and a copy per GPU sends it once to each different GPU. Picks on the token's own GPU don't cross any link.",
      "token 的向量要送到每一张放着它所选专家的卡上。每位专家一份，就是选了几位发几份；每张卡一份，就是去几张不同的卡发几份。落在本卡的专家不过任何链路。")],
    [L("The network carries them", "网络把它们送过去"), L("Inside a node the copies go over NVLink, and between nodes over each GPU's InfiniBand card, which is about nine times slower. The all-to-all is done when the busiest sender and receiver are done.",
      "同一台机器内走 NVLink，跨机器走每张卡自己的 InfiniBand 网卡，大约慢九倍。最忙的那张卡发完、收完，all-to-all 才算结束。")],
    [L("The experts compute and the combine returns", "专家计算，combine 送回"), L("Each GPU runs its experts on the tokens it got. The combine sends the results back the same way, once every GPU has finished that chunk, and the source GPU adds them up with the router's weights. With several chunks, the next chunk travels while the experts work on this one.",
      "每张卡用自己的专家算收到的 token。等所有卡都算完这一块，combine 按原路把结果送回，源卡再按 router 的权重加起来。切成几块时，专家算这一块，下一块已经在路上。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the time one MoE layer takes, and the dashed line is how long the busiest GPU's experts alone would take, so the gap between them is time spent waiting for the network. The orange line, on the right axis, counts the copies each token sends off its GPU. A restart leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是一个 MoE 层的用时，虚线是只算最忙那张卡的专家计算要多久，两者之间的差就是在等网络。橙线看右轴，是每个 token 发出本卡的拷贝数。重启时曲线断开一段。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. One MoE layer with 128 experts, a hidden size of 4,096 and an expert FFN of 2,048 with three matrices, as in SwiGLU, runs on H100 SXM GPUs, 8 to a node. Each GPU holds 4,096 tokens, a copy is one BF16 vector of 8 KiB, and the experts run at 45% of the 989 TFLOPS of dense BF16 in NVIDIA's datasheet. Inside a node the copies go over NVLink at 450 GB/s each way, and between nodes over one 400 Gb/s InfiniBand NDR card per GPU, as in a DGX H100, both at 80% of the line rate. Each all-to-all also pays 40 µs and each expert kernel 20 µs. The router picks experts in proportion to their popularity, which shifts by about 6% per GPU from batch to batch, and a hot GPU's experts are picked twice as often. Routing limited to a few GPUs follows DeepSeek-V2's device-limited routing, which allows 3 devices per token, and DeepSeek-V3 limits each token to 4 nodes. The page counts the token counts from the odds of each pick, with the right amount of noise, rather than routing every token, and only the four tokens in the close-up are routed one by one. A restart takes 20 s. Real systems differ, since they often send FP8 copies, forward copies inside a node after one InfiniBand hop, interleave dispatch and combine, cap how many tokens an expert takes, and lose some speed to contention when the network and the experts share a GPU.",
    "这是一个近似模型，在浏览器里实时运行。一个 MoE 层有 128 位专家，隐藏维度 4,096，专家 FFN 宽 2,048、三个矩阵（同 SwiGLU），跑在 H100 SXM 上，每台机器 8 张卡。每张卡 4,096 个 token，一份拷贝是一个 8 KiB 的 BF16 向量，专家计算按 NVIDIA 数据手册里 989 TFLOPS BF16 稠密算力的 45% 计。机器内走 NVLink，单向 450 GB/s；机器之间每张卡一块 400 Gb/s 的 InfiniBand NDR 网卡（同 DGX H100），都按线速的 80% 算。每次 all-to-all 另加 40 µs，每个专家 kernel 另加 20 µs。router 按专家的热门程度挑选，每张卡的热门程度每个 batch 浮动约 6%；热卡上的专家被选中的次数是别的两倍。把路由限制在几张卡上，参照的是 DeepSeek-V2 的按设备限制路由（每个 token 至多 3 台设备）；DeepSeek-V3 则限制每个 token 至多去 4 台机器。页面按每次选择的概率加上相应的随机波动来算 token 数，并不逐个路由每个 token；只有放大图里的四个 token 是逐个路由的。重启要 20 秒。真实系统各有不同：常用 FP8 发送拷贝、跨机只走一跳 InfiniBand 再在机内转发、让 dispatch 和 combine 交错进行、限制每位专家收的 token 数，网络和专家共用一张卡时还会因争用慢一些。")
};

/* Llama 3.1 8B, one decode step. All sizes are in bytes and all times in seconds. */
const BENCH = (() => {
  const config = { layers: 32, hidden: 4096, query: 32, kv: 8, head: 128, intermediate: 14336,
    vocab: 128256, tied: false, group: 128, scale: 2, bandwidth: .8, tensor: .5 };
  const { layers: N, hidden: H, query: Q, kv: K, head: D, intermediate: I, vocab: V, group: G, scale: S } = config;
  const formats = {
    b: { label: L("BF16", "BF16"), pattern: "solid", bytes: 2 },
    f: { label: L("FP8", "FP8"), pattern: "hatch", bytes: 1 },
    i: { label: L(`INT4-g${G}`, `INT4-g${G}`), pattern: "dots", bytes: 4 / 8 + S / G }
  };
  const kinds = {
    w: { label: L("Weights", "权重"), color: "blue" },
    k: { label: L("KV cache", "KV cache"), color: "orange" },
    a: { label: L("Activations", "激活"), color: "green" }
  };
  const bytes = n => n >= 1e8 ? (n / GB).toFixed(2) + " GB" : fmtB(n);
  const time = t => (t * 1000).toFixed(2) + " ms";
  const us = t => (1e6 * t).toFixed(2) + " µs";
  const devices = [
    { name: L("L40S", "L40S"), mem: 48 * GB, bw: 864 * GB, bf: 362e12, fp: 724e12 },
    { name: L("H100 SXM", "H100 SXM"), mem: 80 * GB, bw: 3350 * GB, bf: 989e12, fp: 1978e12 }
  ];
  devices.forEach(g => g.label = `${g.name} · ${g.mem / GB} GB`);
  const points = [
    { label: L("Quiet server", "空闲时"), batch: 4, ctx: 1024 },
    { label: L("Busy server", "繁忙时"), batch: 64, ctx: 4096 }
  ];
  points.forEach(p => p.detail = L(`Batch ${p.batch} · ${p.ctx} tokens each`, `batch ${p.batch} · 每条 ${p.ctx} 个 token`));

  const matrix = (id, label, rows, cols, why, copies = N) =>
    ({ id, label, kind: "w", choices: ["b", "f", "i"], shape: `${rows}×${cols}`, count: rows * cols, copies, why });
  const norm = (id, label, copies = N) => ({ id, label, kind: "w", choices: ["b"], shape: String(H), count: H, copies,
    why: L("RMSNorm has one gain per hidden channel. Keeping these tiny vectors in BF16 protects precision for very little space.",
      "RMSNorm 每个隐藏通道只有一个缩放系数。向量很小，保留 BF16 几乎不占空间，还能保住精度。") });
  const parts = [
    matrix("emb", L("Embedding", "Embedding"), V, H,
      L("Each vocabulary entry has a row. A token fetches only its own row, so packing the table mainly frees memory.",
        "词表里每个 token 占一行，每步每个 token 只查自己那一行。量化整张表主要省显存容量。"), 1),
    norm("in", L("RMSNorm", "RMSNorm")),
    matrix("q", L("Wq", "Wq"), H, Q * D, L(`Each token needs ${Q} queries with ${D} values each.`, `每个 token 生成 ${Q} 个 query，每个有 ${D} 个数。`)),
    ...["k", "v"].map(id => matrix(id, L("W" + id, "W" + id), H, K * D,
      L(`Every ${Q / K} query heads share a KV head, so this projection needs only ${K} × ${D} outputs.`,
        `每 ${Q / K} 个 query 头共用一个 KV 头，所以只需输出 ${K} × ${D} 个数。`))),
    { label: L("Attention", "Attention"), note: L("↓ reads KV", "↓ 读 KV"), why: L("Attention reads the saved keys and values for every token in the context. Its math stays in BF16.",
      "Attention 读取上下文里每个 token 存下的 K 和 V，计算保留 BF16。") },
    matrix("o", L("Wo", "Wo"), Q * D, H, L(`Wo mixes the ${Q} heads back into ${H} hidden channels.`, `Wo 把 ${Q} 个头的输出合并到 ${H} 个隐藏通道。`)),
    norm("post", L("RMSNorm", "RMSNorm")),
    matrix("gate", L("W_gate", "W_gate"), H, I, L(`The MLP needs a gate for each of its ${I} intermediate channels.`, `MLP 的 ${I} 个中间通道各有一个门控值。`)),
    matrix("up", L("W_up", "W_up"), H, I, L(`The up projection expands each token to ${I} values before gating.`, `门控之前，升维投影先把每个 token 展开为 ${I} 个数。`)),
    matrix("down", L("W_down", "W_down"), I, H, L(`The down projection returns the gated values to width ${H} for the residual sum.`, `降维投影把门控后的结果压回 ${H} 维，才能做残差相加。`)),
    norm("final", L("Final norm", "最终归一化"), 1),
    matrix("head", L("lm_head", "lm_head"), H, V, L("The output table has its own weights. Every step reads the whole matrix to score every vocabulary entry.",
      "输出层有一份独立的权重。每步都要给词表里所有 token 打分，所以得读完整张矩阵。"), 1),
    { id: "act", label: kinds.a.label, kind: "a", choices: ["b", "f"], shape: `B × ${H}`,
      why: L("One hidden row travels with each new token. FP8 speeds up a GEMM only when its weights also use FP8.",
        "每个新 token 带着一行激活。只有权重也用 FP8，GEMM 才能用上 FP8 算力。") },
    { id: "cache", label: kinds.k.label, kind: "k", choices: ["b", "f"], shape: `B × T × ${N} × 2 × ${K} × ${D}`,
      why: L(`Every layer saves a key and a value per KV head for every past token. Each token adds ${fmtB(2 * N * K * D * formats.b.bytes)} in BF16.`,
        `每层的每个 KV 头都为每个历史 token 存一份 K 和 V。用 BF16 时每个 token 多占 ${fmtB(2 * N * K * D * formats.b.bytes)}。`) }
  ];
  const weights = parts.filter(p => p.kind === "w");
  const groups = [
    [L("All attention projections", "全部 attention 投影"), ["q", "k", "v", "o"]],
    [L("All MLP", "全部 MLP"), ["gate", "up", "down"]],
    ...["emb", "head", "act", "cache"].map(id => [parts.find(p => p.id === id).label, [id]])
  ];
  const linear = groups[0][1].concat(groups[1][1]);
  const base = Object.fromEntries(parts.filter(p => p.id).map(p => [p.id, "b"]));
  const setLinear = f => Object.fromEntries(linear.map(id => [id, f]));
  const recipes = [
    { label: L("BF16 everywhere", "全用 BF16"), set: base },
    { label: L("W4A16 · INT4 linears", "W4A16 · 线性层 INT4"), set: { ...base, ...setLinear("i") } },
    { label: L("W8A8 · FP8 linears + activations", "W8A8 · 线性层和激活用 FP8"), set: { ...base, ...setLinear("f"), act: "f" } },
    { label: L("+ FP8 KV cache", "+ FP8 KV cache"), set: { cache: "f" } },
    { label: L("Keep embedding and lm_head in BF16", "embedding 和 lm_head 保留 BF16"), set: { emb: "b", head: "b" } }
  ];

  function measure(state, g, point) {
    const { batch: B, ctx: T } = point, bw = g.bw * config.bandwidth;
    const size = id => formats[state[id]].bytes;
    const sizes = {}, reads = { w: 0, k: 0, a: 0 };
    let stored = 0, math = 0;
    for (const p of weights) {
      const n = p.count * p.copies;
      sizes[p.id] = n * size(p.id);
      stored += sizes[p.id];
      reads.w += p.id === "emb" ? B * H * size(p.id) : sizes[p.id];
      if (linear.includes(p.id) || p.id === "head") {
        const rate = state[p.id] === "f" && state.act === "f" ? g.fp : g.bf;
        math += 2 * n * B / (rate * config.tensor);
      }
    }
    math += 4 * N * Q * D * B * T / (g.bf * config.tensor);
    const perRequest = 2 * N * K * D * T * size("cache");
    sizes.cache = reads.k = perRequest * B;
    sizes.act = reads.a = B * H * size("act");
    const capacity = Math.max(0, Math.floor((g.mem - stored) / perRequest));
    const weightTime = reads.w / bw, kvTime = reads.k / bw;
    const total = reads.w + reads.k + reads.a, duration = kvTime + Math.max(weightTime, math);
    return { point, sizes, stored, reads, total, weightTime, kvTime, math, duration, capacity, fits: capacity >= B };
  }

  // One matrix in one layer. Compare memory traffic at the quiet point, with a BF16 reference.
  function lane(part, g) {
    const n = part.count, bw = g.bw * config.bandwidth;
    const bf = n * formats.b.bytes / bw, packed = n * formats.i.bytes / bw;
    const math = 2 * n * points[0].batch / (g.bf * config.tensor);
    const fused = Math.max(packed, math), separate = packed + bf + Math.max(bf, math);
    const reference = Math.max(bf, math), saved = reference - fused;
    return { fused, separate, reference, saved,
      title: L(`Does packing ${part.label} pay off on ${g.name}?`, `${g.name} 上把 ${part.label} 压成 INT4 划算吗？`),
      note: L(`One matrix, batch ${points[0].batch}. The separate kernel writes a BF16 copy to GPU memory and the GEMM reads it back. The mark shows plain BF16 at ${us(reference)}.`,
        `单个矩阵，batch ${points[0].batch}。单独的 kernel 把 BF16 副本写回显存，GEMM 再读回来。竖线是直接用 BF16 的耗时 ${us(reference)}。`),
      rows: [[L("Fused on chip", "片上融合"), fused], [L("Separate pass", "单独解包"), separate]],
      result: L(`Fusion saves ${us(saved)} if all unpacking overlaps the read. That’s the most extra unpack time you can afford before BF16 catches up.`,
        `解包完全藏在读取里时，融合能省 ${us(saved)}。如果没能重叠的解包耗时刚好达到这个数，就和 BF16 打平了。`) };
  }

  function describe(m, state) {
    const { point: p, reads, total, duration, capacity, fits, math, weightTime, kvTime } = m;
    const kv = reads.k > reads.w, share = (100 * (kv ? reads.k : reads.w) / total).toFixed(1);
    const advice = kv && state.cache === "b" ? L("so try FP8 KV first", "先试 FP8 KV")
      : math > weightTime && math > kvTime ? L("so test FP8 GEMMs", "可以试试 FP8 GEMM")
      : linear.some(id => state[id] !== "i") ? L(kv ? "so try packing the linear weights next" : "so try INT4 on the linear weights", kv ? "接下来可以压缩线性层权重" : "可以先把线性层权重换成 INT4")
      : kv ? L("even with FP8 KV, so shorter histories would help", "即使用了 FP8 KV，缩短上下文仍能少读不少")
      : L("so check that the kernel unpacks on chip", "要确认 kernel 在片上解包");
    const kind = kv ? kinds.k.label : kinds.w.label;
    return {
      headline: bytes(total), estimate: time(duration),
      breakdown: Object.keys(kinds).map(k => [k, bytes(reads[k])]),
      formula: L(`KV ${time(kvTime)} + max(weights ${time(weightTime)}, math ${time(math)})`,
        `KV ${time(kvTime)} + max(权重 ${time(weightTime)}，计算 ${time(math)})`),
      fit: L(`${fits ? "Batch fits" : "Batch won’t fit"} · up to ${capacity} requests`,
        `能放 ${capacity} 条请求 · ${p.batch} 条${fits ? "放得下" : "放不下"}`),
      result: L(`${kind} account${kv ? "s" : ""} for ${share}% of the ${bytes(total)} read per step, ${advice}.`,
        `每步读 ${bytes(total)}，${kind}占 ${share}%，${advice}。`) };
  }

  function model(state, device) {
    const g = devices[device];
    const rows = points.map(point => {
      const m = measure(state, g, point);
      m.view = describe(m, state);
      return m;
    });
    const [quiet] = rows, lanes = {};
    const both = values => values.map(bytes).join(" / ");
    const lookup = both(points.map(p => p.batch * H * formats[state.emb].bytes));
    const details = {
      emb: L(`${bytes(quiet.sizes.emb)} stored · ${lookup} read per step`, `存 ${bytes(quiet.sizes.emb)} · 每步读 ${lookup}`),
      head: L(`${bytes(quiet.sizes.head)} stored and read in full per step`, `存 ${bytes(quiet.sizes.head)} · 每步全部读完`),
      act: both(rows.map(m => m.sizes.act)),
      cache: both(rows.map(m => m.sizes.cache))
    };
    for (const p of weights) if (state[p.id] === "i" && (linear.includes(p.id) || p.id === "head")) lanes[p.id] = lane(p, g);
    return { rows, lanes, details, sizes: quiet.sizes, summary: L(`${bytes(quiet.stored)} in weights`, `权重共 ${bytes(quiet.stored)}`),
      stores: ["act", "cache"].map(id => ({ id, values: rows.map(m => m.sizes[id]) })) };
  }
  const baseline = model(base, 0), w4 = model(recipes[1].set, 0);
  const peak = baseline.rows[1], cacheSaving = peak.reads.k - model({ ...base, cache: "f" }, 0).rows[1].reads.k;
  const weightSaving = peak.reads.w - w4.rows[1].reads.w;
  const presets = [
    { k: L("Quiet server · L40S", "空闲时 · L40S"), q: L("Which part would you quantize first?", "先量化哪一部分？"),
      ask: L("On the quiet server with BF16 everywhere, which kind of bytes does one decode step read most?",
        "全用 BF16 时，空闲的服务器每步 decode 读得最多的是哪类数据？"),
      choices: [kinds.w.label, kinds.a.label, kinds.k.label], answer: 0, recipe: 0, device: 0,
      says: L("Weight reads dominate the quiet step.", "空闲时，读权重占大头。"),
      check: m => m.rows[0].reads.w > .95 * m.rows[0].total && m.rows[0].weightTime > m.rows[0].math,
      explain: m => L(`The batch shares one read of ${bytes(m.rows[0].reads.w)} of weights but needs only ${bytes(m.rows[0].reads.k)} of KV. W4A16 brings the step from ${time(m.rows[0].duration)} to ${time(w4.rows[0].duration)}.`,
        `整个 batch 共用一次权重读取，要读 ${bytes(m.rows[0].reads.w)}，KV 只读 ${bytes(m.rows[0].reads.k)}。换成 W4A16，每步从 ${time(m.rows[0].duration)} 降到 ${time(w4.rows[0].duration)}。`) },
    { k: L("Busy server · H100", "繁忙时 · H100"), q: L("How does a long history change the choice?", "上下文变长，选择会变吗？"),
      ask: L("Starting from BF16 on the busy server, which change cuts more bytes per step?", "繁忙时从全 BF16 开始，哪种改法每步少读的字节更多？"),
      choices: [L("INT4 linears", "线性层 INT4"), L("FP8 KV", "FP8 KV"), L("They tie", "一样多")],
      answer: 1, recipe: 3, device: 1,
      says: L("FP8 KV saves more traffic than INT4 linears.", "KV 换成 FP8 比线性层换成 INT4 省的流量更多。"),
      check: m => peak.total - m.rows[1].total > weightSaving && weightSaving > 0 && m.rows[1].reads.k === peak.reads.k / 2,
      explain: m => L(`Each request brings its own history. Halving the KV read saves ${bytes(peak.total - m.rows[1].total)} per step, while W4A16 saves ${bytes(weightSaving)}.`,
        `每条请求都要读自己的历史。KV 读量减半，每步省 ${bytes(peak.total - m.rows[1].total)}，W4A16 省 ${bytes(weightSaving)}。`) },
    { k: L("Inside W_down · L40S", "拆开 W_down · L40S"), q: L("Can packed weights slow a step down?", "权重压小了，一步反而更慢吗？"),
      ask: L("On the quiet server, how does a separate INT4 unpack pass compare with plain BF16?", "空闲时，INT4 单独跑一遍解包，和直接用 BF16 比怎么样？"),
      choices: [L("Faster", "更快"), L("Same time", "一样快"), L("Slower", "更慢")], answer: 2, recipe: 1, device: 0, open: "down",
      says: L("Only the fused path beats BF16.", "只有融合解包比 BF16 快。"),
      check: m => Object.values(m.lanes).length === linear.length && Object.values(m.lanes).every(l => l.fused < l.reference && l.reference < l.separate),
      explain: m => {
        const l = m.lanes.down;
        return L(`W_down takes ${us(l.fused)} fused, ${us(l.reference)} in BF16 and ${us(l.separate)} with a separate pass because the expanded copy travels to memory and back.`,
          `W_down 融合解包要 ${us(l.fused)}，直接用 BF16 要 ${us(l.reference)}。单独解包要把展开的副本写回显存再读一次，耗时 ${us(l.separate)}。`);
      } }
  ];
  const specs = devices.map(g => `${g.label} · ${g.bw / GB} GB/s · ${g.bf / 1e12} / ${g.fp / 1e12} TFLOPS`).join(" · ");
  const perToken = 2 * N * K * D * formats.b.bytes;
  return {
    config, parts, kinds, formats, groups, devices, recipes, presets, model, bytes, time, laneValue: us,
    fold: { first: "in", last: "down", label: L(`Decoder layer ×${N} · each choice applies to all ${N} layers`, `Decoder 层 ×${N} · 改一处，${N} 层一起换`) },
    mapTitle: L("Llama 3.1 8B · one token from left to right", "Llama 3.1 8B · 跟着一个 token 从左往右看"),
    lede: L("A batch shares one set of weights, but each request brings its own history. That changes which reads cost you the most. Pick a tensor or a group to change its format, then compare the same choice on both servers.",
      "一个 batch 共用一份权重，每条请求却要读自己的历史。负载一变，最费时间的读取也会变。点图里的张量或一组张量换格式，看同样的改动在两种负载下各省多少。"),
    guide: L("The filled area counts bytes across all copies of a tensor. Even when a bar is too small to see, its label opens the choices.",
      "色块面积按同名张量在所有层合计的字节数画。小到看不见的块，点名称也能展开。"),
    common: L("All weights", "全部权重"),
    hint: L("Embedding looks up one row per token. The output layer reads its whole table. Select either to see how much it reads.", "Embedding 每个 token 只查一行，输出层却要读整张表。点其中一张表，看看每步读多少。"),
    storeTitle: L("Memory by server · same scale for all three rows", "两种负载的显存占用 · 三行共用一个刻度"),
    budgetTitle: L("What does one decode step cost?", "一次 decode 要读多少，花多久？"),
    budgetHint: L("Both columns use the same scales. A time marked “if it fit” assumes the whole batch could run together.",
      "两列用相同的刻度。显存放不下时，耗时按假设整个 batch 能一起跑来算。"),
    mode: L("GPU", "GPU"), cost: L("Read per step", "每步读取"), duration: L("Time per step", "每步耗时"),
    hypothetical: L("Time if it fit", "假设放得下"),
    limits: { part: Math.max(...weights.map(p => peak.sizes[p.id])), store: peak.reads.k,
      total: Math.ceil(peak.total / (10 * GB)) * 10 * GB, duration: Math.ceil(peak.duration * 100) / 100 },
    worked: [L(`Can the L40S hold all ${peak.point.batch} busy requests with BF16 weights?`, `权重用 BF16 时，L40S 能放下繁忙时的 ${peak.point.batch} 条请求吗？`),
      L(`Each token needs 2 × ${N} × ${K} × ${D} × ${formats.b.bytes} B = ${fmtB(perToken)} of KV. Multiply by ${peak.point.batch} requests and ${peak.point.ctx} tokens to get ${bytes(peak.reads.k)}. The weights leave ${bytes(devices[0].mem - peak.stored)}, enough for ${peak.capacity} requests. FP8 halves the cache to ${bytes(peak.reads.k - cacheSaving)}, so the whole batch fits.`,
        `每个 token 的 KV 占 2 × ${N} × ${K} × ${D} × ${formats.b.bytes} B = ${fmtB(perToken)}。乘以 ${peak.point.batch} 条请求和每条 ${peak.point.ctx} 个 token，共 ${bytes(peak.reads.k)}。放完权重还剩 ${bytes(devices[0].mem - peak.stored)}，只够 ${peak.capacity} 条请求。KV 换成 FP8 后减到 ${bytes(peak.reads.k - cacheSaving)}，整个 batch 就放得下了。`)],
    how: [
      [L("Look up one row", "先查一行"), L("Every token looks up one embedding row, so a smaller table frees memory with little effect on step time. At the other end, lm_head reads its entire matrix to score the vocabulary.",
        "一个 token 只查 embedding 的一行，压小这张表主要腾出显存，对每步耗时影响很小。另一端的 lm_head 每步都要读整张矩阵，给整个词表打分。")],
      [L("Share the weight read", "共用一次权重读取"), L(`A batch reuses each projection. For ${G} weights, INT4 reads ${G / 2} B of codes and a ${S} B scale. A fused kernel expands them on chip, so a smaller read can shorten a quiet step.`,
        `整个 batch 共用每次投影的权重。每 ${G} 个权重读 ${G / 2} B 的 INT4 编码和 ${S} B 的 scale。融合 kernel 在片上解包，空闲时少读的字节就能省下时间。`)],
      [L("Read each history", "逐条读历史"), L("Attention reads keys and values for every request. As the batch and context grow, the cache can take longer to read than the weights, so FP8 KV can save more time.",
        "Attention 要读取每条请求的 K 和 V。batch 越大、上下文越长，读 KV cache 就越可能比读权重慢，这时先量化 KV 更省时间。")],
      [L("Time the multiply", "再看乘法"), L(`Even the busy batch has only ${bytes(peak.reads.a)} in one BF16 hidden state. FP8 activations help when math limits a large batch or prefill and the weights also use FP8. Input outliers make calibration important, so measure accuracy again after quantizing.`,
        `繁忙时一份 BF16 隐藏状态也只有 ${bytes(peak.reads.a)}。大 batch 或 prefill 卡在计算上，权重也用 FP8 时，激活换成 FP8 才能加快乘法。激活随输入变化，还会有离群值，所以 A8 要校准，量化后还得重新测精度。`)]
    ],
    fine: [
      L(`The model uses Meta’s Llama 3.1 8B config with separate input and output tables. B is the batch and T is the history per request. Each step adds one token per request. We count one read of each matrix and norm, one embedding row per token, the full KV history and one B × ${H} activation buffer as a proxy. Intermediate traffic, writes and cache hits are omitted. Capacity uses decimal GB and gives all memory left after weights to KV, with no runtime reserve or fragmentation.`,
        `模型按 Meta Llama 3.1 8B 配置计算，输入输出表不共享。B 是 batch 大小，T 是每条请求的历史长度。每步每条请求生成一个 token，读一遍各投影矩阵、输出矩阵和归一化权重，每个 token 查一行 embedding，再读全部 KV。激活按一份 B × ${H} 缓冲区估算，略去中间读写、写回和缓存命中。GB 按十进制，扣掉权重后的显存全给 KV，不计运行时预留和碎片。`),
      L(`Bandwidth and dense BF16 rates come from NVIDIA’s datasheets. As in the episode, we approximate dense FP8 as twice BF16. Rates below are BF16 / FP8. ${specs}. We assume ${100 * config.bandwidth}% of peak bandwidth and ${100 * config.tensor}% of peak compute. Time is KV load plus the slower of weight reads and math. We count two FLOPs per multiply-add and 4 × ${N} × ${Q} × ${D} × B × T for BF16 attention. Only GEMMs with two FP8 inputs get the FP8 rate.`,
        `带宽和 BF16 稠密算力来自 NVIDIA 数据手册，FP8 稠密算力沿用本集的估计，按 BF16 的两倍算。下列算力按 BF16 / FP8 排列。 ${specs}。带宽按峰值的 ${100 * config.bandwidth}%，计算按 ${100 * config.tensor}%。每步取读权重和计算中较慢的一项，再加读 KV 的时间。每次乘加算两个 FLOP，BF16 attention 算 4 × ${N} × ${Q} × ${D} × B × T。只有两侧输入都是 FP8 的 GEMM 才用 FP8 算力。`),
      L("INT4 has no padding or zero point. The estimate assumes fused unpacking fully overlaps the read. The separate pass adds a packed read and BF16 write before a BF16 GEMM. We ignore FP8 scales, conversion, activation load time and launch overhead. These are estimates, so time the kernel and check quality on your own requests.",
        "INT4 不补齐、不存零点。主图假设片上解包与读取完全重叠。单独解包会在 BF16 GEMM 前多读一次压缩权重、写一次 BF16 副本。忽略 FP8 的 scale、格式转换、激活读取耗时和 kernel 启动开销。耗时是估算值，实际部署前要用自己的请求测速度和精度。")
    ],
    links: [
      [L("Llama 3.1 8B config", "Llama 3.1 8B 配置"), "https://huggingface.co/meta-llama/Llama-3.1-8B/blob/main/config.json"],
      [L("NVIDIA L40S", "NVIDIA L40S"), "https://www.nvidia.com/en-us/data-center/l40s/"],
      [L("NVIDIA H100", "NVIDIA H100"), "https://www.nvidia.com/en-us/data-center/h100/"],
      [L("The Scaling Book", "The Scaling Book"), "https://jax-ml.github.io/scaling-book/inference/"],
      [L("A Visual Guide to Quantization", "量化图解"), "https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization"],
      [L("Measuring accuracy after quantization", "量化后怎么测精度"), L("../quantization-regression/index.html", "../../quantization-regression/zh/index.html")]
    ]
  };
})();

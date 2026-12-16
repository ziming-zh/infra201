/* One decode step of Llama 3.1 8B, with bench.js's busy-server history.
   Compare each change separately against BF16. Only the batch varies. */
const LAYERS = 32, HIDDEN = 4096, QUERY = 32, KV = 8, HEAD = 128, MLP = 14336, VOCAB = 128256;
const HISTORY = 4096, ASK = 32, BF16 = 2, FP8 = 1, GROUP = 128, SCALE = 2;
const codes = GROUP * 4 / 8, packed = codes + SCALE;
const attention = 2 * HIDDEN * (QUERY + KV) * HEAD; // Q and O, K and V
const linear = LAYERS * (attention + 3 * HIDDEN * MLP);
const norms = (2 * LAYERS + 1) * HIDDEN;
const shared = (linear + norms + HIDDEN * VOCAB) * BF16;
const kvPerToken = 2 * LAYERS * KV * HEAD;
const reads = batch => ({
  weights: shared + batch * HIDDEN * BF16, // one input embedding row per request
  cache: batch * HISTORY * kvPerToken * BF16,
  saveW: linear / GROUP * (GROUP * BF16 - packed),
  saveKV: batch * HISTORY * kvPerToken * (BF16 - FP8)
});
const MIN_BATCH = 4, MAX_BATCH = 64;
const steps = Array.from({ length: MAX_BATCH - MIN_BATCH + 1 }, (_, i) => MIN_BATCH + i);
const firstLarger = steps.find(b => reads(b).cache > reads(b).weights);
const firstWin = steps.find(b => reads(b).saveKV > reads(b).saveW);
const gb = b => (b / GB).toFixed(2) + " GB";
const tokens = String(HISTORY).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const atAsk = reads(ASK);

const INSIGHT = {
  question: L(`With a small batch, the GPU mostly reads weights. At ${ASK} requests, which change saves more bytes per decode step?`,
    `小 batch 下，每步 decode 读的主要是权重。增到 ${ASK} 条请求，量化哪部分能省下更多字节？`),
  setup: L(`With ${tokens} past tokens per request, the GPU now reads ${gb(atAsk.cache)} of KV cache and ${gb(atAsk.weights)} of weights in BF16.`,
    `每条请求已有 ${tokens} 个 token，全用 BF16 时，每步读 ${gb(atAsk.cache)} KV 和 ${gb(atAsk.weights)} 权重。`),
  choices: [
    L("Store the KV cache in FP8", "KV cache 换成 FP8"),
    L("Pack the linear layers’ weights into INT4", "线性层权重换成 INT4")],
  answer: atAsk.saveKV > atAsk.saveW ? 0 : 1,
  reveal: () => L(`INT4 saves ${gb(atAsk.saveW)} because it shrinks each group of ${GROUP} weights from ${GROUP * BF16} bytes to ${packed}, including the scale. The GPU reads more data from the KV cache, but FP8 only cuts that in half, saving ${gb(atAsk.saveKV)}.`,
    `权重读得少，量化后反而省得多。每 ${GROUP} 个权重原占 ${GROUP * BF16} 字节，换成 INT4，算上 scale 也只要 ${packed} 字节。这样每步能省 ${gb(atAsk.saveW)}，而 KV 换成 FP8 只省一半，也就是 ${gb(atAsk.saveKV)}。`),
  x: { label: L("Requests per batch", "每个 batch 的请求数"), steps, value: ASK, fmt: String },
  plot: {
    fmt: b => b / GB + " GB", unit: GB,
    lines: [
      { label: L("Bytes saved per step with FP8 KV", "KV 用 FP8 每步少读的字节"), color: "orange", f: b => reads(b).saveKV },
      { label: L("Bytes saved per step with INT4 weights", "权重用 INT4 每步少读的字节"), color: "blue", f: b => reads(b).saveW }]
  },
  read: b => {
    const { weights, cache, saveW, saveKV } = reads(b);
    if (cache < weights) return L(`The GPU reads ${gb(weights)} of weights but only ${gb(cache)} of KV. Even halving the KV read saves just ${gb(saveKV)}, while INT4 saves <b>${gb(saveW)}</b>.`,
      `每步读 ${gb(weights)} 权重，KV 只读 ${gb(cache)}。权重读得多，压缩比例也更高，所以 INT4 省 <b>${gb(saveW)}</b>，FP8 省 ${gb(saveKV)}。`);
    if (saveKV < saveW) return L(`KV reads overtake weight reads at ${firstLarger} requests. Here the GPU reads ${gb(cache)} of KV and ${gb(weights)} of weights. But halving the KV read saves only ${gb(saveKV)}, still less than the <b>${gb(saveW)}</b> INT4 saves.`,
      `从 ${firstLarger} 条请求起，KV 读得比权重多。这里每步读 ${gb(cache)} KV 和 ${gb(weights)} 权重。KV 减半省 ${gb(saveKV)}，还是赶不上 INT4 省的 <b>${gb(saveW)}</b>。`);
    return L(`FP8 pulls ahead at ${firstWin} requests because each request adds its own history. Here it saves <b>${gb(saveKV)}</b> on ${gb(cache)} of KV. The batch shares the linear weights, so INT4 still saves ${gb(saveW)}.`,
      `每条请求都要读自己的历史，所以从 ${firstWin} 条起，FP8 省得更多。这里读 ${gb(cache)} KV，能省 <b>${gb(saveKV)}</b>。整个 batch 只读一遍线性层权重，INT4 仍省 ${gb(saveW)}。`);
  },
  act: L("Drag the batch size to find when FP8 starts saving more bytes than INT4.",
    "拖动 batch 大小，看从多少条请求起，KV 换成 FP8 省的字节才超过权重换成 INT4。"),
  fine: L(`Simulated Llama 3.1 8B decode. Each step reads the projections, norms and output matrix once per batch. Each request adds one embedding row and ${tokens} tokens of history at ${fmtB(kvPerToken * BF16)} per token in BF16. Only the attention and MLP projections use INT4. A fused kernel reads ${codes} bytes of codes and a ${SCALE}-byte scale per group, with no padding or zero point. Activations stay in BF16. The comparison counts bytes read, omits FP8 scales and cache hits, and makes no prediction about latency.`,
    `模拟 Llama 3.1 8B 的一步 decode。整个 batch 读一遍投影矩阵、归一化权重和输出矩阵。每条请求另查一行 embedding，读 ${tokens} 个历史 token 的 KV，BF16 下每个 token 占 ${fmtB(kvPerToken * BF16)}。只有 attention 和 MLP 的投影矩阵用 INT4，融合 kernel 每组读 ${codes} 字节编码和 ${SCALE} 字节 scale，不补齐，也不存零点。激活保留 BF16。这里只比较读取量，忽略 FP8 的 scale 和缓存命中，不估算耗时。`),
};

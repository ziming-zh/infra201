/* Full-length capacity from lab.js fit(), one model at a time on an L40S.
   Both models have the same layer count, query heads and head width. */
const MEM = 48 * GB, UTIL = 0.9, ACT = 1.5 * GB, BLOCK = 16, MAXSEQ = 256;
const LAYERS = 32, QUERY = 32, WIDTH = 128, BF16 = 2;
function model(params, heads) {
  const weights = params * BF16, pool = MEM * UTIL - ACT - weights;
  const perToken = 2 * LAYERS * heads * WIDTH * BF16;
  const lastFull = Math.floor(pool / (MAXSEQ * BLOCK * perToken)) * BLOCK;
  return { weights, pool, heads, perToken, lastFull };
}
const seven = model(6.74e9, QUERY), eight = model(8.03e9, 8);
function fit(m, tokens) {
  const perRequest = Math.ceil(tokens / BLOCK) * BLOCK * m.perToken;
  const room = Math.floor(m.pool / perRequest);
  return { perRequest, room, count: Math.min(MAXSEQ, room) };
}
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const kvSize = b => b % GiB === 0 ? b / GiB + " GiB" : b / MiB + " MiB";
const gb = b => b / GB + " GB";
const TALK = 8192, ASK = 512, example = kvSize(fit(eight, TALK).perRequest);
const a = fit(seven, ASK), b = fit(eight, ASK);

const INSIGHT = {
  question: L(`The 8B model needs ${example} of KV cache at ${num(TALK)} tokens. At ${num(ASK)} tokens, which model fits more requests at once?`,
    `8B 模型存 ${num(TALK)} 个 token 要 ${example} 的 KV cache。每条请求存 ${num(ASK)} 个 token，哪个模型能同时跑更多条？`),
  setup: L(`One L40S runs either Llama 2 7B or Llama 3.1 8B, with a limit of ${MAXSEQ} requests per batch.`,
    `同一张 L40S，分别跑 Llama 2 7B 和 Llama 3.1 8B，每个 batch 最多 ${MAXSEQ} 条请求。`),
  choices: ["Llama 2 7B", "Llama 3.1 8B", L("Both fit the same number", "一样多")],
  answer: a.count > b.count ? 0 : a.count < b.count ? 1 : 2,
  reveal: () => L(`The 8B fits ${b.count} requests and the 7B fits ${a.count}. The 8B’s weights take up ${gb(eight.weights - seven.weights)} more, but its ${QUERY} query heads share ${eight.heads} KV heads. The 7B keeps a separate key and value for each query head, so each token costs ${fmtB(seven.perToken)} instead of ${fmtB(eight.perToken)}.`,
    `8B 能同时跑 ${b.count} 条，7B 只能跑 ${a.count} 条。8B 的权重多占 ${gb(eight.weights - seven.weights)}，但 ${QUERY} 个查询头共用 ${eight.heads} 个 KV 头，每个 token 只占 ${fmtB(eight.perToken)}。7B 每个查询头各用一个 KV 头，每个 token 要 ${fmtB(seven.perToken)}。`),
  x: {
    label: L("Cached tokens per request", "每条请求缓存的 token 数"), value: ASK, fmt: num, log: true,
    steps: [64, 80, 96, 112, 128, 160, 192, seven.lastFull, seven.lastFull + 1, 240, 288, 336, 384, 448,
      ASK, 608, 704, eight.lastFull, eight.lastFull + 1, 896, 1024, 1280, 1536, 1792, 2048, 2560, 3072, 3584, 4096]
  },
  plot: {
    fmt: num,
    lines: [
      { label: L("Llama 2 7B requests", "Llama 2 7B 并发请求数"), color: "orange", f: t => fit(seven, t).count },
      { label: L("Llama 3.1 8B requests", "Llama 3.1 8B 并发请求数"), color: "blue", dash: true, f: t => fit(eight, t).count }],
    marks: [{ y: MAXSEQ, label: L(`Batch limit of ${MAXSEQ}`, `batch 上限 ${MAXSEQ} 条`), color: "ink-3" }]
  },
  read: t => {
    const s = fit(seven, t), e = fit(eight, t);
    if (t <= seven.lastFull) return L(
      `At ${num(t)} tokens, even the 7B has room for ${num(s.room)} requests. Both models hit the batch limit of <b>${MAXSEQ}</b>.`,
      `每条请求存 ${num(t)} 个 token，连 7B 的 KV cache 都放得下 ${num(s.room)} 条。两个模型都能跑满一个 batch，同时跑 <b>${MAXSEQ}</b> 条。`);
    if (t === seven.lastFull + 1 || t === eight.lastFull + 1) {
      const first = t === seven.lastFull + 1;
      return L(`At ${num(t)} tokens, each request needs another ${BLOCK}-token block. The ${first ? "7B" : "8B"} drops below the batch limit for the first time. The 7B now fits <b>${s.count}</b> requests and the 8B fits <b>${e.count}</b>.`,
        `存到第 ${num(t)} 个 token，每条请求都得再分配一个 ${BLOCK} 个 token 的 block。${first ? "7B" : "8B"} 第一次跑不满一个 batch 了。此时 7B 能跑 <b>${s.count}</b> 条，8B 能跑 <b>${e.count}</b> 条。`);
    }
    if (t <= eight.lastFull) return L(
      `At ${num(t)} tokens, the 7B needs ${kvSize(s.perRequest)} per request, so <b>${s.count}</b> fit. The 8B needs only ${kvSize(e.perRequest)} each, so it has room for ${e.room} but the batch limit holds it to <b>${e.count}</b>.`,
      `每条请求存 ${num(t)} 个 token，7B 每条要 ${kvSize(s.perRequest)}，只能放下 <b>${s.count}</b> 条。8B 每条只要 ${kvSize(e.perRequest)}，显存够放 ${e.room} 条，但一个 batch 最多只能跑 <b>${e.count}</b> 条。`);
    return L(`At ${num(t)} tokens, KV space limits both models. The 7B fits <b>${s.count}</b> requests at ${kvSize(s.perRequest)} each, while the 8B fits <b>${e.count}</b> at ${kvSize(e.perRequest)} each.`,
      `每条请求存 ${num(t)} 个 token，两个模型的并发数都取决于 KV cache 能放下多少条。7B 每条占 ${kvSize(s.perRequest)}，能放 <b>${s.count}</b> 条。8B 每条占 ${kvSize(e.perRequest)}，能放 <b>${e.count}</b> 条。`);
  },
  act: L("Drag the context length to find where the tie breaks and where the 8B also falls below the batch limit.",
    "拖动上下文长度，看两个模型从哪里开始拉开差距，再看 8B 从哪里开始也跑不满一个 batch。"),
  fine: L(`The server can use ${UTIL * 100}% of the L40S’s ${gb(MEM)} and reserves ${gb(ACT)} for activations. After BF16 weights, that leaves ${gb(seven.pool)} for the 7B’s KV cache and ${gb(eight.pool)} for the 8B’s. Both store BF16 keys and values across ${LAYERS} layers with ${WIDTH} numbers per key or value. Requests have equal lengths and each gets whole blocks of ${BLOCK} tokens. Divide the space left for KV by the bytes per request, round down and cap the batch at ${MAXSEQ}. This estimates capacity only. How fast requests finish also depends on compute and memory bandwidth.`,
    `L40S 有 ${gb(MEM)} 显存，服务可用 ${UTIL * 100}%，其中 ${gb(ACT)} 留给激活值。扣掉 BF16 权重，7B 还剩 ${gb(seven.pool)} 存 KV cache，8B 剩 ${gb(eight.pool)}。两个模型都有 ${LAYERS} 层，每个 KV 头的 key 和 value 各存 ${WIDTH} 个 BF16 数。每条请求一样长，按每个 block ${BLOCK} 个 token 向上取整。用 KV 可用显存除以每条请求占的字节数，向下取整，最多同时跑 ${MAXSEQ} 条。这里只估算并发容量，不估算吞吐量。`)
};

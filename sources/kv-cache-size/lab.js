/* KV cache: one GPU serving one model, live. Built by scripts/lab.py into episodes/kv-cache-size/interactive.html;
   checked headless by scripts/lab_check.py. Model shapes: config.json on Hugging Face; params: model cards.
   GPUs: NVIDIA datasheets (capacity, memory bandwidth, dense BF16 tensor throughput). */
const MODELS = [
  { id: "llama2-7b", name: "Llama 2 7B", layers: 32, q: 32, kv: 32, hd: 128, params: 6.74e9, note: L("32 KV heads, one per query head", "32 个 KV 头，每个查询头一个") },
  { id: "llama31-8b", name: "Llama 3.1 8B", layers: 32, q: 32, kv: 8, hd: 128, params: 8.03e9, note: L("32 query heads share 8 KV heads", "32 个查询头共用 8 个 KV 头") },
  { id: "qwen25-7b", name: "Qwen2.5 7B", layers: 28, q: 28, kv: 4, hd: 128, params: 7.61e9, note: L("28 query heads share 4 KV heads", "28 个查询头共用 4 个 KV 头") },
  { id: "qwen25-32b", name: "Qwen2.5 32B", layers: 64, q: 40, kv: 8, hd: 128, params: 32.5e9, note: L("64 layers, 8 KV heads", "64 层，8 个 KV 头") }];
const GPUS = [
  { id: "l4", name: "L4 · 24 GB", mem: 24 * GB, bw: 300e9, flops: 121e12 },
  { id: "l40s", name: "L40S · 48 GB", mem: 48 * GB, bw: 864e9, flops: 362e12 },
  { id: "h100", name: "H100 SXM · 80 GB", mem: 80 * GB, bw: 3.35e12, flops: 989e12 }];
const UTIL = 0.9, ACT = 1.5 * GB, BLOCK = 16, MAXSEQ = 256, BWEFF = 0.8, MFU = 0.5, QCAP = 3000, LOAD = 2 * GB;   // LOAD: weights reload at 2 GB/s on a redeploy
const model = p => MODELS.find(m => m.id === p.model), gpu = p => GPUS.find(g => g.id === p.gpu);
const kvTok = p => { const m = model(p); return 2 * m.layers * m.kv * m.hd * p.dtype; };
function fit(p) {
  const m = model(p), g = gpu(p), W = m.params * 2, pool = g.mem * UTIL - W - ACT, kt = kvTok(p);
  const blocks = Math.max(0, Math.floor(pool / (kt * BLOCK))), perReq = Math.ceil((p.prompt + p.out) / BLOCK) * BLOCK * kt;
  return { W, pool, blocks, perReq, kt, n: pool > 0 ? Math.min(MAXSEQ, Math.floor(blocks * BLOCK * kt / perReq)) : 0 };
}

function makeSim(p0) {
  const R = makeRng(p0.seed), need = t => Math.ceil(t / BLOCK);
  const S = { t: 0, goal: 0, p: p0, next: 0, queue: [], run: [], recent: [], firsts: [], toks: [], qhist: [], pre: 0, rej: 0, id: 0, readyAt: 0 };
  let f, owner, free;
  function deploy(reload) {
    f = fit(S.p); S.f = f; S.ok = f.pool > 0;
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; r.redo = r.P + r.gen; r.blocks = []; r.stage = 1; S.queue.unshift(r); }   // a redeploy drops the running batch back into the queue
    S.run = [];
    owner = new Int32Array(f.blocks).fill(-1); free = []; for (let i = f.blocks - 1; i >= 0; i--) free.push(i);
    S.owner = owner; S.free = free;
    if (reload) S.readyAt = S.t + f.W / LOAD;
  }
  const vary = x => Math.max(1, Math.round(x * (0.5 + R())));
  const alloc = (r, n) => { while (r.blocks.length < n) { const b = free.pop(); owner[b] = r.id; r.blocks.push(b); } };
  const release = r => { for (const b of r.blocks) { owner[b] = -1; free.push(b); } r.blocks = []; };
  function arrive() {
    const r = { id: S.id++, arr: S.next, P: vary(S.p.prompt), O: vary(S.p.out), gen: 0, blocks: [], first: null, stage: 1 };
    r.redo = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt || !S.ok) { S.t = Math.min(target, S.next, S.t < S.readyAt ? S.readyAt : Infinity); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    /* every running request needs room for its next token; when memory runs out the newest is evicted and recomputed later */
    for (let i = 0; i < S.run.length; i++) {
      const r = S.run[i], n = need(r.P + r.gen + 1);
      while (n - r.blocks.length > free.length) { const v = S.run.pop(); release(v); v.redo = v.P + v.gen; v.stage = 1; S.queue.unshift(v); S.pre++; if (v === r) break; }
      if (S.run[i] === r) alloc(r, n);
    }
    /* admit from the queue while a prompt's blocks fit, keeping 1% spare */
    const adm = [], spare = Math.ceil(f.blocks * 0.01); let budget = 8192;
    while (S.queue.length && S.run.length + adm.length < MAXSEQ) {
      const r = S.queue[0], n = need(r.redo + 1);
      if (free.length - n < spare || (adm.length && budget < r.redo)) break;
      S.queue.shift(); alloc(r, n); budget -= r.redo; adm.push(r); r.stage = 2;
    }
    S.memWait = S.queue.length > 0 && free.length - need(S.queue[0].redo + 1) < spare;   // the next request waits because its prompt doesn't fit
    if (!S.run.length && !adm.length) {
      if (S.queue.length && need(S.queue[0].redo + 1) > f.blocks - spare) { S.queue.shift(); S.rej++; }   // can never fit
      S.t = Math.min(target, S.next); return;
    }
    const m = model(S.p), g = gpu(S.p);
    let kv = 0; for (const r of S.run) kv += (r.P + r.gen) * f.kt;
    const tDec = S.run.length ? (f.W + kv) / (g.bw * BWEFF) : 0;
    let tPre = 0; for (const r of adm) tPre += 2 * m.params * r.redo / (g.flops * MFU);
    S.t += tDec + tPre + 3e-4;
    let n = 0;
    for (const r of S.run) { r.gen++; n++; }
    for (const r of adm) { r.gen = Math.max(r.gen, 1); if (r.first === null) { r.first = S.t; S.firsts.push([S.t, S.t - r.arr]); } n++; S.run.push(r); }
    S.toks.push([S.t, n]);
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; if (r.gen >= r.O) { S.run.splice(i, 1); release(r); r.end = S.t; S.recent.push(r); } }
    if (S.recent.length > 8) S.recent.splice(0, S.recent.length - 8);
  }
  deploy(false);
  S.next = expo(R, S.p.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - Math.max(60, 30 / S.p.rate)) S.qhist.shift();   // long enough to see about 30 arrivals
      while (S.toks.length && S.toks[0][0] < S.t - 5) S.toks.shift();
      while (S.firsts.length && S.firsts[0][0] < S.t - 30) S.firsts.shift();
    },
    set(p, id) {
      S.p = p;
      if (id === "model" || id === "gpu" || id === "dtype") deploy(true);
      else S.f = f = Object.assign(fit(p), { blocks: f.blocks });   // lengths change what one request needs, not the pool
    },
    view() {
      const used = f.blocks - free.length, span = S.toks.length > 1 ? S.t - S.toks[0][0] : 0;
      let n = 0; for (const x of S.toks) n += x[1];
      const tt = S.firsts.map(x => x[1]), ttft = pct(tt, .5), tput = span > 0 ? n / span : 0, demand = S.p.rate * S.p.out, q = S.queue.length;
      /* the queue's trend since the last redeploy, over the last minute or over 30 arrivals when traffic is light:
         growing means the server falls behind, shrinking means it is catching up. With under 20 s of history, compare throughput with demand. */
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && S.t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * demand));
      const shrinking = !growing && q > 3 && (known ? q < qh[0][1] - 2 : tput > demand);
      return { S, f, used, frac: f.blocks ? used / f.blocks : 0, tput, ttft, ttft90: pct(tt, .9), growing, shrinking, down: S.t < S.readyAt };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Can this GPU keep up with your traffic, and what runs out first? One GPU serves one model. Requests arrive, wait in the queue, run prefill and then decode one token at a time, and their KV cache holds GPU memory until they finish. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "这张 GPU 接得住你的流量吗？先撑不住的是哪一环？一张 GPU 服务一个模型。请求进来先排队，跑完 prefill 再一个 token 一个 token 地 decode，它的 KV cache 一直占着显存，直到请求结束。选下面一个问题，或者随意改左边的条件。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the model, the GPU, the KV format or the load on the left and watch the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改模型、GPU、KV 格式和负载，看曲线怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE INFERENCE SERVER", "整个任务 · 一台推理服务器"),
  enter: "ctx",
  speed: 4,
  settle: p => Math.max(5, 8 / p.rate),   // a new state is marked once it has held this long: about eight arrivals
  controls: [
    { id: "model", type: "select", label: L("Model", "模型"), short: L("the model", "模型"), value: "llama31-8b", options: MODELS.map(m => [m.id, m.name]),
      hint: p => model(p).note + L(` · weights ${(model(p).params * 2 / GB).toFixed(1)} GB`, ` · 权重 ${(model(p).params * 2 / GB).toFixed(1)} GB`) },
    { id: "gpu", type: "select", label: "GPU", short: "GPU", value: "l40s", options: GPUS.map(g => [g.id, g.name]),
      hint: p => { const g = gpu(p), b = g.bw >= 1e12 ? (g.bw / 1e12).toFixed(2) + " TB/s" : g.bw / 1e9 + " GB/s"; return L(`${b} · ${Math.round(g.flops / 1e12)} TFLOPS BF16`, `带宽 ${b} · BF16 ${Math.round(g.flops / 1e12)} TFLOPS`); } },
    { id: "dtype", type: "seg", label: L("KV cache format", "KV cache 格式"), short: L("the KV format", "KV 格式"), value: 2, options: [[2, "BF16 · 2 B"], [1, "FP8 · 1 B"]],
      hint: () => L("Changing the model, the GPU or the format redeploys the server.", "改模型、GPU 或格式，都会让服务重新部署。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 1.5, steps: [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20], fmt: v => v + L(" req/s", " 条/秒") },
    { id: "prompt", type: "range", label: L("Prompt length", "提示长度"), short: L("the prompt length", "提示长度"), value: 2000, steps: [128, 256, 512, 768, 1000, 1500, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 16000, 20000, 24000, 32000], fmt: v => fmtN(v) + " tok" },
    { id: "out", type: "range", label: L("Output length", "输出长度"), short: L("the output length", "输出长度"), value: 300, steps: [16, 32, 64, 128, 200, 300, 400, 500, 750, 1000, 1500, 2000, 4000], fmt: v => fmtN(v) + " tok",
      hint: () => L("Each request varies by up to half either way.", "每条请求的长度在这个值上下浮动一半以内。") }],
  questions: [
    { k: L("SAME GPU, TWO MODELS", "同一张卡，两个模型"), q: L("Why does an older 7B model serve fewer people than a newer 8B one?", "为什么老的 7B 模型，能服务的人反而比新的 8B 少？"),
      set: { model: "llama2-7b", gpu: "l40s", dtype: 2, rate: 1.5, prompt: 2000, out: 300 }, speed: 4,
      try: L("Watch the KV cache fill up and the queue start to grow. Once the curve settles under the dashed demand line, switch the model to Llama 3.1 8B and watch what the curve does next.", "看 KV cache 怎样被占满、队列怎样开始变长。等曲线稳定在需求虚线下方，把模型换成 Llama 3.1 8B，看曲线接下来怎么走。"),
      ans: () => L("Llama 2 7B keeps a key and a value for every one of its 32 heads in every layer, which comes to 512 KiB per token. Llama 3.1 8B lets four query heads share each KV head, so it needs only 128 KiB per token. The same free memory then holds four times as many tokens, which means four times as many requests can decode together, and each decode step reads a quarter of the KV bytes. That matters far more than the 8B model's extra weights. On the curve, the redeploy shows up as a short gap while the weights load, and then throughput climbs past the demand line and the queue drains.",
        "Llama 2 7B 每层为全部 32 个头各存一份 key 和 value，每个 token 512 KiB。Llama 3.1 8B 让四个查询头共用一个 KV 头，每个 token 只要 128 KiB。同样的空闲显存能放下四倍的 token，于是能同时 decode 四倍的请求，每步 decode 读的 KV 也只有四分之一。这比 8B 多出的那点权重重要得多。曲线上，重新部署先是一小段空白（在加载权重），随后吞吐冲过需求线，队列被消化掉。"),
      checks: [{ run: 240, expect: v => v.growing && v.frac > .9, says: "Llama 2 7B on an L40S fills its KV cache and the queue grows",
        then: { set: { model: "llama31-8b" }, run: 300, expect: v => !v.growing && v.S.queue.length < 5 && v.frac < .6, says: "after switching to Llama 3.1 8B the queue drains and the KV cache has room" } }] },
    { k: L("HALF THE BYTES", "字节数减半"), q: L("Does an FP8 KV cache let the same GPU take twice the load?", "KV cache 换成 FP8，同一张卡能接两倍的流量吗？"),
      set: { model: "llama31-8b", gpu: "l4", dtype: 2, rate: 0.2, prompt: 4000, out: 500 }, speed: 16,
      try: L("At BF16 the curve stays under the demand line and the queue keeps growing. Switch the KV format to FP8, wait for the queue to drain, then raise the arrivals to 0.3 per second.", "BF16 时曲线一直在需求线下方，队列不停地涨。把 KV 格式换成 FP8，等队列消化完，再把到达速率调到每秒 0.3 条。"),
      ans: () => L("FP8 halves the bytes per token, so twice as many requests fit and each step reads half as much KV. But every decode step still reads all 16 GB of weights, and prefill needs the same compute as before, so the load this GPU can keep up with rises by well under two times. At 0.2 requests a second FP8 keeps up, and at 0.3 the queue grows again. Memory decides how many requests fit at once, while bandwidth and compute decide how fast they finish.",
        "FP8 让每个 token 的字节数减半，能放下的请求翻倍，每步读的 KV 也减半。但每步 decode 仍要读完 16 GB 的权重，prefill 的计算量也没变，所以这张卡能跟上的流量远不到两倍。每秒 0.2 条时 FP8 跟得上，到 0.3 条队列又开始涨。显存决定同时能放下多少请求，带宽和算力决定它们多快做完。"),
      checks: [{ run: 600, expect: v => v.growing, says: "BF16 on an L4 falls behind at 0.2 req/s",
          then: { set: { dtype: 1 }, run: 1500, expect: v => !v.growing && v.S.queue.length < 5, says: "FP8 keeps up at 0.2 req/s once the backlog drains",
            then: { set: { rate: 0.3 }, run: 600, expect: v => v.growing, says: "FP8 falls behind again at 0.3 req/s" } } }] },
    { k: L("SIZING BEFORE YOU DEPLOY", "上线前先算容量"), q: L("How many 16k-token conversations fit on one H100?", "一张 H100 能同时放下多少个 16k token 的对话？"),
      set: { model: "llama31-8b", gpu: "h100", dtype: 2, rate: 0.3, prompt: 16000, out: 2000 }, speed: 16,
      try: L("Work it out from the formula under the numbers first. Then raise the arrivals to 0.6 per second, wait until the KV cache is full, and count how many requests decode together.", "先用指标下面的公式算一遍。再把到达速率调到每秒 0.6 条，等 KV cache 占满，数一数同时 decode 的有多少条。"),
      ans: p => { const f = fit(p), m = model(p); return L(`Each token needs 2 × ${m.layers} layers × ${m.kv} KV heads × 128 × ${p.dtype} bytes, which is ${fmtB(f.kt)}. A conversation of ${fmtN(p.prompt)} prompt tokens and ${fmtN(p.out)} output tokens therefore needs about ${fmtB(f.perReq)}. After the weights and the activations, this GPU has ${fmtB(f.pool)} left for the KV cache, so about ${f.n} conversations fit at once. Any request past that waits in the queue, however fast the GPU is.`,
        `每个 token 需要 2 × ${m.layers} 层 × ${m.kv} 个 KV 头 × 128 × ${p.dtype} 字节，也就是 ${fmtB(f.kt)}。一个 ${fmtN(p.prompt)} token 提示加 ${fmtN(p.out)} token 输出的对话约需 ${fmtB(f.perReq)}。去掉权重和激活后，这张卡留给 KV cache 的约有 ${fmtB(f.pool)}，所以同时能放下约 ${f.n} 个对话。再多的请求只能排队，GPU 再快也没用。`); },
      checks: [{ run: 600, expect: v => !v.growing, says: "0.3 req/s of 16k conversations fits on one H100",
        then: { set: { rate: 0.6 }, run: 900, expect: (v, p) => v.frac > .9 && v.S.run.length >= fit(p).n - 3 && v.S.run.length <= fit(p).n + 3, says: "at 0.6 req/s the KV cache fills with about the computed number of conversations" } }] }],

  probe: (v, p) => ({ queue: v.S.queue.length, running: v.S.run.length, kv: Math.round(v.frac * 100) + "%", tput: Math.round(v.tput), demand: Math.round(p.rate * p.out), ttft: +v.ttft.toFixed(1) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.id, r.id % 5];
    return {
      ctx: { text: v.down ? L("loading\nweights", "加载\n权重") : p.rate + (L(" req/s", " 条/秒")) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col) },
      kv: { gauge: v.frac },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.recent.map(col), text: "\n\n" + fmtN(v.tput) + " tok/s" }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (!S.ok) return { head: L("Out of memory", "显存不够"), text: L("The weights alone fill this GPU. Pick a bigger GPU or a smaller model.", "单是权重就把这张卡占满了。换一张更大的卡，或者小一点的模型。"), cls: "bad", hot: "kv" };
    if (v.down) return { head: L("Redeploying", "重新部署中"), text: L(`The server is loading ${(S.f.W / GB).toFixed(0)} GB of weights, so nothing runs and new requests queue up.`, `服务在加载 ${(S.f.W / GB).toFixed(0)} GB 权重，什么都不跑，新请求只能排队。`), cls: "warn", hot: "decode" };
    if (S.readyAt > 0 && S.t - S.readyAt < 30 && S.queue.length > 3) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), text: L("The requests that waited through the redeploy all need prefill again, so for a while the GPU spends most steps on prompts.", "重新部署期间积下的请求都要重新 prefill，所以有一阵子 GPU 大部分时间花在读提示上。"), cls: "warn", hot: "prefill" };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), text: L("Throughput is above demand, so the GPU is working through the requests that piled up.", "吞吐高于需求，GPU 正在处理之前积下的请求。"), cls: "warn", hot: "sched" };
    if (v.growing && (v.frac > .9 || S.memWait)) return { head: L("KV cache full, requests wait for memory", "KV cache 满了，请求在等显存"), text: L("The GPU could fit more work into each step, but there's no memory left for another request's KV cache.", "GPU 每步还能多算几条，可已经没有显存放下新请求的 KV cache。"), cls: "bad", hot: "kv" };
    if (v.growing && S.run.length >= MAXSEQ) return { head: L("Batch limit reached", "达到批大小上限"), text: L(`${MAXSEQ} requests already decode together.`, `已有 ${MAXSEQ} 条请求在一起 decode。`), cls: "bad", hot: "sched" };
    if (v.growing) return { head: L("The GPU can't keep up", "GPU 算不过来"), text: L("There's memory to spare, but each step takes too long, so requests arrive faster than they finish.", "显存还有空，但每一步太慢，请求来得比做完得快。"), cls: "bad", hot: "decode" };
    if (v.frac > .85) return { head: L("Memory is tight", "显存很紧"), text: L(`The KV cache is ${Math.round(v.frac * 100)}% full, and ${S.pre} requests have been evicted and recomputed so far.`, `KV cache 已用 ${Math.round(v.frac * 100)}%，到目前为止有 ${S.pre} 条请求被逐出后重算。`), cls: "warn", hot: "kv" };
    return { head: L("Keeping up", "跟得上"), text: L("Every request starts soon after it arrives.", "每条请求来了很快就能开始。"), cls: "good" };
  },
  metrics(v, p) {
    const S = v.S;
    return [
      [L("Decoding together", "同时 decode"), S.run.length, L(`about ${v.f.n} fit at full length`, `满长度约放得下 ${v.f.n} 条`)],
      [L("Waiting in queue", "排队中"), fmtN(S.queue.length), (S.pre ? L(`${S.pre} evicted · `, `逐出 ${S.pre} 次 · `) : "") + (v.growing ? L("growing", "在增长") : L("steady", "平稳")) + (S.rej ? L(` · ${S.rej} dropped`, ` · ${S.rej} 条被拒`) : "")],
      [L("Time to first token", "首 token 延迟"), fmtT(v.ttft), L("median · p90 ", "中位数 · p90 ") + fmtT(v.ttft90)],
      [L("Output tokens per second", "每秒输出 token"), fmtN(v.tput), L(`demand is about ${fmtN(p.rate * p.out)}`, `需求约 ${fmtN(p.rate * p.out)}`)]];
  },
  formula(p, v) {
    const m = model(p), f = fit(p);
    return L(`KV per token = 2 (K and V) × ${m.layers} layers × ${m.kv} KV heads × ${m.hd} × ${p.dtype} B = ${fmtB(f.kt)}\none request ≈ ${fmtN(p.prompt + p.out)} tok × ${fmtB(f.kt)} = ${fmtB(f.perReq)}\nKV space ${f.pool > 0 ? fmtB(f.pool) : "0"} → about ${f.n} requests at full length`,
      `每个 token 的 KV = 2（K 和 V）× ${m.layers} 层 × ${m.kv} 个 KV 头 × ${m.hd} × ${p.dtype} B = ${fmtB(f.kt)}\n一条请求 ≈ ${fmtN(p.prompt + p.out)} tok × ${fmtB(f.kt)} = ${fmtB(f.perReq)}\nKV 空间 ${f.pool > 0 ? fmtB(f.pool) : "0"} → 满长度时约 ${f.n} 条请求`);
  },
  chart: {
    title: L("OUTPUT TOKENS PER SECOND OVER TIME", "每秒输出 token 数随时间的变化"), every: 0.5, span: 60,
    series: [
      { key: "tput", label: L("output tokens per second", "每秒输出 token"), color: "blue" },
      { key: "demand", label: L("demand: arrivals × output length", "需求：到达速率 × 输出长度"), color: "ink-3", dash: true },
      { key: "queue", label: L("requests waiting", "排队的请求"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ tput: v.tput, demand: p.rate * p.out, queue: v.S.queue.length })
  },
  zoom: {
    height: 190,
    caption: () => L("ZOOM INTO THE KV CACHE · ALL OF THIS GPU'S MEMORY", "放大 KV cache 这一环 · 这张 GPU 的全部显存"),
    note: (p) => { const g = gpu(p); return L(`${(g.mem / GB).toFixed(0)} GB`, `${(g.mem / GB).toFixed(0)} GB`); },
    legend: [["ink-3", L("model weights", "模型权重")], ["line-2", L("activations and runtime", "激活与运行时")], ["blue", L("KV blocks, one color per request", "KV 块，每条请求一种颜色")], ["fill", L("free KV blocks", "空闲 KV 块")], ["line", L("left unused", "不分配的余量"), "hatch"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, f = v.f, G = gpu(p), cell = w < 600 ? 6 : 8, cols = Math.floor(w / cell), rows = Math.floor(h / cell), N = cols * rows, per = G.mem / N;
      const wc = Math.round(f.W / per), ac = Math.round(ACT / per), uc = Math.round(G.mem * (1 - UTIL) / per), kc = Math.max(0, N - wc - ac - uc), bpc = f.blocks / Math.max(1, kc);
      for (let i = 0; i < N; i++) {
        const x = (i % cols) * cell, y = Math.floor(i / cols) * cell; let col, a = 1;
        if (i < wc) { col = C.ink3; a = v.down && i / wc > 1 - (S.readyAt - S.t) / (f.W / LOAD) ? .25 : 1; }   // reloading weights fill in cell by cell
        else if (i < wc + ac) col = C.line2;
        else if (i < wc + ac + kc && S.ok) {
          const k = i - wc - ac, lo = Math.floor(k * bpc), hi = Math.max(lo + 1, Math.floor((k + 1) * bpc)); let used = 0, own = -1;
          for (let j = lo; j < hi && j < f.blocks; j++) { const o = S.owner[j]; if (o >= 0) { used++; if (own < 0) own = o; } }
          if (used) { col = C.req[own % 5]; a = .35 + .65 * used / (hi - lo); } else col = C.fill;
        } else { col = C.line; a = .55; }
        g.globalAlpha = a; g.fillStyle = col; g.fillRect(x, y, cell - 1.5, cell - 1.5);
      }
      g.globalAlpha = 1;
      const banner = t => { g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = "700 15px Inter,system-ui,sans-serif"; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, h / 2 + 5); };
      if (!S.ok) banner(L(`The weights alone (${(f.W / GB).toFixed(0)} GB) leave no room for a KV cache on this GPU.`, `单是权重（${(f.W / GB).toFixed(0)} GB）就把这张卡占满了，没有空间留给 KV cache。`));
      else if (v.down) banner(L(`Redeploying · loading weights · ${fmtT(S.readyAt - S.t)} left`, `重新部署 · 正在加载权重 · 还剩 ${fmtT(S.readyAt - S.t)}`));
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests come in at random times, on average at the rate you set. Each one brings a prompt and will write some output, and both lengths vary by up to half either way.", "请求在随机的时刻到来，平均速率就是你设的值。每条请求带着一段提示，之后要写出一段输出，两者的长度都在设定值上下浮动一半以内。")],
    [L("They wait for memory", "它们等显存"), L("The scheduler only lets a request in when the KV cache has free blocks for its whole prompt. Until then the request waits in the queue, and that wait is most of the time to first token when the server is busy.", "调度器只有在 KV cache 有足够空闲块装下整段提示时才放请求进来。在那之前请求在队列里等着，服务忙的时候，首 token 延迟大部分就花在这里。")],
    [L("Prefill reads the prompt", "Prefill 读完提示"), L("Once admitted, a request runs prefill. Every layer computes a key and a value for every prompt token and writes them into KV blocks. That costs compute in proportion to the prompt, and it produces the first output token.", "放进来以后先跑 prefill。每一层都为提示里的每个 token 算出一份 key 和 value，写进 KV 块。这一步的计算量和提示长度成正比，跑完就得到第一个输出 token。")],
    [L("Decode runs everyone together", "Decode 让大家一起跑"), L("Then all running requests decode together, one new token each per step. Each step has to read every weight once and the KV cache of every running request, so steps get slower as the batch and its contexts grow. That's what limits tokens per second.", "之后所有在跑的请求一起 decode，每步各出一个新 token。每一步都要把权重读一遍，再读所有在跑请求的 KV cache，所以批越大、上下文越长，每步越慢。每秒能出多少 token，就卡在这里。")],
    [L("The cache grows, then frees", "Cache 先长大，再释放"), L("Every new token adds to its request's KV cache, and a new block is taken each time one fills. When a request finishes, its blocks go back to the free pool. If a running request needs a block and none is free, the newest request is evicted and has to be recomputed later.", "每多一个 token，它所属请求的 KV cache 就多一份，一块写满就再拿一块。请求结束时，它的块全部还回空闲池。如果在跑的请求要新块却没有空闲块，最新的那条请求会被逐出，之后要重算。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many tokens the GPU puts out each second, and the dashed line is how many your traffic asks for. While blue stays under the dashed line the queue grows, which shows up as the orange line climbing. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是 GPU 每秒实际输出多少 token，虚线是流量要求多少。蓝线一直在虚线下方，队列就会涨，也就是橙线往上爬。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The model shapes come from each model's config.json on Hugging Face, and the GPU memory, bandwidth and dense BF16 throughput from NVIDIA's datasheets. It assumes the server may use 90% of GPU memory, the weights are BF16, and 1.5 GB is kept for activations. A decode step reads all the weights and the KV cache of every running request at 80% of peak bandwidth, and prefill runs at half of peak compute, one whole prompt at a time. KV memory comes in blocks of 16 tokens, at most 256 requests decode together, and a redeploy reloads the weights at 2 GB per second. Real engines set all of these differently.",
    "这是一个近似模型，在浏览器里实时运行。模型结构取自各模型在 Hugging Face 上的 config.json，显存容量、带宽和 BF16 稠密算力取自 NVIDIA 数据手册。假设服务最多用 90% 的显存，权重为 BF16，预留 1.5 GB 给激活。每步 decode 按峰值带宽的 80% 读完全部权重和所有在跑请求的 KV cache，prefill 按峰值算力的一半计算，一次做完一整段提示。KV 显存按每块 16 个 token 分配，最多 256 条请求一起 decode，重新部署时按每秒 2 GB 重新加载权重。真实推理引擎的这些设置各不相同。")
};

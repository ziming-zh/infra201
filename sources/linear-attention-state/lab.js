/* Linear attention state: one GPU serving a hybrid model, where linear attention layers hand decode a fixed-size
   state and full attention layers hand it a growing KV cache, live. Built by scripts/lab.py into
   episodes/linear-attention-state/interactive.html; checked headless by scripts/lab_check.py.
   Model shape: Qwen3-Next-80B-A3B config.json on Hugging Face (48 layers, one in four full attention with 2 KV heads
   of 256; Gated DeltaNet layers with 32 value heads of 128 and 16 key heads of 128; 512 experts, 10 routed per token);
   FP8 weights. GPU: NVIDIA H200 datasheet (141 GB, 4.8 TB/s, 989 TFLOPS dense BF16, 1,979 dense FP8). */
const LAYERS = 48, ACTIVE = 3e9, WB = 80 * GB, WNE = 3 * GB, WE = WB - WNE, EXP = 512, TOPK = 10;
const MEM = 141 * GB, BW = 4.8e12, F8 = 1979e12, F16 = 989e12, BWEFF = 0.8, MFU = 0.45, T0 = 2e-3, LOAD = 2 * GB;   // LOAD: weights reload at 2 GB/s on a restart
const SB = 32 * 128 * 128 * 4, CONV = (16 * 128 * 2 + 32 * 128) * 3 * 2, LSTATE = SB + CONV;   // one linear layer: an FP32 state per value head, and the last 3 inputs of its short convolution
const KVL = 2 * 2 * 256 * 2;   // one full attention layer: K and V, 2 heads of 256, BF16, per token
const PAIR = 4 * 16 * 256, LINTOK = 6 * 32 * 128 * 128;   // FLOPs per query-key pair in one full layer, and per token in one linear layer
const BUDGET = 8192, MAXSEQ = 256, QCAP = 3000, POOL = MEM * 0.9 - WB - 3 * GB, SPARE = POOL * 0.01, BWB = BW * BWEFF;
const eff = n => MFU * n / (n + 256);   // a small step keeps the GPU less busy
const touched = n => 1 - Math.pow(1 - TOPK / EXP, n);   // share of expert weights a step with n tokens has to read
const COL = id => [0, 1, 4][id % 3];
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pc = x => Math.round(x * 100) + "%";
const ms = s => !isFinite(s) ? "—" : s >= 1 ? s.toFixed(1) + " s" : Math.round(s * 1000) + " ms";
const gbs = b => (b / GB).toFixed(b < 10 * GB ? 1 : 0) + " GB";
const mix = f => f === 0 ? L("no full attention layers", "没有全注意力层") : f === LAYERS ? L("all 48 layers full attention", "48 层全是全注意力") : L(`${f} full attention layers and ${LAYERS - f} linear`, `${f} 层全注意力、${LAYERS - f} 层线性`);
const state = p => (LAYERS - p.full) * LSTATE, kvt = p => p.full * KVL;
const pflops = (p, c, off) => ({ w: 2 * ACTIVE * c, a: PAIR * p.full * c * (off + (c + 1) / 2) + LINTOK * (LAYERS - p.full) * c });
/* the back-of-envelope for one typical request */
function est(p) {
  const st = state(p), kv = kvt(p), ctx = p.prompt + p.out / 2, per = st + ctx * kv, n = Math.max(1, Math.min(MAXSEQ, Math.floor(POOL / per)));
  const f = pflops(p, p.prompt, 0), tPre = f.w / (F8 * eff(BUDGET)) + f.a / (F16 * eff(BUDGET));
  const step = k => T0 + (WNE + WE * touched(k) + k * (ctx * kv + 2 * st)) / BWB;
  const demand = p.rate * p.out, cap = Math.max(0, 1 - p.rate * tPre) * n / step(n);
  return { st, kv, ctx, per, cache: ctx * kv, n, tPre, demand, cap, stepN: step(n) };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, full: p0.full, next: 0, queue: [], run: [], recent: [], qhist: [], steps: [], tok: [], work: [], id: 0, readyAt: 0, pre: 0, rej: 0, fin: 0, rd: { w: 0, kv: 0, st: 0 } };
  const outLen = m => Math.max(2, Math.round(m * 0.7 * Math.exp(0.8 * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()))));
  const st = () => (LAYERS - S.full) * LSTATE, kv = () => S.full * KVL;
  const held = r => st() + (r.done + (r.stage === 3 ? r.gen : 0)) * kv();   // a request gets its state slot when it's admitted, and cache as tokens arrive
  function used() { let b = 0; for (const r of S.run) b += held(r); return b; }
  function requeue(r) { r.stage = 1; r.tgt = r.P + r.gen; r.done = 0; S.queue.unshift(r); }   // recomputed later: prompt and the reply so far
  function deploy() {
    for (let i = S.run.length - 1; i >= 0; i--) requeue(S.run[i]);
    S.run = []; S.full = S.p.full; S.readyAt = S.t + WB / LOAD; S.kvf = false;
  }
  function arrive() {
    const p = S.p, r = { id: S.id++, arr: S.next, P: Math.max(16, Math.round(p.prompt * (0.75 + 0.5 * R()))), O: outLen(p.out), gen: 0, done: 0, stage: 1, first: -1 };
    r.tgt = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, p.rate);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt) { S.t = Math.min(target, S.next, S.readyAt); return; }
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    /* every decoding reply needs cache for one more token in each full layer; when there's no room the newest is preempted */
    let dec = S.run.filter(r => r.stage === 3);
    while (dec.length > 1 && POOL - used() < dec.length * kv()) { const v = S.run.pop(); requeue(v); S.pre++; dec = S.run.filter(r => r.stage === 3); }
    let budget = BUDGET - dec.length, n = dec.length, fw = 0, fa = 0, bKV = 0, bSt = 0;
    for (const r of dec) {
      const ctx = r.P + r.gen;
      fw += 2 * ACTIVE; fa += PAIR * S.full * ctx + LINTOK * (LAYERS - S.full);
      bKV += ctx * kv(); bSt += 2 * st();   // the cache is read, the state is read and written back
    }
    const chunks = [];
    for (const r of S.run) if (r.stage === 2 && budget > 0) { const c = Math.min(budget, r.tgt - r.done); chunks.push([r, c]); budget -= c; }
    S.headWait = null;
    while (budget > 0 && S.queue.length && S.run.length < MAXSEQ) {
      const r = S.queue[0], need = st() + (r.tgt + 1) * kv();
      if (POOL - used() - need < SPARE) { S.headWait = r; break; }
      S.queue.shift(); r.stage = 2; S.run.push(r);
      const c = Math.min(budget, r.tgt - r.done); chunks.push([r, c]); budget -= c;
    }
    if (!dec.length && !chunks.length) {
      if (S.headWait && !S.run.length && st() + (S.headWait.tgt + 1) * kv() > POOL - SPARE) { S.queue.shift(); S.rej++; }
      S.t = Math.min(target, S.next); return;
    }
    let pw = 0, pa = 0;
    for (const [r, c] of chunks) { const f = pflops({ full: S.full }, c, r.done); pw += f.w; pa += f.a; bKV += (r.done + c) * kv(); bSt += 2 * st(); n += c; }
    const bW = WNE + WE * touched(n), e = eff(n);
    const tc = (fw + pw) / (F8 * e) + (fa + pa) / (F16 * e), tm = (bW + bKV + bSt) / BWB, dur = T0 + Math.max(tm, tc);
    S.t += dur;
    if (dec.length) { S.steps.push([S.t, dur]); S.rd = { w: bW, kv: bKV, st: bSt }; }
    const tPre = pw / (F8 * e) + pa / (F16 * e);
    S.work.push([S.t, Math.min(dur, tPre), dur]);
    let out = dec.length;
    for (const r of dec) r.gen++;
    for (const [r, c] of chunks) {
      r.done += c;
      if (r.done >= r.tgt) { r.stage = 3; if (r.first < 0) { r.first = S.t; r.gen = 1; out++; } }
    }
    S.tok.push([S.t, out]);
    for (let i = S.run.length - 1; i >= 0; i--) {
      const r = S.run[i];
      if (r.stage === 3 && r.gen >= r.O) { S.run.splice(i, 1); S.fin++; S.recent.push([r.id, 2]); }
    }
    if (S.recent.length > 8) S.recent.splice(0, S.recent.length - 8);
  }
  S.next = expo(R, S.p.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      const cut = (a, w) => { while (a.length && a[0][0] < S.t - w) a.shift(); };
      cut(S.qhist, Math.max(60, 30 / S.p.rate)); cut(S.steps, 5); cut(S.tok, 5); cut(S.work, 10);
    },
    set(p, id) {
      S.p = p;
      if (id === "full") deploy();   // another layer mix is another model, so the server restarts and loads it
    },
    view() {
      const p = S.p, t = S.t, q = S.queue.length, pe = Object.assign({}, p, { full: S.full }), e = est(pe);
      let sd = 0; for (const s of S.steps) sd += s[1];
      const tpot = S.steps.length ? sd / S.steps.length : 0;
      const span = S.tok.length > 1 ? t - S.tok[0][0] : 0; let no = 0; for (const x of S.tok) no += x[1];
      const tput = span > 0 ? no / span : 0;
      let wp = 0, wt = 0; for (const x of S.work) { wp += x[1]; wt += x[2]; }
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * e.demand));
      const shrinking = !growing && q > 8 && (known ? q < qh[0][1] - 2 : tput > e.demand);
      let sB = 0, cB = 0; for (const r of S.run) { sB += (LAYERS - S.full) * LSTATE; cB += (r.done + (r.stage === 3 ? r.gen : 0)) * S.full * KVL; }
      const dec = S.run.filter(r => r.stage === 3).length, u = (sB + cB) / POOL;
      S.kvf = S.kvf ? q > 0 && u > .75 : growing && u > .85;   // held until the queue empties, so the verdict doesn't flicker
      return { S, e, q, tpot, tput, growing, shrinking, dec, pre: wt ? wp / wt : 0, used: (sB + cB) / POOL, stateB: sB, cacheB: cB, stShare: sB + cB ? sB / (sB + cB) : 0, down: t < S.readyAt, kvFull: S.kvf && t >= S.readyAt };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("What does linear attention keep between prefill and decode? One H200 serves a hybrid model shaped like Qwen3-Next, with 48 layers. Each linear attention layer folds the whole prompt into one state of fixed size, and each full attention layer keeps a key and a value for every token. Pick a question or change anything on the left, and every change is marked on the curve at the bottom.",
    "线性注意力在 prefill 和 decode 之间留下了什么？一张 H200 服务一个形状像 Qwen3-Next 的混合模型，共 48 层。每个线性注意力层把整段 prompt 折叠进一个大小固定的状态，每个全注意力层则为每个 token 存一对键和值。选下面一个问题，或者随意改左边的条件，每次改动都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the prompt length on the left and watch what each request carries in the zoom.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改左边的 prompt 长度，看放大图里每条请求带着什么。"),
  flowTitle: L("THE WHOLE JOB · ONE GPU SERVING A HYBRID MODEL", "整个任务 · 一张 GPU 服务一个混合模型"),
  enter: "ctx",
  speed: 4,
  settle: p => Math.max(6, 8 / p.rate),
  controls: [
    { id: "full", type: "seg", label: L("Full attention layers, of 48", "48 层里的全注意力层"), short: L("the layer mix", "层的组合"), value: 12,
      options: [[0, L("None", "没有")], [12, L("1 in 4", "四层一个")], [24, L("1 in 2", "两层一个")], [48, L("All 48", "全部 48 层")]],
      hint: p => L(`The other ${LAYERS - p.full} layers use linear attention. Qwen3-Next uses 1 in 4. Another mix is another model, so changing it restarts the server and loads 80 GB of weights.`, `其余 ${LAYERS - p.full} 层是线性注意力。Qwen3-Next 是四层一个。换一种组合就是换一个模型，所以会重启服务、加载 80 GB 权重。`) },
    { id: "prompt", type: "range", label: L("Prompt length", "Prompt 长度"), short: L("the prompt length", "prompt 长度"), value: 4000, steps: [1000, 2000, 4000, 8000, 16000, 32000, 64000], fmt: v => num(v) + " tok",
      hint: () => L("Each prompt varies by up to a quarter either way.", "每条 prompt 的长度在设定值上下浮动四分之一以内。") },
    { id: "out", type: "range", label: L("Average reply", "平均回答长度"), short: L("the average reply", "平均回答长度"), value: 500, steps: [100, 300, 500, 1000, 2000], fmt: v => num(v) + " tok",
      hint: () => L("Most replies are shorter than average and a few run several times longer.", "多数回答比平均短，少数会长好几倍。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 1, steps: [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8], fmt: v => v + L(" req/s", " 条/秒") }],
  questions: [
    { k: L("WHAT DECODE CARRIES", "decode 带着什么"), q: L("What does each request carry from prefill into decode?", "每条请求从 prefill 带进 decode 的是什么？"),
      set: { full: 48, prompt: 16000, out: 500, rate: 2 }, speed: 4,
      try: L("Every layer is full attention, so each request carries a key and a value for every token in all 48 layers. Watch the KV memory fill and the queue grow. Then switch to 1 in 4, which restarts the server with the hybrid model, and watch the green states and the much shorter blue caches in the zoom.",
        "每一层都是全注意力，所以每条请求在 48 层里都为每个 token 带着一对键和值。看 KV 显存怎样被占满、队列怎样变长。然后换成四层一个，服务会重启成混合模型，再看放大图里绿色的状态和短得多的蓝色缓存。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { full: 48 })), b = est(Object.assign({}, p, { full: 12 }));
        return L(`With all 48 layers full attention, a request with about ${num(a.ctx)} tokens of context carries ${fmtB(a.cache)} of keys and values into decode, ${fmtB(KVL * 48)} per token, so only about ${a.n} fit in the ${gbs(POOL)} left for them. The GPU can't decode enough replies at once, and requests pile up. In the hybrid, prefill folds the whole prompt into one state in each of the 36 linear layers, ${fmtB(LSTATE)} each, which is ${fmtB(b.st)} per request for any prompt. Only the 12 full layers still keep every token, ${fmtB(KVL * 12)} per token, so the request carries ${fmtB(b.st)} of state and ${fmtB(b.cache)} of cache, and about ${b.n} fit. Hand decode one fixed-size state per linear layer, and budget a growing cache for the full attention layers.`,
          `48 层全是全注意力时，一条上下文约 ${num(a.ctx)} token 的请求要把 ${fmtB(a.cache)} 的键和值带进 decode，每个 token ${fmtB(KVL * 48)}，所以留给它们的 ${gbs(POOL)} 只放得下约 ${a.n} 条。GPU 没法同时 decode 足够多的回答，请求就积起来了。混合模型里，prefill 把整段 prompt 折叠进 36 个线性层各自的一个状态，每个 ${fmtB(LSTATE)}，每条请求共 ${fmtB(b.st)}，prompt 多长都一样。只有 12 个全注意力层还为每个 token 存键和值，每个 token ${fmtB(KVL * 12)}，所以一条请求带着 ${fmtB(b.st)} 状态和 ${fmtB(b.cache)} 缓存，约能放 ${b.n} 条。交给 decode 的，是每个线性层一个大小固定的状态，再给全注意力层留出一块会增长的缓存。`); },
      checks: [{ run: 150, expect: v => v.growing && v.used > .85 && v.stShare === 0, says: "with all 48 layers full attention, caches fill the KV memory and the queue grows",
        then: { set: { full: 12 }, run: 300, expect: v => !v.growing && v.q < 5 && v.used < .7 && v.stShare > .1, says: "with 1 in 4, requests carry a fixed state and a shorter cache, and the queue drains" } }] },
    { k: L("LONGER PROMPTS", "prompt 变长"), q: L("The state never grows. Why do longer prompts still fill the memory?", "状态从不变大，prompt 变长为什么还是会占满显存？"),
      set: { full: 12, prompt: 2000, out: 1000, rate: 1.5 }, speed: 4,
      try: L("With 2,000-token prompts, more than half of what each request carries is its state. Raise the prompt length to 32,000 and watch the blue caches in the zoom grow while the green states stay the same, until the memory fills. Then try no full attention layers, which restarts the server.",
        "prompt 是 2,000 token 时，每条请求带的一大半是状态。把 prompt 长度调到 32,000，看放大图里蓝色的缓存怎样变长，绿色的状态却不变，直到显存被占满。然后试试没有全注意力层，这会重启服务。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { prompt: 2000 })), b = est(Object.assign({}, p, { prompt: 32000 })), c = est(Object.assign({}, p, { prompt: 32000, full: 0 }));
        return L(`Each request's ${fmtB(a.st)} of state is the same at 2,000 tokens and at 32,000, because each linear layer folds every token into the same matrix. But the 12 full attention layers still keep ${fmtB(KVL * 12)} for every token, so the cache grows from ${fmtB(a.cache)} to ${fmtB(b.cache)}, and the number of requests that fit drops from about ${a.n} to about ${b.n}. Long replies need many requests decoding at once, so the memory fills and the queue grows. With no full layers, a request carries only its state at any length, and about ${c.n} would fit. Hybrids keep a few full layers anyway, because a fixed state can't recall every earlier token exactly. So budget the cache of the full layers for the longest prompts you serve.`,
          `每条请求 ${fmtB(a.st)} 的状态在 2,000 token 和 32,000 token 时一样大，因为每个线性层都把所有 token 折叠进同一个矩阵。可 12 个全注意力层仍为每个 token 存 ${fmtB(KVL * 12)}，所以缓存从 ${fmtB(a.cache)} 涨到 ${fmtB(b.cache)}，放得下的请求从约 ${a.n} 条降到约 ${b.n} 条。回答长，就需要很多请求同时 decode，于是显存被占满，队列越排越长。没有全注意力层的话，不管多长，一条请求只带它的状态，约能放 ${c.n} 条。混合模型还是会留几层全注意力，因为固定大小的状态没法精确记住之前的每个 token。所以全注意力层的缓存，要按你要服务的最长 prompt 来留。`); },
      checks: [{ run: 120, expect: v => !v.growing && v.q < 5 && v.stShare > .45, says: "with 2,000-token prompts the queue stays short and states are about half of what requests carry",
        then: { set: { prompt: 32000 }, run: 240, expect: v => v.growing && v.used > .85 && v.stShare < .15, says: "with 32,000 the caches of the full layers fill the memory and the queue grows",
          then: { set: { full: 0 }, run: 300, expect: v => !v.growing && v.q < 5 && v.stShare === 1, says: "with no full layers each request carries only its state, and the queue drains" } } }] }],
  probe: (v, p) => ({ queue: v.q, running: v.S.run.length, decoding: v.dec, kv: pc(v.used), state: pc(v.stShare), tpot: Math.round(v.tpot * 1000), tput: Math.round(v.tput), demand: Math.round(v.e.demand), prefill: pc(v.pre), fit: v.e.n, pre: v.S.pre }),
  flow(v, p) {
    const S = v.S, col = r => [r.id, COL(r.id)];
    return {
      ctx: { text: v.down ? L("restarting", "重启中") : L(`${p.rate} req/s\n~${fmtN(p.prompt)} tok`, `${p.rate} 条/秒\n约 ${fmtN(p.prompt)} tok`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: v.q },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col) },
      kv: { gauge: v.used, gaugeLabel: L("used ", "已用 ") + pc(v.used), text: S.run.length ? "\n\n" + L("state ", "状态 ") + pc(v.stShare) : "" },
      decode: { dots: S.run.filter(r => r.stage === 3).slice(0, 40).map(col), count: v.dec, text: v.dec ? "\n\n" + ms(v.tpot) + L("/tok", "/token") : "" },
      out: { dots: S.recent.map(([id, c]) => [id, c]), text: "\n\n" + fmtN(v.tput) + " tok/s" }
    };
  },
  verdict(v, p) {
    const S = v.S, e = v.e;
    if (v.down) return { head: L("Loading the other model", "加载另一个模型"), cls: "warn", hot: "kv",
      text: L(`A model with ${mix(p.full)} is another set of weights, so the server loads 80 GB and nothing runs.`, `${mix(p.full)}的模型是另一套权重，服务要加载 80 GB，这期间什么都不跑。`) };
    if (S.readyAt > 0 && S.t - S.readyAt < 30 && (v.q > 3 || v.pre > .5)) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), cls: "warn", hot: "prefill",
      text: L("The requests that waited through the restart all need prefill again.", "重启期间积下的请求都要重新 prefill。") };
    if (v.kvFull && !v.shrinking) return { head: L("KV memory full, requests wait", "KV 显存满了，请求在等"), cls: "bad", hot: "kv",
      text: v.stShare > .5 ? L(`The fixed states make up ${pc(v.stShare)} of the memory in use, ${fmtB(e.st)} each, so few requests fit at once.`, `固定的状态占了已用显存的 ${pc(v.stShare)}，每条 ${fmtB(e.st)}，同时放不下几条。`)
        : L(`Caches of the ${S.full} full attention layers make up ${pc(1 - v.stShare)} of the memory in use, about ${fmtB(e.cache)} per request, so only about ${e.n} fit.`, `${S.full} 个全注意力层的缓存占了已用显存的 ${pc(1 - v.stShare)}，每条约 ${fmtB(e.cache)}，只放得下约 ${e.n} 条。`) };
    if (v.growing && v.pre > .5) return { head: L("Prefill can't keep up", "prefill 跟不上"), cls: "bad", hot: "prefill",
      text: L(`Each prompt takes about ${ms(e.tPre)} of GPU time${S.full ? ", and its full attention layers cost more the longer it is" : ""}, so prompts arrive faster than they're done.`, `每条 prompt 约占 ${ms(e.tPre)} GPU 时间${S.full ? "，而且越长，全注意力层越贵" : ""}，prompt 来得比做得快。`) };
    if (v.growing) return { head: L("Decode can't keep up", "decode 跟不上"), cls: "bad", hot: "decode",
      text: L(`Each step reads ${gbs(S.rd.w)} of weights, ${gbs(S.rd.kv)} of cache, and reads and writes ${gbs(S.rd.st)} of state, so tokens come out slower than requests ask for them.`, `每步要读 ${gbs(S.rd.w)} 权重、${gbs(S.rd.kv)} 缓存，再读写 ${gbs(S.rd.st)} 状态，输出跟不上请求的需要。`) };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched",
      text: L("The GPU is working through the requests that piled up.", "GPU 正在处理之前积下的请求。") };
    return { head: L("Keeping up", "跟得上"), cls: "good",
      text: S.full === LAYERS ? L(`Each request carries about ${fmtB(e.cache)} of cache into decode, and it grows with every token.`, `每条请求带着约 ${fmtB(e.cache)} 缓存进 decode，每多一个 token 就多一点。`)
        : L(`Each request carries ${fmtB(e.st)} of state, the same for any prompt${S.full ? `, and about ${fmtB(e.cache)} of cache that grows with every token` : ""}.`, `每条请求带着 ${fmtB(e.st)} 状态，prompt 多长都一样${S.full ? `，还有约 ${fmtB(e.cache)} 缓存，每多一个 token 就多一点` : ""}。`) };
  },
  metrics(v, p) {
    const e = v.e, S = v.S;
    return [
      [L("Running together", "同时在跑"), S.run.length, L(`about ${e.n} fit at this length`, `按这个长度约放得下 ${e.n} 条`)],
      [L("Carried into decode, each", "每条带进 decode 的"), fmtB(e.st + e.cache), S.full === LAYERS ? L("all cache, growing with every token", "全是缓存，随 token 增长") : S.full === 0 ? L("all state, the same for any prompt", "全是状态，prompt 多长都一样")
        : L(`state ${fmtB(e.st)} + cache ${fmtB(e.cache)}`, `状态 ${fmtB(e.st)} + 缓存 ${fmtB(e.cache)}`)],
      [L("Time per output token", "每个输出 token 的时间"), v.dec ? ms(v.tpot) : "–", S.full === LAYERS ? L(`reads ${gbs(S.rd.kv)} of cache a step`, `每步读 ${gbs(S.rd.kv)} 缓存`) : S.full === 0 ? L(`reads and writes ${gbs(S.rd.st)} of state`, `每步读写 ${gbs(S.rd.st)} 状态`)
        : L(`state ${gbs(S.rd.st)} · cache ${gbs(S.rd.kv)} a step`, `每步状态 ${gbs(S.rd.st)} · 缓存 ${gbs(S.rd.kv)}`)],
      [L("Output tokens per second", "每秒输出 token"), fmtN(v.tput), L(`demand ${fmtN(e.demand)}`, `需求 ${fmtN(e.demand)}`) + (S.pre ? L(` · ${S.pre} preempted`, ` · 抢占 ${S.pre}`) : "")]];
  },
  formula(p, v) {
    const e = est(Object.assign({}, p, { full: v.S.full })), f = v.S.full;
    return L(`each linear layer: 32 heads × 128 × 128 × 4 B + short conv state = ${fmtB(LSTATE)} · × ${LAYERS - f} layers = ${fmtB(e.st)} per request, any prompt
each full layer: K and V × 2 heads × 256 × 2 B = ${fmtB(KVL)} per token · × ${f} layers = ${fmtB(e.kv)} per token
${num(e.ctx)} tokens of context: ${fmtB(e.st)} + ${fmtB(e.cache)} = ${fmtB(e.per)} per request → about ${e.n} fit in ${gbs(POOL)}
each decode step reads every cache, and reads and writes every state: ${fmtB(e.ctx * e.kv + 2 * e.st)} per request`,
      `每个线性层：32 个头 × 128 × 128 × 4 B + 一点卷积状态 = ${fmtB(LSTATE)} · × ${LAYERS - f} 层 = 每条请求 ${fmtB(e.st)}，prompt 多长都一样
每个全注意力层：K 和 V × 2 个头 × 256 × 2 B = 每 token ${fmtB(KVL)} · × ${f} 层 = 每 token ${fmtB(e.kv)}
上下文 ${num(e.ctx)} token：${fmtB(e.st)} + ${fmtB(e.cache)} = 每条 ${fmtB(e.per)} → ${gbs(POOL)} 里约放 ${e.n} 条
每步 decode 读所有缓存，读写所有状态：每条请求 ${fmtB(e.ctx * e.kv + 2 * e.st)}`);
  },
  chart: {
    title: L("OUTPUT TOKENS PER SECOND, AND WHAT FILLS THE KV MEMORY", "每秒输出 token，以及 KV 显存里装的是什么"), every: 0.5, span: 120, min: 100,
    series: [
      { key: "tput", label: L("output tokens per second", "每秒输出 token"), color: "blue" },
      { key: "demand", label: L("demand: arrivals × average reply", "需求：到达速率 × 平均回答长度"), color: "ink-3", dash: true },
      { key: "cache", label: L("% of KV memory in caches", "缓存占 KV 显存 %"), color: "orange", axis: "right" },
      { key: "state", label: L("% of KV memory in states", "状态占 KV 显存 %"), color: "green", axis: "right" }],
    sample: (v, p) => ({ tput: v.tput, demand: v.e.demand, cache: 100 * v.cacheB / POOL, state: 100 * v.stateB / POOL })
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE KV MEMORY · WHAT EACH RUNNING REQUEST HOLDS", "放大 KV 显存 · 每条在跑的请求占着什么"),
    note: (p, v) => L(`${gbs(POOL)} for states and caches · ${v.S.run.length} requests`, `${gbs(POOL)} 给状态和缓存 · ${v.S.run.length} 条请求`),
    legend: [["green", L("state, the same size for any prompt", "状态，prompt 多长都一样大")], ["blue", L("cache of the full layers, grows per token", "全注意力层的缓存，随 token 增长")], ["fill", L("free", "空闲")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, f = S.full, st = (LAYERS - f) * LSTATE, kv = f * KVL;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      /* the whole pool as one bar: states, caches, free */
      const bar = 16, X = b => w * b / POOL;
      g.fillStyle = C.fill; g.fillRect(0, 0, w, bar);
      g.fillStyle = C.green; g.fillRect(0, 0, X(v.stateB), bar);
      g.fillStyle = C.blue; g.fillRect(X(v.stateB), 0, X(v.cacheB), bar);
      /* one row per running request, all to one scale: the largest a request gets at this prompt length */
      const rows = S.run.slice(0, small ? 18 : 24), top = bar + 10, foot = fs + 8, rh = Math.max(3, Math.min(9, (h - top - foot) / Math.max(1, rows.length)));
      let big = st; for (const r of S.run) big = Math.max(big, st + (r.P + r.O) * kv);
      const sx = b => (w - 2) * b / big;
      rows.forEach((r, i) => {
        const y = top + i * rh, toks = r.done + (r.stage === 3 ? r.gen : 0);
        g.globalAlpha = r.stage === 2 ? .55 : 1;
        g.fillStyle = C.green; g.fillRect(0, y, Math.max(1, sx(st)), rh - 1.5);
        g.fillStyle = C.blue; g.fillRect(sx(st), y, sx(toks * kv), rh - 1.5);
        g.globalAlpha = 1; g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(0, y, sx(st + (r.P + r.O) * kv), rh - 1.5);
      });
      if (!rows.length) { g.fillStyle = C.ink3; g.fillText(L("No request is running.", "没有在跑的请求。"), 0, top + fs); }
      g.fillStyle = C.ink2;
      const t = f === 0 ? L(`each row: ${fmtB(st)} of state, nothing that grows`, `每行：${fmtB(st)} 状态，没有会增长的部分`)
        : f === LAYERS ? L(`each row: ${fmtB(kv)} of cache per token, no state`, `每行：每 token ${fmtB(kv)} 缓存，没有状态`)
          : L(`each row: ${fmtB(st)} of state + ${fmtB(kv)} of cache per token · outline = full length`, `每行：${fmtB(st)} 状态 + 每 token ${fmtB(kv)} 缓存 · 外框是写完时的长度`);
      g.fillText(K.clip(g, t, w), 0, h - 3);
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Loading the model with ${f === 0 ? "no full layers" : f === LAYERS ? "48 full layers" : f + " full layers"} · ${fmtT(S.readyAt - S.t)} left`, `加载${f === 0 ? "没有全注意力层" : f + " 层全注意力"}的模型 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests come in at random times, on average at the rate you set. Prompts vary by up to a quarter either way, and replies vary a lot more.", "请求在随机的时刻到来，平均速率就是你设的值。prompt 长度在设定值上下浮动四分之一以内，回答的长短差得更多。")],
    [L("Admission reserves a state", "接纳时先留一个状态"), L("A request is admitted when its state, one per linear layer, and the cache for its prompt fit in KV memory. The state's size is fixed, so it's reserved whole, and the cache grows as tokens come in.", "状态（每个线性层一个）和 prompt 的缓存都放得下，请求才被接纳。状态大小固定，所以一次留够，缓存则随 token 增长。")],
    [L("Prefill carries the state across chunks", "Prefill 在块之间传递状态"), L(`Prompts go through in chunks of up to ${num(BUDGET)} tokens per step. Each linear layer computes a chunk in parallel and passes its state to the next chunk, and each full layer writes a key and a value for every token.`, `prompt 按每步最多 ${num(BUDGET)} 个 token 分块计算。每个线性层并行算完一块，再把状态传给下一块；每个全注意力层为每个 token 写一对键和值。`)],
    [L("Decode reads both, every step", "Decode 每步两样都要读"), L("Every step adds one token to each running reply. Each linear layer reads its state, updates it and writes it back, and each full layer reads the whole cache. The step also reads the expert weights the batch's tokens are routed to.", "每一步给每条在跑的回答加一个 token。每个线性层读出状态、更新、再写回去，每个全注意力层读整段缓存。这一步还要读这批 token 路由到的专家权重。")],
    [L("Memory decides how many run", "显存决定能跑几条"), L("When KV memory runs out, the newest request is preempted and recomputed later. Requests that hold less leave room for more of them to decode at once.", "KV 显存用完时，最新的请求被抢占，之后重算。每条请求占得越少，能同时 decode 的就越多。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many tokens the GPU puts out each second, and the dashed line is how many your traffic asks for. On the right axis, orange is the share of KV memory in caches and green the share in states. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.", "蓝线是 GPU 每秒实际输出多少 token，虚线是流量要求多少。右轴上，橙线是缓存占 KV 显存的比例，绿线是状态占的比例。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. One H200 serves a model shaped like Qwen3-Next-80B-A3B, from its config.json on Hugging Face: 48 layers, 512 experts with 10 routed per token, about 3B parameters active per token, and 80 GB of weights in FP8. In Qwen3-Next, one layer in four is full attention, with 2 KV heads of 256, and the rest are Gated DeltaNet layers with 32 value heads of 128. The other layer mixes are what-ifs on the same shape. The state is kept in FP32, as the reference kernels accumulate it, and BF16 would halve it. The GPU has 141 GB, 4.8 TB/s, 989 TFLOPS of dense BF16 and 1,979 of FP8, from NVIDIA's datasheet. States and caches get 90% of memory minus the weights and 3 GB, each step takes up to ${num(BUDGET)} tokens and at most 256 requests, and a step reads what it needs at 80% of peak bandwidth or computes at up to 45% of peak, whichever takes longer. A step reads the expert weights its tokens are routed to, with experts picked at random. Changing the layer mix restarts the server, which loads the weights at 2 GB per second.`,
    `这是一个近似模型，在浏览器里实时运行。一张 H200 服务一个形状像 Qwen3-Next-80B-A3B 的模型，参数取自它在 Hugging Face 上的 config.json：48 层，512 个专家、每个 token 路由到 10 个，每个 token 约激活 3B 参数，FP8 权重 80 GB。Qwen3-Next 每四层有一层全注意力，2 个 256 维的 KV 头；其余是 Gated DeltaNet 层，32 个 128 维的 value 头。其他层组合是同一形状上的假设。状态按 FP32 存，因为参考 kernel 用 FP32 累加，换成 BF16 能减半。GPU 有 141 GB 显存、4.8 TB/s 带宽、989 TFLOPS BF16 和 1,979 TFLOPS FP8 稠密算力，取自 NVIDIA 数据手册。状态和缓存得到 90% 显存减去权重和 3 GB；每步最多 ${num(BUDGET)} 个 token、最多 256 条请求；每一步按峰值带宽的 80% 读要用的数据，或者按最多峰值算力的 45% 计算，取较慢的那个。每一步只读这批 token 路由到的专家权重，专家按随机选取估算。换层的组合会重启服务，按每秒 2 GB 加载权重。`)
};

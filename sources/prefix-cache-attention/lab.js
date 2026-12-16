/* Prefix cache attention: one GPU serving requests that open with the same long text, with prefix caching on, live.
   Built by scripts/lab.py into episodes/prefix-cache-attention/interactive.html; checked headless by
   scripts/lab_check.py. Model shape: Llama 3.1 8B config.json on Hugging Face (32 layers, hidden 4096, 8 KV heads
   of 128); GPU: NVIDIA H100 SXM datasheet (80 GB, 3.35 TB/s, 989 TFLOPS dense BF16). Blocks of 16 tokens and a
   token budget of 8,192 per step, as vLLM's defaults. */
const PARAMS = 8.03e9, LAYERS = 32, HID = 4096, KVTOK = 2 * 32 * 8 * 128 * 2, WB = PARAMS * 2;
const MEM = 80 * GB, BW = 3.35e12, FLOPS = 989e12, BWEFF = 0.8, MFU = 0.55, T0 = 1.5e-3, LOAD = 2 * GB;   // LOAD: weights reload at 2 GB/s on a restart
const BLK = 16, BUDGET = 8192, MAXSEQ = 256, QCAP = 3000, TT = 2, TP = 0.05;   // targets: first token within 2 s, 50 ms per output token
const POOL = MEM * 0.9 - WB - 1.5 * GB, NT = Math.floor(POOL / KVTOK), SPARE = Math.ceil(NT * 0.01);
const APAIR = 4 * LAYERS * HID;   // FLOPs for one query-key pair in every layer: the score and the weighted value
const BWB = BW * BWEFF;
const eff = n => MFU * n / (n + 256);   // a small step keeps the GPU less busy
const COL = id => [0, 1, 4][id % 3];
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pc = x => Math.round(x * 100) + "%";
const mio = x => (x / 1e6).toFixed(x < 1e7 ? 2 : 1) + "M";
const ms = s => s >= 1 ? s.toFixed(1) + " s" : Math.round(s * 1000) + " ms";
const gbs = b => (b / GB).toFixed(b < 10 * GB ? 2 : 1) + " GB";
const flops = (nw, off) => 2 * PARAMS * nw + APAIR * nw * (off + (nw + 1) / 2);   // nw new tokens after off tokens already in the cache
/* the back-of-envelope for one typical request */
function est(p) {
  const P = p.shared + p.own, m = Math.floor(p.diff * p.shared / BLK) * BLK, h = m, nw = P - h;
  const miss = P * (P + 1) / 2, hit = nw * h + nw * (nw + 1) / 2;
  const fMiss = flops(P, 0), fHit = flops(nw, h), e = eff(BUDGET);
  const ctx = P + p.out / 2, rd = ctx * KVTOK, demand = p.rate * p.out;
  /* a step while replies decode: weights once, then every running reply's KV, or the shared part once with cascade */
  const den = 1 - demand * (p.cascade ? (ctx - h) * KVTOK : rd) / BWB;
  const step = den > 0 ? (T0 + (WB + (p.cascade ? h * KVTOK : 0)) / BWB) / den : Infinity;
  return { P, m, h, nw, miss, hit, cross: nw * h, local: nw * (nw + 1) / 2, fMiss, fHit, tMiss: fMiss / (FLOPS * e), tHit: fHit / (FLOPS * e), ctx, rd, demand, need: demand * rd, step };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, casc: p0.cascade, next: 0, queue: [], run: [], recent: [], qhist: [], steps: [], firsts: [], hits: [], work: [], id: 0, readyAt: 0, cached: 0, pre: 0, rej: 0, fin: 0, last: null, bytes: 0 };
  const outLen = m => Math.max(2, Math.round(m * 0.7 * Math.exp(0.8 * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()))));
  const own = r => r.done + (r.stage === 3 ? r.gen : 0) - r.sh;   // KV this request holds by itself
  function held() { let n = S.cached; for (const r of S.run) n += own(r); return n; }
  function requeue(r) { r.stage = 1; r.tgt = r.P + r.gen; r.done = 0; r.sh = 0; S.queue.unshift(r); }   // recomputed later: prompt and the reply so far
  function deploy() {
    for (let i = S.run.length - 1; i >= 0; i--) requeue(S.run[i]);
    S.run = []; S.cached = 0; S.casc = S.p.cascade; S.readyAt = S.t + WB / LOAD;
  }
  function arrive() {
    const p = S.p, U = Math.max(16, Math.round(p.own * (0.5 + R())));
    /* everything before the first difference is the same shared text, so it can match what an earlier request left in the cache */
    const r = { id: S.id++, arr: S.next, sh0: p.shared, m: Math.floor(p.diff * p.shared), U, P: p.shared + U, O: outLen(p.out), gen: 0, done: 0, h: 0, sh: 0, stage: 1, first: -1 };
    r.tgt = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, p.rate);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt) { S.t = Math.min(target, S.next, S.readyAt); return; }
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    /* every decoding reply needs room for one more token; when there's none the newest is preempted */
    let dec = S.run.filter(r => r.stage === 3);
    while (dec.length && NT - held() < dec.length) { const v = S.run.pop(); requeue(v); S.pre++; dec = S.run.filter(r => r.stage === 3); }
    let budget = BUDGET - dec.length, flo = 0, bytes = WB, n = dec.length, maxSh = 0, preF = 0;
    for (const r of dec) {
      const ctx = r.P + r.gen;
      flo += 2 * PARAMS + APAIR * ctx;
      bytes += (S.casc ? ctx - r.sh : ctx) * KVTOK; maxSh = Math.max(maxSh, r.sh);
    }
    if (S.casc && dec.length) bytes += maxSh * KVTOK;   // cascade: the shared blocks are read once for the whole batch
    const decBytes = bytes - WB;
    /* prompt chunks: requests partway through first, then new ones from the head of the queue while memory and budget allow */
    const chunks = [];
    for (const r of S.run) if (r.stage === 2 && budget > 0) { const c = Math.min(budget, r.tgt - r.done); chunks.push([r, c]); budget -= c; }
    S.headWait = null;
    while (budget > 0 && S.queue.length && S.run.length < MAXSEQ) {
      const r = S.queue[0], h = Math.min(Math.floor(r.m / BLK) * BLK, S.cached, r.tgt - 1), need = r.tgt - h + 1;
      if (NT - held() - need < SPARE) {
        if (S.cached && !S.run.some(x => x.sh > 0)) { S.cached = 0; continue; }   // nobody uses the cached prefix, so its blocks are evicted
        S.headWait = r; break;
      }
      S.queue.shift(); r.h = h; r.sh = h; r.done = h; r.stage = 2; S.run.push(r);
      const c = Math.min(budget, r.tgt - r.done); chunks.push([r, c]); budget -= c;
    }
    if (!n && !chunks.length) {
      if (S.headWait && !S.run.length && S.headWait.tgt + 1 > NT - SPARE) { S.queue.shift(); S.rej++; }
      S.t = Math.min(target, S.next); return;
    }
    for (const [r, c] of chunks) { preF += flops(c, r.done); bytes += (r.done + c) * KVTOK; n += c; }
    flo += preF;
    const tc = flo / (FLOPS * eff(n)), tm = bytes / BWB, dur = T0 + Math.max(tm, tc);
    S.t += dur; S.bytes = bytes;
    const tPre = preF / (FLOPS * eff(n)), tDec = dec.length ? (WB + decBytes) / BWB + (flo - preF) / (FLOPS * eff(n)) : 0;
    S.work.push([S.t, tPre, tDec]);
    if (dec.length) S.steps.push([S.t, dur]);
    let out = 0;
    for (const r of dec) { r.gen++; out++; }
    for (const [r, c] of chunks) {
      r.done += c;
      /* full blocks of the shared text become the cache, for every request that comes after */
      const k = Math.floor(Math.min(r.done, r.m) / BLK) * BLK;
      if (k > S.cached) { S.cached = k; r.sh = k; }
      S.last = r;
      if (r.done >= r.tgt) {
        r.stage = 3;
        if (r.first < 0) { r.first = S.t; r.gen = 1; out++; S.firsts.push([S.t, S.t - r.arr]); S.hits.push([S.t, r.h, r.P]); }
      }
    }
    S.outs = (S.outs || 0) + out; S.steps.length && (S.steps[S.steps.length - 1].out = out);
    S.tok = S.tok || []; S.tok.push([S.t, out]);
    for (let i = S.run.length - 1; i >= 0; i--) {
      const r = S.run[i];
      if (r.stage === 3 && r.gen >= r.O) {
        S.run.splice(i, 1); S.fin++;
        const tpot = r.gen > 1 ? (S.t - r.first) / (r.gen - 1) : 0;
        S.recent.push([r.id, r.first - r.arr <= TT && tpot <= TP]);
      }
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
      cut(S.qhist, Math.max(60, 30 / S.p.rate)); cut(S.steps, 5); cut(S.tok || [], 5); cut(S.firsts, 30); cut(S.hits, 30); cut(S.work, 10);
    },
    set(p, id) {
      S.p = p;
      if (id === "cascade") deploy();   // another attention kernel means restarting the engine
    },
    view() {
      const p = S.p, t = S.t, q = S.queue.length, e = est(p);
      const fs = S.firsts.map(x => x[1]).sort((a, b) => a - b);
      let ttft = fs.length ? fs[Math.floor(fs.length / 2)] : 0;
      if (q && t - S.queue[0].arr > ttft) ttft = Math.max(ttft, t - S.queue[0].arr);   // the head of a long queue has already waited this long
      let sd = 0; for (const s of S.steps) sd += s[1];
      const tpot = S.steps.length ? sd / S.steps.length : 0;
      let hh = 0, hp = 0; for (const x of S.hits) { hh += x[1]; hp += x[2]; }
      let wp = 0, wd = 0; for (const x of S.work) { wp += x[1]; wd += x[2]; }
      const tk = S.tok || [], span = tk.length > 1 ? t - tk[0][0] : 0; let no = 0; for (const x of tk) no += x[1];
      const tput = span > 0 ? no / span : 0;
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * e.demand));
      const shrinking = !growing && q > 8 && (known ? q < qh[0][1] - 2 : tput > e.demand);
      const dec = S.run.filter(r => r.stage === 3).length, kv = S.run.length ? S.bytes - WB : 0;
      return { S, e, q, ttft, tpot, hit: hp ? hh / hp : 0, seen: S.hits.length, pre: wp + wd ? wp / (wp + wd) : 0, tput, growing, shrinking, dec,
        used: (S.cached + S.run.reduce((a, r) => a + Math.max(0, r.done + (r.stage === 3 ? r.gen : 0) - r.sh), 0)) / NT, shared: S.cached, read: kv, down: t < S.readyAt };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("What does attention still compute after a prefix cache hit? One H100 serves Llama 3.1 8B to requests that all open with the same long text, such as a system prompt and a few documents, followed by each user's own question. The server keeps the KV of the shared text in its cache, so a later request skips computing it. Pick a question or change anything on the left, and every change is marked on the curve at the bottom.",
    "命中前缀缓存之后，注意力还要算什么？一张 H100 服务 Llama 3.1 8B，每条请求都以同一段长文本开头，比如系统提示词加几篇文档，后面再接用户自己的问题。服务把这段共享文本的 KV 留在缓存里，后来的请求就不用再算。选下面一个问题，或者随意改左边的条件，每次改动都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or move where requests first differ and watch the attention pairs in the zoom.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改请求从哪里开始不同，看放大图里的注意力配对怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE GPU SERVING LLAMA 3.1 8B", "整个任务 · 一张 GPU 服务 Llama 3.1 8B"),
  enter: "ctx",
  speed: 4,
  settle: p => Math.max(6, 8 / p.rate),
  controls: [
    { id: "diff", type: "seg", label: L("Requests first differ", "请求从哪里开始不同"), short: L("where requests first differ", "请求开始不同的位置"), value: 1,
      options: [[0, L("At the start", "开头")], [0.5, L("Halfway in", "一半处")], [1, L("After shared text", "共享文本之后")]],
      hint: p => p.diff === 0 ? L("A line that differs per user, such as a name or the time, comes first, so no block matches. Only new requests see a change.", "每个用户都不一样的一行，比如名字或时间，放在最前面，于是没有一块能匹配。改动只影响之后到达的请求。")
        : p.diff < 1 ? L("The per-user line sits halfway through the shared text, so only the blocks before it match. Only new requests see a change.", "每个用户不一样的那行放在共享文本中间，只有它前面的块能匹配。改动只影响之后到达的请求。")
          : L("Every request repeats the shared text exactly, so all its full blocks can come from the cache. Only new requests see a change.", "每条请求都原样重复共享文本，它的完整块都能从缓存里取。改动只影响之后到达的请求。") },
    { id: "shared", type: "range", label: L("Shared text", "共享文本"), short: L("the shared text", "共享文本"), value: 16000, steps: [1000, 2000, 4000, 8000, 16000, 32000], fmt: v => num(v) + " tok",
      hint: () => L("The same system prompt and documents at the start of every request. A longer one only adds text at its end.", "每条请求开头都一样的系统提示词和文档。加长只是在它末尾添内容。") },
    { id: "own", type: "range", label: L("Each user's question", "每个用户的问题"), short: L("the question length", "问题长度"), value: 500, steps: [100, 250, 500, 1000, 2000, 4000], fmt: v => num(v) + " tok",
      hint: () => L("Each question varies by up to half either way.", "每个问题的长度在设定值上下浮动一半以内。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 2, steps: [0.5, 1, 1.5, 2, 3, 4, 6, 8, 10], fmt: v => v + L(" req/s", " 条/秒") },
    { id: "out", type: "range", label: L("Average reply", "平均回答长度"), short: L("the average reply", "平均回答长度"), value: 300, steps: [100, 200, 300, 500, 800], fmt: v => num(v) + " tok",
      hint: () => L("Most replies are shorter than average and a few run several times longer.", "多数回答比平均短，少数会长好几倍。") },
    { id: "cascade", type: "check", label: L("Read the shared prefix once per step", "每步只读一次共享前缀"), short: L("reading the prefix once", "只读一次前缀"), value: false,
      hint: p => L("An attention kernel that reads the shared blocks once for every reply in the batch, called cascade attention. Changing the kernel restarts the server.", "一种注意力 kernel，让一批回答共用一次对共享块的读取，叫 cascade attention。换 kernel 要重启服务。") }],
  questions: [
    { k: L("WHAT A HIT SKIPS", "命中省掉了什么"), q: L("What does a prefix cache hit save, and what does it still compute?", "命中前缀缓存，省掉了什么，又还要算什么？"),
      set: { diff: 0, shared: 16000, own: 500, rate: 2, out: 300, cascade: false }, speed: 4,
      try: L("Every request opens with a line of its own, such as the user's name, so no block matches and each prompt is computed from scratch. Watch the queue and the blue line grow. Then move the first difference after the shared text, and watch the zoom, where most rows of the triangle drop out but the new rows still reach all the way back.",
        "每条请求开头都是自己的一行，比如用户名，于是没有一块能匹配，每条 prompt 都从头算。看队列和蓝线怎样变长。然后把开始不同的位置挪到共享文本之后，看放大图：三角形大部分行都不用算了，可新的行仍然一直伸到最左边。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { diff: 0 })), b = est(Object.assign({}, p, { diff: 1 }));
        return L(`With a miss, every one of the ${num(a.P)} prompt positions makes a query, and each query is scored against its own key and every earlier one. That's ${mio(a.miss)} pairs per head in every layer, plus all ${num(a.P)} tokens through the weights, about ${ms(a.tMiss)} of GPU time per prompt, so ${p.rate} prompts a second is more than the GPU can do. With a hit, the KV of the first ${num(b.h)} tokens is already in the cache, so their query rows drop out. But each of the ${num(b.nw)} new queries still needs every cached key, so ${mio(b.cross)} of the ${mio(b.hit)} pairs left reach back into the prefix, and only ${mio(b.local)} stay among the new tokens. The prompt now takes about ${ms(b.tHit)}, so the queue drains. A hit skips the prefix's own queries, not its keys and values, since every new token still attends to the whole prefix.`,
          `没命中时，prompt 的 ${num(a.P)} 个位置每个都要出一个查询，每个查询都要和自己以及之前所有位置的键算分数。每层每个头是 ${mio(a.miss)} 对，再加上 ${num(a.P)} 个 token 都要过一遍权重，每条 prompt 约占 ${ms(a.tMiss)} 的 GPU 时间，所以每秒 ${p.rate} 条已经超出 GPU 的能力。命中时，前 ${num(b.h)} 个 token 的 KV 已经在缓存里，它们的查询行就不用算了。可 ${num(b.nw)} 个新查询每个仍然要用到所有缓存里的键，剩下的 ${mio(b.hit)} 对里有 ${mio(b.cross)} 对伸回前缀，只有 ${mio(b.local)} 对留在新 token 之间。现在一条 prompt 约要 ${ms(b.tHit)}，队列被消化掉。命中省掉的是前缀自己的查询，不是它的键和值，因为每个新 token 仍然要关注整个前缀。`); },
      checks: [{ run: 120, expect: v => v.growing && v.ttft > 10 && v.hit < .02 && v.pre > .5, says: "with a line of its own at the start, every prompt misses and prefill can't keep up",
        then: { set: { diff: 1 }, run: 200, expect: v => !v.growing && v.q < 5 && v.ttft < 1 && v.hit > .9, says: "with the first difference after the shared text, prompts hit and first tokens come fast" } }] },
    { k: L("THE PREFIX STILL COUNTS", "前缀照样算数"), q: L("Every request hits. Why does a longer shared text still slow replies down?", "每条请求都命中了，共享文本变长，回答为什么还是变慢？"),
      set: { diff: 1, shared: 4000, own: 500, rate: 3, out: 300, cascade: false }, speed: 4,
      try: L("Every request hits the cache, and replies come fast. Raise the shared text to 32,000 tokens and watch the orange line, the time per output token, while prompts keep hitting. Then turn on reading the shared prefix once per step, which restarts the server.",
        "每条请求都命中缓存，回答来得很快。把共享文本调到 32,000 token，看橙线，也就是每个输出 token 的时间，而 prompt 照样命中。然后打开“每步只读一次共享前缀”，这会重启服务。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { shared: 4000, cascade: false })), b = est(Object.assign({}, p, { shared: 32000, cascade: false })), c = est(Object.assign({}, p, { shared: 32000, cascade: true }));
        return L(`A hit only skips work in prefill. After the prompt, each reply token is a new query that sees every prompt position, so with ${num(b.P)} prompt tokens it scores about ${num(b.ctx)} pairs, hit or miss. To do that the GPU reads the keys and values of the whole context, about ${gbs(b.rd)} per reply per step with 32,000 shared tokens, against ${gbs(a.rd)} with 4,000 tokens. Most kernels read each reply's blocks separately, even when replies share the same physical blocks, so ${p.rate} requests a second with ${num(p.out)}-token replies ask for ${(b.need / 1e12).toFixed(1)} TB/s of KV reads, more than the H100's 3.35 TB/s. A cascade kernel reads the shared blocks once for the whole batch and each reply's own tokens separately, so a step reads ${gbs(b.h * KVTOK)} of shared KV once, and each reply token takes about ${ms(c.step)}. The pairs are all still computed, but the reads are shared.`,
          `命中只省 prefill 里的工作。prompt 之后，每个回答 token 都是一个新查询，要看所有 prompt 位置，所以 prompt 有 ${num(b.P)} 个 token 时，它要算约 ${num(b.ctx)} 对，命中与否都一样。为此 GPU 得读整段上下文的键和值，共享文本 32,000 token 时，每条回答每步约 ${gbs(b.rd)}，而 4,000 token 时是 ${gbs(a.rd)}。多数 kernel 各读各的块，即使这些回答共用同一批物理块，所以每秒 ${p.rate} 条、每条回答 ${num(p.out)} token，要求每秒读 ${(b.need / 1e12).toFixed(1)} TB 的 KV，超过 H100 的 3.35 TB/s。cascade kernel 让整批回答共用一次对共享块的读取，各自的 token 再分开读，于是每步只读一次 ${gbs(b.h * KVTOK)} 的共享 KV，每个回答 token 约 ${ms(c.step)}。配对一个都没少算，只是读取共用了。`); },
      checks: [{ run: 90, expect: v => !v.growing && v.q < 5 && v.tpot < .02 && v.hit > .85, says: "with 4,000 shared tokens every request hits and reply tokens come fast",
        then: { set: { shared: 32000 }, run: 150, expect: v => v.tpot > .1 && v.hit > .9 && v.pre < .3, says: "with 32,000 every request still hits, but each reply token waits for the whole prefix to be read",
          then: { set: { cascade: true }, run: 300, expect: v => !v.growing && v.q < 5 && v.tpot < .03, says: "reading the shared prefix once per step brings reply tokens back to fast" } } }] }],
  probe: (v, p) => ({ queue: v.q, running: v.S.run.length, ttft: +v.ttft.toFixed(2), tpot: Math.round(v.tpot * 1000), hit: pc(v.hit), prefill: pc(v.pre), tput: Math.round(v.tput), demand: Math.round(v.e.demand), kv: pc(v.used), read: +(v.read / GB).toFixed(1), pre: v.S.pre }),
  flow(v, p) {
    const S = v.S, col = r => [r.id, COL(r.id)];
    return {
      ctx: { text: v.down ? L("restarting", "重启中") : L(`${p.rate} req/s\n${fmtN(p.shared)}+${fmtN(p.own)} tok`, `${p.rate} 条/秒\n${fmtN(p.shared)}+${fmtN(p.own)} tok`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: v.q },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col), text: v.seen ? "\n\n" + L("hit ", "命中 ") + pc(v.hit) : "" },
      kv: { gauge: v.used, gaugeLabel: L("used ", "已用 ") + pc(v.used) },
      decode: { dots: S.run.filter(r => r.stage === 3).slice(0, 40).map(col), count: v.dec, text: v.dec ? "\n\n" + ms(v.tpot) + L("/tok", "/token") : "" },
      out: { dots: S.recent.map(([id, ok]) => [id, ok ? 2 : 3]), text: "\n\n" + fmtN(v.tput) + " tok/s" }
    };
  },
  verdict(v, p) {
    const S = v.S, e = v.e;
    if (v.down) return { head: L("Restarting with the new kernel", "换上新的 kernel 重启"), cls: "warn", hot: "decode",
      text: L(`The server is loading ${(WB / GB).toFixed(0)} GB of weights, and the cache starts empty, so nothing runs and new requests queue up.`, `服务在加载 ${(WB / GB).toFixed(0)} GB 权重，缓存也清空了，什么都不跑，新请求只能排队。`) };
    if (S.readyAt > 0 && S.t - S.readyAt < 30 && (v.q > 3 || v.pre > .5)) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), cls: "warn", hot: "prefill",
      text: L("The requests that waited through the restart all need prefill, and the first one fills the cache again.", "重启期间积下的请求都要 prefill，第一条会重新把缓存填上。") };
    if (v.growing && (v.pre > .5 || (v.hit < .5 && v.pre > .35))) return { head: v.hit < .5 ? L("Prompts miss, prefill can't keep up", "没命中，prefill 跟不上") : L("Prefill can't keep up", "prefill 跟不上"), cls: "bad", hot: "prefill",
      text: v.hit < .5 ? L(`Requests differ from ${p.diff ? "token " + num(Math.floor(p.diff * p.shared)) : "the first token"}, so each one computes ${num(e.nw)} prompt tokens, about ${ms(e.tHit)} of GPU time, and they arrive faster than that.${v.used > .9 ? " Each also keeps its own copy of the shared text, so KV memory fills too." : ""}`, `请求从${p.diff ? "第 " + num(Math.floor(p.diff * p.shared)) + " 个 token" : "第一个 token"} 开始就不同，每条要算 ${num(e.nw)} 个 prompt token，约 ${ms(e.tHit)} GPU 时间，而它们来得比这还快。${v.used > .9 ? "每条还各存一份共享文本，KV 显存也满了。" : ""}`)
        : L(`Each prompt still computes ${num(e.nw)} new tokens against ${num(e.h)} cached keys, about ${ms(e.tHit)} of GPU time, and they arrive faster than that.`, `每条 prompt 仍要算 ${num(e.nw)} 个新 token，对着 ${num(e.h)} 个缓存的键，约 ${ms(e.tHit)} GPU 时间，而它们来得比这还快。`) };
    if (v.growing && S.headWait && v.used > .9) return { head: L("KV cache full, requests wait", "KV cache 满了，请求在等"), cls: "bad", hot: "kv",
      text: v.hit < .5 ? L(`Every request keeps its own copy of the shared text, ${num(p.shared)} tokens each, so the cache fills up.`, `每条请求都自己存一份共享文本，每份 ${num(p.shared)} 个 token，缓存很快就满了。`)
        : L("Running requests fill the KV memory, so new ones wait.", "在跑的请求占满了 KV 显存，新请求只能等。") };
    if (v.growing) return { head: L("Decode can't keep up", "decode 跟不上"), cls: "bad", hot: "decode",
      text: L(`Each step reads ${gbs(v.read)} of KV, because every reply token attends to its whole prompt, so tokens come out slower than requests ask for them.`, `每步要读 ${gbs(v.read)} 的 KV，因为每个回答 token 都要关注它的整段 prompt，于是输出跟不上请求的需要。`) };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched",
      text: L("The GPU is working through the requests that piled up.", "GPU 正在处理之前积下的请求。") };
    if (v.tpot > TP) return { head: L("Replies come slowly", "回答出得慢"), cls: v.tpot > 3 * TP ? "bad" : "warn", hot: "decode",
      text: v.pre > .5 ? L(`Each reply token takes ${ms(v.tpot)}, because prompt chunks fill most of every step the replies share.`, `每个回答 token 要 ${ms(v.tpot)}，因为 prompt 分块占了回答所在每一步的大半时间。`)
        : L(`Each reply token takes ${ms(v.tpot)}, because each step reads ${gbs(v.read)} of KV, the whole context of every running reply${v.hit > .5 ? ", cache hit or not" : ""}.`, `每个回答 token 要 ${ms(v.tpot)}，因为每步要读 ${gbs(v.read)} 的 KV，也就是每条在跑的回答的整段上下文${v.hit > .5 ? "，命中与否都一样" : ""}。`) };
    if (v.ttft > TT) return { head: L("First tokens come late", "第一个 token 来得晚"), cls: "warn", hot: "prefill",
      text: L(`Half the requests wait more than ${ms(v.ttft)} for their first token.`, `一半的请求要等 ${ms(v.ttft)} 以上才拿到第一个 token。`) };
    if (v.seen && v.hit > .5) return { head: L("Hits skip the prefix's queries", "命中省掉了前缀的查询"), cls: "good",
      text: L(`${pc(v.hit)} of prompt tokens come from the cache, so prefill computes only the new ones, but each still attends to all ${num(e.h)} cached keys.`, `${pc(v.hit)} 的 prompt token 来自缓存，prefill 只算新的那些，但每个新 token 仍要关注全部 ${num(e.h)} 个缓存的键。`) };
    return { head: L("Keeping up", "跟得上"), cls: "good",
      text: L("Prompts are computed in full, but the GPU keeps up with them.", "prompt 都是从头算的，但 GPU 跟得上。") };
  },
  metrics(v, p) {
    const e = v.e;
    return [
      [L("Prompt tokens from the cache", "来自缓存的 prompt token"), v.seen ? pc(v.hit) : "–", L(`${num(e.h)} cached · ${num(e.nw)} new each`, `缓存 ${num(e.h)} · 每条新算 ${num(e.nw)}`)],
      [L("First token, median", "第一个 token，中位数"), ms(v.ttft), L(`prefill ~${ms(e.tHit)} of GPU each`, `每条 prefill 约 ${ms(e.tHit)} GPU`)],
      [L("Time per output token", "每个输出 token 的时间"), v.dec ? ms(v.tpot) : "–", L(`reads ${gbs(v.read)} of KV per step`, `每步读 ${gbs(v.read)} KV`)],
      [L("Output tokens per second", "每秒输出 token"), fmtN(v.tput), L(`demand ${fmtN(e.demand)}`, `需求 ${fmtN(e.demand)}`) + (v.S.pre ? L(` · ${v.S.pre} preempted`, ` · 抢占 ${v.S.pre}`) : "")]];
  },
  formula(p, v) {
    const e = est(p), m = est(Object.assign({}, p, { diff: 0 }));
    return L(`prompt = ${num(p.shared)} shared + ${num(p.own)} own = ${num(e.P)} tokens · first difference at token ${num(Math.floor(p.diff * p.shared))}, so ${num(e.h)} come from the cache
a miss: ${num(e.P)} query rows, each scored against itself and every earlier key = ${mio(e.miss)} pairs per head, per layer
${e.h ? `a hit: ${num(e.nw)} new rows × ${num(e.h)} cached keys + ${mio(e.local)} new pairs = ${mio(e.hit)} (${pc(e.hit / e.miss)}) · GPU ${ms(e.tHit)} vs ${ms(m.tMiss)}` : `nothing matches, so every request pays the miss · GPU ${ms(m.tMiss)} per prompt`}
each reply token: ~${num(e.ctx)} pairs, and ${gbs(e.rd)} of KV read per reply, hit or miss`,
      `prompt = 共享 ${num(p.shared)} + 自己的 ${num(p.own)} = ${num(e.P)} token · 从第 ${num(Math.floor(p.diff * p.shared))} 个 token 开始不同，所以 ${num(e.h)} 个来自缓存
没命中：${num(e.P)} 个查询行，每行对自己和之前所有的键 = 每层每头 ${mio(e.miss)} 对
${e.h ? `命中：${num(e.nw)} 个新行 × ${num(e.h)} 个缓存的键 + ${mio(e.local)} 对新配对 = ${mio(e.hit)}（${pc(e.hit / e.miss)}）· GPU ${ms(e.tHit)}，没命中 ${ms(m.tMiss)}` : `没有一块能匹配，每条请求都按没命中算 · 每条 prompt GPU ${ms(m.tMiss)}`}
每个回答 token：约 ${num(e.ctx)} 对，每条回答读 ${gbs(e.rd)} KV，命中与否都一样`);
  },
  chart: {
    title: L("TIME TO FIRST TOKEN AND TIME PER OUTPUT TOKEN", "第一个 token 的等待时间，和每个输出 token 的时间"), every: 0.5, span: 120, min: 1,
    series: [
      { key: "ttft", label: L("first token, median, seconds", "第一个 token，中位数，秒"), color: "blue" },
      { key: "tpot", label: L("ms per output token", "每个输出 token 的毫秒数"), color: "orange", axis: "right" },
      { key: "hit", label: L("% of prompt tokens from the cache", "来自缓存的 prompt token %"), color: "green", axis: "right", dash: true }],
    sample: (v, p) => ({ ttft: v.ttft, tpot: v.dec ? v.tpot * 1000 : 0, hit: v.hit * 100 })
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO ONE REQUEST · ITS ATTENTION PAIRS, QUERY ROWS × KEYS", "放大一条请求 · 它的注意力配对，查询行 × 键"),
    note: (p, v) => { const r = v.S.last; return r ? L(`request #${r.id} · ${num(r.P)} prompt + ${num(r.O)} reply tokens · to scale`, `请求 #${r.id} · ${num(r.P)} prompt + ${num(r.O)} 回答 token · 按比例`) : ""; },
    legend: [["fill", L("cached prefix, rows skipped", "缓存的前缀，查询行跳过")], ["green", L("new queries × cached keys", "新查询 × 缓存的键")], ["orange", L("new queries × new keys", "新查询 × 新的键")],
      ["blue", L("reply tokens, each seeing the whole prompt", "回答 token，每个都看整段 prompt")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, r = S.last, small = w < 500, fs = small ? 9.5 : 10.5;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      if (!r) { g.fillStyle = C.ink3; g.fillText(L("No request has started yet.", "还没有请求开始。"), 0, h / 2); return; }
      const N = r.P + r.O, side = h - 6, x0 = 0, X = i => x0 + side * i / N, Y = i => 3 + side * i / N, hh = r.h, P = r.P;
      const done = r.stage === 2 ? r.done : r.stage === 3 ? P : hh, gen = r.stage === 3 ? r.gen : 0;
      const tri = (a, b, c, fill, alpha) => { g.globalAlpha = alpha; g.fillStyle = fill; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.closePath(); g.fill(); g.globalAlpha = 1; };
      const quad = (pts, fill, alpha) => { g.globalAlpha = alpha; g.fillStyle = fill; g.beginPath(); g.moveTo(...pts[0]); for (const q of pts.slice(1)) g.lineTo(...q); g.closePath(); g.fill(); g.globalAlpha = 1; };
      const band = (a, b) => [Y(a), Math.max(Y(b), Y(a) + 2)];   // a row band, at least 2 px so a thin one stays visible
      /* the whole causal triangle, faint, then what this request computes on top */
      tri([X(0), Y(0)], [X(0), Y(N)], [X(N), Y(N)], C.line, .5);
      tri([X(0), Y(0)], [X(0), Y(hh)], [X(hh), Y(hh)], C.fill, 1);
      const [a1, b1] = band(hh, P), [a2, b2] = band(hh, Math.max(hh, done));
      quad([[X(0), a1], [X(hh), a1], [X(hh), b1], [X(0), b1]], C.green, .22);
      quad([[X(hh), a1], [X(hh), b1], [X(P), b1]], C.orange, .22);
      if (done > hh) { quad([[X(0), a2], [X(hh), a2], [X(hh), b2], [X(0), b2]], C.green, 1); quad([[X(hh), a2], [X(hh), b2], [X(done), b2]], C.orange, 1); }
      const [a3, b3] = band(P, P + r.O), [a4, b4] = band(P, P + gen);
      quad([[X(0), a3], [X(P), a3], [X(P + r.O), b3], [X(0), b3]], C.blue, .15);
      if (gen) quad([[X(0), a4], [X(P), a4], [X(P + gen), b4], [X(0), b4]], C.blue, 1);
      /* labels in the empty half above the diagonal */
      const lx = side * 0.42 + 8, lw = w - lx;
      const line = (y, t, c) => { g.fillStyle = c; g.fillText(K.clip(g, t, lw), lx, y); };
      const cross = (P - hh) * hh, loc = (P - hh) * (P - hh + 1) / 2;
      line(18, hh ? L(`${num(hh)} cached rows skipped · ${mio(hh * (hh + 1) / 2)} pairs`, `跳过 ${num(hh)} 个缓存行 · ${mio(hh * (hh + 1) / 2)} 对`) : L("nothing came from the cache", "没有一块来自缓存"), C.ink3);
      line(18 + fs * 1.7, L(`${num(P - hh)} new rows · ${mio(cross + loc)} pairs, ${pc(cross / Math.max(1, cross + loc))} with cached keys`, `${num(P - hh)} 个新行 · ${mio(cross + loc)} 对，${pc(cross / Math.max(1, cross + loc))} 用缓存的键`), C.ink2);
      line(18 + fs * 3.4, r.stage === 2 ? L(`prefill: ${num(done - hh)} of ${num(P - hh)} new rows done`, `prefill：新行已算 ${num(done - hh)} / ${num(P - hh)}`)
        : r.stage === 3 ? L(`decode: ${num(gen)} of ${num(r.O)} reply rows, each ${num(P + gen)} pairs`, `decode：回答行 ${num(gen)} / ${num(r.O)}，每行 ${num(P + gen)} 对`) : L("waiting in the queue", "在队列里等"), C.ink2);
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Restarting with the new kernel · ${fmtT(S.readyAt - S.t)} left`, `换 kernel 重启 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests come in at random times, on average at the rate you set. Each one opens with the same shared text and then a question of its own, and replies vary a lot in length. Where the first difference sits decides how much of the prompt can match.", "请求在随机的时刻到来，平均速率就是你设的值。每条都以同一段共享文本开头，后面接自己的问题，回答的长短差得很远。第一个不同的 token 在哪，决定了 prompt 有多少能匹配。")],
    [L("The cache matches whole blocks", "缓存按整块匹配"), L(`A block's keys and values depend on every token before it, so a block of ${BLK} tokens is reused only when it and everything before it match. The first request computes the shared blocks, and they stay in the cache for the requests after it while memory allows.`, `一块的键和值取决于它之前的每个 token，所以 ${BLK} 个 token 的一块，只有它自己和它之前的全部都匹配才能复用。第一条请求把共享块算出来，只要显存够，它们就留在缓存里给后面的请求用。`)],
    [L("Prefill computes the new rows", "Prefill 只算新的行"), L(`The cached positions make no queries. Each new query is scored against every cached key and every new key up to itself, in one softmax. Prompt chunks share steps of up to ${num(BUDGET)} tokens with the replies being decoded.`, `缓存的位置不出查询。每个新查询要和所有缓存的键、以及到它为止的新键一起算分数，放进同一个 softmax。prompt 分块和正在 decode 的回答一起，挤在每步最多 ${num(BUDGET)} 个 token 里。`)],
    [L("Decode reads the whole prompt", "Decode 每步读整段 prompt"), L("Every step adds one token to each running reply, and that token's query sees every position before it. Most kernels read each reply's blocks on their own, even when replies share them, while a cascade kernel reads the shared blocks once for the batch.", "每一步给每条在跑的回答加一个 token，这个 token 的查询要看它之前的每个位置。多数 kernel 各读各的块，即使这些块是共享的；cascade kernel 则让整批回答共用一次对共享块的读取。")],
    [L("Memory holds the prefix once", "前缀在显存里只存一份"), L("Cached blocks are stored once and shared by every request that matches them, and each request keeps its own blocks for the rest. When KV memory runs out, the newest request is preempted and recomputed later.", "缓存的块只存一份，所有匹配的请求共用，每条请求的其余部分各存各的。KV 显存用完时，最新的请求被抢占，之后重算。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how long half the requests wait for their first token, in seconds. On the right axis, orange is the time per output token in milliseconds, and the dashed green line is the share of prompt tokens that came from the cache. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.", "蓝线是一半请求等第一个 token 的时间，单位秒。右轴上，橙线是每个输出 token 的时间，单位毫秒；绿色虚线是来自缓存的 prompt token 占比。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. One H100 SXM serves Llama 3.1 8B in BF16, with 80 GB, 3.35 TB/s and 989 TFLOPS of dense BF16 from NVIDIA's datasheet, and 128 KiB of KV per token from the model's config.json on Hugging Face. The KV cache gets 90% of memory minus the weights and 1.5 GB, in blocks of ${BLK} tokens, and each step takes up to ${num(BUDGET)} tokens and at most 256 requests, as vLLM's defaults. A step reads the weights and the KV it needs at 80% of peak bandwidth, or computes at up to 55% of peak, whichever takes longer. A query-key pair costs 4 × hidden size FLOPs in each layer, for the score and the weighted value, and the weights cost 2 FLOPs per parameter per token. Only full blocks of the shared text are reused, they become available once a request has computed them, and they're evicted only when no running request uses them and memory runs short. Cascade attention follows FlashInfer's shared-prefix kernels, and vLLM's FlashAttention backend can switch to it by itself when many running requests share a long prefix. Changing the kernel restarts the server, which reloads the weights at 2 GB per second and empties the cache.`,
    `这是一个近似模型，在浏览器里实时运行。一张 H100 SXM 以 BF16 服务 Llama 3.1 8B：80 GB 显存、3.35 TB/s 带宽和 989 TFLOPS BF16 稠密算力取自 NVIDIA 数据手册；每个 token 128 KiB 的 KV 取自模型在 Hugging Face 上的 config.json。KV cache 得到 90% 显存减去权重和 1.5 GB，按每块 ${BLK} 个 token 分；每步最多 ${num(BUDGET)} 个 token、最多 256 条请求，这是 vLLM 的默认值。每一步按峰值带宽的 80% 读权重和要用的 KV，或者按最多峰值算力的 55% 计算，取较慢的那个。一对查询和键在每层要花 4 × hidden size 次浮点运算，算分数和加权值；权重每个 token 每个参数 2 次。只复用共享文本的完整块，某条请求算完后它们才可用；只有没有在跑的请求用到它们、显存又不够时才会被逐出。cascade attention 参照 FlashInfer 的共享前缀 kernel；vLLM 的 FlashAttention 后端在很多在跑请求共享一段长前缀时，也会自己切换过去。换 kernel 会重启服务，按每秒 2 GB 重新加载权重，缓存也清空。`)
};

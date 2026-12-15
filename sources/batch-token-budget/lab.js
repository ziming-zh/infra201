/* Token budget: one GPU serving one model with chunked prefill, live. Built by scripts/lab.py into
   episodes/batch-token-budget/interactive.html; checked headless by scripts/lab_check.py.
   Model shape: Llama 3.1 8B config.json on Hugging Face (32 layers, hidden 4,096, 8 KV heads of 128); params: model card.
   GPU: NVIDIA H100 SXM datasheet (80 GB, 3.35 TB/s, 989 TFLOPS dense BF16). Scheduling: decode first, then prompt chunks
   up to the token budget, the way vLLM's chunked prefill works. Efficiencies and overheads are assumptions. */
const PARAMS = 8.03e9, LAYERS = 32, HID = 4096, KVTOK = 2 * 32 * 8 * 128 * 2, WB = PARAMS * 2;
const MEM = 80 * GB, BW = 3.35e12, FLOPS = 989e12, BWEFF = 0.8, MFU = 0.55, T0 = 1.5e-3, LOAD = 2 * GB;   // LOAD: weights reload at 2 GB/s on a restart
const POOL = MEM * 0.9 - WB - 1.5 * GB, MAXSEQ = 256, QCAP = 3000, WIN = 10, DWIN = 30, VWIN = 30, SPAN = 2;
const eff = n => MFU * n / (n + 256);   // a small step keeps the GPU less busy
const COL = id => [0, 1, 4][id % 3];    // blue, orange, amber while running; green and red are kept for pass and miss
/* one step's time: fixed overhead, then the longer of reading weights and KV, and computing every token in it */
function cost(n, kvRead, attn) {
  if (n <= 0) return 0;
  const mem = (WB + kvRead) / (BW * BWEFF), cmp = (2 * PARAMS * n + attn) / (FLOPS * eff(n));
  return T0 + Math.max(mem, cmp);
}
const att = (c, off) => 4 * LAYERS * HID * c * (off + c / 2);   // attention FLOPs of a prompt chunk of c tokens after off tokens
/* the back-of-envelope: a step that is full of prompt tokens, and the biggest step a prompt makes */
function est(p, dec) {
  dec = Math.max(0, Math.min(dec || 0, p.budget - 1));
  const kv = dec * (p.prompt + p.out / 2) * KVTOK, chunk = p.budget - dec;
  const full = cost(p.budget, kv, att(chunk, Math.min(p.prompt, Math.max(0, p.prompt - chunk / 2)))), cap = chunk / full;
  const big = Math.min(p.budget, dec + Math.round(1.5 * p.prompt)), bigT = cost(big, kv, att(big - dec, 0));
  return { dec, chunk, full, cap, need: p.rate * p.prompt, big, bigT, mem: (WB + kv) / (BW * BWEFF), cmp: 2 * PARAMS * p.budget / (FLOPS * eff(p.budget)) };
}
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");   // 8,192 rather than 8.2k for a setting
const tok = n => num(n) + " tok";
const ms = s => Math.round(s * 1000) + " ms";

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, next: 0, queue: [], run: [], done: [], steps: [], ptok: [], qhist: [], recent: [], id: 0, readyAt: 0, kvUsed: 0, kvWait: false, rej: 0, restarts: 0, clear: true, since: 0, fh: [] };
  const vary = x => Math.max(1, Math.round(x * (0.5 + R())));
  const reset = r => { r.done = 0; r.gen = 0; r.first = null; r.last = null; r.gap = 0; };
  function arrive() {
    const r = { id: S.id++, arr: S.next, P: vary(S.p.prompt), O: Math.max(2, vary(S.p.out)) };
    reset(r);
    if (S.queue.length >= QCAP) { S.rej++; S.done.push({ end: S.next, arr: S.next, ttft: Infinity, gap: 0, tpot: NaN, drop: true }); }
    else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  /* a restart: the server reloads its weights, and the requests that were running start over from the front of the queue */
  function restart() {
    for (let i = S.run.length - 1; i >= 0; i--) { reset(S.run[i]); S.queue.unshift(S.run[i]); }
    S.run = []; S.kvUsed = 0; S.readyAt = S.t + WB / LOAD; S.restarts++; S.clear = false;
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt) { S.t = Math.min(target, S.readyAt, S.next); return; }
    const B = S.p.budget, cap = Math.min(MAXSEQ, B), dec = [], ch = [];
    let left = B, kv = 0, at = 0;
    /* every running reply gets one token first */
    for (const r of S.run) if (r.done >= r.P && left > 0) { dec.push(r); left--; const c = r.P + r.gen; kv += c * KVTOK; at += 4 * LAYERS * HID * c; }
    /* then prompts that are partway through, then new ones in arrival order, chunked to fit what's left */
    for (const r of S.run) if (r.done < r.P && left > 0) { const c = Math.min(left, r.P - r.done); ch.push([r, c]); kv += r.done * KVTOK; at += att(c, r.done); left -= c; }
    S.kvWait = false;
    while (left > 0 && S.queue.length && S.run.length < cap) {
      const r = S.queue[0], need = (r.P + r.O) * KVTOK;
      if (S.kvUsed + need > POOL) { S.kvWait = true; break; }   // the KV cache can't hold its full length yet
      S.queue.shift(); S.run.push(r); S.kvUsed += need;
      const c = Math.min(left, r.P); ch.push([r, c]); at += att(c, 0); left -= c;
    }
    if (!dec.length && !ch.length) { S.t = Math.min(target, S.next); return; }
    const n = B - left, t0 = S.t, dt = cost(n, kv, at);
    S.t += dt;
    for (const r of dec) { const g = S.t - r.last; if (g > r.gap) r.gap = g; r.last = S.t; r.gen++; }
    let pt = 0;
    for (const [r, c] of ch) { r.done += c; pt += c; if (r.done >= r.P) { r.first = S.t; r.last = S.t; r.gen = 1; } }   // the last chunk makes the first token
    S.ptok.push([S.t, pt]); S.fh.push([S.t, dt, left === 0]);
    S.steps.push({ t0, t1: S.t, B, dec: dec.length, ch: ch.map(([r, c]) => [r.id, c]) });
    for (let i = S.run.length - 1; i >= 0; i--) {
      const r = S.run[i];
      if (r.done >= r.P && r.gen >= r.O) {
        S.run.splice(i, 1); S.kvUsed -= (r.P + r.O) * KVTOK;
        const d = { id: r.id, end: S.t, arr: r.arr, ttft: r.first - r.arr, gap: r.gap, tpot: (S.t - r.first) / Math.max(1, r.O - 1) };
        S.done.push(d); S.recent.push(d);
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
      while (S.qhist.length && S.qhist[0][0] < S.t - Math.max(60, 30 / S.p.rate)) S.qhist.shift();
      while (S.done.length && S.done[0].end < S.t - DWIN) S.done.shift();
      while (S.ptok.length && S.ptok[0][0] < S.t - WIN) S.ptok.shift();
      while (S.steps.length && S.steps[0].t1 < S.t - SPAN - 0.5) S.steps.shift();
      while (S.fh.length && S.fh[0][0] < S.t - 20) S.fh.shift();
      if (!S.clear && S.t >= S.readyAt && S.queue.length <= 2) { S.clear = true; S.since = S.t; }   // the backlog from the restart is gone
    },
    set(p, id) {
      S.p = p;
      if (id === "budget") restart();   // a launch setting: the server restarts with it
    },
    view() {
      const p = S.p, t = S.t, span = Math.max(1, Math.min(WIN, t)), ok = d => d.ttft <= p.ttft && d.gap <= p.pause / 1000;
      let good = 0, miss = 0, pt = 0;
      for (const d of S.done) if (d.end > t - WIN) { if (ok(d)) good++; else miss++; }
      for (const x of S.ptok) pt += x[1];
      const all = S.done.filter(d => !d.drop), tt = all.map(d => d.ttft), gp = all.map(d => d.gap), tp = all.map(d => d.tpot);
      /* the verdict judges requests that arrived after the last restart's backlog cleared, so it describes the setting, not the restart */
      const since = S.clear ? S.since : -1, settled = S.done.filter(d => d.arr >= since && !(S.restarts && !S.clear)), vw = settled.filter(d => d.end > t - VWIN), n = vw.length;
      let ft = 0, tt0 = 0; for (const x of S.fh) { tt0 += x[1]; if (x[2]) ft += x[1]; }
      const sat = tt0 > 0 ? ft / tt0 : 0, recovering = S.restarts > 0 && t >= S.readyAt && (!S.clear || (settled.length < 5 && t - S.since < 30));
      const vgap = pct(vw.filter(d => !d.drop).map(d => d.gap), .9) || 0, missT = n ? vw.filter(d => d.ttft > p.ttft).length / n : 0, missP = n ? vw.filter(d => !d.drop && d.gap > p.pause / 1000).length / n : 0, pass = n ? vw.filter(ok).length / n : 1;
      const dec = S.run.filter(r => r.done >= r.P).length, ptput = pt / span, e = est(p, dec), q = S.queue.length;
      /* the queue's trend since the last restart, over the last minute or 30 arrivals: growing means prefill falls behind */
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : ptput < .9 * e.need));
      const shrinking = !growing && q > 8 && (known ? q < qh[0][1] - 2 : true) && ptput > 1.05 * e.need;
      let longest = 0; for (const s of S.steps) if (s.t1 > t - SPAN) longest = Math.max(longest, s.t1 - s.t0);
      return { S, e, dec, q, good: good / span, miss: miss / span, fin: (good + miss) / span, ptput, n, missT, missP, pass, growing, shrinking, longest, sat, recovering, vgap,
        ttft: pct(tt, .5), ttft90: pct(tt, .9), gap: pct(gp, .5), gap90: pct(gp, .9), tpot: pct(tp, .5), down: t < S.readyAt, kv: S.kvUsed / POOL };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("How many tokens should one serving step hold? One H100 serves Llama 3.1 8B, and every step gives each running reply its next token and fills the rest of the token budget with pieces of waiting prompts. A bigger budget gets prompts through sooner, but every running reply waits for the whole step, so its next token comes later. Pick a question or change anything on the left, and watch the curve count the requests that meet both latency targets, with every change you make marked on it.",
    "一步里该放多少个 token？一张 H100 服务 Llama 3.1 8B，每一步先给每条在生成的回答各出一个 token，再用排队中 prompt 的分块把 token 预算填满。预算越大，prompt 越早跑完，可每条在生成的回答都得等这一整步结束，下一个 token 就来得越晚。选下面一个问题，或者随意改左边的条件，看曲线上有多少请求同时达到两项延迟目标。你的每次改动都会标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or move the token budget on the left and watch how many requests meet both targets.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边拖动 token 预算，看有多少请求同时达标。"),
  flowTitle: L("THE WHOLE JOB · ONE GPU SERVING LLAMA 3.1 8B", "整个任务 · 一张 GPU 服务 Llama 3.1 8B"),
  enter: "ctx",
  speed: 4,
  settle: 8,
  controls: [
    { id: "budget", type: "range", label: L("Token budget per step", "每步 token 预算"), short: L("the token budget", "token 预算"), value: 2048, steps: [128, 256, 512, 1024, 2048, 4096, 8192, 16384], fmt: tok, heavy: 256,
      hint: p => L(`A full step takes about ${ms(est(p).full)}. The budget is a launch setting, so changing it restarts the server.`, `塞满的一步约 ${ms(est(p).full)}。预算是启动参数，改它会重启服务。`) },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 4, steps: [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12], fmt: v => v + L(" req/s", " 条/秒") },
    { id: "prompt", type: "range", label: L("Prompt length", "Prompt 长度"), short: L("the prompt length", "prompt 长度"), value: 2000, steps: [250, 500, 1000, 2000, 4000, 8000, 16000], fmt: tok },
    { id: "out", type: "range", label: L("Output length", "输出长度"), short: L("the output length", "输出长度"), value: 200, steps: [50, 100, 200, 400, 800], fmt: tok,
      hint: () => L("Each request varies by up to half either way, and only new requests see a change.", "每条请求的长度在设定值上下浮动一半以内，改动只影响之后到达的请求。") },
    { id: "ttft", type: "seg", label: L("First-token target", "首 token 目标"), short: L("the first-token target", "首 token 目标"), value: 2, options: [[0.5, "0.5 s"], [1, "1 s"], [2, "2 s"], [5, "5 s"]],
      hint: () => L("A request passes if its first token comes within this long of its arrival…", "一条请求要达标，首 token 得在到达后这么久之内出来……") },
    { id: "pause", type: "seg", label: L("Pause target", "停顿目标"), short: L("the pause target", "停顿目标"), value: 100, options: [[50, "50 ms"], [100, "100 ms"], [200, "200 ms"], [500, "500 ms"]],
      hint: () => L("…and no gap between two of its tokens is longer than this. The targets only change how requests are scored.", "……而且相邻两个 token 之间的间隔都不超过这个值。目标只改变怎么打分，不改变服务。") }],
  questions: [
    { k: L("A BIGGER BUDGET", "预算调大"), q: L("Why do fewer requests meet their targets when the token budget is bigger?", "token 预算调大，达标的请求为什么反而少了？"),
      set: { budget: 8192, rate: 4, prompt: 4000, out: 200, ttft: 2, pause: 100 }, speed: 4,
      try: L("The GPU keeps up, so the queue stays short, but the blue line sits far below the dashed arrivals, and the red line of requests that missed a target runs up near them. Watch the close-up, where every new prompt makes one wide step. Then lower the token budget to 1,024, wait out the restart, and watch the two lines swap.",
        "GPU 跟得上，队列一直很短，可蓝线远低于到达虚线，没达标的请求（红线）倒是贴着它。看放大图，每来一个新 prompt 就有一个很宽的步。然后把 token 预算降到 1,024，等服务重启完，看两条线怎样换了位置。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { budget: 8192 }), v.dec), b = est(Object.assign({}, p, { budget: 1024 }), v.dec);
        return L(`With a budget of 8,192 a whole prompt of about ${num(p.prompt)} tokens fits in one step, and computing it takes about ${ms(cost(p.prompt, 0, att(p.prompt, 0)))}. Every running reply waits for that step, so each one pauses that long whenever a prompt comes in, and at ${p.rate} requests a second that happens many times in every reply. The GPU keeps up and first tokens come quickly, but almost no request meets the ${p.pause} ms pause target. With 1,024 tokens a prompt is split into chunks, a full step takes about ${ms(b.full)}, and the replies get a token after every chunk. Prefill still runs at about ${fmtN(b.cap)} prompt tokens a second, well above the ${fmtN(b.need)} that arrive, so first tokens stay within ${p.ttft} s and nearly every request meets both targets. Pick the budget from the longest pause you can accept, then check that prefill still keeps up.`,
          `预算 8,192 时，一整个约 ${num(p.prompt)} token 的 prompt 放得进一步，算完它约要 ${ms(cost(p.prompt, 0, att(p.prompt, 0)))}。每条在生成的回答都要等这一步，所以每来一个 prompt，它们就都停顿这么久；每秒 ${p.rate} 条请求，一条回答里要碰上好多次。GPU 跟得上，首 token 也来得快，可几乎没有请求能达到 ${p.pause} ms 的停顿目标。预算 1,024 时，prompt 被切成小块，塞满的一步约 ${ms(b.full)}，每块之后回答都能出一个 token。prefill 仍有每秒约 ${fmtN(b.cap)} 个 prompt token，远高于到达的 ${fmtN(b.need)}，所以首 token 仍在 ${p.ttft} 秒内，几乎每条请求都两项达标。先按能接受的最长停顿定预算，再确认 prefill 跟得上。`); },
      checks: [{ run: 120, expect: (v, p) => !v.growing && v.missP > .7 && v.missT < .1 && v.good < .3 * p.rate, says: "with 8,192 the GPU keeps up and first tokens come fast, but most replies pause past 100 ms",
        then: { set: { budget: 1024 }, run: 180, expect: v => !v.growing && v.q < 10 && v.n >= 10 && v.pass >= .85, says: "with 1,024 nearly every request meets both targets" } }] },
    { k: L("A SMALLER BUDGET", "预算调小"), q: L("How small can the token budget get before prompts pile up?", "token 预算小到多少，prompt 就开始堆积？"),
      set: { budget: 256, rate: 4, prompt: 4000, out: 200, ttft: 2, pause: 100 }, speed: 4,
      try: L("Every step is short, so no reply pauses, but watch the queue on the right axis climb and the blue line fall away as first tokens come later and later. Then raise the budget to 1,024 and watch the backlog drain.",
        "每一步都很短，回答不会停顿，可右轴上的队列一路往上爬，首 token 越来越晚，蓝线也跟着掉下去。然后把预算调到 1,024，看积压怎样消化掉。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { budget: 256 }), v.dec), b = est(Object.assign({}, p, { budget: 1024 }), v.dec);
        return L(`Every step reads all 16 GB of weights and the replies’ KV cache, which takes about ${ms(a.mem)}, and a step of 256 tokens is too small to keep the GPU's compute busy, so it takes about ${ms(a.full)} and carries only about ${a.chunk} prompt tokens. That's about ${fmtN(a.cap)} prompt tokens a second, while arrivals bring ${fmtN(a.need)}, so the queue grows without limit and every first token comes later than the last one. With 1,024 tokens each step does four times the work in about ${ms(b.full)}, so prefill runs at about ${fmtN(b.cap)} tokens a second, the backlog drains, and the longest step still stays under the pause target. Batching more tokens into a step is what pays for reading the weights, so the smallest budget that works is one whose prompt tokens per second stay well above what arrives.`,
          `每一步都要把 16 GB 权重和回答的 KV cache 读一遍，约 ${ms(a.mem)}；256 个 token 的一步又太小，喂不饱 GPU 的算力，所以一步约 ${ms(a.full)}，只带得了约 ${a.chunk} 个 prompt token。算下来每秒约 ${fmtN(a.cap)} 个 prompt token，到达的却有 ${fmtN(a.need)}，队列就无止境地变长，首 token 一条比一条晚。预算 1,024 时，每步的活是原来的四倍，只要约 ${ms(b.full)}，prefill 每秒约 ${fmtN(b.cap)} 个 token，积压被消化掉，最长的一步也仍在停顿目标之内。读一遍权重的开销，要靠一步里多放 token 来分摊，所以预算的下限，是让每秒的 prompt token 稳稳高过到达的量。`); },
      checks: [{ run: 150, expect: (v, p) => v.growing && v.q > 30 && v.good < .4 * p.rate && v.missT > .5 && v.missP < .1, says: "with 256 prefill falls behind and first tokens come too late",
        then: { set: { budget: 1024 }, run: 240, expect: v => !v.growing && v.q < 10 && v.n >= 10 && v.pass >= .85, says: "with 1,024 the backlog drains and requests meet both targets" } }] },
    { k: L("LONGER PROMPTS", "Prompt 变长"), q: L("Prompts grow from 1,000 to 4,000 tokens. Does the same budget still work?", "Prompt 从 1,000 token 长到 4,000，原来的预算还行吗？"),
      set: { budget: 4096, rate: 4, prompt: 1000, out: 200, ttft: 2, pause: 100 }, speed: 4,
      try: L("With a budget of 4,096 and short prompts, nearly every request meets both targets. Raise the prompt length to 4,000 and watch what happens to the blue line, then lower the budget to 1,024.",
        "预算 4,096、prompt 较短时，几乎每条请求都两项达标。把 prompt 长度调到 4,000，看蓝线怎么走，再把预算降到 1,024。"),
      ans: (p, v) => { const s = est(Object.assign({}, p, { prompt: 1000, budget: 4096 }), v.dec), l = est(Object.assign({}, p, { prompt: 4000, budget: 4096 }), v.dec), b = est(Object.assign({}, p, { prompt: 4000, budget: 1024 }), v.dec);
        return L(`The budget is a cap, so it only matters once there's enough work to fill it. With 1,000-token prompts a step rarely holds more than one prompt, up to about ${num(s.big - s.dec)} tokens, so even with a budget of 4,096 the longest step takes about ${ms(s.bigT)} and replies stay under the pause target. At 4,000 tokens a step holds a whole prompt, up to the full 4,096, and takes about ${ms(l.full)}, so replies pause past ${p.pause} ms while the GPU still keeps up. Lowering the budget to 1,024 splits every prompt into chunks of about ${ms(b.full)}, and requests meet both targets again. So size the budget for the longest prompts your traffic will bring, and check it again when they grow.`,
          `预算只是上限，要有足够的活把它填满才起作用。prompt 只有 1,000 token 时，一步里很少超过一个 prompt，最多约 ${num(s.big - s.dec)} 个 token，所以即使预算是 4,096，最长的一步也只要约 ${ms(s.bigT)}，回答的停顿都在目标之内。prompt 到 4,000 token 时，一步能装下一整个 prompt，最多到满额 4,096，约 ${ms(l.full)}，于是 GPU 虽然跟得上，回答却停顿超过 ${p.pause} ms。把预算降到 1,024，每个 prompt 都被切成约 ${ms(b.full)} 一步的小块，请求又能两项达标。所以预算要按流量里最长的 prompt 来定，prompt 变长了就再核一遍。`); },
      checks: [{ run: 90, expect: v => !v.growing && v.n >= 10 && v.pass >= .85, says: "with 1,000-token prompts a budget of 4,096 meets both targets",
        then: { set: { prompt: 4000 }, run: 120, expect: (v, p) => !v.growing && v.missP > .6 && v.good < .4 * p.rate, says: "with 4,000-token prompts the same budget makes replies pause",
          then: { set: { budget: 1024 }, run: 180, expect: v => !v.growing && v.q < 10 && v.n >= 10 && v.pass >= .85, says: "with 1,024 requests meet both targets again" } } }] }],

  probe: (v, p) => ({ queue: v.q, decoding: v.dec, good: +v.good.toFixed(2), done: +v.fin.toFixed(2), pass: Math.round(v.pass * 100) + "%", missT: Math.round(v.missT * 100) + "%", missP: Math.round(v.missP * 100) + "%",
    ttft: +(v.ttft || 0).toFixed(2), pause: Math.round((v.gap || 0) * 1000), prefill: Math.round(v.ptput), need: Math.round(v.e.need), full: Math.round(v.e.full * 1000) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.id, COL(r.id)], left = fmtT(Math.max(0, S.readyAt - S.t));
    return {
      ctx: { text: v.down ? L(`restarting\n${left} left`, `重启中\n还剩 ${left}`) : L(`${p.rate} req/s\n~${num(p.prompt)} tok`, `${p.rate} 条/秒\n约 ${num(p.prompt)} tok`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: v.q },
      prefill: { dots: S.run.filter(r => r.done < r.P).map(col), text: "\n\n" + fmtN(v.ptput) + " tok/s" },
      kv: { gauge: v.kv, gaugeLabel: "KV " + Math.round(v.kv * 100) + "%" },
      decode: { dots: S.run.filter(r => r.done >= r.P).slice(0, 40).map(col), count: v.dec },
      out: { dots: S.recent.map(d => [d.id, d.ttft <= p.ttft && d.gap <= p.pause / 1000 ? 2 : 3]), text: "\n\n" + L(`${fmtN(v.good)}/s pass`, `达标 ${fmtN(v.good)}/秒`) }
    };
  },
  verdict(v, p) {
    const S = v.S, pc = x => Math.round(x * 100) + "%";
    const behind = { head: L("Prefill can't keep up", "Prefill 跟不上"), cls: "bad", hot: "prefill",
      text: L(`Every step is full, but steps of ${num(p.budget)} tokens run only ${fmtN(v.ptput)} prompt tokens a second while arrivals bring about ${fmtN(v.e.need)}, so prompts wait longer and longer.`, `每一步都塞满了，可 ${num(p.budget)} token 的步每秒只跑得了 ${fmtN(v.ptput)} 个 prompt token，到达的约有 ${fmtN(v.e.need)}，prompt 等得越来越久。`) };
    if (v.down) return { head: L("Restarting with the new budget", "换上新预算重启中"), cls: "warn", hot: "sched",
      text: L(`The server reloads ${(WB / GB).toFixed(0)} GB of weights, so nothing runs, new requests queue up and the ones that were running will start over.`, `服务在重新加载 ${(WB / GB).toFixed(0)} GB 权重，什么都不跑，新请求排队，原来在跑的请求要从头再来。`) };
    if (v.recovering && (S.t - S.readyAt < 20 || !v.growing)) return { head: L("Back up, clearing the backlog", "恢复服务，消化积压"), cls: "warn", hot: "prefill",
      text: L("The requests that queued during the restart need their prompts run first, so for a while first tokens come late.", "重启期间积下的请求要先跑完 prompt，所以有一阵子首 token 来得晚。") };
    if (v.growing && S.kvWait) return { head: L("KV cache full, prompts wait", "KV cache 满了，prompt 在等"), cls: "bad", hot: "kv",
      text: L("New prompts wait for running requests to free their KV memory, so the queue grows.", "新 prompt 要等在跑的请求释放 KV 显存，队列越排越长。") };
    if (v.growing) return behind;
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched",
      text: L("Prefill runs faster than prompts arrive, so the GPU is working through the ones that piled up.", "prefill 比 prompt 到达得快，GPU 正在处理之前积下的请求。") };
    if (v.n >= 5 && v.missP >= .2 && v.missP >= v.missT) return { head: L("Replies pause behind prompts", "回答被 prompt 卡住"), cls: "bad", hot: "decode",
      text: L(`A step full of prompt tokens takes up to ${ms(v.vgap)}, and every running reply waits for it, so ${pc(v.missP)} of replies pause longer than ${p.pause} ms.`, `塞满 prompt token 的一步长达 ${ms(v.vgap)}，每条在生成的回答都要等它，所以 ${pc(v.missP)} 的回答停顿超过 ${p.pause} ms。`) };
    if (v.n >= 5 && v.missT >= .2) return v.sat > .9 ? behind : { head: L("First tokens come late", "首 token 来得晚"), cls: "bad", hot: "sched",
      text: L(`The median first token takes ${fmtT(v.ttft)} and ${pc(v.missT)} take longer than ${p.ttft} s, mostly waiting in the queue for prefill.`, `首 token 中位数 ${fmtT(v.ttft)}，有 ${pc(v.missT)} 超过 ${p.ttft} 秒，多半是在队列里等 prefill。`) };
    if (v.n >= 5 && v.pass < .85) return { head: L("Some requests miss a target", "部分请求没达标"), cls: "warn", hot: v.missP > v.missT ? "decode" : "sched",
      text: L(`${pc(v.pass)} of the requests that finished lately met both targets.`, `最近完成的请求里有 ${pc(v.pass)} 两项都达标。`) };
    return { head: L("Both targets met", "两项都达标"), cls: "good", text: L("Prompts start soon after they arrive, and no step is long enough to make a reply pause past the target.", "prompt 来了很快就开始跑，也没有哪一步长到让回答停顿超标。") };
  },
  metrics(v, p) {
    const S = v.S, pc = x => Math.round(x * 100) + "%";
    return [
      [L("Meeting both targets", "两项都达标"), fmtN(v.good) + L("/s", "/秒"), L(`of ${fmtN(v.fin)}/s finished · ${p.rate}/s arrive`, `完成 ${fmtN(v.fin)}/秒 · 到达 ${p.rate}/秒`)],
      [L("Time to first token", "首 token 延迟"), fmtT(v.ttft), L(`median · p90 ${fmtT(v.ttft90)}`, `中位数 · p90 ${fmtT(v.ttft90)}`)],
      [L("Longest pause in a reply", "回答里最长的停顿"), fmtT(v.gap), L(`median · average gap ${fmtT(v.tpot)}`, `中位数 · 平均间隔 ${fmtT(v.tpot)}`)],
      [L("Prompt tokens per second", "每秒 prompt token"), fmtN(v.ptput), L(`arrivals bring ${fmtN(v.e.need)} · ${fmtN(v.q)} waiting`, `到达 ${fmtN(v.e.need)} · ${fmtN(v.q)} 条排队`) + (S.rej ? L(` · ${S.rej} dropped`, ` · ${S.rej} 条被拒`) : "")]];
  },
  formula(p, v) {
    const e = est(p, v.dec), keep = e.cap >= e.need ? L("keeps up", "跟得上") : L("falls behind", "跟不上"), over = e.bigT > p.pause / 1000;
    return L(`full step = ${num(p.budget)} tok → 1.5 ms + the longer of ${ms(e.mem)} reading weights and KV, ${ms(e.cmp)} computing ≈ ${ms(e.full)}
prefill ≈ (${num(p.budget)} − ${e.dec} replies) ÷ ${ms(e.full)} ≈ ${fmtN(e.cap)} tok/s · arrivals bring ${p.rate} × ${num(p.prompt)} = ${fmtN(e.need)} tok/s → ${keep}
biggest step ≈ the budget or one long prompt, ${fmtN(e.big)} tok → ${ms(e.bigT)}, a pause in every running reply · target ${p.pause} ms${over ? " → missed" : ""}`,
      `塞满的一步 = ${num(p.budget)} tok → 1.5 ms + 读权重和 KV ${ms(e.mem)}、计算 ${ms(e.cmp)} 中较长的 ≈ ${ms(e.full)}
prefill ≈ (${num(p.budget)} − ${e.dec} 条回答) ÷ ${ms(e.full)} ≈ ${fmtN(e.cap)} tok/s · 到达 ${p.rate} × ${num(p.prompt)} = ${fmtN(e.need)} tok/s → ${keep}
最大的一步 ≈ 预算或一个长 prompt，${fmtN(e.big)} tok → ${ms(e.bigT)}，每条在生成的回答都停顿这么久 · 目标 ${p.pause} ms${over ? " → 超标" : ""}`);
  },
  chart: {
    title: L("REQUESTS PER SECOND THAT MEET BOTH TARGETS", "每秒同时达到两项目标的请求数"), every: 0.5, span: 120, min: 1,
    series: [
      { key: "good", label: L("requests meeting both targets", "两项都达标的请求"), color: "blue" },
      { key: "rate", label: L("arrivals", "到达速率"), color: "ink-3", dash: true },
      { key: "miss", label: L("finished but missed a target", "完成了但没达标"), color: "red" },
      { key: "queue", label: L("requests waiting", "排队的请求"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ good: v.good, rate: p.rate, miss: v.miss, queue: v.q })
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE SCHEDULER · EVERY STEP OF THE LAST 2 SECONDS", "放大调度器 · 最近 2 秒里的每一步"),
    note: (p, v) => { let n = 0; for (const s of v.S.steps) if (s.t1 > v.S.t - SPAN) n++; return L(`${Math.round(n / SPAN)} steps a second · the longest ${ms(v.longest)}`, `每秒 ${Math.round(n / SPAN)} 步 · 最长 ${ms(v.longest)}`); },
    legend: [["ink-3", L("one token for each running reply", "每条在生成的回答各一个 token")], ["blue", L("prompt chunks, one color per request", "prompt 分块，每条请求一种颜色")], ["fill", L("budget left unused", "没用上的预算")],
      ["red", L("a step longer than the pause target", "比停顿目标还长的一步")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, top = 32, foot = 26, base = h - foot, ph = base - top, x0 = S.t - SPAN, tgt = p.pause / 1000;
      const X = t => w * (t - x0) / SPAN;
      let yMax = p.budget, seen = 0;
      for (const s of S.steps) if (s.t1 > x0) { seen++; let n = s.dec; for (const c of s.ch) n += c[1]; yMax = Math.max(yMax, n); }
      const hh = n => n > 0 ? Math.max(2, ph * n / yMax) : 0;
      /* the pause target as a length of time, to hold against the columns */
      const sb = w * tgt / SPAN, lab = L(`pause target ${p.pause} ms`, `停顿目标 ${p.pause} ms`);
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
      const lw = g.measureText(lab).width;
      g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(w - sb, 7); g.lineTo(w - 1, 7); g.moveTo(w - sb, 2); g.lineTo(w - sb, 12); g.moveTo(w - 1, 2); g.lineTo(w - 1, 12); g.stroke();
      g.fillStyle = C.red; g.textAlign = "right"; g.fillText(lab, w - sb - 6, 11);
      g.fillStyle = C.ink3; g.textAlign = "left";
      g.fillText(K.clip(g, L(`width is time · height is tokens, up to the ${num(p.budget)}-token budget`, `宽度是时间 · 高度是 token 数，最高到 ${num(p.budget)} 的预算`), Math.max(20, w - sb - lw - 18)), 0, 11);
      g.textAlign = "center";
      for (const s of S.steps) {
        if (s.t1 < x0) continue;
        const xa = Math.max(0, X(s.t0)), xb = X(s.t1), bw = Math.max(1, xb - xa - 1), long = s.t1 - s.t0 > tgt, bh = Math.min(ph, ph * s.B / yMax);
        g.fillStyle = C.fill; g.fillRect(xa, base - bh, bw, bh);
        let y = base;
        const d = hh(s.dec); g.fillStyle = C.ink3; g.fillRect(xa, y - d, bw, d); y -= d;
        for (const [id, c] of s.ch) { const e = hh(c); g.fillStyle = C.req[COL(id)]; g.fillRect(xa, y - e, bw, e); y -= e; }
        if (long) { g.fillStyle = C.red; g.fillRect(xa, base - bh - 3, bw, 3); }
        if (bw > 44) { g.fillStyle = long ? C.red : C.ink2; g.fillText(ms(s.t1 - s.t0), xa + bw / 2, top - 6); }
        /* a running reply gets its next token when the step ends */
        if (s.dec) { g.fillStyle = long ? C.red : C.ink3; g.fillRect(xa, base + 6, bw, long ? 3 : 1); g.beginPath(); g.arc(xb, base + 7, 2.5, 0, 7); g.fill(); }
      }
      g.fillStyle = C.ink3; g.textAlign = "left"; g.font = `500 ${fs}px Inter,system-ui,sans-serif`;
      g.fillText(K.clip(g, L("a running reply's tokens, one at the end of each step", "一条在生成的回答的 token，每步结束时出一个"), w), 0, h - 2);
      const banner = t => { g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, top + ph / 2 - 20, w, 40); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, top + ph / 2 + 5); };
      if (v.down) banner(L(`Restarting with a budget of ${num(p.budget)} · loading weights · ${fmtT(S.readyAt - S.t)} left`, `换上 ${num(p.budget)} 的预算重启 · 正在加载权重 · 还剩 ${fmtT(S.readyAt - S.t)}`));
      else if (!seen) banner(L("Idle · no requests to run", "空闲 · 没有请求要跑"));
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests come in at random times, on average at the rate you set. Each brings a prompt and will write a reply, and both lengths vary by up to half either way. They wait in the queue until the scheduler takes them.", "请求在随机的时刻到来，平均速率就是你设的值。每条请求带着一段 prompt，之后要写出一段回答，两者的长度都在设定值上下浮动一半以内。它们在队列里等着，直到调度器把它们拿走。")],
    [L("Each step has a token budget", "每一步有个 token 预算"), L("Every step, the scheduler first gives each running reply one token. What's left of the budget goes to the prompt that's partway through, then to new prompts in arrival order, and a prompt that doesn't fit is split into chunks over several steps. That's chunked prefill.", "每一步，调度器先给每条在生成的回答各一个 token。预算剩下的，先给跑到一半的 prompt，再按到达顺序给新 prompt；放不下的 prompt 切成小块，分几步跑完。这就是 chunked prefill。")],
    [L("A step's time follows its tokens", "一步多长，看它装了多少 token"), L("Every step reads all 16 GB of weights, about 6 ms on an H100, so a step with only replies in it costs little more than that. But each prompt token adds 16 GFLOP of compute, so a step holding 1,000 prompt tokens takes about 40 ms, and a small step leaves much of the GPU idle.", "每一步都要把 16 GB 权重读一遍，在 H100 上约 6 ms，所以只有回答的一步也就比这多一点。可每个 prompt token 要多算 16 GFLOP，装了 1,000 个 prompt token 的一步约 40 ms；而一步太小，GPU 的算力有一大半闲着。")],
    [L("Replies wait for the whole step", "回答要等整步跑完"), L("A running reply gets its next token only when the step ends, so a long step is a pause in every reply. The step that runs a prompt's last chunk also gives that request its first token.", "在生成的回答要等这一步结束，才拿到下一个 token，所以长的一步就是所有回答的一次停顿。跑完某个 prompt 最后一块的那一步，也给这条请求出了第一个 token。")],
    [L("Each request is scored", "给每条请求打分"), L("A request passes if its first token comes within the first-token target and no gap in its reply is longer than the pause target. The page counts the passing requests per second over the last 10 seconds.", "首 token 在首 token 目标之内、回答里没有一次间隔超过停顿目标，这条请求才算达标。页面统计最近 10 秒里每秒有多少达标的请求。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the requests per second that meet both targets, and the dashed line is how many arrive. The red line is the ones that finished but missed a target, and the orange line, on the right axis, is the queue. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是每秒两项都达标的请求数，虚线是每秒到达多少条。红线是完成了却没达标的，橙线（右轴）是队列长度。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. One H100 SXM serves Llama 3.1 8B in BF16, with 80 GB, 3.35 TB/s and 989 TFLOPS of dense BF16 from NVIDIA's datasheet, and 8.03 billion parameters in 32 layers with a hidden size of 4,096 and 8 KV heads of 128 from the model's config.json on Hugging Face. A step takes 1.5 ms of overhead plus the longer of two times. One is reading the weights and the KV cache of every running reply at 80% of peak bandwidth. The other is computing 2 FLOP per parameter for every token in the step, plus attention, at 55% of peak for a big step and less for a small one, 55% × n ÷ (n + 256) for n tokens. The scheduler serves running replies first, then the prompt that's partway through, then new prompts in arrival order, which is how vLLM's chunked prefill orders a step. A request is admitted only when the KV cache, 90% of memory minus the weights and 1.5 GB, can hold its full length, and at most 256 requests run at once, never more than the budget. The budget is fixed when the server starts, so changing it restarts the server, which reloads the weights at 2 GB per second, and the requests that were running start over with their arrival time kept. The episode's toy scored the average gap between tokens. With real traffic a long step shows up as one long pause in a reply, which an average over hundreds of tokens hides, so this page scores the longest gap instead and shows the average beside it. Real engines also overlap scheduling with the GPU's work, capture CUDA graphs for decode, and preempt requests when memory runs out.",
    "这是一个近似模型，在浏览器里实时运行。一张 H100 SXM 以 BF16 服务 Llama 3.1 8B：80 GB 显存、3.35 TB/s 带宽和 989 TFLOPS BF16 稠密算力取自 NVIDIA 数据手册；80.3 亿参数、32 层、隐藏维度 4,096、8 个 128 维的 KV 头取自模型在 Hugging Face 上的 config.json。每一步的时间是 1.5 ms 固定开销，加上两段时间中较长的一段：一段是按峰值带宽的 80% 读完权重和所有在生成回答的 KV cache；另一段是一步里每个 token 按每个参数 2 FLOP 计算，再加上 attention，大的一步按峰值算力的 55% 算，小的一步更低，n 个 token 时是 55% × n ÷ (n + 256)。调度器先服务在生成的回答，再是跑到一半的 prompt，最后按到达顺序接新 prompt，这是 vLLM 的 chunked prefill 安排一步的顺序。只有 KV cache（90% 显存减去权重和 1.5 GB）放得下一条请求的全长时才接纳它，最多同时跑 256 条，也不超过预算。预算在服务启动时定下，改它要重启服务，按每秒 2 GB 重新加载权重，原来在跑的请求从头再来，到达时间不变。讲解里的小例子按 token 间的平均间隔打分。真实流量里，长的一步表现为回答中的一次长停顿，几百个 token 一平均就看不出来了，所以本页按最长的一次间隔打分，平均间隔放在旁边。真实推理引擎还会让调度和 GPU 计算重叠、为 decode 捕获 CUDA graph、显存不够时抢占请求。")
};

/* Goodput: a fleet of inference GPUs behind a load balancer, live. Built by scripts/lab.py into
   episodes/serving-goodput/interactive.html; checked headless by scripts/lab_check.py.
   Model: Llama 3.1 8B (config.json on Hugging Face: 32 layers, 8 KV heads, head size 128; 8.03B parameters), BF16.
   GPU: NVIDIA L40S datasheet (48 GB, 864 GB/s, 362 TFLOPS dense BF16). Targets: the episode's 500 ms and 50 ms. */
const PARAMS = 8.03e9, WB = PARAMS * 2, KVB = 2 * 32 * 8 * 128 * 2;   // weights in bytes, KV bytes per token
const GPU = { mem: 48e9, bw: 864e9, flops: 362e12 };
const BWEFF = 0.8, MFU = 0.5, OVH = 0.002, CHUNK = 512, BOOT = 20, RESTART = 20, TTFT = 0.5, TPOT = 0.05, WIN = 10, QCAP = 5000;
const POOL = Math.floor((GPU.mem * 0.9 - WB - 1.5e9) / KVB);   // tokens of KV one GPU can hold
const A0 = WB / (GPU.bw * BWEFF) + OVH, BK = KVB / (GPU.bw * BWEFF);   // a decode step: read the weights, then every cached token
const OUT = 300;
const pass = r => r.ttft <= TTFT && r.tpot <= TPOT;
const kind = r => pass(r) ? 2 : r.ttft > TTFT && r.tpot > TPOT ? 3 : r.ttft > TTFT ? 4 : 1;   // colors: green good, red both, amber late start, orange slow stream
const ms = s => Math.round(s * 1000) + " ms";
/* the back-of-envelope for one GPU with no batch limit. Each second it runs per × prompt ÷ 512 steps that carry a
   prefill chunk and fills the rest with decode steps, and by Little's law it holds per × 300 × gap requests decoding.
   The gap between a reply's tokens is one step, so solve for it; with no solution the batch grows without end. */
function est(p) {
  const per = p.rate / p.gpus, nc = per * p.prompt / CHUNK;
  let tp = 0.03, run = 0, sd = A0, sc = A0;
  for (let i = 0; i < 80; i++) {
    run = per * OUT * tp; sd = A0 + BK * run * (p.prompt + OUT / 2); sc = Math.max(sd, 2 * PARAMS * (CHUNK + run) / (GPU.flops * MFU) + OVH);
    const left = 1 - nc * sc, nt = left > 0 ? 1 / (nc + left / sd) : Infinity;
    if (!(nt < 1)) { tp = Infinity; break; }
    tp = 0.5 * tp + 0.5 * nt;
  }
  return { per, nc, tp, run, sd, sc };
}
/* the most one GPU can finish when it never runs more than c requests at once */
function capped(p, c) {
  const sd = A0 + BK * c * (p.prompt + OUT / 2), sc = Math.max(sd, 2 * PARAMS * (CHUNK + c) / (GPU.flops * MFU) + OVH);
  return { sd, rate: c / (OUT * sd) / (1 + (c / OUT) * (p.prompt / CHUNK) * (sc / sd - 1)) };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, reps: [], lb: [], next: 0, id: 0, rid: 0, done: [], recent: [], gpuSec: 0, hist: [[0, 0]], qh: [], rej: 0, cut: 0, marks: [], prevCost: null };
  const rep = (state, at) => ({ id: S.rid++, state, readyAt: at, cap: S.p.cap, wait: [], run: [], kv: 0, step: null });
  for (let i = 0; i < p0.gpus; i++) S.reps.push(rep("up", 0));
  const waiting = () => { let n = S.lb.length; for (const g of S.reps) n += g.wait.length; return n; };
  function dispatch(r) {   // least outstanding requests, ties broken at random
    let best = null, bn = Infinity, ties = 0;
    for (const g of S.reps) if (g.state === "up") { const n = g.wait.length + g.run.length; if (n < bn) { best = g; bn = n; ties = 1; } else if (n === bn && R() * ++ties < 1) best = g; }
    if (best) { best.wait.push(r); if (!best.step) start(best); } else S.lb.push(r);
  }
  function arrive() {
    const r = { id: S.id++, arr: S.next, P: Math.max(16, Math.round(S.p.prompt * (0.5 + R()))), O: Math.max(2, Math.round(OUT * (0.5 + R()))), done: 0, gen: 0, take: 0, d: false };
    if (waiting() >= QCAP) S.rej++; else dispatch(r);
    S.next += expo(R, S.p.rate);
  }
  /* one engine step: admit what fits, give every decoding request one token and the next prompts up to 512 tokens of prefill */
  function start(g) {
    g.step = null;
    if (g.state !== "up" && g.state !== "drain") return;
    while (g.wait.length && g.run.length < g.cap && POOL - g.kv >= g.wait[0].P + g.wait[0].O) { const r = g.wait.shift(); g.kv += r.P + r.O; g.run.push(r); }
    if (g.state === "up" && g.wait.length && !g.run.length && g.wait[0].P + g.wait[0].O > POOL) { g.wait.shift(); S.rej++; }   // can never fit
    if (!g.run.length) return;
    let budget = CHUNK, pre = 0, dec = 0, ctx = 0;
    for (const r of g.run) {
      ctx += r.done + r.gen;
      if (r.done >= r.P) { r.d = true; dec++; } else if (budget > 0) { r.take = Math.min(budget, r.P - r.done); budget -= r.take; pre += r.take; }
    }
    const mem = (WB + ctx * KVB) / (GPU.bw * BWEFF), comp = 2 * PARAMS * (dec + pre) / (GPU.flops * MFU);
    g.step = { t0: S.t, end: S.t + Math.max(mem, comp) + OVH, pre, dec };
  }
  function finish(g, r) {
    g.kv -= r.P + r.O; r.end = S.t;
    const rec = { id: r.id, t: S.t, ttft: r.first - r.arr, tpot: (S.t - r.first) / (r.O - 1) }; rec.k = kind(rec);
    S.done.push(rec); S.recent.push(rec); if (S.recent.length > 8) S.recent.shift();
  }
  function endStep(g) {
    const keep = [];
    for (const r of g.run) {
      if (r.d) { r.d = false; r.gen++; if (r.gen >= r.O) { finish(g, r); continue; } }
      else if (r.take) { r.done += r.take; r.take = 0; if (r.done >= r.P) { r.gen = 1; r.first = S.t; } }   // the step that ends prefill gives the first token
      keep.push(r);
    }
    g.run = keep;
    if (g.state === "drain" && !g.run.length && !g.wait.length) { g.state = "gone"; return; }
    start(g);
  }
  function up(g) { g.state = "up"; g.cap = S.p.cap; const held = S.lb; S.lb = []; for (const r of held) dispatch(r); if (!g.step) start(g); }
  function retire(g) {   // stop sending it requests: what waits there goes to the others, what runs finishes
    const w = g.wait; g.wait = []; g.state = "drain"; for (const r of w) dispatch(r);
    if (!g.run.length) g.state = "gone";
  }
  function resize(n) {
    const live = S.reps.filter(g => g.state !== "drain" && g.state !== "gone");
    for (let i = live.length; i < n; i++) S.reps.push(rep("boot", S.t + BOOT));   // a new GPU loads the weights and warms up first
    for (let i = live.length - 1; i >= n; i--) { const g = live[i]; if (g.state === "up") retire(g); else { g.state = "gone"; const w = g.wait; g.wait = []; for (const r of w) dispatch(r); } }
  }
  function restartAll() {   // a new batch limit is a launch flag, so every replica restarts and what it held is retried
    const back = [];
    for (const g of S.reps) {
      if (g.state === "gone") continue;
      for (const r of g.run.concat(g.wait)) { r.done = 0; r.gen = 0; r.take = 0; r.d = false; back.push(r); }
      S.cut += g.run.length; g.run = []; g.wait = []; g.kv = 0; g.step = null;
      if (g.state === "drain") g.state = "gone"; else { g.state = "restart"; g.readyAt = Math.max(g.readyAt, S.t + RESTART); }
    }
    back.sort((a, b) => a.arr - b.arr); S.lb = back.concat(S.lb);
  }
  S.next = expo(R, p0.rate);
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal;
      for (let k = 0; k < 20000; k++) {
        let next = S.next, ev = null;
        for (const g of S.reps) {
          if (g.step && g.step.end < next) { next = g.step.end; ev = g; }
          if ((g.state === "boot" || g.state === "restart") && g.readyAt < next) { next = g.readyAt; ev = g; }
        }
        if (next > target) break;
        let live = 0; for (const g of S.reps) if (g.state !== "gone") live++;
        S.gpuSec += live * (next - S.t); S.t = next;   // the bill counts every GPU that exists, busy or not
        if (!ev) arrive();
        else if (ev.state === "boot" || ev.state === "restart") up(ev);
        else endStep(ev);
        if (S.reps.some(g => g.state === "gone")) S.reps = S.reps.filter(g => g.state !== "gone");
      }
      let live = 0; for (const g of S.reps) if (g.state !== "gone") live++;
      if (target > S.t) { S.gpuSec += live * (target - S.t); S.t = target; }
      S.hist.push([S.t, S.gpuSec]); while (S.hist.length > 2 && S.hist[1][0] <= S.t - WIN) S.hist.shift();
      while (S.done.length && (S.done[0].t < S.t - 30 || S.done.length > 3000)) S.done.shift();
      const q = waiting(); S.qh.push([S.t, q]); while (S.qh.length && S.qh[0][0] < S.t - 30) S.qh.shift();
    },
    set(p, id) {
      const v = this.view(); S.prevCost = isFinite(v.cost) ? v.cost : null; S.prevHour = v.perHour; S.marks.push({ t: S.t, id, cost: S.prevCost, hour: v.perHour });
      S.p = p;
      if (id === "gpus") resize(p.gpus);
      else if (id === "cap") restartAll();
      else if (id === "rate") S.next = S.t + expo(R, p.rate);
    },
    view() {
      let n = 0, good = 0, late = 0, slow = 0;
      for (let i = S.done.length - 1; i >= 0; i--) { const r = S.done[i]; if (r.t < S.t - WIN) break; n++; if (r.k === 2) good++; if (r.ttft > TTFT) late++; if (r.tpot > TPOT) slow++; }
      const span = Math.min(WIN, S.t), h = S.hist[0], gs = S.gpuSec - h[1];
      const fin = span > 1 ? n / span : 0, gd = span > 1 ? good / span : 0;
      let up = 0, boot = 0, restart = 0, kv = 0, dec = 0, pre = 0;
      for (const g of S.reps) { if (g.state === "up") { up++; kv += g.kv / POOL; } if (g.state === "boot") boot++; if (g.state === "restart") restart++; for (const r of g.run) { if (r.done >= r.P) dec++; else pre++; } }
      const q = waiting(), known = S.qh.length && S.t - S.qh[0][0] >= 20, growing = q >= QCAP * .9 || (q > 20 && known && q > S.qh[0][1] + 10);
      return { S, n, fin, good: gd, share: n ? good / n : 0, late: n ? late / n : 0, slow: n ? slow / n : 0, cost: good ? gs / good : Infinity, perHour: gs > 0 ? good / gs * 3600 : 0,
        gpus: S.reps.length, up, boot, restart, kv: up ? kv / up : 0, dec, pre, q, growing };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("How many requests meet both latency targets on this budget? A fleet of L40S GPUs serves Llama 3.1 8B behind a load balancer, and a reply only counts as good if its first token arrives within 500 ms and its later tokens average no more than 50 ms apart. The bill counts every GPU for every second, busy or idle, so the cost of a good reply is the whole bill divided by the good replies. Pick a question below or change anything on the left, and every change is marked on the curve.",
    "这点预算能买到多少条两项延迟都达标的回答？一组 L40S GPU 在负载均衡后面服务 Llama 3.1 8B。一条回答要算合格，首 token 得在 500 毫秒内到达，之后的 token 平均间隔不超过 50 毫秒。账单按每张 GPU 的每一秒计，忙不忙都算，所以一条合格回答的成本，就是整笔账单除以合格回答数。选下面一个问题，或者随意改左边的设置，每次改动都会标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the number of GPUs on the left and watch the blue line against the orange one.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改 GPU 数量，对比蓝线和橙线。"),
  flowTitle: L("THE WHOLE JOB · A FLEET OF INFERENCE GPUS", "整个任务 · 一组推理 GPU"),
  enter: "ctx",
  speed: 4,
  settle: 8,
  controls: [
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 20, steps: [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32], fmt: v => v + L(" req/s", " 条/秒"),
      hint: p => L(`That’s ${(p.rate / p.gpus).toFixed(1)} a second for each GPU. A new rate applies to new arrivals at once.`, `平均每张 GPU 每秒 ${(p.rate / p.gpus).toFixed(1)} 条。新的到达速率立即生效。`) },
    { id: "gpus", type: "range", label: L("GPUs", "GPU 数量"), short: L("the GPUs", "GPU 数量"), value: 3, steps: [1, 2, 3, 4, 5, 6, 7, 8], fmt: v => v + " × L40S",
      hint: () => L("A new GPU spends 20 s loading the weights and warming up before it takes traffic. A removed one finishes its running requests first.", "新加的 GPU 要先花 20 秒加载权重、预热，才开始接流量。撤下的 GPU 会先做完手上的请求。") },
    { id: "cap", type: "range", label: L("Requests per GPU at once", "每张 GPU 同时处理的请求数"), short: L("the batch limit", "批大小上限"), value: 256, steps: [16, 32, 48, 64, 96, 128, 256], fmt: v => String(v),
      hint: () => L("It’s a launch setting, so changing it restarts every replica for 20 s, and the requests they held are retried.", "这是启动参数，改它会让每个副本重启 20 秒，手上的请求要重试。") },
    { id: "prompt", type: "range", label: L("Prompt length", "提示长度"), short: L("the prompt length", "提示长度"), value: 1000, steps: [250, 500, 1000, 1500, 2000, 3000, 4000, 6000, 8000], fmt: v => fmtN(v) + " tok",
      hint: () => L("Each prompt varies by up to half either way, and so does each reply around 300 tokens.", "每条提示的长度在这个值上下浮动一半以内，回答长度也在 300 个 token 上下浮动一半。") }],
  questions: [
    { k: L("FINISHED ISN’T GOOD", "做完不等于合格"), q: L("Every request finishes. How many good replies did the GPUs buy?", "每条请求都做完了，这些 GPU 买到了几条合格回答？"),
      set: { rate: 20, gpus: 3, cap: 256, prompt: 1000 }, speed: 4,
      try: L("Three GPUs finish all 20 requests a second, so the orange line sits on the dashed one. But the blue line counts only replies that meet both targets, and in the close-up the dots climb above the 50 ms line as the batches grow. Once the blue line is near zero, add a fourth GPU and watch it and the green line. Then try six.",
        "三张 GPU 每秒做完全部 20 条请求，所以橙线贴着虚线。可蓝线只数两项目标都达标的回答，放大图里，随着批次变大，点一个个爬到 50 毫秒那条线上方。等蓝线快贴到零，加第四张 GPU，看蓝线和绿线怎么变。再试试六张。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { gpus: 3 })), b = est(Object.assign({}, p, { gpus: 4 })), m = v && v.S.marks, c4 = m && m[1] && m[1].cost, c6 = m && m.length >= 2 && isFinite(v.cost) ? v.cost : null;
        const gap = x => isFinite(x.tp) ? L(`about ${ms(x.tp)}`, `约 ${ms(x.tp)}`) : L("more than 50 ms and still growing", "超过 50 毫秒，而且还在变长");
        return L(`With three GPUs each one gets ${a.per.toFixed(1)} requests a second. About ${Math.round(a.nc)} of its steps each second carry a prefill chunk and take at least ${ms(a.sc)}, so the requests decode slowly, stay longer, and pile up in the batch, which makes every step slower still. The gap between tokens ends up ${gap(a)}. Every reply still finishes, so the orange line keeps up with arrivals, but almost none passes the second target, and the bill buys almost no good replies. A fourth GPU brings each one down to ${b.per.toFixed(1)} requests a second and the gap to ${gap(b)}, so nearly every reply passes both targets. The bill grew by a third and it now buys good replies at ${c4 ? c4.toFixed(2) + " GPU-seconds each" : "a finite price"}. Six GPUs pass the same replies but sit idle more of the time, so each good reply costs more again${c6 && c4 ? `, ${c6.toFixed(2)} GPU-seconds` : ""}. So divide the whole bill by the replies that met both targets, and pick the smallest fleet that keeps nearly all of them passing.`,
          `三张 GPU 时，每张每秒要接 ${a.per.toFixed(1)} 条请求。每秒约有 ${Math.round(a.nc)} 步带着 prefill 分块，每步至少 ${ms(a.sc)}，于是请求 decode 得慢、停留得久，在批次里越积越多，每一步又更慢。token 间隔最后${gap(a)}。每条回答仍然做得完，所以橙线跟得上到达速率，可几乎没有一条过第二关，账单几乎没买到合格回答。加第四张后，每张每秒 ${b.per.toFixed(1)} 条，间隔降到${gap(b)}，几乎每条回答两项都达标。账单多了三分之一，买到的合格回答${c4 ? `每条 ${c4.toFixed(2)} GPU 秒` : "终于有了价格"}。六张 GPU 合格的回答一样多，闲着的时间更长，每条又变贵了${c6 && c4 ? `，${c6.toFixed(2)} GPU 秒` : ""}。所以要用整笔账单去除两项都达标的回答数，再挑能让几乎所有回答都达标的最小规模。`); },
      checks: [{ run: 60, expect: (v, p) => v.fin > 0.85 * p.rate && !v.growing && v.share < 0.2 && v.slow > v.late, says: "three GPUs finish every request but under 20% of replies are good, from slow streams",
        then: { set: { gpus: 4 }, run: 90, expect: v => v.share > 0.9 && v.perHour > 3 * v.S.prevHour, says: "with a fourth GPU over 90% pass and good replies per GPU-hour more than triple",
          then: { set: { gpus: 6 }, run: 90, expect: v => v.share > 0.95 && v.cost > 1.2 * v.S.prevCost, says: "six GPUs pass as many but each good reply costs more" } } }] },
    { k: L("CAP THE BATCH", "限制批大小"), q: L("Can a smaller batch make the later tokens fast enough?", "把批大小限小一点，后续 token 能变快吗？"),
      set: { rate: 14, gpus: 2, cap: 256, prompt: 1000 }, speed: 4,
      try: L("Here two GPUs take 14 requests a second, and soon nearly every reply streams too slowly. Cap each GPU at 64 requests at once, wait out the restart, and watch which target fails now, in the close-up and on the curve.",
        "这里两张 GPU 每秒接 14 条请求，很快几乎每条回答的后续 token 都太慢。把每张 GPU 同时处理的请求数限制到 64，等重启完，看放大图和曲线上现在是哪项目标没达到。"),
      ans: (p, v) => { const e = est(p), c = capped(p, 64);
        return L(`With no real limit each GPU gets ${e.per.toFixed(1)} requests a second and keeps taking them in, so the batch grows until a step runs past 50 ms and the replies stream too slowly. A cap of 64 keeps a decode step near ${ms(c.sd)}, so the later tokens pass. But 64 requests at a time, at that pace and with prefill taking its share, let one GPU finish only about ${c.rate.toFixed(1)} requests a second while ${e.per.toFixed(1)} arrive. So the queue grows, and now the first tokens miss. A cap only moves the failure from one target to the other, because how much one GPU can serve within both targets is set by how long its steps take. To pass both, add GPUs until each one gets fewer requests than that.`,
          `不加限制时，每张 GPU 每秒接 ${e.per.toFixed(1)} 条请求，来多少收多少，批次越长越大，直到一步超过 50 毫秒，回答的后续 token 就慢了。限制到 64 条，一步 decode 保持在 ${ms(c.sd)} 左右，后续 token 达标了。可一次只跑 64 条，按这个速度、再算上 prefill 占的时间，一张 GPU 每秒只能做完约 ${c.rate.toFixed(1)} 条，而进来的是 ${e.per.toFixed(1)} 条。于是队列越排越长，这回轮到首 token 不达标。限制批大小只是把失败从一项目标挪到另一项，因为一张 GPU 在两项目标内能服务多少，取决于它每一步有多长。要两项都达标，就加 GPU，让每张分到的请求少于这个数。`); },
      checks: [{ run: 60, expect: v => v.share < 0.2 && v.slow > 0.8 && !v.growing, says: "at 14 req/s on two GPUs nearly every reply streams too slowly",
        then: { set: { cap: 64 }, run: 120, expect: v => v.slow < 0.1 && v.late > 0.8 && v.growing, says: "with a cap of 64 the later tokens pass but the queue grows and first tokens miss" } }] },
    { k: L("LONGER PROMPTS", "提示变长"), q: L("Prompts doubled. Does the same fleet still pass?", "提示长度翻倍，同样的 GPU 还能达标吗？"),
      set: { rate: 14, gpus: 4, cap: 256, prompt: 1000 }, speed: 4,
      try: L("Four GPUs pass nearly every reply with 1,000-token prompts. Double the prompts to 2,000 tokens and see which target fails. Then add GPUs, up to seven, until the blue line comes back, and compare the cost per good reply.",
        "提示 1,000 个 token 时，四张 GPU 几乎每条都达标。把提示翻倍到 2,000 个 token，看哪项目标先不达标。再加 GPU，一直加到七张，等蓝线回来，对比每条合格回答的成本。"),
      ans: (p, v) => { const m = v && v.S.marks, c0 = m && m[0] && m[0].cost, live = c0 && isFinite(v.cost) && m.length >= 2;
        return L(`A twice-as-long prompt costs twice the prefill compute, so first tokens wait behind more prefill chunks, and the longest prompts can’t finish prefill within 500 ms even on an idle GPU. Each request also reserves twice as much KV cache and every decode step reads it, so the steps get longer and later tokens slow down. Both targets fail at once, although the traffic didn’t change. With seven GPUs most replies pass again, but each good reply costs ${live ? `${(v.cost / c0).toFixed(1)} times as much, ${v.cost.toFixed(2)} GPU-seconds against ${c0.toFixed(2)}` : "about two thirds more"}. So measure goodput again whenever the requests change shape, because what a GPU can serve within the targets depends on how long the prompts are.`,
          `提示长一倍，prefill 的计算量也翻倍，首 token 要排在更多 prefill 分块后面，最长的那些提示就算 GPU 空着，也没法在 500 毫秒内做完 prefill。每条请求预留的 KV cache 也翻倍，每一步 decode 都要读它，步子变长，后续 token 也慢了。流量没变，两项目标却一起失守。加到七张 GPU，大部分回答又能达标，可每条合格回答的成本${live ? `是原来的 ${(v.cost / c0).toFixed(1)} 倍，${v.cost.toFixed(2)} GPU 秒，原来是 ${c0.toFixed(2)}` : "多了约三分之二"}。所以请求的形状一变，就要重新量有效吞吐，因为一张 GPU 在目标内能服务多少，取决于提示有多长。`); },
      checks: [{ run: 60, expect: v => v.share > 0.9, says: "four GPUs pass over 90% of replies with 1,000-token prompts",
        then: { set: { prompt: 2000 }, run: 60, expect: v => v.share < 0.5 && v.late > 0.25 && v.slow > 0.25, says: "with 2,000-token prompts both targets fail and under half pass",
          then: { set: { gpus: 7 }, run: 90, expect: v => v.share > 0.8 && v.cost > 1.45 * v.S.marks[0].cost, says: "seven GPUs bring most replies back, at over 1.45 times the cost per good reply" } } }] }],

  probe: (v, p) => ({ fin: +v.fin.toFixed(1), good: +v.good.toFixed(1), pass: Math.round(v.share * 100) + "%", late: Math.round(v.late * 100) + "%", slow: Math.round(v.slow * 100) + "%",
    cost: isFinite(v.cost) ? +v.cost.toFixed(3) : "-", before: v.S.prevCost != null ? +v.S.prevCost.toFixed(3) : "-", waiting: v.q, decoding: v.dec, gpus: v.gpus }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, blue = r => [r.id, 0], dots = { sched: [], prefill: [], decode: [] };
    for (const r of S.lb) { if (dots.sched.length >= 40) break; dots.sched.push(blue(r)); }
    for (const g of S.reps) {
      for (const r of g.wait) { if (dots.sched.length >= 40) break; dots.sched.push(blue(r)); }
      for (const r of g.run) { const k = r.done >= r.P ? "decode" : "prefill"; if (dots[k].length < 40) dots[k].push(blue(r)); }
    }
    const down = v.up === 0;
    return {
      ctx: { text: p.rate + L(" req/s", " 条/秒") + "\n" + L(`${v.gpus} GPU${v.gpus === 1 ? "" : "s"}`, `${v.gpus} 张 GPU`) },
      sched: { dots: dots.sched, count: v.q },
      prefill: down ? { text: L(v.restart ? "restarting" : "loading\nweights", v.restart ? "重启中" : "加载\n权重") } : { dots: dots.prefill },
      kv: { gauge: v.kv, gaugeLabel: L(`KV ${Math.round(v.kv * 100)}%`, `KV ${Math.round(v.kv * 100)}%`) },
      decode: { dots: dots.decode, count: v.dec },
      out: { dots: S.recent.map(r => [r.id, r.k]), text: "\n\n" + (v.n ? L(`${Math.round(v.share * 100)}% good`, `${Math.round(v.share * 100)}% 合格`) : "—") }
    };
  },
  verdict(v, p) {
    if (v.restart) return { head: L("Restarting every replica", "所有副本重启中"), cls: "warn", hot: "sched",
      text: L("The new batch limit needs a restart, so for 20 s nothing is served and arrivals wait at the load balancer.", "新的批大小上限要重启才生效，这 20 秒里什么都不处理，请求都在负载均衡那里等着。") };
    if (v.growing) return { head: L("Falling behind", "跟不上了"), cls: "bad", hot: "sched",
      text: L("Requests arrive faster than the GPUs finish them, so the queue grows and first tokens come later and later.", "请求来得比 GPU 做完得快，队列越排越长，首 token 越来越晚。") };
    if (v.boot && v.n < 5) return { head: L("Adding GPUs", "正在加 GPU"), cls: "warn", hot: "prefill", text: L("The new GPUs are loading the weights and warming up.", "新加的 GPU 正在加载权重、预热。") };
    if (!v.n) return { head: L("Waiting for replies", "等回答出来"), cls: "warn", text: L("No reply has finished in the last 10 seconds yet.", "最近 10 秒还没有回答做完。") };
    if (v.share >= 0.9) return { head: L("Most replies meet both targets", "大部分回答两项都达标"), cls: "good",
      text: L(`${Math.round(v.share * 100)}% of replies pass, so the bill is mostly buying good replies, at ${v.cost.toFixed(2)} GPU-seconds each.`, `${Math.round(v.share * 100)}% 的回答合格，账单基本花在合格回答上，每条 ${v.cost.toFixed(2)} GPU 秒。`) };
    const cls = v.share < 0.5 ? "bad" : "warn";
    if (v.slow >= v.late) return { head: L("Later tokens come too slowly", "后续 token 太慢"), cls, hot: "decode",
      text: L(`Each GPU runs so many requests at once that its steps take too long, so ${Math.round(v.slow * 100)}% of replies average more than 50 ms between tokens even though they finish.`, `每张 GPU 同时跑的请求太多，每一步都太长，${Math.round(v.slow * 100)}% 的回答虽然做完了，后续 token 平均间隔却超过 50 毫秒。`) };
    return { head: L("First tokens come too late", "首 token 来得太晚"), cls, hot: v.q > 3 ? "sched" : "prefill",
      text: L(`${Math.round(v.late * 100)}% of replies show their first token after 500 ms, because they wait for a slot or for other prompts’ prefill.`, `${Math.round(v.late * 100)}% 的回答首 token 超过 500 毫秒才到，因为它们在等空位，或者在等别的提示做 prefill。`) };
  },
  metrics(v, p) {
    const NA = "—";
    return [
      [L("Good replies per second", "每秒合格回答"), v.n ? v.good.toFixed(1) : NA, v.n ? L(`${Math.round(v.share * 100)}% of finished replies`, `占做完回答的 ${Math.round(v.share * 100)}%`) : L("none finished yet", "还没有做完的")],
      [L("Replies finished per second", "每秒做完的回答"), v.fin.toFixed(1), L(`arrivals ${p.rate} a second`, `到达 每秒 ${p.rate} 条`)],
      [L("Cost per good reply", "每条合格回答的成本"), isFinite(v.cost) ? v.cost.toFixed(2) + L(" GPU-s", " GPU 秒") : NA, L(`${v.gpus} GPUs, idle time included`, `${v.gpus} 张 GPU，闲置时间也算`)],
      [L("Missed a target", "没达标"), v.n ? Math.round((1 - v.share) * 100) + "%" : NA, L(`first token ${Math.round(v.late * 100)}% · later ${Math.round(v.slow * 100)}%`, `首 token ${Math.round(v.late * 100)}% · 后续 ${Math.round(v.slow * 100)}%`)]];
  },
  formula(p, v) {
    const e = est(p), gap = isFinite(e.tp) ? `≈ ${ms(e.tp)}` : L("over 50 ms, the batch keeps growing", "超过 50 ms，批次越来越大");
    return L(`good reply = first token ≤ 500 ms and later tokens ≤ 50 ms apart on average
decode step ≈ 25 ms for the weights + ${(BK * 1e7).toFixed(1)} ms per 10k cached tokens
a step that also carries a 512-token prefill chunk ≥ ${ms(e.sc)}
each GPU gets ${p.rate} ÷ ${p.gpus} = ${e.per.toFixed(1)} req/s → ${Math.round(e.nc)} chunk steps a second → gap between tokens ${gap}
cost per good reply = ${p.gpus} GPUs × 1 s ÷ good replies per second`,
      `合格 = 首 token ≤ 500 ms，且后续 token 平均间隔 ≤ 50 ms
一步 decode ≈ 读权重 25 ms + 每 1 万个缓存 token ${(BK * 1e7).toFixed(1)} ms
同时带 512 token prefill 分块的一步 ≥ ${ms(e.sc)}
每张 GPU 每秒 ${p.rate} ÷ ${p.gpus} = ${e.per.toFixed(1)} 条 → 每秒 ${Math.round(e.nc)} 步带分块 → token 间隔 ${gap}
每条合格回答成本 = ${p.gpus} 张 GPU × 1 秒 ÷ 每秒合格回答数`);
  },
  chart: {
    title: L("REPLIES PER SECOND OVER THE LAST 10 SECONDS, AND GOOD REPLIES PER GPU-HOUR", "最近 10 秒每秒回答数，以及每 GPU 小时的合格回答"), every: 0.5, span: 120,
    series: [
      { key: "demand", label: L("arrivals", "到达"), color: "ink-3", dash: true },
      { key: "fin", label: L("replies finished", "做完的回答"), color: "orange" },
      { key: "good", label: L("good replies, both targets met", "合格回答，两项都达标"), color: "blue" },
      { key: "hour", label: L("good replies per GPU-hour", "每 GPU 小时的合格回答"), color: "green", axis: "right" }],
    sample: (v, p) => ({ demand: p.rate, fin: v.fin, good: v.good, hour: v.perHour })
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO THE REPLIES · EACH DOT IS ONE REPLY FROM THE LAST 30 SECONDS", "放大回答 · 每个点是最近 30 秒的一条回答"),
    note: () => L("first token across, later tokens up", "横轴首 token，纵轴后续 token"),
    legend: [["green", L("met both targets", "两项都达标")], ["amber", L("first token too late", "首 token 太晚")], ["orange", L("later tokens too slow", "后续 token 太慢")], ["red", L("missed both", "两项都没达标")], ["green-soft", L("the targets", "达标区域")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, padL = small ? 40 : 46, padR = 8, top = 12, padB = 20, W = w - padL - padR, H = h - top - padB;
      let hiT = 1, hiP = 0.1;
      for (const r of S.done) { if (r.ttft > hiT) hiT = r.ttft; if (r.tpot > hiP) hiP = r.tpot; }
      const xs = [1, 2, 5, 10, 30, 60, 120, 300], xmax = xs.find(x => x >= hiT) || 300, x0 = 0.05, lx = Math.log(xmax / x0);
      const ymax = [0.1, 0.15, 0.2, 0.3].find(y => y >= hiP) || 0.3;
      const X = s => padL + W * clamp(Math.log(Math.max(s, x0) / x0) / lx, 0, 1), Y = s => top + H * (1 - clamp(s / ymax, 0, 1));
      g.fillStyle = C.greenSoft; g.fillRect(padL, Y(TPOT), X(TTFT) - padL, top + H - Y(TPOT));
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.lineWidth = 1;
      for (const s of [0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300]) {
        if (s > xmax) break; const x = X(s); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + H); g.stroke();
        if (!small || [0.1, 0.5, 1, 5, 30, 300].includes(s)) { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(s < 1 ? Math.round(s * 1000) + " ms" : s + " s", clamp(x, padL + 14, padL + W - 16), h - 5); }
      }
      for (let y = 0; y <= ymax + 1e-9; y += ymax > 0.15 ? 0.05 : 0.025) {
        const yy = Y(y); g.strokeStyle = C.line; g.beginPath(); g.moveTo(padL, yy); g.lineTo(padL + W, yy); g.stroke();
        g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(Math.round(y * 1000) + " ms", padL - 4, yy + 4);
      }
      g.strokeStyle = C.ink; g.lineWidth = 1.3; g.setLineDash([5, 4]);
      g.beginPath(); g.moveTo(X(TTFT), top); g.lineTo(X(TTFT), top + H); g.moveTo(padL, Y(TPOT)); g.lineTo(padL + W, Y(TPOT)); g.stroke(); g.setLineDash([]);
      const cols = [C.blue, C.orange, C.green, C.red, C.amber], sz = small ? 3 : 3.5, n = S.done.length;
      S.done.forEach((r, i) => { g.globalAlpha = 0.35 + 0.65 * (i + 1) / n; g.fillStyle = cols[r.k]; g.fillRect(X(r.ttft) - sz / 2, Y(r.tpot) - sz / 2, sz, sz); });
      g.globalAlpha = 1;
      /* how many of the last 10 seconds' replies land in each region */
      let a = 0, b = 0, c = 0, d = 0;
      for (const r of S.done) { if (r.t < S.t - WIN) continue; if (r.k === 2) a++; else if (r.k === 4) b++; else if (r.k === 1) c++; else d++; }
      g.font = `700 ${fs}px Inter,system-ui,sans-serif`;
      const lab = (t, x, y, al, col) => { g.textAlign = al; g.fillStyle = col; g.fillText(K.clip(g, t, W / 2 - 10), x, y); };
      lab(L(`both met ${a}`, `都达标 ${a}`), padL + 6, top + H - 6, "left", C.green);
      lab(L(`late start ${b}`, `首 token 晚 ${b}`), padL + W - 4, top + H - 6, "right", C.amber);
      lab(L(`slow stream ${c}`, `后续慢 ${c}`), padL + 6, top + 13, "left", C.orange);
      lab(L(`both missed ${d}`, `都没达标 ${d}`), padL + W - 4, top + 13, "right", C.red);
      if (v.restart || v.up === 0) {
        const t = v.restart ? L("Restarting every replica · arrivals wait at the load balancer", "所有副本重启中 · 请求在负载均衡处等待") : L("Loading the weights and warming up", "正在加载权重并预热");
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A request arrives", "请求到达"), L("Requests come in at random times, on average at the rate you set, each with a prompt around the length you set and a reply around 300 tokens. The load balancer sends each one to the GPU with the fewest requests on hand.", "请求在随机的时刻到来，平均速率就是你设的值。每条请求的提示长度围绕你设的值浮动，回答约 300 个 token。负载均衡把它交给手上请求最少的那张 GPU。")],
    [L("It waits for a slot", "它等一个空位"), L("A GPU takes a waiting request in only if it’s running fewer than the batch limit and has KV cache left for the whole prompt and reply. Until then the request waits, and its first-token clock keeps running.", "只有当 GPU 在跑的请求少于批大小上限，并且剩下的 KV cache 放得下整段提示和回答时，才会接下一条等着的请求。在那之前请求一直等，首 token 的计时也一直在走。")],
    [L("Prefill shares the steps", "Prefill 和 decode 共用每一步"), L("Each engine step gives every decoding request one token and spends up to 512 tokens on the next prompts’ prefill. A step with a prefill chunk takes longer, and the step that finishes a prompt produces its first token.", "引擎每走一步，给每条在 decode 的请求各出一个 token，再拿最多 512 个 token 给排在前面的提示做 prefill。带 prefill 分块的那一步更长；把提示做完的那一步，产出它的首 token。")],
    [L("Decode streams the reply", "Decode 送出回答"), L("A decode step reads all the weights and the KV cache of every running request, so the more requests a GPU runs at once, the longer each step and the wider the gap between a reply’s tokens.", "每一步 decode 都要读完全部权重，再读所有在跑请求的 KV cache，所以一张 GPU 同时跑的请求越多，每一步越长，回答里 token 之间的间隔也越大。")],
    [L("Each reply is scored twice", "每条回答过两关"), L("When the last token is out, the reply counts as good only if its first token came within 500 ms and its later tokens averaged no more than 50 ms apart. Its dot lands in the close-up, green if it passed both.", "最后一个 token 出来后，只有首 token 在 500 毫秒内到达、后续 token 平均间隔不超过 50 毫秒，这条回答才算合格。它会在放大图里落成一个点，两关都过就是绿色。")],
    [L("Reading the curve", "怎么读曲线"), L("The orange line is every reply finished each second and the dashed line is arrivals, so orange on dashed means the fleet keeps up. The blue line counts only good replies, and the gap between blue and orange is work the bill paid for that didn’t count. The green line on the right axis is good replies per GPU-hour, which is what the money buys. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "橙线是每秒做完的回答，虚线是到达速率，橙线贴着虚线，说明这些 GPU 跟得上。蓝线只数合格回答，蓝线和橙线之间的差，是账单付了钱却不算数的工作。右轴的绿线是每 GPU 小时的合格回答，也就是这笔钱买到的东西。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. Llama 3.1 8B’s shape comes from its config.json on Hugging Face, 32 layers with 8 KV heads of size 128, so a token’s KV cache in BF16 takes 128 KiB, and its 8.03 billion BF16 weights take 16.1 GB. The L40S’s 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 come from NVIDIA’s datasheet. Each GPU may use 90% of its memory, keeps 1.5 GB for activations, and so holds about 196 thousand tokens of KV cache. A step takes the longer of two times, reading the weights and every cached token at 80% of peak bandwidth, or computing 16 GFLOP per token at half of peak, plus 2 ms of overhead. Prefill gets up to 512 tokens a step, and a request reserves KV cache for its whole prompt and reply when it’s admitted. The targets are the episode’s, 500 ms to the first token and 50 ms on average between the later ones, measured from arrival, with no network time. The bill counts every GPU that exists, including one loading or draining, and costs are in GPU-seconds, so multiply by your price per GPU-hour and divide by 3,600. A new GPU takes 20 s to load and warm up, and a restart takes 20 s. Real engines preempt requests instead of reserving the whole reply, rolling restarts keep some replicas serving, and load balancers differ, so real numbers differ, but a reply still counts only if it meets every target.",
    "这是一个近似模型，在浏览器里实时运行。Llama 3.1 8B 的结构取自它在 Hugging Face 上的 config.json：32 层，8 个 KV 头，每个头 128 维，所以一个 token 的 BF16 KV cache 占 128 KiB；80.3 亿个 BF16 权重占 16.1 GB。L40S 的 48 GB 显存、864 GB/s 带宽和 362 TFLOPS 的 BF16 稠密算力取自 NVIDIA 数据手册。每张 GPU 最多用 90% 的显存，留 1.5 GB 给激活，能放约 19.6 万个 token 的 KV cache。一步的时长取两者中较长的：按峰值带宽的 80% 读完权重和所有缓存 token，或者按峰值算力的一半为每个 token 算 16 GFLOP；再加 2 毫秒开销。每一步最多给 prefill 512 个 token，请求被接纳时就为整段提示和回答预留 KV cache。目标沿用讲解里的数：从到达算起，首 token 500 毫秒，之后平均每个 token 50 毫秒，不计网络时间。账单把存在的每张 GPU 都算上，包括正在加载和正在撤下的，成本以 GPU 秒计，乘上你每 GPU 小时的价格再除以 3,600 就是钱。新 GPU 加载和预热要 20 秒，重启要 20 秒。真实的推理引擎会抢占请求而不是预留整段回答，滚动重启能让一部分副本一直在服务，负载均衡的策略也各不相同，所以真实的数字会不一样，但一条回答仍然要每项目标都达到才算数。")
};

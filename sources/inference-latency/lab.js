/* First-token latency: one inference server, live, beside a copy of the build the run started with that gets the same
   requests. Built by scripts/lab.py into episodes/inference-latency/interactive.html; checked headless by
   scripts/lab_check.py. The request's parts take the episode's simulated times: 10 ms to receive and tokenize, 35 ms of
   other prefill work on the GPU, then one memory-bound kernel (its traffic at 1.8 TB/s, 90% of a 2 TB/s GPU) while the
   CPU prepares the response, then 5 ms to send the first token. Decode steps take 10 ms plus 0.04 ms per request. */
const IN = 0.010, OTHER = 0.035, SEND = 0.005, BW = 1.8e12, DBASE = 0.010, DPER = 4e-5, MAXB = 256, QCAP = 3000;
const RESTART = 15, DRAIN = 10, KEEP = 120, MIN = 8;   // RESTART: load the new build and warm up; DRAIN: longest wait for running requests
const kt = gb => gb * 1e9 / BW;   // memory-bound, so the kernel's time follows its traffic
const msn = s => Math.round(s * 1000);
const T = s => fmtT(s);
const med = a => pct(a, .5);

/* one copy of the server: a queue in front of one GPU that runs one prefill or one decode step at a time, prefill first */
function engine(build) {
  const E = { build, pending: null, mode: "up", t: 0, epoch: 0, upAt: 0, downEnd: 0, drainEnd: 0, ctx: [], queue: [], job: null,
    fork: [], dec: [], recs: [], tpots: [], map: new Map(), rows: [], recent: [], busyP: 0, busyD: 0, away: 0, cut: 0, rej: 0 };
  E.push = s => {
    if (E.mode !== "up") { E.away++; return; }   // the load balancer sends it to another replica
    const r = { id: s.id, arr: s.arr, rq: s.arr + IN * s.jin, f: s.f, jc: s.jc, O: s.O, q0: null, s: null, join: null, first: null, gen: 0 };
    let i = E.ctx.length; while (i > 0 && E.ctx[i - 1].rq > r.rq) i--; E.ctx.splice(i, 0, r);
    E.rows.push(r); if (E.rows.length > 24) E.rows.shift();
  };
  function start() {
    if (E.queue.length && E.dec.length + E.fork.length < MAXB) {
      const r = E.queue.shift(), b = E.build;
      r.s = E.t; r.fk = E.t + OTHER * r.f; r.K = kt(b.kernel) * r.f; r.C = b.cpu / 1000 * r.jc; r.kEnd = r.fk + r.K; r.cEnd = r.fk + r.C;
      E.job = { pre: true, r, t0: E.t, end: r.kEnd };   // the GPU is free again once the kernel ends, whatever the CPU is doing
    } else if (E.dec.length) E.job = { pre: false, batch: E.dec.slice(), t0: E.t, end: E.t + DBASE + DPER * E.dec.length };
  }
  function finish(r, t) {
    r.end = t; if (r.O > 1) E.tpots.push([t, (r.last - r.join) / (r.O - 1), E.epoch]);
    E.recent.push(r); if (E.recent.length > 6) E.recent.shift();
  }
  function join(r, t) {   // both branches are done: the first token leaves, and the request joins the decode batch
    r.join = t; r.first = t + SEND; r.gen = 1; r.last = t;
    const rec = { id: r.id, first: r.first, ttft: r.first - r.arr, q: r.s - r.q0, cpu: r.cEnd > r.kEnd, K: r.K, C: r.C, ep: E.epoch };
    E.recs.push(rec); E.map.set(r.id, rec);
    if (r.O > 1) E.dec.push(r); else finish(r, t);
  }
  function down() { E.mode = "down"; E.downEnd = E.t + RESTART; }
  E.change = b => {   // a new build: stop taking requests, let the running ones finish, restart, warm up
    E.pending = b;
    if (E.mode === "up") { E.mode = "drain"; E.away += E.queue.length + E.ctx.length; for (const r of E.queue.concat(E.ctx)) r.gone = true; E.queue = []; E.ctx = []; E.drainEnd = E.t + DRAIN; }
    else if (E.mode === "down") E.downEnd = E.t + RESTART;
  };
  E.run = until => {
    for (let k = 0; k < 20000; k++) {
      if (E.mode === "drain" && !E.job && !E.fork.length && !E.dec.length) down();
      if (!E.job && E.mode !== "down") start();
      let next = Infinity, kind = 0, fi = -1;
      if (E.ctx.length) { next = E.ctx[0].rq; kind = 1; }
      if (E.job && E.job.end < next) { next = E.job.end; kind = 2; }
      for (let i = 0; i < E.fork.length; i++) if (E.fork[i].cEnd < next) { next = E.fork[i].cEnd; kind = 3; fi = i; }
      if (E.mode === "drain" && E.drainEnd < next) { next = E.drainEnd; kind = 4; }
      if (E.mode === "down" && E.downEnd < next) { next = E.downEnd; kind = 5; }
      if (next > until) { E.t = Math.max(E.t, until); return; }
      E.t = next;
      if (kind === 1) { const r = E.ctx.shift(); r.q0 = E.t; if (E.queue.length >= QCAP) { E.rej++; r.gone = true; } else E.queue.push(r); }
      else if (kind === 2) {
        const j = E.job; E.job = null;
        if (j.pre) { E.busyP += j.end - j.t0; const r = j.r; if (r.cEnd <= r.kEnd) join(r, r.kEnd); else E.fork.push(r); }
        else {
          E.busyD += j.end - j.t0; let fin = false;
          for (const r of j.batch) { r.gen++; r.last = E.t; if (r.gen >= r.O) fin = true; }
          if (fin) { const keep = []; for (const r of E.dec) { if (r.gen >= r.O) finish(r, E.t); else keep.push(r); } E.dec = keep; }
        }
      } else if (kind === 3) { const r = E.fork.splice(fi, 1)[0]; join(r, r.cEnd); }
      else if (kind === 4) {   // the drain ran out of time: what's still running is cut off
        const cut = E.dec.concat(E.fork); if (E.job && E.job.pre) cut.push(E.job.r);
        for (const r of cut) r.gone = true; E.cut += cut.length; E.dec = []; E.fork = []; E.job = null; down();
      } else if (kind === 5) { E.mode = "up"; E.build = E.pending || E.build; E.pending = null; E.epoch++; E.upAt = E.t; }
    }
  };
  E.prune = () => {
    while (E.recs.length && (E.recs[0].first < E.t - KEEP || E.recs.length > 8000)) { const r = E.recs.shift(); if (E.map.get(r.id) === r) E.map.delete(r.id); }
    while (E.tpots.length && (E.tpots[0][0] < E.t - KEEP || E.tpots.length > 8000)) E.tpots.shift();
  };
  return E;
}

/* the last W seconds of first tokens served by the current build */
function stats(E, t, W) {
  const rs = [], tp = [];
  for (let i = E.recs.length - 1; i >= 0; i--) { const r = E.recs[i]; if (r.first < t - W) break; if (r.ep === E.epoch) rs.push(r); }
  for (let i = E.tpots.length - 1; i >= 0; i--) { const x = E.tpots[i]; if (x[0] < t - W) break; if (x[2] === E.epoch) tp.push(x[1]); }
  const n = rs.length, ok = E.mode === "up" && n >= MIN;
  let cpu = 0; for (const r of rs) if (r.cpu) cpu++;
  return { rs, n, ok, p95: ok ? pct(rs.map(r => r.ttft), .95) : NaN, p50: ok ? med(rs.map(r => r.ttft)) : NaN, q95: ok ? pct(rs.map(r => r.q), .95) : NaN,
    cpuShare: n ? cpu / n : 0, K: n ? med(rs.map(r => r.K)) : kt(E.build.kernel), C: n ? med(rs.map(r => r.C)) : E.build.cpu / 1000, tpot: tp.length >= 5 ? pct(tp, .95) : NaN };
}

function makeSim(p0) {
  const R = makeRng(p0.seed), build = p => ({ kernel: p.kernel, cpu: p.cpu });
  const S = { t: 0, goal: 0, p: p0, A: engine(build(p0)), B: engine(build(p0)), next: 0, id: 0, qh: [], bh: [[0, 0, 0]], cache: null };
  const spec = () => ({ id: S.id++, arr: S.next, jin: 0.8 + 0.4 * R(), f: 0.85 + 0.3 * R(), jc: 0.85 + 0.3 * R(), O: Math.max(2, Math.round(S.p.out * (0.5 + R()))) });
  S.next = expo(R, p0.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // both copies see every arrival at the same moment; between arrivals each runs its own events
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.next <= target && k++ < 4000) { S.A.run(S.next); S.B.run(S.next); const s = spec(); S.A.push(s); S.B.push(s); S.next += expo(R, S.p.rate); }
      S.A.run(target); S.B.run(target); S.t = target; S.A.prune(); S.B.prune();
      const B = S.B;
      S.qh.push([S.t, B.queue.length, B.epoch]); while (S.qh.length && (S.qh[0][0] < S.t - 60 || S.qh[0][2] !== B.epoch)) S.qh.shift();
      S.bh.push([S.t, B.busyP, B.busyD]); while (S.bh.length > 2 && S.bh[1][0] <= S.t - 10) S.bh.shift();
      S.cache = null;
    },
    set(p, id) {
      S.p = p;
      if (id === "kernel" || id === "cpu") S.B.change(build(p));   // a new build: the server redeploys
      else if (id === "rate") S.next = S.t + expo(R, p.rate);      // arrivals are memoryless, so the next one is drawn afresh
    },
    view() {
      if (S.cache) return S.cache;
      const W = Math.max(20, 40 / S.p.rate), A = stats(S.A, S.t, W), B = stats(S.B, S.t, W);
      /* the same requests on both copies: how much sooner each one's own work ended, after its wait for the GPU */
      const g = []; for (const r of B.rs) { const a = S.A.map.get(r.id); if (a) g.push((a.ttft - a.q) - (r.ttft - r.q)); }
      const h0 = S.bh[0], h1 = S.bh[S.bh.length - 1], span = h1[0] - h0[0];
      const busyP = span > 1 ? clamp((h1[1] - h0[1]) / span, 0, 1) : 0, busy = span > 1 ? clamp((h1[1] + h1[2] - h0[1] - h0[2]) / span, 0, 1) : 0;
      const q = S.B.queue.length, qh = S.qh, known = qh.length && S.t - qh[0][0] >= 20;
      const growing = S.B.mode === "up" && (q >= QCAP * .9 || (q > 10 && known && q > qh[0][1] + 5));
      const differs = S.B.epoch > 0 || S.B.mode !== "up";
      return (S.cache = { S, A, B, W, gain: B.ok && g.length >= MIN ? med(g) : NaN, busy, busyP, growing, differs, down: S.B.mode !== "up" });
    }
  };
}

const KOPT = [[36, L("36 GB · 20 ms", "36 GB · 20 ms")], [18, L("18 GB · 10 ms", "18 GB · 10 ms")], [9, L("9 GB · 5 ms", "9 GB · 5 ms")]];

const LAB = {
  makeSim,
  lede: L("Did a faster GPU kernel get the first token out sooner? One inference server runs each request’s prefill, and near its end a memory-bound kernel runs on the GPU while the CPU prepares the response, so the first token leaves only when both are done. A copy of the build you started with gets the same requests, which makes the dashed line on the curve what your changes bought. Pick a question below or change anything on the left, and every change is marked on the curve.",
    "更快的 GPU kernel，让首 token 早到了吗？一台推理服务器给每条请求跑 prefill，快结束时 GPU 上跑一个受显存带宽限制的 kernel，CPU 同时准备响应，两边都做完，首 token 才发出去。另有一份起始版本的副本处理同样的请求，曲线上的虚线就是它，和它比，就知道你的改动换来了什么。选下面一个问题，或者随意改左边的设置，每次改动都会标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch the kernel on the left and watch which bar ends last in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换一个 kernel，看放大图里哪条分支最后结束。"),
  flowTitle: L("THE WHOLE JOB · ONE INFERENCE SERVER", "整个任务 · 一台推理服务器"),
  enter: "ctx",
  speed: 4,
  settle: 8,
  controls: [
    { id: "kernel", type: "seg", label: L("The kernel’s memory traffic", "kernel 的显存读写量"), short: L("the kernel", "kernel"), value: 36, options: KOPT, heavy: 36,
      hint: () => L("It moves data at 1.8 TB/s, so its time follows its traffic, and reusing tiles on chip halves that traffic. A new kernel means a redeploy.", "它按 1.8 TB/s 读写显存，时间跟着读写量走；把数据块留在片上复用，读写量就减半。换 kernel 要重新部署。") },
    { id: "cpu", type: "range", label: L("CPU work beside the kernel", "与 kernel 并行的 CPU 工作"), short: L("the CPU work", "CPU 工作"), value: 12, steps: [0, 2, 4, 6, 8, 10, 12, 15, 20, 25, 30, 40], fmt: v => v + " ms",
      hint: () => L("The CPU prepares the response while the kernel runs. It’s code too, so changing it redeploys the server.", "kernel 运行时 CPU 在准备响应。这也是代码，改它同样要重新部署。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 2, steps: [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 18, 20], fmt: v => v + L(" req/s", " 条/秒"),
      hint: () => L("New arrivals follow the new rate at once, with no redeploy.", "新的到达速率立即生效，不用重新部署。") },
    { id: "out", type: "range", label: L("Output length", "输出长度"), short: L("the output length", "输出长度"), value: 100, steps: [20, 50, 100, 200, 400, 800], fmt: v => v + " tok",
      hint: () => L("Each reply varies by up to half either way. Longer replies keep the GPU busy with decode.", "每条回答的长度在这个值上下浮动一半以内。回答越长，decode 占用 GPU 越多。") }],
  questions: [
    { k: L("HALF THE TRAFFIC", "读写量减半"), q: L("The kernel got twice as fast. How much sooner does the first token arrive?", "kernel 快了一倍，首 token 能早到多久？"),
      set: { kernel: 36, cpu: 12, rate: 2, out: 100 }, speed: 4,
      try: L("In the close-up each request’s kernel, in orange, ends after the CPU’s work in blue, so the GPU decides when the first token leaves. Switch the kernel to 18 GB and wait for the redeploy. Then compare the blue line with the dashed one, which is the build you started with on the same requests, and see which bar ends last now. Then try the 9 GB kernel, twice as fast again.",
        "放大图里，每条请求的 kernel（橙色）都比 CPU 的工作（蓝色）结束得晚，所以首 token 什么时候发出由 GPU 决定。把 kernel 换成 18 GB，等重新部署完，对比蓝线和虚线（虚线是起始版本处理同一批请求的结果），再看现在哪条分支最后结束。然后试试 9 GB 的 kernel，再快一倍。"),
      ans: (p, v) => { const c = p.cpu, g = x => Math.max(20, c) - Math.max(x, c), s1 = g(10), s2 = g(5) - g(10), live = v && v.differs && isFinite(v.gain) && isFinite(v.B.p95) && isFinite(v.A.p95);
        const en1 = c > 10 ? `But the CPU still needs about ${c} to prepare the response, and the first token can’t leave until both are done, so now the CPU finishes last and a request gets only ${s1} of the 10 milliseconds back.` : `The CPU needs only ${c} to prepare the response, so the kernel still finishes last and a request gets all 10 milliseconds back.`;
        const zh1 = c > 10 ? `可 CPU 准备响应还要 ${c} 毫秒左右，首 token 要等两边都做完才能发，所以现在是 CPU 最后结束，一条请求只拿回 10 毫秒里的 ${s1} 毫秒。` : `CPU 准备响应只要 ${c} 毫秒，kernel 仍是最后结束的，一条请求拿回了全部 10 毫秒。`;
        const en2 = s2 <= 0 ? "and the user sees none of it, because the CPU was already the longer branch" : s2 < 5 ? `and the user sees only ${s2} of it, because now the CPU finishes last` : "and the user sees all of it, because the kernel is still the longer branch";
        const zh2 = s2 <= 0 ? "用户一点也感觉不到，因为 CPU 早已是更长的那条分支" : s2 < 5 ? `用户只多拿回 ${s2} 毫秒，因为现在是 CPU 最后结束` : "用户全都拿到了，因为 kernel 仍是更长的那条分支";
        return L(`Halving the traffic takes the kernel from 20 to 10 milliseconds. ${en1} The 9 GB kernel saves another 5 milliseconds on the GPU, ${en2}. The p95 falls a little more than a single request’s saving, since the slowest requests are the ones that waited behind another request’s prefill, and that prefill now holds the GPU for less time.${live ? ` Here the median request’s own work ended ${T(v.gain)} sooner, and the p95 went from ${T(v.A.p95)} to ${T(v.B.p95)}.` : ""} So before you count a kernel’s saving as the user’s, time the whole request at the client, because only the branch that finishes last decides when the first token leaves.`,
          `读写量减半，kernel 从 20 毫秒降到 10 毫秒。${zh1}9 GB 的 kernel 在 GPU 上又省 5 毫秒，${zh2}。p95 降得比单条请求省下的稍多一些，因为最慢的请求是排在别人 prefill 后面等过的，而那次 prefill 占用 GPU 的时间也短了。${live ? `这里中位数请求自身的工作早结束了 ${T(v.gain)}，p95 从 ${T(v.A.p95)} 降到 ${T(v.B.p95)}。` : ""}所以别把 kernel 省下的时间直接算成用户的，要在客户端给整条请求计时，因为只有最后结束的那条分支决定首 token 何时发出。`); },
      checks: [{ run: 60, expect: v => v.B.ok && v.B.cpuShare < 0.2, says: "with the 36 GB kernel the GPU finishes last in most requests",
        then: { set: { kernel: 18 }, run: 90, expect: v => v.B.ok && v.B.cpuShare > 0.75 && v.gain > 0.0065 && v.gain < 0.0095 && v.A.p95 - v.B.p95 > Math.max(0.005, v.gain),
          says: "with the 18 GB kernel the CPU finishes last, a request saves about 8 ms and the p95 falls a little more",
          then: { set: { kernel: 9 }, run: 90, expect: v => v.B.ok && v.B.cpuShare > 0.95 && v.gain > 0.0065 && v.gain < 0.0095, says: "the 9 GB kernel saves no more than the 18 GB one" } } }] },
    { k: L("THE OTHER BRANCH", "另一条分支"), q: L("The CPU work takes as long as the kernel. Which one should you speed up?", "CPU 那边和 kernel 一样久，该先给哪边提速？"),
      set: { kernel: 36, cpu: 20, rate: 2, out: 100 }, speed: 4,
      try: L("Here the CPU spends about 20 ms preparing each response, as long as the kernel runs, so each branch finishes last about half the time. Switch the kernel to 18 GB and see how far the blue line falls below the dashed one. Then cut the CPU work to 8 ms.",
        "这里 CPU 为每条请求准备响应要 20 毫秒左右，和 kernel 一样久，两条分支各有一半时候最后结束。先把 kernel 换成 18 GB，看蓝线比虚线低了多少。再把 CPU 的工作降到 8 毫秒。"),
      ans: (p, v) => L("When both branches take about 20 milliseconds, halving the kernel changes almost nothing the user sees, because the CPU still ends at 20 and the first token waits for it. A request gains only when its kernel happened to run longer than its CPU work, so the typical request gains nothing at all. Cutting the CPU work to 8 milliseconds makes the 10 millisecond kernel the longer branch again, so the two changes together bring each request’s first token about 10 milliseconds sooner than the build you started with. So when two branches run side by side, measure both, and speed up the one that finishes last.",
        "两条分支都要 20 毫秒左右时，kernel 快一倍，用户几乎看不出区别，因为 CPU 还是在第 20 毫秒才结束，首 token 得等它。只有 kernel 恰好比 CPU 跑得久的那些请求能省一点，典型的请求一点也没省下。把 CPU 的工作降到 8 毫秒，10 毫秒的 kernel 又成了更长的那条分支，两个改动加起来，每条请求的首 token 比起始版本早到约 10 毫秒。所以两条分支并行时，两边都要量，先给最后结束的那条提速。"),
      checks: [{ run: 60, expect: v => v.B.ok && v.B.cpuShare > 0.3 && v.B.cpuShare < 0.7, says: "with 20 ms of CPU work each branch finishes last about half the time",
        then: { set: { kernel: 18 }, run: 90, expect: v => v.B.ok && v.B.cpuShare > 0.95 && v.gain < 0.0025, says: "the 18 GB kernel leaves the CPU last every time and saves a request under 2.5 ms",
          then: { set: { cpu: 8 }, run: 90, expect: v => v.B.ok && v.B.cpuShare < 0.3 && v.gain > 0.0085 && v.gain < 0.013, says: "with 8 ms of CPU work the kernel finishes last again and a request saves about 10 ms" } } }] },
    { k: L("UNDER LOAD", "满负载时"), q: L("Does the faster kernel save more when the server is busy?", "服务忙的时候，更快的 kernel 能省得更多吗？"),
      set: { kernel: 36, cpu: 12, rate: 12, out: 100 }, speed: 4,
      try: L("At 12 requests a second the GPU is busy most of the time, so a large part of each first-token time goes to waiting for it, the orange line. Switch the kernel to 18 GB and watch both lines against the dashed one.",
        "每秒 12 条请求时，GPU 大部分时间都在忙，首 token 延迟里有一大块花在等 GPU 上，也就是橙线。把 kernel 换成 18 GB，看两条线和虚线比怎么变。"),
      ans: (p, v) => { const a = (OTHER + kt(36)) * 1000, b = (OTHER + kt(18)) * 1000, ua = Math.round(p.rate * a / 10), ub = Math.round(p.rate * b / 10), live = v && v.differs && isFinite(v.B.p95) && isFinite(v.A.p95);
        return L(`Each request holds the GPU for its whole prefill, 35 milliseconds of other work plus the kernel, so the 18 GB kernel cuts that from ${msn(a / 1000)} to ${msn(b / 1000)} milliseconds. At ${p.rate} requests a second, prefill alone then keeps the GPU busy ${ub}% of the time instead of ${ua}%, and a queue’s wait grows steeply as a server gets busier, so every request behind a prefill waits much less. The CPU still hides 2 of each request’s own 10 milliseconds, but it doesn’t hold the GPU, so the queue gets the whole saving.${live ? ` Here the p95 went from ${T(v.A.p95)} to ${T(v.B.p95)}${isFinite(v.A.tpot) && isFinite(v.B.tpot) ? `, and since decode now gets the GPU more often, the gap between later tokens went from ${T(v.A.tpot)} to ${T(v.B.tpot)}` : ""}.` : ""} A replay at light load would have reported 8 milliseconds, so measure at the client, under the traffic you expect.`,
          `每条请求在整个 prefill 期间都占着 GPU：35 毫秒的其他工作加上 kernel，所以 18 GB 的 kernel 把它从 ${msn(a / 1000)} 毫秒降到 ${msn(b / 1000)} 毫秒。每秒 ${p.rate} 条请求时，单是 prefill 就让 GPU 忙 ${ub}% 的时间，而不是 ${ua}%。服务越忙，排队等待涨得越陡，所以排在 prefill 后面的每条请求都少等很多。CPU 仍然盖住每条请求自身 10 毫秒里的 2 毫秒，但它不占 GPU，排队省下的是全部 10 毫秒。${live ? `这里 p95 从 ${T(v.A.p95)} 降到了 ${T(v.B.p95)}${isFinite(v.A.tpot) && isFinite(v.B.tpot) ? `；decode 分到 GPU 的机会也多了，后续 token 的间隔从 ${T(v.A.tpot)} 缩到 ${T(v.B.tpot)}` : ""}。` : ""}在低负载下重放，只会得出 8 毫秒，所以要在客户端、按预期的流量来量。`); },
      checks: [{ run: 90, expect: v => v.B.ok && v.B.q95 > 0.5 * v.B.p95, says: "at 12 req/s most of the p95 is the wait for the GPU",
        then: { set: { kernel: 18 }, run: 120, expect: v => v.B.ok && v.A.p95 - v.B.p95 > 0.04 && v.B.q95 < 0.7 * v.A.q95 && v.B.tpot < v.A.tpot && v.gain > 0.0065 && v.gain < 0.0095,
          says: "with the 18 GB kernel the p95 falls by over 40 ms and later tokens come faster, while each request’s own work saves about 8" } }] }],

  probe: (v, p) => ({ p95: msn(v.B.p95), before: v.differs ? msn(v.A.p95) : "-", q95: msn(v.B.q95), q95before: v.differs ? msn(v.A.q95) : "-", gain: isFinite(v.gain) ? +(v.gain * 1000).toFixed(1) : "-", cpuLast: Math.round(v.B.cpuShare * 100) + "%",
    busy: Math.round(v.busy * 100) + "%", prefill: Math.round(v.busyP * 100) + "%", tpot: msn(v.B.tpot), tpotBefore: v.differs ? msn(v.A.tpot) : "-", n: v.B.n, queue: v.S.B.queue.length }),   // what lab_check prints
  flow(v, p) {
    const B = v.S.B, col = r => [r.id, r.id % 5], pre = B.job && B.job.pre ? [B.job.r] : [], up = B.mode === "up";
    const hold = B.dec.length + B.fork.length + pre.length;
    return {
      ctx: { text: up ? p.rate + L(" req/s", " 条/秒") : L("sent to other\nreplicas", "转给\n其他副本") },
      sched: { dots: B.queue.slice(0, 40).map(col), count: B.queue.length },
      prefill: B.mode === "down" ? { text: L("loading the\nnew build", "加载\n新版本") }
        : { dots: pre.concat(B.fork).slice(0, 40).map(col), text: "\n\n" + L(`GPU ${msn(kt(B.build.kernel))} ms\nCPU ${B.build.cpu} ms`, `GPU ${msn(kt(B.build.kernel))} ms\nCPU ${B.build.cpu} ms`) },
      kv: { text: L(`${hold} request${hold === 1 ? "" : "s"}\nhold KV`, `${hold} 条请求\n占着 KV`) },
      decode: { dots: B.dec.slice(0, 40).map(col), count: B.dec.length },
      out: { dots: B.recent.map(col), text: "\n\n" + L(`first token\np95 ${isFinite(v.B.p95) ? msn(v.B.p95) + " ms" : "—"}`, `首 token\np95 ${isFinite(v.B.p95) ? msn(v.B.p95) + " ms" : "—"}`) }
    };
  },
  verdict(v, p) {
    const B = v.S.B, st = v.B;
    if (B.mode !== "up") return { head: L("Redeploying", "重新部署中"), cls: "warn", hot: "prefill",
      text: B.mode === "drain" ? L("The server has stopped taking requests and is finishing the ones it has, while other replicas take its traffic.", "服务器不再接新请求，正在做完手上的请求，这期间流量由其他副本接走。")
        : L(`It’s loading the new build and warming up, ${fmtT(B.downEnd - v.S.t)} left, while other replicas take its traffic.`, `正在加载新版本并预热，还剩 ${fmtT(B.downEnd - v.S.t)}，这期间流量由其他副本接走。`) };
    if (v.growing) return { head: L("Falling behind", "跟不上了"), cls: "bad", hot: "sched",
      text: L("Requests arrive faster than prefill and decode can serve them, so the queue keeps growing and every first token comes later.", "请求来得比 prefill 和 decode 处理得快，队列越排越长，每个首 token 都越来越晚。") };
    if (!st.ok) return { head: L("Collecting first tokens", "正在收集首 token"), cls: "warn", text: L("The p95 needs a few first tokens from this build before it means anything.", "要先收到这个版本的一些首 token，p95 才有意义。") };
    if (st.q95 > 0.5 * st.p95) return { head: L("Most of the wait is the queue", "等待主要花在排队上"), cls: "warn", hot: "sched",
      text: L(`At p95 a request waits ${T(st.q95)} for the GPU, so anything that frees the GPU sooner helps more than the branch arithmetic says.`, `p95 的请求要等 GPU ${T(st.q95)}，所以凡是能让 GPU 早点空出来的改动，效果都比分支算出来的大。`) };
    if (st.cpuShare > 0.6) return { head: L("The CPU finishes last", "CPU 最后结束"), cls: "warn", hot: "prefill",
      text: L(`In ${Math.round(st.cpuShare * 100)}% of requests the CPU’s work ends after the kernel, so a faster kernel won’t bring their first token sooner.`, `${Math.round(st.cpuShare * 100)}% 的请求里，CPU 的工作比 kernel 结束得晚，所以 kernel 再快，这些请求的首 token 也不会早到。`) };
    if (st.cpuShare < 0.4) return { head: L("The GPU kernel finishes last", "GPU kernel 最后结束"), cls: "good",
      text: L("The kernel ends after the CPU’s work in most requests, so every millisecond cut from it reaches the user.", "大多数请求里 kernel 都比 CPU 结束得晚，所以从它身上省下的每一毫秒都能传到用户那里。") };
    return { head: L("The branches finish together", "两条分支差不多同时结束"), cls: "good",
      text: L("The kernel and the CPU’s work take about as long, so cutting just one of them helps only a little.", "kernel 和 CPU 的工作差不多一样久，只缩短其中一条，效果很有限。") };
  },
  metrics(v, p) {
    const st = v.B, NA = "—";
    return [
      [L("First token, p95", "首 token 延迟 p95"), isFinite(st.p95) ? T(st.p95) : NA, v.differs ? L(`started at ${isFinite(v.A.p95) ? T(v.A.p95) : NA}, same requests`, `起始版本同批请求 ${isFinite(v.A.p95) ? T(v.A.p95) : NA}`) : L(`median ${isFinite(st.p50) ? T(st.p50) : NA}`, `中位数 ${isFinite(st.p50) ? T(st.p50) : NA}`)],
      [L("Saved per request", "每条请求省下"), v.differs && isFinite(v.gain) ? T(v.gain) : NA, v.differs ? L("its own work, vs. your starting build", "自身工作，对比起始版本") : L("change the build to compare", "换个版本才有对比")],
      [L("Finishes last", "最后结束的分支"), st.n ? (st.cpuShare > .5 ? "CPU · " + Math.round(st.cpuShare * 100) : "GPU · " + Math.round((1 - st.cpuShare) * 100)) + "%" : NA, L(`median kernel ${T(st.K)} · CPU ${T(st.C)}`, `中位数 kernel ${T(st.K)} · CPU ${T(st.C)}`)],
      [L("Waiting for the GPU, p95", "等 GPU 的时间 p95"), isFinite(st.q95) ? T(st.q95) : NA, L(`later tokens ${isFinite(st.tpot) ? T(st.tpot) : NA} apart, p95`, `后续 token 间隔 p95 ${isFinite(st.tpot) ? T(st.tpot) : NA}`)]];
  },
  formula(p, v) {
    const K = msn(kt(p.kernel)), c = p.cpu, last = K >= c ? L("the GPU finishes last", "GPU 最后结束") : L("the CPU finishes last", "CPU 最后结束"), hold = 35 + K;
    return L(`first token = in 10 + queue + other prefill 35 + max(kernel, CPU) + send 5 ms
kernel = ${p.kernel} GB ÷ 1.8 TB/s = ${K} ms · CPU = ${c} ms → ${last}
with no queue = 10 + 35 + ${Math.max(K, c)} + 5 = ${50 + Math.max(K, c)} ms
the GPU is held ${hold} ms per prefill → ${p.rate} req/s keeps it ${Math.round(p.rate * hold / 10)}% busy before decode`,
      `首 token = 接收 10 + 排队 + 其他 prefill 35 + max(kernel, CPU) + 发送 5 ms
kernel = ${p.kernel} GB ÷ 1.8 TB/s = ${K} ms · CPU = ${c} ms → ${last}
不排队时 = 10 + 35 + ${Math.max(K, c)} + 5 = ${50 + Math.max(K, c)} ms
每次 prefill 占 GPU ${hold} ms → 每秒 ${p.rate} 条，decode 之外 GPU 忙 ${Math.round(p.rate * hold / 10)}%`);
  },
  chart: {
    title: L("FIRST-TOKEN TIME AT THE CLIENT AND THE WAIT FOR THE GPU, P95, IN MILLISECONDS", "客户端首 token 延迟与等 GPU 的时间，P95（毫秒）"), every: 0.5, span: 120, min: 100,
    series: [
      { key: "ttft", label: L("your build", "你的版本"), color: "blue" },
      { key: "base", label: L("the build you started with, same requests", "起始版本，同一批请求"), color: "ink-3", dash: true },
      { key: "queue", label: L("waiting for the GPU", "等 GPU 的时间"), color: "orange" }],
    sample: (v, p) => ({ ttft: v.B.ok ? v.B.p95 * 1000 : undefined, base: v.differs && v.A.ok ? v.A.p95 * 1000 : undefined, queue: v.B.ok ? v.B.q95 * 1000 : undefined })
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO PREFILL · THE LAST FEW REQUESTS, FROM SENT TO FIRST TOKEN", "放大 prefill · 最近几条请求，从发出到首 token"),
    note: (p, v) => L("each row is one request", "每行一条请求"),
    legend: [["line-2", L("receive and send", "接收与发送")], ["amber", L("waiting for the GPU", "等 GPU")], ["ink-3", L("the rest of prefill", "prefill 的其他工作")], ["orange", L("the kernel", "kernel")],
      ["blue", L("CPU work beside it", "并行的 CPU 工作")], ["ink-3", L("same request, build you started with", "同一条请求在起始版本"), "line dash"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, B = S.B, t = S.t, small = w < 500, fs = small ? 9.5 : 10.5, padL = 4, padR = small ? 46 : 58, top = 20, rowH = small ? 21 : 23;
      const W = w - padL - padR, nRows = Math.max(1, Math.floor((h - top - 4) / rowH));
      const rows = B.rows.filter(r => !r.gone).slice(-nRows);
      const guide = Math.max(isFinite(v.B.p95) ? v.B.p95 : 0, v.differs && isFinite(v.A.p95) ? v.A.p95 : 0) * 1.15;
      let ext = 0; if (!guide) for (const r of rows) ext = Math.max(ext, (r.first != null ? r.first : t) - r.arr);
      const xmax = [0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 3, 5, 8, 10, 20, 30, 60, 120].find(x => x >= Math.max(guide, ext * 1.08, 0.1)) || 120;
      const X = s => padL + W * clamp(s / xmax, 0, 1);
      const tick = [0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 30].find(x => xmax / x <= 5.5) || 30;
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.lineWidth = 1;
      for (let k = 0; k * tick <= xmax + 1e-9; k++) {
        const x = X(k * tick); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, top - 4); g.lineTo(x, top + nRows * rowH); g.stroke();
        g.fillStyle = C.ink3; g.fillText(k ? fmtT(k * tick) : "0", clamp(x, padL + 12, padL + W - 18), top - 8);
      }
      const bar = (a, b, y, hh, c) => { if (b <= a) return; const x0 = X(a), x1 = X(b); if (x1 - x0 < 0.3) return; g.fillStyle = c; g.fillRect(x0, y, Math.max(1, x1 - x0), hh); };
      rows.forEach((r, i) => {
        const y = top + i * rowH + 2, bh = rowH - 6, a = r.arr, now = t, half = bh / 2 - 0.5;
        bar(0, Math.min(r.rq, now) - a, y, bh, C.line2);
        if (now > r.rq) bar(r.rq - a, (r.s != null ? r.s : now) - a, y, bh, C.amber);
        if (r.s != null) {
          bar(r.s - a, Math.min(r.fk, now) - a, y, bh, C.ink3);
          if (now > r.fk) { bar(r.fk - a, Math.min(r.kEnd, now) - a, y, half, C.orange); bar(r.fk - a, Math.min(r.cEnd, now) - a, y + half + 1, half, C.blue); }
        }
        if (r.join != null && now > r.join) bar(r.join - a, Math.min(r.first, now) - a, y, bh, C.line2);
        const ref = v.differs ? S.A.map.get(r.id) : null;
        if (ref) { const x = X(ref.ttft); g.strokeStyle = C.ink3; g.lineWidth = 1.3; g.setLineDash([3, 2]); g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x, y + bh + 2); g.stroke(); g.setLineDash([]); }
        g.font = `600 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "left";
        if (r.first != null && now >= r.first) {
          const x = X(r.first - a); g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x, y + bh + 2); g.stroke();
          g.fillStyle = C.ink; g.fillText(K.clip(g, fmtT(r.first - a), padR - 8), padL + W + 6, y + bh / 2 + 4);
        } else { g.fillStyle = C.ink3; g.fillText("…", padL + W + 6, y + bh / 2 + 4); }
        if ((r.first != null && now >= r.first ? r.first : now) - a > xmax) { g.fillStyle = C.ink; g.fillText("›", padL + W - 6, y + bh / 2 + 4); }
      });
      if (!rows.length) { g.fillStyle = C.ink3; g.font = `600 ${fs + 1}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(L("Waiting for requests", "等请求进来"), w / 2, h / 2); }
      if (B.mode !== "up") {
        const txt = B.mode === "drain" ? L("Finishing running requests before the redeploy", "重新部署前，先做完手上的请求") : L(`Redeploying · loading the new build and warming up · ${fmtT(B.downEnd - t)} left`, `重新部署 · 加载新版本并预热 · 还剩 ${fmtT(B.downEnd - t)}`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, txt, w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A request arrives", "请求到达"), L("Requests come in at random times, on average at the rate you set. The server takes about 10 ms to receive each one and turn its prompt into tokens, and the client’s clock is already running.", "请求在随机的时刻到来，平均速率就是你设的值。服务器收下每条请求、把提示切成 token 要 10 毫秒左右，客户端的计时这时已经开始了。")],
    [L("It waits for the GPU", "它等 GPU"), L("The GPU runs one thing at a time, either one request’s prefill or one decode step for every running request, and a waiting prefill goes first. So a new request waits for whatever the GPU is doing now and for the prefills ahead of it.", "GPU 一次只做一件事：要么给一条请求跑 prefill，要么给所有在跑的请求做一步 decode，有 prefill 在等就先做 prefill。所以新请求要等 GPU 手上这件事做完，再等排在它前面的 prefill。")],
    [L("Prefill splits into two branches", "Prefill 分成两条分支"), L("Prefill spends about 35 ms on its other work. Then the kernel runs on the GPU while the CPU prepares the response, and the first token can leave only when both are done. The GPU moves on as soon as the kernel ends, though, even if the CPU is still busy.", "prefill 先花 35 毫秒左右做其他工作。接着 GPU 跑 kernel，CPU 同时准备响应，两边都做完，首 token 才能发出。不过 kernel 一结束 GPU 就去做下一件事，不管 CPU 有没有忙完。")],
    [L("Decode streams the rest", "Decode 送出其余 token"), L("The first token takes 5 ms to reach the client, and the request joins the decode batch. Each decode step gives every running request one more token, so the gap between later tokens is a step plus any prefill that cuts in.", "首 token 再过 5 毫秒到达客户端，请求随后加入 decode 批次。每一步 decode 给每条在跑的请求各添一个 token，所以后续 token 的间隔就是一步的时间，再加上中途插进来的 prefill。")],
    [L("Two builds, the same requests", "两个版本，同一批请求"), L("A copy of the build you started with gets every request at the same moment, with the same lengths. When you change the kernel or the CPU work, your server stops taking requests, finishes the ones it has, then spends 15 s loading the new build and warming up, while other replicas take its traffic.", "起始版本的一份副本在同一时刻收到同样的请求，长度也一样。你一改 kernel 或 CPU 的工作，你的服务器就不再接新请求，做完手上的，再花 15 秒加载新版本并预热，这期间流量交给其他副本。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the p95 of the first-token time at the client for your build, over the last 20 seconds, and the orange line is the p95 of the wait for the GPU. The dashed line is the build you started with, on the same requests, so the gap between blue and dashed is what your changes bought. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是你的版本在客户端测得的首 token 延迟 p95，统计最近 20 秒；橙线是等 GPU 时间的 p95。虚线是起始版本处理同一批请求的结果，所以蓝线和虚线之间的差，就是你的改动换来的。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. Its times are the episode’s simulated case, so they describe a made-up service rather than a particular model or GPU. Receiving and tokenizing take 10 ms, the rest of prefill takes 35 ms on the GPU, and the first token takes 5 ms to reach the client. The kernel is memory-bound and runs at 1.8 TB/s, 90% of a GPU whose memory moves 2 TB/s, about what an A100 80GB offers at 2.04 TB/s in NVIDIA’s datasheet. Prompts vary by up to 15% either way, which scales the prefill work and the kernel, and the CPU work varies by as much. The GPU runs one request’s prefill at a time, before any decode step, and at most 256 requests decode together. A decode step takes 10 ms plus 0.04 ms per request. A redeploy waits up to 10 s for running requests, then takes 15 s to load and warm up, and the requests it turns away go to other replicas, which aren’t shown. The p95s cover the last 20 seconds, or the last 40 arrivals when traffic is light. Real engines batch several prefills together, split long prompts into chunks that share steps with decode, and overlap the CPU’s scheduling with the GPU, so their numbers differ, but the reply still leaves only when its last branch is done.",
    "这是一个近似模型，在浏览器里实时运行。各段时间沿用讲解里的模拟案例，描述的是一个虚构的服务，不对应某个具体的模型或 GPU。接收和切 token 用 10 毫秒，prefill 的其他工作在 GPU 上用 35 毫秒，首 token 传到客户端再用 5 毫秒。kernel 受显存带宽限制，按 1.8 TB/s 读写，也就是显存带宽 2 TB/s 的 GPU 的 90%，和 NVIDIA 数据手册里 A100 80GB 的 2.04 TB/s 相近。提示长度在设定值上下浮动 15% 以内，prefill 的其他工作和 kernel 随之伸缩，CPU 的工作也浮动同样的幅度。GPU 一次只给一条请求跑 prefill，优先于 decode，最多 256 条请求一起 decode。每步 decode 用 10 毫秒，每多一条请求再加 0.04 毫秒。重新部署时最多等 10 秒让在跑的请求做完，再用 15 秒加载和预热，这期间被拒的请求交给其他副本，图里不画。p95 统计最近 20 秒，流量小时改为最近 40 条请求。真实的推理引擎会把几条 prefill 合成一批，把长提示切块和 decode 共用一步，还会让 CPU 的调度和 GPU 重叠，所以数字各不相同，但回答仍然要等最后一条分支做完才能发出。")
};

/* Graph replay break-even: a busy server runs batches of varying length, eager or as CUDA graphs, live.
   Built by scripts/lab.py into episodes/graph-break-even/interactive.html; checked headless by scripts/lab_check.py.
   The batch costs are the episode's made-up model (4 ms of dispatch eager, 2 ms to launch a graph, 1 ms of compute
   per 32 tokens, 1 MiB per token a graph can hold). Preparing a graph takes 1.8 s here, a hundred times the episode's
   18 ms, so every break-even comes a hundred times later in batches and lands within seconds of simulated time. */
const MAXLEN = 128, DISPATCH = 4e-3, LAUNCH = 2e-3, PERTOK = 1e-3 / 32, SETUP = 1.8, RESTART = 5, WIN = 2;
const MIXES = {
  three: { lens: [64, 96, 128], name: L("64, 96 and 128 tokens", "64、96、128 三种长度") },
  eight: { lens: [16, 32, 48, 64, 80, 96, 112, 128], name: L("Eight lengths, every 16 tokens", "八种长度，每隔 16 个 token") },
  any: { lens: Array.from({ length: MAXLEN }, (_, i) => i + 1), name: L("Any length from 1 to 128 tokens", "1 到 128 之间任意长度") }};
const mix = p => MIXES[p.mix] || MIXES.three;
const bucket = (n, w) => Math.min(MAXLEN, Math.ceil(n / w) * w);
const eagerCost = n => DISPATCH + n * PERTOK, replayCost = b => LAUNCH + b * PERTOK;
const num = n => (n < 0 ? "−" : "") + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const ms = s => Math.abs(s) < 1e-4 ? fmtT(s) : (s * 1e3).toFixed(Math.abs(s) < 1e-3 ? 2 : 1) + " ms";
const about = n => { if (!isFinite(n)) return num(n); const f = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1)); return num(Math.round(n / f) * f); };   // two significant figures
const sgnT = s => (s < 0 ? "−" : "+") + fmtT(Math.abs(s));
const pc = x => Math.round(x * 100) + "%";
const planName = w => w === 1 ? L("a graph per length", "每种长度一张图") : w >= MAXLEN ? L("one graph padded to 128", "补齐到 128 共用一张图") : L(`graphs every ${w} tokens`, `每 ${w} 个 token 一张图`);
const COL = w => w === 1 ? "blue" : w >= MAXLEN ? "orange" : "green";

/* the back-of-envelope over the mix, lengths equally likely. Graphs are taken greedily in a fixed shuffled order while they
   fit, the way first arrivals fill the memory, and a length whose graph didn't fit runs eager */
function est(p, w) {
  w = w || p.bucket;
  const lens = mix(p).lens, k = lens.length, by = new Map();
  for (const n of lens) { const b = bucket(n, w); if (!by.has(b)) by.set(b, []); by.get(b).push(n); }
  const sizes = [...by.keys()], mem = sizes.reduce((a, b) => a + b, 0), order = sizes.slice(), r = makeRng(7), got = new Set(); let used = 0;
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), x = order[i]; order[i] = order[j]; order[j] = x; }
  for (const b of order) if (used + b <= p.mem) { used += b; got.add(b); }
  let En = 0, Ee = 0, Er = 0, Eb = 0, per = 0, save = 0, cov = 0;
  for (const [b, ns] of by) for (const n of ns) {
    En += n / k; Ee += eagerCost(n) / k; Er += replayCost(b) / k; Eb += b / k;
    if (got.has(b)) { cov += 1 / k; per += replayCost(b) / k; save += (eagerCost(n) - replayCost(b)) / k; } else per += eagerCost(n) / k;
  }
  const graphs = got.size, setup = graphs * SETUP, back = save > 1e-6 ? setup / save : Infinity;   // batches to pay back the setup
  return { w, En, Ee, Er, Eb, sizes, mem, used, cov, graphs, setup, save, per, back, backT: isFinite(back) ? setup + back * per : Infinity, tps: En / per, etps: En / Ee, pad: 1 - En / Eb };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, e: est(p0), readyAt: 0, downUntil: 0, k: 0, plans: [], hist: [], ticks: [], last: null, paidT: null, paidK: null, prevTps: null, lastCap: -1e9, curve: [], every: 20,
    sv: 0, nsv: 0, cum: { n: 0, b: 0, batches: 0, fell: 0 } };
  /* the plans played on the same batches since the server started: a graph per length, the reader's buckets, one padded graph */
  function newPlans() {
    const ws = [1]; if (S.p.bucket !== 1 && S.p.bucket < MAXLEN) ws.push(S.p.bucket); ws.push(MAXLEN);
    S.plans = ws.map(w => ({ w, graphs: new Map(), used: 0, bal: 0, neg: false, paidK: null, setup: 0 }));
    S.k = 0; S.curve = [[0, ...ws.map(() => 0)]]; S.every = 20; S.paidT = null; S.paidK = null; S.sv = 0; S.nsv = 0;
  }
  /* one plan's time for this batch: replay its graph, or prepare one if the shape is new and fits, or else run eager */
  function cost(pl, n, jd, jc) {
    const b = bucket(n, pl.w);
    if (pl.graphs.has(b)) return { b, c: LAUNCH * jd + b * PERTOK * jc, cap: 0, fell: false };
    if (pl.used + b <= S.p.mem) {
      const cap = SETUP * (0.9 + 0.2 * R()); pl.graphs.set(b, pl.graphs.size); pl.used += b; pl.setup += cap;
      return { b, c: cap + LAUNCH * jd + b * PERTOK * jc, cap, fell: false };
    }
    return { b: n, c: DISPATCH * jd + n * PERTOK * jc, cap: 0, fell: true };
  }
  const mine = () => S.p.plan === "graphs" ? S.plans.find(pl => pl.w === S.p.bucket) : null;
  function batch() {
    const lens = mix(S.p).lens, n = lens[Math.floor(R() * lens.length)], jd = 1 + 0.2 * (R() - .5), jc = 1 + 0.06 * (R() - .5), e = DISPATCH * jd + n * PERTOK * jc;
    const me = mine(); let act = null;
    for (const pl of S.plans) {
      const r = cost(pl, n, jd, jc); pl.bal += e - r.c;
      if (pl.bal < 0) pl.neg = true; else if (pl.neg && pl.paidK === null) pl.paidK = S.k + 1;
      if (pl === me) act = r;
    }
    S.k++;
    const dur = act ? act.c : e, c = S.cum;
    c.n += n; c.b += act ? act.b : n; c.batches++; c.fell += act && act.fell ? 1 : 0;
    if (act) S.sv += (e - (act.c - act.cap) - S.sv) / Math.min(++S.nsv, 1000);   // the saving per batch, setup aside, as a running mean over about 1,000 batches
    if (act && act.cap) { S.ticks.push(S.t); if (S.ticks.length > 300) S.ticks.shift(); S.lastCap = S.t + dur; }
    S.t += dur;
    if (me && me.paidK === S.k) { S.paidK = S.k; S.paidT = S.t - S.readyAt; }
    S.last = { n, b: act ? act.b : n, e, c: dur, cap: act ? act.cap : 0, fell: act ? act.fell : false, graph: !!act };
    if (S.k % S.every === 0) {
      S.curve.push([S.k, ...S.plans.map(pl => pl.bal)]);
      if (S.curve.length > 400) { S.curve = S.curve.filter((_, i) => i % 2 === 0); S.every *= 2; }
    }
  }
  newPlans();
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a batch that overshoots one frame, or a capture, is paid back later
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 5000) {
        if (S.t < S.downUntil) { S.t = Math.min(target, S.downUntil); continue; }
        batch();
      }
      S.hist.push(Object.assign({ t: S.t }, S.cum));
      while (S.hist.length > 2 && S.hist[1].t <= S.t - WIN) S.hist.shift();
    },
    set(p, id) {
      const v = this.view(); if (!v.down && v.batches) S.prevTps = v.tps;
      S.p = p; S.e = est(p);
      if (id === "plan" || id === "bucket" || id === "mem") {   // server settings: restart, and every graph is prepared again as its shape comes up
        S.downUntil = S.t + RESTART; S.readyAt = S.downUntil; newPlans();
      }
    },
    view() {
      const h = S.hist[0] || Object.assign({ t: 0 }, S.cum), c = S.cum, dt = S.t - h.t, db = c.batches - h.batches, me = mine(), down = S.t < S.downUntil;
      return { S, e: S.e, me, down, left: Math.max(0, S.downUntil - S.t), batches: db, tps: dt > 0.05 ? (c.n - h.n) / dt : 0,
        pad: c.b > h.b ? 1 - (c.n - h.n) / (c.b - h.b) : 0, save: S.nsv ? S.sv : null, fell: db ? (c.fell - h.fell) / db : 0,
        bal: me ? me.bal : 0, capturing: !down && S.t - S.lastCap < WIN };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("When does capturing CUDA graphs pay for itself, when batches come in different lengths? A busy server runs one batch after another. Every new shape needs its own graph, which takes time and memory to prepare, and padding batches up to fewer shapes costs compute on every batch. You decide the plan, the padding and the memory, and every change you make is marked on the curve at the bottom.",
    "批次长度各不相同时，捕获 CUDA graph 什么时候才能赚回成本？一台忙碌的服务器一批接一批地跑。每种新形状都要一张自己的图，准备它要花时间和显存；把批次补齐成少数几种形状，又让每一批都多算一些。由你来定方案、补齐方式和显存。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch to CUDA graphs on the left and watch the balance against eager in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换成 CUDA graph，看放大图里和 eager 相比的盈亏。"),
  flowTitle: L("THE WHOLE JOB · A SERVER RUNNING BATCHES OF MANY LENGTHS", "整个任务 · 一台服务器跑长度各异的批次"),
  enter: "format",
  speed: 4,
  settle: 2,
  controls: [
    { id: "plan", type: "seg", label: L("Run each batch", "每批怎么跑"), short: L("the plan", "方案"), value: "graphs", options: [["eager", L("Eager", "eager")], ["graphs", L("As a CUDA graph", "CUDA graph 重放")]],
      hint: p => p.plan === "eager" ? L("4 ms of dispatch, plus 1 ms for every 32 tokens. Changing the plan restarts the server.", "4 ms 分发，再加每 32 个 token 1 ms。改方案要重启服务器。") : L("2 ms to launch the graph, plus 1 ms for every 32 tokens after padding. Changing the plan restarts the server.", "下发图 2 ms，再加补齐后每 32 个 token 1 ms。改方案要重启服务器。") },
    { id: "bucket", type: "range", label: L("Pad each batch up to a multiple of", "每批补齐到这个数的倍数"), short: L("the padding", "补齐粒度"), value: 1, steps: [1, 8, 16, 32, 64, 128],
      fmt: v => v === 1 ? L("1 token, no padding", "1 个 token，不补齐") : v + " tokens",
      hint: p => { const e = est(p); return L(`${e.sizes.length} shape${e.sizes.length > 1 ? "s" : ""}, ${e.mem} MiB of graphs, ${pc(e.pad)} of the compute on padding. A change restarts the server.`, `${e.sizes.length} 种形状，图共 ${e.mem} MiB，${pc(e.pad)} 的计算花在补齐上。改了要重启服务器。`); } },
    { id: "mix", type: "select", label: L("Lengths the server sees", "服务器收到的长度"), short: L("the lengths", "长度分布"), value: "three", options: Object.keys(MIXES).map(k => [k, MIXES[k].name]),
      hint: () => L("Each batch draws one of these at random. A change applies from the next batch.", "每批随机取其中一种。改了从下一批起生效。") },
    { id: "mem", type: "range", label: L("Memory free for graphs", "留给图的显存"), short: L("the memory for graphs", "图的显存"), value: 384, steps: [64, 128, 192, 384, 768, 1536], fmt: v => v + " MiB",
      hint: () => L("A graph keeps 1 MiB for every token it can hold. A new shape that doesn't fit runs eager. A change restarts the server.", "一张图能放多少 token，就占多少 MiB。放不下的新形状只能 eager 跑。改了要重启服务器。") }],
  questions: [
    { k: L("BREAK-EVEN", "回本"), q: L("When does graph replay pay off?", "图重放什么时候能回本？"),
      set: { plan: "graphs", bucket: 1, mix: "three", mem: 384 }, speed: 4,
      try: L("The server captures a graph for each of the three lengths as it first sees them, so it starts behind eager. Watch the blue line in the close-up climb back to zero, and the moment it's paid back on the curve. Then set the padding to 128 tokens, so every batch shares one graph, and compare when it pays back and how many tokens a second it serves.",
        "服务器第一次见到三种长度时，各捕获一张图，所以一开始落后于 eager。看放大图里的蓝线爬回零点，以及曲线上回本的那一刻。然后把补齐设成 128 个 token，让每批共用一张图，比较它什么时候回本、每秒能服务多少 token。"),
      ans: p => { const q = w => est(Object.assign({}, p, { mix: "three", mem: 384 }), w), a = q(1), b = q(MAXLEN), x = (a.setup - b.setup) / (b.Er - a.Er);
        return L(`Eager, a batch takes ${ms(a.Ee)} on average, 4 ms of dispatch plus 1 ms for every 32 tokens. With a graph per length, a batch takes ${ms(a.Er)}, so each one saves ${ms(a.save)}, but the three graphs cost ${fmtT(a.setup)} to prepare. That pays back after ${about(a.back)} batches, about ${fmtT(a.backT)} after the server starts. One graph padded to 128 costs only ${fmtT(b.setup)}, but padding the shorter batches leaves it saving ${ms(b.save)} a batch, so it pays back after ${about(b.back)} batches, about ${fmtT(b.backT)}. After that it serves ${fmtN(b.tps)} tokens a second where the separate graphs serve ${fmtN(a.tps)}, and in the close-up the separate graphs pass it after ${about(x)} batches. Capture graphs when enough batches will reuse them to cover their setup, and count what padding costs on every batch.`,
          `eager 时一批平均 ${ms(a.Ee)}，4 ms 分发，再加每 32 个 token 1 ms。每种长度一张图时，一批 ${ms(a.Er)}，每批省 ${ms(a.save)}，可三张图要花 ${fmtT(a.setup)} 准备。要 ${about(a.back)} 批才能回本，约在服务器启动后 ${fmtT(a.backT)}。补齐到 128 共用一张图，只要 ${fmtT(b.setup)} 准备，可短批次补齐以后，每批只省 ${ms(b.save)}，要 ${about(b.back)} 批回本，约 ${fmtT(b.backT)}。回本以后，它每秒服务 ${fmtN(b.tps)} 个 token，分开建图则是 ${fmtN(a.tps)}。放大图里，分开建图在第 ${about(x)} 批时超过它。只有足够多的批次复用图、能盖住准备成本时才值得捕获，还要把补齐在每一批上的代价算进去。`); },
      checks: [{ run: 28, expect: v => v.S.paidT !== null && Math.abs(v.S.paidT - 18.9) < 1.5 && v.tps > 1.3 * v.e.etps && v.S.plans[0].bal > v.S.plans[v.S.plans.length - 1].bal, says: "a graph per length pays back after about 2,700 batches, 19 s, and has passed one padded graph by 28 s",
        then: { set: { bucket: MAXLEN }, run: 25, expect: v => v.S.paidT !== null && Math.abs(v.S.paidT - 12.6) < 1.2 && v.tps < 0.9 * v.S.prevTps && v.tps > 1.1 * v.e.etps, says: "one padded graph pays back sooner, at about 13 s, but serves fewer tokens a second" } }] },
    { k: L("TOO MANY SHAPES", "形状太多"), q: L("Why doesn't graph replay pay off when every length is different?", "每批长度都不一样时，图重放为什么回不了本？"),
      set: { plan: "graphs", bucket: 1, mix: "any", mem: 384 }, speed: 4,
      try: L("Here any length from 1 to 128 can come up, and the server tries a graph for each. Watch the memory on the right axis fill and the share of batches that run eager. Then set the padding to 128 tokens, and after that to 32, and watch the balance in the close-up each time.",
        "这里 1 到 128 之间任何长度都可能出现，服务器想为每种长度建一张图。看右轴上的显存怎么被占满，以及有多少批只能 eager 跑。然后把补齐设成 128 个 token，再设成 32，每次都看放大图里的盈亏。"),
      ans: p => { const q = w => est(Object.assign({}, p, { mix: "any" }), w), a = q(1), b = q(MAXLEN), c = q(32);
        return L(`A graph per length would need ${num(a.sizes.length)} graphs and ${num(a.mem)} MiB, so after a handful of graphs the ${p.mem} MiB is full, and about ${pc(1 - a.cov)} of the batches still run eager. The few graphs saved a little but cost seconds each to prepare, so the balance stays below zero. One graph padded to 128 fits easily, but the average batch is only ${a.En.toFixed(0)} tokens, so padding costs nearly the 2 ms that replay saves, and the balance barely moves. Padding to a multiple of 32 needs ${c.sizes.length} graphs and ${c.mem} MiB, wastes ${pc(c.pad)} of the compute and saves ${ms(c.save)} a batch, so its ${fmtT(c.setup)} of setup pays back after about ${about(c.back)} batches. When lengths vary, pick a few buckets that fit in memory and keep the padding small.`,
          `每种长度一张图，要 ${num(a.sizes.length)} 张图、${num(a.mem)} MiB，所以建了几张图以后 ${p.mem} MiB 就满了，约 ${pc(1 - a.cov)} 的批次仍要 eager 跑。那几张图省下的不多，每张却要几秒准备，所以盈亏一直在零以下。补齐到 128 共用一张图，显存绰绰有余，可平均一批只有 ${a.En.toFixed(0)} 个 token，补齐的代价几乎吃掉了重放省下的 2 ms，盈亏几乎不动。补齐到 32 的倍数，要 ${c.sizes.length} 张图、${c.mem} MiB，${pc(c.pad)} 的计算花在补齐上，每批省 ${ms(c.save)}，${fmtT(c.setup)} 的准备约 ${about(c.back)} 批就能回本。长度各异时，选几档放得进显存的长度，并让补齐尽量少。`); },
      checks: [{ run: 30, expect: v => v.fell > 0.8 && v.bal < 0 && LAB.verdict(v, v.S.p).hot === "memory", says: "a graph per length fills the memory and most batches run eager",
        then: { set: { bucket: MAXLEN }, run: 30, expect: v => v.fell === 0 && v.save < 2e-4 && v.bal < -1 && LAB.verdict(v, v.S.p).hot === "tiles", says: "one padded graph fits, but padding eats the saving",
          then: { set: { bucket: 32 }, run: 45, expect: v => v.S.paidT !== null && v.S.paidT < 35 && v.save > 1.3e-3 && v.bal > 0, says: "padding to a multiple of 32 pays back within about 30 s" } } }] }],

  probe: (v, p) => ({ bal: +v.bal.toFixed(2), paid: v.S.paidT == null ? "-" : v.S.paidT.toFixed(1) + " s", tps: Math.round(v.tps), eager: Math.round(v.e.etps), before: v.S.prevTps == null ? "-" : Math.round(v.S.prevTps),
    save: v.save == null ? "-" : ms(v.save), eagerRun: pc(v.fell), pad: pc(v.pad), graphs: v.me ? v.me.graphs.size : 0, head: LAB.verdict(v, p).head }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, me = v.me, last = S.last;
    return {
      format: { text: last ? L(`${last.n} tokens\n${last.b > last.n ? "padded to " + last.b : "no padding"}`, `${last.n} 个 token\n${last.b > last.n ? "补到 " + last.b : "不补齐"}`) : "—" },
      launch: v.down ? { text: L(`restarting\n${fmtT(v.left)} left`, `重启中\n还剩 ${fmtT(v.left)}`) }
        : me && !me.graphs.size ? { text: L("no graph yet", "还没有图") }
        : me ? { dots: [...me.graphs.keys()].sort((a, b) => a - b).map(b => [`${S.readyAt}:${b}`, me.graphs.get(b) % 5]) }
        : { text: L("eager\n4 ms dispatch", "eager\n分发 4 ms") },
      memory: { gauge: me ? me.used / p.mem : 0, gaugeLabel: `${me ? me.used : 0}/${p.mem} MiB` },
      tiles: { text: L(`padding\n${pc(v.pad)} of work`, `补齐\n占计算 ${pc(v.pad)}`) },
      combine: { text: L("same kernels\neither way", "kernel 不变\n只改下发") },
      output: { text: L(`${fmtN(v.tps)} tok/s\neager ${fmtN(v.e.etps)}`, `每秒 ${fmtN(v.tps)} tok\neager ${fmtN(v.e.etps)}`) }
    };
  },
  verdict(v, p) {
    const S = v.S, me = v.me, e = v.e;
    if (v.down) return { head: L("Restarting the server", "服务器重启中"), text: L(`The server restarts with the new setting and will prepare every graph again, so no batches run for ${fmtT(v.left)}.`, `服务器用新设置重启，所有图都要重新准备，还有 ${fmtT(v.left)} 一批也不跑。`), cls: "warn", hot: "launch" };
    if (!me) return { head: L("Running eager", "eager 运行"), text: L("Every batch launches its kernels one at a time, so there's no setup to pay back and nothing saved.", "每批都逐个下发 kernel，没有准备成本要回本，也没省下什么。"), cls: "good" };
    if (!v.batches) return { head: L("Starting", "正在启动"), text: L("The first batches are on their way.", "第一批正在路上。"), cls: "warn" };
    if (v.fell > 0.5) return { head: L("Graphs don't fit in memory", "图放不进显存"), text: L(`The graphs fill ${me.used} of ${p.mem} MiB, so ${pc(v.fell)} of the batches come in shapes without a graph and run eager.`, `图已占 ${me.used}/${p.mem} MiB，${pc(v.fell)} 的批次形状没有图，只能 eager 跑。`), cls: "bad", hot: "memory" };
    if (v.capturing) return { head: L("Preparing graphs", "正在准备图"), text: L(`Each new shape takes about ${fmtT(SETUP)} to compile, warm up and capture, and no batches run meanwhile.`, `每种新形状要花约 ${fmtT(SETUP)} 编译、预热和捕获，这期间一批也不跑。`), cls: "warn", hot: "launch" };
    if (v.bal >= 0) return { head: L("Paid back, ahead of eager", "已回本，领先 eager"), text: L(`The graphs have saved more than their ${fmtT(me.setup)} of setup, and each batch now saves ${ms(v.save)}.`, `图省下的时间已超过 ${fmtT(me.setup)} 的准备成本，现在每批省 ${ms(v.save)}。`), cls: "good" };
    if (v.save < 2e-4) return { head: L("Padding eats the saving", "补齐吃掉了省下的时间"), text: L(`Replay saves 2 ms of dispatch, but ${pc(v.pad)} of the compute goes to padding, so a batch saves only ${ms(Math.max(0, v.save))}.`, `重放省下 2 ms 分发，可 ${pc(v.pad)} 的计算花在补齐上，每批只省 ${ms(Math.max(0, v.save))}。`), cls: "bad", hot: "tiles" };
    return { head: L("Earning back the setup", "正在赚回准备成本"), text: L(`Each batch saves ${ms(v.save)}, so the ${fmtT(-v.bal)} still owed takes about ${about(-v.bal / v.save)} more batches.`, `每批省 ${ms(v.save)}，还差的 ${fmtT(-v.bal)} 大约还要 ${about(-v.bal / v.save)} 批。`), cls: "warn", hot: "launch" };
  },
  metrics(v, p) {
    const S = v.S, me = v.me, NA = "—";
    return [
      [L("Tokens per second", "每秒 token 数"), fmtN(v.tps), L(`eager would serve ${fmtN(v.e.etps)}`, `eager 约 ${fmtN(v.e.etps)}`)],
      [L("Time ahead of eager", "领先 eager 的时间"), me ? sgnT(v.bal) : NA, me ? (S.paidK ? L(`paid back after ${num(S.paidK)} batches`, `第 ${num(S.paidK)} 批时回本`) : L(`after ${num(S.k)} batches`, `已跑 ${num(S.k)} 批`)) : L("eager is the baseline", "eager 是基准")],
      [L("Graphs", "图"), me ? me.graphs.size : 0, me ? L(`${me.used} of ${p.mem} MiB · ${fmtT(me.setup)} setup`, `${me.used}/${p.mem} MiB · 准备 ${fmtT(me.setup)}`) : L("none in eager", "eager 不用图")],
      [L("Saved per batch", "每批省下"), v.save == null || !me ? NA : ms(v.save), L(`${pc(v.pad)} padding · ${pc(v.fell)} run eager`, `补齐 ${pc(v.pad)} · eager ${pc(v.fell)}`)]];
  },
  formula(p, v) {
    const e = est(p), part = e.cov < 1 ? L(`\nonly about ${pc(e.cov)} of batches get a graph, the rest run eager`, `\n只有约 ${pc(e.cov)} 的批次有图，其余 eager 跑`) : "";
    return L(`eager batch ≈ 4 ms + ${e.En.toFixed(0)} tok ÷ 32 per ms = ${ms(e.Ee)}, averaged over these lengths
replayed batch ≈ 2 ms + ${e.Eb.toFixed(0)} padded tok ÷ 32 per ms = ${ms(e.Er)}
setup = ${e.graphs} graph${e.graphs === 1 ? "" : "s"} × 1.8 s = ${fmtT(e.setup)} · ${e.used} of ${p.mem} MiB, and every shape would need ${num(e.mem)}${part}
break-even = ${fmtT(e.setup)} ÷ ${ms(e.save)} saved a batch = ${isFinite(e.back) ? about(e.back) + " batches, about " + fmtT(e.backT) : "never"}`,
      `eager 每批 ≈ 4 ms + ${e.En.toFixed(0)} tok ÷ 每 ms 32 个 = ${ms(e.Ee)}，按这组长度平均
重放每批 ≈ 2 ms + 补齐后 ${e.Eb.toFixed(0)} tok ÷ 每 ms 32 个 = ${ms(e.Er)}
准备 = ${e.graphs} 张图 × 1.8 s = ${fmtT(e.setup)} · 占 ${e.used}/${p.mem} MiB，全部形状要 ${num(e.mem)} MiB${part}
回本 = ${fmtT(e.setup)} ÷ 每批省 ${ms(e.save)} = ${isFinite(e.back) ? about(e.back) + " 批，约 " + fmtT(e.backT) : "永远回不了本"}`);
  },
  chart: {
    title: L("TOKENS PER SECOND, AND MiB HELD BY GRAPHS", "每秒 token 数，以及图占用的显存 MiB"), every: 0.25, span: 60,
    series: [
      { key: "tps", label: L("tokens per second", "每秒 token 数"), color: "blue" },
      { key: "eager", label: L("what eager would serve", "eager 能服务的量"), color: "ink-3", dash: true },
      { key: "mem", label: L("memory held by graphs, MiB", "图占用的显存，MiB"), color: "orange", axis: "right" },
      { key: "cap", label: L("memory free for graphs", "留给图的显存"), color: "red", dash: true, axis: "right" }],
    sample: (v, p) => ({ tps: v.tps, eager: v.e.etps, mem: v.me ? v.me.used : 0, cap: p.mem }),
    ticks: v => v.S.ticks.map(t => [t, "orange"]), tickColor: "orange", tickLabel: L("a graph is prepared", "准备一张图")
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO THE LAUNCHES · EVERY PLAN ON THE SAME BATCHES, AGAINST EAGER", "放大下发这一环 · 各方案跑同样的批次，和 eager 比"),
    note: (p, v) => L(`${num(v.S.k)} batches since the server started`, `服务器启动后 ${num(v.S.k)} 批`),
    legend: [["blue", L("a graph per length", "每种长度一张图"), "line"], ["green", L("graphs for your padding", "按你的补齐建图"), "line"], ["orange", L("one graph padded to 128", "补齐到 128 共用一张图"), "line"],
      ["amber", L("dispatch or graph launch", "分发或下发图")], ["ink-3", L("compute on real tokens", "真实 token 的计算")], ["line", L("compute on padding", "补齐的计算"), "hatch"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, padL = small ? 34 : 44, top = 8, ph = 118, base = top + ph, W = w - padL - 4;
      /* the balance against eager after each batch, for every plan, since the server started */
      const cur = [S.k, ...S.plans.map(pl => pl.bal)], pts = S.curve.concat([cur]);
      let lo = -SETUP, hi = SETUP * 0.5; for (const q of pts) for (let i = 1; i < q.length; i++) { lo = Math.min(lo, q[i]); hi = Math.max(hi, q[i]); }
      lo *= 1.1; hi *= 1.1;
      const kmax = Math.max(1000, S.k * 1.05), X = k => padL + W * k / kmax, Y = b => top + ph * (hi - b) / (hi - lo);
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.lineWidth = 1;
      g.fillStyle = C.redSoft; g.globalAlpha = .45; g.fillRect(padL, Y(0), W, base - Y(0)); g.globalAlpha = 1;
      g.strokeStyle = C.ink3; g.beginPath(); g.moveTo(padL, Y(0)); g.lineTo(padL + W, Y(0)); g.stroke();
      g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText("0", padL - 4, Y(0) + 3); g.fillText(sgnT(hi / 1.1), padL - 4, top + 8); g.fillText(sgnT(lo / 1.1), padL - 4, base);
      g.textAlign = "left"; g.fillText(K.clip(g, L("ahead of eager", "领先 eager"), W * .4), padL + 4, top + 10); g.fillText(K.clip(g, L("behind eager", "落后 eager"), W * .4), padL + 4, base - 4);
      const me = v.me;
      S.plans.forEach((pl, j) => {
        const mine = me === pl; g.strokeStyle = K.col(COL(pl.w)); g.lineWidth = mine ? 2.6 : 1.3; g.setLineDash(mine ? [] : [4, 3]);
        g.beginPath(); pts.forEach((q, i) => { const x = X(q[0]), y = Y(q[j + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.setLineDash([]);
        if (pl.paidK) { g.fillStyle = K.col(COL(pl.w)); g.beginPath(); g.arc(X(pl.paidK), Y(0), mine ? 4.5 : 3, 0, 7); g.fill(); }
      });
      /* each plan's name at the right, spread apart so close balances don't print over each other */
      const labs = S.plans.map(pl => ({ pl, y: clamp(Y(pl.bal) + (pl.bal >= 0 ? -5 : 12), top + 10, base - 2) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < labs.length; i++) labs[i].y = Math.max(labs[i].y, labs[i - 1].y + fs + 2);
      const over = labs.length ? labs[labs.length - 1].y - (base - 2) : 0; if (over > 0) labs.forEach(l => { l.y -= over; });
      g.textAlign = "right";
      for (const { pl, y } of labs) {
        g.fillStyle = K.col(COL(pl.w)); g.font = `${me === pl ? 700 : 500} ${fs}px Inter,system-ui,sans-serif`;
        g.fillText(K.clip(g, planName(pl.w) + (pl.paidK ? L(` · paid back at ${num(pl.paidK)}`, ` · 第 ${num(pl.paidK)} 批回本`) : ""), W * .62), padL + W, y);
      }
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(num(kmax) + L(" batches", " 批"), padL + W, base + 12);
      /* the last batch, eager against the plan you run */
      const last = S.last, by = base + 24, bh = small ? 13 : 15;
      if (last) {
        const rows = [[L("eager", "eager"), DISPATCH, last.n * PERTOK, 0]];
        if (last.graph && !last.fell) rows.push([L("this plan", "这个方案"), LAUNCH, last.n * PERTOK, (last.b - last.n) * PERTOK]);
        else if (last.graph) rows.push([L("this plan, no graph", "这个方案，无图"), DISPATCH, last.n * PERTOK, 0]);
        const full = Math.max(...rows.map(r => r[1] + r[2] + r[3])), sx = (W - (small ? 110 : 150)) / full;
        rows.forEach((r, i) => {
          const y = by + i * (bh + 5); let x = padL;
          g.fillStyle = C.amber; g.fillRect(x, y, r[1] * sx, bh); x += r[1] * sx;
          g.fillStyle = C.ink3; g.fillRect(x, y, r[2] * sx, bh); x += r[2] * sx;
          if (r[3] > 0) { g.fillStyle = C.fill; g.fillRect(x, y, r[3] * sx, bh); g.strokeStyle = C.line2; g.lineWidth = 1; for (let hx = x; hx < x + r[3] * sx; hx += 4) { g.beginPath(); g.moveTo(hx, y + bh); g.lineTo(Math.min(x + r[3] * sx, hx + bh * .6), y); g.stroke(); } x += r[3] * sx; }
          g.fillStyle = C.ink; g.textAlign = "left"; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, `${r[0]} · ${ms(r[1] + r[2] + r[3])}`, padL + W - x - 4), x + 4, y + bh - 3);
        });
        const note = last.cap ? L(`This batch also prepared a new graph for ${last.b} tokens, ${fmtT(last.cap)}`, `这一批还为 ${last.b} 个 token 准备了一张新图，${fmtT(last.cap)}`)
          : L(`The last batch, ${last.n} tokens`, `最近一批，${last.n} 个 token`) + (last.b > last.n ? L(`, padded to ${last.b}`, `，补到 ${last.b}`) : "");
        g.fillStyle = last.cap ? C.orange : C.ink3; g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, note, w - 4), 0, h - 4);
      }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Restarting the server · ${fmtT(v.left)} left`, `服务器重启中 · 还剩 ${fmtT(v.left)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A batch arrives", "一批进来"), L("The server is busy, so it runs one batch after another. Each batch's token count is drawn at random from the lengths you set, and if graphs are on, it's padded up to the next multiple of your padding.",
      "服务器很忙，一批接一批地跑。每批的 token 数从你设的长度里随机抽取；用图时，还要补齐到下一个补齐粒度的倍数。")],
    [L("Eager launches every kernel", "eager 逐个下发 kernel"), L("Run eager, the host dispatches the batch's kernels one by one, which costs 4 ms, and the GPU computes 1 ms for every 32 tokens. Every shape works, and there's nothing to prepare.",
      "eager 跑时，主机逐个分发这批的 kernel，花 4 ms，GPU 每 32 个 token 算 1 ms。什么形状都能跑，也不用准备什么。")],
    [L("A new shape needs a graph", "新形状要一张图"), L("The first time a padded shape comes up, the server compiles, warms up and captures a graph for it, about 1.8 s in all, and runs no batches meanwhile. The graph keeps 1 MiB for every token it holds, and if that doesn't fit, the shape stays eager.",
      "一种补齐后的形状第一次出现时，服务器要为它编译、预热、捕获一张图，一共约 1.8 秒，这期间一批也不跑。这张图能放多少 token 就占多少 MiB，放不下的形状就一直 eager 跑。")],
    [L("Replay launches it once", "重放只下发一次"), L("After that, each batch of that shape copies its input into the graph's buffer and launches the whole graph, 2 ms, and the GPU computes the padded tokens too.",
      "之后同一形状的批次，把输入拷进图的缓冲区，一次下发整张图，花 2 ms，GPU 也要算补齐的那些 token。")],
    [L("Keeping the score", "记账"), L("After each batch the simulation adds what eager would have taken minus what the batch took, setup included. The close-up plays the other plans on the very same batches, so you can see which one pays back first and which one ends up ahead.",
      "每跑完一批，模拟都会把 eager 本该花的时间减去这批实际花的时间记下来，准备的时间也算在内。放大图让其他方案也跑同样的批次，看哪个先回本，哪个最后领先。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the tokens served each second, and the dashed line is what eager would serve, so blue dips while graphs are prepared and sits above the dashed line once they're replayed. On the right axis, the orange line is the memory the graphs hold and the dashed red line what's free for them. Each change you make is marked with a solid line, the moments the state changes with dashed ones, and each graph prepared with a small mark on the time axis.",
      "蓝线是每秒服务的 token 数，虚线是 eager 能服务的量。准备图时蓝线往下掉，开始重放后它就高过虚线。右轴上，橙线是图占用的显存，红色虚线是留给图的显存。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出，每准备一张图，时间轴上有个小记号。")]],
  fine: L("This is an approximate model that runs live in your browser. The batch costs are the episode's made-up model, chosen so the sums stay simple. Eager, a batch spends 4 ms on dispatch, and replayed it spends 2 ms copying its input and launching the graph, plus 1 ms of compute for every 32 tokens either way, including padded ones. Dispatch varies by a tenth and compute by 3% either way. A graph keeps 1 MiB for every token it can hold, and graphs don't share memory. Preparing one takes about 1.8 s, varying by a tenth, which is the episode's 6, 9 and 3 for compiling, warming up and capturing, scaled up a hundred times so that break-even lands within seconds rather than milliseconds. That's why every break-even here comes a hundred times later in batches than the episode's rounds. A change to the plan, the padding or the memory restarts the server in 5 s, and graphs are then prepared again as their shapes come up. Real servers differ. Many capture a fixed list of sizes at startup and pad each batch to the nearest one, graphs can share one memory pool so that many cost little more than the largest, and a compiler may handle new sizes without recapturing.",
    "这是一个近似模型，在浏览器里实时运行。批次的耗时沿用讲解里虚构的模型，好让算式简单。eager 时一批花 4 ms 分发；重放时花 2 ms 拷贝输入并下发整张图；两种方式都要每 32 个 token 算 1 ms，补齐的 token 也算。分发时间上下浮动十分之一，计算上下浮动 3%。一张图能放多少 token 就占多少 MiB，图之间不共享显存。准备一张图约 1.8 秒，上下浮动十分之一，也就是讲解里编译 6、预热 9、捕获 3 放大一百倍，让回本出现在几秒而不是几毫秒之内。所以这里每次回本所需的批数，都是讲解里轮数的一百倍。改方案、补齐或显存会让服务器用 5 秒重启，之后各种形状出现时再重新准备图。真实服务器各有不同：很多在启动时就按一组固定大小捕获，每批补齐到最近的一档；多张图可以共用一个显存池，总占用不比最大的那张多多少；编译器也可能不重新捕获就能处理新大小。")
};

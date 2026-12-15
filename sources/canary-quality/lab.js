/* Release gate: live traffic split between release A and candidate B, a grader that scores a sample of answers,
   and a gate that promotes B step by step or rolls it back. Built by scripts/lab.py into
   episodes/canary-quality/interactive.html; checked headless by scripts/lab_check.py.
   A simulated case: the pass rates are the episode's made-up ones (A 90% short, 80% long; B 94% short), not
   measurements of any real model. The interval is the normal approximation for a difference of two proportions. */
const RPS = 1000, NREP = 20, WAVE = 5, LOADT = 30, Z = 1.96, ALLOW = 0.02, WIN = 60;
const PA = [0.90, 0.80];   // A's pass rates: short, long
const planOf = c => [c, ...[25, 50, 100].filter(x => x > c)];
const P1 = x => isFinite(x) ? (100 * x).toFixed(1) + "%" : "—";
const P0 = x => isFinite(x) ? Math.round(100 * x) + "%" : "—";
const PT = d => !isFinite(d) ? "—" : (d >= 0 ? "+" : "−") + Math.abs(100 * d).toFixed(1);
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
/* the back-of-envelope: expected pass rates, how long the first step waits for long answers, how wide B's interval is */
function est(p) {
  const f = p.longShare / 100, bl = p.bLong / 100, c = p.canary / 100, g = p.graded / 100;
  const aAll = PA[0] * (1 - f) + PA[1] * f, bAll = 0.94 * (1 - f) + bl * f;
  return { f, bl, c, g, aAll, bAll, rL: RPS * g * c * f, tLong: p.need / (RPS * g * c * f), tAll: p.need / (RPS * g * c),
    half: Z * Math.sqrt(bl * (1 - bl) / p.need), served: p.need / g };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, cand: 1, truth: { 1: [0.94, p0.bLong / 100] }, plan: planOf(p0.canary), step: 0, phase: "deploy", reason: null,
    reps: [], win: null, cum: null, A: [[0, 0], [0, 0]], last: [0, 0], bk: [], ring: [], aid: 0, worse: 0, hr: 0, next: 0,
    rbAt: 0, rbStep: 0, rbStat: null, off: null, passes: [] };
  for (let i = 0; i < NREP; i++) S.reps.push({ id: i, v: 0, until: 0 });
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const binom = (n, q) => clamp(Math.round(n * q + gauss() * Math.sqrt(n * q * (1 - q))), 0, n);
  const fresh = () => [[0, 0], [0, 0]];
  const ready = r => r.until <= S.t;
  function newCand() {
    const b = S.truth[S.cand];
    S.win = fresh(); S.cum = fresh(); S.last = [0, 0]; S.step = 0; S.phase = "deploy"; S.reason = null; S.rbStat = null; S.plan = planOf(S.p.canary);
    S.off = { as: binom(900, PA[0]), al: binom(100, PA[1]), bs: binom(900, b[0]), bl: binom(100, b[1]) };   // the offline test: the same 900 short and 100 long questions for both
  }
  const want = () => S.phase === "back" || S.phase === "done" ? 0 : Math.round(S.plan[S.step] * NREP / 100);
  /* a rolling update: replicas switch release at most WAVE at a time, and a switching replica serves nothing while it loads */
  function convert() {
    const w = want(); let load = 0, on = 0;
    for (const r of S.reps) { if (!ready(r)) load++; if (r.v === S.cand) on++; }
    for (const r of S.reps) {
      if (load >= WAVE) break;
      if (!ready(r)) continue;
      let to = -1;
      if (r.v !== 0 && r.v !== S.cand) to = on < w ? S.cand : 0;   // an older candidate always goes
      else if (r.v === S.cand && on > w) to = 0;
      else if (r.v === 0 && on < w) to = S.cand;
      if (to < 0) continue;
      if (to === S.cand) on++; if (r.v === S.cand) on--;
      r.v = to; r.until = S.t + LOADT * (0.85 + 0.3 * R()); load++;
    }
  }
  function counts() {
    const c = { a: 0, b: 0, old: 0, load: 0, loadB: 0 };
    for (const r of S.reps) { if (!ready(r)) { c.load++; if (r.v === S.cand) c.loadB++; } else if (r.v === 0) c.a++; else if (r.v === S.cand) c.b++; else c.old++; }
    return c;
  }
  function tick() {
    convert();
    const c = counts(), n = c.a + c.b + c.old;
    if (S.phase === "deploy" && !c.load && !c.old && c.b === want()) S.phase = S.step === S.plan.length - 1 ? "full" : "watch";
    else if (S.phase === "back" && !c.load && !c.b && !c.old) S.phase = "done";
    let h = 0; S.live = []; S.nr = Infinity;
    for (const r of S.reps) { if (ready(r)) { S.live.push(r); if (r.v) h += Math.max(0, PA[1] - S.truth[r.v][1]); } else if (r.until < S.nr) S.nr = r.until; }
    S.hr = n ? RPS * S.p.longShare / 100 * h / n : 0;   // long answers a second that B gets wrong and A would have got right
  }
  /* B against A for one group (0 short, 1 long, 2 all). A's overall rate is weighted by B's own mix of short and long */
  function stat(src, g) {
    const ra = i => (S.A[i][1] + 0.5) / (S.A[i][0] + 1), va = i => ra(i) * (1 - ra(i)) / (S.A[i][0] + 1);
    let nb, kb, na, pa, vA;
    if (g === 2) {
      nb = src[0][0] + src[1][0]; kb = src[0][1] + src[1][1]; na = S.A[0][0] + S.A[1][0];
      const w = nb ? src[1][0] / nb : S.p.longShare / 100;
      pa = (1 - w) * ra(0) + w * ra(1); vA = (1 - w) ** 2 * va(0) + w * w * va(1);
      if (!S.A[0][0] || !S.A[1][0]) pa = NaN;
    } else { nb = src[g][0]; kb = src[g][1]; na = S.A[g][0]; pa = na ? S.A[g][1] / na : NaN; vA = va(g); }
    const sb = (kb + 0.5) / (nb + 1), se = Math.sqrt(sb * (1 - sb) / (nb + 1) + vA), pb = nb ? kb / nb : NaN, d = pb - pa;
    return { g, nb, na, pb, pa, d, lo: d - Z * se, hi: d + Z * se, th: g === 1 ? -ALLOW : 0 };
  }
  /* the gate judges once every group it checks has enough new answers from B: a rule fails only when its whole interval is below it */
  function gate() {
    const gs = S.p.floor ? [2, 1] : [2];
    for (const g of gs) { const s = stat(S.win, g); if (s.nb - S.last[g === 2 ? 0 : 1] < S.p.need || s.na < S.p.need) return; }
    for (const g of gs) { const s = stat(S.win, g); if (s.hi < s.th) { S.phase = "back"; S.reason = g; S.rbAt = S.t; S.rbStep = S.step; S.rbStat = s; return; } }
    if (S.phase === "watch") { S.passes.push(S.t); if (S.passes.length > 200) S.passes.shift(); S.step++; S.phase = "deploy"; S.win = fresh(); S.last = [0, 0]; }
    else S.last = [S.win[0][0] + S.win[1][0], S.p.floor ? S.win[1][0] : S.last[1]];   // at full traffic it keeps checking
  }
  function answer() {
    S.next = S.t + expo(R, RPS * S.p.graded / 100);
    if (!S.live.length) return;
    const rep = S.live[Math.floor(R() * S.live.length)];
    const g = R() < S.p.longShare / 100 ? 1 : 0, ok = R() < (rep.v ? S.truth[rep.v][g] : PA[g]) ? 1 : 0;
    const sec = Math.floor(S.t); let b = S.bk[S.bk.length - 1];
    if (!b || b.s !== sec) { b = { s: sec, n: [0, 0], k: [0, 0] }; S.bk.push(b); if (S.bk.length > WIN + 3) S.bk.shift(); }
    b.n[g]++; b.k[g] += ok;
    if (!rep.v) { S.A[g][0]++; S.A[g][1] += ok; return; }
    S.ring.push([S.aid++, g, ok, rep.v === S.cand]); if (S.ring.length > 1600) S.ring.splice(0, 800);
    if (rep.v !== S.cand) return;
    S.cum[g][0]++; S.cum[g][1] += ok;
    if (S.phase === "watch" || S.phase === "full") { S.win[g][0]++; S.win[g][1] += ok; gate(); }
  }
  newCand();
  tick();
  S.next = expo(R, RPS * p0.graded / 100);
  return {
    get t() { return S.t; },
    advance(sec) {   // events are graded answers and replicas finishing a load; time stops exactly on the goal clock
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 40000) {
        const tn = Math.min(target, S.next, S.nr);
        S.worse += S.hr * (tn - S.t); S.t = tn;
        if (S.t >= S.nr) tick();   // a replica finished loading
        if (S.t >= S.next) { const ph = S.phase; answer(); if (S.phase !== ph) tick(); }   // the gate promoted or rolled back
      }
    },
    set(p, id) {
      S.p = p;
      if (id === "bLong") { S.cand++; S.truth[S.cand] = [0.94, p.bLong / 100]; newCand(); }   // a new candidate starts over at the canary
      else if (id === "canary" && S.step === 0 && (S.phase === "deploy" || S.phase === "watch")) { S.plan = planOf(p.canary); S.phase = "deploy"; }
      else if (id === "graded") S.next = S.t + expo(R, RPS * p.graded / 100);
      tick();
    },
    view() {
      const c = counts(), n = c.a + c.b + c.old, share = n ? (c.b + c.old) / n : 0, u = { n: [0, 0], k: [0, 0] };
      for (const b of S.bk) if (b.s >= S.t - WIN) for (const g of [0, 1]) { u.n[g] += b.n[g]; u.k[g] += b.k[g]; }
      const un = u.n[0] + u.n[1], all = stat(S.win, 2), lg = stat(S.win, 1), cl = stat(S.cum, 1), live = S.phase !== "back" && S.phase !== "done";
      const blind = !S.p.floor && live && cl.nb >= S.p.need && cl.hi < cl.th;   // what a check on long documents would see
      const rateL = RPS * S.p.graded / 100 * S.plan[S.step] / 100 * S.p.longShare / 100;
      const waiting = S.phase === "watch" && S.p.floor && all.nb >= S.p.need && lg.nb < S.p.need;
      const pr = [all.nb - S.last[0]].concat(S.p.floor ? [lg.nb - S.last[1]] : []).map(x => clamp(x / S.p.need, 0, 1));
      return { S, c, share, uAll: un ? (u.k[0] + u.k[1]) / un : NaN, uLong: u.n[1] ? u.k[1] / u.n[1] : NaN, all, lg, cl, blind, waiting,
        eta: (S.p.need - lg.nb) / rateL, live, prog: Math.min(...pr) };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Would your release gate stop a candidate that makes one group of users worse off? A thousand requests a second go to 20 replicas, a canary moves some of them to candidate B, a grader scores a sample of the answers, and the gate compares B with A before each bigger step. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, and so is every change of state.",
    "如果新模型只让一部分用户变差，你的发布门槛拦得住吗？每秒一千个请求分到 20 个副本上，灰度把其中一些换成候选版 B，评分器抽一部分回答打分，门槛在每次扩大放量之前比较 B 和 A。选下面一个问题，或者随意改左边的设置。你的每次改动和系统状态的每次变化，都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or turn the check on long documents off and on and watch how far B gets.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边开关长文档检查，看 B 能放量到哪一步。"),
  flowTitle: L("THE WHOLE JOB · ONE MODEL RELEASE", "整个任务 · 一次模型发布"),
  enter: "full",
  speed: 16, speeds: [4, 16, 64],
  settle: 8,
  controls: [
    { id: "floor", type: "check", label: L("Gate checks long documents on their own", "门槛单独检查长文档"), short: L("the check on long documents", "长文档检查"), value: true,
      hint: p => p.floor ? L("B may pass at most 2 points fewer long documents than A, and its overall pass rate mustn't drop.", "B 的长文档通过率最多比 A 低 2 个百分点，整体通过率也不能降。")
        : L("The gate only checks that B's overall pass rate doesn't drop.", "门槛只检查 B 的整体通过率有没有下降。") },
    { id: "bLong", type: "range", label: L("B's pass rate on long documents", "B 的长文档通过率"), short: L("B's long-document pass rate", "B 的长文档通过率"), value: 60,
      steps: [60, 65, 70, 74, 76, 78, 80, 82, 85, 90], fmt: v => v + "%",
      hint: () => L("A passes 90% of short documents and 80% of long ones, and B passes 94% of short ones. A new value is a new candidate, so the rollout starts over at the canary.", "A 短文档通过 90%，长文档通过 80%，B 短文档通过 94%。改这个值等于换一个新的候选版，放量从灰度第一步重新开始。") },
    { id: "longShare", type: "range", label: L("Long documents in traffic", "流量中长文档的占比"), short: L("the share of long documents", "长文档占比"), value: 10,
      steps: [2, 5, 10, 15, 20, 30, 40], fmt: v => v + "%",
      hint: p => { const e = est(p); return L(`At this mix B should pass ${P1(e.bAll)} of all answers and A ${P1(e.aAll)}.`, `按这个比例，B 的整体通过率应为 ${P1(e.bAll)}，A 为 ${P1(e.aAll)}。`); } },
    { id: "canary", type: "seg", label: L("First canary step", "灰度第一步"), short: L("the canary", "灰度比例"), value: 5, options: [[5, "5%"], [10, "10%"], [25, "25%"]],
      hint: () => L("Then 25%, 50% and all traffic. A replica takes about 30 s to load a release, and a change here applies while B is still at its first step.", "之后依次是 25%、50% 和全部流量。副本加载一个版本约需 30 秒。B 还在第一步时，改这里立即生效。") },
    { id: "graded", type: "range", label: L("Answers graded", "抽查打分的比例"), short: L("the share of answers graded", "打分比例"), value: 5,
      steps: [1, 2, 5, 10, 20, 50], fmt: v => v + "%",
      hint: p => L(`${num(RPS * p.graded / 100)} of the 1,000 answers a second are graded pass or fail.`, `每秒 1,000 个回答里，有 ${num(RPS * p.graded / 100)} 个被评为通过或不通过。`) },
    { id: "need", type: "range", label: L("Answers per group before a decision", "每组攒够多少回答再判断"), short: L("the answers per decision", "每次判断所需的回答数"), value: 100,
      steps: [25, 50, 100, 200, 400, 1000], fmt: v => num(v),
      hint: p => { const e = est(p); return L(`With ${num(p.need)} long answers from B, its pass rate is known to about ±${(100 * e.half).toFixed(1)} points.`, `有 ${num(p.need)} 个 B 的长文档回答时，它的通过率误差约为 ±${(100 * e.half).toFixed(1)} 个百分点。`); } }],
  questions: [
    { k: L("THE AVERAGE ALONE", "只看平均分"), q: L("Why roll back a model with a higher average score?", "平均分更高的模型，为什么要回滚？"),
      set: { floor: false, bLong: 60, longShare: 10, canary: 5, graded: 5, need: 100 }, speed: 16,
      try: L("Here the gate checks only the overall pass rate. Watch B pass one step after another while the blue line, the long-document answers that fail, climbs from 20% toward 40%. Once B serves all traffic, turn on the check on long documents and watch what the gate does.",
        "这里门槛只看整体通过率。看 B 一步步过关，同时蓝线，也就是长文档回答的失败率，从 20% 往 40% 爬。等 B 接管全部流量，打开长文档检查，看门槛怎么做。"),
      ans: p => { const e = est(p), drop = Math.round(80 - p.bLong), per = 60 * RPS * e.f * Math.max(0, PA[1] - e.bl);
        return L(`With ${p.longShare}% of requests about long documents, A should pass ${P1(e.aAll)} of all answers and B ${P1(e.bAll)}. The short documents gain 4 points and they're most of the traffic, so they outweigh the ${drop}-point fall on long ones, and a gate that checks only the average passes B at every step. Once B serves everyone, ${P0(1 - e.bl)} of long-document answers fail where 20% did before, about ${num(per)} more wrong answers a minute. The check on long documents compares them on their own. With ${p.need} of B's long answers the interval of the gap is about ±${(100 * e.half).toFixed(0)} points, nowhere near enough to hide a ${drop}-point drop, so the gate rolls back as soon as it looks. From full traffic that means reloading all 20 replicas five at a time, which takes about two minutes. Give every group you must protect its own floor, and B is stopped at the first step instead.`,
          `${p.longShare}% 的请求是长文档时，A 的整体通过率应为 ${P1(e.aAll)}，B 为 ${P1(e.bAll)}。短文档涨了 4 个点，又占了流量的大头，盖过了长文档 ${drop} 个点的下跌，所以只看平均分的门槛让 B 一路过关。等 B 接管全部流量，长文档回答有 ${P0(1 - e.bl)} 不通过，原来只有 20%，每分钟多出约 ${num(per)} 个错误回答。长文档检查把这一组单独拿出来比。有 ${p.need} 个 B 的长文档回答时，差值的区间约为 ±${(100 * e.half).toFixed(0)} 个点，远盖不住 ${drop} 个点的下跌，所以门槛一检查就回滚。从全量回滚要把 20 个副本每次五个地重新加载，大约两分钟。要保护的每一组都单独设底线，B 在第一步就会被拦下。`); },
      checks: [{ run: 300, expect: v => v.S.phase === "full" && v.share > 0.99 && v.blind && v.uLong < 0.72 && v.all.pb > v.all.pa,
        says: "with an average-only gate B reaches all traffic, its average above A's, while long documents fail about twice as often",
        then: { set: { floor: true }, run: 200, expect: v => v.S.phase === "done" && v.S.reason === 1 && v.S.rbStep === v.S.plan.length - 1 && v.share === 0 && v.uLong > 0.74,
          says: "with the check on long documents the gate rolls B back from full traffic and long documents recover" } }] },
    { k: L("A SMALL GROUP", "人少的那一组"), q: L("Why does the gate take so long to judge long documents?", "门槛判断长文档，为什么要等这么久？"),
      set: { floor: true, bLong: 60, longShare: 10, canary: 5, graded: 2, need: 100 }, speed: 64,
      try: L("Only 2% of answers are graded, so the gate has its 100 overall answers from B within two minutes and then waits for long ones. Watch the long count in the gate stage creep up while the orange line stays at 5%. Then raise the share of answers graded to 20% and see how soon the gate decides.",
        "这里只有 2% 的回答被打分，所以门槛两分钟内就攒够了 B 的 100 个整体回答，接下来只能等长文档。看门槛那一格里长文档的计数慢慢涨，橙线一直停在 5%。然后把打分比例调到 20%，看门槛多快做出判断。"),
      ans: p => { const e = est(p), e2 = est(Object.assign({}, p, { graded: 20 })), e3 = est(Object.assign({}, p, { canary: 25 })), bad = Math.max(0, PA[1] - e.bl);
        return L(`The gate needs ${p.need} graded long answers from B. Long documents are ${p.longShare}% of traffic and B gets ${p.canary}% of it, so with ${p.graded}% graded those come in at ${e.rL.toFixed(2)} a second and take about ${fmtT(e.tLong)}. Meanwhile B answers about ${num(e.served)} long requests, ${num(e.served * bad)} of them wrong that A would have got right. At 20% graded the wait falls to ${fmtT(e2.tLong)} and B answers only ${num(e2.served)} long requests first. A bigger canary also speeds things up, to ${fmtT(e3.tLong)} at 25%, but B then serves five times as many long requests a second, so the same ${num(e.served)} reach it before the verdict. The gate needs a fixed number of graded answers from the smallest group, so to judge that group sooner without hurting more users, grade a larger share of the candidate's answers.`,
          `门槛要攒够 ${p.need} 个 B 的长文档评分。长文档占流量的 ${p.longShare}%，B 分到 ${p.canary}%，打分比例 ${p.graded}%，所以每秒只来 ${e.rL.toFixed(2)} 个，大约要等 ${fmtT(e.tLong)}。这段时间里 B 要回答约 ${num(e.served)} 个长文档请求，其中约 ${num(e.served * bad)} 个本来 A 能答对。打分比例到 20%，等待缩短到 ${fmtT(e2.tLong)}，B 在判断之前只回答 ${num(e2.served)} 个长文档请求。把灰度加大也能更快，25% 时只要 ${fmtT(e3.tLong)}，可 B 每秒接的长文档请求也多了五倍，判断之前照样有 ${num(e.served)} 个落到它头上。门槛要从人最少的那一组攒够固定数量的评分，所以想更快判断这一组、又不多伤用户，就给候选版的回答多打分。`); },
      checks: [{ run: 400, expect: v => v.waiting && v.S.step === 0 && v.lg.nb < 80 && v.all.nb >= 100,
        says: "at 2% graded the gate has its overall answers but still waits for long ones at the 5% step",
        then: { set: { graded: 20 }, run: 150, expect: v => v.S.phase === "done" && v.S.reason === 1 && v.S.rbStep === 0,
          says: "at 20% graded the long answers come within two minutes and the gate rolls back at the 5% step" } }] },
    { k: L("A FIXED CANDIDATE", "修好的候选版"), q: L("Once long documents are fixed, does B get through, and what could the gate still miss?", "长文档修好以后，B 能一路放量吗？门槛还可能漏掉什么？"),
      set: { floor: true, bLong: 60, longShare: 10, canary: 5, graded: 10, need: 100 }, speed: 64,
      try: L("This B fails long documents, and the gate stops it at the 5% step. Once it's rolled back, set B's pass rate on long documents to 82%, as if it had been retrained, and watch it go step by step to all traffic.",
        "这个 B 长文档答得差，门槛在 5% 这一步就把它拦下。等回滚完成，把 B 的长文档通过率调到 82%，相当于重新训练过一版，看它怎样一步步放到全量。"),
      ans: p => { const e = est(Object.assign({}, p, { bLong: 82 })), t = c => fmtT(p.need / (RPS * e.g * c / 100 * e.f)), n2 = Math.round(Z * Z * 0.78 * 0.22 / (ALLOW * ALLOW) / 100) * 100, h = (100 * Z * Math.sqrt(0.16 / p.need)).toFixed(0);
        return L(`A new candidate starts over at the canary. With ${p.graded}% graded the gate gets ${p.need} long answers from B in about ${t(5)} at 5%, ${t(25)} at 25% and ${t(50)} at 50%, and each step also waits about 30 s while replicas load B. This B passes long documents about as well as A, so each interval sits around zero and every step passes. But with ${p.need} long answers a step, the interval of the gap is about ±${h} points wide, and the gate rolls back only when the whole interval is below the floor. So it rolls back only when the measured drop is bigger than about ${+h + 2} points, and a candidate at 76%, two points under the floor, would usually get through too. To see a breach that small the interval has to shrink to about ±2 points, which takes about ${num(n2)} long answers from B at every step. Size the answers per decision from the smallest drop you must catch in the smallest group.`,
          `新的候选版要从灰度第一步重新开始。打分比例 ${p.graded}% 时，门槛攒够 ${p.need} 个 B 的长文档回答，在 5% 约需 ${t(5)}，25% 约需 ${t(25)}，50% 约需 ${t(50)}，每一步还要等副本加载 B 约 30 秒。这个 B 的长文档和 A 差不多，区间都落在零附近，所以每一步都过关。但每步只有 ${p.need} 个长文档回答时，差值的区间宽约 ±${h} 个点，门槛只在整个区间都低于底线时才回滚。所以只有测出来的下跌超过约 ${+h + 2} 个点，它才会回滚，一个 76%、比底线还低 2 个点的候选版，多半也能过关。想看出这么小的越线，区间要缩到约 ±2 个点，每一步需要约 ${num(n2)} 个 B 的长文档回答。每次判断要攒多少回答，按最小那一组里你必须抓住的最小下跌来定。`); },
      checks: [{ run: 400, expect: v => v.S.phase === "done" && v.S.reason === 1 && v.S.rbStep === 0, says: "a B at 60% on long documents is rolled back at the 5% step",
        then: { set: { bLong: 82 }, run: 600, expect: v => v.S.phase === "full" && v.share > 0.99 && v.uLong > 0.76 && v.uAll > 0.9 && v.S.passes.length >= 3,
          says: "a B at 82% on long documents passes every step and serves all traffic" } }] }],

  probe: (v, p) => ({ phase: v.S.phase, step: v.S.plan[v.S.step] + "%", share: P0(v.share), all: v.all.nb + " " + PT(v.all.d), long: v.lg.nb + " " + PT(v.lg.d),
    longFail: Math.round(100 * (1 - v.uLong)) + "%", allFail: Math.round(100 * (1 - v.uAll)) + "%", worse: Math.round(v.S.worse), passes: v.S.passes.length }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, rd = r => r.until <= S.t, id = r => "r" + r.id, col = r => [id(r), r.v === 0 ? 0 : r.v === S.cand ? 1 : 4], full = S.phase === "full";
    const load = S.reps.filter(r => !rd(r)), onB = S.reps.filter(r => rd(r) && r.v), onA = S.reps.filter(r => rd(r) && !r.v);
    const o = S.off, da = (o.bs + o.bl - o.as - o.al) / 1000, dl = (o.bl - o.al) / 100, need = p.need;
    const cnt = (n, last) => n - last >= need ? "✓" : `${n - last}/${need}`;
    let gt;
    if (S.phase === "back" || S.phase === "done") { const s = S.rbStat, lo = S.reason === 1; gt = L(`rolled back\n${lo ? "long" : "avg"} ${PT(s ? s.d : NaN)}`, `已回滚\n${lo ? "长文档" : "平均"} ${PT(s ? s.d : NaN)}`); }
    else if (S.phase === "deploy") gt = L("waiting for\nreplicas", "等副本\n就绪");
    else if (full) gt = L(`watching\navg ${PT(v.all.d)}` + (p.floor ? `\nlong ${PT(v.lg.d)}` : ""), `持续监控\n平均 ${PT(v.all.d)}` + (p.floor ? `\n长文档 ${PT(v.lg.d)}` : ""));
    else gt = L(`avg ${cnt(v.all.nb, S.last[0])}\nlong ${p.floor ? cnt(v.lg.nb, S.last[1]) : "off"}`, `平均 ${cnt(v.all.nb, S.last[0])}\n长文档 ${p.floor ? cnt(v.lg.nb, S.last[1]) : "不查"}`);
    return {
      train: { text: L(`candidate\nB v${S.cand}`, `候选模型\nB v${S.cand}`) },
      eval: { text: L(`1,000 paired\navg ${PT(da)}\nlong ${PT(dl)}`, `1,000 道配对\n平均 ${PT(da)}\n长文档 ${PT(dl)}`) },
      bundle: load.length ? { dots: load.map(col), text: "\n\n" + L("loading", "加载中") } : { text: L(`A · B v${S.cand}\nready`, `A · B v${S.cand}\n已就绪`) },
      canary: { dots: full ? [] : onB.map(col), text: "\n\n" + (full ? L("passed", "已通过") : "B " + P0(v.share)) },
      gate: { text: gt },
      full: { dots: (full ? onB.concat(onA) : onA).map(col), text: "\n\n" + (full ? "B " + P0(v.share) : "A " + P0(1 - v.share)) }
    };
  },
  verdict(v, p) {
    const S = v.S, step = S.plan[S.step];
    if (S.phase === "back") {
      const s = S.rbStat, lo = S.reason === 1;
      return { head: L("Rolling back to A", "正在回滚到 A"), cls: "warn", hot: S.rbStep === S.plan.length - 1 ? "full" : "canary",
        text: lo ? L(`B passed ${P1(s.pb)} of long documents against A's ${P1(s.pa)}, clearly more than 2 points worse, so replicas are switching back and ${P0(v.share)} of traffic still reaches B.`, `B 长文档通过 ${P1(s.pb)}，A 是 ${P1(s.pa)}，明显超过 2 个点的允许范围，所以副本正在换回 A，还有 ${P0(v.share)} 的流量落到 B 上。`)
          : L(`B's overall pass rate came out clearly below A's, so replicas are switching back and ${P0(v.share)} of traffic still reaches B.`, `B 的整体通过率明显低于 A，所以副本正在换回 A，还有 ${P0(v.share)} 的流量落到 B 上。`) };
    }
    if (S.phase === "done") return { head: L("Rolled back to A", "已回滚到 A"), cls: "good",
      text: L(`B was stopped at the ${S.plan[S.rbStep]}% step and every replica runs A again, so move B's long-document pass rate to try a new candidate.`, `B 在 ${S.plan[S.rbStep]}% 这一步被拦下，所有副本都换回了 A。要试新的候选版，就改 B 的长文档通过率。`) };
    if (v.blind) return { head: L("Gate misses the long-document drop", "门槛没看到长文档的下滑"), cls: "bad", hot: "gate",
      text: L(`B passes ${P1(v.cl.pb)} of long documents against A's ${P1(v.cl.pa)}, but the gate only checks the average, which B raised.`, `B 长文档通过 ${P1(v.cl.pb)}，A 是 ${P1(v.cl.pa)}，可门槛只看平均分，而 B 把平均分拉高了。`) };
    if (S.phase === "full") return { head: L("B serves all traffic", "B 接管了全部流量"), cls: "good",
      text: L(`Every replica runs B, and the gate checks it again each time it has ${num(p.need)} more graded answers.`, `所有副本都在跑 B，门槛每攒够 ${num(p.need)} 个新的评分就再检查一次。`) };
    if (v.waiting) return { head: L("Waiting for long-document answers", "在等长文档的评分"), cls: "warn", hot: "gate",
      text: L(`B has ${num(v.all.nb)} graded answers but only ${v.lg.nb} of the ${num(p.need)} long ones the gate needs, which takes about ${fmtT(v.eta)} more at this rate.`, `B 已有 ${num(v.all.nb)} 个评分，长文档却只有 ${v.lg.nb} 个，门槛要 ${num(p.need)} 个，照这个速度还要约 ${fmtT(v.eta)}。`) };
    if (S.phase === "deploy") return { head: L("Rolling out B", "B 正在放量"), cls: "good", hot: "canary",
      text: L(`${v.c.loadB || v.c.load} replica${(v.c.loadB || v.c.load) === 1 ? " is" : "s are"} loading B for the ${step}% step, so the gate waits until they serve.`, `${v.c.loadB || v.c.load} 个副本正在为 ${step}% 这一步加载 B，门槛等它们接上流量再开始。`) };
    return { head: L("Rolling out B", "B 正在放量"), cls: "good", hot: "canary",
      text: L(`B gets ${step}% of traffic while the gate collects graded answers, and it judges once every group it checks has ${num(p.need)}.`, `B 分到 ${step}% 的流量，门槛在收集评分，每组都攒够 ${num(p.need)} 个就做判断。`) };
  },
  metrics(v, p) {
    const S = v.S, stopped = S.phase === "back" || S.phase === "done", a = v.all, l = v.lg;
    return [
      [L("B's share of traffic", "B 的流量占比"), P0(v.share), stopped ? L(`stopped at the ${S.plan[S.rbStep]}% step`, `停在 ${S.plan[S.rbStep]}% 这一步`) : L(`step ${S.step + 1} of ${S.plan.length} · ${v.c.b} of 20 replicas`, `第 ${S.step + 1}/${S.plan.length} 步 · 20 个副本中 ${v.c.b} 个`)],
      [L("All documents, B vs A", "全部文档 B 对 A"), `${P0(a.pb)} vs ${P0(a.pa)}`, a.nb ? L(`gap ${PT(a.lo)} to ${PT(a.hi)} · ${num(a.nb)} answers`, `差值 ${PT(a.lo)} 到 ${PT(a.hi)} · ${num(a.nb)} 个`) : L("no answers from B this step", "这一步还没有 B 的回答")],
      [L("Long documents, B vs A", "长文档 B 对 A"), `${P0(l.pb)} vs ${P0(l.pa)}`, p.floor ? L(`floor ${P0(l.pa - ALLOW)} · ${num(l.nb)} answers`, `底线 ${P0(l.pa - ALLOW)} · ${num(l.nb)} 个回答`) : L("not checked by the gate", "门槛不检查这一组")],
      [L("Long answers made worse", "被改差的长文档回答"), fmtN(v.S.worse), L("ones A would have passed, about", "本来 A 能答对的，约数")]];
  },
  formula(p, v) {
    const e = est(p);
    return L(`expected pass rate at ${p.longShare}% long: A ${P1(e.aAll)}, B ${P1(e.bAll)} → ${PT(e.bAll - e.aAll)} points
long documents: B ${p.bLong}% against a floor of 80% − 2 = 78%
${num(p.need)} long answers from B at ${p.canary}% = ${num(p.need)} ÷ (1,000/s × ${p.graded}% graded × ${p.canary}% × ${p.longShare}%) = ${fmtT(e.tLong)}
B's side of the interval ≈ ±1.96 × √(${e.bl.toFixed(2)} × ${(1 - e.bl).toFixed(2)} ÷ ${num(p.need)}) = ±${(100 * e.half).toFixed(1)} points`,
      `长文档占 ${p.longShare}% 时的预期通过率：A ${P1(e.aAll)}，B ${P1(e.bAll)} → ${PT(e.bAll - e.aAll)} 个点
长文档：B ${p.bLong}%，底线 80% − 2 = 78%
在 ${p.canary}% 攒够 ${num(p.need)} 个 B 的长文档回答 = ${num(p.need)} ÷ (1,000/秒 × 打分 ${p.graded}% × ${p.canary}% × ${p.longShare}%) = ${fmtT(e.tLong)}
B 这一侧的区间 ≈ ±1.96 × √(${e.bl.toFixed(2)} × ${(1 - e.bl).toFixed(2)} ÷ ${num(p.need)}) = ±${(100 * e.half).toFixed(1)} 个点`);
  },
  chart: {
    title: L("ANSWERS THAT FAIL OVER THE LAST MINUTE, %, AND B'S SHARE OF TRAFFIC", "最近一分钟不通过的回答占比（%）与 B 的流量占比"), every: 1, span: 300,
    series: [
      { key: "long", label: L("long-document answers that fail", "长文档回答的失败率"), color: "blue" },
      { key: "all", label: L("all answers that fail", "全部回答的失败率"), color: "green" },
      { key: "cap", label: L("most long-document failures the floor allows", "长文档底线允许的最高失败率"), color: "red", dash: true },
      { key: "share", label: L("B's share of traffic, %", "B 的流量占比（%）"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ long: isFinite(v.uLong) ? 100 * (1 - v.uLong) : undefined, all: isFinite(v.uAll) ? 100 * (1 - v.uAll) : undefined,
      cap: isFinite(v.lg.pa) ? 100 * (1 - v.lg.pa + ALLOW) : undefined, share: Math.round(100 * v.share) }),
    ticks: v => v.S.passes.map(t => [t, "green"]), tickColor: "green", tickLabel: L("the gate passed a step", "门槛放行一步")
  },
  zoom: {
    height: 232,
    caption: () => L("ZOOM INTO THE RELEASE GATE · B AGAINST A ON GRADED ANSWERS", "放大发布门槛 · 用评过分的回答比较 B 和 A"),
    note: (p, v) => L(`${num(p.need)} answers per group · 95% intervals`, `每组 ${num(p.need)} 个回答 · 95% 区间`),
    legend: [["blue", L("95% interval of B minus A, in points", "B 减 A 的 95% 区间（百分点）")], ["red", L("the rule's limit", "规则的界线"), "line"],
      ["blue", L("B's short-document answer", "B 的短文档回答")], ["orange", L("B's long-document answer, outlined if it failed", "B 的长文档回答，空心为不通过")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11, sans = `600 ${fs}px Inter,system-ui,sans-serif`, mono = `500 ${fs}px ui-monospace,Menlo,monospace`;
      const n = S.plan.length, ph = 24, pw = w / n, stopped = S.phase === "back" || S.phase === "done", at = stopped ? S.rbStep : S.step;
      /* the rollout's steps */
      S.plan.forEach((s, i) => {
        const x = i * pw + 2, bw = pw - 4, cur = i === at;
        let fill = C.fill, stroke = C.line2, ink = C.ink3, txt = s + "%", prog = 0;
        if (stopped && cur) { fill = C.redSoft; stroke = C.red; ink = C.red; txt += L(" · rolled back", " · 已回滚"); }
        else if (i < at) { fill = C.blueSoft; stroke = C.blue; ink = C.ink; txt += " ✓"; }
        else if (cur && S.phase === "deploy") { fill = C.amberSoft; stroke = C.amber; ink = C.ink; txt += L(" · loading", " · 加载中"); }
        else if (cur && S.phase === "full") { fill = C.greenSoft; stroke = C.green; ink = C.ink; txt += L(" · watching", " · 监控中"); }
        else if (cur) { fill = C.paper; stroke = C.blue; ink = C.ink; prog = v.prog; txt += L(" · collecting", " · 收集中"); }
        K.round(g, x, 2, bw, ph, 6); g.fillStyle = fill; g.fill();
        if (prog > 0.02) { K.round(g, x, 2, bw * prog, ph, 6); g.fillStyle = C.blueSoft; g.fill(); }
        K.round(g, x, 2, bw, ph, 6); g.strokeStyle = stroke; g.lineWidth = cur ? 2 : 1; g.stroke();
        g.fillStyle = ink; g.font = sans; g.textAlign = "center"; g.fillText(K.clip(g, txt, bw - 8), x + bw / 2, 2 + ph / 2 + 4);
      });
      /* one row per rule: the gap B − A with its 95% interval, against the rule's limit */
      const lx = small ? 78 : 132, ax0 = lx + 10, ax1 = w - 8, D0 = -0.4, D1 = 0.2, X = d => ax0 + (ax1 - ax0) * (clamp(d, D0, D1) - D0) / (D1 - D0);
      [[v.all, L("All documents", "全部文档"), L("mustn't drop", "不能下降"), true], [v.lg, L("Long documents", "长文档"), L("lose ≤ 2 points", "最多降 2 个点"), p.floor]].forEach(([s, name, rule, on], k) => {
        const y = 36 + k * 58, cy = y + 34;
        g.textAlign = "left"; g.font = sans; g.fillStyle = on ? C.ink : C.ink3; g.fillText(K.clip(g, name, lx), 0, y + 18);
        g.font = mono; g.fillStyle = C.ink3; g.fillText(K.clip(g, on ? rule : L("not checked", "不检查"), lx), 0, y + 33);
        g.fillText(K.clip(g, L(`${num(s.nb)} from B`, `B ${num(s.nb)} 个`), lx), 0, y + 48);
        g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(ax0, cy); g.lineTo(ax1, cy); g.stroke();
        for (let d = -4; d <= 2; d++) {
          const xx = X(d / 10); g.beginPath(); g.moveTo(xx, cy - 3); g.lineTo(xx, cy + 3); g.stroke();
          if (k === 1) { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText((d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d * 10), xx, cy + 17); }
        }
        const tx = X(s.th); g.strokeStyle = on ? C.red : C.line2; g.lineWidth = 2; g.beginPath(); g.moveTo(tx, cy - 13); g.lineTo(tx, cy + 9); g.stroke(); g.lineWidth = 1;
        g.font = mono; g.textAlign = "left";
        if (s.nb > 0 && isFinite(s.pa)) {
          const bad = s.hi < s.th, x0 = X(s.lo), x1 = X(s.hi);
          g.globalAlpha = on ? 1 : 0.4; g.fillStyle = bad ? C.red : C.blue; g.fillRect(x0, cy - 5, Math.max(2, x1 - x0), 10);
          g.fillStyle = C.ink; g.beginPath(); g.arc(X(s.d), cy, 4, 0, 7); g.fill(); g.globalAlpha = 1;
          g.fillStyle = bad && on ? C.red : C.ink2;
          g.fillText(K.clip(g, L(`B ${P1(s.pb)} · A ${P1(s.pa)} · gap ${PT(s.d)} points`, `B ${P1(s.pb)} · A ${P1(s.pa)} · 差 ${PT(s.d)} 个点`), ax1 - ax0), ax0, cy - 16);
        } else { g.fillStyle = C.ink3; g.fillText(K.clip(g, L("no graded answers from B in this step yet", "这一步还没有 B 的评分"), ax1 - ax0), ax0, cy - 16); }
      });
      if (!small) { g.fillStyle = C.ink3; g.font = mono; g.textAlign = "right"; g.fillText(L("B − A, points", "B − A，百分点"), ax1, 36 + 58 + 34 + 30); }
      /* B's latest graded answers: blue short, orange long, outlined when it failed */
      const ys = 172, cell = small ? 7 : 8, cols = Math.floor(w / cell), rows = Math.max(1, Math.floor((h - ys - 4) / cell)), list = S.ring.slice(-cols * rows);
      g.fillStyle = C.ink3; g.font = sans; g.textAlign = "left";
      g.fillText(K.clip(g, L("B’s latest graded answers · filled passed, outlined failed", "B 最近的评分 · 实心为通过，空心为不通过"), small ? w : w / 2), 0, ys - 6);
      list.forEach(([, gi, ok, cur], i) => {
        const x = (i % cols) * cell, y = ys + Math.floor(i / cols) * cell, c = gi ? C.orange : C.blue;
        g.globalAlpha = cur ? 1 : 0.35;
        if (ok) { g.fillStyle = c; g.fillRect(x, y, cell - 2, cell - 2); } else { g.strokeStyle = c; g.lineWidth = 1.3; g.strokeRect(x + 0.7, y + 0.7, cell - 3.4, cell - 3.4); }
      });
      g.globalAlpha = 1;
    }
  },
  how: [
    [L("Traffic spreads over 20 replicas", "流量分到 20 个副本"), L("A thousand requests a second spread evenly over the replicas that are up. The canary moves some replicas from A to B, so B's share of traffic is the share of replicas running it. A replica that switches release serves nothing for about 30 s while it loads, and at most five switch at once.",
      "每秒一千个请求平均分给在线的副本。灰度把一部分副本从 A 换成 B，所以 B 分到的流量，就是跑 B 的副本所占的比例。换版本的副本要停下来加载约 30 秒，一次最多换五个。")],
    [L("A grader scores a sample", "评分器抽查回答"), L("A share of all answers, from either release, is graded pass or fail. Each request is about a long document with the probability you set, and it passes with its release's rate for that group, so the counts carry real sampling noise.",
      "两个版本的回答都按比例抽一部分，评为通过或不通过。每个请求是长文档的概率就是你设的占比，能否通过取决于它所在版本在这一组的通过率，所以计数里带着真实的抽样噪声。")],
    [L("The gate waits for enough answers", "门槛先攒够回答"), L("At each step the gate collects B's graded answers until every group it checks has the number you set. Then it compares them with all of A's graded answers, overall at B's own mix of short and long, and works out a 95% interval for the gap.",
      "每一步，门槛都要等它检查的每一组都攒够你设的 B 的评分数。然后拿它们和 A 的全部评分比，整体那一项按 B 自己的长短文档比例来比，算出差值的 95% 区间。")],
    [L("Then it promotes or rolls back", "然后放量或回滚"), L("If an interval lies wholly below its rule, because B clearly dropped overall or lost more than 2 points on long documents, the gate rolls B back. Otherwise B moves on to 25%, 50% and then all traffic, where the gate keeps checking each time it has that many answers again. Rolling back reloads B's replicas with A, five at a time.",
      "如果某个区间整个落在规则的界线以下，也就是 B 整体明显变差，或者长文档掉了 2 个点以上，门槛就回滚 B。否则 B 继续放到 25%、50%，最后是全部流量，之后门槛每攒够同样多的回答就再查一次。回滚时把跑 B 的副本每次五个地重新加载成 A。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the share of long-document answers that fail over the last minute, and the green line is the same for all answers. The dashed red line is the most long-document failures the floor allows, A's rate plus 2 points. The orange line on the right axis is B's share of traffic, and each small green mark on the time axis is a step the gate passed. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是最近一分钟长文档回答的失败率，绿线是全部回答的失败率。红色虚线是长文档底线允许的最高失败率，也就是 A 的失败率再加 2 个点。橙线对应右轴，是 B 的流量占比，时间轴上每个绿色小标记是门槛放行的一步。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is a simulated case with made-up numbers, not a measurement of any real model. As in the episode, A passes 90% of short documents and 80% of long ones and B passes 94% of short ones. A thousand requests a second are spread evenly over 20 replicas, a replica takes 30 s ± 15% to load a release, and at most five switch at a time, as in a rolling update. The grader is assumed to grade every sampled answer correctly, while real graders, model judges or people, make mistakes of their own. The gate uses the normal approximation for a 95% interval of the difference between two pass rates. It compares B's answers from the current step with all of A's graded answers so far, weighting A's short and long rates by B's mix, and fails a rule only when the whole interval is below it, which is how many canary analysis tools treat a metric. Checking again and again at full traffic raises the chance of a false alarm a little, which real tools handle with sequential tests. The evaluation stage shows one offline test per candidate, the same 900 short and 100 long questions for A and B, drawn with the same noise.",
    "这是一个用编造数字模拟的案例，不是对任何真实模型的测量。和讲解里一样，A 短文档通过 90%，长文档 80%，B 短文档通过 94%。每秒一千个请求平均分给 20 个副本，副本加载一个版本要 30 秒 ± 15%，一次最多换五个，和滚动更新一样。假设评分器给每个抽到的回答打分都准确，而真实的评分器，不论是模型评审还是人工，自己也会出错。门槛用正态近似算两个通过率之差的 95% 区间。它拿 B 在当前这一步的回答和 A 到目前为止的全部评分比，A 的长短文档通过率按 B 的比例加权；只有整个区间都落在界线以下，这条规则才算不通过，很多灰度分析工具也是这样判断一个指标的。全量之后一遍遍反复检查，会让误报的机会略有增加，真实工具会用序贯检验来处理。离线评测那一格显示每个候选版的一次离线测试，A 和 B 答同样的 900 道短文档题和 100 道长文档题，带着同样的抽样噪声。")
};

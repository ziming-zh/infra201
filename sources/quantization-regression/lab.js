/* Recovering accuracy after quantization: one GPU serving a W8A8 model while a share of its answers is replayed on the
   BF16 reference, live. Built by scripts/lab.py into episodes/quantization-regression/interactive.html; checked headless by
   scripts/lab_check.py. The answers are a simulated case: every request's yes-or-no answer hinges on one activation of one
   layer, as in the episode, and the value distributions are made up. Serving costs use Llama 3.1 8B's shapes (config.json on
   Hugging Face) and the H100 SXM datasheet (memory, bandwidth, dense BF16 and INT8 tensor throughput). */
const M8 = { layers: 32, hidden: 4096, inter: 14336, q: 32, kv: 8, hd: 128, vocab: 128256, params: 8.03e9 };
const EMB = M8.vocab * M8.hidden, LIN = M8.params - 2 * EMB, SHARE = 2 * M8.layers * M8.hidden * M8.inter / LIN;   // the gate and up projections' share of the linear weights
const H100 = { mem: 80 * GB, bw: 3.35e12, bf16: 989e12, int8: 1979e12 };
const UTIL = 0.9, ACT = 1.5 * GB, BLOCK = 16, MAXSEQ = 256, QCAP = 3000, LOAD = 2 * GB, BUDGET = 8192, BWEFF = 0.8, MFU = 0.5, OVER = 3e-4;
const GROUPX = 1.1, KT = 2 * M8.layers * M8.kv * M8.hd;   // GROUPX: two partial multiplies make the layer 10% slower; KT: FP8 KV bytes per token
const SHORT = 500, LONG = 6000, OUT = 200, BSHARE = 0.5, LEVELS = 255, TARGET = 0.01, WIN = 120, MINC = 100;
/* the simulated case: group A, ordinary channels, stays under 3.15; group B grows to a few hundred on long prompts */
const A = { lo: 0.4, hi: 2.6, d: 1, max: 3.15 }, B = { lo: 80, hi: 320, d: 50, max: 380 };
const CAL = { short: { A: 3.15, B: 3 }, long: { A: 3.15, B: 380 } };   // the largest value calibration saw in each group
const NOISE_W = 0.002, NOISE_KV = 0.003;   // relative error from INT8 weights, and from the FP8 KV cache on long prompts
const ranges = p => p.scales === "bf16" ? null : p.scales === "shared" ? (m => ({ A: m, B: m }))(Math.max(CAL[p.calib].A, CAL[p.calib].B)) : { A: CAL[p.calib].A, B: CAL[p.calib].B };
const quant = (y, m) => { const s = m / LEVELS; return Math.round(clamp(y, 0, m) / s) * s; };
const pc = r => !isFinite(r) ? "—" : r === 0 ? "0%" : r < 0.1 ? (r * 100).toFixed(1) + "%" : Math.round(r * 100) + "%";
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const stepOf = m => m / LEVELS, rv = v => v < 100 ? String(v) : num(v), fstep = s => s === 0 ? "0" : s >= 1 ? s.toFixed(1) : s >= 0.1 ? s.toFixed(2) : s.toFixed(4).replace(/0+$/, "");
const SCALE = { shared: L("one shared range", "统一范围"), group: L("one range per group", "每组各一个范围"), bf16: L("BF16, no rounding", "BF16，不舍入") };

/* one request's deciding activation, drawn from its own rng so the case doesn't depend on timing */
function draw(R, long) {
  const lap = s => { const u = R() - 0.5; return -s * Math.sign(u) * Math.log(1 - 2 * Math.abs(u) + 1e-12); };
  const gau = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const g = long && R() < BSHARE ? "B" : "A", c = g === "A" ? A : B, t = c.lo + (c.hi - c.lo) * R(), x = clamp(Math.abs(t + lap(c.d)), 0, c.max);
  return { g, t, x, ew: x * NOISE_W * gau(), ek: long ? x * NOISE_KV * gau() : 0 };
}
/* the quantized answer against the reference's, and, when they differ, which single restore brings the reference back */
function judge(r, rg) {
  const q = y => rg ? quant(y, rg[r.g]) : y, v = r.x + r.ew + r.ek, ref = r.x > r.t, qv = q(v);
  if ((qv > r.t) === ref) return { flip: false, q: qv };
  return { flip: true, q: qv, fw: (q(r.x + r.ek) > r.t) === ref, fk: (q(r.x + r.ew) > r.t) === ref, fa: (v > r.t) === ref };
}
/* expected share of answers that flip, per group and prompt kind, for the formula and the answers (sampled once per setting) */
const RATES = {};
function rates(p) {
  const key = p.calib + p.scales; if (RATES[key]) return RATES[key];
  const R = makeRng(4242), rg = ranges(p), n = 6000, f = (long, g) => { let k = 0, m = 0; while (m < n) { const r = draw(R, long); if (r.g !== g) continue; m++; if (judge(r, rg).flip) k++; } return k / n; };
  return (RATES[key] = { As: f(false, "A"), Al: f(true, "A"), Bl: f(true, "B") });
}
const expect = p => { const e = rates(p), L0 = p.long / 100; return (1 - L0) * e.As + L0 * ((1 - BSHARE) * e.Al + BSHARE * e.Bl); };

/* serving cost: W8A8 everywhere except this layer, whose multiply runs per the activation setting */
function setup(p) {
  const wb = p.scales === "bf16" ? LIN * (1 - SHARE) + LIN * SHARE * 2 : LIN, W = wb + 2 * EMB * 2, use = H100.mem * UTIL, pool = use - W - ACT;
  return { wb, W, use, pool, blocks: Math.floor(pool / (KT * BLOCK)) };
}
function cost(d, sc, rows, heads, kvB, attn) {
  const bw = H100.bw * BWEFF, tc = H100.bf16 * MFU, t8 = H100.int8 * MFU;
  const lin = sc === "bf16" ? 2 * LIN * rows * ((1 - SHARE) / t8 + SHARE / tc) : 2 * LIN * rows * ((1 - SHARE) + SHARE * (sc === "group" ? GROUPX : 1)) / t8;
  return Math.max((d.wb + EMB * 2 + kvB) / bw, lin + (2 * EMB * heads + attn) / tc) + OVER;
}

function makeSim(p0) {
  const R = makeRng(p0.seed), Q = makeRng(p0.seed * 7 + 1), need = t => Math.ceil(t / BLOCK);
  const S = { t: 0, goal: 0, p: p0, next: 0, queue: [], run: [], recent: [], seen: [], checks: [], flips: [], firsts: [], toks: [], qhist: [], rej: 0, id: 0, readyAt: 0, free: 0, nchk: 0 };
  function deploy(reload) {
    S.d = setup(S.p); S.rg = ranges(S.p);
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; r.redo = r.P + r.gen; r.nb = 0; r.stage = 1; S.queue.unshift(r); }
    S.run = []; S.free = S.d.blocks; S.checks = []; S.seen = [];   // answers from the old setting no longer count
    if (reload) S.readyAt = S.t + S.d.W / LOAD;
  }
  const vary = x => Math.max(1, Math.round(x * (0.5 + R())));
  const alloc = (r, n) => { S.free -= n - r.nb; r.nb = n; };
  const release = r => { S.free += r.nb; r.nb = 0; };
  function arrive() {
    const long = R() < S.p.long / 100, r = Object.assign({ id: S.id++, arr: S.next, long, P: vary(long ? LONG : SHORT), O: vary(OUT), gen: 0, nb: 0, first: null, stage: 1 }, draw(Q, long));
    r.redo = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  function finish(r) {
    const j = judge(r, S.rg);
    r.flip = j.flip; r.chk = R() < S.p.check / 100;
    S.seen.push({ id: r.id, g: r.g, x: r.x, q: j.q, t: r.t, flip: j.flip, long: r.long }); if (S.seen.length > 160) S.seen.shift();
    if (r.chk) {   // replayed on the reference; a changed answer is replayed again with one kind of number restored
      S.checks.push({ t: S.t, long: r.long, flip: j.flip, fw: !!j.fw, fk: !!j.fk, fa: !!j.fa }); S.nchk++;
      if (j.flip) { S.flips.push(S.t); if (S.flips.length > 300) S.flips.shift(); }
      S.recent.push(r); if (S.recent.length > 7) S.recent.shift();
    }
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt) { S.t = Math.min(target, S.next, S.readyAt); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    for (let i = 0; i < S.run.length; i++) {
      const r = S.run[i], n = need(r.P + r.gen + 1);
      while (n - r.nb > S.free) { const v = S.run.pop(); release(v); v.redo = v.P + v.gen; v.stage = 1; S.queue.unshift(v); if (v === r) break; }
      if (S.run[i] === r) alloc(r, n);
    }
    const adm = [], spare = Math.ceil(S.d.blocks * 0.01); let budget = BUDGET;
    while (S.queue.length && S.run.length + adm.length < MAXSEQ) {
      const r = S.queue[0], n = need(r.redo + 1);
      if (S.free - n < spare || (adm.length && budget < r.redo)) break;
      S.queue.shift(); alloc(r, n); budget -= r.redo; adm.push(r); r.stage = 2;
    }
    if (!S.run.length && !adm.length) { S.t = Math.min(target, S.next); return; }
    const sc = S.p.scales, At = 4 * M8.layers * M8.q * M8.hd;
    let dt = 0;
    if (S.run.length) { let ctx = 0; for (const r of S.run) ctx += r.P + r.gen; dt += cost(S.d, sc, S.run.length, S.run.length, ctx * KT, At * ctx); }
    if (adm.length) { let m = 0, att = 0; for (const r of adm) { m += r.redo; att += r.redo * r.redo / 2; } dt += cost(S.d, sc, m, adm.length, m * KT, At * att); }
    S.t += dt;
    let n = 0;
    for (const r of S.run) { r.gen++; n++; }
    for (const r of adm) { r.gen = Math.max(r.gen, 1); if (r.first === null) { r.first = S.t; S.firsts.push([S.t, S.t - r.arr]); } n++; S.run.push(r); }
    S.toks.push([S.t, n]);
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; if (r.gen >= r.O) { S.run.splice(i, 1); release(r); finish(r); } }
  }
  deploy(false);
  S.next = expo(R, S.p.rate);
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - 60) S.qhist.shift();
      while (S.toks.length && S.toks[0][0] < S.t - 5) S.toks.shift();
      while (S.firsts.length && S.firsts[0][0] < S.t - 30) S.firsts.shift();
      while (S.checks.length && S.checks[0].t < S.t - WIN) S.checks.shift();
    },
    set(p, id) {
      S.p = p;
      if (id === "calib" || id === "scales") deploy(true);   // new scales mean a new build of the model: redeploy
    },
    view() {
      /* the checked answers of the last 2 minutes: how many differ, on which prompts, and what brings them back */
      let n = 0, f = 0, ns = 0, fs = 0, nl = 0, fl = 0, fw = 0, fk = 0, fa = 0;
      for (const c of S.checks) { n++; if (c.long) nl++; else ns++; if (c.flip) { f++; if (c.long) fl++; else fs++; if (c.fw) fw++; if (c.fk) fk++; if (c.fa) fa++; } }
      const r = n ? f / n : NaN, lb = n ? (f - 1.64 * Math.sqrt(f)) / n : 0;   // a one-sided bound: more than chance would give
      const span = S.toks.length > 1 ? S.t - S.toks[0][0] : 0; let tk = 0; for (const x of S.toks) tk += x[1];
      const tput = span > 0 ? tk / span : 0, demand = S.p.rate * OUT, q = S.queue.length;
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && S.t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * demand));
      const shrinking = !growing && q > 3 && (known ? q < qh[0][1] - 2 : tput > demand);
      return { S, d: S.d, n, f, r, lb, ns, fs, nl, fl, rs: ns ? fs / ns : NaN, rl: nl ? fl / nl : NaN, fw, fk, fa, bad: n >= 30 && lb > TARGET,
        frac: S.d.blocks ? (S.d.blocks - S.free) / S.d.blocks : 0, tput, ttft: pct(S.firsts.map(x => x[1]), .5), growing, shrinking, down: S.t < S.readyAt };
    }
  };
}
const verdictOf = v => v.fa >= Math.max(v.fw, v.fk) ? "act" : v.fw >= v.fk ? "w" : "kv";

const LAB = {
  makeSim,
  lede: L("When a quantized model starts giving different answers, how do you find where the error starts and fix it? One GPU serves an 8B model with 8-bit weights and activations, and a share of its answers is replayed on the BF16 reference model and compared. In this simulated case every answer hinges on one activation, so the close-up shows each request's value being rounded and sometimes clipped. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "量化后的模型开始给出不一样的答案，怎么找到误差从哪里开始、怎么修？一张 GPU 服务一个权重和激活都是 8 bit 的 8B 模型，按你选的比例把回答拿到 BF16 参考模型上重放、比对。这是一个模拟案例：每个回答只取决于一个激活值，放大图实时画出每条请求的这个值怎样被舍入，有时还被截断。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how the activations are calibrated and scaled on the left and watch the share of answers that differ.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改激活怎么校准、怎么设 scale，看答案不一样的比例怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE INFERENCE SERVER, CHECKED AGAINST THE REFERENCE", "整个任务 · 一台推理服务器，回答拿参考模型比对"),
  enter: "ctx",
  speed: 16,
  settle: 10,
  controls: [
    { id: "calib", type: "seg", label: L("Calibration prompts", "校准用的提示"), short: L("the calibration prompts", "校准提示"), value: "short", options: [["short", L("Short only", "只用短的")], ["long", L("Short and long", "长短都有")]],
      hint: p => { const c = CAL[p.calib]; return L(`The largest value calibration sees is ${c.A} in group A and ${rv(c.B)} in group B.`, `校准看到的最大值：A 组 ${c.A}，B 组 ${rv(c.B)}。`); } },
    { id: "scales", type: "seg", label: L("Activation scales", "激活的 scale"), short: L("the activation scales", "激活的 scale"), value: "shared", options: [["shared", L("Shared", "统一")], ["group", L("Per group", "分组")], ["bf16", "BF16"]],
      hint: p => { const rg = ranges(p); return (rg ? (p.scales === "shared" ? L(`8 bits, 256 levels, one range up to ${rv(rg.A)} for both groups, so each steps by ${fstep(stepOf(rg.A))}. `, `8 bit，256 档，两组共用一个范围，上限 ${rv(rg.A)}，间距都是 ${fstep(stepOf(rg.A))}。`)
        : L(`8 bits, 256 levels. Group A steps by ${fstep(stepOf(rg.A))} up to ${rv(rg.A)}, group B by ${fstep(stepOf(rg.B))} up to ${rv(rg.B)}. `, `8 bit，256 档。A 组间距 ${fstep(stepOf(rg.A))}，上限 ${rv(rg.A)}；B 组间距 ${fstep(stepOf(rg.B))}，上限 ${rv(rg.B)}。`))
        : L("This layer keeps its activations and weights in BF16 and multiplies at the BF16 rate. ", "这一层的激活和权重都留在 BF16，按 BF16 的速度做乘法。"))
        + L("Changing the calibration or the scales redeploys the server.", "改校准或 scale，服务都会重新部署。"); } },
    { id: "long", type: "range", label: L("Long prompts in traffic", "流量里的长提示"), short: L("the share of long prompts", "长提示的比例"), value: 30, steps: [0, 5, 10, 20, 30, 40, 50, 60], fmt: v => v + "%",
      hint: () => L(`Short prompts are about ${num(SHORT)} tokens and long ones about ${num(LONG)}, each varying by up to half either way.`, `短提示约 ${num(SHORT)} 个 token，长提示约 ${num(LONG)} 个，各自上下浮动一半以内。`) },
    { id: "check", type: "range", label: L("Answers checked", "抽查的回答"), short: L("the share of answers checked", "抽查比例"), value: 20, steps: [1, 2, 5, 10, 20, 50, 100], fmt: v => v + "%",
      hint: () => L("Checked answers are replayed on the BF16 reference model, on its own GPU.", "抽到的回答拿到另一张 GPU 上的 BF16 参考模型重放。") },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 12, steps: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 25], fmt: v => v + L(" req/s", " 条/秒"),
      hint: () => L(`Each request writes about ${OUT} tokens.`, `每条请求约输出 ${OUT} 个 token。`) }],
  questions: [
    { k: L("HOW IT SHOWS UP", "问题怎么冒出来"), q: L("Why do answers change once long prompts arrive?", "为什么长提示一多，答案就变了？"),
      set: { calib: "short", scales: "shared", long: 0, check: 20, rate: 12 }, speed: 16,
      try: L("With short prompts only, the quantized model agrees with the reference. Raise the long prompts in traffic to 30%, then watch the blue line, the red marks under it and group B in the close-up. Last, lower the answers checked to 1% and see whether you could still tell.",
        "只有短提示时，量化模型和参考模型答得一样。把流量里的长提示调到 30%，看蓝线、它下面的红色标记，还有放大图里的 B 组。最后把抽查比例降到 1%，看还能不能看出问题。"),
      ans: p => { const q = Object.assign({}, p, { long: 30 }), e = rates(q), x = expect(q), x0 = expect(Object.assign({}, p, { long: 0 })), rg = ranges(q) || { A: 0, B: 0 }, few = Math.round(p.rate * 0.01 * WIN);
        return L(`Calibration ran short prompts only, so the top of the range is ${rg.B}, the largest value it saw. On a long prompt, half the answers hinge on group B, whose channels reach a few hundred there, so their values are clipped to ${rg.B} and ${pc(e.Bl)} of those answers flip. With 30% long prompts that's about ${pc(x)} of all answers, against ${pc(x0)} before. Replayed with one kind of number restored, almost every changed answer comes back only when the activations are BF16, so the error starts in the activations. A 1% sample checks only about ${few} answers in two minutes, which can't tell ${pc(x)} from chance. So check enough answers, and split them by prompt length, because a regression on part of the traffic hides in the average.`,
          `校准只用了短提示，所以范围的上限就是它见过的最大值 ${rg.B}。长提示里有一半的回答取决于 B 组，而这些通道在长提示上能到几百，于是被截到 ${rg.B}，其中 ${pc(e.Bl)} 的回答反了过来。长提示占 30% 时，大约 ${pc(x)} 的回答会变，之前只有 ${pc(x0)}。把变了的回答一次只恢复一种数重放，几乎都只有在激活恢复成 BF16 时才答回来，所以误差从激活开始。抽查 1% 的话，两分钟只查约 ${few} 条，分不清 ${pc(x)} 和偶然。所以要查够数量，还要按提示长度分开看，因为只出在一部分流量上的问题，会被平均值盖住。`); },
      checks: [{ run: 150, expect: v => v.n >= MINC && v.r <= TARGET && !v.bad, says: "short prompts only: under 1% of checked answers differ",
        then: { set: { long: 30 }, run: 240, expect: v => v.bad && v.rl > 3 * v.rs && v.fa >= 0.9 * v.f && v.fw + v.fk <= 0.2 * v.f, says: "30% long prompts: long prompts differ, and restoring the activations brings them back",
          then: { set: { check: 1 }, run: 240, expect: v => v.n < MINC && !v.bad, says: "a 1% sample: too few checked answers to tell" } } }] },
    { k: L("THE OBVIOUS FIX", "最直接的修法"), q: L("Does calibrating on long prompts bring the answers back?", "校准时加上长提示，答案能回来吗？"),
      set: { calib: "short", scales: "shared", long: 30, check: 20, rate: 12 }, speed: 16,
      try: L("Long prompts get different answers here. Switch the calibration prompts to short and long, and watch which answers go wrong now, in the numbers and in group A of the close-up. Then switch the activation scales to one per group.",
        "这里长提示的答案变了。把校准提示换成长短都有，看现在是哪些回答出错，看数字，也看放大图里的 A 组。再把激活的 scale 换成分组。"),
      ans: p => { const w = Object.assign({}, p, { calib: "long", scales: "shared" }), g = Object.assign({}, p, { calib: "long", scales: "group" }), sw = stepOf(ranges(w).A);
        return L(`Calibrating on long prompts raises the top of the shared range to ${num(CAL.long.B)}, so nothing is clipped. But the same 256 levels now sit ${fstep(sw)} apart, and group A's values, all below about 3, can only round to 0, ${fstep(sw)} or ${fstep(2 * sw)}. Any answer whose threshold falls between a value and its rounded level flips, about ${pc(expect(w))} of all answers, on short and long prompts alike. Separate scales give group A its own range of ${CAL.long.A}, with levels ${fstep(stepOf(CAL.long.A))} apart, and group B its range of ${num(CAL.long.B)}, so both keep their answers and about ${pc(expect(g))} differ. Fix the range where the error starts, then check short and long prompts again, because one fix can break other answers.`,
          `校准加上长提示，统一范围的上限升到 ${num(CAL.long.B)}，不会再截断。可同样 256 档，间距变成了 ${fstep(sw)}，A 组的值都在 3 左右以下，只能舍入到 0、${fstep(sw)} 或 ${fstep(2 * sw)}。只要门槛落在一个值和它舍入后的档位之间，答案就会反过来，长短提示都一样，约占全部回答的 ${pc(expect(w))}。分组设 scale 时，A 组用自己的范围 ${CAL.long.A}，间距 ${fstep(stepOf(CAL.long.A))}，B 组用 ${num(CAL.long.B)}，两组的答案都保住了，只有约 ${pc(expect(g))} 不同。在误差开始的地方修范围，再把长短提示都重新查一遍，因为一个修法可能弄坏别的答案。`); },
      checks: [{ run: 150, expect: v => v.bad && v.rl > 3 * v.rs, says: "short-prompt calibration: long prompts differ",
        then: { set: { calib: "long" }, run: 200, expect: v => v.bad && v.rs > 0.04 && v.rs > 3 * TARGET && v.fa >= 0.9 * v.f, says: "calibrating on long prompts too: now short prompts differ as well, and it's still the activations",
          then: { set: { scales: "group" }, run: 200, expect: v => !v.bad && v.n >= MINC && v.r <= TARGET, says: "one range per group: under 1% differ" } } }] },
    { k: L("WHAT THE FIX COSTS", "修法的代价"), q: L("Why not keep this layer's activations in BF16?", "这一层的激活干脆留在 BF16，不行吗？"),
      set: { calib: "short", scales: "shared", long: 30, check: 20, rate: 16 }, speed: 16,
      try: L("This server is busy, and long prompts get different answers. Switch the activation scales to BF16 and watch both the blue line and the queue. Then switch the calibration prompts to short and long, and the scales to one per group.",
        "这台服务很忙，长提示的答案变了。把激活的 scale 换成 BF16，同时看蓝线和队列。再把校准提示换成长短都有，scale 换成分组。"),
      ans: p => { const d8 = setup(Object.assign({}, p, { scales: "shared" })), db = setup(Object.assign({}, p, { scales: "bf16" })), g = Object.assign({}, p, { calib: "long", scales: "group" });
        return L(`BF16 activations skip the rounding, so the answers match the reference. But this layer then multiplies at the BF16 rate, half the INT8 rate, and keeps its weights in BF16 too. It holds ${Math.round(SHARE * 100)}% of the linear weights, so every step reads ${((db.wb - d8.wb) / GB).toFixed(1)} GB more and does that share of its math at half speed. At ${p.rate} requests a second, ${p.long}% of them long prompts to prefill, that's more than this GPU has, and the queue grows. Separate scales calibrated on long prompts keep the multiply in INT8, at an assumed ${Math.round((GROUPX - 1) * 100)}% extra for that one layer, so the server keeps up and only about ${pc(expect(g))} of answers differ. So check quality and cost together, under the load you actually serve, before you pick a fix.`,
          `激活留在 BF16 就不用舍入，答案和参考模型一致。可这一层的乘法也只能按 BF16 的速度做，只有 INT8 的一半，权重也得留 BF16。它占线性层权重的 ${Math.round(SHARE * 100)}%，所以每一步多读 ${((db.wb - d8.wb) / GB).toFixed(1)} GB，这一部分计算也慢了一倍。每秒 ${p.rate} 条请求、其中 ${p.long}% 是要 prefill 的长提示时，这就超出了这张卡的能力，队列开始涨。按长短提示校准、分组设 scale，乘法仍用 INT8，假设这一层多花 ${Math.round((GROUPX - 1) * 100)}%，服务跟得上，只有约 ${pc(expect(g))} 的回答不同。所以在实际负载下同时看质量和开销，再决定用哪种修法。`); },
      checks: [{ run: 150, expect: v => v.bad && v.rl > 3 * v.rs && !v.growing, says: "busy, keeping up, and long prompts differ",
        then: { set: { scales: "bf16" }, run: 240, expect: v => !v.bad && v.n >= MINC && v.r <= TARGET && v.growing, says: "BF16 activations: answers match, but the queue grows",
          then: { set: { calib: "long", scales: "group" }, run: 400, expect: v => !v.bad && v.n >= MINC && v.r <= TARGET && !v.growing && v.S.queue.length < 10, says: "one range per group, calibrated on long prompts: answers match and the queue drains" } } }] }],

  probe: (v, p) => ({ checked: v.n, differ: pc(v.r), short: pc(v.rs), long: pc(v.rl), restore: `w${v.fw}/kv${v.fk}/act${v.fa} of ${v.f}`, bad: v.bad, queue: v.S.queue.length, growing: v.growing, ttft: +(v.ttft || 0).toFixed(2) }),
  flow(v, p) {
    const S = v.S, col = r => [r.id, r.long ? 1 : 0];
    return {
      ctx: { text: v.down ? L("loading\nweights", "加载\n权重") : `${p.rate}${L(" req/s", " 条/秒")}\n${p.long}%${L(" long", " 长提示")}` },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).slice(0, 4).map(col), text: "\n\nTTFT " + (isFinite(v.ttft) ? fmtT(v.ttft) : "—") },
      kv: { gauge: v.frac, gaugeLabel: "FP8 KV" },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.recent.map(r => [r.id, r.flip ? 3 : 2]), text: "\n\n" + (v.n ? pc(v.r) + L(" differ", " 不同") : L("no checks", "未抽查")) }
    };
  },
  verdict(v, p) {
    const S = v.S, rg = S.rg;
    if (v.down) return { head: L("Redeploying with new scales", "换上新 scale 重新部署"), cls: "warn", hot: "decode",
      text: L(`The server restarts and loads ${(v.d.W / GB).toFixed(1)} GB of weights, so nothing runs, and the answer check starts over.`, `服务重启，加载 ${(v.d.W / GB).toFixed(1)} GB 权重，什么都不跑，答案比对也从头开始。`) };
    if (v.bad) {
      const where = verdictOf(v), what = { act: L("activations", "激活"), w: L("weights", "权重"), kv: L("KV cache", "KV cache") }[where], k = { act: v.fa, w: v.fw, kv: v.fk }[where];
      const long = v.rl > 3 * (v.rs || 0);
      return { head: long ? L("Long prompts get different answers", "长提示的答案变了") : L("Answers differ on all prompts", "长短提示的答案都变了"), cls: "bad", hot: "decode",
        text: L(`${pc(v.r)} of ${v.n} checked answers differ from the reference, ${long ? "nearly all on long prompts" : `${pc(v.rs)} of short and ${pc(v.rl)} of long ones`}. Replayed with BF16 ${what}, ${k} of ${v.f} come back, so the error starts in the ${what}.`,
          `抽查的 ${v.n} 条回答里有 ${pc(v.r)} 和参考模型不同，${long ? "几乎都是长提示" : `短提示 ${pc(v.rs)}，长提示 ${pc(v.rl)}`}。把${what}恢复成 BF16 重放，${v.f} 条里有 ${k} 条答回来，所以误差从${what}开始。`) };
    }
    const ok = v.n >= MINC && v.r <= TARGET;
    if (v.growing) return ok ? { head: L("Right answers, but falling behind", "答案对了，但跟不上"), cls: "bad", hot: "decode",
        text: L(p.scales === "bf16" ? "This layer multiplies in BF16 now, so each step takes longer and requests arrive faster than they finish." : "Each step takes too long for this load, so requests arrive faster than they finish.", p.scales === "bf16" ? "这一层现在按 BF16 做乘法，每一步更慢，请求来得比做完得快。" : "这个负载下每一步太慢，请求来得比做完得快。") }
      : { head: L("The GPU can't keep up", "GPU 算不过来"), cls: "bad", hot: "decode", text: L("Each step takes too long for this load, so requests arrive faster than they finish.", "这个负载下每一步太慢，请求来得比做完得快。") };
    if (S.readyAt > 0 && S.t - S.readyAt < 30 && S.queue.length > 3) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), cls: "warn", hot: "prefill",
      text: L("The requests that waited through the redeploy all need prefill again, so for a while the GPU spends most steps on prompts.", "重新部署期间积下的请求都要重新 prefill，所以有一阵子 GPU 大部分时间花在读提示上。") };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched", text: L("The GPU is working through the requests that piled up.", "GPU 正在处理之前积下的请求。") };
    if (v.n < MINC) return { head: L("Too few answers checked", "抽查的回答太少"), cls: "warn", hot: "out",
      text: L(`Only ${v.n} answers were checked in the last 2 minutes, too few to tell a change of a few percent from chance.`, `最近 2 分钟只抽查了 ${v.n} 条回答，几个百分点的变化和偶然分不开。`) };
    if (v.r > TARGET) return { head: L("A few answers differ", "有少数回答不同"), cls: "warn", hot: "out",
      text: L(`${pc(v.r)} of ${v.n} checked answers differ, a little over the 1% allowed, but not clearly more than chance.`, `抽查的 ${v.n} 条里有 ${pc(v.r)} 不同，略高于允许的 1%，但还说不上超出偶然。`) };
    return { head: L("Answers match the reference", "答案和参考模型一致"), cls: "good",
      text: L(`${pc(v.r)} of ${v.n} checked answers differ, within the 1% allowed${rg ? ", which is what 8-bit rounding costs here" : ""}.`, `抽查的 ${v.n} 条里有 ${pc(v.r)} 不同，在允许的 1% 以内${rg ? "，这是 8 bit 舍入在这里的代价" : ""}。`) };
  },
  metrics(v, p) {
    const S = v.S, nf = v.f;
    return [
      [L("Answers that differ", "答案不同的"), pc(v.r), L(`${v.f} of ${v.n} checked in the last 2 min`, `最近 2 分钟抽查 ${v.n} 条，${v.f} 条不同`)],
      [L("Short · long prompts", "短提示 · 长提示"), `${pc(v.rs)} · ${pc(v.rl)}`, L(`of ${v.ns} short and ${v.nl} long checked`, `抽查了短的 ${v.ns} 条、长的 ${v.nl} 条`)],
      [L("Restoring brings back", "恢复后答回来"), nf ? { act: L("activations", "激活"), w: L("weights", "权重"), kv: "KV cache" }[verdictOf(v)] : "—", nf ? L(`weights ${v.fw} · KV ${v.fk} · activations ${v.fa}/${nf}`, `权重 ${v.fw} · KV ${v.fk} · 激活 ${v.fa}/${nf}`) : L("no changed answer to replay", "没有变了的回答可重放")],
      [L("Time to first token", "首 token 延迟"), fmtT(v.ttft), fmtN(S.queue.length) + L(" waiting · ", " 条在排队 · ") + (v.growing ? L("growing", "在增长") : L("steady", "平稳"))]];
  },
  formula(p, v) {
    const rg = ranges(p), e = rates(p), Lp = p.long / 100, x = expect(p);
    const l1 = rg && p.scales === "shared" ? L(`8 bits from 0 to one shared range → both groups step by ${rv(rg.A)} ÷ 255 = ${fstep(stepOf(rg.A))}`, `8 bit，从 0 到共用的上限 → 两组间距都是 ${rv(rg.A)} ÷ 255 = ${fstep(stepOf(rg.A))}`)
      : rg ? L(`8 bits from 0 to each group's range → group A steps by ${rv(rg.A)} ÷ 255 = ${fstep(stepOf(rg.A))}, group B by ${rv(rg.B)} ÷ 255 = ${fstep(stepOf(rg.B))}`, `8 bit，从 0 到各组的上限 → A 组间距 ${rv(rg.A)} ÷ 255 = ${fstep(stepOf(rg.A))}，B 组间距 ${rv(rg.B)} ÷ 255 = ${fstep(stepOf(rg.B))}`)
      : L("BF16 activations in this layer → no rounding, only the weights and the KV cache add noise", "这一层激活用 BF16 → 不舍入，只有权重和 KV cache 带来一点误差");
    const l2 = rg ? (rg.B < B.lo ? L(`group B reaches up to ${B.max} on long prompts → clipped at ${rg.B}, so ${pc(e.Bl)} of its answers flip`, `B 组在长提示上可达 ${B.max} → 被截到 ${rg.B}，其中 ${pc(e.Bl)} 的回答反过来`)
      : L(`group A stays under ${A.max} → ${pc(e.As)} of its answers flip at a step of ${fstep(stepOf(rg.A))}`, `A 组不超过 ${A.max} → 间距 ${fstep(stepOf(rg.A))} 时其中 ${pc(e.As)} 的回答反过来`)) : L(`noise alone flips ${pc(e.As)} of group A's answers and ${pc(e.Bl)} of group B's`, `仅误差就让 A 组 ${pc(e.As)}、B 组 ${pc(e.Bl)} 的回答反过来`);
    const l3 = L(`expected: ${Math.round((1 - Lp) * 100)}% short × ${pc(e.As)} + ${p.long}% long × (half A × ${pc(e.Al)} + half B × ${pc(e.Bl)}) ≈ ${pc(x)} differ, 1% allowed`, `预计：短 ${Math.round((1 - Lp) * 100)}% × ${pc(e.As)} + 长 ${p.long}% ×（一半 A × ${pc(e.Al)} + 一半 B × ${pc(e.Bl)}）≈ ${pc(x)} 不同，允许 1%`);
    const l4 = p.scales === "bf16" ? L(`cost: this layer is ${Math.round(SHARE * 100)}% of the linear weights, read in BF16 and multiplied at half the INT8 rate`, `开销：这一层占线性层权重的 ${Math.round(SHARE * 100)}%，按 BF16 读、按 INT8 一半的速度乘`)
      : p.scales === "group" ? L(`cost: two partial multiplies in this layer, assumed ${Math.round((GROUPX - 1) * 100)}% slower there`, `开销：这一层拆成两次乘法，假设这里慢 ${Math.round((GROUPX - 1) * 100)}%`) : L("cost: one INT8 multiply with one scale, the cheapest", "开销：一次 INT8 乘法、一个 scale，最省");
    return [l1, l2, l3, l4].join("\n");
  },
  chart: {
    title: L("CHECKED ANSWERS THAT DIFFER FROM THE REFERENCE, % OVER THE LAST 2 MINUTES", "抽查中和参考模型不同的回答（最近 2 分钟，%）"), every: 1, span: 120, min: 4,
    series: [
      { key: "diff", label: L("answers that differ", "答案不同的比例"), color: "blue" },
      { key: "allow", label: L("allowed: 1%", "允许：1%"), color: "ink-3", dash: true },
      { key: "queue", label: L("requests waiting", "排队的请求"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ diff: v.n >= 20 ? v.r * 100 : undefined, allow: TARGET * 100, queue: v.S.queue.length }),
    ticks: v => v.S.flips.map(t => [t, "red"]), tickLabel: L("a checked answer that differed", "一条抽查到的不同回答")
  },
  zoom: {
    height: 236,
    caption: () => L("ZOOM INTO THE QUANTIZED LAYER · EACH REQUEST'S DECIDING ACTIVATION, ROUNDED · SIMULATED CASE", "放大量化的那一层 · 每条请求的关键激活怎样被舍入 · 模拟案例"),
    note: (p, v) => L(`last ${v.S.seen.length} requests`, `最近 ${v.S.seen.length} 条请求`),
    legend: [["blue", L("short prompt", "短提示")], ["orange", L("long prompt", "长提示")], ["red", L("answer flipped, with its threshold", "答案反了，竖线是它的门槛")], ["fill", L("the range the 8 bits cover", "8 bit 覆盖的范围")], ["ink-3", L("8-bit levels", "8 bit 的档位")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, rg = S.rg, small = w < 500, fs = small ? 9.5 : 10.5, padL = 8, W = w - 16, rowH = (h - 6) / 2;
      [["A", A, 4], ["B", B, 450]].forEach(([grp, c, umax], k) => {
        const top = 2 + k * rowH, base = top + rowH - 22, X = u => padL + W * clamp(u, 0, umax) / umax, m = rg ? rg[grp] : umax, st = rg ? stepOf(m) : 0;
        g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink;
        const title = grp === "A" ? L("Group A · ordinary channels", "A 组 · 普通通道") : L("Group B · channels that grow on long prompts", "B 组 · 长提示上会变大的通道");
        g.fillText(K.clip(g, title + " · " + (rg ? L(`range 0 to ${num(m) === "3" ? m : m > 10 ? num(m) : m}, step ${fstep(st)}`, `范围 0 到 ${m > 10 ? num(m) : m}，间距 ${fstep(st)}`) : L("BF16, no rounding", "BF16，不舍入")), W), padL, top + 11);
        /* the range the 8 bits cover, and their levels where they're far enough apart to see */
        g.fillStyle = C.fill; g.fillRect(X(0), top + 16, Math.max(2, X(m) - X(0)), base - top - 16);
        g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(padL, base); g.lineTo(padL + W, base); g.stroke();
        if (rg && st * W / umax >= 5) { g.strokeStyle = C.ink3; for (let u = 0; u <= m + 1e-9; u += st) { const x = X(u); g.beginPath(); g.moveTo(x, base - 5); g.lineTo(x, base + 1); g.stroke(); } }
        if (rg && m < umax) { const x = X(m); g.strokeStyle = C.red; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, top + 14); g.lineTo(x, base); g.stroke(); g.setLineDash([]); }
        g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "center";
        const tk = grp === "A" ? [0, 1, 2, 3, 4] : [0, 100, 200, 300, 400];
        for (const u of tk) g.fillText(String(u), clamp(X(u), padL + 8, padL + W - 10), base + 12);
        /* every recent request decided in this group: its value, a line to where it rounds, red when the answer flipped */
        const list = S.seen.filter(s => s.g === grp).slice(-50);
        for (const s of list) {
          const y = top + 20 + ((s.id * 37) % 997) / 997 * (base - top - 26), x0 = X(s.x), x1 = X(s.q);
          if (Math.abs(x1 - x0) > 1.5) { g.strokeStyle = s.flip ? C.red : C.line2; g.lineWidth = s.flip ? 1.4 : 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
          if (s.flip) { const xt = X(s.t); g.strokeStyle = C.red; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xt, y - 5); g.lineTo(xt, y + 5); g.stroke(); }
          g.globalAlpha = .35; g.fillStyle = s.long ? C.orange : C.blue; g.beginPath(); g.arc(x0, y, 2.5, 0, 7); g.fill(); g.globalAlpha = 1;
          g.fillStyle = s.flip ? C.red : s.long ? C.orange : C.blue; g.beginPath(); g.arc(x1, y, s.flip ? 3.6 : 2.8, 0, 7); g.fill();
        }
        if (!list.length) { g.fillStyle = C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, grp === "B" ? L("No long prompt has decided on group B yet", "还没有长提示的回答取决于 B 组") : L("No request yet", "还没有请求"), W - 20), padL + W / 2, (top + base) / 2 + 4); }
      });
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Redeploying with ${SCALE[p.scales]} · ${fmtT(S.readyAt - S.t)} left`, `换上${SCALE[p.scales]}重新部署 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L(`Requests come in at random times at the rate you set, and the share you choose are long prompts, about ${num(LONG)} tokens instead of ${num(SHORT)}. Each one waits in the queue, runs prefill and then decodes about ${OUT} tokens on one H100.`,
      `请求在随机的时刻到来，平均速率就是你设的值，其中你选的那部分是长提示，约 ${num(LONG)} 个 token，短的约 ${num(SHORT)} 个。每条先排队，再跑 prefill，然后在一张 H100 上 decode 约 ${OUT} 个 token。`)],
    [L("One activation decides each answer", "每个回答取决于一个激活值"), L("In this simulated case every answer is yes or no, and it hinges on one activation of one layer, yes when the value is above that question's threshold. On short prompts it's in group A, ordinary channels that stay under about 3. On long prompts half the answers hinge on group B instead, channels that grow to a few hundred there.",
      "在这个模拟案例里，每个回答都是“是”或“否”，取决于某一层的一个激活值，超过这道题的门槛就答“是”。短提示的这个值在 A 组，普通通道，一般不超过 3。长提示有一半的回答改由 B 组决定，这些通道在长提示上能长到几百。")],
    [L("The quantizer rounds and clips", "量化会舍入，也会截断"), L("The layer's activations are stored in 8 bits, 256 levels from zero to the calibrated maximum. A value above the maximum is clipped to it, and the rest round to the nearest level, so a value close to its threshold can land on the other side. The INT8 weights and the FP8 KV cache add a little noise of their own.",
      "这一层的激活存成 8 bit，从零到校准出的最大值共 256 档。超过最大值的被截到最大值，其余的就近舍入到某一档，所以离门槛很近的值可能被推到另一边。INT8 权重和 FP8 KV cache 也会带来一点误差。")],
    [L("Checking against the reference", "拿参考模型比对"), L("The share of answers you choose is replayed on the BF16 reference model and compared. Every answer that differs is replayed three more times, each time with one kind of number restored to full precision, to see which one brings the reference answer back.",
      "按你选的比例，抽出回答拿到 BF16 参考模型上重放、比对。每条不同的回答再重放三次，每次只把一种数恢复成全精度，看恢复哪一种能把参考答案找回来。")],
    [L("What each fix costs", "每种修法的代价"), L(`Calibrating on long prompts only changes the range. Separate scales split this layer's multiply in two, assumed ${Math.round((GROUPX - 1) * 100)}% slower there. Keeping its activations in BF16 means a BF16 multiply and BF16 weights for a layer that holds ${Math.round(SHARE * 100)}% of the linear weights, so every step reads and computes more. Any of these redeploys the server.`,
      `校准加上长提示，只改范围。分组设 scale 会把这一层的乘法拆成两次，假设这里慢 ${Math.round((GROUPX - 1) * 100)}%。激活留在 BF16，这一层就得用 BF16 乘法和 BF16 权重，它占线性层权重的 ${Math.round(SHARE * 100)}%，每一步都要多读、多算。这几种改法都会让服务重新部署。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the share of checked answers that differ from the reference over the last 2 minutes, and the dashed line is the 1% you allow. Each red mark at the bottom is one checked answer that differed. The orange line is the queue, which climbs when the server falls behind, and a redeploy leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是最近 2 分钟抽查的回答里和参考模型不同的比例，虚线是允许的 1%。底部每个红色标记是一条抽查到的不同回答。橙线是排队的请求，服务跟不上时往上爬；重新部署时曲线会断开一段。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is a simulated case that runs live in your browser, not a measurement of any real model. As in the episode, every answer hinges on one activation of one layer. Group A values stay under ${A.max} and group B values reach ${B.max} on long prompts, half of the long prompts' answers hinge on group B, and thresholds and values are drawn from made-up distributions, so the exact percentages mean nothing outside this page. What carries over is the mechanism. A range calibrated on the wrong prompts clips the large values, a range wide enough for them leaves too few levels for the small ones, and a separate range per group of channels keeps both. The activations use 8 bits with 256 levels from zero to the calibrated maximum. The INT8 weights add a relative error of ${NOISE_W * 100}% and the FP8 KV cache ${NOISE_KV * 100}% on long prompts, as Gaussian noise. The answer check needs at least ${MINC} checked answers in 2 minutes to call a result, and calls a regression when the share that differs is above 1% by more than chance would give, at about 95% one-sided. Serving costs use Llama 3.1 8B's shapes from its config.json, with INT8 weights and activations and an FP8 KV cache, on one H100 SXM, whose memory, bandwidth and dense BF16 and INT8 throughput come from NVIDIA's datasheet. For its cost, the quantized layer is taken to be the MLP gate and up projections in every block, run as one multiply, ${Math.round(SHARE * 100)}% of the linear weights. They read the hidden state, where Dettmers et al. (LLM.int8(), 2022) found a few channels with very large values. Each pass through the model takes the larger of its memory time, at 80% of peak bandwidth, and its math time, at 50% of peak, plus 0.3 ms, and the reference model runs on a GPU of its own that isn't timed. Separate scales are assumed to make that layer ${Math.round((GROUPX - 1) * 100)}% slower. A redeploy reloads the weights at 2 GB per second. A real evaluation needs many more prompts and tasks, above all the ones where a wrong answer costs the most.`,
    `这是一个在浏览器里实时运行的模拟案例，不是任何真实模型的测量结果。和讲解里一样，每个回答取决于某一层的一个激活值。A 组的值不超过 ${A.max}，B 组在长提示上可达 ${B.max}，长提示的回答有一半取决于 B 组；门槛和数值都取自编出来的分布，所以具体的百分比离开本页没有意义。能带走的是机制：用不对的提示校准，范围会截断大值；范围放宽到能装下大值，小值就分不到几档；每组通道各用一个范围，两头都能保住。激活用 8 bit，从零到校准出的最大值共 256 档。INT8 权重带来 ${NOISE_W * 100}% 的相对误差，FP8 KV cache 在长提示上带来 ${NOISE_KV * 100}%，都按高斯噪声算。答案比对要在 2 分钟里抽到至少 ${MINC} 条才下结论；不同的比例超过 1%，而且多出的部分超出偶然（单侧约 95%）时，判为回退。服务开销按 Llama 3.1 8B 的 config.json 结构，权重和激活用 INT8，KV cache 用 FP8，跑在一张 H100 SXM 上，显存、带宽和 BF16、INT8 稠密算力取自 NVIDIA 数据手册。为了算开销，把量化的这一层当作每个块里 MLP 的 gate 和 up projection，合成一次乘法，占线性层权重的 ${Math.round(SHARE * 100)}%。它们读的是 hidden state，Dettmers 等人（LLM.int8()，2022）发现其中少数通道的值特别大。每过一遍模型，耗时取显存时间和计算时间中较大的一个，再加 0.3 ms：显存按峰值带宽的 80%，计算按峰值的 50%；参考模型跑在另一张不计时的 GPU 上。假设分组 scale 让这一层慢 ${Math.round((GROUPX - 1) * 100)}%。重新部署时按每秒 2 GB 重新加载权重。真实的评测要多得多的提示和任务，尤其是答错代价大的那些。`)
};

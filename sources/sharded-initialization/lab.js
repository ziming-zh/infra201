/* Sharded initialization: one training run whose weights are created shard by shard on several GPUs, next to the
   same run created whole on one GPU, live. Built by scripts/lab.py into episodes/sharded-initialization/interactive.html;
   checked headless by scripts/lab_check.py. The model is a small two-layer network so every weight can be drawn.
   The draws come from a counter-based generator (value = f(seed, position)), the kind PyTorch uses on CUDA (Philox).
   Uniform init with bound 1/sqrt(fan_in) is the default of PyTorch's nn.Linear. Shards are cut like a flat parameter
   in FSDP or ZeRO-3: ceil(size / GPUs) each, the last one shorter. Times are assumptions, slowed so the draws can be seen. */
const DIN = 8, HID = 16, DOUT = 2, SZ = [DIN * HID, HID * DOUT], TOTAL = SZ[0] + SZ[1], FAN = [DIN, HID], TW = 32;   // teacher width
const RELAUNCH = 6, RATE = 40, STEP = 0.25, LR = 0.2, BATCH = 16, SMOOTH = 10;   // RATE: weights each GPU draws per simulated second, slowed down to watch
const SCHEMES = [
  ["restart", L("Restart at the seed", "从种子重新开始")],
  ["rank", L("Seed + GPU rank", "种子 + 卡号")],
  ["global", L("By place in the full layer", "按整层里的位置")]];
/* the counter-based generator: one uniform draw for (stream, position), with no state to carry */
function draw(s, i) {
  let h = Math.imul((s ^ 0x9E3779B9) >>> 0, 0x85EBCA6B) ^ Math.imul((i + 0x632BE5AB) >>> 0, 0xC2B2AE35);
  h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const shardLen = (l, N) => Math.ceil(SZ[l] / N);
const lenOf = (l, N, k) => Math.max(0, Math.min(shardLen(l, N), SZ[l] - k * shardLen(l, N)));

/* which draw every weight gets: [stream, position] for weight i of layer l, the way this job asks for it */
function plan(p, seed) {
  const N = p.gpus, out = [];
  for (let l = 0; l < 2; l++) for (let i = 0; i < SZ[l]; i++) {
    const k = Math.floor(i / shardLen(l, N)), j = i - k * shardLen(l, N);
    const base = l === 0 ? 0 : p.next === "full" ? SZ[0] : lenOf(0, N, k);   // the next layer starts after the draws this GPU counted
    const stream = p.scheme === "rank" ? seed + k : seed;
    const pos = p.scheme === "global" ? base + k * shardLen(l, N) + j : base + j;
    const ref = (l === 0 ? 0 : SZ[0]) + i;
    out.push({ l, i, k, j, stream, pos, ref, ok: stream === seed && pos === ref, val: (2 * draw(stream, pos) - 1) / Math.sqrt(FAN[l]) });
  }
  const seen = new Map(); for (const w of out) { const key = w.stream + ":" + w.pos; seen.set(key, (seen.get(key) || 0) + 1); }
  for (const w of out) w.rep = seen.get(w.stream + ":" + w.pos) > 1;
  /* where each GPU starts layer 2, as a draw number in its stream */
  const starts = []; for (let k = 0; k < N; k++) { const w = out.find(x => x.l === 1 && x.k === k); starts.push(w ? w.pos - (p.scheme === "global" ? k * shardLen(1, N) : 0) : SZ[0]); }
  const match = out.filter(w => w.ok).length, reps = out.filter(w => w.rep).length;
  return { ws: out, starts, match, reps, own: Array.from({ length: N }, (_, k) => lenOf(0, N, k) + lenOf(1, N, k)) };
}
/* the teacher the network learns: fixed, the same for every run */
const TEACH = (() => { const a = new Float64Array(TW * DIN + DOUT * TW); for (let i = 0; i < a.length; i++) a[i] = (2 * draw(777, i) - 1) * (i < TW * DIN ? 1.2 : 0.6); return a; })();
function teacher(x, y) {
  for (let o = 0; o < DOUT; o++) y[o] = 0;
  for (let h = 0; h < TW; h++) { let z = 0; for (let d = 0; d < DIN; d++) z += TEACH[h * DIN + d] * x[d]; const a = Math.tanh(z); for (let o = 0; o < DOUT; o++) y[o] += TEACH[TW * DIN + o * TW + h] * a; }
}
/* one SGD step of the student on a batch; the same code runs both models, so only their initial weights can differ */
function sgd(W, xs, ts) {
  const g = new Float64Array(TOTAL), h = new Float64Array(HID), y = new Float64Array(DOUT); let loss = 0;
  for (let b = 0; b < BATCH; b++) {
    const x = xs[b], t = ts[b];
    for (let k = 0; k < HID; k++) { let z = 0; for (let d = 0; d < DIN; d++) z += W[k * DIN + d] * x[d]; h[k] = Math.tanh(z); }
    for (let o = 0; o < DOUT; o++) { let s = 0; for (let k = 0; k < HID; k++) s += W[SZ[0] + o * HID + k] * h[k]; y[o] = s; }
    for (let o = 0; o < DOUT; o++) {
      const e = y[o] - t[o], dy = 2 * e / (BATCH * DOUT); loss += e * e / (BATCH * DOUT);
      for (let k = 0; k < HID; k++) {
        g[SZ[0] + o * HID + k] += dy * h[k];
        const dz = dy * W[SZ[0] + o * HID + k] * (1 - h[k] * h[k]);
        for (let d = 0; d < DIN; d++) g[k * DIN + d] += dz * x[d];
      }
    }
  }
  for (let i = 0; i < TOTAL; i++) W[i] -= LR * g[i];
  return loss;
}

function makeSim(p0) {
  const S = { t: 0, goal: 0, p: p0, mode: "init", relEnd: 0, initAt: 0, initEnd: 0, nextStep: 0, n: 0, plan: null, ref: null, W: null, Wr: null,
    R: null, losses: [], refs: [], same: 0, launches: 0, prev: null };
  function launch() {   // a fresh run from step 0: the GPUs draw their shards, and the one-GPU reference is rebuilt with the same seed
    const p = S.p;
    S.plan = plan(p, p0.seed); S.ref = plan({ gpus: 1, scheme: "global", next: "full" }, p0.seed);
    S.W = Float64Array.from(S.plan.ws.map(w => w.val)); S.Wr = Float64Array.from(S.ref.ws.map(w => w.val));
    S.R = makeRng(p0.seed);   // the data loader restarts with the run, so both models see the same batches
    S.mode = "init"; S.initAt = S.t; S.initEnd = S.t + Math.max(...S.plan.own) / RATE; S.nextStep = S.initEnd; S.n = 0; S.losses = []; S.refs = [];
    S.same = sameShare(); S.launches++;
  }
  const sameShare = () => { let c = 0; for (let i = 0; i < TOTAL; i++) if (S.W[i] === S.Wr[i]) c++; return c / TOTAL; };
  function train() {
    const xs = [], ts = [];
    for (let b = 0; b < BATCH; b++) { const x = new Float64Array(DIN), y = new Float64Array(DOUT); for (let d = 0; d < DIN; d++) x[d] = 3.4 * (S.R() - 0.5); teacher(x, y); xs.push(x); ts.push(y); }
    S.losses.push(sgd(S.W, xs, ts)); S.refs.push(sgd(S.Wr, xs, ts)); S.n++;
    if (S.losses.length > SMOOTH) { S.losses.shift(); S.refs.shift(); }
    S.same = sameShare();
  }
  launch();
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) {
        if (S.mode === "relaunch") { if (S.relEnd > target) { S.t = target; break; } S.t = S.relEnd; launch(); continue; }
        if (S.nextStep > target) { S.t = target; break; }
        S.t = S.nextStep; S.mode = "train"; train(); S.nextStep = S.t + STEP;
      }
      if (S.mode === "init" && S.t >= S.initEnd) S.mode = "train";
    },
    set(p) {   // every setting here changes how the run is created, so it relaunches from step 0 with the same seed
      if (S.mode === "train" && S.n) S.prev = { match: S.plan.match, loss: avg(S.losses), n: S.n };
      S.p = p; S.plan = plan(p, p0.seed); S.mode = "relaunch"; S.relEnd = S.t + RELAUNCH;
    },
    view() {
      const down = S.mode === "relaunch", drawing = S.mode === "init", has = !down && !drawing && S.n > 0, pl = S.plan;
      return { S, p: S.p, pl, down, drawing, has, loss: has ? avg(S.losses) : NaN, refLoss: has ? avg(S.refs) : NaN, same: S.same,
        match: pl.match / TOTAL, rightStart: pl.starts.every(x => x === SZ[0]), prev: S.prev };
    }
  };
}
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const pc = x => Math.round(x * 100) + "%";
const state = p => p.gpus === 1 ? "match" : p.scheme === "restart" ? "repeat" : p.scheme === "rank" ? "rank" : p.next === "own" ? "next" : "match";

const LAB = {
  makeSim,
  lede: L("Will the same seed give you the same model when you split the weights differently? This run creates each layer in shards, one per GPU, and next to it the same network is created whole on one GPU with the same seed and trained on the same batches. You choose how each GPU picks its draws and where the next layer starts. Pick a question below or change anything on the left. A change relaunches the run from step 0, as it would for real, and every change is marked on the curve at the bottom.",
    "换一种切分方式，同一个种子还能给出同一个模型吗？这个任务按卡把每层权重切成分片来创建；旁边用同一个种子在一张卡上完整地创建同一个网络，喂同样的 batch 训练，作为参照。你来决定每张卡怎么取随机数、下一层从哪里开始。选下面一个问题，或者随意改左边的设置。每次改动都会像真实情况那样从第 0 步重新启动任务，并标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how each GPU draws its shard on the left and watch whether the blue loss follows the dashed one.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改每张卡取随机数的方式，看蓝色的 loss 能不能贴住虚线。"),
  flowTitle: L("THE WHOLE JOB · CREATING THE WEIGHTS, THEN TRAINING", "整个任务 · 先创建权重，再训练"),
  enter: "init",
  speed: 4,
  settle: 3,
  controls: [
    { id: "gpus", type: "seg", label: L("GPUs sharing each layer", "每层切给几张卡"), short: L("the GPU count", "卡数"), value: 4, options: [[1, "1"], [2, "2"], [3, "3"], [4, "4"], [6, "6"], [8, "8"]],
      hint: p => { const a = shardLen(0, p.gpus), z = lenOf(0, p.gpus, p.gpus - 1);
        return a === z ? L(`Layer 1 has 128 weights, so each GPU gets ${a}. Layer 2 has 32.`, `第 1 层有 128 个权重，每张卡分 ${a} 个。第 2 层有 32 个。`)
          : L(`Layer 1 has 128 weights, so each GPU gets ${a} and the last one ${z}. Layer 2 has 32.`, `第 1 层有 128 个权重，每张卡分 ${a} 个，最后一张 ${z} 个。第 2 层有 32 个。`); } },
    { id: "scheme", type: "select", label: L("Where each GPU's draws start", "每张卡从哪里开始取数"), short: L("the draws", "取数方式"), value: "restart", options: SCHEMES,
      hint: p => p.scheme === "restart" ? L("Every GPU starts its generator at the seed and fills its shard from draw 1.", "每张卡都从种子起步，从第 1 次抽样开始填自己的分片。")
        : p.scheme === "rank" ? L("Every GPU seeds its own generator with the seed plus its rank, so no two GPUs share draws.", "每张卡用“种子加卡号”给自己的生成器设种子，各卡的抽样互不重复。")
        : L("Each weight takes the draw for its place in the full layer, so a GPU jumps ahead to its shard's first position.", "每个权重按它在整层里的位置取数，每张卡直接跳到自己分片的起点。") },
    { id: "next", type: "seg", label: L("The next layer starts after", "下一层从哪里接着取"), short: L("the next layer's start", "下一层的起点"), value: "own", options: [["own", L("My own draws", "本卡取过的数")], ["full", L("The whole layer", "整层的数")]],
      hint: p => p.next === "full" ? L("Every GPU moves past all 128 draws of layer 1, so layer 2 starts at draw 129.", "每张卡都跳过第 1 层的全部 128 次抽样，第 2 层从第 129 次开始。")
        : L("Each GPU counts only the draws it made itself. Every change on this page relaunches the run from step 0.", "每张卡只数自己取过的数。本页每次改动都会从第 0 步重新启动任务。") }],
  questions: [
    { k: L("SAME SEED, NEW SPLIT", "种子没变，切法变了"), q: L("Why do the weights change when the same layer is split across GPUs?", "同一层切给几张卡，权重为什么就变了？"),
      set: { gpus: 2, scheme: "restart", next: "full" }, speed: 4,
      try: L("Watch the close-up as the two GPUs draw. The second GPU's first weight gets draw 1, where the one-GPU run used draw 65, and the blue loss leaves the dashed one from the first step. Then switch the draws to by place in the full layer.",
        "看放大图里两张卡怎么取数。第二张卡的第一个权重拿到的是第 1 次抽样，单卡时它用的是第 65 次，蓝色的 loss 从第一步起就离开了虚线。然后把取数方式改成按整层里的位置。"),
      ans: p => L(`The seed only fixes where the generator's sequence starts. With ${p.gpus} GPUs each gets ${shardLen(0, p.gpus)} weights of layer 1, and if each starts its generator at the seed, the second GPU fills positions 65 to 128 with draws 1 to 64, the same values the first GPU already used. So half the weights differ from the one-GPU run before the first batch, and after one step all of them do, because every gradient depends on every weight. When each weight takes the draw for its place in the full layer, the second GPU jumps to draw 65, every weight equals the one-GPU run's, and the loss follows it exactly. Tie each draw to the weight's place in the full tensor, and a new split can't change the model.`,
        `种子只决定随机序列从哪里开始。${p.gpus} 张卡时每张分到第 1 层的 ${shardLen(0, p.gpus)} 个权重；如果各自从种子起步，第二张卡就用第 1 到第 64 次抽样去填第 65 到第 128 个位置，取到的正是第一张卡已经用过的值。于是还没见到第一个 batch，就有一半权重和单卡不同；训练一步之后就全都不同了，因为每个梯度都依赖所有权重。改成每个权重按它在整层里的位置取数，第二张卡直接从第 65 次开始，所有权重都和单卡一样，loss 也分毫不差地跟着走。让每次抽样对应权重在完整张量里的位置，换什么切法都改变不了模型。`),
      checks: [{ run: 30, expect: v => v.has && v.match === 0.5 && v.pl.reps > 0 && v.same === 0 && v.loss !== v.refLoss, says: "restarting at the seed on 2 GPUs: half the initial weights differ, draws repeat, and after training none are the same",
        then: { set: { scheme: "global" }, run: 30, expect: v => v.has && v.match === 1 && v.same === 1 && v.loss === v.refLoss, says: "drawing by place in the full layer: every weight and the loss equal the one-GPU run" } }] },
    { k: L("A SEED PER GPU", "每张卡一个种子"), q: L("If every GPU gets its own seed, is the model right?", "给每张卡各一个种子，模型就对了吗？"),
      set: { gpus: 4, scheme: "rank", next: "full" }, speed: 4,
      try: L("No draw repeats now, and the run trains fine. But compare the blue loss with the dashed one, and look at how many weights match. Then change the GPU count to 8, and after that switch the draws to by place in the full layer and try 3 GPUs.",
        "现在没有哪次抽样被重复用，训练也正常。但对比蓝色的 loss 和虚线，再看看有多少权重对得上。然后把卡数改成 8；之后把取数方式改成按整层里的位置，再试 3 张卡。"),
      ans: p => L(`With the seed plus the rank, no two GPUs share a draw, so nothing repeats and the network trains normally. But only GPU 0 uses the reference's stream, so only its shard matches, ${pc(1 / p.gpus)} of the weights with ${p.gpus} GPUs, and the run is a different model from the one-GPU run. Change the GPU count and every shard moves to another stream, so you get yet another model from the same seed, and a run on 8 GPUs can't reproduce one on 4. Drawing by place in the full layer gives every GPU count the same weights, even an uneven split like 3 GPUs. If you need to compare runs across layouts, make the draw depend on the weight's position, not on the rank.`,
        `用“种子加卡号”，各卡的抽样互不重复，没有重复值，网络也正常训练。可只有 GPU 0 用的是参照的那条随机序列，只有它的分片对得上：${p.gpus} 张卡时只占 ${pc(1 / p.gpus)}。这已经是另一个模型了。改一下卡数，每个分片都换到别的序列上，同一个种子又得到一个新模型，8 卡的任务复现不了 4 卡的。按整层里的位置取数，不管多少张卡，哪怕像 3 张卡这样切得不均匀，权重都一样。要在不同切法之间比较训练，就让抽样跟着权重的位置走，而不是跟着卡号走。`),
      checks: [{ run: 30, expect: v => v.has && v.pl.reps === 0 && Math.abs(v.match - 0.25) < 0.01 && v.same === 0, says: "a seed per GPU on 4 GPUs: no repeats, but only GPU 0's quarter matches",
        then: { set: { gpus: 8 }, run: 30, expect: v => v.has && v.pl.reps === 0 && Math.abs(v.match - 0.125) < 0.01 && v.loss !== v.refLoss, says: "on 8 GPUs only an eighth matches, another model from the same seed",
          then: { set: { scheme: "global" }, run: 30, expect: v => v.has && v.match === 1 && v.same === 1 && v.loss === v.refLoss, says: "by place in the full layer, 8 GPUs build the one-GPU model",
            then: { set: { gpus: 3 }, run: 30, expect: v => v.has && v.match === 1 && v.same === 1 && v.loss === v.refLoss, says: "and so do 3 GPUs with uneven shards" } } } }] },
    { k: L("THE NEXT LAYER", "下一层"), q: L("Layer 1 matches the one-GPU run. Why does the loss still drift away?", "第 1 层已经和单卡一样了，loss 为什么还是跑偏？"),
      set: { gpus: 2, scheme: "global", next: "own" }, speed: 4,
      try: L("Layer 1 is all green in the close-up, but layer 2 isn't, and the orange line jumps from 20% to 100% after the first step. Switch the next layer to start after the whole layer.",
        "放大图里第 1 层全是绿的，第 2 层却不是；第一步之后，橙线从 20% 一下跳到 100%。把下一层改成跳过整层的数之后再开始。"),
      ans: p => L(`Both layers draw from the same stream. The first GPU drew positions 1 to ${shardLen(0, p.gpus)} of layer 1, and if it counts only those, it starts layer 2 at draw ${shardLen(0, p.gpus) + 1}, a value the second GPU already used for layer 1. The one-GPU run started layer 2 at draw 129, after all 128 draws of layer 1. So 32 weights start wrong, 20% of the model, and one step later every weight differs, because layer 1's gradients pass through layer 2. When every GPU moves past the whole layer, layer 2 starts at draw 129 wherever the cuts are, and the runs agree. After you change a split, check the weights and also where the next layer starts.`,
        `两层用的是同一条随机序列。第一张卡在第 1 层取了第 1 到第 ${shardLen(0, p.gpus)} 次抽样，如果它只数这些，第 2 层就从第 ${shardLen(0, p.gpus) + 1} 次开始，而这个值第二张卡在第 1 层已经用过了。单卡时第 2 层从第 129 次开始，也就是跳过第 1 层的全部 128 次。于是有 32 个权重一开始就错了，占整个模型的 20%；训练一步之后所有权重都不同了，因为第 1 层的梯度要经过第 2 层。每张卡都跳过整层的数，不管怎么切，第 2 层都从第 129 次开始，两边就对上了。改了切法之后，除了核对权重，还要看下一层从哪里开始。`),
      checks: [{ run: 30, expect: v => v.has && v.match === 0.8 && !v.rightStart && v.same === 0, says: "layer 1 matches but layer 2 starts at the wrong draw: 80% at init, none after training",
        then: { set: { next: "full" }, run: 30, expect: v => v.has && v.match === 1 && v.rightStart && v.same === 1 && v.loss === v.refLoss, says: "counting the whole layer starts layer 2 at draw 129 and the runs agree" } }] }],

  probe: (v, p) => ({ match: pc(v.match), reps: v.pl.reps, starts: v.pl.starts.map(x => x + 1).join(","), same: pc(v.same), step: v.S.n, loss: isFinite(v.loss) ? +v.loss.toFixed(4) : "-", ref: isFinite(v.refLoss) ? +v.refLoss.toFixed(4) : "-" }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, pl = v.pl, N = p.gpus, F = { init: {}, gather: {}, attn: {}, moe: {}, bwd: {}, sync: {} };
    const col = (l, k) => { let ok = true, rep = false; for (const w of pl.ws) if (w.l === l && w.k === k) { ok = ok && w.ok; rep = rep || w.rep; } return rep ? 3 : ok ? 2 : 1; };
    const shards = []; for (let l = 0; l < 2; l++) for (let k = 0; k < N; k++) shards.push([l, k]);
    if (v.down) {
      F.init.text = L(`relaunching\n${fmtT(Math.max(0, S.relEnd - S.t))} left`, `重新启动\n还剩 ${fmtT(Math.max(0, S.relEnd - S.t))}`);
      F.gather.text = L("no shards\nyet", "还没有\n分片");
    } else if (v.drawing) {
      const done = (l, k) => (S.t - S.initAt) * RATE >= lenOf(0, N, k) + (l ? lenOf(1, N, k) : 0);
      F.init = { dots: shards.filter(([l, k]) => !done(l, k)).map(([l, k]) => ["s" + S.launches + "-" + l + "-" + k, 0]), count: shards.filter(([l, k]) => !done(l, k)).length };
      F.gather = { dots: shards.filter(([l, k]) => done(l, k)).map(([l, k]) => ["s" + S.launches + "-" + l + "-" + k, col(l, k)]) };
    } else {
      F.init = { gauge: v.match, gaugeLabel: L(`${pc(v.match)} match`, `${pc(v.match)} 一致`) };
      F.gather = { dots: shards.map(([l, k]) => ["s" + S.launches + "-" + l + "-" + k, col(l, k)]), count: shards.length };
    }
    F.attn.text = v.has ? L(`forward\nstep ${S.n}`, `前向\n第 ${S.n} 步`) : L("forward\nwaiting", "前向\n等待中");
    F.moe.text = L("dense model\nno experts", "稠密模型\n没有专家层");
    F.bwd.text = v.has ? L(`loss ${v.loss.toFixed(3)}\nref ${v.refLoss.toFixed(3)}`, `loss ${v.loss.toFixed(3)}\n参照 ${v.refLoss.toFixed(3)}`) : L("backward\nwaiting", "反向\n等待中");
    F.sync.text = v.down ? "" : L(`weights now\n${pc(v.same)} same`, `当前权重\n${pc(v.same)} 相同`);
    return F;
  },
  verdict(v, p) {
    if (v.down) return { head: L("Relaunching from step 0", "从第 0 步重新启动"), cls: "warn", hot: "init",
      text: L("The run starts over with the same seed and the new setting, so every GPU will draw its shard again.", "任务用同一个种子和新设置从头开始，每张卡都要重新抽取自己的分片。") };
    const s = state(p), N = p.gpus;
    if (s === "repeat") return { head: L("Shards repeat the same draws", "分片重复用了同样的抽样"), cls: "bad", hot: "init",
      text: L(`Every GPU restarts its generator at the seed, so GPU 1's first weight gets draw 1 where the one-GPU run used draw ${shardLen(0, N) + 1}.`, `每张卡都从种子重新开始，GPU 1 的第一个权重拿到第 1 次抽样，单卡时这里用的是第 ${shardLen(0, N) + 1} 次。`) };
    if (s === "rank") return { head: L("A different model for each split", "换一种切法就换一个模型"), cls: "warn", hot: "init",
      text: L(`No draw repeats, but only GPU 0 uses the one-GPU stream, so ${pc(v.match)} of the weights match and the model depends on the GPU count.`, `没有重复的抽样，但只有 GPU 0 用的是单卡的那条序列，只有 ${pc(v.match)} 的权重对得上，模型随卡数而变。`) };
    if (s === "next") return { head: L("The next layer reuses draws", "下一层重复用了抽样"), cls: "bad", hot: "init",
      text: L(`Layer 1 matches, but GPU 0 counted only its own ${shardLen(0, N)} draws, so layer 2 starts at draw ${shardLen(0, N) + 1} instead of 129.`, `第 1 层对上了，可 GPU 0 只数了自己的 ${shardLen(0, N)} 次抽样，第 2 层从第 ${shardLen(0, N) + 1} 次开始，而不是第 129 次。`) };
    return { head: L("Same weights as one GPU", "和单卡的权重一样"), cls: "good", hot: "init",
      text: N === 1 ? L("One GPU draws every weight in order, so this is the reference itself.", "一张卡按顺序抽出所有权重，这就是参照本身。")
        : L("Every weight takes the draw for its place in the full layer and layer 2 starts at draw 129, so the loss follows the one-GPU run exactly.", "每个权重按它在整层里的位置取数，第 2 层从第 129 次开始，所以 loss 和单卡分毫不差。") };
  },
  metrics(v, p) {
    const pl = v.pl, bad = pl.starts.findIndex(x => x !== SZ[0]);
    return [
      [L("Initial weights that match", "初始权重一致"), pc(v.match), L(`${pl.match} of ${TOTAL} use the one-GPU draw`, `${TOTAL} 个里 ${pl.match} 个和单卡同一次抽样`)],
      [L("Weights with a repeated draw", "重复用了抽样的权重"), String(pl.reps), pl.reps ? L("two places got the same value", "两个位置拿到了同一个值") : L("every weight has its own draw", "每个权重各有一次抽样")],
      [L("Layer 2 starts at", "第 2 层的起点"), L(`draw ${(bad < 0 ? SZ[0] : pl.starts[bad]) + 1}`, `第 ${(bad < 0 ? SZ[0] : pl.starts[bad]) + 1} 次`),
        p.scheme === "rank" && p.gpus > 1 ? L("but each GPU in its own stream", "但每张卡在自己的序列里") : bad < 0 ? L("on every GPU, after all 128", "每张卡都跳过了前 128 次") : L(`on GPU ${bad}, should be 129`, `GPU ${bad} 上，应该是第 129 次`)],
      [L("Training loss", "训练 loss"), isFinite(v.loss) ? v.loss.toFixed(3) : "—", isFinite(v.refLoss) ? L(`one-GPU run ${v.refLoss.toFixed(3)} · step ${v.S.n}`, `单卡 ${v.refLoss.toFixed(3)} · 第 ${v.S.n} 步`) : L("starts once the weights exist", "权重建好后开始")]];
  },
  formula(p, v) {
    const N = p.gpus, a = shardLen(0, N), b = shardLen(1, N);
    const rule = p.scheme === "global" ? L(`GPU k's weight j of layer 1 → draw k × ${a} + j + 1`, `GPU k 在第 1 层的第 j 个权重 → 第 k × ${a} + j + 1 次`)
      : p.scheme === "rank" ? L(`GPU k's weight j of layer 1 → draw j + 1 of stream seed + k`, `GPU k 在第 1 层的第 j 个权重 → 序列“种子 + k”的第 j + 1 次`)
      : L(`GPU k's weight j of layer 1 → draw j + 1, whatever k is`, `GPU k 在第 1 层的第 j 个权重 → 第 j + 1 次，不管 k 是几`);
    const nx = p.next === "full" ? L("layer 2 starts at draw 128 + 1 = 129 on every GPU", "第 2 层在每张卡上都从第 128 + 1 = 129 次开始")
      : L(`layer 2 starts after the draws each GPU made, draw ${a} + 1 = ${a + 1} on GPU 0`, `第 2 层从各卡自己取过的数之后开始，GPU 0 上是第 ${a} + 1 = ${a + 1} 次`);
    return L(`one GPU: weight i of layer 1 → draw i + 1, layer 2 from draw 129
${N} GPU${N > 1 ? "s" : ""}: ${a} weights of layer 1 and ${b} of layer 2 on each${a * N > SZ[0] || b * N > SZ[1] ? ", the last ones shorter" : ""}
${rule}
${nx}`, `单卡：第 1 层的第 i 个权重 → 第 i + 1 次抽样，第 2 层从第 129 次开始
${N} 张卡：每张分到第 1 层 ${a} 个、第 2 层 ${b} 个权重${a * N > SZ[0] || b * N > SZ[1] ? "，最后一张少一些" : ""}
${rule}
${nx}`);
  },
  chart: {
    title: L("TRAINING LOSS, AND THE WEIGHTS THAT DIFFER FROM THE ONE-GPU RUN", "训练 loss，以及和单卡不同的权重"), every: 0.5, span: 60,
    series: [
      { key: "loss", label: L("this run's loss", "这个任务的 loss"), color: "blue" },
      { key: "ref", label: L("the one-GPU run's loss, same seed and batches", "单卡任务的 loss，同一个种子、同样的 batch"), color: "ink-3", dash: true },
      { key: "diff", label: L("% of weights that differ from it", "和它不同的权重占比 %"), color: "orange", axis: "right" }],
    sample: v => v.has ? { loss: v.loss, ref: v.refLoss, diff: 100 * (1 - v.same) } : { loss: undefined, ref: undefined, diff: v.down ? undefined : 100 * (1 - v.match) }
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO INITIALIZATION · EVERY WEIGHT AND THE DRAW IT GOT", "放大初始化 · 每个权重和它拿到的那次抽样"),
    note: p => L(`${p.gpus} GPU${p.gpus > 1 ? "s" : ""} · each number is a draw`, `${p.gpus} 张卡 · 数字是第几次抽样`),
    legend: [["green", L("the same draw as on one GPU", "和单卡同一次抽样")], ["orange", L("a different draw", "不同的抽样")], ["red", L("a draw another weight also got", "别的权重也用了的抽样")],
      ["fill", L("not drawn yet", "还没抽")], ["ink", L("shard boundary", "分片边界"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, pl = v.pl, N = p.gpus, small = w < 500, padL = small ? 6 : 58, cols = 32, cw = (w - padL - 6) / cols, ch = Math.min(cw, small ? 11 : 17);
      const fs = small ? 9 : 10, num = cw >= 17, el = v.down ? Infinity : (S.t - S.initAt) * RATE;
      const y1 = 22, rows1 = SZ[0] / cols, y2 = y1 + rows1 * (ch + 5) + 26, yB = y2 + ch + 5 + 20;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2; g.textAlign = "left";
      g.fillText(K.clip(g, L("layer 1 · 8 inputs × 16 neurons · draws 1 to 128 on one GPU", "第 1 层 · 8 个输入 × 16 个神经元 · 单卡用第 1 到 128 次抽样"), w - padL - 8), padL, y1 - 7);
      g.fillText(K.clip(g, L("layer 2 · 16 × 2 · draws 129 to 160 on one GPU", "第 2 层 · 16 × 2 · 单卡用第 129 到 160 次抽样"), w - padL - 8), padL, y2 - 7);
      if (!small) { g.textAlign = "right"; g.fillStyle = C.ink3; g.fillText(L("layer 1", "第 1 层"), padL - 8, y1 + ch - 4); g.fillText(L("layer 2", "第 2 层"), padL - 8, y2 + ch - 4); }
      const cell = wt => {
        const r = wt.l === 0 ? Math.floor(wt.i / cols) : 0, c = wt.i % cols, x = padL + c * cw, y = (wt.l === 0 ? y1 : y2) + r * (ch + 5);
        const doneAt = wt.j + 1 + (wt.l ? lenOf(0, N, wt.k) : 0), shown = !v.down && el >= doneAt;
        g.fillStyle = !shown ? C.fill : wt.rep ? C.red : wt.ok ? C.green : C.orange; g.globalAlpha = shown ? .8 : 1;
        g.fillRect(x + .5, y, cw - 1.5, ch); g.globalAlpha = 1;
        g.fillStyle = C.req[wt.k % 5]; g.fillRect(x + .5, y + ch + 1, cw - 1.5, 2);   // which GPU owns it
        if (shown && num) { g.fillStyle = C.paper; g.textAlign = "center"; g.font = `600 ${cw >= 20 ? 8.5 : 7.5}px ui-monospace,Menlo,monospace`; g.fillText(String(wt.pos + 1), x + cw / 2 - .5, y + ch / 2 + 3); }
        const nxt = wt.i + 1;
        if (nxt < SZ[wt.l] && Math.floor(nxt / shardLen(wt.l, N)) !== wt.k) {   // a shard boundary after this weight
          g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(x + cw - .5, y - 3); g.lineTo(x + cw - .5, y + ch + 4); g.stroke();
        }
      };
      for (const wt of pl.ws) cell(wt);
      /* where each GPU starts layer 2, as the episode checks it */
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      let x = padL; g.fillStyle = C.ink2; const lead = L("layer 2 starts at draw", "第 2 层从第几次开始"); g.fillText(lead, x, yB); x += g.measureText(lead).width + 8;
      for (let k = 0; k < N && x < w - 30; k++) {
        const s = `GPU ${k} → ${pl.starts[k] + 1}${p.scheme === "rank" && k > 0 ? "*" : ""}`, ok = pl.starts[k] === SZ[0] && !(p.scheme === "rank" && k > 0);
        g.fillStyle = ok ? C.green : C.orange; g.fillText(s, x, yB); x += g.measureText(s).width + 10;
      }
      if (p.scheme === "rank" && N > 1) { g.fillStyle = C.ink3; g.fillText(K.clip(g, L("* in that GPU's own stream, seed + rank", "* 在那张卡自己的序列里：种子 + 卡号"), w - padL), padL, yB + 15); }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 22, w, 44); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Relaunching from step 0 · ${fmtT(Math.max(0, S.relEnd - S.t))} left`, `从第 0 步重新启动 · 还剩 ${fmtT(Math.max(0, S.relEnd - S.t))}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("The run starts from a seed", "任务从一个种子开始"), L("Each launch starts at step 0 with the same seed. The generator is counter-based, so a draw is a function of the seed and its position, and a GPU can jump to any position without drawing everything before it.",
      "每次启动都用同一个种子从第 0 步开始。生成器是基于计数器的，每次抽样只由种子和位置决定，所以一张卡可以直接跳到任意位置，不必把前面的数都抽一遍。")],
    [L("Each GPU draws its own shard", "每张卡抽取自己的分片"), L("Each layer is cut into equal shards, one per GPU, with the last one shorter. All the GPUs draw at once, layer 1 first and then layer 2, and the setting on the left decides which draw each weight gets.",
      "每一层切成等长的分片，一张卡一片，最后一片短一些。所有卡同时抽数，先第 1 层再第 2 层，左边的设置决定每个权重拿哪一次抽样。")],
    [L("The one-GPU run draws in order", "单卡的参照按顺序抽"), L("Next to the job, the same network is created whole on one GPU from the same seed, so weight i of layer 1 gets draw i + 1 and layer 2 starts at draw 129. A weight is green when it got the same draw as there.",
      "在任务旁边，用同一个种子在一张卡上完整地创建同一个网络：第 1 层的第 i 个权重拿第 i + 1 次抽样，第 2 层从第 129 次开始。某个权重和这里拿到同一次抽样，就标成绿色。")],
    [L("Both runs train on the same batches", "两边用同样的 batch 训练"), L("Once the weights exist, both runs take the same batches through the same SGD steps. So if every initial weight matches, the two runs stay equal to the last bit, and if one doesn't, the difference spreads to every weight after one step.",
      "权重建好后，两边拿同样的 batch，走同样的 SGD 步骤。所以初始权重只要全对上，两边就一位不差；只要有一个不同，一步之后差异就扩散到所有权重。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is this run's loss and the dashed line is the one-GPU run's. When they're the same run, the dashed line sits exactly on the blue one. The orange line, on the right axis, is the share of weights that differ from the one-GPU run. A relaunch leaves a gap and the loss starts over. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是这个任务的 loss，虚线是单卡任务的。两边是同一个任务时，虚线正好压在蓝线上。橙线看右轴，是和单卡不同的权重占比。重新启动时曲线断开一段，loss 从头开始。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is a small model that runs live in your browser, and every weight and every draw in it is real. The network has 8 inputs, 16 tanh neurons and 2 outputs, 160 weights and no biases, and learns a fixed random network 32 neurons wide. Each weight is drawn uniformly within 1 ÷ √fan-in, which is the default bound of PyTorch's nn.Linear, from a counter-based generator that turns the seed and a position into one draw, as the Philox generator PyTorch uses on CUDA does. Shards are cut like a flat parameter in FSDP or ZeRO-3, an equal length per GPU rounded up, with the last one shorter. Both runs train with plain SGD at a learning rate of 0.2 on batches of 16, and the loss is averaged over the last 10 steps. The page slows the draws down to 40 per GPU per second so you can watch them land, and a relaunch takes 6 s. Real runs differ in ways that matter. A sequential generator such as the Mersenne Twister has to draw through every position before a shard to reach it. A normal initializer usually makes its values in pairs or in groups of four, so a shard that starts mid-group has to know which member is its own. And runs on different layouts sum their gradients in a different order, so even with identical initial weights their losses drift apart by rounding.",
    "这是一个在浏览器里实时运行的小模型，其中每个权重、每次抽样都是真算出来的。网络有 8 个输入、16 个 tanh 神经元和 2 个输出，一共 160 个权重，不带偏置，学习一个固定的、宽 32 个神经元的随机网络。每个权重在 ±1 ÷ √fan-in 内均匀抽取，这是 PyTorch nn.Linear 默认的范围；生成器基于计数器，把种子和位置变成一次抽样，和 PyTorch 在 CUDA 上用的 Philox 生成器一样。分片按 FSDP 或 ZeRO-3 切扁平参数的方式切：每张卡等长并向上取整，最后一片短一些。两边都用学习率 0.2 的普通 SGD，每个 batch 16 条，loss 取最近 10 步的平均。为了让你看清每次抽样落在哪里，页面把抽样放慢到每张卡每秒 40 个，重新启动要 6 秒。真实情况在几个要紧的地方不同：Mersenne Twister 这类顺序生成器，要把分片之前的位置全抽一遍才能到达；正态初始化通常两个或四个一组地产生数值，分片从一组中间开始时，要知道哪一个才是自己的；不同切法下梯度求和的顺序不同，所以即使初始权重完全一样，loss 也会因为舍入慢慢分开。")
};

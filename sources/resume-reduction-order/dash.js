/* resume-reduction-order · The reference keeps training. The other run forks at the checkpoint.
   The test scores the current batch again after optimizer.step(), with its dropout mask held fixed. */
const X0 = 4900, SAVE = 5000, X1 = 5200, EVERY = 60;
const SEED = { a: 11, b: 34, c: 53, d: 71 };
const AB = [0, 1, 2, 3], AC = [0, 2, 1, 3], WIDTH = 32;
const TENSORS = [
  [L("embed.weight", "embed.weight"), "blue"],
  [L("attn.q_proj.weight", "attn.q_proj.weight"), "amber"],
  [L("mlp.up_proj.weight", "mlp.up_proj.weight"), "green"],
  [L("lm_head.weight", "lm_head.weight"), "orange"],
];
const SIZE = WIDTH * TENSORS.length, F = Math.fround;
const tree = (g, [a, b, c, d]) => F(F(g[a] + g[b]) + F(g[c] + g[d]));
const sq = x => x * x;
const rms = a => Math.sqrt(a.reduce((s, v) => s + sq(v), 0) / a.length);
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function ordered(v) {   // signed distance in representable floats from zero
  f32[0] = v;
  return v < 0 ? -(u32[0] - 0x80000000) : u32[0];
}
function diff(a, b) {
  let count = 0, ulp = 0, delta = 0, norm = 0;
  for (let j = 0; j < a.length; j++) {
    norm += sq(a[j]);
    if (a[j] === b[j]) continue;
    count++;
    delta += sq(a[j] - b[j]);
    ulp = Math.max(ulp, Math.abs(ordered(a[j]) - ordered(b[j])));
  }
  return { count, ulp, rel: Math.sqrt(delta / norm) };
}
const sci = v => v === 0 ? "0" : v >= .01 ? String(+v.toPrecision(3)) : v.toExponential(2).replace(/\.?0+e/, "e");
const pc = v => Math.round(100 * v) + "%";
const fixed = v => v.toFixed(2);
const first = D => D.steps[D.onset - X0];
const near = D => [D.onset - 2, D.onset + 3];
const after = D => [D.onset, X1];
const post = D => D.steps.slice(D.onset - X0);
const peakGap = D => Math.max(...post(D).map(s => s.gap));
const ratio = s => s.b.size / s.a.size;
const zeroes = () => Array(SIZE).fill(0);
const state = () => ({ m: zeroes(), v: zeroes(), w: zeroes(), age: 0, shock: 0 });

// One slice per tensor. A rank's batch and dropout stream can each be replayed independently.
// The masks perturb the local gradients and the measured loss. The batch loss and its response
// to repeated samples and unusually large updates are synthetic. The sums and Adam steps run here.
function step(opt, batch, masks, plan, lr, seen) {
  const local = [], sum = [], update = [];
  opt.age++;
  const scale = lr * Math.sqrt(1 - .999 ** opt.age) / (1 - .9 ** opt.age);
  for (let j = 0; j < SIZE; j++) {
    const parts = AB.map(r => F(batch[r].g[j] + masks[r].g[j] * .16 + opt.w[j] * 5));
    const g = tree(parts, plan);
    local.push(parts);
    sum.push(g);
    opt.m[j] = F(.9 * opt.m[j] + .1 * g);
    opt.v[j] = F(.999 * opt.v[j] + .001 * g * g);
    const u = F(-scale * opt.m[j] / (Math.sqrt(opt.v[j]) + 1e-8));
    update.push(u);
    opt.w[j] = F(opt.w[j] + u);
  }
  const size = rms(update);
  opt.shock = Math.max(opt.shock * .94, .16 * Math.max(0, size / lr - .5));
  const losses = AB.map(r => F(batch[r].loss + masks[r].noise + 3 * opt.w[r] + opt.shock - (seen ? .065 : 0)));
  return { local, sum, update, size, lr, plan, loss: tree(losses, plan) / AB.length };
}

function compare(a, b) {
  // Hold the original pieces fixed for the replay, even when the two live runs have drifted.
  const replay = a.local.map(g => tree(g, b.plan));
  const rows = TENSORS.map(([name], t) => {
    const slice = v => v.slice(t * WIDTH, (t + 1) * WIDTH);
    return { name, grad: diff(slice(a.sum), slice(b.sum)), update: diff(slice(a.update), slice(b.update)) };
  });
  return { a, b, rows, replay, changed: diff(a.sum, replay).count,
    local: diff(a.local.flat(), b.local.flat()), reduced: diff(a.sum, b.sum),
    gap: Math.abs(b.loss - a.loss) / a.loss };
}

function resumeTest(k) {
  const R = makeRng(SEED[k]), noise = () => R() + R() + R() - 1.5;
  const orig = state(), resume = state(), batches = [], streams = [], steps = [];
  for (let x = X0; x <= X1; x++) {
    const i = x - X0, active = x > SAVE;
    const level = 2.14 - .00012 * i + .038 * noise();
    batches.push(AB.map(() => ({ loss: level + .02 * noise(), g: Array.from({ length: SIZE }, noise) })));
    streams.push(AB.map(() => ({ noise: .009 * noise(), g: Array.from({ length: SIZE }, noise) })));
    const cursor = active && k === "c" ? i - EVERY : i;
    const rng = active && k === "a" ? i - (SAVE + 1 - X0) : i;
    const plan = active && k === "b" ? AC : AB;
    if (x === SAVE + 1 && k === "d") Object.assign(resume, { m: zeroes(), v: zeroes(), age: 0 });
    const seen = active && X0 + cursor <= SAVE;
    const lr = 1e-4 * (1 + Math.cos(Math.PI * x / (2 * SAVE)));
    const a = step(orig, batches[i], streams[i], AB, lr, false);
    const b = step(resume, batches[cursor], streams[rng], plan, lr, seen);
    const matches = streams[rng].filter((m, r) => m === streams[i][r]).length;
    steps.push({ ...compare(a, b), x, matches, overlap: +(i === cursor), seen: +seen, batchStep: X0 + cursor });
  }
  const fail = steps.find(s => s.x === SAVE + 1 && s.a.loss !== s.b.loss);
  const onset = fail && fail.x;
  return { k, steps, onset, firing: [[onset, onset]],
    marks: [{ x: SAVE, kind: "resume", label: L("checkpoint saved · resume on new hosts", "保存 checkpoint，换机恢复") }] };
}

// Zero gets its own baseline below the measured log values. Keep the same scale across incidents.
const OFFSET = 12;
const logGap = v => v ? Math.log10(v) + OFFSET : 0;
function tick(v) {
  if (!v) return "0";
  const e = v - OFFSET;
  return Number.isInteger(e) ? (e === 0 ? "1" : "1e" + e) : sci(10 ** e);
}
const line = (D, label, color, read, dash = false) => ({ label, color, ys: D.steps.map(read), dash, w: 1.7 });
const runs = (D, read) => [
  line(D, L("original", "原任务"), "blue", s => read(s.a)),
  line(D, L("resumed", "恢复后"), "orange", s => read(s.b), true),
];

const spike = {
  text: L("The first update is several times larger than the original", "恢复后的第一次更新比原来大好几倍"),
  panel: "update", at: near,
  read(D) {
    const s = first(D), factor = ratio(s);
    return { ok: factor > 3, text: L(`Update RMS is ${factor.toFixed(1)}× the original.`, `更新量的均方根是原来的 ${factor.toFixed(1)} 倍。`) };
  },
};
function rate(jump) {
  return {
    text: jump ? L("The learning rate jumps on resume", "恢复时学习率突然升高") : L("The learning rates still match", "两边的学习率仍然一致"),
    panel: "lr", at: near,
    read(D) {
      const { a, b } = first(D);
      return { ok: jump ? b.lr > 1.5 * a.lr : a.lr === b.lr,
        text: a.lr === b.lr ? L(`Both learning rates are ${sci(a.lr)}.`, `两边的学习率都是 ${sci(a.lr)}。`)
          : L(`The rate changed from ${sci(a.lr)} to ${sci(b.lr)}.`, `学习率从 ${sci(a.lr)} 变成了 ${sci(b.lr)}。`) };
    },
  };
}

const DASH = {
  lede: L("Can you trust the first update on new machines? The original run kept training while a second run loaded its checkpoint. Both scored each batch again after the update. Hover to line up the steps, switch from loss to gradients, or click a step to compare tensors. Pick a suspect and test its predictions.",
    "换了机器，恢复后的第一次更新还能信吗？原任务继续训练，新机器从同一份 checkpoint 接着跑。两边每次更新后，都用刚才的 batch 再算一遍 loss。悬停可对齐各面板的步数，切到梯度看差异，也可以点某一步逐个对比张量。挑一个可疑的原因，看看数据是否支持它。"),
  x: { from: X0, to: X1, name: L("step", "步") },
  incidents: Object.keys(SEED).map((k, i) => ({ k, name: L(`Incident ${i + 1}`, `事故 ${i + 1}`) })),
  data: resumeTest,
  cause: { a: "rng", b: "order", c: "loader", d: "adam" },
  status: [L("FAILED", "检查失败"), L("Zoom to the alert", "放大到告警处")],
  alertView: D => [D.onset - 6, D.onset + 12],
  alert: D => L(`<b>test_resume_bitwise</b> failed at step ${D.onset}. Post-update loss differs from the original run at the bit level.`,
    `<b>test_resume_bitwise</b> 在第 ${D.onset} 步失败。更新后的 loss 与原任务未能逐位匹配。`),
  marks: { resume: ["amber", L("resume", "恢复训练")] },
  panels: [
    { k: "gap", title: L("Relative difference (log scale)", "相对差异（对数刻度）"), wide: true, h: 158, alert: true,
      fmt: tick, y: { min: 0, max: OFFSET, int: true },
      split: [["loss", L("Loss", "Loss")], ["grad", L("Gradients", "梯度")], ["tensors", L("Updates by tensor", "按张量看更新")]],
      series(D, split) {
        if (split === "grad") return [
          line(D, L("before all-reduce", "all-reduce 前"), "amber", s => logGap(s.local.rel)),
          line(D, L("after all-reduce", "all-reduce 后"), "orange", s => logGap(s.reduced.rel), true),
        ];
        if (split === "tensors") return TENSORS.map(([name, color], j) => line(D, name, color, s => logGap(s.rows[j].update.rel)));
        return [line(D, L("loss", "loss"), "red", s => logGap(s.gap))];
      } },
    { k: "loss", title: L("Post-update loss (nats/token)", "更新后 loss（nats/token）"), fmt: v => v.toFixed(3),
      series: D => runs(D, a => a.loss) },
    { k: "update", title: L("Update RMS (×10⁻⁵)", "更新量均方根（×10⁻⁵）"), fmt: fixed, y: { min: 0 },
      series: D => runs(D, a => a.size * 1e5) },
    { k: "ids", title: L("Sample ID overlap (%)", "样本 ID 重合率（%）"), fmt: pc, y: { min: 0, max: 1 },
      series: D => [line(D, L("same step", "与原任务同一步重合"), "blue", s => s.overlap),
        line(D, L("seen before resume", "恢复前已见过"), "orange", s => s.seen)] },
    { k: "rng", title: L("Dropout RNG matches (ranks)", "dropout RNG 一致的 rank 数"), fmt: String, y: { min: 0, max: AB.length, int: true },
      series: D => [line(D, L("matching ranks", "状态一致的 rank"), "green", s => s.matches)] },
    { k: "replay", title: L("All-reduce replay · mismatches (%)", "重放 all-reduce · 不一致率（%）"), fmt: pc, y: { min: 0, max: 1 },
      series: D => [line(D, L("different sums", "求和结果不同"), "orange", s => s.changed / s.replay.length)] },
    { k: "lr", title: L("Learning rate (×10⁻⁴)", "学习率（×10⁻⁴）"), fmt: fixed, y: { min: 0 },
      series: D => runs(D, a => a.lr * 1e4) },
  ],

  inspectCap: L("FP32 tensor comparison", "FP32 张量逐位对比"),
  inspectHint: L("Click a step to see which updates differ and replay both sums on the original gradients.", "点任一步可以查看哪些张量的更新不同，并用原任务的局部梯度重放两次求和。"),
  inspect(D, x) {
    const s = D.steps[x - X0], { a, b, rows } = s;
    const j = Math.max(0, s.replay.findIndex((v, i) => v !== a.sum[i]));
    const order = plan => plan.map(r => "ABCD"[r]).join("").replace(/(.)(.)(.)(.)/, "($1+$2) + ($3+$4)");
    const num = v => v.toPrecision(9);
    const changed = rows.filter(r => r.update.count).length;
    const cells = values => values.map(v => `<td class="mono">${v}</td>`).join("");
    const head = [L("tensor", "张量"), L("sums changed", "梯度和不同"), L("updates changed", "更新不同"), L("max ULP", "最大 ULP"), L("relative L2", "相对 L2")];
    const detail = L(`Counts show how many of the ${WIDTH} sampled elements differ. The last two columns measure the update. One ULP is one step between adjacent FP32 values. A sign change can span many such steps.`,
      `每个张量抽查 ${WIDTH} 个元素，分别统计梯度求和与更新量有多少个元素不同。后两列比较更新量。相邻的 FP32 数相差一个 ULP，跨过零时，间隔数可能很大。`);
    return {
      title: L(`Step ${x} · Updates differ in ${changed} of ${rows.length} tensors`, `第 ${x} 步 · ${rows.length} 个张量中有 ${changed} 个更新不同`),
      html: `<div class="lg"><span><i class="sw blue"></i>${L("Original loss", "原任务 loss")}<b>${num(a.loss)}</b></span>` +
        `<span><i class="sw orange"></i>${L("Resumed loss", "恢复后 loss")}<b>${num(b.loss)}</b></span></div>` +
        `<div style="overflow-x:auto"><table style="white-space:nowrap"><thead><tr>${head.map(t => `<th>${t}</th>`).join("")}</tr></thead><tbody>` +
        rows.map(r => `<tr${r.update.count ? ' class="hl"' : ""}>${cells([r.name, r.grad.count, r.update.count, r.update.ulp.toLocaleString("en-US"), sci(r.update.rel)])}</tr>`).join("") +
        `</tbody></table></div><p class="hint">${detail}</p>` +
        `<p class="peek-h">${L("All-reduce replay on the original inputs", "用原任务的输入重放 all-reduce")} · <code>${rows[Math.floor(j / WIDTH)].name}[${j % WIDTH}]</code></p>` +
        `<div class="lg">${a.local[j].map((v, i) => `<span>${"ABCD"[i]}<b>${num(v)}</b></span>`).join("")}</div>` +
        `<div class="lg"><span><i class="sw blue"></i>${L("Original", "原任务")}<b>${order(a.plan)} = ${num(a.sum[j])}</b></span>` +
        `<span><i class="sw orange"></i>${L("Resumed", "恢复后")}<b>${order(b.plan)} = ${num(s.replay[j])}</b></span></div>`,
    };
  },

  hypotheses: [
    { k: "loader", name: L("The loader went back to an earlier batch", "数据加载器退回到了之前的 batch"), checks: [
      { text: L("The first batch contains samples seen before the checkpoint", "恢复后的第一批样本在保存 checkpoint 前就用过"),
        panel: "ids", at: near, read(D) {
          const f = first(D).seen;
          return { ok: f > 0, text: L(`${pc(f)} of the first batch had already been used.`, `恢复后的第一批里，${pc(f)} 的样本之前用过。`) };
        } },
      { text: L("Loss averages well below the original as batches repeat", "重读这段数据时，平均 loss 明显低于原任务"),
        panel: "loss", at: D => [D.onset, D.onset + EVERY - 1], read(D) {
          const steps = post(D).slice(0, EVERY);
          const mean = key => steps.reduce((sum, s) => sum + s[key].loss, 0) / steps.length;
          const a = mean("a"), b = mean("b");
          return { ok: b < .98 * a, text: L(`Over ${steps.length} steps, loss averages ${fixed(b)} against the original ${fixed(a)}.`,
            `恢复后前 ${steps.length} 步的平均 loss 为 ${fixed(b)}，原任务为 ${fixed(a)}。`) };
        } },
    ] },
    { k: "adam", name: L("Adam lost its moving averages", "Adam 的一阶、二阶矩被清零了"), checks: [
      { text: L("The first summed gradient still matches", "第一次求和后的梯度仍然一致"), panel: "gap", split: "grad", at: near,
        read(D) {
          const v = first(D).reduced.rel;
          return { ok: !v, text: L(`The relative gap after all-reduce is ${sci(v)}.`, `all-reduce 后的梯度相对差异为 ${sci(v)}。`) };
        } },
      spike, rate(false),
    ] },
    { k: "order", name: L("The new hosts added gradients in a different order", "新机器换了梯度求和顺序"), checks: [
      { text: L("The first gradients match locally but differ after all-reduce", "第一步局部梯度一致，all-reduce 后才有差异"), panel: "gap", split: "grad", at: near,
        read(D) {
          const s = first(D);
          return { ok: !s.local.count && s.reduced.count > 0,
            text: L(`The gap is ${sci(s.local.rel)} before and ${sci(s.reduced.rel)} after the sum.`, `求和前相对差异为 ${sci(s.local.rel)}，求和后为 ${sci(s.reduced.rel)}。`) };
        } },
      { text: L("Replaying the same inputs through both plans changes some sums", "用相同的输入重放两种求和方案，部分结果不同"), panel: "replay", at: near,
        read(D) {
          const s = first(D);
          return { ok: s.changed > 0, text: L(`${pc(s.changed / s.replay.length)} of sums differ on replay.`, `重放后，${pc(s.changed / s.replay.length)} 的求和结果不同。`) };
        } },
      { text: L("The relative loss gap stays below one part per million", "loss 相对差异始终小于百万分之一"), panel: "gap", split: "loss", at: after,
        read(D) {
          const v = peakGap(D);
          return { ok: v < 1e-6, text: L(`The relative loss gap peaks at ${sci(v)}.`, `loss 相对差异最大为 ${sci(v)}。`) };
        } },
    ] },
    { k: "lr", name: L("The scheduler restarted at a higher rate", "重启后学习率跳高了"), checks: [rate(true), spike] },
    { k: "rng", name: L("Dropout lost its random state", "没恢复 dropout 的随机数状态"), checks: [
      { text: L("The first batch still has the same sample IDs", "恢复后第一批的样本 ID 仍然一致"), panel: "ids", at: near,
        read(D) {
          const f = first(D).overlap;
          return { ok: f === 1, text: L(`${pc(f)} of sample IDs match at step ${D.onset}.`, `第 ${D.onset} 步有 ${pc(f)} 的样本 ID 一致。`) };
        } },
      { text: L("The random streams disagree before dropout runs", "做 dropout 前，随机数状态就不同了"), panel: "rng", at: near,
        read(D) {
          const s = first(D), n = s.a.plan.length;
          return { ok: s.matches < n, text: L(`RNG states match on ${s.matches} of ${n} ranks.`, `${n} 个 rank 中有 ${s.matches} 个 RNG 状态一致。`) };
        } },
      { text: L("The gradients already differ on the workers", "各个 rank 上的局部梯度已经不同"), panel: "gap", split: "grad", at: near,
        read(D) {
          const v = first(D).local.rel;
          return { ok: v > 0, text: L(`The local gradient gap is ${sci(v)}.`, `局部梯度的相对差异为 ${sci(v)}。`) };
        } },
    ] },
  ],

  solved(D) {
    const s = first(D), n = s.a.plan.length;
    switch (DASH.cause[D.k]) {
      case "order":
        return L(`All ${n} ranks produced identical local gradients across runs. The new hosts paired A with C instead of B, and FP32 rounds after each addition. That changed ${s.changed} of ${s.replay.length} sums on replay. The relative loss gap peaked at ${sci(peakGap(D))} in this window. This is expected rounding. If you need an exact replay, fix the pairing by rank for both gradients and loss. The replay panel should then show no differences and the first updates should match.`,
          `${n} 个 rank 各自算出的局部梯度都和原任务逐位一致。换机后，A 先跟 C 相加，原来则先跟 B 相加。FP32 每加一次就舍入一次，重放时 ${s.replay.length} 个和里有 ${s.changed} 个变了。这段时间里 loss 相对差异最大为 ${sci(peakGap(D))}，属于正常的舍入差异。如果要求逐位复现，梯度和 loss 求和时都按 rank 固定配对。重放面板上的差异应该归零，第一次更新也会一致。`);
      case "rng":
        return L(`The batch matched, but all ${n - s.matches} ranks restarted their dropout streams. Different masks changed the local gradients by ${pc(s.local.rel)} before any rank sent a value. Save each rank’s RNG state and restore it before the next forward pass. All ${n} ranks should match and the first local gradient gap should vanish.`,
          `batch 相同，但 ${n - s.matches} 个 rank 的随机数序列都从头开始了。dropout 掩码变了，还没开始通信，局部梯度就已经相差 ${pc(s.local.rel)}。保存每个 rank 的 RNG 状态，在下一次前向计算前恢复。这样 ${n} 个 rank 的状态就会全部对上，第一步的局部梯度差异也会归零。`);
      case "loader": {
        const count = post(D).filter(v => v.seen).length;
        return L(`Step ${s.x} read the batch from step ${s.batchStep}. The loader started ${count} batches back, so loss dipped as the model saw familiar samples. Save the position after the last batch training consumed and resume there. The first batch should match the original step, with no repeated IDs or dip in loss.`,
          `第 ${s.x} 步读到的是第 ${s.batchStep} 步的 batch。数据加载器往回退了 ${count} 批，模型又见到了学过的样本，loss 因而偏低。保存训练实际用完最后一批时的位置，从那里继续读。恢复后第一批的 ID 应该和原任务同一步对上，旧样本不再重复，loss 也不会下探。`);
      }
      case "adam":
        return L(`The summed gradient matched at step ${s.x}, but Adam started with empty moving averages and a fresh step counter. At the same learning rate, the first update was ${ratio(s).toFixed(1)}× as large. Restore Adam’s moments and step counter with the weights. The update curves should overlap again and the loss spike should disappear.`,
          `第 ${s.x} 步求和后的梯度一致，但 Adam 的一阶矩、二阶矩和步数都从头算起。学习率没变，第一次更新却是原来的 ${ratio(s).toFixed(1)} 倍。加载权重时一起恢复 Adam 的矩估计和步数，两条更新量曲线就应该再次重合，loss 尖峰也会消失。`);
    }
  },

  how: [
    [L("When was loss measured?", "loss 是什么时候算的？"),
      L("A training step usually logs loss before it changes the weights. This test scores the same batch again with the same mask after the update, so it can catch a bad update right away.",
        "训练日志里的 loss 通常在更新权重之前就算好了。这里的测试在更新后用同一批数据、同一份掩码再算一次，第一步更新有问题，当场就能看到。")],
    [L("How far apart are the runs?", "两次运行差多少？"),
      L("Overlapping curves can hide a small difference. The top chart divides the size of the difference by the original value, using L2 norms for tensors. The log scale gives exact matches a separate line at zero.",
        "曲线重合时，微小差异很容易被盖住。顶图把差值的大小除以原值的大小，张量按 L2 范数算。纵轴用对数刻度，底部单列的零表示逐位一致。")],
    [L("Start at the checkpoint", "从 checkpoint 往后看"),
      L("The runs share their history up to the marker. Once weights drift, later gradients can differ even on identical inputs. Zoom in on the first step after the mark to see where the gap started.",
        "标记之前两边共用一段训练记录。权重一旦有了偏差，后面即便输入相同，梯度也可能不同。放大标记后的第一步，才能看清差异最早出现在哪儿。")],
    [L("Which inputs match?", "哪些输入能对上？"),
      L("One overlap line compares sample IDs at the same step. The other counts samples the job saw before it resumed. Dropout draws from a separate random stream on each rank, so compare those states too.",
        "样本面板的一条线对比同一步的 ID，另一条线看有多少样本在恢复之前就见过。每个 rank 做 dropout 时还要各自抽随机数，所以随机数状态也要分开比。")],
    [L("Replay a sum", "重放一次求和"),
      L("The replay panel takes the original workers’ gradients and sums them with each run’s plan. That holds the inputs fixed. Click a step to see the pairs and the result for one element.",
        "重放面板取原任务各个 rank 的局部梯度，分别按两边的方案求和。这样输入完全相同。点某一步，就能看到一个元素在两边的配对和求和结果。")],
    [L("How big was the update?", "更新了多少？"),
      L("Update RMS measures how far a typical weight moved. Even when the gradient matches, the update depends on the learning rate and what the optimizer remembers from earlier steps.",
        "更新量的均方根反映一个权重通常移动多少。即使梯度一致，更新量还取决于学习率和优化器记下的历史信息。")],
  ],
  fine: L(`Simulated case. Each of ${AB.length} ranks contributes FP32 values for ${WIDTH} elements per tensor. The same tree sums gradients and loss. The model uses Adam with a short history, unique batches and a separate dropout stream per rank. It approximates mask effects, the benefit of seeing a batch again and the loss penalty for large updates. It leaves out kernel changes and long-term drift.`,
    `模拟案例。每个张量抽取 ${WIDTH} 个元素，${AB.length} 个 rank 用 FP32 计算，梯度和 loss 用同一棵树求和。Adam 只模拟一小段历史。原任务的 batch 互不重复，各 rank 的 dropout 随机数流独立。模型近似模拟了掩码变化、重复学习和大幅更新对 loss 的影响，未考虑 kernel 变化和长期漂移。`),
};

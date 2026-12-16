/* sharded-initialization · both runs train on the same batches. The trace records each
   shard's seed and draw range at init, then saves both models before each SGD update. */
const DIN = 8, HID = 16, DOUT = 2, SZ = [DIN * HID, HID * DOUT], TOTAL = SZ[0] + SZ[1], FAN = [DIN, HID], TW = 32;   // teacher width
const OLD = 4, NEW = 8, LAST = 400, LR = .2, BATCH = 16, SMOOTH = 10, LIMIT = .10;
const NAMES = [L("fc1", "fc1"), L("fc2", "fc2")];
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const std = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const f2 = v => v.toFixed(2), f3 = v => v.toFixed(3);
const count = a => new Set(a).size;

/* the counter-based generator: one uniform draw for (stream, position), with no state to carry */
function draw(s, i) {
  let h = Math.imul((s ^ 0x9E3779B9) >>> 0, 0x85EBCA6B) ^ Math.imul((i + 0x632BE5AB) >>> 0, 0xC2B2AE35);
  h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* Matrices are stored [input, output], so a contiguous shard holds complete input rows.
   The reference skips ahead to each slice, exactly as a single worker would. */
function initialize(seed, n, mode) {
  const W = new Float64Array(TOTAL);
  const layers = SZ.map((size, l) => {
    const base = l ? SZ[0] : 0, width = size / n;
    const fan = mode === "local" ? FAN[l] / n : FAN[l];
    const rows = Array.from({ length: n }, (_, rank) => {
      const start = rank * width, offset = base + start;
      const stream = mode === "rank" ? seed + rank : seed;
      const pos = mode === "rank" || mode === "repeat" ? base : offset;
      const writes = mode === "skip" && l === 1 ? 0 : width;
      for (let j = 0; j < writes; j++) W[offset + j] = (2 * draw(stream, pos + j) - 1) / Math.sqrt(fan);
      return { rank, start, offset, width, stream, pos, writes };
    });
    return { rows, fan, writes: rows.reduce((s, r) => s + r.writes, 0) };
  });
  return { W, layers, n, loss: [], grad: { all: [], fc1: [], fc2: [] }, weights: [], batchLoss: [] };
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
    for (let k = 0; k < HID; k++) { let z = 0; for (let d = 0; d < DIN; d++) z += W[d * HID + k] * x[d]; h[k] = Math.tanh(z); }
    for (let o = 0; o < DOUT; o++) { let s = 0; for (let k = 0; k < HID; k++) s += W[SZ[0] + k * DOUT + o] * h[k]; y[o] = s; }
    for (let o = 0; o < DOUT; o++) {
      const e = y[o] - t[o], dy = 2 * e / (BATCH * DOUT); loss += e * e / (BATCH * DOUT);
      for (let k = 0; k < HID; k++) {
        g[SZ[0] + k * DOUT + o] += dy * h[k];
        const dz = dy * W[SZ[0] + k * DOUT + o] * (1 - h[k] * h[k]);
        for (let d = 0; d < DIN; d++) g[d * HID + k] += dz * x[d];
      }
    }
  }
  for (let i = 0; i < TOTAL; i++) W[i] -= LR * g[i];
  const norm = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0));
  const fc1 = norm(g.subarray(0, SZ[0])), fc2 = norm(g.subarray(SZ[0]));
  return [loss, { all: Math.hypot(fc1, fc2), fc1, fc2 }];
}

const CASES = {
  a: { mode: "repeat", seed: 39 }, b: { mode: "rank", seed: 19 },
  c: { mode: "local", seed: 14 }, d: { mode: "skip", seed: 33 },
};
const TAIL = 50;
const sliceOf = (weights, r) => weights.subarray(r.offset, r.offset + r.width);
function checksum(values) {
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/* Cut the reference into the NEW slices before comparing, regardless of who owned them. */
function audit(layer, run, ref) {
  const rows = layer.rows;
  for (const r of rows) {
    r.hash = checksum(sliceOf(run.W, r));
    r.refHash = checksum(sliceOf(ref.W, r));
  }
  layer.unique = count(rows.map(r => r.hash));
  layer.matches = rows.filter(r => r.hash === r.refHash).length;
  layer.seeds = count(rows.filter(r => r.writes).map(r => r.stream));
  layer.starts = count(rows.filter(r => r.writes).map(r => r.pos));
}

function train(k) {
  const { mode, seed } = CASES[k];
  const R = makeRng(seed), ref = initialize(seed, OLD, "global"), run = initialize(seed, NEW, mode);
  const D = { k, seed, ref, run, gap: [], limit: LIMIT, onset: null, firing: [], marks: [] };
  run.layers.forEach(layer => audit(layer, run, ref));
  D.marks.push({ x: 0, kind: "init", label: L(`Initialize on ${run.n} GPUs · seed ${seed}`, `${run.n} 卡初始化 · seed ${seed}`) });
  for (let x = 0; x <= LAST; x++) {
    const xs = [], ts = [];
    for (let b = 0; b < BATCH; b++) {
      const input = Float64Array.from({ length: DIN }, () => 3.4 * (R() - .5)), target = new Float64Array(DOUT);
      teacher(input, target);
      xs.push(input); ts.push(target);
    }
    [ref, run].forEach(model => {
      model.weights.push(model.W.slice());
      const [loss, grad] = sgd(model.W, xs, ts);
      model.batchLoss.push(loss);
      model.loss.push(mean(model.batchLoss.slice(-SMOOTH)));
      for (const key of Object.keys(grad)) model.grad[key].push(grad[key]);
    });
    const gap = Math.abs(run.loss[x] - ref.loss[x]);
    D.gap.push(gap);
    if (gap > D.limit) {
      const last = D.firing[D.firing.length - 1];
      if (D.onset === null) D.onset = x;
      if (last && last[1] === x - 1) last[1] = x;
      else D.firing.push([x, x]);
    }
  }
  D.ratios = SZ.map((size, l) => {
    const start = l ? SZ[0] : 0, spread = W => std(W.subarray(start, start + size));
    return run.weights.map((W, x) => spread(W) / spread(ref.weights[x]));
  });
  return D;
}

/* The init trace stays attached to the run. A dashed second line keeps both colours
   visible when two counts agree. */
const held = v => Array(LAST + 1).fill(v);
const pair = (D, values) => [
  { label: L(`Reference · ${D.ref.n} GPUs`, `参照 · ${D.ref.n} 卡`), color: "blue", ys: values(D.ref), w: 1.8 },
  { label: L(`New · ${D.run.n} GPUs`, `新切法 · ${D.run.n} 卡`), color: "orange", ys: values(D.run), w: 1.6 },
];
const byLayer = get => NAMES.map((label, l) => ({
  label, color: l ? "ink2" : "blue", dash: !!l, w: 2, ys: get(l),
}));
const first = D => [D.onset, D.onset + SMOOTH];
const late = () => [LAST - TAIL + 1, LAST];
const integer = v => String(Math.round(v));
const ratio = v => f2(v) + "×";
const counts = { min: 0, max: NEW + 1, int: true };

function shardTable(D, x, layer, l) {
  const { run, ref } = D;
  const headings = [L("rank", "rank"), L("Weights", "权重位置"), L("Init seed", "初始 seed"),
    L("Draws", "抽样序号"), L(`Std at step ${x}`, `第 ${x} 步标准差`), L("Init checksum", "初始校验和"), L("Ref at init", "参照初始值"), L("Match?", "一致？")];
  const range = (start, width) => `${start + 1}–${start + width}`;
  const rows = layer.rows.map(r => {
    const values = sliceOf(run.weights[x], r), hash = checksum(sliceOf(run.weights[0], r)), expected = checksum(sliceOf(ref.weights[0], r));   // checksums at init, as on the panel; std at the pinned step
    const same = hash === expected, repeat = layer.rows.some(t => t.rank !== r.rank && checksum(sliceOf(run.weights[0], t)) === hash);
    const cells = [r.rank, range(r.start, r.width), r.writes ? r.stream : L("none", "无"),
      r.writes ? range(r.pos, r.width) : L("none", "无"), f3(std(values)), hash, expected,
      same ? L("yes", "是") : L("no", "否")];
    return `<tr${repeat && !same ? ' class="hl"' : ""}>` +
      cells.map(v => `<td class="mono">${v}</td>`).join("") + "</tr>";
  }).join("");
  const name = NAMES[l], start = layer.rows[0].offset, end = start + SZ[l];
  const summary = L(`${name}.weight · ${layer.writes} of ${SZ[l]} weights initialized · reference draws ${range(start, SZ[l])}`,
    `${name}.weight · 初始化写入 ${layer.writes}/${SZ[l]} 个权重 · 参照用第 ${range(start, SZ[l])} 次抽样`);
  const current = f3(std(run.weights[x].subarray(start, end))), original = f3(std(ref.weights[x].subarray(start, end)));
  const scale = L(`The full tensor has ${FAN[l]} inputs. Its standard deviation at step ${x} is ${current} in the new run and ${original} in the reference.`,
    `完整张量有 ${FAN[l]} 个输入。第 ${x} 步，整层权重的标准差在新切法下是 ${current}，参照是 ${original}。`);
  return `<details${l === 0 || !layer.writes ? " open" : ""} style="margin-top:10px">
    <summary style="cursor:pointer;color:var(--blue-ink);font-size:13px;font-weight:650">${summary}</summary>
    <div style="overflow-x:auto"><table style="max-width:none;white-space:nowrap"><thead><tr>${headings.map(h => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody></table></div><p class="hint">${scale}</p></details>`;
}

function starts(perRank) {
  return {
    text: perRank ? L("Each rank starts at the same draw number with its own seed", "各 rank 的起始抽样序号相同，但 seed 各不相同")
      : L("Every rank starts at the same draw number with the same seed", "各 rank 的 seed 和起始抽样序号都一样"),
    panel: "rng", at: first,
    read(D) {
      const { seeds, starts } = D.run.layers[0];
      return { ok: seeds === (perRank ? D.run.n : 1) && starts === 1,
        text: L(`Ranks use ${seeds} seed${seeds === 1 ? "" : "s"} and ${starts} starting position${starts === 1 ? "" : "s"}.`,
          `fc1 的 ${D.run.n} 个 rank 用了 ${seeds} 个 seed，起始抽样序号有 ${starts} 种。`) };
    },
  };
}

function matching(text, expected) {
  return { text, panel: "hash", split: "matches", at: first,
    read(D) {
      const [a, b] = D.run.layers.map(t => t.matches);
      return { ok: expected(a, b, D.run.n),
        text: L(`The runs agree on ${a}/${D.run.n} shards in fc1 and ${b}/${D.run.n} in fc2.`,
          `每层 ${D.run.n} 个 shard，fc1 有 ${a} 片和参照一致，fc2 有 ${b} 片。`) };
    },
  };
}
const secondOnly = matching(L("Only the second layer differs at init", "初始化时只有第二层和参照不同"),
  (a, b, n) => a === n && b === 0);

function coverage(skip) {
  return {
    text: skip ? L("The initializer writes all of fc1 and none of fc2", "初始化时写满了 fc1，fc2 一处都没写")
      : L("The initializer still fills both layers", "两层都写满了初始值"),
    panel: "writes", at: first,
    read(D) {
      const [a, b] = D.run.layers.map((layer, l) => 100 * layer.writes / SZ[l]);
      return { ok: a === 100 && b === (skip ? 0 : 100),
        text: L(`Init filled ${a}% of fc1 and ${b}% of fc2.`, `初始化时，fc1 写了 ${a}%，fc2 写了 ${b}%。`) };
    },
  };
}

const DASH = {
  lede: L(`You kept the seed and split the weights across more GPUs. Why did the loss change? Hover to compare the runs at the same step. Switch the checksum panel from distinct values to matches, or click a step to see which draws filled each shard. Pick a suspect and check its predictions.`,
    "seed 没变，只换了权重的切法，为什么 loss 变了？鼠标悬停就能对照同一步的两次训练。校验和面板可以切换，看有多少种不同的值，又有多少片和参照一致。点任意一步，还能查每个 shard 用了哪几次抽样。挑个嫌疑原因，看看它能否解释这些读数。"),
  x: { from: 0, to: LAST, name: L("step", "步") },
  incidents: Object.keys(CASES).map((k, i) => ({ k, name: L(`Incident ${i + 1}`, `事故 ${i + 1}`) })),
  data: train,
  cause: { a: "restart", b: "rank", c: "fan", d: "missing" },
  alert: D => L(`<b>same_seed_loss_mismatch</b> fired at step ${D.onset}. The absolute gap in training loss exceeded ${f2(D.limit)} MSE on the same batch.`,
    `<b>same_seed_loss_mismatch</b> 在第 ${D.onset} 步触发。同一个 batch 上，两次训练的 loss 相差超过 ${f2(D.limit)}（均方误差）。`),
  marks: { init: ["ink3", L("Initialization", "初始化")] },
  panels: [
    { k: "loss", wide: true, h: 160, title: L(`Training loss (MSE, ${SMOOTH}-step mean)`, `训练 loss（均方误差，最近 ${SMOOTH} 步均值）`),
      y: { min: 0 }, fmt: f3, series: D => pair(D, model => model.loss) },
    { k: "gap", title: L("Absolute loss gap (MSE)", "loss 差的绝对值（均方误差）"), alert: true, y: { min: 0 }, fmt: f3,
      series: D => [{ label: L("Gap", "差值"), color: "red", ys: D.gap }],
      lines: D => [{ y: D.limit, label: L(`Tolerance ${f2(D.limit)}`, `容差 ${f2(D.limit)}`) }] },
    { k: "grad", title: L("Grad norm (L2)", "梯度范数（L2）"), y: { min: 0 }, fmt: f2,
      split: [["all", L("All", "全部")], ["fc1", NAMES[0]], ["fc2", NAMES[1]]],
      series: (D, s) => pair(D, model => model.grad[s]) },
    { k: "hash", title: L("Init checksums", "初始校验和"), y: counts, fmt: integer,
      split: [["unique", L("Distinct", "不同值")], ["matches", L("Matches", "与参照一致")]],
      series: (D, s) => byLayer(l => held(D.run.layers[l][s])) },
    { k: "rng", title: L("fc1 at init (distinct counts)", "fc1 初始化（去重计数）"), y: counts, fmt: integer,
      series: D => [
        { label: L("Seeds", "seed 数"), color: "blue", ys: held(D.run.layers[0].seeds), w: 2 },
        { label: L("Starting draws", "起始抽样序号"), color: "ink2", ys: held(D.run.layers[0].starts), dash: true, w: 2 },
      ] },
    { k: "std", title: L("Weight std ÷ ref", "权重标准差 ÷ 参照"), y: { min: 0, max: 1.2 }, fmt: ratio,
      split: [["init", L("Init", "初始")], ["step", L("At step", "逐步")]],
      series: (D, s) => byLayer(l => s === "step" ? D.ratios[l] : held(D.ratios[l][0])) },
    { k: "writes", title: L("Weights written at init (%)", "初始化写入比例（%）"), y: { min: 0, max: 1.25 },
      fmt: v => Math.round(v * 100) + "%", series: D => byLayer(l => held(D.run.layers[l].writes / SZ[l])) },
  ],
  inspectCap: L("Shard comparison", "逐片对照"),
  inspectHint: L("Click a step to compare each shard with the same slice of the reference. The first point shows the weights before training.",
    "点任意一步，把每个 shard 和参照里的同一段权重对照。最左端是训练前的初始值。"),
  inspect(D, x) {
    return {
      title: L(`Step ${x} · before the update · ${D.run.n} shards per tensor`, `第 ${x} 步 · 更新前 · 每个张量分成 ${D.run.n} 片`),
      html: `<p class="hint">${L(`Seed, draw numbers and checksums come from initialization, as on the checksum panel; the standard deviation uses the weights at step ${x}. The reference is cut at the same positions for comparison.`,
        `seed、抽样序号和校验和都取自初始化，和校验和面板一致；标准差用第 ${x} 步的权重计算。参照也按新切法切好，再逐片对比。`)}</p>` +
        D.run.layers.map((layer, l) => shardTable(D, x, layer, l)).join(""),
    };
  },

  hypotheses: [
    { k: "restart", name: L("Every rank restarted the generator at the seed", "每个 rank 都从同一个 seed 重新开始抽样"), checks: [
      { text: L("All shards of the first layer have the same checksum", "第一层各个 shard 的校验和都一样"),
        panel: "hash", split: "unique", at: first,
        read(D) {
          const n = D.run.layers[0].unique;
          return { ok: n === 1, text: L(`The ${D.run.n} fc1 shards have ${n} distinct checksum${n === 1 ? "" : "s"}.`,
            `fc1 的 ${D.run.n} 个 shard 有 ${n} 种校验和。`) };
        } },
      starts(false),
    ] },
    { k: "fan", name: L("The initializer counted only the inputs on this GPU", "算 fan-in 时只数了本卡的输入"), checks: [
      { text: L(`In each layer the standard deviation grows by a factor of √${NEW}`, `两层的初始权重标准差都变成参照的 √${NEW} 倍`),
        panel: "std", split: "init", at: first,
        read(D) {
          const [a, b] = D.ratios.map(s => s[0]), factor = Math.sqrt(D.run.n);
          return { ok: [a, b].every(v => Math.abs(v - factor) < .01),
            text: L(`The ratios are ${ratio(a)} for fc1 and ${ratio(b)} for fc2. √${D.run.n} is about ${f2(factor)}.`,
              `fc1 的标准差是参照的 ${f2(a)} 倍，fc2 是 ${f2(b)} 倍。√${D.run.n} 约为 ${f2(factor)}。`) };
        } },
      { text: L("The first gradient norm is at least twice the reference", "第一步的梯度范数至少是参照的两倍"),
        panel: "grad", split: "all", at: first,
        read(D) {
          const a = D.run.grad.all[0], b = D.ref.grad.all[0];
          return { ok: a >= 2 * b, text: L(`The first gradient norm is ${f2(a)}, compared with ${f2(b)}.`,
            `第 ${D.onset} 步的梯度范数是 ${f2(a)}，参照是 ${f2(b)}。`) };
        } },
    ] },
    { k: "rank", name: L("Each GPU added its rank to the seed", "每个 rank 都把自己的编号加到了 seed 上"), checks: [
      starts(true),
      matching(L("Only one shard in each layer matches the reference", "每层只有一个 shard 和参照一致"), (a, b) => a === 1 && b === 1),
      { text: L("The loss gap settles below the tolerance", "训练后期 loss 差一直在容差以内"),
        panel: "gap", at: late,
        read(D) {
          const peak = Math.max(...D.gap.slice(-TAIL));
          return { ok: peak < D.limit, text: L(`The gap peaks at ${f3(peak)} in the last ${TAIL} steps.`,
            `最后 ${TAIL} 步的 loss 差最大为 ${f3(peak)}。`) };
        } },
    ] },
    { k: "offset", name: L("The next layer skipped only this GPU's draws", "下一层只跳过了本卡用过的抽样"), checks: [
      secondOnly, coverage(false),
    ] },
    { k: "missing", name: L("The new layout skipped a tensor during initialization", "换了切法，初始化时漏掉了一个张量"), checks: [
      secondOnly, coverage(true),
      { text: L("With the output weights still at zero, no gradient reaches fc1 on the first pass",
          "输出层权重全为零，第一次反向传播时传到 fc1 的梯度也为零"),
        panel: "grad", split: "fc1", at: first,
        read(D) {
          const v = D.run.grad.fc1[0];
          return { ok: v === 0, text: L(`The first fc1 gradient norm is ${f2(v)}.`, `fc1 的初始梯度范数是 ${f2(v)}。`) };
        } },
    ] },
    { k: "lr", name: L("The learning rate changed with the GPU count", "卡数变了，学习率也跟着变了"), checks: [
      matching(L("Both layers start with identical weights across runs", "两次训练的初始权重逐层一致"), (a, b, n) => a === n && b === n),
      { text: L("The first loss agrees because SGD hasn't updated any weights yet", "还没做过 SGD 更新，第一次算出的 loss 应该一致"),
        panel: "loss", at: first,
        read(D) {
          const a = D.run.loss[0], b = D.ref.loss[0];
          return { ok: a === b, text: L(`Before the first update, loss is ${f2(a)} versus ${f2(b)}.`,
            `第一次更新前，loss 是 ${f2(a)}，参照是 ${f2(b)}。`) };
        } },
    ] },
  ],

  solved(D) {
    const { run, ref } = D, [a, b] = run.layers, r = a.rows[1], next = ref.layers[1].rows[0].pos + 1;
    switch (DASH.cause[D.k]) {
      case "restart":
        return L(`Rank ${r.rank} filled weight ${r.start + 1} of fc1 with draw ${r.pos + 1}. The reference used draw ${r.offset + 1} there. All ${run.n} ranks copied the same block, so the new run still had higher loss over the last ${TAIL} steps, averaging ${f3(mean(run.batchLoss.slice(-TAIL)))} against ${f3(mean(ref.batchLoss.slice(-TAIL)))}. Give each weight the draw for its position in the full tensor. Advance past the whole layer so fc2 starts at draw ${next}. All ${run.n} shards should then match their reference slices, and the loss curves should overlap.`,
          `rank ${r.rank} 给 fc1 的第 ${r.start + 1} 个权重用了第 ${r.pos + 1} 次抽样，参照在这里用的是第 ${r.offset + 1} 次。${run.n} 个 rank 拿到了同一段数。到最后 ${TAIL} 步，新切法的平均 loss 还有 ${f3(mean(run.batchLoss.slice(-TAIL)))}，参照是 ${f3(mean(ref.batchLoss.slice(-TAIL)))}。让每个权重按它在完整张量里的位置取数。下一层要跳过整层用掉的抽样，所以 fc2 从第 ${next} 次开始。这样 ${run.n} 个 shard 应该都和参照对应的位置一致，两条 loss 曲线也会重合。`);
      case "rank":
        return L(`Rank ${r.rank} used seed ${r.stream} because it added its rank to ${D.seed}. Of the ${a.unique} distinct shards in fc1, only ${a.matches} matched the reference. Over the last ${TAIL} steps the two losses averaged ${f3(mean(run.batchLoss.slice(-TAIL)))} and ${f3(mean(ref.batchLoss.slice(-TAIL)))}. If training quality is the goal, compare loss distributions over several seeds. For exact replay, use the original seed and index each draw by the weight's global position. All ${run.n} checksums per layer should match.`,
          `rank ${r.rank} 把自己的编号加到 ${D.seed} 上，用的 seed 就成了 ${r.stream}。fc1 的 ${a.unique} 个 shard 各不相同，但只有 ${a.matches} 个和参照一致。最后 ${TAIL} 步，两边的平均 loss 分别是 ${f3(mean(run.batchLoss.slice(-TAIL)))} 和 ${f3(mean(ref.batchLoss.slice(-TAIL)))}。如果关心训练效果，可以换几个 seed 比较 loss 的分布。如果要精确复现，就沿用原来的 seed，按权重在完整张量里的位置取数。这样每层 ${run.n} 个校验和都应该和参照对上。`);
      case "fan":
        return L(`Each GPU saw ${a.fan} of fc1's ${ref.layers[0].fan} inputs. Using that local fan-in in the bound 1/√fan-in made the initial standard deviation ${ratio(D.ratios[0][0])} the reference. The first gradient norm reached ${f2(run.grad.all[0])}. Compute the bound from the full shape before splitting. The standard deviations should then agree, and the first gradient norm should return to ${f2(ref.grad.all[0])}.`,
          `fc1 一共有 ${ref.layers[0].fan} 个输入，每张卡只看见 ${a.fan} 个。把本卡的输入数当成 fan-in 代入 1/√fan-in，初始权重的标准差就放大到了参照的 ${f2(D.ratios[0][0])} 倍，第一次算出的梯度范数达到 ${f2(run.grad.all[0])}。切分前先按完整张量的形状算好范围。改完后标准差应该和参照一致，初始梯度范数也应该回到 ${f2(ref.grad.all[0])}。`);
      case "missing":
        return L(`All ${a.matches} shards of fc1 matched, but the new initialization loop skipped fc2. It wrote ${b.writes} of ${SZ[1]} weights there, so the buffer stayed full of zeros. Include fc2 in the loop and check that every slice gets written before the first batch. Its first draw should be ${next}, and all ${run.n} fc2 checksums should match.`,
          `新切法的初始化循环漏掉了 fc2。fc1 的 ${a.matches} 个 shard 都对得上，但 fc2 的 ${SZ[1]} 个权重写入了 ${b.writes} 个，缓冲区里还是预先填的零。把 fc2 加回循环，在送入第一个 batch 前检查每个 shard 是否都写满了。fc2 应该从第 ${next} 次抽样开始，${run.n} 个校验和都应该和参照一致。`);
    }
  },

  how: [
    [L("Start before the first update", "看第一次更新之前"), L("The leftmost loss comes from the first forward pass. If the runs already disagree there, look at what went into that pass before tracing optimizer updates.",
      "最左边的 loss 来自第一次前向计算。如果这时就对不上，先查这次前向用了什么，再去看优化器的更新。")],
    [L("Read the gap", "看两条曲线差多少"), L("The gap is the absolute difference between the rolling means. The red shading marks steps above tolerance. Zoom in there, then split the gradient norm by layer to see where the runs differ.",
      "先分别算两条 loss 曲线的滑动均值，再取差的绝对值。红底表示超出容差。放大这段，再把梯度范数按层拆开，看两次训练的差别出在哪一层。")],
    [L("Separate init from training", "区分初始值和训练中的值"), L("The horizontal lines marked “Init” show what the initializer did. Switch to “At step” to see how training changes the spread of the weights.",
      "标有初始值的横线保留了启动时的记录。把权重标准差切到“逐步”，就能看出训练中权重的分布怎么变。")],
    [L("Compare the same slice", "对照同一段权重"), L("A rank can own different weights after a split. “Distinct” tells you how many different checksums a layer has. “Matches” tells you how many shards agree with the same slice of the reference.",
      "“不同值”统计一层里有几种校验和。“与参照一致”统计有几片和参照里相同位置的权重对得上。切法一变，同一个 rank 分到的位置也可能变。")],
    [L("Trace a draw", "追到每一次抽样"), L("Click a step and read across a row. The seed picks a random sequence and the draw number picks a place in it. Draw numbers continue across layers, while weight positions start over in each tensor.",
      "点一步，沿着表格的一行看。seed 决定用哪条随机序列，抽样序号决定取其中哪个数。换到下一层，权重位置重新编号，抽样序号接着往下数。")],
    [L("Check the scale", "核对权重大小"), L("Fan-in counts the inputs to an output. For uniform draws with a bound of 1/√fan-in, fewer inputs give a wider range. The standard deviation ratio shows how much wider the weights spread.",
      "fan-in 是每个输出接收的输入数。均匀抽样的上界是 1/√fan-in，输入数越小，范围越宽。两次训练的标准差之比能看出权重分布差了多少。")],
  ],
  fine: L(`Simulated case. The ${OLD}-GPU reference follows the draw order of a single worker. The ${NEW}-GPU run splits each matrix along its input dimension. Both learn the same fixed network with ${TW} hidden units. The student has ${DIN} inputs, ${HID} tanh units and ${DOUT} outputs. Each weight takes one uniform draw, and buffers start at zero. Both runs use SGD at ${LR} on identical batches of ${BATCH}. Loss averages up to ${SMOOTH} batches. The simulation keeps arithmetic order fixed and leaves out rounding differences across GPUs and generators that produce values in groups.`,
    `模拟案例。${OLD} 卡参照按单卡顺序抽样，新切法沿输入维把每个矩阵分到 ${NEW} 张卡。两边都用 ${DIN} 个输入、${HID} 个 tanh 隐藏单元、${DOUT} 个输出的小网络，拟合同一个有 ${TW} 个隐藏单元的固定网络。缓冲区预先清零，每个权重做一次均匀抽样。两边用相同的 batch，每批 ${BATCH} 条，SGD 学习率为 ${LR}。loss 取最近最多 ${SMOOTH} 个 batch 的均值。这里固定了运算顺序，没模拟不同 GPU 的舍入差异，也没考虑一次生成一组数的情形。`),
};

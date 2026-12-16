/* Fine-tuning parity. Each loop trains on its own weights. As in lab.js, also
   replay the port on the reference weights before either loop takes a step. */
const LAST = 300, EVERY = 25, ACCUM = 4, MICRO = 8, DECAY = .001, PEAK = .4;
const SEED = { a: 371, b: 293, c: 101, d: 89 };
const REF = L("Reference", "参考实现"), PORT = L("Port", "新实现");
const tensors = [L("head.bias", "head.bias"), L("head.weight", "head.weight"), L("norm.weight", "norm.weight")];
const f2 = v => v.toFixed(2).replace("-", "−"), f3 = v => v.toFixed(3).replace("-", "−");
const signed = v => (v > 0 ? "+" : "") + f3(v);
// The kit reserves five characters for a tick. Keep the extra digit on
// close zooms so adjacent ticks below a thousandth remain distinct.
const small = v => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-8 ? f3(v) : v.toFixed(4).replace(/^0\./, ".");
const pc = v => v.toFixed(1) + "%";
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = a => Math.sqrt(dot(a, a));
const sigmoid = z => 1 / (1 + Math.exp(-z));
const logits = (w, e) => e.base + w[0] + w[1] * e.x + (w[2] - 1) * e.u;
const config = k => ({
  shift: k === "a" ? 1 : 0, divisor: k === "b" ? 1 : ACCUM,
  warm: k === "c" ? 240 : 30, start: k === "c" ? .02 : .2,
  decay: k === "d" ? [DECAY, DECAY, DECAY] : [0, DECAY, 0],
});

// A frozen encoder supplies two features per prefix. The first packed pair is
// the talk's exact fixture. Later batches balance the classes. The prefix ID
// encodes a feature bucket and two signs. Each segment ends independently.
function batch(step, R) {
  const rows = [], pairs = ACCUM * MICRO / 2;
  const good = pairs * .75;
  for (let i = 0; i < pairs; i++) {
    const bucket = Math.floor(100 * R()), strength = .99 + .0002 * bucket;
    rows.push([0, 1].map(id => {
      const y = step ? id : 1, sign = 2 * y - 1;
      const prefix = step ? 2 + bucket * 4 + (i < good ? 0 : 2) + id : id;
      const tokens = [prefix, 1 - y, y];
      return { tokens, labels: [tokens[1], tokens[2], null], base: 0,
        x: step ? sign * (i < good ? strength : -strength) : 0, u: step ? sign * .006 : 0 };
    }));
  }
  return rows;
}

// The fixed eval set includes close calls where the two features compete.
// A frozen logit dominates on the rest. Score actual binary predictions.
function heldOut(R) {
  return Array.from({ length: 1000 }, (_, i) => {
    const u = R() < .5 ? 1 : -1;
    if (i < 160) {
      const x = -u * (.15 + .2 * R()), base = (R() - .5) * .32;
      return { base, x, u, y: Number(base + x + .25 * u > 0) };
    }
    const y = Number(R() < .5);
    return { base: (2 * y - 1) * (R() < .76 ? 4 : -4), x: R() - .5, u, y };
  });
}
const accuracy = (w, set) => 100 * set.filter(e => Number(logits(w, e) > 0) === e.y).length / set.length;

function pass(w, rows, cfg, step) {
  const lr = cfg.start + (PEAK - cfg.start) * Math.min(1, step / cfg.warm);
  const pos = rows[0][0].tokens.length - 2 - cfg.shift, grad = [0, 0, 0];
  let loss = 0, count = 0, answers = 0;
  for (const pair of rows) for (const e of pair) {
    const y = e.labels[pos], z = logits(w, e), g = sigmoid(z) - y;
    loss += Math.log1p(Math.exp(z)) - y * z;
    count++;
    if (pos === e.tokens.length - 2) answers++;
    grad[0] += g; grad[1] += g * e.x; grad[2] += g * e.u;
  }
  // Equal numbers of scored targets in each microbatch. The loss logger
  // always takes the mean, even if backward accumulates a sum of means.
  const g = grad.map(v => v / MICRO / cfg.divisor);
  const delta = g.map((v, i) => -lr * (v + cfg.decay[i] * w[i]));
  return { pos, count, answers, lr, loss: loss / count, grad: g, delta, next: w.map((v, i) => v + delta[i]) };
}
function diff(a, b) {
  const na = norm(a), nb = norm(b);
  return { cos: na && nb ? clamp(dot(a, b) / na / nb, -1, 1) : null, ratio: na ? nb / na : null };
}

function runs(k) {
  const R = makeRng(SEED[k]), set = heldOut(R), ref = config(), port = config(k);
  const D = { k, ref, port, steps: [], evalX: [], acc: [[], []], marks: [], firing: [],
    onset: null, limit: 3, tolerance: .5, accum: ACCUM, micro: MICRO };
  let w = [0, 0, 1], v = w.slice();
  D.initialP = sigmoid(w[0]);
  D.marks.push({ x: 0, kind: "load", label: L("same checkpoint", "载入同一份 checkpoint") });
  for (let x = 0; x <= LAST; x++) {
    const rows = batch(x, R);
    const a = pass(w, rows, ref, x), b = pass(w, rows, port, x), live = pass(v, rows, port, x);
    const update = diff(a.delta, live.delta);
    D.steps.push({ x, pair: rows[0], a, b: live, loss: [a.loss, live.loss], update,
      grad: [norm(a.grad), norm(b.grad)] });
    w = a.next; v = live.next;
    if (x % EVERY === 0) {
      D.marks.push({ x, kind: "eval", label: L(`eval at step ${x}`, `第 ${x} 步评测`) });
      D.evalX.push(x);
      D.acc[0].push(accuracy(w, set)); D.acc[1].push(accuracy(v, set));
    }
  }
  const end = D.steps[LAST], i = D.evalX.length - 1;
  D.gap = D.acc[0][i] - D.acc[1][i];
  D.rel = 100 * Math.abs(end.loss[1] - end.loss[0]) / end.loss[0];
  if (D.gap >= D.limit && D.rel <= D.tolerance) {
    D.onset = end.x; D.firing.push([end.x, end.x]);
  }
  return D;
}

/* Paired traces use a dashed port line so both colours show on an exact match. */
const traces = (pair, xs) => [REF, PORT].map((label, i) => ({
  label, color: i ? "orange" : "blue", ys: pair[i], dash: !!i && !xs, w: 1.8, xs, dots: !!xs
}));
const both = (D, get) => traces([0, 1].map(i => D.steps.map(s => get(s, i))));
const comparison = (D, key) => [{ label: L("Port vs. reference", "新实现与参考实现"), color: "orange",
  ys: D.steps.map(s => s.update[key]), w: 1.8 }];
const first = D => [D.steps[0].x, D.steps[10].x];
const peakStep = (D, side) => {
  const rates = D.steps.map(s => s[side].lr);
  return rates.indexOf(Math.max(...rates));
};

function packed(s) {
  const swatch = (name, color) => `<i class="sw" style="background:var(--${color})"></i>${name}`;
  const row = (title, cell) => `<tr><th>${title}</th>` + s.pair.map(e => e.tokens.map((t, j) =>
    `<td class="mono" style="text-align:center;padding:4px 2px;${j ? "" : "border-left:2px solid var(--line-2)"}">${cell(e, j)}</td>`).join("")).join("") + "</tr>";
  const mask = (name, run, color) => row(swatch(name, color), (e, j) => j === run.pos
    ? `<b style="display:block;border-radius:4px;background:var(--${color}-soft);color:var(--${color}-ink)">✓ ${e.labels[j]}</b>`
    : (e.labels[j] == null ? "—" : "·"));
  return `<p class="peek-h">${L("First packed row · Each check mark shows a label that counts toward loss.", "首行打包样本 · 打勾的标签计入 loss。")}</p>` +
    `<div style="overflow-x:auto"><table style="table-layout:fixed;min-width:490px"><thead><tr><th style="width:28%"></th>` +
    [L("A", "A"), L("B", "B")].map(name => `<th colspan="3" style="text-align:center">${name}</th>`).join("") + "</tr></thead><tbody>" +
    row(L("Input", "输入"), (e, j) => e.tokens[j]) +
    row(L("Next token", "下个 token"), (e, j) => e.labels[j] == null ? "—" : e.labels[j]) +
    row(L("Target", "标签归属"), (e, j) => e.labels[j] == null ? "—" : j ? L("answer", "回答") : L("prompt", "提示")) +
    mask(REF, s.a, "blue") + mask(PORT, s.b, "orange") + "</tbody></table></div>";
}

function tensorTable(s) {
  const value = v => v == null ? "—" : f2(v);
  const delta = v => v === 0 ? "0" : Math.abs(v) < .01 ? v.toExponential(2) : signed(v);
  const tr = (name, a, b, d, cls) => `<tr class="${cls}"><td class="mono">${name}</td>` +
    [a, b, value(d.cos), value(d.ratio)].map(v => `<td class="mono">${v}</td>`).join("") + "</tr>";
  return `<div style="overflow-x:auto"><table><thead><tr>` +
    [L("Tensor", "张量"), L("Ref Δ", "参考 Δ"), L("Port Δ", "新实现 Δ"), L("Cosine", "余弦"), L("Norm ratio", "范数比")].map(h => `<th>${h}</th>`).join("") +
    "</tr></thead><tbody>" + tensors.map((name, i) => {
      const a = s.a.delta[i], b = s.b.delta[i], d = diff([a], [b]);
      return tr(name, delta(a), delta(b), d, Math.abs(a - b) > Math.max(1e-10, .05 * Math.abs(a)) ? "hl" : "");
    }).join("") + tr(L("All tensors", "全部张量"), "", "", s.update, "tot") + "</tbody></table></div>" +
    `<p class="hint">${L("Δ is the change in each weight. A dash means a zero update prevents comparison.", "Δ 是权重的变化量。更新量为零，无法计算的项用横线表示。")}</p>`;
}

const DASH = {
  lede: L("You moved a fine-tune to another framework. Why does it get fewer answers right when the loss matches? The reference and the port load the same checkpoint and see the same batches. Hover to line up a step, split the token count by target, or click to see which labels each run scored. Pick a suspect to test its predictions.",
    "微调换了框架，loss 对得上，为什么答对的题却少了？两边从相同的权重出发，拿到的 batch 也一样。鼠标悬停可以对照同一步的数据，切换 token 面板可以单看回答，点任意一步就能看两边给哪些标签算了 loss。选一个嫌疑原因，看看它能不能解释这些读数。"),
  x: { from: 0, to: LAST, name: L("step", "步") },
  incidents: Object.keys(SEED).map((k, i) => ({ k, name: L(`Incident ${i + 1}`, `事故 ${i + 1}`) })),
  cause: { a: "mask", b: "sum", c: "warmup", d: "decay" },
  data: runs,
  alert(D) {
    const i = D.evalX.indexOf(D.onset);
    return L(`<b>finetune_parity</b> failed at step ${D.onset}. Eval accuracy is ${pc(D.acc[0][i])} in the reference and ${pc(D.acc[1][i])} in the port, a gap of ${D.gap.toFixed(1)} points (limit ${D.limit}). Training loss differs by ${f2(D.rel)}% (tolerance ${pc(D.tolerance)}).`,
      `第 ${D.onset} 步 <b>finetune_parity</b> 未通过。参考实现的评测准确率为 ${pc(D.acc[0][i])}，新实现为 ${pc(D.acc[1][i])}，低了 ${D.gap.toFixed(1)} 个百分点（阈值 ${D.limit}）。训练 loss 相差 ${f2(D.rel)}%（容差 ${pc(D.tolerance)}）。`);
  },
  status: [L("FAILED", "未通过"), L("Zoom to the alert", "放大到告警处")],
  alertView: D => [D.onset - 4 * EVERY, D.onset],
  marks: {
    load: ["ink3", L("load weights", "载入权重")],
    eval: ["line2", L("eval", "评测"), L(`eval every ${EVERY} steps`, `每 ${EVERY} 步评测一次`)],
  },
  panels: [
    { k: "loss", title: L("Training loss (nats/token)", "训练 loss（nats/token）"), fmt: small,
      series: D => both(D, (s, i) => s.loss[i]) },
    { k: "eval", title: L("Eval accuracy (%)", "评测准确率（%）"), alert: true, fmt: pc, y: { min: 68, max: 81 },
      series: D => traces(D.acc, D.evalX) },
    { k: "cos", title: L("Update cosine similarity", "更新向量的余弦相似度"), fmt: f2, y: { min: -1, max: 1 },
      series: D => comparison(D, "cos") },
    { k: "ratio", title: L("Update norm (port ÷ ref)", "更新范数比（新 ÷ 参考）"), fmt: f2, y: { min: 0 },
      series: D => comparison(D, "ratio") },
    { k: "grad", title: L("Gradient norm on replay", "重放时的梯度范数"), fmt: v => v < .005 ? small(v) : f3(v), y: { min: 0 },
      series: D => both(D, (s, i) => s.grad[i]) },
    { k: "lr", title: L("Learning rate", "学习率"), fmt: f2, y: { min: 0, max: PEAK },
      series: D => both(D, (s, i) => i ? s.b.lr : s.a.lr) },
    { k: "tokens", title: L("Scored tokens/batch", "每批计分 token 数"), fmt: v => String(Math.round(v)), y: { min: 0, max: ACCUM * MICRO, int: true },
      split: [["count", L("All", "全部")], ["answers", L("Answers", "回答")]],
      series: (D, split) => both(D, (s, i) => (i ? s.b : s.a)[split]) },
    { k: "decay", title: L("Weight decay", "权重衰减系数"), fmt: small, y: { min: 0, max: .0015 },
      split: [["other", L("Norm + bias", "归一化和偏置")], ["head", L("Head weight", "输出层权重")]],
      series: (D, split) => both(D, (s, i) => (i ? D.port : D.ref).decay[split === "head" ? 1 : 0]) },
  ],
  inspectCap: L("Parameter updates and training targets", "参数更新与训练目标"),
  inspectHint: L("Click a step to compare each tensor and see the packed row that both runs read.", "点一步，逐个张量对比更新量，再看两边读到的同一行打包样本。"),
  inspect(D, x) {
    const s = D.steps[clamp(Math.round(x), 0, D.steps.length - 1)];
    return {
      title: L(`Step ${s.x} · ${D.accum} microbatches of ${D.micro} examples · loss ${f3(s.a.loss)} vs. ${f3(s.b.loss)}`,
        `第 ${s.x} 步 · ${D.accum} 个 microbatch，每个 ${D.micro} 条样本 · 两边的 loss 为 ${f3(s.a.loss)} 和 ${f3(s.b.loss)}`),
      html: tensorTable(s) + packed(s) + (s.x === 0
        ? `<p class="peek-h">${L(`Each label starts with probability ${f2(D.initialP)}. The bias gradient is ${signed(s.a.grad[0])} in the reference and ${signed(s.b.grad[0])} in the port.`,
          `每个标签的初始概率都是 ${f2(D.initialP)}。参考实现的偏置梯度是 ${signed(s.a.grad[0])}，新实现是 ${signed(s.b.grad[0])}。`)}</p>` : ""),
    };
  },

  hypotheses: [
    { k: "mask", name: L("The loss mask starts a token early", "loss mask 提前了一格"), checks: [
      { text: L("Both runs score the same number of tokens", "两边计入 loss 的 token 一样多"), panel: "tokens", split: "count", at: first,
        read(D) {
          const { a, b } = D.steps[0];
          return { ok: a.count === b.count, text: L(`The reference scores ${a.count} tokens and the port scores ${b.count}.`, `首个 batch 中，参考实现计入 ${a.count} 个 token，新实现计入 ${b.count} 个。`) };
        } },
      { text: L("The port misses the answer in each example", "新实现漏掉了每条样本的回答"), panel: "tokens", split: "answers", at: first,
        read(D) {
          const { a, b } = D.steps[0];
          return { ok: b.answers === 0 && a.answers > 0, text: L(`The port counts ${b.answers} of ${a.answers} answers.`, `首批共有 ${a.answers} 个回答 token，新实现算了 ${b.answers} 个。`) };
        } },
      { text: L("The first updates point in opposite directions", "第一次更新方向相反"), panel: "cos", at: first,
        read(D) {
          const c = D.steps[0].update.cos;
          return { ok: c < 0, text: L(`The first updates have a cosine of ${f2(c)}.`, `第一次更新的余弦相似度为 ${f2(c)}。`) };
        } },
    ] },
    { k: "warmup", name: L("The port warms up more slowly", "新实现的学习率预热更久"), checks: [
      { text: L("The port reaches the same peak rate later", "峰值学习率相同，新实现更晚到达"), panel: "lr",
        at: D => [0, Math.max(peakStep(D, "a"), peakStep(D, "b"))],
        read(D) {
          const a = peakStep(D, "a"), b = peakStep(D, "b"), peak = D.steps[a].a.lr;
          return { ok: b > a && D.steps[b].b.lr === peak, text: a === b
            ? L(`Both reach ${f2(peak)} at step ${a}.`, `两边都在第 ${a} 步升到 ${f2(peak)}。`)
            : L(`The reference reaches ${f2(peak)} at step ${a} and the port at step ${b}.`, `参考实现在第 ${a} 步升到 ${f2(peak)}，新实现到第 ${b} 步才升到这个值。`) };
        } },
      { text: L("The port takes a smaller first step", "新实现第一次更新量更小"), panel: "ratio", at: first,
        read(D) {
          const r = D.steps[0].update.ratio;
          return { ok: r < .99, text: L(`The port's first update is ${pc(100 * r)} of the reference size.`, `新实现第一次更新的范数是参考实现的 ${pc(100 * r)}。`) };
        } },
    ] },
    { k: "sum", name: L("The port sums the gradients without dividing by the microbatch count", "累积梯度时只求了和，没取平均"), checks: [
      { text: L("The gradient norm grows by a factor equal to the microbatch count", "首步梯度范数按 microbatch 个数成倍放大"), panel: "grad", at: first,
        read(D) {
          const [a, b] = D.steps[0].grad;
          return { ok: Math.abs(b / a - D.accum) < .01, text: L(`With ${D.accum} microbatches, the gradient norm is ${f2(a)} in the reference and ${f2(b)} in the port.`, `累积 ${D.accum} 个 microbatch 后，参考实现的梯度范数为 ${f2(a)}，新实现为 ${f2(b)}。`) };
        } },
      { text: L("The first update grows by the same factor", "第一次更新量也按这个倍数放大"), panel: "ratio", at: first,
        read(D) {
          const r = D.steps[0].update.ratio;
          return { ok: Math.abs(r - D.accum) < .01, text: L(`The first update is ${f2(r)}× the reference size.`, `第一次更新量是参考实现的 ${f2(r)} 倍。`) };
        } },
    ] },
    { k: "all", name: L("The port also scores every prompt label", "新实现把提示也全算进了 loss"), checks: [
      { text: L("The port scores more tokens per batch", "新实现每批计分的 token 更多"), panel: "tokens", split: "count", at: first,
        read(D) {
          const { a, b } = D.steps[0];
          return { ok: b.count > a.count, text: L(`The port scores ${b.count} tokens per batch and the reference scores ${a.count}.`, `新实现每批算 ${b.count} 个 token，参考实现算 ${a.count} 个。`) };
        } },
      { text: L("All the answer tokens still count", "回答 token 仍然全部计分"), panel: "tokens", split: "answers", at: first,
        read(D) {
          const { a, b } = D.steps[0];
          return { ok: b.answers === a.answers, text: L(`The loss includes ${b.answers} of ${a.answers} answers.`, `这一批有 ${a.answers} 个回答，新实现把其中 ${b.answers} 个计入了 loss。`) };
        } },
    ] },
    { k: "decay", name: L("The port applies weight decay to norm scales and biases", "新实现对归一化层的缩放参数和偏置也做了权重衰减"), checks: [
      { text: L("Gradient norms still match at the next eval", "下一次评测时重放，梯度范数仍一致"), panel: "grad", at: D => [D.evalX[1] - 5, D.evalX[1] + 5],
        read(D) {
          const x = D.evalX[1], [a, b] = D.steps[x].grad;
          return { ok: Math.abs(a - b) < 1e-9, text: L(`At step ${x}, gradient norms are ${f3(a)} in the reference and ${f3(b)} in the port.`, `重放第 ${x} 步，参考实现的梯度范数是 ${f3(a)}，新实现是 ${f3(b)}。`) };
        } },
      { text: L("Only the port decays the norm and bias group", "只有新实现对这组参数做衰减"), panel: "decay", split: "other", at: D => [D.onset - EVERY, D.onset],
        read(D) {
          const a = D.ref.decay[0], b = D.port.decay[0];
          return { ok: a === 0 && b > 0, text: L(`Weight decay is ${f3(a)} in the reference and ${f3(b)} in the port.`, `这组参数的衰减系数在参考实现中是 ${f3(a)}，在新实现中是 ${f3(b)}。`) };
        } },
    ] },
  ],

  solved(D) {
    const s = D.steps[0], { a, b } = s;
    if (D.k === "a") {
      const answer = s.pair[0].labels[a.pos], prompt = s.pair[0].labels[b.pos];
      return L(`The port shifted the mask an extra position to the left. In both A and B it scored the last prompt token (${prompt}) in place of the answer (${answer}). Both had probability ${f2(D.initialP)}, so both losses were ${f3(a.loss)}. But the bias gradient went from ${signed(a.grad[0])} to ${signed(b.grad[0])}, reversing the update from ${signed(a.delta[0])} to ${signed(b.delta[0])}. Remove the extra shift and replay the first batch from the checkpoint. Both runs should score all ${a.answers} answers and reach bias ${signed(a.next[0])}, with answer probability ${f3(sigmoid(a.next[0]))}.`,
        `标签本来已经错开一位，新的 loss mask 又往左多移了一格。在 A 和 B 里，新实现都选中了提示末尾的 ${prompt}，漏掉了回答 ${answer}。两种 token 的概率都是 ${f2(D.initialP)}，所以 loss 都是 ${f3(a.loss)}。但偏置的梯度从 ${signed(a.grad[0])} 变成了 ${signed(b.grad[0])}，更新量也从 ${signed(a.delta[0])} 反转为 ${signed(b.delta[0])}。去掉多余的位移，从同一份 checkpoint 重放首批数据。两边都应给 ${a.answers} 个回答计分，偏置都变为 ${signed(a.next[0])}，回答的概率都应升到 ${f3(sigmoid(a.next[0]))}。`);
    }
    if (D.k === "b") return L(`The logger averaged the loss, but backward added the gradients of ${D.accum} equal microbatches. That took the first gradient norm from ${f2(s.grad[0])} to ${f2(s.grad[1])}, so the bias moved by ${signed(b.delta[0])}. Divide each microbatch loss by ${D.accum} before backward. On replay the gradient norms should match and both biases should move by ${signed(a.delta[0])}.`,
      `日志里的 loss 取了平均，反向传播却把 ${D.accum} 个等大的 microbatch 的梯度直接加了起来。首步梯度范数从 ${f2(s.grad[0])} 放大到 ${f2(s.grad[1])}，偏置一次就变了 ${signed(b.delta[0])}。每个 microbatch 的 loss 先除以 ${D.accum} 再做反向传播。重放后两边的梯度范数应当重合，偏置都应更新 ${signed(a.delta[0])}。`);
    if (D.k === "c") return L(`The port started at ${f2(b.lr)} and reached ${f2(D.steps[peakStep(D, "b")].b.lr)} at step ${peakStep(D, "b")}. The reference started at ${f2(a.lr)} and got there at step ${peakStep(D, "a")}. That slower warmup cut the first update to ${pc(100 * s.update.ratio)} of the reference size. Copy the starting rate and warmup length, then restart from the same checkpoint. The rate curves should overlap and both first updates should be ${signed(a.delta[0])}.`,
      `新实现的学习率从 ${f2(b.lr)} 起步，到第 ${peakStep(D, "b")} 步才升到 ${f2(D.steps[peakStep(D, "b")].b.lr)}。参考实现从 ${f2(a.lr)} 起步，第 ${peakStep(D, "a")} 步就到了峰值。最后学习率虽然对齐了，但第一次更新量只有参考实现的 ${pc(100 * s.update.ratio)}。把初始学习率和预热步数一起改成参考值，从同一份 checkpoint 重跑。学习率曲线应当重合，第一次更新量都应为 ${signed(a.delta[0])}。`);
    const end = D.steps[D.onset];
    return L(`The port put the norm scale and bias in the same decay group as the head weight. Even with matching gradients on replay, decay of ${f3(D.port.decay[2])} pulled the norm scale below the reference value. At step ${end.x} the scale was ${f3(end.b.next[2])} in the port and ${f3(end.a.next[2])} in the reference. Exclude the scale and bias from decay and rerun. Their decay should read ${f3(D.ref.decay[2])} and both runs should reach ${pc(D.acc[0][D.acc[0].length - 1])} accuracy.`,
      `新实现把归一化层的缩放参数和偏置也放进了输出层权重的衰减组。重放时梯度一致，但 ${f3(D.port.decay[2])} 的衰减系数让缩放参数到第 ${end.x} 步时只有 ${f3(end.b.next[2])}，参考实现是 ${f3(end.a.next[2])}。把这两类参数移出衰减组后重跑。看板上这组的系数应为 ${f3(D.ref.decay[2])}，两边的准确率都应达到 ${pc(D.acc[0][D.acc[0].length - 1])}。`);
  },

  how: [
    [L("What the test compares", "对齐测试比什么"), L("Each run logs its own mean loss before the update. Eval uses the same held-out prompts after the update, so it can catch a difference in what the runs learned.", "训练 loss 是各自在更新前算的平均值。更新后，两边用同一批留出的提示做评测，才能看出学到的东西有没有差别。")],
    [L("Start at the same weights", "从相同的权重出发"), L("Step numbering starts at zero. After the first update the weights can drift apart, so the gradient panel replays both loops on the reference weights at every step.", "步数从零开始。第一次更新后，权重就可能分开了，所以梯度面板每一步都拿参考实现的权重，把两套代码各跑一遍。")],
    [L("Which labels count", "哪些标签计入 loss"), L("Each input predicts the next token in its own example. Click a step to see the shifted labels, then read down a column to see whether both masks select the same target.", "每个位置预测本条样本里的下一个 token。点一步展开移位后的标签，沿同一列往下看，就知道两边的 mask 是否选中了同一个目标。")],
    [L("Direction and size", "方向和大小"), L("The update panels use each run's own weight changes. A cosine near plus one means the directions agree, while minus one means they point opposite ways. The norm ratio tells you how far the port moved compared with the reference.", "更新面板用的是两边各自的权重变化。余弦接近正一，说明方向一致，负一表示完全反向。范数比则告诉你新实现走了参考实现的多少倍。")],
    [L("From gradient to update", "从梯度到更新"), L("The gradient panel measures what reaches the optimizer. The learning rate scales the step, and weight decay pulls each parameter toward zero at the rate set for its group.", "梯度面板显示优化器收到的梯度范数。学习率决定更新的步幅，权重衰减则按各参数组的系数把参数往零拉。")],
    [L("After a fix", "修完怎么复测"), L("A later checkpoint can carry an earlier mistake. Restore the original training state and replay the same batch before trying more sequence lengths and a short run.", "后面的 checkpoint 可能已经带着前面的偏差。先恢复初始训练状态，重放同一个 batch，再换几种序列长度试一试，最后跑一小段训练。")],
  ],
  fine: L(`Simulated case. A frozen encoder feeds a binary classifier trained with plain SGD on ${ACCUM} equal microbatches of ${MICRO} examples. The first batch repeats A and B from the talk. Later prompts supply two features, and some held-out prompts put them in competition. The last prompt token and the answer are complementary, so swapping them can preserve the loss throughout training. The model leaves out padding, dropout and rounding errors.`,
    `模拟案例。编码器冻结，用普通 SGD 训练二分类器。每步累积 ${ACCUM} 个 microbatch，每个有 ${MICRO} 条样本。首批重复讲解里的 A 和 B，后面的提示提供两个特征，部分评测样本中这两个特征的作用相互抵消。提示末尾的 token 和回答恰好互补，所以交换目标后整段训练的 loss 也可能重合。模型省略了 padding、dropout 和舍入误差。`),
};

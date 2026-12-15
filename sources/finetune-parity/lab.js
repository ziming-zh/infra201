/* Fine-tuning parity: a reference loop and a new loop train side by side on the same batches, live.
   Built by scripts/lab.py into episodes/finetune-parity/interactive.html; checked headless by scripts/lab_check.py.
   The model is a toy small enough to compute every loss and gradient exactly: 13 tokens, and next-token logits
   that add one row for the current token and one for the token before it. Each example is one to four prompt
   words, the ▸ tag that starts the answer, and a one-token answer set by the last word. */
const VOC = 13, BOS = 13, TPL = 8, ROWLEN = 24, STEP = 1, RELAUNCH = 6;   // STEP: simulated seconds per step, only to pace the page
const PHASES = [["batch", 0.1], ["fwd", 0.35], ["loss", 0.5], ["bwd", 0.8], ["sync", 0.85], ["opt", 1]];
const tok = t => t < 8 ? String(t) : t === TPL ? "▸" : "ABCD"[t - 9];
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
function bf16(x) { F32[0] = x; const u = U32[0]; U32[0] = ((u + 0x7FFF + ((u >>> 16) & 1)) >>> 0) & 0xFFFF0000; return F32[0]; }   // round to nearest even, 8 significant bits
const f3 = x => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3).replace("-", "−"), f2 = x => (Math.abs(x) < 5e-3 ? 0 : x).toFixed(2).replace("-", "−");
const sgn = x => (x > 5e-5 ? "+" : x < -5e-5 ? "−" : "") + Math.abs(x).toFixed(4);
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹", sup = e => "⁻" + [...String(-e)].map(d => SUP[+d]).join("");
const sci = x => { if (!(x > 0)) return "0"; if (x >= 0.01) return x.toFixed(2); let e = Math.floor(Math.log10(x)), m = Math.round(x / 10 ** e); if (m === 10) { m = 1; e++; } return (m === 1 ? "" : m + "×") + "10" + sup(e); };   // 8×10⁻⁵
const LN13 = Math.log(VOC);

/* which positions of an example a loop scores: position j predicts toks[j + 1] */
function picks(e, kind) {
  if (kind === "answer") return [e.k];              // the ▸ position, whose label is the answer
  if (kind === "early") return [e.k - 1];           // shifted once more: the last prompt word, whose label is ▸
  const a = []; for (let j = 0; j <= e.k; j++) a.push(j); return a;   // every position that has a label
}
/* one forward and backward pass over a batch with a loop's targets and precision */
function pass(W, batch, kind, bf) {
  const lg = new Float64Array(VOC), gU = new Float64Array(VOC * VOC), gP = new Float64Array((BOS + 1) * VOC);
  let loss = 0, n = 0;
  for (const e of batch) for (const j of picks(e, kind)) {
    const x = e.toks[j], pv = j ? e.toks[j - 1] : BOS, y = e.toks[j + 1];
    let mx = -Infinity, s = 0;
    for (let k = 0; k < VOC; k++) { const u = W.U[x * VOC + k], q = W.P[pv * VOC + k], z = bf ? bf16(bf16(u) + bf16(q)) : u + q; lg[k] = z; if (z > mx) mx = z; }
    for (let k = 0; k < VOC; k++) { lg[k] = Math.exp(lg[k] - mx); s += lg[k]; }
    loss -= Math.log(lg[y] / s); n++;
    for (let k = 0; k < VOC; k++) { const d = lg[k] / s - (k === y ? 1 : 0); gU[x * VOC + k] += d; gP[pv * VOC + k] += d; }
  }
  for (let i = 0; i < gU.length; i++) gU[i] /= n;
  for (let i = 0; i < gP.length; i++) gP[i] /= n;
  return { loss: loss / n, n, gU, gP };
}
/* the probability of the right answer after ▸, averaged over all eight last words: a held-out check of what a loop learned */
function ansP(W, g, lr) {
  let s = 0; const z = new Float64Array(VOC);
  for (let c = 0; c < 8; c++) {
    let mx = -Infinity, t = 0;
    for (let k = 0; k < VOC; k++) { let v = W.U[TPL * VOC + k] + W.P[c * VOC + k]; if (g) v -= lr * (g.gU[TPL * VOC + k] + g.gP[c * VOC + k]); z[k] = v; if (v > mx) mx = v; }
    for (let k = 0; k < VOC; k++) t += Math.exp(z[k] - mx);
    s += Math.exp(z[9 + c % 4] - mx) / t;
  }
  return s / 8;
}
function cosine(a, b) { let d = 0, x = 0, y = 0; for (const k of ["gU", "gP"]) for (let i = 0; i < a[k].length; i++) { d += a[k][i] * b[k][i]; x += a[k][i] ** 2; y += b[k][i] ** 2; } return x && y ? clamp(d / Math.sqrt(x * y), -1, 1) : 1; }
function logitGap(W, batch) {   // how far BF16 logits sit from FP32 ones on this batch
  let m = 0;
  for (const e of batch) for (let j = 0; j < e.toks.length; j++) { const x = e.toks[j], pv = j ? e.toks[j - 1] : BOS; for (let k = 0; k < VOC; k++) { const u = W.U[x * VOC + k], q = W.P[pv * VOC + k]; m = Math.max(m, Math.abs(bf16(bf16(u) + bf16(q)) - (u + q))); } }
  return m;
}
/* what the parity test measures on the first step, and whether it passes */
const testVal = (f, p) => p.test === "loss" ? f.rel : Math.max(f.rel, 1 - f.cos);
const passes = (f, p) => testVal(f, p) <= p.tol;

function makeSim(p0) {
  const S = { t: 0, goal: 0, p: p0, mode: "run", downEnd: 0, stepNo: 0, ex: 0, step: null, last: null, first: null, runs: 0, ans: [0, 0] };
  let dataR, ref, neu;
  /* both loops load the same starting weights and replay the same batches */
  function boot() {
    const R = makeRng(p0.seed * 7 + 1), W = () => ({ U: new Float64Array(VOC * VOC), P: new Float64Array((BOS + 1) * VOC) });
    ref = W(); neu = W();
    if (S.p.start === "pre") for (const k of ["U", "P"]) for (let i = 0; i < ref[k].length; i++) { const z = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()) * 0.6; ref[k][i] = neu[k][i] = z; }
    dataR = makeRng(p0.seed * 13 + 5); S.stepNo = 0; S.first = null; S.last = null; S.runs++;
    S.ans = [ansP(ref), ansP(neu)];
  }
  function batch() {
    const b = [];
    for (let i = 0; i < S.p.batch; i++) {
      const k = 1 + Math.floor(dataR() * 4), toks = [];
      for (let j = 0; j < k; j++) toks.push(Math.floor(dataR() * 8));
      toks.push(TPL, 9 + toks[k - 1] % 4);
      b.push({ id: S.ex++, toks, k });
    }
    return b;
  }
  /* a step: the new loop's code also runs on the reference's weights (the shadow check), then each loop takes its own step */
  function startStep() {
    const p = S.p, bf = p.prec === "bf16", B = batch(), a0 = ansP(ref);
    const r = pass(ref, B, "answer", false), s = pass(ref, B, p.mask, bf), q = pass(neu, B, p.mask, bf);
    let match = 0; for (const e of B) { const a = picks(e, "answer")[0]; if (picks(e, p.mask).includes(a)) match++; }
    const chk = { lossRef: r.loss, lossNew: s.loss, cos: cosine(r, s), dRef: ansP(ref, r, p.lr) - a0, dNew: ansP(ref, s, p.lr) - a0, gap: bf ? logitGap(ref, B) : 0, nRef: r.n, nNew: s.n, match };
    chk.rel = Math.abs(chk.lossNew - chk.lossRef) / chk.lossRef;
    S.step = { t0: S.t, B, r, q, chk };
  }
  function endStep() {
    const st = S.step, lr = S.p.lr;
    for (const [W, g] of [[ref, st.r], [neu, st.q]]) { for (let i = 0; i < W.U.length; i++) W.U[i] -= lr * g.gU[i]; for (let i = 0; i < W.P.length; i++) W.P[i] -= lr * g.gP[i]; }
    if (!S.first) S.first = st.chk;
    S.last = { chk: st.chk, lossRef: st.r.loss, lossNew: st.q.loss };
    S.ans = [ansP(ref), ansP(neu)]; S.stepNo++;
  }
  boot(); startStep();
  return {
    get t() { return S.t; },
    advance(sec) {   // steps have a fixed length, so simulated time stops exactly on the goal clock
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 2000) {
        if (S.mode !== "run") { if (S.downEnd > target) { S.t = target; break; } S.t = S.downEnd; S.mode = "run"; boot(); startStep(); continue; }
        const end = S.step.t0 + STEP;
        if (end > target) { S.t = target; break; }
        S.t = end; endStep(); startStep();
      }
    },
    set(p, id) {
      S.p = p;
      if (id === "tol" || id === "test") return;   // a judgement about the numbers, not a change to either loop
      S.mode = "restart"; S.downEnd = S.t + RELAUNCH; S.step = null; S.first = S.last = null;
    },
    view() {
      const st = S.step, ph = st ? (S.t - st.t0) / STEP : 0, p = S.p;
      return { S, stage: st ? (PHASES.find(x => ph < x[1]) || PHASES[5])[0] : null, last: S.last, first: S.first, has: !!S.last, down: S.mode !== "run",
        differ: p.mask !== "answer", ansRef: S.ans[0], ansNew: S.ans[1] };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Your new fine-tuning loop reports the same loss as the reference. Does that mean it trains the same way? Both loops start from the same weights and run side by side on the same batches, and at every step the new loop's code also runs on the reference's weights, so any difference comes from the code. Pick a question below or change the new loop on the left. A change to either loop restarts both from step 0, and it's marked on the curve.",
    "新写的微调循环报出的 loss 和参考实现一样，这能说明它训练得一样吗？两套循环从同一组初始权重出发，在同样的 batch 上并排跑；每一步还会拿新代码在参考实现的权重上再算一遍，这样差异只可能来自代码。选下面一个问题，或者在左边改新循环。改动任何一边都会让两边从第 0 步重新开始，并标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change which targets the new loop scores and watch the answer probability on the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改新循环计分的目标，看曲线上答对的概率怎么走。"),
  flowTitle: L("THE WHOLE JOB · REFERENCE AND NEW LOOP ON THE SAME BATCHES", "整个任务 · 参考实现和新循环跑同样的 batch"),
  enter: "batch",
  speed: 2, speeds: [1, 2, 8],
  settle: 3,
  controls: [
    { id: "mask", type: "select", label: L("Targets the new loop scores", "新循环计分的目标"), short: L("the new loop's targets", "新循环的计分目标"), value: "early",
      options: [["answer", L("Answers only, like the reference", "只算回答，和参考实现一致")], ["early", L("One position early", "提前一格")], ["all", L("Every label, prompt too", "所有标签，连提示也算")]],
      hint: p => p.mask === "early" ? L("The mask is shifted once more than the labels, so it scores the last prompt word's guess of ▸.", "掩码比标签多移了一格，计分的是提示最后一个词对 ▸ 的预测。")
        : p.mask === "all" ? L("Prompt words are scored too, and most of them are random.", "提示里的词也计分，而它们大多是随机的。") : L("The mask lines up with the shifted labels and picks each answer.", "掩码和移过位的标签对齐，选中的正是每个回答。") },
    { id: "start", type: "seg", label: L("Starting weights", "初始权重"), short: L("the starting weights", "初始权重"), value: "equal", options: [["equal", L("Equal odds", "概率均等")], ["pre", L("Pretrained", "预训练")]],
      hint: p => p.start === "equal" ? L("Every token starts at 1 in 13, as with a fresh output layer.", "每个 token 起始概率都是 1/13，像刚初始化的输出层。") : L("The logits start uneven, as in a pretrained model.", "logits 一开始就高低不齐，像预训练过的模型。") },
    { id: "prec", type: "seg", label: L("New loop's precision", "新循环的精度"), short: L("the new loop's precision", "新循环的精度"), value: "fp32", options: [["fp32", "FP32"], ["bf16", "BF16"]],
      hint: () => L("BF16 keeps 8 significant bits, so the new loop's logits round off in about the third digit.", "BF16 只保留 8 位有效二进制位，新循环的 logits 大约在第三位有效数字上开始有出入。") },
    { id: "test", type: "seg", label: L("What your parity test compares", "对齐测试比较什么"), short: L("the parity test", "对齐测试"), value: "loss", options: [["loss", L("First loss", "第一步 loss")], ["both", L("Loss and update", "loss 和更新")]],
      hint: () => L("Both loops start from the same weights, so the first step is the one to compare. The update is compared by one minus the cosine between the two gradients. Changing this restarts nothing.", "两边从同一组权重出发，所以最该比的是第一步。更新用 1 减去两份梯度的余弦来比。改这一项不会重启。") },
    { id: "tol", type: "seg", label: L("Difference you accept", "可接受的差异"), short: L("the tolerance", "可接受的差异"), value: 1e-3, options: [[1e-6, "10⁻⁶"], [1e-3, "10⁻³"], [1e-1, "10⁻¹"]],
      hint: () => L("Relative, for the loss and for the update. Changing it restarts nothing.", "loss 和更新都按相对差异算。改它不会重启。") },
    { id: "lr", type: "range", label: L("Learning rate", "学习率"), short: L("the learning rate", "学习率"), value: 1, steps: [0.25, 0.5, 1, 2, 4], fmt: v => String(v),
      hint: () => L("Plain gradient descent, the same for both loops.", "两边都用最普通的梯度下降。") },
    { id: "batch", type: "range", label: L("Examples per batch", "每个 batch 的样本数"), short: L("the batch", "batch 大小"), value: 8, steps: [4, 8, 16, 32], fmt: v => String(v),
      hint: () => L("Packed into rows of 24 tokens.", "拼成每行 24 个 token。") }],
  questions: [
    { k: L("SAME LOSS, OTHER WAY", "loss 一样，方向不对"), q: L("The new loop's loss matches. Is its first update right?", "新循环的 loss 对上了，它的第一次更新也对吗？"),
      set: { mask: "early", start: "equal", prec: "fp32", test: "loss", tol: 1e-3, lr: 1, batch: 8 }, speed: 2,
      try: L("Your test compares the first step's loss, and both read 2.565, so it passes. Watch the close-up for which targets each loop scores, and the curve for the answer probability. Then make the test compare the update as well, and after that switch the new loop's targets to answers only.",
        "你的测试只比第一步的 loss，两边都是 2.565，于是通过了。看放大图里两边各给哪些目标计分，再看曲线上答对的概率。然后让测试把更新也一起比，最后把新循环的计分目标改成只算回答。"),
      ans: (p, v) => { const f = v.first || { dRef: 0, dNew: 0, cos: 1 }; return L(`Every token starts at 1 in 13, so whichever target a loop scores costs ln 13, which is ${f3(LN13)}. That's why the losses match even though the new loop scores the last prompt word, whose label is ▸, instead of the answer. The gradient is the probabilities minus a one at the target, so the targets set the direction. From the same weights the reference's first step raises the answer's probability by ${sgn(f.dRef)}, and the new loop's step changes it by ${sgn(f.dNew)}. The two updates have a cosine of ${f2(f.cos)}, so a test that compares them fails at once. After a port, compare the scored targets and the first update, because the loss can match while the step goes the wrong way.`,
        `每个 token 的起始概率都是 1/13，不管计分的是哪个目标，代价都是 ln 13，也就是 ${f3(LN13)}。所以虽然新循环计分的是提示最后一个词（标签是 ▸），而不是回答，两边的 loss 还是一样。梯度等于概率减去目标处的 1，所以方向由目标决定。从同一组权重出发，参考实现第一步让答对的概率变化 ${sgn(f.dRef)}，新循环这一步让它变化 ${sgn(f.dNew)}。两次更新的余弦是 ${f2(f.cos)}，比较更新的测试立刻就会失败。迁移完代码，要核对计分的目标和第一次更新，因为 loss 可以一样，而这一步却走错了方向。`); },
      checks: [{ run: 40, expect: (v, p) => v.first && v.first.rel === 0 && passes(v.first, p) && v.first.dRef > 0 && v.first.dNew < 0 && v.ansNew < v.ansRef - 0.3,
        says: "at equal odds the first losses match exactly, a loss-only test passes, the first updates move the answer probability in opposite directions, and the runs drift apart",
        then: { set: { test: "both" }, run: 4, expect: (v, p) => v.first && v.first.rel === 0 && !passes(v.first, p) && v.first.cos < 0.5, says: "comparing the update as well fails the same run without a restart",
          then: { set: { mask: "answer" }, run: 30, expect: (v, p) => v.first && passes(v.first, p) && v.first.cos > 1 - 1e-9 && v.ansNew === v.ansRef, says: "with answers only both loops agree exactly" } } }] },
    { k: L("A LOSS THAT FALLS FASTER", "降得更快的 loss"), q: L("The new loop's loss falls faster. Is it training better?", "新循环的 loss 降得更快，它训练得更好吗？"),
      set: { mask: "early", start: "pre", prec: "fp32", test: "loss", tol: 1e-3, lr: 1, batch: 8 }, speed: 2,
      try: L("From pretrained weights the first losses differ, and then the new loop's orange loss drops below the reference's. Watch the answer probability while that happens. Then switch the new loop's targets to every label and compare the losses again.",
        "从预训练权重出发，第一步的 loss 就不一样，随后新循环的橙色 loss 降到了参考实现下面。注意这时答对的概率怎么走。然后把新循环的计分目标改成所有标签，再比一次 loss。"),
      ans: (p, v) => { const l = v.last || { lossRef: 0, lossNew: 0 }; return L(`Shifted one early, every target the new loop scores is ▸, one pattern that's easy to learn, so its loss falls below the reference's, which has to learn which answer goes with which word. Here it's ${f3(l.lossNew)} against ${f3(l.lossRef)} while its answers get worse. Scoring every label does the opposite, because most prompt words are random and can't be predicted, so the loss stays high even though the answers are being learned. A loss's level depends on which targets it scores, so two loops' curves are only comparable when they score the same ones.`,
        `提前一格时，新循环计分的目标全是 ▸，一个很好学的模式，所以它的 loss 比参考实现降得还低；参考实现得学会每个词对应哪个回答。这里是 ${f3(l.lossNew)} 对 ${f3(l.lossRef)}，可它答对的概率却在下降。所有标签都计分则相反：提示里的词大多是随机的，根本猜不准，所以 loss 一直偏高，尽管回答其实在学。loss 的高低取决于算的是哪些目标，两边的曲线只有在目标相同时才能比。`); },
      checks: [{ run: 40, expect: (v, p) => v.first && v.first.rel > 1e-2 && !passes(v.first, p) && v.last.lossNew < v.last.lossRef && v.ansNew < v.ansRef - 0.3, says: "from pretrained weights the first losses differ, and the new loop's loss then falls below the reference's while its answers get worse",
        then: { set: { mask: "all" }, run: 40, expect: v => v.first && v.first.cos < 0.8 && v.last.lossNew > 5 * v.last.lossRef && v.ansNew < v.ansRef - 0.1 && v.ansNew > 0.3, says: "scoring every label keeps the loss far above the reference's while the answers are still partly learned" } }] },
    { k: L("ROUNDING OR A BUG", "舍入误差还是 bug"), q: L("How much difference is rounding, and how much is a bug?", "多大的差异算舍入，多大的算 bug？"),
      set: { mask: "answer", start: "pre", prec: "bf16", test: "both", tol: 1e-6, lr: 1, batch: 8 }, speed: 2,
      try: L("The new loop runs in BF16 and scores the right targets, but a test with a tolerance of 10⁻⁶ fails it. Raise the tolerance to 10⁻³, then switch the targets to one position early and compare how far the loss and the update move.",
        "新循环用 BF16，计分目标是对的，可 10⁻⁶ 的标准判它不通过。把可接受的差异放宽到 10⁻³，再把计分目标改成提前一格，比较 loss 和更新各差了多少。"),
      ans: (p, v) => L("Rounding the logits to BF16 moves the first loss by a few parts in ten thousand and leaves the update pointing the same way, with one minus the cosine below a millionth. Scoring the wrong targets moves the loss by several percent, or not at all at equal odds, and turns the update away, so one minus the cosine is close to one. So agree on a tolerance before you compare, put it between the two, and compare the update as well as the loss, because the update separates them by far more.",
        "logits 舍入到 BF16，第一步的 loss 只差万分之几，更新方向几乎不变，1 减余弦不到百万分之一。计分目标错了，loss 差出百分之几（概率均等时甚至完全一样），更新却转向别处，1 减余弦接近 1。所以对比之前先约定可接受的差异，把它定在这两者之间；而且除了 loss 也要比更新，因为更新把两者拉开得多。"),
      checks: [{ run: 20, expect: (v, p) => v.first && !v.differ && v.first.rel > 1e-6 && v.first.rel < 1e-3 && 1 - v.first.cos < 1e-5 && !passes(v.first, p), says: "BF16 rounding with the right targets moves the first loss by more than 10⁻⁶ and less than 10⁻³, and the update by under 10⁻⁵",
        then: { set: { tol: 1e-3 }, run: 6, expect: (v, p) => passes(v.first, p) && LAB.verdict(v, p).cls === "good", says: "at 10⁻³ the BF16 loop passes without a restart",
          then: { set: { mask: "early" }, run: 30, expect: (v, p) => v.first && v.first.rel > 1e-2 && 1 - v.first.cos > 0.5 && !passes(v.first, p), says: "a mask shifted one early moves the loss by over 1% and turns the update away" } } }] }],

  probe: (v, p) => { const f = v.first; return f ? { lossRef: +f.lossRef.toFixed(4), lossNew: +f.lossNew.toFixed(4), rel: +f.rel.toExponential(1), cos: +f.cos.toFixed(6), dRef: +f.dRef.toFixed(4), dNew: +f.dNew.toFixed(4), pass: passes(f, p), ansRef: +v.ansRef.toFixed(2), ansNew: +v.ansNew.toFixed(2), lastRef: +v.last.lossRef.toFixed(3), lastNew: +v.last.lossNew.toFixed(3), verdict: LAB.verdict(v, p).head } : { down: v.down }; },
  flow(v, p) {
    const S = v.S, c = v.last && v.last.chk, F = { batch: {}, fwd: {}, loss: {}, bwd: {}, sync: {}, opt: {} };
    if (S.step) F[v.stage].dots = [[S.runs * 1e5 + S.stepNo * 2, 0], [S.runs * 1e5 + S.stepNo * 2 + 1, 1]];
    if (v.down) F.batch.text = L(`restarting\nback in ${Math.ceil(S.downEnd - S.t)} s`, `重启中\n${Math.ceil(S.downEnd - S.t)} 秒后恢复`);
    else F.batch.text = "\n\n" + L(`${p.batch} examples\nsame tokens`, `${p.batch} 条样本\n输入一致`);
    F.fwd.text = "\n\n" + L(`logits\nΔ ${c ? sci(c.gap) : "—"}`, `logits\n差 ${c ? sci(c.gap) : "—"}`);
    F.loss.text = "\n\n" + (v.last ? L(`ref ${f3(v.last.lossRef)}\nnew ${f3(v.last.lossNew)}`, `原 ${f3(v.last.lossRef)}\n新 ${f3(v.last.lossNew)}`) : "—");   // each loop's own loss, as on the curve
    F.bwd.text = "\n\n" + L(`update cos\n${c ? f2(c.cos) : "—"}`, `更新余弦\n${c ? f2(c.cos) : "—"}`);
    F.sync.text = "\n\n" + L("one GPU\nno all-reduce", "单卡\n无需同步");
    F.opt.text = "\n\n" + L(`answer P\nref ${f2(v.ansRef)}\nnew ${f2(v.ansNew)}`, `答对概率\n原 ${f2(v.ansRef)}\n新 ${f2(v.ansNew)}`);
    return F;
  },
  verdict(v, p) {
    if (v.down) return { head: L("Restarting both loops", "两边一起重启"), text: L("Both loops reload the same starting weights and replay the same batches, so the comparison starts again from step 0.", "两边重新加载同一组初始权重、重放同样的 batch，对比从第 0 步重新开始。"), cls: "warn" };
    if (!v.first) return { head: L("Running the first step", "正在跑第一步"), text: L("The first step is the one to compare, while both loops still have the same weights.", "最该对比的是第一步，那时两边的权重还完全相同。"), cls: "warn" };
    const f = v.first, ok = passes(f, p), now = L(` Right now the new loop gets ${Math.round(v.ansNew * 100)}% of answers right, against the reference's ${Math.round(v.ansRef * 100)}%.`, `现在新循环答对 ${Math.round(v.ansNew * 100)}%，参考实现是 ${Math.round(v.ansRef * 100)}%。`);
    if (v.differ) {
      if (ok) return { head: L("Your test passes a wrong loop", "测试放过了写错的循环"), cls: "bad", hot: "loss",
        text: (p.test === "loss" ? L(`The first losses are ${f3(f.lossRef)} and ${f3(f.lossNew)}, close enough for your test, but the loops score different targets and the updates' cosine is ${f2(f.cos)}.`, `第一步的 loss 分别是 ${f3(f.lossRef)} 和 ${f3(f.lossNew)}，够得上你的标准，可两边计分的目标不同，两次更新的余弦只有 ${f2(f.cos)}。`)
          : L(`The loops score different targets, but a tolerance of ${sci(p.tol)} is loose enough to let the difference through.`, `两边计分的目标不同，可 ${sci(p.tol)} 的标准太松，把差异放过去了。`)) + now };
      return { head: L("Your test catches the wrong targets", "测试抓住了目标错位"), cls: "bad", hot: "loss",
        text: (p.test === "loss" || f.rel > p.tol ? L(`The first losses differ by ${sci(f.rel)}, more than you accept, because the loops score different targets.`, `第一步的 loss 差了 ${sci(f.rel)}，超出了可接受的范围，因为两边计分的目标不同。`)
          : L(`The first losses match, but the updates' cosine is ${f2(f.cos)}, because the loops score different targets.`, `第一步的 loss 一样，可两次更新的余弦只有 ${f2(f.cos)}，因为两边计分的目标不同。`)) + now };
    }
    if (!ok) return { head: L("Rounding fails your test", "舍入误差没通过测试"), cls: "warn", hot: "fwd",
      text: L(`The targets match, but BF16 logits move the first step by ${sci(testVal(f, p))}, more than the ${sci(p.tol)} you accept. That's rounding, not a bug.`, `计分目标一致，可 BF16 的 logits 让第一步差出 ${sci(testVal(f, p))}，超过了可接受的 ${sci(p.tol)}。这是舍入误差，不是 bug。`) };
    if (p.prec === "bf16" && testVal(f, p) > 0) return { head: L("Same within your tolerance", "在可接受的范围内一致"), cls: "good",
      text: L(`The targets match and BF16 moves the first step by ${sci(testVal(f, p))}, within the ${sci(p.tol)} you accept.`, `计分目标一致，BF16 让第一步差出 ${sci(testVal(f, p))}，在可接受的 ${sci(p.tol)} 之内。`) };
    return { head: L("The two loops agree", "两边完全一致"), cls: "good", text: L("Same targets, the same first loss and the same update, so the two runs stay on top of each other.", "目标一样，第一步的 loss 和更新也一样，两次训练一直重合。") };
  },
  metrics(v, p) {
    const f = v.first, NA = "—";
    return [
      [L("First-step loss", "第一步的 loss"), f ? `${f3(f.lossRef)} · ${f3(f.lossNew)}` : NA, f ? L(`reference · new loop · differ by ${sci(f.rel)}`, `参考 · 新循环 · 相差 ${sci(f.rel)}`) : L("reference · new loop", "参考 · 新循环")],
      [L("Targets that match", "对得上的目标"), f ? L(`${f.match} of ${f.nNew}`, `${f.match} / ${f.nNew}`) : NA, f ? L(`new loop's targets that the reference scores too, out of ${f.nRef}`, `新循环的目标里参考实现也算的，参考共 ${f.nRef} 个`) : ""],
      [L("First update", "第一次更新"), f ? L(`cosine ${f2(f.cos)}`, `余弦 ${f2(f.cos)}`) : NA, f ? L(`answer P ${sgn(f.dRef)} reference · ${sgn(f.dNew)} new`, `答对概率：参考 ${sgn(f.dRef)} · 新 ${sgn(f.dNew)}`) : ""],
      [L("Answer probability now", "现在答对的概率"), v.down ? NA : f2(v.ansNew), L(`new loop · reference ${f2(v.ansRef)} · step ${v.S.stepNo}`, `新循环 · 参考 ${f2(v.ansRef)} · 第 ${v.S.stepNo} 步`)]];
  },
  formula(p, v) {
    const f = v.first;
    return L(`loss = mean of −ln p(target) over the scored positions
at equal odds every p = 1/13, so the loss is ln 13 = ${f3(LN13)} whatever you score
gradient for a position's logits = p − 1 at the target
update = −${p.lr} × mean gradient${f ? `\nfirst step · test value ${sci(testVal(f, p))} against a tolerance of ${sci(p.tol)} · ${passes(f, p) ? "passes" : "fails"}` : ""}`,
      `loss = 对计分位置取 −ln p(目标) 的平均
概率均等时每个 p 都是 1/13，不管算哪些目标，loss 都是 ln 13 = ${f3(LN13)}
某个位置 logits 的梯度 = p − 目标处的 1
更新 = −${p.lr} × 平均梯度${f ? `\n第一步 · 测试值 ${sci(testVal(f, p))}，标准 ${sci(p.tol)} · ${passes(f, p) ? "通过" : "不通过"}` : ""}`);
  },
  chart: {
    title: L("ANSWER PROBABILITY ON HELD-OUT PROMPTS, AND EACH LOOP'S OWN LOSS", "留出提示上的答对概率，以及两边各自的 loss"), every: 0.5, span: 60, min: 1,
    series: [   // drawn in order: each new-loop line lands on top of its reference line when they coincide
      { key: "ansRef", label: L("reference's answer probability", "参考实现的答对概率"), color: "ink-3", dash: true },
      { key: "lossRef", label: L("reference's loss", "参考实现的 loss"), color: "amber", dash: true, axis: "right" },
      { key: "lossNew", label: L("new loop's loss", "新循环的 loss"), color: "orange", axis: "right" },
      { key: "ansNew", label: L("new loop's answer probability", "新循环的答对概率"), color: "blue" }],
    sample: v => v.down || !v.last ? { ansRef: undefined, ansNew: undefined, lossRef: undefined, lossNew: undefined } : { ansRef: v.ansRef, ansNew: v.ansNew, lossRef: v.last.lossRef, lossNew: v.last.lossNew }
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE LOSS · WHICH TARGETS EACH LOOP SCORES IN THE FIRST PACKED ROW", "放大 loss 这一环 · 第一行拼接样本里两边各给哪些目标计分"),
    note: (p, v) => v.S.step ? L(`step ${v.S.stepNo}`, `第 ${v.S.stepNo} 步`) : "",
    legend: [["fill", L("prompt words", "提示里的词")], ["ink-3", L("▸ starts the answer", "▸ 开始回答")], ["green-soft", L("answer", "回答")], ["blue", L("scored by the reference", "参考实现计分")], ["orange", L("scored by the new loop", "新循环计分")], ["red", L("scored by only one of them", "只有一边计分"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, st = S.step, small = w < 500, lw = small ? 58 : 84, fs = small ? 10 : 11.5;
      const rowsY = [6, 36, 66, 96], rh = 24, names = [L("input", "输入"), L("label", "标签"), L("reference", "参考"), L("new loop", "新循环")];
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink2;
      names.forEach((t, i) => g.fillText(K.clip(g, t, lw - 8), 2, rowsY[i] + rh / 2 + 4));
      if (st) {
        /* the first packed row: whole examples up to 24 tokens, or fewer on a narrow screen */
        const cap = Math.min(ROWLEN, Math.floor((w - lw - 4) / (small ? 19 : 25))), cells = [];
        for (const e of st.B) { if (cells.length + e.toks.length > cap) break; e.toks.forEach((t, j) => cells.push({ t, j, e })); }
        const n = Math.max(1, cells.length), ex = cells.filter(c => c.j === 0).length, cw = Math.min(30, (w - lw - 4 - ex * 4) / n);
        let x = lw;
        g.font = `600 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center";
        for (const c of cells) {
          if (c.j === 0 && x > lw) x += 4;
          const { t, j, e } = c, lab = j + 1 < e.toks.length ? e.toks[j + 1] : -1, r = picks(e, "answer").includes(j), q = picks(e, p.mask).includes(j), cx = x + cw / 2;
          K.round(g, x + 1, rowsY[0], cw - 2, rh, 4); g.fillStyle = t === TPL ? C.ink3 : t > TPL ? C.greenSoft : C.fill; g.fill();
          g.fillStyle = t === TPL ? C.paper : C.ink; g.fillText(tok(t), cx, rowsY[0] + 16);
          K.round(g, x + 1, rowsY[1], cw - 2, rh, 4); g.strokeStyle = C.line2; g.lineWidth = 1; g.stroke();
          g.fillStyle = lab < 0 ? C.ink3 : C.ink; g.fillText(lab < 0 ? "—" : tok(lab), cx, rowsY[1] + 16);
          for (const [row, on, col] of [[2, r, C.blue], [3, q, C.orange]]) {
            K.round(g, x + 1, rowsY[row], cw - 2, rh, 4);
            if (on) { g.fillStyle = col; g.fill(); g.fillStyle = C.paper; g.fillText(tok(lab), cx, rowsY[row] + 16); } else { g.strokeStyle = C.line; g.lineWidth = 1; g.stroke(); }
            if (r !== q && on) { g.strokeStyle = C.red; g.lineWidth = 2; K.round(g, x + 1, rowsY[row], cw - 2, rh, 4); g.stroke(); g.lineWidth = 1; }
          }
          x += cw;
        }
        /* this step, from the reference's weights: how one update of each loop would move the answer probability */
        const c = st.chk, top = 134, right = 10, mid = lw + (w - lw - right) / 2, half = (w - lw - right) / 2 - 6, sc = Math.max(Math.abs(c.dRef), Math.abs(c.dNew), 1e-4);
        g.font = `600 ${small ? 9.5 : 10.5}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "left";
        g.fillText(K.clip(g, small ? L("ONE STEP · CHANGE IN ANSWER P", "走一步 · 答对概率的变化") : L("ONE STEP FROM THE REFERENCE'S WEIGHTS · CHANGE IN ANSWER PROBABILITY", "从参考实现的权重走一步 · 答对概率的变化"), w - 8), 2, top);
        g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(mid, top + 6); g.lineTo(mid, h - 4); g.stroke();
        [[c.dRef, C.blue, L("reference", "参考")], [c.dNew, C.orange, L("new loop", "新循环")]].forEach(([d, col, name], i) => {
          const y = top + 10 + i * 26, bw = Math.max(0, half - 50) * Math.abs(d) / sc;
          g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink2; g.textAlign = "left"; g.fillText(K.clip(g, name, lw - 8), 2, y + 12);
          g.fillStyle = col; g.fillRect(d >= 0 ? mid : mid - bw, y + 2, Math.max(1, bw), 14);
          g.font = `600 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink; g.textAlign = d >= 0 ? "left" : "right";
          g.fillText(sgn(d), d >= 0 ? mid + bw + 4 : mid - bw - 4, y + 13);
        });
      }
      if (v.down) {
        const t = L(`Restarting both loops from the starting weights · ${Math.ceil(S.downEnd - S.t)} s left`, `两边从初始权重重启 · 还剩 ${Math.ceil(S.downEnd - S.t)} 秒`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A batch is packed", "拼好一个 batch"), L("Each example is one to four prompt words, the ▸ tag that starts the answer, and a one-token answer that depends on the last word. Examples are packed into rows of 24 tokens, and both loops get exactly the same batch.", "每条样本是一到四个提示词、开始回答的 ▸ 标记，以及一个由最后一个词决定的单 token 回答。样本拼成每行 24 个 token，两边拿到的 batch 完全相同。")],
    [L("Labels shift by one", "标签移一位"), L("Each position predicts the token to its right, so its label is that next token. An example's last token gets no label, so nothing crosses into the next example.", "每个位置预测它右边的 token，所以标签就是下一个 token。样本的最后一个 token 没有标签，不会跨到下一条样本。")],
    [L("The mask picks the targets", "掩码挑出目标"), L("The reference scores only the ▸ position, whose label is the answer. The new loop's mask decides what it scores, and apart from its precision that's the only difference in its code.", "参考实现只给 ▸ 那个位置计分，它的标签就是回答。新循环的掩码决定它给谁计分；除了精度，这是两边代码唯一的区别。")],
    [L("Loss, gradient and update", "loss、梯度和更新"), L("The loss averages minus the log probability of each scored target. For a position's logits the gradient is the probabilities minus a one at the target, so the targets decide the direction, and gradient descent steps against it.", "loss 是各计分目标概率取负对数后的平均。某个位置 logits 的梯度等于概率减去目标处的 1，所以方向由目标决定，梯度下降朝反方向走一步。")],
    [L("The parity test", "对齐测试"), L("At every step the new loop's code also runs on the reference's weights and batch, so any difference comes from the code. Your test looks at the first step, comparing the loss and, if you ask, the update, against the tolerance you set. The bars in the close-up show how one step of each would move the answer probability.", "每一步，新循环的代码还会在参考实现的权重和 batch 上再跑一遍，这样差异只可能来自代码。你的测试看第一步：比 loss，需要的话也比更新，再对照你设的标准。放大图里的横条是两边各走一步会让答对概率怎么变。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how often the new loop's model gives the right answer on prompts it isn't trained on, and the dashed grey line is the reference's. The orange and dashed amber lines are each loop's own loss, on the right axis. When the new loop's lines cover the dashed ones, the loops agree. A restart shows as a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是新循环的模型在留出提示上答对的概率，灰色虚线是参考实现的。橙线和琥珀色虚线是两边各自的 loss，看右轴。新循环的线盖住虚线，说明两边一致。重启时曲线会断开。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is a toy that runs live in your browser, small enough that every loss and gradient is exact. The vocabulary has 13 tokens, eight prompt words, the ▸ tag and four answers, and the answer is set by the last prompt word. The model adds one row of logits for the current token and one for the token before it, which is just enough to learn the answers. Both loops use plain gradient descent on the mean cross-entropy of their scored targets. Pretrained weights are drawn at random with a spread of 0.6, the same for both loops. BF16 is emulated by rounding the weights and the logits to 8 significant bits, round to nearest even, while the weights are stored in full precision. A step is paced at one simulated second and a restart takes 6 s, only to pace the page. Real fine-tuning differs in many ways, with chat templates, end-of-sequence tokens, padding and a pretrained model that already favours some tokens, so the size of each effect here is illustrative, but the mechanism is the same.",
    "这是一个在浏览器里实时运行的玩具模型，小到每个 loss 和梯度都能精确算出。词表有 13 个 token：八个提示词、▸ 标记和四个回答，回答由提示的最后一个词决定。模型把当前 token 的一行 logits 和前一个 token 的一行加起来，刚好够学会这些回答。两边都对计分目标的平均交叉熵做最普通的梯度下降。预训练权重按标准差 0.6 随机生成，两边相同。BF16 用舍入来模拟：权重和 logits 按就近偶数舍入到 8 位有效二进制位，权重本身仍以全精度保存。每步按 1 秒模拟时间推进，重启耗时 6 秒，只是为了控制页面节奏。真实的微调在很多方面不同，比如对话模板、序列结束符、padding，以及一开始就偏好某些 token 的预训练模型，所以这里各种效应的大小只是示意，但机制相同。")
};

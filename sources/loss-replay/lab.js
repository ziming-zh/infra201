/* Loss replay: a fine-tuning run whose loss spikes now and then, and a two-GPU replay rig that works out why, live.
   Built by scripts/lab.py into episodes/loss-replay/interactive.html; checked headless by scripts/lab_check.py.
   The run is generic: a 7B model in BF16 fine-tuned on 8 GPUs, 32 examples a step, only answer tokens scored.
   Weight size: 7e9 parameters × 2 bytes. Load speed, step times, the bug and the label errors are assumptions. */
const B = 32, NEX = 6400, SPE = NEX / B, BASE = 1.2, BADL = 11.6, BUGL = 10, THRESH = 0.1, NBAD = 16;
const RUNG = 8, STEPT = { orig: 1.5, new: 1.35, fixed: 1.35 }, CKPT = 250, RELAUNCH = 60;
const LOADW = 14e9 / 2e9, LAUNCH = 5, FWD1 = 1.2;   // seconds: load the weights from local disk at 2 GB/s, start the replay under one version of the code, one forward pass of a batch on one GPU
const f2 = x => x.toFixed(2);

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const ans = new Uint8Array(NEX), edge = new Uint8Array(NEX);
  for (let e = 0; e < NEX; e++) { ans[e] = 2 + Math.floor(R() * 5); edge[e] = R() < 1 / 1500 ? 1 : 0; }   // an example that ends exactly where a packed sequence ends
  const badList = [], rank = new Map();
  while (badList.length < NBAD) { const e = Math.floor(R() * NEX); if (!edge[e] && !rank.has(e)) { rank.set(e, badList.length); badList.push(e); } }
  const order = new Int32Array(NEX); for (let e = 0; e < NEX; e++) order[e] = e;
  const shuffle = () => { for (let i = NEX - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const x = order[i]; order[i] = order[j]; order[j] = x; } };
  shuffle();
  const nEdge = edge.reduce((a, x) => a + x, 0);
  const S = { t: 0, goal: 0, p: p0, code: p0.code, step: 0, pos: 0, epoch: 1, nextStep: STEPT[p0.code], downUntil: 0, lastCkpt: 0,
    fixed: new Set(), bugKnown: false, incon1: null, spikes: [], queue: [], job: null, done: 0, found: 0, incon: 0, last: null, cur: null,
    losses: [], qhist: [], ticks: [], ans, edge, badList, nEdge, swaps: 0 };
  const isBad = e => rank.has(e) && rank.get(e) < S.p.bad && !S.fixed.has(e);
  const explained = sp => sp.bad.every(e => S.fixed.has(e)) && (sp.edge.length === 0 || S.bugKnown);

  function trainStep() {
    if (S.pos + B > NEX) { S.pos = 0; S.epoch++; shuffle(); }
    const ids = Array.from(order.subarray(S.pos, S.pos + B)); S.pos += B;
    const per = new Float32Array(B), nrm = new Float32Array(B);
    let sum = 0, tok = 0;
    for (let k = 0; k < B; k++) {
      const e = ids[k], nl = BASE * (0.9 + 0.2 * R());
      per[k] = isBad(e) ? BADL : edge[e] && S.code === "new" ? BUGL : nl; nrm[k] = nl;
      sum += per[k] * ans[e]; tok += ans[e];
    }
    const loss = sum / tok; S.step++;
    S.cur = { id: S.step, cls: cls(ids) };
    S.losses.push([S.t, loss]);
    if (S.step % CKPT === 0) S.lastCkpt = S.step;
    if (loss > BASE + THRESH) {   // the loss is known before the update, so the weights can still be copied as they were
      const sp = { id: S.spikes.length, step: S.step, t: S.t, code: S.code, ids, per, nrm, tok, loss, snap: S.p.start === "before", ck: S.lastCkpt, status: "queued",
        bad: ids.filter(isBad), edge: ids.filter(e => edge[e] && S.code === "new"), swap: 0.9 + 0.2 * R() };
      S.spikes.push(sp);
      if (explained(sp)) sp.status = "explained"; else S.queue.push(sp);   // a spike a known cause explains needs no replay
    }
    S.nextStep = S.t + STEPT[S.code];
  }
  const cls = ids => ids.some(isBad) ? 3 : S.code === "new" && ids.some(e => edge[e]) ? 4 : 0;
  S.peek = j => { const a = S.pos + (j - 1) * B; return a + B <= NEX ? cls(Array.from(order.subarray(a, a + B))) : 0; };   // the loader's read-ahead

  /* plan one investigation: get the weights from right before the spike's update, replay, then the tests */
  function startJob() {
    while (S.queue.length) {
      const sp = S.queue.shift(), p = S.p;
      if (explained(sp)) { sp.status = "explained"; continue; }
      if (p.start === "before" && !sp.snap) { sp.status = "nosnap"; S.last = S.incon1 = { kind: "nosnap", t: S.t, sp }; continue; }
      const G = p.gpus, run = sp.code, other = run !== "orig", keep = p.pack === "keep";
      let sus = 0; for (let k = 1; k < B; k++) if (sp.per[k] > sp.per[sus]) sus = k;
      /* one cell: the batch (spike or control, which swaps only the suspect for an ordinary example) under one version of the code */
      const cell = (control, code) => {
        let s = 0, n = 0;
        for (let k = 0; k < B; k++) {
          const e = sp.ids[k];
          if (control && k === sus) { s += sp.swap * BASE * 4; n += 4; continue; }
          let l = sp.bad.includes(e) ? BADL : edge[e] && code === "new" && keep ? BUGL : sp.nrm[k];
          if (p.start === "current") l = sp.bad.includes(e) ? 0.82 * l : l * (0.97 + 0.003 * (e % 7));   // later weights: the update already pulled the wrong label in
          s += l * ans[e]; n += ans[e];
        }
        return s / n;
      };
      let t = S.t + LOADW, retrain = 0;
      if (p.start === "ckpt") { retrain = Math.max(0, sp.step - 1 - sp.ck); t += retrain * STEPT[run] * RUNG / G; }   // train forward again from the checkpoint to right before the spike
      const wEnd = t, tests = [];
      let lastCode = null;
      const test = (r, c) => { const code = c ? run : "orig"; if (code !== lastCode) { t += LAUNCH; lastCode = code; } t += FWD1 / G; const val = cell(r === 0, code); tests.push({ r, c, at: t, val }); return val; };
      const first = test(1, other ? 1 : 0), match = Math.abs(first - sp.loss) < 0.005;
      let kind;
      if (!match) kind = p.start === "current" ? "current" : "pack";
      else if (!other) { test(0, 0); kind = "data"; }
      else if (p.design === "one") { test(0, 1); const hiOrig = test(1, 0) > BASE + THRESH; test(0, 0); kind = hiOrig ? "data" : "code"; }
      else { test(0, 0); kind = "both"; }
      S.job = { sp, t0: S.t, wEnd, end: t, tests, kind, sus, retrain, other, G, start: p.start, design: p.design };
      sp.status = "running";
      return;
    }
  }
  function finishJob() {
    const J = S.job, sp = J.sp; S.job = null; S.done++;
    if (J.kind === "data") { S.fixed.add(sp.ids[J.sus]); S.found++; S.ticks.push([S.t, "green"]); }   // the source shows the label is wrong, so it's corrected
    else if (J.kind === "code") { if (!S.bugKnown) { S.found++; S.ticks.push([S.t, "green"]); } S.bugKnown = true; }
    else S.incon++;
    sp.status = J.kind === "data" || J.kind === "code" ? "found" : "incon";
    S.last = { kind: J.kind, t: S.t, sp, job: J };
    if (sp.status === "incon") S.incon1 = S.last;
    for (const x of S.spikes) if (x.status !== "explained" && x.status !== "queued" && explained(x)) x.status = "explained";
    if (S.ticks.length > 200) S.ticks.shift();
  }
  function requeue() {   // a new method: the evidence that's kept is tried again
    S.incon1 = null;
    if (S.job) { S.job.sp.status = "queued"; S.queue.unshift(S.job.sp); S.job = null; }
    for (const x of S.spikes) if ((x.status === "incon" || x.status === "nosnap") && !explained(x) && !S.queue.includes(x)) { x.status = "queued"; S.queue.push(x); }
    S.queue.sort((a, b) => a.id - b.id);
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let n = 0;
      while (S.t < target && n++ < 5000) {
        if (!S.job && S.queue.length) startJob();
        const down = S.downUntil > S.t;
        let tn = down ? S.downUntil : S.nextStep, ev = down ? "up" : "step";
        if (S.job && S.job.end < tn) { tn = S.job.end; ev = "job"; }
        if (tn > target) { S.t = target; break; }
        S.t = tn;
        if (ev === "job") finishJob();
        else if (ev === "up") { S.code = S.p.code; S.downUntil = 0; S.nextStep = S.t + STEPT[S.code]; }
        else trainStep();
      }
      while (S.losses.length && S.losses[0][0] < S.t - 30) S.losses.shift();
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length > 1 && S.qhist[0][0] < S.t - 90) S.qhist.shift();
    },
    set(p, id) {
      S.p = p;
      if (id === "code") { S.downUntil = S.t + RELAUNCH; S.cur = null; }   // a code change relaunches the run from a checkpoint
      if (id === "start" || id === "design" || id === "pack") requeue();
    },
    view() {
      let unexpl = 0, recent = 0, nosnap = 0;
      for (const x of S.spikes) { if (x.status !== "explained" && !explained(x)) { unexpl++; if (x.status === "nosnap") nosnap++; } if (x.step > S.step - 200) recent++; }
      let peak; for (const [t, l] of S.losses) if (t > S.t - 1.5 && (peak === undefined || l > peak)) peak = l;
      const h = S.qhist[0], queue = S.queue.length + (S.job ? 1 : 0);
      return { S, unexpl, recent, nosnap, queue, peak, down: S.downUntil > S.t, growing: queue >= 3 && h && S.queue.length > h[1] + 1,
        slow: !!(S.job && S.job.retrain && S.job.wEnd - S.t > 60), badLeft: S.badList.slice(0, S.p.bad).filter(e => !S.fixed.has(e)).length };
    }
  };
}

const runSpikes = (p, v) => v.badLeft + (p.code === "new" && !v.S.bugKnown ? v.S.nEdge : 0);   // causes left that will spike once an epoch
const KINDS = {
  current: [L("Replays don’t match the run", "重放对不上原来的记录"), L("The weights have moved on since the spike, so no replay gets the recorded loss back, and a result that doesn’t match isn’t evidence.", "出尖峰之后权重已经又更新过，重放怎么也得不到记录里的 loss，对不上的结果不能当证据。")],
  pack: [L("The replay misses some spikes", "重放复现不了部分尖峰"), L("The replay packs the batch again for its own GPUs, so an example that ended a packed sequence in the run no longer does, and the loss comes back different from the recorded one.", "重放按自己的 GPU 数重新打包这个 batch，原来恰好在序列末尾的样本不再在末尾，算出的 loss 和记录的不一样。")],
  both: [L("Each test changes two things", "每次测试改了两样东西"), L("The spike batch runs under the new code and the control batch under the original, so when they differ, either the batch or the code could explain it.", "尖峰批次用新代码跑，对照批次用原代码跑，两者不同时，既可能是批次的问题，也可能是代码的问题。")],
  nosnap: [L("No weights saved for old spikes", "早先的尖峰没存权重"), L("Spikes logged before the snapshots were on have no weights from before their update, so they wait until their cause shows up again.", "打开快照之前记下的尖峰，没有更新前的权重，只能等同样的原因再出现一次。")]
};

const LAB = {
  makeSim,
  lede: L("When the loss jumps for one step, was it the data or the code? A fine-tuning run keeps training while every spike is logged with its batch, and two spare GPUs replay it to find out. You decide which weights a replay starts from, what each test changes and how the replay packs the batch, and you can deploy a code fix. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom.",
    "某一步的 loss 突然跳高，是数据的问题还是代码的问题？一个微调任务一直在训练，每次尖峰都连同它的 batch 记下来，两张空闲的 GPU 负责重放、找原因。你来决定重放从哪份权重开始、每次测试改什么、重放怎么打包这个 batch，也可以上线修好的代码。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how the replays work on the left and watch the spikes on the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改重放的做法，看曲线上的尖峰。"),
  flowTitle: L("THE WHOLE JOB · A FINE-TUNING RUN ON 8 GPUS", "整个任务 · 8 张 GPU 上的微调任务"),
  enter: "loader",
  speed: 16,
  speeds: [4, 16, 64],
  settle: 12,
  controls: [
    { id: "code", type: "seg", label: L("Training code", "训练代码"), short: L("the training code", "训练代码"), value: "new", options: [["orig", L("Original", "原版")], ["new", L("New", "新版")], ["fixed", L("New, fixed", "新版修复后")]],
      hint: p => (p.code === "orig" ? L("1.5 s a step.", "每步 1.5 秒。") : p.code === "new" ? L("The new packing makes a step 1.35 s, but it scores prompt tokens for an example that ends a packed sequence.", "新的打包方式让每步只要 1.35 秒，但样本恰好在序列末尾时，它会把提示的 token 拿去计分。") : L("1.35 s a step, with the scoring at sequence ends fixed.", "每步 1.35 秒，序列末尾的计分已经修好。")) + L(" A change relaunches the run.", " 改代码要重启任务。") },
    { id: "bad", type: "range", label: L("Mislabeled examples", "标错的样本"), short: L("the mislabeled examples", "错标样本数"), value: 4, steps: [0, 1, 2, 4, 8, 16],
      fmt: v => L(v === 1 ? "1 example" : v + " examples", v + " 条"), hint: () => L("Out of 6,400. Each one comes back once an epoch until it's found.", "共 6,400 条。每一轮都会再出现一次，直到被找出来。") },
    { id: "start", type: "seg", label: L("A replay starts from", "重放从哪份权重开始"), short: L("the replay's starting weights", "重放的起点"), value: "before", options: [["before", L("Saved before the update", "更新前存下的")], ["ckpt", L("Last checkpoint", "上一个 checkpoint")], ["current", L("Current weights", "当前权重")]],
      hint: p => p.start === "before" ? L("The loss is known before the update runs, so the run copies the weights of any step that spikes.", "loss 在参数更新之前就算出来了，所以一旦尖峰，任务就先把权重存一份。")
        : p.start === "ckpt" ? L(`Retrain on the replay GPUs from the checkpoint, saved every ${CKPT} steps, up to the spike, then test.`, `在重放用的 GPU 上从 checkpoint（每 ${CKPT} 步存一次）一路训练到尖峰那一步，再测试。`) : L("Load whatever the run has now, which has moved on since the spike.", "直接拿任务现在的权重，它在尖峰之后已经又更新过。") },
    { id: "design", type: "seg", label: L("What each test changes", "每次测试改什么"), short: L("the test design", "测试设计"), value: "one", options: [["one", L("One thing at a time", "一次只改一样")], ["both", L("Batch and code together", "批次和代码一起改")]],
      hint: p => p.design === "one" ? L("Four tests run the spike batch and a control that swaps only its worst example, each under both versions of the code.", "四次测试：尖峰批次和只换掉最差一条的对照批次，各用两版代码跑一遍。") : L("Two tests run the spike batch under the new code against the control batch under the original.", "两次测试：尖峰批次用新代码，对照批次用原代码。") },
    { id: "pack", type: "seg", label: L("How the replay packs the batch", "重放怎么打包"), short: L("the replay's packing", "重放的打包方式"), value: "keep", options: [["keep", L("As the run did", "和原任务一样")], ["repack", L("Again, for its GPUs", "按自己的卡重新打包")]],
      hint: p => p.pack === "keep" ? L("The replay feeds the run's packed sequences in their original order.", "重放按原任务打好的序列和顺序来喂。") : L("The data loader packs the batch again for the replay's GPU count, so sequence boundaries move.", "数据加载器按重放的 GPU 数重新打包，序列的边界会移动。") },
    { id: "gpus", type: "range", label: L("Replay GPUs", "重放用的 GPU"), short: L("the replay GPUs", "重放 GPU 数"), value: 2, steps: [1, 2, 4, 8], fmt: v => v + " GPU" + (v > 1 ? "s" : ""),
      hint: p => L(`A test on ${p.gpus} GPU${p.gpus > 1 ? "s" : ""} takes ${fmtT(FWD1 / p.gpus)} once the weights are loaded.`, `权重加载好以后，${p.gpus} 张卡跑一次测试要 ${fmtT(FWD1 / p.gpus)}。`) }],
  questions: [
    { k: L("ONE CHANGE AT A TIME", "一次只改一样"), q: L("The loss started spiking after the new code went out. Is the code to blame?", "新代码上线后 loss 开始出尖峰，是代码的错吗？"),
      set: { code: "new", bad: 4, start: "before", design: "both", pack: "keep", gpus: 2 }, speed: 16,
      try: L("Each test runs the spike batch under the new code against the control batch under the original, so watch the unexplained spikes pile up on the right axis. Then switch to changing one thing at a time. Once a replay finds what the new code does wrong, switch the code to the fixed version and watch the spikes.",
        "每次测试都拿尖峰批次跑新代码，拿对照批次跑原代码，看右轴上没解释的尖峰越积越多。然后改成一次只改一样。等重放找出新代码错在哪，把代码换成修复后的版本，再看尖峰。"),
      ans: (p, v) => { const S = v.S;
        return L(`When one test changes the batch and the code at once, a spike under the new code next to a normal control under the original could come from either change, so none of those spikes gets explained. With one change at a time, all four tests start from the same saved weights. A spike that stays high under both versions of the code follows the batch, and reading the source shows a wrong label, so it's corrected and that example stops spiking. ${S.fixed.size} labels were fixed that way. A spike that shows up only under the new code on that batch needs both, and comparing which positions each version scores shows the new code scoring prompt tokens for an example that ends a packed sequence. The fixed code relaunches the run, a ${RELAUNCH} s gap on the curve, and after that the spikes stop. Change one thing at a time, because that's what lets the result point at one cause.`,
          `一次测试同时换了批次和代码，新代码下的尖峰和原代码下正常的对照放在一起，两样改动都可能是原因，所以这些尖峰一个也解释不了。一次只改一样，四次测试都从同一份存下的权重开始。两版代码下都高的尖峰跟着批次走，再去读原始数据，发现标注错了，改正以后这条样本就不再出尖峰，这样一共改正了 ${S.fixed.size} 个标注。只在新代码、只在这个批次上出现的尖峰，两样都少不了。比较两版代码各自给哪些位置计分，就能看出新代码在样本恰好结束一个打包序列时，把提示的 token 拿去计分。换上修好的代码要重启任务，曲线上空出 ${RELAUNCH} 秒，之后尖峰就没了。一次只改一样，结果才指得出是哪一个原因。`); },
      checks: [{ run: 300, expect: v => v.unexpl >= 5 && v.S.found === 0, says: "testing the batch and the code together explains no spike",
        then: { set: { design: "one" }, run: 240, expect: v => v.unexpl === 0 && v.S.fixed.size >= 3 && v.S.bugKnown, says: "one change at a time finds the wrong labels and the code bug",
          then: { set: { code: "fixed" }, run: 330, expect: v => v.S.spikes.every(x => x.step <= v.S.step - 150), says: "with the fixed code the spikes stop" } } }] },
    { k: L("THE RIGHT WEIGHTS", "从哪份权重开始"), q: L("Do you need the weights from right before the spike's update?", "非得用尖峰那一步更新前的权重吗？"),
      set: { code: "orig", bad: 8, start: "ckpt", design: "one", pack: "keep", gpus: 2 }, speed: 16,
      try: L("Each replay first retrains on two GPUs from the last checkpoint up to the spike, so watch the queue of spikes on the right axis. Then switch to starting from the current weights, which is fast. Last, switch to the weights saved before the update and give it an epoch or two.",
        "每次重放都要先在两张卡上从上一个 checkpoint 一路训练到尖峰那一步，看右轴上排队的尖峰。然后改成从当前权重开始，这样很快。最后改成用更新前存下的权重，再等一两轮。"),
      ans: (p, v) => { const avg = CKPT / 2 * STEPT[p.code] * RUNG / p.gpus;
        return L(`From the last checkpoint, a replay first has to retrain every step up to the spike, about ${CKPT / 2} steps on average. The run does a step in ${STEPT[p.code]} s on ${RUNG} GPUs, so on ${p.gpus} that's about ${fmtT(avg)}, while a new spike arrives every half minute or so, and the queue only grows. The current weights load in ${fmtT(LOADW)}, but the run has updated them since the spike, including on the wrong label itself, so no replay gets the recorded loss back. A replay that doesn't match the original isn't evidence, whatever it says. The loss is known before the update runs, so the run can copy the weights of a spiking step right then. A replay from that copy matches the recorded loss and needs about ${fmtT(LOADW + 2 * LAUNCH + 4 * FWD1 / p.gpus)}. Spikes logged before the copies were on can't be replayed, but each wrong label comes back within an epoch and gets found then.`,
          `从上一个 checkpoint 开始，重放得先把到尖峰为止的每一步重新训练一遍，平均约 ${CKPT / 2} 步。原任务在 ${RUNG} 张卡上每步 ${STEPT[p.code]} 秒，换到 ${p.gpus} 张卡上约需 ${fmtT(avg)}，可新的尖峰大约半分钟就来一个，队列只会越排越长。当前权重 ${fmtT(LOADW)} 就能加载好，但尖峰之后任务已经更新过它，连那条错标样本本身也训练过了，所以没有哪次重放能得到记录里的 loss。对不上原任务的重放，不管说什么都不能当证据。loss 在参数更新之前就算出来了，所以任务可以在尖峰那一步当场把权重存一份。从这份权重重放，loss 和记录一致，每次约 ${fmtT(LOADW + 2 * LAUNCH + 4 * FWD1 / p.gpus)}。打开快照之前记下的尖峰没法重放，但每条错标样本一轮之内都会再出现，那时就会被找出来。`); },
      checks: [{ run: 300, expect: v => v.queue >= 4 && v.S.found <= 1, says: "retraining from the checkpoint can't keep up with the spikes",
        then: { set: { start: "current" }, run: 180, expect: v => v.queue <= 2 && v.S.found <= 1 && v.unexpl >= 5 && v.S.last && v.S.last.kind === "current", says: "the current weights are fast but no replay matches the recorded loss",
          then: { set: { start: "before" }, run: 620, expect: v => v.unexpl === 0 && v.S.fixed.size === 8, says: "with the weights saved before the update every wrong label is found within an epoch or two" } } }] },
    { k: L("THE SAME LAYOUT", "同样的布局"), q: L("Can a replay on two GPUs reproduce every spike?", "两张卡上的重放，能复现每一个尖峰吗？"),
      set: { code: "new", bad: 4, start: "before", design: "one", pack: "repack", gpus: 2 }, speed: 16,
      try: L("The replay lets the data loader pack the batch again for two GPUs. Watch which spikes get explained and which stay on the right axis. Then switch the packing to the run's own.",
        "重放让数据加载器按两张卡重新打包这个 batch。看哪些尖峰得到了解释，哪些一直留在右轴上。然后把打包方式换成和原任务一样。"),
      ans: (p, v) => L(`A wrong label gives the same loss however the batch is packed, because attention stays inside each example. So those replays match the recorded loss, and the labels get fixed. The new code's bug only fires for an example that ends a packed sequence, and packing the batch again for ${p.gpus} GPUs moves the sequence ends. Those replays come back near ${f2(BASE)} instead of the recorded spike, so they don't count, and the spikes stay unexplained. With the run's own packing the replay reproduces them, and the tests point at the new code. Before you trust a small replay, check that it scores the same positions and gets the same loss as the run, and if it doesn't, rebuild the run's layout.`,
        `错标样本不管怎么打包，loss 都一样，因为注意力只在每条样本内部。所以这些重放和记录的 loss 一致，标注都被改正了。新代码的毛病只在样本恰好结束一个打包序列时才出现，而按 ${p.gpus} 张卡重新打包会挪动序列的结尾。这些重放算出来接近 ${f2(BASE)}，而不是记录里的尖峰，所以不算数，这些尖峰一直得不到解释。按原任务的打包方式，重放就能复现它们，测试也指向新代码。相信一个小规模重放之前，先确认它计分的位置和得到的 loss 都和原任务一样，对不上就按原任务的布局重来。`),
      checks: [{ run: 300, expect: v => v.S.fixed.size >= 3 && !v.S.bugKnown && v.unexpl >= 2 && v.S.last && v.S.spikes.some(x => x.status === "incon"), says: "repacked replays explain the wrong labels but not the code bug",
        then: { set: { pack: "keep" }, run: 150, expect: v => v.S.bugKnown && v.unexpl === 0, says: "with the run's packing the replay reproduces the code bug" } }] }],

  probe: (v, p) => ({ unexpl: v.unexpl, queue: v.queue, spikes: v.S.spikes.length, fixed: v.S.fixed.size, bug: v.S.bugKnown, incon: v.S.incon, last: v.S.last ? v.S.last.kind : "-", lastSpike: v.S.spikes.length ? v.S.spikes[v.S.spikes.length - 1].step : "-", step: v.S.step }),
  flow(v, p) {
    const S = v.S, down = v.down;
    const ahead = []; for (let j = 1; j <= 3 && !down; j++) ahead.push(["b" + (S.step + j), S.peek(j)]);
    return {
      src: { text: L(`${NEX} examples\n${v.badLeft} mislabeled`, `${NEX} 条样本\n错标 ${v.badLeft} 条`) },
      prep: { text: L(`${S.fixed.size} label${S.fixed.size === 1 ? "" : "s"}\nfixed`, `已改正\n${S.fixed.size} 个标注`) },
      shards: { gauge: S.pos / NEX, gaugeLabel: L(`epoch ${S.epoch}`, `第 ${S.epoch} 轮`) },
      loader: { dots: ahead },
      step: { dots: S.cur && !down ? [["b" + S.cur.id, S.cur.cls]] : [], text: "\n\n" + (down ? L("relaunching", "重启中") : v.peak !== undefined ? L(`loss ${f2(v.peak)}`, `loss ${f2(v.peak)}`) : "") },
      ckpt: { dots: (S.job ? [S.job.sp] : []).concat(S.queue).slice(0, 40).map(x => ["k" + x.id, x === (S.job && S.job.sp) ? 4 : 3, "step"]), count: v.unexpl }
    };
  },
  verdict(v, p) {
    const S = v.S, last = S.incon1 && S.t - S.incon1.t < 240 ? S.incon1 : null;
    if (v.down) return { head: L("Relaunching the run", "任务重启中"), cls: "warn", hot: "step", text: L(`The run saves a checkpoint and starts again with the new code, so no steps run for about ${RELAUNCH} s.`, `任务先存 checkpoint，再换上新代码重新启动，大约 ${RELAUNCH} 秒里一步也不跑。`) };
    if (S.bugKnown && S.code === "new") return { head: L("The new code mis-scores some examples", "新代码给部分样本计错了分"), cls: "bad", hot: "step",
      text: L("Replays show the spike needs both the example and the new code, which scores prompt tokens when an example ends a packed sequence. Deploy the fixed code.", "重放表明尖峰要样本和新代码同时在场才出现：样本恰好结束一个打包序列时，新代码把提示的 token 拿去计分。换上修好的代码。") };
    if (v.slow || v.growing) return { head: L("Replays can't keep up", "重放跟不上尖峰"), cls: "bad", hot: "ckpt",
      text: S.job && S.job.retrain ? L(`Each replay first retrains ${S.job.retrain} steps from the checkpoint on ${S.job.G} GPUs, and new spikes arrive faster than that.`, `每次重放都得先在 ${S.job.G} 张卡上从 checkpoint 重新训练 ${S.job.retrain} 步，新的尖峰来得比这快。`)
        : L("Spikes arrive faster than the replay GPUs get through them.", "尖峰来得比重放 GPU 处理得快。") };
    if (last && v.unexpl > 0 && KINDS[last.kind]) { const k = KINDS[last.kind]; return { head: k[0], cls: last.kind === "nosnap" ? "warn" : "bad", hot: last.kind === "pack" ? "loader" : last.kind === "both" ? "step" : "ckpt", text: k[1] }; }
    if (v.unexpl > 0) return { head: L("Replaying a spike", "正在重放尖峰"), cls: "warn", hot: "ckpt", text: L(`${v.unexpl} spike${v.unexpl > 1 ? "s are" : " is"} logged and waiting for an explanation.`, `有 ${v.unexpl} 个尖峰记下了，还在等解释。`) };
    if (!S.spikes.length) return { head: L("No spikes yet", "还没有尖峰"), cls: "good", text: L(`The loss sits near ${f2(BASE)}, and every step's batch is logged in case it jumps.`, `loss 稳在 ${f2(BASE)} 附近，每一步的 batch 都记了下来，以防它跳高。`) };
    return { head: L("Every spike is explained", "每个尖峰都有了解释"), cls: "good", text: L(`${S.fixed.size} wrong labels were found and fixed` + (S.bugKnown ? ", and so was the new code's scoring bug." : "."), `找出并改正了 ${S.fixed.size} 个错误标注` + (S.bugKnown ? "，新代码的计分错误也找到了。" : "。")) };
  },
  metrics(v, p) {
    const S = v.S, J = S.job;
    const doing = !J ? L("the replay GPUs are idle", "重放 GPU 空闲") : S.t < J.wEnd ? (J.retrain ? L(`retraining ${J.retrain} steps first`, `先重新训练 ${J.retrain} 步`) : L("loading the weights", "正在加载权重"))
      : L(`test ${Math.min(J.tests.length, J.tests.filter(x => x.at <= S.t).length + 1)} of ${J.tests.length}`, `第 ${Math.min(J.tests.length, J.tests.filter(x => x.at <= S.t).length + 1)} / ${J.tests.length} 次测试`);
    return [
      [L("Unexplained spikes", "没解释的尖峰"), v.unexpl, L(`${S.spikes.length} so far · ${v.recent} in the last 200 steps`, `累计 ${S.spikes.length} · 最近 200 步 ${v.recent} 个`)],
      [L("Waiting for a replay", "等待重放"), v.queue, doing],
      [L("Causes found", "找到的原因"), S.fixed.size + (S.bugKnown ? 1 : 0), L(`${S.fixed.size} labels fixed`, `改正 ${S.fixed.size} 个标注`) + (S.bugKnown ? L(" · 1 code bug", " · 1 个代码错误") : "")],
      [L("Replays run", "完成的重放"), S.done, L(`${S.found} found a cause · ${S.incon} didn't`, `${S.found} 次找到原因 · ${S.incon} 次没有`)]];
  },
  formula(p, v) {
    const per = SPE * STEPT[v.S.code], n = runSpikes(p, v), test = LOADW + 2 * LAUNCH + 4 * FWD1 / p.gpus, ck = CKPT / 2 * STEPT[v.S.code] * RUNG / p.gpus;
    return L(`one wrong label: (${BADL} − ${BASE}) × its 2 to 6 answer tokens ÷ about 128 scored tokens ≈ +0.16 to +0.5
replay from saved weights: ${fmtT(LOADW)} to load + 2 code versions × ${LAUNCH} s + 4 tests ≈ ${fmtT(test)}
from the last checkpoint: about ${CKPT / 2} steps × ${STEPT[v.S.code]} s × ${RUNG} ÷ ${p.gpus} GPUs ≈ ${fmtT(ck)} more
${n} causes left, each spiking once an epoch of ${fmtT(per)}${n ? ` · a spike about every ${fmtT(per / n)}` : ""}`,
      `一条错标样本：(${BADL} − ${BASE}) × 它的 2 到 6 个答案 token ÷ 约 128 个计分 token ≈ +0.16 到 +0.5
从存下的权重重放：加载 ${fmtT(LOADW)} + 2 版代码 × ${LAUNCH} 秒 + 4 次测试 ≈ ${fmtT(test)}
从上一个 checkpoint：约 ${CKPT / 2} 步 × ${STEPT[v.S.code]} 秒 × ${RUNG} ÷ ${p.gpus} 张卡 ≈ 另加 ${fmtT(ck)}
还剩 ${n} 个原因，每轮（${fmtT(per)}）各出一次尖峰${n ? ` · 约每 ${fmtT(per / n)} 一个` : ""}`);
  },
  chart: {
    title: L("TRAINING LOSS PER STEP, AND SPIKES NOT YET EXPLAINED", "每步的训练 loss，以及还没解释的尖峰"), every: 1.5, span: 300, base: 1, min: 0.4,
    series: [
      { key: "loss", label: L("training loss", "训练 loss"), color: "blue" },
      { key: "base", label: L("the loss without spikes", "没有尖峰时的 loss"), color: "ink-3", dash: true },
      { key: "unexpl", label: L("spikes not yet explained", "还没解释的尖峰"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ loss: v.down ? undefined : v.peak, base: BASE, unexpl: v.unexpl }),
    ticks: v => v.S.ticks, tickLabel: L("a replay found a cause", "重放找到了原因"), tickColor: "green"
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE REPLAY · TWO BATCHES, TWO VERSIONS OF THE CODE, THE SAME WEIGHTS", "放大重放 · 两个批次、两版代码、同一份权重"),
    note: (p, v) => L(`${p.gpus} replay GPU${p.gpus > 1 ? "s" : ""} · ${v.queue} waiting`, `${p.gpus} 张重放 GPU · ${v.queue} 个排队`),
    legend: [["blue", L("normal loss", "正常的 loss")], ["orange", L("spike", "尖峰")], ["red", L("doesn’t match the recorded loss", "和记录的 loss 对不上")], ["fill", L("not run", "没跑")],
      ["green", L("the suspect example", "嫌疑样本")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, J = S.job, L0 = S.last, small = w < 520, fs = small ? 10 : 11.5;
      const sp = J ? J.sp : L0 && L0.sp ? L0.sp : null, job = J || (L0 && L0.job) || null;
      g.textAlign = "left"; g.fillStyle = C.ink2; g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
      if (!sp) { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(K.clip(g, L(`No spike yet. The loss sits near ${f2(BASE)}, and each step's batch is logged.`, `还没有尖峰。loss 稳在 ${f2(BASE)} 附近，每一步的 batch 都记了下来。`), w - 10), w / 2, h / 2); return; }
      const codeName = c => c === "new" ? L("new code", "新代码") : c === "fixed" ? L("fixed code", "修复后的代码") : L("original code", "原代码");
      g.fillText(K.clip(g, L(`Spike at step ${sp.step} · recorded loss ${f2(sp.loss)} · ${codeName(sp.code)}`, `第 ${sp.step} 步的尖峰 · 记录的 loss ${f2(sp.loss)} · ${codeName(sp.code)}`), w - 4), 0, 12);
      /* the table: rows are the control and the spike batch, columns the original code and the code the run used */
      const tw = small ? w : w * 0.5, tx = small ? 0 : 0, ty = 22, lw = small ? 72 : 96, cols = sp.code === "orig" ? 1 : 2, cw = (tw - lw - 6) / cols, ch = small ? 30 : 38;
      g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let c = 0; c < cols; c++) g.fillText(K.clip(g, cols === 1 ? codeName("orig") : c ? codeName(sp.code) : codeName("orig"), cw - 4), tx + lw + cw * (c + .5), ty + 10);
      g.textAlign = "right";
      [L("control", "对照批次"), L("spike batch", "尖峰批次")].forEach((t, r) => g.fillText(t, tx + lw - 6, ty + 16 + r * (ch + 4) + ch / 2 + 4));
      for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
        const x = tx + lw + c * cw, y = ty + 16 + r * (ch + 4), cc = cols === 1 ? 0 : c;
        const tt = job && job.sp === sp ? job.tests.find(q => q.r === r && q.c === (cols === 1 ? 0 : cc)) : null, done = tt && tt.at <= S.t, running = tt && !done && J && (J.tests.find(q => q.at > S.t) === tt) && S.t >= J.wEnd;
        const mism = done && r === 1 && c === cols - 1 && Math.abs(tt.val - sp.loss) >= 0.005;
        g.fillStyle = !done ? C.fill : mism ? C.redSoft : tt.val > BASE + THRESH ? C.orangeSoft : C.blueSoft;
        K.round(g, x + 2, y, cw - 4, ch, 6); g.fill();
        if (done) { g.strokeStyle = mism ? C.red : tt.val > BASE + THRESH ? C.orange : C.blue; g.lineWidth = 1.5; K.round(g, x + 2, y, cw - 4, ch, 6); g.stroke(); }
        g.textAlign = "center"; g.fillStyle = done ? C.ink : C.ink3; g.font = `700 ${small ? 12 : 15}px ui-monospace,Menlo,monospace`;
        g.fillText(done ? f2(tt.val) + (r === 1 && c === cols - 1 ? (mism ? " ≠" : " =") : "") : running ? "…" : tt ? "" : L("not run", "没跑"), x + cw / 2, y + ch / 2 + 5);
      }
      /* the spike batch's examples: each one's loss, the suspect marked */
      const bx = small ? 0 : w * 0.54, by = small ? ty + 16 + 2 * (ch + 4) + 6 : ty + 4, bw = small ? w : w * 0.46, bh = small ? h - by - 46 : h - by - 52, n = B, step = bw / n;
      let sus = 0; for (let k = 1; k < B; k++) if (sp.per[k] > sp.per[sus]) sus = k;
      g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(bx, by + bh); g.lineTo(bx + bw, by + bh); g.stroke();
      for (let k = 0; k < n; k++) {
        const val = sp.per[k], hh = Math.max(1, bh * Math.min(1, val / 12));
        g.fillStyle = k === sus ? C.green : val > 3 ? C.orange : C.blue; g.fillRect(bx + k * step + 1, by + bh - hh, Math.max(1, step - 2), hh);
      }
      g.fillStyle = C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      g.fillText(K.clip(g, L(`loss of each example in the spike batch · suspect ${f2(sp.per[sus])}`, `尖峰批次里每条样本的 loss · 嫌疑样本 ${f2(sp.per[sus])}`), bw), bx, by + bh + 13);
      /* what's happening now, and the result */
      let line;
      if (J && J.sp === sp && S.t < J.wEnd) {
        const f = clamp((S.t - J.t0) / Math.max(1e-6, J.wEnd - J.t0), 0, 1), y = h - 24;
        g.fillStyle = C.fill; g.fillRect(0, y, w, 5); g.fillStyle = J.retrain ? C.amber : C.blue; g.fillRect(0, y, w * f, 5);
        line = J.retrain ? L(`retraining ${J.retrain} steps from the checkpoint at step ${sp.ck} · ${fmtT(J.wEnd - S.t)} left`, `从第 ${sp.ck} 步的 checkpoint 重新训练 ${J.retrain} 步 · 还剩 ${fmtT(J.wEnd - S.t)}`)
          : J.start === "current" ? L("loading the run's current weights", "正在加载任务当前的权重") : L("loading the weights saved before the spike's update", "正在加载尖峰那一步更新前存下的权重");
      } else if (J && J.sp === sp) line = L("running the tests", "正在跑测试");
      else {
        const k = L0.kind;
        line = k === "data" ? L("follows the batch under both codes · the source shows a wrong label, now fixed", "两版代码下都跟着批次走 · 原始数据显示标注错了，已改正")
          : k === "code" ? L("needs both the example and the new code · the new code scores prompt tokens at a sequence end", "要样本和新代码同时在场 · 新代码在序列末尾把提示 token 拿去计分")
          : k === "both" ? L("the batch and the code both changed, so this can't say which one did it", "批次和代码都换了，说不清是哪一个")
          : k === "current" ? L("the replay doesn't get the recorded loss back, so it isn't evidence", "重放得不到记录的 loss，不能当证据")
          : k === "pack" ? L("repacked, the replay doesn't reproduce the spike, so it isn't evidence", "重新打包后复现不了尖峰，不能当证据")
          : L("no weights were saved for this spike", "这个尖峰没存权重");
      }
      g.fillStyle = C.ink2; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      g.fillText(K.clip(g, line, w - 4), 0, h - 6);
    }
  },
  how: [
    [L("A step and its loss", "一步训练和它的 loss"), L("Each step trains on 32 examples, and only the answer tokens score. The loss is the sum over every scored token divided by how many there are, and it sits near 1.2.", "每一步训练 32 条样本，只有答案 token 计分。loss 是所有计分 token 的损失之和除以它们的个数，稳在 1.2 附近。")],
    [L("A spike is logged", "尖峰被记下来"), L("When a step's loss jumps, the run logs the examples in its batch. The loss is known before the update runs, so with snapshots on, the run also copies the weights from right before the update.", "某一步的 loss 一跳高，任务就记下这个 batch 里的样本。loss 在参数更新之前就算出来了，所以打开快照时，任务还会把更新前的权重存一份。")],
    [L("The replay must match first", "重放先要对得上"), L("Two GPUs load those weights and replay the spike batch. Before testing anything, the replay has to get the recorded loss back. If it doesn't, because the weights moved on or the batch was packed differently, its results don't count.", "两张 GPU 加载这份权重，重放尖峰批次。测试任何东西之前，重放先得算出和记录一样的 loss。对不上，不管是因为权重变了，还是 batch 打包得不一样，结果都不算数。")],
    [L("One change at a time", "一次只改一样"), L("The control batch swaps only the example with the highest loss. The four tests are both batches under both versions of the code. A spike under both codes follows the batch, and a spike that needs the new code too points at the code.", "对照批次只换掉 loss 最高的那一条样本。四次测试是两个批次各用两版代码跑。两版代码下都有的尖峰跟着批次走，非得新代码才有的尖峰指向代码。")],
    [L("Acting on a finding", "根据结果动手"), L("A wrong label is checked against its source and corrected, so that example stops spiking, and any older spike it caused counts as explained. A code bug waits for you to deploy the fixed code, which relaunches the run.", "错标样本对照原始数据改正以后就不再出尖峰，它以前引起的尖峰也都算解释了。代码错误要等你上线修好的代码，那会让任务重启。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the training loss and the dashed line is where it sits without spikes. The orange line counts the spikes nobody has explained yet, so it climbs while the replays can't say anything. A green mark on the time axis is a replay that found a cause. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是训练 loss，虚线是没有尖峰时它所在的位置。橙线是还没人解释的尖峰数，重放说明不了问题时它就一直往上爬。时间轴上的绿色小标记，是一次重放找到了原因。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The run is generic, a 7B model in BF16 fine-tuned on 8 GPUs, 32 examples a step out of 6,400, with 2 to 6 scored answer tokens per example. An ordinary example's loss per token is 1.08 to 1.32, a wrong label's is 11.6 as in the episode, and the new code's bug gives 10 at the prompt tokens it scores, for the one example in 1,500 that ends a packed sequence. A spike is any step whose loss is more than 0.1 above 1.2. A step takes 1.5 s with the original code and 1.35 s with the new packing, and a code change relaunches the run in 60 s. A replay loads 14 GB of weights from local disk at 2 GB/s, starts the replay program in 5 s for each version of the code, and runs a forward pass of the batch in 1.2 s on one GPU, shared across the replay GPUs. Retraining from a checkpoint, saved every 250 steps, runs at the run's speed scaled by 8 GPUs over the replay's, and is assumed to reproduce the weights exactly, which in a real system needs deterministic kernels and the same reduction order. Copying the weights of a spiking step is assumed not to slow the run, reading a label's source takes no time, and a replay from later weights is assumed to see the wrong label's loss about 18% lower. Real spikes also come from the optimizer and the model's state, which is why a replay that doesn't match the recorded loss can't tell you much.",
    "这是一个近似模型，在浏览器里实时运行。任务是泛化的：一个 BF16 的 7B 模型在 8 张 GPU 上微调，6,400 条样本里每步取 32 条，每条有 2 到 6 个计分的答案 token。普通样本每个 token 的 loss 在 1.08 到 1.32 之间，错标样本和讲解里一样是 11.6，新代码的错误会在它错拿去计分的提示 token 上给出 10，只影响约 1,500 条里恰好结束一个打包序列的那一条。loss 比 1.2 高出 0.1 以上的步就算尖峰。原代码每步 1.5 秒，新的打包方式每步 1.35 秒，改代码重启任务要 60 秒。重放按每秒 2 GB 从本地盘加载 14 GB 权重，每换一版代码启动重放程序要 5 秒，一次前向在一张卡上 1.2 秒，多张卡平分。从 checkpoint（每 250 步一个）重新训练的速度按原任务的 8 张卡和重放卡数之比折算，并假设能精确复现权重，真实系统里这需要确定性的 kernel 和相同的归约顺序。假设尖峰时存权重不拖慢任务，查原始数据不花时间，从后来的权重重放时，错标样本的 loss 约低 18%。真实的尖峰还会来自优化器和模型自身的状态，所以对不上记录 loss 的重放说明不了多少问题。")
};

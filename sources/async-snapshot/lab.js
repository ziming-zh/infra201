/* async-snapshot: a background save that reads shards while training keeps updating them */
const PARAMS = 70e9, SIZE = PARAMS * 14, NODES = 8, GPUS = 64, SHARD = SIZE / NODES, SLICE = SIZE / GPUS;
const NODE_BW = 6e9, PCIE = 32e9, COPY = SLICE / PCIE;                    // each GPU copies its 15.3 GB slice to host memory: 0.48 s
const STEP = 5, NOTICE = 120, RELAUNCH = 60, PER_MIN = 60 / STEP;
const share = p => Math.min(NODE_BW, p.storage * GB / NODES), rshare = p => Math.min(NODE_BW, 2 * p.storage * GB / NODES);
const drain = p => SHARD / share(p), readback = p => SHARD / rshare(p);
const jit = r => (0.8 + 0.4 * r()) * (r() < 0.1 ? 0.5 : 1);   // each write runs within a fifth of its speed, and one in ten at half speed
/* a save is published when the slowest of the 8 nodes has written and read back its shard */
const SLOWEST = {}, slowest = p => SLOWEST[p.storage] || (SLOWEST[p.storage] = (() => { const r = makeRng(7); let a = 0; for (let i = 0; i < 600; i++) { let m = 0; for (let n = 0; n < NODES; n++) m = Math.max(m, drain(p) / jit(r) + readback(p) / jit(r)); a += m; } return a / 600 / (drain(p) + readback(p)); })());
const pubOf = p => (drain(p) + readback(p)) * slowest(p) + 1;
const reload = p => SIZE / Math.min(NODE_BW * NODES, 2 * p.storage * GB);
const stepsPerSave = p => p.every * PER_MIN;
const blockSpeed = p => PER_MIN * stepsPerSave(p) * STEP / (stepsPerSave(p) * STEP + pubOf(p));
const MODE = { asap: L("As soon as it asks", "一请求就更新"), publish: L("After the save is published", "等到发布之后"), copy: L("After a private copy is made", "独立副本备好之后") };
const mins = s => +(s / 60).toFixed(1) + L(" min", " 分钟");

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: Object.assign({}, p0), code: p0.mode, step: 0, mode: "run", stepEnd: STEP, copyEnd: 0, nextSaveStep: stepsPerSave(p0), lastSaveStep: 0, fromTorn: false,
    saves: [], live: null, good: { step: 0, torn: false, lo: 0, hi: 0, init: true }, nextFail: expo(R, 1 / (p0.mtbf * 60)), down: null, planned: false,
    id: 0, rid: 0, last: null, inc: [], ev: [], done: [], up: 0, trained: 0, stall: 0, started: 0, nFail: 0, nTorn: 0, nPub: 0, nTornRestart: 0, nRestart: 0, c0: null };
  const j = () => jit(R);
  const lostOf = c => { const inc = S.inc.slice(c.inc).filter(r => r.end != null), n = inc.reduce((a, r) => a + r.n, 0); return { n, lost: n ? inc.reduce((a, r) => a + r.cost, 0) / n : NaN }; };
  const mark0 = () => { S.c0 = { pubS: 0, tornS: 0, prevLost: S.c0 ? lostOf(S.c0).lost : NaN, id: S.id, t: S.t, up: S.up, trained: S.trained, stall: S.stall, started: S.started, torn: S.nTorn, pub: S.nPub, tr: S.nTornRestart, rs: S.nRestart, inc: S.inc.length, fail: S.nFail }; };
  mark0();
  function startSave() {
    const kind = S.planned || S.code === "publish" ? "block" : S.code, t0 = kind === "copy" ? S.t + COPY : S.t, p = S.p;
    const s = { id: ++S.id, step: S.step, t0, kind, planned: S.planned, sh: [] };
    for (let n = 0; n < NODES; n++) {
      const d = drain(p) / j(), rb = readback(p) / j();
      s.sh.push({ end: t0 + d, rend: t0 + d + rb, ch: Array.from({ length: 8 }, (_, k) => ({ at: kind === "asap" ? t0 + k * d / 8 : t0, step: kind === "asap" ? null : S.step })) });
    }
    s.at = Math.max(...s.sh.map(x => x.rend)) + 1;
    S.live = s; S.saves.push(s); if (S.saves.length > 8) S.saves.shift();
    if (!S.planned) S.started++; S.lastSaveStep = S.step; S.nextSaveStep = S.step + stepsPerSave(p);
    if (kind === "copy") { S.mode = "copy"; S.copyEnd = t0; }
    else if (kind === "block") S.mode = "block";
    else S.stepEnd += STEP;
  }
  function publish(s) {
    s.pub = S.t; S.live = null;
    const st = s.sh.flatMap(x => x.ch.map(c => c.step));
    s.lo = Math.min(...st); s.hi = Math.max(...st); s.torn = s.hi > s.lo;
    S.good = s; S.nPub++; if (s.torn) { S.nTorn++; S.ev.push({ type: "torn", t: S.t }); }
    if (s.t0 >= S.c0.t && !s.planned) { S.c0.pubS++; if (s.torn) S.c0.tornS++; }   // counted against the rule it was saved under
    if (S.mode === "block") {
      if (s.planned) { S.planned = false; S.mode = "down"; S.down = { phase: "relaunch", until: S.t + RELAUNCH, at: S.t, stepAt: S.step, planned: true }; S.done.push(S.t); }
      else { S.mode = "run"; S.stepEnd = S.t + STEP; }
    }
  }
  function fail() {
    S.nFail++; S.ev.push({ type: "fail", t: S.t });
    if (S.live) { S.live.lost = S.t; S.live = null; }
    if (S.mode === "down") { if (S.down.planned) S.inc.push({ t: S.t, lost: 0, n: 1 }); else S.inc[S.inc.length - 1].n++; S.down = { phase: "notice", until: S.t + NOTICE, at: S.t, stepAt: S.down.stepAt }; return; }
    S.inc.push({ t: S.t, lost: S.step - S.good.step, n: 1 });
    S.planned = false; S.mode = "down"; S.down = { phase: "notice", until: S.t + NOTICE, at: S.t, stepAt: S.step };
  }
  function resume() {
    const d = S.down, g = S.good;
    S.code = S.p.mode; S.step = g.step; S.lastSaveStep = g.step; S.fromTorn = g.torn; S.mode = "run"; S.stepEnd = S.t + STEP; S.nextSaveStep = g.step + stepsPerSave(S.p); S.down = null; S.rid++;
    const r = S.inc[S.inc.length - 1];
    if (!d.planned) {
      if (r && r.end == null) { r.end = S.t; r.cost = S.t - r.t + r.lost * STEP; }
      S.nRestart++; if (g.torn) { S.nTornRestart++; S.ev.push({ type: "tornRestart", t: S.t }); }
      S.last = { step: g.step, torn: g.torn, lo: g.lo, hi: g.hi, lost: r ? r.lost : 0, down: S.t - (r ? r.t : d.at) };
    }
  }
  function nextRead() { let n = Infinity; if (S.live && S.live.kind === "asap") for (const x of S.live.sh) for (const c of x.ch) if (c.step == null && c.at < n) n = c.at; return n; }
  function due() {
    for (let n = 0; n < 200; n++) {
      if (S.t >= S.nextFail) { fail(); S.nextFail = S.t + expo(R, 1 / (S.p.mtbf * 60)); continue; }
      if (S.live && S.live.kind === "asap" && S.t >= nextRead()) { for (const x of S.live.sh) for (const c of x.ch) if (c.step == null && c.at <= S.t) c.step = S.step; continue; }
      if (S.live && S.t >= S.live.at) { publish(S.live); continue; }
      if (S.mode === "copy" && S.t >= S.copyEnd) { S.mode = "run"; S.stepEnd = S.t + STEP; continue; }
      if (S.mode === "run" && S.t >= S.stepEnd) {
        S.step++; S.trained++; S.done.push(S.t); if (S.done.length > 40) S.done.shift();
        if (!S.live && (S.planned || S.step >= S.nextSaveStep)) startSave(); else S.stepEnd += STEP;
        continue;
      }
      if (S.mode === "down" && S.t >= S.down.until) {
        const d = S.down;
        if (d.phase === "notice") { d.phase = "relaunch"; d.until = S.t + RELAUNCH; }
        else if (d.phase === "relaunch") { d.phase = "load"; d.until = S.t + reload(S.p); }
        else resume();
        continue;
      }
      return;
    }
  }
  function next() {
    let n = Math.min(S.nextFail, nextRead());
    if (S.live) n = Math.min(n, S.live.at);
    if (S.mode === "copy") n = Math.min(n, S.copyEnd);
    if (S.mode === "run") n = Math.min(n, S.stepEnd);
    if (S.mode === "down") n = Math.min(n, S.down.until);
    return n;
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec;
      for (let k = 0; k < 4000 && S.t < S.goal; k++) {
        const t1 = Math.min(S.goal, Math.max(S.t, next())), dt = t1 - S.t, restart = (S.mode === "block" || S.mode === "copy") && S.live && (S.live.planned || S.live.id <= S.c0.id);   // a restart, or a save begun under the old rule
        if (S.mode !== "down" && !restart) S.up += dt;
        if ((S.mode === "copy" || S.mode === "block") && !restart) S.stall += dt;
        S.t = t1; due();
      }
      if (S.ev.length > 600) S.ev.splice(0, S.ev.length - 400);
    },
    set(p, id) {
      S.p = Object.assign({}, p);
      if (id === "mtbf") S.nextFail = S.t + expo(R, 1 / (p.mtbf * 60));
      if (id === "every") S.nextSaveStep = Math.max(S.step + 1, S.lastSaveStep + stepsPerSave(p));
      if (id === "mode" && p.mode !== S.code && S.mode !== "down") S.planned = true;
      if (id === "mode" && p.mode === S.code && S.mode !== "block") S.planned = false;
      mark0();
    },
    view() {
      const c = S.c0, up = S.up - c.up, lo = lostOf(c);
      return { S, rate: S.done.filter(t => t > S.t - 60 && t <= S.t).length * (S.mode === "down" ? 0 : 1),
        speed: up > 0 ? PER_MIN * (S.trained - c.trained) * STEP / up : PER_MIN, wait: S.started > c.started ? (S.stall - c.stall) / (S.started - c.started) : 0,
        torn: c.tornS, pub: c.pubS, prevLost: c.prevLost, tornRestarts: S.nTornRestart - c.tr, restarts: S.nRestart - c.rs, nf: S.nFail - c.fail,
        lost: lo.lost, nLost: lo.n,
        newest: S.saves.filter(s => s.pub != null).slice(-1)[0], since: S.t - c.t };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Can a complete checkpoint contain a state that never existed? Here a 70B model trains on 8 nodes, and every few minutes a background writer saves each node’s shard of the weights and the optimizer state to shared storage while training goes on. You decide when training may change the weights during a save, how often the job saves and how fast the storage is, and every change you make is marked on the curve at the bottom.",
    "每片都写完整了的检查点，会不会是一个从没存在过的状态？这里一个 70B 模型在 8 个节点上训练，每隔几分钟，一个后台写入进程把每个节点那一片权重和优化器状态存到共享存储，训练同时照常进行。保存期间训练什么时候可以改权重、多久存一次、存储有多快，都由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change when training may update during a save, and watch the shards in the close-up and the speed on the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改保存期间训练何时可以更新，看特写里的分片和曲线上的速度。"),
  flowTitle: L("THE WHOLE JOB · ONE LONG TRAINING RUN", "整个任务 · 一次长时间的训练"),
  enter: "commit",
  speed: 30, speeds: [10, 30, 90],
  settle: 30,
  controls: [
    { id: "mode", type: "select", label: L("When may training change the weights?", "保存期间，训练何时可以改权重？"), short: L("when training may update", "训练何时可以更新"), value: "asap",
      options: [["asap", MODE.asap], ["publish", MODE.publish], ["copy", MODE.copy]],
      hint: p => (p.mode === "asap" ? L("The writer reads each GPU’s slice straight from GPU memory while training keeps stepping.", "写入进程直接从 GPU 显存里一块块读，训练照样一步步往前走。")
        : p.mode === "publish" ? L(`Training stops at each save until every shard is written, read back and published, about ${fmtT(pubOf(p))} here.`, `每次保存，训练都停下来，等每一片写完、读回校验并发布，这里约 ${fmtT(pubOf(p))}。`)
        : L(`Training stops for ${fmtT(COPY)} while each GPU copies its slice into a buffer in host memory, ${(SHARD / GB).toFixed(1)} GB per node, and the writer saves from that buffer.`, `训练停 ${fmtT(COPY)}，每张 GPU 把自己那份复制到主机内存的缓冲区，每个节点 ${(SHARD / GB).toFixed(1)} GB，写入进程从缓冲区往外写。`))
        + L(" Changing it restarts the job with the new code, after one more save with training stopped.", " 改这一项，任务会先停下训练再存一次，然后换上新代码重启。") },
    { id: "every", type: "range", label: L("Save every", "保存间隔"), short: L("the save interval", "保存间隔"), value: 5, steps: [1, 2, 3, 5, 10, 15, 30], fmt: v => v + L(" min of training", " 分钟训练"),
      hint: p => L(`Every ${stepsPerSave(p)} steps. A save that comes due while the last one is still being written waits for it, and training goes on.`, `也就是每 ${stepsPerSave(p)} 步一次。上一次还没写完，新的一次就等着，训练照常进行。`) },
    { id: "storage", type: "range", label: L("Storage speed", "存储带宽"), short: L("the storage speed", "存储带宽"), value: 10, steps: [5, 10, 20, 40, 80], fmt: v => v + " GB/s",
      hint: p => L(`Shared by 8 writers, so each ${(SHARD / GB).toFixed(1)} GB shard takes about ${fmtT(drain(p))} to write, and reading it back takes half that. It applies from the next save.`, `8 个写入进程分用，每片 ${(SHARD / GB).toFixed(1)} GB 大约 ${fmtT(drain(p))} 写完，读回要一半时间。从下一次保存起生效。`) },
    { id: "mtbf", type: "range", label: L("A failure every", "故障间隔"), short: L("the failure rate", "故障间隔"), value: 30, steps: [10, 15, 20, 30, 45, 60, 120, 240], fmt: v => L("about " + v + " min", "平均 " + v + " 分钟一次"), heavy: 10,
      hint: () => L("A random node fails, on average this often, and the job restarts from the newest published checkpoint. That’s far more often than a real job this size, so that you see several failures within minutes.", "随机一个节点出故障，平均这么久一次，任务从最新发布的检查点重启。比真实这么大的任务频繁得多，好让你几分钟内就能看到好几次。") }],
  questions: [
    { k: L("THE BACKGROUND READ", "后台读取"), q: L("Can a checkpoint with every shard written still be a state that never existed?", "每一片都写完了的检查点，还会是一个从没存在过的状态吗？"),
      set: { mode: "asap", every: 5, storage: 10, mtbf: 30 }, speed: 90,
      try: L("Watch the grids in the close-up turn orange as the writer reads slices after training has moved on, then switch training to wait for a private copy.", "看特写里的格子怎么变成橙色，那是训练往前走了之后写入进程才读到的。然后改成等独立副本备好再更新。"),
      ans: p => L(`At ${p.storage} GB/s each node needs about ${fmtT(drain(p))} to write its shard, and training takes a step every ${STEP} s meanwhile. So a save that starts at step N reads its last slices around step N + ${Math.floor(drain(p) * 7 / 8 / STEP)}, and every file is complete but together they hold no step the model went through. A restart from it trains on that mix, and nothing flags it. With a private copy, training waits ${fmtT(COPY)} per save and every slice comes from the same step.`,
        `${p.storage} GB/s 时，每个节点约要 ${fmtT(drain(p))} 才能把自己那一片写完，这期间训练每 ${STEP} 秒走一步。所以从第 N 步开始的一次保存，最后几块要到第 N + ${Math.floor(drain(p) * 7 / 8 / STEP)} 步左右才读到。每个文件都完整，合起来却不是模型经历过的任何一步。从它重启，训练就在这个混合状态上继续，没有任何东西报警。有了独立副本，每次保存训练只等 ${fmtT(COPY)}，每一块都来自同一步。`),
      checks: [{ run: 7200, expect: v => v.pub >= 5 && v.torn === v.pub && v.tornRestarts >= 1 && v.newest.hi - v.newest.lo >= 10, says: "every published checkpoint mixes steps across a dozen or more, and a restart loads one",
        then: { set: { mode: "copy" }, run: 7200, expect: v => v.pub >= 6 && v.torn === 0 && !v.S.good.torn && v.speed > 11.9, says: "with a private copy no new checkpoint mixes steps, and training still runs at almost 12 steps a minute" } }] },
    { k: L("HOLD THE WEIGHTS", "按住权重"), q: L("What does it cost to keep training waiting until each save is published?", "让训练一直等到每次保存发布，要付出多少？"),
      set: { mode: "publish", every: 5, storage: 10, mtbf: 30 }, speed: 90,
      try: L("Watch the speed curve drop to zero at every save. Raise the storage speed to 80 GB/s, then switch to a private copy, and compare the dips.", "看曲线上的速度每次保存都掉到零。把存储带宽调到 80 GB/s，再改成独立副本，比一比那些坑。"),
      ans: p => { const q = Object.assign({}, p, { storage: 80 });
        return L(`Each save stops training for ${fmtT(pubOf(p))} after ${p.every} minutes of steps, so the job runs ${blockSpeed(p).toFixed(1)} steps a minute instead of ${PER_MIN}. At 80 GB/s each node writes at its own limit of 6 GB/s and the wait drops to ${fmtT(pubOf(q))}, which still leaves ${blockSpeed(q).toFixed(1)}. But the writer only needs the weights until it has read them, so a private copy in host memory cuts the wait to ${fmtT(COPY)}.`,
          `每 ${p.every} 分钟的训练之后，保存都要让训练停 ${fmtT(pubOf(p))}，所以每分钟只能跑 ${blockSpeed(p).toFixed(1)} 步，而不是 ${PER_MIN} 步。到 80 GB/s，每个节点都写到了自己 6 GB/s 的上限，等待降到 ${fmtT(pubOf(q))}，每分钟也还只有 ${blockSpeed(q).toFixed(1)} 步。可写入进程只在读完之前需要原权重，所以在主机内存里备一份独立副本，等待就降到 ${fmtT(COPY)}。`); },
      checks: [{ run: 5400, expect: v => v.speed < 8.6 && v.torn === 0 && v.wait > 120, says: "waiting for each publish cuts training to about 7 steps a minute, and no checkpoint mixes steps",
        then: { set: { storage: 80 }, run: 5400, expect: v => v.speed > 9.3 && v.speed < 10.8 && v.torn === 0, says: "at 80 GB/s the wait shrinks but still costs about two steps a minute",
          then: { set: { mode: "copy" }, run: 5400, expect: v => v.speed > 11.9 && v.torn === 0 && v.wait < 1, says: "with a private copy training waits under a second per save" } } }] },
    { k: L("SAVE MORE OFTEN", "存得更勤"), q: L("Once saves barely stop training, how often should the job save?", "保存几乎不耽误训练之后，该多久存一次？"),
      set: { mode: "copy", every: 30, storage: 20, mtbf: 60 }, speed: 90,
      try: L("Watch how far each failure throws the step back, then save every 2 minutes. Finally make training wait for each publish again, and watch the speed fall.", "看每次故障让训练退回多远，然后改成每 2 分钟存一次。最后再让训练等每次发布，看速度怎么掉下去。"),
      ans: p => { const q = Object.assign({}, p, { every: 2 }), r = Object.assign({}, q, { mode: "publish" });
        return L(`A failure throws away everything since the newest published save, about half an interval plus the ${fmtT(pubOf(p))} it takes to publish. Saving every ${p.every} minutes that’s around ${mins(p.every * 30 + pubOf(p))} of steps, and every 2 minutes it’s about ${mins(Math.max(60, pubOf(q)) + pubOf(q) / 2)}, because a save can’t start before the last one is published. With a private copy that costs ${fmtT(COPY)} per save. Waiting for each publish instead would cut training to ${blockSpeed(r).toFixed(1)} steps a minute.`,
          `一次故障会丢掉最新发布的保存之后的全部工作，约为半个间隔，再加上发布要花的 ${fmtT(pubOf(p))}。每 ${p.every} 分钟存一次，约丢 ${mins(p.every * 30 + pubOf(p))} 的步；每 2 分钟存一次，约丢 ${mins(Math.max(60, pubOf(q)) + pubOf(q) / 2)}，因为上一次发布之前，下一次开始不了。有独立副本，每次保存只花 ${fmtT(COPY)}。要是改回等发布，训练每分钟只剩 ${blockSpeed(r).toFixed(1)} 步。`); },
      checks: [{ run: 21600, expect: v => v.nLost >= 2 && v.lost > 600 && v.speed > 11.9, says: "saving every 30 minutes, each failure costs over 10 minutes",
        then: { set: { every: 2 }, run: 21600, expect: v => v.nLost >= 3 && v.lost < 0.75 * v.prevLost && v.speed > 11.8, says: "saving every 2 minutes, each failure costs at most three quarters as much, and training still barely waits",
          then: { set: { mode: "publish" }, run: 7200, expect: v => v.speed < 7.5, says: "waiting for each publish at that rate cuts training to about half speed" } } }] }],

  probe: (v, p) => ({ prevLost: Math.round(v.prevLost), speed: +v.speed.toFixed(2), wait: +v.wait.toFixed(1), pub: v.pub, torn: v.torn, span: v.newest ? v.newest.hi - v.newest.lo : null, restarts: v.restarts, tornRestarts: v.tornRestarts, lost: Math.round(v.lost), nLost: v.nLost, code: v.S.code }),
  flow(v, p) {
    const S = v.S, d = S.down, T = S.t, s = S.live;
    const read = s && s.kind === "asap" ? s.sh.flatMap(x => x.ch).filter(c => c.step != null) : [];
    const writing = s ? s.sh.map((x, k) => [`${s.id}.${k}`, x.end <= T ? 2 : 0]) : [];
    const gone = d ? (d.phase === "notice" ? d.until - T + RELAUNCH : d.phase === "relaunch" ? d.until - T : 0) : 0;
    return {
      run: { text: S.mode === "down" ? L(`stopped\nat step ${d.stepAt}`, `停在\n第 ${d.stepAt} 步`) : S.mode === "block" ? L(`step ${S.step}\nwaiting`, `第 ${S.step} 步\n等保存`) : L(`step ${S.step}\n${STEP} s a step`, `第 ${S.step} 步\n每步 ${STEP} 秒`) },
      copy: { text: S.mode === "copy" ? L("copying to\nhost memory", "复制到\n主机内存") : s && s.kind === "asap" && read.length < 64 ? L(`save ${s.step}\nreads ${S.step}`, `存第 ${s.step} 步\n读到 ${S.step}`)
        : s && s.kind !== "asap" ? L(`save ${s.step}\nfrom ${s.kind === "copy" ? "buffer" : "GPUs"}`, `存第 ${s.step} 步\n${s.kind === "copy" ? "从缓冲区" : "从 GPU"}`)
        : S.mode === "down" ? L("no saves\nwhile stopped", "停着时\n不保存") : L(`next save\nat step ${S.nextSaveStep}`, `下次保存\n第 ${S.nextSaveStep} 步`) },
      commit: s ? { dots: writing } : { text: S.good.init ? L("nothing\npublished", "还没\n发布过") : S.good.torn ? L(`${S.good.step}: steps\n${S.good.lo}–${S.good.hi}`, `${S.good.step}：混了\n${S.good.lo}–${S.good.hi}`) : L(`step ${S.good.step}\npublished`, `第 ${S.good.step} 步\n已发布`) },
      fail: d && !d.planned && d.phase !== "load" ? { gauge: 1 - gone / (d.phase === "notice" ? NOTICE + RELAUNCH : RELAUNCH), gaugeLabel: L(`back in ${fmtClock(Math.max(0, gone))}`, `${fmtClock(Math.max(0, gone))} 后重启`) }
        : { text: L(`${S.nFail} so far\n1 per ${p.mtbf} min`, `已坏 ${S.nFail} 次\n约 ${p.mtbf} 分钟一次`) },
      restore: d && d.phase === "load" ? { dots: Array.from({ length: NODES }, (_, k) => [`r${S.rid}.${k}`, S.good.torn ? 1 : 0, "commit"]) }
        : { text: S.last ? (S.last.torn ? L(`loaded ${S.last.step}\nmixes ${S.last.hi - S.last.lo + 1}`, `读回 ${S.last.step}\n混了 ${S.last.hi - S.last.lo + 1} 步`) : L(`loaded ${S.last.step}\none step`, `读回 ${S.last.step}\n同一步`)) : L("nothing\nloaded yet", "还没\n恢复过") },
      resume: { text: S.last ? L(`lost ${S.last.lost} steps\n${fmtClock(S.last.down)} down`, `丢了 ${S.last.lost} 步\n停了 ${fmtClock(S.last.down)}`) : L("no restart\nyet", "还没\n重启过") }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (S.planned || (S.down && S.down.planned)) return { head: L("Restarting with the new rule", "按新规则重启"), text: L("The job saves once more with training stopped, then starts again on the new code, so it loses time but no steps.", "任务先停下训练再存一次，然后换上新代码启动。丢的是时间，步数一步不丢。"), cls: "warn", hot: "resume" };
    if (S.fromTorn) return { head: L("Training on a state that never existed", "在从没存在过的状态上训练"), text: L(`The last restart loaded checkpoint ${S.last.step}, whose slices were read from steps ${S.last.lo} to ${S.last.hi}, and nothing flags it.`, `上次重启读回的是第 ${S.last.step} 步的检查点，它的各块读自第 ${S.last.lo} 到 ${S.last.hi} 步，没有任何东西报警。`), cls: "bad", hot: "restore" };
    if (S.code === "asap") return { head: L("Saves read weights training changes", "保存时读的权重正被训练改写"), text: L("Training keeps updating while the writer reads one slice after another, so each checkpoint holds slices from many different steps.", "写入进程一块接一块地读，训练同时一直在更新，所以每份检查点里的各块来自许多不同的步。"), cls: "warn", hot: "copy" };
    if (S.code === "publish") return { head: L("Training waits for every publish", "训练等每次发布"), text: L(`Every slice comes from the same step, but each save stops training for about ${fmtT(pubOf(p))}.`, `每一块都来自同一步，可每次保存都让训练停约 ${fmtT(pubOf(p))}。`), cls: "warn", hot: "commit" };
    if (pubOf(p) > p.every * 60) return { head: L("Saves wait for the last write", "保存在等上一次写完"), text: L(`Writing and checking takes ${fmtT(pubOf(p))}, longer than ${p.every} minutes of steps, so each save starts late and a failure loses a bit more.`, `写完再校验要 ${fmtT(pubOf(p))}，比 ${p.every} 分钟的训练还长，所以每次保存都开始得晚一点，故障时也多丢一点。`), cls: "warn", hot: "commit" };
    return { head: L("Each save is one step", "每次保存都是同一步"), text: L(`Training waits ${fmtT(COPY)} while every GPU copies its slice, then updates its own weights while the writer saves the copy.`, `每张 GPU 复制自己那一份时，训练等 ${fmtT(COPY)}，之后写入进程存副本，训练改自己的权重。`), cls: "good" };
  },
  metrics(v, p) {
    const n = v.newest;
    return [
      [L("Speed while running", "运行时的速度"), v.speed.toFixed(1) + L(" steps/min", " 步/分钟"), L(`${Math.round(100 * v.speed / PER_MIN)}% of ${PER_MIN} with no saves`, `不保存时 ${PER_MIN} 步的 ${Math.round(100 * v.speed / PER_MIN)}%`)],
      [L("Training waits per save", "每次保存训练等多久"), v.wait < 0.01 ? L("0 s", "0 秒") : fmtT(v.wait), v.S.code === "asap" ? L("it never waits", "从来不等") : v.S.code === "copy" ? L("to copy into host memory", "复制到主机内存") : L("until the save is published", "等到保存发布")],
      [L("Checkpoints that mix steps", "混了步的检查点"), `${v.torn} / ${v.pub}`, n && n.torn ? L(`newest holds steps ${n.lo}–${n.hi}`, `最新一份含第 ${n.lo}–${n.hi} 步`) : L("published since your change", "你改动后发布的")],
      [L("Time lost per failure", "每次故障损失的时间"), fmtT(v.lost), v.restarts ? L(`${v.restarts} restarts, ${v.tornRestarts} from a mix`, `${v.restarts} 次重启，${v.tornRestarts} 次读到混合`) : L("no restart since your change", "你改动后还没重启")]];
  },
  formula(p, v) {
    return L(`checkpoint = 70B params × 14 B = ${(SIZE / GB).toFixed(0)} GB, 8 shards of ${(SHARD / GB).toFixed(1)} GB\none shard to storage = ${(SHARD / GB).toFixed(1)} GB ÷ ${+(share(p) / GB).toFixed(2)} GB/s = ${fmtT(drain(p))}, then ${fmtT(readback(p))} to read it back\npublished once the slowest of 8 nodes is done ≈ ${fmtT(pubOf(p))}\nas soon as it asks: no wait, but the last slices are read about ${Math.floor(drain(p) * 7 / 8 / STEP)} steps after the save starts\nafter the save is published: ${PER_MIN} × ${p.every * 60} s ÷ (${p.every * 60} s + ${fmtT(pubOf(p))}) = ${blockSpeed(p).toFixed(1)} steps a minute\nafter a private copy: ${(SLICE / GB).toFixed(1)} GB ÷ 32 GB/s = ${fmtT(COPY)} per save, and ${(SHARD / GB).toFixed(1)} GB of host memory per node until the shard is written`,
      `检查点 = 70B 参数 × 14 B = ${(SIZE / GB).toFixed(0)} GB，分成 8 片，每片 ${(SHARD / GB).toFixed(1)} GB\n一片落盘 = ${(SHARD / GB).toFixed(1)} GB ÷ ${+(share(p) / GB).toFixed(2)} GB/s = ${fmtT(drain(p))}，再用 ${fmtT(readback(p))} 读回\n8 个节点里最慢的那个写完才发布 ≈ ${fmtT(pubOf(p))}\n一请求就更新：不用等，但最后几块要在保存开始后约 ${Math.floor(drain(p) * 7 / 8 / STEP)} 步才读到\n等到发布：${PER_MIN} × ${p.every * 60} 秒 ÷ (${p.every * 60} 秒 + ${fmtT(pubOf(p))}) = 每分钟 ${blockSpeed(p).toFixed(1)} 步\n独立副本：${(SLICE / GB).toFixed(1)} GB ÷ 32 GB/s = 每次 ${fmtT(COPY)}，写完之前每个节点占 ${(SHARD / GB).toFixed(1)} GB 主机内存`);
  },
  chart: {
    title: L("TRAINING SPEED · STEPS IN THE LAST MINUTE", "训练速度 · 最近一分钟的步数"), every: 10, span: 3600, min: 12,
    series: [
      { key: "rate", label: L("steps in the last minute", "最近一分钟的步数"), color: "blue" },
      { key: "ideal", label: L("with no saves", "不保存时"), color: "ink-3", dash: true },
      { key: "torn", label: L("checkpoints that mix steps", "混了步的检查点"), color: "red", axis: "right" }],
    sample: v => ({ rate: v.rate, ideal: PER_MIN, torn: v.S.nTorn }),
    ticks: v => v.S.ev.filter(e => e.type !== "torn").slice(-300).map(e => [e.t, e.type === "fail" ? "red" : "amber"]),
    tickLabel: L("a failure (amber: a restart from a mix)", "一次故障（琥珀色：从混合状态重启）")
  },
  zoom: {
    height: 190,
    caption: () => L("ZOOM INTO THE SAVES · WHICH STEP EACH SLICE CAME FROM", "放大看保存 · 每一块来自哪一步"),
    note: (p, v) => L(`8 nodes × 8 GPUs · ${(SLICE / GB).toFixed(1)} GB a slice`, `8 个节点 × 8 张 GPU · 每块 ${(SLICE / GB).toFixed(1)} GB`),
    legend: [["blue", L("copied at the save’s own step", "在保存的那一步复制")], ["orange", L("copied after training moved on", "训练往前走之后才复制")], ["fill", L("not copied yet", "还没复制")], ["green", L("written and read back", "已写入并读回"), "line"], ["red", L("lost in a failure", "毁于故障")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, T = S.t, small = w < 600, lw = small ? 40 : 60, mw = small ? 92 : 190, gw = w - lw - mw - 8, cw = gw / NODES, top = 14, rows = 4, rh = (h - top) / rows;
      const sets = S.saves.slice().reverse().slice(0, rows);
      g.font = `600 ${small ? 9 : 11}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let n = 0; n < NODES; n++) g.fillText(L(small ? `${n + 1}` : `node ${n + 1}`, small ? `${n + 1}` : `节点 ${n + 1}`), lw + n * cw + cw / 2, 10);
      g.textAlign = "left"; g.fillText(L("step", "步"), 0, 10);
      if (!sets.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = "600 13px Inter,system-ui,sans-serif"; g.fillText(L("No save yet. The first one starts soon.", "还没保存过，第一次马上开始。"), w / 2, top + rh * 1.5); return; }
      sets.forEach((s, i) => {
        const y = top + i * rh + 3, ch = rh - 12;
        g.fillStyle = C.ink; g.font = `700 ${small ? 10 : 12}px ui-monospace,Menlo,monospace`; g.textAlign = "left"; g.fillText(K.clip(g, String(s.step), lw - 4), 0, y + ch / 2 + 4);
        s.sh.forEach((x, n) => {
          const bx = lw + n * cw, bw = cw - (small ? 3 : 6), qw = bw / 4, qh = ch / 2;
          x.ch.forEach((c, k) => {
            const cx = bx + (k % 4) * qw, cy = y + Math.floor(k / 4) * qh;
            g.fillStyle = c.step == null ? C.fill : c.step === s.step ? C.blue : C.orange;
            g.fillRect(cx + 0.5, cy + 0.5, Math.max(1, qw - 1), Math.max(1, qh - 1));
          });
          const end = s.lost != null ? Math.min(s.lost, T) : T, fw = clamp((end - s.t0) / Math.max(1e-6, x.end - s.t0), 0, 1), fr = clamp((end - x.end) / Math.max(1e-6, x.rend - x.end), 0, 1);
          g.fillStyle = C.line2; g.fillRect(bx, y + ch + 2, bw, 3);
          g.fillStyle = C.blue; g.fillRect(bx, y + ch + 2, bw * fw, 3);
          if (fr > 0) { g.fillStyle = C.green; g.fillRect(bx, y + ch + 2, bw * fr, 3); }
          if (s.lost != null && fr < 1) { g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(bx + 2, y + 2); g.lineTo(bx + bw - 2, y + ch - 2); g.moveTo(bx + bw - 2, y + 2); g.lineTo(bx + 2, y + ch - 2); g.stroke(); }
        });
        let t, col;
        if (s.lost != null) { t = L("lost in a failure", "毁于故障"); col = C.redSoft; }
        else if (s.pub != null) { t = s.torn ? L(`published, steps ${s.lo}–${s.hi}`, `已发布，混了第 ${s.lo}–${s.hi} 步`) : L("published, one step", "已发布，同一步"); col = s.torn ? C.redSoft : C.greenSoft; }
        else { const f = s.sh.reduce((a, x) => a + clamp((T - s.t0) / Math.max(1e-6, x.end - s.t0), 0, 1), 0) / NODES; t = (s.kind === "block" ? L("training waits, ", "训练在等，") : "") + (f < 1 ? L(`${Math.round(100 * f)}% written`, `已写 ${Math.round(100 * f)}%`) : L("reading back to check", "读回校验中")); col = C.fill; }
        const mx = lw + NODES * cw + 4, mwid = w - mx;
        g.fillStyle = col; K.round(g, mx, y, mwid, ch + 5, 6); g.fill();
        g.fillStyle = C.ink; g.font = `600 ${small ? 10 : 12}px Inter,system-ui,sans-serif`;
        const ls = K.lines(g, t, mwid - 10); ls.forEach((a, j2) => g.fillText(a, mx + 6, y + (ch + 5) / 2 + 4 + (j2 - (ls.length - 1) / 2) * 13));
      });
    }
  },
  how: [
    [L("Training runs", "训练往前跑"), L(`The job runs one step every ${STEP} seconds on 8 nodes of 8 GPUs. Each GPU holds its own ${(SLICE / GB).toFixed(1)} GB slice of the weights and the optimizer state, and each step updates all of them.`, `任务在 8 个节点、每节点 8 张 GPU 上训练，每 ${STEP} 秒一步。每张 GPU 存着自己那 ${(SLICE / GB).toFixed(1)} GB 的权重和优化器状态，每一步都会把它们全部更新一遍。`)],
    [L("A save comes due", "到了保存的时候"), L("Every few minutes of steps, each node’s writer starts saving its shard, one GPU’s slice after another. A save that comes due while the last one is still being written waits for it.", "每训练几分钟，每个节点的写入进程开始存自己那一片，一张 GPU 一张 GPU 地存。上一次还没写完，新的一次就等着。")],
    [L("What training does meanwhile", "这期间训练在做什么"), L("As soon as it asks, training keeps stepping, so slices read later hold later steps. After the save is published, training stops until every shard is on storage and checked. After a private copy, training stops only while every GPU copies its slice into host memory, and the writer saves from that copy.", "一请求就更新，训练照常往前走，所以后读的块存的是更晚的步。等到发布，训练一直停到每一片都落盘并校验完。等独立副本，训练只在每张 GPU 把自己那份复制到主机内存时停一下，写入进程从副本往外写。")],
    [L("The save is published", "保存发布"), L("Once every shard is written and read back, a manifest makes it the checkpoint a restart will load. Nothing in it says whether all its slices came from the same step.", "每一片都写完并读回之后，一份清单让它成为重启要读的检查点。清单里没有任何信息能说明各块是不是来自同一步。")],
    [L("A node fails", "节点出故障"), L(`The job notices after 2 minutes, a spare node joins a minute later, and the newest published checkpoint is read back in ${fmtT(reload({ storage: 10 }))} at 10 GB/s. A save still in progress is lost, buffer and all. If the checkpoint mixes steps, training goes on from a state the model never went through.`, `任务 2 分钟后发现故障，再过 1 分钟备用节点顶上，最新发布的检查点在 10 GB/s 下 ${fmtT(reload({ storage: 10 }))} 读回。还在进行的那次保存连同缓冲区一起丢了。要是检查点混了步，训练就从模型从没经历过的状态接着往下走。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line counts the steps in the last minute, so every pause shows as a dip and every restart as a gap. The dashed line is the speed with no saves, and the red line on the right axis counts the checkpoints that mix steps. Red marks on the time axis are failures and amber ones restarts from a mix. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是最近一分钟跑了多少步，所以每次停顿都是一个坑，每次重启都是一段空白。虚线是不保存时的速度，右轴的红线累计混了步的检查点。时间轴上的红色标记是故障，琥珀色是从混合状态重启。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The checkpoint is for a 70B-parameter model trained with mixed-precision Adam, 14 bytes per parameter by the ZeRO paper’s count without the gradients, so about 980 GB in 8 shards of 8 slices, one slice per GPU. A GPU copies its slice to pinned host memory at 32 GB/s, about half of what PCIe 5.0 x16 carries, and the buffer takes 122.5 GB of each node’s host memory until the shard is written. A node writes and reads at up to 6 GB/s, all 8 share the storage speed you set, storage reads twice as fast as it writes, and each write’s speed varies by up to a fifth, with one in ten at half speed. A save is published once every shard is written and read back. A failure is noticed after 2 minutes, a spare node joins a minute later, and failures come far more often than on a real 64-GPU job. Here a checkpoint that mixes steps is never caught, because nothing in the files shows it. Real systems that save in the background, such as PyTorch’s async distributed checkpoint, take the snapshot to host memory first for this reason, and testing a restore against a run that never stopped is how you find out.",
    "这是一个近似模型，在浏览器里实时运行。检查点对应一个用混合精度 Adam 训练的 70B 参数模型，按 ZeRO 论文的算法，不算梯度每个参数 14 字节，约 980 GB，分成 8 片，每片 8 块，每张 GPU 一块。GPU 以 32 GB/s 把自己那块复制到锁页的主机内存，约为 PCIe 5.0 x16 带宽的一半，这个缓冲区在这一片写完之前要占每个节点 122.5 GB 主机内存。每个节点最多以 6 GB/s 读写，8 个节点分用你设的存储带宽，读的速度是写的两倍，每次写入的速度上下浮动五分之一以内，十次里有一次只有一半速度。每一片都写完并读回后，这次保存才发布。故障 2 分钟后被发现，再过 1 分钟备用节点顶上，这里的故障比真实的 64 卡任务频繁得多。这里混了步的检查点永远不会被发现，因为文件里看不出来。真实系统在后台保存时，比如 PyTorch 的异步分布式 checkpoint，正是为此先把快照拷到主机内存。要确认，就拿一次恢复去跟一个从没停过的运行比一比。")
};

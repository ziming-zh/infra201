/* Checkpoint commit: one long training job that saves, fails and restarts, live. Built by scripts/lab.py into
   episodes/checkpoint-commit/interactive.html; checked headless by scripts/lab_check.py.
   Checkpoint size: mixed-precision Adam keeps 16 bytes per parameter, 14 of them outside the gradients (ZeRO, Rajbhandari et al. 2020).
   Host copy: PCIe 5.0 x16 carries about 64 GB/s each way (PCI-SIG). Storage speeds, failure rates and restart times are assumptions. */
const PARAMS = 70e9, SIZE = PARAMS * 14, NODES = 8, GPUS = 64, SHARD = SIZE / NODES, SHARDS = "ABCDEFGH";
const NODE_BW = 6e9, CACHE_BW = 10e9, PCIE = 32e9, COPY = SIZE / GPUS / PCIE;   // a node writes or reads at most 6 GB/s; write calls return at file-cache speed
const STEP = 5, NOTICE = 120, RELAUNCH = 60, MANI = 1;   // seconds: one training step, noticing a failure, relaunching with a spare node, publishing a manifest
const share = p => Math.min(NODE_BW, p.storage * GB / NODES);       // one writer's part of the storage
const rshare = p => Math.min(NODE_BW, 2 * p.storage * GB / NODES);  // the storage reads twice as fast as it writes
const drain = p => SHARD / share(p), readback = p => SHARD / rshare(p);   // one shard, all the way to storage, and back
const reload = p => SIZE / Math.min(NODE_BW * NODES, 2 * p.storage * GB);
const RETURNED = SHARD / CACHE_BW;
const windowOf = p => p.commit === "verified" ? drain(p) + readback(p) + MANI : p.commit === "early" ? RETURNED + MANI : drain(p);
const costOf = p => { const w = windowOf(p); return NOTICE + RELAUNCH + reload(p) + w + Math.max(w, p.every * 60) / 2; };   // one failure, on average
const stepName = s => L(`step ${Math.round(s)}`, `第 ${Math.round(s)} 步`);
const gbs = b => +(b / GB).toFixed(2) + " GB/s";

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, step: 0, mode: "run", stepEnd: STEP, copyEnd: 0, lastStart: 0, nextSave: p0.every * 60,
    nextFail: expo(R, 1 / (p0.mtbf * 60)), sets: [], live: null, final: null, planned: false, id: 0, rid: 0, down: null, killAt: null,
    mixed: null, redo: null, last: null, ev: [], inc: [], wins: [], since: 0, ruleAt: 0, prevLost: NaN, thrown: 0, bare: 0 };
  const done = (x, T) => x.end <= Math.min(T, x.cut);
  const good = s => s.pub != null || s.doneAt != null;
  const note = (type, t) => S.ev.push({ type, t });

  function startSave() { S.mode = "copy"; S.copyEnd = S.t + COPY; S.lastStart = S.t; S.nextSave = S.t + S.p.every * 60; }
  /* the GPUs have copied their state to host memory, so training goes on while every node writes its shard in the background */
  function snapshot() {
    const r = share(S.p), rr = rshare(S.p), t0 = S.t, s = { id: S.id++, step: S.step, t0, rule: S.p.commit, clean: !S.mixed, pub: null, doneAt: null, torn: false, broken: false, sh: [] };
    const j = () => (0.8 + 0.4 * R()) * (R() < 0.1 ? 0.5 : 1);   // each write's speed varies, and one in ten runs at half speed
    for (let k = 0; k < NODES; k++) {
      const end = t0 + SHARD / (r * j());
      s.sh.push({ k, ret: t0 + RETURNED * (0.9 + 0.2 * R()), end, rend: end + SHARD / (rr * j()), cut: Infinity });
    }
    const mx = f => Math.max(...s.sh.map(f));
    s.at = s.rule === "newest" ? mx(x => x.end) : s.rule === "early" ? mx(x => x.ret) + MANI : mx(x => x.rend) + MANI;
    S.sets.push(s); S.live = s; if (S.planned) S.final = s;
  }
  /* can this save still count? Every writer has to get as far as its rule needs before it is cut off, and the coordinator has to be alive */
  const viable = s => (s.rule === "newest" ? s.sh.every(x => x.end <= x.cut) : s.rule === "early" ? s.sh.every(x => x.ret <= x.cut) : s.sh.every(x => x.rend <= x.cut))
    && (S.killAt == null || s.at <= S.killAt);
  function commit(s) {
    S.live = null;
    if (!viable(s)) { s.torn = true; return; }
    if (s.rule === "newest") s.doneAt = s.at; else s.pub = s.at;
    if (s.rule === S.p.commit && S.ruleAt === Infinity) S.ruleAt = s.at;   // the first save that counts under a new rule
    S.wins.push(s.at - s.t0); if (S.wins.length > 5) S.wins.shift();
    const keep = S.sets.filter(good).sort((a, b) => b.t0 - a.t0).slice(0, S.p.keep);   // a new checkpoint that counts lets the oldest go
    S.sets = S.sets.filter(x => keep.includes(x) || x === S.final || (!good(x) && x.t0 > s.t0));
  }
  /* a node fails at tf and the job stops every process at kill: what does each writer still finish? */
  function cutAll(tf, kill, k) {
    for (const s of S.sets) for (const x of s.sh) {
      if ((s.rule === "verified" ? x.rend : x.end) <= tf) continue;
      if (x.k === k) x.cut = Math.min(x.cut, tf);   // the failed node loses whatever hadn't reached storage
      else if (s.rule !== "early" || x.ret > kill) x.cut = Math.min(x.cut, kill);   // data already in a healthy node's file cache still gets there
    }
  }
  function fail() {
    const k = Math.floor(R() * NODES), d = S.down;
    S.killAt = S.t + NOTICE; cutAll(S.t, S.killAt, k);
    if (S.live && !viable(S.live)) { S.live.torn = true; S.live = null; }
    note("fail", S.t);
    S.down = { kind: d && d.kind === "back" ? "back" : "fail", phase: "notice", until: S.killAt, at: d && d.kind !== "planned" ? d.at : S.t, stepAt: d ? d.stepAt : S.step, k };
    S.mode = "down"; S.planned = false; S.final = null;
  }
  /* which checkpoint a restart loads; with real set, it also remembers the manifests it found broken */
  function choose(back, real) {
    const T = S.t, ok = x => done(x, T), sets = S.sets.filter(s => s !== S.live).sort((a, b) => b.t0 - a.t0);
    const whole = (s, o) => Object.assign({ step: s.step, clean: s.clean, picks: s.sh.map(() => s), mix: false, broken: false, scratch: false, torn: false, bad: "", from: s.step }, o);
    const zero = o => Object.assign({ step: 0, clean: true, picks: null, mix: false, broken: false, scratch: true, torn: false, bad: "", from: 0 }, o);
    if (back) {   // rolled back by hand to the newest checkpoint from before the mix that has every file
      const s = sets.find(s => s.clean && s.sh.every(ok));
      if (real) S.sets = S.sets.filter(x => x.clean);   // and the mixed ones are moved out of the way
      return s ? whole(s) : zero();
    }
    if (S.p.commit === "newest") {   // no manifest: the newest file of each shard, wherever it comes from
      const picks = [];
      for (let k = 0; k < NODES; k++) { const s = sets.find(s => ok(s.sh[k])); if (!s) return zero(); picks.push(s); }
      const top = picks.reduce((a, b) => b.t0 > a.t0 ? b : a), old = picks.filter(s => s !== top);
      return { step: top.step, clean: top.clean && !old.length, picks, mix: old.length > 0, broken: false, scratch: false, torn: false,
        bad: picks.map((s, k) => s !== top ? SHARDS[k] : "").join(""), from: old.length ? old[0].step : top.step };
    }
    let broken = false, torn = false, bad = "";   // the newest published manifest whose files all check out
    for (const s of sets) {
      if (s.pub == null) { if (s.torn) torn = true; continue; }
      if (s.sh.every(ok)) return whole(s, { broken, torn, bad });
      if (real) s.broken = true;
      if (!broken) bad = s.sh.filter(x => !ok(x)).map(x => SHARDS[x.k]).join("");
      broken = true;
    }
    return zero({ broken, torn, bad });
  }
  function rollback() {   // the loss jumped, so someone stops the job and rolls it back by hand
    S.killAt = S.t; cutAll(S.t, S.t, -1);
    if (S.live) { S.live.torn = true; S.live = null; }
    note("back", S.t);
    S.down = { kind: "back", phase: "relaunch", until: S.t + RELAUNCH, at: S.t, stepAt: S.step };
    S.mode = "down"; S.planned = false; S.final = null;
  }
  function resume() {
    const d = S.down, c = d.pick, lost = Math.max(0, d.stepAt - c.step);
    S.step = c.step; S.mode = "run"; S.stepEnd = S.t + STEP; S.nextSave = S.t + S.p.every * 60; S.killAt = null; S.down = null;
    const r = { t: d.at, end: S.t, kind: d.kind, k: d.k, from: d.stepAt, to: c.step, lost, cost: S.t - d.at + lost * STEP, mix: c.mix, broken: c.broken, scratch: c.scratch, torn: c.torn, bad: c.bad, old: c.from };
    S.inc.push(r); S.last = r;
    for (const k of ["mix", "broken", "scratch", "torn"]) if (c[k]) note(k, d.at);
    if (c.broken && c.scratch) note("nothing", d.at);   // the only checkpoint left was published too early
    if (d.kind === "back") S.thrown += lost;
    if (c.clean) S.mixed = null;
    else if (!S.mixed) S.mixed = { from: c.step, old: c.from, bad: c.bad, detectAt: S.t + 180 + 300 * R() };   // the loss jumps 3 to 8 minutes later
    S.redo = lost > 0 && (d.kind === "back" || c.broken || c.scratch) ? { upto: d.stepAt, why: d.kind === "back" ? "back" : c.scratch ? "scratch" : "broken", r } : null;
  }
  function due() {   // everything that happens at S.t
    for (let n = 0; n < 64; n++) {
      if (S.t >= S.nextFail) { fail(); S.nextFail = S.t + expo(R, 1 / (S.p.mtbf * 60)); continue; }
      if (S.live && S.t >= S.live.at) { commit(S.live); continue; }
      if (S.mode === "copy" && S.t >= S.copyEnd) { snapshot(); S.mode = S.planned ? "halt" : "run"; S.stepEnd = S.t + STEP; continue; }
      if (S.mode === "run" && S.mixed && S.t >= S.mixed.detectAt) { rollback(); continue; }
      if (S.mode === "run" && S.t >= S.stepEnd) {
        S.step++; S.stepEnd += STEP;
        if (S.planned) S.mode = "halt";
        else if (S.t >= S.nextSave && !S.live) startSave();   // a save that comes due while the last one is in flight waits for it
        continue;
      }
      if (S.mode === "halt") {   // a planned restart: save the current step, wait until it counts and is on storage, then restart
        if (S.final && S.final.torn) S.final = null;
        if (!S.final && !S.live) { startSave(); continue; }
        if (S.final && good(S.final) && S.final.sh.every(x => x.end <= S.t)) {
          S.down = { kind: "planned", phase: "relaunch", until: S.t + RELAUNCH, at: S.t, stepAt: S.step };
          S.mode = "down"; S.planned = false; S.final = null; continue;
        }
      }
      if (S.mode === "down" && S.t >= S.down.until) {
        const d = S.down;
        if (d.phase === "notice") { d.phase = "relaunch"; d.until = S.t + RELAUNCH; }
        else if (d.phase === "relaunch") { d.pick = choose(d.kind === "back", true); d.phase = "load"; d.until = S.t + reload(S.p); S.rid++; }
        else resume();
        continue;
      }
      return;
    }
  }
  function lostSince(t0) {   // time lost per failure since t0: the downtime and the redone steps, with the rollbacks a mixed restart led to
    let n = 0, c = 0; for (const r of S.inc) if (r.t >= t0 && r.kind !== "planned") { c += r.cost; if (r.kind === "fail") n++; }
    return { n, lost: n ? c / n : NaN };
  }
  function next() {   // when the next thing happens
    let n = S.nextFail;
    if (S.live) n = Math.min(n, S.live.at);
    if (S.mode === "copy") n = Math.min(n, S.copyEnd);
    if (S.mode === "run") n = Math.min(n, S.stepEnd, S.mixed ? S.mixed.detectAt : Infinity);
    if (S.mode === "halt" && S.final && good(S.final)) n = Math.min(n, Math.max(...S.final.sh.map(x => x.end)));
    if (S.mode === "down") n = Math.min(n, S.down.until);
    return n;
  }
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: jump from one event to the next until the goal
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 2000) {
        due(); const n = next(), t1 = Math.min(target, n > S.t ? n : S.t + 0.5);   // never stall on an event nobody handles
        const pub = S.sets.filter(s => s.pub != null);   // published, yet a restart right now would find no checkpoint whole
        if (pub.length && pub.every(s => s.sh.some(x => x.end > S.t))) S.bare += t1 - S.t;
        S.t = t1;
      }
      due();
    },
    set(p, id) {
      S.prevLost = lostSince(S.since).lost; S.since = S.t;
      S.p = p;
      if (id === "mtbf") S.nextFail = S.t + expo(R, 1 / (p.mtbf * 60));   // failures have no memory, so draw the next one again
      if (id === "every") S.nextSave = Math.max(S.t, S.lastStart + p.every * 60);
      if (id === "commit" || id === "storage") S.wins = [];
      if (id === "commit") S.ruleAt = Infinity;
      if (id === "commit" && S.mode !== "down") {   // new checkpoint code means a planned restart; a restart already under way picks it up
        S.planned = true;
        if (S.live) { for (const x of S.live.sh) if (x.end > S.t) x.cut = Math.min(x.cut, S.t); S.live.torn = true; S.live = null; }   // the save in progress is dropped
      }
      if (id === "commit" && p.commit !== "newest") for (const s of S.sets) if (s.pub == null && s.doneAt != null) s.pub = S.t;   // complete checkpoints already on storage get a manifest too
    },
    view() {
      const T = S.t, cnt = t0 => { const c = { fail: 0, mix: 0, broken: 0, scratch: 0, torn: 0, back: 0, nothing: 0 }; for (const e of S.ev) if (e.t >= t0) c[e.type]++; return c; };
      const { lost, n: nLost } = lostSince(S.since);
      const pick = S.down && S.down.phase === "load" ? S.down.pick : choose(false, false);
      const clean = S.mixed ? S.sets.filter(s => s.clean && s.sh.every(x => done(x, T))).sort((a, b) => b.t0 - a.t0)[0] : null;
      const trusted = S.mixed ? (clean ? clean.step : 0) : S.step;   // steps trained on a mixed state don't count
      return { S, n: cnt(0), since: cnt(S.since), fresh: cnt(S.ruleAt), lost, nLost, prevLost: S.prevLost, pick, safe: pick.step, ideal: T / STEP, trusted,
        mixedSteps: S.mixed ? Math.max(0, S.step - S.mixed.from) : 0, win: S.wins.length ? S.wins.reduce((a, b) => a + b, 0) / S.wins.length : windowOf(S.p),
        backToBack: windowOf(S.p) >= S.p.every * 60, kept: S.sets.filter(good).length, good, done };
    }
  };
}

const RULE = {
  newest: L("With no manifest, a restart takes the newest file of each shard, whichever step it comes from.", "没有清单，重启时每一片都取最新的文件，不管它属于哪一步。"),
  early: L("The manifest goes out as soon as every writer’s write calls return, before the data is on storage.", "每个写入进程的写调用一返回就发布清单，这时数据还没落到存储上。"),
  verified: L("The manifest goes out only after every shard is on storage and has been read back and checked.", "每一片都落到存储上、读回校验通过之后，才发布清单。")
};

const LAB = {
  makeSim,
  lede: L("Can a job restart from a checkpoint that’s missing a shard? Here a 70B model trains on 8 nodes, and every few minutes each node writes its own shard of the weights and the optimizer state to shared storage. Nodes fail at random, sometimes in the middle of a save. You decide what a restart trusts, how often the job saves and how many checkpoints it keeps, and every change you make is marked on the curve at the bottom.",
    "检查点缺了一片，任务还能从它重启吗？这里一个 70B 模型在 8 个节点上训练，每隔几分钟，每个节点把自己那一片权重和优化器状态写到共享存储。节点会随机出故障，有时正赶上保存到一半。重启信任哪份检查点、多久存一次、留几份，都由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the commit rule, how often the job saves or how fast the storage is, and watch the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改提交规则、保存间隔和存储速度，看曲线怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE LONG TRAINING RUN", "整个任务 · 一次长时间的训练"),
  enter: "copy",
  speed: 30, speeds: [10, 30, 90],
  settle: 20,
  controls: [
    { id: "commit", type: "select", label: L("What a restart trusts", "重启信任什么"), short: L("the commit rule", "提交规则"), value: "verified",
      options: [["newest", L("The newest file of each shard", "每片最新的文件")], ["early", L("A manifest published when writes return", "写调用返回就发布的清单")], ["verified", L("A manifest published after every check", "全部校验后才发布的清单")]],
      hint: p => RULE[p.commit] + L(" Changing it restarts the job with the new code, and complete checkpoints already on storage get a manifest.", "改这一项，任务会换上新代码重启一次，存储上已经完整的检查点也会补上清单。") },
    { id: "keep", type: "seg", label: L("Checkpoints kept", "保留几份检查点"), short: L("the checkpoints kept", "保留的检查点数"), value: 2, options: [[1, "1"], [2, "2"], [3, "3"]],
      hint: () => L("The oldest one is deleted as soon as a newer one counts, which means its manifest is out or, with no manifest, all its files are written.", "一份新的检查点一算数，最旧的就被删掉。算数指的是清单已发布，没有清单时就是所有文件都写完了。") },
    { id: "every", type: "range", label: L("Save every", "保存间隔"), short: L("the save interval", "保存间隔"), value: 5, steps: [2, 3, 4, 5, 8, 10, 15, 20, 30], fmt: v => v + L(" min", " 分钟"),
      hint: p => L(`That’s every ${p.every * 60 / STEP} steps, from the next save on. A save that comes due while the last one is still in flight waits for it.`, `也就是每 ${p.every * 60 / STEP} 步一次，从下一次保存起生效。上一次还没存完，新的一次就等着。`) },
    { id: "mtbf", type: "range", label: L("A failure every", "故障间隔"), short: L("the failure rate", "故障间隔"), value: 30, steps: [10, 15, 20, 30, 45, 60, 120, 240], fmt: v => L("about " + v + " min", "平均 " + v + " 分钟一次"), heavy: 10,
      hint: () => L("A random node fails, on average this often. That’s far more often than a real job this size, so that you see several failures within minutes.", "随机一个节点出故障，平均这么久一次。比真实这么大的任务频繁得多，好让你几分钟内就能看到几次。") },
    { id: "storage", type: "range", label: L("Storage speed", "存储带宽"), short: L("the storage speed", "存储带宽"), value: 10, steps: [5, 10, 20, 40, 80], fmt: v => v + " GB/s",
      hint: p => L(`Shared by 8 writers, so each shard of ${(SHARD / GB).toFixed(1)} GB takes about ${fmtT(drain(p))} to reach storage, and reading it back takes half that. Applies from the next save.`, `8 个写入进程分用，每片 ${(SHARD / GB).toFixed(1)} GB 大约 ${fmtT(drain(p))} 才能落到存储上，读回来要一半时间。从下一次保存起生效。`) }],
  questions: [
    { k: L("THE NEWEST FILES", "最新的文件"), q: L("Can a restart use the newest files if one shard never finished?", "有一片没写完，重启能直接用最新的文件吗？"),
      set: { commit: "newest", keep: 3, every: 3, mtbf: 15, storage: 10 }, speed: 90,
      try: L("With no manifest, a restart takes the newest file of each shard. Wait for a failure that lands during a save, so that one shard of the newest step never arrives. The restart then loads a mix, and the red line counts the steps trained on it until the loss jumps and the job is rolled back. Then switch to a manifest published after every check, and watch the next failure that lands mid-save.",
        "没有清单时，重启对每一片都取最新的文件。等一次正好落在保存过程中的故障，最新这一步就有一片没写到。重启读回的是一个混合状态，红线开始累计在它上面训练的步数，直到 loss 跳起来，任务被回滚。然后换成“全部校验后才发布的清单”，再看下一次落在保存中途的故障。"),
      ans: (p, v) => L(`When a node fails during a save, its shard never reaches storage while the other ${NODES - 1} finish. So the newest file of each shard comes from two steps that are ${p.every * 60 / STEP} steps apart. The restart loads that mix without any warning, and everything trained on it is thrown away once the loss jumps${v && v.S.thrown ? `, ${v.S.thrown} steps so far in this run` : ""}. Per failure the newest files can even look cheaper, because a restart goes back less far, but the steps after a mix continue a state that no real step ever had. With the manifest rule, a save that never got its manifest is skipped, and the restart goes back to the last step whose manifest was published. That can cost one more interval of ${p.every} minutes, but what it loads is always one real step. So restart only from a step whose manifest was published after every shard was checked.`,
        `保存途中有节点出故障，它那一片就到不了存储，另外 ${NODES - 1} 片却照常写完。于是每片“最新的文件”来自相隔 ${p.every * 60 / STEP} 步的两个训练步。重启读回这个混合状态，没有任何警告，等 loss 跳起来，在它上面训练的全都得扔掉${v && v.S.thrown ? `，这次运行到现在已经扔了 ${v.S.thrown} 步` : ""}。按每次故障算，取最新文件看上去甚至更省，因为重启退得没那么远，可混合之后的每一步，接着的都是一个从没真实存在过的状态。换成清单规则后，没发布清单的那次保存会被跳过，重启回到最近一个发布了清单的步。代价是可能多丢一个 ${p.every} 分钟的间隔，但读回来的一定是真实存在过的一步。所以只从每一片都校验过、清单已发布的那一步恢复。`),
      checks: [{ run: 7200, expect: v => v.n.mix >= 1 && v.n.back >= 1, says: "with no manifest, a failure mid-save leads to a mixed restart, and the loss jump forces a rollback",
        then: { set: { commit: "verified" }, run: 7200, expect: v => v.since.mix === 0 && v.since.torn >= 1 && !v.S.mixed, says: "with the verified manifest, torn saves are skipped and no restart mixes steps" } }] },
    { k: L("PUBLISHED TOO EARLY", "发布得太早"), q: L("Why wait for every shard to be checked before publishing?", "为什么要等每一片都校验完，才发布清单？"),
      set: { commit: "early", keep: 1, every: 3, mtbf: 15, storage: 10 }, speed: 90,
      try: L("Here the manifest goes out as soon as every writer’s write calls return, and publishing it deletes the one older checkpoint. In the close-up the manifest is out while the shards are still filling, and on the curve the green line drops to zero after every save, because the only checkpoint left isn’t on storage yet. Wait for a failure in that gap, then switch to a manifest published after every check.",
        "这里每个写入进程的写调用一返回，清单就发布了，发布的同时删掉唯一一份旧检查点。放大图里，分片还在往里写，清单已经发出去了。曲线上，每次保存后绿线都会掉到零，因为仅剩的那份检查点还没落到存储上。等一次落在这段空档里的故障，再换成“全部校验后才发布的清单”。"),
      ans: p => L(`Write calls return once a shard is in the node’s file cache, about ${fmtT(RETURNED)} into the save, but at ${gbs(share(p))} per node the data needs about ${fmtT(drain(p))} to reach storage. A manifest published that early names shards that a crash can still wipe out. And because publishing it deleted the only older checkpoint, the restart that found a shard missing had nothing to fall back to, so it started over from step 0. Publishing after every shard is on storage and read back means a save counts only after about ${fmtT(windowOf(Object.assign({}, p, { commit: "verified" })))}, and the older checkpoint stays until then. So publish only after the check, because publishing is what lets the old checkpoint go.`,
        `写调用在数据进了节点的文件缓存时就返回，保存开始后约 ${fmtT(RETURNED)}。可每个节点只分到 ${gbs(share(p))}，数据要约 ${fmtT(drain(p))} 才能真正落到存储上。这么早发布的清单，列着的分片还可能被一次宕机抹掉。而发布清单时又删掉了唯一一份旧检查点，所以重启发现缺了一片时已经无路可退，只能从第 0 步重来。等每一片都落盘、读回校验后再发布，一次保存要约 ${fmtT(windowOf(Object.assign({}, p, { commit: "verified" })))} 才算数，在那之前旧检查点一直留着。所以校验完再发布，因为一发布，旧的就可以删了。`),
      checks: [{ run: 7200, expect: v => v.S.bare > 600 && v.n.nothing >= 1, says: "for minutes in all, the only published checkpoint isn't on storage yet, and a failure in that gap sends the job back to step 0",
        then: { set: { commit: "verified" }, run: 7200, expect: v => v.fresh.fail >= 2 && v.fresh.broken === 0 && v.fresh.scratch === 0, says: "once the first verified manifest is out, no restart finds a broken checkpoint or starts over" } }] },
    { k: L("THE COST OF CHECKING", "校验的代价"), q: L("Doesn’t reading every shard back make each failure cost more?", "每片都读回来校验，每次故障不是丢得更多吗？"),
      set: { commit: "verified", keep: 2, every: 3, mtbf: 15, storage: 5 }, speed: 90,
      try: L("At 5 GB/s, writing a checkpoint and reading it back takes longer than the 3 minutes between saves, so saves run back to back and many failures fall back past a save that never finished. Note the time lost per failure, then raise the storage speed to 40 GB/s and watch it again.",
        "存储只有 5 GB/s 时，写一份检查点再读回来校验，比两次保存的 3 分钟间隔还长，于是保存一次接一次，不少故障都要越过一次没存完的保存。记下每次故障损失的时间，再把存储带宽调到 40 GB/s，看它怎么变。"),
      ans: p => { const lo = Object.assign({}, p, { commit: "verified", storage: 5 }), hi = Object.assign({}, lo, { storage: 40 });
        return L(`With the check on, a step counts only once its shards are written and read back, which takes about ${fmtT(windowOf(lo))} at 5 GB/s. A failure loses everything since the last step that counts, which is that window plus about half the time between saves, and the restart then reads all ${(SIZE / GB).toFixed(0)} GB back in ${fmtT(reload(lo))}. So each failure costs about ${fmtT(costOf(lo))}. At 40 GB/s each node writes at ${gbs(share(hi))}, the window shrinks to ${fmtT(windowOf(hi))} and a reload to ${fmtT(reload(hi))}, and a failure costs about ${fmtT(costOf(hi))}. The read-back doubles the time a save is exposed, which is a real cost, so make the save fast and keep the check.`,
          `开着校验，一步要等它的分片都写完、读回之后才算数，5 GB/s 时约 ${fmtT(windowOf(lo))}。一次故障会丢掉上一个算数的步之后的全部工作，也就是这段窗口，再加上平均半个保存间隔。重启还得把 ${(SIZE / GB).toFixed(0)} GB 全部读回来，要 ${fmtT(reload(lo))}。所以每次故障约损失 ${fmtT(costOf(lo))}。到 40 GB/s，每个节点能写 ${gbs(share(hi))}，窗口缩到 ${fmtT(windowOf(hi))}，读回只要 ${fmtT(reload(hi))}，每次故障约损失 ${fmtT(costOf(hi))}。读回校验让一次保存暴露的时间翻倍，这个代价是真的。所以要把保存做快，校验照样留着。`); },
      checks: [{ run: 7200, expect: v => v.backToBack && 3 * v.n.torn >= v.n.fail && v.lost > 480, says: "at 5 GB/s saves run back to back, many failures fall back past a torn save, and each costs over 8 minutes",
        then: { set: { storage: 40 }, run: 7200, expect: v => !v.backToBack && v.win < 90 && v.nLost >= 3 && v.lost < 0.75 * v.prevLost, says: "at 40 GB/s the window shrinks below 90 s and each failure costs at most three quarters as much" } }] }],

  probe: (v, p) => ({ bare: Math.round(v.S.bare), fails: v.n.fail, mixed: v.n.mix, rolledBack: v.n.back, broken: v.n.broken, fromZero: v.n.scratch, tornSkipped: v.n.torn,
    since: `${v.since.fail}f ${v.since.mix}m ${v.since.broken}b ${v.since.scratch}z ${v.since.torn}t`, lost: Math.round(v.lost), prev: Math.round(v.prevLost), step: v.S.step, ideal: Math.round(v.ideal) }),
  flow(v, p) {
    const S = v.S, d = S.down, T = S.t;
    const dot = (s, x) => [`${s.id}.${x.k}`, x.cut < x.end && T >= x.cut ? 3 : s.rule === "verified" && x.rend <= Math.min(T, x.cut) ? 2 : s.pub != null && x.end > T ? 4 : 0];
    const busy = S.sets.filter(s => s === S.live || (s.pub != null && s.sh.some(x => x.end > T && x.cut >= x.end))).flatMap(s => s.sh.map(x => dot(s, x)));
    const down = d && d.phase !== "load", gone = d ? (d.phase === "notice" ? d.until - T + RELAUNCH : d.until - T) : 0;
    return {
      run: { text: S.mode === "down" ? L(`stopped\nat ${stepName(d.stepAt)}`, `停在\n${stepName(d.stepAt)}`) : S.mode === "halt" ? L("stopping\nto restart", "停下来\n准备重启") : L(`${stepName(S.step)}\n${STEP} s a step`, `${stepName(S.step)}\n每步 ${STEP} 秒`) },
      copy: S.mode === "copy" ? { dots: Array.from({ length: NODES }, (_, k) => [`${S.id}.${k}`, 0]) }
        : { text: S.mode !== "run" ? L("no saves\nwhile stopped", "停着时\n不保存") : S.live && T >= S.nextSave ? L("waiting for\nthe last save", "等上一次\n存完") : L(`every ${p.every} min\nnext in ${fmtClock(Math.max(0, S.nextSave - T))}`, `每 ${p.every} 分钟\n${fmtClock(Math.max(0, S.nextSave - T))} 后`) },
      commit: { dots: busy, count: v.kept },
      fail: down && d.kind !== "planned" ? { gauge: 1 - gone / (d.k != null ? NOTICE + RELAUNCH : RELAUNCH), gaugeLabel: L(`back in ${fmtClock(Math.max(0, gone))}`, `${fmtClock(Math.max(0, gone))} 后重启`) }
        : { text: L(`${v.n.fail} so far\n1 per ${p.mtbf} min`, `已坏 ${v.n.fail} 次\n约 ${p.mtbf} 分钟一次`) },
      restore: d && d.phase === "load" ? { dots: d.pick.picks ? d.pick.picks.map((s, k) => [`r${S.rid}.${k}`, s.step === d.pick.step ? 0 : 3, "commit"]) : [], text: d.pick.picks ? null : L("nothing to load\nstep 0", "无可读回\n第 0 步") }
        : { text: S.last ? (S.last.mix ? L(`${stepName(S.last.to)}\n+ ${S.last.bad} from ${S.last.old}`, `${stepName(S.last.to)}\n+ ${S.last.bad} 取自 ${S.last.old}`) : L(`last loaded\n${stepName(S.last.to)}`, `上次读回\n${stepName(S.last.to)}`)) : L("nothing\nloaded yet", "还没\n恢复过") },
      resume: { text: S.mixed ? L(`${v.mixedSteps} steps\non a mix`, `混合状态上\n已训练 ${v.mixedSteps} 步`) : S.last ? L(`lost ${S.last.lost} steps\n${fmtClock(S.last.end - S.last.t)} down`, `丢了 ${S.last.lost} 步\n停了 ${fmtClock(S.last.end - S.last.t)}`) : L("no restart\nyet", "还没\n重启过") }
    };
  },
  verdict(v, p) {
    const S = v.S, r = S.redo && S.step < S.redo.upto ? S.redo : null;
    if (S.mode === "halt" || (S.down && S.down.kind === "planned")) return { head: L("Restarting with the new rule", "按新规则重启"), text: L("The job saves the step it’s on, stops and starts again with the new checkpoint code, so it loses time but no steps.", "任务先存下当前这一步，停下来，换上新的检查点代码再启动。丢的是时间，步数一步不丢。"), cls: "warn", hot: "resume" };
    if (S.mixed) return { head: L("Training on a mixed state", "在混合状态上训练"), text: S.mixed.bad ? L(`The last restart loaded shard ${S.mixed.bad} from ${stepName(S.mixed.old)} and the rest from ${stepName(S.mixed.from)}, and nothing flags it until the loss jumps.`, `上次重启时，${S.mixed.bad} 片读的是${stepName(S.mixed.old)}，其余读的是${stepName(S.mixed.from)}。在 loss 跳起来之前，什么都不会报警。`)
      : L("The checkpoint it restarted from was saved after an earlier mix, so the state is still mixed, and nothing flags it until the loss jumps.", "这次读回的检查点是在之前的混合状态上存的，所以状态仍是混合的。在 loss 跳起来之前，什么都不会报警。"), cls: "bad", hot: "restore" };
    if (r && r.why === "back") return { head: L("Rolled back after the loss jumped", "loss 跳了，已回滚"), text: L(`The mix and everything trained on it were thrown away, so the job is redoing ${stepName(r.r.to)} to ${r.upto}.`, `混合状态和在它上面训练的全部扔掉了，任务正在重做${stepName(r.r.to)}到第 ${r.upto} 步。`), cls: "bad", hot: "restore" };
    if (r && r.why === "scratch") return { head: L("No checkpoint left, starting over", "没有可用的检查点，从头再来"), text: r.r.broken ? L(`The newest manifest named shard ${r.r.bad}, which never reached storage, and publishing it had already deleted the older checkpoint. So the job went back to step 0.`, `最新的清单里列着 ${r.r.bad} 片，可它没落到存储上，而发布这份清单时旧检查点已经删了。所以任务回到了第 0 步。`) : L("There was no complete checkpoint to load, so the job went back to step 0.", "没有一份完整的检查点可读，任务回到了第 0 步。"), cls: "bad", hot: "commit" };
    if (r && r.why === "broken") return { head: L("Published checkpoint was missing a shard", "已发布的检查点缺了一片"), text: L(`Its manifest went out before shard ${r.r.bad} reached storage, so the restart fell back to ${stepName(r.r.to)}.`, `它的清单在 ${r.r.bad} 片落盘之前就发布了，所以重启只能退回${stepName(r.r.to)}。`), cls: "bad", hot: "commit" };
    if (p.commit === "newest") return { head: L("Restarts trust the newest files", "重启只认最新的文件"), text: L("Nothing marks a save as complete, so a failure during a save leaves a mix of two steps for the next restart.", "没有任何东西标明一次保存已经完整，所以保存途中出一次故障，下次重启就会读到两个步混在一起的状态。"), cls: "warn", hot: "commit" };
    if (p.commit === "early") return { head: L("Manifest published before data lands", "数据还没落盘，清单就发布了"), text: L("The manifest goes out when the write calls return, while the shards are still on their way to storage, and publishing it lets the older checkpoint be deleted.", "写调用一返回就发布清单，分片其实还在往存储上写，而发布清单又会让旧检查点被删掉。"), cls: "warn", hot: "commit" };
    if (v.backToBack) return { head: L("Saves run back to back", "保存一次接一次"), text: L(`Writing and checking a checkpoint takes about ${fmtT(windowOf(p))}, longer than the ${p.every} minutes between saves, so many failures fall back past a save that never finished.`, `写一份检查点再校验要约 ${fmtT(windowOf(p))}，比 ${p.every} 分钟的保存间隔还长，所以不少故障都要越过一次没存完的保存。`), cls: "warn", hot: "commit" };
    return { head: L("Every restart loads a committed step", "每次重启都读回已提交的一步"), text: L("A save counts only once every shard was read back and its manifest is out, so a failure mid-save costs one more interval at most.", "一次保存要等每一片都读回校验、清单发布后才算数，所以保存途中出故障，最多多丢一个间隔。"), cls: "good" };
  },
  metrics(v, p) {
    const S = v.S, n = v.n, bad = n.mix + n.broken + n.scratch;
    return [
      [L("Progress you can trust", "可信的进度"), Math.round(100 * v.trusted / Math.max(1, v.ideal)) + "%", S.mixed ? L(`only to ${stepName(v.trusted)}, the rest is mixed`, `只到${stepName(v.trusted)}，之后是混合的`)
        : L(`${stepName(S.step)} of ${Math.round(v.ideal)} with no failures`, `${stepName(S.step)}，不出故障应到 ${Math.round(v.ideal)}`)],
      [L("Time lost per failure", "每次故障损失的时间"), fmtT(v.lost), !v.nLost ? (S.since > 0 ? L("no failure since your change", "你改动后还没出故障") : L("no failure yet", "还没出过故障"))
        : v.since.back ? L(`${v.nLost} failures, rollbacks counted`, `${v.nLost} 次故障，含回滚`) : v.since.torn ? L(`${v.nLost} failures, ${v.since.torn} past a torn save`, `${v.nLost} 次故障，${v.since.torn} 次越过残缺保存`)
        : S.since > 0 ? L(`${v.nLost} failures since your change`, `你改动后的 ${v.nLost} 次故障`) : L(`average of ${v.nLost} failures`, `${v.nLost} 次故障的平均`)],
      [L("Commit window", "提交窗口"), fmtT(v.win), v.backToBack ? L(`longer than the ${p.every} min between saves`, `比 ${p.every} 分钟的保存间隔还长`) : L(`copy to commit, a save every ${p.every} min`, `从复制到提交，每 ${p.every} 分钟一存`)],
      [L("Restarts that went wrong", "出错的恢复"), bad, L(`${n.mix} mixed, ${n.broken} missing a shard, ${n.scratch} from 0`, `${n.mix} 次混步 · ${n.broken} 次缺片 · ${n.scratch} 次从 0 起`)]];
  },
  formula(p, v) {
    const w = windowOf(p), when = p.commit === "verified" ? L(`written and read back, ${fmtT(drain(p))} + ${fmtT(readback(p))}`, `写完再读回，${fmtT(drain(p))} + ${fmtT(readback(p))}`) : p.commit === "early" ? L(`write calls return, ${fmtT(RETURNED)} (on storage after ${fmtT(drain(p))})`, `写调用返回，${fmtT(RETURNED)}（${fmtT(drain(p))} 后才落盘）`) : L(`every newest file is there, ${fmtT(drain(p))}`, `每片最新文件都写完，${fmtT(drain(p))}`);
    return L(`checkpoint = 70B params × 14 B = ${(SIZE / GB).toFixed(0)} GB, 8 shards of ${(SHARD / GB).toFixed(1)} GB\none shard to storage = ${(SHARD / GB).toFixed(1)} GB ÷ ${gbs(share(p))} (${p.storage} GB/s shared by 8) = ${fmtT(drain(p))}\na save counts once ${when} ≈ ${fmtT(w)}\none failure ≈ 2 min to notice + 1 min to relaunch + ${fmtT(reload(p))} to reload + ${fmtT(w + Math.max(w, p.every * 60) / 2)} of lost steps ≈ ${fmtT(costOf(p))}`,
      `检查点 = 70B 参数 × 14 B = ${(SIZE / GB).toFixed(0)} GB，分成 8 片，每片 ${(SHARD / GB).toFixed(1)} GB\n一片落盘 = ${(SHARD / GB).toFixed(1)} GB ÷ ${gbs(share(p))}（${p.storage} GB/s 由 8 个节点分用）= ${fmtT(drain(p))}\n一次保存算数要等${when} ≈ ${fmtT(w)}\n一次故障 ≈ 发现 2 分钟 + 重新拉起 1 分钟 + 读回 ${fmtT(reload(p))} + 丢掉的步 ${fmtT(w + Math.max(w, p.every * 60) / 2)} ≈ ${fmtT(costOf(p))}`);
  },
  chart: {
    title: L("TRAINING STEPS OVER TIME", "训练步数随时间的变化"), every: 5, span: 3600,
    series: [
      { key: "step", label: L("the step the job is on", "任务所在的步"), color: "blue" },
      { key: "ideal", label: L("a run with no failures", "从不出故障的运行"), color: "ink-3", dash: true },
      { key: "safe", label: L("the newest step a restart could load now", "此刻重启能读回的最新一步"), color: "green" },
      { key: "mixed", label: L("steps trained on a mixed state", "在混合状态上训练的步数"), color: "red", axis: "right" }],
    sample: (v, p) => ({ step: v.S.step, ideal: v.ideal, safe: v.safe, mixed: v.mixedSteps }),
    ticks: v => v.S.ev.filter(e => e.type === "fail").slice(-300).map(e => [e.t, "red"])
      .concat(v.S.inc.filter(r => r.mix || r.broken || r.scratch).slice(-100).map(r => [r.end, "amber"])),
    tickLabel: L("a failure (amber: a restart that went wrong)", "一次故障（琥珀色：恢复出了错）")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE COMMIT · THE CHECKPOINTS ON STORAGE", "放大提交这一环 · 存储上的检查点"),
    note: (p, v) => { const d = v.S.down; return d && d.k != null && d.phase !== "load" ? L(`node ${d.k + 1} failed · shard ${SHARDS[d.k]}`, `节点 ${d.k + 1} 故障 · ${SHARDS[d.k]} 片`) : d && d.kind === "back" ? L("rolling back by hand", "手动回滚中") : L(`${(SIZE / GB).toFixed(0)} GB per checkpoint`, `每份检查点 ${(SIZE / GB).toFixed(0)} GB`); },
    legend: [["fill", L("being written", "正在写")], ["blue", L("on storage", "已落盘")], ["green", L("read back and checked", "已读回校验")], ["red", L("never reached storage", "没能落盘")], ["ink", L("what a restart would load now", "此刻重启会读回的"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, T = S.t, small = w < 600, lw = small ? 44 : 70, mw = small ? 92 : 200, cw = (w - lw - mw - 10) / NODES, top = 16, rows = 5, rh = (h - top) / rows;
      const sets = S.sets.slice().sort((a, b) => b.t0 - a.t0).slice(0, rows), picks = v.pick.picks;
      g.font = `600 ${small ? 10 : 11}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let k = 0; k < NODES; k++) g.fillText(SHARDS[k], lw + k * cw + cw / 2, 11);
      g.textAlign = "left"; g.fillText(L("step", "训练步"), 0, 11); g.fillText(L("manifest", "清单"), lw + NODES * cw + 10, 11);
      if (!sets.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = "600 13px Inter,system-ui,sans-serif"; g.fillText(L("No checkpoint on storage yet. The first save starts soon.", "存储上还没有检查点，第一次保存马上开始。"), w / 2, top + rh * 2); }
      sets.forEach((s, i) => {
        const y = top + i * rh + 3, ch = rh - 7;
        g.fillStyle = C.ink; g.font = `700 ${small ? 11 : 12}px ui-monospace,Menlo,monospace`; g.textAlign = "left";
        g.fillText(K.clip(g, String(s.step), lw - 6), 0, y + ch / 2 + 4);
        let lostK = "", flowing = false;
        s.sh.forEach((x, k) => {
          const cx = lw + k * cw, cwid = cw - (small ? 2 : 4);
          g.fillStyle = C.fill; K.round(g, cx, y, cwid, ch, 3); g.fill();
          if (x.cut < x.end && T >= x.cut) {   // lost: the file never got there
            lostK += SHARDS[k]; g.fillStyle = C.redSoft; K.round(g, cx, y, cwid, ch, 3); g.fill();
            g.strokeStyle = C.red; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + 4, y + 4); g.lineTo(cx + cwid - 4, y + ch - 4); g.moveTo(cx + cwid - 4, y + 4); g.lineTo(cx + 4, y + ch - 4); g.stroke();
          } else {
            const f = clamp((T - s.t0) / Math.max(1e-6, x.end - s.t0), 0, 1);
            if (f < 1) flowing = true;
            g.fillStyle = C.blue; g.fillRect(cx, y, cwid * f, ch);
            if (s.rule === "verified" && f >= 1) { const fv = clamp((Math.min(T, x.cut) - x.end) / Math.max(1e-6, x.rend - x.end), 0, 1); g.fillStyle = C.green; g.fillRect(cx, y + ch * (1 - fv), cwid, ch * fv); }
          }
          if (picks && picks[k] === s) { g.strokeStyle = C.ink; g.lineWidth = 2; K.round(g, cx - 1, y - 1, cwid + 2, ch + 2, 4); g.stroke(); }
        });
        /* the manifest: what this set counts as */
        let t, col;
        if (s.pub != null) { t = lostK ? L(`published, but ${lostK} is lost`, `已发布，但 ${lostK} 片丢了`) : flowing ? L("published, data still arriving", "已发布，数据还在路上") : L("manifest published", "清单已发布"); col = lostK ? C.redSoft : flowing ? C.amberSoft : C.greenSoft; }
        else if (s.rule === "newest") { t = s.doneAt != null ? L("all files written, no manifest", "文件都写完了，没有清单") : s.torn ? L(`no manifest, ${lostK || "a shard"} missing`, `没有清单，缺 ${lostK || "一片"}`) : L("writing, no manifest", "正在写，没有清单"); col = s.torn ? C.redSoft : C.fill; }
        else if (s.torn) { t = L("never published", "没有发布"); col = C.fill; }
        else { t = s.rule === "early" ? L("writing, publishes when writes return", "正在写，写调用返回就发布") : flowing ? L("writing, then reading back", "正在写，写完读回校验") : L("reading back to check", "读回校验中"); col = C.fill; }
        const mx = lw + NODES * cw + 6, mwid = w - mx;
        g.fillStyle = col; K.round(g, mx, y, mwid, ch, 6); g.fill();
        g.fillStyle = C.ink; g.font = `600 ${small ? 10 : 12}px Inter,system-ui,sans-serif`;
        const ls = K.lines(g, t, mwid - 10); ls.forEach((a, j) => g.fillText(a, mx + 6, y + ch / 2 + 4 + (j - (ls.length - 1) / 2) * 13));
      });
    }
  },
  how: [
    [L("Training runs", "训练往前跑"), L(`The job runs one step every ${STEP} seconds on 8 nodes. Each node holds its own eighth of the weights and the optimizer state, and no node has a copy of another’s, so a lost shard can’t be rebuilt from the rest.`, `任务在 8 个节点上训练，每 ${STEP} 秒一步。每个节点各管八分之一的权重和优化器状态，互相没有副本，所以丢了一片，别的分片补不回来。`)],
    [L("A save starts", "开始保存"), L("When a save comes due, training pauses for about half a second while every GPU copies its state to host memory. Then each node’s writer sends its shard to the shared storage in the background while training goes on.", "到了保存的时候，训练停半秒左右，每张 GPU 把状态复制到主机内存。之后每个节点的写入进程在后台把自己那一片写到共享存储，训练照常往下跑。")],
    [L("The save counts, or it doesn’t", "这次保存算不算数"), L("With no manifest, a restart takes whatever shard files are newest. With a manifest, a coordinator publishes one list for the step, either as soon as every writer’s write calls return or only after every shard is on storage and has been read back and checked. Once a newer checkpoint counts, the oldest one is deleted.", "没有清单时，重启拿每一片最新的文件。有清单时，由一个协调进程为这一步发布一份清单：要么每个写入进程的写调用一返回就发布，要么等每一片都落到存储上、读回校验后再发布。新的一份一算数，最旧的那份就被删掉。")],
    [L("A node fails", "节点出故障"), L("Failures come at random. The failed node’s writer dies at once, and whatever it hadn’t sent to storage is gone. The other writers keep going until the job notices, about 2 minutes later, when the collective calls on the other nodes time out. A spare node joins a minute after that.", "故障随机发生。出故障的节点上，写入进程当场就没了，还没送到存储的数据也就没了。其余写入进程接着写，直到任务发现故障，这要等别的节点的集合通信超时，约 2 分钟。再过 1 分钟，备用节点顶上。")],
    [L("The restart picks a checkpoint", "重启挑一份检查点"), L("The restart reads its checkpoint back, checking every file against the manifest when there is one, and falls back to an older manifest if a file is missing. If the files came from two different steps, nothing flags it at first. Here the mix shows up 3 to 8 minutes later as a jump in the loss, and the job is rolled back by hand to the last complete checkpoint saved before the mix.", "重启把检查点读回来。有清单时，每个文件都对照清单核验，缺了文件就退回更早的清单。要是读回的文件来自两个不同的步，一开始什么都不会报警。这里混合状态会在 3 到 8 分钟后表现为 loss 突然跳高，然后有人手动把任务回滚到混合之前存下的最后一份完整检查点。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the step the job is on, and the dashed line is where a run with no failures would be. Each failure drops blue back to the step it restarts from, and the flat part after it is the restart. The green line is the newest step a restart could load right now, and the red line on the right axis counts steps trained on a mixed state. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是任务所在的步，虚线是从不出故障时应到的步。每次故障，蓝线都掉回重启读回的那一步，后面那段平的就是重启花掉的时间。绿线是此刻重启能读回的最新一步，右轴的红线累计在混合状态上训练的步数。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The checkpoint is for a 70B-parameter model trained with mixed-precision Adam, which keeps BF16 weights, an FP32 master copy and two FP32 moments. By the ZeRO paper’s count that’s 16 bytes per parameter, and 14 without the gradients, which aren’t saved. That makes about 980 GB in 8 shards, one per node of 8 GPUs. Each GPU copies its state to host memory at 32 GB/s, about half of what PCIe 5.0 x16 carries. A node writes and reads at up to 6 GB/s, all 8 share the storage speed you set, and the storage reads twice as fast as it writes. Each write’s speed varies by up to a fifth, and one write in ten runs at half speed. Write calls return once a shard is in the node’s file cache, at 10 GB/s, and a crash loses whatever hadn’t reached storage. A checked save flushes its shard and reads all of it back. A failed job is noticed after 2 minutes, relaunched with a spare node 1 minute later, and then reads the whole checkpoint back. Failures come far more often than on a real 64-GPU job so that you can see several in a few minutes, and the loss jump that gives away a mixed restart is an assumption too. A real run might not show it for hours. Real systems mark a commit in different ways, such as a metadata file written last or a directory renamed once every rank is done, and most keep older copies somewhere else, so starting over rarely means step 0.",
    "这是一个近似模型，在浏览器里实时运行。检查点对应一个用混合精度 Adam 训练的 70B 参数模型：BF16 权重、FP32 主副本和两个 FP32 动量，按 ZeRO 论文的算法每个参数 16 字节，梯度不用存，剩 14 字节，合计约 980 GB，分成 8 片，每个 8 卡节点一片。每张 GPU 以 32 GB/s 把状态复制到主机内存，约为 PCIe 5.0 x16 带宽的一半。每个节点最多以 6 GB/s 读写，8 个节点分用你设的存储带宽，读的速度是写的两倍。每次写入的速度上下浮动五分之一以内，十次里有一次只有一半速度。写调用在分片进入节点文件缓存时就返回，速度 10 GB/s，节点宕机会丢掉还没落盘的部分。校验模式下，每片先刷盘，再整片读回核对。任务出故障后 2 分钟才被发现，再过 1 分钟由备用节点重新拉起，然后读回整份检查点。这里的故障比真实的 64 卡任务频繁得多，好让你几分钟内看到好几次。混合状态会让 loss 跳高，这也是假设，真实训练里可能几个小时都看不出来。真实系统标记提交的方式各不相同，比如最后才写的元数据文件，或者所有 rank 都写完后再重命名目录。多数系统还会在别处留着更老的副本，所以很少真要从第 0 步重来。")
};

/* resume-reduction-order: after a restart, the same checkpoint can give a different first update because the gradients are summed in another order */
const PARAMS = 70e9, SIZE = PARAMS * 14, NODES = 8, STEP = 5, NOTICE = 120, RELAUNCH = 60, RELOAD = 49, PUB = 148, EVERY = 60;   // a save every 60 steps (5 min)
const COMPUTE = 4.4, COMM = 0.6, PINNED = 0.25;              // seconds of a step: compute, the all-reduce it can't hide, and the extra a rank-order ring costs
const GROW = 0.05;                                             // bits of difference a step adds once two runs differ at all
const FIRST = { bug: 12, bf16: 4, fp32: -12 };                 // how many low bits of an FP32 weight differ right after the first update
const stepOf = p => COMPUTE + (COMM + (p.order === "fixed" ? PINNED : 0)) * (p.sum === "fp32" ? 2 : 1);
const MOVE = { spare: 0.3, free: 0.9 };                        // chance the library picks a different tree after the restart
const canon = perm => [0, 4].map(h => [0, 2].map(k => [perm[h + k], perm[h + k + 1]].sort().join("+")).sort().join(",")).sort().join(" | ");
const bitsOf = (d, step) => !d || d.kind === "same" ? 0 : clamp(FIRST[d.kind === "bug" ? "bug" : d.sum] + GROW * (step - d.step), 1, 24);
const ORDER = { library: L("Whatever tree the library picks", "通信库选什么树就用什么"), fixed: L("A fixed order by rank", "按 rank 固定的顺序") };

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const shuffle = () => { const a = [0, 1, 2, 3, 4, 5, 6, 7]; for (let i = 7; i > 0; i--) { const k = Math.floor(R() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
  const S = { t: 0, goal: 0, p: Object.assign({}, p0), run: { order: p0.order, sum: p0.sum }, topo: shuffle(), nodes: [1, 2, 3, 4, 5, 6, 7, 8], nextNode: 9, fresh: [],
    step: 0, mode: "run", stepEnd: stepOf(p0), live: null, good: { step: 0, state: true, init: true }, nextSave: EVERY, nextFail: expo(R, 1 / (p0.mtbf * 60)),
    down: null, planned: false, last: null, before: null, drift: null, done: [], ev: [], log: [], nFail: 0, c0: null };
  const tree = () => S.run.order === "fixed" ? [0, 1, 2, 3, 4, 5, 6, 7] : S.topo;
  S.before = tree().slice();
  const mark0 = () => { S.c0 = { t: S.t, k: S.log.length, fail: S.nFail, peak: 0 }; };
  const was = () => ({ tree: tree().slice(), sum: S.run.sum });   // what the replay runs on: the machines and the sum before the restart
  mark0();
  function save() {
    const s = { step: S.step, state: S.p.state, at: S.t + PUB, planned: S.planned };
    S.live = s; S.nextSave = S.step + EVERY;
    if (S.planned) S.mode = "block"; else S.stepEnd = S.t + S.run.st;
  }
  function publish(s) {
    S.good = s; S.live = null;
    if (S.mode === "block") { S.planned = false; S.mode = "down"; S.down = { phase: "relaunch", until: S.t + RELAUNCH, at: S.t, stepAt: S.step, planned: true, old: was() }; }
  }
  function fail() {
    S.nFail++; S.ev.push({ type: "fail", t: S.t }); S.live = null;
    const k = Math.floor(R() * NODES);
    if (S.mode === "down") { S.down = { phase: "notice", until: S.t + NOTICE, at: S.down.at, stepAt: S.down.stepAt, k, old: S.down.old, moved: S.down.moved }; return; }
    S.down = { phase: "notice", until: S.t + NOTICE, at: S.t, stepAt: S.step, k, old: was() };
    S.planned = false; S.mode = "down";
  }
  function land(d) {   // a failed node is replaced, and where the job lands decides whether the library sees the same machines
    if (d.planned) return;
    if (!d.moved) S.fresh = [];
    d.moved = true;
    const add = r => { S.nodes[r] = S.nextNode++; if (!S.fresh.includes(r)) S.fresh.push(r); };
    if (S.p.land === "free") { for (let r = 0; r < NODES; r++) if (r === d.k || R() < 0.4) add(r); } else add(d.k);
    if (R() < MOVE[S.p.land]) S.topo = shuffle();
  }
  function resume() {
    const d = S.down, g = S.good, old = d.old || was();
    if (d.planned) S.fresh = [];
    S.run = { order: S.p.order, sum: S.p.sum, st: stepOf(S.p) };
    const now = tree().slice(), order = canon(now) !== canon(old.tree), prec = S.run.sum !== old.sum;
    const kind = !g.state ? "bug" : order || prec ? "order" : "same";
    S.before = old.tree; S.after = now;
    const r = { t: S.t, at: d.at, planned: !!d.planned, step: g.step, kind, order, prec, sum: S.run.sum, checked: S.p.check, fresh: S.fresh.length, lost: d.stepAt - g.step };
    S.log.push(r); if (S.log.length > 400) { S.log.shift(); S.c0.k--; }
    S.last = r; S.drift = kind === "same" ? null : r;
    if (kind !== "same" && !d.planned) S.ev.push({ type: "differs", t: S.t });
    S.step = g.step; S.mode = "run"; S.stepEnd = S.t + S.run.st; S.nextSave = g.step + EVERY; S.down = null;
  }
  S.run.st = stepOf(p0);
  function due() {
    for (let n = 0; n < 64; n++) {
      if (S.t >= S.nextFail) { fail(); S.nextFail = S.t + expo(R, 1 / (S.p.mtbf * 60)); continue; }
      if (S.live && S.t >= S.live.at) { publish(S.live); continue; }
      if (S.mode === "run" && S.t >= S.stepEnd) {
        S.step++; S.done.push(S.t); if (S.done.length > 30) S.done.shift();
        if (!S.live && (S.planned || S.step >= S.nextSave)) save(); else S.stepEnd += S.run.st;
        continue;
      }
      if (S.mode === "down" && S.t >= S.down.until) {
        const d = S.down;
        if (d.phase === "notice") { d.phase = "relaunch"; d.until = S.t + RELAUNCH; }
        else if (d.phase === "relaunch") { land(d); d.phase = "load"; d.until = S.t + RELOAD; }
        else resume();
        continue;
      }
      return;
    }
  }
  function next() {
    let n = S.nextFail;
    if (S.live) n = Math.min(n, S.live.at);
    if (S.mode === "run") n = Math.min(n, S.stepEnd);
    if (S.mode === "down") n = Math.min(n, S.down.until);
    return n;
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec;
      for (let k = 0; k < 4000 && S.t < S.goal; k++) { S.t = Math.min(S.goal, Math.max(S.t, next())); due(); }
      if (S.ev.length > 600) S.ev.splice(0, S.ev.length - 400);
      const b = bitsOf(S.drift, S.step); if (b > S.c0.peak) S.c0.peak = b;
    },
    set(p, id) {
      S.p = Object.assign({}, p);
      if (id === "mtbf") S.nextFail = S.t + expo(R, 1 / (p.mtbf * 60));
      if (id === "order" || id === "sum") S.planned = S.mode !== "down" && (p.order !== S.run.order || p.sum !== S.run.sum);
      mark0();
    },
    view() {
      const since = S.log.slice(S.c0.k).filter(r => !r.planned), n = k => since.filter(r => r.kind === k).length;
      const bits = bitsOf(S.drift, S.step);
      return { S, bits, peak: Math.max(S.c0.peak, bits), restarts: since.length, same: n("same"), order: n("order"), bug: n("bug"), unknown: since.filter(r => r.kind !== "same" && !r.checked).length,
        first: since.filter(r => r.kind === "order").map(r => clamp(FIRST[r.sum], 1, 24)), rate: S.mode === "down" || S.mode === "block" ? 0 : S.done.filter(t => t > S.t - 60).length, nf: S.nFail - S.c0.fail };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Why can the same checkpoint give a different first update? Here a 70B model trains on 8 nodes, a failed node is replaced and the job restarts from its newest checkpoint, and each time the same checkpoint is also replayed on the machines it ran on before, so the two runs can be compared. You decide how the gradients are summed, where a restart lands, what the checkpoint holds and whether the first update gets checked, and every change you make is marked on the curve at the bottom.",
    "同一份检查点，为什么会算出不同的第一次更新？这里一个 70B 模型在 8 个节点上训练，坏了的节点被换掉，任务从最新的检查点重启。每次重启，同一份检查点也会在原来那批机器上重放一遍，好比较两次运行。梯度怎么求和、重启落在哪些机器上、检查点存了什么、要不要检查第一次更新，都由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how the gradients are summed or where a restart lands, and watch the trees in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改梯度怎么求和、重启落在哪里，看特写里的两棵树。"),
  flowTitle: L("THE WHOLE JOB · RESTARTS COMPARED WITH A REPLAY", "整个任务 · 每次重启都和重放对照"),
  enter: "commit",
  speed: 30, speeds: [10, 30, 90],
  settle: 30,
  controls: [
    { id: "order", type: "select", label: L("How the gradients are summed", "梯度怎么求和"), short: L("the reduction order", "求和顺序"), value: "library",
      options: [["library", ORDER.library], ["fixed", ORDER.fixed]],
      hint: p => (p.order === "fixed" ? L(`The 8 pieces are always added in the same pairs, whatever machines hold them, which costs ${PINNED * (p.sum === "fp32" ? 2 : 1)} s a step because the ring can’t follow the switches.`, `8 份梯度不管在哪些机器上，总是按同样的配对相加。环没法顺着交换机走，每步多花 ${PINNED * (p.sum === "fp32" ? 2 : 1)} 秒。`)
        : L("The communication library builds its reduction tree from the machines it finds, so new machines can mean new pairs.", "通信库按它看到的机器搭建求和树，所以换了机器，配对就可能变。")) + L(" Changing it restarts the job on the same machines.", " 改这一项，任务会在同一批机器上重启一次。") },
    { id: "sum", type: "seg", label: L("Precision of the sum", "求和的精度"), short: L("the precision of the sum", "求和精度"), value: "bf16", options: [["bf16", "BF16"], ["fp32", "FP32"]],
      hint: p => L(`Every addition rounds to this precision. FP32 sends twice the bytes, so a step takes ${stepOf(Object.assign({}, p, { sum: "fp32" })).toFixed(2)} s instead of ${stepOf(Object.assign({}, p, { sum: "bf16" })).toFixed(2)} s. Changing it restarts the job.`, `每次加法都舍入到这个精度。FP32 要传两倍的字节，每步从 ${stepOf(Object.assign({}, p, { sum: "bf16" })).toFixed(2)} 秒变成 ${stepOf(Object.assign({}, p, { sum: "fp32" })).toFixed(2)} 秒。改这一项，任务会重启。`) },
    { id: "land", type: "seg", label: L("Where a restart lands", "重启落在哪里"), short: L("where a restart lands", "重启的位置"), value: "free", options: [["spare", L("A spare in its place", "备用节点顶上")], ["free", L("Wherever nodes are free", "哪里有空闲就去哪")]],
      hint: () => L(`A spare in the failed node’s place leaves the tree alone ${Math.round(100 * (1 - MOVE.spare))}% of the time. Nodes from anywhere in the cluster change it ${Math.round(100 * MOVE.free)}% of the time. It applies from the next restart.`, `备用节点顶在坏节点的位置上，${Math.round(100 * (1 - MOVE.spare))}% 的时候树不变。从集群里随便哪里拿节点，${Math.round(100 * MOVE.free)}% 的时候树会变。从下一次重启起生效。`) },
    { id: "state", type: "check", label: L("The checkpoint saves the data position and random state", "检查点存了数据位置和随机状态"), short: L("what the checkpoint holds", "检查点的内容"), value: true,
      hint: p => p.state ? L("So the first batch after a restart is the one the replay reads. It applies from the next save.", "所以重启后的第一个 batch 就是重放读的那个。从下一次保存起生效。") : L("Without them a restart reads a different batch and draws different dropout masks. It applies from the next save.", "没有它们，重启后读的是另一个 batch，dropout 掩码也不同。从下一次保存起生效。") },
    { id: "check", type: "check", label: L("Check the first update after a restart", "重启后检查第一次更新"), short: L("the first-update check", "第一次更新的检查"), value: true,
      hint: p => p.check ? L("Compare each node’s local gradient and then the summed one with the replay, so a difference points at its cause.", "先比每个节点的局部梯度，再比求和后的梯度，差异出在哪一层，原因就在哪一层。") : L("Only the loss is compared, so a difference shows up late and doesn’t say where it came from.", "只比 loss，差异出现得晚，也说不出来自哪里。") },
    { id: "mtbf", type: "range", label: L("A failure every", "故障间隔"), short: L("the failure rate", "故障间隔"), value: 20, steps: [10, 15, 20, 30, 45, 60, 120], fmt: v => L("about " + v + " min", "平均 " + v + " 分钟一次"), heavy: 10,
      hint: () => L("On average, far more often than a real job this size, so that you see several restarts within minutes.", "这是平均值，比真实这么大的任务频繁得多，好让你几分钟内就看到好几次重启。") }],
  questions: [
    { k: L("NEW MACHINES", "新机器"), q: L("Why can the same checkpoint give a different first update on other machines?", "同一份检查点，换了机器，第一次更新为什么就不一样了？"),
      set: { order: "library", sum: "bf16", land: "free", state: true, check: true, mtbf: 20 }, speed: 90,
      try: L("Watch the close-up after each restart, where every local gradient matches but the tree pairs them differently. Then fix the order by rank and watch restarts match bit for bit.", "每次重启后看特写：每个局部梯度都对得上，可树把它们配成了不同的对。然后按 rank 固定顺序，看重启怎么做到逐位一致。"),
      ans: p => L(`A restart on new machines loads the same weights, optimizer state and batch, and every node computes the same local gradient. But the library builds its tree from the machines it finds, so it may add the same 8 pieces in other pairs, and in BF16 each addition rounds away a different bit. The first update then differs in about ${FIRST.bf16} low bits of an FP32 weight, and training grows that by a bit every 20 steps until the runs share nothing beyond the leading bits. With a fixed order by rank every restart matches bit for bit, and a step takes ${stepOf(Object.assign({}, p, { order: "fixed" })).toFixed(2)} s instead of ${stepOf(p).toFixed(2)} s.`,
        `换到新机器上重启，读回的权重、优化器状态和 batch 都一样，每个节点算出的局部梯度也一样。可通信库按它看到的机器搭树，同样的 8 份梯度可能换了配对相加，BF16 下每次加法舍掉的位就不一样。于是第一次更新后，FP32 权重的低位约有 ${FIRST.bf16} 位不同，训练每 20 步再把差异放大 ${GROW * 20} 位，直到两次运行只剩最高几位相同。按 rank 固定顺序，每次重启都逐位一致，代价是每步从 ${stepOf(p).toFixed(2)} 秒变成 ${stepOf(Object.assign({}, p, { order: "fixed" })).toFixed(2)} 秒。`),
      checks: [{ run: 10800, expect: v => v.restarts >= 3 && v.order >= 2 && v.bug === 0 && v.peak >= 12, says: "restarts on new machines give a different sum from the same local gradients, and the gap grows",
        then: { set: { order: "fixed" }, run: 10800, expect: v => v.same >= 2 && v.same >= v.restarts - 1 && v.S.last.kind === "same" && v.bits === 0 && v.S.run.st > 5.2, says: "with a fixed order, restarts match the replay bit for bit, at a slower step" } }] },
    { k: L("A REAL BUG", "真正的 bug"), q: L("Can you tell a different sum from a broken restore by watching the loss?", "只看 loss，分得清是求和顺序变了，还是恢复出了错吗？"),
      set: { order: "library", sum: "bf16", land: "free", state: false, check: false, mtbf: 20 }, speed: 90,
      try: L("Only the loss is compared at first, so every restart just drifts away. Turn on the first-update check to see what each difference comes from, then save the data position and random state.", "一开始只比 loss，每次重启都只是慢慢跑偏。打开第一次更新的检查，看每次差异来自哪里，再让检查点存上数据位置和随机状态。"),
      ans: p => L(`Here the checkpoint leaves out the data position and the random state, so a restart reads a different batch, and its first update differs in about ${FIRST.bug} low bits. A new reduction tree alone starts at about ${FIRST.bf16}. Both grow by a bit every 20 steps, so after ${Math.round((FIRST.bug - FIRST.bf16) / GROW)} steps the two look the same in the loss. Checking the first update tells them apart, because a missing state already shows in the local gradients, before anything is summed.`,
        `这里检查点没存数据位置和随机状态，所以重启后读的是另一个 batch，第一次更新就有约 ${FIRST.bug} 个低位不同。只是求和树换了，起点约 ${FIRST.bf16} 位。两者都每 20 步放大 ${GROW * 20} 位，所以 ${Math.round((FIRST.bug - FIRST.bf16) / GROW)} 步之后，光看 loss 就分不出来了。检查第一次更新就能区分，因为状态缺失在局部梯度上就已经露馅，根本等不到求和。`),
      checks: [{ run: 10800, expect: v => v.restarts >= 2 && v.unknown >= 2 && v.bug >= 2, says: "with only the loss compared, every restart drifts and none says why",
        then: { set: { check: true }, run: 10800, expect: v => v.bug >= 2 && v.S.last.checked, says: "the first-update check finds local gradients that already differ",
          then: { set: { state: true }, run: 10800, expect: v => v.S.last.kind !== "bug" && v.order + v.same >= 2, says: "once the checkpoint holds the data position and random state, only the sum differs" } } }] },
    { k: L("A WIDER SUM", "更宽的求和"), q: L("Does summing in FP32 make restarts reproducible?", "用 FP32 求和，重启就能复现了吗？"),
      set: { order: "library", sum: "bf16", land: "free", state: true, check: true, mtbf: 20 }, speed: 90,
      try: L("Watch where each orange ramp starts after a restart in BF16, then switch the sum to FP32. The ramps start lower and climb later, but the first-update check still finds a different sum.", "看 BF16 下每次重启后橙色斜坡从哪里开始，然后把求和改成 FP32。斜坡起点更低、爬得更晚，可第一次更新的检查照样发现求和不同。"),
      ans: p => L(`In BF16 a different tree changes the first update in about ${FIRST.bf16} low bits of an FP32 weight. In FP32 each addition keeps ${24 - 8} more bits, so the sum differs only in its last bit and most weights round to the same value, but not all. That gap still grows by a bit every 20 steps, so FP32 delays the drift by about ${Math.round((FIRST.bf16 - FIRST.fp32) / GROW)} steps instead of removing it, and each step takes ${stepOf(Object.assign({}, p, { sum: "fp32" })).toFixed(2)} s. Only a fixed order makes the sum the same.`,
        `BF16 下换一棵树，第一次更新会让 FP32 权重的低位约 ${FIRST.bf16} 位不同。FP32 每次加法多保留 ${24 - 8} 位，求和只差最后一位，多数权重舍入后一样，但不是全部。这点差异照样每 20 步放大 ${GROW * 20} 位，所以 FP32 只把跑偏推迟约 ${Math.round((FIRST.bf16 - FIRST.fp32) / GROW)} 步，并没有消除它，而每步要 ${stepOf(Object.assign({}, p, { sum: "fp32" })).toFixed(2)} 秒。只有固定顺序，求和才会一样。`),
      checks: [{ run: 10800, expect: v => v.order >= 2 && Math.min(...v.first) >= FIRST.bf16, says: "in BF16 a new tree changes about 4 low bits of the weights at the first update",
        then: { set: { sum: "fp32" }, run: 10800, expect: v => v.order >= 2 && Math.max(...v.first) <= 1 && v.S.run.st > 5.5, says: "in FP32 the first update still differs, in the last bit only, and each step is slower" } }] }],

  probe: (v, p) => ({ restarts: v.restarts, same: v.same, order: v.order, bug: v.bug, unknown: v.unknown, bits: +v.bits.toFixed(1), peak: +v.peak.toFixed(1), first: v.first.join(","), st: +v.S.run.st.toFixed(2), last: v.S.last && v.S.last.kind }),
  flow(v, p) {
    const S = v.S, d = S.down, T = S.t, r = S.last;
    const gone = d ? (d.phase === "notice" ? d.until - T + RELAUNCH : d.phase === "relaunch" ? d.until - T : 0) : 0;
    const diag = !r ? L("no restart\nyet", "还没\n重启过") : r.kind === "same" ? L("first update\nbit for bit", "第一次更新\n逐位一致") : !r.checked ? L(`${Math.round(v.bits)} bits off\nwhy unknown`, `差 ${Math.round(v.bits)} 位\n原因不明`)
      : r.kind === "bug" ? L("local grads\ndiffer", "局部梯度\n就不同") : L("same pieces\nother sum", "梯度相同\n和不同");
    return {
      run: { text: S.mode === "down" ? L(`stopped\nat step ${d.stepAt}`, `停在\n第 ${d.stepAt} 步`) : S.mode === "block" ? L("saving to\nrestart", "保存后\n重启") : L(`step ${S.step}\n${S.run.st.toFixed(2)} s each`, `第 ${S.step} 步\n每步 ${S.run.st.toFixed(2)} 秒`) },
      copy: { text: S.mode === "down" ? L("no saves\nwhile stopped", "停着时\n不保存") : L(`next save\nat step ${S.nextSave}`, `下次保存\n第 ${S.nextSave} 步`) },
      commit: { text: S.good.init ? L("nothing\nsaved yet", "还没\n存过") : S.good.state ? L(`step ${S.good.step}\nfull state`, `第 ${S.good.step} 步\n状态完整`) : L(`step ${S.good.step}\nno data pos`, `第 ${S.good.step} 步\n缺数据位置`) },
      fail: d && !d.planned && d.phase !== "load" ? { gauge: 1 - gone / (d.phase === "notice" ? NOTICE + RELAUNCH : RELAUNCH), gaugeLabel: L(`back in ${fmtClock(Math.max(0, gone))}`, `${fmtClock(Math.max(0, gone))} 后重启`) }
        : { text: L(`${S.nFail} so far\n1 per ${p.mtbf} min`, `已坏 ${S.nFail} 次\n约 ${p.mtbf} 分钟一次`) },
      restore: d && d.phase === "load" ? { dots: S.nodes.map((n, k) => [`r${n}.${S.nFail}`, S.fresh.includes(k) && !d.planned ? 4 : 0, "commit"]) }
        : { text: r ? L(`${r.fresh} new node${r.fresh === 1 ? "" : "s"}\n${r.order ? "new tree" : "same tree"}`, `换了 ${r.fresh} 个节点\n${r.order ? "树变了" : "树没变"}`) : L("nothing\nloaded yet", "还没\n恢复过") },
      resume: { text: diag }
    };
  },
  verdict(v, p) {
    const S = v.S, r = S.last;
    if (S.planned || (S.down && S.down.planned)) return { head: L("Restarting with the new settings", "按新设置重启"), text: L("The job saves, stops and starts again on the same machines with the new way of summing.", "任务先保存，停下来，再在同一批机器上按新的求和方式启动。"), cls: "warn", hot: "resume" };
    if (!r) return { head: L("No restart yet", "还没重启过"), text: L("Until a node fails, there’s nothing to compare with the replay.", "节点出故障之前，没有什么可以拿来和重放比。"), cls: "good" };
    if (r.kind === "same") return { head: L("Restarts match bit for bit", "重启逐位一致"), text: L("The last restart summed the same local gradients in the same pairs, so its first update and everything after match the replay.", "上次重启用同样的配对把同样的局部梯度加起来，所以第一次更新和之后的一切都和重放一致。"), cls: "good" };
    if (!r.checked) return v.bits >= 16 ? { head: L("The loss differs, cause unknown", "loss 不同，原因不明"), text: L("Only the loss is compared, and by now a different sum and a broken restore look the same.", "只比 loss，到这一步，求和不同和恢复出错看起来已经一模一样。"), cls: "warn", hot: "resume" }
      : { head: L("The loss still matches", "loss 还对得上"), text: L("The weights already differ in their low bits, but only the loss is compared, so nothing shows yet.", "权重的低位已经不同，可只比 loss，所以暂时什么也看不出来。"), cls: "warn", hot: "resume" };
    if (r.kind === "bug") return { head: L("The restart changed the inputs", "重启改变了输入"), text: L("The local gradients already differ from the replay, so the data position or the random state wasn’t restored.", "局部梯度就已经和重放不同，所以是数据位置或随机状态没有恢复。"), cls: "bad", hot: "restore" };
    return { head: L("Same gradients, different sum", "梯度相同，求和不同"), text: r.order ? L("Every local gradient matched, but the new machines added them in other pairs, so the first update differs by rounding.", "每个局部梯度都对得上，可新机器换了配对相加，所以第一次更新因舍入而不同。") : L("Every local gradient matched, but the sum was rounded to another precision, so the first update differs.", "每个局部梯度都对得上，可求和舍入到了另一种精度，所以第一次更新不同。"), cls: "warn", hot: "resume" };
  },
  metrics(v, p) {
    const r = v.S.last;
    return [
      [L("Restarts bit for bit", "逐位一致的重启"), `${v.same} / ${v.restarts}`, v.S.c0.t > 0 ? L("since your change", "自你改动起") : L("compared with the replay", "和重放相比")],
      [L("Last restart’s first update", "上次重启的第一次更新"), !r ? "—" : r.kind === "same" ? L("matches", "一致") : !r.checked ? L("not checked", "没检查") : r.kind === "bug" ? L("inputs differ", "输入不同") : L("sum differs", "求和不同"),
        !r ? L("no restart yet", "还没重启过") : r.kind === "bug" && r.checked ? L("local gradients already differ", "局部梯度就不同") : r.kind === "order" && r.checked ? L("8 of 8 local gradients match", "8 份局部梯度全都一致") : L(`${r.fresh} new nodes, ${r.order ? "a new tree" : "the same tree"}`, `换了 ${r.fresh} 个节点，${r.order ? "树变了" : "树没变"}`)],
      [L("Drift from the replay", "和重放的偏差"), `${Math.round(v.bits)} ${L("bits", "位")}`, L("of the 24 in an FP32 weight", "FP32 权重共 24 位")],
      [L("Step time", "每步用时"), `${v.S.run.st.toFixed(2)} s`, L(`${(v.S.run.st - COMPUTE).toFixed(2)} s of it waits for the sum`, `其中 ${(v.S.run.st - COMPUTE).toFixed(2)} 秒在等求和`)]];
  },
  formula(p, v) {
    return L(`step = ${COMPUTE} s compute + ${COMM} s of all-reduce it can’t hide${p.order === "fixed" ? ` + ${PINNED} s for the fixed ring` : ""}${p.sum === "fp32" ? ", doubled for FP32" : ""} = ${stepOf(p).toFixed(2)} s\n${p.sum.toUpperCase()} keeps ${p.sum === "fp32" ? 24 : 8} significant bits, so M + 1 rounds back to M once M ≥ 2^${p.sum === "fp32" ? 24 : 8}, and the order decides which small pieces survive\nfirst update after a new tree: about ${FIRST[p.sum] > 0 ? FIRST[p.sum] : 1} low bit${FIRST[p.sum] > 1 ? "s" : ""} of an FP32 weight differ (a missing data position: about ${FIRST.bug})\nafter that, training adds about ${GROW} bits a step, so 24 bits differ after about ${Math.round((24 - Math.max(1, FIRST[p.sum])) / GROW + (FIRST[p.sum] < 1 ? (1 - FIRST[p.sum]) / GROW : 0))} steps`,
      `每步 = 计算 ${COMPUTE} 秒 + 藏不住的 all-reduce ${COMM} 秒${p.order === "fixed" ? ` + 固定环多出的 ${PINNED} 秒` : ""}${p.sum === "fp32" ? "，FP32 翻倍" : ""} = ${stepOf(p).toFixed(2)} 秒\n${p.sum.toUpperCase()} 有 ${p.sum === "fp32" ? 24 : 8} 位有效数字，M ≥ 2^${p.sum === "fp32" ? 24 : 8} 时 M + 1 会舍回 M，加法顺序决定哪些小量留得下来\n换树后的第一次更新：FP32 权重约有 ${FIRST[p.sum] > 0 ? FIRST[p.sum] : 1} 个低位不同（缺数据位置时约 ${FIRST.bug} 位）\n之后训练每步约放大 ${GROW} 位，约 ${Math.round((24 - Math.max(1, FIRST[p.sum])) / GROW + (FIRST[p.sum] < 1 ? (1 - FIRST[p.sum]) / GROW : 0))} 步后 24 位全都不同`);
  },
  chart: {
    title: L("HOW FAR THE RUN IS FROM ITS REPLAY · BITS THAT DIFFER", "离重放有多远 · 不同的位数"), every: 10, span: 3600, min: 24,
    series: [
      { key: "bits", label: L("low bits of the weights that differ from the replay", "权重中和重放不同的低位数"), color: "orange" },
      { key: "rate", label: L("steps in the last minute", "最近一分钟的步数"), color: "blue", axis: "right" }],
    sample: v => ({ bits: v.bits, rate: v.rate }),
    ticks: v => v.S.ev.slice(-300).map(e => [e.t, e.type === "fail" ? "red" : "amber"]),
    tickLabel: L("a failure (amber: a restart that differs)", "一次故障（琥珀色：重启后结果不同）")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE RESTART · HOW THE 8 GRADIENT PIECES ARE SUMMED", "放大看重启 · 8 份梯度怎么加起来"),
    note: (p, v) => v.S.last ? L(`${v.S.last.fresh} new node${v.S.last.fresh === 1 ? "" : "s"} at the last restart`, `上次重启换了 ${v.S.last.fresh} 个节点`) : L("no restart yet", "还没重启过"),
    legend: [["blue", L("a pair the replay also adds", "重放里也这样配对")], ["orange", L("a pair the replay doesn’t add", "重放里没有这样配对")], ["amber", L("a new node", "新节点")], ["green", L("matches the replay", "和重放一致")], ["red", L("differs from the replay", "和重放不同")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, r = S.last, small = w < 600, half = (w - 10) / 2, top = 16, th = 110;
      const before = S.before || [0, 1, 2, 3, 4, 5, 6, 7], after = r ? S.after : before;
      const pairsOf = t => [[t[0], t[1]], [t[2], t[3]], [t[4], t[5]], [t[6], t[7]]].map(a => a.slice().sort().join("+"));
      const halvesOf = t => [t.slice(0, 4), t.slice(4)].map(a => a.slice().sort().join("+"));
      const drawTree = (t, x0, title, ref) => {
        const lw = half / 8, ly = top + th - 18, rp = ref ? pairsOf(ref) : null, rh = ref ? halvesOf(ref) : null;
        g.fillStyle = C.ink3; g.font = `600 ${small ? 10 : 11}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, title, half - 4), x0 + half / 2, top - 4);
        const lx = k => x0 + lw * k + lw / 2, px = k => (lx(2 * k) + lx(2 * k + 1)) / 2, hx = k => (px(2 * k) + px(2 * k + 1)) / 2, rx = (hx(0) + hx(1)) / 2;
        const P = pairsOf(t), H = halvesOf(t);
        g.lineWidth = 2;
        for (let k = 0; k < 4; k++) { g.strokeStyle = rp && !rp.includes(P[k]) ? C.orange : C.blue; g.beginPath(); g.moveTo(lx(2 * k), ly); g.lineTo(px(k), ly - 26); g.lineTo(lx(2 * k + 1), ly); g.stroke(); }
        for (let k = 0; k < 2; k++) { g.strokeStyle = rh && (!rh.includes(H[k]) || !rp.includes(P[2 * k]) || !rp.includes(P[2 * k + 1])) ? C.orange : C.blue; g.beginPath(); g.moveTo(px(2 * k), ly - 26); g.lineTo(hx(k), ly - 52); g.lineTo(px(2 * k + 1), ly - 26); g.stroke(); }
        g.strokeStyle = rh && (rh.join() !== H.slice().sort().join() || P.some(x => !rp.includes(x))) ? C.orange : C.blue; g.beginPath(); g.moveTo(hx(0), ly - 52); g.lineTo(rx, ly - 76); g.lineTo(hx(1), ly - 52); g.stroke();
        g.fillStyle = C.ink; g.font = `700 ${small ? 10 : 12}px ui-monospace,Menlo,monospace`; g.fillText("Σ", rx, ly - 80);
        t.forEach((rank, k) => {
          const fresh = ref && r && S.fresh.includes(rank), bw = Math.min(lw - 2, 26);
          g.fillStyle = fresh ? C.amber : C.fill; K.round(g, lx(k) - bw / 2, ly, bw, 16, 4); g.fill();
          g.fillStyle = C.ink; g.font = `600 ${small ? 9 : 11}px ui-monospace,Menlo,monospace`; g.fillText(`g${rank + 1}`, lx(k), ly + 12);
        });
      };
      drawTree(before, 0, L("the replay, on the machines before", "重放：原来那批机器"), null);
      drawTree(after, half + 10, r ? L("after the restart", "重启之后") : L("before any restart", "还没重启"), before);
      const rows = !r ? [[L("No restart yet, so both trees are the same machines.", "还没重启，两棵树是同一批机器。"), C.ink3]]
        : !r.checked ? [[L("Not checked: only the loss is compared.", "没检查：只比 loss。"), C.ink3], [L(`Weights now differ in ${Math.round(v.bits)} low bits.`, `权重现在有 ${Math.round(v.bits)} 个低位不同。`), v.bits ? C.red : C.green]]
        : [[r.kind === "bug" ? L("Local gradients: differ, a different batch was read", "局部梯度：不同，读的是另一个 batch") : L("Local gradients: all 8 match the replay", "局部梯度：8 份都和重放一致"), r.kind === "bug" ? C.red : C.green],
          [r.kind === "same" ? L("Summed gradient: matches bit for bit", "求和后的梯度：逐位一致") : r.kind === "bug" ? L("Summed gradient: differs, as the pieces did", "求和后的梯度：不同，因为各份本来就不同") : r.prec && !r.order ? L("Summed gradient: differs, rounded to another precision", "求和后的梯度：不同，舍入到了另一种精度") : L(`Summed gradient: differs, other pairs in ${r.sum.toUpperCase()}`, `求和后的梯度：不同，${r.sum.toUpperCase()} 下换了配对`), r.kind === "same" ? C.green : C.red],
          [L(`Weights now differ in ${Math.round(v.bits)} low bits`, `权重现在有 ${Math.round(v.bits)} 个低位不同`), v.bits ? C.red : C.green]];
      g.textAlign = "left"; g.font = `600 ${small ? 10 : 12}px Inter,system-ui,sans-serif`;
      rows.forEach(([t, c], k) => { const y = top + th + 10 + k * 18; g.fillStyle = c; g.fillRect(0, y - 8, 8, 8); g.fillStyle = C.ink; g.fillText(K.clip(g, t, w - 16), 14, y); });
    }
  },
  how: [
    [L("Training runs", "训练往前跑"), L(`Each of 8 nodes computes its own piece of every weight’s gradient from its share of the batch, and an all-reduce adds the 8 pieces before the update. A save goes out every ${EVERY} steps.`, `8 个节点各用自己那份 batch 算出每个权重梯度的一份，all-reduce 把 8 份加起来再更新。每 ${EVERY} 步存一次。`)],
    [L("A node fails", "节点出故障"), L("The job notices after 2 minutes, and a minute later it starts again, either with a spare in the failed node’s place or on whatever nodes are free.", "任务 2 分钟后发现故障，再过 1 分钟重新启动，要么由备用节点顶在原来的位置，要么用集群里空闲的节点。")],
    [L("The restart loads the checkpoint", "重启读回检查点"), L("Weights, optimizer state and, if they were saved, the data position and random state come back exactly. A replay loads the same checkpoint on the machines the job ran on before.", "权重、优化器状态，以及存了的话，数据位置和随机状态，都原样回来。重放在任务原来那批机器上读同一份检查点。")],
    [L("The library picks a tree", "通信库挑一棵树"), L("With new machines the communication library may build a different reduction tree, so the same 8 pieces are added in other pairs and rounded at other points. A fixed order by rank always uses the same pairs.", "换了机器，通信库可能搭一棵不同的求和树，同样的 8 份梯度换了配对相加，舍入的地方也不同。按 rank 固定顺序，配对永远一样。")],
    [L("The first update is checked", "检查第一次更新"), L("With the check on, the local gradients and then the summed gradient are compared with the replay, so a difference is traced to the inputs or to the sum. Without it, only the loss is compared, much later.", "打开检查，先比局部梯度，再比求和后的梯度，差异就能追到输入或者求和上。不检查，就只能很久以后比 loss。")],
    [L("Reading the curve", "怎么读曲线"), L("The orange line counts the low bits of the weights that differ from the replay since the last restart, so a restart that differs starts a ramp and a restart that matches drops it to zero. The blue line on the right axis is the steps in the last minute, so restarts show as gaps. Red marks on the time axis are failures and amber ones restarts that differ. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "橙线是自上次重启以来，权重和重放不同的低位数。重启结果不同，它就开始爬坡；重启逐位一致，它就掉回零。右轴的蓝线是最近一分钟的步数，所以重启会显出空档。时间轴上的红色标记是故障，琥珀色是结果不同的重启。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The job is the chapter’s 70B model on 8 nodes with a 5 s step, of which 4.4 s is compute and 0.6 s an all-reduce it can’t hide behind the backward pass. Those times, the extra for a rank-order ring and the doubling for FP32 are assumptions, not measurements. How many bits differ is a stand-in for how far two runs are apart. A different sum changes the first update by a few low bits in BF16 and by the last bit in FP32, a different batch by about 12, and after that the difference doubles every 20 steps, which is how small perturbations are often seen to grow in training, but the rate here is made up. Real libraries choose rings and trees from the topology, the message size and settings such as NCCL’s algorithm and protocol, and some offer deterministic reductions. The exact arithmetic of the 8 pieces follows the story, where M + 1 rounds back to M in the order one tree uses and the other tree keeps the 1.",
    "这是一个近似模型，在浏览器里实时运行。任务就是本章那个 70B 模型，8 个节点，每步 5 秒，其中 4.4 秒是计算，0.6 秒是藏不到反向传播后面的 all-reduce。这些时间、按 rank 的环多出来的开销、FP32 翻倍，都是假设，不是测出来的。不同的位数只是两次运行相距多远的一个代表。换了求和顺序，第一次更新在 BF16 下改变几个低位，在 FP32 下只改变最后一位；换了 batch 约改变 12 位。之后差异每 20 步翻一倍，训练里常能看到小扰动这样放大，但这里的速度是编的。真实的通信库按拓扑、消息大小以及 NCCL 的算法、协议等设置来选环和树，有些也提供确定性的归约。8 份梯度的具体算术沿用故事里的例子：一棵树的顺序让 M + 1 舍回 M，另一棵树留住了那个 1。")
};

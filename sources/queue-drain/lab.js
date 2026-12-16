/* Queue recovery: one admission gate in front of a pool of identical workers, with borrowed workers that come and go, live.
   Built by scripts/lab.py into episodes/queue-drain/interactive.html; checked headless by scripts/lab_check.py.
   As in the episode, every task is the same size and a worker finishes 4 a second. Tasks arrive at random (Poisson),
   the controller learns the pool size after a delay, and work over the limit waits upstream or is turned away. */
const RATE = 4, SVC = 1 / RATE, JIT = 0.1, DRAIN = 4, BUCKET = 0.1, DT = 0.02, PERM = 6, BORROW = 3;

function makeSim(p0) {
  const R = makeRng(p0.seed), gap = p => p.arrivals === "random" ? expo(R, p.demand) : (1 + 0.5 * (2 * R() - 1)) / p.demand;
  const S = { t: 0, goal: 0, p: p0, id: 0, workers: [], inQ: [], up: [], credit: 0, A: 0, seen: 0,
    nextArr: gap(p0), capHist: [], hist: [], adm: [], fin: [], rej: [], starts: [], events: [], dropped: 0, refused: 0 };
  const active = () => S.workers.filter(w => !w.leaving).length;
  function staff(p, who) {   // add or remove workers of one kind; a removed worker finishes its task, then leaves
    const want = who === "perm" ? p.perm : p.borrowed, have = S.workers.filter(w => w.kind === who && !w.leaving);
    for (let k = have.length; k < want; k++) S.workers.push({ id: who + (S.id++), kind: who, task: null, until: S.t, leaving: false });
    if (have.length > want) [...have].sort((a, b) => (a.task ? 1 : 0) - (b.task ? 1 : 0)).slice(0, have.length - want).forEach(w => { w.leaving = true; });
  }
  staff(p0, "perm"); staff(p0, "borrow");
  S.capHist.push([-Infinity, active()]);
  const countAt = t => { let c = S.capHist[0][1]; for (const [a, n] of S.capHist) if (a <= t) c = n; return c; };
  function tick(t1) {
    const p = S.p, fresh = [];
    while (S.nextArr <= t1) { fresh.push({ id: "t" + (S.id++), at: S.nextArr }); S.nextArr += gap(p); }
    S.seen = RATE * countAt(t1 - p.lag);   // what the controller believes the pool finishes
    S.A = p.rule === "drain" ? Math.max(0, S.seen - S.inQ.length / DRAIN) : S.seen;
    S.credit = Math.min(Math.max(2, S.A * BUCKET), S.credit + S.A * DT);
    const admit = task => { task.adm = t1; S.inQ.push(task); S.adm.push(t1); S.credit -= 1; };
    while (S.credit >= 1 && S.up.length) admit(S.up.shift());   // the oldest held task goes first
    for (const task of fresh) {
      if (S.credit >= 1 && !S.up.length) admit(task);
      else if (p.held === "wait") S.up.push(task);
      else { S.rej.push(t1); S.refused++; }
    }
    for (const w of S.workers) {
      for (let k = 0; k < 4; k++) {
        if (w.task && w.until <= t1) { S.fin.push(w.until); w.task = null; }
        if (w.task || w.leaving || !S.inQ.length) break;
        const task = S.inQ.shift(), start = Math.max(w.until, task.adm);
        w.task = task; w.until = start + SVC * (1 + JIT * (2 * R() - 1)); S.starts.push([start, start - task.at]);
        if (w.until > t1) break;
      }
    }
    S.workers = S.workers.filter(w => !(w.leaving && !w.task));
    S.t = t1;
    if (!S.hist.length || t1 - S.hist[S.hist.length - 1][0] >= 0.25 - 1e-9) { S.hist.push([t1, S.inQ.length, S.up.length]); if (S.hist.length > 200) S.hist.shift(); }
  }
  const trim = (a, k) => { while (a.length && (k ? a[0][0] : a[0]) < S.t - 30) a.shift(); };
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec;
      while (S.t + DT <= S.goal + 1e-9) tick(S.t + DT);
      trim(S.adm); trim(S.fin); trim(S.rej); trim(S.starts, 1);
      while (S.events.length > 300) S.events.shift();
    },
    set(p, id) {   // everything applies at once; a worker you remove finishes its task first
      const old = S.p; S.p = p;
      if (id === "perm") staff(p, "perm");
      if (id === "borrowed") staff(p, "borrow");
      if (id === "perm" || id === "borrowed") { S.capHist.push([S.t, active()]); S.events.push([S.t, (id === "perm" ? p.perm > old.perm : p.borrowed > old.borrowed) ? "green" : "amber"]); }
      if (id === "demand" || id === "arrivals") S.nextArr = S.t + gap(p);
      if (id === "held" && p.held === "reject") { S.dropped += S.up.length; S.up = []; }   // the held tasks are turned away too
    },
    view() {
      const t = S.t, p = S.p, H = S.hist;
      const mean = (a, k) => { let s = 0, n = 0; for (const h of H) if (h[0] > t - a) { s += h[k]; n++; } return n ? s / n : 0; };
      const slope = k => {   // least-squares slope over the last 8 seconds, in tasks a second
        let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (const h of H) if (h[0] > t - 8) { const x = h[0] - t; n++; sx += x; sy += h[k]; sxx += x * x; sxy += x * h[k]; }
        return n >= 8 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0;
      };
      const qNow = mean(2, 1), uNow = mean(2, 2), qSlope = slope(1), uSlope = slope(2);
      const rate = (a, w) => a.filter(x => x > t - w).length / Math.min(w, Math.max(t, 1e-9));
      const recent = S.starts.filter(x => x[0] > t - 5).map(x => x[1]).sort((a, b) => a - b);
      const p90 = recent.length ? recent[Math.min(recent.length - 1, Math.floor(recent.length * .9))] : (S.up.length ? t - S.up[0].at : 0);
      return { S, Q: S.inQ.length, U: S.up.length, qNow, uNow, qSlope, uSlope, C: RATE * active(), seen: S.seen, A: S.A,
        adm: rate(S.adm, 4), fin: rate(S.fin, 4), rej: rate(S.rej, 4), p90, age: S.up.length ? t - S.up[0].at : 0,
        busy: S.workers.filter(w => w.task).length, n: active() };
    }
  };
}

const capOf = p => RATE * (p.perm + p.borrowed);
const r1 = x => Math.round(x * 10) / 10;

const LAB = {
  makeSim,
  lede: L("Why does a queue stay full after the extra workers leave? Tasks arrive at a gate, the admission controller lets in as many a second as it thinks the workers can finish, and identical tasks take a worker a quarter of a second each. The controller learns about a change in the pool only after a delay. You decide how many workers there are, how many tasks come in, what the controller admits, and what happens to the tasks it holds back. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "额外的机器走了，队列为什么还是满的？任务来到入口，准入控制器按它估计的机器处理能力，决定每秒放进多少个；任务都一样大，一台机器做一个要四分之一秒。池子里的机器变了，控制器要过一段延迟才知道。由你决定有多少机器、每秒来多少任务、控制器放进多少，以及被挡在外面的任务怎么办。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or send the borrowed workers away on the left and watch the queue.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边把借来的机器撤走，看队列怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE QUEUE IN FRONT OF A WORKER POOL", "整个任务 · 一个机器池前面的一条队列"),
  enter: "arrive",
  speed: 1, speeds: [0.5, 1, 3],
  settle: 3,   // a new state is marked once it has held for three simulated seconds
  controls: [
    { id: "perm", type: "range", label: L("Permanent workers", "常驻机器"), short: L("the permanent workers", "常驻机器"), value: 3, steps: [2, 3, 4, 5, 6], fmt: v => String(v),
      hint: p => L(`Each finishes ${RATE} tasks a second. Added ones start at once.`, `每台每秒做完 ${RATE} 个任务。加的机器马上开工。`) },
    { id: "borrowed", type: "range", label: L("Borrowed workers", "借来的机器"), short: L("the borrowed workers", "借来的机器"), value: 2, steps: [0, 1, 2, 3], fmt: v => String(v),
      hint: p => L(`The pool finishes ${capOf(p)} a second. A worker you remove finishes its task and leaves.`, `整个池子每秒做完 ${capOf(p)} 个。撤走的机器做完手上的任务就走。`) },
    { id: "demand", type: "range", label: L("New tasks a second", "每秒新来的任务"), short: L("the new tasks", "新任务"), value: 16, steps: [8, 10, 12, 14, 16, 20, 24], fmt: v => String(v),
      hint: () => L("On average.", "这是平均值。") },
    { id: "arrivals", type: "seg", label: L("They arrive", "任务怎么到达"), short: L("the arrivals", "到达方式"), value: "steady", options: [["steady", L("Steadily", "均匀")], ["random", L("At random", "随机")]],
      hint: p => p.arrivals === "steady" ? L("Evenly spread, give or take half the gap.", "间隔均匀，上下浮动半个间隔。") : L("A Poisson process, so some seconds bring many more.", "泊松过程，有的秒会多来不少。") },
    { id: "lag", type: "range", label: L("Controller delay", "控制器的反应延迟"), short: L("the controller delay", "控制器延迟"), value: 4, steps: [0, 1, 2, 4, 8, 15], fmt: v => v + " s",
      hint: () => L("How long it takes to see workers join or leave.", "机器加入或离开后，它要过多久才知道。") },
    { id: "rule", type: "seg", label: L("The controller admits", "控制器放进多少"), short: L("the admission rule", "准入规则"), value: "match", options: [["match", L("What the pool finishes", "和处理能力一样多")], ["drain", L("Less until drained", "排空之前少放")]],
      hint: p => p.rule === "match" ? L("As many a second as it thinks the workers finish.", "每秒放进的数量等于它估计的处理能力。") : L(`A quarter of the waiting queue fewer each second, until the queue is empty.`, `每秒少放等待队列的四分之一，直到队列清空。`) },
    { id: "held", type: "seg", label: L("Tasks over the limit", "超出准入量的任务"), short: L("what happens to held tasks", "超出的任务"), value: "wait", options: [["wait", L("Wait upstream", "在外面等")], ["reject", L("Are turned away", "直接拒绝")]],
      hint: p => p.held === "wait" ? L("They queue outside the gate and the oldest gets in first.", "它们在入口外排队，最早的先进。") : L("Refused at once, so their senders retry or go elsewhere.", "当场拒绝，发送方只能重试或者另找地方。") }],
  questions: [
    { k: L("MATCHING HOLDS IT", "只能停住"), q: L("Why is the queue still full after the borrowed workers leave?", "借来的机器走了，队列为什么还是满的？"),
      set: { perm: 3, borrowed: 2, demand: 16, lag: 4, rule: "match", held: "wait", arrivals: "steady" }, speed: 1,
      try: L("Five workers finish 20 tasks a second and 16 come in, so nothing waits. Set the borrowed workers to 0 and watch the queue for half a minute. Then switch the controller to admit less until the queue is drained, and look at both lines.",
        "五台机器每秒做完 20 个，每秒来 16 个，所以没有任务在等。把借来的机器设成 0，看半分钟队列。然后把控制器改成排空之前少放，再看两条线。"),
      ans: p => L(`For the 4 seconds before the controller notices, it keeps admitting all 16 tasks a second while only 12 finish, so the queue grows by 4 a second to about 16. Then it admits 12 a second, exactly what the workers finish, and the queue holds at 16, because the oldest tasks leave and new ones take their place. Matching the rates only stops the growth. Admitting less than the workers finish drains it, here a quarter of the queue less each second. But demand is still 16 and the pool finishes 12, so the 4 a second it holds back now wait upstream instead, and that line keeps climbing.`,
        `控制器察觉之前的 4 秒里，它照样每秒放进 16 个，可只做完 12 个，队列每秒长 4 个，长到 16 个左右。之后它每秒放进 12 个，正好等于机器做完的数量，队列就停在 16，因为最早的任务走了，新任务又补进来。进出一样快只能让队列不再变长。放进的少于做完的，队列才会排空，这里是每秒少放队列的四分之一。可需求还是每秒 16 个，池子只做完 12 个，被挡下的每秒 4 个就改在外面等，那条线一直往上走。`),
      checks: [{ run: 15, expect: v => v.qNow < 4 && v.U === 0, says: "with 5 workers against 16 a second nothing waits",
        then: { set: { borrowed: 0 }, run: 25, expect: v => v.qNow > 12 && v.qNow < 22 && Math.abs(v.qSlope) < 0.6 && r1(v.A) === 12 && v.uSlope > 2, says: "after they leave the queue climbs to about 16 and stays there, while 4 a second wait upstream",
          then: { set: { rule: "drain" }, run: 25, expect: v => v.qNow < 3 && v.uSlope > 2 && v.U > 120, says: "admitting less drains the queue, but the held work grows upstream" } } }] },
    { k: L("HOLD OR REFUSE", "等着还是拒绝"), q: L("How long do the held-back tasks wait?", "被挡在外面的任务要等多久？"),
      set: { perm: 3, borrowed: 0, demand: 16, lag: 4, rule: "drain", held: "wait", arrivals: "steady" }, speed: 1,
      try: L("Three workers finish 12 a second, 16 come in, and the controller keeps its queue short. Watch the wait before a task starts. Then turn the extra tasks away instead, and then add two permanent workers.",
        "三台机器每秒做完 12 个，每秒来 16 个，控制器把自己的队列压得很短。看任务开工前要等多久。然后改成直接拒绝多出来的任务，再加两台常驻机器。"),
      ans: p => L(`The queue inside the gate stays short, but 4 tasks a second more come in than the workers finish, so they wait upstream, and every second the line there is 4 longer. A task that joins it waits for everything ahead of it, so the wait before a task starts keeps growing, by a third of a second for every second that passes. Turning those tasks away keeps the wait short for the ones let in, but a quarter of all requests are refused, and that has to be counted as a failure, not a recovery. Only capacity fixes both. With 5 permanent workers the pool finishes 20 a second against 16, nothing is refused and nothing waits for long.`,
        `入口里面的队列一直很短，可每秒进来的比做完的多 4 个，它们只能在外面等，外面的队伍每秒长 4 个。新来的任务要等前面所有任务，所以开工前的等待一直在变长，每过一秒多等三分之一秒。直接拒绝这些任务，放进来的任务就不用久等，可每四个请求就有一个被拒，这要算作失败，不能算恢复。只有加处理能力才能两头都顾上。5 台常驻机器每秒做完 20 个，比 16 多，没有任务被拒，也没有任务久等。`),
      checks: [{ run: 30, expect: v => v.qNow < 4 && v.U > 80 && v.uSlope > 2 && v.p90 > 6, says: "the queue inside stays short, but held tasks pile up upstream and wait longer and longer",
        then: { set: { held: "reject" }, run: 20, expect: v => v.U === 0 && v.rej > 2.5 && v.rej < 6 && v.p90 < 1.5, says: "turning them away keeps waits short, but about 4 a second are refused",
          then: { set: { perm: 5 }, run: 20, expect: v => v.rej < 1 && v.p90 < 1 && v.U === 0, says: "with 5 permanent workers almost nothing is refused and nothing waits for long" } } }] },
    { k: L("SPARE CAPACITY", "富余能力"), q: L("Demand fell below capacity. Why does the backlog take so long to clear?", "需求已经低于处理能力，积压为什么还要清这么久？"),
      set: { perm: 3, borrowed: 0, demand: 16, lag: 4, rule: "match", held: "wait", arrivals: "steady" }, speed: 1,
      try: L("Three workers finish 12 a second against 16, so held tasks pile up outside the gate. After half a minute, drop the new tasks to 10 a second and watch the held work. Then bring 2 borrowed workers back.",
        "三台机器每秒做完 12 个，可每秒来 16 个，被挡下的任务在入口外越积越多。半分钟后把新任务降到每秒 10 个，看外面的积压。然后把 2 台借来的机器叫回来。"),
      ans: p => L(`The held tasks can get in only with capacity the new tasks don't use. At 10 new tasks a second against 12 finished, that's 2 a second, so a backlog of over a hundred takes about a minute to clear, and every task in it waits the whole time. Bringing 2 borrowed workers back lifts capacity to 20, which leaves 10 a second for the backlog, so it clears five times faster once the controller sees them. A backlog shrinks only as fast as the workers finish more than comes in.`,
        `被挡下的任务，只能用新任务用不完的那部分能力进来。每秒来 10 个、做完 12 个，就只剩每秒 2 个，一百多个积压要一分钟左右才清得完，里面每个任务都一直在等。叫回 2 台借来的机器，能力升到每秒 20 个，留给积压的是每秒 10 个，控制器一看到它们，清空速度就快了五倍。积压缩短的速度，就是做完的比进来的多出的那部分。`),
      checks: [{ run: 30, expect: v => v.U > 80 && v.uSlope > 2 && v.qNow < 4, says: "with 12 finished against 16, held tasks pile up upstream",
        then: { set: { demand: 10 }, run: 25, expect: v => v.uSlope < -1 && v.uSlope > -3.2 && v.U > 30, says: "at 10 a second the held work shrinks only about 2 a second",
          then: { set: { borrowed: 2 }, run: 25, expect: v => v.U === 0 && v.qNow < 3 && v.p90 < 1, says: "with 2 borrowed workers back the held work clears and tasks start at once" } } }] }],

  probe: (v, p) => ({ Q: v.Q, qNow: r1(v.qNow), qSlope: r1(v.qSlope), U: v.U, uSlope: r1(v.uSlope), A: r1(v.A), C: v.C, adm: r1(v.adm), fin: r1(v.fin), rej: r1(v.rej), p90: r1(v.p90) }),
  flow(v, p) {
    const S = v.S;
    return {
      arrive: { dots: S.up.slice(0, 40).map(t => [t.id, 1]), count: v.U },
      admit: { text: L(`lets in\n${Math.round(v.A)} a second`, `每秒放进\n${Math.round(v.A)} 个`) },
      queue: { dots: S.inQ.slice(0, 40).map(t => [t.id, 0]), count: v.Q },
      place: { text: L(`${v.n} workers\n${v.C} a second`, `${v.n} 台机器\n每秒 ${v.C} 个`) },
      run: { dots: S.workers.filter(w => w.task).map(w => [w.task.id, w.leaving ? 3 : 2]), count: v.busy },
      health: { text: p.held === "reject" ? L(`${Math.round(v.fin)} done/s\n${Math.round(v.rej)} refused/s`, `每秒做完 ${Math.round(v.fin)}\n拒绝 ${Math.round(v.rej)}`) : L(`${Math.round(v.fin)} done\na second`, `每秒做完\n${Math.round(v.fin)} 个`) }
    };
  },
  verdict(v, p) {
    const A = Math.round(v.A), C = v.C, Q = Math.round(v.qNow), up = v.uSlope > 1.5 ? L(` Another ${Math.round(v.uSlope)} a second wait upstream.`, `外面每秒还多等 ${Math.round(v.uSlope)} 个。`) : "";
    if (v.qSlope > 1.5) return { head: L("The queue is growing", "队列在变长"), cls: "bad", hot: "admit",
      text: v.seen !== C ? L(`The controller still admits ${A} a second but the workers finish ${C}, because it hasn't seen the pool change yet.`, `控制器还没看到池子变了，照样每秒放进 ${A} 个，可机器只做完 ${C} 个。`)
        : L(`More tasks get in than the workers finish, so the queue grows by about ${Math.round(v.qSlope)} a second.`, `放进来的比做完的多，队列每秒长 ${Math.round(v.qSlope)} 个左右。`) };
    if (v.qNow >= 8 && Math.abs(v.qSlope) < 1) return { head: L("The queue holds steady", "队列停住不动"), cls: "warn", hot: "queue",
      text: L(`About ${A} come in and ${C} finish each second, so the ${Q} waiting tasks stay waiting.`, `每秒进来约 ${A} 个、做完 ${C} 个，所以那 ${Q} 个等着的任务一直在等。`) + up };
    if (v.qSlope < -1) return { head: L("Draining the queue", "队列在排空"), cls: "warn", hot: "queue",
      text: L(`Fewer tasks get in than finish, so the queue shrinks by about ${Math.round(-v.qSlope)} a second.`, `放进来的比做完的少，队列每秒少 ${Math.round(-v.qSlope)} 个左右。`) + up };
    if (v.uSlope > 1.5) return { head: L("Work piles up upstream", "任务堆在入口外"), cls: "bad", hot: "admit",
      text: L(`${p.demand} new tasks a second but only ${A} get in, so ${v.U} wait outside, the oldest for ${Math.round(v.age)} s.`, `每秒来 ${p.demand} 个，只放进 ${A} 个，${v.U} 个在外面等，最早的已经等了 ${Math.round(v.age)} 秒。`) };
    if (p.held === "reject" && v.rej > 0.5) return { head: L("Turning work away", "在拒绝任务"), cls: "warn", hot: "admit",
      text: L(`About ${Math.round(v.rej)} tasks a second are refused, so the ones let in start within ${r1(v.p90)} s.`, `每秒约有 ${Math.round(v.rej)} 个任务被拒，放进来的任务 ${r1(v.p90)} 秒内就能开工。`) };
    if (v.uSlope < -1) return { head: L("Clearing the held work", "在消化外面的积压"), cls: "warn", hot: "admit",
      text: L(`The workers finish ${C} a second against ${p.demand} new ones, so the ${v.U} held tasks shrink by about ${Math.round(-v.uSlope)} a second.`, `机器每秒做完 ${C} 个，新来 ${p.demand} 个，外面的 ${v.U} 个积压每秒少 ${Math.round(-v.uSlope)} 个左右。`) };
    if (v.U > 20) return { head: L("Held work isn't shrinking", "外面的积压不见少"), cls: "warn", hot: "admit",
      text: L(`${v.U} tasks wait outside and no spare capacity is left to clear them.`, `外面有 ${v.U} 个任务在等，却没有富余的能力消化它们。`) };
    return { head: L("Keeping up", "跟得上"), cls: "good", text: L(`Tasks start within ${r1(v.p90)} s of arriving.`, `任务到达后 ${r1(v.p90)} 秒内就开工。`) };
  },
  metrics(v, p) {
    const sl = x => (x > 0.05 ? "+" : "") + r1(x);
    return [
      [L("Waiting inside", "入口里在等"), String(v.Q), L(`let in, not started · ${sl(v.qSlope)}/s`, `已放进、未开工 · 每秒 ${sl(v.qSlope)}`)],
      [p.held === "wait" ? L("Waiting upstream", "入口外在等") : L("Turned away", "被拒绝"), p.held === "wait" ? String(v.U) : r1(v.rej) + "/s",
        p.held === "wait" ? (v.U ? L(`held back · oldest ${Math.round(v.age)} s`, `被挡下 · 最早的等了 ${Math.round(v.age)} 秒`) : L("held back", "被挡下")) : L(`${v.S.refused + v.S.dropped} so far`, `累计 ${v.S.refused + v.S.dropped} 个`)],
      [L("In → out a second", "每秒进 → 出"), `${Math.round(v.adm)} → ${Math.round(v.fin)}`, L(`pool ${v.C}/s · controller sees ${Math.round(v.seen)}`, `池子每秒 ${v.C} · 控制器以为 ${Math.round(v.seen)}`)],
      [L("Wait to start", "开工前的等待"), r1(v.p90) + " s", L("90th percentile, from arrival", "第 90 百分位，从到达算起")]];
  },
  formula(p, v) {
    const C = capOf(p), d = p.demand, a = Math.round(v.adm), f = Math.round(v.fin), sg = x => (x > 0 ? "+" : "") + x;
    const lagged = p.borrowed ? Math.max(0, Math.min(d, C) - RATE * p.perm) * p.lag : 0;
    const clear = !v.U ? "0" : C > d ? `${v.U} ÷ (${C} − ${d}) = ${Math.ceil(v.U / (C - d))} s` : null;
    return L(`inside: let in − finished = ${a} − ${f} = ${sg(a - f)} a second
${p.held === "wait" ? "upstream" : "turned away"}: new − let in = ${d} − ${Math.min(d, a)} = ${sg(Math.max(0, d - a))} a second
held work clears in ${clear || `never, since ${C} ≤ ${d}`}
if the borrowed leave: ${p.borrowed ? `(${Math.min(d, C)} − ${RATE * p.perm}) × ${p.lag} s = ${lagged} tasks build up first` : "none to leave"}`,
      `入口里：放进 − 做完 = ${a} − ${f} = 每秒 ${sg(a - f)}
${p.held === "wait" ? "入口外" : "被拒绝"}：新来 − 放进 = ${d} − ${Math.min(d, a)} = 每秒 ${sg(Math.max(0, d - a))}
外面的积压清完要 ${clear || `永远清不完，因为 ${C} ≤ ${d}`}
借来的机器要是走了：${p.borrowed ? `(${Math.min(d, C)} − ${RATE * p.perm}) × ${p.lag} 秒 = 先积下 ${lagged} 个` : "没有可走的"}`);
  },
  chart: {
    title: L("TASKS WAITING, INSIDE THE GATE AND UPSTREAM", "在等的任务，入口里和入口外"), every: 0.25, span: 60, min: 20,
    series: [
      { key: "q", label: L("waiting inside", "入口里在等"), color: "blue" },
      { key: "u", label: L("waiting upstream", "入口外在等"), color: "orange" },
      { key: "adm", label: L("let in a second", "每秒放进"), color: "green", axis: "right" },
      { key: "cap", label: L("the pool finishes a second", "池子每秒做完"), color: "ink-3", dash: true, axis: "right" }],
    sample: (v, p) => ({ q: v.Q, u: v.U, adm: v.adm, cap: v.C }),
    ticks: v => v.S.events,
    tickLegend: [["amber", L("a worker left", "有机器离开")], ["green", L("a worker joined", "有机器加入")]]
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE GATE · EVERY WAITING TASK AND EVERY WORKER", "放大入口 · 每个在等的任务和每台机器"),
    note: (p, v) => L(`lets in ${r1(v.A)}/s · sees ${Math.round(v.seen)}/s · pool ${v.C}/s`, `每秒放进 ${r1(v.A)} · 以为 ${Math.round(v.seen)} · 实际 ${v.C}`),
    legend: [["orange", L("held upstream", "在入口外等")], ["blue", L("let in, waiting", "已放进，在等")], ["green", L("being worked on", "正在做")], ["red", L("leaving after this task", "做完这个就走")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11, gate = Math.round(w * .38), wx = Math.round(w * .72), top = 22;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "left";
      g.fillText(K.clip(g, L(`UPSTREAM · ${v.U}`, `入口外 · ${v.U}`), gate - 10), 4, top - 8);
      g.fillText(K.clip(g, L(`INSIDE · ${v.Q}`, `入口里 · ${v.Q}`), wx - gate - 14), gate + 10, top - 8);
      g.fillText(K.clip(g, L("WORKERS", "机器"), w - wx), wx + 6, top - 8);
      const cell = small ? 7 : 9, gap = 2, rows = Math.floor((h - top - 8) / (cell + gap));
      const pile = (n, x0, x1, col, right) => {   // squares fill columns from the gate outward; a pile too big to show says how many more
        const cols = Math.max(1, Math.floor((x1 - x0) / (cell + gap))), cap = cols * rows, shown = Math.min(n, cap);
        g.fillStyle = col;
        for (let k = 0; k < shown; k++) { const c = Math.floor(k / rows), r = k % rows, x = right ? x1 - (c + 1) * (cell + gap) : x0 + c * (cell + gap); g.fillRect(x, top + r * (cell + gap), cell, cell); }
        if (n > cap) { g.fillStyle = C.paper; g.globalAlpha = .85; g.fillRect(x0, h - 22, x1 - x0, 18); g.globalAlpha = 1; g.fillStyle = C.ink; g.textAlign = "center"; g.font = `700 ${fs}px Inter,system-ui,sans-serif`; g.fillText(L(`+${n - cap} more`, `还有 ${n - cap} 个`), (x0 + x1) / 2, h - 9); }
      };
      pile(v.U, 4, gate - 8, C.orange, true);
      pile(v.Q, gate + 8, wx - 8, C.blue, false);
      g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(gate, top - 2); g.lineTo(gate, h - 4); g.stroke();
      const ws = S.workers, rh = Math.min(26, (h - top - 4) / Math.max(1, ws.length)), bw = w - wx - 8;
      ws.forEach((wk, k) => {
        const y = top + k * rh, bh = rh - 4;
        g.fillStyle = C.fill; g.fillRect(wx + 4, y, bw, bh);
        if (wk.task) { const f = clamp(1 - (wk.until - S.t) / SVC, 0, 1); g.fillStyle = wk.leaving ? C.red : C.green; g.fillRect(wx + 4, y, bw * f, bh); }
        g.fillStyle = C.ink2; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
        if (bh >= 9) g.fillText(K.clip(g, wk.kind === "perm" ? L("permanent", "常驻") : L("borrowed", "借来"), bw - 6), wx + 8, y + bh / 2 + 4);
      });
    }
  },
  how: [
    [L("Tasks arrive", "任务到达"), L("New tasks come in steadily or at random, on average as many a second as you set. Every task is the same size and takes a worker a quarter of a second, so each worker finishes 4 a second.", "新任务均匀或随机地到达，平均每秒的数量由你设定。每个任务一样大，一台机器做一个要四分之一秒，所以每台每秒做完 4 个。")],
    [L("The controller sets the gate", "控制器管着入口"), L("The admission controller lets in as many tasks a second as it thinks the workers can finish. It counts the workers, but it learns about a change only after the delay you set, so for that long it admits for the old pool.", "准入控制器按它估计的处理能力，决定每秒放进多少个任务。它会数机器，可机器有变化时，要过你设的延迟才知道，这段时间里它还按原来的池子放行。")],
    [L("Over the limit, tasks wait or are refused", "超出的任务要么等，要么被拒"), L("A task that finds the gate full waits upstream, and the oldest waiting task gets in first. Or, if you choose, it's turned away at once, and so are the tasks already waiting.", "碰上入口满了的任务就在外面等，最早等的先进。你也可以改成当场拒绝，已经在等的任务也一起拒掉。")],
    [L("Less until drained", "排空之前少放"), L("With that rule the controller lets in fewer tasks than it thinks the workers finish, a quarter of the waiting queue fewer each second, and goes back to matching once the queue is empty.", "选这条规则，控制器每秒放进的会比它估计的处理能力少，少的数量是等待队列的四分之一，等队列清空了再回到一样多。")],
    [L("Workers come and go", "机器有来有走"), L("A worker you add starts at once. One you remove finishes the task it holds and then leaves.", "加的机器马上开工。撤走的机器做完手上的任务才走。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the tasks let in and waiting, and the orange line is the tasks held upstream. On the right axis, green is how many get in each second and the dashed line is how many the workers can finish. While green sits on the dashed line the blue line stays flat, wherever it is. The marks under the curve are workers leaving or joining. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.",
      "蓝线是已经放进、还在等的任务，橙线是挡在入口外的任务。右轴上，绿线是每秒放进的数量，虚线是机器每秒能做完的数量。绿线和虚线重合时，蓝线不管在哪个高度都是平的。曲线下方的小标记是机器离开或加入。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, in real seconds at 1×. The numbers are the episode's: a worker finishes 4 identical tasks a second, 3 permanent and 2 borrowed workers, 16 new tasks a second and a 4-second delay. Here tasks arrive steadily, give or take half the gap between them, or at random (a Poisson process) if you choose, and each takes a quarter of a second give or take 10%, so the lines wobble where the episode's are straight. The gate is a token bucket that may let in a tenth of a second's worth at once. The controller counts workers rather than measuring how fast they finish, and its draining rule is this example's choice. Real admission controllers, like the ones in Kubernetes' API server priority and fairness or in serving frameworks, also bound how long a task may wait and shed load by priority.",
    "这是一个近似模型，在浏览器里实时运行，1× 时就是真实的秒。数沿用讲解里的：每台机器每秒做完 4 个一样大的任务，3 台常驻、2 台借来，每秒 16 个新任务，延迟 4 秒。这里任务均匀到达，间隔上下浮动一半，也可以改成随机到达（泊松过程）；每个任务耗时四分之一秒，上下浮动 10%，所以讲解里的直线在这里会抖动。入口是一个令牌桶，一次最多放进十分之一秒的量。控制器数的是机器台数，不去测它们实际做得多快，排空规则是这个例子的选择。真实的准入控制，比如 Kubernetes API server 的 priority and fairness，或者推理框架里的准入，还会限制任务最多等多久，并按优先级丢弃负载。")
};

/* The episode's equal tasks, with one dispatch per worker every quarter second.
   All staffing and policy edits take effect at a window boundary. Only the loss
   of borrowed workers is unannounced. Permanent changes are planned. */
const RATE = 4, BASE = 3, LOAN = 2, DEMAND = 16, LAG = 4, RESERVE = RATE;
const LEVEL = DEMAND / RATE, FULL = BASE + LOAN, CAP = BASE * RATE;
const SPAN = 90, HOLD = 2, KEEP = 1, AGE = 2, MS = 1000 / RATE;
const MATCH = L("Match", "按容量放行"), DRAIN = L("Drain", "先排空");
const WAIT = L("Hold", "在外面等"), REFUSE = L("Refuse", "拒绝");
const defaults = { borrowed: false, permanent: BASE, rule: "match", excess: "hold" };
const seconds = v => L(`${v} s`, `${v} 秒`);
const rate = v => L(`${v}/s`, `${v}/s`);
const drainTime = (n, out, incoming) => !n ? 0 : out > incoming ? n / (out - incoming) : Infinity;
const equation = (n, out, incoming) => {
  const t = drainTime(n, out, incoming);
  if (!isFinite(t)) return L(`${out} − ${incoming} = ${out - incoming} · no drain`, `${out} − ${incoming} = ${out - incoming}，排不空`);
  return L(`${n} ÷ (${out} − ${incoming}) = ${seconds(t)}`, `${n} ÷ (${out} − ${incoming}) = ${seconds(t)}`);
};

function makeSim(initial) {
  let p = initial, clock = 0, tick = 0, lag = p.borrowed ? 0 : LAG;
  let held = 0, refused = 0, peakQ = 0, peakU = 0, phase, last;
  const queue = [], upstream = [], batch = DEMAND / RATE;
  const arrival = id => Math.floor((id - 1) / batch);
  // Compress consecutive IDs, preserving the gaps when the operator switches
  // from Hold to Refuse and back while older tasks are still waiting.
  function defer(from, end) {
    if (from === end) return;
    const tail = upstream[upstream.length - 1];
    if (tail && tail.end === from) tail.end = end;
    else upstream.push({ from, end });
    held += end - from;
  }
  function release() {
    const front = upstream[0], id = front.from++;
    if (front.from === front.end) upstream.shift();
    held--;
    return id;
  }
  function windowStep() {
    const workers = p.permanent + (p.borrowed ? LOAN : 0), cap = workers * RATE;
    const seen = cap + (lag ? LOAN * RATE : 0);
    const draining = !lag && p.rule === "drain" && queue.length > 0;
    const limit = seen - (draining ? Math.min(RESERVE, queue.length) : 0);
    const before = queue.length, outside = held, reqs = [];
    let direct = 0, released = 0, blocked = 0, lost = 0, first = 0;
    if (!phase) phase = { seconds: 0, q: before, u: outside, admitted: 0, done: 0, lost: 0,
      lastOriginal: before ? queue[before - 1].id : 0 };
    for (let k = 0; k < RATE; k++, tick++) {
      const fresh = tick * batch + 1;
      const back = Math.min(held, limit / RATE), pass = Math.min(batch, limit / RATE - back);
      const admit = id => queue.push({ id, arrived: arrival(id), admitted: tick });
      for (let i = 0; i < back; i++) admit(release());
      for (let i = 0; i < pass; i++) admit(fresh + i);
      released += back;
      direct += pass;
      if (p.excess === "hold") {
        defer(fresh + pass, fresh + batch);
        blocked += batch - pass;
      } else {
        for (let i = pass; i < batch; i++) reqs.push({ id: fresh + i, refused: true });
        lost += batch - pass;
      }
      for (let i = 0; i < workers && queue.length; i++) {
        const task = queue.shift();
        task.start = tick;
        first = Math.max(first, (tick - task.arrived) / RATE);
        reqs.push(task);
      }
    }
    const admitted = direct + released, done = reqs.length - lost, q = queue.length;
    const upAge = held ? (tick - arrival(upstream[0].from)) / RATE : 0;
    const oldest = q ? (tick - queue[0].admitted) / RATE : 0;
    refused += lost;
    peakQ = Math.max(peakQ, q);
    peakU = Math.max(peakU, held);
    phase.seconds++;
    phase.admitted += admitted;
    phase.done += done;
    phase.lost += lost;
    phase.original = q > 0 && queue[0].id <= phase.lastOriginal;
    const W = { t: tick / RATE, n: reqs.length, reqs, workers, cap, seen, limit, lag, draining,
      direct, released, blocked, admitted, done, lost, refused, q, u: held, before, outside,
      oldest, first, upAge, peakQ, peakU, phase: { ...phase } };
    if (lag > 0) { lag--; if (!lag) phase = null; }
    return W;
  }
  return {
    get t() { return clock; },
    advance(sec) {
      clock += sec;
      while (tick / RATE + 1 <= clock + 1e-8) last = windowStep();
    },
    set(next, id) {
      if (id === "borrowed") lag = next.borrowed ? 0 : LAG;
      p = next;
      phase = null;
    },
    scrape: () => last
  };
}

// Times below are relative to the initial submission, even after a deferral.
function trace(task, rule) {
  const id = task.id, rows = [], spans = [], say = [];
  if (task.refused) {
    rows.push({ label: L("Refused", "被拒"), color: "red" });
    spans.push({ row: 0, at: "admit", kind: "cancel", t0: 0, t1: 0 });
    say.push({ t: 0, text: L(`The gate refused #${id} on arrival.`, `#${id} 一到入口就被拒了。`) });
    return { id, rule, rows, spans, say, end: 0 };
  }
  const gate = (task.admitted - task.arrived) * MS, start = (task.start - task.arrived) * MS, end = start + MS;
  rows.push({ label: L("Task", "任务"), color: "green" });
  if (gate) {
    spans.push({ row: 0, at: "up", kind: "queue", t0: 0, t1: gate, label: L("outside", "入口外") });
    say.push({ t: 0, text: L(`#${id} waits upstream because the gate is full.`, `入口名额用完了，#${id} 在外面等。`) });
  }
  if (start > gate) {
    spans.push({ row: 0, at: "queue", kind: "queue", t0: gate, t1: start, label: L("inside", "入口内") });
    say.push({ t: gate, text: L(`#${id} gets in and waits ${start - gate} ms for a GPU.`, `#${id} 获准进入，还要等 ${start - gate} ms 才有 GPU 空出来。`) });
  }
  spans.push({ row: 0, at: "run", kind: "run", t0: start, t1: end, label: L("GPU", "GPU") });
  say.push({ t: start, text: L(`#${id} starts its first attempt after ${start} ms.`, `#${id} 等了 ${start} ms，第一次开始执行。`) });
  say.push({ t: end, text: L(`#${id} waited ${gate} ms outside and ${start - gate} ms inside, then ran for ${MS} ms.`,
    `#${id} 在入口外等了 ${gate} ms，在里面等了 ${start - gate} ms，执行用了 ${MS} ms。`) });
  return { id, rule, rows, spans, say, end };
}

function traces(W) {
  const served = W.reqs.filter(r => !r.refused).sort((a, b) => (a.start - a.arrived) - (b.start - b.arrived));
  const lost = W.reqs.find(r => r.refused);
  return [
    trace(served[served.length - 1], L("Longest wait", "等得最久")),
    trace(served[Math.floor(served.length / 2)], L("Median", "中位数")),
    lost ? trace(lost, L("Refused", "被拒")) : trace(served[0], L("Shortest wait", "等得最短"))
  ];
}

function result(w) {
  const counts = L(`${w.admitted} got in and ${w.done} finished this second. ${w.q} are waiting inside and ${w.u} outside.`,
    `这一秒放进 ${w.admitted} 个，做完 ${w.done} 个。入口内还有 ${w.q} 个在等，外面有 ${w.u} 个。`);
  if (w.lost) return { cls: "bad", head: L(`The gate refused ${w.lost} of ${DEMAND} new tasks`, `新来的 ${DEMAND} 个任务中有 ${w.lost} 个被拒`),
    text: counts + L(` So far ${w.refused} have been refused.`, `累计拒绝了 ${w.refused} 个。`) };
  if (w.q > w.before) return { cls: "warn", head: L(`The queue grew by ${w.q - w.before}`, `队列多了 ${w.q - w.before} 个任务`),
    text: L(`The gate still sees room for ${rate(w.seen)}, so it let in ${w.admitted}. Only ${w.done} finished, leaving ${w.q} inside.`,
      `入口还以为每秒能做完 ${w.seen} 个，放进了 ${w.admitted} 个。GPU 只做完 ${w.done} 个，里面积了 ${w.q} 个。`) };
  if (w.q < w.before) return { cls: "warn", head: L(`The queue fell from ${w.before} to ${w.q}`, `队列从 ${w.before} 个减到 ${w.q} 个`),
    text: w.u ? L(`${w.done} finished while ${w.admitted} got in. That left ${w.u} upstream, where the oldest has waited ${seconds(w.upAge)}.`,
      `做完了 ${w.done} 个，只放进 ${w.admitted} 个。入口外还有 ${w.u} 个，最早的已等了 ${seconds(w.upAge)}。`) : counts };
  if (w.q) return { cls: "warn", head: L(`New tasks replace old ones and the count stays at ${w.q}`, `旧任务做完，新任务补上，队列还是 ${w.q} 个`), text: counts };
  if (w.u) return { cls: "warn", head: w.u > w.outside ? L("The wait is growing upstream", "入口外越等越久")
    : w.u === w.outside ? L("The workers can only keep up with arrivals", "处理能力刚够应付新任务")
    : L(`The backlog fell by ${w.outside - w.u}`, `入口外少积了 ${w.outside - w.u} 个`),
    text: L(`${DEMAND} arrived and ${w.done} finished. Of the ${w.u} waiting outside, the oldest has waited ${seconds(w.upAge)}.`,
      `新来 ${DEMAND} 个，做完 ${w.done} 个。入口外还积着 ${w.u} 个，最早的已经等了 ${seconds(w.upAge)}。`) };
  return { cls: "good", head: L("Both queues are empty", "入口内外都已排空"),
    text: L(`The GPUs finished ${w.done} tasks against ${DEMAND} arrivals this second. The gate has refused ${w.refused} since the run began.`,
      `这一秒来了 ${DEMAND} 个任务，GPU 做完了 ${w.done} 个。从开始到现在，入口共拒绝了 ${w.refused} 个。`) };
}

const controls = [
  { id: "borrowed", type: "seg", group: L("GPU POOL", "GPU 资源池"), node: "run",
    label: L(`${LOAN} borrowed workers`, `借来的 ${LOAN} 台机器`), value: defaults.borrowed,
    options: [ [true, L("In use", "在用")], [false, L("Returned", "已归还")] ],
    annot: v => v ? L("Borrowed workers joined", "借来的 worker 已加入") : L("Borrowed workers returned", "借来的 worker 已归还"),
    hint: () => L(`The gate takes ${seconds(LAG)} to notice when they leave.`, `机器撤走后，准入控制器要过 ${seconds(LAG)} 才知道。`) },
  { id: "permanent", type: "select", node: "run", label: L("Permanent workers", "常驻机器"), value: BASE,
    options: [BASE, LEVEL, FULL].map(n => [n, L(`${n} workers · ${rate(n * RATE)}`, `${n} 台 · 每秒 ${n * RATE} 个`)]),
    annot: v => L(`${v} permanent workers`, `常驻机器改为 ${v} 台`),
    hint: p => L(`Planned changes take effect at once. Total capacity is ${rate((p.permanent + (p.borrowed ? LOAN : 0)) * RATE)}.`,
      `常驻机器按计划增减，入口同步调整。当前总容量为每秒 ${(p.permanent + (p.borrowed ? LOAN : 0)) * RATE} 个。`) },
  { id: "rule", type: "seg", group: L("ADMISSION", "准入控制"), node: "admit", label: L("Once the gate catches up", "入口更新容量后"),
    value: defaults.rule, options: [ ["match", MATCH], ["drain", DRAIN] ],
    annot: v => v === "match" ? L("Match capacity", "按容量放行") : L(`Reserve ${rate(RESERVE)} for the queue`, `每秒留出 ${RESERVE} 个名额消化积压`),
    hint: () => L(`Match admits up to capacity. Drain leaves ${rate(RESERVE)} for the backlog until the inside queue empties.`,
      `按容量放行时，准入上限等于处理能力。选“先排空”，每秒就少放 ${RESERVE} 个，直到里面排空。`) },
  { id: "excess", type: "seg", node: "up", label: L("New work over the limit", "超出上限的新任务"),
    value: defaults.excess, options: [ ["hold", WAIT], ["refuse", REFUSE] ],
    annot: v => v === "hold" ? L("Hold excess upstream", "超额任务在外面等") : L("Refuse new excess", "拒绝超额的新任务"),
    hint: () => L("Tasks already waiting get the next openings. Refused tasks never retry.", "已在等的任务优先放行。被拒的任务不会重试。") }
];

const panels = [
  { id: "depth", title: L("TASKS WAITING", "等待中的任务"), min: CAP,
    series: [
      { key: "q", label: L("inside the gate", "入口内"), color: "ink-3" },
      { key: "u", label: L("upstream", "入口外"), color: "ink", dash: true }
    ],
    head: w => L(`${w.q} inside · ${w.u} outside`, `内 ${w.q} · 外 ${w.u}`) },
  { id: "flow", title: L("TASKS PER SECOND", "每秒任务数"), min: FULL * RATE,
    series: [
      { key: "admitted", label: L("admitted", "放行"), color: "blue" },
      { key: "done", label: L("finished", "做完"), color: "green", dash: true },
      { key: "lost", label: L("refused", "拒绝"), color: "red" }
    ],
    head: w => L(`${w.admitted} in · ${w.done} out · ${w.lost} refused`, `进 ${w.admitted} · 出 ${w.done} · 拒 ${w.lost}`) },
  { id: "age", title: L("WAIT TIME (s)", "等待时间（秒）"), min: AGE,
    series: [
      { key: "oldest", label: L("age of oldest inside", "队内最久等待时间"), color: "ink-3" },
      { key: "first", label: L("first-attempt age · max from arrival", "首次执行前等了多久 · 从到达算起的最大值"), color: "ink", dash: true }
    ],
    lines: () => [ { v: AGE, label: L(`${seconds(AGE)} alert`, `${seconds(AGE)} 告警线`), color: "amber" } ],
    head: w => L(`oldest ${w.oldest} · first ${w.first}`, `队内 ${w.oldest} · 首次 ${w.first}`) }
];

const alerts = [
  { id: "queue", name: L("QueueDeep", "队内积压"), for: HOLD, keep: KEEP,
    expr: L(`inside ≥ ${CAP}`, `队内 ≥ ${CAP}`), test: w => w.q >= CAP, value: w => String(w.q) },
  { id: "age", name: L("SlowStart", "开工过迟"), for: HOLD, keep: KEEP,
    expr: L(`first wait ≥ ${seconds(AGE)}`, `首次等待 ≥ ${seconds(AGE)}`), test: w => w.first >= AGE, value: w => seconds(w.first) },
  { id: "loss", name: L("Refusals", "任务被拒"), for: HOLD, keep: KEEP,
    expr: L("refused > 0", "被拒 > 0"), test: w => w.lost > 0, value: w => rate(w.lost) }
];

function logs(w) {
  const rows = [];
  if (w.lost) rows.push({ lvl: "ERROR", text: L("Gate refused new task", "入口拒绝新任务"), n: w.lost,
    note: L(`${w.refused} refused since restart`, `本轮累计拒绝 ${w.refused} 个`) });
  if (w.lag) rows.push({ lvl: "WARN", text: L("Gate used the old worker count", "入口沿用了旧的机器数"), n: 1,
    note: L(`Gate sees ${rate(w.seen)} · pool has ${rate(w.cap)}`, `入口估计 ${rate(w.seen)} · 实际 ${rate(w.cap)}`) });
  if (w.blocked) rows.push({ lvl: "WARN", text: L("Task held upstream", "新任务留在入口外"), n: w.blocked });
  if (w.released) rows.push({ lvl: "INFO", text: L("Gate admitted held task", "入口放行之前暂缓的任务"), n: w.released });
  if (w.direct) rows.push({ lvl: "INFO", text: L("Gate admitted on arrival", "新任务直接放行"), n: w.direct });
  rows.push({ lvl: "INFO", text: L("GPU finished task", "GPU 完成任务"), n: w.done });
  return rows;
}


// Replay the prescribed edits for the folded answer as well as the static
// reading. It must still describe the prediction if the reader experiments.
function question(spec, steps, answer) {
  let p = { ...defaults, ...spec.set };
  const sim = makeSim(p), snapshots = [];
  let check;
  for (const step of steps) {
    for (const id of Object.keys(step.set || {})) {
      p = { ...p, [id]: step.set[id] };
      sim.set(p, id);
    }
    let w;
    for (let i = 0; i < step.run; i++) { sim.advance(1); w = sim.scrape(); }
    snapshots.push(w);
    const next = { set: step.set, run: step.run, expect: step.expect, says: step.says };
    if (check) check.then = next;
    else spec.checks = [next];
    check = next;
  }
  spec.pauses = steps.map(({ when, say }) => ({ when, say }));
  spec.ans = () => answer(...snapshots);
  spec.snapshots = snapshots;
  return spec;
}

const buildup = (DEMAND - CAP) * LAG, drainSeconds = buildup / RESERVE;
const deferred = (DEMAND - CAP + RESERVE) * drainSeconds;
const clearSeconds = deferred / (FULL * RATE - DEMAND);
const atReturn = w => w.lag === 1 && w.q > 0;
const built = w => w.phase.seconds === 4 && w.seen === 20 && w.cap === 12 && w.admitted === 16 &&
  w.done === 12 && w.q === 16 && w.u === 0 && w.first === 1 && w.alerts.queue === "firing";
const drained = w => w.phase.seconds === 4 && w.phase.q === 16 && w.phase.admitted === 32 &&
  w.phase.done === 48 && w.admitted === 8 && w.done === 12 && w.q === 0 && w.u === 32 &&
  w.oldest === 0 && w.first === 2 && w.upAge === 2 && w.refused === 0 &&
  w.alerts.queue === "inactive" && w.alerts.age === "pending";
const onEmpty = w => w.before > 0 && !w.q && w.draining;
const questions = [
  question({
    k: L("AFTER WARMUP", "预热结束"),
    q: L("Will matching capacity empty the queue?", "放行速度跟处理能力一样，能排空吗？"),
    set: { ...defaults, borrowed: true },
    predict: {
      ask: L(`After the workers leave, ${buildup} tasks pile up. If ${rate(CAP)} get in and ${rate(CAP)} finish, how many will still be waiting inside after ${seconds(LAG)}?`,
        `临时机器撤走后，队列积了 ${buildup} 个任务。接下来每秒放进 ${CAP} 个、做完 ${CAP} 个。再过 ${seconds(LAG)}，里面还有多少个？`),
      options: [0, buildup, buildup * 2].map(n => L(`${n} tasks`, `${n} 个`)), answer: 1
    },
    try: L("At the first pause the borrowed workers are still here. Choose Returned, then Continue to see how long the gate takes to respond.",
      "第一次暂停时，临时机器还在。那时选“已归还”，每次暂停后点“继续”，看入口什么时候调整。")
  }, [
    { run: LAG, when: (w, _, p) => p.borrowed && w.phase.seconds === LAG && !w.q && !w.u,
      say: w => L(`${w.workers} workers can finish ${rate(w.cap)} and only ${rate(w.done)} are arriving. Choose Returned to give back the ${LOAN} borrowed workers.`,
        `${w.workers} 台机器每秒能做完 ${w.cap} 个，只来了 ${w.done} 个。选“已归还”，撤走借来的 ${LOAN} 台。`),
      expect: w => w.workers === 5 && w.cap === 20 && w.done === 16 && !w.q && !w.u && !w.first,
      says: L("Five workers have room for 20/s and serve all 16/s", "五台容量 20/s，来 16/s 全做完") },
    { set: { borrowed: false }, run: LAG, when: atReturn,
      say: w => L(`For ${seconds(LAG)} the gate let in ${rate(w.admitted)} while only ${rate(w.done)} finished. Now ${w.q} are waiting. Leave Match on and continue.`,
        `过去 ${seconds(LAG)}，每秒放进 ${w.admitted} 个，只做完 ${w.done} 个，里面积了 ${w.q} 个。保持“按容量放行”，点继续。`),
      expect: built, says: L("Four seconds at 16 in and 12 out leave 16 inside and fire QueueDeep", "每秒进 16 出 12，四秒积 16 个，队内积压告警触发") },
    { run: LAG, when: (w, _, p) => !w.lag && w.q && p.rule === "match" && w.phase.seconds === LAG && !w.phase.original,
      say: w => L(`All ${w.phase.q} tasks from the pause have finished. With ${rate(w.admitted)} in and ${rate(w.done)} out, ${w.q} others took their places. Choose Drain.`,
        `上次暂停时的 ${w.phase.q} 个任务已经全做完了。每秒进 ${w.admitted} 个、出 ${w.done} 个，又有 ${w.q} 个补上。选“先排空”。`),
      expect: w => w.phase.seconds === 4 && w.phase.q === 16 && !w.phase.original && w.admitted === 12 && w.done === 12 &&
        w.q === 16 && w.u === 16 && w.oldest === 1.5 && w.first === 2 && w.alerts.queue === "firing",
      says: L("12 in and 12 out replace the original 16 and leave 16 more outside", "进出都是 12/s，原来的 16 个全换了，外面又积了 16 个") },
    { set: { rule: "drain" }, run: drainSeconds, when: onEmpty,
      say: w => L(`The inside queue emptied in ${seconds(w.phase.seconds)}. The extra time at Match left ${w.phase.u} outside before the drain, so ${w.u} are waiting there now.`,
        `里面用了 ${seconds(w.phase.seconds)} 排空。先前按容量放行时，外面已经积了 ${w.phase.u} 个，现在外面共有 ${w.u} 个。`),
      expect: w => w.phase.seconds === 4 && w.phase.u === 16 && w.phase.q === 16 && w.admitted === 8 && w.done === 12 &&
        w.q === 0 && w.u === 48 && w.upAge === 3 && w.alerts.queue === "inactive" && w.alerts.age === "firing",
      says: L("8 in and 12 out drain 16 in 4 s, leaving 48 outside with a 3 s wait", "进 8 出 12，四秒清完 16 个，外面 48 个，最早已等 3 秒") }
  ], (warm, lag, flat, end) => L(
    `Capacity fell from ${rate(warm.cap)} to ${rate(lag.cap)}, but the gate kept admitting ${rate(lag.admitted)} for ${seconds(lag.phase.seconds)}. That left ${lag.q} inside. At ${rate(flat.done)} each way, new work replaced every task that finished. With Drain, the time to clear the inside queue was ${equation(flat.q, end.done, end.admitted)}. By then ${end.u} were waiting outside.`,
    `容量从每秒 ${warm.cap} 个降到 ${lag.cap} 个，入口却又按每秒 ${lag.admitted} 个放了 ${seconds(lag.phase.seconds)}，里面积了 ${lag.q} 个。进出都是每秒 ${flat.done} 个，做完一个就补进一个。改成先排空后，里面用时 ${equation(flat.q, end.done, end.admitted)}，这时外面已经积了 ${end.u} 个。`)),

  question({
    k: L("OUTSIDE THE GATE", "入口之外"),
    q: L("When the queue empties, who’s still waiting?", "里面排空了，还有谁在等？"),
    set: { ...defaults, rule: "drain" },
    predict: {
      ask: L(`This time Drain starts as soon as the gate notices. During the next ${seconds(drainSeconds)}, ${rate(DEMAND)} arrive and ${rate(CAP - RESERVE)} get in. How many end up outside?`,
        `这次入口一发现机器少了就开始排空。接下来 ${seconds(drainSeconds)}，每秒来 ${DEMAND} 个，放进 ${CAP - RESERVE} 个。最后外面有多少个？`),
      options: [0, buildup, deferred].map(n => L(`${n} tasks`, `${n} 个`)), answer: 2
    },
    try: L("The run starts when the borrowed workers leave. Watch both age curves as the queue drains, then try refusing new work over the limit.",
      "从临时机器撤走时开始。先看排空时两条等待时间曲线怎么走，再试试拒绝超额的新任务。")
  }, [
    { run: LAG, when: atReturn, expect: built,
      say: w => L(`${w.q} are inside and ${w.u} outside. Drain will admit ${rate(w.cap - RESERVE)}. Continue and count how many finish.`,
        `里面有 ${w.q} 个，外面有 ${w.u} 个。接下来每秒放进 ${w.cap - RESERVE} 个。点继续，看一共做完多少个。`),
      says: L("The gate sees 20/s until 16 have queued, then the drain limit is 8/s", "入口仍按 20/s 估计，积到 16 个后改为每秒放 8 个") },
    { run: drainSeconds, when: onEmpty, expect: drained,
      say: w => L(`${w.phase.done} finished, yet ${w.u} are outside. The inside age reads ${seconds(w.oldest)} while the longest wait for a first attempt reached ${seconds(w.first)}. Choose Refuse for new excess.`,
        `做完了 ${w.phase.done} 个，外面还有 ${w.u} 个。队内等待已降到 ${seconds(w.oldest)}，首次执行前最长却等了 ${seconds(w.first)}。把超额的新任务改为“拒绝”。`),
      says: L("Of 64 arrivals, 32 get in and 32 wait outside. 48 finish and first wait hits 2 s", "新来 64 个，放进 32 个，外面等 32 个，做完 48 个，首次等待达 2 秒") },
    { set: { excess: "refuse" }, run: drainSeconds,
      when: (w, _, p) => p.excess === "refuse" && w.phase.seconds === drainSeconds && !w.u && w.phase.lost,
      say: w => L(`The gate served held work first, so it refused ${w.phase.lost} of ${w.phase.seconds * DEMAND} new tasks in ${seconds(w.phase.seconds)}. To accept them all going forward, choose ${FULL} permanent workers and Hold.`,
        `先放行之前在等的任务，这 ${seconds(w.phase.seconds)} 新来的 ${w.phase.seconds * DEMAND} 个里就有 ${w.phase.lost} 个被拒。要接住后续所有任务，把常驻机器调到 ${FULL} 台，再选“在外面等”。`),
      expect: w => w.phase.seconds === 4 && w.phase.u === 32 && w.phase.done === 48 && w.phase.lost === 48 &&
        w.refused === 48 && w.lost === 4 && !w.u && !w.q && w.alerts.loss === "firing",
      says: L("Serving held work first empties both queues at the cost of 48 refusals in 4 s", "先放积压，四秒清空两处队列，代价是拒了 48 个") },
    { set: { permanent: FULL, excess: "hold" }, run: HOLD + KEEP,
      when: (w, _, p) => p.excess === "hold" && w.cap === FULL * RATE && w.refused && !w.u && !w.q && w.phase.seconds === HOLD + KEEP,
      say: w => L(`All ${w.done} arrivals finished this second. The alert cleared, but the ${w.refused} earlier refusals still count as failures.`,
        `这一秒来的 ${w.done} 个都做完了。告警解除了，先前拒掉的 ${w.refused} 个仍然算失败。`),
      expect: w => w.workers === 5 && w.cap === 20 && w.done === 16 && w.admitted === 16 && !w.lost && !w.u && !w.q &&
        w.refused === 48 && w.alerts.loss === "inactive" && w.alerts.age === "inactive",
      says: L("Five workers serve all 16/s with no new losses. The 48 failures remain", "五台每秒做完 16 个，没有新增拒绝，之前 48 个失败仍在") }
  ], (lag, empty, loss, fixed) => L(
    `In ${seconds(empty.phase.seconds)}, ${DEMAND * empty.phase.seconds} arrived and ${empty.phase.admitted} got in, so ${empty.u} waited outside. The GPUs finished ${empty.phase.done} because they also had the original ${lag.q}. Refusing excess cleared the outside line by turning away ${loss.refused} new tasks. With ${fixed.workers} workers, all ${rate(fixed.done)} get through again.`,
    `${seconds(empty.phase.seconds)} 里新来 ${DEMAND * empty.phase.seconds} 个，放进 ${empty.phase.admitted} 个，外面就积了 ${empty.u} 个。算上原有的 ${lag.q} 个，GPU 共做完 ${empty.phase.done} 个。改成拒绝超额任务，外面排空了，却有 ${loss.refused} 个新任务被拒。加到 ${fixed.workers} 台后，每秒来的 ${fixed.done} 个又能全做完了。`)),

  question({
    k: L("SPARE CAPACITY", "富余容量"),
    q: L("How many workers will clear both queues?", "要几台机器才能把两边都清空？"),
    set: { ...defaults },
    predict: {
      ask: L(`${deferred} tasks are waiting upstream and ${rate(DEMAND)} keep arriving. How long will ${FULL} workers take to clear the backlog without refusing anything?`,
        `外面积着 ${deferred} 个任务，每秒还来 ${DEMAND} 个。一个都不拒，${FULL} 台机器要多久才能消化积压？`),
      options: [seconds(deferred / DEMAND), seconds(clearSeconds), L("It stays full", "一直清不空")], answer: 1
    },
    try: L("The borrowed workers have just left. At the first pause choose Drain, then add permanent workers one at a time when prompted. Leave Hold on.",
      "从归还机器时开始。第一次暂停时选“先排空”，再按提示逐台增加常驻机器。超额任务一直选“在外面等”。")
  }, [
    { run: LAG, when: atReturn, expect: built,
      say: w => L(`The delay left ${w.q} inside. Choose Drain now so the gate admits ${rate(w.cap - RESERVE)} while the GPUs finish ${rate(w.cap)}.`,
        `入口反应慢了，里面积了 ${w.q} 个。现在选“先排空”，每秒放 ${w.cap - RESERVE} 个，GPU 做完 ${w.cap} 个。`),
      says: L("The delay leaves 16 waiting for the 12/s pool", "反应延迟留下 16 个，容量 12/s") },
    { set: { rule: "drain" }, run: drainSeconds, when: onEmpty, expect: drained,
      say: w => L(`${w.u} are outside and the oldest has waited ${seconds(w.upAge)}. Set permanent workers to ${LEVEL} so capacity reaches ${rate(DEMAND)}.`,
        `外面还有 ${w.u} 个，最早的等了 ${seconds(w.upAge)}。把常驻机器调到 ${LEVEL} 台，容量就有每秒 ${DEMAND} 个。`),
      says: L("After 4 s, 32 are outside and the oldest has waited 2 s", "四秒后外面有 32 个，最早已等 2 秒") },
    { set: { permanent: LEVEL }, run: LAG,
      when: w => w.workers === LEVEL && w.phase.seconds === LAG && !w.q && w.u && w.u === w.phase.u,
      say: w => L(`${w.done} finished and ${DEMAND} arrived this second, so ${w.u} still wait. With ${FULL} permanent workers, ${equation(w.u, FULL * RATE, DEMAND)}. Try it now.`,
        `这一秒做完 ${w.done} 个，又来 ${DEMAND} 个，外面还是 ${w.u} 个。换成 ${FULL} 台，排空要 ${equation(w.u, FULL * RATE, DEMAND)}。调到 ${FULL} 台试试。`),
      expect: w => w.workers === 4 && w.cap === 16 && w.done === 16 && w.phase.u === 32 && w.u === 32 && !w.q &&
        w.first === 2 && w.alerts.age === "firing" && !isFinite(drainTime(w.u, w.cap, DEMAND)) && drainTime(w.u, FULL * RATE, DEMAND) === 8,
      says: L("16/s leaves 32 waiting, SlowStart fires and 20/s would clear them in 8 s", "每秒做 16 个仍积 32 个，开工过迟告警触发，20/s 则需 8 秒") },
    { set: { permanent: FULL }, run: clearSeconds,
      when: w => w.workers === FULL && w.phase.u && !w.q && !w.u && !w.refused,
      say: w => L(`In ${seconds(w.phase.seconds)} the GPUs finished ${w.phase.done} tasks while ${w.phase.seconds * DEMAND} arrived. That cleared all ${w.phase.u} held tasks with ${w.refused} refusals.`,
        `${seconds(w.phase.seconds)} 里，GPU 做完 ${w.phase.done} 个，新来 ${w.phase.seconds * DEMAND} 个，外面积的 ${w.phase.u} 个全清完了，拒绝 ${w.refused} 个。`),
      expect: w => w.workers === 5 && w.cap === 20 && w.done === 20 && w.phase.seconds === 8 && w.phase.u === 32 &&
        w.phase.done === 160 && w.phase.seconds * DEMAND === 128 && w.outside === 4 && !w.u && !w.q && !w.refused &&
        w.first === .25 && w.alerts.age === "inactive" && w.alerts.loss === "inactive",
      says: L("At 20/s, 160 completions cover 128 arrivals plus all 32 held in exactly 8 s", "20/s 跑满八秒，做完新来的 128 个和积压的 32 个，共 160 个") }
  ], (lag, empty, level, end) => L(
    `${level.workers} workers finish ${rate(level.done)}, exactly what arrives. That keeps ${level.u} waiting even as individual tasks finish. With ${end.workers} workers, ${rate(end.cap - DEMAND)} goes toward the backlog, so ${equation(empty.u, end.cap, DEMAND)}. Both queues empty without a refusal.`,
    `${level.workers} 台每秒做完 ${level.done} 个，正好赶上新来的。虽然一直有任务做完，外面总有 ${level.u} 个在等。加到 ${end.workers} 台，每秒能多做 ${end.cap - DEMAND} 个，排空用时 ${equation(empty.u, end.cap, DEMAND)}。两边都清空了，一个也没拒。`))
];

// The shared runtime starts paused with reduced motion. The same checked
// windows provide a static end state and the intervening steps in this figure.
function extra(el, { W, P }) {
  if (!W) {
    delete el.dataset.peaks;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) { el.replaceChildren(); return; }
    const q = questions.find(q => Object.keys(defaults).every(k => q.set[k] === P[k])) || questions[2];
    const rows = q.snapshots.map(w => `<tr><td>${seconds(w.t)}</td><td>${w.admitted} → ${w.done}</td><td>${w.q} / ${w.u}</td><td>${w.refused}</td></tr>`);
    el.innerHTML = `<style>#scenario:has(.pick) ~ .console #extra{display:none}</style>
      <div class="cap">${q.q}</div><table><thead><tr><th>${L("Time", "时间")}</th><th>${L("In → out /s", "每秒进 → 出")}</th>
      <th>${L("In / outside", "内 / 外")}</th><th>${L("Refused so far", "累计拒绝")}</th></tr></thead><tbody>${rows.join("")}</tbody></table>
      <p>${q.ans()}</p>`;
    return;
  }
  const { peakQ, peakU } = W;
  if (!peakQ && !peakU) { el.replaceChildren(); return; }
  const excess = W.blocked + W.lost;
  const key = peakQ + "/" + peakU + "/" + excess;
  if (el.dataset.peaks === key) return;
  el.dataset.peaks = key;
  // Keep the arithmetic visible after the last task leaves. The reference
  // rates are the episode's two choices at each peak, not a forecast.
  const cells = (label, math) => `<td style="width:50%;vertical-align:top"><b>${label}</b><br><span style="font-family:ui-monospace,monospace">${math}</span></td>`;
  const row = (title, left, right) => `<tr><th colspan="2" style="text-align:left;padding:8px 6px;background:var(--panel)">${title}</th></tr><tr>${left}${right}</tr>`;
  const inside = peakQ ? row(L(`Inside peak · ${peakQ} tasks · ${BASE} workers`, `队内峰值 ${peakQ} 个 · ${BASE} 台机器`),
    cells(MATCH, equation(peakQ, CAP, CAP)), cells(DRAIN, equation(peakQ, CAP, CAP - RESERVE))) : "";
  const worker = n => cells(L(`${n} workers`, `${n} 台机器`), equation(peakU, n * RATE, DEMAND));
  const outside = peakU ? row(L(`Upstream peak · ${peakU} tasks · ${rate(DEMAND)} arriving`, `入口外峰值 ${peakU} 个 · 每秒新来 ${DEMAND} 个`),
    worker(LEVEL), worker(FULL)) : "";
  const choice = excess ? row(L("New work over the limit this second", "这一秒超出上限的新任务"),
    cells(WAIT, L(`${excess} join the line`, `${excess} 个排到队尾`)),
    cells(REFUSE, L(`${excess} fail on arrival`, `${excess} 个当场被拒`))) : "";
  const title = L("HOW LONG TO CLEAR EACH PEAK?", "各自从峰值排空要多久？");
  const caption = L("Compare the same backlog at fixed rates. The upstream calculation assumes the inside queue is empty and every task must run.",
    "用同一批积压比较两种固定速率。算入口外的时间时，假定里面已经排空，所有任务都得做完。");
  el.innerHTML = `<div class="cap">${title}</div><table style="table-layout:fixed" aria-label="${title}"><tbody>${inside}${outside}${choice}</tbody></table><div class="hint">${caption}</div>`;
}


const CONSOLE = {
  window: 1, span: SPAN, recent: 1, speeds: [1, 2, 4], speed: 1, slow: 2,
  controls, panels, alerts, questions, makeSim, result, logs, traces, extra,
  summary: windows => ({ ...windows[windows.length - 1] }),
  sample: w => ({ q: w.q, u: w.u, admitted: w.admitted, done: w.done, lost: w.lost, oldest: w.oldest, first: w.first }),
  lede: L(`You’re on call when the borrowed GPU workers leave. You can change how much work gets in, decide where the excess goes and add permanent workers. Each worker finishes ${RATE} tasks a second, and ${DEMAND} new tasks arrive every second. When can you call the incident over?`,
    `你值班时，借来的 GPU 机器撤走了。你能调整入口放行的速度、决定超额任务怎么处理，也能加常驻机器。每台机器每秒做完 ${RATE} 个任务，每秒新来 ${DEMAND} 个。什么时候才算恢复？`),
  start: L(`<b>The borrowed workers just left.</b> The gate takes ${seconds(LAG)} to notice. Watch the queue or pick a question to replay the incident with pauses.`,
    `<b>临时机器刚撤走。</b>入口还要过 ${seconds(LAG)} 才会发现。可以直接看队列变化，也可以选一个问题，在关键时刻停下来排查。`),
  mapTitle: L("ADMISSION · LAST SECOND", "准入路径 · 最近一秒"),
  panelTitle: L(`DASHBOARD · LAST ${SPAN} s`, `监控面板 · 最近 ${SPAN} 秒`),
  map: {
    nodes: [
      { id: "admit", x: .16, y: .24, label: L("Gate", "入口"), color: "blue" },
      { id: "up", x: .16, y: .76, label: L("Outside", "入口外"), color: "ink-3" },
      { id: "queue", x: .84, y: .24, label: L("Inside", "队列内"), color: "ink-3" },
      { id: "run", x: .84, y: .76, label: L("GPUs", "GPU"), color: "green" }
    ],
    edges: [
      { id: "direct", from: "admit", to: "queue", color: "blue" },
      { id: "held", from: "admit", to: "up", color: "ink-3" },
      { id: "released", from: "up", to: "queue", color: "ink-3", dash: true },
      { id: "served", from: "queue", to: "run", color: "green" }
    ]
  },
  mapText(w) {
    return {
      admit: L(`${DEMAND}/s new\ncap ${w.limit}/s`, `新来 ${DEMAND}/s\n上限 ${w.limit}/s`),
      queue: L(`${fmtN(w.q)}\n${w.oldest} s`, `${fmtN(w.q)} 个\n${w.oldest} 秒`),
      up: L(`${fmtN(w.u)}\n${w.upAge} s`, `${fmtN(w.u)} 个\n${w.upAge} 秒`),
      run: L(`${w.workers} × ${RATE}/s\n${w.cap}/s max`, `${w.workers} × ${RATE}/s\n最多 ${w.cap}/s`),
      direct: rate(w.direct), held: rate(w.blocked), released: rate(w.released), served: rate(w.done)
    };
  },
  traceLegend: [
    ["ink-3", L("waiting outside or inside", "入口外或队内等待"), "queue"],
    ["green", L("GPU work", "GPU 执行")], ["red", L("refused", "被拒")]
  ],
  how: [
    [L("When the workers leave", "临时机器撤走时"),
      L(`The ${BASE} permanent workers can finish ${rate(CAP)}. While ${LOAN} borrowed workers help, capacity rises to ${rate(FULL * RATE)}. For ${seconds(LAG)} after they leave the gate still uses that higher limit, so ${buildup} tasks pile up.`,
        `${BASE} 台常驻机器每秒能做完 ${CAP} 个。借来 ${LOAN} 台后，每秒能做完 ${FULL * RATE} 个。归还后，入口又沿用旧上限 ${seconds(LAG)}，里面就积了 ${buildup} 个。`)],
    [L("Why the count stays flat", "为什么队列不再变短"),
      L(`When ${rate(CAP)} get in and ${rate(CAP)} finish, every departure makes room for a new task. Letting in ${rate(CAP - RESERVE)} frees ${rate(RESERVE)} for the backlog, so the inside queue clears in ${seconds(drainSeconds)}.`,
        `每秒放进 ${CAP} 个、做完 ${CAP} 个，做完一个就补上一个。每秒只放进 ${CAP - RESERVE} 个，就能多消化 ${RESERVE} 个积压，${seconds(drainSeconds)} 后里面排空。`)],
    [L("Where the wait goes", "等在哪里"),
      L(`The solid line measures the oldest wait since admission among tasks still inside. The dashed line measures the longest wait among tasks starting this second, all the way from arrival. It includes time outside, so it can rise while the inside queue shrinks.`,
        `等待时间图里，实线看还在队内的任务，从放行算起，最早的等了多久。虚线看这一秒首次开工的任务，从到达算起，最长等了多久。虚线算上了在外面等的时间，里面的队列越短，它反而可能越高。`)],
    [L("When both queues clear", "什么时候两边都能排空"),
      L(`Held tasks go first. If the gate refuses new excess, the wait can disappear because work was lost. To finish everything, ${LEVEL} workers can keep up with arrivals, but it takes ${FULL} to clear ${deferred} held tasks in ${seconds(clearSeconds)}.`,
        `已经在外面等的任务优先放行。要是拒绝超额的新任务，队伍虽然短了，却有任务没做。要把活全做完，${LEVEL} 台只能跟上新来的速度，${FULL} 台才能在 ${seconds(clearSeconds)} 内清完积下的 ${deferred} 个。`)],
    [L("When to expect a page", "告警什么时候响"),
      L(`An alert goes pending on the first breach, fires after ${HOLD} consecutive windows and stays on for ${KEEP} more window after the condition clears. The depth threshold is one second of work for the permanent pool at its original size.`,
        `第一次越线时告警进入待定，连续 ${HOLD} 个窗口都越线才触发，恢复后再保持 ${KEEP} 个窗口。队内积压的告警线取原来常驻机器一秒的工作量。`)],
    [L("Whose trace you see", "抽哪几条追踪"),
      L(`Logs group identical messages. Of the tasks that finished or were refused this second, the console shows the longest and median waits for completed work, plus a refusal or the shortest wait. Follow replays the longest wait at half speed while the panels pause.`,
        `同一条日志合并计数。每秒从做完或被拒的任务里，选出做完的任务中等待最久的和排在中间的，再选一条被拒的，没有就选等待最短的。点跟踪，面板暂停，等待最久的那条以半速回放。`)]
  ],
  fine: L(`The rates and feedback delay come from this episode’s simulated incident. Equal tasks arrive in groups of ${DEMAND / RATE} every ${MS} ms and run for ${MS} ms in arrival order. The age measurements follow the AWS Builders’ Library article “Avoiding insurmountable queue backlogs.” The alert thresholds and hold times are examples using Prometheus alerting rules. This replay samples once a second. Grafana’s Prometheus data source defaults to a 15 s scrape interval, so a real dashboard can show the change later.`,
    `速率和反馈延迟沿用本集的模拟故障。任务等大，每 ${MS} ms 来 ${DEMAND / RATE} 个，按到达顺序执行，每个耗时 ${MS} ms。等待时间的量法参考 AWS Builders’ Library 的《Avoiding insurmountable queue backlogs》。告警沿用 Prometheus 的规则，阈值和持续时间是本例设定。这里每秒采一次，Grafana 的 Prometheus 数据源默认抓取间隔是 15 秒，线上可能更晚才看出变化。`)
};

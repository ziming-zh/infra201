/* One hour from the talk. Rates are thousands of tokens per minute. The clock
   passed to the lab kit is in seconds. The two jobs learn equally per token. */
const HOUR = 60, STARTUP = 6, BASE = 100, FAST = 120;
const TARGET = BASE * (HOUR - STARTUP), NEED = TARGET / FAST, BUDGET = HOUR - NEED;
const GAIN = Math.round(100 * (FAST / BASE - 1));
const LONG = 24, SHORT = 6, RESTORE = 12, SEED = 3, RUNS = 256;
const RESTORES = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16];

// Same verified path as checkpoint-commit, with equal shard speeds. As in the
// talk, neglect the host copy pause. The state dates from capture, not commit.
const BILLIONS = 70, BYTES = 14, SIZE = BILLIONS * 1e9 * BYTES, NODES = 8, GPUS = 64;
const STORE = 10 * GB, NODE_BW = 6 * GB, HOST_BW = 32 * GB;
const COPY = SIZE / GPUS / HOST_BW;
const WRITE = SIZE / Math.min(NODES * NODE_BW, STORE);
const VERIFY = SIZE / Math.min(NODES * NODE_BW, 2 * STORE);
const PUBLISH = 1, WINDOW = WRITE + VERIFY + PUBLISH;
const commitAt = m => m * 60 + WINDOW;
const failureAt = seed => 1 + Math.floor(makeRng(seed)() * (NEED - 1));
const EXAMPLE = failureAt(SEED);
const mins = m => L(`${m} min`, `${m} 分钟`);
const tokens = k => L(`${(k / 1000).toFixed(k % 100 ? 2 : 1)}M`, `${+(k / 10).toFixed(1)} 万`);
const rate = k => L(`${k}k/min`, `${k / 10} 万/分`);
const changePct = k => (Math.abs(k - TARGET) * 100 / TARGET).toFixed(1);

// The first member of the fixed cohort is the episode's example. Changing
// the selected failure moves only the inspection point, never the cohort.
function incident(every, fail, restore) {
  const copies = [];
  for (let m = every; m < fail; m += every) copies.push(m);
  const save = safeMinute(every, fail * 60);
  const pending = copies.find(m => m > save) || 0;
  const lost = fail - save, resume = fail + restore, loss = lost + restore;
  const kept = HOUR - loss, total = FAST * kept, finish = NEED + loss;
  return { every, fail, restore, copies, save, pending, lost, resume, loss, kept, total, finish };
}
function safeMinute(every, seconds) {
  return every * Math.max(0, Math.floor((seconds - WINDOW) / (every * 60)));
}
function distribution(every, restore) {
  const times = [], counts = new Map();
  for (let i = 0; i < RUNS; i++) {
    const t = incident(every, failureAt(SEED + i), restore).finish;
    times.push(t);
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  return { every, counts, median: pct(times, .5), p90: pct(times, .9),
    wins: times.filter(t => t < HOUR).length, ties: counts.get(HOUR) || 0 };
}
const original = incident(LONG, EXAMPLE, RESTORE);
const TIE = BUDGET - original.lost, QUICK = TIE - 1, TEST = TIE + 1;
const example = { fail: EXAMPLE, restore: RESTORE, every: LONG, stop: 0 };
const resultOf = p => incident(p.every, p.fail, p.restore);

function result(v) {
  const a = v.a;
  if (v.stage === "ready") return {
    head: L("Make your prediction", "先猜一猜"),
    text: L("Choose a stop under “Run to” to start. The clock will wait there until you choose a later stop.", "想好后，在「运行到」里选一个停靠点。模拟会停在那里，选下一个时刻就能继续。") };
  if (v.done) {
    const head = a.total === TARGET ? L("Both loops tie", "两边打平") :
      a.total > TARGET ? L("The faster loop wins", "新方案领先") : L("The faster loop falls behind", "新方案落后");
    const gap = a.total === TARGET ? L("exactly as many as the baseline", "和原方案一样多") :
      a.total > TARGET ? L(`${changePct(a.total)}% more than the baseline`, `比原方案多 ${changePct(a.total)}%`) :
        L(`${changePct(a.total)}% fewer than the baseline`, `比原方案少 ${changePct(a.total)}%`);
    return { head, text: L(`After losing ${a.lost} minutes of updates and spending ${a.restore} on recovery, the new loop keeps ${tokens(a.total)} tokens, ${gap}.`,
      `回滚丢了 ${a.lost} 分钟的更新，恢复又花了 ${a.restore} 分钟。新方案保住 ${tokens(a.total)}个 token，${gap}。`) };
  }
  if (v.failed && !v.resumed) {
    const skipped = a.pending ? L(`The minute ${a.pending} copy never committed. `, `第 ${a.pending} 分钟的快照没能提交。`) : "";
    return { head: L("The failure rolls back training", "故障触发回滚"), cls: "warn", hot: "fail",
      text: skipped + L(`At minute ${a.fail} the loop returns to minute ${a.save}, losing ${a.lost} minutes of updates (${a.lost * FAST}k tokens).`,
        `第 ${a.fail} 分钟出故障，只能退回第 ${a.save} 分钟，丢了 ${a.lost} 分钟的更新（${a.lost * FAST / 10} 万个 token）。`) };
  }
  if (v.resumed) return { head: L("Training resumes", "恢复训练"),
    text: L(`The loop restarts at minute ${a.resume} with ${HOUR - a.resume} minutes left. Rollback and recovery have cost ${a.loss} minutes against a budget of ${BUDGET}.`,
      `第 ${a.resume} 分钟恢复训练，还剩 ${HOUR - a.resume} 分钟。回滚和恢复共花了 ${a.loss} 分钟，打平最多能损失 ${BUDGET} 分钟。`) };
  if (v.safe) return { head: L("The checkpoint is ready", "检查点已提交"),
    text: L(`The minute ${v.safe} snapshot passed verification at ${fmtClock(commitAt(v.safe))}. A failure now would erase everything after minute ${v.safe}.`,
      `第 ${v.safe} 分钟的快照在 ${fmtClock(commitAt(v.safe))} 通过校验。现在出故障，之后的更新都会丢。`) };
  return { head: L("Both loops have an hour", "两边各跑一小时"),
    text: L(`The baseline spends ${STARTUP} minutes starting up and saving. The new loop trains ${GAIN}% faster but will fail at minute ${a.fail}.`,
      `原方案启动和保存共花 ${STARTUP} 分钟。新方案每分钟多跑 ${GAIN}%，但第 ${a.fail} 分钟会出故障。`) };
}

// The kit reads a numeric chart span. Reserve a full hour at the start
// of each trial so the x axis stays put while the playhead moves.
let recordSpan = HOUR * 60;
// The kit owns Pause and Space. A selectable event boundary also lets a
// question hold the model clock indefinitely, without polling or DOM hooks.
function makeSim(p0) {
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let p = p0, a = resultOf(p), rows, offset = 0, clock = 0, lastMinute = 0, end, snapshot;
  const rebuild = () => {
    if (!rows || rows.restore !== p.restore) rows = { restore: p.restore,
      list: [distribution(LONG, p.restore), distribution(SHORT, p.restore)] };
    end = [0, a.fail, a.resume, HOUR][p.stop] * 60;
    recordSpan = (1 + Math.ceil(offset / (HOUR * 60))) * HOUR * 60;
    if (reduced) clock = end;
    snapshot = null;
  };
  rebuild();
  // Publish on two-minute boundaries and at the edges of the rollback and
  // recovery. Sample the same times regardless of the browser's frame rate.
  function published() {
    const edge = clock >= a.resume * 60 ? a.resume : clock >= a.fail * 60 ? a.fail :
      clock >= (a.fail - 1) * 60 ? a.fail - 1 : 0;
    return Math.max(lastMinute, 2 * Math.floor(clock / 120), edge);
  }
  function view() {
    const failed = clock >= a.fail * 60, resumed = clock >= a.resume * 60, done = clock >= HOUR * 60;
    const stage = !p.stop ? "ready" : done ? "done" : resumed ? "resume" : failed ? "fail" : "train";
    const safe = safeMinute(a.every, Math.min(clock, a.fail * 60));
    const m = published();
    if (!snapshot || snapshot.m !== m || snapshot.safe !== safe || snapshot.stage !== stage) {
      const prior = snapshot && snapshot.safe === safe && snapshot.stage === stage ? snapshot.verdict : null;
      const training = failed ? a.save + Math.max(0, m - a.resume) : m;
      const b = BASE * Math.max(0, m - STARTUP), n = FAST * training;
      const stats = rows.list.find(row => row.every === p.every);
      snapshot = { a, stage, safe, failed, resumed, done, m, b, n, stats, rows: rows.list, offset,
        held: clock >= end, verdict: null };
      if (done) snapshot.finishes = rows.list.map(row => incident(row.every, a.fail, a.restore).finish);
      snapshot.verdict = prior || result(snapshot);
    }
    return { ...snapshot, minute: clock / 60 };
  }
  return {
    get t() { return offset + published() * 60; },
    advance(sec) { clock = Math.min(end, clock + sec); },
    set(next, id) {
      // A different past needs a fresh pair of jobs. Keep earlier trials on
      // the shared chart. Future changes can still use the current timeline.
      const replay = id === "stop" ? next.stop < p.stop :
        id === "every" ? clock >= Math.min(next.every, p.every) * 60 :
        id === "fail" ? clock >= Math.min(next.fail, p.fail) * 60 :
        clock >= Math.min(a.resume, next.fail + next.restore) * 60;
      lastMinute = published();
      if (replay) { offset += lastMinute * 60; clock = 0; lastMinute = 0; }
      p = next; a = resultOf(p); rebuild();
    },
    view
  };
}

const hourCheck = (v, restore, total, finish, gap) => v.done && v.held && v.a.restore === restore &&
  v.a.save === 24 && v.a.lost === 8 && v.a.loss === 8 + restore && v.a.finish === finish &&
  v.n === total && v.b === 5400 && v.a.total === v.n && BUDGET === 15 && NEED === 45 &&
  changePct(v.n) === gap && v.finishes.every(t => t === finish);
const runTo = (stop, expect, says, then) => ({ set: { stop }, run: HOUR * 60, expect, says, then });
const predict = (then) => ({ run: 60, expect: v => v.stage === "ready" && v.minute === 0 && v.held &&
  v.a.fail === 32 && v.a.every === 24 && GAIN === 20 && BASE === 100 && FAST === 120,
  says: L("The clock waits for a prediction", "预测前时钟停在起点"), then });
const questions = [
  {
    k: L("ONE FAILURE", "一次故障"),
    q: L(`When the job fails at minute ${EXAMPLE}, how much work disappears?`, `第 ${EXAMPLE} 分钟出故障，会丢掉多少训练进度？`),
    set: example,
    try: L(`Guess first. Does it lose ${original.lost}, ${RESTORE} or ${original.loss} minutes of updates? Under “Run to”, choose Failure, then Resume, then Hour end. Watch which part turns red and where training starts again.`,
      `先猜一猜，丢掉的更新相当于 ${original.lost}、${RESTORE} 还是 ${original.loss} 分钟的训练？在「运行到」里依次选「故障」「恢复训练」「一小时结束」，看哪段变红，训练又从哪里接着跑。`),
    ans: () => L(`The checkpoint holds the first ${original.save} minutes, so the failure at minute ${EXAMPLE} erases ${original.lost} minutes of updates. Recovery takes another ${RESTORE} minutes. From minute ${original.resume} there are ${HOUR - original.resume} minutes left, so only ${original.kept} minutes count. The new loop keeps ${tokens(original.total)} tokens against ${tokens(TARGET)}, a shortfall of ${changePct(original.total)}%.`,
      `检查点保住了前 ${original.save} 分钟。第 ${EXAMPLE} 分钟出故障，丢掉 ${original.lost} 分钟的更新，恢复又花 ${RESTORE} 分钟。第 ${original.resume} 分钟重新开跑，还剩 ${HOUR - original.resume} 分钟，合起来保住 ${original.kept} 分钟。新方案留下 ${tokens(original.total)}个 token，原方案留下 ${tokens(TARGET)}个，少了 ${changePct(original.total)}%。`),
    checks: [predict(
      runTo(1, v => v.held && v.minute === 32 && v.failed && !v.resumed && v.safe === 24 && v.n === 2880 &&
        v.a.lost === 8 && v.a.lost * FAST === 960 && commitAt(v.safe) === 1588,
        L("The rollback erases 960k tokens", "回滚丢掉 96 万个 token"),
      runTo(2, v => v.held && v.minute === 44 && v.resumed && v.n === 2880 && v.a.restore === 12 &&
        HOUR - v.minute === 16 && v.a.loss === 20 && BUDGET === 15,
        L("Recovery leaves 16 minutes", "恢复后还剩 16 分钟"),
      runTo(3, v => hourCheck(v, 12, 4800, 65, "11.1") && v.a.kept === 40 && v.stats.wins === 15 && v.stats.ties === 18,
        L("The new loop keeps 11.1% fewer tokens", "新方案少保留 11.1%")))))]
  },
  {
    k: L("THE LOSS BUDGET", "损失预算"),
    q: L("How short must recovery be to catch up?", "恢复时间要缩短到多久才能追平？"),
    set: { ...example, restore: TIE },
    try: L(`With a ${TIE}-minute recovery, will the new loop finish behind, tie or win? Choose Hour end, then cut recovery to ${QUICK} minutes and watch the next hour.`,
      `恢复用 ${TIE} 分钟，新方案会落后、打平还是领先？选「一小时结束」，再把恢复时间缩到 ${QUICK} 分钟，看下一轮结果。`),
    ans: () => {
      const tie = incident(LONG, EXAMPLE, TIE), win = incident(LONG, EXAMPLE, QUICK);
      return L(`At ${FAST}k tokens per minute, the new loop needs ${NEED} minutes to match ${tokens(TARGET)} tokens. That leaves ${BUDGET} minutes for losses. The rollback takes ${tie.lost} of them, so a ${TIE}-minute recovery gives a tie. At ${QUICK} minutes it reaches the target at minute ${win.finish} and ends the hour with ${tokens(win.total)} tokens.`,
        `按每分钟 ${FAST / 10} 万个 token 算，追平 ${tokens(TARGET)}个需要 ${NEED} 分钟，最多能损失 ${BUDGET} 分钟。回滚已经用掉 ${tie.lost} 分钟，恢复用 ${TIE} 分钟正好打平。缩到 ${QUICK} 分钟，第 ${win.finish} 分钟就达标，一小时能保住 ${tokens(win.total)}个 token。`);
    },
    checks: [predict(runTo(3, v => hourCheck(v, 7, 5400, 60, "0.0") && v.a.kept === 45 && v.a.loss === BUDGET &&
      v.stats.wins === 79 && v.stats.ties === 11,
      L("Seven minutes gives a tie", "恢复用 7 分钟打平"),
      { set: { restore: QUICK }, run: HOUR * 60, expect: v => hourCheck(v, 6, 5520, 59, "2.2") && v.a.loss === 14 &&
        v.stats.wins === 90 && v.stats.ties === 14,
        says: L("A minute less wins by 120k tokens", "再省 1 分钟就多保留 12 万个 token") }))]
  },
  {
    k: L("MANY FAILURE TIMES", "换一批故障时刻"),
    q: L("Can more frequent saves help even if this run looks the same?", "这次结果没变，存得更勤还有用吗？"),
    set: { ...example, restore: TEST },
    try: L(`With ${TEST} minutes to recover, guess how many of ${RUNS} runs beat the baseline if you save every ${SHORT} minutes. None, a minority or a majority? Choose Hour end, then switch from ${LONG} to ${SHORT} minutes. Compare the dots with the two distributions.`,
      `恢复要 ${TEST} 分钟。如果每 ${SHORT} 分钟存一次，${RUNS} 次里能跑赢原方案的是零次、少数还是多数？选「一小时结束」，再把保存间隔从 ${LONG} 分钟改成 ${SHORT} 分钟。对照圆点和两排分布看。`),
    ans: () => {
      const a = incident(SHORT, EXAMPLE, TEST), b = distribution(LONG, TEST), n = distribution(SHORT, TEST);
      return L(`The minute ${a.pending} copy would commit at ${fmtClock(commitAt(a.pending))}, after the failure. Both schedules fall back to minute ${a.save} and reach ${tokens(TARGET)} tokens in ${a.finish} minutes. Across the same ${RUNS} failure times, more frequent saves cut the median from ${b.median} to ${n.median} minutes. Wins rise from ${b.wins} to ${n.wins}, a majority.`,
        `第 ${a.pending} 分钟的快照要到 ${fmtClock(commitAt(a.pending))} 才能提交，故障先来了。两种间隔都得退回第 ${a.save} 分钟，都要 ${a.finish} 分钟才能保住 ${tokens(TARGET)}个 token。换成同一组 ${RUNS} 次故障，存得更勤把完成时间中位数从 ${b.median} 分钟降到 ${n.median} 分钟，跑赢原方案的从 ${b.wins} 次增至 ${n.wins} 次，超过一半。`);
    },
    checks: [predict(runTo(3, v => hourCheck(v, 8, 5280, 61, "2.2") && RUNS === 256 &&
      v.stats.median === 64 && v.stats.p90 === 74 && v.stats.wins === 68 && v.stats.ties === 11,
      L("Saving every 24 minutes wins 68 times", "每 24 分钟保存，赢 68 次"),
      { set: { every: SHORT }, run: HOUR * 60, expect: v => hourCheck(v, 8, 5280, 61, "2.2") &&
        v.a.every === 6 && v.a.pending === 30 && commitAt(v.a.pending) === 1948 && WINDOW === 148 &&
        v.stats.median === 58 && v.stats.p90 === 61 && v.stats.wins === 173 && v.stats.ties === 38 && v.stats.wins > RUNS / 2,
        says: L("The same rollback, but 173 wins", "这次回滚相同，换一批故障能赢 173 次") }))]
  }
];

// One shared minute scale for the two lanes. Keep the numbers above the
// lanes, since the shortest loss can be narrower than one character.
function draw(g, w, h, C, v, p, K) {
  const a = v.a, small = w < 480, pad = 6, width = w - 2 * pad;
  const x = m => pad + width * m / HOUR;
  const label = (s, left, y, max, align = "left", color = C.ink, weight = 600) => {
    g.font = `${weight} ${small ? 11 : 13}px Inter,system-ui,sans-serif`;
    g.fillStyle = color; g.textAlign = align;
    g.fillText(K.clip(g, s, max), left, y);
  };
  const pair = (s, t, y, split = .5) => {
    label(s, pad, y, width * split - 4);
    label(t, w - pad, y, width * (1 - split) - 4, "right", C.ink2);
  };
  const line = (from, y0, to, y1, color, thick = 1) => {
    g.strokeStyle = color; g.lineWidth = thick; g.beginPath();
    g.moveTo(from, y0); g.lineTo(to, y1); g.stroke();
  };
  const block = (left, right, y, height, color) => {
    if (right > left) { g.fillStyle = color; g.fillRect(left, y, right - left, height); }
  };
  const ticks = (values, X, y) => values.forEach((m, i) => {
    line(X(m), y, X(m), y + 4, C.line2);
    const last = i === values.length - 1;
    label(last ? mins(m) : String(m), X(m), y + 18, width / (values.length - 1),
      i === 0 ? "left" : last ? "right" : "center", C.ink3);
  });
  const lane = (lo, hi, y, color) => block(x(lo), x(hi), y, 24, color);
  const progress = (m, k) => L(`${m} min · ${tokens(k)} tokens`, `${m} 分 · ${tokens(k)} token`);
  pair(L(`Baseline · ${rate(BASE)}`, `原方案 · ${rate(BASE)}`), progress(HOUR - STARTUP, TARGET), 15, .48);
  lane(0, STARTUP, 24, C.ink3); lane(STARTUP, HOUR, 24, C.blue);
  pair(L(`New loop · ${rate(FAST)}`, `新方案 · ${rate(FAST)}`),
    progress(v.n / FAST, v.n), 73, .48);
  lane(0, HOUR, 84, C.fill);
  lane(0, v.minute, 84, C.orange);
  if (v.failed) {
    lane(a.save, a.fail, 84, C.red);
    lane(a.fail, Math.min(v.minute, a.resume), 84, C.ink3);
    for (let u = x(a.save); u + 6 <= x(a.fail); u += 9) line(u, 106, u + 6, 86, C.redSoft, 1.5);
  }
  for (const m of a.copies) {
    if (m > v.minute) continue;
    if (m <= v.safe) line(x(m), 80, x(m), 112, C.ink, 2);
    else {
      g.setLineDash([3, 3]); line(x(m), 80, x(m), 112, C.ink, 1.5); g.setLineDash([]);
    }
  }
  if (!v.held) {
    line(x(v.minute), 79, x(v.minute), 113, C.paper, 4);
    line(x(v.minute), 79, x(v.minute), 113, C.ink, 2);
  }
  ticks([0, 15, 30, 45, HOUR], x, 115);
  const state = v.failed ?
    L(`Rollback ${a.fail} → ${a.save} · recovery ${a.fail} → ${a.resume}`, `回滚 ${a.fail} → ${a.save} · 恢复 ${a.fail} → ${a.resume}`) :
    L(`Save every ${a.every} min · failure at minute ${a.fail}`, `每 ${a.every} 分钟保存 · 第 ${a.fail} 分钟故障`);
  label(state, pad, 159, width);
  line(pad, 176, w - pad, 176, C.line2);

  if (!v.done) {
    // Show why a snapshot may still be unsafe. No motion on this ruler.
    const X = s => pad + width * s / WINDOW;
    label(L("When can a snapshot survive a failure?", "快照什么时候才能用来恢复？"), pad, 205, width);
    pair(L(`Write · ${WRITE} s`, `写入 · ${WRITE} 秒`), L(`Read back · ${VERIFY} s`, `读回校验 · ${VERIFY} 秒`), 234);
    block(X(0), X(WRITE), 244, 20, C.ink3);
    block(X(WRITE), X(WRITE + VERIFY), 244, 20, C.line2);
    block(X(WRITE + VERIFY), X(WINDOW), 244, 20, C.ink);
    pair(L("Capture", "拍快照"), L(`Commit after ${WINDOW} s`, `${WINDOW} 秒后提交`), 284);
    const note = v.failed && a.pending ?
      L(`Minute ${a.pending} copy · too late at ${fmtClock(commitAt(a.pending))}`, `第 ${a.pending} 分钟的快照要到 ${fmtClock(commitAt(a.pending))} 才能提交，晚了`) :
      L(`All shards must pass. Publishing takes ${PUBLISH} s.`, `所有分片都要通过校验，发布清单还要 ${PUBLISH} 秒。`);
    label(note, pad, 313, width, "left", C.ink2);
    label(v.held ? L("Choose a later stop under “Run to”.", "在「运行到」里选下一个停靠点。") :
      L(`At hour end, compare ${RUNS} runs here.`, `一小时结束后，这里会对比 ${RUNS} 次运行。`), pad, 353, width);
    return;
  }

  // One bin per minute. Both strips have the same fixed x and count scales.
  const lo = NEED, hi = Math.ceil((NEED + Math.max(...RESTORES) + LONG + WINDOW / 60) / 15) * 15;
  const dx = width / (hi - lo + 1), X = m => pad + dx * (m - lo + .5);
  const top = niceStep(Math.max(...v.rows.map(r => Math.max(...r.counts.values()))));
  label(L(`Minutes to ${tokens(TARGET)} tokens · ${RUNS} runs`, `达到 ${tokens(TARGET)}个 token 的用时 · ${RUNS} 次`), pad, 197, width);
  label(L(`Bars count runs · dot = yours · blue = ${HOUR} min`, `柱高表示次数 · 圆点代表本次 · 蓝线为 ${HOUR} 分钟`), pad, 216, width, "left", C.ink2);
  v.rows.forEach((row, i) => {
    const y = 280 + i * 68, selected = row.every === a.every;
    const t = v.finishes[i];
    pair(L(`${selected ? "▸ " : ""}Every ${row.every} min · ${t} min`, `${selected ? "▸ " : ""}每 ${row.every} 分钟存 · ${t} 分钟`),
      L(`p50 ${row.median} · p90 ${row.p90}`, `中位 ${row.median} · p90 ${row.p90}`), y - 42, .56);
    line(pad, y, w - pad, y, C.line2);
    line(pad + 22, y - 31, w - pad, y - 31, C.line);
    label(String(top), pad, y - 24, 21, "left", C.ink3);
    for (const [m, count] of row.counts) {
      const left = X(m) - dx / 2;
      block(left + .5, left + dx - .5, y - count / top * 31, count / top * 31, selected ? C.orange : C.ink3);
    }
    line(X(HOUR), y - 35, X(HOUR), y + 1, C.blue, 2);
    g.fillStyle = C.ink; g.strokeStyle = C.paper; g.lineWidth = 1.5;
    g.beginPath(); g.arc(X(t), y - (row.counts.get(t) || 0) / top * 31 - 3, 4, 0, Math.PI * 2); g.fill(); g.stroke();
  });
  ticks([lo, HOUR, HOUR + 15, hi], X, 350);
}

// The lab shell accepts inline content in the lede. Keep the chapter names
// readable even on phones where the flow canvas clips long stage names.
const where = MAP.map(node => {
  const here = HERE.includes(node.id);
  const style = here ? "border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650" :
    "border-color:var(--line-2);background:var(--paper)";
  return `<span style="border:1px solid;border-radius:999px;padding:2px 10px;${style}">${node.label}</span>`;
}).join(" → ");
const LAB = {
  makeSim, questions, enter: "run", speed: 180, speeds: [60, 180, 240], settle: 120,
  lede: L("How much time can you lose to a failure before faster steps stop paying off? In this simulated hour, move the failure, change how often you save, or shorten recovery. The curve marks your changes. When the hour ends, you can see how the same choices work out across many different failure times.",
    "单步提速省下来的时间，够不够补回一次故障的损失？用这一小时的模拟试试。你可以改变故障时刻、保存间隔和恢复用时，曲线会标出每次改动。一小时结束后，再看同样的设置遇到不同故障时刻，结果会怎样。") +
    `<span class="where" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:14px;font-size:12.5px;color:var(--ink-3)">${where}</span>`,
  start: L(`<b>Watch the orange strip.</b> The new loop trains ${GAIN}% faster. Will it still lead after a failure? Pick a question to stop at the events, or let the hour play through.`,
    `<b>看橙色这行。</b>新方案每分钟多跑 ${GAIN}%，出一次故障后还能领先吗？可以让这一小时播完，也可以选上面的问题，停在关键时刻看。`),
  flowTitle: L("NEW LOOP · MINUTES FROM START", "新方案 · 从开跑算起的分钟数"),
  controls: [
    { id: "stop", type: "select", label: L("Run to", "运行到"), short: L("the stopping point", "停靠点"), value: 3,
      options: [
        [0, L("Wait for a prediction", "先预测")], [1, L("Failure", "故障")],
        [2, L("Resume", "恢复训练")], [3, L("Hour end", "一小时结束")] ],
      hint: () => L(`The clock stops here. Choose a later point to continue. Changing the past starts a fresh trial on the same chart.`,
        `时钟会停在这里，选更晚的时刻就能继续。改动过去的条件，会在同一张曲线上另起一轮。`) },
    { id: "every", type: "seg", label: L("Save every", "保存间隔"), short: L("the save interval", "保存间隔"), value: LONG,
      options: [LONG, SHORT].map(m => [m, mins(m)]),
      hint: p => L(`The first save is due at minute ${p.every}. It can protect that work only if the job survives until ${fmtClock(commitAt(p.every))}.`,
        `计划在第 ${p.every} 分钟拍第一份快照。要撑到 ${fmtClock(commitAt(p.every))} 提交后才能用。`) },
    { id: "fail", type: "range", label: L("Failure at", "故障时刻"), short: L("the failure time", "故障时刻"),
      value: EXAMPLE, steps: Array.from({ length: NEED - 1 }, (_, i) => i + 1), fmt: mins,
      hint: () => L(`Only the new loop fails. Move this one failure to inspect a different run. The ${RUNS} comparison runs stay fixed.`,
        `只有新方案出故障。移动故障时刻，可以单看另一次运行。用来比较的 ${RUNS} 次运行保持不变。`) },
    { id: "restore", type: "range", label: L("Recovery time", "恢复用时"), short: L("recovery time", "恢复用时"),
      value: RESTORE, steps: RESTORES, fmt: mins,
      hint: () => L("This includes replacing the worker, loading the checkpoint and warming up. Redoing lost steps takes extra time.",
        "包括替换故障节点、加载检查点和预热。重算丢掉的步骤还要另花时间。") }
  ],
  flow(v) {
    const a = v.a;
    return {
      run: { text: L(`${FAST}k\n/min`, `${FAST / 10} 万\n每分`) },
      copy: { text: L(`every\n${a.every}m`, `每隔\n${a.every} 分`) },
      commit: { text: L(`safe\n${v.safe}m`, `保至\n${v.safe} 分`) },
      fail: { text: L(`at\n${a.fail}m`, `第\n${a.fail} 分`) },
      restore: { text: L(`for\n${a.restore}m`, `用时\n${a.restore} 分`) },
      resume: { text: L(`at\n${a.resume}m`, `第\n${a.resume} 分`) }
    };
  },
  verdict: v => v.verdict,
  metrics(v) {
    const a = v.a;
    return [
      [L("Baseline", "原方案"), tokens(v.b), rate(BASE)],
      [L("New loop", "新方案"), tokens(v.n), rate(FAST)],
      [L("Updates lost", "回滚损失"), v.failed ? mins(a.lost) : "—", v.failed ? L(`${a.fail} − ${a.save} min`, `${a.fail} − ${a.save} 分钟`) : L("At failure", "故障时结算")],
      [L("Time to target", "达标用时"), v.done ? mins(a.finish) : "—", L(`${tokens(TARGET)} tokens`, `${tokens(TARGET)}个 token`)]
    ];
  },
  formula(p, v) {
    const a = v.a, r = v.stats;
    const budget = L(`To tie, the new loop needs ${tokens(TARGET)} ÷ ${rate(FAST)} = ${NEED} min. It can lose ${HOUR} − ${NEED} = ${BUDGET} min.`,
      `打平需要 ${tokens(TARGET)} ÷ ${rate(FAST)} = ${NEED} 分钟，最多能损失 ${HOUR} − ${NEED} = ${BUDGET} 分钟。`);
    if (v.stage === "ready") return L(`The baseline keeps ${HOUR - STARTUP} min × ${rate(BASE)} = ${tokens(TARGET)} tokens.`,
      `原方案保住 ${HOUR - STARTUP} 分钟 × ${rate(BASE)} = ${tokens(TARGET)}个 token。`);
    if (!v.failed) return budget;
    const bill = L(`Rollback and recovery cost ${a.lost} + ${a.restore} = ${a.loss} min.`,
      `回滚加恢复共损失 ${a.lost} + ${a.restore} = ${a.loss} 分钟。`);
    if (!v.done) return budget + "\n" + bill;
    return budget + "\n" + bill + " " + L(`The new loop keeps ${a.kept} min × ${rate(FAST)} = ${tokens(a.total)} tokens.\nSaving every ${a.every} min, it beats the baseline in ${r.wins} of ${RUNS} runs and ties in ${r.ties}.`,
      `新方案保住 ${a.kept} 分钟 × ${rate(FAST)} = ${tokens(a.total)}个 token。\n每 ${a.every} 分钟保存一次，${RUNS} 次运行中有 ${r.wins} 次跑赢原方案，${r.ties} 次打平。`);
  },
  chart: {
    title: L("TRAINING PROGRESS · MILLIONS OF TOKENS", "训练进度 · 百万个 token"),
    every: 60, get span() { return recordSpan; }, max: 4 * niceStep(FAST * HOUR / 4000),
    series: [
      { key: "n", label: L("new loop", "新方案"), color: "orange" },
      { key: "b", label: L("baseline", "原方案"), color: "blue", dash: true } ],
    sample: v => ({ n: v.n / 1000, b: v.b / 1000 }),
    ticks: v => v.failed ? [ [v.offset + v.a.fail * 60, "red"] ] : [],
    tickLabel: L("failure in this trial", "本轮故障")
  },
  zoom: {
    height: 380, draw,
    caption: () => L("WHAT SURVIVES THE HOUR?", "一小时后保住多少训练进度？"),
    note: (p, v) => v.held && !v.done ? L("Waiting · choose a stop", "等待选择停靠点") :
      L(`Minute ${v.m} of ${HOUR}`, `第 ${v.m} 分钟，共 ${HOUR} 分钟`),
    legend: [
      ["blue", L("baseline", "原方案")], ["orange", L("new loop", "新方案")],
      ["red", L("rolled back", "回滚")], ["ink-3", L("startup or recovery", "启动或恢复")],
      ["ink", L("committed snapshot", "已提交的快照"), "line"],
      ["ink", L("uncommitted copy", "未提交的快照"), "line dash"] ]
  },
  probe: v => ({ stop: v.stage, minute: v.minute, saved: v.safe, baseK: v.b, newK: v.n,
    finish: v.done ? v.a.finish : null, wins: v.done ? v.stats.wins : null }),
  how: [
    [L("Set the target", "定下目标"), L(`Both loops train the same model with the same batch. The baseline spends ${STARTUP} minutes starting up and saving, which leaves ${HOUR - STARTUP} minutes at ${rate(BASE)}. Its final checkpoint holds ${tokens(TARGET)} tokens of progress.`,
      `两边的模型和 batch 相同。原方案启动和保存花了 ${STARTUP} 分钟，剩下 ${HOUR - STARTUP} 分钟，每分钟跑 ${BASE / 10} 万个 token。最后的检查点保住 ${tokens(TARGET)}个 token 的进度。`)],
    [L("Check the snapshot", "校验快照"), L(`The new loop trains while each shard goes to storage and comes back for verification. Once every shard passes, the writer publishes a manifest. The solid tick marks when that state was captured, ${WINDOW} seconds before publication.`,
      `新方案在后台把分片写入存储，再读回校验。所有分片都通过后才发布清单。实线标的是拍快照的时刻，比发布早 ${WINDOW} 秒。`)],
    [L("Roll back once", "回滚一次"), L("When the worker fails, the new loop discards every update since its last committed snapshot. If none is ready, it starts over. After recovery it repeats the lost work, so those tokens count once.",
      "节点出故障，新方案退回最近一次已提交的快照。还没有可用的快照就从头开始。恢复后要重算丢掉的更新，这些 token 只算一次。")],
    [L("Vary the failure time", "换个故障时刻"), L(`Each bar counts runs that reach ${tokens(TARGET)} tokens in that many minutes. Both rows use the same scale and the same failures. Dots mark your chosen run. Left of the blue line wins. At least half finish by p50 and at least nine in ten by p90.`,
      `每根柱子表示花这么多分钟达到 ${tokens(TARGET)}个 token 的运行次数。上下两排刻度相同，故障时刻也相同。圆点标出你选的那次，落在蓝线左边就赢了。到中位数所示的时刻，至少一半已完成。到 p90 时，至少九成已完成。`)],
    [L("Read the curve", "看进度曲线"), L("The orange line drops when updates disappear, stays flat through recovery and rises again when training resumes. A change that revises the past starts another trial from zero. Restart clears the record.",
      "橙线在回滚时下跌，恢复期间走平，重新训练后又往上走。改动已经发生的事情，就从零开始下一轮。点「重新开始」可以清空记录。")],
    [L("Check learning quality", "核对训练效果"), L("This comparison assumes each token teaches both models equally well. If that changes, score both on the same held-out data and time them to the same score, including restarts.",
      "这里假设每个 token 带来的训练效果相同。如果效果不同，就用同一份验证集打分，比较达到相同分数的总用时，重启也算在内。")]
  ],
  fine: L(`Simulated case. Rates, startup and the example failure come from the retained-progress episode. Only the new loop fails, once at a uniformly sampled whole minute from 1 to ${NEED - 1} (seeds ${SEED}–${SEED + RUNS - 1}). Each run continues without another failure until it reaches the target. We count the final state immediately and model only the periodic saves before the failure. As in the checkpoint-commit episode, a ${BILLIONS}B model saves ${SIZE / GB} GB across ${NODES} nodes. Mixed-precision Adam uses ${BYTES} bytes per parameter excluding gradients (Rajbhandari et al., ZeRO, 2020). We neglect the ${fmtT(COPY)} host copy across ${GPUS} GPUs at ${HOST_BW / GB} GB/s each. We assume equal shards, ${STORE / GB} GB/s shared writes, ${2 * STORE / GB} GB/s reads and ${PUBLISH} s to publish. Recovery times are illustrative.`,
    `模拟案例。训练速度、启动用时和示例故障来自本集讲解。只有新方案出一次故障，在第 1 至第 ${NEED - 1} 个整分钟之间均匀抽样（种子 ${SEED}–${SEED + RUNS - 1}）。之后一直跑到达标，不再出故障。最终状态直接计入进度，只模拟故障前的定期保存。沿用「检查点提交」一集的设定，${BILLIONS}B 模型在 ${NODES} 个节点上保存 ${SIZE / GB} GB。按 Rajbhandari 等人的 ZeRO 论文（2020），混合精度 Adam 不含梯度时每个参数占 ${BYTES} 字节。${GPUS} 张 GPU 各以 ${HOST_BW / GB} GB/s 复制到主机，忽略这 ${fmtT(COPY)} 的暂停。假设各分片等大，共享写入带宽 ${STORE / GB} GB/s，读取 ${2 * STORE / GB} GB/s，发布清单用 ${PUBLISH} 秒。恢复时间为示例值。`)
};

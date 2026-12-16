/* Time to quality · live simulation. Paired held-out scores from story.js.
   Each row is a fixed trace, so a replay (including a different check schedule)
   uses exactly the same observations, independent of the kit's random seed. */
const TARGET = 80, STRIDE = 10, BASE = 1, NEW = .8, FAST = .7, COST = 2;
const SCORES = [
  [42, 49, 56, 59, 64, 68, 70, 73, 75, 78, 80, 82, 83, 84, 85, 85, 86],
  [42, 49, 55, 59, 63, 67, 69, 70, 71, 72, 74, 76, 78, 80, 81, 82, 83]
];
const EARLY = 5 * STRIDE, COARSE = 2 * STRIDE, HOUR = 3600, EXAMPLES = 50000;
const DEFAULT = { axis: "step", every: STRIDE, dt: NEW, evalTime: 0 };
const CLOCK = { ...DEFAULT, axis: "hour" }, SPARSE = { ...CLOCK, every: COARSE };
const seconds = x => L(`${x} s`, `${x} 秒`);
const steps = n => L(`${n} steps`, `${n} 步`);
const saving = dt => Math.round(100 * (1 - dt / BASE));
const last = a => a[a.length - 1];
const byStep = (run, step) => run.find(c => c.step === step);
const passed = c => c.score >= TARGET;
const hours = t => L(`${(t / HOUR).toFixed(4)} h`, `${(t / HOUR).toFixed(4)} 小时`);

// Step zero is the common starting score. Only scheduled evaluations can stop training.
// Time includes the evaluation that returns the first passing score.
function schedule(p, index) {
  const dt = index ? p.dt : BASE, points = [];
  for (let step = 0; step < SCORES[index].length * STRIDE; step += p.every) {
    const score = SCORES[index][step / STRIDE], checks = step / p.every;
    const train = Math.round(step * dt), wait = checks * p.evalTime;
    points.push({ step, score, checks, train, wait, t: train + wait });
    if (score >= TARGET) break;
  }
  return points;
}

function comparison(p) {
  const left = schedule(p, 0), right = schedule(p, 1);
  const a = last(left), b = last(right), prev = right[right.length - 2];
  return { left, right, a, b, prev, gap: b.t - a.t, extra: b.step - a.step,
    budget: a.t / p.dt, end: Math.max(a.t, b.t), first: Math.min(a.t, b.t) };
}

// A single clock reveals completed checks in order. The display holds cost no
// training time. At the default 8× they leave four seconds to read each pause.
const HOLD = 32;
function makeSim(initial) {
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let p = initial, pair, origin = 0, elapsed, hold, stops, snapshot;
  function start() {
    pair = comparison(p);
    elapsed = reduced ? pair.end : 0;
    hold = reduced ? 0 : HOLD;
    const trial = byStep(pair.left, EARLY);
    stops = trial ? [trial.t, pair.first] : [pair.first];
    refresh();
  }
  function refresh() {
    const left = pair.left.filter(c => c.t <= elapsed), right = pair.right.filter(c => c.t <= elapsed);
    const a = last(left), b = last(right), done = passed(a) && passed(b);
    const common = Math.min(a.step, b.step);
    const phase = done ? "done" : passed(a) || passed(b) ? "first"
      : !hold ? "training" : common === EARLY ? "trial" : "predict";
    const v = { left, right, a, b, phase, done, common, holding: hold > 0, axis: p.axis, origin,
      ca: byStep(left, common), cb: byStep(right, common), gap: done ? b.t - a.t : null,
      budget: passed(a) && !p.evalTime ? a.t / p.dt : null };
    if (done) {
      v.saved = a.t - v.cb.t;
      v.spent = b.t - v.cb.t;
    }
    v.result = result(v, p);
    v.lines = arithmetic(v, p);
    snapshot = v;
  }
  function advance(sec) {
    if (snapshot.done) return;
    while (sec > 0 && elapsed < pair.end) {
      const read = Math.min(sec, hold);
      hold -= read; sec -= read;
      const next = stops.length ? stops[0] : pair.end;
      const delta = Math.min(sec, next - elapsed);
      elapsed += delta; sec -= delta;
      if (elapsed >= next && stops.length) { stops.shift(); hold = HOLD; }
    }
    const due = (all, seen) => seen.length < all.length && all[seen.length].t <= elapsed;
    if (snapshot.holding !== (hold > 0) || due(pair.left, snapshot.left) || due(pair.right, snapshot.right)) refresh();
  }
  start();
  return {
    get t() { return origin + Math.floor(elapsed); },
    advance,
    set(next, id) {
      p = next;
      if (id === "axis") { refresh(); return; }
      // A new condition replays both traces from zero. Keep the kit's record monotone.
      origin += Math.floor(elapsed);
      start();
    },
    view: () => snapshot
  };
}

function result(v, p) {
  const { a, b, ca, cb } = v;
  if (v.done) {
    const d = seconds(Math.abs(v.gap)), extra = b.step - a.step;
    return { head: v.gap > 0 ? L("A passed first", "A 先达标") : L("B passed first", "B 先达标"), cls: "good",
      text: v.gap > 0
        ? L(`B saved ${saving(p.dt)}% per step but needed ${extra} more steps, so it took ${seconds(b.t)} against A’s ${seconds(a.t)} and finished ${d} later.`,
          `B 每步省了 ${saving(p.dt)}% 的时间，却多跑了 ${extra} 步。A 用了 ${seconds(a.t)}，B 用了 ${seconds(b.t)}，晚了 ${d}。`)
        : L(`Even with ${extra} extra steps, B took ${seconds(b.t)} against A’s ${seconds(a.t)}, so it finished ${d} earlier.`,
          `B 虽然多跑了 ${extra} 步，但只用了 ${seconds(b.t)}，比 A 的 ${seconds(a.t)} 早了 ${d}。`) };
  }
  if (passed(a)) {
    const same = byStep(v.right, a.step);
    return { head: L("A reached the target", "A 达标了"),
      text: L(`At step ${a.step}, A scored ${a.score} and B scored ${same.score}. By the time A passed at ${seconds(a.t)}, B’s latest check was step ${b.step} with ${b.score} points.`,
        `同在第 ${a.step} 步，A 得了 ${a.score} 分，B 只有 ${same.score} 分。到 A 达标的 ${seconds(a.t)}，B 最近一次评测在第 ${b.step} 步，得了 ${b.score} 分。`) };
  }
  if (passed(b)) return { head: L("B reached the target", "B 达标了"),
    text: L(`B scored ${b.score} at step ${b.step} after ${seconds(b.t)}, while A’s latest check at step ${a.step} gave it ${a.score} points.`,
      `B 用了 ${seconds(b.t)}，在第 ${b.step} 步拿到 ${b.score} 分。A 最近一次评测在第 ${a.step} 步，得了 ${a.score} 分。`) };
  if (!v.common) return { head: L("Which run will pass first?", "哪边会先达标？"),
    text: L(`Both start at ${a.score} points. A takes ${seconds(BASE)} per step and B takes ${seconds(p.dt)}. Each needs a check at ${TARGET} or above.`,
      `两边起点都是 ${a.score} 分。A 每步 ${seconds(BASE)}，B 每步 ${seconds(p.dt)}，都要等评测拿到至少 ${TARGET} 分才算达标。`) };
  return { head: L("Neither run has passed", "两边都还没达标"),
    text: L(`B got to step ${ca.step} in ${seconds(cb.t)} and A took ${seconds(ca.t)}, but their scores of ${cb.score} and ${ca.score} are both below ${TARGET}.`,
      `跑到第 ${ca.step} 步，B 用了 ${seconds(cb.t)}，A 用了 ${seconds(ca.t)}。B 得了 ${cb.score} 分，A 得了 ${ca.score} 分，都还没到 ${TARGET} 分。`) };
}

function arithmetic(v, p) {
  const line = (name, c, dt) => `${name}   ${c.step} × ${seconds(dt)}` +
    (p.evalTime ? ` + ${c.checks} × ${seconds(p.evalTime)}` : "") + ` = ${seconds(c.t)}`;
  const rows = [line("A", v.a, BASE), line("B", v.b, p.dt)];
  if (v.budget !== null) {
    const n = +v.budget.toFixed(1), op = n === v.budget ? "=" : "≈";
    rows.push(L(`B’s step budget is ${seconds(v.a.t)} ÷ ${seconds(p.dt)} ${op} ${steps(n)}.`,
      `按 A 的用时算，B 能跑 ${seconds(v.a.t)} ÷ ${seconds(p.dt)} ${op} ${steps(n)}。`));
  } else if (p.evalTime) {
    rows.push(L(`Checks so far took ${seconds(v.a.wait)} for A and ${seconds(v.b.wait)} for B.`,
      `到目前为止，评测占了 A 的 ${seconds(v.a.wait)}、B 的 ${seconds(v.b.wait)}。`));
  } else rows.push(L(`Each check covers another ${steps(p.every)}. The clock stops at the first score of ${TARGET} or higher.`,
    `每隔 ${steps(p.every)} 评测一次，第一次达到 ${TARGET} 分就停表。`));
  if (v.done) rows.push(L(`B saved ${seconds(v.saved)} over the first ${steps(v.a.step)}. The remaining ${steps(v.b.step - v.a.step)} took ${seconds(v.spent)}.`,
    `前 ${steps(v.a.step)}，B 省了 ${seconds(v.saved)}。剩下的 ${steps(v.b.step - v.a.step)} 又花了 ${seconds(v.spent)}。`));
  return rows.join("\n");
}

// Answers describe the card's starting experiment and its requested change, even
// if the reader has since moved to other settings.
const ref = comparison(DEFAULT), sparse = comparison(SPARSE);
const fast = comparison({ ...CLOCK, dt: FAST }), paid = comparison({ ...DEFAULT, evalTime: COST });
const earlyA = byStep(ref.left, EARLY), earlyB = byStep(ref.right, EARLY);
const sameB = byStep(ref.right, ref.a.step);
const normalFinish = v => v.done && v.a.step === 100 && v.a.score === 80 && v.a.t === 100 &&
  v.b.step === 130 && v.b.score === 80 && v.b.t === 104 && v.gap === 4 && v.b.step - v.a.step === 30 &&
  v.saved === 20 && v.spent === 24;
const firstPass = v => v.phase === "first" && v.holding && v.a.step === 100 && v.a.score === 80 && v.a.t === 100 &&
  byStep(v.right, 100).score === 74 && v.b.step === 120 && v.b.score === 78 && v.b.t === 96 && v.budget === 125;

const questions = [
  { k: L("A SHORT TRIAL", "短跑测试"), q: L(`If B saves ${saving(NEW)}% per step, who reaches ${TARGET} first?`, `B 每步省时 ${saving(NEW)}%，谁先到 ${TARGET} 分？`),
    set: DEFAULT, speed: 8,
    try: L(`Predict A, B or a tie. When the replay holds at step ${EARLY}, switch the horizontal axis to hours. Do the early times tell you who will pass first?`,
      `先猜 A 先到、B 先到，还是同时到。回放停在第 ${EARLY} 步时，把横轴切到小时。光看这段用时，能判断谁先达标吗？`),
    ans: () => L(`At step ${EARLY}, B took ${seconds(earlyB.t)} to score ${earlyB.score} and A took ${seconds(earlyA.t)} to score ${earlyA.score}. At step ${ref.a.step}, A reached ${TARGET} while B scored ${sameB.score}. B needed ${ref.extra} more steps, so its ${ref.b.step} × ${seconds(NEW)} came to ${seconds(ref.b.t)}. A took ${seconds(ref.a.t)} and finished ${seconds(ref.gap)} earlier.`,
      `第 ${EARLY} 步，B 用了 ${seconds(earlyB.t)}，得了 ${earlyB.score} 分，A 用了 ${seconds(earlyA.t)}，得了 ${earlyA.score} 分。到第 ${ref.a.step} 步，A 已到 ${TARGET} 分，B 却只有 ${sameB.score} 分。B 还得多跑 ${ref.extra} 步，算下来 ${ref.b.step} × ${seconds(NEW)} = ${seconds(ref.b.t)}。A 只用 ${seconds(ref.a.t)}，早了 ${seconds(ref.gap)}。`),
    checks: [{ run: 90, expect: (v,p) => p.axis === "step" && saving(p.dt) === 20 && v.phase === "trial" && v.holding &&
        v.ca.step === 50 && v.cb.step === 50 && v.ca.t === 50 && v.cb.t === 40 && v.ca.score === 68 && v.cb.score === 67,
      says: L("Step 50 took A 50 s for 68 points and B 40 s for 67", "第 50 步 A 用 50 秒得 68 分，B 用 40 秒得 67 分"),
      then: { set: { axis: "hour" }, run: 85, expect: v => v.axis === "hour" && firstPass(v) && hours(v.a.t).includes("0.0278"),
        says: L("At step 100 A scored 80 and B scored 74. A passed at 0.0278 h", "第 100 步 A 得 80 分，B 得 74 分，A 用了 0.0278 小时"),
        then: { run: 30, expect: v => normalFinish(v) && hours(v.b.t).includes("0.0289"),
          says: L("B needed 30 more steps and finished in 104 s (0.0289 h), 4 s later", "B 多跑 30 步，用时 104 秒（0.0289 小时），晚了 4 秒") } } }] },
  { k: L("THE BREAK-EVEN STEP", "持平的那一步"),
    q: L(`Can a check confirm a tie at step ${ref.budget}?`, `到第 ${ref.budget} 步，能靠评测确认两边打平吗？`),
    set: CLOCK, speed: 8,
    try: L(`Before you see the checks, predict what B’s score at that step will show. Is it below ${TARGET}, at least ${TARGET}, or unmeasured? After both pass, try ${seconds(FAST)} per step for B.`,
      `先猜 B 在这一步的评测结果，低于 ${TARGET} 分、至少 ${TARGET} 分，还是没测？等两边都达标，再把 B 每步用时改成 ${seconds(FAST)}。`),
    ans: () => L(`A took ${seconds(ref.a.t)}, enough time for B to take ${ref.budget} steps at ${seconds(NEW)} each. B scored ${ref.prev.score} at step ${ref.prev.step} and ${ref.b.score} at step ${ref.b.step}, so the score in between is unknown. At ${seconds(FAST)} per step the same passing check arrives at ${seconds(fast.b.t)}, beating A by ${seconds(-fast.gap)}.`,
      `A 用了 ${seconds(ref.a.t)}，按 B 每步 ${seconds(NEW)} 算，够跑 ${ref.budget} 步。B 第 ${ref.prev.step} 步得了 ${ref.prev.score} 分，第 ${ref.b.step} 步得了 ${ref.b.score} 分，中间那一步没测过。改成每步 ${seconds(FAST)}，同一次达标评测只要 ${seconds(fast.b.t)} 就能看到，比 A 早 ${seconds(-fast.gap)}。`),
    checks: [{ run: 175, expect: (v,p) => p.dt === .8 && firstPass(v) && !byStep(v.right, 125),
      says: L("100 s buys 125 steps but the last check was 78 at step 120", "100 秒够跑 125 步，最近一次评测在第 120 步，得 78 分"),
      then: { run: 30, expect: v => normalFinish(v) && !byStep(v.right, 125) && v.right[v.right.length - 2].step === 120,
        says: L("B first scores 80 at step 130. No check at 125", "B 第 130 步首次到 80 分，第 125 步没测"),
        then: { set: { dt: FAST }, run: 165, expect: (v,p) => p.dt === .7 && v.holding && v.phase === "first" &&
            v.b.t === 91 && v.b.score === 80 && v.b.step === 130 && v.a.step === 90 && v.a.score === 78,
          says: L("B passes at 91 s while A’s last score is 78 at step 90", "B 在 91 秒达标，A 最近一次评测在第 90 步，得了 78 分"),
          then: { run: 45, expect: v => v.done && v.a.t === 100 &&
              v.b.t === 91 && v.b.step === 130 && v.b.score === 80 && v.gap === -9 && v.origin === 104 && v.saved === 30 && v.spent === 21,
            says: L("At 0.7 s per step B passes at 91 s, 9 s earlier", "B 每步 0.7 秒时，91 秒达标，早了 9 秒") } } } }] },
  { k: L("THE CHECK SCHEDULE", "评测间隔"),
    q: L(`What if you check only every ${steps(COARSE)}?`, `改成每 ${steps(COARSE)} 才评测一次，会怎样？`),
    set: SPARSE, speed: 8,
    try: L(`Predict which finish moves later. Is it A’s, B’s or both? After the replay, switch back to ${steps(STRIDE)}, then allow ${seconds(COST)} for each check.`,
      `先猜谁会更晚确认达标，A、B，还是两边都会？回放结束后，把间隔改回 ${steps(STRIDE)}，再把每次评测耗时调到 ${seconds(COST)}。`),
    ans: () => L(`A still passes at step ${sparse.a.step} in ${seconds(sparse.a.t)}. B skips the check at step ${ref.b.step}, so the next score after ${sparse.prev.score} at step ${sparse.prev.step} is ${sparse.b.score} at step ${sparse.b.step}. That moves B’s finish from ${seconds(ref.b.t)} to ${seconds(sparse.b.t)}. Back on the ${STRIDE}-step schedule, checks costing ${seconds(COST)} each add ${seconds(paid.a.wait)} for A and ${seconds(paid.b.wait)} for B, bringing their times to ${seconds(paid.a.t)} and ${seconds(paid.b.t)}.`,
      `A 仍在第 ${sparse.a.step} 步达标，用时 ${seconds(sparse.a.t)}。B 跳过了第 ${ref.b.step} 步的评测，第 ${sparse.prev.step} 步测出 ${sparse.prev.score} 分后，要等到第 ${sparse.b.step} 步才测到 ${sparse.b.score} 分，达标用时就从 ${seconds(ref.b.t)} 变成 ${seconds(sparse.b.t)}。改回每 ${steps(STRIDE)} 一测，每次用 ${seconds(COST)}，A 和 B 就分别多花 ${seconds(paid.a.wait)} 和 ${seconds(paid.b.wait)}，总用时变成 ${seconds(paid.a.t)} 和 ${seconds(paid.b.t)}。`),
    checks: [{ run: 140, expect: (v,p) => p.every === 20 && firstPass(v),
      says: L("A passes at 100 s. B last scored 78 at step 120", "A 用 100 秒达标，B 最近在第 120 步得 78 分"),
      then: { run: 40, expect: v => v.done && !byStep(v.right, 130) && v.a.t === 100 && v.b.step === 140 &&
          v.b.score === 81 && v.b.t === 112 && v.gap === 12 && v.saved === 20 && v.spent === 32,
        says: L("B skips step 130 and scores 81 at step 140 after 112 s", "B 跳过第 130 步，在第 140 步得 81 分，用时 112 秒"),
        then: { set: { every: STRIDE }, run: 205, expect: (v,p) => p.every === 10 && normalFinish(v),
          says: L("Checking every 10 steps restores 100 s and 104 s", "每 10 步一测，用时回到 100 秒和 104 秒"),
          then: { set: { evalTime: COST }, run: 195, expect: (v,p) => p.evalTime === 2 && v.holding && v.phase === "first" &&
              v.a.t === 120 && v.a.step === 100 && v.a.score === 80 && byStep(v.right, 100).score === 74 &&
              v.b.t === 120 && v.b.step === 120 && v.b.score === 78,
            says: L("At 120 s A passes and B scores 78 at step 120", "第 120 秒 A 达标，B 在第 120 步得了 78 分"),
            then: { run: 35, expect: v => v.done &&
                v.a.checks === 10 && v.a.wait === 20 && v.a.t === 120 && v.b.checks === 13 && v.b.wait === 26 && v.b.t === 130 &&
                v.gap === 10 && v.saved === 20 && v.spent === 30,
              says: L("Checks add 20 s and 26 s, bringing the totals to 120 s and 130 s", "评测多花 20 秒和 26 秒，用时变成 120 秒和 130 秒") } } } } }] }
];

// The two panels share fixed scales. Below them, magnify the interval between
// B's last miss and its next check. A's pin is on a separate row, even at a tie.
function draw(g, w, h, C, v, p, K) {
  const small = w < 490, gap = small ? 8 : 16, width = (w - gap) / 2;
  const clock = p.axis === "hour", maxStep = (SCORES[0].length - 1) * STRIDE;
  const maxHours = .04, top = 76, bottom = 200, font = small ? 11 : 13;
  function label(text, x, y, space, size = font, color = C.ink2, weight = 600) {
    g.font = `${weight} ${size}px Inter,system-ui,sans-serif`;
    g.fillStyle = color; g.textAlign = "center";
    g.fillText(K.clip(g, text, space), x, y);
  }
  function line(x, y, endX, endY, col, weight = 1, dash = []) {
    g.strokeStyle = col; g.lineWidth = weight; g.setLineDash(dash);
    g.beginPath(); g.moveTo(x, y); g.lineTo(endX, endY); g.stroke(); g.setLineDash([]);
  }
  function dot(x, y, col, radius, ring) {
    g.beginPath(); g.arc(x, y, radius, 0, 2 * Math.PI);
    g.fillStyle = ring ? C.paper : col; g.fill();
    if (ring) { g.strokeStyle = col; g.lineWidth = 2.5; g.stroke(); }
  }
  function panel(i, points, name, col) {
    const x0 = i * (width + gap), mid = x0 + width / 2, c = last(points);
    const l = x0 + (small ? 24 : 32), r = x0 + width - (small ? 15 : 22);
    const X = a => l + (r - l) * (clock ? a.t / HOUR / maxHours : a.step / maxStep);
    const Y = n => bottom - (bottom - top) * (n - 40) / 48;
    K.round(g, x0 + 1, 1, width - 2, 226, 12);
    g.fillStyle = C.paper; g.fill(); g.lineWidth = 1; g.strokeStyle = C.line2; g.stroke();
    line(x0 + 12, 3, x0 + width - 12, 3, col, 3);
    label(name, mid, 22, width - 8, font + 1, C.ink, 700);
    label(L(`Step ${c.step} · ${c.score} pts`, `第 ${c.step} 步 · ${c.score} 分`), mid, 41, width - 6);
    label(clock ? `${seconds(c.t)} · ${hours(c.t)}` : seconds(c.t), mid, 61, width - 6, clock ? font : font + 3, C.ink, 720);
    for (const s of [40, 60, TARGET]) {
      label(String(s), l - 12, Y(s) + 4, 22, font - 1, s === TARGET ? C.ink : C.ink3);
      line(l, Y(s), r, Y(s), s === TARGET ? C.green : C.line, s === TARGET ? 1.6 : 1, s === TARGET ? [5, 3] : []);
    }
    for (const f of [0, .5, 1]) {
      const x = l + f * (r - l);
      line(x, bottom, x, bottom + 4, C.line2);
      label(String(f * (clock ? maxHours : maxStep)), x, bottom + 17, (r - l) / 2 - 2, font - 1, C.ink3);
    }
    if (passed(c)) line(X(c), Y(c.score), X(c), bottom, col, 1.5, [3, 3]);
    g.strokeStyle = col; g.lineWidth = small ? 2 : 2.5; g.beginPath();
    points.forEach((d, j) => j ? g.lineTo(X(d), Y(d.score)) : g.moveTo(X(d), Y(d.score)));
    g.stroke();
    for (const d of points) dot(X(d), Y(d.score), col, passed(d) ? 5 : small ? 2 : 3, passed(d));
  }
  panel(0, v.left, L("A · Baseline", "A · 原方案"), C.blue);
  panel(1, v.right, L("B · New format", "B · 新格式"), C.orange);

  K.round(g, 1, 236, w - 2, h - 237, 12); g.fillStyle = C.fill; g.fill();
  if (!passed(v.a)) {
    const { ca, cb } = v;
    label(L(`Same step · ${ca.step}`, `对齐到第 ${ca.step} 步`), w / 2, 258, w - 16, font, C.ink2);
    const row = (x, name, c) => {
      label(L(`${name} · ${c.score} points`, `${name} · ${c.score} 分`), x, 287, width, font + 2, C.ink, 700);
      label(seconds(c.t), x, 316, width, font + 5, C.ink, 720);
    };
    row(w / 4, "A", ca); row(w * .75, "B", cb);
    return;
  }
  const prev = v.done ? v.right[v.right.length - 2] : v.b;
  const next = prev.t + p.every * p.dt + p.evalTime;
  const lo = Math.min(prev.t, v.a.t), hi = Math.max(next, v.a.t), pad = Math.min(75, w * .17);
  const X = t => pad + (w - 2 * pad) * (t - lo) / (hi - lo);
  const ax = X(v.a.t), y = 280;
  const aText = v.budget === null ? L(`A passed at ${seconds(v.a.t)}`, `A 在 ${seconds(v.a.t)} 达标`)
    : L(`A passed at ${seconds(v.a.t)} · B could fit ${Math.floor(v.budget)} steps`,
        `A 在 ${seconds(v.a.t)} 达标 · B 最多能跑 ${Math.floor(v.budget)} 步`);
  label(aText, w / 2, 255, w - 12, font, C.ink, 700);
  line(pad, y, w - pad, y, C.line2, 2);
  line(w / 2, 262, ax, y - 9, C.blue, 1.5);
  line(ax, y - 9, ax, y + 5, C.blue, 2.5);
  const space = Math.min(2 * pad - 2, X(next) - X(prev.t) - 4);
  function mark(t, step, score) {
    const x = X(t);
    dot(x, y, C.orange, 4.5, score == null);
    label(`B · ${seconds(t)}`, x, 302, space, font, C.ink, 700);
    label(L(`Step ${step}`, `第 ${step} 步`), x, 318, space, font);
    label(score == null ? L("Due next", "待评测") : L(`${score} points`, `${score} 分`), x, 334, space, font);
  }
  mark(prev.t, prev.step, prev.score);
  mark(next, prev.step + p.every, v.done ? v.b.score : null);
}

const LAB = {
  makeSim, questions,
  lede: L(`Which number format gets your model to the same quality sooner? In this simulation you can switch between steps and elapsed hours, change how long a step takes, or change the schedule and cost of evaluation. Both runs stop at the first held-out score of at least ${TARGET}. The chart below records your changes.`,
    `换一种数值格式，模型能更早达到同样的质量吗？在这次模拟里，你可以按步数或实际用时看曲线，也可以改每步耗时、评测间隔和评测耗时。两边都在留出评测集上第一次拿到至少 ${TARGET} 分时停表。下方曲线会标出你的改动。`),
  start: L(`<b>Which would you pick?</b> A takes ${seconds(BASE)} per step and B takes ${seconds(NEW)}. Guess who finishes first, then watch the dots. The replay pauses briefly at the short trial and the first pass. Space holds it longer.`,
    `<b>你会选哪边？</b>A 每步 ${seconds(BASE)}，B 每步 ${seconds(NEW)}。先猜谁先达标，再看评测点。短跑结束和一边刚达标时，回放会停一会儿。按空格可以多看一会儿。`),
  flowTitle: L("WHERE THIS SITS · TRAINING AND EVALUATION", "在发布流程中的位置 · 训练和离线评测"),
  enter: "train", speed: 8, speeds: [4, 8, 10], settle: 3,
  controls: [
    { id: "axis", type: "seg", value: DEFAULT.axis, label: L("Horizontal axis", "横轴"), short: L("the horizontal axis", "横轴"),
      options: [ ["step", L("Steps", "步数")], ["hour", L("Wall-clock hours", "实际用时（小时）")] ],
      hint: () => L("Both views use the same checks. Switching axes keeps your place.", "两种视图用的是同一批评测点。切换横轴会保留当前进度。") },
    { id: "dt", type: "seg", value: NEW, label: L("Time per step for B", "B 每步耗时"), short: L("B’s step time", "B 每步耗时"),
      options: [NEW, FAST].map(t => [t, seconds(t)]),
      hint: p => L(`A takes ${seconds(BASE)}, so B saves ${saving(p.dt)}% per step. Changing a time or schedule replays both runs.`,
        `A 每步 ${seconds(BASE)}，B 每步省时 ${saving(p.dt)}%。改耗时或评测间隔会从头回放两次训练。`) },
    { id: "every", type: "seg", value: STRIDE, label: L("Check both runs every", "两边的评测间隔"), short: L("the check interval", "评测间隔"),
      options: [STRIDE, COARSE].map(n => [n, steps(n)]),
      hint: () => L("Only a scheduled check can confirm a pass.", "只有排到评测的那一步才能确认达标。") },
    { id: "evalTime", type: "seg", value: 0, label: L("Time per check", "每次评测耗时"), short: L("the time per check", "每次评测耗时"),
      options: [0, COST].map(t => [t, seconds(t)]),
      hint: () => L("The same GPUs run evaluation, so each check pauses training.", "评测和训练用同一批 GPU，评测时训练暂停。") }
  ],
  probe: v => ({ phase: v.phase, axis: v.axis, A: [v.a.step, v.a.score, v.a.t], B: [v.b.step, v.b.score, v.b.t], gap: v.gap }),
  flow(v) {
    const later = { text: "—" };
    return {
      train: { text: `A ${v.a.step}\nB ${v.b.step}` },
      eval: { text: `A ${v.a.score}\nB ${v.b.score}` },
      bundle: later, canary: later, gate: later, full: later
    };
  },
  verdict: v => v.result,
  metrics(v) {
    const time = c => passed(c) ? seconds(c.t) : "—";
    const delta = v.done ? (v.gap > 0 ? "+" : "−") + seconds(Math.abs(v.gap)) : "—";
    return [
      [L("A · Time to target", "A · 达标用时"), time(v.a), L(`${v.a.checks} checks`, `已评测 ${v.a.checks} 次`)],
      [L("B · Time to target", "B · 达标用时"), time(v.b), L(`${v.b.checks} checks`, `已评测 ${v.b.checks} 次`)],
      [L("Extra steps for B", "B 多跑的步数"), v.done ? steps(v.b.step - v.a.step) : "—", L("At first pass", "按首次达标算")],
      [L("Time difference", "用时差"), delta, L("B minus A", "B 减 A")]
    ];
  },
  formula: (p, v) => v.lines,
  zoom: {
    height: 346, draw,
    caption: p => p.axis === "step" ? L("HELD-OUT SCORE BY STEP", "评测分数随步数的变化") : L("HELD-OUT SCORE BY ELAPSED HOUR", "评测分数随实际用时的变化（小时）"),
    note: (p, v) => v.holding ? (v.phase === "predict" ? L("Make your prediction · starts shortly", "先猜一猜 · 即将开始") :
      L("Brief pause · resumes automatically", "暂停片刻 · 稍后自动继续")) :
      L(`One check every ${steps(p.every)} · ${seconds(p.evalTime)} each`, `每 ${steps(p.every)} 一测 · 每次 ${seconds(p.evalTime)}`),
    legend: [
      ["blue", L("A · baseline", "A · 原方案"), "line"],
      ["orange", L("B · new format", "B · 新格式"), "line"],
      ["green", L(`target · ${TARGET} points`, `目标 · ${TARGET} 分`), "line dash"]
    ]
  },
  chart: {
    title: L("LAST CHECKED SCORE · ELAPSED MINUTES AND SECONDS", "最近一次评测得分 · 累计用时（分和秒）"),
    every: 1, span: 160, base: 40, max: 88,
    series: [
      { key: "a", label: L("A · baseline", "A · 原方案"), color: "blue" },
      { key: "b", label: L("B · new format", "B · 新格式"), color: "orange" },
      { key: "target", label: L(`target ${TARGET}`, `目标 ${TARGET} 分`), color: "green", dash: true }
    ],
    sample(v) {
      // Reserve a full replay at a time. A blank interval separates experiments.
      this.span = 160 * (1 + Math.ceil(v.origin / 160));
      if (v.origin && !v.a.step && !v.b.step) return { target: TARGET };
      return { a: v.a.score, b: v.b.score, target: TARGET };
    }
  },
  how: [
    [L("Start with the same test", "先定好同一把尺子"),
      L("Both runs start from the same checkpoint on identical hardware with the same useful tokens per step. The evaluator scores them on the same held-out examples. The map shows the latest checked steps and scores. Release comes later.",
        "两边从同一个 checkpoint 出发，硬件相同，每步处理的有效 token 数也相同。评测器用同一套留出的题打分。流程图里显示最近一次评测的步数和分数，后面的发布环节不参与计时。")],
    [L("Compare the same step", "对齐到同一步"),
      L("Different arithmetic can change what the model learns from each update. The readout below the plots compares the last step that both runs have checked, even when B has already taken another test.",
        "数值计算方式变了，每次更新学到的东西也可能变。即使 B 已经多测了一次，图下方也会对齐到两边都测过的最近一步，方便比较。")],
    [L("Read the clock", "再看用时"),
      L("Once A passes, the strip magnifies the time around B’s last miss. The blue mark shows when A passed. If it falls between B’s checks, you can’t tell what B would have scored at that instant.",
        "A 达标后，下方会放大 B 最后一次没通过评测前后的时间。蓝线标出 A 达标的时刻。如果它落在 B 的两次评测之间，就没法知道那一刻 B 能得几分。")],
    [L("Count the checks", "把评测耗时也算进去"),
      L("A longer interval can delay the first recorded pass, but checking more often takes time on the training GPUs. For a fair comparison, pair the seeds and use the same schedule and stopping rule.",
        "评测间隔越长，越可能晚些才发现已经达标。测得太勤又会占用训练的 GPU。要公平比较，两边的随机种子要配对，评测间隔和停止规则也要一致。")],
    [L("Reading the curves", "怎么看曲线"),
      L("The upper lines connect measured scores. Only the dots are observations, and a ring marks the first pass on each curve. The lower chart keeps the latest scores on one clock across replays. A gap separates runs when you change the timing.",
        "上图用线连起分数，只有点才是评测结果，圆环标出各自首次通过的评测。下图按累计用时记录每次回放最近测到的分数。改了计时条件，两轮之间会留一段空白。")]
  ],
  fine: L(`This simulated example uses the paired scores, ${TARGET}-point target, ${seconds(BASE)} and ${seconds(NEW)} step times and ${STRIDE}- and ${COARSE}-step schedules from the Infra 201 episode “Time to quality”. The ${seconds(FAST)} step and ${seconds(COST)} check are hypothetical. For scale, the ILSVRC 2012 classification validation set has ${EXAMPLES.toLocaleString("en-US")} images (ImageNet, ILSVRC 2012 development kit). If the score were accuracy, ${TARGET}% would mean ${(EXAMPLES * TARGET / 100).toLocaleString("en-US")} correct answers. These traces are synthetic and make no claim about a particular model or format.`,
    `这是模拟案例。两组分数、${TARGET} 分的目标、每步 ${seconds(BASE)} 和 ${seconds(NEW)}、每 ${steps(STRIDE)} 或 ${steps(COARSE)} 评测一次，都取自 Infra 201 本集讲解。每步 ${seconds(FAST)} 和每次评测 ${seconds(COST)} 是另外假设的条件。作为量级参考，ImageNet 的 ILSVRC 2012 分类验证集有 ${EXAMPLES.toLocaleString("en-US")} 张图（来源为 ILSVRC 2012 开发包）。按正确率百分制换算，${TARGET} 分相当于答对 ${(EXAMPLES * TARGET / 100).toLocaleString("en-US")} 张。这里的曲线是合成数据，不代表具体模型或格式的实测性能。`)
};

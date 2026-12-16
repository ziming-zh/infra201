/* One rejoin from the verified boundary in story.js. This is a fixed event trace:
   the kit's random seed cannot change the order of replies. The map stays still.
   A question holds the model clock at a decision until its control changes. */
const BASE = 41, NEXT = BASE + 1, N = 6, FIRST = 2 * N + 1;
const OLD = ["A", "B"], NEW = OLD.concat("D"), REPLIES = ["D", ...OLD];
const NEED = 1 + REPLIES.length;  // installation, then one vote per proposed member
const PARAMS = 70e9, BYTES = 2 + 3 * 4, STATE = PARAMS * BYTES / GB;
const COPY = 10, REPLY = 2, STEP = 5, WINDOW = 0.5;
const draws = Array.from({ length: N }, (_, i) => FIRST + i);
const grad = id => id - FIRST + 1;
const split = group => group.map((name, i) => ({
  name, ids: draws.slice(i * N / group.length, (i + 1) * N / group.length)
}));

// Audit positions before reduction. A valid count alone wouldn't detect a swap or
// a duplicate paired with a hole. Only a complete, ordered plan gets a mean.
function audit(rows) {
  const ids = rows.flatMap(r => r.ids);
  const owners = draws.map(id => rows.filter(r => r.ids.includes(id)).map(r => r.name));
  const repeated = draws.filter((_, i) => owners[i].length > 1);
  const valid = ids.length === N && ids.every((id, i) => id === draws[i]);
  const sum = ids.reduce((s, id) => s + grad(id), 0);
  return { rows, owners, repeated, claims: ids.length, valid, sum, mean: valid ? sum / N : null };
}
const before = audit(split(OLD)), after = audit(split(NEW));
const early = audit(before.rows.concat(after.rows.filter(r => r.name === "D")));
const overlap = early.repeated.join(L(" and ", "、"));
const ratio = k => `${k}/${NEED}`;
const readyAt = n => COPY + (n - 1) * REPLY;
const stepTime = plan => STEP * Math.max(...plan.rows.map(r => r.ids.length)) / (N / NEW.length);
const successful = { test: false, hold: false, fail: false };
const trial = { ...successful, test: true }, delayed = { ...successful, hold: true }, failed = { ...successful, fail: true };

function result(v) {
  const { phase, ready, active, d, step } = v;
  if (phase === "copy") return {
    head: L("D is copying the state", "D 正在复制状态"),
    text: L(`A and B committed step ${BASE}. They still own all ${N} draws while D copies ${STATE} GB.`,
      `A 和 B 已提交第 ${BASE} 步。D 复制 ${STATE} GB 状态期间，下一批 ${N} 个位置仍归 A 和 B。`) };
  if (phase === "reject") return {
    head: L("D’s request overlaps B’s range", "提前放行会重复取样"),
    text: L(`At ${ratio(ready)}, B and D both claim ${overlap}. That’s ${early.claims} claims for ${N} draws, so training stops. Choose “Wait for all” to continue.`,
      `通过 ${ratio(ready)} 项检查时，B 和 D 都要第 ${overlap} 个位置，${N} 个位置被认领了 ${early.claims} 次。已在计算前停住，选“等齐确认”继续。`),
    cls: "bad", hot: "resume" };
  if (phase === "wait") return {
    head: L("B hasn’t confirmed yet", "还差 B 的确认"),
    text: L(`With ${ratio(ready)} checks passed, D owns ${d} draws. A and B still have ${before.rows[0].ids.length} each. Choose “Send” to deliver B’s reply.`,
      `已通过 ${ratio(ready)} 项检查，D 拿到 ${d} 条，A 和 B 仍各拿 ${before.rows[0].ids.length} 条。选“发送”让 B 确认。`) };
  if (phase === "pending") return {
    head: L("Checking the new split", "正在核对新分配"),
    text: ready === 1 ? L(`D has the state from step ${BASE}. Each of the ${NEW.length} replicas now has to confirm its range.`,
      `D 已装好第 ${BASE} 步的状态。接下来 ${NEW.length} 个副本要逐一确认各自的范围。`)
      : L(`${ratio(ready)} checks have passed. D’s request overlaps B’s at ${overlap}, so D still owns ${d} draws.`,
        `已通过 ${ratio(ready)} 项检查。D 申请的第 ${overlap} 个位置还归 B，所以 D 目前分到 ${d} 条。`) };
  if (phase === "train") return v.canceled ? {
    head: L("D’s installation failed", "D 安装失败"),
    text: L(`The new version was canceled. A and B verified step ${BASE}, so they can train on ${active.rows[0].ids.length} draws each.`,
      `新版本已取消。A 和 B 核实了第 ${BASE} 步，可以各取 ${active.rows[0].ids.length} 条继续训练。`) }
    : { head: L("The group and split switched together", "成员和分配一起生效"),
      text: L(`${ratio(ready)} checks passed. B handed ${overlap} to D, so each replica has ${d} draws for step ${NEXT}.`,
        `${ratio(ready)} 项检查全部通过。B 交出第 ${overlap} 个位置的同时 D 接手，第 ${NEXT} 步每个副本各取 ${d} 条。`), cls: "good" };
  return { head: v.canceled ? L("A and B finished without D", "A 和 B 已经跑完这一步") : L("Every draw counted once", "每个位置只算了一次"),
    text: v.canceled
      ? L(`After D failed, A and B committed step ${step} with ${active.rows[0].ids.length} draws each. The mean is ${active.sum} ÷ ${N} = ${active.mean}. Choose “Pass” to compare.`,
        `D 安装失败后，A 和 B 各取 ${active.rows[0].ids.length} 条，提交了第 ${step} 步。梯度均值为 ${active.sum} ÷ ${N} = ${active.mean}。选“成功”再比一次。`)
      : L(`Once ${ratio(ready)} checks passed, A, B and D took ${d} draws each. Step ${step} counted all ${N} once, giving a mean of ${active.mean}.`,
        `${ratio(ready)} 项检查通过后，A、B、D 各取 ${d} 条。第 ${step} 步的 ${N} 个位置各算一次，梯度均值仍是 ${active.mean}。`), cls: "good" };
}

// Schedule only events this attempt can reach. In particular, the last vote
// cannot arrive while B's reply is held. Releasing it extends the same trace.
function timeline(p) {
  const events = [{ at: 0, phase: "copy", ready: 0 }];
  if (p.fail) {
    events.push({ at: COPY, phase: "train", ready: 0, canceled: true });
  } else {
    for (let ready = 1; ready <= NEED; ready++) {
      const phase = ready === 2 && p.test && !early.valid ? "reject"
        : ready === NEED - 1 && p.hold ? "wait" : ready === NEED ? "train" : "pending";
      events.push({ at: readyAt(ready), phase, ready });
      if (phase === "reject" || phase === "wait") return events;
    }
  }
  const last = events[events.length - 1];
  events.push({ ...last, at: last.at + stepTime(p.fail ? before : after), phase: "done" });
  return events;
}

function zoomStatus(v) {
  return v.phase === "copy" ? L(`Copying ${STATE} GB to D · ${COPY} s`, `向 D 复制 ${STATE} GB · ${COPY} 秒`)
    : v.phase === "train" ? L(`Training step ${NEXT} · ${v.duration} s`, `训练第 ${NEXT} 步 · ${v.duration} 秒`)
    : v.phase === "done" ? L(`Step ${v.step} · mean ${v.active.sum} ÷ ${N} = ${v.mean}`, `第 ${v.step} 步 · 均值 ${v.active.sum} ÷ ${N} = ${v.mean}`)
    : v.phase === "reject" ? L(`${early.claims} claims for ${N} draws · blocked`, `${N} 个位置被认领 ${early.claims} 次 · 已拦下`)
    : L(`${ratio(v.ready)} passed · D owns ${v.d} draws`, `已通过 ${ratio(v.ready)} 项 · D 拿到 ${v.d} 条`);
}

function snapshot(event) {
  const { phase, ready, canceled = false } = event;
  const joined = ready === NEED, active = joined ? after : before, done = phase === "done";
  const v = { phase, ready, canceled, joined, active, step: done ? NEXT : BASE,
    preview: ready >= 2 ? early : null, d: active.owners.filter(a => a.includes("D")).length,
    duration: stepTime(active), mean: done ? active.mean : null };
  v.result = result(v);
  v.status = zoomStatus(v);
  return v;
}

function makeSim(p) {
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = 0, origin = 0, events, stop, index, state, view;
  const clock = () => Math.floor(t / WINDOW) * WINDOW;
  function update() {
    const elapsed = t - origin;
    while (index + 1 < events.length && events[index + 1].at <= elapsed) {
      state = snapshot(events[++index]);
    }
    const age = elapsed - events[index].at;
    const progress = state.phase === "copy" ? age / COPY : state.phase === "train"
      ? age / state.duration : state.phase === "done" ? 1 : 0;
    view = { ...state, progress: clamp(progress, 0, 1), origin, stopped: t >= stop, time: clock() };
  }
  function schedule() {
    events = timeline(p);
    index = -1;
    stop = origin + events[events.length - 1].at;
    if (still) t = stop;
    update();
  }
  schedule();
  return {
    // Publish on window boundaries so even the final point of a hold gets sampled.
    get t() { return clock(); },
    advance(sec) {
      if (t >= stop) return;
      t = Math.min(stop, t + sec);
      update();
    },
    set(next, id) {
      if (p[id] === next[id]) return;
      // Once a decision has taken effect, compare from the same verified step.
      if (state.phase === "done" || state.phase === "train" ||
          (id === "fail" && state.ready) || (id === "test" && next.test && state.ready >= 2)) origin = t;
      p = next;
      schedule();
    },
    view: () => view
  };
}

const owners = plan => plan.owners.map(a => a.join("+")).join(" ");
const oldOK = v => v.active.valid && owners(v.active) === "A A A B B B" && v.d === 0 && !v.joined;
const held = v => v.stopped && oldOK(v) && v.mean === null && v.step === 41 &&
  v.preview && !v.preview.valid && v.preview.claims === 8 && v.preview.repeated.join() === "17,18" &&
  owners(v.preview) === "A A A B B+D B+D" && v.active.claims === 6;
const switched = v => v.ready === 4 && v.joined && v.d === 2 && v.active.valid &&
  owners(v.active) === "A A B B D D" && v.active.claims === 6 && !v.active.repeated.length;
const committed = v => v.stopped && v.phase === "done" && v.step === 42 && v.active.sum === 21 &&
  v.mean === 3.5 && v.mean === before.mean && draws.join() === "13,14,15,16,17,18" &&
  draws.map(grad).join() === "1,2,3,4,5,6" && v.active.claims === 6 && v.active.valid;
const finished = v => switched(v) && committed(v) && v.duration === 5;
const questions = [
  {
    k: L("PREDICT · THE EARLY REQUEST", "先猜一猜 · 提前申请"),
    q: L(`If D asks before A and B switch, will there be ${N - N / NEW.length}, ${N} or ${early.claims} claims?`,
      `A、B 还没切换，D 就来领样本，一共会有 ${N - N / NEW.length}、${N} 还是 ${early.claims} 次认领？`),
    set: trial, speed: 1,
    try: L("The run stops at D’s request. Look for two names in one row, then choose “Wait for all” and follow those rows through the switch.",
      "模拟会停在 D 提交申请的时刻。找出同一行出现两个名字的位置，再选“等齐确认”，看切换后这几行归谁。"),
    ans: () => L(`A and B still claim ${before.rows[0].ids.length} draws each. D asks for ${overlap}, which B already holds. That makes ${early.claims} claims for ${N} draws, so the check blocks the update. Once all ${NEED} checks pass, B hands those positions to D and each replica takes ${after.rows[0].ids.length}.`,
      `A 和 B 还各领 ${before.rows[0].ids.length} 条，D 又来领 B 手里的第 ${overlap} 个位置。${N} 个位置有 ${early.claims} 次认领，所以这一步被拦下。等 ${NEED} 项检查全通过，B 把这两个位置交给 D，每个副本各取 ${after.rows[0].ids.length} 条。`),
    checks: [{ run: 30, expect: v => held(v) && v.ready === 2 && v.phase === "reject" && v.time === 12,
      says: L("2/4, B and D both claim 17 and 18, 8 claims for 6, no update", "2/4，B 和 D 重复认领 17、18，6 个位置共 8 次认领，未更新"),
      then: { set: { test: false }, run: 5, expect: v => switched(v) && v.phase === "train" && v.mean === null && v.step === 41,
        says: L("4/4, B releases 17 and 18 when D takes them", "4/4，B 交出 17、18，D 同时接手"),
        then: { run: 10, expect: finished, says: L("step 42 commits 2 each with mean 3.5", "第 42 步各取 2 条，均值 3.5") } } }]
  },
  {
    k: L("PREDICT · THE LAST REPLY", "先猜一猜 · 最后一条回复"),
    q: L(`At ${ratio(NEED - 1)}, how many draws can D take now — 0, ${N / NEW.length} or ${N / OLD.length}?`,
      `通过 ${ratio(NEED - 1)} 项检查时，D 能拿到 0、${N / NEW.length} 还是 ${N / OLD.length} 条？`),
    set: delayed, speed: 1,
    try: L("B’s reply is on hold. When the count stops, read the active column. Choose “Send” and see which rows change together.",
      "B 的回复暂缓发送。计数停住时，先看生效那一列，再选“发送”，看哪些位置一起换了主人。"),
    ans: () => L(`D gets 0 at ${ratio(NEED - 1)} because B hasn’t confirmed its new range. A and B still own ${N / OLD.length} draws each. At ${ratio(NEED)}, the membership and all the ranges switch together. D takes ${overlap} and step ${NEXT} uses each of the ${N} draws once.`,
      `B 还没确认新范围，所以 ${ratio(NEED - 1)} 时 D 拿到 0 条，A 和 B 仍各占 ${N / OLD.length} 条。到 ${ratio(NEED)}，成员名单和分配同时生效。D 拿到第 ${overlap} 个位置，第 ${NEXT} 步的 ${N} 个位置各算一次。`),
    checks: [{ run: 30, expect: v => held(v) && v.ready === 3 && v.phase === "wait" && v.time === 14,
      says: L("3/4 holds A and B at 3 each, D at 0", "3/4，A、B 各 3 条，D 为 0"),
      then: { set: { hold: false }, run: 3, expect: v => switched(v) && v.phase === "train" && v.step === 41 && v.mean === null,
        says: L("4/4 activates all 3 ranges together before training finishes", "4/4，三段分配一起生效，训练尚未完成"),
        then: { run: 10, expect: finished, says: L("step 42 uses 6 positions once, mean 3.5", "第 42 步 6 个位置各算一次，均值 3.5") } } }]
  },
  {
    k: L("PREDICT · A FAILED INSTALL", "先猜一猜 · 安装失败"),
    q: L("If A and B finish without D, does the mean gradient rise, fall or stay the same?",
      "D 安装失败，A 和 B 自己跑完这一步，梯度均值会变大、变小，还是不变？"),
    set: failed, speed: 1,
    try: L(`A and B have verified step ${BASE}. When they finish, note the mean. Choose “Pass” to replay the same batch with D.`,
      `A 和 B 已核实第 ${BASE} 步。等它们算完，记下均值，再把安装改成“成功”，让 D 加入，重跑同一批。`),
    ans: () => L(`Canceling D leaves A and B with ${N / OLD.length} draws each. With D they get ${N / NEW.length} each. Both runs start at step ${BASE} and use the same ${N} positions in order, so the gradient for step ${NEXT} is ${before.sum} ÷ ${N} = ${before.mean} either way.`,
      `取消这次加入后，A、B 各拿 ${N / OLD.length} 条。D 加入时，每个副本各拿 ${N / NEW.length} 条。两次都从第 ${BASE} 步出发，按原顺序用完同样的 ${N} 个位置，所以第 ${NEXT} 步的梯度均值都是 ${before.sum} ÷ ${N} = ${before.mean}。`),
    checks: [{ run: 11, expect: v => v.phase === "train" && v.canceled && v.ready === 0 && STATE === 980 && COPY === 10 && oldOK(v) && !v.preview && v.step === 41 && v.mean === null,
      says: L("failed install cancels the proposal at 41, D owns 0", "在第 41 步取消提案，D 为 0 条"),
      then: { run: 10, expect: v => oldOK(v) && committed(v) && v.duration === 7.5,
        says: L("A and B commit 42 with 3 each, 21/6 = 3.5", "A、B 各 3 条，第 42 步 21/6 = 3.5"),
        then: { set: { fail: false }, run: 30, expect: v => finished(v) && v.origin === 17.5,
          says: L("replay with D gives 2 each and the same 21/6 = 3.5", "D 加入后各 2 条，仍是 21/6 = 3.5") } } }]
  }
];

// One row per position, with all three plans aligned even at phone width.
const labels = [L(`State ${BASE}`, `状态 ${BASE}`), ...REPLIES.map(name => {
  const ids = after.rows.find(row => row.name === name).ids;
  return name + " " + ids[0] + "–" + ids[ids.length - 1];
})];
const countLabel = n => L(`${n} claims`, `${n} 次认领`);
const zoom = {
  height: 286,
  caption: () => L(`WHO OWNS EACH DRAW FOR STEP ${NEXT}?`, `第 ${NEXT} 步，谁拿哪些位置？`),
  note: (p, v) => v.canceled ? L("v3 canceled", "v3 已取消") : L(`${ratio(v.ready)} checks passed`, `已通过 ${ratio(v.ready)} 项检查`),
  legend: [
    ["blue", L("v2 · A and B", "v2 · A 和 B")],
    ["orange", L("v3 · A, B and D", "v3 · A、B 和 D")],
    ["red", L("two claims", "重复认领")],
    ["fill", L("pending", "待确认")]
  ],
  draw(g, w, h, C, v, p, K) {
    const small = w < 420, gap = small ? 4 : 8;
    function box(x, y, width, height, fill, edge) {
      K.round(g, x + 1, y + 1, width - 2, height - 2, 5);
      g.fillStyle = fill; g.fill();
      if (edge) { g.lineWidth = 1.3; g.strokeStyle = edge; g.stroke(); }
    }
    function label(s, x, y, width, color, size, weight = 650) {
      g.font = `${weight} ${size}px Inter,system-ui,sans-serif`;
      g.fillStyle = color; g.textAlign = "center";
      g.fillText(K.clip(g, s, width - 4), x + width / 2, y);
    }
    const cw = (w + gap) / NEED;
    labels.forEach((name, i) => {
      const x = i * cw, passed = i < v.ready, failed = v.canceled && !i;
      const sign = passed ? "✓" : failed ? "×" : v.canceled ? "–" : "○";
      box(x, 0, cw - gap, 32, passed ? C.greenSoft : failed ? C.redSoft : C.fill,
        passed ? C.green : failed ? C.red : C.line);
      const entry = !passed && i ? REPLIES[i - 1] + " · v3" : name;
      label(sign + " " + entry, x, 20, cw - gap, passed || failed ? C.ink : C.ink3, small ? 10 : 12);
    });
    // The only continuous motion is this bar, first for the copy and then for training.
    g.fillStyle = C.fill; g.fillRect(1, 39, w - 2, 4);
    g.fillStyle = v.phase === "copy" ? C.blue : v.phase === "done" ? C.green : C.amber;
    g.fillRect(1, 39, (w - 2) * v.progress, 4);
    label(v.status, 0, 62, w, C.ink, small ? 12 : 14);
    const gutter = small ? 38 : 64, col = (w - gutter + gap) / 3;
    const row = i => 94 + i * 26;
    label(L("Draw", "位置"), 0, 86, gutter, C.ink3, small ? 11 : 12);
    draws.forEach((id, i) => label(String(id), 0, row(i) + 17, gutter, C.ink2, 13));
    const plans = [before, v.preview, v.active];
    const titles = [L("Keep v2", "原组 v2"), L("Early", "提前申请"), v.joined ? L("Live v3", "生效 v3") : L("Live v2", "生效 v2")];
    plans.forEach((plan, j) => {
      const x = gutter + col * j, width = col - gap, live = j === 2;
      label(titles[j], x, 86, width, live ? C.ink : C.ink2, small ? 11 : 13, live ? 750 : 600);
      draws.forEach((id, i) => {
        const names = plan && plan.owners[i], conflict = names && names.length > 1;
        const fill = !plan ? C.fill : conflict ? C.redSoft : plan === after ? C.orangeSoft : C.blueSoft;
        const edge = conflict ? C.red : live ? (v.joined ? C.orange : C.blue) : null;
        box(x, row(i), width, 25, fill, edge);
        label(names ? names.join(" + ") : "—", x, row(i) + 17, width, plan ? C.ink : C.ink3, 13, live || conflict ? 750 : 550);
      });
      label(plan ? countLabel(plan.claims) : v.canceled ? L("Canceled", "已取消") : L("Waiting", "等待中"),
        x, h - 13, width, live ? C.ink : C.ink2, small ? 11 : 13);
    });
  }
};

const strip = MAP.map(m => {
  const style = HERE.includes(m.id) ? "border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650" : "";
  return `<span style="border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper);${style}">${m.label}</span>`;
}).join(" → ");

const LAB = {
  makeSim, zoom, questions,
  lede: L(`Can a replacement replica start work as soon as it has the weights? In this simulation, D is replacing C after A and B finished step ${BASE} together. You can test an early request, hold B’s reply or make D’s installation fail. The chart records each change.`,
    `替补副本 D 拿到权重就能接活吗？这次模拟中，C 掉线后，A 和 B 一起完成了第 ${BASE} 步。你可以让 D 提前申请样本、暂缓 B 的回复，或让 D 安装失败。每次改动都会标在曲线上。`)
    + `<span style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:14px;font-size:12.5px;color:var(--ink-3)">${strip}</span>`,
  start: L("<b>Make a prediction before you pick a question.</b> Each row is one position in the batch. The last column shows who owns it now.",
    "<b>点问题之前，先猜一下答案。</b>每行是 batch 里的一个位置，最后一列是它现在的归属。"),
  flowTitle: L("STATE AND RECOVERY · ONE REJOIN", "状态与恢复 · 一次副本回归"),
  enter: "resume", speeds: [0.5, 1, 2], speed: 1, settle: 1,
  controls: [
    { id: "test", type: "seg", label: L("When to test D’s split", "何时检查 D 的分配"), short: L("the split check", "分配检查时机"),
      value: false, options: [ [true, L("Test early", "提前检查")], [false, L("Wait for all", "等齐确认")] ],
      hint: p => p.test ? L("Stop to check D’s request against the ranges A and B still own.", "先停下来，把 D 的申请和 A、B 手里的范围对一遍。")
        : L("Each member confirms the step, the version and its range before the switch.", "每个成员都要确认步号、版本和自己的范围，才能切换。") },
    { id: "hold", type: "seg", label: L("B’s reply", "B 的回复"), short: L("B’s reply", "B 的回复"),
      value: false, options: [ [true, L("Hold", "暂缓")], [false, L("Send", "发送")] ],
      hint: () => L("B replies last. Holding the reply freezes the simulation at that decision.", "B 最后一个回复。暂缓发送，模拟就会停在等 B 确认的时刻。") },
    { id: "fail", type: "seg", label: L("D’s installation", "D 安装状态"), short: L("D’s installation", "D 的安装结果"),
      value: false, options: [ [true, L("Fail", "失败")], [false, L("Pass", "成功")] ],
      hint: () => L(`After the split takes effect, any change replays step ${NEXT} from the same saved state.`,
        `分配生效后，改动设置会从同一份保存的状态重跑第 ${NEXT} 步。`) }
  ],
  probe: v => ({ phase: v.phase, ready: ratio(v.ready), earlyClaims: v.preview ? v.preview.claims : 0, live: owners(v.active), step: v.step, mean: v.mean }),
  flow(v) {
    return {
      run: { text: L(`step\n${v.step}`, `第\n${v.step} 步`) },
      copy: { text: L(`${STATE}\nGB`, `${STATE}\nGB`) },
      commit: { text: L(`step\n${BASE}`, `第\n${BASE} 步`) },
      fail: { text: L("C", "C") },
      restore: { text: v.canceled ? L("D ×", "D ×") : v.ready ? L("D ✓", "D ✓") : L("D …", "D …") },
      resume: { text: v.joined ? L("ABD\nv3", "ABD\nv3") : L("AB\nv2", "AB\nv2") }
    };
  },
  verdict: v => v.result,
  metrics: v => [
    [L("Checks passed", "检查通过"), ratio(v.ready), v.canceled ? L("canceled", "已取消") : L("for v3", "新版本 v3")],
    [L("D’s draws", "D 拿到的样本"), v.d, L("active split", "生效分配")],
    [L("Draws per replica", "每个副本的样本数"), v.active.rows.map(r => r.ids.length).join("/"), v.active.rows.map(r => r.name).join(" · ")],
    [L("Mean gradient", "梯度均值"), v.mean === null ? "—" : v.mean, L(`step ${NEXT}`, `第 ${NEXT} 步`)]
  ],
  formula(p, v) {
    const positions = draws.join("  "), values = draws.map(grad).join(" + ");
    return L(`Draw IDs   ${positions}\nGradients  ${values}\n`, `抽样位置   ${positions}\n梯度贡献   ${values}\n`)
      + (v.mean === null ? L(`Waiting for step ${NEXT} to commit.`, `等待第 ${NEXT} 步提交。`)
        : L(`Mean over the batch = ${v.active.sum} ÷ ${N} = ${v.mean}`, `整个 batch 的均值 = ${v.active.sum} ÷ ${N} = ${v.mean}`));
  },
  chart: {
    title: L("CHECKS PASSED AND D’S SHARE OVER TIME", "检查通过数和 D 分到的样本数"),
    every: WINDOW, span: 40, max: NEED,
    series: [
      { key: "target", color: "ink-3", dash: true, label: L("checks required", "所需检查数") },
      { key: "ready", color: "blue", label: L("checks passed", "已通过的检查") },
      { key: "draws", color: "orange", label: L("draws assigned to D", "分给 D 的样本") }
    ],
    sample(v) {
      // The kit reads span after each sample. Reserve another block for replays.
      this.span = 40 * Math.max(1, Math.ceil(v.time / 40));
      return { target: NEED, ready: v.ready, draws: v.d };
    }
  },
  how: [
    [L("Keep the input order", "保留抽样顺序"), L(`When C failed after step ${BASE - 1}, A and B took ${N / OLD.length} draws each to finish step ${BASE}. The next batch runs from position ${FIRST} through ${draws[N - 1]}. The same document can appear at different positions.`,
      `第 ${BASE - 1} 步后 C 掉线，A、B 各取 ${N / OLD.length} 条，完成了第 ${BASE} 步。下一批从第 ${FIRST} 个位置到第 ${draws[N - 1]} 个位置。同一篇文档可以出现在不同位置。`)],
    [L("Install the committed state", "安装已提交的状态"), L(`D needs the weights, optimizer history and training progress from step ${BASE}. Its random streams also need to match the new layout. Passing this check lets D propose a range.`,
      `D 要装好第 ${BASE} 步的权重、优化器历史和训练进度，还要按新布局配好随机数流。通过这项检查后，D 可以申请自己的范围。`)],
    [L("Check every claim", "逐项核对归属"), L("The middle plan keeps A and B on their old ranges and adds D’s request. Two names on a row mean that position would count twice. The simulation rejects that plan before computing gradients.",
      "中间一列把 D 的申请加在 A 和 B 原来的分配上。同一行有两个名字，这个位置就会被算两次。模拟会在计算梯度之前拦下这份分配。")],
    [L("Switch together or cancel", "一起切换，或取消加入"), L(`After installation, D, A and B each confirm step ${BASE}, version v3 and their range. Only the last reply activates v3. If installation fails, discard v3 work. A and B can continue here because v2 is verified. If the active version is uncertain, stop and restore together.`,
      `安装成功后，D、A、B 依次确认第 ${BASE} 步、版本 v3 和各自的范围。最后一条回复到了，v3 才生效。安装失败就丢弃 v3 的工作。这里 v2 已核实，A、B 可以继续。若无法确定生效的是哪个版本，就要全部停下，一起恢复。`)],
    [L("Verify the next update", "核对下一次更新"), L("Each position contributes one scalar gradient. Both safe splits preserve the order and give every position equal weight. In a real test, compare the input order, optimizer state and updated weights with an uninterrupted run.",
      "这里每个位置贡献一个标量梯度。两种安全分法都保留原顺序，每个位置权重相同。实际测试还要和没中断的训练逐项核对输入顺序、优化器状态和更新后的权重。")],
    [L("Read the curve", "读曲线"), L("The blue line counts confirmations. D’s orange line stays at zero until blue reaches the dashed threshold. A new attempt starts from the same committed step, so its count starts over. The chart keeps both attempts.",
      "蓝线记录确认数。蓝线碰到虚线之前，D 的橙线一直是零。每次重试都从同一个提交点出发，确认数从头算，曲线保留两次记录。")]
  ],
  fine: L(`Simulated case. The draw IDs, gradients and step numbers come from the episode. The ${NEED} checks and their order illustrate one admission rule. For scale, the chapter’s ${PARAMS / 1e9}B model uses mixed-precision Adam. Following the ZeRO paper by Rajbhandari et al., a BF16 weight, an FP32 master weight and two FP32 moments take ${BYTES} bytes per parameter without gradients, or ${STATE} GB. This simulation assumes a ${COPY} s copy at ${STATE / COPY} GB/s across the replica, ${REPLY} s between replies and ${STEP} s per step with ${NEW.length} replicas. Step time scales with the largest share. These times are illustrative. A real job may overlap the copy with training.`,
    `这是模拟案例。抽样位置、梯度和步号取自本集讲解。${NEED} 项检查及其顺序用来演示一种加入规则。复制量按本章的 ${PARAMS / 1e9}B 模型和混合精度 Adam 估算。按 Rajbhandari 等人的 ZeRO 论文，BF16 权重、FP32 主权重和两个 FP32 动量，不计梯度，每个参数 ${BYTES} 字节，共 ${STATE} GB。这里假设整个副本以 ${STATE / COPY} GB/s 复制，用时 ${COPY} 秒，每隔 ${REPLY} 秒收到一条回复，${NEW.length} 个副本训练一步用 ${STEP} 秒。每步用时与最大份额成正比。时间仅供演示，实际训练可能和复制并行。`)
};

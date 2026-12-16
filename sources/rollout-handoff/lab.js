/* One handoff, replayed against the same clock with and without staging space.
   The two paths are independent of which one the reader inspects. The chart
   therefore remains valid when revisiting a stop. No per-frame random draws. */
const OLD = 6, NEXT = OLD + 1, TRAIN = NEXT + 1;
const BASE = [1, 2, 3, 4], N = BASE.length, WORKERS = 8;
const POLICY = BASE.map((value, i) => ({ i, version: OLD, value }));
const PAYLOAD = POLICY.map(s => ({ i: s.i, version: NEXT, value: 2 * s.value }));
const MANIFEST = PAYLOAD.map(s => ({ ...s }));
const matches = (shard, m) => shard && shard.version === m.version && shard.i === m.i && shard.value === m.value;
const score = shards => shards.reduce((s, x) => s + x.value, 0);
const PARAMS = 8.03e9, BYTES = 2, COPY = PARAMS * BYTES / GB;
const SEND = 2, LATE = 10, VERIFY = 1, TPS = 100, X_LEFT = 2000, Y_LENGTH = 500, TAKE = 40;
const DRAIN = X_LEFT / TPS, GAP = SEND + VERIFY, SWITCH = GAP + LATE;
const Y_AT = SWITCH, SEED = 201, SLOW = Math.floor(makeRng(SEED)() * WORKERS);
const SEC = t => L(`${t} s`, `${t} 秒`);
const ver = n => L(`v${n}`, `v${n}`);
const mem = copies => L(`${(copies * COPY).toFixed(2)} GB`, `${(copies * COPY).toFixed(2)} GB`);
const wait = L("Wait", "等待");
const two = L("Two buffers", "双缓冲"), one = L("One buffer", "单缓冲");
const offset = copies => copies === 1 ? DRAIN : 0;
function stopAt(p) {
  if (p.stop === "start") return 0;
  if (p.stop === "train") return TAKE;
  return offset(p.copies) + (p.stop === "gap" ? GAP : SWITCH);
}

/* Check the actual slots against one manifest. The additive probe is only
   an illustration. A matching sum never grants a reader access. */
function path(copies, slowShard, t, payload = PAYLOAD) {
  const start = offset(copies);
  const replicas = Array.from({ length: WORKERS }, (_, worker) => {
    const slots = MANIFEST.map(m => {
      const at = start + SEND + (worker === SLOW && m.i === slowShard ? LATE : 0);
      const shard = t >= at ? payload[m.i] : null;
      const ok = t >= at + VERIFY && matches(shard, m);
      return { shard, ok, at };
    });
    return { slots, ready: slots.every(s => s.ok) };
  });
  const slots = replicas[SLOW].slots, verified = slots.filter(s => s.ok).length;
  const ready = replicas.filter(r => r.ready).length, committed = ready === WORKERS;
  const active = committed ? NEXT : copies === 2 ? OLD : null;
  const readsOld = t < DRAIN, resident = readsOld || active === OLD;
  const live = active === NEXT ? slots.map(s => s.shard) : active === OLD ? POLICY : null;
  return { copies, start, slots, verified, ready, committed, active, resident,
    probe: live ? score(live) : null, draining: copies === 1 && readsOld,
    switchAt: start + SWITCH };
}

// No output changes between events apart from the fractional progress bar.
const EVENTS = [...new Set([0, DRAIN, TAKE,
  ...[1, 2].flatMap(n => [SEND, GAP, SEND + LATE, SWITCH, SWITCH + Y_LENGTH / TPS].map(d => d + offset(n)))])].sort((a, b) => a - b);
function snapshot(p, t) {
  const dual = path(2, p.shard, t), single = path(1, p.shard, t);
  const a = p.copies === 2 ? dual : single, learner = t < TAKE ? NEXT : TRAIN;
  // X was running at publication. Y asks at the first possible staged
  // commit. At a tie we publish before admitting the next request.
  const yStart = Math.max(Y_AT, a.switchAt);
  const jobs = [
    { name: L("X", "X"), version: OLD, start: 0, end: DRAIN },
    { name: L("Y", "Y"), version: t >= yStart ? a.active : null, start: yStart, end: yStart + Y_LENGTH / TPS }
  ];
  for (const j of jobs) {
    j.done = t >= j.end;
    j.age = j.version === null ? null : learner - j.version;
    j.kept = t >= TAKE && j.done && j.age <= p.lag;
  }
  const finished = jobs.filter(j => j.done).length, kept = jobs.filter(j => j.kept).length;
  const overwrite = a.slots.map((s, i) => s.shard || POLICY[i]);
  const mixed = overwrite.some(s => s.version === OLD) && overwrite.some(s => s.version === NEXT);
  const v = { t, dual, single, a, learner, jobs, finished, kept, overwrite, mixed,
    unsafe: score(overwrite), lag: p.lag, nextEvent: EVENTS.find(e => e > t) || TAKE, held: t === stopAt(p) };
  v.result = result(v);
  return v;
}

function makeSim(p0) {
  // The kit owns Play, Space, visibility and Restart. A requested stop
  // caps the model clock itself, including when a frame crosses an event.
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let p = p0, goal = stopAt(p), t = reduced ? goal : 0, view = snapshot(p, t);
  function seek(sec, force) {
    t = clamp(sec, 0, goal);
    // Only the current phase’s progress bar needs the fractional clock.
    if (force || t >= view.nextEvent || view.held !== (t === goal)) view = snapshot(p, t);
    else view.t = t;
  }
  return {
    get t() { return Math.floor(t); },  // align chart samples to whole seconds
    advance(sec) { if (t < goal) seek(t + sec); },
    set(next) {
      p = next; goal = stopAt(p);
      seek(reduced ? goal : t, true);
    },
    view: () => view,
    __seek: sec => seek(sec, true)
  };
}

function result(v) {
  const { a, jobs, t, learner, lag, kept, finished } = v;
  const say = (head, text, cls = "") => ({ head, text, cls });
  if (t >= TAKE) return say(L("Training checks both answers", "训练端检查两条回答"),
    L(`At ${ver(learner)}, X is ${jobs[0].age} updates behind and Y is ${jobs[1].age} behind, so a limit of ${lag} keeps ${kept} of ${finished} answers.`,
      `训练端到了 ${ver(learner)}，X 落后 ${jobs[0].age} 版，Y 落后 ${jobs[1].age} 版。允许落后 ${lag} 版，${finished} 条回答中能用 ${kept} 条。`));
  if (t < SEND) return say(L("X is already running", "X 正在生成"),
    L(`X reads ${ver(OLD)}. On the same test input, ${ver(OLD)} scores ${score(POLICY)} and ${ver(NEXT)} scores ${score(MANIFEST)}.`,
      `X 在用 ${ver(OLD)}。同一个测试输入，${ver(OLD)} 得 ${score(POLICY)} 分，${ver(NEXT)} 得 ${score(MANIFEST)} 分。`));
  if (finished === jobs.length) return say(L("Both answers are waiting", "两条回答都已完成"),
    L(`X finished on ${ver(jobs[0].version)} and Y on ${ver(jobs[1].version)}. The learner will check their age at ${SEC(TAKE)}.`,
      `X 用 ${ver(jobs[0].version)} 跑完，Y 用 ${ver(jobs[1].version)} 跑完。到 ${SEC(TAKE)} 训练端才检查版本差。`));
  if (a.committed) return say(L("New requests can switch", "新请求可以切换了"),
    L(`All ${WORKERS} samplers verified ${ver(NEXT)} by ${SEC(a.switchAt)}. ${a.resident ? `Y started right away, while X keeps reading ${ver(OLD)}.` : `X finished on ${ver(OLD)}, and Y waited ${SEC(jobs[1].start - Y_AT)} to start.`}`,
      `${SEC(a.switchAt)} 时，${WORKERS} 个采样端都核对完了 ${ver(NEXT)}。${a.resident ? `Y 一到就能开始，X 继续读 ${ver(OLD)}。` : `X 已经用 ${ver(OLD)} 跑完，Y 等了 ${SEC(jobs[1].start - Y_AT)} 才开始。`}`), "good");
  if (a.draining) return say(L("X still needs the buffer", "X 还在读旧权重"),
    L(`X needs ${ver(OLD)} until ${SEC(DRAIN)}, so the sampler can't start replacing its ${N} shards yet.`,
      `X 要用 ${ver(OLD)} 一直算到 ${SEC(DRAIN)}，这 ${N} 片权重暂时都不能换。`));
  if (v.mixed && a.verified === N - 1) return say(
    a.active === OLD ? L("The old copy can serve", "旧副本还能接新请求") : L("New requests have to wait", "新请求只能等"),
    a.active === OLD
      ? L(`With ${a.verified} of ${N} shards checked here, ${ver(OLD)} still scores ${a.probe}. Overwriting those slots would give ${v.unsafe}.`,
          `这里才核对完 ${a.verified}/${N} 片，完整的 ${ver(OLD)} 仍得 ${a.probe} 分。原地覆盖这几片就会得 ${v.unsafe} 分。`)
      : L(`Only ${a.verified} of ${N} shards have passed here. The sole buffer now holds part of ${ver(NEXT)}, so Y is still waiting.`,
          `这里才核对完 ${a.verified}/${N} 片，唯一的 buffer 只装了部分 ${ver(NEXT)}，Y 还在等。`));
  if (a.slots.every(s => s.shard)) return say(L("The last check is still running", "最后一片还在核验"),
    L(`All ${N} shards have arrived, but only ${a.verified} have passed. The last check takes ${SEC(VERIFY)}.`,
      `${N} 片已到齐，只有 ${a.verified} 片通过。最后一片还要核验 ${SEC(VERIFY)}，才能接入新请求。`));
  return say(L("Checking the new copy", "在核对新版权重"),
    L(`${a.ready} of ${WORKERS} samplers have verified the whole set, so none can start on ${ver(NEXT)} yet.`,
      `${WORKERS} 个采样端中有 ${a.ready} 个核对完了整套权重，还没有一个能用 ${ver(NEXT)} 开始生成。`));
}

const start = L("Start", "起点"), gap = L("Gap", "缺片"), swap = L("Switch", "切换"), train = L("Train", "训练");
const preset = { copies: 2, shard: N - 1, lag: 1, stop: "start" };
const normal = { ...preset, stop: "train" };
const at = (stop, copies = 2, lag = preset.lag) => snapshot({ ...preset, copies, stop, lag }, stopAt({ copies, stop }));
const partial = at("gap"), staged = at("switch"), drained = at("switch", 1);
const strict = at("train"), loose = at("train", 2, 2);
const sumLine = shards => shards.map(s => s.value).join(" + ") + " = " + score(shards);
const action = a => a.active === null ? wait : ver(a.active);

// The lab renders try as HTML. Native radio choices keep a reader's prediction
// visible next to the folded answer. Choosing a destination starts the clock.
function predict(choices, instruction) {
  const options = choices.map(s => `<label style="cursor:pointer;white-space:nowrap"><input type="radio" name="guess"> ${s}</label>`).join("");
  return `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;margin:6px 0">${L("Your prediction", "先猜一猜")}${options}</div>${instruction}`;
}
// A correct sum alone cannot catch swapped contributions or a stale version.
function rejectsBadSets() {
  const swapped = PAYLOAD.map(s => ({ ...s })), stale = PAYLOAD.map(s => ({ ...s }));
  const first = swapped[0].value;
  swapped[0].value = swapped[1].value;
  swapped[1].value = first;
  stale[0].version = OLD;
  return [swapped, stale].every(bad => score(bad) === score(MANIFEST) &&
    path(2, preset.shard, TAKE, bad).active === OLD && path(1, preset.shard, TAKE, bad).active === null);
}
const startsHere = v => v.held && v.t === 0 && v.a.verified === 0 && v.a.slots.length === 4 && v.jobs[0].version === 6 && score(POLICY) === 10 && score(MANIFEST) === 20;
const readyAt = (v, t) => v.held && v.t === t && v.a.ready === 8 && v.a.verified === 4 && v.a.committed &&
  v.a.active === 7 && v.a.probe === 20 && v.jobs[1].version === 7 && v.jobs[1].start === t;
const ages = v => v.held && v.t === 40 && v.learner === 8 && v.finished === 2 && !v.a.resident &&
  v.jobs[0].version === 6 && v.jobs[0].age === 2 && v.jobs[1].version === 7 && v.jobs[1].age === 1;

const LAB = {
  makeSim,
  lede: L("Which weights can a rollout worker read while the trainer sends an update? Follow a simulated handoff, choose which shard arrives late and compare the space for one copy with the space for two. The curve marks your changes, and the lag limit decides which answers the learner can use.",
    "训练端在传新权重，采样端此时能读哪一版？在这次模拟中，你可以指定哪一片晚到，比较单缓冲和双缓冲，再改动训练端允许的版本差，看哪些回答还能用。每次改动都会标在曲线上。"),
  start: L("<b>Follow one handoff.</b> The group switches only when every sampler has checked every shard. Pick a question to predict the outcome, or revisit a stop with the “Run to” control.",
    "<b>跟着一次权重切换走。</b>所有采样端都核对完每一片，新请求才一起切换。选一个问题先猜结果，或用“运行到”回看任一时刻。"),
  flowTitle: L("POST-TRAINING · WEIGHTS RETURN FROM POLICY UPDATE TO ROLLOUT", "后训练 · 权重从策略更新环节传回 rollout"),
  enter: "update", speed: 2, speeds: [1, 2, 4], settle: TAKE + 1,
  controls: [
    { id: "stop", type: "seg", label: L("Run to", "运行到"), short: L("the stop", "停靠点"), value: normal.stop,
      options: [ ["start", start], ["gap", gap], ["switch", swap], ["train", train] ],
      hint: p => L(`The clock stops at ${SEC(stopAt(p))}. Choose a later stop to continue or an earlier one to look back.`,
        `模拟时钟会停在 ${SEC(stopAt(p))}。选后面的时刻继续，选前面的时刻回看。`) },
    { id: "copies", type: "seg", label: L("Space for weights", "权重显存"), short: L("weight storage", "权重显存"), value: normal.copies,
      options: [ [1, one], [2, two] ],
      hint: p => L(`${mem(p.copies)} per sampler. ${p.copies === 1 ? "X must finish before the new weights can load." : "X can keep reading while the other copy loads."}`,
        `每个采样端 ${mem(p.copies)}。${p.copies === 1 ? "得等 X 跑完，腾出空间才能装新版。" : "另一块 buffer 装新版时，X 还能接着读旧版。"}`) },
    { id: "shard", type: "select", label: L("Which shard is late?", "哪片晚到？"), short: L("the late shard", "晚到的分片"), value: normal.shard,
      options: BASE.map((x, i) => [i, L(`Shard ${i + 1}  ·  +${x} → +${MANIFEST[i].value}`, `第 ${i + 1} 片  ·  +${x} → +${MANIFEST[i].value}`)]),
      hint: () => L(`Only sampler ${SLOW + 1} waits an extra ${SEC(LATE)}. Each shard adds its number to the test score.`,
        `只有采样端 ${SLOW + 1} 要多等 ${SEC(LATE)}。测试得分就是各片的数字相加。`) },
    { id: "lag", type: "seg", label: L("How far behind can an answer be?", "回答最多能落后几版？"), short: L("the lag limit", "版本差上限"), value: normal.lag,
      options: [NEXT - OLD, TRAIN - OLD].map(n => [n, L(n === 1 ? `${n} update` : `${n} updates`, `${n} 版`)]),
      hint: () => L(`The learner checks the recorded versions when it takes the answers at ${SEC(TAKE)}.`,
        `到 ${SEC(TAKE)} 训练端取用回答时，才会检查每条回答记下的版本。`) }
  ],
  questions: [
    { k: L("ONE SHARD LATE", "还差一片"), q: L(`What score would you get if you overwrote the first ${partial.a.verified} shards?`,
        `先到的 ${partial.a.verified} 片直接盖掉旧权重，测试会得几分？`),
      set: { ...preset }, speed: 1,
      try: predict([score(POLICY), partial.unsafe, score(MANIFEST)],
        L("Choose Gap to compare the live copy with an overwrite. Then choose Switch and watch which version Y reads.",
          "选“缺片”，比较保留旧副本和原地覆盖的得分。再选“切换”，看 Y 读的是哪一版。")),
      ans: () => L(`With shard ${preset.shard + 1} still on ${ver(OLD)}, overwriting gives ${sumLine(partial.overwrite)}. The separate buffer keeps the live score at ${partial.a.probe}. Only ${partial.a.ready} of ${WORKERS} samplers are ready, so they all wait to use ${ver(NEXT)}. At ${SEC(staged.t)}, Y starts on the complete set, which scores ${staged.a.probe}, while X keeps reading ${ver(OLD)}.`,
        `第 ${preset.shard + 1} 片还是 ${ver(OLD)} 的，原地覆盖会得到 ${sumLine(partial.overwrite)}。双缓冲保住了旧副本，得分仍是 ${partial.a.probe}。只有 ${partial.a.ready}/${WORKERS} 个采样端准备好，所以谁都不能先用 ${ver(NEXT)}。到 ${SEC(staged.t)}，Y 开始用得分为 ${staged.a.probe} 的整套新版，X 继续读 ${ver(OLD)}。`),
      checks: [{ run: 5, expect: v => startsHere(v) && rejectsBadSets(), says: L("A matching score alone cannot open the buffer", "得分正确也不能跳过核验"),
        then: { set: { stop: "gap" }, run: 6,
          expect: v => v.held && v.t === 3 && v.a.verified === 3 && v.a.ready === 7 && !v.a.committed && v.a.active === 6 && v.a.slots[3].shard === null &&
            v.mixed && v.unsafe === 16 && v.overwrite.map(x => x.value).join() === "2,4,6,4" && v.a.probe === 10 && v.jobs[1].version === null,
          says: L("The incomplete copy stays hidden", "不完整的副本对读者不可见"),
          then: { set: { stop: "switch" }, run: 9.25, expect: v => v.t < 13 && v.a.slots.every(s => s.shard) && v.a.verified === 3 && v.a.ready === 7 && VERIFY === 1 && !v.a.committed,
            says: L("Arrival alone cannot open the buffer", "到齐后还要核验"),
            then: { run: 2, expect: v => readyAt(v, 13) && v.a.resident && v.jobs[0].version === 6 && !v.jobs[0].done && v.jobs[1].start - Y_AT === 0,
              says: L("Y switches while X stays pinned", "Y 切到新版，X 仍用旧版") } } } }] },
    { k: L("ONE BUFFER", "只够放一套"), q: L(`With one buffer, how long does Y wait after arriving at ${SEC(Y_AT)}?`,
        `只放得下一套权重，Y 在 ${SEC(Y_AT)} 到达后要等多久？`),
      set: { ...preset, copies: 1 }, speed: 2,
      try: predict([SEC(LATE), SEC(drained.t - Y_AT), SEC(drained.t)],
        L("Choose Gap to see what replaced X’s weights, then Switch to see when Y starts. Select Two buffers to revisit the earlier switch.",
          "选“缺片”，看 X 用过的那块显存里装了什么。再选“切换”，看 Y 何时开始。换成“双缓冲”，回看提前切换的时刻。")),
      ans: () => L(`X needs the only copy of the weights, ${mem(1)}, until ${SEC(DRAIN)}. The last shard then takes ${SEC(SEND + LATE)} to arrive and ${SEC(VERIFY)} to check, so Y starts at ${SEC(drained.t)} after waiting ${SEC(drained.t - Y_AT)}. With ${mem(2)}, the transfer starts immediately and Y starts at ${SEC(staged.t)}.`,
        `唯一的 ${mem(1)} 副本要让 X 用到 ${SEC(DRAIN)}。之后最后一片用 ${SEC(SEND + LATE)} 传到，再用 ${SEC(VERIFY)} 核验。Y 到 ${SEC(drained.t)} 才开始，等了 ${SEC(drained.t - Y_AT)}。若有 ${mem(2)}，一发布就能传，Y 在 ${SEC(staged.t)} 就能开始。`),
      checks: [{ run: 3, expect: v => startsHere(v) && v.a.draining && COPY === 16.06, says: L("Only X can read the single buffer", "单缓冲只供 X 读"),
        then: { set: { stop: "gap" }, run: 25,
          expect: v => v.held && v.t === 23 && v.a.start === 20 && v.a.ready === 7 && !v.a.resident && v.a.active === null && v.a.verified === 3 && v.jobs[1].version === null,
          says: L("Y waits after X releases its copy", "X 释放后 Y 还要等"),
          then: { set: { stop: "switch" }, run: 12,
            expect: v => readyAt(v, 33) && v.a.slots[3].at - v.a.start === 12 && v.t - v.a.slots[3].at === 1 &&
              Y_AT === 13 && v.jobs[1].start - Y_AT === 20,
            says: L("The single buffer reopens after verification", "核验完才重新接活"),
            then: { set: { copies: 2 }, run: 1, expect: v => readyAt(v, 13) && v.a.start === 0 && v.jobs[1].start === 13 && COPY * 2 === 32.12,
              says: L("Staging overlaps the old reader", "传新版和读旧版可以同时进行") } } } }] },
    { k: L("AGE AT TRAINING", "训练时的版本差"), q: L(`At ${ver(TRAIN)}, how many answers are at most ${preset.lag} update behind?`,
        `训练端到了 ${ver(TRAIN)}，最多允许落后 ${preset.lag} 版，能用几条回答？`),
      set: { ...preset }, speed: 2,
      try: predict(Array.from({ length: strict.jobs.length + 1 }, (_, i) => String(i)),
        L("Choose Switch to read the version on each request. Choose Train, then allow one more update of lag.",
          "选“切换”，看两条请求各自记下的版本。再选“训练”，然后把允许的版本差放宽一版。")),
      ans: () => L(`At ${SEC(strict.t)}, the learner is on ${ver(TRAIN)}. X used ${ver(OLD)}, which is ${strict.jobs[0].age} updates behind, while Y used ${ver(NEXT)}, only ${strict.jobs[1].age} behind. So the learner keeps ${strict.kept} of ${strict.finished} answers. Allowing a gap of ${loose.lag} keeps ${loose.kept}, even though neither request changed weights.`,
        `到 ${SEC(strict.t)}，X 用的 ${ver(OLD)} 比 ${ver(TRAIN)} 落后 ${strict.jobs[0].age} 版，Y 用的 ${ver(NEXT)} 只落后 ${strict.jobs[1].age} 版，所以 ${strict.finished} 条里只留 ${strict.kept} 条。放宽到 ${loose.lag} 版，同样的回答就能留 ${loose.kept} 条。`),
      checks: [{ run: 3, expect: startsHere, says: L("Both requests face the same rule", "两条请求用同一条规则"),
        then: { set: { stop: "switch" }, run: 15, expect: v => readyAt(v, 13) && v.jobs[0].version === 6 && v.jobs[0].age === 1 && v.a.resident,
          says: L("The two readers use different complete copies", "两条请求各用一套完整权重"),
          then: { set: { stop: "train" }, run: 30, expect: v => ages(v) && v.lag === 1 && v.kept === 1 && !v.jobs[0].kept && v.jobs[1].kept,
            says: L("Only Y is recent enough", "只有 Y 够新"),
            then: { set: { lag: 2 }, run: 1, expect: v => ages(v) && v.lag === 2 && v.kept === 2,
              says: L("Both pass the wider limit", "放宽后都能用") } } } }] }
  ],
  probe: v => ({ checked: v.a.verified, ready: v.a.ready, active: action(v.a), live: v.a.probe, overwrite: v.unsafe,
    versions: v.jobs.map(j => j.version), kept: v.kept }),
  flow(v) {
    return {
      prompts: { text: v.t < Y_AT ? L("X", "X") : L("X\nY", "X\nY") },
      rollout: { text: action(v.a) },
      update: { text: ver(v.learner) }
    };
  },
  verdict: v => v.result,
  metrics(v) {
    const a = v.a;
    return [
      [L("Shards checked", "核验通过"), `${a.verified} / ${N}`, L(`sampler ${SLOW + 1}`, `采样端 ${SLOW + 1}`)],
      [L("Samplers ready", "就绪采样端"), `${a.ready} / ${WORKERS}`, L(`for ${ver(NEXT)}`, `可用 ${ver(NEXT)}`)],
      [L("New requests", "新请求"), action(a), a.probe === null ? L("closed", "暂停接入") : L(`score ${a.probe}`, `得分 ${a.probe}`)],
      [v.t < TAKE ? L("Age check at", "取用时刻") : L("Kept for training", "训练留用"), v.t < TAKE ? SEC(TAKE) : `${v.kept} / ${v.finished}`,
        L(`${v.finished} finished`, `已完成 ${v.finished} 条`)]
    ];
  },
  formula(p, v) {
    const a = v.a;
    if (v.t >= TAKE) {
      const count = lag => v.jobs.filter(j => j.done && j.age <= lag).length;
      return L(`At ${ver(v.learner)}, X is ${TRAIN} − ${OLD} = ${v.jobs[0].age} updates behind and Y is ${TRAIN} − ${NEXT} = ${v.jobs[1].age} behind.\nLag ≤ ${strict.lag} keeps ${count(strict.lag)}/${v.finished}     ·     Lag ≤ ${loose.lag} keeps ${count(loose.lag)}/${v.finished}`,
        `训练端到了 ${ver(v.learner)}，X 落后 ${TRAIN} − ${OLD} = ${v.jobs[0].age} 版，Y 落后 ${TRAIN} − ${NEXT} = ${v.jobs[1].age} 版。\n允许落后 ${strict.lag} 版，留 ${count(strict.lag)}/${v.finished} 条   ·   允许落后 ${loose.lag} 版，留 ${count(loose.lag)}/${v.finished} 条`);
    }
    if (v.mixed && a.copies === 2) return L(`Serving ${ver(OLD)}     ${sumLine(POLICY)}\nIf each arrival overwrote its slot     ${sumLine(v.overwrite)}\nComplete ${ver(NEXT)}     ${sumLine(MANIFEST)}`,
      `在用的 ${ver(OLD)}　${sumLine(POLICY)}\n假如每片一到就覆盖　${sumLine(v.overwrite)}\n完整的 ${ver(NEXT)}　${sumLine(MANIFEST)}`);
    if (v.t < SEND) return L(`Same input, two complete policies\n${ver(OLD)}   ${sumLine(POLICY)}     ·     ${ver(NEXT)}   ${sumLine(MANIFEST)}`,
      `同一个输入，分别跑两套完整策略\n${ver(OLD)}　${sumLine(POLICY)}　·　${ver(NEXT)}　${sumLine(MANIFEST)}`);
    return L(`Two buffers   ${mem(2)}   ·   ${SEC(SEND)} + ${SEC(LATE)} late + ${SEC(VERIFY)} to check = ${SEC(v.dual.switchAt)}\nOne buffer    ${mem(1)}   ·   ${SEC(DRAIN)} for X + ${SEC(v.dual.switchAt)} = ${SEC(v.single.switchAt)}`,
      `双缓冲　${mem(2)}　·　传输 ${SEC(SEND)} + 晚到 ${SEC(LATE)} + 核验 ${SEC(VERIFY)} = ${SEC(v.dual.switchAt)}\n单缓冲　${mem(1)}　·　等 X 跑完 ${SEC(DRAIN)} + ${SEC(v.dual.switchAt)} = ${SEC(v.single.switchAt)}`);
  },
  chart: {
    title: L(`HOW MANY SAMPLERS HAVE VERIFIED ${ver(NEXT)}?`, `有多少个采样端核对完了 ${ver(NEXT)}？`),
    every: 1, span: TAKE, max: WORKERS,
    series: [
      { key: "dual", label: two, color: "orange" },
      { key: "single", label: one, color: "ink-3", dash: true }
    ],
    sample: v => ({ dual: v.dual.ready, single: v.single.ready })
  },
  zoom: {
    height: 302,
    caption: () => L(`SAMPLER ${SLOW + 1} · WHICH COPY CAN A NEW REQUEST READ?`, `采样端 ${SLOW + 1} · 新请求能读哪一版？`),
    note: (p, v) => {
      const name = { start, gap, switch: swap, train }[p.stop];
      return v.held ? L(`Stopped at ${name} · ${SEC(stopAt(p))}`, `已停在“${name}” · ${SEC(stopAt(p))}`)
        : L(`Next stop · ${name}`, `下一站 · ${name}`);
    },
    legend: [
      ["blue", L(`${ver(OLD)} weights`, `${ver(OLD)} 权重`)],
      ["orange", L(`${ver(NEXT)} weights`, `${ver(NEXT)} 权重`)],
      ["ink", L("✓ checked against the manifest", "✓ 与清单一致"), "line"],
      ["ink-3", L("waiting for a shard", "分片还在路上"), "line dash"]
    ],
    draw(g, w, h, C, v, p, K) {
      const { a, t } = v, small = w < 490, tiny = w < 340, fs = small ? 11 : 13;
      const left = small ? 37 : 80, right = small ? 55 : 100, step = (w - left - right) / N;
      const half = (w - 10) / 2;
      g.save();
      g.textBaseline = "middle"; g.textAlign = "center";
      function label(text, x, y, width, size = fs, color = C.ink, weight = 600) {
        g.fillStyle = color; g.font = `${weight} ${size}px Inter,system-ui,sans-serif`;
        g.fillText(K.clip(g, text, width), x, y);
      }
      function box(x, y, width, height, fill, stroke, dash = false) {
        K.round(g, x, y, width, height, 6);
        g.fillStyle = fill; g.fill();
        if (stroke) {
          g.strokeStyle = stroke; g.lineWidth = 1.25; g.setLineDash(dash ? [4, 3] : []);
          g.stroke(); g.setLineDash([]);
        }
      }
      // The two columns share one clock. Only the selected buffer is opened below.
      [v.dual, v.single].forEach((side, i) => {
        const x = i * (half + 10), cx = x + half / 2;
        box(x + 1, 1, half - 2, 60, C.paper, side === a ? C.ink : C.line2);
        label(`${i ? one : two} · ${mem(side.copies)}`, cx, 17, half - 6, tiny ? 10 : fs, C.ink2);
        const state = side.active === null ? L("New work waits", "新请求等待") :
          L(`New work → ${action(side)}`, `新请求 → ${action(side)}`);
        label(state, cx, 40, half - 8, small ? 13 : 16, side.active === null ? C.ink3 : C.ink, 720);
      });
      for (let i = 0; i < N; i++) {
        const x = left + (i + .5) * step;
        label(small ? String(i + 1) : L(`Shard ${i + 1}`, `第 ${i + 1} 片`), x, 80, step - 3, fs, C.ink3);
      }
      const rhs = (s, y) => label(s, w - right / 2, y, right - 3, fs);
      function row(y, version, slots, status) {
        label(ver(version), left / 2, y, left - 4, fs + 1);
        slots.forEach((s, i) => {
          const x = left + step * i + 2, width = step - 4, old = version === OLD, cell = s.shard;
          box(x, y - 21, width, 42, !cell ? C.fill : old ? C.blueSoft : C.orangeSoft,
            !cell ? C.ink3 : old ? C.blue : C.orange, !cell);
          if (cell) {
            label(`+${cell.value}`, x + width / 2, y - 6, width - 3, fs + 2);
            label(s.ok ? L("✓", "✓") : L("…", "…"), x + width / 2, y + 10, width - 3, fs, C.ink2);
          } else {
            label(L("···", "···"), x + width / 2, y - 3, width - 4, fs, C.ink3);
            if (i === p.shard) {
              const f = clamp((t - a.start) / (s.at - a.start), 0, 1);
              g.fillStyle = C.orange; g.fillRect(x + 4, y + 12, (width - 8) * f, 3);
            }
          }
        });
        rhs(status, y);
      }
      function empty(y, text) {
        box(left + 2, y - 21, step * N - 4, 42, C.fill);
        label(text, left + step * N / 2, y, step * N - 10, fs, C.ink3);
      }
      if (a.resident) row(111, OLD, POLICY.map(shard => ({ shard, ok: true })),
        a.active === OLD ? L("Live", "在用") : L("X only", "仅 X"));
      else empty(111, a.copies === 1 ? L("Reused below ↓", "原位换成下方这套 ↓") : L("X finished · freed", "X 跑完，已释放"));
      if (a.draining) empty(162, L("Waiting for X", "等 X 跑完"));
      else row(162, NEXT, a.slots, a.committed ? L("Live", "在用") : L("Closed", "未开放"));
      const line = a.committed ? L(`${a.ready}/${WORKERS} ready · ${ver(NEXT)} open for new work`, `${a.ready}/${WORKERS} 就绪 · 新请求已切到 ${ver(NEXT)}`) :
        L(`${a.ready}/${WORKERS} ready · ${ver(NEXT)} closed to all`, `${a.ready}/${WORKERS} 就绪 · 谁都不能先用 ${ver(NEXT)}`);
      label(line, w / 2, 204, w - 8, fs + 1, C.ink, 700);
      // At the gap, compare the two possible reads on the same input.
      // The mixed row is a counterfactual, never fed into the safe path.
      if (a.copies === 2 && v.mixed) {
        [POLICY, v.overwrite].forEach((shards, i) => {
          const x = i * (half + 10), cx = x + half / 2, pitch = (half - 12) / N;
          box(x + 1, 224, half - 2, h - 226, C.paper, i ? C.red : C.line2);
          label(i ? L("If overwritten", "假如原地覆盖") : L("Live copy", "在用的副本"), cx, 238, half - 6, fs);
          shards.forEach((s, k) => {
            const dx = x + 6 + k * pitch;
            box(dx + 1, 250, pitch - 2, 20, s.version === OLD ? C.blueSoft : C.orangeSoft);
            label(ver(s.version), dx + pitch / 2, 260, pitch - 3, fs);
          });
          label(L(`Score ${score(shards)}`, `得分 ${score(shards)}`), cx, 285, half - 6, fs + 2, C.ink, 720);
        });
        g.restore();
        return;
      }
      v.jobs.forEach((j, i) => {
        const x = i * (half + 10), cx = x + half / 2, pending = j.version === null;
        const state = pending ? (t < Y_AT ? L("Due", "将到达") : wait) :
          t >= TAKE ? (j.kept ? L("Keep", "留用") : L("Too old", "过期")) :
          j.done ? L("Done", "已完成") : L("Running", "生成中");
        const detail = pending ? (t < Y_AT ? L(`at ${SEC(Y_AT)}`, `${SEC(Y_AT)} 到达`) : L("Buffer closed", "等权重就绪")) :
          t >= TAKE ? L(`Lag ${j.age} ${j.kept ? "≤" : ">"} ${v.lag}`, `版本差 ${j.age} ${j.kept ? "≤" : ">"} ${v.lag}`) :
          i ? L(`Started at ${SEC(j.start)}`, `${SEC(j.start)} 开始`) : L(`Ends at ${SEC(j.end)}`, `${SEC(j.end)} 结束`);
        box(x + 1, 224, half - 2, h - 226, pending ? C.fill : j.version === OLD ? C.blueSoft : C.orangeSoft, null);
        label(`${j.name}${pending ? "" : " · " + ver(j.version)}`, cx, 239, half - 6, fs, C.ink2);
        label(state, cx, 261, half - 6, fs + 3, t >= TAKE && !j.kept ? C.red : C.ink, 740);
        label(detail, cx, 284, half - 6, fs, C.ink2);
        // While replacing a single copy, X must release it first. After
        // commit follow the final reader, then the wait for training.
        const last = a.copies === 1 ? 1 : 0;
        if ((a.draining && i === 0) || (a.committed && i === last && !j.done)) {
          g.fillStyle = j.version === OLD ? C.blue : C.orange;
          g.fillRect(x + 8, 294, (half - 16) * (t - j.start) / (j.end - j.start), 3);
        }
      });
      if (v.finished === v.jobs.length && t < TAKE) {
        const done = Math.max(...v.jobs.map(j => j.end));
        g.fillStyle = C.ink3;
        g.fillRect(2, 216, (w - 4) * (t - done) / (TAKE - done), 3);
      }
      g.restore();
    }
  },
  how: [
    [L("What the sampler reads", "采样端读哪套权重"),
      L(`Every token needs all ${N} shards. On one test input the old policy scores ${score(POLICY)} and the new one scores ${score(MANIFEST)}. If you overwrite each slot as its shard arrives, the sampler can read a mix of versions that nobody trained.`,
        `每生成一个 token 都要读全 ${N} 片。同一个输入，旧策略得 ${score(POLICY)} 分，新策略得 ${score(MANIFEST)} 分。若每片一到就覆盖，采样端可能读到新旧拼在一起、谁也没训练过的策略。`)],
    [L("Who can switch", "谁能先切换"),
      L(`Each sampler checks the version and contents of every shard against the trainer’s manifest. One late shard keeps the whole group off ${ver(NEXT)}, even when the other ${WORKERS - 1} samplers have everything they need. The test score only helps you see a mix.`,
        `每个采样端都照训练端给的清单逐片核对版本和内容。只要有一片没通过，即使其余 ${WORKERS - 1} 个采样端已就绪，整组也不能切到 ${ver(NEXT)}。测试分数只是为了让你看出混用的后果。`)],
    [L("Why X keeps its copy", "为什么要给 X 留着旧版"),
      L(`A second buffer lets new requests use ${ver(OLD)} throughout the transfer. After the group switches, X finishes on its original copy while Y starts on ${ver(NEXT)}. The sampler frees the old copy once its last reader finishes.`,
        `有第二块 buffer 时，传输期间新请求也能用完整的 ${ver(OLD)}。整组切换后，Y 开始读 ${ver(NEXT)}，X 继续用原来的副本。最后一条旧请求读完，才能释放这块显存。`)],
    [L("What one buffer costs", "单缓冲要等多久"),
      L(`With room for one copy the sampler stops taking requests, waits for X to finish, then loads the new shards into that space. Y waits until every check passes. If a transfer fails, the sampler stays closed.`,
        `只够放一套时，采样端先停接新请求，等 X 跑完，再把新分片装进腾出来的空间。Y 要等全部核验通过。传输失败就继续等。`)],
    [L("When age matters", "什么时候算版本差"),
      L(`Each answer carries the version it used. As the learner moves to ${ver(TRAIN)}, X falls another update behind. The learner compares that gap with the limit when it takes the answers.`,
        `每条回答都记着自己用的版本。训练端到了 ${ver(TRAIN)}，X 又多落后一版。训练端取用回答时，才把这个差值和上限比较。`)],
    [L("Reading the curve", "怎么看曲线"),
      L(`The two runs start together. Each line counts samplers that have checked every shard. New work switches when the line reaches ${WORKERS}. Revisiting a stop keeps the curve up to the furthest time you’ve seen.`,
        `两种方案从同一时刻算起。每条线记录核对完整套权重的采样端数，升到 ${WORKERS} 才能切换新请求。回看时曲线会保留到你看过的最晚时刻。`)]
  ],
  fine: L(`Simulated case. The versions and additive test come from this episode. For scale, Meta’s Llama 3.1 8B model configuration gives about ${PARAMS / 1e9} billion parameters. At ${BYTES} bytes per BF16 parameter, each of ${N} equal shards takes about ${(COPY / N).toFixed(3)} GB. Weight totals exclude KV cache and runtime memory. We assume ${WORKERS} samplers, parallel transfers of ${SEC(SEND)}, an extra ${SEC(LATE)} for one shard on one sampler, and ${SEC(VERIFY)} per check in parallel. At ${TPS} tokens per second, X has ${X_LEFT} tokens left and Y generates ${Y_LENGTH}. Y arrives at ${SEC(Y_AT)}, just after the staged switch. Other work advances the learner at ${SEC(TAKE)}. These timings and the lag rule are illustrative.`,
    `这是模拟案例。版本号和加法测试沿用本集讲解。显存量级参考 Meta 的 Llama 3.1 8B 模型配置，约 ${PARAMS / 1e8} 亿个参数，每个 BF16 参数占 ${BYTES} 字节，均分成 ${N} 片，每片约 ${(COPY / N).toFixed(3)} GB。这里只算权重，没算 KV cache 和运行时。假设 ${WORKERS} 个采样端并行接收分片，传输用 ${SEC(SEND)}，其中一个采样端有一片晚到 ${SEC(LATE)}，各片并行核验，每片 ${SEC(VERIFY)}。每秒生成 ${TPS} 个 token，X 还剩 ${X_LEFT} 个，Y 要生成 ${Y_LENGTH} 个。Y 在 ${SEC(Y_AT)} 双缓冲切换后立即到达。训练端用其他数据更新，在 ${SEC(TAKE)} 取用这两条回答。时间和版本差上限都是示例设定。`)
};

/* Time to quality: a baseline run and a run in a new number format race to the same held-out target, live.
   Built by scripts/lab.py into episodes/time-to-quality/interactive.html; checked headless by scripts/lab_check.py.
   A simulated case at the episode's toy scale (1 s steps, a target of 80 reached at about step 100), not a
   measurement of any real model or format. The check noise is the sampling error of a held-out set of n examples. */
const LAUNCH = 10, BUDGET = 250, TARGET = 80, TAU = 96 / Math.log(50 / 12), SHIPS = [15, 45, 50];   // ship stages end this long after the pass: bundle, canary, gate
const qual = E => 92 - 50 * Math.exp(-E / TAU);           // the true held-out score after E steps' worth of learning: 42 at the start, 80 at 96
const slope = () => 50 / TAU * Math.exp(-96 / TAU);       // score points per step where it crosses 80
const sig = (n, s) => 100 * Math.sqrt(clamp(s / 100, 0.01, 0.99) * (1 - clamp(s / 100, 0.01, 0.99)) / n);
const RECIPES = [
  { id: "same", st: 1.0, extra: 0, name: L("Same as the baseline · 1 s", "与原方案相同 · 1 秒") },
  { id: "all", st: 0.8, extra: 0.30, name: L("New format everywhere · 0.8 s", "全部用新格式 · 0.8 秒") },
  { id: "keep", st: 0.85, extra: 0.05, name: L("New format, sensitive layers kept · 0.85 s", "新格式，敏感层保留原格式 · 0.85 秒") }];
const recipe = p => RECIPES.find(r => r.id === p.recipe) || RECIPES[1];
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const S1 = x => isFinite(x) ? x.toFixed(1) : "—";
const secs = x => x == null || !isFinite(x) ? "—" : (Math.round(x * 10) / 10) + " s";
/* the back-of-envelope for one run: steps to the target, rounded up to a check, and the time with every check's pause */
function plan(p, st, extra) {
  const need = 96 * (1 + extra), first = Math.ceil(need / p.every - 1e-9) * p.every, step = first + (p.confirm ? p.every : 0), checks = step / p.every;
  return { need, step, checks, time: step * st + checks * p.evalTime };
}

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const S = { t: 0, goal: 0, p: p0, race: 0, runs: [], ships: [], lucky: [], winner: null, launchAt: 0, sizeAt: 0, cid: 0 };
  function mk(kind, st, extra) {
    return { kind, st, extra, eff: (1 + 0.01 * gauss()) / (1 + extra), step: 0, E: 0, t0: S.t + LAUNCH, mode: "launch", next: S.t + LAUNCH,
      score: NaN, truth: NaN, hist: [], passT: null, passStep: null, passTrue: NaN, lucky: false, streak: 0, evals: 0, evalTime: 0, pauses: [], evalEnd: 0 };
  }
  function launch() {   // a fresh pair of runs from the same starting checkpoint, scored by the same evaluator
    const rc = recipe(S.p); S.race++; S.launchAt = S.t; S.winner = null;
    S.runs = [mk("base", 1, 0), mk("new", rc.st, rc.extra)];
  }
  function evaluate(r) {
    const tq = qual(r.E), sd = sig(S.p.setSize, tq), s = clamp(tq + sd * gauss(), 0, 100);
    r.score = s; r.truth = tq; r.evals++;
    r.hist.push({ step: r.step, s, tq, sd, t: S.t, n: S.p.setSize }); if (r.hist.length > 80) r.hist.shift();
    r.streak = s >= TARGET ? r.streak + 1 : 0;
    if (r.passT === null && r.streak >= (S.p.confirm ? 2 : 1)) {
      r.passT = S.t; r.passStep = r.step; r.passTrue = tq; r.lucky = tq < TARGET;
      if (r.lucky) { S.lucky.push(S.t); if (S.lucky.length > 200) S.lucky.shift(); }
      if (!S.winner) { S.winner = r; S.ships.push({ id: "c" + S.cid++, kind: r.kind, at: S.t }); if (S.ships.length > 6) S.ships.shift(); }   // the first run to pass is packaged and released
    }
  }
  function tick(r) {
    if (r.mode === "launch") { r.mode = "train"; r.next = S.t + r.st; return; }
    if (r.mode === "eval") { evaluate(r); }
    else if (r.mode === "train") {
      r.step++; r.E += r.eff;
      if (r.step % S.p.every === 0) {   // training pauses while the checkpoint is scored on the held-out set
        if (S.p.evalTime > 0) { r.mode = "eval"; r.next = S.t + S.p.evalTime; r.evalEnd = r.next; r.evalTime += S.p.evalTime; r.pauses.push([S.t, S.p.evalTime]); if (r.pauses.length > 80) r.pauses.shift(); return; }
        evaluate(r);
      }
    }
    if (r.step >= BUDGET) { r.mode = "done"; r.next = Infinity; return; }
    r.mode = "train"; r.next = S.t + r.st;
  }
  launch();
  return {
    get t() { return S.t; },
    advance(sec) {   // events are steps and checks of either run; time stops exactly on the goal clock
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 20000) {
        let tn = target, who = null; for (const r of S.runs) if (r.next < tn) { tn = r.next; who = r; }
        S.t = tn; if (who) tick(who);
      }
    },
    set(p, id) {
      S.p = p;
      if (id === "recipe") launch();          // a new recipe is a new pair of runs
      else if (id === "setSize") S.sizeAt = S.t;
    },
    view() {
      const [b, n] = S.runs, rel = r => r.passT === null ? null : r.passT - r.t0;
      const resid = since => { let s2 = 0, c = 0; for (const r of S.runs) for (const h of r.hist) if (h.t >= since) { s2 += (h.s - h.tq) ** 2; c++; } return c ? Math.sqrt(s2 / c) : NaN; };
      const down = S.t < S.launchAt + LAUNCH;
      return { S, b, n, relB: rel(b), relN: rel(n), down, rms: resid(S.launchAt), rmsNow: resid(Math.max(S.launchAt, S.sizeAt)), sd: sig(S.p.setSize, TARGET) };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Does a number format that makes every step faster get your model to the quality you need sooner? Two training runs start together from the same checkpoint, a baseline at 1 s a step and a run in the new format, and a held-out evaluation scores both on the same schedule until each reaches 80. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, and so is every change of state.",
    "一种让每一步都更快的数值格式，能让模型更早达到你要的质量吗？两次训练从同一个 checkpoint 同时出发，一个是每步 1 秒的原方案，一个用新格式，留出的评测集按同一个节奏给两者打分，直到各自达到 80 分。选下面一个问题，或者随意改左边的设置。你的每次改动和系统状态的每次变化，都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the new run's format on the left to launch a fresh pair of runs and see which one gets to 80 first.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换新方案的格式，重新起一对训练，看谁先到 80 分。"),
  flowTitle: L("THE WHOLE JOB · TWO RUNS RACE TO ONE TARGET", "整个任务 · 两次训练比谁先达标"),
  enter: "train",
  speed: 8, speeds: [2, 8, 32],
  settle: 3,
  controls: [
    { id: "recipe", type: "select", label: L("New run's number format", "新方案的数值格式"), short: L("the new run's format", "新方案的格式"), value: "all", options: RECIPES.map(r => [r.id, r.name]),
      hint: p => { const r = recipe(p); return L(`It needs about ${Math.round(100 * r.extra)}% more steps than the baseline to learn as much. A change launches a fresh pair of runs, which takes ${LAUNCH} s.`, `它要比原方案多走约 ${Math.round(100 * r.extra)}% 的步数，才能学到同样多。改这里会重新起一对训练，启动要 ${LAUNCH} 秒。`); } },
    { id: "every", type: "range", label: L("Evaluate every", "每隔几步评测一次"), short: L("the evaluation interval", "评测间隔"), value: 10, steps: [5, 10, 20, 25, 50], fmt: v => L(v + " steps", v + " 步"),
      hint: () => L("A run counts as finished at its first passing check, so a pass between checks waits for the next one.", "一次训练以第一次评测通过为准，所以两次评测之间达标，也要等到下一次评测才算。") },
    { id: "evalTime", type: "range", label: L("Each check takes", "每次评测耗时"), short: L("the time a check takes", "评测耗时"), value: 0, steps: [0, 1, 2, 5, 10], fmt: v => v + " s",
      hint: () => L("Training pauses while a check runs on the same GPUs, so this time counts on the clock.", "评测和训练用同一批 GPU，评测时训练暂停，所以这段时间也算在用时里。") },
    { id: "confirm", type: "check", label: L("A pass needs two checks in a row", "连续两次评测通过才算"), short: L("the two-in-a-row rule", "连续两次通过的规则"), value: false,
      hint: p => p.confirm ? L("A run counts as finished only when the next check passes too, one interval later.", "下一次评测也通过才算达标，会晚一个间隔。") : L("The first check that scores 80 or more counts.", "第一次评到 80 分或以上就算达标。") },
    { id: "setSize", type: "seg", label: L("Held-out examples", "留出评测集的题数"), short: L("the held-out set", "评测集大小"), value: 50000,
      options: [[500, "500"], [2000, "2,000"], [10000, "10,000"], [50000, "50,000"]],
      hint: p => { const sd = sig(p.setSize, TARGET); return L(`Near 80, a check's score is good to about ±${(1.96 * sd).toFixed(1)} points, about ±${Math.round(1.96 * sd / slope())} steps of the baseline's progress.`, `在 80 分附近，一次评测的分数误差约 ±${(1.96 * sd).toFixed(1)} 分，相当于原方案约 ±${Math.round(1.96 * sd / slope())} 步的进展。`); } }],
  questions: [
    { k: L("FASTER STEPS, LATER FINISH", "步子更快，达标更晚"), q: L("Why can 20% less time per step mean a longer wait for quality?", "每步省 20% 的时间，为什么达标反而更晚？"),
      set: { recipe: "all", every: 10, evalTime: 0, confirm: false, setSize: 50000 }, speed: 8,
      try: L("Watch the step counts in the training stage. The new run pulls ahead in steps, but its score lags, and the baseline reaches 80 first. Once both have passed, switch the new run's format to the one that keeps the sensitive layers, and watch the fresh pair race.",
        "看训练那一格里的步数。新方案的步数跑在前面，分数却落在后面，原方案先到 80 分。等两边都达标后，把新方案换成保留敏感层的格式，看新起的这一对谁先到。"),
      ans: p => { const a = plan(p, 1, 0), b = plan(p, 0.8, 0.3), c = plan(p, 0.85, 0.05), be = a.time / 0.8;
        return L(`Each step of the new run takes 0.8 s, but its updates teach the model less, so it needs about ${Math.round(b.need)} steps where the baseline needs ${Math.round(a.need)}. With a check every ${p.every} steps, the baseline's pass shows up at step ${a.step}, after ${secs(a.time)}, and the new run's at step ${b.step}, after ${secs(b.time)}. In the baseline's time the new run could afford ${Math.round(be)} steps, and it needed more. Keeping the most sensitive layers in the old format costs some speed, 0.85 s a step, but brings the extra steps down to about 5%, so it passes at step ${c.step} after ${secs(c.time)} and wins. Time a speedup all the way to the quality target, because a faster step may need enough extra steps to finish later.`,
          `新方案每步只要 0.8 秒，但每次更新教给模型的东西少一些，所以原方案要 ${Math.round(a.need)} 步，它要约 ${Math.round(b.need)} 步。每 ${p.every} 步评测一次，原方案在第 ${a.step} 步被确认达标，用时 ${secs(a.time)}；新方案在第 ${b.step} 步，用时 ${secs(b.time)}。在原方案的时间里，新方案最多能走 ${Math.round(be)} 步，可它需要更多。把最敏感的几层留在原格式，每步慢到 0.85 秒，但多出的步数降到约 5%，于是它在第 ${c.step} 步达标，用时 ${secs(c.time)}，反而更快。衡量提速要一直算到达到质量目标，因为每步更快的方案，可能要多走很多步，最后反而更晚。`); },
      checks: [{ run: 150, expect: v => v.b.passStep === 100 && v.n.passStep === 130 && v.relN > v.relB, says: "the baseline passes at step 100 after 100 s, the new run at step 130 after 104 s",
        then: { set: { recipe: "keep" }, run: 130, expect: v => v.S.race === 2 && v.relB !== null && v.relN !== null && v.relN < v.relB && v.S.winner === v.n,
          says: "with the sensitive layers kept, a fresh new run passes before its baseline and is the one released" } }] },
    { k: L("THE CHECKING SCHEDULE", "评测的节奏"), q: L("Why does the same run finish later when you check it less often?", "同一次训练，评测得少了，为什么达标反而晚了？"),
      set: { recipe: "all", every: 10, evalTime: 0, confirm: false, setSize: 50000 }, speed: 8,
      try: L("Both runs are scored every 10 steps. While neither has passed yet, change the interval to 20 steps, and watch at which step each run's pass shows up in the close-up and what that does to its time.",
        "两次训练每 10 步评测一次。趁两边都还没达标，把间隔改成 20 步，在放大图里看各自在第几步被确认达标，用时又变成多少。"),
      ans: p => { const a = plan(Object.assign({}, p, { every: 20 }), 1, 0), b = plan(Object.assign({}, p, { every: 20 }), 0.8, 0.3);
        return L(`The new run's score crosses 80 at about step ${Math.round(96 * 1.3)}, whatever the schedule. With a check every 10 steps the first one to see it is at step 130, but with a check every 20 steps the checks fall on 120 and 140, so its recorded finish moves to step ${b.step}, ${secs(b.time)}, though the run itself didn't change. The baseline crosses near step 96 and its next check is at step ${a.step} either way, so it still finishes at ${secs(a.time)}. A coarse schedule rounds every finish up to the next check, by as much as one interval, and that can open or hide a gap as large as the one you're measuring. So compare runs on one schedule and one stopping rule, and check often enough that an interval is short next to the difference you care about.`,
          `不管评测节奏怎样，新方案的分数都在约第 ${Math.round(96 * 1.3)} 步越过 80。每 10 步评测一次时，第一次看到它的是第 130 步；每 20 步一次时，评测落在第 120 和 140 步，记下的达标就推到第 ${b.step} 步、${secs(b.time)}，而训练本身没有任何变化。原方案大约在第 96 步越线，下一次评测怎么都是第 ${a.step} 步，所以还是 ${secs(a.time)}。评测越稀，每次达标都会被推到下一次评测，最多推迟一整个间隔，这足以造出或掩盖你想测的那点差距。所以比较时要用同一个评测节奏和同一个停止规则，间隔要比你关心的差距短得多。`); },
      checks: [{ run: 60, expect: v => v.n.step > v.b.step && v.n.score < v.b.score && v.b.passT === null, says: "after 50 s of training the new run has done more steps but scores lower",
        then: { set: { every: 20 }, run: 100, expect: v => v.b.passStep === 100 && v.n.passStep === 140 && Math.abs(v.relN - 112) < 0.5 && Math.abs(v.relB - 100) < 0.5,
          says: "checked every 20 steps, the baseline still passes at step 100 but the new run's pass moves to step 140, 112 s" } }] },
    { k: L("A NOISY CHECK", "有噪声的评测"), q: L("How many held-out examples do you need to tell 100 s from 104 s?", "要多少道评测题，才分得清 100 秒和 104 秒？"),
      set: { recipe: "all", every: 10, evalTime: 0, confirm: false, setSize: 500 }, speed: 8,
      try: L("Here each check scores only 500 examples. Watch the check dots in the close-up jump around the faint true curves, and look for red marks on the time axis, each a check that passed while the true score was still under 80. Then switch to 50,000 examples and watch the dots settle onto the curves.",
        "这里每次评测只考 500 道题。看放大图里评测的点怎样围着浅色的真实曲线上下乱跳，再留意时间轴上的红色标记，每一个都是真实分数还不到 80 时就通过了的评测。然后换成 50,000 道题，看这些点怎样贴回曲线上。"),
      ans: p => { const s1 = sig(500, TARGET), s2 = sig(50000, TARGET), k = slope();
        return L(`With 500 examples a score near 80 is good to about ±${(1.96 * s1).toFixed(1)} points, and near the target the baseline gains only about ${k.toFixed(2)} points a step, so one check can land ${Math.round(1.96 * s1 / k)} steps early or late. The two runs' finishes differ by 4 s, about 5 steps, so a single noisy check can reverse the result, or pass a run that hasn't really reached 80. Requiring two passes in a row cuts those lucky passes but adds an interval to every finish. With 50,000 examples the error falls to about ±${(1.96 * s2).toFixed(2)} points, ${Math.round(1.96 * s2 / k)} or ${Math.round(1.96 * s2 / k) + 1} steps, which is fine enough to see a 4% difference. Score both runs on the same held-out set, and make it big enough that its error is smaller than the gap you want to measure, or repeat the runs with paired seeds.`,
          `只有 500 道题时，80 分附近的分数误差约 ±${(1.96 * s1).toFixed(1)} 分，而在目标附近原方案每步只涨约 ${k.toFixed(2)} 分，所以一次评测可能早 ${Math.round(1.96 * s1 / k)} 步、也可能晚这么多步通过。两边的达标时间只差 4 秒，约 5 步，一次有噪声的评测就可能颠倒结论，或者让一个其实还没到 80 分的模型通过。要求连续两次通过能减少这种侥幸，但每个达标时间都要多一个间隔。题数到 50,000，误差降到约 ±${(1.96 * s2).toFixed(2)} 分，也就是 ${Math.round(1.96 * s2 / k)} 到 ${Math.round(1.96 * s2 / k) + 1} 步，足以看清 4% 的差别。两次训练要用同一份评测集打分，题数要多到误差小于你想测的差距，或者用配对的随机种子把训练重复几次。`); },
      checks: [{ run: 120, expect: v => v.rms > 1.1 && v.b.evals + v.n.evals >= 20, says: "with 500 examples the checks scatter by more than a point around the true scores",
        then: { set: { setSize: 50000 }, run: 80, expect: v => v.rmsNow < 0.4 && v.rmsNow > 0, says: "with 50,000 examples the checks sit within a few tenths of a point of the true scores" } }] }],

  probe: (v, p) => ({ race: v.S.race, base: `step ${v.b.step} score ${S1(v.b.score)} pass ${v.b.passStep ?? "-"} @${secs(v.relB)}`, new: `step ${v.n.step} score ${S1(v.n.score)} pass ${v.n.passStep ?? "-"} @${secs(v.relN)}`,
    winner: v.S.winner ? v.S.winner.kind : "-", rms: S1(v.rms), rmsNow: S1(v.rmsNow), lucky: v.S.lucky.length }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, b = v.b, n = v.n, ev = [b, n].filter(r => r.mode === "eval").map(r => ["e" + S.race + r.kind + r.step, r.kind === "base" ? 0 : 1, "train"]);
    const at = (lo, hi) => S.ships.filter(c => S.t - c.at >= lo && S.t - c.at < hi).map(c => [c.id, c.kind === "base" ? 0 : 1, "eval"]);
    const sc = r => isFinite(r.score) ? S1(r.score) : "—", shipped = S.ships.filter(c => S.t - c.at >= SHIPS[2]).length;
    const wait = L("waiting for\na pass", "等待\n达标");
    return {
      train: { text: v.down ? L(`launching\nboth runs`, `两次训练\n启动中`) : L(`base step ${b.step}\nnew step ${n.step}`, `原 第 ${b.step} 步\n新 第 ${n.step} 步`) },
      eval: { dots: ev, text: "\n\n" + L(`base ${sc(b)}\nnew ${sc(n)}`, `原 ${sc(b)}\n新 ${sc(n)}`) },
      bundle: at(0, SHIPS[0]).length ? { dots: at(0, SHIPS[0]), text: "\n\n" + L("packaging", "打包中") } : { text: S.winner ? L("packaged", "已打包") : wait },
      canary: at(SHIPS[0], SHIPS[1]).length ? { dots: at(SHIPS[0], SHIPS[1]), text: "\n\n" + L("on a slice", "小流量中") } : { text: S.winner ? L("canary\npassed", "灰度\n已通过") : wait },
      gate: at(SHIPS[1], SHIPS[2]).length ? { dots: at(SHIPS[1], SHIPS[2]), text: "\n\n" + L("checking", "检查中") } : { text: S.winner ? L(`${S.winner.kind === "base" ? "baseline" : "new run"}\nwon`, `${S.winner.kind === "base" ? "原方案" : "新方案"}\n胜出`) : wait },
      full: shipped ? { dots: at(SHIPS[2], Infinity), text: "\n\n" + L(`${shipped} released`, `已发布 ${shipped} 个`) } : { text: L("nothing\nreleased yet", "还没有\n发布") }
    };
  },
  verdict(v, p) {
    const b = v.b, n = v.n;
    if (v.down) return { head: L("Launching both runs", "两次训练启动中"), cls: "warn", hot: "train", text: L(`Both runs load the same starting checkpoint, so neither trains for ${LAUNCH} s.`, `两次训练都在加载同一个起始 checkpoint，${LAUNCH} 秒内都不训练。`) };
    if (v.relB !== null && v.relN !== null) {
      const d = v.relN - v.relB;
      if (Math.abs(d) < 0.05) return { head: L("Both reached the target together", "两边同时达标"), cls: "good", text: L(`Both passed after ${secs(v.relB)}, so the faster steps bought nothing.`, `两边都在 ${secs(v.relB)} 后达标，更快的步子没换来任何好处。`) };
      if (d > 0) return { head: L("New run finished later", "新方案达标更晚"), cls: "bad", hot: "train",
        text: L(`The baseline passed at step ${b.passStep} after ${secs(v.relB)} and the new run at step ${n.passStep} after ${secs(v.relN)}, because its extra steps cost more than its faster steps saved.`, `原方案在第 ${b.passStep} 步、${secs(v.relB)} 后达标，新方案在第 ${n.passStep} 步、${secs(v.relN)} 后，多走的步数把每步省下的时间都用光了。`) };
      return { head: L("New run finished sooner", "新方案达标更早"), cls: "good",
        text: L(`The new run passed at step ${n.passStep} after ${secs(v.relN)}, ${secs(-d)} before the baseline's ${secs(v.relB)}.`, `新方案在第 ${n.passStep} 步、${secs(v.relN)} 后达标，比原方案的 ${secs(v.relB)} 早 ${secs(-d)}。`) };
    }
    if (v.relB !== null) return { head: L("Baseline reached the target", "原方案先达标"), cls: "warn", hot: "train",
      text: L(`The baseline passed at step ${b.passStep}, and the new run is at step ${n.step} with ${S1(n.score)} at its last check.`, `原方案在第 ${b.passStep} 步达标，新方案已到第 ${n.step} 步，上一次评测 ${S1(n.score)} 分。`) };
    if (v.relN !== null) return { head: L("New run reached the target first", "新方案先达标"), cls: "good", hot: "eval",
      text: L(`The new run passed at step ${n.passStep} after ${secs(v.relN)}, and the baseline is at step ${b.step} with ${S1(b.score)}.`, `新方案在第 ${n.passStep} 步、${secs(v.relN)} 后达标，原方案在第 ${b.step} 步，${S1(b.score)} 分。`) };
    return { head: L("Both runs training", "两次训练都在进行"), cls: "good", hot: "eval",
      text: L(`The new run has done ${n.step} steps to the baseline's ${b.step}, and they last scored ${S1(n.score)} and ${S1(b.score)}.`, `新方案走了 ${n.step} 步，原方案 ${b.step} 步，上一次评测分别是 ${S1(n.score)} 和 ${S1(b.score)} 分。`) };
  },
  metrics(v, p) {
    const b = v.b, n = v.n, st = r => r.passStep !== null ? String(r.passStep) : L(`(${r.step})`, `（${r.step}）`);
    return [
      [L("Time to the target", "达标用时"), `${secs(v.relB)} · ${secs(v.relN)}`, L("baseline · new run, from launch", "原方案 · 新方案，从启动算起")],
      [L("Steps to the target", "达标步数"), `${st(b)} · ${st(n)}`, L("at the first passing check", "以第一次评测通过为准")],
      [L("Last held-out score", "最近一次评测分数"), `${S1(b.score)} · ${S1(n.score)}`, L(`±${(1.96 * v.sd).toFixed(1)} points near 80, 95%`, `80 分附近 ±${(1.96 * v.sd).toFixed(1)} 分（95%）`)],
      [L("Time spent checking", "评测占用的时间"), `${secs(b.evalTime)} · ${secs(n.evalTime)}`, L(`${b.evals + n.evals} checks in this race`, `这一轮共评测 ${b.evals + n.evals} 次`)]];
  },
  formula(p, v) {
    const r = recipe(p), a = plan(p, 1, 0), c = plan(p, r.st, r.extra), be = a.time / r.st, sd = 1.96 * sig(p.setSize, TARGET);
    const t = (x, st) => `${x.step} × ${st} s` + (p.evalTime ? ` + ${x.checks} × ${p.evalTime} s` : "");
    return L(`baseline: crosses 80 near step 96 → passes at step ${a.step} = ${t(a, 1)} = ${secs(a.time)}
new run: 96 × ${(1 + r.extra).toFixed(2)} = ${Math.round(c.need)} steps → passes at step ${c.step} = ${t(c, r.st)} = ${secs(c.time)}
break-even: ${secs(a.time)} ÷ ${r.st} s = ${Math.round(be)} steps for the new run
one check: ±1.96 × √(0.8 × 0.2 ÷ ${num(p.setSize)}) = ±${sd.toFixed(2)} points ≈ ±${Math.round(sd / slope())} steps near 80`,
      `原方案：约第 96 步越过 80 → 第 ${a.step} 步确认 = ${t(a, 1)} = ${secs(a.time)}
新方案：96 × ${(1 + r.extra).toFixed(2)} = ${Math.round(c.need)} 步 → 第 ${c.step} 步确认 = ${t(c, r.st)} = ${secs(c.time)}
持平点：${secs(a.time)} ÷ ${r.st} 秒 = 新方案最多 ${Math.round(be)} 步
一次评测：±1.96 × √(0.8 × 0.2 ÷ ${num(p.setSize)}) = ±${sd.toFixed(2)} 分 ≈ 80 分附近 ±${Math.round(sd / slope())} 步`);
  },
  chart: {
    title: L("HELD-OUT SCORE AT EACH RUN'S LAST CHECK, OVER TRAINING TIME", "两次训练最近一次评测的分数，随训练时间变化"), every: 0.5, span: 150,
    base: 60,   // the race happens between 70 and 90, so the axis starts at 60 and a score below it isn't drawn
    series: [
      { key: "nw", label: L("new run", "新方案"), color: "orange" },
      { key: "base", label: L("baseline", "原方案"), color: "blue" },
      { key: "target", label: L("target score 80", "目标 80 分"), color: "ink-3", dash: true }],
    sample: v => { const f = r => isFinite(r.score) && r.score >= 60 && !v.down ? r.score : undefined; return { nw: f(v.n), base: f(v.b), target: TARGET }; },
    ticks: v => v.S.lucky.map(t => [t, "red"]), tickColor: "red", tickLabel: L("a check passed while the true score was under 80", "真实分数不到 80 时通过的评测")
  },
  zoom: {
    height: 246,
    caption: () => L("ZOOM INTO TRAINING AND EVALUATION · SCORE BY STEP, AND THE CLOCK", "放大训练与评测 · 按步数看分数，再看时钟"),
    note: (p, v) => L(`race ${v.S.race} · a check every ${p.every} steps`, `第 ${v.S.race} 轮 · 每 ${p.every} 步评测一次`),
    legend: [["blue", L("baseline", "原方案")], ["orange", L("new run", "新方案")], ["green", L("target score 80", "目标 80 分"), "line dash"], ["amber", L("training paused for a check", "评测时训练暂停")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9 : 10.5, mono = `500 ${fs}px ui-monospace,Menlo,monospace`, sans = `600 ${fs}px Inter,system-ui,sans-serif`;
      const col = r => r.kind === "base" ? C.blue : C.orange;
      /* score by step: faint true curves, the checks with their 95% error bars, and each run's first passing check */
      const pl = small ? 26 : 32, pr = w - 6, pt = 8, pb = 132, xmax = Math.max(150, Math.ceil(Math.max(...S.runs.map(r => r.step)) / 50) * 50);
      const X = s => pl + (pr - pl) * s / xmax, Y = s => pb - (pb - pt) * (clamp(s, 60, 92) - 60) / 32;
      g.lineWidth = 1; g.font = mono; g.textAlign = "right";
      for (const s of [60, 70, 80, 90]) { g.strokeStyle = C.line; g.beginPath(); g.moveTo(pl, Y(s)); g.lineTo(pr, Y(s)); g.stroke(); g.fillStyle = C.ink3; g.fillText(String(s), pl - 4, Y(s) + 3); }
      g.textAlign = "center";
      for (let s = 0; s <= xmax; s += 50) g.fillText(String(s), clamp(X(s), pl + 8, pr - 10), pb + 12);
      g.strokeStyle = C.ink3; const tk = Math.max(p.every, Math.ceil(xmax / 60 / p.every) * p.every);
      for (let s = tk; s <= xmax; s += tk) { g.beginPath(); g.moveTo(X(s), pb); g.lineTo(X(s), pb + 3); g.stroke(); }
      g.strokeStyle = C.green; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(pl, Y(TARGET)); g.lineTo(pr, Y(TARGET)); g.stroke(); g.setLineDash([]);
      for (const r of S.runs) {
        g.strokeStyle = col(r); g.globalAlpha = 0.3; g.lineWidth = 2; g.beginPath();
        for (let s = 0; s <= r.step; s += 2) { const y = Y(qual(s * r.eff)); s ? g.lineTo(X(s), y) : g.moveTo(X(s), y); }
        g.stroke(); g.globalAlpha = 1;
        for (const c of r.hist) {
          if (c.s < 60 && c.tq < 60) continue;
          const x = X(c.step); g.strokeStyle = col(r); g.lineWidth = 1; g.beginPath(); g.moveTo(x, Y(c.s - 1.96 * c.sd)); g.lineTo(x, Y(c.s + 1.96 * c.sd)); g.stroke();
          g.fillStyle = c.s >= TARGET && c.tq < TARGET ? C.red : col(r); g.beginPath(); g.arc(x, Y(c.s), small ? 2.5 : 3, 0, 7); g.fill();
        }
        if (r.passStep !== null) {
          const x = X(r.passStep); g.strokeStyle = col(r); g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, pt); g.lineTo(x, pb); g.stroke(); g.setLineDash([]);
          g.fillStyle = col(r); g.font = sans; g.textAlign = r.kind === "base" ? "right" : "left";
          g.fillText(L(`step ${r.passStep}`, `第 ${r.passStep} 步`), x + (r.kind === "base" ? -4 : 4), pt + 10);
        }
      }
      /* the clock: each run's time from launch, with the pauses for checks, and the moment its pass was confirmed */
      const cy = 156, bh = small ? 14 : 16, lw = small ? 52 : 70, cx0 = lw, cx1 = w - 6, elapsed = Math.max(0, S.t - (S.launchAt + LAUNCH));
      const tmax = Math.max(130, Math.ceil(elapsed / 25) * 25), T = s => cx0 + (cx1 - cx0) * clamp(s, 0, tmax) / tmax;
      g.font = mono; g.fillStyle = C.ink3; g.textAlign = "left"; g.fillText(L("seconds from launch", "从启动算起的秒数"), cx0, cy - 6);
      g.textAlign = "right"; g.fillText(String(tmax) + " s", cx1, cy - 6);
      S.runs.forEach((r, k) => {
        const y = cy + k * (bh + 22);
        g.fillStyle = C.ink; g.font = sans; g.textAlign = "left"; g.fillText(K.clip(g, r.kind === "base" ? L("Baseline", "原方案") : L("New run", "新方案"), lw - 6), 0, y + bh - 3);
        g.fillStyle = C.fill; g.fillRect(cx0, y, cx1 - cx0, bh);
        const now = Math.min(elapsed, r.mode === "done" ? Infinity : elapsed);
        g.fillStyle = col(r); g.globalAlpha = 0.85; g.fillRect(cx0, y, T(now) - cx0, bh); g.globalAlpha = 1;
        g.fillStyle = C.amber; for (const [t0, d] of r.pauses) { const a = t0 - r.t0; if (a > tmax) continue; g.fillRect(T(a), y, Math.max(1.5, T(a + d) - T(a)), bh); }
        if (r.passT !== null) {
          const x = T(r.passT - r.t0); g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x, y + bh + 3); g.stroke();
          g.fillStyle = C.ink; g.font = mono; g.textAlign = x > cx1 - 60 ? "right" : "left"; g.fillText(secs(r.passT - r.t0) + (r.lucky ? L(" · on noise", " · 噪声") : ""), x + (x > cx1 - 60 ? -4 : 4), y + bh + 13);
        }
      });
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = 0.9; g.fillRect(0, 50, w, 40); g.globalAlpha = 1; g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Launching both runs from the same checkpoint · ${fmtT(S.launchAt + LAUNCH - S.t)} left`, `两次训练从同一个 checkpoint 启动 · 还剩 ${fmtT(S.launchAt + LAUNCH - S.t)}`), w - 20), w / 2, 75);
      }
    }
  },
  how: [
    [L("Both runs start together", "两次训练同时开始"), L("A change of format launches a fresh pair of runs from the same starting checkpoint, on the same hardware and with the same data, so the only difference between them is the format.",
      "换一种格式，就从同一个起始 checkpoint 重新起一对训练，硬件和数据都一样，两者唯一的区别就是格式。")],
    [L("Each step teaches a little", "每一步学到一点"), L("The baseline takes 1 s a step. The new format takes less time a step, but its updates teach the model less, so it needs more steps for the same score. Each run also learns about 1% faster or slower than its recipe, as repeated runs do.",
      "原方案每步 1 秒。新格式每步更快，可每次更新教给模型的少一些，要多走几步才能到同样的分数。每次训练还会比它的配方快或慢 1% 左右，重复训练本来就是这样。")],
    [L("A check scores a checkpoint", "评测给 checkpoint 打分"), L("Every few steps, training pauses while the checkpoint answers the held-out examples. Its score is the true quality plus the sampling error of a set that size, so a small set can pass a run early or fail it late.",
      "每隔几步，训练暂停，让当前的 checkpoint 去答留出的评测题。它的分数等于真实质量加上这么多题的抽样误差，所以题太少时，可能提前放行，也可能迟迟不放行。")],
    [L("The first pass ships", "先达标的先发布"), L("A run counts as finished at its first passing check, or the second in a row if you ask for that, and the time is counted from launch. The first run to pass is packaged and released, while both keep training to compare their curves.",
      "一次训练在第一次评测通过时算达标，如果要求连续两次，就以第二次为准，时间从启动算起。先达标的那次训练被打包发布，两边都继续训练，方便对比曲线。")],
    [L("Reading the curve", "怎么读曲线"), L("The orange line is the new run's score at its last check and the blue line is the baseline's, over training time, and the dashed line is the target of 80. The axis starts at 60, so the first steps of a run aren't drawn. A red mark on the time axis is a check that passed while the true score was still under 80. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "橙线是新方案最近一次评测的分数，蓝线是原方案的，横轴是训练时间，虚线是 80 分的目标。纵轴从 60 分起画，所以训练刚开始的那几步不显示。时间轴上的红色标记，是真实分数还不到 80 时就通过了的评测。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is a simulated case at the episode's toy scale, with made-up numbers rather than a measurement of any real model or number format. The true held-out score after E steps' worth of learning is 92 − 50 × e^(−E ÷ 67.3), which starts at 42 and reaches 80 near step 96. The new format everywhere is assumed to need 30% more steps and the recipe that keeps the most sensitive layers 5% more, each run learns 1% faster or slower at random, and the step times are the ones on the controls. Each check's score is the true score plus normal noise with the sampling error of a set of that many examples, drawn afresh each time, which overstates how much one fixed set jitters from check to check but not how far it can sit from the true quality. Launching a pair of runs takes 10 s, and a check pauses training for the time you set. Real low-precision recipes differ in which layers they keep, how they scale values and how much quality they cost, so measure your own runs to the target.",
    "这是一个按讲解里的小规模编造数字模拟的案例，不是对任何真实模型或数值格式的测量。学到相当于 E 步时，真实的评测分数是 92 − 50 × e^(−E ÷ 67.3)，从 42 分起步，约在第 96 步到 80 分。假设全部用新格式要多走 30% 的步数，保留敏感层的配方多走 5%，每次训练再随机快慢 1% 左右，每步耗时就是控件上写的值。每次评测的分数等于真实分数加上正态噪声，噪声大小是这么多道题的抽样误差，每次重新抽取；这夸大了同一份评测集在相邻评测之间的抖动，但没有夸大它离真实质量能有多远。起一对训练要 10 秒，每次评测按你设的时间暂停训练。真实的低精度方案在保留哪些层、怎样缩放数值、损失多少质量上各不相同，所以要在你自己的训练上一直测到目标。")
};

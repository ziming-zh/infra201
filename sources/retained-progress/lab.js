/* retained-progress: a faster training loop against the original one, with the same failures hitting both */
const PARAMS = 70e9, SIZE = PARAMS * 14, NODES = 8, GPUS = 64, TOK = GPUS * 4096;
const STEP = 5, NOTICE = 120, RELAUNCH = 60, STORE = 10 * GB;
const COPY = SIZE / GPUS / 32e9;                                            // each GPU copies its slice to host memory: 0.48 s
const DRAIN = SIZE / NODES / Math.min(6e9, STORE / NODES), READBACK = SIZE / NODES / Math.min(6e9, 2 * STORE / NODES);
const WINDOW = DRAIN + READBACK + 1;                                         // a save counts once every shard is on storage and read back: 148 s
const RELOAD = SIZE / Math.min(6e9 * NODES, 2 * STORE), RESTART = NOTICE + RELAUNCH + RELOAD;   // 49 s to read it back, 3 min 49 s in all
const stepOf = s => STEP / (1 + s / 100);
/* what the simulation should show on average: failures are random, so each one keeps the saves that counted before it,
   and a restore that a failure cuts short starts over */
const savesKept = p => { const M = p.mtbf * 60, I = p.every * 60; return Math.exp(-(WINDOW + I) / M) / (1 - Math.exp(-I / M)); };
const restoreOf = (p, fast) => RESTART + (fast ? p.warm * 60 : 0);
const restoreAvg = (p, fast) => { const M = p.mtbf * 60; return M * (Math.exp(restoreOf(p, fast) / M) - 1); };
const keptShare = (p, fast) => savesKept(p) * p.every * 60 / (p.mtbf * 60 + restoreAvg(p, fast));
const leadOf = p => (1 + p.speedup / 100) * keptShare(p, true) / keptShare(p, false) - 1;
const pc = x => (x >= 0 ? "+" : "−") + Math.abs(100 * x).toFixed(Math.abs(x) < 0.095 ? 1 : 0) + "%";
const amt = x => Math.round(Math.abs(100 * x)) + "%";
const mins = s => +(s / 60).toFixed(1) + L(" min", " 分钟");

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: Object.assign({}, p0), nextFail: expo(R, 1 / (p0.mtbf * 60)), fails: [], nFail: 0, c0: null };
  const mk = fast => { const st = fast ? stepOf(p0.speedup) : STEP;
    return { fast, st, step: 0, mode: "run", stepEnd: st, copyEnd: 0, nextSave: p0.every * 60, lastSave: 0, pend: [], good: { step: 0, t0: 0 }, saves: [],
      down: null, stepAt: 0, redo: 0, segs: [{ a: 0, b: 0, k: "train", st }], inc: [], hits: 0, redeploy: false, final: null }; };
  S.loops = [mk(false), mk(true)];
  const mark0 = () => { const [B, N] = S.loops; S.c0 = { t: S.t, b: B.step, n: N.step, f: S.nFail, ib: B.inc.length, in: N.inc.length, hb: B.hits, hn: N.hits }; };
  mark0();
  const touch = L => { L.segs[L.segs.length - 1].b = S.t; };
  function seg(L, k) {
    touch(L); const s = L.segs[L.segs.length - 1];
    if (s.k === k && s.st === L.st) return;
    if (s.b <= s.a) L.segs.pop();
    L.segs.push({ a: S.t, b: S.t, k, st: L.st });
  }
  function rollSegs(L, t0) {   // the training after the save it restarts from never counted
    touch(L);
    for (let i = L.segs.length - 1; i >= 0; i--) {
      const s = L.segs[i]; if (s.b <= t0) break;
      if (s.k !== "train") continue;
      if (s.a >= t0) s.k = "lost"; else { L.segs.splice(i + 1, 0, { a: t0, b: s.b, k: "lost", st: s.st }); s.b = t0; break; }
    }
  }
  function fail(L) {
    if (L.mode === "down") {   // the restore is cut short and starts over
      L.hits++;
      if (L.down.planned) L.inc.push({ t: S.t, n: 1, lost: 0, st: L.st, end: null }); else L.inc[L.inc.length - 1].n++;
      L.down = { phase: "notice", until: S.t + NOTICE, at: S.t }; seg(L, "down"); return;
    }
    const g = L.good;
    rollSegs(L, g.t0);
    L.inc.push({ t: S.t, n: 1, lost: L.step - g.step, st: L.st, end: null });
    L.stepAt = L.step; L.redo = Math.max(L.redo, L.step); L.step = g.step; L.pend = []; L.final = null; L.redeploy = false;
    L.mode = "down"; L.down = { phase: "notice", until: S.t + NOTICE, at: S.t };
    seg(L, "down");
  }
  function resume(L) {
    if (L.fast) L.st = stepOf(S.p.speedup);   // a restart always picks up the newest code
    L.mode = "run"; L.down = null; L.redeploy = false; L.stepEnd = S.t + L.st; L.lastSave = S.t; L.nextSave = S.t + S.p.every * 60;
    const r = L.inc[L.inc.length - 1]; if (r && r.end == null) { r.end = S.t; r.cost = S.t - r.t + r.lost * r.st; }
    seg(L, "train");
  }
  function phase(L) {
    const d = L.down;
    if (d.phase === "notice") { d.phase = "relaunch"; d.until = S.t + RELAUNCH; }
    else if (d.phase === "relaunch") { d.phase = "load"; d.until = S.t + RELOAD; }
    else if (d.phase === "load" && L.fast && S.p.warm > 0) { d.phase = "warm"; d.until = S.t + S.p.warm * 60; d.warm = S.p.warm * 60; seg(L, "warm"); }
    else resume(L);
  }
  function step(L) {   // one event of one loop, if one is due
    if (L.mode === "run" && S.t >= L.stepEnd) {
      L.step++;
      if (L.redeploy || S.t >= L.nextSave) { L.mode = "copy"; L.copyEnd = L.stepEnd + COPY; } else L.stepEnd += L.st;
      return true;
    }
    if (L.mode === "copy" && S.t >= L.copyEnd) {
      const s = { step: L.step, t0: L.copyEnd, at: L.copyEnd + WINDOW };
      L.pend.push(s); L.lastSave = s.t0; L.nextSave = s.t0 + S.p.every * 60;
      if (L.redeploy) { L.mode = "halt"; L.final = s; seg(L, "down"); } else { L.mode = "run"; L.stepEnd = L.copyEnd + L.st; }
      return true;
    }
    if (L.pend.length && S.t >= L.pend[0].at) {
      const s = L.pend.shift();
      if (s.step >= L.good.step) L.good = s;
      L.saves.push(s.t0); if (L.saves.length > 200) L.saves.shift();
      if (L.mode === "halt" && s === L.final) { L.final = null; L.mode = "down"; L.down = { phase: "relaunch", until: S.t + RELAUNCH, at: S.t, planned: true }; }
      return true;
    }
    if (L.mode === "down" && S.t >= L.down.until) { phase(L); return true; }
    return false;
  }
  function due() {
    for (let n = 0; n < 64; n++) {
      if (S.t >= S.nextFail) { S.nFail++; S.fails.push(S.t); if (S.fails.length > 400) S.fails.shift(); for (const L of S.loops) fail(L); S.nextFail = S.t + expo(R, 1 / (S.p.mtbf * 60)); continue; }
      let any = false; for (const L of S.loops) any = step(L) || any;
      if (!any) return;
    }
  }
  function next() {
    let n = S.nextFail;
    for (const L of S.loops) {
      if (L.mode === "run") n = Math.min(n, L.stepEnd);
      if (L.mode === "copy") n = Math.min(n, L.copyEnd);
      if (L.pend.length) n = Math.min(n, L.pend[0].at);
      if (L.mode === "down") n = Math.min(n, L.down.until);
    }
    return n;
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec;
      for (let k = 0; k < 4000 && S.t < S.goal; k++) { S.t = Math.min(S.goal, Math.max(S.t, next())); due(); }
      for (const L of S.loops) { touch(L); while (L.segs.length > 2 && L.segs[1].b < S.t - 3700) L.segs.shift(); }
    },
    set(p, id) {
      S.p = Object.assign({}, p);
      if (id === "mtbf") S.nextFail = S.t + expo(R, 1 / (p.mtbf * 60));
      if (id === "every") for (const L of S.loops) L.nextSave = Math.max(S.t, L.lastSave + p.every * 60);
      if (id === "speedup") { const N = S.loops[1]; if (N.mode === "run" || N.mode === "copy") { N.redeploy = true; N.nextSave = S.t; } }
      mark0();
    },
    view() {
      const [B, N] = S.loops, c = S.c0, E = S.t - c.t, gB = B.step - c.b, gN = N.step - c.n, nf = S.nFail - c.f;
      const per = (L, k) => { let cost = 0, n = 0; for (const r of L.inc.slice(k)) if (r.end != null) { cost += r.cost; n += r.n; } return n ? cost / n : NaN; };
      const planned = N.mode === "halt" || N.redeploy || (N.down && N.down.planned);
      return { S, B, N, E, gB, gN, nf, lead: gB > 0 ? gN / gB - 1 : 0, costB: per(B, c.ib), costN: per(N, c.in), hitsB: B.hits - c.hb, hitsN: N.hits - c.hn,
        budget: E > 0 ? 60 * (1 - gB * N.st / E) : NaN, lossN: E > 0 ? 60 * (1 - gN * N.st / E) : NaN, planned };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Does a loop with faster steps keep more training than the old one once failures are counted? Picture the same hours run twice on the same GPUs, once with the original loop and once with a loop whose steps are faster but which has to warm up again after every restart, and the same failures hit both at the same moments. You decide how much faster the new loop is, how long its warm-up takes, how often things fail and how often both loops save, and every change you make is marked on the curve at the bottom.",
    "单步更快的训练循环，把故障算进去以后，保留下来的训练还比旧的多吗？设想在同一批 GPU 上把同样的几个小时跑两遍：一遍用原来的循环，一遍用单步更快、但每次重启后都要重新预热的新循环，同样的故障在同样的时刻打到两边。新循环快多少、预热要多久、多久出一次故障、两边多久存一次，都由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the speedup, the warm-up or how often things fail, and watch whether the green line pulls ahead of the dashed blue one.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改提速、预热时间和故障间隔，看绿线能不能甩开蓝色虚线。"),
  flowTitle: L("THE NEW LOOP · A 70B MODEL ON 64 GPUS", "新循环 · 64 张 GPU 上的 70B 模型"),
  enter: "run",
  speed: 120, speeds: [30, 120, 360],
  settle: 600,
  controls: [
    { id: "speedup", type: "range", label: L("How much faster the new loop’s steps are", "新循环单步快多少"), short: L("the new loop’s speedup", "新循环的提速"), value: 20, steps: [0, 5, 10, 20, 30, 50], fmt: v => "+" + v + "%",
      hint: p => L(`${stepOf(p.speedup).toFixed(2)} s a step instead of ${STEP} s, with the same ${fmtN(TOK)} tokens in each. Changing it redeploys the new loop, which saves, stops and warms up again on the new code.`, `每步 ${stepOf(p.speedup).toFixed(2)} 秒，原来是 ${STEP} 秒，每步同样 ${fmtN(TOK)} 个 token。改这一项，新循环要重新部署：先存一次，停下来，换上新代码再预热一遍。`) },
    { id: "warm", type: "range", label: L("Warm-up the new loop needs after a restart", "新循环重启后的预热"), short: L("the new loop’s warm-up", "新循环的预热时间"), value: 8, steps: [0, 1, 2, 4, 8, 12, 16], fmt: v => v + L(" min", " 分钟"),
      hint: () => L("Time to rebuild what makes it fast on fresh machines, such as compiled graphs and tuned kernels. A cache of them brings it close to a minute. It applies from the next restart.", "在新机器上把让它变快的东西重建一遍的时间，比如编译好的计算图和调好的 kernel。有缓存的话，能压到一分钟左右。从下一次重启起生效。") },
    { id: "mtbf", type: "range", label: L("A failure every", "故障间隔"), short: L("the time between failures", "故障间隔"), value: 30, steps: [10, 15, 20, 30, 45, 60, 120, 240], fmt: v => L("about " + v + " min", "平均 " + v + " 分钟一次"), heavy: 10,
      hint: () => L("On average, and the same failures hit both loops at the same moments. That’s far more often than a real job this size, so that you see several within a minute.", "这是平均值，同样的故障在同样的时刻打到两边。比真实这么大的任务频繁得多，好让你一分钟内就看到好几次。") },
    { id: "every", type: "range", label: L("Both loops save every", "两边的保存间隔"), short: L("the save interval", "保存间隔"), value: 10, steps: [2, 5, 10, 15, 20, 30], fmt: v => v + L(" min", " 分钟"),
      hint: () => L(`A save pauses training for half a second, and it counts ${fmtT(WINDOW)} later, once all ${(SIZE / GB).toFixed(0)} GB is on storage and read back. It applies from the next save.`, `每次保存让训练停半秒，${fmtT(WINDOW)} 后才算数，那时全部 ${(SIZE / GB).toFixed(0)} GB 都已落盘并读回校验。从下一次保存起生效。`) }],
  questions: [
    { k: L("THE WARM-UP", "预热"), q: L("Does a 20% faster loop keep more when it warms up for 8 minutes after every failure?", "快 20% 的循环，每次故障后要预热 8 分钟，保留下来的训练更多吗？"),
      set: { speedup: 20, warm: 8, mtbf: 20, every: 10 }, speed: 360,
      try: L("Watch the green line fall behind the dashed blue one with each failure, then cut the warm-up to 1 minute, as a compile cache would, and watch the gap close.", "看每次故障后，绿线怎么被蓝色虚线甩开。然后把预热降到 1 分钟，相当于有了编译缓存，看差距怎么收回来。"),
      ans: p => { const q = Object.assign({}, p, { warm: 1 });
        return L(`With a failure every ${p.mtbf} minutes, the baseline restores in ${fmtT(RESTART)}, but the new loop also warms up for ${p.warm} minutes. Failures that land during that longer restore start it over, so on average it’s down ${fmtT(restoreAvg(p, true))} per failure against ${fmtT(restoreAvg(p, false))}. That costs more than its ${p.speedup}% faster steps win back, so on average it keeps about ${amt(leadOf(p))} less, and further behind when failures bunch up. With a 1-minute warm-up it keeps about ${amt(leadOf(q))} more.`,
          `每 ${p.mtbf} 分钟出一次故障。原来的循环 ${fmtT(RESTART)} 就恢复好了，新循环还要再预热 ${p.warm} 分钟。恢复时间一长，落在恢复途中的故障会让它从头再来，所以平均每次故障新循环要停 ${fmtT(restoreAvg(p, true))}，原来的只停 ${fmtT(restoreAvg(p, false))}。这比快 ${p.speedup}% 的单步赢回来的还多，所以平均少保留约 ${amt(leadOf(p))}，故障扎堆时落后得更多。预热降到 1 分钟，就能多保留约 ${amt(leadOf(q))}。`); },
      checks: [{ run: 43200, expect: v => v.nf >= 10 && v.lead < 0, says: "with an 8-minute warm-up and a failure every 20 minutes, the new loop keeps less than the baseline",
        then: { set: { warm: 1 }, run: 43200, expect: v => v.nf >= 10 && v.lead > 0, says: "with a 1-minute warm-up it keeps more, from the change on" } }] },
    { k: L("HOW OFTEN IT FAILS", "故障多频繁"), q: L("How rare must failures be before the faster loop pays off?", "故障要少到什么程度，快的循环才划算？"),
      set: { speedup: 20, warm: 8, mtbf: 15, every: 10 }, speed: 360,
      try: L("Start with a failure every 15 minutes and watch the gap grow. Then set failures to every 2 hours, and the green line starts to pull ahead.", "先每 15 分钟出一次故障，看差距越拉越大。然后把故障间隔改成 2 小时，绿线就开始往前走了。"),
      ans: p => { const q = Object.assign({}, p, { mtbf: 120 }); let be = 0; for (const m of [240, 120, 60, 45, 30, 20, 15, 10]) if (leadOf(Object.assign({}, p, { mtbf: m })) > 0) be = m;
        return L(`Every failure costs the new loop its ${p.warm}-minute warm-up on top of what both loops lose, and its steps are ${p.speedup}% faster in between. With a failure every ${p.mtbf} minutes, the extra restore time wins, and it keeps about ${amt(leadOf(p))} less. With one every 2 hours, the speedup has time to pay it back, and it keeps about ${amt(leadOf(q))} more. ` + (be ? `Here the new loop comes out ahead once failures are at least ${be} minutes apart.` : `At these settings it doesn’t come out ahead even then.`),
          `每次故障，新循环除了两边都会丢的那些，还要多搭上 ${p.warm} 分钟预热，而在两次故障之间，它的单步快 ${p.speedup}%。每 ${p.mtbf} 分钟一次故障时，多出来的恢复时间占上风，新循环少保留约 ${amt(leadOf(p))}。2 小时一次时，提速有足够的时间把它挣回来，多保留约 ${amt(leadOf(q))}。` + (be ? `在这里，故障间隔至少 ${be} 分钟，新循环才占优。` : `按现在的设置，就算这样它也占不了上风。`)); },
      checks: [{ run: 21600, expect: v => v.nf >= 10 && v.lead < 0, says: "with a failure every 15 minutes the new loop keeps less than the baseline",
        then: { set: { mtbf: 120 }, run: 86400, expect: v => v.nf >= 4 && v.lead > 0, says: "with one every 2 hours it keeps more, from the change on" } }] },
    { k: L("A BIGGER SPEEDUP", "更大的提速"), q: L("How much faster must the new steps be to pay for the warm-up?", "新循环的单步要快多少，才抵得过预热？"),
      set: { speedup: 5, warm: 8, mtbf: 45, every: 10 }, speed: 360,
      try: L("At 5% faster the green line trails the blue one. Raise the speedup to 50%, which redeploys the new loop once, and watch it pull ahead after that one gap.", "只快 5% 时，绿线落在蓝线后面。把提速改成 50%，新循环要重新部署一次，看它熬过那一段空档后怎么超过去。"),
      ans: p => { const q = Object.assign({}, p, { speedup: 50 });
        return L(`With a failure every ${p.mtbf} minutes, the baseline keeps about ${Math.round(100 * keptShare(p, false))}% of its time as training. The new loop’s ${p.warm}-minute warm-up drops its share to ${Math.round(100 * keptShare(p, true))}%, and 5% faster steps don’t make that up, so it keeps about ${amt(leadOf(p))} less. At 50% faster, it keeps about ${amt(leadOf(q))} more, even after the redeploy costs it one more warm-up.`,
          `每 ${p.mtbf} 分钟出一次故障时，原来的循环大约 ${Math.round(100 * keptShare(p, false))}% 的时间变成了保留下来的训练。新循环多了 ${p.warm} 分钟预热，这个比例降到 ${Math.round(100 * keptShare(p, true))}%，单步快 5% 补不回来，所以少保留约 ${amt(leadOf(p))}。快 50% 时，即使重新部署又搭上一次预热，也能多保留约 ${amt(leadOf(q))}。`); },
      checks: [{ run: 43200, expect: v => v.nf >= 6 && v.lead < 0, says: "at 5% faster the new loop keeps less than the baseline",
        then: { set: { speedup: 50 }, run: 43200, expect: v => v.nf >= 6 && v.lead > 0 && v.N.st < 3.4, says: "at 50% faster, after one redeploy, it keeps more" } }] }],

  probe: (v, p) => ({ fails: v.nf, lead: +(100 * v.lead).toFixed(1), expect: +(100 * leadOf(p)).toFixed(1), stepsB: v.gB, stepsN: v.gN, costB: Math.round(v.costB), costN: Math.round(v.costN), hitsN: v.hitsN, budget: +v.budget.toFixed(1), lossN: +v.lossN.toFixed(1) }),
  flow(v, p) {
    const N = v.N, d = N.down, T = v.S.t;
    const left = d ? d.until - T : 0, total = d ? (d.phase === "notice" ? NOTICE : d.phase === "relaunch" ? RELAUNCH : d.phase === "load" ? RELOAD : d.warm) : 1;
    const nm = d && { notice: L("noticing", "发现故障"), relaunch: L("relaunch", "重新拉起"), load: L("reload", "读回"), warm: L("warm-up", "预热") }[d.phase];
    return {
      run: { text: N.mode === "down" ? L(`stopped\nat ${N.stepAt}`, `停在\n第 ${N.stepAt} 步`) : N.mode === "halt" ? L("stopping to\nredeploy", "停下来\n重新部署") : L(`step ${N.step}\n${N.st.toFixed(2)} s each`, `第 ${N.step} 步\n每步 ${N.st.toFixed(2)} 秒`) },
      copy: { text: N.mode === "copy" ? L("copying to\nhost memory", "复制到\n主机内存") : N.mode === "run" ? L(`next save\nin ${fmtClock(Math.max(0, N.nextSave - T))}`, `${fmtClock(Math.max(0, N.nextSave - T))} 后\n下次保存`) : L("no saves\nwhile stopped", "停着时\n不保存") },
      commit: { text: N.pend.length ? L(`step ${N.pend[N.pend.length - 1].step}\nbeing written`, `第 ${N.pend[N.pend.length - 1].step} 步\n正在写`) : L(`step ${N.good.step}\ncounts`, `第 ${N.good.step} 步\n已算数`) },
      fail: d && d.phase === "notice" ? { gauge: 1 - left / NOTICE, gaugeLabel: L(`found in ${fmtClock(left)}`, `${fmtClock(left)} 后发现`) }
        : { text: L(`${v.S.nFail} so far\n1 per ${p.mtbf} min`, `已坏 ${v.S.nFail} 次\n约 ${p.mtbf} 分钟一次`) },
      restore: d && d.phase !== "notice" ? { gauge: 1 - left / total, gaugeLabel: `${nm} ${fmtClock(left)}` }
        : { text: N.mode === "down" ? L("waits for\nthe notice", "等着\n发现故障") : L(`${fmtT(restoreOf(p, true))}\nper restore`, `每次恢复\n${fmtT(restoreOf(p, true))}`) },
      resume: { text: N.mode === "run" && N.step < N.redo ? L(`redoing\n${N.redo - N.step} steps`, `重做\n${N.redo - N.step} 步`) : L(`${v.lead >= 0 ? "ahead" : "behind"} by\n${Math.abs(Math.round(100 * v.lead))}%`, `${v.lead >= 0 ? "领先" : "落后"}\n${Math.abs(Math.round(100 * v.lead))}%`) }
    };
  },
  verdict(v, p) {
    if (v.planned) return { head: L("Redeploying the new loop", "新循环重新部署中"), text: L("It saves, stops and starts again on the new code, so it pays one more restart and warm-up before it trains again.", "它先存一次，停下来，换上新代码再启动，所以重新训练之前还要再付一次重启和预热。"), cls: "warn", hot: "resume" };
    if (v.nf === 0) return { head: v.S.c0.t > 0 ? L("No failure since your change", "你改动后还没出故障") : L("No failure yet", "还没出过故障"), text: L("Until a failure hits, the new loop is ahead by its speedup, which says nothing yet about what it keeps.", "故障来之前，新循环领先的就是它的提速，这还说明不了它能保留多少。"), cls: "warn" };
    const extra = isFinite(v.costN - v.costB) ? fmtT(Math.max(0, v.costN - v.costB)) : fmtT(p.warm * 60);
    if (v.lead < -0.03) return { head: L("The faster loop keeps less", "快的循环保留得更少"), text: L(`Each failure costs it ${extra} more than the baseline, mostly the warm-up and the failures that cut it short, and its faster steps don’t win that back.`, `每次故障它比原来的多损失 ${extra}，主要是预热，以及打断预热的故障，单步再快也挣不回来。`), cls: "bad", hot: "restore" };
    if (v.lead > 0.03) return { head: L("The faster loop keeps more", "快的循环保留得更多"), text: L(`Each failure costs it ${extra} more than the baseline, but its faster steps win more than that back between failures.`, `每次故障它比原来的多损失 ${extra}，但两次故障之间，快出来的单步挣回来的更多。`), cls: "good" };
    return { head: L("Both loops keep about the same", "两边保留得差不多"), text: L("What the faster steps win between failures, the longer restores lose again.", "两次故障之间单步快出来的，又在更长的恢复里丢回去了。"), cls: "warn", hot: "restore" };
  },
  metrics(v, p) {
    const ch = v.S.c0.t > 0;
    return [
      [L("New loop vs baseline", "新循环比原来"), pc(v.lead), L(`${fmtN(v.gN)} vs ${fmtN(v.gB)} steps`, `${fmtN(v.gN)} 步对 ${fmtN(v.gB)} 步`) + (ch ? L(" since your change", "，自你改动起") : L(" kept", "保留"))],
      [L("Lost per failure, new loop", "新循环每次故障的损失"), fmtT(v.costN), isFinite(v.costB) ? L(`baseline ${fmtT(v.costB)}`, `原来的 ${fmtT(v.costB)}`) : ch ? L("no failure since your change", "你改动后还没出故障") : L("no failure yet", "还没出过故障")],
      [L("Loss budget per hour", "每小时可损失的时间"), isFinite(v.budget) ? mins(v.budget * 60) : "—", isFinite(v.lossN) ? L(`the new loop loses ${mins(v.lossN * 60)}`, `新循环实际损失 ${mins(v.lossN * 60)}`) : ""],
      [L("Failures during a restore", "落在恢复途中的故障"), v.hitsN, L(`of ${v.nf}, ${v.hitsB} for the baseline`, `共 ${v.nf} 次，原来的 ${v.hitsB} 次`)]];
  },
  formula(p, v) {
    const s = 1 + p.speedup / 100, k = savesKept(p);
    return L(`baseline: ${STEP} s a step · new loop: ${STEP} ÷ ${s.toFixed(2)} = ${stepOf(p.speedup).toFixed(2)} s a step · both ${fmtN(TOK)} tokens a step\ntraining kept per failure: the saves that count before a failure every ${p.mtbf} min, ${k.toFixed(2)} on average × ${p.every} min = ${mins(k * p.every * 60)}\nrestore: baseline ${fmtT(RESTART)}, new loop ${fmtT(RESTART)} + ${p.warm} min warm-up; failures mid-restore start it over, so on average ${fmtT(restoreAvg(p, false))} and ${fmtT(restoreAvg(p, true))}\nkept share: baseline ${mins(k * p.every * 60)} ÷ (${p.mtbf} min + ${fmtT(restoreAvg(p, false))}) = ${Math.round(100 * keptShare(p, false))}% · new loop ${Math.round(100 * keptShare(p, true))}% × ${s.toFixed(2)} = ${Math.round(100 * s * keptShare(p, true))}%\nnew loop vs baseline ≈ ${pc(leadOf(p))}`,
      `原来的：每步 ${STEP} 秒 · 新循环：${STEP} ÷ ${s.toFixed(2)} = 每步 ${stepOf(p.speedup).toFixed(2)} 秒 · 每步都是 ${fmtN(TOK)} 个 token\n每次故障保留的训练：平均每 ${p.mtbf} 分钟一次故障，之前算数的保存平均 ${k.toFixed(2)} 次 × ${p.every} 分钟 = ${mins(k * p.every * 60)}\n恢复：原来的 ${fmtT(RESTART)}，新循环 ${fmtT(RESTART)} + 预热 ${p.warm} 分钟。恢复途中再出故障就得从头来，所以平均 ${fmtT(restoreAvg(p, false))} 和 ${fmtT(restoreAvg(p, true))}\n保留的比例：原来的 ${mins(k * p.every * 60)} ÷ (${p.mtbf} 分钟 + ${fmtT(restoreAvg(p, false))}) = ${Math.round(100 * keptShare(p, false))}% · 新循环 ${Math.round(100 * keptShare(p, true))}% × ${s.toFixed(2)} = ${Math.round(100 * s * keptShare(p, true))}%\n新循环比原来 ≈ ${pc(leadOf(p))}`);
  },
  chart: {
    title: L("STEPS KEPT OVER TIME · 262K TOKENS IN EACH", "保留下来的步数 · 每步 262K 个 token"), every: 10, span: 7200,
    series: [
      { key: "n", label: L("the new loop", "新循环"), color: "green" },
      { key: "b", label: L("the baseline", "原来的循环"), color: "blue", dash: true }],
    sample: v => ({ n: v.N.step, b: v.B.step }),
    ticks: v => v.S.fails.slice(-300).map(t => [t, "red"]),
    tickLabel: L("a failure, hitting both loops", "一次故障，两边同时遭遇")
  },
  zoom: {
    height: 170,
    caption: () => L("ZOOM INTO THE LAST HOUR OF EACH LOOP", "放大看两边最近这一小时"),
    note: (p, v) => L(`${v.S.nFail} failures so far`, `已有 ${v.S.nFail} 次故障`),
    legend: [["blue", L("baseline training that counts", "原来的循环，算数的训练")], ["green", L("new loop training that counts", "新循环，算数的训练")], ["green-soft", L("not in a save that counts yet", "还没进入算数的保存")],
      ["red", L("rolled back by a failure", "被故障回滚")], ["orange", L("notice, relaunch and reload", "发现、拉起和读回")], ["amber", L("the new loop’s warm-up", "新循环的预热")]],
    draw(g, w, h, C, v, p, K) {
      const T = v.S.t, small = w < 600, lw = small ? 64 : 96, rw = small ? 70 : 120, x0 = Math.max(0, T - 3600), bw = w - lw - rw - 8, X = t => lw + bw * (t - x0) / 3600;
      const rows = [[v.B, L("Baseline", "原来的"), C.blue, C.blueSoft], [v.N, L("New loop", "新循环"), C.green, C.greenSoft]], bh = 34;
      rows.forEach(([Lp, name, col, soft], i) => {
        const y = 22 + i * 58;
        g.fillStyle = C.fill; g.fillRect(lw, y, bw, bh);
        let kept = 0, steps = 0;
        for (const s of Lp.segs) {
          const a = Math.max(s.a, x0), b = Math.min(s.b, T); if (b <= a) continue;
          const unsaved = s.k === "train" && b > Lp.good.t0;
          if (s.k === "train") { const ka = Math.min(b, Lp.good.t0) - a; if (ka > 0) { kept += ka; steps += ka / s.st; } }
          const c = s.k === "lost" ? C.red : s.k === "down" ? C.orange : s.k === "warm" ? C.amber : col;
          g.fillStyle = c; g.fillRect(X(a), y, Math.max(1, X(b) - X(a)), bh);
          if (unsaved) { const u = Math.max(a, Lp.good.t0); g.fillStyle = soft; g.fillRect(X(u), y, Math.max(1, X(b) - X(u)), bh); }
        }
        g.strokeStyle = C.ink; g.lineWidth = 1.5;
        for (const t of Lp.saves) if (t >= x0) { g.beginPath(); g.moveTo(X(t), y - 3); g.lineTo(X(t), y + bh + 3); g.stroke(); }
        g.fillStyle = C.ink; g.textAlign = "left"; g.font = `700 ${small ? 11 : 13}px Inter,system-ui,sans-serif`; g.fillText(name, 0, y + 14);
        g.fillStyle = C.ink3; g.font = `500 ${small ? 10 : 11}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, L(`${Lp.st.toFixed(2)} s/step`, `每步 ${Lp.st.toFixed(2)} 秒`), lw - 6), 0, y + 30);
        g.fillStyle = C.ink; g.font = `700 ${small ? 11 : 13}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, L(`${mins(kept)} kept`, `保留 ${mins(kept)}`), rw - 4), lw + bw + 8, y + 14);
        g.fillStyle = C.ink3; g.font = `500 ${small ? 10 : 11}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, L(`${fmtN(Math.round(steps))} steps`, `${fmtN(Math.round(steps))} 步`), rw - 4), lw + bw + 8, y + 30);
      });
      g.fillStyle = C.red;
      for (const t of v.S.fails) if (t >= x0) { const x = X(t); g.beginPath(); g.moveTo(x, 18); g.lineTo(x - 4, 10); g.lineTo(x + 4, 10); g.fill(); }
      const ry = 22 + 2 * 58 - 6; g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(lw, ry); g.lineTo(lw + bw, ry); g.stroke();
      g.fillStyle = C.ink3; g.font = `500 ${small ? 10 : 11}px ui-monospace,Menlo,monospace`;
      for (let m = 0; m <= 60; m += small ? 20 : 10) { const t = x0 + m * 60, x = X(t); g.beginPath(); g.moveTo(x, ry); g.lineTo(x, ry + 4); g.stroke(); g.textAlign = m === 0 ? "left" : m === 60 ? "right" : "center"; g.fillText(m === 60 ? L("now", "现在") : L(`−${60 - m} min`, `−${60 - m} 分钟`), x, ry + 16); }
    }
  },
  how: [
    [L("Both loops train", "两边都在训练"), L(`The baseline runs a step every ${STEP} seconds, and the new loop runs the same ${fmtN(TOK)} tokens a step, only faster. Each copy of the job holds a 70B model on 64 GPUs.`, `原来的循环每 ${STEP} 秒一步，新循环每步同样是 ${fmtN(TOK)} 个 token，只是更快。两边都是 64 张 GPU 上的同一个 70B 模型。`)],
    [L("They save", "保存"), L(`Every few minutes each loop pauses for half a second to copy its state to host memory, then writes it to storage in the background. The save counts once every shard is on storage and read back, ${fmtT(WINDOW)} later.`, `每隔几分钟，每边停半秒，把状态复制到主机内存，再在后台写到存储。所有分片都落盘并读回校验后，这次保存才算数，要 ${fmtT(WINDOW)}。`)],
    [L("A failure hits both", "故障同时打到两边"), L("A failure throws away everything each loop trained since its last save that counted. It takes 2 minutes to notice, because the other nodes have to time out first.", "一次故障，会让每边丢掉上次算数的保存之后训练的全部内容。发现故障要 2 分钟，因为得等别的节点超时。")],
    [L("The restore", "恢复"), L(`A spare node joins a minute later and the job reads its checkpoint back in ${fmtT(RELOAD)}. The new loop then warms up on the fresh machines before its first fast step. If another failure lands during the restore, it starts over.`, `再过 1 分钟备用节点顶上，任务用 ${fmtT(RELOAD)} 把检查点读回来。新循环接着在新机器上预热，之后才跑出第一个快的步。恢复途中要是又出故障，就得从头再来。`)],
    [L("Redoing lost steps", "重做丢掉的步"), L("Training starts again from the saved step, so its first steps redo the work the failure threw away, and they only count once.", "训练从存下来的那一步重新开始，所以最先跑的那些步是在重做被故障扔掉的工作，它们只算一次。")],
    [L("Reading the curve", "怎么读曲线"), L("The green line is the step the new loop is on and the dashed blue line the baseline’s, so the gap between them is the progress one keeps over the other. Each red mark on the time axis is a failure, where both lines drop back to their last save and then stay flat through the restore. Each change you make is marked with a solid line, and the moments the comparison changes are marked with dashed ones.", "绿线是新循环所在的步，蓝色虚线是原来的循环，两条线的差就是一边比另一边多保留的进度。时间轴上每个红色标记是一次故障，两条线都掉回各自上次的保存，在恢复期间保持水平。你的每次改动用实线标出，比较结果发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. Both loops train the same 70B model on 64 GPUs, ${fmtN(TOK)} tokens a step (64 sequences of 4,096), which at ${STEP} s a step is about 35% of what H100s can do. The checkpoint is 980 GB, 14 bytes a parameter by the ZeRO paper’s count, saved the way the checkpoint-commit episode does it: half a second to copy to host memory at 32 GB/s, then 10 GB/s of shared storage, and a save counts only once it’s written and read back. A failure is noticed after 2 minutes, a spare node joins a minute later, and reading the checkpoint back takes ${fmtT(RELOAD)}. The warm-up stands for whatever a faster loop rebuilds on new machines, such as a compiled graph or tuned kernels, and how long that takes varies a lot with the model and the cache. Failures come far more often than on a real 64-GPU job so that you can see many in a few minutes, and the same failures hit both loops so that only the loops differ. A real comparison also has to check that both loops learn the same from each token. If they don’t, compare how long each takes to reach the same score, with restarts left on the clock.`,
    `这是一个近似模型，在浏览器里实时运行。两边都在 64 张 GPU 上训练同一个 70B 模型，每步 ${fmtN(TOK)} 个 token（64 条 4,096 长的序列），${STEP} 秒一步，大约用到 H100 算力的 35%。检查点 980 GB，按 ZeRO 论文的算法每个参数 14 字节，保存方式和「检查点提交」那一集一样：先用半秒以 32 GB/s 复制到主机内存，再写到 10 GB/s 的共享存储，写完读回校验后才算数。故障 2 分钟后被发现，再过 1 分钟备用节点顶上，读回检查点要 ${fmtT(RELOAD)}。预热代表快的循环在新机器上要重建的东西，比如编译好的计算图或调好的 kernel，要多久跟模型和缓存关系很大。这里的故障比真实的 64 卡任务频繁得多，好让你几分钟内看到很多次。两边遭遇同样的故障，这样差别就只来自循环本身。真实的比较还得确认两边从每个 token 学到的一样多。如果不一样，就比较各自达到同一分数要多久，重启的时间也要算进去。`)
};

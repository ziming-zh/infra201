/* Slow nodes: one elastic training job on a pool of 8-GPU nodes, with a health monitor that pauses slow nodes, live.
   Built by scripts/lab.py into episodes/fleet-health/interactive.html; checked headless by scripts/lab_check.py.
   Every step, each node trains on its own batch and the step ends when the slowest node is done, as in the episode
   (a short batch 100 ms, a long one 1.4 times that). The job is elastic, like PyTorch's torchrun with a node range:
   every change of membership restarts all workers from a checkpoint. */
const JOB = 8, MINN = 4, BASE = 0.1, LONG = 1.4, PLONG = 0.3, NOISE = 0.01, REFN = 0.02, SPREAD = { mixed: 0.06, even: 0.01 };
const EVERY = 30, SAVE = 20, RESTART = 60, CKPT = 300, DIAG = 600, RETEST = 90, NAMES = "ABCDEFGHIJ";
const bar = p => 100 + (p.limit - 100) / 2;   // a paused node comes back at or below halfway to the limit
const lim = p => p.limit || Infinity;          // 0 means never pause
const MC = {};
const batch = (R, z, mix) => BASE * (mix === "mixed" && R() < PLONG ? LONG : 1) * Math.exp(z() * SPREAD[mix]) * Math.exp(z() * NOISE);
/* the expected step of n nodes, one of them f times slower, and how often a healthy node's own step looks over a limit
   (Monte Carlo with a fixed seed, so the formula and the answers predict what the run shows) */
function mc(mix, n, f) {
  const key = mix + n + "/" + f; if (MC[key]) return MC[key];
  const R = makeRng(99), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()), ratios = [], N = 3000;
  let sum = 0;
  for (let k = 0; k < N; k++) {
    const t = []; for (let i = 0; i < n; i++) t.push(batch(R, z, mix) * (i === 1 ? f : 1));
    const s = [...t].sort((a, b) => a - b); sum += s[n - 1]; ratios.push(t[0] / (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2));
  }
  return (MC[key] = { step: sum / N, ratios });
}
const ideal = mix => mc(mix, JOB, 1);
let REF = null;
function refRatios() {   // a healthy node's reference run against the median of 8 peers' runs
  if (REF) return REF;
  const R = makeRng(98), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()); REF = [];
  for (let k = 0; k < 3000; k++) { const t = []; for (let i = 0; i < JOB; i++) t.push(Math.exp(z() * REFN)); const s = [...t].sort((a, b) => a - b); REF.push(t[0] / s[JOB / 2]); }
  return REF;
}
/* the chance that one check of a healthy node is over the limit */
const pOver = (mix, limit, measure = "own") => { const r = measure === "ref" ? refRatios() : ideal(mix).ratios; return r.filter(x => x * 100 > limit).length / r.length; };
/* training speed as a share of 8 healthy nodes: keeping D at its pace, or pausing it */
const keepSpeed = p => ideal(p.mix).step / mc(p.mix, JOB, p.slow).step * 100;
const speedN = (mix, n) => n / mc(mix, n, 1).step / (JOB / ideal(mix).step) * 100;   // n healthy nodes
const pauseSpeed = p => speedN(p.mix, Math.min(JOB, JOB - 1 + p.spares));
const BE = {};
const breakEven = p => {   // how slow D must be before pausing it is faster than keeping it
  const key = p.mix + p.spares; if (BE[key]) return BE[key];
  const target = pauseSpeed(p); let lo = 1, hi = 3;
  for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (keepSpeed({ mix: p.mix, slow: +mid.toFixed(4) }) > target) lo = mid; else hi = mid; }
  return (BE[key] = (lo + hi) / 2);
};

function makeSim(p0) {
  ideal("even"); ideal("mixed");   // warm the cache here, so view() never pays for it mid-run
  const R = makeRng(p0.seed), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const nodes = [];
  for (let i = 0; i < JOB + 2; i++) nodes.push({ i, name: NAMES[i], st: i < JOB ? "job" : "spare", until: 0, streak: 0, hist: [], pauses: [], t: 0 });
  const S = { t: 0, goal: 0, p: p0, nodes, job: nodes.slice(0, JOB), down: false, downEnd: 0, why: "", nextStep: 0, nextCheck: EVERY, nextCkpt: CKPT, nextSample: 10, hist: [],
    steps: [], last: null, restarts: [], pausesAll: [], readmits: [], stepNo: 0 };
  const factor = n => n.i === 3 ? S.p.slow : 1;   // node D is the one you can make slow
  const pool = () => nodes.filter(n => n.i < JOB + S.p.spares);
  function restart(why, save) {   // a planned restart: save a checkpoint if needed, then all workers rendezvous again
    S.down = true; S.downEnd = S.t + (save ? SAVE : 0) + RESTART; S.why = why; S.restarts.push(S.t);
  }
  function rebuild() {   // the job takes every node in service, up to 8, after a restart
    const ok = pool().filter(n => n.st === "job" || n.st === "spare" || n.st === "ready");
    ok.sort((a, b) => (a.st === "job" ? 0 : 1) - (b.st === "job" ? 0 : 1) || a.i - b.i);
    S.job = ok.slice(0, JOB); for (const n of ok) n.st = S.job.includes(n) ? "job" : "spare";
  }
  function pause(n) { const was = n.st; n.st = "paused"; n.until = S.t + DIAG; n.streak = 0; n.pauses.push(S.t); S.pausesAll.push([S.t, n.i, factor(n) < 1.05]); return was === "job"; }
  function step() {   // one synchronous step: everyone trains its own batch, then the all-reduce waits for the slowest
    const times = S.job.map(n => batch(R, z, S.p.mix) * factor(n));
    let mx = 0, who = 0; times.forEach((t, k) => { if (t > mx) { mx = t; who = k; } });
    const dur = mx;   // the all-reduce overlaps with backward, so the step ends when the slowest node is done
    S.last = { times, ids: S.job.map(n => n.i), dur };
    S.steps.push([S.t + dur, S.job.length, S.job[who].i]); S.stepNo++;
    S.nextStep = S.t + dur;
  }
  function check() {   // the health monitor: one measurement per node, a streak of runs over the limit pauses it
    const p = S.p, L0 = lim(p) / 100; let left = false;
    let ratios = new Map();
    if (p.measure === "own") {
      if (S.last && !S.down) { const s = [...S.last.times].sort((a, b) => a - b), m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; S.last.ids.forEach((id, k) => ratios.set(id, S.last.times[k] / m)); }
    } else {
      const inService = pool().filter(n => n.st === "job" || n.st === "spare");
      const refs = inService.map(n => factor(n) * Math.exp(z() * REFN)), s = [...refs].sort((a, b) => a - b), m = s.length ? s[Math.floor(s.length / 2)] : 1;
      inService.forEach((n, k) => ratios.set(n.i, refs[k] / m));
    }
    for (const [id, r] of ratios) {
      const n = nodes[id]; n.hist.push(r); if (n.hist.length > 6) n.hist.shift();
      n.streak = r > L0 ? n.streak + 1 : 0;
      if (n.streak >= p.runs && p.limit) left = pause(n) || left;
    }
    if (left) { rebuild(); restart(L("a slow node left", "慢节点退出"), true); }
  }
  function tick() {   // paused nodes: diagnosis, then a retest of 3 reference runs against the readmission bar
    for (const n of nodes) {
      if (n.st === "paused" && n.until <= S.t) { n.st = "retest"; n.until = S.t + RETEST; }
      else if (n.st === "retest" && n.until <= S.t) {
        let pass = true; for (let k = 0; k < 3; k++) { const r = factor(n) * Math.exp(z() * REFN); n.hist.push(r); if (n.hist.length > 6) n.hist.shift(); if (r * 100 > bar(S.p)) pass = false; }
        if (pass) { n.st = "ready"; S.readmits.push([S.t, n.i]); } else { n.st = "paused"; n.until = S.t + DIAG; }
      }
    }
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 20000) {
        const next = Math.min(S.down ? S.downEnd : S.nextStep, S.nextCheck, target);
        S.t = Math.max(S.t, next);
        tick();
        if (S.t >= S.nextCheck) { S.nextCheck += EVERY; check(); }
        if (S.down && S.t >= S.downEnd) {
          if (S.job.length >= MINN) { S.down = false; S.nextStep = S.t; S.nextCkpt = S.t + CKPT; }
          else { rebuild(); S.downEnd = S.t + (S.job.length >= MINN ? RESTART : EVERY); S.why = L("waiting for nodes", "在等节点"); }
        }
        if (!S.down && S.t >= S.nextStep) step();
        if (S.t >= S.nextSample) {   // the speed over each 10 seconds, kept for an hour, for the 10-minute average
          let b = 0; for (const x of S.steps) if (x[0] > S.nextSample - 10 && x[0] <= S.nextSample) b += x[1];
          S.hist.push(b / 10 / (JOB / ideal(S.p.mix).step) * 100); if (S.hist.length > 360) S.hist.shift(); S.nextSample += 10;
        }
        if (!S.down && S.t >= S.nextCkpt) {   // at a checkpoint the job takes in the nodes that passed their retest
          S.nextCkpt = S.t + CKPT;
          if (S.job.length < JOB && pool().some(n => n.st === "ready" || n.st === "spare")) { rebuild(); restart(L("nodes joined", "节点加入"), false); }
          else for (const n of pool()) if (n.st === "ready") n.st = "spare";
        }
      }
      while (S.steps.length && S.steps[0][0] < S.t - 65) S.steps.shift();
      while (S.restarts.length && S.restarts[0] < S.t - 7200) S.restarts.shift();
      while (S.pausesAll.length && S.pausesAll[0][0] < S.t - 7200) S.pausesAll.shift();
      while (S.readmits.length && S.readmits[0][0] < S.t - 7200) S.readmits.shift();
    },
    set(p, id) {   // monitor settings apply from the next check; a new spare joins at the next checkpoint
      S.p = p;
      if (id === "spares") for (const n of nodes) if (n.i >= JOB + p.spares && n.st !== "job") n.st = "spare";   // a spare taken away is just left idle
      if (id === "spares" && p.spares && S.job.length < JOB) for (const n of pool()) if (n.st === "spare" && !S.job.includes(n)) n.st = "ready";
    },
    view() {
      const p = S.p, id = ideal(p.mix), w10 = S.steps.filter(x => x[0] > S.t - 10);
      let b = 0; for (const x of w10) b += x[1];
      const rate = S.t > 10 ? b / 10 : 0, speed = rate / (JOB / id.step) * 100, h10 = S.hist.slice(-60), avg = h10.length ? h10.reduce((a, x) => a + x, 0) / h10.length : speed;
      const w60 = S.steps.filter(x => x[0] > S.t - 60), lastCount = {}; for (const x of w60) lastCount[x[2]] = (lastCount[x[2]] || 0) + 1;
      let straggler = null, share = 0; for (const k in lastCount) if (lastCount[k] / w60.length > share) { share = lastCount[k] / w60.length; straggler = +k; }
      const recent = S.pausesAll.filter(x => x[0] > S.t - 1800), falseP = recent.filter(x => x[2]).length;
      const D = nodes[3], dOut = D.st === "paused" || D.st === "retest";
      const flips = D.pauses.filter(t => t > S.t - 3600).length;
      const stepMs = w60.length > 1 ? (w60[w60.length - 1][0] - w60[0][0]) / (w60.length - 1) : NaN;
      return { S, speed, avg, rate, straggler, share, recent: recent.length, falseP, dOut, flips, inJob: S.job.length, out: nodes.filter(n => n.i < JOB + p.spares && (n.st === "paused" || n.st === "retest")).length,
        ready: nodes.filter(n => n.st === "ready").length, stepMs, restarts10: S.restarts.filter(t => t > S.t - 600).length };
    }
  };
}


const LAB = {
  makeSim,
  lede: L("When should a slow node stop taking work? One training job runs on 8 nodes of 8 GPUs, and every step waits for the slowest node. A health monitor times every node every 30 seconds and pauses a node once it's over a limit run after run. Pausing restarts the job without that node, and the node comes back only after a retest. You decide what the monitor times, how strict it is, and how slow node D really is. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "慢节点什么时候该停止接活？一个训练作业跑在 8 台机器上，每台 8 张 GPU，每一步都要等最慢的那台。健康监控每 30 秒给每台机器计一次时，一台机器连续几次超过界限就暂停它。暂停会让作业去掉这台机器重启，它要复测通过才能回来。由你决定监控测什么、标准有多严，以及 D 这台机器到底有多慢。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or make node D slower on the left and watch when the monitor pauses it.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边把 D 调慢，看监控什么时候暂停它。"),
  flowTitle: L("THE WHOLE JOB · ONE TRAINING JOB ON A NODE POOL", "整个任务 · 一个训练作业和它的机器池"),
  enter: "run",
  speed: 30, speeds: [10, 30, 120],
  settle: 120,   // a new state is marked once it has held for two simulated minutes
  controls: [
    { id: "measure", type: "seg", label: L("What the monitor times", "监控测什么"), short: L("what the monitor times", "监控的测量对象"), value: "ref", options: [["own", L("Its own batches", "各自的 batch")], ["ref", L("A reference batch", "同一个参考 batch")]],
      hint: p => p.measure === "own" ? L("Each node's last step against the median of that step, so a long batch makes a healthy node look slow.", "每台机器上一步的耗时对比这一步的中位数，所以分到长 batch 的健康机器也会显得慢。") : L("Every node runs the same short batch, compared with the median of its peers.", "每台机器跑同一个短 batch，和同伴的中位数比。") },
    { id: "runs", type: "range", label: L("Slow runs in a row to pause", "连续几次慢才暂停"), short: L("the runs in a row", "连续次数"), value: 3, steps: [1, 2, 3, 5], fmt: v => String(v),
      hint: () => L("One run every 30 seconds.", "每 30 秒测一次。") },
    { id: "limit", type: "range", label: L("Pause above", "超过多少就暂停"), short: L("the limit", "暂停界限"), value: 120, steps: [105, 110, 120, 150, 200, 0], fmt: v => v ? L(`${v}% of peers`, `同伴的 ${v}%`) : L("never", "从不暂停"),
      hint: p => p.limit ? L(`A paused node comes back after 3 reference runs in a row at or below ${bar(p)}%, so a node near the limit doesn't flip in and out.`, `暂停的机器要连续 3 次参考测试都不超过 ${bar(p)}% 才能回来，所以卡在界限附近的机器不会进进出出。`) : L("The monitor only watches.", "监控只看不动手。") },
    { id: "slow", type: "range", label: L("How slow node D really is", "D 实际慢多少"), short: L("node D's slowdown", "D 的慢速倍数"), value: 1.5, steps: [1, 1.05, 1.1, 1.2, 1.3, 1.5, 2], fmt: v => v === 1 ? L("healthy", "正常") : v + "×",
      hint: () => L("Say its clocks are throttled. A paused node isn't repaired here, so a slow D stays slow.", "比如它的时钟被降频了。这里暂停的机器不会被修好，慢的 D 一直慢。") },
    { id: "mix", type: "seg", label: L("Batch lengths", "batch 长短"), short: L("the batch lengths", "batch 长短"), value: "mixed", options: [["mixed", L("Mixed", "有长有短")], ["even", L("Even", "差不多")]],
      hint: p => p.mix === "mixed" ? L("3 batches in 10 are long and take 1.4 times as long.", "10 个 batch 里有 3 个长的，耗时是短的 1.4 倍。") : L("Every batch takes about 100 ms on a healthy node.", "每个 batch 在健康机器上都要 100 ms 左右。") },
    { id: "spares", type: "range", label: L("Spare nodes", "备用机器"), short: L("the spares", "备用机器"), value: 0, steps: [0, 1, 2], fmt: v => String(v),
      hint: () => L("A spare takes a paused node's place at the restart. One added now joins at the next checkpoint.", "重启时，备用机器顶替被暂停的那台。现在加的备用机器在下一个 checkpoint 加入。") }],
  questions: [
    { k: L("SLOW ONCE ISN'T SLOW", "慢一次不算慢"), q: L("Should a node that's slow once stop taking work?", "一台机器慢了一次，就该停止接活吗？"),
      set: { measure: "own", runs: 1, limit: 120, slow: 1, mix: "mixed", spares: 0 }, speed: 30,
      try: L("Every node here is healthy, but the monitor pauses any node whose own step is over 120% once. Watch healthy nodes get paused and the job restart again and again. Then require 3 slow runs in a row, and then switch the monitor to time a reference batch. Last, make node D 1.5 times slower and see whether the monitor still catches it.",
        "这里每台机器都是好的，可监控只要看到哪台机器自己的一步超过 120% 一次，就暂停它。看健康的机器一台台被暂停，作业一次次重启。然后改成连续 3 次慢才暂停，再把监控改成测同一个参考 batch。最后把 D 调慢到 1.5 倍，看监控还抓不抓得到它。"),
      ans: p => { const f1 = pOver("mixed", 120), f3 = f1 ** 3;
        return L(`With mixed batches, a healthy node's own step is over 120% of the step's median ${Math.round(f1 * 100)}% of the time, just because it drew a long batch. So with one run, 8 nodes checked every 30 seconds trip the rule a few times a minute, and every pause costs a restart and takes a node out for at least ten minutes. Three runs in a row cut that to about ${(f3 * 100).toFixed(1)}% per node per check, but in this run that's still a healthy node paused every ten minutes or so. A reference batch gives every node the same work, so only the node itself can make it slow, and healthy nodes land within a few percent of their peers. D at 1.5 times is over the limit on every run, so it's paused within a minute and a half and stays out. Pause a node only when the same work stays slow on it, run after run.`,
          `batch 有长有短时，健康机器自己的一步有 ${Math.round(f1 * 100)}% 的时候会超过这一步中位数的 120%，只因为它分到了长 batch。所以只看一次的话，8 台机器每 30 秒查一遍，每分钟都会触发好几次，而每次暂停都要重启一次，还要少一台机器至少十分钟。要求连续 3 次，每台机器每次检查的误判降到约 ${(f3 * 100).toFixed(1)}%，可在这里还是大约每十分钟就错停一台健康机器。参考 batch 给每台机器同样的活，只有机器本身能让它变慢，健康机器和同伴的差距都在几个百分点以内。1.5 倍慢的 D 每次都超线，一分半钟内就被暂停，而且不会回来。同样的活在一台机器上反复都慢，才暂停它。`); },
      checks: [{ run: 1200, expect: v => v.falseP >= 5 && v.avg < 75, says: "timing their own batches once, the monitor keeps pausing healthy nodes and the job averages below 75%",
        then: { set: { runs: 3 }, run: 1800, expect: v => v.S.pausesAll.filter(x => x[0] > v.S.t - 1800).length <= 6, says: "three runs in a row pause healthy nodes far less often",
          then: { set: { measure: "ref" }, run: 2400, expect: v => v.S.pausesAll.filter(x => x[0] > v.S.t - 1200).length === 0 && v.inJob === 8 && v.avg > 95, says: "with a reference batch nobody is paused and all 8 nodes average above 95%",
            then: { set: { slow: 1.5 }, run: 900, expect: v => v.dOut && v.inJob === 7 && v.falseP === 0, says: "D at 1.5 times is paused and nobody else" } } } }] },
    { k: L("WHAT A STRAGGLER COSTS", "掉队的代价"), q: L("What does it cost to keep a node that's 50% slower?", "留着一台慢 50% 的机器，代价有多大？"),
      set: { measure: "ref", runs: 3, limit: 0, slow: 1.5, mix: "even", spares: 0 }, speed: 30,
      try: L("Node D is 1.5 times slower and the monitor never pauses anyone. Watch the close-up. Every step, seven nodes finish and wait for D. Then set the limit to 120% and watch the restart and the speed after it.",
        "D 慢 1.5 倍，而监控从不暂停任何机器。看放大图，每一步都是七台机器做完了等 D。然后把界限设成 120%，看重启和重启之后的速度。"),
      ans: p => { const q = { mix: "even", slow: 1.5, spares: 0 }, keep = Math.round(keepSpeed(q)), pause = Math.round(pauseSpeed(q)), be = breakEven(q).toFixed(2);
        return L(`Every step waits for the slowest node, so with D in the job all 8 nodes move at D's pace, and the job runs at ${keep}% of 8 healthy nodes. Paused, D takes its GPUs with it, but the other 7 run at full pace, which is ${pause}%. The restart costs about a minute and a half, once. So pausing pays whenever the node is slower than about ${be} times, and a 120% limit leaves a margin above that for noise.`,
          `每一步都要等最慢的机器，所以 D 在作业里时，8 台机器都按 D 的速度走，作业只有 8 台健康机器的 ${keep}%。暂停 D，它的 GPU 也一起拿走了，可其余 7 台能全速跑，是 ${pause}%。重启只花一次，一分半钟左右。所以只要这台机器慢过约 ${be} 倍，暂停就划算，120% 的界限在这之上给噪声留了余量。`); },
      checks: [{ run: 600, expect: v => v.speed > 60 && v.speed < 72 && v.straggler === 3 && v.share > .9, says: "with D at 1.5 times in the job, D finishes last in every step and the job runs at about 68%",
        then: { set: { limit: 120 }, run: 600, expect: v => v.dOut && v.inJob === 7 && v.speed > 83 && v.speed < 92, says: "with a 120% limit D is paused and 7 nodes run at about 88%" } }] },
    { k: L("A LITTLE SLOW", "只慢一点"), q: L("Is a node that's 10% slow worth pausing?", "只慢 10% 的机器，值得暂停吗？"),
      set: { measure: "ref", runs: 3, limit: 0, slow: 1.1, mix: "even", spares: 0 }, speed: 30,
      try: L("Node D is 10% slow and nobody pauses it. Note the speed, then lower the limit to 105% and watch D get paused and the speed after the restart. Then add a spare node and watch what happens at the next checkpoint.",
        "D 慢 10%，没人暂停它。先记下速度，再把界限降到 105%，看 D 被暂停，以及重启之后的速度。然后加一台备用机器，看下一个 checkpoint 时发生了什么。"),
      ans: p => { const q = { mix: "even", slow: 1.1, spares: 0 }, keep = Math.round(keepSpeed(q)), pause = Math.round(pauseSpeed(q)), be = Math.round((breakEven(q) - 1) * 100);
        return L(`With D in the job, all 8 nodes move at D's pace, so the job runs at ${keep}%. Without a spare, pausing D leaves 7 nodes at full pace, ${pause}%, so pausing a node that's only 10% slow loses speed. Here pausing pays only past about ${be}% slow, which is why a limit should sit above that. A spare changes the sum. It takes D's place, the job runs 8 healthy nodes at 100%, and the slow node costs only the spare's GPUs. So set the limit from what pausing really costs, and that depends on whether a spare can take the node's place.`,
          `D 在作业里时，8 台机器都按 D 的速度走，作业跑到 ${keep}%。没有备用机器时，暂停 D 后剩 7 台全速跑，只有 ${pause}%，所以暂停一台只慢 10% 的机器反而更慢。这里要慢过约 ${be}%，暂停才划算，所以界限应该定在这之上。有了备用机器，账就变了。它顶替 D，作业用 8 台健康机器跑到 100%，慢机器只占掉一台备用机的 GPU。所以界限要按暂停的真实代价来定，而代价取决于有没有备用机器能顶上。`); },
      checks: [{ run: 600, expect: v => v.speed > 87.5 && v.speed < 95 && !v.dOut, says: "with D at 1.1 times kept in the job, it runs at about 93%",
        then: { set: { limit: 105 }, run: 900, expect: v => v.dOut && v.inJob === 7 && v.speed > 82 && v.speed < 90, says: "paused at 105%, D leaves and 7 nodes run at about 88%, slower than before",
          then: { set: { spares: 1 }, run: 900, expect: v => v.dOut && v.inJob === 8 && v.speed > 95, says: "a spare joins at the next checkpoint and the job runs 8 healthy nodes near 100%" } } }] }],

  probe: (v, p) => ({ speed: Math.round(v.speed), avg: Math.round(v.avg), inJob: v.inJob, out: v.out, pauses30: v.recent, falseP: v.falseP, D: v.S.nodes[3].st, last: v.straggler == null ? "-" : NAMES[v.straggler], share: +v.share.toFixed(2), restarts10: v.restarts10 }),
  flow(v, p) {
    const S = v.S, dot = n => [n.name, n.i === 3 && p.slow > 1 ? 3 : 0];
    const ls = S.last && !S.down ? Math.max(...S.last.times) / BASE : 1;
    return {
      arrive: { text: L(`longest batch\n${ls.toFixed(1)}× a short`, `最慢的 batch\n短的 ${ls.toFixed(1)} 倍`) },
      admit: { text: L(`back at\n≤ ${p.limit ? bar(p) + "%" : "—"}`, `回来要\n≤ ${p.limit ? bar(p) + "%" : "—"}`), count: S.readmits.filter(x => x[0] > S.t - 1800).length },
      queue: { dots: S.nodes.filter(n => n.st === "ready" || (n.st === "spare" && n.i < JOB + p.spares)).map(dot), text: "\n\n" + L("ready, spare", "待加入或备用") },
      place: { text: S.down ? L(`restarting\n${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重启中\n还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`${S.job.length} nodes\nin the job`, `作业里\n${S.job.length} 台`) },
      run: { dots: S.job.map(dot), count: S.down ? 0 : S.job.length },
      health: { dots: S.nodes.filter(n => n.st === "paused" || n.st === "retest").map(dot), text: "\n\n" + L(`${v.out} paused`, `${v.out} 台暂停`) }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (v.falseP >= 2) return { head: L("Healthy nodes keep getting paused", "健康机器一再被暂停"), cls: "bad", hot: "health",
      text: L(`${v.falseP} pauses in the last 30 minutes hit nodes that aren't slow, so the job keeps restarting with fewer nodes.`, `过去 30 分钟里有 ${v.falseP} 次暂停落在并不慢的机器上，作业一次次少了机器重启。`) };
    if (S.down && S.job.length < MINN) return { head: L("Waiting for nodes", "在等机器"), cls: "bad", hot: "health", text: L(`Only ${S.job.length} nodes are left and the job needs ${MINN}, so it waits for a retest to pass.`, `只剩 ${S.job.length} 台，作业至少要 ${MINN} 台，只能等复测通过。`) };
    if (S.down) return { head: L("Restarting the job", "作业重启中"), cls: "warn", hot: "place", text: L("Every change of nodes restarts all workers from a checkpoint, so nothing trains for about a minute.", "每次机器有进有出，所有进程都要从 checkpoint 重启，大约一分钟里什么都不训练。") };
    const keep = Math.round(keepSpeed(p)), without = Math.round(pauseSpeed(p));
    if (!S.down && v.straggler === 3 && v.share > .6 && S.job.includes(S.nodes[3]) && p.slow > 1.02)
      return keep >= without ? { head: L("D is slow, but pausing costs more", "D 慢，可暂停更亏"), cls: "warn", hot: "run",
        text: L(`D finishes last in ${Math.round(v.share * 100)}% of steps and the job runs at ${keep}%, but without D it would reach only ${without}%.`, `${Math.round(v.share * 100)}% 的步里 D 最后做完，作业跑到 ${keep}%，可去掉 D 只能到 ${without}%。`) }
        : { head: L("A slow node holds every step", "一台慢机器拖住每一步"), cls: "bad", hot: "run",
        text: L(`D finishes last in ${Math.round(v.share * 100)}% of steps, so the other nodes wait for it and the job runs at ${keep}%.`, `${Math.round(v.share * 100)}% 的步里 D 都是最后一个做完，其余机器都在等它，作业只有 ${keep}% 的速度。`) };
    if (v.dOut && p.slow > 1.02 && v.inJob >= JOB) return { head: L("A spare took the slow node's place", "备用机器顶替了慢机器"), cls: "good", hot: "run",
      text: L("D is paused and a spare runs in its place, so the job has 8 nodes at full pace.", "D 被暂停了，备用机器顶了上来，作业 8 台机器全速跑。") };
    if (v.dOut && p.slow > 1.02 && v.inJob >= MINN) {
      const now = Math.round(speedN(p.mix, v.inJob)), coming = v.ready + S.nodes.filter(n => n.st === "spare" && n.i < JOB + p.spares).length > 0;
      const more = coming ? L(" A spare joins at the next checkpoint.", "备用机器会在下一个 checkpoint 加入。") : "";
      return keep > now ? { head: L("Slower without the slow node", "去掉慢机器反而更慢"), cls: "warn", hot: "health",
        text: L(`D is paused and ${v.inJob} nodes reach ${now}%, but keeping D ran at ${keep}%.`, `D 被暂停了，${v.inJob} 台机器只到 ${now}%，而留着 D 能跑到 ${keep}%。`) + more }
      : { head: L("Running without the slow node", "去掉慢机器在跑"), cls: "warn", hot: "run",
        text: L(`D is paused, so ${v.inJob} nodes train at full pace without waiting for it, ${now}% against ${keep}% with D.`, `D 被暂停了，${v.inJob} 台机器不用等它，全速训练，是 ${now}%，留着 D 只有 ${keep}%。`) + more };
    }
    if (v.inJob < JOB) return { head: L("Running short of nodes", "机器不够"), cls: "warn", hot: "health", text: L(`${JOB - v.inJob} node${JOB - v.inJob === 1 ? " is" : "s are"} out, so the job trains on ${v.inJob}.`, `有 ${JOB - v.inJob} 台不在，作业只用 ${v.inJob} 台训练。`) };
    return { head: L("All nodes keep pace", "所有机器都跟得上"), cls: "good", text: L("Nobody is paused, and each step ends when the longest batch is done.", "没有机器被暂停，每一步在最长的 batch 做完时结束。") };
  },
  metrics(v, p) {
    const S = v.S;
    return [
      [L("Training speed", "训练速度"), Math.round(v.speed) + "%", L(`avg ${Math.round(v.avg)}% over 10 min · step ${isFinite(v.stepMs) ? Math.round(v.stepMs * 1000) + " ms" : "—"}`, `10 分钟平均 ${Math.round(v.avg)}% · 每步 ${isFinite(v.stepMs) ? Math.round(v.stepMs * 1000) + " ms" : "—"}`)],
      [L("Nodes in the job", "作业里的机器"), S.down ? "0" : v.inJob, L(`${v.out} paused · ${v.restarts10} restarts in 10 min`, `${v.out} 台暂停 · 10 分钟内重启 ${v.restarts10} 次`)],
      [L("Pauses in 30 min", "30 分钟内暂停"), v.recent, L(`${v.falseP} of them healthy nodes`, `其中 ${v.falseP} 次是健康机器`)],
      [L("Last to finish", "最后做完的"), v.straggler == null ? "—" : NAMES[v.straggler], v.straggler == null ? "" : L(`in ${Math.round(v.share * 100)}% of the last minute's steps`, `过去一分钟里 ${Math.round(v.share * 100)}% 的步`)]];
  },
  formula(p, v) {
    const keep = keepSpeed(p), pause = pauseSpeed(p), n = Math.min(JOB, JOB - 1 + p.spares), be = breakEven(p), f1 = p.limit ? pOver(p.mix, p.limit, p.measure) : 0, what = p.measure === "own" ? L("own step", "自己的一步") : L("reference run", "参考测试");
    return L(`keep D at ${p.slow}×: every step waits for it, ${keep.toFixed(1)}% of 8 healthy nodes
pause D: ${n} healthy nodes${p.spares ? ", a spare in D's place" : ""}, ${pause.toFixed(1)}%
pausing pays when D is slower than ${be.toFixed(2)}×
` + (p.limit ? `a healthy node's ${what} is over ${p.limit}% ${(f1 * 100).toFixed(1)}% of the time, ${p.runs} in a row ${(f1 ** p.runs * 100).toFixed(3)}%` : "the monitor never pauses"),
      `留着 ${p.slow} 倍慢的 D：每一步都等它，是 8 台健康机器的 ${keep.toFixed(1)}%
暂停 D：${n} 台健康机器${p.spares ? "（备用机器顶替 D）" : ""}，${pause.toFixed(1)}%
D 慢过 ${be.toFixed(2)} 倍时，暂停才划算
` + (p.limit ? `健康机器${what}超过 ${p.limit}% 的概率是 ${(f1 * 100).toFixed(1)}%，连续 ${p.runs} 次是 ${(f1 ** p.runs * 100).toFixed(3)}%` : "监控从不暂停"));
  },
  chart: {
    title: L("TRAINING SPEED, % OF 8 HEALTHY NODES", "训练速度，相对 8 台健康机器的百分比"), every: 2, span: 600, min: 100,
    series: [
      { key: "speed", label: L("training speed", "训练速度"), color: "blue" },
      { key: "full", label: L("8 healthy nodes", "8 台健康机器"), color: "ink-3", dash: true },
      { key: "out", label: L("nodes paused", "暂停的机器"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ speed: v.speed, full: 100, out: v.out }),
    ticks: v => v.S.pausesAll.map(x => [x[0], x[2] ? "red" : "amber"]),
    tickLegend: [["amber", L("a slow node paused", "暂停了一台慢机器")], ["red", L("a healthy node paused", "暂停了一台健康机器")]]
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO ONE STEP AND THE HEALTH CHECKS · EVERY NODE", "放大一步训练和健康检查 · 每一台机器"),
    note: (p, v) => p.limit ? L(`pause above ${p.limit}% ${p.runs} time${p.runs > 1 ? "s" : ""} in a row · back at ≤ ${bar(p)}%`, `连续 ${p.runs} 次超过 ${p.limit}% 就暂停 · ≤ ${bar(p)}% 才回来`) : L("the monitor never pauses", "监控从不暂停"),
    legend: [["blue", L("training its batch", "训练自己的 batch")], ["fill", L("waiting for the slowest", "等最慢的机器")], ["green", L("check under the bar", "检查低于回归线")], ["amber", L("between the bar and the limit", "在回归线和界限之间")], ["red", L("over the limit", "超过界限")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11, nodes = S.nodes.filter(n => n.i < JOB + p.spares || n.st === "job");
      const top = 16, rh = (h - top - 4) / nodes.length, lw = small ? 16 : 22, split = Math.round(w * .62), tw = split - lw - 12, cx = split + 8, cw = w - cx;
      const scale = Math.max(0.22, S.last ? S.last.dur * 1.05 : 0.22), X = t => lw + tw * t / scale;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "left";
      g.fillText(K.clip(g, L("ONE STEP", "一步") + (S.last ? ` · ${Math.round(S.last.dur * 1000)} ms` : ""), tw), lw, top - 5);
      g.fillText(K.clip(g, L("LAST 6 CHECKS", "最近 6 次检查"), cw), cx, top - 5);
      const L0 = lim(p) / 100, B0 = bar(p) / 100;
      nodes.forEach((n, k) => {
        const y = top + k * rh, bh = Math.max(3, rh - 4);
        g.fillStyle = n.i === 3 && p.slow > 1 ? C.red : C.ink2; g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillText(n.name, 2, y + bh / 2 + 4);
        const j = S.last ? S.last.ids.indexOf(n.i) : -1;
        if (n.st === "job" && j >= 0 && !S.down) {
          const t = S.last.times[j], mx = Math.max(...S.last.times);
          g.fillStyle = C.blue; g.fillRect(X(0), y, X(t) - X(0), bh);
          g.fillStyle = C.fill; g.fillRect(X(t), y, X(mx) - X(t), bh);
        } else {
          const msg = n.st === "paused" ? L(`paused · retest in ${fmtT(Math.max(0, n.until - S.t))}`, `暂停 · ${fmtT(Math.max(0, n.until - S.t))} 后复测`) : n.st === "retest" ? L("retesting", "复测中") : n.st === "ready" ? L("passed, joins at the next checkpoint", "复测通过，下个 checkpoint 加入") : n.st === "spare" ? L("spare, idle", "备用，空闲") : L("restarting", "重启中");
          g.fillStyle = n.st === "paused" || n.st === "retest" ? C.red : C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, msg, tw), lw + 2, y + bh / 2 + 4);
        }
        const cs = Math.min(bh, (cw - 6) / 6 - 2);
        n.hist.forEach((r, q) => { g.fillStyle = r > L0 ? C.red : r * 100 > bar(p) ? C.amber : C.green; g.fillRect(cx + q * (cs + 2), y + (bh - cs) / 2, cs, cs); });
      });
      if (S.down) {
        const t = S.job.length < MINN ? L(`Waiting for nodes · ${S.job.length} of ${MINN} needed`, `在等机器 · 至少要 ${MINN} 台，现在 ${S.job.length} 台`) : L(`Restarting with ${S.job.length} nodes · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `用 ${S.job.length} 台重启 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`);
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 18, split, 36); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, split - 10), split / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("Every node gets a batch", "每台机器拿到一个 batch"), L("Each step, every node in the job trains on its own batch. A short batch takes 100 ms on a healthy node, and with mixed lengths 3 in 10 are long and take 1.4 times as long. A slow node takes longer on any batch.", "每一步，作业里的每台机器各训练一个 batch。短 batch 在健康机器上要 100 ms；batch 有长有短时，10 个里有 3 个是长的，耗时是短的 1.4 倍。慢机器跑什么 batch 都更慢。")],
    [L("The step waits for the slowest", "这一步等最慢的"), L("The gradients are summed in an all-reduce that starts only when every node is done, so the step ends with the slowest node, and the others sit waiting. That wait is the light part of each row in the close-up.", "梯度要在 all-reduce 里加起来，而它要等每台机器都做完才开始，所以一步结束在最慢的机器做完时，其余机器只能等。放大图里每一行浅色的部分就是这段等待。")],
    [L("The monitor times every node", "监控给每台机器计时"), L("Every 30 seconds the monitor compares each node with the median of its peers, either on the node's own last step or on the same reference batch. A node over the limit that many runs in a row is paused.", "监控每 30 秒把每台机器和同伴的中位数比一次，比的要么是它自己上一步的耗时，要么是同一个参考 batch。连续那么多次超过界限的机器会被暂停。")],
    [L("Pausing restarts the job", "暂停会让作业重启"), L("The job saves a checkpoint and every worker restarts without the paused node, which takes about 80 seconds. If there's a spare, it takes the node's place. With fewer than 4 nodes the job waits.", "作业先存 checkpoint，所有进程去掉被暂停的机器重启，大约要 80 秒。有备用机器的话，就由它顶上。不到 4 台机器时作业只能等。")],
    [L("A retest decides the way back", "复测决定能不能回来"), L("A paused node is examined for 10 minutes, then runs the reference batch 3 times. If every run is at or below the readmission bar, halfway between the peers and the limit, it joins the job at the next checkpoint. Otherwise it stays out.", "被暂停的机器先检查 10 分钟，再跑 3 次参考 batch。如果每次都不超过回归线，也就是同伴和界限的中间，它就在下一个 checkpoint 加回作业，否则继续留在外面。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the training speed as a share of 8 healthy nodes, measured over the last 10 seconds, so a restart shows as a gap down to zero. The orange line, on the right axis, is how many nodes are paused, and each pause gets a mark under the curve, red when the node was healthy. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.",
      "蓝线是训练速度，按 8 台健康机器的百分比算，取最近 10 秒，所以一次重启会让它掉到零。橙线在右轴，是被暂停的机器数，每次暂停都在曲线下方标一下，红色表示被停的其实是健康机器。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. The timings are the episode's: a short batch takes 100 ms on a healthy node and a long one 1.4 times that, with a few percent of random variation, and the all-reduce adds 20 ms. A slow node is slower by the same factor on every batch, as when its clocks are throttled. The job is elastic, like PyTorch's torchrun with a range of nodes, where every change of membership restarts all workers from a checkpoint, here 20 seconds to save and 60 to restart. Checkpoints come every 5 minutes, and a node that passed its retest joins at the next one. The reference batch varies by 2% from run to run, as D's retest runs do in the episode. A paused node is examined for 10 minutes and isn't repaired, so a slow node stays slow. The limits are this example's choices, and a real fleet sets them from its own measurements. Real monitors also read throttling counters, temperatures and error logs, and real fleets usually drain a node so that running jobs can finish rather than restart.",
    "这是一个近似模型，在浏览器里实时运行。耗时沿用讲解里的数：短 batch 在健康机器上 100 ms，长 batch 是它的 1.4 倍，另有几个百分点的随机波动，all-reduce 再加 20 ms。慢机器跑每个 batch 都按同一个倍数变慢，比如时钟被降频的情形。作业是弹性的，类似 PyTorch 的 torchrun 指定节点数范围，成员一变，所有进程都从 checkpoint 重启，这里存盘 20 秒、重启 60 秒。每 5 分钟存一次 checkpoint，复测通过的机器在下一次 checkpoint 时加入。参考 batch 每次运行有 2% 的波动，和讲解里 D 复测的几次结果差不多。被暂停的机器检查 10 分钟，但不会被修好，所以慢机器一直慢。界限是这个例子的选择，真实集群要按自己的测量来定。真实的监控还会看降频计数、温度和错误日志，真实集群通常是摘下机器、让在跑的作业做完，而不是让它重启。")
};

/* GPU placement: one shared cluster of 64 GPUs in 16 racks of 4, live. Built by scripts/lab.py into
   episodes/gpu-placement/interactive.html; checked headless by scripts/lab_check.py.
   A training job's 4 workers start together (gang scheduling) and, by default, in one rack, as in the episode.
   The scheduler walks the queue oldest first and starts every job that fits now (like Kueue's BestEffortFIFO),
   holding nothing back for a waiting job. Spread and pack are the two usual ways to score where a job goes
   (Kubernetes' LeastAllocated and MostAllocated). Every freed GPU gets a short health check before it's handed out. */
const RACKS = 16, PER = 4, NG = RACKS * PER, NEED = 4, TSHARE = 0.3;
const SMALL = 60 * 60, TRAIN = 20 * 60, SIG = 0.5, CHECK = 60, SPLIT = 1.3, QCAP = 400, W = 20 * 60;   // medians in seconds
const IDLE = 0, BUSY = 1, CHK = 2, OUT = 3, RN = "ABCDEFGHIJKLMNOP", REASONS = ["quota", "room", "health", "full"];
const MEANF = Math.exp(SIG * SIG / 2);   // mean over median of a log-normal
/* the GPUs the work asks for on average: arrivals × GPUs × duration, at one-rack speed */
const trainDemand = p => p.rate / 3600 * TSHARE * NEED * TRAIN * MEANF;
const demand = p => p.rate / 3600 * (1 - TSHARE) * SMALL * MEANF + trainDemand(p);
const freedPerHour = p => p.rate * ((1 - TSHARE) + TSHARE * NEED);

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const st = new Int8Array(NG), until = new Float64Array(NG), kind = new Int8Array(NG);
  const S = { t: 0, goal: 0, p: p0, id: 0, next: 0, queue: [], run: [], ended: [], starts: [], hist: [], failT: [], blk: { quota: 0, room: 0, health: 0, full: 0 },
    reason: null, tUsed: 0, rej: 0, nsplit: 0, tqSet: 0, st, kind, fr: new Int32Array(RACKS), out: new Int32Array(RACKS), idle: NG, lastH: -1e9 };
  const logn = med => { const z = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()); return med * Math.exp(SIG * clamp(z, -2.5, 2.5)); };
  function arrive() {
    const k = R() < TSHARE ? 1 : 0, j = { id: S.id++, k, size: k ? NEED : 1, dur: logn(k ? TRAIN : SMALL), arr: S.next };
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(j);
    S.next += expo(R, S.p.rate / 3600);
  }
  function count() {   // healthy free GPUs and GPUs out for retest, rack by rack
    S.idle = 0; S.fr.fill(0); S.out.fill(0);
    for (let i = 0; i < NG; i++) { const r = Math.floor(i / PER); if (st[i] === IDLE) { S.fr[r]++; S.idle++; } else if (st[i] === OUT) S.out[r]++; }
  }
  function take(j, plan) {   // plan: [[rack, n]]
    j.gpus = [];
    for (const [r, n] of plan) { let k = 0; for (let i = r * PER; i < (r + 1) * PER && k < n; i++) if (st[i] === IDLE) { st[i] = BUSY; kind[i] = j.k; j.gpus.push(i); k++; } S.fr[r] -= n; S.idle -= n; }
    j.split = plan.length > 1; j.start = S.t; j.end = S.t + j.dur * (j.split ? SPLIT : 1);
    if (j.k) { S.tUsed += j.size; S.starts.push([S.t, S.t - j.arr, j.split]); if (j.split) S.nsplit++; }
    S.run.push(j);
  }
  /* where a job goes: spread picks the rack with the most free GPUs, pack the fullest rack it still fits in */
  function pick(j) {
    const s = j.size, fr = S.fr, pack = S.p.place === "pack"; let b = -1;
    for (let r = 0; r < RACKS; r++) if (fr[r] >= s && (b < 0 || (pack ? fr[r] < fr[b] : fr[r] > fr[b]))) b = r;
    if (b >= 0) return [[b, s]];
    if (j.k && S.p.rule === "any" && S.idle >= s) {   // no rack fits the group: split it over the racks with the most room
      const order = [...Array(RACKS).keys()].sort((a, c) => fr[c] - fr[a]), plan = []; let left = s;
      for (const r of order) { if (!left) break; const n = Math.min(left, fr[r]); if (n) { plan.push([r, n]); left -= n; } }
      return plan;
    }
    return null;
  }
  /* why the oldest waiting training job isn't running: quota first, then a rack with room */
  function why(j) {
    if (S.tUsed + j.size > S.p.quota) return "quota";
    let best = 0, withOut = 0, outAll = 0;
    for (let r = 0; r < RACKS; r++) { best = Math.max(best, S.fr[r]); withOut = Math.max(withOut, S.fr[r] + S.out[r]); outAll += S.out[r]; }
    if (S.p.rule === "any") return S.idle >= j.size ? null : S.idle + outAll >= j.size ? "health" : "full";
    if (best >= j.size) return null;
    if (withOut >= j.size) return "health";   // a rack would fit if its failed GPUs were back
    return S.idle >= j.size ? "room" : "full";
  }
  function schedule() {
    count();
    for (let i = 0; i < S.queue.length && S.idle > 0; i++) {
      const j = S.queue[i];
      if (j.k && S.tUsed + j.size > S.p.quota) continue;
      const plan = pick(j);
      if (plan) { take(j, plan); S.queue.splice(i, 1); i--; }
    }
    const head = S.queue.find(j => j.k);
    S.reason = head ? why(head) : null;
  }
  function step(target) {
    let tn = Math.min(target, S.next);
    for (const j of S.run) if (j.end < tn) tn = j.end;
    for (let i = 0; i < NG; i++) if ((st[i] === CHK || st[i] === OUT) && until[i] < tn) tn = until[i];
    if (S.reason) S.blk[S.reason] += tn - S.t;
    S.t = tn;
    let changed = false;
    while (S.next <= S.t) { arrive(); changed = true; }
    for (let k = S.run.length - 1; k >= 0; k--) {
      const j = S.run[k]; if (j.end > S.t) continue;
      for (const i of j.gpus) { st[i] = CHK; until[i] = S.t + CHECK; }   // every freed GPU is checked before it's handed out again
      if (j.k) S.tUsed -= j.size;
      S.run.splice(k, 1); S.ended.push({ id: j.id, k: j.k, t: S.t }); changed = true;
    }
    for (let i = 0; i < NG; i++) {
      if (st[i] === CHK && until[i] <= S.t) {
        if (R() < S.p.fail / 100) { st[i] = OUT; until[i] = S.t + S.p.retest * 60; S.failT.push(S.t); } else st[i] = IDLE;
        changed = true;
      } else if (st[i] === OUT && until[i] <= S.t) { st[i] = IDLE; changed = true; }   // the retest passes
    }
    if (changed) schedule();
  }
  S.next = expo(R, p0.rate / 3600);
  schedule();
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 5000) step(target);
      if (S.t - S.lastH >= 15) {   // a sample every 15 simulated seconds for the windowed numbers
        count(); S.hist.push({ t: S.t, tq: S.queue.filter(j => j.k).length, idle: S.idle, blk: Object.assign({}, S.blk) }); S.lastH = S.t;
        while (S.hist.length > 2 && S.hist[1].t <= S.t - 3600) S.hist.shift();
      }
      while (S.starts.length && S.starts[0][0] < S.t - 3600) S.starts.shift();
      while (S.ended.length && S.ended[0].t < S.t - CHECK) S.ended.shift();
      if (S.failT.length > 300) S.failT.splice(0, S.failT.length - 300);
    },
    set(p, id) {   // a scheduler setting applies from the next placement on; running jobs stay where they are
      S.p = p; S.tqSet = S.queue.filter(j => j.k).length;
      if (id === "rate") S.next = S.t + expo(R, p.rate / 3600);   // arrivals are memoryless, so the next one can be drawn afresh
      if (id === "retest") for (let i = 0; i < NG; i++) if (st[i] === OUT) until[i] = Math.min(until[i], S.t + p.retest * 60);   // GPUs already waiting get the new retest time
      schedule();
    },
    view() {
      count();
      let busy = 0, chk = 0, out = 0, fit = 0, fitBack = 0;
      for (let i = 0; i < NG; i++) { if (st[i] === BUSY) busy++; else if (st[i] === CHK) chk++; else if (st[i] === OUT) out++; }
      for (let r = 0; r < RACKS; r++) { if (S.fr[r] >= NEED) fit++; else if (S.fr[r] + S.out[r] >= NEED) fitBack++; }
      const tq = S.queue.filter(j => j.k), head = tq[0], oldest = head ? S.t - head.arr : 0;
      const at = back => { let h = S.hist[0]; for (const x of S.hist) if (x.t <= S.t - back) h = x; return h; };
      const h0 = at(W), span = h0 ? S.t - h0.t : 0, frac = {};
      let blocked = 0, top = null;
      for (const r of REASONS) { frac[r] = span > 60 ? (S.blk[r] - h0.blk[r]) / span : 0; blocked += frac[r]; if (frac[r] > .05 && (!top || frac[r] > frac[top])) top = r; }
      /* the queue's trend: the last 15 minutes against 30 to 45 minutes ago */
      const avg = (a, b, k) => { let n = 0, s = 0; for (const x of S.hist) if (x.t > S.t - a && x.t <= S.t - b) { n++; s += x[k]; } return n ? s / n : NaN; };
      const now = avg(900, 0, "tq"), before = avg(2700, 1800, "tq"), known = isFinite(now) && isFinite(before);
      const waits = S.starts.map(x => x[1]), mean = k => { const m = avg(W, -1, k); return isFinite(m) ? m : 0; };
      return { S, busy, chk, out, fit, fitBack, idle: S.idle, tq: tq.length, sq: S.queue.length - tq.length, oldest, frac, blocked, top, head,
        growing: known && now >= 3 && now > before + 1, shrinking: known && before >= 3 && now < .7 * before && now < before - 2,
        wait: waits.length ? pct(waits, .5) : 0, mtq: mean("tq"), midle: mean("idle"), nstart: waits.length, split: S.run.filter(j => j.split).length };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Why do training jobs wait while GPUs sit idle, and what gets them running? A shared cluster has 64 GPUs in 16 racks of 4. One-GPU jobs come and go, and about one job in three is a training job whose 4 workers have to start together in one rack. You decide how the scheduler places jobs, how much quota the training team has, and how long a GPU that fails its health check stays out. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "为什么 GPU 空着，训练作业却还在排队？怎样才能让它跑起来？一个共享集群有 64 张 GPU，分在 16 个机架里，每架 4 张。单卡作业来来去去，大约三个作业里有一个是训练作业，它的 4 个进程要一起启动，而且必须在同一个机架。由你决定调度器怎样放置作业、训练团队有多少配额，以及没通过健康检查的卡要停多久。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch where jobs go on the left and watch the idle GPUs and the training queue.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换一种放置方式，看空闲的卡和训练队列怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE SHARED GPU CLUSTER", "整个任务 · 一个共享 GPU 集群"),
  enter: "arrive",
  speed: 240, speeds: [60, 240, 960],
  settle: 600,   // a new state is marked once it has held for ten simulated minutes
  controls: [
    { id: "place", type: "seg", label: L("Where jobs go", "作业放在哪儿"), short: L("the placement", "放置方式"), value: "spread", options: [["spread", L("Spread out", "分散")], ["pack", L("Pack tight", "挤紧")]],
      hint: p => p.place === "pack" ? L("Each job goes to the fullest rack it still fits in, which keeps other racks empty.", "每个作业放进还装得下它的最满的机架，别的机架就能整架空着。") : L("Each job goes to the rack with the most free GPUs, which evens out the load.", "每个作业放进空闲卡最多的机架，负载就摊平了。") },
    { id: "rule", type: "seg", label: L("A training job's 4 workers", "训练作业的 4 个进程"), short: L("the rack rule", "机架规则"), value: "rack", options: [["rack", L("Must share a rack", "必须同机架")], ["any", L("Prefer one rack", "尽量同机架")]],
      hint: p => p.rule === "any" ? L("If no rack has 4 free, the job takes GPUs in several racks. Its all-reduce then crosses racks, so it runs 30% longer.", "没有机架空出 4 张时，作业跨机架拿卡。all-reduce 要跨机架走，所以要多跑 30% 的时间。") : L("The job waits until one rack has 4 healthy free GPUs.", "要等到某个机架有 4 张健康的空闲卡，作业才能启动。") },
    { id: "quota", type: "range", label: L("Training team's quota", "训练团队的配额"), short: L("the quota", "配额"), value: 64, steps: [4, 8, 12, 16, 24, 32, 48, 64], fmt: v => v + " GPUs",
      hint: p => { const n = Math.floor(p.quota / NEED); return L(`At most ${n} training job${n === 1 ? "" : "s"} at once, while training asks for about ${Math.round(trainDemand(p))} GPUs on average.`, `最多同时跑 ${n} 个训练作业，而训练平均要用约 ${Math.round(trainDemand(p))} 张卡。`); } },
    { id: "fail", type: "range", label: L("Freed GPUs that fail the check", "释放后没通过检查的卡"), short: L("the failure rate", "检查失败率"), value: 0, steps: [0, 1, 2, 5, 10, 15, 20], fmt: v => v + "%",
      hint: () => L("Every freed GPU gets a one-minute check before it's handed out again.", "每张释放出来的卡都要先做 1 分钟检查，才会再分出去。") },
    { id: "retest", type: "range", label: L("Time until a retest", "等多久复测"), short: L("the retest wait", "复测等待"), value: 30, steps: [2, 5, 10, 20, 30, 60, 120], fmt: v => v + " min",
      hint: () => L("A GPU that fails stays out of the pool until its retest passes. A change here applies to the GPUs already waiting.", "没通过的卡要等复测通过，才回到可分配的池子里。改这里，已经在等的卡也按新时间复测。") },
    { id: "rate", type: "range", label: L("Jobs arriving", "到达的作业"), short: L("the arrivals", "到达速率"), value: 36, steps: [10, 20, 25, 30, 33, 36, 40, 45, 50, 60], fmt: v => v + L(" per hour", " 个/小时"),
      hint: p => L(`3 in 10 are training jobs. Together they ask for about ${Math.round(demand(p))} of the 64 GPUs.`, `每 10 个里有 3 个训练作业。合起来平均要用 64 张卡里的约 ${Math.round(demand(p))} 张。`) }],
  questions: [
    { k: L("IDLE ISN'T FREE", "空着不等于能用"), q: L("Why does a 4-GPU job wait while a dozen GPUs sit idle?", "为什么空着十几张卡，要 4 张卡的作业还在等？"),
      set: { place: "spread", rule: "rack", quota: 64, fail: 0, retest: 30, rate: 36 }, speed: 240,
      try: L("Watch the racks in the close-up. Each one-GPU job lands in the emptiest rack, so the idle GPUs end up one or two to a rack, and a rack with all 4 free hardly ever appears. Once the training queue on the right axis starts to climb, switch where jobs go to Pack tight and watch the queue and the racks that fit a training job.",
        "看放大图里的机架。每个单卡作业都落进最空的机架，于是空卡被摊成每架一两张，4 张全空的机架几乎不会出现。等右轴上的训练队列开始往上涨，把作业放置改成挤紧，看队列和放得下训练作业的机架有几个。"),
      ans: p => { const d = demand(p), idle = NG - d;
        return L(`The work asks for about ${Math.round(d)} of the 64 GPUs, so about ${Math.round(idle)} are idle on average. Spread out, every one-GPU job goes to the emptiest rack, which is exactly the rack that was about to come free, so the idle GPUs stay scattered one or two to a rack. A training job needs all 4 in one rack, so it waits with a dozen GPUs idle around it. Packing sends each one-GPU job to the fullest rack it fits, so they crowd together and whole racks stay free. The idle total hardly changes, but now it sits where a training job can use it. When you ask whether a gang job can start, count the free GPUs inside each rack it's allowed to use.`,
          `作业平均要用 64 张卡里的约 ${Math.round(d)} 张，所以平均约有 ${Math.round(idle)} 张空着。分散放置时，每个单卡作业都去最空的机架，而那恰好是快要整架空出来的那个，所以空卡一直散成每架一两张。训练作业要同一个机架的 4 张，于是周围空着十几张卡，它还是只能等。挤紧放置时，每个单卡作业放进装得下它的最满的机架，它们挤在一起，整架整架的卡就空出来了。空卡总数几乎没变，可现在空在训练作业用得上的地方。判断一个成组启动的作业能不能开跑，要数它被允许使用的每个机架里有几张空卡。`); },
      checks: [{ run: 2.5 * 3600, expect: v => v.top === "room" && v.frac.room > .5 && v.mtq >= 1 && v.midle >= 10, says: "spread out, training jobs wait for a rack with room while 10 or more GPUs are idle on average",
        then: { set: { place: "pack" }, run: 3 * 3600, expect: v => v.mtq <= 1.5 && v.tq <= 2 && v.wait <= 5 * 60, says: "packed tight, the training queue is gone and the median wait is under 5 minutes" } }] },
    { k: L("ONE BAD GPU, ONE LOST RACK", "一张坏卡，一整架"), q: L("How much does a slow retest cost the training jobs?", "复测慢一点，训练作业要多等多久？"),
      set: { place: "pack", rule: "rack", quota: 64, fail: 10, retest: 120, rate: 36 }, speed: 240,
      try: L("Here one freed GPU in ten fails its check and waits two hours for a retest. Watch the red GPUs collect in the racks, the red marks under the curve and the green healthy line. Once the training queue is climbing, lower the time until a retest to 5 minutes and watch the queue.",
        "这里每十张释放出来的卡就有一张没通过检查，要等两个小时才复测。看放大图里的红色卡越积越多，曲线下方的红色标记，还有绿色的健康卡线。等训练队列涨起来，把复测等待改成 5 分钟，看队列怎么变。"),
      ans: p => { const freed = freedPerHour(p), f = p.fail / 100, out = r => freed * f * r / 60;
        return L(`About ${Math.round(freed)} GPUs are freed every hour and ${p.fail}% of them fail the check, so with a ${p.retest}-minute wait about ${Math.round(out(p.retest))} GPUs are out at any moment, as many as fail during one wait. That's only a fraction of the cluster, but each one sits in a different rack, and a rack of 4 with one failed GPU can never take a training job. So the jobs wait while the cluster still has idle GPUs. With a 5-minute retest only about ${out(5).toFixed(1)} are out, the racks are whole again and the queue drains. A failed check takes a GPU out of every group it belongs to, so retest quickly, or the cluster loses far more than the failed GPUs.`,
          `每小时约有 ${Math.round(freed)} 张卡被释放，其中 ${p.fail}% 没通过检查。复测要等 ${p.retest} 分钟，所以任何时刻都有约 ${Math.round(out(p.retest))} 张卡出不来，也就是一次等待期间坏掉的那么多。这只占集群的一小部分，可它们各在不同的机架里，一个 4 卡机架只要有一张坏卡，就永远放不下训练作业。所以集群里还有空卡，作业却在等。复测只等 5 分钟时，同时出不来的只有约 ${out(5).toFixed(1)} 张，机架又完整了，队列也就消化掉了。一次没通过的检查，会让这张卡所在的每个组合都凑不齐，所以要尽快复测，否则集群损失的远不止那几张坏卡。`); },
      checks: [{ run: 4 * 3600, expect: v => v.out >= 6 && v.top === "health" && v.frac.health > .5 && v.mtq >= 2, says: "with a two-hour retest 6 or more GPUs are out and training jobs wait on them",
        then: { set: { retest: 5 }, run: 3 * 3600, expect: v => v.out <= 4 && v.mtq <= 2 && v.frac.health < .3 && v.wait < 15 * 60, says: "with a 5-minute retest few GPUs are out and the training queue drains" } }] },
    { k: L("QUOTA FIRST, THEN RACKS", "先配额，再机架"), q: L("The team got more quota. Why do its jobs still wait?", "团队的配额加了，作业为什么还在等？"),
      set: { place: "spread", rule: "rack", quota: 8, fail: 0, retest: 30, rate: 36 }, speed: 240,
      try: L("With a quota of 8 GPUs only two training jobs run at once, so the queue grows at admission. Raise the quota to 48 and see what holds the jobs up next. Then let a job's workers spread over racks when no rack has room, and watch the training queue and how many jobs run split.",
        "配额只有 8 张卡，同时只能跑两个训练作业，所以队列卡在准入这一步。把配额提到 48，看接下来又是什么挡住了作业。然后允许作业在没有机架放得下时跨机架放置，看训练队列，再看有多少作业是拆开跑的。"),
      ans: p => { const t = trainDemand(p);
        return L(`The training jobs ask for about ${Math.round(t)} GPUs on average, so a quota of 8 holds them at admission however many GPUs are idle. Once the quota is well above ${Math.round(t)}, the scheduler looks at the racks, and spread out, the idle GPUs are scattered so that no rack has 4. That's the next wall, and more quota can't move it. Letting the workers spread over racks gets the jobs running, but each split job's all-reduce crosses racks, so it runs 30% longer and holds its 4 GPUs that much longer. Check the quota first, then count the healthy free GPUs inside each placement the job allows, because the job waits for whichever runs out first.`,
          `训练作业平均要用约 ${Math.round(t)} 张卡，所以配额只有 8 时，不管空着多少卡，作业都卡在准入。等配额远高于 ${Math.round(t)} 张，调度器才去看机架，而分散放置时空卡被拆散了，没有一个机架凑得出 4 张。这是下一堵墙，再加配额也推不动。允许进程跨机架放置，作业能跑起来，可每个被拆开的作业 all-reduce 要跨机架，要多跑 30% 的时间，4 张卡也就多占这么久。先查配额，再数作业允许的每个位置里有几张健康的空卡，哪一个先不够，作业就在等哪一个。`); },
      checks: [{ run: 2 * 3600, expect: v => v.top === "quota" && v.frac.quota > .6 && v.mtq >= 2 && v.midle >= 8, says: "with a quota of 8 training jobs wait at admission while 8 or more GPUs are idle on average",
        then: { set: { quota: 48 }, run: 2.5 * 3600, expect: v => v.top === "room" && v.frac.room > .4 && v.mtq >= 2, says: "with a quota of 48 they wait for a rack with room instead",
          then: { set: { rule: "any" }, run: 4 * 3600, expect: v => v.frac.room === 0 && v.S.nsplit >= 5 && v.mtq < Math.max(2, v.S.tqSet / 2), says: "allowed to split over racks, no job waits for a rack, some run split and the queue falls below half" } } }] }],

  probe: (v, p) => ({ tq: v.tq, mtq: +v.mtq.toFixed(1), idle: v.idle, midle: Math.round(v.midle), fit: v.fit, out: v.out, busy: v.busy, top: v.top, room: +v.frac.room.toFixed(2), quota: +v.frac.quota.toFixed(2), health: +v.frac.health.toFixed(2), wait: Math.round(v.wait / 60) }),
  flow(v, p) {
    const S = v.S, col = j => [j.id, j.k ? 0 : 2];
    return {
      arrive: { text: L(`${p.rate} jobs/h\n30% training`, `每小时 ${p.rate} 个\n30% 是训练`) },
      admit: { gauge: S.tUsed / p.quota, gaugeLabel: `${S.tUsed}/${p.quota} GPUs` },
      queue: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      place: { text: L(`${v.idle} idle\n${v.fit} rack${v.fit === 1 ? "" : "s"} fit 4`, `空闲 ${v.idle} 张\n${v.fit} 架放得下`) },
      run: { dots: S.run.slice(0, 40).map(col), count: S.run.length },
      health: { dots: S.ended.slice(-6).map(col), text: "\n\n" + L(`${v.out} in retest`, `${v.out} 张待复测`) }
    };
  },
  verdict(v, p) {
    if (v.tq <= 1 && v.oldest < 10 * 60 || v.blocked < .2 && !v.growing)
      return { head: L("Training jobs start promptly", "训练作业很快就能启动"), cls: "good",
        text: v.nstart ? L(`Over the last hour a training job waited ${fmtT(v.wait)} at the median.`, `过去一小时里，训练作业等待时间的中位数是 ${fmtT(v.wait)}。`) : L("No training job has had to wait for long.", "还没有训练作业需要久等。") };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), text: L("Training jobs start faster than they arrive, so the queue is going down.", "训练作业启动得比到达得快，队列在缩短。"), cls: "warn", hot: "queue" };
    if (v.top === "quota") return { head: L("Waiting for quota", "在等配额"), cls: "bad", hot: "admit",
      text: L(`The team's running jobs already hold ${v.S.tUsed} of its ${p.quota} GPUs, so the next training job isn't admitted, however many GPUs are idle.`, `团队在跑的作业已经占了 ${p.quota} 张配额里的 ${v.S.tUsed} 张，所以不管空着多少卡，下一个训练作业都进不来。`) };
    if (v.top === "room") return { head: L("Idle GPUs, but no rack fits", "卡空着，但没有机架放得下"), cls: "bad", hot: "place",
      text: L(`${v.idle} GPUs are idle but scattered, so ${v.fit === 1 ? "only 1 rack has" : v.fit + " racks have"} all 4 free, and the job's 4 workers have to share a rack.`, `有 ${v.idle} 张卡空着，但很分散，4 张全空的机架只有 ${v.fit} 个，而作业的 4 个进程必须在同一个机架。`) };
    if (v.top === "health") return { head: L("Failed GPUs break up the racks", "坏卡拆散了机架"), cls: "bad", hot: "health",
      text: L(`${v.out} GPUs are waiting for a retest, and with them back ${v.fitBack} more rack${v.fitBack === 1 ? "" : "s"} would fit a training job.`, `有 ${v.out} 张卡在等复测，它们要是回来了，又能多出 ${v.fitBack} 个放得下训练作业的机架。`) };
    if (v.top === "full") return { head: L("The cluster is full", "集群满了"), cls: "bad", hot: "run",
      text: v.split ? L(`Only ${v.idle} GPUs are idle, and ${v.split} split job${v.split === 1 ? " runs" : "s run"} 30% longer, so the jobs wait for others to finish.`, `只有 ${v.idle} 张卡空着，还有 ${v.split} 个拆开跑的作业要多跑 30%，所以作业只能等别的作业结束。`)
        : L(`Only ${v.idle} GPUs are idle, so the jobs wait for others to finish. Only more GPUs or less work helps here.`, `只有 ${v.idle} 张卡空着，作业只能等别的作业结束。这时只有加卡或者少放作业进来才有用。`) };
    return { head: L("Training jobs are waiting", "训练作业在排队"), text: L("The oldest training job has been waiting a while.", "最早的训练作业已经等了一阵。"), cls: "warn", hot: "queue" };
  },
  metrics(v, p) {
    return [
      [L("Idle healthy GPUs", "空闲的健康卡"), v.idle, L(`of 64 · ${v.out} out for retest`, `共 64 张 · ${v.out} 张待复测`)],
      [L("Racks with all 4 free", "4 张全空的机架"), v.fit, v.fitBack ? L(`${v.fitBack} more once failed GPUs return`, `坏卡回来能再多 ${v.fitBack} 个`) : p.rule === "any" ? L("a training job may also split", "训练作业也可拆开放") : L("a training job needs one", "训练作业要占一个")],
      [L("Training jobs waiting", "排队的训练作业"), v.tq, (v.growing ? L("growing", "在增长") : v.shrinking ? L("shrinking", "在缩短") : L("steady", "平稳")) + (v.head ? L(` · oldest ${fmtT(v.oldest)}`, ` · 最久 ${fmtT(v.oldest)}`) : "")],
      [L("GPUs in use", "在用的卡"), v.busy, L(`the work asks for ${Math.round(demand(p))}`, `作业平均要用 ${Math.round(demand(p))} 张`) + (v.split ? L(` · ${v.split} split`, ` · ${v.split} 个拆开跑`) : "")]];
  },
  formula(p, v) {
    const d = demand(p), t = trainDemand(p), freed = freedPerHour(p), out = freed * p.fail / 100 * p.retest / 60, idle = Math.max(0, NG - d - out);
    return L(`GPUs asked for ≈ ${p.rate}/h × (7/10 × 1 GPU × ${Math.round(SMALL * MEANF / 60)} min + 3/10 × 4 GPUs × ${Math.round(TRAIN * MEANF / 60)} min) ÷ 60 = ${Math.round(d)}, ${Math.round(t)} of them training
out for retest ≈ ${Math.round(freed)} freed/h × ${p.fail}% × ${p.retest} min ÷ 60 = ${out.toFixed(1)}
idle ≈ 64 − ${Math.round(d)} − ${out.toFixed(0)} = ${Math.round(idle)}, about ${(idle / RACKS).toFixed(1)} a rack if spread evenly
a training job starts only when quota allows 4 more and one rack has all 4 free and healthy`,
      `要用的卡 ≈ 每小时 ${p.rate} 个 × (7/10 × 1 张 × ${Math.round(SMALL * MEANF / 60)} 分钟 + 3/10 × 4 张 × ${Math.round(TRAIN * MEANF / 60)} 分钟) ÷ 60 = ${Math.round(d)}，其中训练 ${Math.round(t)}
待复测 ≈ 每小时释放 ${Math.round(freed)} 张 × ${p.fail}% × ${p.retest} 分钟 ÷ 60 = ${out.toFixed(1)}
空闲 ≈ 64 − ${Math.round(d)} − ${out.toFixed(0)} = ${Math.round(idle)}，平均摊开每架约 ${(idle / RACKS).toFixed(1)} 张
只有配额还容得下 4 张、并且某个机架 4 张卡都空着且健康，训练作业才能启动`);
  },
  chart: {
    title: L("GPUS IN USE AND TRAINING JOBS WAITING", "在用的卡与排队的训练作业"), every: 30, span: 3600, min: 64,
    series: [
      { key: "busy", label: L("GPUs in use", "在用的卡"), color: "blue" },
      { key: "healthy", label: L("healthy GPUs", "健康的卡"), color: "green" },
      { key: "demand", label: L("GPUs the work asks for", "作业要用的卡"), color: "ink-3", dash: true },
      { key: "tq", label: L("training jobs waiting", "排队的训练作业"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ busy: v.busy, healthy: NG - v.out, demand: demand(p), tq: v.tq }),
    ticks: v => v.S.failT.map(t => [t, "red"]), tickLabel: L("a GPU failed its check", "一张卡没通过检查")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO PLACEMENT · ALL 64 GPUS, RACK BY RACK", "放大调度放置 · 全部 64 张卡，按机架排开"),
    note: (p, v) => v.head ? L(`the oldest training job has waited ${fmtT(v.oldest)}`, `最早的训练作业已经等了 ${fmtT(v.oldest)}`) : L("no training job waiting", "没有训练作业在等"),
    legend: [["blue", L("training job", "训练作业")], ["green", L("one-GPU job", "单卡作业")], ["fill", L("idle and healthy", "空闲且健康")], ["amber", L("being checked", "检查中")], ["red", L("failed, waiting for a retest", "没通过，等复测")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, cols = 8, gap = small ? 5 : 10, rw = (w - gap * (cols - 1)) / cols, lab = small ? 12 : 14, foot = 36;
      const rowH = (h - foot) / 2, cell = Math.min((rw - 6) / 2, (rowH - lab - 8) / 2), fs = small ? 9.5 : 11;
      for (let r = 0; r < RACKS; r++) {
        const x0 = (r % cols) * (rw + gap), y0 = Math.floor(r / cols) * rowH + lab, gx = x0 + (rw - 2 * cell) / 2;
        const fits = S.fr[r] >= NEED, back = !fits && S.fr[r] + S.out[r] >= NEED;
        g.fillStyle = C.paper; g.strokeStyle = fits ? C.green : back ? C.red : C.line2; g.lineWidth = fits || back ? 2 : 1;
        K.round(g, x0, y0, rw, 2 * cell + 6, 5); g.fill(); g.stroke();
        g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink2; g.fillText(RN[r], x0 + 2, y0 - 3);
        g.textAlign = "right"; g.fillStyle = fits ? C.green : C.ink3; g.fillText(small ? String(S.fr[r]) : L(`${S.fr[r]} free`, `空 ${S.fr[r]}`), x0 + rw - 2, y0 - 3);
        for (let k = 0; k < PER; k++) {
          const i = r * PER + k, x = gx + (k % 2) * cell, y = y0 + 3 + Math.floor(k / 2) * cell, s = S.st[i];
          g.fillStyle = s === BUSY ? (S.kind[i] ? C.blue : C.green) : s === CHK ? C.amber : s === OUT ? C.red : C.fill;
          K.round(g, x + 1.5, y + 1.5, cell - 3, cell - 3, 3); g.fill();
          if (s === OUT && cell > 10) { g.strokeStyle = C.paper; g.lineWidth = 1.5; const a = cell * .32; g.beginPath(); g.moveTo(x + a, y + a); g.lineTo(x + cell - a, y + cell - a); g.moveTo(x + cell - a, y + a); g.lineTo(x + a, y + cell - a); g.stroke(); }
        }
      }
      const y1 = h - foot + 14;
      g.fillStyle = C.ink; g.font = `600 ${small ? 11 : 13}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      g.fillText(K.clip(g, L(`${v.idle} idle in all · ${v.fit} rack${v.fit === 1 ? "" : "s"} with all 4 free · a training job needs 4${p.rule === "rack" ? " in one rack" : ""}`, `一共空 ${v.idle} 张 · 4 张全空的机架 ${v.fit} 个 · 训练作业要${p.rule === "rack" ? "同一机架的 " : ""}4 张`), w - 4), 2, y1);
      const why = { quota: L("held at admission by quota", "卡在配额准入"), room: L("no rack has all 4 free", "没有 4 张全空的机架"), health: L("racks outlined in red would fit once their failed GPUs pass a retest", "红框的机架等坏卡复测通过就放得下"), full: L("the cluster is full", "集群满了") }[S.reason];
      g.fillStyle = C.ink3; g.font = `500 ${small ? 10 : 12}px Inter,system-ui,sans-serif`;
      g.fillText(K.clip(g, v.head ? L(`${v.tq} training job${v.tq === 1 ? "" : "s"} waiting · `, `${v.tq} 个训练作业在等 · `) + (why || L("starting now", "正在启动")) : L("no training job waiting · racks outlined in green fit one", "没有训练作业在等 · 绿框的机架放得下一个"), w - 4), 2, y1 + 16);
    }
  },
  how: [
    [L("Jobs arrive", "作业到达"), L("Jobs come in at random times. Seven in ten take one GPU for about an hour, like a notebook or an evaluation, and three in ten are training jobs that need 4 GPUs for about 20 minutes.", "作业在随机的时刻到来。十个里有七个只用一张卡，跑一个小时左右，比如 notebook 或者评测；另外三个是训练作业，要 4 张卡，跑 20 分钟左右。")],
    [L("Admission checks quota", "准入先查配额"), L("A training job is admitted only if the team's running jobs leave room in its quota for 4 more GPUs. Until then it waits in the queue, whatever the cluster looks like.", "只有团队在跑的作业还给配额留着 4 张卡的空间，训练作业才会被放行。在那之前它只能排队，集群什么样都没用。")],
    [L("The scheduler walks the queue", "调度器按顺序看队列"), L("Each time something changes, the scheduler goes through the queue oldest first and starts every job that fits right now. A training job that doesn't fit stays put, and one-GPU jobs behind it may take the GPUs it was waiting for.", "每当有变化，调度器就从最早的作业开始看一遍队列，凡是现在放得下的都启动。放不下的训练作业留在原地，排在它后面的单卡作业可能就把它在等的卡拿走了。")],
    [L("Placement picks a rack", "放置时挑机架"), L("A training job needs all 4 GPUs of one rack, healthy and free at the same moment, and gets nothing until then. Spread out, each job goes to the emptiest rack, and packed tight, to the fullest rack it fits in.", "训练作业要同一个机架的 4 张卡在同一时刻都空着、都健康，拿不齐就一张也不给。分散放置时，作业去最空的机架；挤紧放置时，去还装得下它的最满的机架。")],
    [L("Freed GPUs get checked", "释放的卡先检查"), L("When a job ends, each of its GPUs gets a one-minute health check. A GPU that fails stays out until its retest, which takes as long as you set, and the retest always passes here.", "作业结束后，它用过的每张卡都要做 1 分钟健康检查。没通过的卡要等复测，等多久由你设定，这里的复测总能通过。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many GPUs are running jobs and the green line is how many are healthy, so the space between them is the idle GPUs. The dashed line is how many GPUs the work asks for on average, and the red marks under the curve are GPUs failing their check. The orange line, on the right axis, is the training jobs waiting. When it climbs while there's room between blue and green, those idle GPUs are in the wrong places. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.",
      "蓝线是正在跑作业的卡数，绿线是健康的卡数，两者之间的空当就是空闲的卡。虚线是作业平均要用的卡数，曲线下方的红色标记是没通过检查的卡。橙线在右轴，是排队的训练作业。如果蓝线和绿线之间还有空当，橙线却在往上爬，说明那些空卡不在训练作业用得上的地方。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, with time shortened so that a few minutes of watching covers hours of a cluster. The cluster has 16 racks of 4 GPUs, the same rack size as in the episode, and a rack stands for whatever a job has to stay inside, such as one NVLink node or the GPUs behind one switch. Jobs arrive at random. Seven in ten take one GPU for a log-normal time with a median of an hour, and the rest are training jobs of 4 GPUs with a median of 20 minutes. The scheduler walks the queue oldest first and starts any job that fits, like Kueue's BestEffortFIFO queueing. It never moves a running job, and unlike a backfill scheduler it never holds GPUs back for a job that's waiting. Spread and pack correspond to Kubernetes' LeastAllocated and MostAllocated scoring. A training job split over racks is assumed to run 30% longer because its all-reduce crosses slower links, and the real penalty depends on the model and the network. Every freed GPU gets a one-minute check, the share that fails is yours to set, and a retest always passes. Real fleets fail far fewer checks, but they usually drain a whole node rather than one GPU, and a drained node can wait hours for someone to look at it. Quota counts only the training team's GPUs.",
    "这是一个近似模型，在浏览器里实时运行。时间做了压缩，看几分钟就相当于集群里过了几个小时。集群有 16 个机架，每架 4 张卡，和讲解里的机架一样大。这里的机架代表作业必须待在里面的范围，比如一台 NVLink 互连的机器，或者同一个交换机下的卡。作业随机到达。十个里有七个只用一张卡，运行时间服从对数正态分布，中位数一小时；其余是 4 卡的训练作业，中位数 20 分钟。调度器从最早的作业开始看队列，凡是放得下的都启动，类似 Kueue 的 BestEffortFIFO 排队方式。它从不迁移在跑的作业，也不像 backfill 调度器那样为排队的作业预留卡。分散和挤紧分别对应 Kubernetes 的 LeastAllocated 和 MostAllocated 打分。跨机架拆开的训练作业假设要多跑 30%，因为它的 all-reduce 要走更慢的跨机架链路，实际代价取决于模型和网络。每张释放的卡做 1 分钟检查，失败的比例由你设定，复测总能通过。真实集群检查失败的比例低得多，但通常整台机器一起摘下，而不是单张卡，摘下的机器可能要等几个小时才有人来看。配额只算训练团队的卡。")
};

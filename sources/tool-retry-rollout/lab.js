/* Tool retries: RL rollouts that book seats through a tool whose replies get lost, and a learner that trains on them,
   live. Built by scripts/lab.py into episodes/tool-retry-rollout/interactive.html; checked headless by
   scripts/lab_check.py. The policy, the booking tool and every time below are assumptions, kept generic: a worker
   samples a few hundred tokens per action and the tool is a simulator with real side effects. */
const ACTS = 3, GEN = 0.8, B = 64, U = 8, SPIN = 20, MAXR = 3, PWIN = 0.6, LANES = 24, MAXW = 128;   // GEN: seconds to sample one action; U: seconds per learner update of B rollouts; SPIN: a new worker loads the policy
const MED = 0.5, SIG = 0.8;   // tool latency: log-normal, median 0.5 s
const CAP = 2 * B;   // rollouts in flight plus those waiting in the buffer: past two batches a worker pauses until the learner takes one
const RETRY = { key: L("Same key, same request", "同一编号，原样重发"), fresh: L("New request, no key", "新请求，不带编号"), none: L("Don't retry, score it 0", "不重试，记 0 分"), resample: L("Same key, action sampled again", "同一编号，动作重新采样") };
const pcN = x => Math.round(x * 100) + "%";

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const lat = () => MED * Math.exp(SIG * gauss());
  const S = { t: 0, goal: 0, p: p0, version: 0, rid: 0, W: [], buffer: [], inflight: 0, updEnd: 0, upd: null, trained: [], done: [], calls: [], lastBatch: null,
    dupes: 0, timeouts: 0, recovered: 0, refused: 0 };
  for (let i = 0; i < MAXW; i++) S.W.push({ idx: i, r: null, next: Infinity, phase: "idle", segs: [], from: 0 });
  const seg = (w, kind, t0, t1) => { if (w.idx < LANES) { w.segs.push({ kind, t0, t1 }); if (w.segs.length > 60) w.segs.shift(); } };
  const mark = (w, kind) => { if (w.idx < LANES) { w.segs.push({ kind, t0: S.t, t1: S.t, mark: true }); if (w.segs.length > 60) w.segs.shift(); } };

  function startRollout(w) {
    if (w.idx >= S.p.workers) { w.r = null; w.phase = "idle"; w.next = Infinity; return; }   // scaled down: this worker stops
    if (S.t < w.from) { w.phase = "spin"; w.next = w.from; return; }
    if (S.inflight + S.buffer.length >= CAP) { if (w.phase !== "pause") { w.phase = "pause"; w.pt = S.t; } w.r = null; w.next = Infinity; return; }   // the buffer is full: wait for room
    if (w.phase === "pause") seg(w, "pause", w.pt, S.t);
    S.inflight++;
    w.r = { id: S.rid++, ver: S.version, win: R() < PWIN, status: "ok", retries: 0, t0: S.t, w: w.idx }; w.k = 0; gen(w);
  }
  function gen(w) { const d = GEN * (0.75 + 0.5 * R()); w.phase = "gen"; seg(w, "gen", S.t, S.t + d); w.next = S.t + d; }
  /* one attempt at the tool: the booking happens halfway through the latency, the reply comes at the end, unless it's lost */
  function attempt(w, first) {
    const p = S.p, l = lat(); w.phase = "wait"; w.sent = S.t; w.deadline = S.t + p.timeout; w.lost = R() < p.lost / 100;
    S.calls.push([S.t, first ? 0 : 1]);
    if (first) { w.exec = S.t + 0.5 * l; w.reply = S.t + l; w.refuse = false; }
    else if (p.retry === "fresh") { S.dupes++; w.r.status = "dup"; w.exec = S.t + 0.5 * l; w.reply = S.t + l; mark(w, "dup"); }   // a new booking for the same seat
    else if (p.retry === "resample" && R() < 0.5) { w.refuse = true; w.reply = S.t + l; }   // same key, different seat: the tool refuses
    else w.reply = Math.max(S.t + 0.5 * l, w.exec) + 0.5 * l;   // the tool finds the key and returns the saved receipt, once the booking is done
    w.next = w.lost ? w.deadline : Math.min(w.reply, w.deadline);
    seg(w, first ? "wait" : "retry", S.t, w.next);
  }
  function finish(w, status) {
    const r = w.r; if (status) r.status = status;
    r.ok = r.status === "ok"; r.rec = r.ok ? r.win : false; r.t1 = S.t;   // anything but a clean receipt is scored as a failed booking
    S.done.push([S.t, r.ok ? 0 : 1]); S.inflight--;
    if (S.p.verify && !r.ok) r.dropped = "unver"; else S.buffer.push(r);
    mark(w, r.ok ? (r.retries ? "rec" : "end") : "bad");
    startRollout(w);
  }
  function step(w) {
    if (w.phase === "spin") { startRollout(w); return; }
    if (w.phase === "gen") { if (w.k < ACTS) { w.k++; attempt(w, true); } else finish(w); return; }
    if (w.phase === "wait") {
      const p = S.p;
      if (!w.lost && w.reply <= w.deadline) {   // the reply made it in time
        if (w.refuse) { S.refused++; finish(w, "conflict"); return; }
        if (w.r.retries && w.r.status === "ok") S.recovered++;
        gen(w);   // the next action, or after the last one the final answer
        return;
      }
      S.timeouts++; mark(w, "timeout");
      if (p.retry === "none") { finish(w, "timeout"); return; }
      if (w.r.retries >= MAXR) { finish(w, "unver"); return; }
      w.r.retries++; attempt(w, false);
    }
  }
  function wake() { for (const w of S.W) if (w.phase === "pause") startRollout(w); }
  /* the learner: drop what's too old, then train on the oldest batch of B */
  function learner() {
    if (S.updEnd && S.t >= S.updEnd) { S.version++; S.trained.push([S.t - U, S.t, S.upd.right, S.upd.wrong]); S.lastBatch = S.upd; S.updEnd = 0; S.upd = null; }
    if (S.updEnd || S.buffer.length < B) return;
    const keep = [];
    for (const r of S.buffer) { if (S.version - r.ver > S.p.lag) { r.dropped = "old"; S.done.push([S.t, 2]); } else keep.push(r); }
    S.buffer = keep;
    if (S.buffer.length < B) { wake(); return; }
    const batch = S.buffer.splice(0, B); wake(); let right = 0, wrong = 0, lagSum = 0, maxLag = 0;
    for (const r of batch) { if (r.rec === r.win) right++; else wrong++; const g = S.version - r.ver; lagSum += g; maxLag = Math.max(maxLag, g); }
    S.upd = { right, wrong, lag: lagSum / B, maxLag, ids: batch.map(r => r.id) }; S.updEnd = S.t + U;
  }
  for (const w of S.W) startRollout(w);
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal; let n = 0;
      while (n++ < 20000) {
        let tn = S.updEnd || Infinity, W = null;
        for (const w of S.W) if (w.next < tn) { tn = w.next; W = w; }
        if (tn > target) { S.t = target; break; }
        S.t = tn;
        if (W) step(W);
        learner();
      }
      const cut = S.t - 60;
      while (S.trained.length && S.trained[0][1] < cut) S.trained.shift();
      while (S.done.length && S.done[0][0] < cut) S.done.shift();
      while (S.calls.length && S.calls[0][0] < S.t - 20) S.calls.shift();
    },
    set(p, id) {
      const was = S.p.workers; S.p = p;
      if (id === "workers" && p.workers > was) for (const w of S.W) if (w.idx >= was && w.idx < p.workers && !w.r) { w.from = S.t + SPIN; w.segs = []; startRollout(w); }   // new workers load the policy first
      if (id === "lag") learner();
    },
    view() {
      const span = Math.min(40, Math.max(1e-6, S.t)), cut = S.t - 40;
      let right = 0, wrongMin = 0;   // an update trains on its batch evenly over its U seconds, so the rate doesn't jump by whole batches
      const part = (a, b, r) => r * Math.max(0, Math.min(b, S.t) - Math.max(a, cut)) / U;
      for (const [a, b, r, w] of S.trained) { right += part(a, b, r); if (b > S.t - 60) wrongMin += w; }
      if (S.upd) right += part(S.updEnd - U, S.updEnd, S.upd.right);
      let fin = 0, bad = 0, old = 0; for (const [, k] of S.done) { if (k === 2) old++; else { fin++; if (k === 1) bad++; } }
      let first = 0, retries = 0; for (const [, k] of S.calls) k ? retries++ : first++;
      const active = S.W.filter(w => w.idx < S.p.workers);
      return { S, rate: right / span, demand: B / U, wrongMin, fin, bad, old, unver: S.p.verify ? bad : 0, waste: fin ? (old + (S.p.verify ? bad : 0)) / fin : 0,
        oldShare: fin ? old / fin : 0, badShare: fin ? bad / fin : 0, callRate: (first + retries) / Math.min(20, Math.max(1e-6, S.t)), retryShare: first + retries ? retries / (first + retries) : 0,
        spinning: active.filter(w => w.phase === "spin").length, paused: active.filter(w => w.phase === "pause").length, gen: active.filter(w => w.phase === "gen"), wait: active.filter(w => w.phase === "wait") };
    }
  };
}

const est = p => {   // the back-of-envelope for one action and one rollout
  const z = Math.log(p.timeout / MED) / SIG, slow = 0.5 * (1 - erf(z / Math.SQRT2)), pt = p.lost / 100 + (1 - p.lost / 100) * slow, roll = 1 - (1 - pt) ** ACTS;
  const dur = ACTS * (GEN + MED * Math.exp(SIG * SIG / 2)) + GEN;
  return { slow, pt, roll, dur, supply: p.workers / dur };
};
function erf(x) { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); }

const LAB = {
  makeSim,
  lede: L("Can you still train on a rollout when a tool call times out? Workers run an agent that books seats through a real tool, whose replies sometimes get lost, and a learner trains on what they bring back. You decide how a worker retries, whether training takes only verified outcomes, how long it waits and how old a rollout may be. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom.",
    "工具调用超时了，这条 rollout 还能拿来训练吗？worker 让 agent 通过真实的工具订座，工具的回复有时会丢，训练端拿 worker 交回的结果训练。你来决定 worker 怎么重试、训练是否只收核实过的结果、等多久算超时、rollout 最多可以落后几个版本。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how workers retry on the left and watch the wrong rewards on the right axis.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改 worker 的重试方式，看右轴上的错误奖励。"),
  flowTitle: L("THE WHOLE JOB · ONE RL LOOP WITH A BOOKING TOOL", "整个任务 · 一个带订座工具的 RL 循环"),
  enter: "prompts",
  speed: 4,
  settle: 8,
  controls: [
    { id: "retry", type: "select", label: L("When a call times out", "调用超时后"), short: L("the retry", "重试方式"), value: "key", options: Object.keys(RETRY).map(k => [k, RETRY[k]]),
      hint: p => p.retry === "key" ? L("The tool finds key K and returns the saved receipt instead of booking again.", "工具认出编号 K，交回存着的回执，不会再订一次。")
        : p.retry === "fresh" ? L("The tool can't tell it from a new booking, so a lost reply means a second seat.", "工具分不出这是重试，回复丢了就会再订一个座位。")
        : p.retry === "none" ? L("The worker gives up on the action and scores the rollout as a failed booking.", "worker 放弃这个动作，把这条 rollout 记成订座失败。")
        : L("Half the time the new sample asks for another seat under K, and the tool refuses it.", "重新采样有一半的概率换了座位，还用编号 K，工具会拒绝。") },
    { id: "verify", type: "check", label: L("Train only on verified outcomes", "只用核实过的结果训练"), short: L("training only on verified outcomes", "只用核实过的结果"), value: true,
      hint: p => p.verify ? L("A rollout without a clean receipt for every action is dropped.", "只要有一个动作没有干净的回执，这条 rollout 就丢掉。") : L("Every rollout trains, with whatever reward its receipts gave.", "每条 rollout 都拿去训练，奖励按回执算出来是多少就是多少。") },
    { id: "lost", type: "range", label: L("Replies lost", "丢失的回复"), short: L("the lost replies", "回复丢失率"), value: 5, steps: [0, 1, 2, 5, 10, 15, 20], fmt: v => v + "%",
      hint: () => L("The tool has already booked when a reply is lost.", "回复丢了的时候，工具其实已经订好了。") },
    { id: "timeout", type: "range", label: L("Worker timeout", "worker 超时时间"), short: L("the timeout", "超时时间"), value: 2, steps: [0.5, 1, 1.5, 2, 3, 5, 8], fmt: v => v + " s",
      hint: p => L(`The tool replies in ${MED} s at the median, and ${pcN(est(p).slow)} of its replies come later than this.`, `工具回复的中位数是 ${MED} 秒，有 ${pcN(est(p).slow)} 的回复比这还晚。`) },
    { id: "lag", type: "range", label: L("Lag limit", "允许的版本差"), short: L("the lag limit", "版本差上限"), value: 2, steps: [0, 1, 2, 3, 4, 6],
      fmt: v => L(v === 1 ? "1 update" : v + " updates", v + " 个版本"), hint: () => L("The learner drops a rollout sampled more updates ago than this.", "rollout 的采样版本落后超过这个数，训练端就丢掉它。") },
    { id: "workers", type: "range", label: L("Rollout workers", "rollout worker 数"), short: L("the workers", "worker 数"), value: 64, steps: [16, 32, 48, 64, 96, 128],
      hint: p => L(`About ${fmtN(est(p).supply)} rollouts a second, and the learner takes ${fmtN(B / U)}. New workers spend ${SPIN} s loading the policy.`, `每秒约 ${fmtN(est(p).supply)} 条 rollout，训练端每秒要 ${fmtN(B / U)} 条。新 worker 要先花 ${SPIN} 秒加载策略。`) }],
  questions: [
    { k: L("THE SAME KEY", "同一个编号"), q: L("When a tool call times out, should the worker retry it?", "工具调用超时，worker 该不该重试？"),
      set: { retry: "none", verify: false, lost: 5, timeout: 2, lag: 2, workers: 64 }, speed: 16,
      try: L("Workers score every timeout as a failed booking, and all of it goes to training. Watch the wrong rewards on the right axis. Then retry with a new request, and after that with the same key and the same request.",
        "worker 把每次超时都记成订座失败，而且全部拿去训练。看右轴上的错误奖励。然后改成发一个新请求重试，最后改成用同一编号原样重发。"),
      ans: (p, v) => { const e = est(p);
        return L(`A call times out when its reply is lost, ${p.lost}% of the time, or comes after ${p.timeout} s, another ${pcN(e.slow)}, so about ${pcN(e.roll)} of rollouts hit at least one timeout. In every one of those the tool had already booked the seat. Scoring the timeout as a failure gives a 0 to an action that worked, and a new request books a second seat, which the checker also scores as a failure. So the wrong rewards keep coming either way, about ${Math.round(PWIN * 100)}% of the rollouts that hit a timeout. A retry with the same key and the same request gets the tool's saved receipt back without booking again, so the reward is the one the action earned. Key every tool action, and retry by resending exactly what was sent.`,
          `回复丢了（${p.lost}% 的概率），或者晚于 ${p.timeout} 秒才到（另有 ${pcN(e.slow)}），调用就会超时，所以约 ${pcN(e.roll)} 的 rollout 至少碰上一次。每一次工具其实都已经订好了座。把超时记成失败，就给一个做成了的动作打了 0 分；发新请求会再订一个座位，检查器同样判它失败。两种做法都会不断产生错误奖励，碰上超时的 rollout 里约有 ${Math.round(PWIN * 100)}% 被判错。用同一编号原样重发，工具交回存着的回执、不会再订，奖励就是这个动作应得的。给每个工具动作一个编号，重试时一字不差地重发。`); },
      checks: [{ run: 150, expect: v => v.wrongMin > 30 && v.rate < 0.9 * v.demand, says: "scoring timeouts as failures trains on wrong rewards",
        then: { set: { retry: "fresh" }, run: 150, expect: v => v.wrongMin > 30 && v.S.dupes > 50, says: "a new request books twice and the rewards stay wrong",
          then: { set: { retry: "key" }, run: 150, expect: v => v.wrongMin <= 1 && v.rate > 0.95 * v.demand && v.S.recovered > 30, says: "the same key recovers the receipt and the wrong rewards stop" } } }] },
    { k: L("VERIFIED ONLY", "只用核实过的"), q: L("Can you train on a rollout whose retry changed the action?", "重试时动作变了，这条 rollout 还能训练吗？"),
      set: { retry: "resample", verify: false, lost: 5, timeout: 2, lag: 2, workers: 64 }, speed: 16,
      try: L("On a timeout the workers sample the action again under the same key, and the tool refuses the ones that changed the seat. Watch the wrong rewards. Then turn on training only on verified outcomes, and after that switch the retry to resending the same request.",
        "超时后 worker 用同一编号重新采样动作，换了座位的请求被工具拒绝。看错误奖励。然后打开只用核实过的结果训练，最后把重试改成原样重发。"),
      ans: (p, v) => L(`Sampling again under the same key sends a different request half the time, and the tool refuses it, because K no longer names one action. Nobody knows then whether the first booking counts, so the worker scores the rollout as a failure, and about ${Math.round(PWIN * 100)}% of those are wrong. Training only on verified outcomes drops those rollouts before they reach the learner, so the wrong rewards stop, at the price of the rollouts thrown away. Resending the saved request fixes the cause, because the tool then returns the receipt and nothing needs dropping. A retry never samples anything new either, so the action keeps the policy version that chose it, and the learner measures its lag from there.`,
        `用同一编号重新采样，有一半的概率发出不同的请求，工具会拒绝，因为 K 已经不再代表同一个动作。这时谁也不知道第一次订座算不算数，worker 只好记成失败，其中约 ${Math.round(PWIN * 100)}% 判错了。只用核实过的结果训练，会在这些 rollout 到达训练端之前就丢掉它们，错误奖励没了，代价是被丢掉的 rollout。原样重发存下的请求才是治本，工具交回回执，什么都不用丢。重试本来就不重新采样，所以这个动作保留选出它的策略版本，训练端从这个版本算落后了多少。`),
      checks: [{ run: 150, expect: v => v.wrongMin > 15 && v.S.refused > 20, says: "refused retries are scored as failures and train as wrong rewards",
        then: { set: { verify: true }, run: 150, expect: v => v.wrongMin === 0 && v.unver > 10, says: "training only on verified outcomes drops them and the wrong rewards stop",
          then: { set: { retry: "key" }, run: 150, expect: v => v.wrongMin === 0 && v.unver <= 2 && v.rate > 0.95 * v.demand, says: "resending the same request leaves nothing to drop" } } }] },
    { k: L("TOO OLD TO TRAIN", "太旧了，训练不了"), q: L("Do more workers help when retried rollouts arrive too old?", "重试过的 rollout 太旧，加 worker 有用吗？"),
      set: { retry: "key", verify: true, lost: 15, timeout: 8, lag: 2, workers: 64 }, speed: 16,
      try: L("Replies get lost often, workers wait 8 s before retrying, and the learner takes rollouts at most 2 updates old. Watch the blue line under the dashed one. Then raise the workers to 128. Last, put them back to 64 and lower the timeout to 1.5 s.",
        "回复经常丢，worker 要等 8 秒才重试，训练端只收落后不超过 2 个版本的 rollout。看蓝线低于虚线。然后把 worker 加到 128 个。最后把 worker 调回 64 个，把超时降到 1.5 秒。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { timeout: 8 }));
        return L(`With ${p.lost}% of replies lost, about ${pcN(a.roll)} of rollouts retry at least once, and with an 8 s timeout each retry adds 8 s to a rollout that otherwise takes about ${fmtT(a.dur)}. The learner finishes an update every ${U} s, so a retried rollout often arrives three versions after the one that sampled it, and a lag limit of 2 drops it. The receipt was fine, but the rollout came too late, and the worker spent those 8 s waiting, so the learner waits too. Twice the workers keep the learner busy, but they don't make a retried rollout any faster, and with the learner moving faster even more of them arrive too old. Many workers sit paused besides, because two batches are already waiting or in flight. A 1.5 s timeout retries sooner, so a retried rollout arrives in time and 64 workers are enough. Watch the usable rollouts per second and the lags together, because faster sampling doesn't help if the rollouts arrive too old.`,
          `${p.lost}% 的回复会丢，约 ${pcN(a.roll)} 的 rollout 至少重试一次；超时设成 8 秒，每次重试就让本来约 ${fmtT(a.dur)} 的 rollout 多花 8 秒。训练端每 ${U} 秒更新一次，重试过的 rollout 交回来时，策略常常已经比采样它的版本新了三个版本，版本差上限为 2，它就被丢掉了。回执没问题，只是来得太晚，而 worker 白等了这 8 秒，训练端也只好跟着等。worker 加一倍能让训练端忙起来，但重试过的 rollout 并不会因此变快；训练端走得更快了，太旧的反而更多。还有不少 worker 在暂停，因为已经有两批 rollout 在排队或在跑。超时设成 1.5 秒，重试来得早，重试过的 rollout 能及时交回，64 个 worker 就够了。要同时看每秒可用的 rollout 和版本差的分布，因为 rollout 来得太旧，采得再快也没用。`); },
      checks: [{ run: 150, expect: v => v.rate < 0.9 * v.demand && v.oldShare > 0.06, says: "with an 8 s timeout retried rollouts arrive too old and the learner waits",
        then: { set: { workers: 128 }, run: 150, expect: v => v.rate > 0.85 * v.demand && v.oldShare > 0.12, says: "128 workers keep the learner busy but retried rollouts still arrive too old",
          then: { set: { workers: 64, timeout: 1.5 }, run: 150, expect: v => v.rate > 0.95 * v.demand && v.oldShare < 0.04, says: "a 1.5 s timeout brings them back in time with 64 workers" } } }] }],

  probe: (v, p) => ({ rate: +v.rate.toFixed(2), demand: +v.demand.toFixed(2), wrongMin: v.wrongMin, waste: pcN(v.waste), old: pcN(v.oldShare), unver: v.unver, dupes: v.S.dupes, refused: v.S.refused, recovered: v.S.recovered, ver: v.S.version }),
  flow(v, p) {
    const S = v.S, col = r => ["r" + r.id, r.status === "ok" ? (r.retries ? 4 : 0) : 3];
    const lb = S.lastBatch, busy = S.updEnd > S.t;
    return {
      prompts: { text: L(`${p.workers} workers\nversion ${S.version}`, `${p.workers} 个 worker\n版本 ${S.version}`) + (v.spinning ? L(`\n${v.spinning} starting`, `\n${v.spinning} 个启动中`) : v.paused ? L(`\n${v.paused} paused`, `\n${v.paused} 个暂停`) : "") },
      rollout: { dots: v.gen.filter(w => w.r).slice(0, 40).map(w => col(w.r)), count: v.gen.length },
      tools: { dots: v.wait.filter(w => w.r).slice(0, 40).map(w => col(w.r)), count: v.wait.length },
      reward: { dots: S.buffer.slice(-40).map(r => ["r" + r.id, r.rec === r.win ? 2 : 3]), count: S.buffer.length },
      adv: { text: L(`lag ≤ ${p.lag}\n${pcN(v.oldShare)} too old`, `版本差 ≤ ${p.lag}\n${pcN(v.oldShare)} 太旧`) },
      loss: { text: lb ? L(`batch of ${B}\n${lb.wrong} wrong`, `每批 ${B} 条\n${lb.wrong} 条判错`) : L(`batch of ${B}`, `每批 ${B} 条`) },
      update: { gauge: busy ? 1 - (S.updEnd - S.t) / U : 0, gaugeLabel: busy ? `v${S.version + 1}` : L("waiting", "在等数据") }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (v.spinning) return { head: L("New workers starting", "新 worker 启动中"), cls: "warn", hot: "rollout", text: L(`${v.spinning} workers are loading the policy before they can sample.`, `${v.spinning} 个 worker 在加载策略，之后才能采样。`) };
    if (v.wrongMin > 0) return { head: L("Training on wrong rewards", "在用错误的奖励训练"), cls: "bad", hot: "reward",
      text: p.retry === "fresh" ? L(`A retry books a second seat, the checker scores the double booking as a failure, and ${v.wrongMin} wrong rewards trained in the last minute.`, `重试会再订一个座位，检查器把重复订座判成失败，最近一分钟有 ${v.wrongMin} 个错误奖励进了训练。`)
        : p.retry === "none" ? L(`A timeout is scored as a failure although the tool booked the seat, so ${v.wrongMin} wrong rewards trained in the last minute.`, `工具其实订好了座，超时却被记成失败，最近一分钟有 ${v.wrongMin} 个错误奖励进了训练。`)
        : L(`Rollouts without a verified outcome are scored as failures and still train, ${v.wrongMin} of them wrong in the last minute.`, `没有核实结果的 rollout 被记成失败照样训练，最近一分钟有 ${v.wrongMin} 个判错。`) };
    const short = v.rate < 0.9 * v.demand && S.t > 40;
    const behind = p.lag === 0 ? L("from an older version", "已经不是当前版本采的") : L(`more than ${p.lag} update${p.lag === 1 ? "" : "s"} behind`, `已落后超过 ${p.lag} 个版本`);
    if (short && v.oldShare > 0.06) return { head: L("Rollouts arrive too old", "rollout 交回来时太旧"), cls: "bad", hot: "adv", text: L(`${pcN(v.oldShare)} of rollouts are ${behind} when the learner gets to them, so it waits for fresh ones.`, `${pcN(v.oldShare)} 的 rollout 轮到训练时${behind}，训练端只能等新的。`) };
    if (v.unver > 0 && v.badShare > 0.05) return { head: L("Unverified rollouts dropped", "丢掉没核实的 rollout"), cls: "warn", hot: "tools", text: L(`${pcN(v.badShare)} of rollouts have no clean receipt for some action, so they never reach the learner.`, `${pcN(v.badShare)} 的 rollout 有动作拿不到干净的回执，到不了训练端。`) };
    if (short) return { head: L("The learner waits for rollouts", "训练端在等 rollout"), cls: "bad", hot: "rollout", text: L(`Workers bring back ${fmtN(v.rate)} usable rollouts a second and the learner could take ${fmtN(v.demand)}.`, `worker 每秒交回 ${fmtN(v.rate)} 条可用的 rollout，训练端每秒能吃下 ${fmtN(v.demand)} 条。`) };
    if (v.oldShare > 0.08) return { head: L("Some rollouts arrive too old", "有些 rollout 来得太晚"), cls: "warn", hot: "adv", text: L(`The learner has enough, but ${pcN(v.oldShare)} of rollouts are ${behind} when it gets to them, so they're thrown away with every tool call they made.`, `训练端够用了，但 ${pcN(v.oldShare)} 的 rollout 轮到训练时${behind}，连同它们做过的工具调用一起白费了。`) };
    return { head: L("Training on verified rollouts", "用核实过的 rollout 训练"), cls: "good", text: L("Every rollout the learner trains on has a receipt for each action and is recent enough.", "训练端用的每条 rollout，每个动作都有回执，版本也够新。") };
  },
  metrics(v, p) {
    const S = v.S;
    return [
      [L("Rollouts trained, right reward", "奖励正确的训练 rollout"), fmtN(v.rate) + L("/s", " 条/秒"), L(`the learner takes ${fmtN(v.demand)}/s`, `训练端每秒要 ${fmtN(v.demand)} 条`)],
      [L("Wrong rewards, last minute", "最近一分钟的错误奖励"), v.wrongMin, p.verify ? L("unverified rollouts are dropped", "没核实的 rollout 已丢掉") : L("every rollout trains", "所有 rollout 都参与训练")],
      [L("Rollouts thrown away", "被丢掉的 rollout"), pcN(v.waste), L(`${pcN(v.unver / Math.max(1, v.fin))} unverified · ${pcN(v.oldShare)} too old`, `${pcN(v.unver / Math.max(1, v.fin))} 没核实 · ${pcN(v.oldShare)} 太旧`)],
      [L("Tool calls per second", "每秒工具调用"), fmtN(v.callRate), L(`${pcN(v.retryShare)} retries · ${S.dupes} double bookings`, `${pcN(v.retryShare)} 是重试 · 重复订座 ${S.dupes} 次`)]];
  },
  formula(p, v) {
    const e = est(p);
    return L(`an action times out: ${p.lost}% lost + ${pcN(e.slow)} slower than ${p.timeout} s ≈ ${pcN(e.pt)}, so ${pcN(e.roll)} of rollouts hit one
a rollout ≈ ${ACTS} × (${GEN} s to sample + ${fmtT(MED * Math.exp(SIG * SIG / 2))} at the tool) + ${GEN} s ≈ ${fmtT(e.dur)}, plus the timeout for each retry
${p.workers} workers ÷ ${fmtT(e.dur)} ≈ ${fmtN(e.supply)} rollouts a second · the learner takes ${B} every ${U} s = ${fmtN(B / U)}/s`,
      `一个动作超时：丢失 ${p.lost}% + 晚于 ${p.timeout} 秒 ${pcN(e.slow)} ≈ ${pcN(e.pt)}，所以 ${pcN(e.roll)} 的 rollout 会碰上一次
一条 rollout ≈ ${ACTS} × （采样 ${GEN} 秒 + 工具 ${fmtT(MED * Math.exp(SIG * SIG / 2))}）+ ${GEN} 秒 ≈ ${fmtT(e.dur)}，每重试一次再加一个超时
${p.workers} 个 worker ÷ ${fmtT(e.dur)} ≈ 每秒 ${fmtN(e.supply)} 条 · 训练端每 ${U} 秒要 ${B} 条 = 每秒 ${fmtN(B / U)} 条`);
  },
  chart: {
    title: L("ROLLOUTS PER SECOND TRAINED WITH THE RIGHT REWARD", "每秒以正确奖励参与训练的 rollout"), every: 1, span: 180,
    series: [
      { key: "rate", label: L("rollouts trained with the right reward, per second", "每秒奖励正确的训练 rollout"), color: "blue" },
      { key: "demand", label: L("what the learner can take", "训练端能吃下的量"), color: "ink-3", dash: true },
      { key: "wrong", label: L("wrong rewards trained in the last minute", "最近一分钟进入训练的错误奖励"), color: "orange", axis: "right" }],
    sample: v => ({ rate: v.rate, demand: v.demand, wrong: v.wrongMin })
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO THE TOOL CALLS · THE LAST 30 SECONDS OF 24 WORKERS", "放大工具调用 · 24 个 worker 最近 30 秒"),
    note: (p, v) => L(`${v.S.recovered} receipts recovered · ${v.S.dupes} double bookings · ${v.S.refused} refused`, `找回回执 ${v.S.recovered} · 重复订座 ${v.S.dupes} · 被拒 ${v.S.refused}`),
    legend: [["blue", L("sampling an action", "采样动作")], ["line-2", L("waiting for the tool", "等工具回复")], ["amber", L("timed out, waiting on a retry", "超时后等重试")], ["line", L("paused, the buffer is full", "缓冲区满了，暂停")],
      ["green", L("receipt recovered by a retry", "重试找回了回执")], ["red", L("double booking, refused or unverified", "重复订座、被拒或无法核实")], ["ink-3", L("rollout done", "rollout 完成")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 520, lanes = Math.min(LANES, p.workers), lx = small ? 26 : 34, top = 4, axis = 14, lh = (h - top - axis) / lanes, bh = Math.max(2, lh - (lh > 6 ? 2 : 1));
      const span = 30, t0 = S.t - span, X = t => lx + (w - lx - 4) * clamp((t - t0) / span, 0, 1);
      g.font = `500 ${small ? 8.5 : 9.5}px ui-monospace,Menlo,monospace`;
      for (let i = 0; i < lanes; i++) {
        const W = S.W[i], y = top + i * lh;
        if (lh >= 7) { g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(String(i + 1), lx - 5, y + bh - 1); }
        g.fillStyle = C.fill; g.fillRect(lx, y, w - lx - 4, bh);
        if (W.phase === "spin") { g.fillStyle = C.line2; g.fillRect(X(Math.max(t0, W.from - SPIN)), y, X(S.t) - X(Math.max(t0, W.from - SPIN)), bh); continue; }
        for (const s of W.segs) {
          if (s.mark) continue;
          const a = Math.max(t0, s.t0), b = Math.min(S.t, s.t1); if (b <= a) continue;
          g.fillStyle = s.kind === "gen" ? C.blue : s.kind === "retry" ? C.amber : s.kind === "pause" ? C.line : C.line2; g.fillRect(X(a), y, Math.max(1, X(b) - X(a)), bh);
        }
        if (W.phase === "pause") { g.fillStyle = C.line; g.fillRect(X(Math.max(t0, W.pt)), y, X(S.t) - X(Math.max(t0, W.pt)), bh); }
        for (const s of W.segs) {
          if (!s.mark || s.t0 < t0) continue;
          const x = X(s.t0), c = s.kind === "rec" ? C.green : s.kind === "end" ? C.ink3 : s.kind === "timeout" ? C.amber : C.red;
          g.fillStyle = c; g.fillRect(x - 1.5, y - 1, 3, bh + 2);
        }
      }
      g.fillStyle = C.ink3; g.textAlign = "left"; g.fillText(L("30 s ago", "30 秒前"), lx, h - 2); g.textAlign = "right"; g.fillText(L("now", "现在"), w - 4, h - 2);
      if (p.workers > LANES) { g.textAlign = "center"; g.fillText(L(`showing ${LANES} of ${p.workers} workers`, `只画出 ${p.workers} 个 worker 中的 ${LANES} 个`), (lx + w) / 2, h - 2); }
    }
  },
  how: [
    [L("A worker runs a rollout", "worker 跑一条 rollout"), L("Each worker loads the newest policy, then samples three booking actions in turn, each followed by a call to the booking tool. The rollout keeps the policy version that sampled it, however long it takes.", "每个 worker 先加载最新的策略，再依次采样三个订座动作，每个动作之后调用一次订座工具。不管 rollout 拖了多久，它都记着采样它的策略版本。")],
    [L("A call can time out", "调用可能超时"), L("The tool books first and replies after, so when a reply is lost or comes after the timeout, the seat is already booked. The worker can't tell that from a booking that never happened.", "工具先订座再回复，所以回复丢了或者晚于超时才到时，座位其实已经订好了。worker 分不清这和根本没订有什么区别。")],
    [L("The retry", "重试"), L("Every action carries a key, K, that the tool stores with its receipt. Resending the same request under K gets the saved receipt back. A new request without the key books a second seat, and a different request under K is refused.", "每个动作都带一个编号 K，工具把它和回执一起存下。用 K 原样重发，拿回的是存着的回执。不带编号的新请求会再订一个座位，用 K 发不同的请求则会被拒。")],
    [L("Scoring and the gate", "记分和把关"), L("A rollout with a clean receipt for every action is scored from those receipts, 1 for a confirmed window seat. Anything else is scored as a failed booking, and with verification on it's dropped instead.", "每个动作都有干净回执的 rollout，按回执记分，订到靠窗座位记 1 分。其余的都记成订座失败；打开核实后，它们直接被丢掉。")],
    [L("The learner", "训练端"), L(`The learner trains on the oldest ${B} rollouts in its buffer, ${U} s an update, after dropping any sampled more updates ago than the lag limit. Each update is a new version that workers load for their next rollout. A worker pauses while two batches are already waiting or in flight.`, `训练端从缓冲区里取最早的 ${B} 条 rollout 训练，每次更新 ${U} 秒，先丢掉采样版本落后超过上限的。每次更新都产生一个新版本，worker 开始下一条 rollout 时加载它。已经有两批 rollout 在排队或在跑时，worker 就暂停。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the rollouts per second the learner trains on with the right reward, and the dashed line is how many it could take. The orange line counts the wrong rewards that went into training in the last minute. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是训练端每秒用上的、奖励正确的 rollout，虚线是它每秒能吃下的量。橙线是最近一分钟混进训练的错误奖励。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, and every number in it is an assumption. A rollout is three booking actions, each sampled in 0.6 to 1 s, plus a final answer that takes as long, and the policy books the right seat in 60% of rollouts. The tool's latency is log-normal with a median of 0.5 s, the booking happens halfway through it, and a lost reply is lost after the booking. A worker retries at most 3 times. A refused or unverified action ends the rollout. The checker scores a double booking as a failure. The learner trains on 64 rollouts every 8 s, drops rollouts beyond the lag limit when it starts an update, and workers pause while 128 rollouts are waiting or in flight. New workers take 20 s to load the policy. Real tool services keep idempotency keys for hours or days, real agents make many more calls, and real learners often correct for off-policy lag with importance weights instead of only dropping old rollouts.",
    "这是一个近似模型，在浏览器里实时运行，其中每个数字都是假设。一条 rollout 包括三个订座动作，每个采样 0.6 到 1 秒，最后的回答也要这么久，策略在 60% 的 rollout 里订对座位。工具的延迟服从中位数 0.5 秒的对数正态分布，订座发生在延迟的一半处，丢掉的回复是在订座之后丢的。worker 最多重试 3 次。动作被拒或无法核实，这条 rollout 就到此为止。检查器把重复订座判成失败。训练端每 8 秒用 64 条 rollout 更新一次，每次开始更新时丢掉超过版本差上限的 rollout，已有 128 条 rollout 在排队或在跑时 worker 暂停。新 worker 加载策略要 20 秒。真实的工具服务会把幂等编号保留几小时甚至几天，真实的 agent 调用次数多得多，真实的训练端也常用重要性权重来修正 off-policy 的版本差，而不只是丢掉旧的 rollout。")
};

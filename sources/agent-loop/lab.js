/* Agent loop: coding agents fixing failing tests, every decision a call to one inference server, live. Built by
   scripts/lab.py into episodes/agent-loop/interactive.html; checked headless by scripts/lab_check.py.
   The server is Qwen2.5 7B (config.json on Hugging Face: 28 layers, 4 KV heads of 128) on one L40S (NVIDIA datasheet: 48 GB, 864 GB/s,
   362 TFLOPS dense BF16). Token counts, tool times and how often a patch is right are assumptions. */
const GPU = { mem: 48 * GB, bw: 864e9, flops: 362e12 }, PARAMS = 7.61e9, W = PARAMS * 2, KVT = 2 * 28 * 4 * 128 * 2;   // KVT: bytes of KV per token
const POOL = Math.floor((GPU.mem * 0.9 - W - 1.5 * GB) / KVT), MAXB = 128, BWEFF = 0.8, MFU = 0.5, LOAD = 2 * GB, WARM = 4, DOWN = W / LOAD + WARM;
const SYS = 4000;   // the system prompt, the tool descriptions, the task and the failing test's output
const OUTT = { read: 60, test: 60, edit: 250, report: 150 }, RES = { read: 1200, edit: 60, pass: 120, fail: 500 };
const PATCH_OK = 0.75, TWO_READS = 0.3, SPAN = 80, CAP = 64, WCAP = 3000;   // CAP: tasks the platform runs at once
const PRE = 2 * PARAMS / (GPU.flops * MFU);   // seconds of prefill per token
const NAME = { read: L("read", "读代码"), edit: L("edit", "改代码"), test: L("test", "测试"), report: L("report", "报告") };

/* the usual path of one task under a setting: one read finds the bug and the first patch is right */
function path(p) {
  const acts = [], ctx = []; let C = SYS, tools = 0, reads = 0, patch = false, passed = false;
  for (let k = 0; k < 30; k++) {
    let a;
    if (passed || (p.stop === "save" && patch)) a = "report";
    else if (tools >= p.budget) break;
    else a = p.policy === "rerun" ? "test" : reads < 1 ? "read" : !patch ? "edit" : "test";
    acts.push(a); ctx.push(C); C += OUTT[a];
    if (a === "report") break;
    tools++;
    if (a === "read") { reads++; C += RES.read; } else if (a === "edit") { patch = true; C += RES.edit; } else { passed = patch; C += patch ? RES.pass : RES.fail; }
  }
  let sum = 0; for (const c of ctx) sum += c;
  return { acts, ctx, sum, last: C, end: acts[acts.length - 1] === "report" ? (passed ? "verified" : "claimed") : patch ? "unverified" : "failing" };
}

function makeSim(p0) {
  const R = makeRng(p0.seed), vary = x => Math.max(1, Math.round(x * (0.75 + 0.5 * R())));
  const S = { t: 0, goal: 0, p: p0, next: 0, sid: 0, cid: 0, queue: [], run: [], free: POOL, readyAt: 0, idle: [], tooling: [], live: [], shown: [],
    wait: [], whist: [], ends: [], pres: [], lat: [], med: 0, wrongAt: [], restarts: 0, evicted: 0, rej: 0 };
  const seg = (s, k) => { const x = { k, t0: S.t, t1: null, ok: null }; s.segs.push(x); if (s.segs.length > 40) s.segs.shift(); return x; };
  const close = s => { const x = s.segs[s.segs.length - 1]; if (x && x.t1 === null) x.t1 = S.t; };
  /* the model's next move, from the task state it sees: the runtime allows a tool call only while the budget lasts */
  function decide(s) {
    const c = s.cfg;
    if (s.passed || (c.stop === "save" && s.patch && !s.failed)) return "report";
    if (s.tools >= c.budget) return null;
    if (c.policy === "rerun") return "test";
    if (s.reads < s.need) return "read";
    if (!s.patch || s.failed) return "edit";
    return "test";
  }
  function ask(s, kind) { close(s); seg(s, "wait"); S.queue.push({ id: S.cid++, s, kind, C: s.C, O: vary(OUTT[kind]), gen: 0, stage: 1, t0: S.t }); }
  function end(s, out) {
    close(s); s.out = out; s.tEnd = S.t;
    if (s.kv) { S.free += s.kv; s.kv = 0; const i = S.idle.indexOf(s); if (i >= 0) S.idle.splice(i, 1); }
    const i = S.live.indexOf(s); if (i >= 0) S.live.splice(i, 1);
    while (S.wait.length && S.live.length < CAP) start(S.wait.shift());
    S.ends.push({ t: S.t, out, wrong: out === "claimed" && !s.right, calls: s.calls, tools: s.tools, pre: s.pre, C: s.C, dur: S.t - s.t0 });
    if (out === "claimed" && !s.right) { S.wrongAt.push(S.t); if (S.wrongAt.length > 300) S.wrongAt.shift(); }
  }
  function next(s) { const a = decide(s); if (a === null) end(s, s.patch && !s.failed ? "unverified" : "failing"); else ask(s, a); }
  function start(s) {   // a task takes a session slot, with the loop settings in force right now
    s.t0 = S.t; s.cfg = { policy: S.p.policy, stop: S.p.stop, budget: S.p.budget };
    S.live.push(s); S.shown.push(s); if (S.shown.length > 30) S.shown.shift();
    next(s);
  }
  function arrive() {
    const s = { id: S.sid++, t0: S.next, C: SYS, kv: 0, cfg: null, need: R() < TWO_READS ? 2 : 1,
      reads: 0, patch: false, right: false, failed: false, passed: false, tools: 0, calls: 0, pre: 0, segs: [], out: null };
    if (S.live.length < CAP) start(s); else if (S.wait.length < WCAP) S.wait.push(s); else S.rej++;
    S.next += expo(R, S.p.rate / 60);
  }
  /* the tool's output goes into the context, and the model decides again */
  function observe(x) {
    const s = x.s, g = x.g; g.t1 = S.t;
    if (x.kind === "read") { s.reads++; s.C += vary(RES.read); }
    else if (x.kind === "edit") { s.patch = true; s.right = R() < PATCH_OK; s.failed = false; s.C += vary(RES.edit); }
    else { const ok = s.patch && s.right; g.ok = ok; if (ok) { s.passed = true; s.C += vary(RES.pass); } else { s.failed = s.patch; s.C += vary(RES.fail); } }
    next(s);
  }
  function called(r) {   // a model call finished: the reply ends the task, a tool call goes to the runtime
    const s = r.s; s.calls++; s.C += r.O; S.lat.push(S.t - r.t0); if (S.lat.length > 40) S.lat.shift();
    if (S.p.cache) { s.kv = r.C + r.O; S.idle.push(s); } else S.free += r.C + r.O;
    if (r.kind === "report") { end(s, s.passed ? "verified" : "claimed"); return; }
    s.tools++; close(s);
    const dur = r.kind === "read" ? 0.5 + 0.5 * R() : r.kind === "edit" ? 0.3 + 0.3 * R() : 6 + 6 * R();
    S.tooling.push({ s, kind: r.kind, end: S.t + dur, g: seg(s, r.kind) });
  }
  function evict(need, keep) {   // cached sessions waiting on a tool give up their KV, oldest first
    for (let i = 0; i < S.idle.length && S.free < need;) { const s = S.idle[i]; if (s === keep) { i++; continue; } S.free += s.kv; s.kv = 0; S.idle.splice(i, 1); S.evicted++; }
    return S.free >= need;
  }
  function restart() {   // a server restart drops every KV cache, and the running calls start over
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; r.gen = 0; r.stage = 1; close(r.s); seg(r.s, "wait"); S.queue.unshift(r); }
    S.run = []; for (const s of S.idle) s.kv = 0; S.idle = []; S.free = POOL; S.readyAt = S.t + DOWN; S.restarts++; S.lat = [];
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    for (let i = S.tooling.length - 1; i >= 0; i--) if (S.tooling[i].end <= S.t) observe(S.tooling.splice(i, 1)[0]);
    let ev = Math.min(target, S.next); for (const x of S.tooling) if (x.end < ev) ev = x.end;
    if (S.t < S.readyAt) { S.t = Math.max(S.t, Math.min(ev, S.readyAt)); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    /* the scheduler reserves a call's whole KV before admitting it. With the cache on it takes calls whose session is
       still cached first, the way a longest-prefix-match policy does, and otherwise first come, first served */
    if (S.p.cache && S.queue.length > 1) { const a = [], b = []; for (const r of S.queue) (r.s.kv ? a : b).push(r); S.queue = a.concat(b); }
    const adm = []; let budget = 8192;
    while (S.queue.length && S.run.length + adm.length < MAXB) {
      const r = S.queue[0], s = r.s, have = S.p.cache ? s.kv : 0, need = r.C + r.O - have, pre = r.C - have;
      if (adm.length && budget < pre) break;
      if (need > S.free && !evict(need, s)) break;
      S.queue.shift(); S.free -= need; budget -= pre;
      if (have) { const i = S.idle.indexOf(s); if (i >= 0) S.idle.splice(i, 1); s.kv = 0; }
      r.pre = pre; s.pre += pre; S.pres.push([S.t, pre, r.C]); if (S.pres.length > 40) S.pres.shift();
      close(s); seg(s, "model"); adm.push(r); r.stage = 2;
    }
    if (!S.run.length && !adm.length) { S.t = Math.max(S.t, ev); return; }
    let kv = 0, pre = 0; for (const r of S.run) kv += r.C + r.gen; for (const r of adm) pre += r.pre;
    S.t += (S.run.length ? (W + kv * KVT) / (GPU.bw * BWEFF) : 0) + PRE * pre + 3e-4;
    for (const r of S.run) r.gen++;
    for (const r of adm) { r.gen = 1; S.run.push(r); }
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; if (r.gen >= r.O) { S.run.splice(i, 1); called(r); } }
  }
  S.next = expo(R, p0.rate / 60);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.med = S.lat.length ? pct(S.lat, .5) : 0;   // how long a model call takes from request to reply
      if (!S.whist.length || S.t - S.whist[S.whist.length - 1][0] >= 0.5) S.whist.push([S.t, S.wait.length]);
      while (S.whist.length && S.whist[0][0] < S.t - 60) S.whist.shift();
      while (S.ends.length && S.ends[0].t < S.t - 300) S.ends.shift();
    },
    set(p, id) { S.p = p; if (id === "cache") restart(); },   // the loop settings apply to tasks that start from now on
    view() {
      /* outcomes and rates over the last minute, or the last 25 tasks when traffic is light */
      const win = Math.max(60, 25 * 60 / S.p.rate), o = { verified: 0, claimed: 0, unverified: 0, failing: 0 };
      let n = 0, wrong = 0, calls = 0, pre = 0, ok30 = 0, bad30 = 0, dur = 0;
      for (let i = S.ends.length - 1; i >= 0 && S.ends[i].t >= S.t - win; i--) {
        const e = S.ends[i]; n++; o[e.out]++; if (e.wrong) wrong++; calls += e.calls; pre += e.pre; dur += e.dur;
        if (e.t >= S.t - 60) { if (e.out === "verified") ok30++; else bad30++; }
      }
      const span = Math.min(60, S.t) || 1, sh = x => n ? x / n : 0;
      let pc = 0, cc = 0; for (const x of S.pres) { pc += x[1]; cc += x[2]; }
      /* the tasks waiting to start, over the last minute: growing means the platform falls behind */
      const q = S.wait.length, wh = S.whist.filter(x => x[0] >= S.readyAt);
      let slope = 0;   // least squares over the last minute, in tasks per second
      if (wh.length > 8 && S.t - wh[0][0] >= 20) {
        let mt = 0, mq = 0; for (const x of wh) { mt += x[0]; mq += x[1]; } mt /= wh.length; mq /= wh.length;
        let c = 0, d = 0; for (const x of wh) { c += (x[0] - mt) * (x[1] - mq); d += (x[0] - mt) ** 2; } slope = d ? c / d : 0;
      }
      const growing = q >= WCAP * .9 || (q > 8 && slope > 0.04), shrinking = !growing && q > 3 && slope < -0.04;
      let idle = 0; for (const s of S.idle) idle += s.kv;
      return { S, n, o, win, wrong, ver: sh(o.verified), claim: sh(o.claimed), unver: sh(o.unverified), fail: sh(o.failing),
        calls: n ? calls / n : 0, prePerTask: n ? pre / n : 0, avgP: S.pres.length ? pc / S.pres.length : 0, avgC: S.pres.length ? cc / S.pres.length : 0,
        okRate: ok30 / span * 60, badRate: bad30 / span * 60, inflight: S.live.length, waiting: q, dur: n ? dur / n : 0, growing, shrinking, lat: S.med, down: S.t < S.readyAt, used: (POOL - S.free) / POOL, idleFrac: idle / POOL };
    }
  };
}

const pc = x => Math.round(x * 100) + "%";
const LAB = {
  makeSim,
  lede: L("A test failed. How does an agent pick its next tool, and when should it stop? Coding agents fix failing tests here, and every decision they make is one call to a shared inference server. The runtime runs the tool the model asks for and puts the result into its next prompt, so each result shapes the next call and the context keeps growing. You set how the agent works and how much the server keeps between calls, and every change you make is marked on the curve at the bottom.",
    "测试失败了，Agent 怎么选下一个工具，又该在什么时候停？这里一批写代码的 Agent 在修失败的测试，它们的每个决定都是对同一台推理服务器的一次调用。运行时执行模型要的工具，把结果放进它的下一次 prompt，所以每次的结果决定下一次调用，上下文也越来越长。Agent 怎么做、服务器在两次调用之间留下什么，由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change what the agent does after a failure, when it stops or how many calls it gets, and watch the loops in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改 Agent 失败后怎么做、什么时候停、能调用几次，看放大图里的循环。"),
  flowTitle: L("THE WHOLE JOB · AGENT LOOPS ON ONE INFERENCE SERVER", "整个任务 · 一台推理服务器上的 Agent 循环"),
  enter: "ctx",
  speed: 16,
  settle: 10,
  controls: [
    { id: "policy", type: "seg", label: L("After a failing test", "测试失败以后"), short: L("what the agent does after a failure", "失败后的做法"), value: "read",
      options: [["read", L("Read, edit, retest", "读、改、再测")], ["rerun", L("Rerun the test", "重跑测试")]],
      hint: p => p.policy === "rerun" ? L("The agent runs the same test again on the same code. Applies to tasks that start from now on.", "Agent 在没改过的代码上再跑一遍同一个测试。对从现在起开始的任务生效。")
        : L("The agent reads the code the failure points to, saves a patch and tests it. Applies to tasks that start from now on.", "Agent 读失败指向的代码，保存补丁，再测试它。对从现在起开始的任务生效。") },
    { id: "stop", type: "seg", label: L("The agent stops when", "Agent 什么时候停"), short: L("the stop rule", "停止条件"), value: "pass",
      options: [["pass", L("A test passes", "测试通过")], ["save", L("An edit is saved", "补丁存好")]],
      hint: () => L(`A first patch is right ${PATCH_OK * 100}% of the time, but only a test can tell which ones are.`, `第一版补丁有 ${PATCH_OK * 100}% 是对的，可只有测试能分辨是哪些。`) },
    { id: "budget", type: "range", label: L("Tool calls per task", "每个任务的工具调用上限"), short: L("the call budget", "调用上限"), value: 6, steps: [2, 3, 4, 5, 6, 8, 10, 12],
      hint: () => L("When it's used up, the runtime stops the loop and reports what's unverified.", "用完时，运行时停下循环，报告哪些还没验证。") },
    { id: "rate", type: "range", label: L("Tasks", "任务速率"), short: L("the task rate", "任务速率"), value: 20, steps: [5, 10, 15, 20, 25, 30, 40, 50, 60, 80], fmt: v => v + L(" per min", " 个/分钟") },
    { id: "cache", type: "check", label: L("Keep each session’s KV cache between calls", "两次调用之间保留会话的 KV cache"), short: L("the prefix cache", "前缀缓存"), value: true,
      hint: p => (p.cache ? L("Only the new tokens are prefilled, but the KV cache stays on the GPU while the tool runs.", "只需 prefill 新增的 token，但工具运行时 KV cache 仍占着显存。")
        : L("Every call prefills the whole conversation again.", "每次调用都把整段对话重新 prefill 一遍。")) + L(" Changing it restarts the server.", " 改这一项会重启服务。") }],
  questions: [
    { k: L("THE SAME FAILURE AGAIN", "又是同一个失败"), q: L("Why does rerunning the failing test never fix anything?", "为什么重跑失败的测试，什么也修不好？"),
      set: { policy: "rerun", stop: "pass", budget: 6, rate: 20, cache: true }, speed: 16,
      try: L("Every row in the close-up is one task, and here each one runs the test again and again. Watch the red line of tasks that end without a pass, then switch what the agent does after a failure to read, edit, retest, and watch the blue line.",
        "放大图里每一行是一个任务，这里每个任务都在一遍遍重跑测试。看红线，也就是没通过就结束的任务，再把失败后的做法换成读、改、再测，看蓝线。"),
      ans: (p, v) => L(`Rerunning the test on code nobody changed returns the same failure every time, so the result adds nothing the model can use. Each task spends all ${p.budget} calls, mostly waiting on tests, and the runtime ends it still failing. Reading the code the failure points to puts the divisor into the next prompt, so the model can propose a patch, and the retest checks that patch. Then most tasks end verified after about ${path(Object.assign({}, p, { policy: "read" })).acts.length} model calls, and the blue line climbs to the dashed one. Choose each call from the last result, and don’t repeat a call whose inputs haven’t changed.`,
        `在没人改过的代码上重跑测试，每次都返回同一个失败，这个结果没给模型任何新东西。每个任务把 ${p.budget} 次调用全用光，大部分时间在等测试，最后被运行时以“仍未通过”结束。改成去读失败指向的代码，分母就进了下一次 prompt，模型能据此提出补丁，再用复测检查这个补丁。这样大多数任务在大约 ${path(Object.assign({}, p, { policy: "read" })).acts.length} 次模型调用之后以“已验证”结束，蓝线升到虚线那里。每次调用都要根据上一个结果来选，输入没变的调用不要重复。`),
      checks: [{ run: 150, expect: v => v.fail > .9 && v.okRate < 1, says: "rerunning the test, every task spends its budget and ends still failing",
        then: { set: { policy: "read" }, run: 180, expect: (v, p) => v.ver > .85 && v.okRate > .7 * p.rate && v.calls < 6, says: "reading, editing and retesting, most tasks end verified within the budget" } }] },
    { k: L("SAVED ISN’T FIXED", "存好不等于修好"), q: L("The patch is saved. Is the bug fixed?", "补丁已经存好了，bug 就修好了吗？"),
      set: { policy: "read", stop: "save", budget: 3, rate: 20, cache: true }, speed: 16,
      try: L("Here the agent reports a fix as soon as its edit is saved, so no task is ever verified. Switch the stop rule to a passing test and watch which tasks still don’t finish, then raise the tool calls per task to 8.",
        "这里 Agent 一存好补丁就报告修好了，所以没有一个任务经过验证。把停止条件换成测试通过，看哪些任务还是完成不了，再把每个任务的工具调用上限调到 8。"),
      ans: p => L(`The edit tool only confirms that the file was written. About one patch in four is wrong, and with the stop rule on a saved edit every one of them is reported as fixed. When the stop rule asks for a passing test, a wrong patch fails its retest and the agent tries again. But with ${3} tool calls, a task that needs two reads, or a second patch, runs out before its retest, and the runtime reports it unverified. With 8 calls almost every task reaches a passing test. A fix counts once a test passes on the latest patch, so leave room in the budget for that retest.`,
        `改代码的工具只能证明文件写进去了。大约四个补丁里有一个是错的，停止条件是“补丁存好”时，它们全都被报告成修好了。停止条件改成测试通过以后，错的补丁过不了复测，Agent 会再改一次。可每个任务只有 ${3} 次工具调用，要读两次代码或要改第二版的任务，还没复测就用完了，运行时把它报告为未验证。调用上限给到 8 次，几乎每个任务都能走到测试通过。补丁要在最新版本上测试通过才算修好，所以调用上限要给复测留出余地。`),
      checks: [{ run: 150, expect: v => v.claim > .9 && v.wrong >= 2 && v.wrong < .55 * v.n && v.okRate < 1, says: "stopping on a saved edit, every task claims a fix and about a quarter of them are wrong",
        then: { set: { stop: "pass" }, run: 150, expect: v => v.claim === 0 && v.unver > .15 && v.ver < .75, says: "stopping on a pass, tasks that need more than 3 calls end unverified",
          then: { set: { budget: 8 }, run: 150, expect: (v, p) => v.ver > .9 && v.okRate > .6 * p.rate, says: "with 8 calls nearly every task ends with a passing test" } } }] },
    { k: L("THE CONTEXT ADDS UP", "上下文越积越长"), q: L("Each call sends the whole conversation again. What does that cost the server?", "每次调用都把整段对话重发一遍，服务器要付出什么？"),
      set: { policy: "read", stop: "pass", budget: 8, rate: 35, cache: false }, speed: 16,
      try: L("Here the server forgets each session between calls, so every call prefills the whole conversation. Watch the prefill stage, where the new tokens per call are as many as the whole context, and the tasks waiting to start on the right axis. Then turn on keeping each session’s KV cache, wait out the restart, and watch both again.",
        "这里服务器在两次调用之间不保留会话，每次调用都要把整段对话 prefill 一遍。看 prefill 那一格，每次新算的 token 和整段上下文一样多，再看右轴上等着开始的任务。然后打开“保留会话的 KV cache”，等重启完，再看这两处。"),
      ans: (p, v) => { const t = path(p); return L(`One task here makes ${t.acts.length} model calls, and the context grows from ${fmtN(t.ctx[0])} to ${fmtN(t.ctx[t.ctx.length - 1])} tokens because every result stays in it. Without the cache each call prefills all of it again, ${fmtN(t.sum)} tokens per task, or ${fmtT(t.sum * PRE)} of GPU time. At ${p.rate} tasks a minute that’s more prefill than the GPU can do, so every call takes longer and new tasks wait for a slot. With the session’s KV cache kept between calls, a call prefills only the result it adds, about ${fmtN(t.last)} tokens per task in all, so the backlog drains. The price is memory, because each session’s cache stays on the GPU while its test runs. A loop resends a little more each time, so keep its prefix cached, and make sure the cache has room for every session that’s waiting on a tool.`,
        `这里一个任务要调用模型 ${t.acts.length} 次，每个结果都留在上下文里，所以上下文从 ${fmtN(t.ctx[0])} 个 token 涨到 ${fmtN(t.ctx[t.ctx.length - 1])} 个。不保留缓存，每次调用都把它整段重新 prefill，每个任务 ${fmtN(t.sum)} 个 token，也就是 ${fmtT(t.sum * PRE)} 的 GPU 时间。每分钟 ${p.rate} 个任务，prefill 的量已经超过 GPU 能做的，所以每次调用都变慢，新任务只能等空位。两次调用之间保留会话的 KV cache，每次只需 prefill 新加进来的结果，每个任务一共约 ${fmtN(t.last)} 个 token，积压就消下去了。代价是显存，测试跑着的时候，这个会话的缓存一直占在 GPU 上。循环每轮都重发得更多一点，所以要把前缀缓存起来，还要让缓存装得下所有在等工具的会话。`); },
      checks: [{ run: 240, expect: (v, p) => v.growing && v.waiting > 15 && v.avgP > .9 * v.avgC, says: "without the cache every call prefills its whole context, and tasks waiting to start pile up",
        then: { set: { cache: true }, run: 300, expect: (v, p) => !v.growing && v.S.restarts === 1 && v.waiting < 5 && v.okRate > .8 * p.rate && v.avgP < .4 * v.avgC, says: "with the KV kept between calls only new tokens are prefilled and the backlog drains" } }] }],

  probe: (v, p) => ({ n: v.n, verified: pc(v.ver), claimed: pc(v.claim), unverified: pc(v.unver), failing: pc(v.fail), wrong: v.wrong, okRate: +v.okRate.toFixed(1), calls: +v.calls.toFixed(1),
    prefill: Math.round(v.avgP), ctx: Math.round(v.avgC), lat: +v.lat.toFixed(1), inflight: v.inflight, waiting: v.waiting, kv: pc(v.used) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.s.id, r.s.id % 5];
    return {
      ctx: S.wait.length ? { dots: S.wait.slice(0, 40).map(s => [s.id, s.id % 5]), count: S.wait.length } : { text: L(`${S.live.length} of ${CAP}\nslots busy`, `${CAP} 个位置\n占了 ${S.live.length}`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col), text: S.pres.length ? "\n\n" + L(`new ${fmtN(v.avgP)}\nof ${fmtN(v.avgC)} tok`, `新算 ${fmtN(v.avgP)}\n共 ${fmtN(v.avgC)} tok`) : undefined },
      kv: v.down ? { text: L("restarting", "重启中") } : { gauge: v.used },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.tooling.slice(0, 40).map(x => [x.s.id, x.s.id % 5]), count: S.tooling.length }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (v.down) return { head: L("Restarting the server", "服务重启中"), text: L("Every KV cache is dropped, so calls wait and then prefill their whole context again.", "所有 KV cache 都清掉了，调用只能等着，之后再把整段上下文重新 prefill。"), cls: "warn", hot: "decode" };
    if (v.growing && v.lat > 8) return { head: L("The GPU can’t keep up", "GPU 算不过来"), cls: "bad", hot: p.cache ? "decode" : "prefill",
      text: p.cache ? L(`A model call takes ${fmtT(v.lat)} from request to reply, so tasks hold their slots longer and new ones pile up waiting.`, `一次模型调用从发出到回复要 ${fmtT(v.lat)}，任务占着位置的时间变长，新任务越积越多。`)
        : L(`Every call prefills its whole context, about ${fmtN(v.avgC)} tokens, so a call takes ${fmtT(v.lat)} to come back and new tasks pile up waiting.`, `每次调用都要 prefill 整段上下文，约 ${fmtN(v.avgC)} 个 token，一次调用要 ${fmtT(v.lat)} 才回来，新任务越积越多。`) };
    if (v.growing) return { head: L("Every session slot is busy", "会话位置全占满了"), cls: "bad", hot: "ctx",
      text: L(`All ${CAP} slots hold tasks that take about ${fmtT(v.dur)} each, so new tasks arrive faster than slots free up.`, `${CAP} 个位置上的任务每个要跑约 ${fmtT(v.dur)}，新任务来得比位置空出来快。`) };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "ctx", text: L("Tasks finish faster than they arrive, so the ones waiting to start get their slots.", "任务完成得比来得快，等着的任务陆续拿到位置。") };
    if (!v.n) return { head: L("Tasks under way", "任务进行中"), text: L("No task has finished yet.", "还没有任务结束。"), cls: "good" };
    if (v.fail > .3) return { head: L("Tasks run out of calls", "任务把调用用光了"), cls: "bad", hot: "out",
      text: S.p.policy === "rerun" ? L(`Rerunning the test on unchanged code repeats the same failure, so ${pc(v.fail)} of tasks spend every call and end still failing.`, `在没改过的代码上重跑测试，只会得到同一个失败，所以 ${pc(v.fail)} 的任务把调用用光，仍未通过。`)
        : L(`${p.budget} tool calls aren’t enough to find the bug, patch it and retest, so ${pc(v.fail)} of tasks end still failing.`, `${p.budget} 次工具调用不够找到 bug、打补丁再复测，${pc(v.fail)} 的任务仍未通过。`) };
    if (v.claim > .3) return { head: L("Fixes reported without a test", "没测试就报告修好"), cls: "bad", hot: "out",
      text: L(`The loop stops once an edit is saved, so ${v.wrong} of the last ${v.n} reported fixes are wrong and nothing says which.`, `循环一存好补丁就停，所以最近 ${v.n} 个“修好了”里有 ${v.wrong} 个是错的，却没有任何信号指出是哪些。`) };
    if (v.unver > .15) return { head: L("Calls run out before the retest", "还没复测调用就用完了"), cls: "warn", hot: "out",
      text: L(`${pc(v.unver)} of tasks save a patch but have no call left to test it, so the runtime reports them unverified.`, `${pc(v.unver)} 的任务存好了补丁，却没有调用次数去测它，运行时把它们报告为未验证。`) };
    return { head: L("Fixes are verified", "修复都经过验证"), cls: "good",
      text: L(`${pc(v.ver)} of tasks stop on a passing test, after about ${fmtN(v.calls)} model calls each.`, `${pc(v.ver)} 的任务停在测试通过，每个约调用模型 ${fmtN(v.calls)} 次。`) };
  },
  metrics(v, p) {
    return [
      [L("Verified fixes per minute", "每分钟验证过的修复"), fmtN(v.okRate), L(`${p.rate} tasks arrive per minute`, `每分钟来 ${p.rate} 个任务`)],
      [L("Ended without a pass", "没通过就结束"), fmtN(v.badRate) + L("/min", "/分钟"), v.o.claimed ? L(`${v.wrong} of ${v.o.claimed} claimed fixes are wrong`, `${v.o.claimed} 个“修好了”里 ${v.wrong} 个是错的`) : L(`${v.o.unverified} unverified · ${v.o.failing} failing`, `未验证 ${v.o.unverified} · 未通过 ${v.o.failing}`)],
      [L("Model calls per task", "每个任务的模型调用"), v.n ? fmtN(v.calls) : "—", L(`up to ${p.budget} tool calls`, `工具调用最多 ${p.budget} 次`)],
      [L("Prefill per task", "每个任务的 prefill"), v.n ? fmtN(v.prePerTask) + " tok" : "—", L(`${fmtT(v.prePerTask * PRE)} of GPU · ${v.waiting} waiting`, `GPU ${fmtT(v.prePerTask * PRE)} · ${v.waiting} 个在等`)]];
  },
  formula(p, v) {
    const t = path(p), steps = t.acts.map(a => NAME[a]).join(" → "), ctx = t.ctx.map(fmtN).join(" → ");
    const endEn = { verified: "verified", claimed: "claimed without a test", unverified: "unverified, out of calls", failing: "still failing" }[t.end];
    const endZh = { verified: "已验证", claimed: "没测试就报告", unverified: "调用用完，未验证", failing: "仍未通过" }[t.end];
    return L(`one task, when one read finds the bug and the first patch is right\n${steps} · ends ${endEn}\ncontext per call ${ctx} tokens\nprefill per task, no cache = ${fmtN(t.sum)} tok × ${Math.round(PRE * 1e6)} µs = ${fmtT(t.sum * PRE)}\nwith the cache only new tokens = ${fmtN(t.last)} tok = ${fmtT(t.last * PRE)}`,
      `一个任务，读一次就找到 bug、第一版补丁就对时\n${steps} · 结果：${endZh}\n每次调用的上下文 ${ctx} 个 token\n每个任务的 prefill，不缓存 = ${fmtN(t.sum)} tok × ${Math.round(PRE * 1e6)} µs = ${fmtT(t.sum * PRE)}\n缓存时只算新增 token = ${fmtN(t.last)} tok = ${fmtT(t.last * PRE)}`);
  },
  chart: {
    title: L("TASKS PER MINUTE OVER TIME", "每分钟完成的任务数随时间的变化"), every: 0.5, span: 180,
    series: [
      { key: "ok", label: L("verified fixes", "验证过的修复"), color: "blue" },
      { key: "demand", label: L("tasks arriving", "到达的任务"), color: "ink-3", dash: true },
      { key: "bad", label: L("tasks ending without a pass", "没通过就结束的任务"), color: "red" },
      { key: "waiting", label: L("tasks waiting to start", "等着开始的任务"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ ok: v.okRate, demand: p.rate, bad: v.badRate, waiting: v.waiting }),
    ticks: v => v.S.wrongAt.map(t => [t, "red"]), tickLabel: L("a fix reported but wrong", "报告修好其实是错的")
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE LOOP · THE LATEST TASKS, CALL BY CALL", "放大 Agent 循环 · 最近的任务，一次一次调用地看"),
    note: () => L(`the last ${SPAN} s`, `最近 ${SPAN} 秒`),
    legend: [["fill", L("waiting for the server", "等服务器")], ["blue", L("model call", "模型调用")], ["ink-3", L("read code", "读代码")], ["orange", L("save an edit", "保存补丁")],
      ["amber", L("test running", "测试运行中")], ["red", L("test failed", "测试失败")], ["green", L("test passed", "测试通过")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11, lab = small ? 46 : 84, endW = small ? 62 : 96, top = 4, X0 = lab, X1 = w - endW, t0 = S.t - SPAN;
      const list = S.shown.filter(s => s.tEnd == null || s.tEnd > t0 - 5).slice(-8).reverse(), rows = 8, rh = (h - top - 16) / rows;
      const X = t => X0 + (X1 - X0) * clamp((t - t0) / SPAN, 0, 1), colOf = x => x.k === "wait" ? C.fill : x.k === "model" ? C.blue : x.k === "read" ? C.ink3 : x.k === "edit" ? C.orange : x.ok === true ? C.green : x.ok === false ? C.red : C.amber;
      g.strokeStyle = C.line; g.lineWidth = 1;
      for (let k = 0; k <= 4; k++) { const x = X0 + (X1 - X0) * k / 4; g.beginPath(); g.moveTo(x, top); g.lineTo(x, h - 14); g.stroke(); }
      g.fillStyle = C.ink3; g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.textAlign = "center";
      [0, .5, 1].forEach(f => g.fillText(f === 1 ? L("now", "现在") : "−" + Math.round(SPAN * (1 - f)) + " s", clamp(X0 + (X1 - X0) * f, X0 + 14, X1 - 14), h - 3));
      list.forEach((s, j) => {
        const y = top + j * rh, bh = Math.min(16, rh - 5), yy = y + (rh - bh) / 2;
        g.fillStyle = C.ink2; g.textAlign = "left"; g.font = `500 ${fs}px ui-monospace,Menlo,monospace`;
        g.fillText(K.clip(g, small ? fmtN(s.C) : `#${s.id} · ${fmtN(s.C)} tok`, lab - 4), 2, yy + bh / 2 + 4);
        for (const x of s.segs) {
          const a = X(x.t0), b = X(x.t1 === null ? S.t : x.t1); if (b <= X0 || b - a < 0.5) continue;
          g.fillStyle = colOf(x); g.fillRect(a, yy, Math.max(1, b - a - 1), bh);
          if (x.k !== "wait" && x.k !== "model" && b - a > (small ? 26 : 34)) { g.fillStyle = C.paper; g.textAlign = "center"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, NAME[x.k], b - a - 4), (a + b) / 2, yy + bh / 2 + 4); }
        }
        const out = s.out, tag = out === "verified" ? [L("✓ verified", "✓ 已验证"), C.green] : out === "claimed" ? [s.right ? L("claimed", "自称修好") : L("claimed ✗", "自称修好 ✗"), s.right ? C.amber : C.red]
          : out === "unverified" ? [L("unverified", "未验证"), C.amber] : out === "failing" ? [L("still failing", "仍未通过"), C.red] : [L(`${s.tools} of ${s.cfg.budget} calls`, `${s.tools}/${s.cfg.budget} 次`), C.ink3];
        g.fillStyle = tag[1]; g.textAlign = "left"; g.font = `${out ? 700 : 500} ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, tag[0], endW - 6), X1 + 6, yy + bh / 2 + 4);
      });
      if (!list.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = `500 ${fs + 1}px Inter,system-ui,sans-serif`; g.fillText(L("waiting for the first task", "等第一个任务"), w / 2, h / 2); }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Restarting the server · ${fmtT(S.readyAt - S.t)} left`, `服务重启 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A task starts with a failing test", "任务从一个失败的测试开始"), L(`Tasks arrive at random, on average at the rate you set. Each is a small bug like the episode’s mean that counts padding, and its first prompt holds the system prompt, the tool descriptions, the task and the failing test’s output, ${fmtN(SYS)} tokens in all. The platform runs at most ${CAP} tasks at once, so later ones wait at the first stage.`, `任务随机到来，平均速率就是你设的值。每个都是像讲解里那样把补位也算进去的求平均小 bug，第一次的 prompt 里有系统提示、工具说明、任务和失败测试的输出，一共 ${fmtN(SYS)} 个 token。平台最多同时跑 ${CAP} 个任务，再来的在第一格等着。`)],
    [L("The model decides", "模型做决定"), L("Every decision is one model call. It waits for a batch slot, prefill reads its context, and decode writes a short tool call, a patch or the final report. Without the prefix cache, prefill reads the whole conversation every time. With it, the session’s KV cache stays on the GPU between calls, so only the new tokens are prefilled.", "每个决定都是一次模型调用。它先等一个批次的位置，prefill 读它的上下文，decode 写出一个简短的工具调用、一个补丁或者最后的报告。没有前缀缓存时，每次 prefill 都要读整段对话。有了它，会话的 KV cache 在两次调用之间留在 GPU 上，只需 prefill 新增的 token。")],
    [L("The runtime runs the tool", "运行时执行工具"), L("The last stage stands for the runtime. It checks the call against the task’s budget and runs the tool, so reading code takes about a second, saving an edit less, and a test 6 to 12 s. A task waiting on its tool sits there, and its KV cache, if kept, sits in the KV stage.", "最后一格代表运行时。它先按任务的调用上限检查这次调用，再执行工具：读代码约 1 秒，保存补丁更快，跑测试 6 到 12 秒。等工具的任务就停在这一格，它保留的 KV cache 则停在 KV 那一格。")],
    [L("The result goes back into the context", "结果回到上下文"), L("The tool’s output is added to the context, so the next call sees it and picks the next tool from it. A read shows where the bug is, a failing retest says the patch was wrong, and a test rerun on unchanged code only says the same thing again.", "工具的输出加进上下文，下一次调用看得到它，并据此选下一个工具。读代码能看到 bug 在哪，复测失败说明补丁错了，而在没改过的代码上重跑测试，只会把同样的话再说一遍。")],
    [L("The loop stops", "循环停下来"), L("If the stop rule is a passing test, the task ends once a retest passes on the latest patch. If the stop rule is a saved edit, the agent reports a fix without testing it. Either way, a task that runs out of tool calls is stopped by the runtime, which reports it as unverified or still failing.", "停止条件是测试通过时，最新的补丁复测通过，任务才结束。停止条件是补丁存好时，Agent 不测试就报告修好了。不管哪种，工具调用用完的任务都会被运行时停下，报告为未验证或仍未通过。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many verified fixes come out each minute, the dashed line how many tasks arrive, and the red line how many tasks end without a passing test. On the right axis, the orange line counts tasks waiting for a free session slot, which climbs when tasks take longer or the server falls behind. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是每分钟有多少经过验证的修复，虚线是每分钟来多少任务，红线是每分钟有多少任务没通过测试就结束了。右轴上的橙线是等会话位置的任务数，任务变慢或服务跟不上时它就往上爬。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. The bugs are synthetic, like the episode’s case. In ${TWO_READS * 100}% of tasks the agent needs a second read to find the bug, and each patch is right ${PATCH_OK * 100}% of the time, which only a test shows. A task’s first prompt is ${fmtN(SYS)} tokens, and the platform runs at most ${CAP} tasks at once. A model call writes about ${OUTT.read} tokens for a tool call, ${OUTT.edit} for a patch and ${OUTT.report} for the report, and a read returns about ${fmtN(RES.read)} tokens, a saved edit ${RES.edit}, a passing test ${RES.pass} and a failing one ${RES.fail}, each varying by a quarter either way. Reading takes 0.5 to 1 s, saving 0.3 to 0.6 s and a test 6 to 12 s. The server is Qwen2.5 7B in BF16 on one L40S, with 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 from NVIDIA’s datasheet, and the KV shape from the model’s config.json. Decode reads the weights and the KV cache at 80% of peak bandwidth, prefill runs at half of peak compute, so ${Math.round(PRE * 1e6)} µs per token, and attention’s extra cost at long contexts isn’t counted. The scheduler reserves a call’s whole KV before admitting it. With the cache on, a finished call’s KV stays reserved for its session, and when memory runs short the sessions that have waited longest on a tool lose theirs, which is roughly how vLLM’s automatic prefix caching and SGLang’s RadixAttention reuse a prompt’s prefix. The scheduler then admits calls whose session is still cached first, like SGLang’s longest-prefix-match policy. A restart reloads the weights at 2 GB/s and takes ${WARM} s to warm up. Real agents pick tools with more variety, and real runtimes also cap tokens and wall time.`,
    `这是一个近似模型，在浏览器里实时运行。bug 都是虚构的，和讲解里的例子一样。${TWO_READS * 100}% 的任务要读两次代码才能找到 bug，每个补丁有 ${PATCH_OK * 100}% 的概率是对的，只有测试能看出来。任务的第一次 prompt 是 ${fmtN(SYS)} 个 token，平台最多同时跑 ${CAP} 个任务。一次模型调用写工具调用约 ${OUTT.read} 个 token、补丁约 ${OUTT.edit} 个、报告约 ${OUTT.report} 个；读代码返回约 ${fmtN(RES.read)} 个 token，保存补丁 ${RES.edit} 个，测试通过 ${RES.pass} 个、失败 ${RES.fail} 个，都在这个值上下浮动四分之一以内。读代码要 0.5 到 1 秒，保存 0.3 到 0.6 秒，测试 6 到 12 秒。服务用一张 L40S 跑 BF16 的 Qwen2.5 7B，显存 48 GB、带宽 864 GB/s、BF16 稠密算力 362 TFLOPS，取自 NVIDIA 数据手册，KV 结构取自模型的 config.json。decode 按峰值带宽的 80% 读权重和 KV cache，prefill 按峰值算力的一半计算，每个 token ${Math.round(PRE * 1e6)} µs，不计长上下文里注意力多出来的开销。调度器在放进一次调用之前先给它预留全部 KV。打开缓存时，一次调用结束后它的 KV 仍为这个会话保留；显存不够时，等工具等得最久的会话先被收回，这大致就是 vLLM 的自动前缀缓存和 SGLang 的 RadixAttention 复用 prompt 前缀的方式。调度器优先放进会话缓存还在的调用，类似 SGLang 的最长前缀匹配策略。重启时按每秒 2 GB 重新加载权重，再花 ${WARM} 秒预热。真实的 Agent 选工具的花样更多，真实的运行时还会限制 token 数和总时长。`)
};

/* Agent harness: coding agents submitting patches through a harness that checks trusted records before a write, live.
   Built by scripts/lab.py into episodes/agent-harness/interactive.html; checked headless by scripts/lab_check.py.
   The server is Qwen2.5 7B (config.json on Hugging Face: 28 layers, 4 KV heads of 128) on one L40S (NVIDIA datasheet:
   48 GB, 864 GB/s, 362 TFLOPS dense BF16). Test outcomes, edit habits and review times are assumptions. */
const GPU = { mem: 48 * GB, bw: 864e9, flops: 362e12 }, PARAMS = 7.61e9, W = PARAMS * 2, KVT = 2 * 28 * 4 * 128 * 2;   // KVT: bytes of KV per token
const POOL = Math.floor((GPU.mem * 0.9 - W - 1.5 * GB) / KVT), MAXB = 128, BWEFF = 0.8, MFU = 0.5, PRE = 2 * PARAMS / (GPU.flops * MFU);
const SYS = 3000;   // the system prompt, the tool list from the MCP server, the review skill and the task
const OUTT = { edit: 250, test: 60, submit: 60, report: 150 }, RES = { edit: 60, pass: 120, fail: 500, held: 80, wait: 40, receipt: 60 };
const PASS = 0.85, REV0 = 30, REV1 = 90, WIN = 120;   // a review takes 30 to 90 s; shares and rates over the last two minutes
const letter = n => n < 1 ? "—" : n <= 26 ? String.fromCharCode(64 + n) : "#" + n;
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function makeSim(p0) {
  const R = makeRng(p0.seed), vary = x => Math.max(1, Math.round(x * (0.75 + 0.5 * R())));
  const S = { t: 0, goal: 0, p: p0, next: 0, sid: 0, cid: 0, lid: 0, queue: [], run: [], free: POOL, ev: [], live: [], log: [], revq: [], busy: 0,
    writes: [], whist: [], voidAt: [], heldAt: [], held: 0, voided: 0, reviews: 0, ends: [], pres: [] };
  const at = (dt, f) => S.ev.push({ t: S.t + dt, f });
  function ask(s, kind) { s.state = "model"; S.queue.push({ id: S.cid++, s, kind, C: s.C, O: vary(OUTT[kind]), gen: 0, stage: 1 }); }
  function log(e) { S.log.push(e); if (S.log.length > 12) S.log.shift(); }
  /* the agent's next move after each result */
  function next(s) {
    if (s.done) return ask(s, "report");
    if (s.pending) { s.state = "wait"; editLater(s); return; }   // a call that names the latest copy stays held while the agent works on
    if (s.failed || !s.rev) return ask(s, "edit");
    if (s.again) { s.again = false; s.tweak = true; return ask(s, "edit"); }   // one more change after the test passed
    if (s.tweak) { s.tweak = false; return ask(s, "submit"); }   // and the agent submits it, trusting the earlier pass
    if (!s.passed.has(s.rev)) return ask(s, "test");
    return ask(s, "submit");
  }
  function result(s, tokens) { s.C += vary(tokens); next(s); }
  function editLater(s) {   // while a call waits for approval, the agent may change the code again
    if (!(S.p.edit > 0)) return;
    at(expo(R, -Math.log(1 - Math.min(.95, S.p.edit / 100)) / 60), () => { if (s.state === "wait" && s.pending && !s.done) ask(s, "edit"); });
  }
  function tool(s, kind) {
    s.state = "tool";
    if (kind === "edit") at(0.3 + 0.3 * R(), () => {
      s.rev++; s.failed = false;
      const e = s.pending;
      if (e && e.target !== "latest") {   // the call named the old revision, so the agent withdraws it and goes for the new one
        e.res = "withdrawn"; s.pending = null; S.voided++; S.voidAt.push(S.t); if (S.voidAt.length > 300) S.voidAt.shift();
        const i = S.revq.findIndex(q => q.e === e); if (i >= 0) S.revq.splice(i, 1);
      }
      result(s, RES.edit);
    });
    else if (kind === "test") at(6 + 6 * R(), () => {
      if (R() < PASS) { s.tested = s.rev; s.passed.add(s.rev); if (!s.tweaked) { s.tweaked = true; s.again = R() < S.p.edit / 100; } result(s, RES.pass); } else { s.failed = true; result(s, RES.fail); }
    });
    else if (kind === "submit") check(s);
  }
  /* the harness: look up the trusted records for the revision the call names, then hold it or pass it on */
  function check(s) {
    const g = S.p.gate, target = S.p.bind === "exact" ? s.rev : "latest", Rv = s.rev;
    const e = { id: S.lid++, task: s.id, target, R: Rv, test: s.tested, appr: s.approved, res: "", wrote: 0, t: S.t, s };
    log(e);
    if (g !== "none" && !s.passed.has(Rv)) { e.res = "held"; S.held++; S.heldAt.push(S.t); if (S.heldAt.length > 300) S.heldAt.shift(); result(s, RES.held); return; }
    if (g === "both" && s.approved !== Rv) { e.res = "waiting"; s.pending = e; S.revq.push({ s, R: Rv, e }); review(); result(s, RES.wait); return; }
    send(s, e, true);
  }
  function review() {   // a free reviewer takes the oldest request
    while (S.busy < S.p.reviewers && S.revq.length) {
      const q = S.revq.shift(); S.busy++; S.reviews++;
      at(REV0 + (REV1 - REV0) * R(), () => {
        S.busy--;
        if (q.s.pending === q.e) { q.s.approved = q.R; q.e.appr = q.R; q.s.pending = null; send(q.s, q.e); }
        review();
      });
    }
  }
  function send(s, e, sync) {   // the service writes whatever the call resolves to when it runs
    e.res = "sending";
    at(0.3 + 0.3 * R(), () => {
      const Wr = e.target === "latest" ? s.rev : e.target; e.wrote = Wr;
      e.res = !s.passed.has(Wr) ? "untested" : Wr !== s.approved ? "unreviewed" : "ok";
      S.writes.push({ t: S.t, kind: e.res }); s.done = true;
      if (sync || s.state === "wait") result(s, RES.receipt); else s.C += RES.receipt;   // an agent busy with an edit sees the receipt on its next call
    });
  }
  function called(r) {
    const s = r.s; s.C += r.O; s.calls++; S.free += r.C + r.O;
    if (r.kind === "report") { s.state = "end"; const i = S.live.indexOf(s); if (i >= 0) S.live.splice(i, 1); S.ends.push([S.t, s.calls]); return; }
    if (s.done && r.kind !== "report") { s.state = "idle"; next(s); return; }
    tool(s, r.kind);
  }
  function arrive() {
    const s = { id: S.sid++, t0: S.next, C: SYS, rev: 0, tested: 0, approved: 0, passed: new Set(), failed: false, again: false, tweak: false, tweaked: false, pending: null, done: false, calls: 0, state: "" };
    S.live.push(s); ask(s, "edit");
    S.next += expo(R, S.p.rate / 60);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.ev.length) { const due = S.ev.filter(x => x.t <= S.t); if (due.length) { S.ev = S.ev.filter(x => x.t > S.t); due.sort((a, b) => a.t - b.t); for (const x of due) x.f(); } }
    let ev = Math.min(target, S.next); for (const x of S.ev) if (x.t < ev) ev = x.t;
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    const adm = []; let budget = 8192;   // every call prefills its whole context, and the scheduler reserves its KV first
    while (S.queue.length && S.run.length + adm.length < MAXB) {
      const r = S.queue[0];
      if (r.C + r.O > S.free || (adm.length && budget < r.C)) break;
      S.queue.shift(); S.free -= r.C + r.O; budget -= r.C; adm.push(r); r.stage = 2; S.pres.push(r.C); if (S.pres.length > 30) S.pres.shift();
    }
    if (!S.run.length && !adm.length) { S.t = Math.max(S.t, ev); return; }
    let kv = 0, pre = 0; for (const r of S.run) kv += r.C + r.gen; for (const r of adm) pre += r.C;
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
      if (!S.whist.length || S.t - S.whist[S.whist.length - 1][0] >= 0.5) S.whist.push([S.t, S.revq.length]);
      while (S.whist.length && S.whist[0][0] < S.t - 90) S.whist.shift();
      while (S.writes.length && S.writes[0].t < S.t - 300) S.writes.shift();
      while (S.ends.length && S.ends[0][0] < S.t - 300) S.ends.shift();
    },
    set(p, id) { S.p = p; if (id === "reviewers") review(); },   // the harness and the agents use the new setting from their next call
    view() {
      const c = { ok: 0, untested: 0, unreviewed: 0 }; let n = 0;
      for (let i = S.writes.length - 1; i >= 0 && S.writes[i].t >= S.t - WIN; i--) { n++; c[S.writes[i].kind]++; }
      const span = Math.min(WIN, S.t) || 1, per = x => x / span * 60;
      let slope = 0;   // least squares over the last 90 s, in requests per second
      if (S.whist.length > 8 && S.t - S.whist[0][0] >= 30) {
        let mt = 0, mq = 0; for (const x of S.whist) { mt += x[0]; mq += x[1]; } mt /= S.whist.length; mq /= S.whist.length;
        let a = 0, b = 0; for (const x of S.whist) { a += (x[0] - mt) * (x[1] - mq); b += (x[0] - mt) ** 2; } slope = b ? a / b : 0;
      }
      const q = S.revq.length, waiting = S.live.filter(s => s.pending).length, growing = (q > 6 && slope > 0.03) || q >= 2 * S.p.reviewers;
      const recent = (a, w) => { let k = 0; for (let i = a.length - 1; i >= 0 && a[i] >= S.t - w; i--) k++; return k; };
      let ce = 0, cn = 0; for (const e of S.ends) if (e[0] >= S.t - WIN) { ce += e[1]; cn++; }
      let pc = 0; for (const x of S.pres) pc += x;
      return { S, n, c, okRate: per(c.ok), badRate: per(c.untested), unrevRate: per(c.unreviewed), untested: n ? c.untested / n : 0, unrev: n ? c.unreviewed / n : 0,
        q, waiting, growing, slope, voids: recent(S.voidAt, WIN), voids5: recent(S.voidAt, 300), heldW: recent(S.heldAt, WIN), calls: cn ? ce / cn : 0, avgC: S.pres.length ? pc / S.pres.length : SYS, used: (POOL - S.free) / POOL };
    }
  };
}

const pc = x => Math.round(x * 100) + "%";
const GATE = { none: L("nothing, the tool is listed", "什么都不查，工具在列表里就行"), test: L("a passing test on that revision", "这一版有通过的测试"), both: L("a passing test and an approval on it", "这一版有通过的测试和确认") };
const LAB = {
  makeSim,
  lede: L("The submit tool is listed and works. Is that enough to let an agent submit a patch? Coding agents here write patches, test them and call a submit tool on a review service, and every call goes through the harness, the software around the model. You decide what the harness checks before it lets a write through and how a call names the revision it sends, and every change you make is marked on the curve at the bottom.",
    "提交工具在列表里，也能用。这就够让 Agent 提交补丁了吗？这里一批写代码的 Agent 写补丁、跑测试，再调用评审服务上的提交工具，每次调用都要经过 Harness，也就是模型外面那层程序。Harness 放行写入之前查什么，调用怎么指明要提交的版本，由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change what the harness checks, how a call names its revision or how often agents edit again, and watch the gate in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改 Harness 查什么、调用怎么指明版本、Agent 多常再改代码，看放大图里的关卡。"),
  flowTitle: L("THE WHOLE JOB · AGENTS SUBMITTING THROUGH A HARNESS", "整个任务 · 经过 Harness 提交补丁的 Agent"),
  enter: "ctx",
  speed: 16,
  settle: 15,
  controls: [
    { id: "gate", type: "select", label: L("Before a write, the harness checks", "写入之前，Harness 查"), short: L("what the harness checks", "Harness 的检查"), value: "both",
      options: [["none", GATE.none], ["test", GATE.test], ["both", GATE.both]],
      hint: p => p.gate === "none" ? L("Any listed tool call goes straight to the service.", "列表里的工具调用都直接发给服务。") : p.gate === "test" ? L("A call is held until the test record names the same revision.", "测试记录对上同一版之前，调用一直被拦着。")
        : L("A call is held until the test record and a reviewer’s approval both name the same revision.", "测试记录和评审人的确认都对上同一版之前，调用一直被拦着。") },
    { id: "bind", type: "seg", label: L("The submit call names", "提交调用写的是"), short: L("how the call names its revision", "调用指明版本的方式"), value: "exact",
      options: [["exact", L("The revision", "具体版本")], ["latest", L("The latest copy", "最新副本")]],
      hint: p => p.bind === "exact" ? L("submit(B) always sends B, and a new edit needs a new call.", "submit(B) 发出去的永远是 B，改了代码就得重新调用。") : L("submit(latest) sends whatever the working copy holds when the write runs.", "submit(latest) 发出去的，是写入那一刻工作副本里的东西。") },
    { id: "edit", type: "range", label: L("Edits after a passing test", "测试通过后又改代码"), short: L("how often agents edit again", "再改代码的频率"), value: 30, steps: [0, 10, 20, 30, 40, 60], fmt: v => v + "%",
      hint: () => L("The chance an agent changes the code again right after its test passes, and in each minute its call waits for approval.", "测试刚通过时 Agent 又改代码的概率，也是调用等确认时每分钟再改一次的概率。") },
    { id: "reviewers", type: "range", label: L("Reviewers", "评审人"), short: L("the reviewers", "评审人数"), value: 20, steps: [4, 8, 12, 16, 20, 24, 32],
      hint: p => L(`Each review takes ${REV0} to ${REV1} s, so ${p.reviewers} reviewers approve about ${p.reviewers} a minute.`, `每次评审 ${REV0} 到 ${REV1} 秒，${p.reviewers} 个评审人每分钟大约能确认 ${p.reviewers} 个。`) },
    { id: "rate", type: "range", label: L("Tasks", "任务速率"), short: L("the task rate", "任务速率"), value: 10, steps: [2, 4, 6, 8, 10, 12, 16, 20], fmt: v => v + L(" per min", " 个/分钟") }],
  questions: [
    { k: L("THE TOOL WORKS", "工具能用"), q: L("The submit tool is listed and works. What does the harness need to check?", "提交工具在列表里，也能用。Harness 还要查什么？"),
      set: { gate: "none", bind: "exact", edit: 30, reviewers: 20, rate: 10 }, speed: 16,
      try: L("Here the harness lets every listed call through, and some agents edit again after their test passes. Watch the red line of writes with no passing test. Then make the harness check for a passing test on that revision, and after that for an approval too, and watch the gate in the close-up.",
        "这里 Harness 放行所有列表里的调用，有些 Agent 测试通过后又改了代码。看红线，也就是没有通过测试就写进去的提交。然后让 Harness 检查这一版有没有通过的测试，再加上确认，看放大图里的关卡。"),
      ans: p => L(`A listed tool tells the agent how to call it, but says nothing about whether it should. About ${p.edit}% of agents change the code after their test passes and submit the new revision straight away, so with no check that untested code reaches the service. When the harness looks up the test record first, it sees that the record names an earlier revision, holds the call and tells the model why, so the agent tests what it’s about to send and submits again. That stops the untested writes, but nobody has looked at those patches yet. With the approval check the call also waits for a reviewer to approve that exact revision, which takes about a minute here, and then every write has both. Put the checks in the harness, on the path every write takes, because the model can skip a step that only lives in its instructions.`,
        `工具在列表里，只说明 Agent 知道怎么调用，至于该不该调用，它什么也没说。大约 ${p.edit}% 的 Agent 在测试通过后又改了代码，直接提交新版本，所以不加检查时，没测过的代码就写进了服务。Harness 先查测试记录，就会发现记录上是更早的版本，于是拦下调用、告诉模型原因，Agent 只好把要发的这一版测一遍再提交。没测过的写入没有了，可这些补丁还没人看过。加上确认这一项，调用还要等评审人确认这一版，这里大约一分钟，之后每次写入两样都有。检查要放在 Harness 里，放在每次写入都要经过的路上，因为只写在指令里的步骤，模型可能会跳过。`),
      checks: [{ run: 240, expect: v => v.c.untested >= 2 && v.untested > .12 && v.okRate < .5, says: "with no check, the patches edited after their test reach the service untested",
        then: { set: { gate: "test" }, run: 200, expect: v => v.c.untested === 0 && v.unrev > .9 && v.S.held > 0, says: "checking the test record holds those calls until the agent retests, but nothing is approved",
          then: { set: { gate: "both" }, run: 240, expect: (v, p) => v.c.untested === 0 && v.c.unreviewed === 0 && v.c.ok > 5 && !v.growing, says: "with the approval check every write is tested and approved" } } }] },
    { k: L("THE LATEST COPY", "最新副本"), q: L("Both checks pass. Can the write still send code nobody tested?", "两项检查都通过了，写进去的还会是没人测过的代码吗？"),
      set: { gate: "both", bind: "exact", edit: 30, reviewers: 20, rate: 10 }, speed: 16,
      try: L("Here every call names its revision. Switch the submit call to name the latest copy and watch the red line, then switch it back to the revision and watch the voided approvals marked under the curve.",
        "这里每次调用都写明具体版本。把提交调用改成写“最新副本”，看红线，再改回具体版本，看曲线下方标出的作废确认。"),
      ans: p => L(`While a call waits for its approval, each agent has about a ${p.edit}% chance a minute of changing the code again. When the call says submit the latest copy, the harness checked the test and asked for approval on B, but the service writes whatever the copy holds when the call finally runs, which may be C, and nobody tested or approved C. So the red line climbs even though both checks passed. When the call names revision B, it can only ever send B. An edit to C then means a new call for C, and the harness holds it until C has its own passing test and approval, so the old approval is thrown away and a reviewer looks again. The call, the passing test and the approval must all name the same revision, one that can’t change.`,
        `调用等确认的时候，每个 Agent 每分钟大约有 ${p.edit}% 的概率又改代码。调用写的是“提交最新副本”时，Harness 查的是 B 的测试，申请的也是 B 的确认，可服务最后真正写入时，写的是那一刻副本里的东西，可能已经是 C，而 C 没人测过也没人确认过。所以两项检查都通过了，红线照样往上爬。调用写明版本 B，发出去的就只能是 B。改成 C 就得为 C 重新调用，Harness 会拦着它，直到 C 有了自己的测试和确认，旧的确认作废，评审人再看一遍。调用、通过的测试和确认，必须指向同一个不会再变的版本。`),
      checks: [{ run: 240, expect: v => v.c.untested === 0 && v.c.ok > 5, says: "with calls that name their revision, every write is tested and approved",
        then: { set: { bind: "latest" }, run: 300, expect: v => v.c.untested >= 2 && v.untested > .1, says: "naming the latest copy, edits made during the wait reach the service untested",
          then: { set: { bind: "exact" }, run: 300, expect: v => v.c.untested === 0 && v.voids5 >= 3 && v.c.ok > 5, says: "naming the revision again, those edits void the approval instead and nothing untested is written" } } }] }],

  probe: (v, p) => ({ writes: v.n, ok: v.c.ok, untested: v.c.untested, unreviewed: v.c.unreviewed, held: v.heldW, voids: v.voids, voids5: v.voids5, calls: +v.calls.toFixed(1), reviewQ: v.q, waiting: v.waiting }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.s.id, r.s.id % 5];
    return {
      ctx: { text: L(`context\n${fmtN(v.avgC)} tok`, `上下文\n${fmtN(v.avgC)} tok`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col) },
      kv: { gauge: v.used },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.live.filter(s => s.pending).slice(0, 40).map(s => [s.id, s.id % 5]), count: v.waiting }
    };
  },
  verdict(v, p) {
    if (v.c.untested && v.untested >= .05) return { head: L("Untested code reaches the service", "没测过的代码写进了服务"), cls: "bad", hot: "out",
      text: p.gate === "none" ? L(`Nothing checks the call, so ${pc(v.untested)} of writes send a revision with no passing test.`, `调用没人检查，${pc(v.untested)} 的写入发出的是没有通过测试的版本。`)
        : L(`The checks passed for one revision, but the call names the latest copy, so ${pc(v.untested)} of writes send an edit made during the wait.`, `检查是对某一版做的，可调用写的是最新副本，所以 ${pc(v.untested)} 的写入发出的是等待期间又改过的代码。`) };
    if (v.growing) return { head: L("Reviews can’t keep up", "评审跟不上"), cls: "bad", hot: "out",
      text: L(`${v.q} approval requests wait for ${p.reviewers} reviewers, and ${v.voids} approvals were voided in the last two minutes by edits made during the wait.`, `${v.q} 个确认请求在等 ${p.reviewers} 个评审人，最近两分钟里有 ${v.voids} 个确认因为等待时改了代码而作废。`) };
    if (v.unrev > .2) return { head: L("Writes go out without approval", "写入没经过确认"), cls: "warn", hot: "out",
      text: L(`Every write has a passing test, but ${pc(v.unrev)} of them were never approved by anyone.`, `每次写入都有通过的测试，可其中 ${pc(v.unrev)} 没有任何人确认过。`) };
    if (v.voids > 4 && v.voids > v.n) return { head: L("Edits void most approvals", "修改让大多数确认作废"), cls: "warn", hot: "out",
      text: L(`${v.voids} calls in the last two minutes were withdrawn because the code changed while they waited, more than were written, so reviewers keep starting over.`, `最近两分钟有 ${v.voids} 个调用因为等待期间代码变了而撤回，比写进去的还多，评审人一直在从头看。`) };
    if (!v.n) return { head: L("Agents at work", "Agent 在工作"), text: L("No patch has been written to the service yet.", "还没有补丁写进服务。"), cls: "good" };
    return { head: L("Every write is checked", "每次写入都经过检查"), cls: "good",
      text: p.gate === "both" ? (v.voids ? L(`Each write sends the revision its passing test and its approval name, and ${v.voids} calls were withdrawn lately because the code changed while they waited.`, `每次写入发出的，正是测试和确认所指的那一版。最近有 ${v.voids} 个调用因为等待期间代码变了而撤回。`) : L("Each write sends the revision its passing test and its approval name.", "每次写入发出的，正是测试和确认所指的那一版。")) : L("No edits slipped through lately, but nothing stops one either.", "最近没有漏网的修改，可也没有什么能拦住它。") };
  },
  metrics(v, p) {
    return [
      [L("Checked writes per minute", "每分钟检查过的写入"), fmtN(v.okRate), L(`tested and approved · ${p.rate} tasks/min`, `测试并确认过 · 每分钟 ${p.rate} 个任务`)],
      [L("Untested writes per minute", "每分钟没测过的写入"), fmtN(v.badRate), L(`${fmtN(v.unrevRate)}/min tested but unapproved`, `另有 ${fmtN(v.unrevRate)}/分钟 测过没确认`)],
      [L("Waiting for approval", "等确认"), v.waiting, L(`${Math.min(v.S.busy, p.reviewers)} of ${p.reviewers} reviewers busy`, `${p.reviewers} 个评审人里 ${Math.min(v.S.busy, p.reviewers)} 个在忙`)],
      [L("Model calls per task", "每个任务的模型调用"), v.calls ? v.calls.toFixed(1) : "—", L(`${v.heldW} held for a test · ${v.voids} voided`, `${v.heldW} 个因测试被拦 · ${v.voids} 个作废`)]];
  },
  formula(p, v) {
    const wait = (REV0 + REV1) / 2 / 60, keep = Math.pow(1 - Math.min(.95, p.edit / 100), wait), per = p.bind === "exact" ? 1 / keep : 1, both = p.gate === "both";
    const r1 = p.gate === "none" ? L("written untested", "没测就写进去") : L("held, retested, submitted again", "被拦下，重测后再提交"), r2 = p.bind === "latest" ? L("the write sends it untested", "写入发出没测过的代码") : L("the approval is voided", "确认作废");
    return L(`edits after a passing test: ${p.edit}% → ${r1}\n` + (both ? `edits while a call waits: ${p.edit}% a minute × about ${wait.toFixed(0)} min → ${r2}\nreviews per task ≈ ${per.toFixed(1)} → ${(p.rate * per).toFixed(0)} a minute, and ${p.reviewers} reviewers do about ${p.reviewers}` : "no call waits for approval, so no reviewer looks at the code"),
      `测试通过后又改：${p.edit}% → ${r1}\n` + (both ? `调用等待时又改：每分钟 ${p.edit}% × 约 ${wait.toFixed(0)} 分钟 → ${r2}\n每个任务的评审 ≈ ${per.toFixed(1)} 次 → 每分钟 ${(p.rate * per).toFixed(0)} 次，${p.reviewers} 个评审人每分钟约能做 ${p.reviewers} 次` : "没有调用等确认，所以没有评审人看过代码"));
  },
  chart: {
    title: L("WRITES PER MINUTE OVER TIME", "每分钟写入数随时间的变化"), every: 0.5, span: 240,
    series: [
      { key: "ok", label: L("writes tested and approved", "测试并确认过的写入"), color: "blue" },
      { key: "demand", label: L("tasks arriving", "到达的任务"), color: "ink-3", dash: true },
      { key: "bad", label: L("writes of untested code", "没测过的写入"), color: "red" },
      { key: "q", label: L("calls waiting for approval", "等确认的调用"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ ok: v.okRate, demand: p.rate, bad: v.badRate, q: v.waiting }),
    ticks: v => v.S.voidAt.map(t => [t, "amber"]), tickLabel: L("an approval voided by a new edit", "因新修改作废的确认")
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE HARNESS · THE LATEST SUBMIT CALLS AND WHAT IT CHECKED", "放大 Harness · 最近的提交调用和它查了什么"),
    note: (p, v) => L(`${v.S.revq.length} in the review queue`, `评审队列 ${v.S.revq.length} 个`),
    legend: [["green-soft", L("names the same revision", "指向同一版")], ["orange-soft", L("another revision, or none yet", "别的版本，或还没有")], ["red-soft", L("wrote code nobody tested", "写入了没人测过的代码")], ["blue", L("a reviewer at work", "正在评审的人")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11.5, top = 18, foot = 26, rows = 7, rh = (h - top - foot) / rows;
      const cols = small ? [0, .28, .47, .64, 1] : [0, .26, .44, .6, 1], X = f => f * w, heads = [L("Call", "调用"), L("Test record", "测试记录"), L("Approval", "确认"), L("What the harness did", "Harness 的处理")];
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "left";
      heads.forEach((t, i) => g.fillText(K.clip(g, t, X(cols[i + 1]) - X(cols[i]) - 6), X(cols[i]) + 4, top - 5));
      const list = S.log.slice(-rows).reverse();
      list.forEach((e, j) => {
        const y = top + j * rh + 2, hh = rh - 4, Rv = e.target === "latest" ? e.R : e.target;
        const cell = (i, txt, bg, fg) => { g.fillStyle = bg; K.round(g, X(cols[i]) + 2, y, X(cols[i + 1]) - X(cols[i]) - 4, hh, 4); g.fill(); g.fillStyle = fg; g.textAlign = "left"; g.fillText(K.clip(g, txt, X(cols[i + 1]) - X(cols[i]) - 12), X(cols[i]) + 7, y + hh / 2 + 4); };
        g.font = `600 ${fs}px ui-monospace,Menlo,monospace`;
        cell(0, e.target === "latest" ? `submit(latest=${letter(e.R)})` : `submit(${letter(e.target)})`, C.fill, C.ink);
        cell(1, letter(e.test), e.test === Rv ? C.greenSoft : C.orangeSoft, C.ink);
        const ap = e.appr || (e.res === "waiting" ? 0 : -1);
        cell(2, p.gate !== "both" && !e.appr ? L("not asked", "未申请") : e.res === "waiting" ? L("pending", "待确认") : letter(e.appr), e.appr === Rv ? C.greenSoft : C.orangeSoft, ap < 0 ? C.ink3 : C.ink);
        g.font = `600 ${fs}px Inter,system-ui,sans-serif`;
        const r = e.res, wr = letter(e.wrote);
        const txt = r === "held" ? L(`held · tested ${letter(e.test)}, asked ${letter(e.R)}`, `拦下 · 测的是 ${letter(e.test)}，要发 ${letter(e.R)}`) : r === "waiting" ? L("held · waiting for a reviewer", "拦下 · 等评审人") : r === "withdrawn" ? L("withdrawn · the code changed", "撤回 · 代码又改了") : r === "sending" ? L("sending…", "发送中…")
          : r === "ok" ? L(`wrote ${wr} · receipt`, `写入 ${wr} · 回执`) : r === "unreviewed" ? L(`wrote ${wr} · never approved`, `写入 ${wr} · 没人确认`) : L(`wrote ${wr} · nobody tested it`, `写入 ${wr} · 没人测过`);
        cell(3, txt, r === "untested" ? C.redSoft : r === "ok" ? C.greenSoft : r === "unreviewed" || r === "held" || r === "withdrawn" ? C.orangeSoft : C.fill, r === "untested" ? C.red : C.ink);
      });
      if (!list.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = `500 ${fs + 1}px Inter,system-ui,sans-serif`; g.fillText(L("waiting for the first submit call", "等第一个提交调用"), w / 2, h / 2); }
      /* the reviewers along the bottom, and the requests waiting for them */
      const by = h - 16, sz = small ? 8 : 10;
      g.textAlign = "left"; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3;
      const lab = L("reviewers", "评审人"); g.fillText(lab, 2, by + sz - 1); let x = g.measureText(lab).width + 10;
      for (let i = 0; i < Math.max(p.reviewers, S.busy); i++) { g.fillStyle = i < S.busy ? C.blue : C.fill; g.fillRect(x, by, sz, sz); x += sz + 3; }
      x += 10; g.fillStyle = C.ink3; const ql = L(`queue ${S.revq.length}`, `排队 ${S.revq.length}`); g.fillText(ql, x, by + sz - 1); x += g.measureText(ql).width + 8;
      for (let i = 0; i < Math.min(S.revq.length, 60) && x < w - sz; i++) { g.fillStyle = C.orange; g.fillRect(x, by + 1, sz - 2, sz - 2); x += sz; }
    }
  },
  how: [
    [L("A task makes a patch", "任务做出一个补丁"), L("Tasks arrive at random, on average at the rate you set. Each agent edits the code, which makes revision A, and tests it. A test passes 85% of the time, and when it fails the agent edits again, which makes the next revision.", "任务随机到来，平均速率就是你设的值。每个 Agent 先改代码，得到版本 A，再测试它。测试有 85% 的概率通过，失败了 Agent 就再改，得到下一个版本。")],
    [L("Every step is a model call", "每一步都是一次模型调用"), L(`Each decision, an edit, a test, a submit or the final report, is one call to the inference server. The first stage stands for the agent’s context, which starts at ${num(SYS)} tokens with the tool list and the review skill and grows with every result. The call waits for a batch slot, prefill reads the whole context into the KV cache, and decode writes the tool call.`, `每个决定，不管是改代码、测试、提交还是最后的报告，都是对推理服务器的一次调用。第一格代表 Agent 的上下文，开头就有带着工具列表和评审 Skill 的 ${num(SYS)} 个 token，每个结果都会让它变长。调用先等批次的位置，prefill 把整段上下文读进 KV cache，再由 decode 写出工具调用。`)],
    [L("The harness checks the call", "Harness 检查调用"), L("The last stage stands for the harness. Before a submit goes out it looks up the trusted test record and the approval for the revision the call names. If the test record names another revision it holds the call and tells the model why, so the agent tests what it’s about to send. If nobody has approved that revision, it asks a reviewer and holds the call until they do.", "最后一格代表 Harness。提交发出去之前，它先查可信的测试记录和确认记录，看是不是针对调用指明的那一版。测试记录对不上，它就拦下调用、告诉模型原因，Agent 只好把要发的那一版测一遍。还没人确认这一版，它就去找评审人，确认之前一直拦着。")],
    [L("New edits need new evidence", "新的修改要有新的证据"), L("Some agents change the code again after their test passes, or while their call waits. A call that names revision B still sends B, so the agent withdraws it and goes for the new revision, with a new test and a new review. A call that names the latest copy stays put and sends whatever the copy holds when it runs.", "有些 Agent 测试通过后又改代码，或者在调用等待时改。写明版本 B 的调用发出去的仍是 B，所以 Agent 撤回它，为新版本重新测试、重新评审。写“最新副本”的调用原地不动，真正执行时副本里是什么就发什么。")],
    [L("The service writes and replies", "服务写入并回复"), L("Once the checks pass, the harness forwards the call, the service writes the revision and returns a receipt, and the agent reports. The close-up lists each submit call with the records the harness found and what it did.", "检查通过后，Harness 转发调用，服务写入那一版并返回回执，Agent 再做报告。放大图列出每次提交调用、Harness 查到的记录以及它的处理。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many writes a minute have a passing test and an approval on the same revision, the dashed line how many tasks arrive, and the red line how many writes send code nobody tested. The orange line on the right axis counts calls waiting for approval, and the small amber marks under the curve are approvals voided by a new edit. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是每分钟有多少写入在同一版上既有通过的测试又有确认，虚线是每分钟来多少任务，红线是每分钟有多少写入发出了没人测过的代码。右轴上的橙线是等确认的调用数，曲线下方的琥珀色小标记是因新修改而作废的确认。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. The tasks are synthetic, like the episode’s case. A test takes 6 to 12 s and passes ${PASS * 100}% of the time, an edit is saved in under a second, and a review takes ${REV0} to ${REV1} s, far faster than people review code, so that you see many within minutes. The submit tool is listed by an MCP server and the service grants this account write access, so the lab doesn’t model a refused write. The harness resolves a call that names the latest copy when it checks it, but the service resolves it again when it writes. A task’s first prompt is ${num(SYS)} tokens, and every call prefills its whole context. The server is Qwen2.5 7B in BF16 on one L40S, with 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 from NVIDIA’s datasheet, and the KV shape from the model’s config.json. Decode reads the weights and the KV cache at 80% of peak bandwidth, prefill runs at half of peak compute, and the scheduler reserves a call’s whole KV before admitting it. Real harnesses put checks like these in a hook or a policy layer in front of the tool, and real review services usually pin a change by its commit hash.`,
    `这是一个近似模型，在浏览器里实时运行。任务都是虚构的，和讲解里的例子一样。测试要 6 到 12 秒，通过的概率是 ${PASS * 100}%；保存修改不到一秒；评审一次 ${REV0} 到 ${REV1} 秒，比真人看代码快得多，好让你几分钟内看到很多次。提交工具由 MCP 服务器列出，服务给这个账号开了写权限，所以这里不模拟被拒绝的写入。调用写“最新副本”时，Harness 检查时解析一次，服务写入时又解析一次。任务的第一次 prompt 是 ${num(SYS)} 个 token，每次调用都 prefill 整段上下文。服务用一张 L40S 跑 BF16 的 Qwen2.5 7B，显存 48 GB、带宽 864 GB/s、BF16 稠密算力 362 TFLOPS，取自 NVIDIA 数据手册，KV 结构取自模型的 config.json。decode 按峰值带宽的 80% 读权重和 KV cache，prefill 按峰值算力的一半计算，调度器在放进一次调用之前先给它预留全部 KV。真实的 Harness 会把这类检查放在工具前面的 hook 或策略层里，真实的评审服务通常用 commit hash 锁定一次改动。`)
};

/* Agent memory: agents that pull saved memories into each prompt before they work out a masked mean, live.
   Built by scripts/lab.py into episodes/agent-memory/interactive.html; checked headless by scripts/lab_check.py.
   The server is Qwen2.5 7B (config.json on Hugging Face: 28 layers, 4 KV heads of 128) on one L40S (NVIDIA datasheet:
   48 GB, 864 GB/s, 362 TFLOPS dense BF16). The projects, batches, record sizes and ranking weights are assumptions. */
const GPU = { mem: 48 * GB, bw: 864e9, flops: 362e12 }, PARAMS = 7.61e9, W = PARAMS * 2, KVT = 2 * 28 * 4 * 128 * 2;   // KVT: bytes of KV per token
const POOL = Math.floor((GPU.mem * 0.9 - W - 1.5 * GB) / KVT), MAXB = 128, BWEFF = 0.8, MFU = 0.5, PRE = 2 * PARAMS / (GPU.flops * MFU);
const SYS = 2200;   // the system prompt, the tool list and the task
const MEMT = 200, CARD = 1500, LIST = 300, MASKR = 100, TOOLO = 40, ANS = 80;
const PROJ = 6, WOWN = 3, PF = (PROJ - 1) / (PROJ - 1 + WOWN);   // a record from the task's own project ranks three times as high as one from another
const WIN = 120, LIVECAP = 1500;
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pc = x => Math.round(x * 100) + "%";
const PNAME = "ABCDEF";
const METHOD = { drop: L("drop every zero", "删去所有的零"), mask: L("read the mask", "读本批掩码"), all: L("average all four", "四个位置全平均"), none: L("read card, then mask", "读数据说明再读掩码") };
/* what one task costs on each path: calls, the context at each call, and the tokens prefilled in all */
function cost(method, k) {
  const c0 = SYS + (method === "none" ? 0 : k * MEMT);
  const adds = method === "none" ? [LIST, CARD, MASKR] : method === "mask" ? [MASKR] : [];
  const ctx = [c0]; for (const a of adds) ctx.push(ctx[ctx.length - 1] + TOOLO + a);
  return { calls: ctx.length, ctx, pre: ctx.reduce((a, b) => a + b, 0) };
}
const fmtMean = (s, n) => `${s} ÷ ${n} = ${+(s / n).toFixed(1)}`;

function makeSim(p0) {
  const R = makeRng(p0.seed), vary = x => Math.max(1, Math.round(x * (0.75 + 0.5 * R())));
  const S = { t: 0, goal: 0, p: p0, next: 0, tid: 0, cid: 0, queue: [], run: [], free: POOL, ev: [], live: [], done: [], log: [], qhist: [], pres: [], turned: 0 };
  const at = (dt, f) => S.ev.push({ t: S.t + dt, f });
  function ask(s, last) { s.state = "model"; S.queue.push({ id: S.cid++, s, C: s.C, O: vary(last ? ANS : TOOLO), gen: 0, stage: 1, last }); }
  function batch() {   // four positions, the last one or two are padding, and some batches have a real zero inside the mask
    const pad = R() < .5 ? 1 : 2, valid = 4 - pad, loss = [0, 0, 0, 0], mask = [0, 0, 0, 0];
    for (let i = 0; i < valid; i++) { loss[i] = 1 + Math.floor(R() * 9); mask[i] = 1; }
    if (R() < S.p.zeros / 100) loss[1 + Math.floor(R() * (valid - 1))] = 0;
    return { loss, mask };
  }
  function arrive() {
    S.next += expo(R, S.p.rate / 60);
    if (S.live.length >= LIVECAP) { S.turned++; return; }
    const p = S.p, b = batch(), k = p.reuse === "none" ? 0 : p.k, mem = [];
    for (let i = 0; i < k; i++) mem.push(p.scope === "all" && R() < PF);   // true: a record saved by another project
    const method = p.reuse === "none" ? "none" : mem[0] ? "all" : p.reuse === "past" ? "drop" : "mask";
    const c = cost(method, k);
    const s = { id: S.tid++, t0: S.t, proj: Math.floor(R() * PROJ), b, mem, method, adds: c.ctx.length - 1, C: c.ctx[0], pre: 0, calls: 0, state: "" };
    S.live.push(s); ask(s, s.adds === 0);
  }
  function finish(s) {
    const { loss, mask } = s.b, keep = s.method === "drop" ? loss.map(x => x !== 0) : s.method === "all" ? [1, 1, 1, 1] : mask;
    let gs = 0, gn = 0, ws = 0, wn = 0;
    loss.forEach((x, i) => { if (keep[i]) { gs += x; gn++; } if (mask[i]) { ws += x; wn++; } });
    const ok = gs * wn === ws * gn, cause = ok ? "ok" : s.method === "all" ? "other" : "shortcut";
    const e = { t: S.t, id: s.id, proj: s.proj, ok, cause, calls: s.calls, pre: s.pre, leak: s.mem.filter(x => x).length, mem: s.mem, method: s.method, b: s.b, keep, got: [gs, gn], want: [ws, wn], lat: S.t - s.t0 };
    S.done.push(e); S.log.push(e); if (S.log.length > 12) S.log.shift();
    const i = S.live.indexOf(s); if (i >= 0) S.live.splice(i, 1);
  }
  function called(r) {
    const s = r.s; s.C += r.O; s.calls++; s.pre += r.C; S.free += r.C + r.O;
    if (r.last) return finish(s);
    s.state = "tool"; const step = s.calls;   // the tool reads the file list, the data card or the mask
    const add = s.method === "none" ? [LIST, CARD, MASKR][step - 1] : MASKR;
    at(step === 2 && s.method === "none" ? 0.5 + 0.5 * R() : 0.3 + 0.3 * R(), () => { s.C += vary(add); ask(s, s.calls === s.adds); });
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
      S.queue.shift(); S.free -= r.C + r.O; budget -= r.C; adm.push(r); r.stage = 2; S.pres.push(r.C); if (S.pres.length > 40) S.pres.shift();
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
      if (!S.qhist.length || S.t - S.qhist[S.qhist.length - 1][0] >= 0.5) S.qhist.push([S.t, S.live.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - 90) S.qhist.shift();
      while (S.done.length && S.done[0].t < S.t - 300) S.done.shift();
    },
    set(p) { S.p = p; },   // new tasks pick up the change from their next retrieval
    view() {
      const c = { ok: 0, shortcut: 0, other: 0 }; let n = 0, calls = 0, pre = 0, leak = 0, used = 0, lat = 0;
      for (let i = S.done.length - 1; i >= 0 && S.done[i].t >= S.t - WIN; i--) {
        const e = S.done[i]; n++; c[e.cause]++; calls += e.calls; pre += e.pre; leak += e.leak; lat += e.lat; if (e.method === "drop") used++;
      }
      const span = Math.min(WIN, S.t) || 1, per = x => x / span * 60;
      let slope = 0;   // least squares over the last 90 s, in tasks per second
      if (S.qhist.length > 8 && S.t - S.qhist[0][0] >= 20) {
        let mt = 0, mq = 0; for (const x of S.qhist) { mt += x[0]; mq += x[1]; } mt /= S.qhist.length; mq /= S.qhist.length;
        let a = 0, b = 0; for (const x of S.qhist) { a += (x[0] - mt) * (x[1] - mq); b += (x[0] - mt) ** 2; } slope = b ? a / b : 0;
      }
      const live = S.live.length, growing = live >= LIVECAP * .9 || (live > 40 && slope > 0.05), shrinking = !growing && live > 40 && slope < -0.05;
      let pc2 = 0; for (const x of S.pres) pc2 += x;
      return { S, n, c, wrong: c.shortcut + c.other, okRate: per(c.ok), badRate: per(c.shortcut + c.other), right: n ? c.ok / n : 1, wrongS: n ? c.shortcut / n : 0, wrongO: n ? c.other / n : 0,
        shortcut: n ? used / n : 0, calls: n ? calls / n : 0, pre: n ? pre / n : 0, leak: n ? leak / n : 0, lat: n ? lat / n : 0,
        live, q: S.queue.length, growing, shrinking, slope, avgC: S.pres.length ? pc2 / S.pres.length : SYS, used: (POOL - S.free) / POOL };
    }
  };
}

const REUSE = { past: L("The last result’s shortcut", "上次结果里的捷径"), proc: L("The procedure", "做法"), none: L("Nothing, work it out", "什么都不用，从头做") };
const LAB = {
  makeSim,
  lede: L("Dropping the zeros gave the right mean last time. Should the agent do it again? Agents here take tasks from several users and projects, and each task asks for the mean loss of a training batch, counting only the positions its mask marks as valid. Before the first call, the agent pulls saved memories into the prompt. You decide which memory it reuses, whose memories it can search and how many go into each prompt, and every change you make is marked on the curve at the bottom.",
    "上次删掉零就算对了均值。这次还该这么做吗？这里的 Agent 接好几个用户、好几个项目的任务，每个任务都要算一个训练批次的平均损失，只计入掩码标为有效的位置。第一次调用之前，Agent 先把存下的记忆放进 prompt。沿用哪条记忆、能搜谁的记忆、每个 prompt 放几条，由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change which memory the agents reuse, whose memories they search or how many go into each prompt, and watch each task’s mean in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改 Agent 沿用哪条记忆、搜谁的记忆、每个 prompt 放几条，看放大图里每个任务算出的均值。"),
  flowTitle: L("THE WHOLE JOB · AGENTS THAT PULL MEMORIES INTO EACH PROMPT", "整个任务 · 把记忆放进 prompt 的 Agent"),
  enter: "ctx",
  speed: 16,
  settle: 10,
  controls: [
    { id: "reuse", type: "select", label: L("On a new task, the agent reuses", "新任务上，Agent 沿用"), short: L("which memory is reused", "沿用的记忆"), value: "proc",
      options: [["past", REUSE.past], ["proc", REUSE.proc], ["none", REUSE.none]],
      hint: p => p.reuse === "past" ? L("It drops every zero, because that gave the right mean last time.", "删掉所有的零，因为上次这样算对了。") : p.reuse === "proc" ? L("It reads this batch’s mask, then averages the valid positions.", "先读这一批的掩码，再对有效位置求平均。")
        : L("No memories go into the prompt, so it finds the data card and the mask again.", "prompt 里不放记忆，它得重新找数据说明和掩码。") },
    { id: "scope", type: "seg", label: L("The memory search covers", "记忆检索的范围"), short: L("the memory scope", "检索范围"), value: "mine",
      options: [["mine", L("This project", "本项目")], ["all", L("Every project", "所有项目")]],
      hint: p => p.scope === "mine" ? L("Only records saved by this user’s project come back.", "只会取回这个用户、这个项目存下的记录。") : L(`Records from all ${PROJ} projects compete, and another project’s often ranks first.`, `${PROJ} 个项目的记录一起排，排第一的常常是别的项目的。`) },
    { id: "zeros", type: "range", label: L("Batches with a real zero loss", "含真实零损失的批次"), short: L("batches with a real zero", "真实零损失"), value: 30, steps: [0, 10, 20, 30, 40, 60], fmt: v => v + "%",
      hint: () => L("In these batches a zero inside the mask is a real loss, so dropping it divides by too few positions.", "这些批次里，掩码内的零是真实的损失，删掉它，分母就少了。") },
    { id: "k", type: "range", label: L("Memories per prompt", "每个 prompt 的记忆条数"), short: L("memories per prompt", "记忆条数"), value: 4, steps: [2, 4, 8, 16, 32, 64],
      hint: p => L(`Each record is about ${MEMT} tokens, so ${p.k} of them add ${num(p.k * MEMT)} tokens to the first call.`, `每条记录约 ${MEMT} 个 token，${p.k} 条会给第一次调用加上 ${num(p.k * MEMT)} 个 token。`) },
    { id: "rate", type: "range", label: L("Tasks", "任务速率"), short: L("the task rate", "任务速率"), value: 20, steps: [5, 10, 20, 30, 40, 60, 80], fmt: v => v + L(" per min", " 个/分钟") }],
  questions: [
    { k: L("RIGHT BY CHANCE", "碰巧算对"), q: L("Dropping the zeros gave the right mean last time. Should the agent do it again?", "上次删掉零就算对了均值。这次还该这么做吗？"),
      set: { reuse: "past", scope: "mine", zeros: 0, k: 4, rate: 20 }, speed: 16,
      try: L("So far no batch has a real zero loss, so the shortcut gets every mean right. Raise the batches with a real zero loss to 30% and watch the red line, then switch the reused memory to the procedure.",
        "到目前为止，没有哪个批次含真实的零损失，所以捷径每次都算对。把含真实零损失的批次调到 30%，看红线，再把沿用的记忆换成做法。"),
      ans: () => L("The shortcut worked on the last batch only because its zeros were all padding. It’s the record of one event, and nothing in it says the next batch looks the same. Once some batches have a real zero inside the mask, dropping every zero leaves that loss out of the count, so the mean divides by too few positions, like 12 ÷ 2 = 6 where 12 ÷ 3 = 4 is right. The procedure reads the current mask first, so it keeps every valid zero, and it costs one more model call and one tool call per task. Carry the method across tasks, and work out each answer again from the current inputs.",
        "捷径在上一批管用，只是因为那批的零全是补位。它记的是一次经历，里面没有任何东西说明下一批也一样。一旦有些批次在掩码里含真实的零，删掉所有的零就会把这个损失漏掉，分母少了，比如算成 12 ÷ 2 = 6，正确的是 12 ÷ 3 = 4。做法会先读本批的掩码，有效的零都留着，代价是每个任务多一次模型调用和一次工具调用。跨任务沿用做法，每个答案都按当前的输入重新算。"),
      checks: [{ run: 120, expect: v => v.n > 20 && v.wrong === 0 && v.shortcut > .9, says: "while every zero is padding, the shortcut is right every time",
        then: { set: { zeros: 30 }, run: 150, expect: v => v.wrongS > .1 && v.wrongO === 0, says: "once some zeros are real losses, the shortcut divides by too few positions",
          then: { set: { reuse: "proc" }, run: 150, expect: v => v.n > 20 && v.wrong === 0 && v.calls > 1.9, says: "reading the current mask gets every mean right, for one more call per task" } } }] },
    { k: L("WHOSE MEMORIES", "谁的记忆"), q: L("The memory search covers every project. What comes back into the prompt?", "记忆检索覆盖所有项目。放进 prompt 的会是什么？"),
      set: { reuse: "proc", scope: "all", zeros: 30, k: 4, rate: 20 }, speed: 16,
      try: L("Here the agents search the memories of every project on the platform. Watch the red line and the records from other projects in the close-up, then limit the search to this project.",
        "这里 Agent 检索平台上所有项目的记忆。看红线和放大图里别的项目的记录，再把检索范围限定在本项目。"),
      ans: p => L(`Another project’s procedure is a good record for that project. Its batches have no padding, so it says to average every position. With the search open to all ${PROJ} projects, a record like that ranks first for about ${pc(PF)} of tasks, so the agent follows it and divides by the padding too. Each prompt also carries about ${+(p.k * PF).toFixed(1)} records that other users saved for their own work. Limited to this project, only its own procedure comes back, the agent reads this batch’s mask, and every mean is right. Filter by the user and project a task belongs to before you rank any memory.`,
        `别的项目的做法，对那个项目来说是条好记录。那边的批次没有补位，所以它说的是四个位置全平均。检索放开到全部 ${PROJ} 个项目时，这样的记录大约在 ${pc(PF)} 的任务里排第一，Agent 照着做，连补位也算进了分母。每个 prompt 里还带着大约 ${+(p.k * PF).toFixed(1)} 条别的用户为自己的工作存下的记录。限定在本项目后，取回的只有本项目的做法，Agent 读本批的掩码，每个均值都对。给记忆排序之前，先按任务所属的用户和项目筛一遍。`),
      checks: [{ run: 150, expect: v => v.wrongO > .3 && v.wrongS === 0 && v.leak > 1.5, says: "searching every project, other projects’ records fill the prompt and their procedure gives wrong means",
        then: { set: { scope: "mine" }, run: 150, expect: v => v.n > 20 && v.wrong === 0 && v.leak === 0, says: "limited to this project, no other project’s record comes back and every mean is right" } }] },
    { k: L("WHY KEEP ANYTHING", "为什么要记"), q: L("If saved memories can mislead, why not start every task from scratch?", "既然存下的记忆会误导，为什么不每个任务都从头做？"),
      set: { reuse: "none", scope: "mine", zeros: 30, k: 4, rate: 60 }, speed: 16,
      try: L("Here no task reuses anything, so every agent finds the data card and the mask again. Watch the tasks in progress on the right axis, then switch the reused memory to the procedure.",
        "这里每个任务都不沿用任何记忆，Agent 每次都要重新找数据说明和掩码。看右轴上正在进行的任务数，再把沿用的记忆换成做法。"),
      ans: p => { const a = cost("none", p.k), b = cost("mask", p.k);
        return L(`Starting over is always right here, because each task reads the data card and then the mask. But it takes ${a.calls} model calls, and the context grows to about ${num(a.ctx[a.calls - 1])} tokens once the card is in it, so each task prefills about ${num(a.pre)} tokens. At ${p.rate} tasks a minute that’s more prefill than the GPU can do, so calls queue and tasks pile up. With the procedure, ${num(p.k * MEMT)} tokens of memory say where the mask is, so a task makes ${b.calls} calls and prefills about ${num(b.pre)} tokens. It’s just as right, because it still reads this batch’s mask. Save the method once it works, so later tasks don’t pay to find it again.`,
          `从头做在这里总是对的，因为每个任务都先读数据说明，再读掩码。可这要 ${a.calls} 次模型调用，数据说明放进去后上下文涨到约 ${num(a.ctx[a.calls - 1])} 个 token，每个任务要 prefill 约 ${num(a.pre)} 个 token。每分钟 ${p.rate} 个任务，prefill 的量超过了 GPU 能做的，调用排队，任务越积越多。沿用做法时，${num(p.k * MEMT)} 个 token 的记忆就说清了掩码在哪，一个任务只要 ${b.calls} 次调用，prefill 约 ${num(b.pre)} 个 token。答案一样对，因为它照样读本批的掩码。做法一旦管用就存下来，后面的任务就不必再花钱去找。`); },
      checks: [{ run: 240, expect: (v, p) => v.growing && v.okRate < .85 * p.rate && v.wrong === 0, says: "starting from scratch, every task takes four calls and the GPU falls behind",
        then: { set: { reuse: "proc" }, run: 240, expect: (v, p) => !v.growing && v.live < 40 && v.okRate > .85 * p.rate && v.wrong === 0, says: "with the procedure carried over, each task takes two calls and the backlog drains" } }] }],

  probe: (v, p) => ({ n: v.n, right: pc(v.right), shortcut: v.c.shortcut, other: v.c.other, okRate: +v.okRate.toFixed(1), calls: +v.calls.toFixed(1), prefill: Math.round(v.pre), leak: +v.leak.toFixed(1), live: v.live, queued: v.q, lat: +v.lat.toFixed(1), kv: pc(v.used) }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.s.id, r.s.id % 5];
    return {
      ctx: { text: p.reuse === "none" ? L("no memories\nin the prompt", "prompt 里\n没有记忆") : p.scope === "all" ? L(`${p.k} memories\n${+v.leak.toFixed(1)} from others`, `${p.k} 条记忆\n${+v.leak.toFixed(1)} 条别人的`) : L(`${p.k} memories\nthis project`, `${p.k} 条记忆\n都是本项目`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col), text: L(`\n\n${fmtN(v.avgC)} tok\nper call`, `\n\n每次调用\n${fmtN(v.avgC)} tok`) },
      kv: { gauge: v.used },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.live.filter(s => s.state === "tool").slice(0, 40).map(s => [s.id, s.id % 5]), text: L(`\n\n${fmtN(v.badRate)} wrong/min`, `\n\n每分钟错 ${fmtN(v.badRate)}`) }
    };
  },
  verdict(v, p) {
    if (v.growing) return { head: L("The GPU can’t keep up", "GPU 跟不上了"), cls: "bad", hot: "prefill",
      text: L(`Each task makes about ${v.calls.toFixed(1)} model calls and prefills about ${fmtN(v.pre)} tokens, so calls queue and ${v.live} tasks are in progress.`, `每个任务大约 ${v.calls.toFixed(1)} 次模型调用、prefill 约 ${fmtN(v.pre)} 个 token，调用排起队来，${v.live} 个任务还在进行。`) };
    if (v.wrongO > .1) return { head: L("Other projects’ memories steer the answer", "别的项目的记忆左右了答案"), cls: "bad", hot: "ctx",
      text: L(`${pc(v.wrongO)} of answers follow a procedure saved by another project, which averages every position, padding included.`, `${pc(v.wrongO)} 的答案照着别的项目存下的做法算，四个位置全平均，补位也算了进去。`) };
    if (v.wrongS > .05) return { head: L("Right last time, wrong now", "上次对，这次错"), cls: "bad", hot: "ctx",
      text: L(`${pc(v.wrongS)} of answers drop a real zero loss, because the remembered shortcut treats every zero as padding.`, `${pc(v.wrongS)} 的答案删掉了真实的零损失，因为记下的捷径把所有的零都当成补位。`) };
    if (v.leak > .5) return { head: L("Prompts carry other users’ records", "prompt 里有别的用户的记录"), cls: "warn", hot: "ctx",
      text: L(`Each prompt holds about ${v.leak.toFixed(1)} records saved by other projects, even though the answers come out right.`, `答案虽然对，每个 prompt 里却带着大约 ${v.leak.toFixed(1)} 条别的项目存下的记录。`) };
    if (v.shrinking) return { head: L("Catching up", "正在追上"), cls: "warn", text: L(`${v.live} tasks are in progress, and the count is falling.`, `还有 ${v.live} 个任务在进行，数量在下降。`) };
    if (v.n && v.shortcut > .5) return { head: L("Right by chance", "碰巧算对"), cls: "warn", hot: "ctx",
      text: L("Every zero so far has been padding, so dropping zeros gives the right mean, but nothing checks the mask.", "到目前为止的零都是补位，所以删掉零能算对，可没有任何东西核对掩码。") };
    if (!v.n) return { head: L("Tasks under way", "任务进行中"), cls: "good", text: L("No task has finished yet.", "还没有任务完成。") };
    if (p.reuse === "none") return { head: L("Every task starts from scratch", "每个任务都从头做"), cls: "good",
      text: L(`Each task finds the data card and the mask again, which takes about ${v.calls.toFixed(1)} model calls.`, `每个任务都重新找数据说明和掩码，大约要 ${v.calls.toFixed(1)} 次模型调用。`) };
    return { head: L("Answers come from the current mask", "答案按本批掩码算出"), cls: "good",
      text: L("Each task reuses the procedure and reads this batch’s mask, so every mean is worked out again.", "每个任务沿用做法、读本批的掩码，所以每个均值都重新算过。") };
  },
  metrics(v, p) {
    const why = v.c.shortcut && v.c.other ? L(`${v.c.shortcut} by the shortcut · ${v.c.other} by others`, `${v.c.shortcut} 个因捷径 · ${v.c.other} 个因别人`) : v.c.other ? L("all from another project’s record", "都来自别的项目的记录")
      : v.c.shortcut ? L("all from dropping a real zero", "都因为删掉了真实的零") : L("none lately", "最近没有");
    return [
      [L("Right means per minute", "每分钟算对的均值"), fmtN(v.okRate), L(`${pc(v.right)} of the last 2 min · ${p.rate} a min`, `最近 2 分钟 ${pc(v.right)} · 每分钟 ${p.rate} 个`)],
      [L("Wrong means per minute", "每分钟算错的均值"), fmtN(v.badRate), why],
      [L("Other projects’ records", "别的项目的记录"), +v.leak.toFixed(1), p.reuse === "none" ? L("no memories in the prompt", "prompt 里没有记忆") : L(`of ${p.k} memories in each prompt`, `每个 prompt 的 ${p.k} 条记忆里`)],
      [L("Model calls per task", "每个任务的模型调用"), v.calls ? v.calls.toFixed(1) : "—", L(`${fmtN(v.pre)} tok prefilled · ${fmtN(v.lat)} s each`, `prefill ${fmtN(v.pre)} tok · 每个 ${fmtN(v.lat)} 秒`)]];
  },
  formula(p, v) {
    const d = cost("drop", p.k), m = cost("mask", p.k), z = cost("none", p.k), cur = p.reuse === "none" ? z : p.reuse === "past" ? d : m, load = p.rate / 60 * cur.pre * PRE;
    return L(`the shortcut: ${d.calls} call · ${num(d.pre)} tok · ${p.zeros ? `wrong on the ${p.zeros}% of batches with a real zero` : "right only while no batch has a real zero"}\nthe procedure: ${m.calls} calls · ${num(m.pre)} tok · reads the mask\nfrom scratch: ${z.calls} calls · ${num(z.pre)} tok · reads the card, then the mask\nanother project’s record ranks first: ${p.scope === "all" && p.reuse !== "none" ? pc(PF) : "0%"} of tasks\nprefill: ${p.rate} tasks a minute × ${num(cur.pre)} tok × ${Math.round(PRE * 1e6)} µs = ${load.toFixed(2)} s of GPU per second`,
      `捷径：${d.calls} 次调用 · ${num(d.pre)} tok · ${p.zeros ? `含真实零的 ${p.zeros}% 批次会算错` : "只在没有真实零的批次里算对"}\n做法：${m.calls} 次调用 · ${num(m.pre)} tok · 读掩码\n从头做：${z.calls} 次调用 · ${num(z.pre)} tok · 先读数据说明再读掩码\n别的项目的记录排第一：${p.scope === "all" && p.reuse !== "none" ? pc(PF) : "0%"} 的任务\nprefill：每分钟 ${p.rate} 个任务 × ${num(cur.pre)} tok × ${Math.round(PRE * 1e6)} µs = 每秒 ${load.toFixed(2)} 秒 GPU`);
  },
  chart: {
    title: L("MEANS PER MINUTE OVER TIME", "每分钟算出的均值随时间的变化"), every: 0.5, span: 240,
    series: [
      { key: "ok", label: L("right means", "算对的均值"), color: "blue" },
      { key: "demand", label: L("tasks arriving", "到达的任务"), color: "ink-3", dash: true },
      { key: "bad", label: L("wrong means", "算错的均值"), color: "red" },
      { key: "live", label: L("tasks in progress", "正在进行的任务"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ ok: v.okRate, demand: p.rate, bad: v.badRate, live: v.live })
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE LATEST TASKS · WHAT CAME BACK FROM MEMORY AND THE MEAN IT GAVE", "放大最近的任务 · 从记忆里取回了什么，算出的均值是多少"),
    note: (p, v) => L(`${PROJ} projects share the platform`, `平台上有 ${PROJ} 个项目`),
    legend: [["green", L("a record from this project", "本项目的记录")], ["orange", L("another project’s record", "别的项目的记录")], ["green-soft", L("a valid position", "有效位置")], ["red-soft", L("a wrong mean", "算错的均值")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11.5, top = 18, rows = 7, rh = (h - top - 4) / rows;
      const cols = small ? [0, .1, .3, .52, .76, 1] : [0, .08, .3, .5, .72, 1], X = f => f * w;
      const heads = [L("Task", "任务"), L("Memories in the prompt", "prompt 里的记忆"), L("Followed", "照着做"), L("Batch and mask", "批次和掩码"), L("Mean", "均值")];
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = C.ink3; g.textAlign = "left";
      heads.forEach((t, i) => g.fillText(K.clip(g, t, X(cols[i + 1]) - X(cols[i]) - 6), X(cols[i]) + 4, top - 5));
      const list = S.log.slice(-rows).reverse();
      list.forEach((e, j) => {
        const y = top + j * rh + 2, hh = rh - 4, mid = y + hh / 2 + 4;
        g.font = `600 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink2; g.textAlign = "left";
        g.fillText(K.clip(g, small ? PNAME[e.proj] : `${PNAME[e.proj]}·${e.id % 1000}`, X(cols[1]) - X(cols[0]) - 4), 4, mid);
        /* the memories, the followed one outlined */
        const x0 = X(cols[1]) + 2, x1 = X(cols[2]) - 4, sq = Math.min(hh - 6, small ? 9 : 12), gap = 2, fit = Math.max(1, Math.floor((x1 - x0 + gap) / (sq + gap)));
        if (!e.mem.length) { g.fillStyle = C.ink3; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, L("none", "无"), x1 - x0), x0 + 2, mid); }
        const shown = Math.min(e.mem.length, fit - (e.mem.length > fit ? 1 : 0));
        for (let i = 0; i < shown; i++) {
          const xx = x0 + i * (sq + gap), yy = y + (hh - sq) / 2; g.fillStyle = e.mem[i] ? C.orange : C.green; g.fillRect(xx, yy, sq, sq);
          if (i === 0) { g.strokeStyle = C.ink; g.lineWidth = 1.5; g.strokeRect(xx - 1.5, yy - 1.5, sq + 3, sq + 3); }
        }
        if (e.mem.length > shown) { g.fillStyle = C.ink3; g.font = `500 ${fs - 1}px Inter,system-ui,sans-serif`; g.fillText(`+${e.mem.length - shown}`, x0 + shown * (sq + gap) + 1, mid); }
        /* the method it followed */
        g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillStyle = e.method === "mask" || e.method === "none" ? C.green : C.orange;
        g.fillText(K.clip(g, METHOD[e.method], X(cols[3]) - X(cols[2]) - 8), X(cols[2]) + 4, mid);
        /* the four losses: shaded where the mask is valid, crossed where the method left a position out */
        const bx = X(cols[3]) + 2, bw = (X(cols[4]) - X(cols[3]) - 6) / 4;
        e.b.loss.forEach((x, i) => {
          const cx = bx + i * bw; g.fillStyle = e.b.mask[i] ? C.greenSoft : C.fill; K.round(g, cx + 1, y, bw - 2, hh, 3); g.fill();
          if (e.b.mask[i] && x === 0) { g.strokeStyle = C.amber; g.lineWidth = 2; K.round(g, cx + 1, y, bw - 2, hh, 3); g.stroke(); }
          g.fillStyle = e.keep[i] ? C.ink : C.ink3; g.textAlign = "center"; g.font = `${e.keep[i] ? 700 : 500} ${fs}px ui-monospace,Menlo,monospace`; g.fillText(String(x), cx + bw / 2, mid);
          if (!e.keep[i]) { g.strokeStyle = C.ink3; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + bw / 2 - 5, mid - 4); g.lineTo(cx + bw / 2 + 5, mid - 4); g.stroke(); }
        });
        /* the mean it gave */
        const mx = X(cols[4]) + 2, mw = X(cols[5]) - mx - 2;
        g.fillStyle = e.ok ? C.greenSoft : C.redSoft; K.round(g, mx, y, mw, hh, 4); g.fill();
        g.fillStyle = e.ok ? C.ink : C.red; g.textAlign = "left"; g.font = `600 ${fs}px ui-monospace,Menlo,monospace`;
        g.fillText(K.clip(g, small || e.ok ? fmtMean(e.got[0], e.got[1]) : `${fmtMean(e.got[0], e.got[1])} ≠ ${+(e.want[0] / e.want[1]).toFixed(1)}`, mw - 8), mx + 5, mid);
      });
      if (!list.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = `500 ${fs + 1}px Inter,system-ui,sans-serif`; g.fillText(L("waiting for the first task to finish", "等第一个任务完成"), w / 2, h / 2); }
    }
  },
  how: [
    [L("A task comes in", "任务进来"), L(`Tasks arrive at random, on average at the rate you set, from ${PROJ} projects that share one platform. Each asks for the mean loss of a four-position training batch, counting only the positions its mask marks as valid. The last one or two positions are padding with a loss of 0, and in some batches a valid position has a real loss of 0 too.`, `任务随机到来，平均速率就是你设的值，来自共用一个平台的 ${PROJ} 个项目。每个任务要算一个四位置训练批次的平均损失，只计入掩码标为有效的位置。最后一两个位置是补位，损失为 0；有些批次里，有效位置的真实损失也是 0。`)],
    [L("Memories go into the prompt", "记忆放进 prompt"), L(`The first stage stands for memory retrieval. Before the first call, the agent searches its store and puts the top records into the prompt, about ${MEMT} tokens each. Every project keeps the result of a past task with the shortcut it used, and a procedure. Other projects’ batches have no padding, so their procedure says to average every position. With the search open to every project, a record from this project is three times as likely to rank first as one from any other.`, `第一格代表记忆检索。第一次调用之前，Agent 先检索记忆库，把排在前面的记录放进 prompt，每条约 ${MEMT} 个 token。每个项目都存着一次过去任务的结果和当时用的捷径，还有一条做法。别的项目的批次没有补位，所以它们的做法是四个位置全平均。检索放开到所有项目时，本项目的记录排第一的可能性，是任何别的项目的三倍。`)],
    [L("Each step is a model call", "每一步都是一次模型调用"), L("Every call waits for a batch slot, prefill reads the whole context into the KV cache, and decode writes the next tool call or the answer. The server keeps nothing between calls, so every call prefills its whole context again.", "每次调用都要等批次的位置，prefill 把整段上下文读进 KV cache，decode 写出下一个工具调用或答案。服务在两次调用之间什么都不留，所以每次调用都要把整段上下文重新 prefill 一遍。")],
    [L("The agent follows one record", "Agent 照着一条记录做"), L(`The last stage stands for the tool calls and the answer. The agent follows the top record of the kind you picked. The shortcut answers at once by dropping every zero. The procedure calls a tool that reads this batch’s mask, then averages the valid positions. With nothing reused, the agent lists the files, reads the ${num(CARD)}-token data card and then the mask.`, `最后一格代表工具调用和答案。Agent 照着你选的那类记忆里排第一的记录做。捷径直接删掉所有的零就给出答案。做法先调用工具读本批的掩码，再对有效位置求平均。什么都不沿用时，Agent 先列文件，再读 ${num(CARD)} 个 token 的数据说明，最后读掩码。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many means a minute match the one the current mask gives, the dashed line how many tasks arrive, and the red line how many come out wrong. The orange line on the right axis counts tasks in progress, which climbs when the GPU falls behind. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是每分钟有多少均值和按本批掩码算出的一致，虚线是每分钟来多少任务，红线是每分钟有多少算错。右轴上的橙线是正在进行的任务数，GPU 跟不上时它就往上爬。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. The projects and batches are synthetic, like the episode’s example. A memory record is about ${MEMT} tokens, the system prompt with the tools and the task is ${num(SYS)} tokens, and a tool takes under a second. How memories rank is an assumption, since real stores rank by embedding similarity, and real platforms keep each user’s records under a namespace such as the user and project, as LangGraph’s long-term store does. The semantic, episodic and procedural split follows the CoALA paper. The server is Qwen2.5 7B in BF16 on one L40S, with 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 from NVIDIA’s datasheet, and the KV shape from the model’s config.json. Decode reads the weights and the KV cache at 80% of peak bandwidth, prefill runs at half of peak compute, the scheduler reserves a call’s whole KV before admitting it, and the server keeps no prefix cache, so each call prefills everything.`,
    `这是一个近似模型，在浏览器里实时运行。项目和批次都是虚构的，和讲解里的例子一样。一条记忆约 ${MEMT} 个 token，带工具说明和任务的系统提示是 ${num(SYS)} 个 token，工具调用不到一秒。记忆怎么排序是假设，真实的记忆库按向量相似度排序，真实的平台会把每个用户的记录放在按用户和项目划分的命名空间下，LangGraph 的长期存储就是这样。语义、情景、程序三类记忆的划分来自 CoALA 论文。服务用一张 L40S 跑 BF16 的 Qwen2.5 7B，显存 48 GB、带宽 864 GB/s、BF16 稠密算力 362 TFLOPS，取自 NVIDIA 数据手册，KV 结构取自模型的 config.json。decode 按峰值带宽的 80% 读权重和 KV cache，prefill 按峰值算力的一半计算，调度器在放进一次调用之前先给它预留全部 KV，服务不做前缀缓存，所以每次调用都把所有内容 prefill 一遍。`)
};

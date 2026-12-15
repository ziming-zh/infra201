/* A training job moved to a new machine, live. Built by scripts/lab.py into episodes/device-readiness/interactive.html;
   checked headless by scripts/lab_check.py. The layer, its weights, the input and the times are the episode's toy
   example (host 1 ms, fallback 4 ms, budget 4 ms; the preferred kernel's 2 ms comes from the episode's old
   calculator). No real GPU or framework is modeled: which kernel a framework picks, and why, depends on both. */
const W = [[1, 2], [3, 4], [5, 6]], XIN = [1, 0, 2];
const SER = W[0].flatMap((_, j) => W.map(r => r[j]));                  // the checkpoint stores the weights by column
const ASROWS = W.map((_, i) => SER.slice(i * 2, i * 2 + 2));            // the same bytes read row by row
const mm = w => w[0].map((_, j) => XIN.reduce((s, x, i) => s + x * w[i][j], 0));
const grad = w => w.map(r => r.reduce((a, b) => a + b, 0));             // loss = sum of the outputs, so each output sends back 1
const GOOD = { out: mm(W), dx: grad(W) }, BAD = { out: mm(ASROWS), dx: grad(ASROWS) };
const KT = { pref: 2, tuned: 2, fall: 4 }, HOST = 1, TEST = 512;        // ms for the test batch of 512 rows
const RESTART = 8, MOVE = 20, PEVERY = 2, PSTAGE = 0.25, STAGES = ["format", "launch", "memory", "tiles", "combine", "output"];
const KNAME = { pref: L("preferred", "首选"), tuned: L("tuned", "调优版"), fall: L("fallback", "备用") };
const ms = x => isFinite(x) ? x.toFixed(1) + " ms" : "—";
const pc = x => isFinite(x) ? Math.round(x * 100) + "%" : "—";
const pick = (p, rows) => p.machine === "old" ? "pref" : p.kernel === "tuned" && rows % 64 === 0 ? "tuned" : "fall";   // what the dispatcher runs for this shape
const crashes = p => p.machine === "new" && p.pack === "vector";        // the new host lacks the vector instruction
const valuesOk = p => !(p.machine === "new" && p.loader === "asis");     // the new kernels read rows, the checkpoint holds columns
const testMs = p => HOST + KT[pick(p, TEST)];
/* for the answer: the slowest 10% of real batches with the tuned kernel, and how many fall back, from 4,000 draws */
const REAL = (() => { const R = makeRng(7), t = []; let f = 0;
  for (let i = 0; i < 4000; i++) { const m = R() < 0.7 ? 64 * (6 + Math.floor(R() * 5)) : 300 + Math.floor(R() * 401), k = m % 64 ? "fall" : "tuned"; if (k === "fall") f++; t.push(HOST + KT[k] * m / TEST); }
  return { p90: pct(t, .9), fall: f / 4000 }; })();

function makeSim(p0) {
  const R = makeRng(p0.seed), g3 = () => R() + R() + R() - 1.5;
  const S = { t: 0, goal: 0, p: p0, mode: "run", downEnd: 0, downStart: 0, upAt: 0, cfg: 0, cur: null, done: [], head: 0, probe: null, probeAt: 0, pid: 0,
    results: [], ticks: [], crashes: 0 };
  /* a batch's rows: the test batch, or real traffic where 7 in 10 batches are full multiples of 64 rows */
  function rows() {
    if (S.p.shapes === "test") return TEST;
    const m = R() < 0.7 ? 64 * (6 + Math.floor(R() * 5)) : 300 + Math.floor(R() * 401);
    return S.p.shapes === "pad" ? Math.ceil(m / 64) * 64 : m;
  }
  function batch(t0) {
    const m = rows(), kind = pick(S.p, m);
    const host = HOST * (1 + 0.08 * g3()) + (R() < 0.01 ? 1.5 : 0), kern = KT[kind] * m / TEST * (1 + 0.06 * g3());
    S.cur = { t0, m, kind, host, kern, end: t0 + (host + kern) / 1000 };
  }
  function up() {
    S.mode = "run"; S.upAt = S.t;
    if (crashes(S.p)) { crash(); return; }
    batch(S.t); S.probe = null; S.probeAt = S.t + 0.5;
  }
  function crash() { S.ticks.push([S.t, "red"]); if (S.ticks.length > 200) S.ticks.shift(); S.crashes++; S.cur = null; S.probe = null; S.mode = "crash"; S.downStart = S.t; S.downEnd = S.t + RESTART; }
  function down(kind, secs) { S.mode = kind; S.downStart = S.t; S.downEnd = S.t + secs; S.cur = null; S.probe = null; S.cfg++; }
  /* the reference test: the episode's input 1, 0, 2, checked at every stage, which is slow, so it runs beside the job */
  function probeEvent() {
    if (!S.probe) { S.probe = { id: S.pid++, i: 0, until: S.t + PSTAGE }; return; }
    if (++S.probe.i < STAGES.length) { S.probe.until = S.t + PSTAGE; return; }
    const ok = valuesOk(S.p), r = ok ? GOOD : BAD;
    S.results.push({ id: S.probe.id, t: S.t, cfg: S.cfg, ok, out: r.out, dx: r.dx, ms: testMs(S.p) * (1 + 0.02 * g3()), kind: pick(S.p, TEST) });
    if (S.results.length > 40) S.results.shift();
    S.probe = null; S.probeAt = S.t + PEVERY - STAGES.length * PSTAGE;
  }
  function step(target) {
    if (S.mode !== "run") {
      if (S.downEnd > target) { S.t = target; return; }
      S.t = S.downEnd; up(); return;
    }
    const tp = S.probe ? S.probe.until : S.probeAt, tn = Math.min(S.cur.end, tp);
    if (tn > target) { S.t = target; return; }
    S.t = tn;
    if (tn === S.cur.end) { const c = S.cur; S.done.push([S.t, c.host + c.kern, c.kind, c.host, c.kern]); batch(S.t); }
    else probeEvent();
  }
  up();
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: an event that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 6000) step(target);
      while (S.head < S.done.length && S.done[S.head][0] < S.t - 2) S.head++;   // keep the last 2 s of batches
      if (S.head > 4000) { S.done = S.done.slice(S.head); S.head = 0; }
    },
    set(p, id) {
      S.p = p;
      if (id === "budget" || id === "shapes") return;   // a new budget is only a number, and new shapes only change the batches from now on
      down(id === "machine" ? "move" : "restart", id === "machine" ? MOVE : RESTART);
    },
    view() {
      const all = S.done.slice(S.head).filter(b => b[0] >= S.upAt), last = all.filter(b => b[0] >= S.t - 1), times = last.map(b => b[1]);
      const n = { pref: 0, tuned: 0, fall: 0 }; for (const b of last) n[b[2]]++;
      let over = 0; for (const x of times) if (x > S.p.budget) over++;
      const res = S.results.filter(r => r.cfg === S.cfg), pr = res.length ? res[res.length - 1] : null;
      return { S, all, last, n, p50: pct(times, .5), p90: pct(times, .9), over: times.length ? over / times.length : NaN, bps: last.length,
        pr, down: S.mode !== "run", runs: last.length > 0, timeOk: pr ? pr.ms <= S.p.budget : null };
    }
  };
}
const share = v => { const t = v.last.length || 1, a = ["pref", "tuned", "fall"].filter(k => v.n[k]); return a.map(k => [k, v.n[k] / t]); };

const LAB = {
  makeSim,
  lede: L("The code runs on a new GPU. Is the job ready? A training job runs one batch after another on the new machine, and every 2 seconds it also runs a small reference test, the episode’s input 1, 0 and 2, checking what each stage computed and which kernel ran. The curve tracks the two checks the episode keeps apart, how long a batch takes against its budget and whether the test’s values are right. Pick a question below or change the setup on the left. Every change is marked on the curve, and changing the code or the machine restarts the job, as it would for real.",
    "新 GPU 上代码跑通了，就能交付了吗？一个训练任务在新机器上一个 batch 接一个 batch 地跑，每 2 秒还会跑一次小的参考测试，也就是讲解里的输入 1、0、2，逐个环节检查算出了什么、跑的是哪个 kernel。曲线记录讲解里分开的两项检查：一个 batch 用时是否在预算之内，参考测试的数值对不对。选下面一个问题，或者在左边改设置。每次改动都会标在曲线上；改代码或换机器会重启任务，和真实情况一样。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change how the weights are loaded or which kernel runs on the left, and watch the two checks on the curve.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改权重的加载方式、跑哪个 kernel，看曲线上的两项检查怎么变。"),
  flowTitle: L("THE WHOLE JOB · A TRAINING JOB ON A NEW MACHINE", "整个任务 · 新机器上的训练任务"),
  enter: "format",
  speed: 4,
  settle: 4,   // two reference tests
  controls: [
    { id: "machine", type: "seg", label: L("Machine", "机器"), short: L("the machine", "机器"), value: "new", options: [["old", L("Old", "旧机器")], ["new", L("New", "新机器")]],
      hint: p => p.machine === "new" ? L("The new GPU lacks the matrix instruction the preferred kernel needs, and the new host lacks the old vector instruction. Moving takes 20 s.", "新 GPU 没有首选 kernel 需要的矩阵指令，新主机也没有原来的向量指令。换机器要 20 秒。")
        : L("The old GPU runs the preferred kernel, and the old kernel reads the checkpoint’s column order as it is. Moving takes 20 s.", "旧 GPU 跑首选 kernel，旧 kernel 也正好按检查点的列顺序读权重。换机器要 20 秒。") },
    { id: "pack", type: "seg", label: L("Input packing on the host", "主机打包输入"), short: L("the input packing", "输入打包"), value: "portable", heavy: "portable",
      options: [["vector", L("Vector path", "向量指令版")], ["portable", L("Portable path", "通用版")]],
      hint: p => p.pack === "vector" ? L("Uses a vector instruction of the old host. Changing the code restarts the job.", "用了旧主机的一条向量指令。改代码会重启任务。") : L("Works on any host and hands the GPU the same values. Changing the code restarts the job.", "任何主机都能跑，交给 GPU 的值也一样。改代码会重启任务。") },
    { id: "loader", type: "seg", label: L("Loading the weights", "加载权重"), short: L("the weight loader", "权重加载方式"), value: "asis",
      options: [["asis", L("Bytes as stored", "原样读取")], ["convert", L("Convert by layout tag", "按布局标签转换")]],
      hint: p => p.loader === "asis" ? L("The checkpoint stores the weights column by column, and the bytes go to the kernel unchanged.", "检查点按列保存权重，字节原样交给 kernel。") : L("The loader reads the layout tag and puts every weight back in the row the kernel expects.", "加载时读布局标签，把每个权重放回 kernel 期望的那一行。") },
    { id: "kernel", type: "seg", label: L("Kernel for the layer", "这一层的 kernel"), short: L("the kernel", "kernel"), value: "auto",
      options: [["auto", L("Framework’s pick", "框架自己挑")], ["tuned", L("Tuned for the new GPU", "为新 GPU 调优")]],
      hint: p => p.kernel === "tuned" ? L("A kernel written for the new GPU, 2 ms for the test batch, but only for row counts that are multiples of 64. Other shapes still fall back.", "专为新 GPU 写的 kernel，测试 batch 只要 2 ms，但只接受行数是 64 倍数的形状，其他形状照样退回备用 kernel。")
        : L("On the new GPU the framework quietly picks a fallback that takes 4 ms for the test batch. The old GPU always runs the preferred kernel.", "在新 GPU 上框架会悄悄选一个备用 kernel，测试 batch 要 4 ms。旧 GPU 上总是跑首选 kernel。") },
    { id: "budget", type: "range", label: L("Time budget per batch", "每个 batch 的时间预算"), short: L("the budget", "预算"), value: 4, steps: [3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8], fmt: v => v + " ms",
      hint: () => L("A new budget takes effect at once, with no restart.", "预算改了立即生效，不用重启。") },
    { id: "shapes", type: "select", label: L("Batches the job runs", "任务跑的 batch"), short: L("the batches", "batch 形状"), value: "test",
      options: [["test", L("The test batch, 512 rows", "测试 batch，512 行")], ["real", L("Real batches, 300 to 700 rows", "真实 batch，300 到 700 行")], ["pad", L("Real batches, padded to multiples of 64", "真实 batch，补齐到 64 的倍数")]],
      hint: p => p.shapes === "test" ? L("Every batch is the representative one you timed.", "每个 batch 都是你计过时的那个代表性 batch。") : p.shapes === "real" ? L("7 in 10 batches have a multiple of 64 rows, the rest any size. The reference test still uses the test batch.", "十个 batch 里有七个行数是 64 的倍数，其余大小随意。参考测试仍用测试 batch。")
        : L("Every batch is padded up to a multiple of 64 rows, which costs the extra rows’ compute.", "每个 batch 都补齐到 64 的倍数行，代价是多出来那些行的计算。") }],
  questions: [
    { k: L("SAME CODE, NEW MACHINE", "同样的代码，换一台机器"), q: L("What changes when the job moves to the new machine?", "任务搬到新机器上，变了什么？"),
      set: { machine: "old", pack: "vector", loader: "asis", kernel: "auto", budget: 4, shapes: "test" }, speed: 4,
      try: L("On the old machine the job is right and on budget. Move it to the new machine and watch it crash on every start, marked as red ticks on the time axis. Then switch the input packing to the portable path and see what the reference test says once the job runs.",
        "在旧机器上，任务算得对，也在预算之内。把它搬到新机器，看它每次启动都崩溃，时间轴上的红色小标记就是一次次崩溃。再把输入打包换成通用版，等任务跑起来，看参考测试怎么说。"),
      ans: () => L(`The first failure is loud. The old host packed the input with a vector instruction the new host doesn’t have, so the job dies at the first batch, before the GPU computes anything. The portable path fixes that and hands the GPU the same 1, 0 and 2. Then the job runs without a single error, and that’s the dangerous part, because the reference test now gets ${BAD.out.join(" and ")} where it expects ${GOOD.out.join(" and ")}. The checkpoint stores the weights column by column, the kernels on the new GPU read them row by row, and nothing complains, since all six values are there. On top of that, the trace shows the fallback kernel ran, because the new GPU lacks the preferred kernel’s matrix instruction. A clean run only tells you that some kernel ran, so check what each stage computed.`,
        `第一个问题很显眼。旧主机用一条向量指令打包输入，新主机没有这条指令，所以任务在第一个 batch 就挂了，GPU 还什么都没算。换成通用版就好了，GPU 收到的仍是 1、0、2。接着任务一个错误也不报地跑了起来，危险恰恰在这里：参考测试期望 ${GOOD.out.join(" 和 ")}，拿到的却是 ${BAD.out.join(" 和 ")}。检查点按列保存权重，新 GPU 上的 kernel 按行读，六个值一个不少，所以什么也不会报错。此外运行记录显示跑的是备用 kernel，因为新 GPU 没有首选 kernel 需要的矩阵指令。跑通只说明有某个 kernel 跑了，要逐个环节检查它算出了什么。`),
      checks: [{ run: 20, expect: v => v.runs && v.pr && v.pr.ok && v.p90 < 4 && v.S.crashes === 0, says: "on the old machine the test is right and batches take about 3 ms",
        then: { set: { machine: "new" }, run: 40, expect: v => v.S.mode === "crash" && v.S.crashes >= 2 && !v.runs, says: "on the new machine the vector packing crashes the job at every start",
          then: { set: { pack: "portable" }, run: 20, expect: v => v.runs && v.pr && !v.pr.ok && v.n.fall === v.last.length, says: "with portable packing it runs without errors, on the fallback, with wrong outputs" } } }] },
    { k: L("NO ERRORS, BUT READY?", "不报错，就能交付？"), q: L("The job runs on the new GPU without errors. Is it ready?", "任务在新 GPU 上跑通了，没有报错。可以交付了吗？"),
      set: { machine: "new", pack: "portable", loader: "asis", kernel: "auto", budget: 4, shapes: "test" }, speed: 4,
      try: L("Watch the reference test in the flow. Its outputs are wrong, so switch the loader to convert by the layout tag and wait for the restart. Once the values are right, look at the batch time against the dashed budget, then switch the kernel to the one tuned for the new GPU.",
        "看流程图里的参考测试，它的输出是错的。把加载方式改成按布局标签转换，等任务重启。数值对上以后，看 batch 用时和预算虚线的差距，再把 kernel 换成为新 GPU 调优的那个。"),
      ans: p => { const f = HOST + KT.fall, t = HOST + KT.tuned;
        return L(`Not yet, and it fails each check for a different reason. The values are wrong because the kernel reads the column-ordered weights as rows, so converting by the layout tag brings the test back to ${GOOD.out.join(" and ")}, and the input gradients to ${GOOD.dx.join(", ")}. But the trace still names the fallback, and a batch takes ${HOST} ms on the host plus ${KT.fall} ms in the fallback, ${f} ms against a budget of ${p.budget}. The fallback passed every numerical test and still misses the deadline on every batch. A kernel tuned for this GPU takes ${KT.tuned} ms, so a batch takes ${t} ms and fits. A budget of ${f + 1} ms would also pass, if the job can afford it. Test correctness and speed as two separate checks, on the kernel that actually ran.`,
          `还不行，而且两项检查各有各的原因。数值错，是因为 kernel 把按列存的权重当成行来读，按布局标签转换以后，测试的输出回到 ${GOOD.out.join(" 和 ")}，输入梯度回到 ${GOOD.dx.join("、")}。可运行记录里跑的仍是备用 kernel，一个 batch 主机花 ${HOST} ms，备用 kernel 再花 ${KT.fall} ms，合计 ${f} ms，预算是 ${p.budget} ms。备用 kernel 每项数值测试都过了，却每个 batch 都超时。为这张 GPU 调优的 kernel 只要 ${KT.tuned} ms，一个 batch ${t} ms，放得下。如果任务承受得起，把预算放宽到 ${f + 1} ms 也能过。在真正跑的那个 kernel 上，把正确性和速度当成两项检查分开测。`); },
      checks: [{ run: 20, expect: v => v.runs && v.pr && !v.pr.ok, says: "the job runs without errors but the reference test gets 9 and 15",
        then: { set: { loader: "convert" }, run: 20, expect: (v, p) => v.pr && v.pr.ok && v.p90 > p.budget && v.over > 0.9, says: "converting the layout makes the values right, but every batch misses the 4 ms budget",
          then: { set: { kernel: "tuned" }, run: 20, expect: (v, p) => v.pr && v.pr.ok && v.p90 < p.budget && v.over < 0.05 && v.n.tuned === v.last.length, says: "the tuned kernel brings batches to about 3 ms, inside the budget" } } }] },
    { k: L("ONE BATCH ISN’T ENOUGH", "只测一个 batch 不够"), q: L("The test batch fits the budget. Will real batches?", "测试 batch 在预算之内，真实 batch 也一样吗？"),
      set: { machine: "new", pack: "portable", loader: "convert", kernel: "tuned", budget: 4, shapes: "test" }, speed: 4,
      try: L("Everything passes on the test batch. Switch the batches to real ones and watch the close-up, where the trace shows which kernel each batch ran. Then pad the real batches to multiples of 64 rows.",
        "测试 batch 上一切都通过。把 batch 换成真实的，看放大图，运行记录会显示每个 batch 跑的是哪个 kernel。再把真实 batch 补齐到 64 的倍数行。"),
      ans: p => L(`The tuned kernel only takes row counts that are multiples of 64, and the test batch of 512 rows is one, so the test passes every time. Real batches come in other sizes too, and for those the dispatcher quietly falls back to the ${KT.fall} ms kernel. About ${pc(REAL.fall)} of batches take the slow path, and the slowest 10% take about ${ms(REAL.p90)}, while the reference test still reports ${ms(testMs(p))}. Padding every batch up to a multiple of 64 rows wastes a few rows of compute but keeps every batch on the tuned kernel, so they all fit again. Before you call a job ready, time it on real shapes and record which kernel ran for each.`,
        `调优版 kernel 只接受行数是 64 倍数的形状，512 行的测试 batch 正好是，所以测试每次都通过。真实 batch 什么大小都有，碰到别的大小，调度器就悄悄退回 ${KT.fall} ms 的备用 kernel。大约 ${pc(REAL.fall)} 的 batch 走了慢路径，最慢那 10% 的 batch 约要 ${ms(REAL.p90)}，而参考测试报的还是 ${ms(testMs(p))}。把每个 batch 补齐到 64 的倍数行，浪费几行计算，却能让每个 batch 都走调优版，于是又全都放得下。说任务可以交付之前，要在真实形状上计时，并记下每个形状跑的是哪个 kernel。`),
      checks: [{ run: 15, expect: (v, p) => v.pr && v.pr.ok && v.timeOk && v.p90 < p.budget && v.over < 0.05, says: "on the test batch every check passes",
        then: { set: { shapes: "real" }, run: 15, expect: (v, p) => v.pr && v.timeOk && v.p90 > p.budget && v.over > 0.12 && v.n.fall > 0.2 * v.last.length && v.n.fall < 0.4 * v.last.length, says: "real batches send about 3 in 10 to the fallback and the slowest miss the budget, while the test still passes",
          then: { set: { shapes: "pad" }, run: 15, expect: (v, p) => v.p90 < p.budget && v.over < 0.05 && v.n.fall === 0, says: "padded to multiples of 64, every batch runs the tuned kernel and fits" } } }] }],

  probe: (v, p) => ({ p50: +(v.p50 || 0).toFixed(2), p90: +(v.p90 || 0).toFixed(2), over: pc(v.over), test: v.pr ? v.pr.out.join(",") + (v.timeOk ? " on time" : " late") : "-", kernels: share(v).map(([k, f]) => k + " " + pc(f)).join(" "), crashes: v.S.crashes, mode: v.S.mode }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, pr = S.probe, at = i => pr && pr.i === i ? [[pr.id, 0]] : [];
    const res = S.results.filter(r => r.cfg === S.cfg).slice(-5).map(r => [r.id, !r.ok ? 3 : r.ms <= p.budget ? 2 : 4]);
    const down = v.down, sh = share(v);
    const kern = down ? "—" : sh.length > 1 ? sh.map(([k, f]) => `${KNAME[k]} ${pc(f)}`).join("\n") : sh.length ? L(`${KNAME[sh[0][0]]}\nran`, `跑的是\n${KNAME[sh[0][0]]}`) : "—";
    const asis = p.loader === "asis", newM = p.machine === "new";
    return {
      format: { dots: at(0), text: "\n\n" + (S.mode === "crash" ? L("illegal\ninstruction", "非法指令") : p.pack === "vector" ? L("vector pack\n1, 0, 2", "向量打包\n1, 0, 2") : L("portable\n1, 0, 2", "通用打包\n1, 0, 2")) },
      launch: { dots: at(1), text: "\n\n" + (S.mode === "move" ? L("moving\nmachines", "换机器中") : S.mode === "restart" ? L("restarting", "重启中") : S.mode === "crash" ? L("crashed", "崩溃") : kern) },
      memory: { dots: at(2), text: "\n\n" + (!newM ? L("by column\nas stored", "按列\n原样读") : asis ? L("columns read\nas rows", "列当成\n行来读") : L("columns\n→ rows", "列\n→ 行")) },
      tiles: { dots: at(3), gauge: v.runs ? clamp(v.p90 / p.budget, 0, 1) : 0, gaugeLabel: v.runs ? `${v.p90.toFixed(1)}/${p.budget} ms` : "—" },
      combine: { dots: at(4), text: "\n\n" + (v.pr ? L(`grads\n${v.pr.dx.join(", ")}`, `梯度\n${v.pr.dx.join(", ")}`) : "—") },
      output: { dots: [...at(5), ...res], text: "\n\n" + (v.pr ? L(`out ${v.pr.out.join(", ")}`, `输出 ${v.pr.out.join(", ")}`) : "—") }
    };
  },
  verdict(v, p) {
    const S = v.S, left = Math.round(Math.max(0, S.downEnd - S.t));
    if (S.mode === "move") return { head: L("Moving the job", "搬迁任务中"), cls: "warn", hot: "launch", text: L(`The job moves to the ${p.machine} machine and loads its checkpoint there, so no batches run for about ${left} s.`, `任务搬到${p.machine === "new" ? "新" : "旧"}机器上，在那里读回检查点，大约 ${left} 秒里不跑 batch。`) };
    if (S.mode === "restart") return { head: L("Restarting the job", "重启任务中"), cls: "warn", hot: "launch", text: L(`The job restarts with the new code and loads its checkpoint, so no batches run for about ${left} s.`, `任务用新代码重启，读回检查点，大约 ${left} 秒里不跑 batch。`) };
    if (S.mode === "crash") return { head: L("Crashes on the host at every start", "每次启动都在主机上崩溃"), cls: "bad", hot: "format", text: L("The input packing uses a vector instruction this host doesn’t have, so the job dies before the GPU does anything.", "输入打包用了这台主机没有的向量指令，GPU 还没开始算，任务就挂了。") };
    if (!v.runs) return { head: L("Starting up", "启动中"), cls: "warn", text: L("No batch has finished yet.", "还没有 batch 跑完。") };
    if (!v.pr) return { head: L("Waiting for the reference test", "等参考测试"), cls: "warn", text: L("Batches run, but nothing says yet whether they compute the right thing.", "batch 在跑，但还不知道算得对不对。") };
    if (!v.pr.ok) return { head: L("Runs, but the outputs are wrong", "能跑，但输出是错的"), cls: "bad", hot: "memory", text: L(`The reference test expects ${GOOD.out.join(" and ")} but gets ${v.pr.out.join(" and ")}, because the column-ordered weights are read as rows.`, `参考测试期望 ${GOOD.out.join(" 和 ")}，拿到的却是 ${v.pr.out.join(" 和 ")}，因为按列存的权重被当成了行。`) };
    if (v.p90 > p.budget && v.timeOk) return { head: L("The test fits, real batches don’t", "测试放得下，真实 batch 放不下"), cls: "bad", hot: "launch", text: L(`The test batch takes ${ms(v.pr.ms)}, but ${pc(v.n.fall / v.last.length)} of real batches fall back to the slow kernel and the slowest 10% take ${ms(v.p90)}.`, `测试 batch 只要 ${ms(v.pr.ms)}，可 ${pc(v.n.fall / v.last.length)} 的真实 batch 退回了慢 kernel，最慢那 10% 要 ${ms(v.p90)}。`) };
    if (v.p90 > p.budget) return { head: L("Right, but over budget", "算对了，但超时"), cls: "bad", hot: "launch", text: L(`The values match, but the slowest 10% of batches take ${ms(v.p90)} against a ${p.budget} ms budget, and the trace shows the ${KNAME[share(v).sort((a, b) => b[1] - a[1])[0][0]]} kernel ran.`, `数值对上了，可最慢那 10% 的 batch 要 ${ms(v.p90)}，预算是 ${p.budget} ms，运行记录显示跑的是${KNAME[share(v).sort((a, b) => b[1] - a[1])[0][0]]} kernel。`) };
    return { head: L("Right and on budget", "算对了，也在预算内"), cls: "good", text: L(`The reference test matches and ${pc(1 - v.over)} of batches finish within ${p.budget} ms.`, `参考测试对得上，${pc(1 - v.over)} 的 batch 在 ${p.budget} ms 内完成。`) };
  },
  metrics(v, p) {
    const sh = share(v);
    return [
      [L("Slowest 10% of batches", "最慢 10% 的 batch"), v.runs ? ms(v.p90) : "—", L(`budget ${p.budget} ms · ${pc(v.over)} over`, `预算 ${p.budget} ms · 超时 ${pc(v.over)}`)],
      [L("Reference test outputs", "参考测试的输出"), v.pr ? v.pr.out.join(", ") : "—", L(`expects ${GOOD.out.join(", ")}`, `期望 ${GOOD.out.join(", ")}`) + (v.pr ? (v.pr.ok ? " ✓" : " ✗") : "")],
      [L("Kernel that ran", "跑的 kernel"), sh.length ? KNAME[sh.sort((a, b) => b[1] - a[1])[0][0]] : "—", sh.length > 1 ? sh.map(([k, f]) => `${KNAME[k]} ${pc(f)}`).join(" · ") : L("from the trace of the last second", "来自最近一秒的运行记录")],
      [L("Batches per second", "每秒 batch 数"), v.runs ? v.bps : 0, L(`median batch ${ms(v.p50)}`, `中位数 ${ms(v.p50)}`)]];
  },
  formula(p, v) {
    const k = pick(p, TEST), t = HOST + KT[k], ok = valuesOk(p), r = ok ? GOOD : BAD;
    return L(`test batch = host ${HOST} ms + ${KNAME[k]} ${KT[k]} ms = ${t} ms · budget ${p.budget} ms → ${t <= p.budget ? "fits" : "over by " + (t - p.budget) + " ms"}
outputs = 1 × row 1 + 2 × row 3 = ${r.out.join(", ")} · reference ${GOOD.out.join(", ")}${ok ? "" : " (columns read as rows)"}
input gradients = row sums = ${r.dx.join(", ")} · reference ${GOOD.dx.join(", ")}`,
      `测试 batch = 主机 ${HOST} ms + ${KNAME[k]} ${KT[k]} ms = ${t} ms · 预算 ${p.budget} ms → ${t <= p.budget ? "放得下" : "超出 " + (t - p.budget) + " ms"}
输出 = 1 × 第 1 行 + 2 × 第 3 行 = ${r.out.join(", ")} · 参考 ${GOOD.out.join(", ")}${ok ? "" : "（列被当成了行）"}
输入梯度 = 每行之和 = ${r.dx.join(", ")} · 参考 ${GOOD.dx.join(", ")}`);
  },
  chart: {
    title: L("TIME PER BATCH AGAINST THE BUDGET, IN MS", "每个 batch 的用时与预算（毫秒）"), every: 0.5, span: 90, min: 6, rightMin: 80,
    series: [
      { key: "p90", label: L("slowest 10% of batches take at least", "最慢 10% 的 batch 至少要"), color: "blue" },
      { key: "budget", label: L("the budget", "预算"), color: "ink-3", dash: true },
      { key: "test", label: L("reference test values right, %", "参考测试数值正确 %"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ p90: v.runs && !v.down ? v.p90 : undefined, budget: p.budget, test: v.pr && !v.down ? (v.pr.ok ? 100 : 0) : undefined }),
    ticks: v => v.S.ticks, tickLabel: L("the job crashed", "任务崩溃")
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE LAUNCH · WHICH KERNEL EACH BATCH RAN, AND HOW LONG IT TOOK", "放大主机下发 · 每个 batch 跑了哪个 kernel，用了多久"),
    note: (p, v) => v.runs ? L(`${v.last.length} batches in the last second`, `最近一秒 ${v.last.length} 个 batch`) : L("no batches", "没有 batch"),
    legend: [["ink-3", L("host work, packing the input", "主机工作：打包输入")], ["green", L("preferred or tuned kernel", "首选或调优版 kernel")], ["orange", L("fallback kernel", "备用 kernel")], ["red", L("the budget", "预算"), "line dash"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, font = (wt, s) => { g.font = `${wt} ${s || fs}px Inter,system-ui,sans-serif`; };
      const lw = Math.round(clamp(w * 0.34, 110, 240)), rx = lw + (small ? 14 : 26), rw = w - rx;
      /* the dispatch: what the framework could run for a matrix multiply, and what it did */
      const sh = {}; for (const [k, f] of share(v)) sh[k] = f;
      const newM = p.machine === "new", bx = Math.round(lw * 0.3), opts = [["pref", L("preferred · matrix instr.", "首选 · 矩阵指令")], ["tuned", L("tuned for new GPU", "新 GPU 调优版")], ["fall", L("fallback", "备用")]];
      font(600); g.fillStyle = C.ink2; g.textAlign = "left"; g.fillText(K.clip(g, L("which kernel runs", "跑哪个 kernel"), lw), 0, 11);
      const my = 20 + (h - 30) / 2; K.round(g, 0, my - 16, bx - 6, 32, 6); g.fillStyle = C.blueSoft; g.fill(); g.strokeStyle = C.blue; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = C.ink; font(600); g.textAlign = "center"; g.fillText(K.clip(g, small ? "A·B" : "matmul", bx - 10), (bx - 6) / 2, my + 4);
      opts.forEach(([k, name], i) => {
        const y = 24 + i * (h - 34) / 3, bh = Math.min(40, (h - 34) / 3 - 8), on = (sh[k] || 0) > 0 && !v.down;
        const gone = (k === "pref" && newM) || (k === "tuned" && (!newM || p.kernel !== "tuned"));
        g.strokeStyle = on ? (k === "fall" ? C.orange : C.green) : C.line2; g.lineWidth = on ? 2.5 : 1; g.setLineDash(gone ? [3, 3] : []);
        g.beginPath(); g.moveTo(bx - 6, my); g.lineTo(bx + 6, my); g.lineTo(bx + 6, y + bh / 2); g.lineTo(bx + 14, y + bh / 2); g.stroke(); g.setLineDash([]);
        K.round(g, bx + 14, y, lw - bx - 14, bh, 6); g.fillStyle = on ? (k === "fall" ? C.orangeSoft : C.greenSoft) : C.paper; g.fill(); g.strokeStyle = on ? (k === "fall" ? C.orange : C.green) : C.line2; g.lineWidth = 1; g.stroke();
        g.fillStyle = gone ? C.ink3 : C.ink; font(on ? 700 : 500); g.textAlign = "left";
        g.fillText(K.clip(g, name, lw - bx - 22), bx + 19, y + bh / 2 - (bh > 30 ? 3 : -4));
        if (bh > 30) { font(500, fs - 0.5); g.fillStyle = C.ink3;
          g.fillText(K.clip(g, gone ? (k === "pref" ? L("missing on this GPU", "这张 GPU 没有") : L("not in this build", "这一版没有")) : on ? pc(sh[k]) + L(" of batches", " 的 batch") : L("not picked", "没被选中"), lw - bx - 22), bx + 19, y + bh / 2 + 11); }
      });
      /* the last batch, then every batch of the last 2 s, against the budget */
      const top = 6, xmax = Math.max(8, p.budget + 2), X = t => rx + rw * t / xmax, all = v.all, lastB = all.length ? all[all.length - 1] : null;
      const kc = k => k === "fall" ? C.orange : C.green;
      font(600); g.textAlign = "left"; g.fillStyle = C.ink2;
      g.fillText(K.clip(g, lastB ? L(`last batch · host ${lastB[3].toFixed(1)} + ${KNAME[lastB[2]]} ${lastB[4].toFixed(1)} = ${lastB[1].toFixed(1)} ms`, `最近一个 batch · 主机 ${lastB[3].toFixed(1)} + ${KNAME[lastB[2]]} ${lastB[4].toFixed(1)} = ${lastB[1].toFixed(1)} ms`) : L("last batch", "最近一个 batch"), rw), rx, top + 6);
      if (lastB && !v.down) { g.fillStyle = C.ink3; g.fillRect(X(0), top + 12, X(lastB[3]) - X(0), 16); g.fillStyle = kc(lastB[2]); g.fillRect(X(lastB[3]), top + 12, X(lastB[1]) - X(lastB[3]), 16); }
      const hy = top + 46, hb = h - 20, hh = hb - hy, bw = 0.25, nb = Math.ceil(xmax / bw), fast = new Array(nb).fill(0), slow = new Array(nb).fill(0);
      let mx = 1;
      for (const b of all) { const i = Math.min(nb - 1, Math.floor(b[1] / bw)); (b[2] === "fall" ? slow : fast)[i]++; }
      for (let i = 0; i < nb; i++) mx = Math.max(mx, fast[i] + slow[i]);
      g.fillStyle = C.fill; g.fillRect(rx, hy, rw, hh);
      if (!v.down) for (let i = 0; i < nb; i++) {
        const x0 = X(i * bw) + .5, x1 = X((i + 1) * bw) - .5, a = fast[i] / mx * hh, b = slow[i] / mx * hh;
        if (a) { g.fillStyle = C.green; g.fillRect(x0, hb - a, x1 - x0, a); }
        if (b) { g.fillStyle = C.orange; g.fillRect(x0, hb - a - b, x1 - x0, b); }
      }
      g.strokeStyle = C.red; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X(p.budget), top + 10); g.lineTo(X(p.budget), hb); g.stroke(); g.setLineDash([]);
      font(600); g.fillStyle = C.red; g.textAlign = X(p.budget) > rx + rw - 90 ? "right" : "left";
      g.fillText(K.clip(g, L(`budget ${p.budget} ms · ${pc(v.over)} over`, `预算 ${p.budget} ms · 超时 ${pc(v.over)}`), rw * .45), X(p.budget) + (g.textAlign === "right" ? -4 : 4), hy + 12);
      font(500); g.fillStyle = C.ink3; g.textAlign = "center";
      for (let t = 0; t <= xmax; t += 2) g.fillText(t + (t === 0 ? " ms" : ""), clamp(X(t), rx + 14, rx + rw - 10), h - 6);
      g.textAlign = "left"; g.fillText(K.clip(g, L("every batch of the last 2 s", "最近 2 秒的每个 batch"), rw * .5), rx + 4, hy + 12);
      if (v.down) {
        const t = S.mode === "crash" ? L(`Crashed · illegal instruction while packing the input · restarting in ${fmtT(Math.max(0, S.downEnd - S.t))}`, `崩溃 · 打包输入时遇到非法指令 · ${fmtT(Math.max(0, S.downEnd - S.t))} 后重启`)
          : S.mode === "move" ? L(`Moving the job to the ${p.machine} machine · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `把任务搬到${p.machine === "new" ? "新" : "旧"}机器 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`)
          : L(`Restarting the job · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `重启任务 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`);
        g.fillStyle = C.paper; g.globalAlpha = .92; g.fillRect(rx, h / 2 - 22, rw, 44); g.globalAlpha = 1; g.fillStyle = C.ink; font(700, small ? 12 : 14); g.textAlign = "center";
        K.lines(g, t, rw - 16).forEach((s, i, a) => g.fillText(s, rx + rw / 2, h / 2 + 5 + (i - (a.length - 1) / 2) * 16));
      }
    }
  },
  how: [
    [L("The host packs a batch", "主机打包一个 batch"), L("Each batch starts on the host, which packs the input for the GPU in about 1 ms. The vector path uses an instruction only the old host has, so on the new host the job crashes right there. The portable path hands the GPU the same values on either host.", "每个 batch 先在主机上打包输入，交给 GPU，大约 1 ms。向量指令版用了只有旧主机才有的指令，所以在新主机上任务当场崩溃。通用版在哪台主机上交给 GPU 的值都一样。")],
    [L("The framework picks a kernel", "框架挑一个 kernel"), L("The layer asks for a matrix multiply, and the framework decides which kernel runs. The preferred one needs a matrix instruction the new GPU lacks, so there it quietly runs a fallback, unless a kernel tuned for this GPU covers the batch’s shape. The caller never sees the switch, only the trace does.", "这一层只说要做矩阵乘，跑哪个 kernel 由框架决定。首选 kernel 需要一条新 GPU 没有的矩阵指令，所以在新 GPU 上它会悄悄改跑备用 kernel，除非有为这张 GPU 调优的 kernel 能接这个形状。调用方看不到这个切换，只有运行记录看得到。")],
    [L("The weights are read", "读权重"), L("The checkpoint stores the weights column by column. The old kernel read them that way, but the new kernels read rows, so unless the loader converts by the layout tag, every value is there and in the wrong place.", "检查点按列保存权重。旧 kernel 就是按列读的，新 kernel 却按行读，所以除非加载时按布局标签转换，六个值一个不少，位置却全错了。")],
    [L("The reference test checks each stage", "参考测试逐个环节检查"), L("Every 2 seconds the job runs the episode’s input, 1, 0 and 2, through the same path and checks each stage, what the GPU received, which kernel ran, the outputs against 11 and 14 and the input gradients against 3, 7 and 11. Then it times the test batch against the budget.", "每 2 秒，任务让讲解里的输入 1、0、2 走一遍同样的路径，逐个环节检查：GPU 收到了什么、跑了哪个 kernel、输出是不是 11 和 14、输入梯度是不是 3、7、11。最后给测试 batch 计时，和预算比较。")],
    [L("Real batches vary", "真实 batch 大小不一"), L("With real batches, the row count changes from batch to batch, and so does the kernel time. A batch whose rows aren’t a multiple of 64 can’t use the tuned kernel, so it falls back, even though the test batch never does.", "换成真实 batch，每个 batch 的行数都不一样，kernel 用时也跟着变。行数不是 64 倍数的 batch 用不了调优版 kernel，只能退回备用，而测试 batch 从来不会。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the time within which 9 in 10 batches of the last second finished, and the dashed line is the budget, so blue above dashed means batches miss it. The orange line on the right axis is the reference test, 100 when its values are right and 0 when they’re wrong. The two are separate checks, and a job is ready only when both pass. Red ticks on the time axis are crashes, and a restart leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是最近一秒里九成 batch 完成所用的时间，虚线是预算，蓝线高过虚线就说明有 batch 超时。右轴上的橙线是参考测试，数值对是 100，错是 0。这是两项独立的检查，两项都过了，任务才算可以交付。时间轴上的红色小标记是崩溃，重启时曲线会断开。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, built on the episode’s toy example. The layer multiplies the input 1, 0 and 2 by a 3 × 2 matrix stored column by column, the loss is the sum of the two outputs, and the times are the episode’s made-up ones. The host packs a batch in about 1 ms, the fallback takes 4 ms for the test batch of 512 rows, and the preferred kernel on the old GPU and the tuned kernel on the new one take 2 ms, which is the figure the episode’s earlier calculator used. Kernel times scale with a batch’s rows and vary by a few percent, and the host stalls for an extra 1.5 ms on 1 batch in 100. The tuned kernel taking only multiples of 64 rows is this page’s assumption, a stand-in for the shapes a specialized kernel supports. Real batches have a multiple of 64 rows between 384 and 640 seven times in ten, and otherwise any number from 300 to 700. A batch runs on the host and then on the GPU, with no overlap. A code change restarts the job in 8 s, moving machines takes 20 s, and a crashed job is restarted after 8 s. The reference test runs every 2 seconds and spends 0.25 s on each stage, because it copies every intermediate back to compare it. No real GPU, framework or kernel library is modeled, and which kernel a framework picks depends on the framework, its version and the device.",
    "这是一个近似模型，在浏览器里实时运行，基于讲解里的玩具例子：这一层把输入 1、0、2 乘以一个按列存储的 3 × 2 矩阵，loss 是两个输出之和，时间也都是讲解里假设的。主机打包一个 batch 约 1 ms；备用 kernel 处理 512 行的测试 batch 要 4 ms；旧 GPU 上的首选 kernel 和新 GPU 上的调优版要 2 ms，这个数取自讲解原先的计算器。kernel 用时按 batch 的行数缩放，并有百分之几的波动；每 100 个 batch 里有 1 个主机会多卡 1.5 ms。调优版只接受 64 倍数行，是本页的假设，代表专用 kernel 只支持某些形状。真实 batch 十个里有七个的行数是 384 到 640 之间 64 的倍数，其余是 300 到 700 之间的任意值。一个 batch 先在主机上跑，再在 GPU 上跑，两者不重叠。改代码后任务 8 秒重启，换机器要 20 秒，崩溃后 8 秒重启。参考测试每 2 秒跑一次，每个环节花 0.25 秒，因为它要把每个中间结果拷回来比对。本页没有模拟任何真实的 GPU、框架或 kernel 库；框架挑哪个 kernel，取决于框架、版本和设备。")
};

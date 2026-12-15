/* Low precision on two made-up devices, live. Built by scripts/lab.py into episodes/low-precision-break-even/interactive.html;
   checked headless by scripts/lab_check.py. Devices A and B are the episode's: they differ only in what scaling and
   packing cost (A 1 + 1 units, B 4 + 2), the original layer takes 10 units and the low-precision multiply 6 on both.
   The new scaling (B 4 → 3) is the episode's too. The upstream op, the other work in a step, the widths and the
   timing noise are this page's assumptions. */
const DEV = { A: { scale: 1, pack: 1, fast: 0.75 }, B: { scale: 4, pack: 2, fast: 3 } };
const UNIT = 0.05, CALLS = 16, OTHER = 40, UP = 1, REDEPLOY = 6, MOVE = 15, REF = 4096;   // UNIT: seconds per time unit on this page
const u = x => isFinite(x) ? (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1)) : "—";
const n0 = x => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function cost(p) {
  const f = p.width / REF, d = DEV[p.device] || DEV.A, low = p.precision === "low", direct = low && p.pack === "direct";
  const base = 10 * f, mul = low ? 6 * f : base, scale = low ? (p.scaling === "new" ? d.fast : d.scale) : 0, pack = low && !direct ? d.pack : 0;
  const up = UP + (direct ? p.extra : 0), layer = mul + scale + pack;
  return { f, base, mul, scale, pack, up, layer, over: scale + pack, be: base - mul, low, direct,
    step: CALLS * (up + layer) + OTHER, stepBase: CALLS * (UP + base) + OTHER };
}
const PH = ["up", "scale", "pack", "mul"];

function makeSim(p0) {
  const R = makeRng(p0.seed), gs = () => R() + R() + R() - 1.5;
  const S = { t: 0, goal: 0, p: p0, c: cost(p0), mode: "run", downEnd: 0, upAt: 0, cfg: 0, cur: null, i: 0, other: null, calls: [], id: 0, steps: 0, stepT0: 0 };
  function call() {
    const c = S.c, j = () => Math.exp(0.05 * gs() * 1.4), d = { up: c.up * j(), scale: c.scale * j(), pack: c.pack * j(), mul: c.mul * j() * (R() < 0.02 ? 1.2 : 1) };
    const vals = []; for (let k = 0; k < 8; k++) vals.push(gs() * (R() < 0.15 ? 3 : 1));
    S.cur = { id: S.id++, d, k: 0, t0: S.t, at: S.t, until: S.t + d.up * UNIT, vals, cfg: S.cfg };
  }
  function phaseDone() {
    const c = S.cur;
    while (++c.k < PH.length && !(c.d[PH[c.k]] > 0)) { }
    if (c.k < PH.length) { c.at = S.t; c.until = S.t + c.d[PH[c.k]] * UNIT; return; }
    S.calls.push({ id: c.id, t: S.t, cfg: c.cfg, up: c.d.up, scale: c.d.scale, pack: c.d.pack, mul: c.d.mul, layer: c.d.scale + c.d.pack + c.d.mul, t0: c.t0, vals: c.vals });
    if (S.calls.length > 80) S.calls.shift();
    S.cur = null;
    if (++S.i < CALLS) call(); else S.other = { until: S.t + OTHER * UNIT * Math.exp(0.03 * gs()), at: S.t };
  }
  function startStep() { S.i = 0; S.other = null; S.stepT0 = S.t; call(); }
  function step(target) {
    if (S.mode !== "run") {
      if (S.downEnd > target) { S.t = target; return; }
      S.t = S.downEnd; S.mode = "run"; S.upAt = S.t; startStep(); return;
    }
    const next = S.cur ? S.cur.until : S.other.until;
    if (next > target) { S.t = target; return; }
    S.t = next;
    if (S.cur) phaseDone(); else { S.steps++; startStep(); }
  }
  startStep();
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: an event that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 2000) step(target);
    },
    set(p, id) {
      S.p = p; S.c = cost(p);
      if (id === "extra") { if (S.cur && S.cur.k === 0 && S.c.direct) { } return; }   // a what-if on the op before the layer: it applies from the next call
      S.cfg++; S.cur = null; S.other = null; S.mode = id === "device" ? "move" : "deploy"; S.downEnd = S.t + (id === "device" ? MOVE : REDEPLOY);
    },
    view() {
      const mine = S.calls.filter(x => x.cfg === S.cfg), last = mine.slice(-6), n = last.length, avg = k => n ? last.reduce((a, x) => a + x[k], 0) / n : NaN;
      const w16 = mine.slice(-CALLS), per = w16.length ? w16.reduce((a, x) => a + x.up + x.layer, 0) / w16.length : NaN;
      return { S, c: S.c, n, layer: avg("layer"), mul: avg("mul"), scale: avg("scale"), pack: avg("pack"), up: avg("up"),
        step: isFinite(per) ? (CALLS * per + OTHER) * UNIT : NaN, down: S.mode !== "run" };
    }
  };
}
/* how the layer compares with the original, and whether the op before it got slower */
function state(v) {
  const c = v.c;
  if (!c.low) return "orig";
  if (!(v.n >= 3)) return "wait";
  if (c.direct && v.up > UP + 0.3 && v.layer + v.up > c.base + UP + 0.3) return "moved";
  const r = v.layer / c.base;
  return r < 0.96 ? "win" : r > 1.04 ? "lose" : "tie";
}

const LAB = {
  makeSim,
  lede: L("Why does lower precision help on one GPU and hurt on another? A training job runs 16 copies of one layer in every step, and you choose whether that layer multiplies in its original precision or in low precision, on device A or device B. Low precision needs its input scaled and packed first, and the close-up times each call stage by stage against the original layer. Pick a question below or change anything on the left. Every change is marked on the curve, and changing the code or the device redeploys the job first.",
    "同样降精度，为什么一张卡变快，另一张反而变慢？一个训练任务每步要跑 16 次同一层，你来决定这一层用原来的精度还是低精度做乘法，跑在设备 A 还是设备 B 上。低精度要先把输入缩放、重排，放大图会把每次调用逐段计时，和原来的层比较。选下面一个问题，或者随意改左边的设置。每次改动都会标在曲线上；改代码或换设备会先重新部署任务。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch the layer to low precision on the left and watch the whole layer against the multiply alone.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边把这一层换成低精度，比较整层和单看乘法的用时。"),
  flowTitle: L("THE WHOLE JOB · ONE LAYER IN A TRAINING STEP", "整个任务 · 训练步里的一层"),
  enter: "format",
  speed: 1,
  settle: 3,
  controls: [
    { id: "device", type: "seg", label: L("Device", "设备"), short: L("the device", "设备"), value: "A", options: [["A", L("Device A", "设备 A")], ["B", L("Device B", "设备 B")]],
      hint: p => { const d = DEV[p.device]; return L(`Made up, like the episode’s. Scaling takes ${d.scale} unit${d.scale > 1 ? "s" : ""} and packing ${d.pack}${p.device === "B" ? ", with extra instructions and a copy" : ""}. Moving the job takes ${MOVE} s.`, `和讲解里一样是虚构的设备。缩放要 ${d.scale} 个单位，重排要 ${d.pack} 个${p.device === "B" ? "，因为要多几条指令和一次拷贝" : ""}。搬任务要 ${MOVE} 秒。`); } },
    { id: "precision", type: "seg", label: L("The layer multiplies in", "这一层的乘法精度"), short: L("the precision", "精度"), value: "orig", options: [["orig", L("Original precision", "原精度")], ["low", L("Low precision", "低精度")]],
      hint: p => { const c = cost(p); return L(`The original layer takes ${u(c.base)} units, and the low-precision multiply ${u(6 * c.f)}. Changing the code redeploys the job.`, `原来的层要 ${u(c.base)} 个单位，低精度乘法要 ${u(6 * c.f)} 个。改代码会重新部署任务。`); } },
    { id: "pack", type: "seg", label: L("Packing", "重排"), short: L("the packing", "重排方式"), value: "pack", options: [["pack", L("A separate step", "单独一步")], ["direct", L("Upstream writes it", "由上游直接写出")]],
      hint: p => p.pack === "direct" ? L("The op before the layer writes the packed layout itself, so the layer skips packing.", "这一层之前的算子直接写出重排好的布局，这一层就不用再重排。") : L("The layer packs its scaled input into the order the multiply reads.", "这一层把缩放后的输入重排成乘法要的顺序。") },
    { id: "extra", type: "range", label: L("Extra time upstream for that", "上游为此多花的时间"), short: L("the extra time upstream", "上游多花的时间"), value: 0, steps: [0, 0.5, 1, 1.5, 2, 3], fmt: v => v + L(" units", " 个单位"),
      hint: p => p.pack === "direct" ? L("What the op before the layer pays to write the packed layout. It applies from the next call, with no redeploy.", "上游算子写出重排布局要多付的时间。从下一次调用起生效，不用重新部署。") : L("Only matters when the op upstream writes the packed layout.", "只有让上游直接写出重排布局时才起作用。") },
    { id: "scaling", type: "seg", label: L("Scaling kernel", "缩放的 kernel"), short: L("the scaling", "缩放 kernel"), value: "old", options: [["old", L("As it is", "现有的")], ["new", L("New scaling", "新的缩放")]],
      hint: p => { const d = DEV[p.device]; return L(`On device ${p.device} the new scaling takes ${d.fast} unit${d.fast === 1 ? "" : "s"} instead of ${d.scale}.`, `在设备 ${p.device} 上，新的缩放要 ${d.fast} 个单位，原来是 ${d.scale} 个。`); } },
    { id: "width", type: "seg", label: L("The layer’s output width", "这一层的输出宽度"), short: L("the width", "输出宽度"), value: 4096, options: [[1024, "1,024"], [4096, "4,096"], [16384, "16,384"]],
      hint: p => L(`The multiply grows with the width, while scaling and packing work on the input and don’t. At ${n0(p.width)} the original layer takes ${u(cost(p).base)} units.`, `乘法随宽度增长，缩放和重排只处理输入，不随宽度变。宽 ${n0(p.width)} 时原来的层要 ${u(cost(p).base)} 个单位。`) }],
  questions: [
    { k: L("SAME MULTIPLY, OPPOSITE RESULT", "同样的乘法，相反的结果"), q: L("Why does low precision speed the layer up on device A but slow it down on device B?", "为什么低精度让设备 A 上的这一层变快，在设备 B 上反而变慢？"),
      set: { device: "A", precision: "orig", pack: "pack", extra: 0, scaling: "old", width: 4096 }, speed: 1,
      try: L("The layer takes 10 units in its original precision. Switch it to low precision and compare the blue line, the whole layer, with the green line, the multiply alone. Then move the job to device B and watch which line moves.",
        "原精度下这一层要 10 个单位。把它换成低精度，比较蓝线（整层）和绿线（单看乘法）。再把任务搬到设备 B，看哪条线动了。"),
      ans: () => { const a = DEV.A, b = DEV.B;
        return L(`Both devices run the same multiply, 6 units instead of 10, so a timer around the multiply alone says both win. But the low-precision multiply needs its input scaled into the smaller format, with one scale for every block of values, and packed in the order it reads. On device A that takes ${a.scale} unit to scale and ${a.pack} to pack, so the layer takes ${6 + a.scale + a.pack} and saves ${10 - 6 - a.scale - a.pack}. On device B the same steps need extra instructions and a copy, ${b.scale} units to scale and ${b.pack} to pack, so the layer takes ${6 + b.scale + b.pack} and loses ${6 + b.scale + b.pack - 10}. The multiply saves 4 units, which makes 4 units of overhead the break-even point, and the device decides which side of it the layer lands on. Time the whole layer on the device you’ll run, because the multiply alone can’t tell you.`,
          `两台设备跑的是同一个乘法，从 10 个单位降到 6 个，所以只给乘法计时，两边都像是赢了。可低精度乘法要先把输入缩放进更小的格式，每一块值共用一个缩放系数，再按乘法读取的顺序重排。设备 A 上缩放要 ${a.scale} 个单位、重排 ${a.pack} 个，整层 ${6 + a.scale + a.pack} 个，省了 ${10 - 6 - a.scale - a.pack} 个。设备 B 上同样的步骤要多几条指令和一次拷贝，缩放 ${b.scale} 个、重排 ${b.pack} 个，整层 ${6 + b.scale + b.pack} 个，多花了 ${6 + b.scale + b.pack - 10} 个。乘法省下 4 个单位，所以额外开销的持平点就是 4 个单位，这一层落在哪一边，由设备决定。要在实际运行的设备上给整层计时，单看乘法看不出来。`); },
      checks: [{ run: 15, expect: v => state(v) === "orig" && Math.abs(v.layer - 10) < 0.4, says: "the original layer takes 10 units on device A",
        then: { set: { precision: "low" }, run: 20, expect: v => state(v) === "win" && Math.abs(v.layer - 8) < 0.4 && Math.abs(v.mul - 6) < 0.3, says: "in low precision the multiply takes 6 and the layer 8 on device A",
          then: { set: { device: "B" }, run: 30, expect: v => state(v) === "lose" && Math.abs(v.layer - 12) < 0.5 && Math.abs(v.mul - 6) < 0.3, says: "on device B the same multiply takes 6 but the layer takes 12" } } }] },
    { k: L("RESCUING DEVICE B", "救一救设备 B"), q: L("Can low precision still win on device B?", "在设备 B 上，低精度还能赢吗？"),
      set: { device: "B", precision: "low", pack: "pack", extra: 0, scaling: "old", width: 4096 }, speed: 1,
      try: L("Here the layer takes 12 units. Let the op before it write the packed layout and watch the layer reach a tie. Then give that op 2 units of extra time and look at the step time on the right axis. Set it back to 0 and switch to the new scaling.",
        "这里一层要 12 个单位。让上游算子直接写出重排布局，看这一层回到持平。再让上游多花 2 个单位，看右轴上的训练步用时。把它调回 0，换上新的缩放。"),
      ans: () => L("Device B spends 6 units scaling and packing, 2 more than the 4 the multiply saves. If the op before the layer can write the packed layout itself at no extra cost, the packing disappears and the layer ties the original at 10. That saving is real only if the op before it doesn’t slow down, though. When it spends 2 more units writing that layout, the layer’s timer still says 10 while the step gets slower, so the cost has only moved. With that cost really gone, a scaling kernel that takes 3 units instead of 4 brings the layer to 9, below the original at last. Because the multiply stayed the same through these tests, each saving belongs to one change, 2 units to the layout and 1 to the scaling.",
        "设备 B 缩放加重排要 6 个单位，比乘法省下的 4 个多出 2 个。如果这一层之前的算子能直接写出重排布局，而且不多花时间，重排这一步就没了，这一层和原来持平，都是 10。但只有上游没有变慢，这笔节省才是真的。上游为写这个布局多花 2 个单位时，这一层的计时仍是 10，训练步却变慢了，开销只是挪了地方。等这笔开销真的没了，再换一个只要 3 个单位（原来 4 个）的缩放 kernel，这一层降到 9，终于比原来快。这几次测试里乘法始终没变，所以每一份节省都能归到一处改动：2 个单位来自布局，1 个来自缩放。"),
      checks: [{ run: 15, expect: v => state(v) === "lose" && Math.abs(v.layer - 12) < 0.5, says: "low precision on device B: the layer takes 12 units",
        then: { set: { pack: "direct" }, run: 20, expect: v => state(v) === "tie" && Math.abs(v.layer - 10) < 0.4, says: "with the packed layout written upstream for free, the layer ties at 10",
          then: { set: { extra: 2 }, run: 15, expect: (v, p) => state(v) === "moved" && Math.abs(v.layer - 10) < 0.4 && v.step > cost(Object.assign({}, p, { extra: 0 })).step * UNIT * 1.05, says: "with 2 extra units upstream the layer still reads 10 but the step gets slower",
            then: { set: { extra: 0, scaling: "new" }, run: 20, expect: v => state(v) === "win" && Math.abs(v.layer - 9) < 0.4, says: "with no extra upstream cost and the new scaling, the layer takes 9" } } } }] },
    { k: L("ONE LAYER ISN’T THE MODEL", "一层不代表整个模型"), q: L("Low precision wins on device A for this layer. Does it win for every layer?", "在设备 A 上，低精度让这一层变快了。每一层都会变快吗？"),
      set: { device: "A", precision: "low", pack: "pack", extra: 0, scaling: "old", width: 4096 }, speed: 1,
      try: L("At a width of 4,096 the layer takes 8 units against 10. Switch the width to 1,024, a narrower layer, and compare the blue line with the dashed original. Then try 16,384.",
        "宽度 4,096 时这一层 8 个单位，原来要 10 个。把宽度换成更窄的 1,024，比较蓝线和代表原来的虚线。再试 16,384。"),
      ans: () => { const w = x => cost({ device: "A", precision: "low", pack: "pack", extra: 0, scaling: "old", width: x }), s = w(1024), l = w(16384);
        return L(`Scaling and packing work on the layer’s input, so their cost stays at 2 units however wide the output is, while the multiply grows with the width. At 4,096 the multiply saves 4 units for 2 of overhead. At 1,024 it saves only ${u(s.be)}, so the same 2 units make the layer ${u(s.layer)} units against the original ${u(s.base)}. At 16,384 it saves ${u(l.be)}, and the layer takes ${u(l.layer)} against ${u(l.base)}. So the answer depends on the shape as well as the device. Repeat the test on the shapes your model really runs, keep the accuracy check, and time the whole training step.`,
          `缩放和重排处理的是这一层的输入，不管输出多宽，开销都是 2 个单位，而乘法随宽度增长。宽 4,096 时，乘法省 4 个单位，开销 2 个。宽 1,024 时只省 ${u(s.be)} 个，同样 2 个单位的开销让这一层要 ${u(s.layer)} 个单位，原来只要 ${u(s.base)} 个。宽 16,384 时省 ${u(l.be)} 个，这一层 ${u(l.layer)} 个，原来 ${u(l.base)} 个。所以结果既取决于设备，也取决于形状。要在模型真正用到的形状上重复测试，保留精度检查，并给整个训练步计时。`); },
      checks: [{ run: 15, expect: v => state(v) === "win" && Math.abs(v.layer - 8) < 0.4, says: "at width 4,096 the layer takes 8 units against 10",
        then: { set: { width: 1024 }, run: 15, expect: v => state(v) === "lose" && Math.abs(v.layer - 3.5) < 0.25 && Math.abs(v.c.base - 2.5) < 0.01, says: "at width 1,024 the same overhead makes it 3.5 against 2.5",
          then: { set: { width: 16384 }, run: 20, expect: v => state(v) === "win" && Math.abs(v.layer - 26) < 1 && v.c.base === 40, says: "at width 16,384 it takes 26 against 40" } } }] }],

  probe: (v, p) => ({ state: state(v), layer: +(v.layer || 0).toFixed(2), mul: +(v.mul || 0).toFixed(2), over: +((v.scale + v.pack) || 0).toFixed(2), up: +(v.up || 0).toFixed(2), base: v.c.base, step: +(v.step || 0).toFixed(2), calls: v.n }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, c = v.c, cur = S.cur, ph = cur ? PH[cur.k] : null, down = v.down;
    const col = { up: 4, scale: 1, pack: 2 }, done = S.calls.filter(x => x.cfg === S.cfg).slice(-7);
    const res = x => !c.low ? 0 : x.layer < c.base * 0.96 ? 2 : x.layer > c.base * 1.04 ? 3 : 4;
    return {
      format: { dots: cur && ph !== "mul" ? [[cur.id, col[ph]]] : [], text: "\n\n" + (c.low ? L(`scale ${u(c.scale)}\npack ${c.direct ? "—" : u(c.pack)}`, `缩放 ${u(c.scale)}\n重排 ${c.direct ? "—" : u(c.pack)}`) : L("original\nformat", "原精度")) },
      launch: { text: down ? (S.mode === "move" ? L("moving to\ndevice " + p.device, "搬到\n设备 " + p.device) : L("redeploying", "重新部署")) : L(`${CALLS} calls\na step`, `每步\n${CALLS} 次调用`), count: down ? undefined : CALLS - S.i - (S.cur ? 0 : 0) },
      memory: { text: c.direct ? L(`upstream\nwrites packed\n+${u(p.extra)} u`, `上游写出\n重排布局\n+${u(p.extra)}`) : L(`upstream op\n${UP} unit`, `上游算子\n${UP} 个单位`) },
      tiles: { dots: cur && ph === "mul" ? [[cur.id, 0]] : [], text: "\n\n" + L(`multiply\n${u(c.mul)} units`, `乘法\n${u(c.mul)} 个单位`) },
      combine: { dots: S.other && !down ? [["step" + S.steps, 0]] : [], text: "\n\n" + L(`other work\n${OTHER} u a step`, `其他工作\n每步 ${OTHER}`) },
      output: { dots: down ? [] : done.map(x => [x.id, res(x)]), text: "\n\n" + L(`layer ${u(v.layer)}\nof ${u(c.base)}`, `整层 ${u(v.layer)}\n原 ${u(c.base)}`) }
    };
  },
  verdict(v, p) {
    const S = v.S, c = v.c, left = Math.round(Math.max(0, S.downEnd - S.t));
    if (S.mode === "move") return { head: L("Moving to the other device", "搬到另一台设备"), cls: "warn", hot: "launch", text: L(`The job moves to device ${p.device} and reloads its checkpoint, so nothing runs for about ${left} s.`, `任务搬到设备 ${p.device}，重新读回检查点，大约 ${left} 秒里什么也不跑。`) };
    if (S.mode === "deploy") return { head: L("Redeploying", "重新部署中"), cls: "warn", hot: "launch", text: L(`The job restarts with the new code, so nothing runs for about ${left} s.`, `任务换上新代码重启，大约 ${left} 秒里什么也不跑。`) };
    const st = state(v);
    if (st === "orig") return { head: L("The original layer", "原来的层"), cls: "good", text: L(`Each call takes about ${u(v.layer)} units, the time low precision has to beat.`, `每次调用约 ${u(v.layer)} 个单位，这是低精度要打败的时间。`) };
    if (st === "wait") return { head: L("Timing the first calls", "正在给头几次调用计时"), cls: "warn", text: L("A few calls have to finish before the layer’s time means anything.", "要等几次调用跑完，这一层的用时才有意义。") };
    if (st === "moved") return { head: L("The cost moved upstream", "开销挪到了上游"), cls: "bad", hot: "memory", text: L(`The layer’s timer says ${u(v.layer)} units, but the op before it now takes ${u(v.up)} instead of ${UP}, so the step got slower.`, `这一层的计时是 ${u(v.layer)} 个单位，可上游算子从 ${UP} 个变成了 ${u(v.up)} 个，训练步反而变慢了。`) };
    const o = v.scale + v.pack;
    if (st === "win") return { head: L("Low precision pays off", "低精度划算"), cls: "good", hot: "format", text: L(`The multiply saves ${u(c.be)} units and scaling and packing cost ${u(o)}, so the layer takes ${u(v.layer)} of the original ${u(c.base)}.`, `乘法省 ${u(c.be)} 个单位，缩放和重排花 ${u(o)} 个，这一层要 ${u(v.layer)} 个，原来是 ${u(c.base)} 个。`) };
    if (st === "tie") return { head: L("A tie with the original", "和原来持平"), cls: "warn", hot: "format", text: L(`Scaling and packing cost ${u(o)} units, just what the multiply saves, so the layer is no faster.`, `缩放和重排花 ${u(o)} 个单位，正好等于乘法省下的，这一层没有变快。`) };
    return { head: L("Slower than the original", "比原来还慢"), cls: "bad", hot: "format", text: L(`The multiply saves ${u(c.be)} units, but scaling and packing cost ${u(o)}, so the layer takes ${u(v.layer)} against ${u(c.base)}.`, `乘法省 ${u(c.be)} 个单位，缩放和重排却要 ${u(o)} 个，这一层要 ${u(v.layer)} 个，原来是 ${u(c.base)} 个。`) };
  },
  metrics(v, p) {
    const c = v.c;
    return [
      [L("The whole layer", "整层"), u(v.layer) + L(" units", " 个单位"), L(`the original takes ${u(c.base)}`, `原来要 ${u(c.base)}`)],
      [L("The multiply alone", "单看乘法"), u(v.mul) + L(" units", " 个单位"), c.low ? L(`saves ${u(c.be)} of the ${u(c.base)}`, `比原来省 ${u(c.be)}`) : L("the layer is the multiply", "这一层就是乘法")],
      [L("Scaling and packing", "缩放和重排"), c.low ? u(v.scale + v.pack) + L(" units", " 个单位") : "—", c.low ? L(`break-even is ${u(c.be)} units`, `持平点 ${u(c.be)} 个单位`) : L("none in the original format", "原精度不需要")],
      [L("Training step", "训练步"), isFinite(v.step) ? v.step.toFixed(2) + " s" : "—", L(`${(c.stepBase * UNIT).toFixed(2)} s with the original layer`, `原来的层 ${(c.stepBase * UNIT).toFixed(2)} s`)]];
  },
  formula(p, v) {
    const c = cost(p);
    if (!c.low) return L(`original layer = ${u(c.base)} units · low precision would need scaling + packing under ${u(c.be)} units to win`, `原来的层 = ${u(c.base)} 个单位 · 低精度要赢，缩放 + 重排得少于 ${u(c.be)} 个单位`);
    return L(`break-even overhead = original ${u(c.base)} − multiply ${u(c.mul)} = ${u(c.be)} units
overhead = scale ${u(c.scale)} + pack ${u(c.pack)} = ${u(c.over)} → layer ${u(c.layer)} units, ${c.layer < c.base ? u(c.base - c.layer) + " faster" : c.layer > c.base ? u(c.layer - c.base) + " slower" : "a tie"}
step = ${CALLS} × (upstream ${u(c.up)} + layer ${u(c.layer)}) + other ${OTHER} = ${u(c.step)} units · original ${u(c.stepBase)}`,
      `持平开销 = 原来 ${u(c.base)} − 乘法 ${u(c.mul)} = ${u(c.be)} 个单位
开销 = 缩放 ${u(c.scale)} + 重排 ${u(c.pack)} = ${u(c.over)} → 整层 ${u(c.layer)} 个单位，${c.layer < c.base ? "快 " + u(c.base - c.layer) : c.layer > c.base ? "慢 " + u(c.layer - c.base) : "持平"}
训练步 = ${CALLS} × (上游 ${u(c.up)} + 整层 ${u(c.layer)}) + 其他 ${OTHER} = ${u(c.step)} 个单位 · 原来 ${u(c.stepBase)}`);
  },
  chart: {
    title: L("TIME PER LAYER CALL, IN UNITS, AND TIME PER TRAINING STEP", "每次调用这一层的用时（单位）与训练步用时"), every: 0.5, span: 90, min: 12, rightMin: 4,
    series: [
      { key: "layer", label: L("the whole layer", "整层"), color: "blue" },
      { key: "base", label: L("the original layer", "原来的层"), color: "ink-3", dash: true },
      { key: "mul", label: L("the multiply alone", "单看乘法"), color: "green" },
      { key: "step", label: L("a training step, s", "一个训练步，秒"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ layer: v.down || !v.n ? undefined : v.layer, base: v.c.base, mul: v.down || !v.n || !v.c.low ? undefined : v.mul, step: v.down || !v.n ? undefined : v.step })
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE NUMBER FORMAT · EACH CALL OF THE LAYER, STAGE BY STAGE", "放大数值格式 · 这一层每次调用的各段用时"),
    note: (p, v) => L(`device ${p.device} · width ${n0(p.width)} · 1 unit is ${UNIT * 1000} ms here`, `设备 ${p.device} · 宽 ${n0(p.width)} · 这里 1 个单位是 ${UNIT * 1000} ms`),
    legend: [["amber", L("the op before the layer", "这一层之前的算子")], ["orange", L("scaling", "缩放")], ["green", L("packing", "重排")], ["blue", L("the multiply", "乘法")], ["ink", L("the original layer ends", "原来的层结束"), "line dash"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, c = v.c, small = w < 500, fs = small ? 9.5 : 10.5, font = (wt, s) => { g.font = `${wt} ${s || fs}px Inter,system-ui,sans-serif`; };
      const lw = c.low ? Math.round(clamp(w * 0.26, 96, 190)) : 0, rx = lw ? lw + (small ? 12 : 22) : 0, rw = w - rx;
      /* one block of the call's input, stored as small integers times one shared scale */
      if (lw) {
        const src = S.cur ? S.cur.vals : S.calls.length ? S.calls[S.calls.length - 1].vals : null;
        font(600); g.fillStyle = C.ink2; g.textAlign = "left"; g.fillText(K.clip(g, L("one block, one scale", "一块值，一个缩放系数"), lw), 0, 11);
        if (src) {
          const mx = Math.max(...src.map(Math.abs)) || 1, sc = mx / 7, top = 22, bot = h - 34, mid = (top + bot) / 2, half = (bot - top) / 2, bw = lw / 8;
          g.strokeStyle = C.line; g.lineWidth = 1;
          for (let q = -7; q <= 7; q++) { const y = mid - half * q / 7; g.beginPath(); g.moveTo(0, y); g.lineTo(lw, y); g.stroke(); }
          src.forEach((x, i) => {
            const q = Math.round(x / sc), y0 = mid - half * x / mx, y1 = mid - half * q / 7;
            g.fillStyle = C.ink3; g.globalAlpha = .45; g.fillRect(i * bw + bw * .2, Math.min(mid, y0), bw * .6, Math.abs(y0 - mid) || 1);
            g.globalAlpha = 1; g.fillStyle = C.orange; g.fillRect(i * bw + bw * .1, y1 - 1.5, bw * .8, 3);
          });
          font(500); g.fillStyle = C.ink3;
          g.fillText(K.clip(g, L(`scale = max ÷ 7 = ${sc.toFixed(2)}`, `缩放系数 = 最大值 ÷ 7 = ${sc.toFixed(2)}`), lw), 0, h - 20);
          g.fillText(K.clip(g, L("grey: values · orange: stored", "灰：原值 · 橙：存下的"), lw), 0, h - 7);
        }
      }
      /* each call of the layer as a bar of its stages, against the original layer */
      const lab = small ? 46 : 64, x0 = rx + lab, xw = rw - lab - 6, rows = 6, rh = Math.min(24, (h - 28) / rows), top = 4;
      const span = Math.max(UP + c.base, ...S.calls.slice(-5).map(x => x.up + x.layer), UP + c.layer) * 1.12, X = t => x0 + xw * t / span;
      const kc = { up: C.amber, scale: C.orange, pack: C.green, mul: C.blue };
      const bar = (y, d, upto, label) => {
        font(600); g.fillStyle = C.ink2; g.textAlign = "left"; g.fillText(K.clip(g, label, lab - 4), rx, y + rh / 2 + 3.5);
        let t = 0;
        for (const k of PH) {
          const dk = d[k] || 0; if (!dk) continue;
          const e = Math.min(t + dk, upto); if (e > t) { g.fillStyle = kc[k]; g.fillRect(X(t), y + 2, Math.max(1, X(e) - X(t) - .8), rh - 5); }
          if (dk > 1.6 && e - t > 1.4 && rh > 14) { g.fillStyle = C.paper; font(700, fs - 0.5); g.textAlign = "center"; g.fillText(u(dk), (X(t) + X(e)) / 2, y + rh / 2 + 3); g.textAlign = "left"; }
          t += dk; if (t >= upto) break;
        }
        return t;
      };
      bar(top, { up: UP, mul: c.base }, Infinity, L("original", "原来"));
      const recent = S.calls.filter(x => x.cfg === S.cfg).slice(-4);
      recent.forEach((x, i) => { const y = top + (i + 1) * rh, end = bar(y, x, Infinity, L(`call ${x.id + 1}`, `第 ${x.id + 1} 次`));
        font(600); g.fillStyle = x.layer > c.base * 1.04 ? C.red : x.layer < c.base * 0.96 ? C.green : C.ink2; g.fillText(u(x.layer), X(end) + 4, y + rh / 2 + 3.5); });
      if (S.cur && !v.down) {
        const y = top + (recent.length + 1) * rh, cur = S.cur; let done = 0;
        for (let k = 0; k < cur.k; k++) done += cur.d[PH[k]];
        done += Math.min(cur.d[PH[cur.k]], (S.t - cur.at) / UNIT);
        bar(y, cur.d, done, L("running", "进行中"));
      }
      const yb = top + rows * rh;
      g.strokeStyle = C.ink; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(UP + c.base), top); g.lineTo(X(UP + c.base), yb); g.stroke(); g.setLineDash([]);
      font(500); g.fillStyle = C.ink3; g.textAlign = "center";
      const stepU = span > 30 ? 10 : span > 12 ? 4 : span > 6 ? 2 : 1;
      for (let t = 0; t <= span; t += stepU) g.fillText(String(t), X(t), yb + 13);
      g.textAlign = "left"; g.fillText(K.clip(g, L("time units", "时间单位"), lab - 4), rx, yb + 13);
      if (v.down) {
        const t = S.mode === "move" ? L(`Moving the job to device ${p.device} · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `把任务搬到设备 ${p.device} · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`) : L(`Redeploying with the new code · ${fmtT(Math.max(0, S.downEnd - S.t))} left`, `换上新代码重新部署 · 还剩 ${fmtT(Math.max(0, S.downEnd - S.t))}`);
        g.fillStyle = C.paper; g.globalAlpha = .92; g.fillRect(rx, h / 2 - 22, rw, 44); g.globalAlpha = 1; g.fillStyle = C.ink; font(700, small ? 12 : 14); g.textAlign = "center";
        K.lines(g, t, rw - 16).forEach((s, i, a) => g.fillText(s, rx + rw / 2, h / 2 + 5 + (i - (a.length - 1) / 2) * 16));
      }
    }
  },
  how: [
    [L("The op before the layer", "这一层之前的算子"), L("Each call starts with the op that produces the layer’s input, such as a normalization, which takes 1 unit. If it also writes the packed layout, it may take longer, and the layer’s own timer won’t see that.", "每次调用先跑产出这一层输入的算子，比如一次归一化，要 1 个单位。如果让它顺便写出重排好的布局，它可能变慢，而这一层自己的计时看不到。")],
    [L("Scaling into the smaller format", "缩放进更小的格式"), L("In low precision every block of values shares one scale, so small stored numbers can stand for a larger range. Computing those scales and applying them is extra work before the multiply, and on device B it needs extra instructions.", "低精度下每一块值共用一个缩放系数，存下的小数字才能代表更大的范围。算出这些系数再套用上去，是乘法之前多出来的工作，在设备 B 上还要多几条指令。")],
    [L("Packing for the multiply", "按乘法要的顺序重排"), L("The scaled values are then packed in the order the multiply reads them. On device A the data is already close to that layout, while device B needs a separate copy. Nothing overlaps here, so every unit counts.", "缩放后的值还要按乘法读取的顺序重排。设备 A 上数据本来就接近这个布局，设备 B 则要单独拷贝一次。这里各段都不重叠，所以每个单位都要算上。")],
    [L("The multiply", "乘法"), L("The low-precision multiply takes 6 units for a width of 4,096 on either device, against 10 for the original layer, and both grow with the layer’s output width. After 16 calls the step does 40 units of other work and starts again.", "宽度 4,096 时，低精度乘法在两台设备上都要 6 个单位，原来的层要 10 个，两者都随输出宽度增长。16 次调用之后，训练步再做 40 个单位的其他工作，然后开始下一步。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the whole layer and the green line the multiply alone, both in time units, and the dashed line is the original layer. When green sits under the dashed line and blue above it, the multiply got faster and the layer slower. The orange line on the right axis is a whole training step in seconds, which also catches work that moved upstream. A redeploy leaves a gap. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.", "蓝线是整层，绿线是单看乘法，单位都是时间单位；虚线是原来的层。绿线在虚线下、蓝线在虚线上，就是乘法变快了、整层却变慢了。右轴上的橙线是整个训练步的秒数，挪到上游的开销也逃不过它。重新部署时曲线会断开。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. Devices A and B are made up, as in the episode, and differ only in what scaling and packing cost, 1 and 1 units on A, and 4 and 2 on B, where they need extra instructions and a copy. The original layer takes 10 units and the low-precision multiply 6 on both, at an output width of 4,096, and the new scaling that cuts B’s 4 units to 3 is the episode’s. The rest is this page’s assumptions. The new scaling saves a quarter on A as well, so 1 unit becomes 0.75. The multiply and the original layer grow in proportion to the output width, while scaling and packing work on the input and stay the same. The op before the layer takes 1 unit, a step runs the layer 16 times and then 40 units of other work, every stage varies by about 7%, and 1 multiply in 50 runs 20% slow. A time unit is 50 ms, a code change redeploys in 6 s and moving devices takes 15 s. As in the episode, nothing overlaps. On real GPUs scaling and packing can overlap with other work, and then what counts is how much of it holds up the finish. Which formats a GPU supports, and what scaling and packing cost there, depends on the GPU and the library, so measure them on the device you’ll run, along with the accuracy.",
    "这是一个近似模型，在浏览器里实时运行。设备 A 和 B 和讲解里一样是虚构的，只在缩放和重排的开销上不同：A 上各 1 个单位；B 上缩放 4 个、重排 2 个，因为要多几条指令和一次拷贝。输出宽度 4,096 时，原来的层要 10 个单位，低精度乘法在两边都是 6 个；把 B 的缩放从 4 降到 3 的新缩放也来自讲解。其余是本页的假设：新缩放在 A 上同样省四分之一，1 个单位变成 0.75；乘法和原来的层按输出宽度成比例增长，缩放和重排只处理输入，不变；这一层之前的算子要 1 个单位；每个训练步调用这一层 16 次，再做 40 个单位的其他工作；每一段用时有约 7% 的波动，每 50 次乘法有 1 次慢 20%。1 个时间单位是 50 ms，改代码后 6 秒重新部署，换设备要 15 秒。和讲解一样，各段都不重叠。真实 GPU 上缩放和重排可以和别的工作重叠，那时要看的是其中有多少拖住了结束时间。一张 GPU 支持哪些格式、缩放和重排在上面要花多少，取决于 GPU 和所用的库，所以要在实际运行的设备上测，同时测精度。")
};

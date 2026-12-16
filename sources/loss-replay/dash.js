/* loss-replay · read the dashboards. Four incidents fire the same alert (the training loss jumps), each with a different
   cause. Every panel, every check and the batch view are computed from one small model of a training run below, so they
   can't disagree. The model is made up to show each cause's signature; the fine print says what it assumes. */
const X0 = 1500, X1 = 1900, N = X1 - X0 + 1, PAD = 4.5, PADFRAC = .15;
const SRC = [   // each source: its share of a batch and its loss when nothing is wrong
  { k: "web", name: L("web", "网页"), share: .42, loss: 1.32, color: "blue" },
  { k: "code", name: L("code", "代码"), share: .22, loss: .95, color: "green" },
  { k: "math", name: L("math", "数学"), share: .16, loss: 1.10, color: "amber" },
  { k: "cap", name: L("captions", "图片描述"), share: .18, loss: 1.45, color: "orange" },
  { k: "scan", name: L("scans", "扫描件"), share: .02, loss: 2.60, color: "ink2" },
];
const at = (D, a, x) => a[clamp(Math.round(x) - X0, 0, N - 1)];
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const span = (a, x0, x1) => a.slice(clamp(x0 - X0, 0, N - 1), clamp(x1 - X0, 0, N - 1) + 1);
const base = (a, x) => mean(span(a, x - 60, x - 11));          // what "normal" was just before x
const f2 = v => v.toFixed(2), pc = v => Math.round(v * 100) + "%", dpc = r => Math.abs(r - 1) < .005 ? "0%" : (r > 1 ? "+" : "−") + pc(Math.abs(r - 1));   // a change, signed
const SEED = { bad: 11, mix: 23, opt: 37, pad: 41 };

/* one training run: per step, the batch mix, each source's loss, and the run's own health numbers */
function trainRun(k) {
  const R = makeRng(SEED[k]), g = () => { let s = 0; for (let i = 0; i < 6; i++) s += R(); return (s - 3) / Math.sqrt(.5); };
  const D = { k, onset: null, loss: [], src: {}, share: {}, grad: [], upd: [], lr: [], skip: [], tput: [], pad: [], evalX: [], eval: [], marks: [], firing: [] };
  SRC.forEach(o => { D.src[o.k] = []; D.share[o.k] = []; });
  for (let x = X0; x <= X1; x += 100) if (x > X0) D.marks.push({ x, kind: "ckpt", label: L(`checkpoint ${x}`, `checkpoint ${x}`) });
  if (k === "mix") D.marks.push({ x: 1840, kind: "data", label: L("data mix v7", "数据配比 v7") });
  if (k === "opt") D.marks.push({ x: 1800, kind: "restart", label: L("restart from checkpoint 1800 · code v2.2", "从 checkpoint 1800 重启 · 代码 v2.2") });
  if (k === "pad") D.marks.push({ x: 1800, kind: "restart", code: "v2.3", label: L("restart from checkpoint 1800 · code v2.3", "从 checkpoint 1800 重启 · 代码 v2.3") });
  for (let i = 0; i < N; i++) {
    const x = X0 + i, drift = 1 - .00008 * i, t = x - 1801;
    let sh = SRC.map(o => o.share);
    if (k === "mix" && x >= 1840) sh = SRC.map(o => o.k === "scan" ? .45 : o.share * .55 / .98);
    sh = sh.map(p => Math.max(.002, p + g() * Math.sqrt(p * (1 - p) / 512)));        // 512 sequences a batch
    const tot = sh.reduce((a, b) => a + b, 0); sh = sh.map(p => p / tot);
    const bad = k === "bad" && x >= 1840 && x <= 1846;
    const kick = k === "opt" && t >= 0 ? .75 * Math.exp(-t / 22) : 0;               // fresh Adam moments: big first updates
    const padded = k === "pad" && x >= 1801;                                         // v2.3 also scores padding positions
    let total = 0;
    SRC.forEach((o, j) => {
      let v = o.loss * drift * (1 + g() * .012);
      if (bad && o.k === "cap") v = 6.0 + g() * .15;
      v *= 1 + kick;
      if (padded) v = v * (1 - PADFRAC) + PAD * PADFRAC;
      D.src[o.k].push(v); D.share[o.k].push(sh[j]); total += v * sh[j];
    });
    D.loss.push(total);
    D.pad.push(padded ? PADFRAC : 0);
    D.grad.push(.42 * (1 + g() * .05) + (bad ? 1.5 : 0) + (k === "mix" && x >= 1840 ? .05 : 0) + (k === "opt" && t >= 1 ? 1.2 * Math.exp(-(t - 1) / 15) : 0) + (padded ? .05 : 0));
    D.upd.push(1 + g() * .03 + (bad ? .15 : 0) + (k === "opt" && t >= 0 ? 7 * Math.exp(-t / 6) : 0));
    D.lr.push(2.8 + .2 * Math.cos(Math.PI * (x - 1000) / 2000 * .5));
    D.skip.push(0);
    D.tput.push(412 * (1 + g() * .008) * (padded ? 1.14 : 1));
  }
  for (let x = X0; x <= X1; x += 50) {   // held-out loss: a fixed set, the old eval code, every 50 steps
    const i = x - X0, t = x - 1801;
    D.evalX.push(x); D.eval.push(1.215 * (1 - .00006 * i) + (k === "opt" && t >= 0 ? .55 * Math.exp(-t / 22) : 0) + (k === "bad" && x > 1846 ? .004 : 0) + .002 * Math.sin(x));
  }
  for (let i = 100; i < N; i++) {        // the alert: loss more than 30% above its average over the 100 steps before
    const x = X0 + i, ok = D.loss[i] > 1.3 * mean(D.loss.slice(i - 100, i)), last = D.firing[D.firing.length - 1];
    if (!ok) continue;
    if (D.onset === null) D.onset = x;
    if (last && last[1] === x - 1) last[1] = x; else D.firing.push([x, x]);
  }
  return D;
}

/* readings the checks use, each over a stated window around the onset */
const jump = (D, a) => Math.max(...span(a, D.onset, D.onset + 6)) / base(a, D.onset);
const srcJumps = D => SRC.map(o => ({ o, r: jump(D, D.src[o.k]) }));
const shareMoves = D => SRC.map(o => ({ o, a: base(D.share[o.k], D.onset), b: mean(span(D.share[o.k], D.onset, D.onset + 6)) }));
const restartAt = D => D.marks.find(m => m.kind === "restart" && m.x >= D.onset - 3 && m.x <= D.onset);
const recovery = D => { const b = base(D.loss, D.onset); for (let x = D.onset; x <= X1; x++) if (at(D, D.loss, x) < 1.12 * b && at(D, D.loss, x + 1) < 1.12 * b) return x - D.onset; return Infinity; };
const evalMove = D => { const i = D.evalX.findIndex(x => x > D.onset); return i < 1 ? 0 : D.eval[i] - D.eval[i - 1]; };
const list = (a, n = 3) => a.slice(0, n).join(L(", ", "、"));

const DASH = {
  lede: L("A training run's loss alert fired. Find the cause from its dashboards.", "一次训练的 loss 告警响了。从它的看板里找出原因。"),
  x: { from: X0, to: X1, name: L("step", "步") },
  incidents: [
    { k: "bad", name: L("Incident 1", "事故 1") },
    { k: "mix", name: L("Incident 2", "事故 2") },
    { k: "opt", name: L("Incident 3", "事故 3") },
    { k: "pad", name: L("Incident 4", "事故 4") },
  ],
  data: trainRun,
  cause: { bad: "data", mix: "harder", opt: "optim", pad: "code" },
  alert: D => L(`<b>train_loss_jump</b> fired at step ${D.onset}: loss ${f2(at(D, D.loss, D.onset))}, ${pc(at(D, D.loss, D.onset) / base(D.loss, D.onset) - 1)} above its average over the last 100 steps.`,
    `<b>train_loss_jump</b> 在第 ${D.onset} 步触发：loss ${f2(at(D, D.loss, D.onset))}，比过去 100 步的均值高 ${pc(at(D, D.loss, D.onset) / base(D.loss, D.onset) - 1)}。`),
  marks: { ckpt: ["line2", L("checkpoint", "checkpoint"), L("checkpoints every 100 steps", "每 100 步一个 checkpoint")], restart: ["amber", L("restart", "重启")], data: ["green", L("data change", "数据变更")] },
  panels: [
    { k: "loss", title: L("Training loss", "训练 loss"), y: { min: 0 }, alert: true, fmt: f2,
      split: [["all", L("total", "总的")], ["src", L("by source", "按来源")]],
      series: (D, s) => s === "src" ? SRC.map(o => ({ label: o.name, color: o.color, ys: D.src[o.k] })) : [{ label: L("loss", "loss"), color: "blue", ys: D.loss, w: 1.8 }],
      lines: () => [] },
    { k: "mix", title: L("Batch mix by source", "每批数据的来源配比"), y: { min: 0, max: 1 }, stack: true, fmt: pc,
      series: D => SRC.map(o => ({ label: o.name, color: o.color, ys: D.share[o.k] })) },
    { k: "grad", title: L("Gradient norm, before clipping", "梯度范数（裁剪前）"), y: { min: 0 }, fmt: f2,
      series: D => [{ label: L("grad norm", "梯度范数"), color: "orange", ys: D.grad }], lines: () => [{ y: 1, label: L("clip at 1.0", "裁剪阈值 1.0") }] },
    { k: "upd", title: L("Update size ÷ weight size (×10⁻³)", "更新量 ÷ 权重（×10⁻³）"), y: { min: 0 }, fmt: f2,
      series: D => [{ label: L("update ratio", "更新比"), color: "green", ys: D.upd }] },
    { k: "lr", title: L("Learning rate (×10⁻⁴)", "学习率（×10⁻⁴）"), y: { min: 0 }, fmt: f2,
      series: D => [{ label: L("learning rate", "学习率"), color: "ink2", ys: D.lr }] },
    { k: "skip", title: L("Skipped steps (inf or NaN gradients)", "跳过的步（梯度出现 inf 或 NaN）"), y: { min: 0, max: 3 }, bars: true, fmt: v => String(Math.round(v)),
      series: D => [{ label: L("skipped", "跳过"), color: "red", ys: D.skip }] },
    { k: "eval", title: L("Held-out loss, every 50 steps", "留出集 loss（每 50 步）"), y: { min: 0 }, fmt: f2,
      series: D => [{ label: L("held-out", "留出集"), color: "blue", xs: D.evalX, ys: D.eval, dots: true }] },
    { k: "tput", title: L("Throughput (k tokens/s)", "吞吐（k tokens/s）"), y: { min: 0 }, fmt: v => Math.round(v),
      series: D => [{ label: L("tokens/s", "tokens/s"), color: "ink2", ys: D.tput }] },
  ],

  /* click a step: that batch */
  inspect(D, x) {
    const i = x - X0, rows = SRC.map(o => ({ o, sh: D.share[o.k][i], v: D.src[o.k][i], r: D.src[o.k][i] / base(D.src[o.k], x) }));
    const share0 = o => base(D.share[o.k], x), lift = r => r.r * r.sh / share0(r.o);   // how much more of the batch's loss it carries than usual
    const top = rows.reduce((a, b) => lift(b) > lift(a) ? b : a), scored = D.pad[i] ? L(`1.05 M real tokens + ${Math.round(1.05 * D.pad[i] / (1 - D.pad[i]) * 100) / 100} M padding positions`, `1.05 M 个真实 token + ${Math.round(1.05 * D.pad[i] / (1 - D.pad[i]) * 100) / 100} M 个填充位置`) : L("1.05 M real tokens, padding masked", "1.05 M 个真实 token，填充位置不计");
    const shifted = D.k === "bad" && x >= 1840 && x <= 1846, k = v => top.v * v;   // loss of each sample, around its source's loss at this step
    const SAMPLES = {
      web: [[L("web page", "网页"), "How to repot a fiddle-leaf fig without hurting the roots", .9], [L("web page", "网页"), "The 1998 season ended with a 4–2 win over Leeds.", 1.1]],
      code: [[L("Python file", "Python 文件"), "def lru_get(cache, key):  return cache.pop(key, None)", .9], [L("Go file", "Go 文件"), "if err != nil { return fmt.Errorf(\"read: %w\", err) }", 1.1]],
      math: [[L("worked problem", "例题"), "Let n = 12. Then n² − 1 = 143 = 11 · 13.", .9], [L("proof", "证明"), "Suppose √2 = p/q in lowest terms. Then p² = 2q², so p is even.", 1.1]],
      cap: shifted
        ? [[L("image: a dog running on a beach", "图片：海滩上奔跑的狗"), "Two people cut a wedding cake.", 1.05], [L("image: a red bus at a stop", "图片：车站的红色公交车"), "A dog running on a beach.", .97], [L("image: a bowl of ramen", "图片：一碗拉面"), "A red bus waiting at a stop.", 1.0]]
        : [[L("image: a dog running on a beach", "图片：海滩上奔跑的狗"), "A dog running on a beach.", .95], [L("image: a red bus at a stop", "图片：车站的红色公交车"), "A red bus waiting at a stop.", 1.05]],
      scan: [[L("scan: 1962 annual report, page 14", "扫描件：1962 年年报第 14 页"), "Net revenue . . . . . . 4,218 . . 3,907", 1.04], [L("scan: parish register, 1871", "扫描件：1871 年教区登记簿"), "Bapt. Mary, d. of Jn. & Eliz. Hart", .96]],
    };
    const peek = SAMPLES[top.o.k].map(([what, text, v]) => [what, text, k(v)]);
    return {
      title: L(`Step ${x} · 512 sequences · ${scored}`, `第 ${x} 步 · 512 条序列 · ${scored}`),
      html: `<table><thead><tr><th>${L("source", "来源")}</th><th>${L("share", "占比")}</th><th>${L("loss", "loss")}</th><th>${L("vs. usual", "比平时")}</th></tr></thead><tbody>` +
        rows.map(r => `<tr${r === top && r.r > 1.3 ? ' class="hl"' : ""}><td><i class="sw ${r.o.color}"></i>${r.o.name}</td><td class="mono">${pc(r.sh)}</td><td class="mono">${f2(r.v)}</td><td class="mono">${dpc(r.r)}</td></tr>`).join("") +
        `<tr class="tot"><td>${L("batch", "整批")}</td><td></td><td class="mono">${f2(D.loss[i])}</td><td class="mono">${dpc(D.loss[i] / base(D.loss, x))}</td></tr></tbody></table>` +
        `<p class="peek-h">${L(`A few ${top.o.name} sequences from this batch`, `这一批里的几条${top.o.name}`)}</p><ul class="peek">` +
        peek.map(([what, text, v]) => `<li><span>${what}</span><code>${text}</code><b class="mono">${f2(v)}</b></li>`).join("") + `</ul>`,
    };
  },

  /* the suspects: what each one predicts on the boards. A check reads the incident's numbers; one that fails rules it out. */
  hypotheses: [
    { k: "data", name: L("Some training samples are broken", "有一部分训练样本坏了"), checks: [
      { text: L("Only one source's loss jumps", "只有一个来源的 loss 跳了"), panel: "loss", split: "src", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const j = srcJumps(D), up = j.filter(a => a.r > 1.5), flat = j.filter(a => a.r < 1.15);
          return { ok: up.length === 1 && flat.length === SRC.length - 1,
            text: up.length ? L(`${list(up.map(a => `${a.o.name} ×${a.r.toFixed(1)}`))}; ${flat.length} of ${SRC.length} sources stay within 15%`, `${list(up.map(a => `${a.o.name} ×${a.r.toFixed(1)}`))}；${SRC.length} 个来源里有 ${flat.length} 个变化不到 15%`)
              : L(`No source jumps by half: the biggest is ${j.reduce((a, b) => b.r > a.r ? b : a).o.name} ×${Math.max(...j.map(a => a.r)).toFixed(2)}`, `没有哪个来源涨到 1.5 倍：涨得最多的${j.reduce((a, b) => b.r > a.r ? b : a).o.name}也只有 ×${Math.max(...j.map(a => a.r)).toFixed(2)}`) }; } },
      { text: L("The batch mix doesn't change", "批次的来源配比没变"), panel: "mix", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const m = shareMoves(D), big = m.filter(a => a.b > 1.5 * a.a + .01);
          return { ok: !big.length, text: big.length ? L(`${big[0].o.name} goes from ${pc(big[0].a)} to ${pc(big[0].b)} of each batch`, `${big[0].o.name}从每批的 ${pc(big[0].a)} 变成 ${pc(big[0].b)}`) : L("Every source keeps its usual share", "每个来源都保持平时的占比") }; } },
      { text: L("The loss is back to normal within a few steps", "几步之内 loss 就恢复正常"), panel: "loss", at: D => [D.onset - 10, D.onset + 60],
        read(D) { const r = recovery(D); return { ok: r <= 12, text: r <= 12 ? L(`Back to normal ${r} steps after the alert`, `告警后 ${r} 步就恢复了`) : isFinite(r) ? L(`It takes ${r} steps to come back`, `要 ${r} 步才恢复`) : L(`Still up ${X1 - D.onset} steps later`, `${X1 - D.onset} 步之后还没回来`) }; } },
    ] },
    { k: "harder", name: L("The batches got harder, but nothing is broken", "数据变难了，但没有东西坏掉"), checks: [
      { text: L("Every source's own loss stays flat", "每个来源自己的 loss 都没变"), panel: "loss", split: "src", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const j = srcJumps(D), m = j.reduce((a, b) => b.r > a.r ? b : a); return { ok: m.r < 1.15, text: m.r < 1.15 ? L(`The biggest move is ${m.o.name}, ${pc(m.r - 1)}`, `变化最大的是${m.o.name}，${pc(m.r - 1)}`) : L(`${m.o.name} rises ×${m.r.toFixed(2)}`, `${m.o.name}涨了 ×${m.r.toFixed(2)}`) }; } },
      { text: L("The mix shifts toward a harder source", "配比偏向了更难的来源"), panel: "mix", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const m = shareMoves(D).filter(a => a.b > 2 * a.a && a.o.loss > 1.3); return { ok: m.length > 0, text: m.length ? L(`${m[0].o.name} (usual loss ${f2(m[0].o.loss)}) goes from ${pc(m[0].a)} to ${pc(m[0].b)}`, `${m[0].o.name}（平时 loss ${f2(m[0].o.loss)}）从 ${pc(m[0].a)} 变成 ${pc(m[0].b)}`) : L("No source's share doubles", "没有哪个来源的占比翻倍") }; } },
    ] },
    { k: "optim", name: L("The restart didn't restore the optimizer", "重启时没恢复优化器状态"), checks: [
      { text: L("The jump starts right after a restart", "跳变紧跟在一次重启之后"), panel: "loss", at: D => [D.onset - 20, D.onset + 20],
        read(D) { const m = restartAt(D); return { ok: !!m, text: m ? L(`Restart at step ${m.x}, alert at ${D.onset}`, `第 ${m.x} 步重启，第 ${D.onset} 步告警`) : L("No restart near the alert", "告警附近没有重启") }; } },
      { text: L("Updates get several times bigger", "每步的更新量大了好几倍"), panel: "upd", at: D => [D.onset - 20, D.onset + 30],
        read(D) { const r = jump(D, D.upd); return { ok: r > 3, text: L(`Updates are ${r.toFixed(1)}× their usual size`, `更新量是平时的 ${r.toFixed(1)} 倍`) }; } },
      { text: L("The loss comes back over tens of steps", "loss 要几十步才慢慢回来"), panel: "loss", at: D => [D.onset - 10, D.onset + 80],
        read(D) { const r = recovery(D); return { ok: r > 12 && r <= 80, text: r <= 12 ? L(`Back within ${r} steps`, `${r} 步内就回来了`) : isFinite(r) && r <= 80 ? L(`Back to normal after ${r} steps`, `${r} 步后恢复正常`) : L(`Still up ${X1 - D.onset} steps later`, `${X1 - D.onset} 步之后还没回来`) }; } },
    ] },
    { k: "code", name: L("New code changed how the loss is counted", "新代码改变了 loss 的算法"), checks: [
      { text: L("The jump starts where new code started", "跳变从新代码上线时开始"), panel: "loss", at: D => [D.onset - 20, D.onset + 20],
        read(D) { const m = restartAt(D); return { ok: !!(m && m.code), text: m ? (m.code ? L(`Restart with code ${m.code} at step ${m.x}`, `第 ${m.x} 步以代码 ${m.code} 重启`) : L(`The restart at step ${m.x} kept the same code`, `第 ${m.x} 步的重启没有换代码`)) : L("No code change near the alert", "告警附近没有代码变更") }; } },
      { text: L("Held-out loss doesn't move", "留出集 loss 没动"), panel: "eval", at: D => [D.onset - 60, D.onset + 60],
        read(D) { const d = evalMove(D); return { ok: Math.abs(d) < .03, text: L(`${d >= 0 ? "+" : "−"}${f2(Math.abs(d))} at the first eval after the alert`, `告警后第一次评测 ${d >= 0 ? "+" : "−"}${f2(Math.abs(d))}`) }; } },
      { text: L("Training loss stays up", "训练 loss 一直高着"), panel: "loss", at: D => [D.onset - 10, D.onset + 80],
        read(D) { const r = at(D, D.loss, D.onset + 50) / base(D.loss, D.onset); return { ok: r > 1.2, text: r < 1.05 ? L("50 steps later it is back to normal", "50 步之后已经回到平时的水平") : L(`50 steps later it is still ${pc(r - 1)} above normal`, `50 步之后仍比平时高 ${pc(r - 1)}`) }; } },
    ] },
    { k: "lr", name: L("The learning rate jumped", "学习率突然变大了"), checks: [
      { text: L("The learning rate jumps at the alert", "告警时学习率跳了"), panel: "lr", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const r = at(D, D.lr, D.onset) / at(D, D.lr, D.onset - 10); return { ok: r > 1.5, text: L(`${f2(at(D, D.lr, D.onset - 10))} → ${f2(at(D, D.lr, D.onset))} ×10⁻⁴, on its usual cosine decay`, `${f2(at(D, D.lr, D.onset - 10))} → ${f2(at(D, D.lr, D.onset))} ×10⁻⁴，照常按余弦下降`) }; } },
      { text: L("Updates get several times bigger", "每步的更新量大了好几倍"), panel: "upd", at: D => [D.onset - 20, D.onset + 30],
        read(D) { const r = jump(D, D.upd); return { ok: r > 3, text: L(`Updates are ${r.toFixed(1)}× their usual size`, `更新量是平时的 ${r.toFixed(1)} 倍`) }; } },
    ] },
    { k: "nan", name: L("Gradients overflowed", "梯度溢出了"), checks: [
      { text: L("Steps get skipped for inf or NaN gradients", "有步因为 inf 或 NaN 梯度被跳过"), panel: "skip", at: D => [D.onset - 30, D.onset + 30],
        read(D) { const n = span(D.skip, D.onset - 30, D.onset + 30).reduce((a, b) => a + b, 0); return { ok: n > 0, text: n ? L(`${n} steps skipped`, `跳过了 ${n} 步`) : L("No step skipped", "一步也没跳过") }; } },
      { text: L("Gradient norm shoots up before the loss does", "梯度范数先于 loss 飙升"), panel: "grad", at: D => [D.onset - 20, D.onset + 20],
        read(D) { const b = base(D.grad, D.onset), first = span(D.grad, D.onset - 20, D.onset).findIndex(v => v > 2 * b); return { ok: first >= 0 && first < 20, text: first >= 0 && first < 20 ? L(`It doubles ${20 - first} steps before the alert`, `告警前 ${20 - first} 步就翻倍了`) : L("It doesn't rise before the alert", "告警之前它没有上升") }; } },
    ] },
  ],

  solved: D => ({
    bad: L("A captions shard (captions-0412) was shifted by one, so every caption described a different image. For 7 steps the model trained on captions that couldn't be predicted. Fix: drop or repair the shard, and check that captions match their images before data enters training.",
      "有一个图片描述分片（captions-0412）错位了一格，每条描述都对应到了别的图片。有 7 步，模型练的是根本无法预测的描述。修法：删掉或修好这个分片，并在数据进入训练前检查描述和图片对不对得上。"),
    mix: L("Nothing is broken. Data mix v7 raised scanned documents from 2% to 45% of each batch, and scans are harder (loss 2.6 against 1.25). Each source's own loss is flat, so the model is fine. Fix: alert on each source's loss, not only the total, and show data changes on the dashboard.",
      "没有东西坏掉。数据配比 v7 把扫描件从每批的 2% 提到了 45%，而扫描件本来就难（loss 2.6，平均是 1.25）。每个来源自己的 loss 都没变，模型没问题。修法：按来源分别告警，不只看总 loss，并把数据变更标在看板上。"),
    opt: L("The restart loaded the weights from checkpoint 1800 but not AdamW's moment estimates. With fresh moments the first updates are several times their usual size, which knocks the model off for about 50 steps, and held-out loss rises with it. Fix: save and restore the optimizer and scheduler state with the weights, and check that the first update after a restart is the size of the last one before it.",
      "重启时从 checkpoint 1800 读回了权重，却没读回 AdamW 的一阶、二阶矩估计。矩从零开始，最初几步的更新量是平时的好几倍，把模型打偏了大约 50 步，留出集 loss 也跟着上升。修法：权重、优化器状态和学习率调度一起保存、一起恢复，并检查重启后第一步的更新量和重启前最后一步一样大。"),
    pad: L("Code v2.3 packs sequences differently and stopped masking the padding, so the loss now also scores padding positions. The model didn't get worse: held-out loss, computed by the unchanged eval code, didn't move, and throughput rose because of the new packing. Fix: mask padding again, and before deploying, run the same saved batch through the old and the new code and compare the loss.",
      "代码 v2.3 换了序列打包方式，却忘了屏蔽填充位置，loss 把这些位置也算了进去。模型并没有变差：留出集 loss 用的是没改过的评测代码，一点没动，吞吐还因为新的打包方式涨了。修法：重新屏蔽填充位置；上线前，把同一个保存下来的 batch 分别过一遍新旧代码，对比 loss。"),
  })[D.k],

  how: [
    [L("The alert", "告警"), L("It fires when the training loss is more than 30% above its average over the 100 steps before. It says the loss jumped, not why.", "训练 loss 比前 100 步的均值高出 30% 以上就会触发。它只说 loss 跳了，不说为什么。")],
    [L("Read across", "横着看"), L("All panels share one step axis. Panels that move with the loss are clues; panels that stay flat rule causes out.", "所有面板共用一条步数轴。和 loss 一起动的面板是线索，纹丝不动的面板可以排除原因。")],
    [L("Split the total", "拆开总数"), L("The loss is an average over sources. One source jumping points at the data; every source jumping points at the run; none jumping while the total rises means the mix changed.", "loss 是各来源的加权平均。只有一个来源跳，问题多半在数据；所有来源一起跳，问题在训练本身；哪个都没跳、总数却涨了，说明配比变了。")],
    [L("Look at the marks", "看标记"), L("Restarts, code versions and data changes are drawn on every panel. A jump that starts at a mark makes that change the first suspect, but a restart alone doesn't say what went wrong in it.", "重启、代码版本和数据变更都画在每个面板上。从某个标记开始的跳变，先怀疑那次变更；但光有一次重启，还说明不了它哪里出了错。")],
    [L("Open the batch", "打开那一批"), L("Click a step to see its sources, their losses and a few sequences. The panels narrow it down; the samples show what is wrong in them.", "点一步，可以看到那一批的来源、各自的 loss 和几条序列。面板帮你缩小范围，样本让你看到错在哪。")],
    [L("Rule suspects out", "逐个排除"), L("Each suspect predicts what the boards should show. One panel that disagrees rules it out; the cause is the one every panel agrees with.", "每个嫌疑原因都对应一组看板上应该出现的现象。只要有一个面板对不上，就能排除它；原因是每个面板都对得上的那个。")],
  ],
  fine: L("Simulated case. A 1B-parameter model trained on batches of 512 sequences (about 1 M tokens) from five sources, with AdamW, a learning rate near 3×10⁻⁴ on a cosine decay, and gradient clipping at 1.0. The losses, the mix, the update sizes and the throughput are made up to show each cause's signature; real runs are noisier, and real dashboards scrape every few steps rather than every step.",
    "模拟案例。一个 1B 参数的模型，每批 512 条序列（约 1 M token），来自五个来源，用 AdamW 训练，学习率约 3×10⁻⁴ 按余弦衰减，梯度裁剪阈值 1.0。loss、配比、更新量和吞吐都是为了展示每种原因的特征而设定的；真实训练的噪声更大，真实看板也是每隔几步采一次，而不是每步都采。"),
};

/* the walkthrough (templates/tour.js): incident 1, one board at a time, from the alert to the cause */
const TOUR = [
  { at: ".alert", before: () => KIT.incident("bad"),
    say: L("A training run raised a loss alert. The boards below are frozen at that moment, and every one shares the same step axis.",
      "一次训练触发了 loss 告警。下面的看板都冻结在告警那一刻，所有面板共用同一条步数轴。") },
  { at: "#p-loss", before: () => KIT.toAlert(),
    say: L("Start where the alert points: training loss. The red band is when it fired. One number hides where the jump came from.",
      "先看告警指向的面板：训练 loss。红色区间就是告警的时段。一条总的曲线看不出这一跳是从哪来的。"),
    act: L("Split the loss by data source", "把 loss 按数据来源拆开"),
    until: '#p-loss .seg button[data-s="src"][aria-pressed="true"]', show: () => KIT.split("loss", "src") },
  { at: "#p-loss",
    say: L("Only the caption line jumps; the other sources stay flat. A problem in training itself would lift them all.",
      "只有图片描述那条线跳了，其他来源都很平。如果是训练本身出了问题，所有来源都会一起涨。"),
    act: L("Click a step inside the red band to open its batch", "点红色区间里的一步，打开那一批数据"),
    until: "#inspect h3", show: () => KIT.pin(KIT.D().onset) },
  { at: "#inspect", before: () => { const x = KIT.pinned(); if (!(x >= 1840 && x <= 1846)) KIT.pin(1840); },   // the steps whose caption samples are shifted
    say: () => { const D = KIT.D(), x = KIT.pinned(), up = Math.round((D.src.cap[x - X0] / base(D.src.cap, x) - 1) * 100);
      return L(`That step's batch, one row per source. Captions are up ${up}%, and the samples under the table show why: each picture carries another picture's caption.`,
        `这是那一步的数据，每个来源一行。图片描述涨了 ${up}%，表格下面的样本说明了原因：每张图配的都是别的图的描述。`); } },
  { at: [".dx", ".panel.look"],   // the suspects, and the board each check points to
    say: L("Now name the cause. Each suspect lists what the boards would show if it were the one; a single ✗ rules it out.",
      "现在来定原因。每个嫌疑原因都列出：如果是它，看板上该看到什么。有一条 ✗ 就排除。"),
    act: L("Check suspects until one fits every board", "逐个核对，直到有一个原因每条都对得上"),
    until: "#verdict b", show: () => KIT.solve("data") },
  { at: ".incidents",
    say: L("Three more incidents raise the same alert for different reasons, and a different board gives each one away.",
      "另外三个事故告警一样，原因各不相同，暴露它们的也是不同的面板。") },
];

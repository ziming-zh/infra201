/* allocator-fragmentation · read the dashboards. Four training jobs die with the same error, CUDA out of memory, each for a
   different reason. Every panel, every check, the error message and the memory view come from one small model of a GPU's
   memory below (GiB throughout), so they can't disagree. The numbers are made up to show each cause's signature; the fine
   print says what the model leaves out. */
const CAP = 24, W = 16, OUT0 = 1.2, TOK = 32, S0 = 3, SLACK = .3, PF = 2, LAST = 400;
const PF_AT = 150, EVAL_AT = 330, EVERY = 50, LONG_AT = 287, LEAK = 11.4 / 1024, PID = 48213;
const SPLIT = [168, 203, 241, 266, 298, 317, 339, 351, 366, 372];   // fragmentation: steps where the prefetch buffer lands mid-segment; the last retry fails
const SEED = { frag: 5, leak: 13, long: 29, proc: 31 };
const fg = v => Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(2);   // axis ticks: 16, 20; values: 19.27
const gib = v => v < 1 ? Math.round(v * 1024) + " MiB" : v.toFixed(2) + " GiB";
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const at = (D, a, x) => a[clamp(Math.round(x) - 1, 0, a.length - 1)];
const span = (a, x0, x1) => a.slice(clamp(x0 - 1, 0, a.length - 1), clamp(x1 - 1, 0, a.length - 1) + 1);
const usual = a => mean(span(a, 20, 120));
const slope = (D, a, n) => { const y = span(a, D.to - n, D.to - 1); return (y[y.length - 1] - y[0]) / (y.length - 1); };   // GiB per step
const mibStep = r => `${r >= 0 ? "+" : "−"}${Math.abs(r * 1024).toFixed(1)} MiB`;

/* one job, step by step: what is alive when the step's biggest request comes, what PyTorch's cache holds, what the rest of
   the GPU holds, and whether the request finds a free block */
function job(k) {
  const R = makeRng(SEED[k]), g = () => { let s = 0; for (let i = 0; i < 6; i++) s += R(); return (s - 3) / Math.sqrt(.5); };
  const D = { k, from: 1, marks: [], peak: [], end: [], res: [], room: [], out: [], free: [], largest: [], retries: [], tok: [], time: [], step: [] };
  if (k === "frag") D.marks.push({ x: PF_AT, kind: "code", label: L("data loader v1.4: keep the next batch on the GPU", "数据加载 v1.4：把下一批数据预先放到 GPU 上") });
  if (k === "proc") {
    for (let x = EVERY; x < LAST; x += EVERY) D.marks.push({ x, kind: "call", label: "torch.cuda.empty_cache()" });
    D.marks.push({ x: EVAL_AT, kind: "proc", label: L(`eval job (PID ${PID}) started on GPU 0`, `评测任务（PID ${PID}）在 GPU 0 上启动`) });
  }
  let res = W + S0 + SLACK, retries = 0, other = 0, firstRetry = null;
  for (let s = 1; s <= LAST; s++) {
    const tok = k === "long" && s === LONG_AT ? 56 : TOK * (1 + .015 * g());
    const A = 2 * tok / TOK, S = S0 * (tok / TOK) ** 2;                 // activations kept for backward; attention scratch grows with length²
    const pf = k === "frag" && s >= PF_AT ? PF : 0, leak = k === "leak" ? (s - 1) * LEAK : 0;
    if (k === "proc" && s === EVAL_AT) other = CAP - OUT0 - res - .1;    // the eval job takes what the driver has free
    if (k === "proc" && s === EVAL_AT + 21) other = 5.3;                 // and, after the next empty_cache(), what training handed back
    const out = OUT0 + other + .006 * g(), room = CAP - out, held = W + leak + pf;
    let req = S, split = false, fail = false, time = 1.2 * tok / TOK * (1 + .01 * g());
    if (k === "frag" && s === PF_AT) res = held + S0 + SLACK;            // the prefetch buffer: the cache grows once, 2 GiB
    if (k === "leak") res = Math.min(room - .02, Math.max(res, held + S0 + SLACK));   // the cache grows with the leak, until the GPU is full
    if (k === "proc" && s > 1 && (s - 1) % EVERY === 0) {                // the step after empty_cache(): the cache has to grow back
      if (room - (W + .05) >= S0 + SLACK) res = W + S0 + SLACK;
      else { res = W + .05; req = A; }                                   // it can't: forward's activations are the first request to miss
    }
    const free = res - held;
    let largest = free;
    if (k === "frag" && SPLIT.includes(s)) { split = true; largest = Math.max(PF, free - PF); }   // free space on both sides of the buffer
    if (largest < req) {                                                 // no free block fits: release unused cached blocks, ask the driver again
      retries++; time += .25; if (firstRetry == null) firstRetry = s;
      if (split && s !== SPLIT[SPLIT.length - 1]) res = Math.min(room - .25, res + .14);   // the retry works, and the cache ends up a little bigger
      else fail = true;
    }
    const resEnd = k === "proc" && s % EVERY === 0 && !fail ? W + .05 : res;   // empty_cache() at the end of the step
    D.peak.push(fail ? held : held + req); D.end.push(held); D.res.push(resEnd); D.room.push(room); D.out.push(out);
    D.free.push(free); D.largest.push(largest); D.retries.push(retries); D.tok.push(tok); D.time.push(time);
    D.step.push({ n: s, A, S, req, held, leak, pf, out, other, res, free, largest, split, fail, tok });
    if (fail) { D.to = s; break; }
  }
  const z = D.step[D.step.length - 1];
  D.oom = { req: z.req, held: z.held, res: z.res, free: CAP - z.out - z.res, other: z.other, out: z.out };
  D.firstRetry = firstRetry; D.onset = D.to; D.firing = [[D.to, D.to]];
  D.marks.push({ x: D.to, kind: "oom", label: L("CUDA out of memory", "CUDA out of memory") });
  return D;
}

/* the GPU at one step's biggest request, as a bar: what holds memory, and the request under the largest free block */
const FREE = "repeating-linear-gradient(135deg,var(--green-soft) 0 4px,var(--paper) 4px 8px)";
function gpuBar(s) {
  const fr = L("free in the cache", "缓存里空闲"), parts = [[L("model, grads, AdamW", "模型、梯度、AdamW"), W, "var(--blue)"]];
  if (s.leak > .005) parts.push([L("kept from earlier steps", "前几步留下的"), s.leak, "var(--red)"]);
  if (s.pf && s.split) parts.push([fr, PF, FREE, 1], [L("next batch (prefetch)", "下一批（预取）"), PF, "var(--orange)"], [fr, s.free - PF, FREE, 1]);
  else if (s.pf) parts.push([L("next batch (prefetch)", "下一批（预取）"), PF, "var(--orange)"], [fr, s.free, FREE, 1]);
  else parts.push([fr, s.free, FREE, 1]);
  parts.push([L("not reserved (the driver's)", "未预留（驱动手里）"), Math.max(0, CAP - s.out - s.res), "var(--fill)"], [L("outside PyTorch", "PyTorch 之外"), s.out, "var(--ink-3)"]);
  let off = 0, best = -1, x = 0;
  parts.forEach(p => { if (p[3] && p[1] > best + 1e-9) { best = p[1]; off = x; } x += p[1]; });
  const fits = s.req <= s.largest, w = Math.min(s.req, CAP - off), c = fits ? "green" : "red";
  const cell = (v, bg, txt, ink) => `<span style="flex:${Math.max(v, 0)} 0 0;min-width:0;background:${bg};overflow:hidden;white-space:nowrap;font:600 11px/26px ui-monospace,Menlo,monospace;color:${ink};text-align:center">${txt}</span>`;
  const big = v => v >= 1.6 ? (v >= 10 ? String(Math.round(v)) : v.toFixed(1)) : "";
  return `<div style="display:flex;height:26px;border-radius:6px;overflow:hidden;border:1px solid var(--line-2);margin:10px 0 3px">` +
      parts.map(p => cell(p[1], p[2], big(p[1]), p[3] || p[2] === "var(--fill)" ? "var(--ink-2)" : "var(--paper)")).join("") + `</div>` +
    `<div style="display:flex;height:22px">${cell(off, "transparent", "", "")}<span style="flex:${w} 0 0;min-width:0;border:2px solid var(--${c});border-radius:4px;background:var(--${c}-soft);font:600 11px/18px ui-monospace,Menlo,monospace;color:var(--${c}-ink);overflow:hidden;white-space:nowrap;padding:0 4px">${L("asks for", "申请")} ${gib(s.req)}${s.req > CAP - off ? " →" : ""}</span>${cell(CAP - off - w, "transparent", "", "")}</div>` +
    `<div class="lg" style="margin-top:6px">${parts.filter(p => p[1] > .004).map(p => `<span><i class="sw" style="background:${p[2]}"></i>${p[0]}<b>${gib(p[1])}</b></span>`).join("")}</div>`;
}

const DASH = {
  lede: L("Each incident below is the memory dashboard of a training job that died with the same error, CUDA out of memory, at the moment it died. Hover any panel and the same step lights up on all of them. Click a step to see the whole GPU at that step's biggest request. Then pick a suspect and check what it predicts against the boards.",
    "下面每个事故，都是一个训练任务的显存看板，停在它报 CUDA out of memory 崩掉的那一刻。鼠标停在任一面板上，所有面板会一起亮出同一步。点一步，可以看到那一步最大那次申请时整张 GPU 的显存。然后挑一个嫌疑原因，拿它的推论去和看板对照。"),
  x: { from: 1, to: LAST, name: L("step", "步") },
  status: [L("CRASHED", "已崩溃"), L("Zoom to the crash", "放大到崩溃处")],
  alertView: D => [D.to - 70, D.to + 4],
  inspectCap: L("The whole GPU at this step's biggest request", "这一步最大那次申请时的整张 GPU"),
  inspectHint: L("Click any panel to see the whole GPU at that step's biggest request.", "点任一面板上的某一步，可以看到那一步最大那次申请时整张 GPU 的显存。"),
  incidents: [
    { k: "frag", name: L("Incident 1", "事故 1") },
    { k: "leak", name: L("Incident 2", "事故 2") },
    { k: "long", name: L("Incident 3", "事故 3") },
    { k: "proc", name: L("Incident 4", "事故 4") },
  ],
  data: job,
  cause: { frag: "frag", leak: "leak", long: "batch", proc: "outside" },
  alert: D => { const o = D.oom; return `<b>torch.OutOfMemoryError</b> ${L(`at step ${D.to}`, `第 ${D.to} 步`)}<code style="display:block;margin-top:4px;font-size:12px;line-height:1.5;white-space:normal">CUDA out of memory. Tried to allocate ${gib(o.req)}. GPU 0 has a total capacity of ${gib(CAP)} of which ${gib(o.free)} is free. ${o.other > .1 ? `Process ${PID} has ${gib(o.other)} memory in use. ` : ""}Including non-PyTorch memory, this process has ${gib(OUT0 + o.res)} memory in use. Of the allocated memory ${gib(o.held)} is allocated by PyTorch, and ${gib(o.res - o.held)} is reserved by PyTorch but unallocated. If reserved but unallocated memory is large try setting PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True to avoid fragmentation.</code>`; },
  marks: {
    code: ["blue", L("code change", "代码变更")],
    proc: ["amber", L("another process", "另一个进程")],
    call: ["green", "empty_cache()", L("torch.cuda.empty_cache() every 50 steps", "每 50 步调用一次 torch.cuda.empty_cache()")],
    oom: ["red", "OOM"],
  },
  panels: [
    { k: "mem", wide: true, h: 170, alert: true, title: L("GPU memory (GiB): allocated at each step's peak, reserved by PyTorch, and the limit", "GPU 显存（GiB）：每步峰值时的 allocated、PyTorch 的 reserved，以及上限"), fmt: fg,
      series: D => [
        { label: L("allocated, peak", "allocated（峰值）"), color: "blue", ys: D.peak, w: 1.6 },
        { label: "reserved", color: "orange", ys: D.res, w: 1.6 },
        { label: L("limit: GPU minus memory outside PyTorch", "上限：GPU 减去 PyTorch 之外的占用"), color: "red", ys: D.room, dash: true },
        { label: L("needed when it failed", "崩溃时需要的"), color: "red", xs: [D.to], ys: [D.oom.held + D.oom.req], dots: true },
      ] },
    { k: "end", title: L("Allocated at step end (GiB)", "每步结束时的 allocated（GiB）"), fmt: fg,
      series: D => [{ label: L("allocated at step end", "步末 allocated"), color: "green", ys: D.end, w: 1.6 }] },
    { k: "free", title: L("Free in PyTorch's cache (GiB)", "缓存里的空闲显存（GiB）"), y: { min: 0 }, fmt: fg,
      series: D => [{ label: L("all free", "全部空闲"), color: "green", ys: D.free }, { label: L("largest free block", "最大的一块"), color: "blue", ys: D.largest, w: 1.6 }],
      lines: D => [{ y: D.oom.req, label: L(`the request that failed: ${gib(D.oom.req)}`, `失败的那次申请：${gib(D.oom.req)}`) }] },
    { k: "out", title: L("Outside PyTorch (GiB): nvidia-smi − reserved", "PyTorch 之外（GiB）：nvidia-smi − reserved"), y: { min: 0 }, fmt: fg,
      series: D => [{ label: L("outside PyTorch", "PyTorch 之外"), color: "ink2", ys: D.out, w: 1.6 }] },
    { k: "retry", title: L("Allocator retries (num_alloc_retries)", "分配器重试次数（num_alloc_retries）"), y: { min: 0, int: true }, fmt: v => String(Math.round(v)),
      series: D => [{ label: L("retries", "重试"), color: "red", ys: D.retries, w: 1.6 }] },
    { k: "tok", title: L("Tokens per step (k)", "每步 token 数（k）"), y: { min: 0 }, fmt: v => String(Math.round(v)),
      series: D => [{ label: "tokens", color: "blue", ys: D.tok }] },
    { k: "time", title: L("Step time (s)", "每步耗时（秒）"), y: { min: 0 }, fmt: v => v.toFixed(1),
      series: D => [{ label: L("step time", "耗时"), color: "ink2", ys: D.time }] },
  ],

  /* click a step: the whole GPU at its biggest request, the request against the largest free block, and a memory snapshot's view of who allocated what */
  inspect(D, x) {
    const s = D.step[clamp(Math.round(x) - 1, 0, D.step.length - 1)], n = s.n, fits = s.req <= s.largest, fwd = s.req === s.A && s.req !== s.S;
    const drv = Math.max(0, CAP - s.out - s.res);
    const verdict = fits ? L(`It fits in the largest free block, ${gib(s.largest)}.`, `最大的空闲块有 ${gib(s.largest)}，放得下。`)
      : !s.fail ? L(`No free block is big enough (the largest is ${gib(s.largest)}). The allocator released what it could, asked the driver again and got it: one retry.`, `没有一块空闲够大（最大的 ${gib(s.largest)}）。分配器释放了能释放的缓存，再向驱动要，这次要到了：重试一次。`)
      : L(`It fails. The largest free block is ${gib(s.largest)}; free memory in the cache and in the driver together is ${gib(s.free + drv)}.`, `失败了。最大的空闲块只有 ${gib(s.largest)}；缓存里和驱动手里的空闲加起来是 ${gib(s.free + drv)}。`);
    const rows = [["train.py:30", L("model, gradients and AdamW state", "模型、梯度和 AdamW 状态"), W]];
    if (s.leak > .005) rows.push(["model.py:212", L(`logits of steps 1–${n - 1}, still alive`, `第 1–${n - 1} 步的 logits，仍然活着`), s.leak]);
    if (s.pf) rows.push(["data.py:88", L("the next batch, prefetched to the GPU", "预取到 GPU 上的下一批数据"), s.pf]);
    const ask = rows.length;
    rows.push(fwd ? ["model.py:97", L("forward activations", "前向的激活值"), s.req] : ["attention.py:402", L(`backward scratch for ${Math.round(s.tok)}k tokens`, `${Math.round(s.tok)}k token 的反向临时空间`), s.req]);
    if (s.other > .1) rows.push([`PID ${PID}`, L("eval job: another process", "评测任务：另一个进程"), s.other]);
    return {
      title: L(`Step ${n} · asks for ${gib(s.req)}${s.fail ? ", and fails" : ""}`, `第 ${n} 步 · 申请 ${gib(s.req)}${s.fail ? "，失败" : ""}`),
      html: gpuBar(s) + `<p style="margin:8px 0 10px;font-size:13.5px">${verdict}</p>` +
        `<table><thead><tr><th>${L("allocated at", "分配位置")}</th><th>${L("what", "是什么")}</th><th>${L("size", "大小")}</th></tr></thead><tbody>` +
        rows.map(([a, b, c], i) => `<tr${i === ask && s.fail ? ' class="hl"' : ""}><td class="mono">${a}</td><td>${b}${i === ask ? L(" · requested", " · 申请中") : ""}</td><td class="mono">${gib(c)}</td></tr>`).join("") + `</tbody></table>`,
    };
  },

  hypotheses: [
    { k: "frag", name: L("Free memory in the cache is cut into pieces too small", "缓存里的空闲显存被切成了太小的块"), checks: [
      { text: L("At the crash, the cache has more free memory than the request", "崩溃时，缓存里的空闲比申请的还多"), panel: "free", at: D => [D.to - 30, D.to],
        read(D) { const f = D.oom.res - D.oom.held; return { ok: f >= D.oom.req, text: L(`${gib(f)} free in the cache, for a ${gib(D.oom.req)} request`, `缓存里空闲 ${gib(f)}，申请的是 ${gib(D.oom.req)}`) }; } },
      { text: L("Retries start long before the crash", "崩溃之前很久就开始重试"), panel: "retry", at: D => [Math.min(D.firstRetry, D.to - 30) - 10, D.to],
        read(D) { const f = D.firstRetry; return { ok: f < D.to - 50, text: f < D.to ? L(`The first retry is at step ${f}, ${D.to - f} steps before the crash`, `第一次重试在第 ${f} 步，比崩溃早 ${D.to - f} 步`) : L("The only retry is the one at the crash", "只有崩溃那一步重试了一次") }; } },
      { text: L("Allocated at step end stays flat", "步末的 allocated 没有增长"), panel: "end", at: D => [D.to - 100, D.to],
        read(D) { const r = slope(D, D.end, 100); return { ok: Math.abs(r * 1024) < 2, text: L(`${mibStep(r)} a step over the last 100 steps`, `最近 100 步平均每步 ${mibStep(r)}`) }; } },
    ] },
    { k: "leak", name: L("Something keeps memory from earlier steps alive", "有东西把前几步的显存留住了"), checks: [
      { text: L("Allocated at step end climbs step after step", "步末的 allocated 一步步往上涨"), panel: "end", at: D => [D.to - 150, D.to],
        read(D) { const r = slope(D, D.end, 100); return { ok: r * 1024 > 2, text: L(`${mibStep(r)} a step over the last 100 steps`, `最近 100 步平均每步 ${mibStep(r)}`) }; } },
      { text: L("The step that failed had an ordinary batch", "失败的那一步，数据和平时一样"), panel: "tok", at: D => [D.to - 30, D.to],
        read(D) { const t = at(D, D.tok, D.to), u = usual(D.tok); return { ok: t / u < 1.2, text: L(`${Math.round(t)}k tokens, usually ${Math.round(u)}k`, `${Math.round(t)}k token，平时 ${Math.round(u)}k`) }; } },
    ] },
    { k: "batch", name: L("One batch needed far more memory than usual", "有一批数据需要的显存远超平时"), checks: [
      { text: L("The step that failed had far more tokens than usual", "失败的那一步，token 远多于平时"), panel: "tok", at: D => [D.to - 30, D.to],
        read(D) { const t = at(D, D.tok, D.to), u = usual(D.tok); return { ok: t / u > 1.4, text: L(`${Math.round(t)}k tokens, usually ${Math.round(u)}k`, `${Math.round(t)}k token，平时 ${Math.round(u)}k`) }; } },
      { text: L("The peak was steady until that step", "在那一步之前，峰值一直很平稳"), panel: "mem", at: D => [D.to - 50, D.to],
        read(D) { const y = span(D.peak, D.to - 50, D.to - 1), d = Math.max(...y) - Math.min(...y); return { ok: d < .8, text: L(`It moved ${gib(d)} over the 50 steps before`, `之前 50 步里只波动了 ${gib(d)}`) }; } },
    ] },
    { k: "outside", name: L("Another process took GPU memory", "PyTorch 之外有东西占了显存"), checks: [
      { text: L("Memory outside PyTorch rises before the crash", "崩溃前，PyTorch 之外的占用涨了"), panel: "out", at: D => [D.to - 40, D.to],
        read(D) { const u = usual(D.out), t = at(D, D.out, D.to), f = D.out.findIndex(v => v > u + 1) + 1; return { ok: t - u > 1, text: f ? L(`${gib(u)} usually; more from step ${f}; ${gib(t)} at the crash`, `平时 ${gib(u)}；从第 ${f} 步开始变多；崩溃时 ${gib(t)}`) : L(`${gib(u)} usually, ${gib(t)} at the crash`, `平时 ${gib(u)}，崩溃时 ${gib(t)}`) }; } },
      { text: L("At the crash, the limit is below what an ordinary step needs", "崩溃时，上限已经低于普通一步的需要"), panel: "mem", at: D => [D.to - 40, D.to],
        read(D) { const r = at(D, D.room, D.to), p = usual(D.peak); return { ok: r < p, text: L(`Limit ${gib(r)}; an ordinary step peaks at ${gib(p)}`, `上限 ${gib(r)}；普通一步的峰值 ${gib(p)}`) }; } },
    ] },
    { k: "small", name: L("The job never fit on this GPU", "这个任务本来就放不进这张 GPU"), checks: [
      { text: L("Ordinary steps already peak near the limit", "普通的步就已经顶到上限附近"), panel: "mem", at: D => [1, D.to],
        read(D) { const p = pct(D.peak.slice(0, -1), .5), r = usual(D.room); return { ok: p > r - .5, text: L(`The median step peaks at ${gib(p)}; the limit is ${gib(r)}`, `步的峰值中位数是 ${gib(p)}；上限 ${gib(r)}`) }; } },
      { text: L("It fails within the first steps", "最初几步就失败了"), panel: "mem", at: D => [1, 40],
        read(D) { return { ok: D.to < 20, text: L(`It ran ${D.to - 1} steps first`, `它先正常跑了 ${D.to - 1} 步`) }; } },
    ] },
  ],

  solved(D) {
    const o = D.oom, s = D.step;
    return ({
      frag: () => { const r0 = s[PF_AT - 1].res; return L(`Data loader v1.4, from step ${PF_AT}, keeps the next batch on the GPU while the current step runs. Now and then its ${gib(PF)} buffer lands in the middle of the free space backward's scratch used to take, leaving free pieces where backward needs one block of about ${S0} GiB. Each time the allocator releases what it can and asks the driver again; its cache grows from ${gib(r0)} to ${gib(o.res)} while the memory in use stays at ${gib(o.held)}. At step ${D.to} the driver has ${gib(o.free)} left, the retry fails, and ${gib(o.res - o.held)} sits free in the cache. Fix: allocate the prefetch buffer once and reuse it, or set PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True so the allocator can grow a segment instead of needing a new one; then the retries panel should stay at zero.`,
        `数据加载 v1.4 从第 ${PF_AT} 步起，会在当前这一步运行时就把下一批数据放到 GPU 上。这块 ${gib(PF)} 的缓冲区时不时落在反向临时空间原本占用的那片空闲中间，把它切成几块，而反向需要的是一整块约 ${S0} GiB 的空间。每遇到一次，分配器就释放能释放的缓存，再向驱动要；它的缓存从 ${gib(r0)} 涨到了 ${gib(o.res)}，真正在用的显存却一直是 ${gib(o.held)}。到第 ${D.to} 步，驱动只剩 ${gib(o.free)}，重试失败，而缓存里还空着 ${gib(o.res - o.held)}。修法：预取缓冲区只分配一次、反复复用，或设置 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True，让分配器扩展已有的段，而不是另要一整块；之后重试次数应该一直是 0。`); },
      leak: () => L(`train.py:41 adds each step's loss tensor to total_loss for logging, so every step's graph stays alive, with its logits: ${(LEAK * 1024).toFixed(1)} MiB more at the end of every step. By step ${D.to} that is ${gib(s[s.length - 1].leak)}, and backward's ${gib(o.req)} scratch no longer fits. Fix: accumulate loss.item() or loss.detach(), never the loss tensor itself; allocated at step end should then stay flat.`,
        `train.py:41 为了打日志，把每一步的 loss 张量加进了 total_loss，于是每一步的计算图连同 logits 都一直活着：每步结束时多留下 ${(LEAK * 1024).toFixed(1)} MiB。到第 ${D.to} 步一共 ${gib(s[s.length - 1].leak)}，反向要的 ${gib(o.req)} 临时空间就放不下了。修法：累加 loss.item() 或 loss.detach()，不要累加 loss 张量本身；之后步末的 allocated 应该是平的。`),
      long: () => L(`Step ${D.to} drew a batch of ${Math.round(at(D, D.tok, D.to))}k tokens instead of the usual ${Math.round(usual(D.tok))}k, and this attention kernel's scratch grows with the square of the length: ${gib(o.req)} instead of ${gib(S0)}. All the free memory on the GPU, in the cache and in the driver, came to ${gib(o.res - o.held + o.free)}. Nothing leaked and nothing fragmented: this one batch didn't fit. Fix: cap or bucket the sequence length, or use an attention kernel whose memory grows linearly with length.`,
        `第 ${D.to} 步抽到了一批 ${Math.round(at(D, D.tok, D.to))}k token 的数据，平时是 ${Math.round(usual(D.tok))}k，而这个 attention kernel 的临时空间随长度的平方增长：要 ${gib(o.req)}，平时只要 ${gib(S0)}。整张 GPU 上的空闲，缓存里的加上驱动手里的，一共只有 ${gib(o.res - o.held + o.free)}。没有泄漏，也没有碎片：只是这一批放不下。修法：限制序列长度或按长度分桶，或换一个显存随长度线性增长的 attention kernel。`),
      proc: () => L(`The trainer calls torch.cuda.empty_cache() every ${EVERY} steps, handing its cached memory back to the driver, and takes it back on the next step. At step ${EVAL_AT} an eval job started on the same GPU and took the ${gib(s[EVAL_AT - 1].other)} the driver had free; training went on, since its own cache still held what a step needs. At step ${D.to - 1} the trainer called empty_cache() again, and this time the eval job took what it handed back. At step ${D.to} training needed ${gib(o.req)} for activations, and the GPU had ${gib(o.free)} left. Fix: run eval on its own GPU or inside the training process, and remove the empty_cache() call: it gives memory away to whoever asks next.`,
        `训练每 ${EVERY} 步调用一次 torch.cuda.empty_cache()，把缓存的显存还给驱动，下一步再要回来。第 ${EVAL_AT} 步，一个评测任务在同一张 GPU 上启动，拿走了驱动手里空闲的 ${gib(s[EVAL_AT - 1].other)}；训练照常进行，因为它自己的缓存里还留着一步需要的显存。第 ${D.to - 1} 步，训练又调用了 empty_cache()，这次还回去的显存被评测任务拿走了。第 ${D.to} 步，训练要 ${gib(o.req)} 放激活值，GPU 上只剩 ${gib(o.free)}。修法：把评测放到单独的 GPU 上，或放进训练进程里，并去掉 empty_cache()：它会把显存让给下一个来要的进程。`),
    })[D.k]();
  },

  how: [
    [L("Read the error first", "先读报错"), L("PyTorch's message splits the GPU for you: what it tried to allocate, what the driver had free, what PyTorch allocated, and what it reserved but didn't use. Reserved but unallocated larger than the request points at fragmentation; free memory that doesn't add up to the request means the GPU is simply full.", "PyTorch 的报错已经把 GPU 拆开了：申请了多少、驱动那边还剩多少、PyTorch 分配出去多少、预留了却没用多少。预留未分配的比申请的还多，多半是碎片；空闲加起来都不够申请的，就是 GPU 真满了。")],
    [L("Allocated and reserved", "allocated 和 reserved"), L("Allocated is memory in live tensors. Reserved is what PyTorch's caching allocator holds from the driver, in use or not, so later requests don't pay for cudaMalloc. Reserved can't go above the limit: the GPU minus everything outside PyTorch.", "allocated 是活着的张量占的显存。reserved 是 PyTorch 的缓存分配器从驱动那里拿到的全部显存，用着的和空着的都算，这样后面的申请就不用再调用 cudaMalloc。reserved 不能超过上限：GPU 减去 PyTorch 之外的全部占用。")],
    [L("Step end comes back", "步末应该回到原位"), L("Memory still allocated when a step ends should come back to the same level every step. A climb means something keeps tensors from earlier steps alive.", "每一步结束时还 allocated 的显存，应该回到同一个水平。它一路往上涨，就是有东西留住了前几步的张量。")],
    [L("Outside PyTorch", "PyTorch 之外"), L("nvidia-smi minus reserved is the CUDA context, NCCL buffers and any other process on the GPU. PyTorch can't see them, but every byte they take comes out of its limit.", "nvidia-smi 减去 reserved，是 CUDA context、NCCL 缓冲区，以及 GPU 上的其他进程。PyTorch 看不到它们，但它们占的每一点都从它的上限里扣。")],
    [L("Retries are the warning", "重试是预警"), L("The allocator retries only when no free block fits a request: it releases unused cached blocks and asks the driver again. Retries long before the crash, on healthy steps, are fragmentation showing early.", "只有缓存里没有一块放得下时，分配器才会重试：释放没用的缓存块，再向驱动要。崩溃之前很久，在本来正常的步上就开始重试，是碎片提前露出的迹象。")],
    [L("Open the step", "打开那一步"), L("Click a step to see the whole GPU at its biggest request, the request under the largest free block, and who allocated each block, as a memory snapshot shows it.", "点一步，可以看到它最大那次申请时整张 GPU 的分布、申请和最大空闲块的对比，以及每块显存是谁分配的，和显存快照里看到的一样。")],
  ],
  fine: L("Simulated case. One 24 GiB GPU; the CUDA context and NCCL take 1.2 GiB; weights, gradients and AdamW state take 16 GiB; at 32k tokens a step keeps about 2 GiB of activations and asks for 3 GiB of attention scratch in backward, which grows with the square of the length. PyTorch's caching allocator is reduced to what the panels need: its cache grows by asking the driver, it retries once when no free block fits, and it keeps what it holds until empty_cache(). Real numbers depend on the model, the kernels and the PyTorch version.",
    "模拟案例。一张 24 GiB 的 GPU；CUDA context 和 NCCL 占 1.2 GiB；权重、梯度和 AdamW 状态占 16 GiB；32k token 时，每步为反向保留约 2 GiB 激活值，反向时再申请 3 GiB 的 attention 临时空间，它随长度的平方增长。PyTorch 的缓存分配器简化成面板需要的部分：缓存靠向驱动要显存来增长，没有一块放得下时重试一次，已有的显存一直留着，直到 empty_cache()。真实的数值取决于模型、kernel 和 PyTorch 版本。"),
};

/* One step of the nightly sweep per column count. The test feeds a saved tile of C
   to the row reduction, so the reference and both GPU orders see the same FP32 values. */
const WARP = 32, SG = 16, ITEMS = 256, VEC = 4, LAST = WARP * VEC, SWITCH = SG * VEC + 1;
const STAGES = 3, DEPTH = 64, HALF_BYTES = 2, RUNS = 8, ROWS = 16, TOL = 1e-6, PPM = 1e6;
const SEEDS = { a: 11, b: 23, c: 47, d: 59 };
const f32 = Math.fround;
const count = v => String(Math.round(v));
const ppm = v => v >= 10000 ? +(v / 1000).toPrecision(3) + "k" : String(+v.toPrecision(3));
const val = v => String(+v.toPrecision(10));
const near = D => [D.onset - VEC, D.onset + VEC];
const limit = D => [{ y: D.tol, label: L(`tolerance ${D.tol} ppm`, `容差 ${D.tol} ppm`) }];

// As in the talk, each stage holds both A and B tiles. The short path halves K.
function launch(D, n) {
  const wide = n >= D.change, depth = wide ? DEPTH : DEPTH / 2;
  const stage = (LAST * depth + depth * LAST) * HALF_BYTES / KiB;
  const slm = STAGES * stage, lanes = wide && D.k === "a" ? WARP : SG;
  const fits = slm <= D.cap;
  return { n, wide, depth, stage, slm, lanes, fits,
    groups: fits ? Math.min(Math.floor(D.core / slm), Math.floor(D.slots / (ITEMS / SG))) : 0 };
}

// Positive rows and rows that stress cancellation. Leave the first lane positive so
// every prefix has a nonzero reference. Small increments can disappear next to ±512.
function fixture(R, cancel) {
  return Array.from({ length: LAST }, (_, j) => {
    const lane = Math.floor(j / VEC);
    if (cancel && lane > 0 && lane < SG)
      return [512, -512, f32(.25 + (1 + R()) * .00001), .25][j % VEC];
    return f32(.1 + R() * .05);
  });
}

function tree(v) {
  const a = v.slice();
  for (let o = a.length >> 1; o; o >>= 1)
    for (let i = 0; i < o; i++) a[i] = f32(a[i] + a[i + o]);
  return a[0];
}

function reduceRow(D, s, input, index, R) {
  const x = input.slice(0, s.n), ref = x.reduce((a, b) => a + b, 0);
  const err = v => Math.abs(v - ref) / Math.abs(ref) * PPM;
  // Zero padding is local to the last vector and the unused lanes.
  function partials(fast) {
    return Array.from({ length: WARP }, (_, i) => {
      const j = VEC * i, a = x[j] || 0, b = x[j + 1] || 0, c = x[j + 2] || 0, d = x[j + 3] || 0;
      return fast ? f32(f32(a + c) + f32(b + d)) : f32(f32(a + b) + f32(c + d));
    });
  }
  const base = partials(false), cuda = tree(base);
  const row = { index, cancel: index % 2 === 1, x, ref, cuda, cudaErr: err(cuda) };
  if (!s.fits) return row;
  const fast = D.k === "c" && s.wide, v = fast ? partials(true) : base;
  const halves = a => [tree(a.slice(0, SG)), tree(a.slice(SG))];
  const [left, right] = halves(v), precise = halves(base);
  // The invalid shuffle contributes zero in this replay. Only the original warp
  // leader writes. In the race, the other partial sometimes still reads as zero.
  const lost = s.lanes > SG, race = D.k === "d" && s.wide;
  const trials = Array.from({ length: RUNS }, () => {
    const early = race && R() < .35;
    const sum = (a, b, wait) => f32(a + (lost || (early && !wait) ? 0 : b));
    const port = sum(left, right, false), sync = sum(left, right, true);
    return { port, err: err(port), preciseErr: err(sum(precise[0], precise[1], false)), sync, syncErr: err(sync) };
  });
  const spread = field => {
    const a = trials.map(t => t[field]);
    return (Math.max(...a) - Math.min(...a)) / Math.abs(ref) * PPM;
  };
  return Object.assign(row, { left, right, trials, spread: spread("port"), sync: spread("sync"),
    worst: Math.max(...trials.map(t => t.err)) });
}

function sweep(k) {
  const R = makeRng(SEEDS[k]), arc = k === "b";
  const D = { k, change: SWITCH, tol: TOL * PPM, cap: arc ? 64 : 128, core: 128, slots: (arc ? 16 : 8) * 8,
    gpu: arc ? L("Arc A-series", "Arc A 系列") : L("Max series", "Max 系列"),
    marks: [{ x: SWITCH, kind: "kernel", label: L("wide kernel", "切换到宽行 kernel") }],
    cases: [], firing: [], onset: null };
  const inputs = Array.from({ length: ROWS }, (_, i) => fixture(R, i % 2 === 1));
  for (let n = 1; n <= LAST; n++) {
    const s = launch(D, n);
    s.rows = inputs.map((a, i) => reduceRow(D, s, a, i, R));
    s.cudaErr = Math.max(...s.rows.map(r => r.cudaErr));
    s.rejected = s.fits ? 0 : RUNS;
    if (s.fits) {
      const max = key => Math.max(...s.rows.map(r => r[key]));
      const failures = key => s.rows[0].trials.filter((_, i) => s.rows.some(r => r.trials[i][key] > D.tol)).length;
      s.error = max("worst");
      s.spread = max("spread");
      s.sync = max("sync");
      s.mismatch = failures("err");
      s.precise = failures("preciseErr");
      s.barrier = failures("syncErr");
      s.positive = s.rows.filter(r => !r.cancel && r.worst > D.tol).length;
      s.cancel = s.rows.filter(r => r.cancel && r.worst > D.tol).length;
    } else {
      s.mismatch = 0;
      s.precise = s.barrier = s.rejected;
    }
    s.failed = s.rejected + s.mismatch;
    D.cases.push(s);
    if (!s.failed) continue;
    if (D.onset === null) D.onset = n;
    const last = D.firing[D.firing.length - 1];
    if (last && last[1] === n - 1) last[1] = n;
    else D.firing.push([n, n]);
  }
  D.first = D.cases[D.onset - 1];
  D.ran = D.cases.filter(s => s.fits);
  return D;
}

const line = (cases, key, label, color, dash = false) => ({ label, color, ys: cases.map(s => s[key]), dash, w: dash ? 2 : 1.7 });
const runs = { min: 0, max: RUNS, int: true };
const noOutput = s => L(`No row sums came back at ${s.n} columns.`, `行长为 ${s.n} 时没有返回行和。`);

const DASH = {
  lede: L("Why did the SYCL port fail the nightly test? The kernel multiplies two matrices and sums each row of the result. The nightly test sweeps the number of columns from 1 to 128, and every panel shares that axis. Hover to line up the panels, split the failures by outcome or click a step to compare row sums. Then pick a suspect and check its predictions.",
    "这个 kernel 做矩阵乘，再把结果逐行求和。移植到 SYCL 后，为什么没通过夜间测试？夜间测试把矩阵的列数从 1 扫到 128，所有面板的横轴都是列数。悬停可以对齐各面板，按结果拆开看哪些测试没过，点任一步还能对照每行的和。挑一个可能的原因，看看数据是否符合它的预测。"),
  x: { from: 1, to: LAST, name: L("cols", "列数"), span: (a, b) => L(`${a}–${b} columns`, `${a}–${b} 列`) },
  status: [L("FAILED", "未通过"), L("Zoom to first failure", "放大到首次失败处")],
  alertView: D => [D.onset - SG, D.onset + SG],
  incidents: Object.keys(SEEDS).map((k, i) => ({ k, name: L(`Incident ${i + 1}`, `事故 ${i + 1}`) })),
  data: sweep,
  cause: { a: "shuffle", b: "slm", c: "math", d: "barrier" },
  alert: D => L(`<b>test_gemm_rowsum</b> failed at N = ${D.onset}. ${D.first.failed} of ${RUNS} runs failed to return row sums within ${D.tol} ppm of the FP64 reference.`,
    `<b>test_gemm_rowsum</b> 在 N = ${D.onset} 时失败。行和与 FP64 参考值的相对误差须在 ${D.tol} ppm 以内，${RUNS} 次运行中有 ${D.first.failed} 次没能返回符合要求的结果。`),
  marks: { kernel: ["amber", L("kernel change", "切换 kernel")] },
  panels: [
    { k: "fail", wide: true, h: 148, alert: true, title: L("Failed runs by row length", "各行长下的失败次数"),
      fmt: count, y: runs, split: [["all", L("total", "合计")], ["why", L("by outcome", "按结果")], ["sync", L("by build", "按版本")]],
      series: (D, split) => split === "sync" ? [
        line(D.cases, "failed", L("SYCL", "SYCL"), "blue"),
        line(D.cases, "barrier", L("with work-group barrier", "加 work-group 屏障"), "orange", true)
      ] : split === "why" ? [
        line(D.cases, "mismatch", L("outside tolerance", "误差超限"), "red"),
        line(D.cases, "rejected", L("launch failed", "启动失败"), "orange", true)
      ] : [line(D.cases, "failed", L("failed", "失败"), "red")] },
    { k: "lanes", title: L("Reduction width (lanes)", "归约宽度（lane 数）"), fmt: count, y: { min: 0, int: true },
      series: D => [line(D.cases, "lanes", L("shuffle width", "shuffle 宽度"), "blue"),
        { label: L("compiled sub-group", "编译后的 sub-group"), color: "orange", ys: D.cases.map(() => SG), dash: true, w: 2 }] },
    { k: "slm", title: L("SLM per work-group (KiB)", "每个 work-group 的 SLM（KiB）"), fmt: count, y: { min: 0 },
      series: D => [line(D.cases, "slm", L("requested", "申请量"), "blue")],
      lines: D => [{ y: D.cap, label: L(`device limit ${D.cap} KiB`, `设备上限 ${D.cap} KiB`) }] },
    { k: "err", title: L("Max relative error (ppm)", "最大相对误差（ppm）"), fmt: ppm, y: { min: 0 }, lines: limit,
      series: D => [line(D.cases, "cudaErr", L("CUDA", "CUDA"), "blue"), line(D.ran, "error", L("SYCL", "SYCL"), "orange")] },
    { k: "spread", title: L("Run-to-run spread (ppm)", "重复运行的极差（ppm）"), fmt: ppm, y: { min: 0 }, lines: limit,
      series: D => [line(D.ran, "spread", L("SYCL", "SYCL"), "red"), line(D.ran, "sync", L("with work-group barrier", "加 work-group 屏障"), "green", true)] },
    { k: "fp", title: L("Failures by FP mode (runs)", "各浮点模式的失败次数"), fmt: count, y: runs,
      series: D => [line(D.cases, "failed", L("default", "默认"), "blue"), line(D.cases, "precise", L("precise", "精确"), "orange", true)] },
    { k: "rows", title: L("Rows outside tolerance (count)", "误差超限的行数"), fmt: count, y: { min: 0, max: ROWS / 2, int: true },
      series: D => [line(D.ran, "positive", L("positive inputs", "全为正数"), "blue"), line(D.ran, "cancel", L("opposite signs", "正负相消"), "orange", true)] },
  ],
  inspectCap: L("Reference test · row sums of C = A × B", "参考测试 · C = A × B 的行和"),
  inspectHint: L("Click a column count to see the inputs, the row sums and the launch configuration.", "点击任一列数，查看输入、行和与启动配置。"),
  inspect(D, n) {
    const s = D.cases[n - 1], gap = s.lanes > SG;
    const table = (heads, rows) => `<div style="overflow-x:auto"><table style="max-width:none"><thead><tr>` +
      heads.map(h => `<th>${h}</th>`).join("") + "</tr></thead><tbody>" +
      rows.map(([hl, ...cells]) => `<tr${hl ? ' class="hl"' : ""}>` +
        cells.map(v => `<td class="mono">${v}</td>`).join("") + "</tr>").join("") + "</tbody></table></div>";
    const note = t => `<p class="peek-h" style="color:var(--ink-2);overflow-wrap:anywhere">${t}</p>`;
    const config = table([L("CUDA source", "CUDA 源码"), L("SYCL port", "SYCL 移植版"), D.gpu], [
      [false, L(`${ITEMS} threads/block`, `每个 block ${ITEMS} 个线程`), L(`${ITEMS} work-items/group`, `每组 ${ITEMS} 个 work-item`),
        L(`${ITEMS / SG} sub-groups/group`, `每组 ${ITEMS / SG} 个 sub-group`)],
      [gap, L(`warp of ${WARP}`, `warp 宽 ${WARP}`), L(`shuffle across ${s.lanes} lanes`, `按 ${s.lanes} 个 lane 做 shuffle`),
        L(`${SG} lanes/sub-group`, `每个 sub-group ${SG} 个 lane`)],
      [!s.fits, L(`${STAGES} × ${s.stage} KiB shared`, `共享内存 ${STAGES} × ${s.stage} KiB`),
        L(`${s.slm} KiB SLM`, `${s.slm} KiB SLM`), L(`${D.cap} KiB max/group`, `每组上限 ${D.cap} KiB`)],
    ]);
    const peak = s.fits ? s.rows.find(r => r.worst === s.error) : s.rows[0];
    const run = s.fits ? peak.trials.findIndex(t => t.err === peak.worst) : -1;
    const sample = [peak, ...s.rows.filter(r => r !== peak).slice(0, 3)];
    const missing = L("no launch", "未启动");
    const outputs = table([L("row", "行号"), L("FP64", "FP64"), L("CUDA", "CUDA"), L("SYCL", "SYCL"), L("error (ppm)", "误差（ppm）")],
      sample.map(r => {
        const t = s.fits && r.trials[run];
        return [t && t.err > D.tol, r.index, val(r.ref), val(r.cuda), t ? val(t.port) : missing, t ? ppm(t.err) : missing];
      }));
    const start = peak.cancel && n > VEC ? VEC : Math.max(0, n - VEC);
    const excerpt = peak.x.slice(start, start + VEC);
    const inputs = note(L(`Row ${peak.index} · C[${peak.index}, ${start}:${start + excerpt.length}] = [${excerpt.map(val).join(", ")}]`,
      `第 ${peak.index} 行 · C[${peak.index}, ${start}:${start + excerpt.length}] = [${excerpt.map(val).join(", ")}]`));
    const detail = s.fits ? note(L(`Run ${run + 1} of ${RUNS} has the largest error. Here are ${sample.length} of the ${s.rows.length} rows.`,
      `第 ${run + 1} 次的误差最大。下表列出这次运行中 ${s.rows.length} 行里的 ${sample.length} 行。`)) :
      note(L(`The device rejected all ${s.rejected} launches. The reference and CUDA results are still available.`,
        `设备拒绝了全部 ${s.rejected} 次启动，仍可查看参考值和 CUDA 结果。`));
    const repeats = s.fits ? note(L(`For row ${peak.index}, the partial sums are ${val(peak.left)} and ${val(peak.right)}. The ${RUNS} results below are in run order.`,
      `第 ${peak.index} 行合并前的两部分分别为 ${val(peak.left)} 和 ${val(peak.right)}。下方按运行顺序列出 ${RUNS} 次的行和。`)) +
      '<div class="lg">' + peak.trials.map(t => `<span><i class="sw" style="background:var(--${t.err > D.tol ? "red" : "green"})"></i>${val(t.port)}</span>`).join("") + "</div>" : "";
    return {
      title: L(`N = ${n} · ${D.gpu} · ${LAST} × ${LAST} tile, K depth ${s.depth}`, `N = ${n} · ${D.gpu} · ${LAST} × ${LAST} 的 tile，K 方向深度 ${s.depth}`),
      html: config + (s.fits ? note(L(`Work-groups per Xe-core under the thread and SLM limits · ${s.groups}`,
        `按线程数和 SLM 容量计算，每个 Xe-core 最多容纳 ${s.groups} 个 work-group。`)) : "") + detail + outputs + inputs + repeats,
    };
  },

  hypotheses: [
    { k: "shuffle", name: L("The shuffle still assumes a full CUDA warp", "shuffle 还按 CUDA 的 warp 宽度写"), checks: [
      { text: L("The shuffle reaches beyond the sub-group when failures start", "从首次失败起，shuffle 就跨出了 sub-group"), panel: "lanes", at: near,
        read(D) {
          const s = D.first, prev = D.cases[s.n - 2];
          return { ok: prev.lanes <= SG && s.lanes > SG, text: s.lanes > SG ?
            L(`The shuffle widens from ${prev.lanes} to ${s.lanes} lanes. The sub-group still has ${SG}.`, `shuffle 从 ${prev.lanes} 个 lane 扩到 ${s.lanes} 个，sub-group 仍只有 ${SG} 个。`) :
            L(`Both widths stay at ${SG} lanes.`, `两者的宽度都保持在 ${SG} 个 lane。`) };
        } },
      { text: L("The same input gives the same sum on every run", "同一份输入每次都算出相同的行和"), panel: "spread", at: near,
        read(D) {
          const s = D.first;
          return { ok: s.fits && s.spread === 0, text: s.fits ?
            L(`The spread over ${RUNS} runs is ${ppm(s.spread)} ppm.`, `重复跑 ${RUNS} 次，极差为 ${ppm(s.spread)} ppm。`) : noOutput(s) };
        } },
    ] },
    { k: "tail", name: L("The last load skips a partial vector", "行尾不满一个向量，加载时漏读了"), checks: [
      { text: L(`The first failure comes at a length that isn't a multiple of ${VEC}`, `首次失败的行长不是 ${VEC} 的整数倍`), panel: "fail", split: "all", at: near,
        read(D) {
          const n = D.onset;
          return { ok: n % VEC !== 0, text: L(`${n} columns leave ${n % VEC} value in the final vector of ${VEC}.`, `行长为 ${n} 时，最后一个向量的 ${VEC} 个位置只用了 ${n % VEC} 个。`) };
        } },
      { text: L("The next row length with full vectors passes", "往后遇到第一个能整除的行长就会通过"), panel: "fail", split: "all", at: D => [D.onset, D.onset + VEC],
        read(D) {
          const s = D.cases.find(t => t.n > D.onset && t.n % VEC === 0);
          return { ok: !s.failed, text: L(`At ${s.n} columns, all vectors are full but ${s.failed} runs fail.`, `行长为 ${s.n} 时，每个向量都装满了，仍有 ${s.failed} 次失败。`) };
        } },
    ] },
    { k: "slm", name: L("The tiles need more local memory than the GPU allows", "tile 需要的局部内存超过了设备上限"), checks: [
      { text: L("The request crosses the per-group limit", "单个 work-group 的申请量越过上限"), panel: "slm", at: near,
        read(D) {
          const s = D.first, prev = D.cases[s.n - 2];
          return { ok: prev.slm <= D.cap && s.slm > D.cap,
            text: L(`The request rises from ${prev.slm} to ${s.slm} KiB. The limit is ${D.cap} KiB.`, `申请量从 ${prev.slm} KiB 涨到 ${s.slm} KiB，每组上限为 ${D.cap} KiB。`) };
        } },
      { text: L("Every failure happens at launch", "每次都在启动时失败"), panel: "fail", split: "why", at: near,
        read(D) {
          const s = D.first;
          return { ok: s.rejected === s.failed, text: L(`At ${s.n} columns, ${s.rejected} of ${s.failed} failures are launch errors.`, `行长为 ${s.n} 时，${s.failed} 次失败中有 ${s.rejected} 次是启动失败。`) };
        } },
    ] },
    { k: "math", name: L("Fast math changed the order of addition", "快速数学模式改变了加法顺序"), checks: [
      { text: L("Only rows where large terms cancel exceed tolerance", "只有大数正负相消的行误差超限"), panel: "rows", at: near,
        read(D) {
          const s = D.first;
          return { ok: s.fits && s.cancel > 0 && !s.positive, text: s.fits ?
            L(`Failures affect ${s.cancel} rows with cancellation and ${s.positive} positive rows.`, `正负相消的行有 ${s.cancel} 行超限，全为正数的有 ${s.positive} 行超限。`) : noOutput(s) };
        } },
      { text: L("The same input passes with precise math", "改用精确浮点模式，同一输入就能通过"), panel: "fp", at: near,
        read(D) {
          const s = D.first;
          return { ok: !s.precise, text: L(`${s.failed} runs fail with default math and ${s.precise} with precise math.`, `默认模式下有 ${s.failed} 次失败，精确模式下有 ${s.precise} 次失败。`) };
        } },
    ] },
    { k: "barrier", name: L("A sub-group reads a partial sum before it's ready", "一个 sub-group 提前读了另一个的部分和"), checks: [
      { text: L("Repeated runs disagree by more than the tolerance", "同一输入重复运行，结果的差距超过容差"), panel: "spread", at: near,
        read(D) {
          const s = D.first;
          return { ok: s.fits && s.spread > D.tol, text: s.fits ?
            L(`The spread is ${ppm(s.spread)} ppm at ${s.n} columns.`, `行长为 ${s.n} 时，极差为 ${ppm(s.spread)} ppm。`) : noOutput(s) };
        } },
      { text: L("Every run passes after adding a work-group barrier", "加上 work-group 屏障后，每次运行都能通过"), panel: "fail", split: "sync", at: near,
        read(D) {
          const s = D.first;
          return { ok: !s.barrier, text: L(`With the barrier, ${s.barrier} of ${RUNS} runs fail at ${s.n} columns.`,
            `加屏障后，行长为 ${s.n} 时，${RUNS} 次运行中有 ${s.barrier} 次失败。`) };
        } },
    ] },
  ],
  solved(D) {
    const s = D.first, last = D.cases[D.cases.length - 1];
    switch (D.k) {
      case "a": {
        const half = last.rows[0];
        return L(`The wide kernel kept a ${s.lanes}-lane shuffle, but the compiler chose ${SG}-lane sub-groups. The first shuffle by ${SG} reaches outside the group. Here the second sub-group drops out, so at ${last.n} columns the first row sums to ${half.left.toFixed(3)} instead of ${half.ref.toFixed(3)}. Check the supported sizes, require ${SG} lanes and use reduce_over_group in each sub-group. Add both results to the row. Once every size is within ${D.tol} ppm of FP64, try fewer stages and retest before comparing times.`,
          `宽行 kernel 沿用了 ${s.lanes} 个 lane 的 shuffle，编译器却选了 ${SG} 个 lane 的 sub-group。第一次偏移 ${SG} 就越界了。这里漏掉了后一个 sub-group 的部分和，行长为 ${last.n} 时首行应得 ${half.ref.toFixed(3)}，却只算出 ${half.left.toFixed(3)}。先查设备支持哪些宽度，指定 ${SG} 个 lane，用 reduce_over_group 对各 sub-group 分别求和，再把两部分都加进行和。所有行长与 FP64 的相对误差都在 ${D.tol} ppm 以内，再试着减少流水级数，复测通过后再比耗时。`);
      }
      case "b": {
        const stages = Math.floor(D.cap / s.stage), smaller = stages * s.stage;
        return L(`At ${s.n} columns the kernel stages ${STAGES} pairs of tiles at ${s.stage} KiB each. That's ${s.slm} KiB on a device that allows ${D.cap} KiB per work-group, so no sum comes back. Query local_mem_size before picking tiles. With ${stages} stages the request drops to ${smaller} KiB. Launch failures should disappear and the error curve should extend to ${last.n} columns within ${D.tol} ppm.`,
          `行长达到 ${s.n} 后，kernel 同时存 ${STAGES} 对 tile，每对 ${s.stage} KiB，共需 ${s.slm} KiB。设备每个 work-group 最多给 ${D.cap} KiB，kernel 启动不了，自然没有行和。选 tile 之前先查 local_mem_size。改成 ${stages} 级只需 ${smaller} KiB，启动失败应当消失，误差曲线应一直延伸到 ${last.n} 列，且不超过 ${D.tol} ppm。`);
      }
      case "c": {
        const r = s.rows.find(row => row.worst === s.error), large = r.x[VEC];
        return L(`The wide kernel adds small values to ${large} and −${large} before the large terms cancel. Rounding loses part of the sum, so the worst error reaches ${ppm(s.error)} ppm at ${s.n} columns. Keep the pairs together as in the precise build. Both builds should then have ${s.precise} failed runs and both GPU results should stay within ${D.tol} ppm of FP64.`,
          `宽行 kernel 先把小数分别加到 ${large} 和 −${large} 上，再让大数相消。舍入时丢掉了一部分小数，行长为 ${s.n} 时最大误差达到 ${ppm(s.error)} ppm。按精确模式的顺序保留原来的配对，两条失败曲线就应该都回到 ${s.precise} 次，两个 GPU 版本与 FP64 的误差也都应在 ${D.tol} ppm 以内。`);
      }
      case "d":
        return L(`Without a barrier, the wide kernel can read a partial sum from SLM before the other sub-group finishes writing it. At ${s.n} columns the same input gives sums up to ${ppm(s.spread)} ppm apart. Have every work-item call group_barrier after the writes and before the merge. The spread should fall to ${ppm(s.sync)} ppm as in the barrier build. Check that all ${RUNS} runs also match FP64 within ${D.tol} ppm.`,
          `宽行 kernel 少了一道屏障，负责合并的 sub-group 有时会在另一个 sub-group 写完之前就去读 SLM。行长为 ${s.n} 时，同一输入的结果最多相差 ${ppm(s.spread)} ppm。写完后、合并前，让整个 work-group 的 work-item 都执行 group_barrier。极差应和加屏障的版本一样降到 ${ppm(s.sync)} ppm，还要确认 ${RUNS} 次运行与 FP64 的误差都在 ${D.tol} ppm 以内。`);
    }
  },

  how: [
    [L("Find the first failing size", "找到最先失败的尺寸"),
      L("Each step adds a column to the same test rows. The mark shows where the test switches kernels. Compare the sizes on either side to see which settings changed.",
        "每一步都给同一批测试行多加一列。竖线标出切换 kernel 的位置，对比两边的尺寸就能看出哪些配置变了。")],
    [L("Split the failures", "拆开看失败原因"),
      L("A run fails if the kernel can't launch or any sampled sum misses the tolerance. When a launch fails, the port has no output, so its error and spread curves stop there.",
        "kernel 启动不了，或抽查的行和里有一个误差超限，这次运行就算失败。启动失败时移植版没有输出，误差和极差曲线也就断了。")],
    [L("Read the launch configuration", "对照启动配置"),
      L(`Click a size to compare the code with the compiled sub-group and the device's shared local memory (SLM) limit. Each lane handles up to ${VEC} consecutive values, so a row can end in the middle of a load.`,
        `点一个尺寸，把代码的要求与编译后的 sub-group 宽度、设备的共享局部内存（SLM）上限对照。每个 lane 最多读取连续 ${VEC} 个值，最后一次加载可能只装了一部分。`)],
    [L("Use the same reference", "用同一份参考值"),
      L("Each GPU's error is the absolute difference from the double-precision sum divided by its magnitude, in parts per million (ppm). The panel shows the worst row over all runs. Different bit patterns can still pass.",
        "两个 GPU 版本都与双精度行和比较，差的绝对值除以参考值的绝对值，以百万分之一（ppm）为单位。面板取所有运行中误差最大的那一行。逐位不同也可能通过。")],
    [L("Repeat the same input", "用相同的输入重跑"),
      L("For each row, subtract the smallest result from the largest and divide by the reference magnitude. The spread panel shows the widest gap. A repeatable result can still be wrong.",
        "每行的最大结果减去最小结果，再除以参考值的绝对值。极差面板取差距最大的那一行。每次都算出同一个结果，也可能每次都算错。")],
    [L("Change one thing per build", "每个对照版本只改一处"),
      L("The control builds change either the floating-point mode or the barrier while keeping inputs fixed. The row counts include any row that failed at least once. Check the full sweep again before timing a change.",
        "对照版本用同一份输入，只改浮点模式或只加屏障。每行只要有一次超限就计入行数。改完重新跑遍所有尺寸，通过后再计时。")],
  ],
  fine: L(`Simulated case. Each size repeats ${RUNS} times on ${ROWS} sampled rows of a single output tile. The model generates FP32 inputs to the row sum and skips the matrix multiply. It rounds each addition to FP32 and models one possible regrouping under fast math. An out-of-range shuffle has an unspecified result, taken as zero here. A premature read sees zero in this replay. The merge reuses tile storage. The model omits other launch limits, atomic ordering across tiles and timing.`,
    `模拟案例。每个尺寸从同一块输出 tile 抽取 ${ROWS} 行，重复运行 ${RUNS} 次。模型直接生成行和的 FP32 输入，略过矩阵乘。每次加法都按 FP32 舍入，快速数学模式只模拟一种可能的重排。越界 shuffle 的返回值没有规定，这里取零，提前读取也按读到零处理。合并时复用 tile 的存储空间。模型略去了其他启动限制、跨 tile 的原子加顺序和耗时。`),
};

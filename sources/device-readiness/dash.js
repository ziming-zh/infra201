/* device-readiness · Same pool and saved batch on both sides of a configuration change.
   The small layer checks the loader. Timings and rates come from the larger batch's trace. */
const LAST = 600, SWITCH = 300, HOLD = 20;
const SEED = { attn: 17, gemm: 31, cap: 43, ring: 67 };
const TEST = { rows: 512, host: 1, tuned: 2, slow: 4, budget: 4, tolerance: .001, residual: .00025,
  ranks: 4, message: 12 * MiB, reductions: 2, width: 2048, products: 24, clock: 1800, watts: 400 };
const GROUPS = [
  { k: "attn", label: L("attention", "attention"), color: "green" },
  { k: "mm", label: L("matmul", "matmul"), color: "blue" },
  { k: "comm", label: L("all-reduce", "all-reduce"), color: "orange" },
  { k: "other", label: L("other", "其他"), color: "ink2" },
];
const traceMs = v => v.toFixed(3) + " ms";
const sample = v => Math.round(v * 1000) / 1000;   // trace timestamps in whole microseconds
const total = a => a.reduce((s, v) => s + v, 0);
const ms = v => v.toFixed(2) + " ms", whole = v => String(Math.round(v));
const tick = v => String(+v.toFixed(2));
const percent = r => (100 * r).toFixed(1) + "%";

// The checkpoint holds columns. Reconstruct rows before testing the output and d(sum(output))/dx.
function layerTest() {
  const x = [1, 0, 2], w = [[1, 2], [3, 4], [5, 6]];
  const file = w[0].flatMap((_, j) => w.map(row => row[j]));
  const loaded = w.map((row, i) => row.map((_, j) => file[j * x.length + i]));
  const run = a => ({ out: a[0].map((_, j) => total(a.map((row, i) => x[i] * row[j]))), dx: a.map(total) });
  const ref = run(w), got = run(loaded);
  const diff = key => got[key].map((v, i) => Math.abs(v - ref[key][i]));
  return { x, ...got, error: Math.max(...diff("out"), ...diff("dx")) };
}

function burnIn(k) {
  const R = makeRng(SEED[k]), jitter = () => 1 + .02 * (R() + R() + R() - 1.5);
  const t = TEST, extra = t.slow - t.tuned;
  const D = { k, test: t, probe: layerTest(), change: SWITCH, hold: HOLD, onset: null, firing: [],
    marks: [{ x: SWITCH, kind: "config", label: L("Apply candidate settings", "切换到待验收配置") }],
    step: [], host: [], gpu: [], attn: [], mm: [], comm: [], other: [], kernels: [],
    tensor: [], fp32: [], clock: [], power: [], limit: [], bus: [], error: [] };
  const flops = 2 * t.rows * t.width ** 2 * t.products;
  const bytes = t.message * t.reductions * 2 * (t.ranks - 1) / t.ranks;
  let late = 0;
  for (let x = 0; x <= LAST; x++) {
    const mode = x >= D.change ? k : null;
    const math = mode === "attn", simt = mode === "gemm", capped = mode === "cap";
    const cap = capped ? 175 : t.watts;
    const clock = (capped ? 855 : t.clock) * jitter();
    const scale = t.clock / clock;
    const rows = [];
    const add = (group, name, calls, time) => rows.push({ group, name, calls, time: sample(time * jitter()) });
    // Attention accounts for its own batched products. "matmul" counts only the linear layers.
    const attn = (.27 * t.tuned + (math ? extra : 0)) * scale;
    if (math) {
      add("attn", "attention::qk_bmm_f32", 8, .34 * attn);
      add("attn", "at::native::softmax_warp_forward", 8, .4 * attn);
      add("attn", "attention::pv_bmm_f32", 8, .26 * attn);
    } else add("attn", "flash::flash_fwd_kernel", 8, attn);
    const gemm = simt ? "cutlass_simt_sgemm" : "cutlass_tensorop_tf32_s1688gemm";
    const mm = (.45 * t.tuned + (simt ? extra : 0)) * scale;
    add("mm", gemm + "_128x128_nn", t.products * 2 / 3, mm * .65);
    add("mm", gemm + "_128x128_nt", t.products / 3, mm * .35);
    add("other", "layer_norm_fwd_kernel", 16, .11 * t.tuned * scale);
    add("other", "vectorized_elementwise_kernel", 32, .07 * t.tuned * scale);
    add("comm", "ncclDevKernel_AllReduce_Sum_f32_RING_SIMPLE", t.reductions,
      .10 * t.tuned + (mode === "ring" ? extra : 0));
    D.kernels.push(rows.sort((a, b) => b.time - a.time));
    for (const g of GROUPS) D[g.k].push(total(rows.filter(r => r.group === g.k).map(r => r.time)));
    D.host.push(sample(t.host * jitter()));
    D.gpu.push(total(rows.map(r => r.time)));
    D.step.push(D.host[x] + D.gpu[x]);
    const rate = flops / D.mm[x] / 1e9;   // TFLOP/s over time in linear layers only
    D.tensor.push(simt ? 0 : rate);
    D.fp32.push(simt ? rate : 0);
    D.bus.push(bytes / D.comm[x] / 1e6);   // GB/s, including the all-reduce traffic factor
    D.clock.push(clock);
    D.limit.push(cap);
    D.power.push(Math.min(cap, (capped ? cap * .99 : 335) * jitter()));
    // A fixed replay has the same worst rounding residual each time. Reference checks run off the clock.
    D.error.push(Math.max(D.probe.error, t.residual));
    late = D.step[x] > t.budget ? late + 1 : 0;
    if (late === D.hold) {
      if (D.onset === null) D.onset = x;
      D.firing.push([x, x]);
    } else if (late > D.hold) D.firing[D.firing.length - 1][1] = x;
  }
  return D;
}

// Both samples are visible in the highlighted band. Keep the comparison independent of the incident key.
const around = D => [D.change - D.hold, D.onset];
const before = (D, key) => pct(D[key].slice(D.change - D.hold, D.change), .5);
const after = (D, key) => pct(D[key].slice(D.change, D.onset + 1), .5);
const ratio = (D, key) => after(D, key) / before(D, key);
const same = r => Math.abs(r - 1) < .1;
const splitTime = [["step", L("step", "整步")], ["parts", L("host + GPU", "主机 + GPU")]];
const gpuSteady = {
  text: L("The GPU takes about as long as before", "GPU 耗时基本没变"), panel: "time", split: "parts", at: around,
  read(D) {
    const a = ms(before(D, "gpu")), b = ms(after(D, "gpu"));
    return { ok: same(ratio(D, "gpu")), text: L(`GPU time was ${a} before the switch and ${b} after.`,
      `切换前 GPU 耗时 ${a}，切换后为 ${b}。`) };
  }
};

const DASH = {
  lede: L("The new GPU pool passes the reference test, but the job runs late. Where did the extra time go? Each run replays the same batch on the same GPUs, first with the baseline settings and then with the settings under test. Hover to line up a step across panels, split its time between host and GPU, or click to see which kernels ran. Pick a suspect to check its predictions.",
    "新 GPU 集群通过了数值验收，换了配置后每步却都超时。时间多花在哪儿了？每次测试都在同一组 GPU 上反复跑同一个 batch，先用基准配置，再切到待验收配置。鼠标停在任一面板上就能对照同一步的数据。把每步耗时拆成主机和 GPU 两部分，点一步看跑了哪些 kernel，再挑个嫌疑原因逐条核对。"),
  x: { from: 0, to: LAST, name: L("step", "步") },
  incidents: [
    { k: "attn", name: L("Incident 1", "事故 1") },
    { k: "gemm", name: L("Incident 2", "事故 2") },
    { k: "cap", name: L("Incident 3", "事故 3") },
    { k: "ring", name: L("Incident 4", "事故 4") },
  ],
  data: burnIn,
  cause: { attn: "math", gemm: "fp32", cap: "power", ring: "comm" },
  marks: { config: ["amber", L("Configuration change", "配置变更")] },
  alert(D) {
    const x = D.onset, n = D.hold, t = D.test;
    const time = pct(D.step.slice(x - n + 1, x + 1), .5).toFixed(1);
    const err = Math.max(...D.error.slice(x - n + 1, x + 1));
    const result = err <= t.tolerance ? L("PASS", "通过") : L("FAIL", "失败");
    return L(`<b>readiness_step_time</b> fired at step ${x}. The last ${n} steps all exceeded ${t.budget} ms, with a median of ${time} ms. Reference check <b>${result}</b> (max absolute error ${err}, limit ${t.tolerance}).`,
      `<b>readiness_step_time</b> 在第 ${x} 步触发。连续 ${n} 步超过 ${t.budget} ms 预算，中位数为 ${time} ms。与参考设备对比<b>${result}</b>（最大绝对误差 ${err}，上限 ${t.tolerance}）。`);
  },
  panels: [
    { k: "time", wide: true, h: 154, alert: true, title: L("Step time (ms)", "每步耗时（ms）"), fmt: tick, y: { min: 0 },
      split: splitTime,
      series: (D, s) => s === "parts" ? [
        { label: L("host", "主机"), color: "ink2", ys: D.host },
        { label: L("GPU", "GPU"), color: "blue", ys: D.gpu, w: 1.7 },
      ] : [
        { label: L("step", "整步"), color: "blue", ys: D.step, w: 1.7 },
        { label: L("budget", "预算"), color: "red", ys: D.step.map(() => D.test.budget), dash: true },
      ] },
    { k: "ops", title: L("GPU time by op (ms)", "各类算子的 GPU 耗时（ms）"), fmt: tick, y: { min: 0 },
      series: D => GROUPS.map(g => ({ label: g.label, color: g.color, ys: D[g.k], w: 1.6 })) },
    { k: "rate", title: L("Matmul rate (TFLOP/s)", "矩阵乘吞吐（TFLOP/s）"), fmt: whole, y: { min: 0 },
      series: D => [
        { label: L("Tensor Cores", "Tensor Core"), color: "blue", ys: D.tensor, w: 1.8 },
        { label: L("FP32 cores", "FP32 核心"), color: "amber", ys: D.fp32, w: 1.8 },
      ] },
    { k: "clock", title: L("SM clock (MHz)", "SM 频率（MHz）"), fmt: whole, y: { min: 0 },
      series: D => [{ label: L("SM clock", "SM 频率"), color: "blue", ys: D.clock }] },
    { k: "power", title: L("GPU power (W)", "GPU 功耗（W）"), fmt: whole, y: { min: 0 },
      series: D => [
        { label: L("draw", "实际功耗"), color: "ink2", ys: D.power },
        { label: L("power limit", "功耗上限"), color: "red", ys: D.limit, dash: true },
      ] },
    { k: "bus", title: L("All-reduce busbw (GB/s)", "All-reduce 总线带宽（GB/s）"), fmt: whole, y: { min: 0 },
      series: D => [{ label: L("busbw", "busbw"), color: "orange", ys: D.bus, w: 1.7 }] },
    { k: "diff", title: L("Max abs diff (×10⁻³)", "最大绝对误差（×10⁻³）"),
      fmt: tick, y: { min: 0 },
      series: D => [{ label: L("max abs diff", "最大绝对误差"), color: "green", ys: D.error.map(v => v * 1000), w: 1.7 }],
      lines: D => [{ y: D.test.tolerance * 1000, label: L(`limit ${D.test.tolerance * 1000}`, `上限 ${D.test.tolerance * 1000}`) }] },
  ],

  inspectCap: L("Profiler · GPU kernel summary", "Profiler · GPU kernel 统计"),
  inspectHint: L("Click a step to see kernel names, call counts and each kernel’s share of GPU time.",
    "点任一步，查看 kernel 名称、调用次数和 GPU 耗时占比。"),
  inspect(D, x) {
    const rows = D.kernels[x], gpu = D.gpu[x], host = traceMs(D.host[x]), time = traceMs(D.step[x]);
    const p = D.probe, calls = total(rows.map(r => r.calls));
    const headers = [L("Kernel", "Kernel"), L("Calls", "次数"), L("Time (ms)", "耗时（ms）"), L("GPU %", "GPU 占比")];
    const line = r => {
      const g = GROUPS.find(o => o.k === r.group);
      return `<tr><td class="mono" style="font-size:12px;overflow-wrap:anywhere"><i class="sw ${g.color}"></i>${L(r.name, r.name)}</td>` +
        `<td class="mono">${r.calls}</td><td class="mono">${r.time.toFixed(3)}</td><td class="mono">${percent(r.time / gpu)}</td></tr>`;
    };
    return {
      title: L(`Step ${x} · ${D.test.rows} rows · ${host} on the host + ${traceMs(gpu)} on the GPU = ${time}`,
        `第 ${x} 步 · ${D.test.rows} 行 · 主机 ${host} + GPU ${traceMs(gpu)} = ${time}`),
      html: `<div style="overflow-x:auto"><table style="max-width:700px;min-width:430px"><thead><tr>` +
        headers.map(h => `<th>${h}</th>`).join("") + `</tr></thead><tbody>` + rows.map(line).join("") +
        `<tr class="tot"><td>${L("All kernels", "全部 kernel")}</td><td class="mono">${calls}</td><td class="mono">${gpu.toFixed(3)}</td><td class="mono">${percent(total(rows.map(r => r.time)) / gpu)}</td></tr></tbody></table></div>` +
        `<div class="lg" style="margin:6px 0">${GROUPS.map(g => `<span><i class="sw ${g.color}"></i>${g.label}</span>`).join("")}</div>` +
        `<p class="hint">` + L(`Separate layer test with input [${p.x.join(", ")}] · output [${p.out.join(", ")}] · input gradient [${p.dx.join(", ")}] · max absolute error ${p.error}.`,
          `单独测小层，输入 [${p.x.join(", ")}]，输出 [${p.out.join(", ")}]，输入梯度 [${p.dx.join(", ")}]，最大绝对误差为 ${p.error}。`) + `</p>`,
    };
  },

  hypotheses: [
    { k: "hardware", name: L("The new GPUs are too slow for this job", "新 GPU 本来就跑不动这个任务"), checks: [
      { text: L("Even the baseline misses the budget", "基准配置也超时"), panel: "time", split: "step", at: D => [0, D.change - 1],
        read(D) {
          const slow = Math.max(...D.step.slice(0, D.change));
          return { ok: slow > D.test.budget, text: L(`The slowest baseline step took ${ms(slow)} against a budget of ${D.test.budget} ms.`,
            `基准配置下最慢的一步用了 ${ms(slow)}，预算是 ${D.test.budget} ms。`) };
        } },
      gpuSteady,
    ] },
    { k: "math", name: L("Attention fell back to separate math kernels", "attention 退回到分步计算的 math 实现"), checks: [
      { text: L("Attention takes several times as long", "attention 耗时涨到原来的几倍"), panel: "ops", at: around,
        read(D) {
          const a = ms(before(D, "attn")), b = ms(after(D, "attn"));
          return { ok: ratio(D, "attn") > 3, text: a === b
            ? L(`Attention stayed at ${b}.`, `attention 耗时一直在 ${b} 左右。`)
            : L(`Attention rose from ${a} to ${b}.`, `attention 耗时从 ${a} 涨到 ${b}。`) };
        } },
      { text: L("The linear layers still use Tensor Cores at the same rate", "线性层的 Tensor Core 吞吐保持稳定"), panel: "rate", at: around,
        read(D) {
          const a = whole(before(D, "tensor")), b = whole(after(D, "tensor"));
          return { ok: same(ratio(D, "tensor")), text: L(`Tensor Cores delivered ${a} TFLOP/s before and ${b} after.`,
            `切换前 Tensor Core 吞吐为 ${a} TFLOP/s，切换后为 ${b} TFLOP/s。`) };
        } },
      { text: L("The results still match the reference within tolerance", "数值误差仍在允许范围内"), panel: "diff", at: around,
        read(D) {
          const err = Math.max(...D.error.slice(D.change, D.onset + 1)), limit = D.test.tolerance;
          return { ok: err <= limit, text: L(`Max error is ${err} with a limit of ${limit}.`,
            `最大绝对误差为 ${err}，上限为 ${limit}。`) };
        } },
    ] },
    { k: "fp32", name: L("Matmuls switched from Tensor Cores to FP32 cores", "矩阵乘从 Tensor Core 切到了 FP32 核心"), checks: [
      { text: L("The same matmuls take longer", "同样的矩阵乘耗时增加"), panel: "ops", at: around,
        read(D) {
          const a = ms(before(D, "mm")), b = ms(after(D, "mm")), up = ratio(D, "mm") > 1.5;
          return { ok: up, text: up
            ? L(`Matmul time rose from ${a} to ${b}.`, `矩阵乘耗时从 ${a} 涨到 ${b}。`)
            : L(`Matmul time stayed near ${b}.`, `矩阵乘耗时稳定在 ${b} 左右。`) };
        } },
      { text: L("The work moves off Tensor Cores", "矩阵乘不再用 Tensor Core"), panel: "rate", at: around,
        read(D) {
          const tc = after(D, "tensor"), fp = after(D, "fp32");
          return { ok: tc === 0 && fp > 0, text: L(`Tensor Cores deliver ${whole(tc)} TFLOP/s and FP32 cores deliver ${whole(fp)} TFLOP/s.`,
            `切换后 Tensor Core 的吞吐为 ${whole(tc)} TFLOP/s，FP32 核心为 ${whole(fp)} TFLOP/s。`) };
        } },
    ] },
    { k: "power", name: L("A lower power limit slowed the GPUs down", "功耗上限下调，GPU 降频了"), checks: [
      { text: L("Power draw follows the new limit down", "功耗上限下调后，实际功耗也跟着降"), panel: "power", at: around,
        read(D) {
          const a = before(D, "limit"), b = after(D, "limit"), draw = after(D, "power");
          return { ok: b < a && draw > .95 * b, text: b < a
            ? L(`The GPU draws ${whole(draw)} W under the new ${b} W cap.`,
              `上限从 ${a} W 降到 ${b} W，GPU 实际功耗为 ${whole(draw)} W。`)
            : L(`The GPU draws ${whole(draw)} W under the same ${a} W cap.`,
              `上限一直是 ${a} W，GPU 实际功耗为 ${whole(draw)} W。`) };
        } },
      { text: L("The SM clock drops with it", "SM 频率也跟着降"), panel: "clock", at: around,
        read(D) {
          const a = whole(before(D, "clock")), b = whole(after(D, "clock"));
          return { ok: ratio(D, "clock") < .8, text: L(`The clock was ${a} MHz before and ${b} MHz after.`,
            `切换前 SM 频率为 ${a} MHz，切换后为 ${b} MHz。`) };
        } },
      { text: L("Every compute group slows down", "各类计算算子都变慢了"), panel: "ops", at: around,
        read(D) {
          const compute = GROUPS.filter(g => g.k !== "comm");
          const increase = .5, n = compute.filter(g => ratio(D, g.k) >= 1 + increase).length;
          return { ok: n === compute.length, text: L(`${n} of ${compute.length} groups took at least ${whole(100 * increase)}% longer.`,
            `${compute.length} 类计算算子中，${n} 类的耗时增幅达到或超过 ${whole(100 * increase)}%。`) };
        } },
    ] },
    { k: "comm", name: L("All-reduce took a slower route", "all-reduce 走了慢速链路"), checks: [
      { text: L("All-reduce bus bandwidth drops sharply", "同样的 all-reduce，总线带宽大幅下降"), panel: "bus", at: around,
        read(D) {
          const a = whole(before(D, "bus")), b = whole(after(D, "bus"));
          return { ok: ratio(D, "bus") < .5, text: L(`Bus bandwidth was ${a} GB/s before the switch and ${b} GB/s after.`,
            `切换前总线带宽为 ${a} GB/s，切换后为 ${b} GB/s。`) };
        } },
      { text: L("Only all-reduce takes longer", "只有 all-reduce 耗时增加"), panel: "ops", at: around,
        read(D) {
          const a = ms(before(D, "comm")), b = ms(after(D, "comm"));
          const flat = GROUPS.filter(g => g.k !== "comm").every(g => same(ratio(D, g.k)));
          return { ok: ratio(D, "comm") > 1.5 && flat, text: flat
            ? L(`All-reduce rose from ${a} to ${b} while compute held steady.`, `all-reduce 从 ${a} 涨到 ${b}，计算耗时没变。`)
            : L(`All-reduce stayed near ${b} while compute slowed down.`, `all-reduce 仍在 ${b} 左右，变慢的是计算。`) };
        } },
    ] },
    { k: "host", name: L("The host takes longer to pack the input", "主机打包输入变慢了"), checks: [
      { text: L("Host time rises at the switch", "切换时主机耗时上升"), panel: "time", split: "parts", at: around,
        read(D) {
          const a = ms(before(D, "host")), b = ms(after(D, "host"));
          return { ok: ratio(D, "host") > 1.2, text: L(`The host took ${a} before the switch and ${b} after.`,
            `切换前主机用了 ${a}，切换后用了 ${b}。`) };
        } },
      gpuSteady,
    ] },
  ],

  solved(D) {
    const old = key => before(D, key).toFixed(1), now = key => after(D, key).toFixed(1);
    const cost = L(`The host took ${now("host")} ms and the GPU took ${now("gpu")} ms. The reference check passed, but ${now("step")} ms exceeds the ${D.test.budget} ms budget.`,
      `主机用了 ${now("host")} ms，GPU 用了 ${now("gpu")} ms。数值验收通过了，但每步要 ${now("step")} ms，超过了 ${D.test.budget} ms 的预算。`);
    const fix = {
      attn: () => L(`The new settings disabled fused attention. The profiler shows separate kernels for the two matrix products and softmax, so attention took ${ms(after(D, "attn"))} instead of ${ms(before(D, "attn"))}. Enable a fused kernel that supports this shape and verify its name in the trace.`,
        `新配置关掉了融合 attention。看 profiler，两次矩阵乘和 softmax 分开跑了，attention 耗时从 ${ms(before(D, "attn"))} 涨到 ${ms(after(D, "attn"))}。启用支持这个形状的融合 kernel，再从 trace 核对 kernel 名称。`),
      gemm: () => L(`The linear layers fell back to FP32 SGEMM. The same work ran at ${whole(after(D, "fp32"))} TFLOP/s, down from ${whole(before(D, "tensor"))} on Tensor Cores. Select a TF32 kernel built for this GPU and check its outputs and gradients again. Tensor Core throughput should return to about ${whole(before(D, "tensor"))} TFLOP/s.`,
        `线性层的矩阵乘退回到了 FP32 SGEMM。同样的计算，原本用 Tensor Core 能跑到 ${whole(before(D, "tensor"))} TFLOP/s，现在只有 ${whole(after(D, "fp32"))} TFLOP/s。换用适配这张 GPU 的 TF32 kernel，重新核对输出和梯度。Tensor Core 吞吐应回到 ${whole(before(D, "tensor"))} TFLOP/s 左右。`),
      cap: () => L(`The ${after(D, "limit")} W cap brought the SM clock down to ${whole(after(D, "clock"))} MHz, so even kernels whose names stayed the same took longer. Restore the pool’s ${before(D, "limit")} W power profile. The clock should recover to about ${whole(before(D, "clock"))} MHz.`,
        `功耗上限降到 ${after(D, "limit")} W 后，SM 频率降到 ${whole(after(D, "clock"))} MHz，连名称没变的 kernel 也跑慢了。恢复集群原先的 ${before(D, "limit")} W 功耗配置，频率应回到 ${whole(before(D, "clock"))} MHz 左右。`),
      ring: () => L(`All-reduce took a slower route, so the same transfer took ${ms(after(D, "comm"))} instead of ${ms(before(D, "comm"))}. Restore the direct links between peers and rerun the collective with the same ranks and message size. Bus bandwidth should recover to about ${whole(before(D, "bus"))} GB/s.`,
        `all-reduce 换了条更慢的链路，传同样多的数据，耗时从 ${ms(before(D, "comm"))} 涨到 ${ms(after(D, "comm"))}。恢复 GPU 间的直连，保持 rank 和消息大小不变，重测 all-reduce。总线带宽应回到 ${whole(before(D, "bus"))} GB/s 左右。`),
    };
    return cost + L(" ", "") + fix[D.k]() + L(` Steps should take about ${old("step")} ms again.`, `每步耗时应回到 ${old("step")} ms 左右。`);
  },

  how: [
    [L("Start with a known answer", "先核对数值"),
      L("A layer can run with the weights in the wrong order. Use a small input you can work out by hand, then compare outputs and gradients with the reference device. Check the first optimizer update too.",
        "权重顺序错了，算子也可能照常跑。先用能手算的小例子核对，再和参考设备比输出、梯度，还要核对优化器第一次更新的结果。")],
    [L("Time the same batch", "固定 batch 再计时"),
      L(`The mark shows when the settings changed. For before-and-after comparisons, use the median of ${HOLD} steps on either side. The red band starts once ${HOLD} steps in a row have missed the budget.`,
        `竖线标出配置切换的时刻。比较耗时和吞吐时，取切换前后各 ${HOLD} 步的中位数来比较。连续 ${HOLD} 步超时才会触发告警，红色区域从这时开始。`)],
    [L("Split the step", "拆开每步耗时"),
      L("The host packs each batch before the GPU starts. Split step time to see where the delay starts, then look for the operation that accounts for the extra time. Here attention includes its own matrix products.",
        "主机打包好 batch，GPU 才开始算。先拆开每步耗时，看哪一段变慢了，再看哪个算子多花了这段时间。这里 attention 内部的矩阵乘算在 attention 里。")],
    [L("Read the kernel names", "看实际跑的 kernel"),
      L("The same call can launch different kernels. Click a step on either side of the mark and compare names and call counts. The matmul panel shows how much work the linear layers do per second on each kind of core.",
        "同一个调用可能启动不同的 kernel。在竖线两侧各点一步，对照 kernel 名称和调用次数。矩阵乘面板按计算核心的类型拆开，显示线性层每秒完成的计算量。")],
    [L("Test the collective separately", "单测集合通信"),
      L("An all-reduce can spend time waiting for a late rank. Replay it with the same message size and ranks, then compare bus bandwidth (busbw) across machines.",
        "all-reduce 的耗时里可能有一段是在等落后的 rank。固定消息大小和参与的 rank，单独重跑，再对比不同机器上的总线带宽（busbw）。")],
    [L("Test what happens on failure", "还要测出故障时的表现"),
      L("Once real batch shapes meet the budget, record peak memory and repeat the tests on other hosts. Stop a rank in a test run and verify that the job reports the failure and can resume from a checkpoint.",
        "真实 batch 的各种形状都能按时跑完后，记下峰值显存，再换几台机器复测。测试时停掉一个 rank，确认任务能报出故障，还能从 checkpoint 恢复。")],
  ],
  fine: L(`Simulated case. Each of ${TEST.ranks} ranks replays a fixed batch of ${TEST.rows} rows. The host and GPU run in sequence, and communication never overlaps compute. The profiler groups kernels by operation and shows one rank. The small layer runs separately. Max abs diff is the largest absolute error across both tests against the reference device. The batch’s rounding error is fixed, and the timings and power readings are illustrative. The model leaves out warmup, skew between ranks and recovery after a failure.`,
    `模拟案例。${TEST.ranks} 个 rank 各自反复跑固定的 ${TEST.rows} 行 batch。主机和 GPU 串行工作，通信与计算也不重叠。profiler 只显示一个 rank，kernel 按算子归类。小层单独测试。两项测试都与参考设备对比，取其中最大的绝对误差。假设 batch 的舍入误差固定，耗时和功耗均为示例值。没有模拟预热、rank 间的进度差异和故障恢复。`),
};

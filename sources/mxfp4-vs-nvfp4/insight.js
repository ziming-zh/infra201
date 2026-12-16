/* One question: does NVFP4's finer scale beat MXFP4's power-of-two scale on every block? Built by scripts/lab.py
   into episodes/mxfp4-vs-nvfp4/interactive.html; checked by scripts/insight_check.py.
   Both formats store each value as E2M1 (0, 0.5, 1, 1.5, 2, 3, 4, 6, round to nearest, ties to even).
   MXFP4's block scale is E8M0, chosen as in the OCP MX specification: 2^(floor(log2 amax) - 2).
   NVFP4's block scale is amax / 6 rounded to E4M3 (three mantissa bits); the FP32 tensor scale is left out.
   To isolate the scale, both formats get the same blocks of 16 values: 256 blocks drawn from a normal distribution
   with a fixed seed, each rescaled so that its largest magnitude is the slider's value. */
const GRID = [0, 0.5, 1, 1.5, 2, 3, 4, 6];
function fp4(v) {   // nearest E2M1 magnitude, ties to the even code; anything above 6 clips to 6
  const a = Math.min(Math.abs(v), 6); let k = 0;
  for (let i = 1; i < 8; i++) { const d = Math.abs(GRID[i] - a), e = Math.abs(GRID[k] - a); if (d < e || (d === e && i % 2 === 0)) k = i; }
  return Math.sign(v) * GRID[k];
}
function e4m3(v) { let e = Math.floor(Math.log2(v)), m = Math.round((v / 2 ** e - 1) * 8) / 8 + 1; if (m >= 2) { m = 1; e++; } return m * 2 ** e; }
const SCALE = { mx: a => 2 ** (Math.floor(Math.log2(a)) - 2), nv: a => e4m3(a / 6) };
const BLOCKS = (() => {   // each block as fractions of its largest magnitude
  const R = makeRng(7), out = [];
  for (let b = 0; b < 256; b++) {
    const v = Array.from({ length: 16 }, () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()));
    const m = Math.max(...v.map(Math.abs)); out.push(v.map(x => x / m));
  }
  return out;
})();
const memo = {};
function err(fmt, a) {   // rounding error as a percentage of the block's RMS, averaged over the blocks
  const key = fmt + a; if (key in memo) return memo[key];
  const s = SCALE[fmt](a); let e = 0, r = 0;
  for (const blk of BLOCKS) for (const f of blk) { const x = f * a, d = x - fp4(x / s) * s; e += d * d; r += x * x; }
  return memo[key] = 100 * Math.sqrt(e / r);
}
const pc = v => v.toFixed(1) + "%", x1 = v => String(+v.toFixed(2));
const ratio = a => err("mx", a) / err("nv", a);
const lands = a => a / SCALE.mx(a);   // where MXFP4 puts the largest value on the grid

const INSIGHT = {
  question: L("MXFP4 clipped a block whose largest value was 7. On which block is it as precise as NVFP4?",
    "最大值为 7 的 block，MXFP4 会把它截断。最大值是多少时，MXFP4 和 NVFP4 一样精确？"),
  setup: L("Same 16 values in both formats, so only the scale differs: a power of two against an FP8 number.",
    "两种格式拿到同样的 16 个值，只有 scale 不同：一个只能是 2 的幂，一个是 FP8。"),
  choices: [
    L("None: NVFP4 always wins", "没有，NVFP4 总是更准"),
    L("Largest value 4 or 6", "最大值为 4 或 6"),
    L("Largest value just under 8", "最大值略小于 8")],
  answer: 1,
  reveal: () => L(`At 6 both scales are exactly 1, and at 4 MXFP4's scale lands the largest value on the grid point 4, so the errors match: ${pc(err("mx", 6))} against ${pc(err("nv", 6))} at 6. Just under 8 is the worst case: MXFP4 clips the largest value to 6, and its error is ${x1(ratio(7.9))} times NVFP4's.`,
    `最大值为 6 时，两边的 scale 都正好是 1；为 4 时，MXFP4 把它放在格点 4 上。所以误差一样：最大值为 6 时是 ${pc(err("mx", 6))} 对 ${pc(err("nv", 6))}。略小于 8 反而最糟：MXFP4 把最大值截成 6，误差是 NVFP4 的 ${x1(ratio(7.9))} 倍。`),
  x: { label: L("Largest value in the block", "block 中的最大值"), steps: [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 7.9, 9, 10, 11, 12, 13, 14, 15, 15.8], value: 7, fmt: x1, log: true },
  plot: {
    fmt: v => v.toFixed(0) + "%", smooth: true,
    lines: [
      { label: L("MXFP4, power-of-two scale", "MXFP4，2 的幂 scale"), color: "orange", f: a => err("mx", a) },
      { label: L("NVFP4, FP8 scale", "NVFP4，FP8 scale"), color: "blue", f: a => err("nv", a) }]},
  read: a => {
    const top = lands(a), why = top > 6 ? L(`MXFP4 puts the largest value at ${x1(top)} and clips it to 6`, `MXFP4 把最大值放在 ${x1(top)}，截成 6`)
      : GRID.includes(+top.toFixed(6)) ? L(`MXFP4 puts the largest value right on the grid point ${x1(top)}`, `MXFP4 把最大值正好放在格点 ${x1(top)} 上`)
      : L(`MXFP4 puts the largest value at ${x1(top)}, between grid points`, `MXFP4 把最大值放在 ${x1(top)}，落在两个格点之间`);
    return L(`Largest value ${x1(a)}: ${why}. Its error is ${pc(err("mx", a))}, NVFP4's ${pc(err("nv", a))}, <b>${x1(ratio(a))}×</b>.`,
      `最大值 ${x1(a)}：${why}。误差 ${pc(err("mx", a))}，NVFP4 是 ${pc(err("nv", a))}，<b>${x1(ratio(a))} 倍</b>。`);
  },
  act: L("Drag the largest value across a power of two, from 7 to 9, and watch MXFP4's error drop back.",
    "把最大值从 7 拖过 8 到 9，看 MXFP4 的误差怎样跌回来。"),
  fine: L("Simulated case. Each point averages 256 blocks of 16 values from a normal distribution, rescaled so their largest magnitude is the slider's value; the error is the root-mean-square rounding error as a share of the values' own root-mean-square. Both formats quantize the same 16 values, so the effect of MXFP4's 32-value blocks, which the talk shows with an outlier, is left out, and so is NVFP4's FP32 tensor scale.",
    "模拟案例。每个点平均 256 个 block，每个 block 是 16 个服从正态分布的值，缩放到最大绝对值等于滑块的值。误差是舍入误差的均方根，占这些值自身均方根的百分比。两种格式量化的是同样的 16 个值，所以讲解里用离群值演示的 32 值 block 的影响没算在内，NVFP4 的 FP32 tensor scale 也没算。"),
};

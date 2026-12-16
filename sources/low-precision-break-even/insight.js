/* Device A, with the original scaling and a separate packing pass.
   story.js gives the serial costs. lab.js scales both multiplies with output width. */
const REF = 4096, ASK = 1024, SCALE = 1, PACK = 1;
const cost = width => {
  const f = width / REF, bf16 = 10 * f, mul = 6 * f;
  return { bf16, mul, fp8: mul + SCALE + PACK, saved: bf16 - mul };
};
const wide = cost(REF), narrow = cost(ASK);
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const units = n => n + (n === 1 ? " unit" : " units");
const reduction = 100 * narrow.saved / narrow.bf16;

const INSIGHT = {
  question: L(`At ${num(REF)} outputs, FP8 cut the layer’s time from ${wide.bf16} units to ${wide.fp8} on device A. Does it still win at ${num(ASK)}?`,
    `设备 A 上，输出宽度为 ${num(REF)} 时，FP8 把整层用时从 ${wide.bf16} 格降到 ${wide.fp8} 格。宽度缩到 ${num(ASK)}，还能提速吗？`),
  setup: L(`The input stays the same, and the FP8 multiply still takes ${reduction}% less time than the BF16 multiply.`,
    `输入没变，单看矩阵乘法，FP8 仍比 BF16 少用 ${reduction}% 的时间。`),
  choices: [
    L("FP8 is still faster", "还是 FP8 快"),
    L("They tie", "两者持平"),
    L("BF16 is faster", "BF16 反而更快")],
  answer: narrow.fp8 < narrow.bf16 ? 0 : narrow.fp8 === narrow.bf16 ? 1 : 2,
  reveal: () => L(`The whole layer takes ${units(narrow.fp8)} in FP8 and ${units(narrow.bf16)} in BF16. With fewer outputs, the faster multiply saves only ${units(narrow.saved)}, down from ${wide.saved}. Scaling and packing still cost ${units(SCALE + PACK)} because they work on the same input.`,
    `整层用时，FP8 要 ${narrow.fp8} 格，BF16 只要 ${narrow.bf16} 格。输出变窄，乘法能省的时间从 ${wide.saved} 格减到 ${narrow.saved} 格。缩放和重排处理的还是同一份输入，照样要花 ${SCALE + PACK} 格。`),
  x: { label: L("Output width", "输出宽度"), steps: Array.from({ length: 15 }, (_, i) => 512 + i * 256), value: ASK, fmt: num },
  plot: {
    fmt: String,
    lines: [
      { label: L("BF16 layer time (units)", "BF16 整层用时（格）"), color: "orange", f: w => cost(w).bf16 },
      { label: L("FP8 layer time (units)", "FP8 整层用时（格）"), color: "blue", f: w => cost(w).fp8 }]},
  read: w => {
    const { bf16, fp8, saved } = cost(w), delta = fp8 - bf16;
    if (delta === 0) return L(`At ${num(w)} outputs, the multiply saves exactly the ${units(saved)} that scaling and packing cost. <b>Both versions take ${units(bf16)}.</b>`,
      `输出宽度为 ${num(w)} 时，乘法省下的 ${saved} 格刚好够缩放和重排。<b>两种精度跑完整层都要 ${bf16} 格。</b>`);
    const change = delta > 0 ? L(`${units(delta)} longer`, `多用 ${delta} 格`) : L(`${units(-delta)} less`, `少用 ${-delta} 格`);
    return L(`At ${num(w)} outputs, FP8 saves ${units(saved)} on the multiply and spends ${SCALE + PACK} on scaling and packing, so the whole layer takes <b>${change}</b>.`,
      `输出宽度为 ${num(w)} 时，FP8 的乘法省了 ${saved} 格，缩放和重排花了 ${SCALE + PACK} 格，整层比 BF16 <b>${change}</b>。`);
  },
  act: L("Drag the output width to find where FP8 breaks even with BF16.",
    "拖动输出宽度，看看多宽时 FP8 和 BF16 恰好一样快。"),
  fine: L(`Simulated case. Both formats meet the same accuracy target. At ${num(REF)} outputs, the BF16 multiply takes ${units(wide.bf16)} and the FP8 multiply takes ${wide.mul}. Both times grow in proportion to output width. On device A, scaling the input takes ${units(SCALE)} and packing it takes ${units(PACK)}. Both finish before the multiply starts, and none of the work overlaps.`,
    `模拟案例。两种精度都满足同一个精度要求。输出宽度为 ${num(REF)} 时，BF16 乘法用 ${wide.bf16} 格，FP8 乘法用 ${wide.mul} 格，两者的用时都与输出宽度成正比。设备 A 先用 ${SCALE} 格缩放输入，再用 ${PACK} 格重排，最后才做 FP8 乘法，各段耗时直接相加。`),
};

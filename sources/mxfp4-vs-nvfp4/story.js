/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["Four bits and a scale", "How the scale is stored", "Block size and cost", "The answer"];
const RAIL = ["Format", "Scale", "Block", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. */
const FP4 = [0, 0.5, 1, 1.5, 2, 3, 4, 6];
const FP4L = ["0", "0.5", "1", "1.5", "2", "3", "4", "6"];
// round to the nearest E2M1 magnitude, ties to the even code, saturating at 6 (OCP MX spec 5.3.3)
const q4 = v => { const a = Math.min(Math.abs(v), 6); let k = 0; for (let i = 1; i < 8; i++) { const d = Math.abs(FP4[i] - a), e = Math.abs(FP4[k] - a); if (d < e || (d === e && i % 2 === 0)) k = i; } return Math.sign(v) * FP4[k]; };
const e4m3 = v => { let e = Math.floor(Math.log2(v)), m = v / 2 ** e; m = Math.round((m - 1) * 8) / 8 + 1; if (m >= 2) { m = 1; e++; } return Math.min(m * 2 ** e, 448); };
const r2 = v => String(Math.round(v * 100) / 100);

/* the running block */
const V = [0.6, 1.3, 2.2, 3.1, 4.4, 5.3, 7];
const AMAX = Math.max(...V);                                  // 7
const IDEAL = AMAX / 6;                                       // the scale that puts the largest value on 6
const P2 = 2 ** Math.floor(Math.log2(AMAX));                  // largest power of two at or below AMAX: 4
const MXD = P2 / 4;                                           // OCP MX rule (spec 6.3): divide by 4, E2M1's largest power of two
const MXU = 2 ** Math.ceil(Math.log2(AMAX / 6));              // the power of two rounded up, so nothing clips: 2
const NVS = e4m3(AMAX / 6);                                   // NVFP4's E4M3 block scale: 1.125
const back = s => q4(AMAX / s) * s;                           // what the largest value reads back as
// where a block's largest value can land on the grid, for any block
const R_DOWN = [4, 8], R_UP = [3, 6], R_NV = [6 / (1 + 1 / 16), 6 / (1 - 1 / 16)];

/* a row of 32 small values with one outlier */
const ROW = [0.42, -0.85, 0.18, 1.1, -0.33, 12, 0.61, -0.27, 0.95, -0.12, 0.47, -0.71, 0.08, 1.24, -0.55, 0.36,
  -0.64, 0.29, 1.05, -0.41, 0.77, -0.15, 0.52, -0.9, 0.23, 1.25, -0.38, 0.06, -0.69, 0.44, -1.02, 0.31];
const OUT = 5, SMALL = ROW.length - 1;
const amaxOf = a => Math.max(...a.map(Math.abs));
const SMX = 2 ** Math.floor(Math.log2(amaxOf(ROW))) / 4;      // one MXFP4 scale for all 32: 2
const S1 = e4m3(amaxOf(ROW.slice(0, 16)) / 6), S2 = e4m3(amaxOf(ROW.slice(16)) / 6);
const ZMX = ROW.map(v => q4(v / SMX) === 0);
const ZNV = ROW.map((v, i) => q4(v / (i < 16 ? S1 : S2)) === 0);
const NMX = ZMX.filter(Boolean).length, NNV = ZNV.filter(Boolean).length, NNV2 = ZNV.slice(16).filter(Boolean).length;

/* the cost */
const BMX = 4 + 8 / 32, BNV = 4 + 8 / 16;

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const px = v => 140 + v * 125;                                // the E2M1 grid; room on the right for values past 6
function gridLine(o = {}) {
  let s = L(px(0), 380, px(6), 380, { col: "line2", sw: 2, ...o });
  FP4.forEach((v, k) => { s += circ(px(v), 380, 12, { col: "blue", ...o }) + T(px(v), 428, FP4L[k], { f: "disp", size: 24, w: 700, a: "middle", ...o }); });
  return s;
}
const ring = (cx, cy, r, o = {}) => P(`M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, { col: "orange", sw: 3, ...o });
// the block divided by scale sc, as dots above the grid; with o.m and `to`, they slide to the positions for scale `to`
function dots(sc, o = {}, to = null) {
  return V.map((v, k) => circ(px(v / sc), 330, 11, { col: "amber", ...o, ...(to ? { mx: px(v / to) - px(v / sc), md: (o.md || 0) + k * 0.05 } : {}) })).join("");
}
const sx = v => 140 + (v - 0.5) / 1.75 * 900;                // the scale axis, 0.5 to 2.25
const E8 = [0.5, 1, 2];
const E4 = []; for (let v = 0.5; v <= 2.25; v += 2 ** Math.floor(Math.log2(v)) / 8) E4.push(v);
function scaleAxis(o = {}) {
  let s = L(sx(0.5) - 20, 232, sx(2.25), 232, { col: "line2", sw: 2, ...o });
  E8.forEach(v => { s += circ(sx(v), 232, 10, { col: "blue", ...o }) + T(sx(v), 268, String(v), { size: 20, w: 700, a: "middle", ...o }); });
  s += T(sx(2.25) + 14, 238, "scale", { size: 18, col: "ink3", ...o });
  return s;
}
const idealLabel = (o = {}) => T(sx(IDEAL), 205, "ideal " + r2(IDEAL), { size: 19, a: "middle", col: "orange-ink", ...o });
const idealDot = (o = {}) => circ(sx(IDEAL), 232, 9, { col: "orange", ...o });
function mxBits(o = {}) {
  return T(140, 76, "MXFP4 scale: E8M0, one per 32 values", { size: 18, col: "ink2", ...o }) +
    B(140, 90, 352, 54, "exponent × 8", { k: "blue", size: 19, ...o });
}
function nvBits(o = {}) {
  return T(640, 76, "NVFP4 scale: E4M3, one per 16 values", { size: 18, col: "ink2", ...o }) +
    B(640, 90, 44, 54, "±", { k: "tile", size: 19, ...o }) + B(690, 90, 176, 54, "exponent × 4", { k: "blue", size: 17, ...o }) +
    B(872, 90, 132, 54, "mantissa × 3", { k: "green", size: 17, ...o });
}
const bx = i => 120 + i * 30, bh = v => Math.min(Math.abs(v) * 70, 190);
function rowBars(o = {}) {
  let s = ROW.map((v, i) => B(bx(i), 440 - bh(v), 24, bh(v), "", { k: i === OUT ? "orange" : "blue", r: 3, ...o })).join("");
  s += P(`M${bx(OUT) - 3} 318l30 -9M${bx(OUT) - 3} 328l30 -9`, { col: "paper", sw: 4, ...o });   // the outlier's bar is cut short
  return s + T(bx(OUT) + 12, 440 - bh(ROW[OUT]) - 12, String(ROW[OUT]), { f: "disp", size: 22, w: 700, a: "middle", col: "orange-ink", ...o });
}
const zeroDot = (i, o = {}) => circ(bx(i) + 12, 458, 5, { col: "red", ...o });
function blockScales(o = {}) {
  return L(120, 215, 594, 215, { col: "orange", sw: 2.5, ...o }) + T(357, 188, `block 1: its own scale, ${r2(S1)}`, { size: 21, a: "middle", col: "orange-ink", ...o }) +
    L(606, 215, 1074, 215, { col: "blue", sw: 2.5, ...o }) + T(840, 188, `block 2: its own scale, ${S2.toFixed(3)}`, { size: 21, a: "middle", col: "blue-ink", ...o });
}

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "Same four bits: why is NVFP4 more precise than MXFP4?",
  steps: [
    "MXFP4 and NVFP4 both store each value in the same four bits. Why is NVFP4 the more precise of the two?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["Same four bits:", "why is NVFP4 more", "precise than MXFP4?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the four bits */
scene({
  id: "fp4", act: 0, title: "Four bits hold only eight magnitudes",
  steps: [
    "In either format, each weight or activation becomes a tiny floating-point number. Its layout is called E2M1, with one sign bit, two exponent bits and one mantissa bit.",
    "That leaves room for only eight magnitudes, zero, a half, one, one and a half, two, three, four and six. The gaps between them grow as the values grow, and six is the largest."
  ],
  svg() {
    let s = "";
    s += T(300, 92, "E2M1, in both formats", { size: 19, col: "ink2", s: 0 });
    s += B(300, 110, 130, 66, "sign", { k: "tile", size: 21, s: 0, fx: "pop" });
    s += B(442, 110, 250, 66, "exponent × 2", { k: "blue", size: 21, s: 0, d: 0.15, fx: "pop" });
    s += B(704, 110, 160, 66, "mantissa × 1", { k: "green", size: 21, s: 0, d: 0.3, fx: "pop" });
    s += T(890, 152, "= 4 bits", { f: "disp", size: 30, w: 700, s: 0, d: 0.5 });
    s += L(px(0), 380, px(6), 380, { col: "line2", sw: 2, s: 1 });
    FP4.forEach((v, k) => {
      s += circ(px(v), 380, 12, { col: "blue", s: 1, d: 0.2 + k * 0.18, fx: "pop" });
      s += T(px(v), 428, FP4L[k], { f: "disp", size: 24, w: 700, a: "middle", s: 1, d: 0.2 + k * 0.18 });
    });
    s += T(px(6), 466, "largest", { size: 18, a: "middle", col: "ink3", s: 1, x: 2, d: 1.8 });
    return s;
  }
});

/* 2 · a block and its scale */
scene({
  cont: true, id: "scale", act: 0, title: "A shared scale puts the largest value on 6",
  steps: [
    "Real values have to be fitted onto these eight points. Here are a few values from one block, including its largest, 7.",
    "To use the whole grid, the block is divided by a scale chosen so that its largest value lands exactly on 6. Here that ideal scale is 7 over 6, about 1.17.",
    "Each value then rounds to the nearest grid point, so what's stored is one grid point per value, plus one scale for the block. Both formats work this way, and they differ only in how the scale is stored and how many values share it."
  ],
  svg() {
    let s = gridLine();
    s += L(px(0), 200, 1060, 200, { col: "line2", sw: 2, s: 0, x: 2, d: 0.3 });
    s += T(px(0) - 10, 206, "a block", { size: 18, a: "end", col: "ink3", s: 0, x: 2, d: 0.3 });
    V.forEach((v, k) => {
      s += circ(px(v), 200, 11, { col: "amber", s: 0, d: 0.5 + k * 0.08, fx: "pop", m: 1, mx: px(v / IDEAL) - px(v), my: 130, md: k * 0.06 });
    });
    s += T(px(AMAX), 160, "largest = " + AMAX, { size: 19, a: "middle", col: "ink2", s: 0, x: 1, d: 1.1 });
    s += T(600, 266, `÷ scale ${AMAX}/6 = ${r2(IDEAL)}, so the largest lands on 6`, { size: 21, a: "middle", col: "blue-ink", s: 1, x: 2, d: 0.9 });
    V.forEach((v, k) => { s += ring(px(q4(v / IDEAL)), 380, 19, { s: 2, d: 0.2 + k * 0.08, fx: "draw" }); });
    s += T(600, 505, "stored: a grid point per value, plus one scale per block", { size: 21, a: "middle", col: "ink2", s: 2, d: 0.9 });
    return s;
  }
});

/* 3 · MXFP4's scale is a power of two */
scene({
  cont: true, id: "e8m0", act: 1, title: "MXFP4's scale can only be a power of two",
  steps: [
    "Start with how the scale is stored. MXFP4 gives it eight bits in a format called E8M0, where all eight are exponent bits and there's no mantissa, and one scale is shared by 32 values. So the scale can only be a power of two, like a half, one or two.",
    "The ideal scale, 1.17, falls between 1 and 2, so MXFP4 has to pick one of them, and either choice costs precision."
  ],
  svg() {
    let s = gridLine() + dots(IDEAL);
    s += mxBits({ s: 0, fx: "rise" });
    s += G(scaleAxis(), { s: 0, d: 0.8 });
    s += idealDot({ s: 1, fx: "pop" }) + idealLabel({ s: 1, d: 0.2 });
    s += T(sx(1.5), 205, "?", { f: "disp", size: 30, w: 800, a: "middle", col: "orange", s: 1, d: 0.8 });
    return s;
  }
});

/* 4 · round the scale down: clip */
scene({
  cont: true, id: "clip", act: 1, title: "Rounding the scale down clips the largest value",
  steps: [
    "The conversion in the OCP MX specification rounds down. It takes the largest power of two at or below 7, which is 4, and divides it by 4, the largest power of two on the grid, which gives a scale of 1.",
    "With a scale of 1, the largest value lands at 7, past the end of the grid, so it's clipped and reads back as 6 instead of 7."
  ],
  svg() {
    let s = gridLine() + mxBits() + scaleAxis() + idealDot() + idealLabel();
    s += ring(sx(MXD), 232, 18, { s: 0, fx: "draw" });
    s += T(640, 104, "OCP MX rule: round down", { size: 19, col: "ink2", s: 0, d: 0.2 });
    s += T(640, 136, `2^⌊log₂ ${AMAX}⌋ ÷ 4 = ${P2} ÷ 4 = ${MXD}`, { f: "mono", size: 22, s: 0, d: 0.4, type: true });
    s += dots(IDEAL, { m: 0, md: 1.4 }, MXD);
    s += L(px(6), 380, px(AMAX / MXD), 380, { col: "red", sw: 4, dash: true, s: 1 });
    s += AR(px(AMAX / MXD) - 10, 346, px(6) + 16, 368, { col: "red", s: 1, d: 0.3 });
    s += T(px(AMAX / MXD), 300, "clipped to 6", { size: 19, a: "middle", col: "red", s: 1, d: 0.5 });
    s += T(600, 505, `${AMAX} reads back as ${back(MXD)}`, { f: "disp", size: 28, w: 700, a: "middle", col: "red", s: 1, d: 1 });
    return s;
  }
});

/* 5 · round the scale up: unused grid */
scene({
  cont: true, id: "roundup", act: 1, title: "Rounding the scale up leaves the top of the grid unused",
  steps: [
    "To avoid clipping, an implementation can round the scale up instead, to 2. Now the largest value lands at 3.5.",
    "Nothing is clipped, but the top grid point, 6, is never used, and every value now rounds on a grid twice as coarse as with a scale of 1."
  ],
  svg() {
    let s = gridLine() + mxBits() + scaleAxis() + idealDot() + idealLabel();
    s += ring(sx(MXU), 232, 18, { s: 0, fx: "draw" });
    s += T(640, 104, "round up instead", { size: 19, col: "ink2", s: 0, d: 0.2 });
    s += T(640, 136, `scale = ${MXU}`, { f: "mono", size: 22, s: 0, d: 0.4, type: true });
    s += dots(MXD, { m: 0, md: 1.2 }, MXU);
    // 6 is used only by values that land above 5, the midpoint between 4 and 6; this block's largest lands at 3.5
    s += B(px(5), 362, px(6) + 22 - px(5), 36, "", { k: "ghost", r: 10, s: 1 });
    s += T((px(5) + px(6) + 22) / 2, 300, "6: never used", { size: 19, a: "middle", col: "ink3", s: 1, d: 0.3 });
    s += T(600, 505, `every step ${MXU / MXD === 2 ? "twice" : MXU / MXD + " times"} as coarse as with scale ${MXD}`, { f: "disp", size: 28, w: 700, a: "middle", col: "ink2", s: 1, d: 1 });
    return s;
  }
});

/* 6 · NVFP4's scale is FP8 */
scene({
  cont: true, id: "e4m3", act: 1, title: "NVFP4's FP8 scale puts the largest value close to 6",
  steps: [
    "NVFP4 gives its scale a mantissa. It stores the scale as FP8 E4M3, with four exponent bits and three mantissa bits, and shares it among 16 values. The three mantissa bits give it eight steps between one power of two and the next.",
    "So the ideal 1.17 rounds to the nearest of those steps, 1.125, and the largest value lands at 6.22, just past 6. It's clipped a little and reads back as 6.75.",
    "The same holds for every block. A power-of-two scale, rounded down, lands a block's largest value anywhere from 4 to 8, and rounded up, anywhere from 3 to 6. An E4M3 scale always lands it between about 5.6 and 6.4."
  ],
  svg() {
    let s = gridLine() + mxBits() + scaleAxis({ x: 2 }) + idealLabel({ x: 2 });
    s += nvBits({ s: 0, fx: "rise" });
    E4.forEach((v, k) => { if (!E8.includes(v)) s += circ(sx(v), 232, 5, { col: "blue", s: 0, x: 2, d: 0.8 + k * 0.04, fx: "pop" }); });
    s += idealDot({ x: 2, m: 1, mx: sx(NVS) - sx(IDEAL) });
    s += T(sx(NVS), 296, String(NVS), { size: 19, w: 700, a: "middle", col: "orange-ink", s: 1, x: 2, d: 0.6 });
    s += dots(MXU, { x: 2, m: 1, md: 1.2 }, NVS);
    s += T(px(AMAX / NVS), 300, (AMAX / NVS).toFixed(2), { size: 19, a: "middle", col: "orange-ink", s: 1, x: 2, d: 2.2 });
    s += T(600, 505, `${AMAX} reads back as ${back(NVS)}`, { f: "disp", size: 28, w: 700, a: "middle", col: "green-ink", s: 1, x: 2, d: 2.6 });
    // where a block's largest value lands, for any block
    s += T(140, 186, "where a block's largest value lands", { size: 19, col: "ink2", s: 2, d: 0.5 });
    s += L(px(6), 194, px(6), 362, { col: "ink3", sw: 1.5, dash: true, s: 2, d: 0.6 });
    const row = (y, [a, b], label, k, d) =>
      B(px(a), y - 8, px(Math.min(b, 6)) - px(a), 16, "", { k, r: 4, s: 2, d, fx: "grow-x" }) +
      (b > 6 ? B(px(6), y - 8, px(b) - px(6), 16, "", { k: "red", r: 4, s: 2, d: d + 0.3, fx: "grow-x" }) : "") +
      T(px(a) - 14, y + 6, label, { size: 19, a: "end", s: 2, d });
    s += row(216, R_DOWN, `MXFP4, rounded down: ${R_DOWN[0]} to ${R_DOWN[1]}`, "blue", 0.8);
    s += T(px(7), 202, "clipped", { size: 16, a: "middle", col: "red", s: 2, d: 1.2 });
    s += row(266, R_UP, `MXFP4, rounded up: ${R_UP[0]} to ${R_UP[1]}`, "blue", 1.4);
    s += row(316, R_NV, `NVFP4: ${R_NV[0].toFixed(1)} to ${R_NV[1].toFixed(1)}`, "green", 2);
    return s;
  }
});

/* 7 · the block size */
scene({
  cont: true, id: "outlier", act: 2, title: "Smaller blocks keep an outlier's damage local",
  steps: [
    "The second difference is how many values share one scale. Here's a row of 32 small values with one outlier, 12. In MXFP4 all 32 share one scale, so the outlier sets it, at 2.",
    "With a scale of 2, the smallest value it can store besides zero is 1, so anything below 0.5 rounds to zero. Here that wipes out 16 of the 31 small values.",
    "NVFP4 splits the row into two blocks of 16. The outlier's block still gets a scale of 2, but the other block gets its own, 0.203, and none of its values round to zero. That leaves 8 zeros instead of 16."
  ],
  svg() {
    let s = mxBits() + nvBits();
    s += rowBars({ s: 0, d: 0.3, fx: "grow-y" });
    s += L(120, 215, 1074, 215, { col: "ink3", sw: 2, s: 0, x: 2, d: 1 });
    s += T(597, 188, `MXFP4: one scale for all 32, set by the outlier to ${SMX}`, { size: 21, a: "middle", s: 0, x: 2, d: 1.1 });
    ROW.forEach((v, i) => {
      if (ZMX[i] && ZNV[i]) s += zeroDot(i, { s: 1, d: 0.2 + i * 0.03, fx: "pop" });
      else if (ZMX[i]) s += zeroDot(i, { s: 1, x: 2, d: 0.2 + i * 0.03, fx: "pop" });
      else if (ZNV[i]) s += zeroDot(i, { s: 2, d: 1 + i * 0.03, fx: "pop" });
    });
    s += T(600, 512, `MXFP4: ${NMX} of ${SMALL} small values round to 0`, { f: "disp", size: 26, w: 700, a: "middle", col: "red", s: 1, x: 2, d: 1.2 });
    s += blockScales({ s: 2, d: 0.2 });
    s += T(600, 512, `NVFP4: ${NNV} of ${SMALL} small values round to 0`, { f: "disp", size: 26, w: 700, a: "middle", col: "green-ink", s: 2, d: 1.4 });
    return s;
  }
});

/* 8 · the cost */
scene({
  cont: true, id: "cost", act: 2, title: "NVFP4 pays a quarter bit and a tensor scale",
  steps: [
    "That precision costs storage. Each value takes its 4 bits plus a share of the 8-bit scale, so spreading 8 bits over 32 values gives MXFP4 4.25 bits per value, and spreading them over 16 gives NVFP4 4.5.",
    "E4M3 also covers a far narrower range than E8M0, from about 2 to the minus 9 up to 448, where E8M0 reaches from 2 to the minus 127 up to 2 to the 127. So NVFP4 adds one FP32 scale per tensor and stores each block's E4M3 scale relative to it.",
    "MXFP4's power-of-two scale is also cheaper to apply, because multiplying by it only adds to the exponent."
  ],
  svg() {
    let s = mxBits() + nvBits();
    const row = (y, label, share, bits, d) =>
      T(140, y + 33, label, { f: "disp", size: 24, w: 700, s: 0, d }) +
      B(300, y, 480, 50, "4-bit value", { k: "amber", size: 19, s: 0, d, fx: "grow-x" }) +
      B(780, y, share * 120, 50, "", { k: "blue", r: 4, s: 0, d: d + 0.4, fx: "pop" }) +
      T(780 + share * 60, y - 8, share === 0.25 ? "8 ÷ 32" : "8 ÷ 16", { size: 16, a: "middle", col: "blue-ink", s: 0, d: d + 0.5 }) +
      T(780 + share * 120 + 20, y + 33, `${bits} bits per value`, { size: 22, w: 700, s: 0, d: d + 0.7 });
    s += row(205, "MXFP4", 8 / 32, BMX, 0.3) + row(285, "NVFP4", 8 / 16, BNV, 0.9);
    const lx = e => 730 + e * 2.85;
    s += T(140, 403, "E8M0: 2⁻¹²⁷ to 2¹²⁷", { size: 19, s: 1 }) + B(lx(-127), 390, lx(127) - lx(-127), 18, "", { k: "blue", r: 4, s: 1, d: 0.2, fx: "grow-x" });
    s += T(140, 448, "E4M3: 2⁻⁹ to 448", { size: 19, s: 1, d: 0.6 }) + B(lx(-9), 435, lx(Math.log2(448)) - lx(-9), 18, "", { k: "green", r: 4, s: 1, d: 0.8, fx: "pop" });
    s += B(360, 482, 480, 54, "NVFP4 adds one FP32 scale per tensor", { k: "green", size: 20, s: 1, d: 1.6, fx: "rise" });
    s += T(140, 176, "applying it: add to the exponent", { size: 17, col: "green-ink", s: 2, d: 0.2 });
    return s;
  }
});

/* 9 · the answer */
scene({
  id: "takeaways", act: 3, title: "NVFP4's scale is finer and covers fewer values",
  steps: [
    "So why is NVFP4 more precise? Both formats store the same four bits, but NVFP4's block scale has three mantissa bits, so a block's largest value lands close to 6. MXFP4's power-of-two scale either clips that value or leaves the top of the grid unused.",
    "And NVFP4's blocks are half as long, so an outlier coarsens only the 16 values in its own block, where in MXFP4 it would coarsen 32.",
    "The price is a quarter of a bit per value, plus one FP32 scale per tensor. Since the four bits of each value are identical in both formats, all of the difference lies in the scale."
  ],
  svg() {
    let s = "";
    [
      ["An FP8 scale lands a block's largest value near 6.", "A power-of-two scale clips it or leaves the top of the grid unused.", "blue"],
      ["Blocks of 16 keep an outlier's damage local.", "One outlier coarsens 16 values, not 32.", "green"],
      [`The price is ${BNV} bits per value instead of ${BMX}.`, "And E4M3's narrow range needs one FP32 scale per tensor.", "orange"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

/* The narration states numbers too: check each against the value computed above. */
(function checkNarration() {
  const need = [
    ["scale", 0, String(AMAX)], ["scale", 1, r2(IDEAL)], ["e8m0", 0, "32"], ["e8m0", 1, r2(IDEAL)],
    ["clip", 0, String(P2)], ["clip", 0, String(MXD)], ["clip", 1, String(back(MXD))],
    ["roundup", 0, String(MXU)], ["roundup", 0, String(AMAX / MXU)],
    ["e4m3", 0, "16"], ["e4m3", 1, r2(IDEAL)], ["e4m3", 1, String(NVS)], ["e4m3", 1, (AMAX / NVS).toFixed(2)], ["e4m3", 1, String(back(NVS))],
    ["e4m3", 2, R_NV[0].toFixed(1)], ["e4m3", 2, R_NV[1].toFixed(1)],
    ["outlier", 0, String(ROW[OUT])], ["outlier", 0, String(SMX)], ["outlier", 1, String(0.5 * SMX)], ["outlier", 1, String(SMX / 4)],
    ["outlier", 1, String(NMX)], ["outlier", 1, String(SMALL)], ["outlier", 2, S2.toFixed(3)], ["outlier", 2, String(NNV)],
    ["cost", 0, String(BMX)], ["cost", 0, String(BNV)]
  ];
  const bad = need.filter(([id, k, t]) => !SCENES.find(x => x.id === id).steps[k].includes(t)).map(x => x.join(" "));
  if (NNV2 !== 0 || AMAX / MXU >= 5 || MXU / MXD !== 2 || S1 !== SMX || BNV - BMX !== 0.25) bad.push("a claim in the narration no longer holds");
  if (bad.length) { if (typeof window === "undefined") throw new Error("narration disagrees: " + bad.join("; ")); else console.error("narration disagrees:", bad); }
})();


/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["How NVFP4 stores a number", "Where the batch comes in", "The answer"];
const RAIL = ["Format", "Batch", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. */
const FP4 = [0, 0.5, 1, 1.5, 2, 3, 4, 6];
const FP4L = ["0", "0.5", "1", "1.5", "2", "3", "4", "6"];
// round to the nearest E2M1 value, ties to even (the code with mantissa bit 0), as the OCP spec requires
const q4 = v => { const a = Math.min(Math.abs(v), 6); let k = 0; for (let i = 1; i < 8; i++) { const d = Math.abs(FP4[i] - a), e = Math.abs(FP4[k] - a); if (d < e || (d === e && i % 2 === 0)) k = i; } return Math.sign(v) * FP4[k]; };
const e4m3 = v => { let e = Math.floor(Math.log2(v)), m = v / 2 ** e; m = Math.round((m - 1) * 8) / 8 + 1; if (m >= 2) { m = 1; e++; } return Math.min(m * 2 ** e, 448); };
const AV = [0.4, 1.1, 1.9, 2.4, 3.3, 4.2, 5];          // a row of request A's activations
const AMAX = 5, SCALE = AMAX / 6, VAL = 2.0875;
const G1 = AMAX / (6 * 448), R1 = SCALE / G1, S1 = e4m3(R1) * G1;
const G2 = 300 / (6 * 448), R2 = SCALE / G2, B2 = e4m3(R2), S2 = B2 * G2;
const A1 = VAL / S1, A2 = VAL / S2, D1 = q4(A1) * S1, D2 = q4(A2) * S2;

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const px6 = v => 150 + v / 6 * 900;                    // the FP4 grid
function gridLine(o = {}) {
  let s = L(150, 380, 1050, 380, { col: "line2", sw: 2, ...o });
  FP4.forEach((v, k) => { s += circ(px6(v), 380, 12, { col: "blue", ...o }) + T(px6(v), 428, FP4L[k], { f: "disp", size: 24, w: 700, a: "middle", ...o }); });
  return s;
}
const ring = (cx, cy, r, o = {}) => P(`M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, { col: "orange", sw: 3, ...o });
function landed(o = {}) {                               // A's row after dividing by the scale and snapping
  let s = "";
  AV.forEach(v => { s += circ(px6(v / SCALE), 330, 11, { col: "amber", ...o }) + ring(px6(q4(v / SCALE)), 380, 19, o); });
  return s;
}
const BARS = [34, 52, 28, 46, 40, 170, 30, 50, 36, 44, 26, 48, 38, 32, 54, 42, 40, 30, 50, 36, 46, 28, 52, 34, 44, 38, 30, 48, 36, 42, 26, 50];
const bars = (o = {}) => BARS.map((h, i) => B(120 + i * 30, 430 - h, 24, h, "", { k: i === 5 ? "orange" : "blue", r: 3, ...o })).join("");
function blockScales(o = {}) {
  return L(120, 215, 594, 215, { col: "orange", sw: 2.5, ...o }) + T(357, 188, "block 1: its own scale", { size: 21, a: "middle", col: "orange-ink", ...o }) +
    L(606, 215, 1080, 215, { col: "blue", sw: 2.5, ...o }) + T(843, 188, "block 2: its own scale", { size: 21, a: "middle", col: "blue-ink", ...o });
}
function fp8Bits(y, o = {}) {
  return B(250, y, 120, 66, "sign", { k: "tile", size: 21, ...o }) + B(382, y, 330, 66, "exponent × 4", { k: "blue", size: 21, ...o }) +
    B(724, y, 230, 66, "mantissa × 3", { k: "green", size: 21, ...o });
}
const px8 = v => 150 + (v - 4) / 4 * 900;               // the FP8 scale grid between 4 and 8
function fp8Axis(o = {}) {
  let s = L(150, 380, 1050, 380, { col: "line2", sw: 2, ...o });
  [4, 5, 6, 7, 8].forEach(t => { s += L(px8(t), 372, px8(t), 388, { col: "line2", sw: 2, ...o }) + T(px8(t), 418, String(t), { size: 18, a: "middle", col: "ink3", ...o }); });
  for (let k = 0; k < 8; k++) s += circ(px8(4 + k * 0.5), 380, 11, { col: "blue", ...o });
  return s;
}
const gBox = (x, y, label, g, k, o = {}) => B(x, y, 360, 90, label, { k, size: 22, sub: "g ≈ " + g, ...o });
const scaleBox = (x, y, label, v, k, o = {}) => B(x, y, 360, 90, label, { k, size: 22, sub: v, ...o });

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "Can the batch change how NVFP4 quantizes a request?",
  steps: [
    "When an NVFP4 model quantizes the activations of your request, can the other requests in the same batch change the result?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["Can the batch change", "how NVFP4 quantizes", "a request?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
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
    "To see how they could, start with a single value. Each activation of a request is stored as a four-bit floating-point number, with one sign bit, two exponent bits and one mantissa bit.",
    "That leaves room for only eight magnitudes, zero, a half, one, one and a half, two, three, four and six. They thin out fast as they grow, and there's nothing at all between four and six."
  ],
  svg() {
    let s = "";
    s += B(300, 110, 130, 66, "sign", { k: "tile", size: 21, s: 0, fx: "pop" });
    s += B(442, 110, 250, 66, "exponent × 2", { k: "blue", size: 21, s: 0, d: 0.15, fx: "pop" });
    s += B(704, 110, 160, 66, "mantissa × 1", { k: "green", size: 21, s: 0, d: 0.3, fx: "pop" });
    s += T(890, 152, "= 4 bits", { f: "disp", size: 30, w: 700, s: 0, d: 0.5 });
    s += L(150, 380, 1050, 380, { col: "line2", sw: 2, s: 1 });
    FP4.forEach((v, k) => {
      s += circ(px6(v), 380, 12, { col: "blue", s: 1, d: 0.2 + k * 0.18, fx: "pop" });
      s += T(px6(v), 428, FP4L[k], { f: "disp", size: 24, w: 700, a: "middle", s: 1, d: 0.2 + k * 0.18 });
    });
    s += P(`M${px6(4) + 18} 340 L${px6(4) + 18} 326 L${px6(6) - 18} 326 L${px6(6) - 18} 340`, { col: "red", sw: 2.5, s: 1, x: 2, d: 1.8, fx: "draw" });
    s += T(px6(5), 300, "nothing in between", { size: 20, a: "middle", col: "red", s: 1, d: 2 });
    return s;
  }
});

/* 2 · fit a row onto the grid */
scene({
  cont: true, id: "scale", act: 0, title: "A scale puts the largest value on six",
  steps: [
    "Every value has to be fitted onto this grid of eight points. Here's a row of request A's activations, and the largest of them is five.",
    "To use the whole grid, the row is divided by a scale, chosen so that the largest value lands exactly on six. Here that scale is five sixths.",
    "Each value then snaps to the nearest grid point. What gets stored is that grid point plus the scale, and reading a value back multiplies by the scale again."
  ],
  svg() {
    let s = gridLine();
    s += L(150, 200, 1050, 200, { col: "line2", sw: 2, s: 0, x: 2, d: 0.3 });
    s += T(130, 200, "request A", { size: 18, a: "end", col: "ink3", s: 0, x: 2, d: 0.3 });
    AV.forEach((v, k) => {
      s += circ(px6(v), 200, 11, { col: "amber", s: 0, d: 0.5 + k * 0.08, fx: "pop", m: 1, mx: px6(v / SCALE) - px6(v), my: 130, md: k * 0.06 });
    });
    s += T(px6(5), 160, "largest = 5", { size: 19, a: "middle", col: "ink2", s: 0, x: 1, d: 1.1 });
    s += T(600, 250, "÷ scale 5/6, so the largest lands on 6", { size: 21, a: "middle", col: "blue-ink", s: 1, d: 0.9 });
    AV.forEach((v, k) => { s += ring(px6(q4(v / SCALE)), 380, 19, { s: 2, d: 0.2 + k * 0.08, fx: "draw" }); });
    s += T(600, 500, "stored: the grid point, plus the scale", { size: 21, a: "middle", col: "ink2", s: 2, d: 0.9 });
    return s;
  }
});

/* 3 · one scale per block of 16 */
scene({
  cont: true, id: "block", act: 0, title: "Every sixteen values share one scale",
  steps: [
    "So far a few values shared one scale. A real row has thousands, though, and if they all shared one, a single large value would push every small value in the row down to zero.",
    "So NVFP4 gives every block of sixteen neighbouring values its own scale, and a large value only coarsens its own block."
  ],
  svg() {
    let s = G(gridLine() + landed(), { m: 0, md: 0.5, mx: -410, my: -300, ms: 0.3 });
    s += T(190, 128, "a few values, one scale", { size: 15, a: "middle", col: "ink3", s: 0, d: 1.3 });
    s += bars({ s: 0, d: 1.2, fx: "grow-y" });
    s += L(120, 215, 1080, 215, { col: "ink3", sw: 2, s: 0, x: 1, d: 1.6 });
    s += T(600, 188, "one scale for the whole row", { size: 21, a: "middle", s: 0, x: 1, d: 1.7 });
    s += T(820, 330, "small values round to 0", { size: 20, a: "middle", col: "red", s: 0, x: 1, d: 2.2 });
    s += blockScales({ s: 1, d: 0.2 });
    s += T(843, 330, "small values keep their precision", { size: 20, a: "middle", col: "green-ink", s: 1, d: 0.9 });
    return s;
  }
});

/* 4 · the scale is FP8 */
scene({
  cont: true, id: "e4m3", act: 0, title: "The block scale itself is rounded to FP8",
  steps: [
    "Each of these block scales has to be stored too, and it gets eight bits, as an FP8 number in the E4M3 format, with four exponent bits and three mantissa bits.",
    "Three mantissa bits give eight choices between one power of two and the next. So between four and eight, a scale can only be four, four and a half, five and so on up to seven and a half, which means the block scale gets rounded too."
  ],
  svg() {
    let s = bars({ x: 1 }) + blockScales({ x: 1 });
    s += AR(357, 230, 520, 462, { col: "orange", s: 0, x: 1, d: 0.4 }) + AR(843, 230, 700, 462, { col: "blue", s: 0, x: 1, d: 0.5 });
    s += G(fp8Bits(470, {}), { s: 0, d: 0.9, fx: "rise", m: 1, my: -360 });
    s += T(1000, 503, "8 bits", { f: "disp", size: 26, w: 700, s: 0, x: 1, d: 1.2 });
    s += fp8Axis({ s: 1, d: 0.6 });
    s += T(600, 490, "4, 4.5, 5 … 7.5: eight choices", { f: "disp", size: 26, w: 700, a: "middle", s: 1, d: 1.4 });
    return s;
  }
});

/* 5 · the per-tensor scale */
scene({
  cont: true, id: "global", act: 0, title: "One FP32 scale per tensor covers the range",
  steps: [
    "Eight bits also limit the range. The largest FP8 value is four hundred and forty-eight, and some tensors need block scales far smaller or far larger than FP8 can hold.",
    "So NVFP4 adds a second level, one FP32 scale, g, for the whole tensor. Each block stores its scale divided by g, so a value reads back as the grid value, times the FP8 block scale, times g. A common choice is to set g to the tensor's largest value over six times four hundred and forty-eight.",
    "For weights, the tensor never changes, so g is a constant. For activations, unless g was calibrated ahead of time, it's computed for whatever tensor is being quantized right now, and that's where the batch comes in."
  ],
  svg() {
    let s = fp8Bits(110) + fp8Axis({ x: 1 });
    s += T(1080, 345, "… up to 448", { size: 20, a: "end", col: "ink2", s: 0, x: 1, d: 0.5 });
    s += T(600, 500, "some tensors need scales beyond FP8's range", { size: 21, a: "middle", col: "red", s: 0, x: 1, d: 1 });
    s += AR(602, 180, 602, 238, { s: 1, d: 0.2 });
    s += B(100, 240, 280, 100, "grid value", { k: "amber", size: 24, sub: "E2M1, 4 bits", s: 1, d: 0.5, fx: "pop" });
    s += T(410, 297, "×", { f: "disp", size: 40, a: "middle", s: 1, d: 0.6 });
    s += B(440, 240, 320, 100, "block scale ÷ g", { k: "blue", size: 24, sub: "FP8, one per 16 values", s: 1, d: 0.3, fx: "pop" });
    s += T(790, 297, "×", { f: "disp", size: 40, a: "middle", s: 1, d: 0.8 });
    s += B(820, 240, 280, 100, "g", { k: "green", size: 28, sub: "FP32, one per tensor", s: 1, d: 0.9, fx: "pop" });
    s += T(600, 395, "g = tensor max ÷ (6 × 448)", { f: "mono", size: 26, a: "middle", s: 1, d: 1.4, type: true });
    s += B(160, 440, 400, 80, "weights: g is a constant", { k: "green", size: 22, s: 2, fx: "rise" });
    s += B(640, 440, 400, 80, "activations: g computed live", { k: "amber", size: 22, s: 2, d: 0.4, fx: "rise" });
    return s;
  }
});

/* 6 · the batch is the tensor */
scene({
  cont: true, id: "batch", act: 1, title: "For activations, the tensor is the whole batch",
  steps: [
    "That activation tensor holds every token in the batch, yours and everyone else's. Request A is small, and its largest value is five.",
    "Now put A in a batch with request B, which has one value of three hundred, and both requests sit in one tensor.",
    "If g is computed from this tensor, A no longer decides its own g. Alone, g is about 0.0019, but next to B it's about 0.11, sixty times larger."
  ],
  svg() {
    let s = B(640, 440, 400, 80, "activations: g computed live", { k: "amber", size: 22, m: 0, md: 0.5, mx: -240, my: -410 });
    s += B(200, 130, 860, 220, "", { k: "ghost", dash: true, r: 14, s: 1, d: 0.6 });
    s += B(230, 150, 800, 70, "request A · largest value 5", { k: "card", size: 22, s: 0, d: 1.1, fx: "pop" });
    s += B(230, 255, 800, 70, "request B · one value of 300", { k: "orange", size: 22, s: 1, fx: "rise" });
    s += T(630, 382, "one activation tensor → one g", { f: "disp", size: 24, w: 700, a: "middle", s: 1, d: 0.9 });
    s += gBox(200, 420, "alone", G1.toFixed(4), "card", { s: 2, fx: "pop" });
    s += gBox(700, 420, "next to B", G2.toFixed(3), "amber", { s: 2, d: 0.4, fx: "pop" });
    s += T(630, 466, "0", { f: "disp", size: 30, w: 800, a: "middle", col: "orange", s: 2, d: 0.8, count: 60, fmt: "{}×" });
    return s;
  }
});

/* 7 · the block scale rounds differently */
scene({
  cont: true, id: "snap", act: 1, title: "A's block scale rounds to a different FP8 value",
  steps: [
    "Follow these two values of g into one of A's blocks, whose ideal scale is five sixths. Alone, that scale divided by g is exactly four hundred and forty-eight, which FP8 stores exactly.",
    "Next to B, the same scale divided by the larger g is about seven point four seven. That isn't an FP8 value, so it rounds to seven and a half.",
    "So A's real scale moves from 0.8333 to 0.8371, even though A's own data didn't change at all. Only its neighbour did."
  ],
  svg() {
    let s = gBox(200, 420, "alone", G1.toFixed(4), "card", { m: 0, md: 0.4, my: -390 });
    s += gBox(700, 420, "next to B", G2.toFixed(3), "amber", { m: 0, md: 0.4, my: -390 });
    s += T(380, 190, "scale ÷ g = 448: stored exactly", { size: 20, a: "middle", s: 0, d: 1.1 });
    s += T(880, 190, `scale ÷ g = ${R2.toFixed(3)}: not FP8`, { size: 20, a: "middle", col: "orange-ink", s: 1 });
    const px = v => 150 + (v - 7) * 900;
    s += L(150, 330, 1050, 330, { col: "line2", sw: 2, s: 1 });
    [7, 7.5, 8].forEach(v => { s += circ(px(v), 330, 11, { col: "blue", s: 1, d: 0.2 }) + T(px(v), 368, String(v), { size: 18, a: "middle", col: "ink3", s: 1, d: 0.2 }); });
    s += circ(px(R2), 330, 13, { col: "orange", s: 1, d: 0.5, fx: "pop", m: 1, mx: px(7.5) - px(R2), md: 1.6 });
    s += T(px(R2), 292, R2.toFixed(3), { size: 19, a: "middle", col: "orange-ink", s: 1, x: 2, d: 0.5 });
    s += T(px(7.5), 292, "rounds to 7.5", { size: 19, a: "middle", col: "orange-ink", s: 2 });
    s += scaleBox(200, 440, "real scale, alone", S1.toFixed(4), "card", { s: 2, d: 0.3, fx: "rise" });
    s += scaleBox(700, 440, "real scale, next to B", S2.toFixed(4), "amber", { s: 2, d: 0.5, fx: "rise" });
    return s;
  }
});

/* 8 · a value crosses the midpoint */
scene({
  cont: true, id: "flip", act: 1, title: "One value crosses the midpoint",
  steps: [
    "Now quantize one of A's values, 2.0875, with each of these two scales. Alone, dividing gives 2.505, just above the midpoint between two and three, so it stores the code for three.",
    "Next to B, dividing gives 2.494, just below the midpoint, so it stores the code for two.",
    "One value from the same request now gets two different four-bit codes. Read back, it's 2.5 alone and 1.67 in the batch, and every other value in that block reads back a little differently too."
  ],
  svg() {
    let s = scaleBox(200, 440, "real scale, alone", S1.toFixed(4), "card", { m: 0, md: 0.4, my: -410 });
    s += scaleBox(700, 440, "real scale, next to B", S2.toFixed(4), "amber", { m: 0, md: 0.4, my: -410 });
    const px = v => 150 + (v - 2.45) / 0.1 * 900;
    s += L(150, 290, 1050, 290, { col: "line2", sw: 2, s: 0, d: 0.9 });
    [2.45, 2.5, 2.55].forEach(t => { s += T(px(t), 328, t.toFixed(2), { size: 18, a: "middle", col: "ink3", s: 0, d: 0.9 }); });
    s += L(px(2.5), 170, px(2.5), 305, { col: "red", sw: 2, dash: true, s: 0, d: 1 });
    s += T(px(2.5), 152, "midpoint between 2 and 3", { size: 19, a: "middle", col: "red", s: 0, d: 1.1 });
    s += T(160, 395, "← rounds to 2", { f: "disp", size: 22, w: 700, s: 0, d: 1.2 });
    s += T(1040, 395, "rounds to 3 →", { f: "disp", size: 22, w: 700, a: "end", s: 0, d: 1.2 });
    s += circ(px(A1), 290, 13, { col: "ink3", s: 0, d: 1.4, fx: "pop" });
    s += T(px(A1) + 18, 252, "alone " + A1.toFixed(3), { size: 18, col: "ink2", s: 0, d: 1.5 });
    s += circ(px(A1), 290, 13, { col: "orange", s: 1, fx: "pop", m: 1, mx: px(A2) - px(A1), md: 0.6 });
    s += T(px(A2) - 18, 252, "next to B " + A2.toFixed(3), { size: 18, a: "end", col: "orange-ink", s: 1, d: 1.6 });
    s += B(200, 440, 360, 90, "alone: code 0101", { k: "card", size: 22, sub: "reads back " + D1.toFixed(3), s: 2, fx: "rise" });
    s += B(700, 440, 360, 90, "next to B: code 0100", { k: "red", size: 22, sub: "reads back " + D2.toFixed(3), s: 2, d: 0.4, fx: "rise" });
    return s;
  }
});

/* 9 · the answer */
scene({
  id: "takeaways", act: 2, title: "Yes, when the activation scale comes from the batch",
  steps: [
    "So can the batch change how NVFP4 quantizes a request? Yes, whenever the activation scale is computed from the whole batch, because then a request's quantized bits depend on its neighbours.",
    "To prevent that, keep activation scales independent of the batch, either with a constant calibrated ahead of time or with a scale computed for each token.",
    "Weights aren't affected, because their scale is a constant. And MXFP4 has no per-tensor scale at all, so its block scales only ever look at the block's own values."
  ],
  svg() {
    let s = "";
    [
      ["Yes, if the activation scale comes from the batch.", "A request's bits then depend on its neighbours.", "orange"],
      ["Keep activation scales batch-independent.", "A calibrated constant, or one scale per token.", "green"],
      ["Weights and MXFP4 don't have this problem.", "Weights keep a constant scale, and MXFP4 has no tensor scale.", "blue"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});


/* the narration says these numbers: check them against the values computed above (check_scenes.py runs this) */
(function checkNarration() {
  const say = (id, k) => SCENES.find(sc => sc.id === id).steps[k];
  const want = [
    ["batch", 2, [G1.toFixed(4), G2.toFixed(2)]],
    ["snap", 2, [S1.toFixed(4), S2.toFixed(4)]],
    ["flip", 0, [String(VAL), A1.toFixed(3)]],
    ["flip", 1, [A2.toFixed(3)]],
    ["flip", 2, [D1.toFixed(1), D2.toFixed(2)]],
  ];
  for (const [id, k, nums] of want)
    for (const n of nums)
      if (!say(id, k).includes(n)) throw new Error('narration-mismatch ' + id + '-' + k + ' ' + n);
  if (Math.round(G2 / G1) !== 60 || B2 !== 7.5 || Math.abs(R1 - 448) > 1e-6) throw new Error('example-changed');
})();

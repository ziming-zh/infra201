/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The kernel and its assumptions", "Checking each assumption", "Numerics before speed", "The answer"];
const RAIL = ["Kernel", "Hardware", "Numerics", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. */
/* the running kernel: C = A·B in half precision, plus the sum of each row of C */
const THREADS = 256, WARP = 32, SG = 16;
const STAGES = 3, TM = 128, TN = 128, TK = 64, HALF = 2;
const STAGE_KB = (TM * TK + TK * TN) * HALF / 1024;          // one stage of A and B tiles: 32 KB
const SMEM_KB = STAGES * STAGE_KB;                            // 96 KB
const SGS = THREADS / SG;                                     // sub-groups, so hardware threads, per work-group: 16
/* Intel GPU numbers, from the Xe architecture table of Intel's oneAPI GPU Optimization Guide (2025.2) */
const CAP_A = 64, CAP_MAX = 128;                              // max SLM per work-group, KB: Arc A-series; Max series and Xe2
const SLM_CORE = 128;                                         // SLM per Xe-core on the Max series, KB
const XVE = 8, TPE = 8, TPE_BIG = 4, GRF = 128, GRF_BIG = 256, GRF_B = 64;   // Max series Xe-core and GRF modes
const SLOTS = XVE * TPE;                                      // 64 hardware threads per Xe-core
const WG_T = Math.floor(SLOTS / SGS), WG_S = Math.floor(SLM_CORE / SMEM_KB), WG = Math.min(WG_T, WG_S);
const SMEM2 = 2 * STAGE_KB, WG2 = Math.min(WG_T, Math.floor(SLM_CORE / SMEM2));   // retuned to two stages
/* the same 32 floats, summed in two orders, in float32 */
const f32 = Math.fround;
const XS = Array.from({ length: 32 }, (_, i) => f32(Math.sin(i * 1.7 + 1) * 3 + 0.01));
function butterfly(x) { let v = x.slice(); for (let o = x.length >> 1; o > 0; o >>= 1) v = v.map((a, i) => f32(a + v[i ^ o])); return v[0]; }
const S32 = butterfly(XS), S16 = f32(butterfly(XS.slice(0, 16)) + butterfly(XS.slice(16)));
const SREF = XS.reduce((a, b) => a + b, 0);                   // the same sum in double precision
const REL = Math.abs(S32 - S16) / Math.abs(SREF), TOL = 1e-6;
const E32 = Math.abs(S32 - SREF) / Math.abs(SREF), E16 = Math.abs(S16 - SREF) / Math.abs(SREF);
const sci = v => v.toExponential(1).replace("e-", "e−");

/* The kernel's lines, and what each one assumes. The assumptions are carried through the talk as a checklist. */
const CODE = [
  `__launch_bounds__(${THREADS})`,
  `__shared__ half As[${STAGES}][${TM}][${TK}], Bs[${STAGES}][${TK}][${TN}];`,
  "cp.async.cg.shared.global [As + s], [A + k], 16;",
  "mma.sync.aligned.m16n8k16.row.col.f32.f16.f16.f32",
  "v += __shfl_xor_sync(0xffffffff, v, o);",
  "atomicAdd(&rowsum[r], v);"
];
const TAGS = [`${THREADS} threads per block`, `${SMEM_KB} KB of shared memory`, "copies overlap compute",
  "Tensor Core tile 16×8×16", `a warp is ${WARP} lanes`, "fast float atomics"];
const tagY = (i, y0) => y0 + i * 52;
const tags = (x, y0, o = {}) => TAGS.map((t, i) => B(x, tagY(i, y0), 360, 40, t, { k: "amber", size: 18, ...o })).join("");
const DX = 30, DY = 90;                                       // the checklist, docked at the left
function dock(active, done, last) {
  let s = T(DX, 68, "what the kernel assumes", { size: 17, col: "ink3" }) + tags(DX, DY);
  done.forEach(i => { s += CK(DX + 340, tagY(i, DY) + 20, 16, "green"); });
  if (active != null) {
    s += B(DX - 6, tagY(active, DY) - 6, 372, 52, "", { k: "ring-red", r: 14, s: 0, fx: "pop" });
    s += CK(DX + 340, tagY(active, DY) + 20, 16, "green", { s: last, d: 0.3, fx: "draw" });
  }
  return s;
}
const lx = (i, split) => 450 + i * 22 + (split && i >= 16 ? 24 : 0);   // lanes of one warp
const kx = kb => 470 + kb * 600 / 128;                         // KB of shared memory, as bar length

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "What do you check first when a CUDA kernel moves to an Intel GPU?",
  steps: [
    "You have a fast CUDA kernel, and now it has to run on an Intel GPU. What do you check first?"
  ],
  svg() {
    let s = "";
    s += T(80, 200, ["What do you check first", "when a CUDA kernel moves", "to an Intel GPU?"], { f: "disp", size: 60, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · kernels and numerics", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 480, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 497v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the kernel */
scene({
  id: "kernel", act: 0, title: "A fast CUDA kernel is written around one GPU's limits",
  steps: [
    "Take a matrix multiply that also adds up each row of its output. It copies tiles of A and B into shared memory, multiplies them on the Tensor Cores, and sums each row with warp shuffles and one atomic add.",
    "Every one of these lines is fast because of something true about NVIDIA GPUs, like how many threads make up a warp, how much shared memory a block may use, or what shape the tensor instruction takes. The code never checks any of it, because on an NVIDIA GPU it never had to."
  ],
  svg() {
    let s = B(50, 76, 1100, 424, "", { k: "code", r: 16, s: 0, fx: "rise" });
    s += T(80, 122, "// C = A·B, plus the sum of each row of C", { f: "mono", size: 19, col: "code-dim", s: 0, d: 0.3 });
    CODE.forEach((c, i) => { s += T(80, 182 + i * 52, c, { f: "mono", size: 20, col: "code-fg", s: 0, d: 0.5 + i * 0.15, fx: "rise" }); });
    TAGS.forEach((t, i) => { s += B(770, tagY(i, 154), 360, 40, t, { k: "amber", size: 18, s: 1, d: 0.2 + i * 0.35, fx: "pop" }); });
    return s;
  }
});

/* 2 · the programming model maps */
scene({
  cont: true, id: "map", act: 0, title: "The code translates, but the hardware facts don't",
  steps: [
    "To run on an Intel GPU, you rewrite the kernel in SYCL, the programming model of Intel's oneAPI compilers, and most of it carries over word for word. Threads become work-items, a warp becomes a sub-group, and shared memory becomes local memory, which Intel calls SLM.",
    "You don't even have to do it by hand. SYCLomatic rewrites CUDA source into SYCL, Triton kernels run through Intel's Triton backend, and library calls have their counterparts, oneMKL for cuBLAS and oneDNN for cuDNN. But the rewritten kernel still makes every assumption on the left, so the first thing to check is whether each one still holds."
  ],
  svg() {
    let s = G(tags(770, 154), { m: 0, md: 0.3, mx: DX - 770, my: DY - 154 });
    s += T(DX, 68, "what the kernel assumes", { size: 17, col: "ink3", s: 0, d: 1.2 });
    s += T(470, 92, "CUDA", { f: "disp", size: 22, w: 700, s: 0, d: 1.2 }) + T(800, 92, "SYCL", { f: "disp", size: 22, w: 700, col: "blue-ink", s: 0, d: 1.2 });
    const rows = [["thread", "work-item"], ["warp", "sub-group"], ["block", "work-group"], ["shared memory", "local memory (SLM)"],
      ["__syncthreads()", "group_barrier(g)"], ["__shfl_xor_sync", "permute_group_by_xor"]];
    rows.forEach(([a, b], j) => {
      const y = 134 + j * 44, d = 1.4 + j * 0.25;
      s += T(470, y, a, { f: "mono", size: 19, s: 0, d }) + AR(700, y - 6, 780, y - 6, { col: "ink3", sw: 1.5, hs: 9, s: 0, d }) +
        T(800, y, b, { f: "mono", size: 19, col: "blue-ink", s: 0, d: d + 0.1 });
    });
    [["cuBLAS", "oneMKL"], ["cuDNN", "oneDNN"]].forEach(([a, b], j) => {
      const y = 410 + j * 42, d = 1.2 + j * 0.3;
      s += T(470, y, a, { f: "mono", size: 19, s: 1, d }) + AR(700, y - 6, 780, y - 6, { col: "ink3", sw: 1.5, hs: 9, s: 1, d }) +
        T(800, y, b, { f: "mono", size: 19, col: "blue-ink", s: 1, d: d + 0.1 });
    });
    s += T(470, 512, "or let a tool do it: SYCLomatic · Triton's Intel backend", { size: 18, col: "ink2", s: 1, d: 2 });
    s += B(DX - 6, DY - 6, 372, 5 * 52 + 52, "", { k: "ring-red", r: 14, s: 1, d: 2.4, fx: "pop" });
    return s;
  }
});

/* 3 · warp size → sub-group size */
scene({
  cont: true, id: "subgroup", act: 1, title: "A sub-group may have 8, 16 or 32 lanes",
  steps: [
    "Start with the warp size. The row sum adds across a warp of 32 lanes with a butterfly of shuffles, so lane 0 reads lane 16, then 8, 4, 2 and 1, and ends up holding the sum of all 32.",
    "A sub-group's size isn't fixed, though. Some Intel GPUs support 8, 16 and 32 lanes, others only 16 and 32, and the compiler picks one unless the kernel asks for a size. If it picks 16, these 32 work-items form two sub-groups. Then the very first shuffle reaches outside lane 0's sub-group, and SYCL gives back an unspecified value.",
    "To keep the sum right, ask the device which sizes it supports, require one with the reqd_sub_group_size attribute, and write the reduction for that size, or let reduce_over_group do it. Each sub-group then sums its own lanes, and the atomic add for the row combines the two."
  ],
  svg() {
    let s = dock(4, [], 2);
    for (let i = 0; i < 32; i++) s += B(lx(i), 240, 18, 20, "", { k: i < 16 ? "blue" : "green", r: 3, s: 0, d: 0.1 + i * 0.02, m: i >= 16 ? 1 : undefined, mx: 24 });
    s += T(lx(0) + 9, 286, "lane 0", { size: 15, a: "middle", col: "ink3", s: 0, d: 0.6 });
    s += T(lx(31) + 9, 286, "31", { size: 15, a: "middle", col: "ink3", s: 0, d: 0.6, m: 1, mx: 24 });
    [16, 8, 4, 2, 1].forEach((k, j) => {
      const h = 30 + 15 * Math.log2(k), x0 = lx(0) + 9, x1 = lx(k) + 9, c = 236 - h * 1.33;
      s += ARC([x1, 236, x1, c, x0, c, x0, 236], { col: "blue", sw: 2, hs: 9, s: 0, x: k === 16 ? 1 : undefined, d: 0.9 + j * 0.45 });
      if (k >= 4) s += T((x0 + x1) / 2, 236 - h - 6, String(k), { size: 15, w: 700, a: "middle", col: "blue-ink", s: 0, x: k === 16 ? 1 : undefined, d: 1 + j * 0.45 });
    });
    { const h = 30 + 15 * 4, x0 = lx(0) + 9, x1 = lx(16, true) + 9, c = 236 - h * 1.33;
      s += ARC([x1, 236, x1, c, x0, c, x0, 236], { col: "red", sw: 2.5, hs: 9, dash: true, s: 1, d: 1.2 });
      s += T((x0 + x1) / 2, 236 - h - 6, "16 → ?", { size: 16, w: 700, a: "middle", col: "red", s: 1, d: 1.4 }); }
    s += T(lx(16) - 2, 318, `one warp: ${WARP} lanes`, { size: 18, a: "middle", col: "ink2", s: 0, x: 1, d: 0.6 });
    s += T(lx(8), 318, "sub-group 0", { size: 18, a: "middle", col: "ink2", s: 1, d: 0.6 }) + T(lx(24, true), 318, "sub-group 1", { size: 18, a: "middle", col: "ink2", s: 1, d: 0.6 });
    s += T(450, 360, `lane 0 ends with the sum of all ${WARP} lanes`, { size: 20, w: 700, col: "green-ink", s: 0, x: 1, d: 3 });
    s += T(450, 360, `lane 0 ends with ${SG} lanes plus an unspecified value`, { size: 20, w: 700, col: "red", s: 1, d: 1.8 });
    s += T(450, 396, "sub-group sizes: 8, 16, 32 on some Intel GPUs; 16, 32 on others", { size: 18, col: "ink2", s: 1, d: 0.3 });
    s += B(440, 424, 720, 118, "", { k: "code", r: 12, s: 2, fx: "rise" });
    ["dev.get_info<info::device::sub_group_sizes>()", `[[sycl::reqd_sub_group_size(${SG})]]`, "v = reduce_over_group(sg, v, sycl::plus<>());"]
      .forEach((c, j) => { s += T(462, 458 + j * 32, c, { f: "mono", size: 18, col: "code-fg", s: 2, d: 0.3 + j * 0.3 }); });
    return s;
  }
});

/* 4 · shared memory → SLM */
scene({
  cont: true, id: "slm", act: 1, title: "Some Intel GPUs give a work-group less SLM",
  steps: [
    "Next comes shared memory. This kernel holds three stages of A and B tiles at once, 32 KB each, so a block needs 96 KB, which recent NVIDIA GPUs allow once the kernel opts in.",
    "On an Intel GPU that memory is SLM, and how much a work-group may take depends on the GPU. Intel's optimization guide lists 64 KB for the Arc A-series, and 128 KB for the Max series and the Arc B-series. So query local_mem_size first, because on a 64 KB GPU this kernel won't launch at all."
  ],
  svg() {
    let s = dock(1, [4], 1);
    s += T(470, 104, "this kernel's shared memory per block", { size: 19, col: "ink2", s: 0, d: 0.2 });
    for (let k = 0; k < STAGES; k++) s += B(kx(k * STAGE_KB), 120, kx(STAGE_KB) - kx(0) - 4, 46, `stage ${k + 1} · ${STAGE_KB} KB`, { k: "amber", size: 16, s: 0, d: 0.4 + k * 0.3, fx: "grow-x" });
    s += T(kx(SMEM_KB) + 12, 150, `${SMEM_KB} KB`, { f: "disp", size: 24, w: 700, s: 0, d: 1.4 });
    s += L(kx(SMEM_KB) - 2, 112, kx(SMEM_KB) - 2, 440, { col: "ink3", sw: 1.5, dash: true, s: 1, d: 0.2 });
    s += T(470, 238, `Arc A-series: up to ${CAP_A} KB per work-group`, { size: 19, s: 1, d: 0.4 });
    s += B(kx(0), 252, kx(CAP_A) - kx(0), 40, "", { k: "blue", r: 6, s: 1, d: 0.5, fx: "grow-x" });
    s += badge(kx(SMEM_KB) + 40, 272, 17, "bad", { s: 1, d: 1.3, fx: "pop" }) + T(kx(SMEM_KB) + 66, 279, "launch fails", { size: 19, w: 700, col: "red", s: 1, d: 1.4 });
    s += T(470, 348, `Max series, Arc B-series: up to ${CAP_MAX} KB per work-group`, { size: 19, s: 1, d: 0.8 });
    s += B(kx(0), 362, kx(CAP_MAX) - kx(0), 40, "", { k: "blue", r: 6, s: 1, d: 0.9, fx: "grow-x" });
    s += badge(kx(CAP_MAX) + 34, 382, 17, "ok", { s: 1, d: 1.6, fx: "pop" });
    s += T(470, 486, "dev.get_info<info::device::local_mem_size>()", { f: "mono", size: 19, col: "blue-ink", s: 1, d: 2 });
    return s;
  }
});

/* 5 · async copy */
// Isolate local storage. Real launches have other resource limits too.
const trial=[[STAGES,STAGE_KB],[STAGES-1,STAGE_KB],[STAGES,STAGE_KB/2]].map(([s,k])=>[s,k,s*k]);


scene({
  cont: true, id: "autotune", act: 1, title: "Drop the candidates that can't fit before timing",
  steps: [
    "That 64 kilobyte limit also narrows the tuning search. With no extra scratch space, three stages of full tiles need 96 kilobytes, so that candidate is out before you time anything.",
    "Two stages take exactly 64 kilobytes. Or you can keep three stages and halve the tiles along the reduction dimension, which needs 48 kilobytes. Both pass this memory test.",
    "Fitting in memory is only the first filter. Both candidates still have to meet the other launch limits and match the reference output. Only then is it worth timing them on this device and this shape, because the smaller tiles need more trips through the loop."
  ],
  svg() {
    let s=dock(1,[4],1)+T(471,87,"Candidate memory per work-group",{size:24,w:670});
     const xx=v=>650+v*4;
     s+=T(xx(CAP_A),137,CAP_A+' KB',{a:'middle',size:21,w:670})+L(xx(CAP_A),147,xx(CAP_A),421,{dash:true,sw:2.5,col:'ink'});
     trial.forEach(([stages,width,bytes],i)=>{
       const y=172+i*91;
       let row=T(472,y+33,stages+' × '+width+' KB',{f:'mono',size:21,w:630});
       for(let j=0;j<stages;j++)row+=B(xx(j*width),y,4*width-4,47,'',{k:i?'blue':'orange',r:7});
       row+=T(xx(bytes)+13,y+32,bytes+' KB',{size:19,w:660})+badge(1134,y+23,15,bytes>CAP_A?'bad':'ok');
       s+=G(row,{s:i?1:0,d:i*.26,fx:'rise'});
     });
     return s+T(470,492,"Check output  →  time valid candidates",{s:2,size:23,col:'blue-ink',w:650,fx:'rise'});
  }
});

scene({
  cont: true, id: "async", act: 1, title: "cp.async has no drop-in replacement on Intel GPUs",
  steps: [
    "The kernel fills those stages with cp.async, which copies the next tile into shared memory in the background while the Tensor Cores work on the current one.",
    "SYCL has nothing that drops in for it. A migration tool turns cp.async into an ordinary copy that waits for its data, which throws away the very overlap that made the stages worth having.",
    "Intel GPUs with 2D block loads, such as the Max series, get their overlap another way. Fast matrix kernels there prefetch the next tile into cache and load blocks straight into registers, often skipping SLM altogether. So this part of the kernel has to be redesigned rather than translated."
  ],
  svg() {
    let s = dock(2, [4, 1], 2);
    const row = (y, label, mid, arrow, col, o, ghost) =>
      T(450, y - 14, label, { f: "disp", size: 19, w: 700, ...o }) +
      B(450, y, 160, 56, "global memory", { k: ghost ? "ghost" : "tile", size: 17, ...o }) +
      B(700, y, 170, 56, mid, { k: ghost ? "ghost" : "amber", size: 17, ...o }) +
      B(960, y, 190, 56, "Tensor Cores", { k: ghost ? "ghost" : "tile", size: 17, ...o }) +
      AR(612, y + 28, 696, y + 28, { col, sw: 2.5, ...o }) + AR(872, y + 28, 956, y + 28, { col: "ink3", sw: 2, ...o }) +
      T(654, y + 82, arrow, { size: 17, a: "middle", col: col + "-ink", ...o });
    s += row(110, "CUDA", "shared memory", "cp.async: in the background", "green", { s: 0, d: 0.3 });
    s += row(260, "migrated to SYCL", "SLM", "plain copy: waits", "red", { s: 1, d: 0.3 }, true);
    s += T(450, 400, "Max series: the fast path", { f: "disp", size: 19, w: 700, s: 2, d: 0.2 });
    s += B(450, 414, 160, 56, "global memory", { k: "tile", size: 17, s: 2, d: 0.3 });
    s += B(680, 414, 110, 56, "cache", { k: "blue", size: 17, s: 2, d: 0.6, fx: "pop" });
    s += B(860, 414, 130, 56, "registers", { k: "blue", size: 17, s: 2, d: 1.2, fx: "pop" });
    s += B(1060, 414, 90, 56, "XMX", { k: "tile", size: 17, s: 2, d: 1.6 });
    s += AR(612, 442, 676, 442, { col: "blue", sw: 2.5, s: 2, d: 0.6 }) + T(644, 496, "prefetch", { size: 16, a: "middle", col: "blue-ink", s: 2, d: 0.7 });
    s += AR(792, 442, 856, 442, { col: "blue", sw: 2.5, s: 2, d: 1.2 }) + T(824, 496, "2D block load", { size: 16, a: "middle", col: "blue-ink", s: 2, d: 1.3 });
    s += AR(992, 442, 1056, 442, { col: "ink3", sw: 2, s: 2, d: 1.6 });
    s += T(1150, 400, "SLM skipped", { size: 17, a: "end", col: "ink3", s: 2, d: 2 });
    return s;
  }
});

/* 6 · Tensor Cores → XMX */
scene({
  cont: true, id: "xmx", act: 1, title: "XMX tiles differ in shape and data type",
  steps: [
    "All those stages feed one Tensor Core instruction, mma.sync m16n8k16. Each warp uses it to multiply a 16 by 16 tile of A by a 16 by 8 tile of B, and the kernel's whole tiling is built up from that shape.",
    "Intel's matrix engines, called XMX, are programmed through joint_matrix, and their tiles have other shapes. On the Max series and Xe2, the basic half-precision tile is up to 8 rows by 16 columns and 16 deep, while on the Arc A-series it's only 8 columns wide. Query matrix_combinations before you pick a shape, because there's no fallback for one the GPU doesn't support.",
    "The data types differ too. All of these GPUs list half precision, bfloat16 and int8, but only the Max series and Xe2 list tf32."
  ],
  svg() {
    let s = dock(3, [4, 1, 2], 2);
    const u = 5.5;
    const mm = (x, y, M, N, K, label, sub, o) =>
      B(x, y, K * u, M * u, "A", { k: "amber", size: 15, r: 3, ...o }) + T(x + K * u + 14, y + M * u / 2 + 7, "×", { f: "disp", size: 22, a: "middle", ...o }) +
      B(x + K * u + 28, y, N * u, K * u, "B", { k: "blue", size: 15, r: 3, ...o }) + T(x + K * u + N * u + 42, y + M * u / 2 + 7, "=", { f: "disp", size: 22, a: "middle", ...o }) +
      B(x + K * u + N * u + 56, y, N * u, M * u, "C", { k: "green", size: 15, r: 3, ...o }) +
      T(820, y + 24, label, { f: "disp", size: 19, w: 700, ...o }) + T(820, y + 52, sub, { size: 17, col: "ink2", ...o });
    s += mm(450, 80, 16, 8, 16, "Tensor Core: m16n8k16", `per warp of ${WARP}`, { s: 0, d: 0.3, fx: "pop" });
    s += mm(450, 290, 8, 16, 16, "XMX, Max series and Xe2", "basic tile: M ≤ 8, N = 16, K = 16", { s: 1, d: 0.4, fx: "pop" });
    s += mm(450, 420, 8, 8, 16, "XMX, Arc A-series", "basic tile: M ≤ 8, N = 8, K = 16", { s: 1, d: 1.2, fx: "pop" });
    s += T(820, 370, "f16 · bf16 · int8 · tf32", { f: "mono", size: 17, col: "blue-ink", s: 2, d: 0.3 });
    s += T(820, 500, "f16 · bf16 · int8", { f: "mono", size: 17, col: "blue-ink", s: 2, d: 0.6 });
    s += T(1160, 546, "info::device::matrix_combinations", { f: "mono", size: 17, a: "end", col: "ink3", s: 1, d: 2 });
    return s;
  }
});

/* 7 · occupancy */
scene({
  cont: true, id: "occupancy", act: 1, title: "SLM fits only one work-group per Xe-core",
  steps: [
    "Last comes the launch shape. On the Max series, an Xe-core has 8 vector engines with 8 hardware threads each, and every sub-group runs as one of those threads. So this work-group of 256 work-items, in sub-groups of 16, takes 16 threads. By threads alone, 4 work-groups would fit on an Xe-core. But each one needs 96 KB of the core's 128 KB of SLM, so only 1 fits.",
    "Registers work differently too. Each hardware thread gets a fixed register file, and the Max series offers two modes, 128 registers per thread with 8 threads per engine, or 256 registers with only 4. So a kernel that runs out of registers at 128 can switch to the large mode, but it gives up half its threads."
  ],
  svg() {
    let s = dock(0, [4, 1, 2, 3], 1);
    s += T(450, 92, `one Xe-core, Max series: ${XVE} vector engines × ${TPE} threads`, { size: 18, col: "ink2", s: 0, d: 0.2 });
    for (let r = 0; r < XVE; r++) for (let c = 0; c < TPE; c++) {
      s += B(450 + c * 40, 110 + r * 34, 32, 24, "", { k: c < SGS / XVE ? "orange" : "tile", r: 4, s: 0, d: 0.3 + r * 0.05 });
      if (c >= TPE_BIG) s += B(450 + c * 40, 110 + r * 34, 32, 24, "", { k: "ghost", r: 4, s: 1, d: 0.6 + r * 0.05 });
    }
    s += T(450, 404, `orange: this work-group, ${THREADS} ÷ ${SG} = ${SGS} threads`, { size: 17, col: "orange-ink", s: 0, d: 0.8 });
    s += T(800, 150, `by threads: ${SLOTS} ÷ ${SGS} = ${WG_T} work-groups`, { size: 19, s: 0, d: 1.4 });
    s += T(800, 186, `by SLM: ${SLM_CORE} KB ÷ ${SMEM_KB} KB = ${WG_S}`, { size: 19, s: 0, d: 2 });
    s += T(800, 232, `${WG} work-group: ${SGS * WG} of ${SLOTS} threads busy`, { f: "disp", size: 21, w: 700, col: "red", s: 0, d: 2.6 });
    s += B(450, 436, 340, 88, `default: ${GRF} registers`, { k: "card", size: 19, sub: `${TPE} threads per engine`, s: 1, d: 0.2, fx: "rise" });
    s += B(820, 436, 340, 88, `large GRF: ${GRF_BIG} registers`, { k: "blue", size: 19, sub: `${TPE_BIG} threads per engine`, s: 1, d: 0.5, fx: "rise" });
    s += T(800, 320, `each register: ${GRF_B} bytes`, { size: 17, col: "ink3", s: 1, d: 0.9 });
    return s;
  }
});

/* 8 · numerics */
scene({
  cont: true, id: "numerics", act: 2, title: "Check the numbers before the speed",
  steps: [
    "Once the kernel runs, it's tempting to time it. Check its numbers first, because a floating-point sum depends on the order of its additions. Here the same 32 floats are summed once by a 32-lane tree and once by two 16-lane trees, and the results differ in the last bits.",
    "The atomic adds land in a different order on every run, on any GPU. And the atomics themselves differ between GPUs. Some Intel GPUs emulate float atomics, and some have no native double precision at all, so check the device's aspects before you rely on either.",
    "The compilers' defaults differ as well. Intel's icpx uses a fast floating-point model unless told otherwise, which lets it reorder operations and use less accurate math functions, while nvcc keeps IEEE division, square root and denormals unless you pass use_fast_math. Even at full accuracy, sine can differ in its last bits, since CUDA documents 2 ulp of error for sinf and OpenCL allows 4."
  ],
  svg() {
    let s = dock(5, [4, 1, 2, 3, 0], 2);
    s += T(450, 84, `the same ${XS.length} floats, two summation orders`, { size: 18, col: "ink2", s: 0, d: 0.2 });
    XS.forEach((v, i) => { const h = Math.abs(v) * 9; s += B(450 + i * 22, v > 0 ? 130 - h : 130, 14, Math.max(h, 1), "", { k: v > 0 ? "blue" : "orange", r: 2, s: 0, d: 0.3 + i * 0.02 }); });
    s += T(450, 196, `one ${WARP}-lane tree`, { size: 19, s: 0, d: 1 }) + T(800, 196, S32.toPrecision(8), { f: "mono", size: 21, w: 700, s: 0, d: 1.1 });
    s += T(450, 228, `two ${SG}-lane trees`, { size: 19, s: 0, d: 1.5 }) + T(800, 228, S16.toPrecision(8), { f: "mono", size: 21, w: 700, col: "orange-ink", s: 0, d: 1.6 });
    s += B(440, 262, 720, 96, "atomic adds: a different order on every run", { k: "card", size: 19, a: "start", pad: 20,
      sub: "some Intel GPUs emulate float atomics, and not all have native FP64", s: 1, fx: "rise" });
    s += B(440, 376, 720, 130, "icpx: fast floating-point model by default", { k: "card", size: 19, a: "start", pad: 20,
      sub: ["nvcc: IEEE division, sqrt, denormals unless --use_fast_math", "sinf error: ≤ 2 ulp in CUDA, ≤ 4 in OpenCL"], s: 2, fx: "rise" });
    return s;
  }
});

/* 9 · a reference, then tune */
scene({
  cont: true, id: "reference", act: 2, title: "Match a reference first, then tune",
  steps: [
    "So before you tune anything, you need something to compare against. Compute the same output in double precision, and measure how far both the CUDA kernel and the port land from it.",
    "Decide in advance what counts as a match. Two results agree bit for bit only when both add in the same order with the same flags, which two different GPUs rarely do, so state a tolerance instead. The two sums here differ by about 3 parts in 10 million. They aren't bitwise equal, but they're well inside a tolerance of 1 in a million.",
    "Only then tune for the new limits, and check against the reference after every change. Dropping from three stages to two, for example, needs 64 KB of SLM, which every GPU in Intel's table allows, and then 2 work-groups fit on a Max series Xe-core."
  ],
  svg() {
    let s = dock(null, [4, 1, 2, 3, 0, 5]);
    s += B(660, 80, 300, 62, "double-precision reference", { k: "solid-ink", size: 18, sub: SREF.toPrecision(9), s: 0, fx: "pop" });
    s += B(450, 196, 300, 62, "CUDA order", { k: "card", size: 18, sub: S32.toPrecision(8), s: 0, d: 0.5, fx: "rise" });
    s += B(860, 196, 300, 62, "SYCL port order", { k: "card", size: 18, sub: S16.toPrecision(8), s: 0, d: 0.7, fx: "rise" });
    s += AR(600, 194, 700, 146, { col: "ink3", sw: 1.5, dash: true, s: 0, d: 1 }) + AR(1010, 194, 920, 146, { col: "ink3", sw: 1.5, dash: true, s: 0, d: 1.1 });
    s += T(560, 172, "error " + sci(E32), { size: 16, a: "end", col: "ink2", s: 0, d: 1.3 }) + T(1050, 172, "error " + sci(E16), { size: 16, col: "ink2", s: 0, d: 1.4 });
    s += B(450, 290, 340, 80, "bitwise equal?", { k: "red", size: 19, sub: "same order and flags only", s: 1, d: 0.2, fx: "rise" });
    s += badge(770, 290, 15, "bad", { s: 1, d: 0.8, fx: "pop" });
    s += B(820, 290, 340, 80, `within ${TOL.toExponential(0).replace("e-", "e−")}?`, { k: "green", size: 19, sub: "difference " + sci(REL), s: 1, d: 1.6, fx: "rise" });
    s += badge(1140, 290, 15, "ok", { s: 1, d: 2.2, fx: "pop" });
    s += T(450, 418, "then tune: sub-group size · tiles · stages · register mode", { size: 19, w: 700, s: 2, d: 0.2 });
    s += G(cycle(470, 470, 18, "blue"), { s: 2, d: 0.6, c: "spin" }) + T(500, 476, "re-check against the reference after each change", { size: 18, col: "blue-ink", s: 2, d: 0.6 });
    s += T(450, 528, `${STAGES} → ${SMEM2 / STAGE_KB} stages: ${SMEM_KB} → ${SMEM2} KB, ${WG} → ${WG2} work-groups per Xe-core`, { f: "mono", size: 17, col: "green-ink", s: 2, d: 1.4 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "takeaways", act: 3, title: "List the assumptions, match a reference, then retune",
  steps: [
    "So what do you check first? Not the speed. Start by writing down every hardware fact the kernel takes for granted, like the warp size or the shared memory per block, because each one held only on the GPU the kernel was written for.",
    "Then make it correct. Check each of those facts against what the Intel GPU reports, and compare the output with a reference, using a tolerance you chose in advance.",
    "Only then retune for the new limits, or call oneMKL or oneDNN, where that tuning is already done. Speed comes last, because a timing means nothing until the kernel computes the right thing on this GPU."
  ],
  svg() {
    let s = "";
    [
      ["First, list every hardware assumption.", "Warp size, shared memory, async copy, tensor tiles, occupancy, atomics.", "orange"],
      ["Then match a reference.", "Bitwise only if order and flags match. Otherwise, a tolerance set in advance.", "green"],
      ["Then retune for the new limits.", "Sub-group size, tiles, stages, register mode, or call oneMKL and oneDNN.", "blue"]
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
    ["autotune", 0, String(CAP_A)], ["autotune", 0, String(trial[0][2])], ["autotune", 1, String(trial[1][2])], ["autotune", 1, String(trial[2][2])],
    ["subgroup", 0, String(WARP)], ["subgroup", 1, String(SG)],
    ["slm", 0, String(STAGE_KB)], ["slm", 0, String(SMEM_KB)], ["slm", 1, String(CAP_A)], ["slm", 1, String(CAP_MAX)],
    ["occupancy", 0, String(XVE)], ["occupancy", 0, String(THREADS)], ["occupancy", 0, String(SGS)], ["occupancy", 0, String(WG_T)],
    ["occupancy", 0, String(SMEM_KB)], ["occupancy", 0, String(SLM_CORE)], ["occupancy", 0, String(WG_S)],
    ["occupancy", 1, String(GRF)], ["occupancy", 1, String(GRF_BIG)], ["occupancy", 1, String(TPE_BIG)],
    ["numerics", 0, String(XS.length)],
    ["reference", 1, String(Math.round(REL * 1e7))], ["reference", 2, String(SMEM2)], ["reference", 2, String(WG2)]
  ];
  const bad = need.filter(([id, k, t]) => !SCENES.find(x => x.id === id).steps[k].includes(t)).map(x => x.join(" "));
  if (S32 === S16 || REL >= TOL || WG !== 1 || SMEM_KB <= CAP_A || SMEM2 > CAP_A || TPE_BIG * 2 !== TPE) bad.push("a claim in the narration no longer holds");
  if (bad.length) { if (typeof window === "undefined") throw new Error("narration disagrees: " + bad.join("; ")); else console.error("narration disagrees:", bad); }
})();


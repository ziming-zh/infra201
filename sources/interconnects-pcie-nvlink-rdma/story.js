/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["Three links in one cluster", "What an all-reduce costs", "Finding it on a real system", "The answer"];
const RAIL = ["Links", "Cost", "Measure", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. Link rates are peaks, in each direction. */
const PCIE_GT = 32, PCIE_LANES = 16, PCIE = PCIE_GT * PCIE_LANES / 8;   // PCIe Gen5 x16: 64 GB/s before encoding and protocol overhead
const NVL_LINKS = 18, NVL_LINK = 25, NVL = NVL_LINKS * NVL_LINK;      // H100 generation: 18 links of 25 GB/s each way = 450 GB/s
const NIC_GBIT = 400, NIC = NIC_GBIT / 8;                              // a 400 Gb/s card: 50 GB/s
const NICS = 2, NODE_NET = NICS * NIC;                                 // two cards per node: 100 GB/s each way
const NG = 8, PARAMS = 1e9, BPP = 2;                                   // 8 GPUs; 1 billion BF16 parameters
const S = PARAMS * BPP / 1e9;                                          // 2 GB of gradients on each GPU
const CHUNK = S / NG * 1000;                                           // 250 MB
const RING = 2 * (NG - 1) / NG, SENT = RING * S;                       // 1.75, so each GPU sends 3.5 GB
const msFor = (gb, gbs) => gb / gbs * 1000;
const T_NVL = msFor(SENT, NVL), T_PCIE = msFor(SENT, PCIE), T_NIC = msFor(SENT, NIC), T_NET = msFor(SENT, NODE_NET);
const HOPS_NV = 2 * (NG / 2 - 1), HOPS_NET = 2;                        // the ring on two nodes: 6 NVLink hops, 2 crossings
const T_MEAS = 43, BUS = S / (T_MEAS / 1000) * RING, BUS_PCT = BUS / NODE_NET * 100;   // an example measurement
const ALPHA = 5, SMALL = 1;                                            // µs per ring step (illustrative); a 1 MB all-reduce
const LAT = 2 * (NG - 1) * ALPHA, BWT = RING * SMALL / NODE_NET * 1000;   // 70 µs of latency; 17.5 µs of bytes
const SMALL_PCT = BWT / (LAT + BWT) * 100;                             // 20% of peak
const f1 = v => String(Math.round(v * 10) / 10), f0 = v => String(Math.round(v));

/* The cluster is drawn by one function, at one place, in every scene that shows it.
   Node B is node A mirrored, so both nodes' network cards face the switch between them. */
const NW = 500, NTOP = 60, NH = 315, OX = [30, 670];
const FX = (n, rx) => n ? OX[1] + NW - rx : OX[0] + rx;
const BXn = (n, rx, w) => n ? OX[1] + NW - rx - w : OX[0] + rx;
const GPU_RX = [81, 167, 257, 343], GW = 76, DY = 228, DH = 55;
const gpuId = (n, k) => n ? 7 - k : k;
const GX = [0, 1, 2, 3, 4, 5, 6, 7].map(i => i < 4 ? FX(0, GPU_RX[i] + 38) : FX(1, GPU_RX[7 - i] + 38));
const FRAME = '<rect x="0" y="0" width="1200" height="675" fill="none" stroke="none"/>';
const dl = (o, dd) => (o.s != null ? { ...o, d: (o.d || 0) + dd } : o);
const drawn = o => (o.s != null ? { ...o, fx: "draw" } : o);
const thick = n => ({ st: "stroke-width:" + n + "px" });

function cluster(p, mid = "") {
  let base = "", ln = "", bx = "";
  [0, 1].forEach(n => {
    if (p.nodes) {
      base += B(OX[n], NTOP, NW, NH, "", { k: "panel", r: 16, ...p.nodes });
      base += T(OX[n] + 4, 46, n ? "node B" : "node A", { f: "mono", size: 15, col: "ink3", ...p.nodes });
    }
    if (p.pcie) {
      const o = p.pcie, lo = { col: "blue", ...thick(2.5) };
      bx += B(BXn(n, 150, 140), 70, 140, 48, "CPU", { k: "card", size: 18, ...o });
      bx += B(BXn(n, 305, 110), 70, 110, 48, "memory", { k: "tile", size: 16, ...dl(o, 0.1) });
      ln += L(FX(n, 290), 94, FX(n, 305), 94, { col: "line2", ...thick(4), ...dl(o, 0.1) });
      [15, 257].forEach(rx => { bx += B(BXn(n, rx, 228), 160, 228, 32, "PCIe switch", { k: "blue", size: 15, r: 8, ...dl(o, 0.4) }); });
      ln += P(`M${FX(n, 190)} 118V140H${FX(n, 129)}V160`, { ...lo, ...drawn(dl(o, 0.3)) });
      ln += P(`M${FX(n, 250)} 118V140H${FX(n, 371)}V160`, { ...lo, ...drawn(dl(o, 0.3)) });
      [43, 119, 205, 295, 381, 457].forEach(c => { ln += L(FX(n, c), 192, FX(n, c), DY, { ...lo, ...drawn(dl(o, 0.6)) }); });
      [15, 429].forEach(rx => { bx += B(BXn(n, rx, 56), DY, 56, DH, "NIC", { k: "amber", size: 15, ...dl(o, 0.8) }); });
    }
    if (p.nvl) {
      const o = p.nvl;
      bx += B(BXn(n, 81, 338), 318, 338, 26, "NVSwitch", { k: "green", size: 14, r: 8, ...o });
      GPU_RX.forEach(rx => { ln += L(FX(n, rx + 38), DY + DH, FX(n, rx + 38), 318, { col: "green", ...thick(5), ...drawn(dl(o, 0.3)) }); });
    }
    if (p.net) {
      const o = p.net, sx = n ? 645 : 555;
      ln += P(`M${FX(n, 457)} ${DY + DH}V405H${sx}`, { col: "amber", ...thick(3), ...drawn(o) });
      ln += P(`M${FX(n, 43)} ${DY + DH}V425H${sx}`, { col: "amber", ...thick(3), ...drawn(dl(o, 0.15)) });
    }
    if (p.gpus) {
      const o = p.gpus;
      GPU_RX.forEach((rx, k) => { bx += B(BXn(n, rx, GW), DY, GW, DH, "GPU " + gpuId(n, k), { k: "core", size: 16, ...dl(o, (o.stag || 0) * gpuId(n, k)) }); });
    }
  });
  if (p.net) bx += B(555, 391, 90, 48, ["network", "switch"], { k: "amber", size: 13, r: 8, ...dl(p.net, 0.5) });
  return base + ln + mid + bx;
}
const ALL = { nodes: {}, pcie: {}, nvl: {}, net: {}, gpus: {} };

/* Data on the move: a coloured track with dashes running along it. Drawn under the boxes, so it passes through them. */
const pts = a => "M" + a.map(q => q.join(" ")).join("L");
function track(a, col, o = {}) {
  const d = pts(a);
  return G(P(d, { col, ...thick(6) }) + `<g class="on">${P(d, { col: "paper", ...thick(2.2), c: "flow2" })}</g>`, o);
}
const mirror = a => a.map(([x, y]) => [1200 - x, y]);
const hop = (i, j) => [[GX[i] + 8, DY + DH], [GX[i] + 8, 331], [GX[j] - 8, 331], [GX[j] - 8, DY + DH]];   // through the NVSwitch
const R_SW = [[149, 228], [149, 176], [229, 176], [229, 228]];                                       // GPU 0 → 1 through their PCIe switch
const R_CPU = [[243, 228], [243, 176], [159, 176], [159, 140], [220, 140], [220, 104], [280, 104], [280, 140], [401, 140], [401, 176], [319, 176], [319, 228]];
const R_RDMA = [[390, 94], [280, 94], [280, 140], [401, 140], [401, 176], [487, 176], [487, 405], [713, 405], [713, 176], [799, 176], [799, 140], [920, 140], [920, 94], [810, 94]];
const C_A = [[403, 228], [403, 188], [391, 188], [391, 128], [268, 128], [268, 104], [390, 104]];    // GPU 3 → host memory
const C_B = mirror(C_A).reverse();                                                                   // host memory → GPU 4
const R_AB = [[419, 228], [419, 176], [487, 176], [487, 405], [713, 405], [713, 176], [781, 176], [781, 228]];   // GPU 3 → GPU 4
const R_BA = [[1059, 228], [1059, 176], [1127, 176], [1127, 425], [73, 425], [73, 176], [141, 176], [141, 228]];  // GPU 7 → GPU 0
const R2_BA = [[797, 228], [797, 184], [721, 184], [721, 397], [479, 397], [479, 184], [403, 184], [403, 228]];   // a second ring, the other way
const R2_AB = [[157, 228], [157, 184], [81, 184], [81, 433], [1119, 433], [1119, 184], [1043, 184], [1043, 228]];

/* The peak of each link, kept in a band under the cluster. */
const CARDS = [
  [50, "blue", "PCIe Gen5 x16", "≈ " + PCIE + " GB/s"],
  [425, "green", "NVLink, H100 generation", NVL + " GB/s"],
  [800, "amber", NIC_GBIT + " Gb/s network card", NIC + " GB/s"]
];
const card = (i, o = {}) => B(CARDS[i][0], 460, 350, 80, CARDS[i][2], { k: CARDS[i][1], size: 19, sub: CARDS[i][3] + " per direction", ss: 17, ...o });

/* Moving the cluster aside: FRAME pins the group's box to the stage, so a move scales about the stage centre. */
function fit(r, x, y, s) { return { ms: s, mx: x - ((r.x - 600) * s + 600), my: y - ((r.y - 337.5) * s + 337.5) }; }
const SMALL_AT = fit({ x: 30, y: 36 }, 20, 16, 0.42);
const place = (inner, t) => `<g transform="translate(${t.mx} ${t.my}) translate(600 337.5) scale(${t.ms}) translate(-600 -337.5)">${inner}</g>`;
const unplace = t => ({ ms: 1 / t.ms, mx: -t.mx, my: -t.my });

function formula(o = {}) {
  return T(560, 58, "each GPU sends 2 × " + (NG - 1) + " chunks of " + f0(CHUNK) + " MB", { size: 19, col: "ink2", ...o }) +
    T(560, 110, "2(n−1)/n × S = " + f1(SENT) + " GB", { f: "mono", size: 30, w: 600, ...dl(o, 0.4) }) +
    T(560, 158, "time = " + f1(SENT) + " GB ÷ bandwidth of the slowest link", { size: 21, w: 650, col: "orange-ink", ...dl(o, 0.9) });
}
function topo(o = {}) {
  let s = B(530, 16, 650, 190, "", { k: "term", r: 12, ...o });
  const C = [650, 735, 820, 905, 990, 1075], H = ["GPU0", "GPU1", "GPU2", "GPU3", "NIC0", "NIC1"];
  const ROWS = [["GPU0", ["X", "NV18", "NV18", "NV18", "PIX", "NODE"]], ["GPU3", ["NV18", "NV18", "NV18", "X", "NODE", "PIX"]]];
  const colOf = v => v === "X" ? "code-dim" : v.startsWith("NV") ? "code-str" : v === "PIX" ? "code-fn" : "code-warn";
  s += T(552, 48, "$ nvidia-smi topo -m", { f: "mono", size: 16, col: "code-fg", ...dl(o, 0.2) });
  H.forEach((h, i) => { s += T(C[i], 80, h, { f: "mono", size: 15, a: "middle", col: "code-dim", ...dl(o, 0.4) }); });
  ROWS.forEach(([r, v], j) => {
    s += T(552, 108 + j * 26, r, { f: "mono", size: 15, col: "code-dim", ...dl(o, 0.5 + 0.1 * j) });
    v.forEach((c, i) => { s += T(C[i], 108 + j * 26, c, { f: "mono", size: 15, a: "middle", col: colOf(c), ...dl(o, 0.5 + 0.1 * j) }); });
  });
  s += T(552, 170, "NV#: NVLink · PIX, PXB: through PCIe switches", { f: "mono", size: 13, col: "code-dim", ...dl(o, 0.8) });
  s += T(552, 192, "PHB, NODE: through a CPU · SYS: across CPU sockets", { f: "mono", size: 13, col: "code-dim", ...dl(o, 0.9) });
  return s;
}
function gauge(o = {}) {
  const W = 700, X0 = 250, Y = 384, w = W * BUS / NODE_NET;
  return B(X0, Y, W, 36, "", { k: "tile", r: 18, ...o }) +
    B(X0, Y, w, 36, "", { k: "green", r: 18, ...dl(o, 0.2), ...(o.s != null ? { fx: "grow-x" } : {}) }) +
    T(X0 + W + 18, Y + 28, f0(BUS_PCT) + "%", { f: "disp", size: 30, w: 800, col: "green-ink", ...dl(o, 0.9) }) +
    T(X0, Y + 66, "peak: " + NICS + " cards × " + NIC + " GB/s = " + NODE_NET + " GB/s per node", { size: 17, col: "ink2", ...dl(o, 0.5) });
}

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "What do PCIe, NVLink and RDMA each connect, and which is the bottleneck?",
  steps: [
    "A GPU cluster moves data over PCIe, NVLink and an RDMA network. What does each of them connect, and which one is the bottleneck?"
  ],
  svg() {
    let s = "";
    s += T(80, 176, ["What do PCIe, NVLink", "and RDMA each connect,", "and which is the bottleneck?"], { f: "disp", size: 56, w: 750, lh: 1.14, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 410, "Infra 201 · parallelism and communication", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 470, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 487v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the running example */
scene({
  id: "cluster", act: 0, title: "Eight GPUs in two nodes must sum their gradients",
  steps: [
    "A real job spans many nodes, but two are enough to show every link. Nodes A and B hold four GPUs each, and the eight GPUs train one model together, each on its own share of the batch.",
    "After every backward pass, each GPU holds its own gradients. Say the model has one billion parameters in BF16, which comes to 2 GB of gradients on every GPU.",
    "Before the optimizer can take its step, every GPU needs the sum of all eight sets of gradients. The all-reduce builds that sum, and to do it, data has to move between the GPUs inside each node and between the two nodes."
  ],
  svg() {
    let s = cluster({ nodes: { s: 0, fx: "pop" }, gpus: { s: 0, d: 0.4, stag: 0.07, fx: "pop" } });
    GX.forEach((x, i) => {
      s += B(x - 32, 292, 64, 24, f0(S) + " GB", { k: "amber", size: 14, r: 12, s: 1, x: 2, d: 0.3 + 0.06 * i, fx: "pop" });
      s += B(x - 32, 292, 64, 24, "sum", { k: "green", size: 14, r: 12, s: 2, d: 0.9 + 0.06 * i, fx: "pop" });
    });
    s += T(600, 488, f0(PARAMS / 1e9) + " billion BF16 parameters → " + f0(S) + " GB per GPU", { f: "disp", size: 24, w: 700, a: "middle", s: 1, x: 2, d: 0.9 });
    s += AR(545, 244, 655, 244, { col: "orange", ...thick(3), s: 2, d: 0.2 }) + AR(655, 270, 545, 270, { col: "orange", ...thick(3), s: 2, d: 0.4 });
    s += T(600, 488, "all-reduce: every GPU ends with the sum of all " + NG, { f: "disp", size: 24, w: 700, a: "middle", s: 2, d: 1.4 });
    return s;
  }
});

/* 2 · PCIe */
scene({
  cont: true, id: "pcie", act: 0, title: "PCIe connects the CPU to the GPUs and network cards",
  steps: [
    "Start inside one node, where PCIe ties the parts together. The CPU sits at the top next to its memory, and it reaches the four GPUs and the two network cards through PCIe switches.",
    "A PCIe Gen5 link sixteen lanes wide carries about 64 GB/s in each direction. It's the general-purpose bus, so it's how the CPU loads data onto the GPUs and launches their work.",
    "If there's no other link, data between two GPUs takes PCIe as well. It goes through the switch the two share, or, when they sit under different switches, all the way up through the CPU."
  ],
  svg() {
    let s = cluster({ nodes: {}, gpus: {}, pcie: { s: 0, d: 0.2, fx: "pop" } },
      track(R_SW, "orange", { s: 2 }) + track(R_CPU, "orange", { s: 2, d: 0.6 }));
    s += card(0, { s: 1, fx: "rise" });
    s += T(440, 494, "GPU 0 → 1: through their switch", { size: 18, col: "orange-ink", s: 2, d: 0.2 });
    s += T(440, 526, "GPU 1 → 2: through the CPU", { size: 18, col: "orange-ink", s: 2, d: 0.8 });
    return s;
  }
});

/* 3 · NVLink */
scene({
  cont: true, id: "nvlink", act: 0, title: "NVLink joins GPUs directly, at about 7× PCIe",
  steps: [
    "GPUs exchange far more data than PCIe comfortably carries, so they get links of their own. NVLink connects each GPU to an NVSwitch, which joins every GPU in the node to every other, so GPU 1 now reaches GPU 2 without going near the CPU.",
    "On the H100 generation, each GPU has eighteen NVLink links of 25 GB/s each way. Together that's 450 GB/s in each direction, about 7 times a PCIe Gen5 link.",
    "But here NVLink stops at the edge of the node. Some systems stretch one NVLink domain across a whole rack, and even there, data that leaves the domain needs the network."
  ],
  svg() {
    let s = cluster({ nodes: {}, gpus: {}, pcie: {}, nvl: { s: 0, d: 0.2, fx: "pop" } }, track(hop(1, 2), "orange", { s: 0, d: 1.3 }));
    s += card(0) + card(1, { s: 1, fx: "rise" });
    s += T(440, 494, "GPU 1 → 2: through the NVSwitch", { size: 18, col: "orange-ink", s: 0, x: 1, d: 1.5 });
    s += T(600, 446, "≈ " + f0(NVL / PCIE) + "× PCIe Gen5 x16", { size: 17, a: "middle", col: "green-ink", s: 1, x: 2, d: 0.7 });
    s += T(600, 206, ["no NVLink", "between nodes"], { size: 15, a: "middle", col: "red-ink", lh: 1.3, s: 2 });
    s += XX(600, 262, 22, "red", { ...thick(4), s: 2, d: 0.3 });
    return s;
  }
});

/* 4 · RDMA */
scene({
  cont: true, id: "rdma", act: 0, title: "RDMA writes straight into another node's memory",
  steps: [
    "To leave the node, data goes through a network card. Each card here runs at 400 Gb/s, which is 50 GB/s in each direction, and the cards of both nodes plug into one network switch.",
    "These cards use RDMA. In ordinary networking, the CPU on the receiving side copies each message out of kernel buffers. With RDMA, the card writes the data straight into memory the application has registered, so the remote CPU does no work for it.",
    "RDMA runs over InfiniBand, or over Ethernet as RoCE. Either way, at 50 GB/s per card, the network is the slowest of the three links."
  ],
  svg() {
    let s = cluster({ ...ALL, net: { s: 0, d: 0.2 } }, track(R_RDMA, "orange", { s: 1, d: 0.3 }));
    s += card(0) + card(1) + card(2, { s: 0, d: 1, fx: "rise" });
    s += T(1030, 100, "CPU cores: no work", { size: 14, col: "ink3", s: 1, d: 1.4 });
    s += T(600, 352, ["InfiniBand", "or RoCE"], { size: 14, a: "middle", col: "amber-ink", lh: 1.3, s: 2 });
    s += T(1150, 452, "slowest of the three", { size: 15, a: "end", col: "orange-ink", s: 2, d: 0.5 });
    return s;
  }
});

/* 5 · GPUDirect RDMA */
scene({
  cont: true, id: "gdr", act: 0, title: "GPUDirect RDMA skips the copies through host memory",
  steps: [
    "But the gradients live in GPU memory. Without help, each transfer is first copied from the GPU into host memory, sent from there, and then copied again into the GPU on the other side.",
    "GPUDirect RDMA removes both copies. The network card reads GPU memory directly over PCIe, through the switch the two share, and the card on the far side writes straight into the GPU.",
    "So data going between nodes crosses PCIe, then the network, then PCIe again, while data inside a node stays on NVLink."
  ],
  svg() {
    let s = cluster(ALL,
      track(R_RDMA, "orange", { x: 1 }) + track(C_A, "ink2", { s: 0, d: 0.3, x: 1 }) + track(C_B, "ink2", { s: 0, d: 0.9, x: 1 }) +
      track(R_AB, "orange", { s: 1, d: 0.4 }) + track(hop(2, 3), "orange", { s: 2, d: 0.2 }) + track(hop(4, 5), "orange", { s: 2, d: 0.5 }));
    s += card(0) + card(1) + card(2);
    s += T(600, 318, ["+ 2 copies", "through", "host memory"], { size: 14, a: "middle", col: "red-ink", lh: 1.3, s: 0, x: 1, d: 1.2 });
    s += T(600, 336, ["GPUDirect", "RDMA"], { size: 15, a: "middle", col: "orange-ink", lh: 1.3, s: 1, d: 1 });
    return s;
  }
});

/* 6 · the ring all-reduce */
const RX = i => 56 + i * 136, RY = 250;
const sumAt = (i, j) => ((i - (j - 2)) % NG + NG) % NG;    // hops from where chunk j is finished to GPU i
scene({
  cont: true, id: "ring", act: 1, title: "A ring all-reduce sends 2(n−1)/n of the data",
  steps: [
    "Now for the all-reduce itself. The usual algorithm is a ring, where the eight GPUs pass data around a loop, and each one cuts its 2 GB into eight chunks of 250 MB.",
    "At each step, every GPU sends one chunk to its neighbor, which adds in its own copy of that chunk. After seven steps, each GPU holds one chunk that has been fully summed.",
    "Then seven more steps pass the finished chunks around the ring, until every GPU has all eight.",
    "So each GPU sends fourteen chunks, or 3.5 GB, which is two times seven eighths of its 2 GB. Every link in the ring carries that much at the same time, so the all-reduce takes 3.5 GB divided by the bandwidth of the slowest link."
  ],
  svg() {
    let s = G(cluster(ALL) + FRAME, { m: 0, md: 0.1, ...SMALL_AT });
    for (let i = 0; i < NG; i++) {
      s += B(RX(i), RY, 110, 52, "GPU " + i, { k: "core", size: 17, s: 0, d: 0.8 + 0.05 * i, fx: "pop" });
      if (i < NG - 1) s += AR(RX(i) + 113, RY + 26, RX(i + 1) - 3, RY + 26, { col: "ink3", hs: 8, s: 0, d: 1.2 + 0.05 * i });
      for (let j = 0; j < NG; j++) {
        const x = RX(i) + 14 * j, y = RY + 62;
        s += B(x, y, 12, 16, "", { k: "tile", r: 2, s: 0, d: 1.6 });
        if (j === 1 && i < NG - 1) s += B(x, y, 12, 16, "", { k: "orange", r: 2, s: 1, x: 2, d: 0.3 + 0.28 * i, fx: "pop" });
        const h = sumAt(i, j);
        s += B(x, y, 12, 16, "", { k: "green", r: 2, s: h ? 2 : 1, d: h ? 0.3 + 0.25 * h : 2.4 + 0.04 * i, fx: "pop" });
      }
    }
    s += P(`M${RX(NG - 1) + 113} ${RY + 26}H1176V352H24V${RY + 26}H${RX(0) - 12}`, { col: "ink3", s: 0, d: 1.5, fx: "draw" });
    s += G(head(RX(0) - 3, RY + 26, 0, { col: "ink3", hs: 8 }), { s: 0, d: 2.3 });
    s += T(600, 392, f0(S) + " GB per GPU = " + NG + " chunks × " + f0(CHUNK) + " MB", { size: 18, a: "middle", col: "ink2", s: 0, d: 1.8 });
    s += T(80, 446, "0", { f: "disp", size: 26, w: 700, s: 1, count: NG - 1, fmt: "reduce-scatter: {} steps", cdur: 2000 });
    s += T(80, 478, "each GPU ends with one chunk fully summed", { size: 17, col: "ink2", s: 1, d: 2.4 });
    s += T(640, 446, "0", { f: "disp", size: 26, w: 700, s: 2, count: NG - 1, fmt: "all-gather: {} more steps", cdur: 1800 });
    s += T(640, 478, "every GPU has every summed chunk", { size: 17, col: "ink2", s: 2, d: 2 });
    s += formula({ s: 3 });
    return s;
  }
});

/* 7 · the time over each link */
scene({
  cont: true, id: "times", act: 1, title: "7.8 ms over NVLink, 70 through one network card",
  steps: [
    "Now put each link's bandwidth into that. If every hop of the ring ran over NVLink, the all-reduce would take 7.8 ms.",
    "Over PCIe Gen5 it would take about 55 ms, and through a single 400 Gb/s card, 70. These are peak rates, and real transfers only reach part of them."
  ],
  svg() {
    let s = place(cluster(ALL) + FRAME, SMALL_AT) + formula();
    s += T(320, 252, "if every hop of the ring ran over one kind of link", { size: 17, col: "ink3", s: 0 });
    [["NVLink", NVL, T_NVL, "green", f1], ["PCIe Gen5 x16", PCIE, T_PCIE, "blue", f0], [NIC_GBIT + " Gb/s card", NIC, T_NIC, "amber", f0]].forEach(([name, gbs, t, k, fmt], i) => {
      const y = 280 + i * 88, w = Math.max(6, t / T_NIC * 740), o = { s: i ? 1 : 0, d: i === 2 ? 0.7 : 0.2 };
      s += T(300, y + 26, name, { f: "disp", size: 22, w: 700, a: "end", ...o });
      s += T(300, y + 50, gbs + " GB/s", { size: 16, a: "end", col: "ink3", ...o });
      s += B(320, y, w, 52, "", { k, r: 8, ...dl(o, 0.2), fx: "grow-x" });
      s += T(320 + w + 14, y + 35, fmt(t) + " ms", { f: "disp", size: 24, w: 750, ...dl(o, 0.9) });
    });
    s += T(320, 545, "peak rates: real transfers reach only part of them", { size: 16, col: "ink3", s: 1, d: 1.6 });
    return s;
  }
});

/* 8 · the ring on the cluster */
scene({
  cont: true, id: "path", act: 1, title: "The network is the ring's slowest hop",
  steps: [
    "But a real ring isn't made of one kind of link. Laid on this cluster, six of its hops run over NVLink, and two cross the network, going over PCIe to a card and back again.",
    "A ring moves at the pace of its slowest hop. If one card carries each crossing, that's 70 ms, while the NVLink hops on their own would finish in 7.8.",
    "Libraries like NCCL run several rings at once, so traffic flows both ways through every card. Even so, 3.5 GB has to leave each node, and two cards give it 100 GB/s, which means 35 ms at best. PCIe feeds each card at up to 64 GB/s, more than the card's 50, so it keeps up."
  ],
  svg() {
    const ring = [hop(0, 1), hop(1, 2), hop(2, 3), hop(4, 5), hop(5, 6), hop(6, 7)].map((h, i) => track(h, "orange", { s: 0, d: 1.2 + 0.08 * i })).join("") +
      track(R_AB, "orange", { s: 0, d: 1.7 }) + track(R_BA, "orange", { s: 0, d: 1.9 }) +
      track(R2_BA, "ink2", { s: 2, d: 0.2 }) + track(R2_AB, "ink2", { s: 2, d: 0.5 });
    let s = G(place(cluster(ALL, ring) + FRAME, SMALL_AT), { m: 0, md: 0.1, ...unplace(SMALL_AT) });
    s += T(600, 500, HOPS_NV + " NVLink hops · " + HOPS_NET + " network crossings", { f: "disp", size: 24, w: 700, a: "middle", s: 0, x: 1, d: 2.2 });
    s += B(60, 462, 520, 78, "network crossings: " + f0(T_NIC) + " ms", { k: "orange", size: 22, sub: f1(SENT) + " GB ÷ " + NIC + " GB/s, one card", ss: 17, s: 1, x: 2, d: 0.2, fx: "rise" });
    s += B(60, 462, 520, 78, "network crossings: " + f0(T_NET) + " ms", { k: "orange", size: 22, sub: f1(SENT) + " GB ÷ " + NODE_NET + " GB/s, two cards", ss: 17, s: 2, d: 1, fx: "pop" });
    s += B(620, 462, 520, 78, "NVLink hops: " + f1(T_NVL) + " ms", { k: "green", size: 22, sub: f1(SENT) + " GB ÷ " + NVL + " GB/s", ss: 17, s: 1, d: 0.6, fx: "rise" });
    return s;
  }
});

/* 9 · measure */
scene({
  cont: true, id: "measure", act: 2, title: "Map the path, then measure against that link's peak",
  steps: [
    "That was arithmetic with peak rates. On a real cluster, you first need to know which links the bytes cross, and nvidia-smi topo -m shows how each GPU and card connect. NV means NVLink, PIX and PXB mean PCIe switches, and the rest mean the path climbs through a CPU, or with SYS, across CPU sockets.",
    "Then measure. NCCL's tests report a bus bandwidth, which is the size divided by the time, scaled by the ring's factor of 1.75. That scaling is what lets you compare it directly with the peak of the bottleneck link.",
    "Say the 2 GB all-reduce takes 43 ms. That's a bus bandwidth of 81 GB/s, or 81% of the 100 GB/s the two cards give each node, so the network is close to full."
  ],
  svg() {
    let s = G(cluster(ALL) + FRAME, { m: 0, md: 0.1, ...SMALL_AT });
    s += topo({ s: 0, d: 0.8 });
    s += T(600, 266, "bus bandwidth = S ÷ t × 2(n−1)/n", { f: "mono", size: 26, a: "middle", s: 1, type: true });
    s += T(600, 304, "comparable with the peak of the bottleneck link", { size: 19, a: "middle", col: "ink2", s: 1, d: 0.9 });
    s += T(600, 356, f0(S) + " GB ÷ " + T_MEAS + " ms × " + RING + " = " + f0(BUS) + " GB/s", { f: "mono", size: 24, a: "middle", s: 2 });
    s += gauge({ s: 2, d: 0.6 });
    return s;
  }
});

/* 10 · when it is far below peak */
scene({
  cont: true, id: "gap", act: 2, title: "When it's far below peak, check three things",
  steps: [
    "If the number comes out far below peak, look at the message size first, because every ring step also pays a fixed latency of a few microseconds, say 5 µs. For a 1 MB all-reduce, fourteen steps spend 70 µs on latency and only 17.5 µs moving bytes, so the link reaches only 20% of its peak.",
    "Next, look at the path. With NCCL_DEBUG set to INFO, NCCL's log shows GDRDMA on every connection that uses GPUDirect RDMA. And if topo -m shows SYS between a GPU and its card, the two sit on different CPU sockets, so the traffic has to cross the link between them.",
    "Finally, look at a timeline of the training step. An all-reduce that runs while the backward pass is still computing costs the step nothing, and only the part that outlasts the compute adds to the step time."
  ],
  svg() {
    let s = G(gauge(), { m: 0, md: 0.1, my: -320 });
    const panel = (x, o) => B(x, 150, 350, 370, "", { k: "card", r: 16, ...o, fx: "rise" });
    // message size
    let o = { s: 0, d: 0.6 }, w = 300 * LAT / (LAT + BWT);
    s += panel(40, o) + T(64, 194, "Message size", { f: "disp", size: 26, w: 750, ...dl(o, 0.2) });
    s += T(64, 228, "a " + SMALL + " MB all-reduce", { size: 18, col: "ink2", ...dl(o, 0.2) });
    s += B(64, 252, w, 36, "", { k: "red", r: 6, ...dl(o, 0.5), fx: "grow-x" }) + B(64 + w, 252, 300 - w, 36, "", { k: "blue", r: 6, ...dl(o, 0.9), fx: "grow-x" });
    s += T(64, 322, "latency: " + 2 * (NG - 1) + " × " + ALPHA + " µs = " + LAT + " µs", { size: 17, col: "red-ink", ...dl(o, 0.6) });
    s += T(64, 348, "bytes: " + f1(BWT) + " µs", { size: 17, col: "blue-ink", ...dl(o, 1) });
    s += T(64, 414, f0(SMALL_PCT) + "% of peak", { f: "disp", size: 34, w: 800, col: "red", ...dl(o, 1.4) });
    s += T(64, 460, "send fewer, larger messages", { size: 18, col: "ink2", ...dl(o, 1.8) });
    // the path
    o = { s: 1 };
    s += panel(425, o) + T(449, 194, "The path", { f: "disp", size: 26, w: 750, ...dl(o, 0.2) });
    s += B(449, 218, 302, 42, "NET/IB/0/GDRDMA", { k: "term", f: "mono", size: 17, w: 500, ...dl(o, 0.4) });
    s += CK(462, 286, 18, "green", { ...thick(3), ...dl(o, 0.7) }) + T(482, 293, "GPUDirect RDMA in use", { size: 18, col: "green-ink", ...dl(o, 0.7) });
    s += B(449, 322, 302, 42, "GPU ↔ NIC: SYS", { k: "term", f: "mono", size: 17, w: 500, ...dl(o, 1.2) });
    s += XX(462, 390, 16, "red", { ...thick(3), ...dl(o, 1.5) }) + T(482, 397, "crosses CPU sockets", { size: 18, col: "red-ink", ...dl(o, 1.5) });
    s += T(449, 460, "NCCL_DEBUG=INFO · topo -m", { f: "mono", size: 15, col: "ink3", ...dl(o, 1.8) });
    // overlap
    o = { s: 2 };
    s += panel(810, o) + T(834, 194, "Overlap", { f: "disp", size: 26, w: 750, ...dl(o, 0.2) });
    s += T(834, 234, "backward", { size: 16, col: "ink3", ...dl(o, 0.3) }) + B(834, 244, 260, 32, "", { k: "blue", r: 6, ...dl(o, 0.4), fx: "grow-x" });
    s += T(834, 306, "all-reduce", { size: 16, col: "ink3", ...dl(o, 0.7) });
    [[900, 56], [968, 56], [1036, 100]].forEach(([x, bw], i) => { s += B(x, 316, bw, 32, "", { k: "amber", r: 6, ...dl(o, 0.8 + 0.25 * i), fx: "grow-x" }); });
    s += B(1094, 316, 42, 32, "", { k: "red", r: 6, ...dl(o, 1.7) });
    s += L(1094, 230, 1094, 360, { col: "red", dash: true, ...dl(o, 1.6) });
    s += T(1115, 384, "exposed", { size: 16, a: "middle", col: "red-ink", ...dl(o, 1.8) });
    s += T(834, 436, ["hidden while compute runs;", "only the tail adds time"], { size: 18, col: "ink2", lh: 1.35, ...dl(o, 2) });
    return s;
  }
});

/* 11 · the answer */
scene({
  id: "takeaways", act: 3, title: "The slowest link the bytes cross sets the time",
  steps: [
    "So each link joins a different pair. PCIe connects the CPU to the GPUs and the network cards, NVLink connects the GPUs to each other, and the RDMA network connects the nodes, with GPUDirect letting a card reach GPU memory directly.",
    "To find the bottleneck on a real system, first learn which links the bytes cross. Then compare the bandwidth you measure with the peak of the slowest of them, and check the timeline, because a transfer hidden behind compute costs no time at all.",
    "In this cluster that's the network, which needs 35 ms for its bytes against 7.8 on NVLink. The bottleneck is whichever link takes longest to move the bytes that cross it."
  ],
  svg() {
    let s = "";
    [
      ["Each link connects a different pair.", "PCIe: CPU to GPUs and cards · NVLink: GPU to GPU · RDMA: node to node", "blue"],
      ["Map the path, then measure against its slowest link's peak.", "topo -m for the path · NCCL bus bandwidth · a timeline for overlap", "green"],
      ["The bottleneck is the link slowest to move its bytes.", "Here the network: " + f0(T_NET) + " ms, against " + f1(T_NVL) + " ms on NVLink.", "orange"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});


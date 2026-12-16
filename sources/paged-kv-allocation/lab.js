/* A slowed allocation from story.js beside a running L40S workload. Both use the
   same admission test. The close-up isolates fragmentation by holding the size
   fixed. Only the server reserves the maximum reply for contiguous requests. */
const LAYERS = 32, HEADS = 8, DIM = 128, BF16 = 2, PARAMS = 8.03e9;
const KVTOK = 2 * LAYERS * HEADS * DIM * BF16, WB = PARAMS * BF16;
const MEM = 48 * GB, BW = 864e9, FLOPS = 362e12, UTIL = .9, ACT = 1.5 * GB;
const BLK = 16, NB = Math.floor((MEM * UTIL - WB - ACT) / (KVTOK * BLK));
const SPARE = Math.ceil(NB * .01), MAXSEQ = 256, QCAP = 3000, BUDGET = 8192;
const BWEFF = .8, MFU = .5, LOAD = 2 * GB, OVERHEAD = .0003, SEED = 201;
const WINDOW = 4, BEAT = 2 * WINDOW;
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pc = x => Math.round(x * 100) + "%";
const blocks = (n, width) => Math.ceil(n / width);
const contig = p => p.alloc === "contig";

// Physical addresses are one-based in both views. The free list retains return order.
function longest(free) {
  let run = 0, best = 0, last = -1;
  for (const b of free) {
    run = b === last + 1 ? run + 1 : 1;
    best = Math.max(run, best); last = b;
  }
  return best;
}
function take(free, count, range) {
  if (free.length < count) return [];
  if (!range) return free.splice(0, count);
  // First fit. Range releases keep the list sorted by address.
  for (let i = 0; i + count <= free.length; i++) {
    if (free[i + count - 1] - free[i] === count - 1) return free.splice(i, count);
  }
  return [];
}

const WIDTH = 4, PROMPT = 7, QUERY = 6;
const OWNERS = ["D", "", "E", "BC", "", "F"];
const SHARED = OWNERS.indexOf("BC") + 1, PEERS = OWNERS[SHARED - 1];
const HOLES = OWNERS.flatMap((name, i) => name ? [] : [i + 1]);
const CAP = HOLES.length * WIDTH, NEXT = CAP + 1, GAP = longest(HOLES) * WIDTH;
const NEED = blocks(PROMPT, WIDTH);
const PAGES = take(HOLES.slice(), NEED, false);
const locate = (ids, t) => {
  const logical = blocks(t, WIDTH), slot = (t - 1) % WIDTH + 1;
  return { logical, slot, physical: ids[logical - 1] || 0 };
};
const EVENTS = [
  L("Arrival", "到达"), L("Split", "分块"), L("Admission", "接纳请求"),
  L("Lookup", "查表"), L("Last slot", "填满尾块"), L("Wait", "等待新块"),
  L("B finishes", "B 结束"), L("C cancels", "C 取消"),
  L("GPU read ends", "GPU 读完"), L("Resume", "恢复执行")
];
const END = EVENTS.length - 1, LIVE = END + 1;
const address = ids => ids.map(b => "P" + b).join(" → ");

// Replay from the same pool at any checkpoint, including when stepping backwards.
function snapshot(range, step) {
  const free = HOLES.slice(), table = [], pool = OWNERS.slice();
  let refs = PEERS.length, read = true, written = 0, focus = 0, waiting = false;
  function append(n) {
    const k = blocks(n, WIDTH) - table.length;
    const ids = take(free, k, range);
    if (ids.length !== k) { waiting = true; return; }
    for (const b of ids) { table.push(b); pool[b - 1] = "A"; }
    written = n; waiting = false;
  }
  if (step >= 2) append(PROMPT);
  if (written) {
    if (step >= 3) focus = QUERY;
    if (step >= 4) append(focus = CAP);
    if (step >= 5) append(focus = NEXT);
    if (step >= 6) refs--;
    if (step >= 7) refs--;
    if (step >= 8) read = false;
    pool[SHARED - 1] = PEERS.slice(PEERS.length - refs);
    if (!refs && !read) free.push(SHARED);
    if (step >= END) append(NEXT);
  }
  const at = locate(table, focus || PROMPT);
  return { step, pool, free, table, refs, read, written, focus, at, waiting,
    tail: table.length * WIDTH - written, pending: !refs && read,
    wanted: Math.max(PROMPT, focus), capacity: CAP, gap: GAP };
}

function explain(a) {
  const { step, written, table, focus, at, tail, free, refs } = a;
  const b = "P" + SHARED;
  if (step === 0) return L(`A needs ${PROMPT} slots. The ${CAP} free slots lie in separate blocks, and the longest gap holds ${GAP}.`,
    `A 要存 ${PROMPT} 个 token。空位一共 ${CAP} 个，最长的一段只有 ${GAP} 个。`);
  if (step === 1) return L(`A needs ${NEED} blocks for ${PROMPT} tokens. The first holds ${WIDTH} and the last holds ${PROMPT % WIDTH}.`,
    `${PROMPT} 个 token 要分成 ${NEED} 块，第一块放 ${WIDTH} 个，末块放 ${PROMPT % WIDTH} 个。`);
  if (!written) return L(`A waits because the longest gap holds ${GAP} of the ${PROMPT} tokens, even with ${CAP} slots free.`,
    `虽然有 ${CAP} 个空位，最长的一段只能放 ${GAP} 个 token，放不下 A 的 ${PROMPT} 个，只能等。`);
  if (step === 2) return L(`A starts with ${written} tokens on ${address(table)}, leaving ${tail} slot for A.`,
    `A 用 ${address(table)} 存下 ${written} 个 token，尾块还留了 ${tail} 个位置给 A。`);
  if (step === 3) return L(`Token ${focus} sits in L${at.logical}, slot ${at.slot}, so the kernel reads P${at.physical}, slot ${at.slot}.`,
    `token ${focus} 在 L${at.logical} 的第 ${at.slot} 格。查表后，kernel 读 P${at.physical} 的第 ${at.slot} 格。`);
  if (step === 4) return L(`Token ${focus} fills slot ${at.slot} of P${at.physical}. A still owns ${table.length} blocks and has ${tail} slots left.`,
    `token ${focus} 填进 P${at.physical} 的第 ${at.slot} 格。A 仍占 ${table.length} 块，尾块还剩 ${tail} 个空位。`);
  if (step === 5) return L(`Token ${focus} needs L${at.logical}, but A has ${tail} spare slots and the pool has ${free.length} free blocks.`,
    `token ${focus} 需要 L${at.logical}，可 A 的尾块剩 ${tail} 格，池里还有 ${free.length} 个空块。`);
  if (step === 6) return L(`B finished, but C still holds ${b}. With ${refs} reference left, token ${focus} waits.`,
    `B 结束了，C 还在用 ${b}。引用还剩 ${refs} 个，token ${focus} 继续等。`);
  if (step === 7) return L(`C canceled, so ${b} has ${refs} references. A GPU read is still in flight, leaving ${free.length} free blocks.`,
    `C 取消后，${b} 的引用数降到 ${refs}。GPU 还没读完，空闲块仍是 ${free.length} 个。`);
  if (step === 8) return L(`The GPU finished reading ${b}. With ${refs} references, it returns to the free list, which now has ${free.length} block.`,
    `GPU 读完了 ${b}，引用数也是 ${refs}，现在空闲链表里有 ${free.length} 块。`);
  return L(`Token ${focus} takes slot ${at.slot} in P${at.physical}. A follows ${address(table)} and its first ${CAP} tokens stay put.`,
    `token ${focus} 写入 P${at.physical} 的第 ${at.slot} 格。A 按 ${address(table)} 读，前 ${CAP} 个 token 都没搬。`);
}

// The server advances by batch completions. Arrivals during a batch join the
// next admission pass. Samples count completed work in disjoint windows.
const admissionTokens = (p, prompt, limit, gen) => prompt + (contig(p) ? limit : gen + 1);
function server(initial) {
  const random = makeRng(SEED);
  let p = initial, t = 0, next = expo(random, p.rate), ready = 0, batch = null;
  let free, running = [], queue = [], dropped = 0, evicted = 0, cut = 0, finished = 0;
  let output = 0, incoming = 0, recent = [];
  function deploy() {
    free = Array.from({ length: NB }, (_, i) => i + 1);
    for (const r of running) r.ids = [];
    queue = running.concat(queue); running = []; batch = null;
  }
  deploy();
  function arrive() {
    const z = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const reply = Math.max(1, Math.round(p.out * Math.exp(.8 * z - .32)));
    const prompt = Math.round(p.prompt * (.5 + random()));
    const cap = Math.min(reply, p.maxout);
    incoming += cap;
    if (queue.length < QCAP) queue.push({ prompt, cap, limit: p.maxout, cut: reply > cap, gen: 0, ids: [] });
    else dropped++;
    next += expo(random, p.rate);
  }
  function release(r) {
    free.push(...r.ids); r.ids = [];
    if (contig(p)) free.sort((a, b) => a - b);
  }
  function begin() {
    let kv = 0, prefill = 0;
    for (let i = 0; i < running.length; i++) {
      const r = running[i], len = r.prompt + r.gen;
      if (blocks(len + 1, BLK) > r.ids.length) {
        if (!free.length) {
          const victim = running.pop(); release(victim); queue.unshift(victim); evicted++;
          if (victim === r) break;
        }
        r.ids.push(free.shift());
      }
      kv += len * KVTOK;
    }
    const decoding = running.length;
    while (queue.length && running.length < MAXSEQ) {
      const r = queue[0], redo = r.prompt + r.gen;
      if (prefill && prefill + redo > BUDGET) break;
      const count = blocks(admissionTokens(p, r.prompt, r.limit, r.gen), BLK);
      if (!contig(p) && free.length - count < SPARE) break;
      r.ids = take(free, count, contig(p));
      if (!r.ids.length) break;
      queue.shift(); running.push(r); prefill += redo;
    }
    const decode = decoding ? (WB + kv) / (BW * BWEFF) : 0;
    batch = { end: t + decode + 2 * PARAMS * prefill / (FLOPS * MFU) + OVERHEAD, decoding };
  }
  function complete() {
    for (let i = running.length - 1; i >= 0; i--) {
      const r = running[i];
      // Rebuilding an evicted prefix doesn't emit its previous tokens again.
      if (i < batch.decoding || !r.gen) { r.gen++; output++; }
      if (r.gen === r.cap) {
        release(r); running.splice(i, 1); finished++; if (r.cut) cut++;
      }
    }
    batch = null;
  }
  function advance() {
    const end = t + WINDOW;
    while (t < end) {
      if (!batch && t >= ready && (running.length || queue.length)) begin();
      t = Math.min(end, next, batch ? batch.end : t < ready ? ready : Infinity);
      if (next <= t) arrive();
      if (batch && batch.end <= t) complete();
    }
    recent.push({ output, incoming });
    if (recent.length > 2) recent.shift();
    output = incoming = 0;
  }
  function view() {
    const rate = key => recent.reduce((s, x) => s + x[key], 0) / (Math.max(1, recent.length) * WINDOW);
    // A prefill owns slots before it finishes writing them.
    let used = 0, writing = 0;
    running.forEach((r, i) => {
      if (batch && i >= batch.decoding) writing += r.prompt + r.gen;
      else used += r.prompt + r.gen;
    });
    return { t, used, writing, held: (NB - free.length) * BLK, free: free.length, q: queue.length,
      running: running.length, prefill: batch ? running.length - batch.decoding : 0,
      down: t < ready, dropped, evicted, finished, cut, tput: rate("output"), demand: rate("incoming") };
  }
  return { advance, view, set(settings, id) {
    p = settings;
    if (id === "alloc") { deploy(); ready = t + WB / LOAD; }
    if (id === "rate") next = t + expo(random, p.rate);
  } };
}

// The kit supplies a clock and transport, but no checkpoint callback. Hold both
// clocks at the chosen event. Moving the stop forward releases the same run.
function makeSim(initial) {
  const gpu = server(initial);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let continuous = initial.stop === LIVE;
  let p = initial, step = 0, elapsed = 0, remainder = 0, v, held = false, peak = 0;
  const target = () => contig(p) ? 2 : Math.min(END, p.stop);
  function refresh() {
    const a = v && v.a.step === step && v.range === contig(p) ? v.a : snapshot(contig(p), step);
    const stats = gpu.view();
    peak = Math.max(peak, stats.demand, stats.tput);
    const awaiting = p.guess === "ask";
    const text = awaiting ? L("Pick A, B or C under Prediction, or skip to run the simulation.",
      "在「预测」里选 A、B 或 C，也可以跳过预测直接运行。") : a === (v && v.a) && !v.awaiting ? v.text : explain(a);
    const head = awaiting ? L("What do you expect?", "你觉得会怎样？") : held ? L("At the checkpoint", "已停在检查点") : L("Request A", "请求 A");
    const lookup = !reduced && step === 2 && target() > step && elapsed % BEAT === WINDOW;
    v = { a, range: contig(p), awaiting, stats, held, peak, text, lookup, progress: 0, result: { head, text } };
  }
  function tick() {
    gpu.advance(); elapsed += WINDOW;
    step = Math.min(target(), Math.floor(elapsed / BEAT));
    held = !continuous && step === target();
    refresh();
  }
  function jump() {
    if (reduced && p.guess !== "ask") while (step < target()) tick();
    refresh();
  }
  jump();
  return {
    get t() { return v.stats.t; },
    advance(seconds) {
      if (held || v.awaiting) return;
      remainder += seconds;
      while (remainder + 1e-9 >= WINDOW && !held) { remainder -= WINDOW; tick(); }
    },
    set(settings, id) {
      const choosing = v.awaiting || id === "guess";
      p = settings; gpu.set(p, id);
      if (id === "guess" && p.guess === "ask") { step = elapsed = remainder = 0; }
      if (id === "alloc") { elapsed = step = 0; }
      if (id === "stop" && step > target()) { step = target(); elapsed = step * BEAT; }
      // A change to traffic continues the workload with the close-up in place.
      continuous = p.stop === LIVE || (!choosing && id !== "stop" && id !== "alloc");
      held = !continuous && step === target();
      remainder = 0;
      jump();
    },
    view() {
      if (v.lookup) v.progress = clamp(remainder / WINDOW, 0, 1);
      return v;
    }
  };
}

// The two bottom snapshots always replay admission from the same holes.
const comparisons = [snapshot(true, 2), snapshot(false, 2)];
function drawAllocation(g, w, h, C, v, p, K) {
  if (w < 1) return;
  const a = v.a, small = w < 480, fs = small ? 11 : 13;
  const logicalW = w * .315, tableX = w * .345, tableW = w * .215;
  const poolX = w * .615, poolW = w - poolX, center = tableX + tableW / 2;
  const leftID = Math.min(32, logicalW * .24), rightID = Math.min(40, poolW * .23);
  const row = i => 66 + i * 61, phys = b => 39 + (b - 1) * 34;
  const palette = { A: C.orange, B: C.blue, C: C.green, D: C.ink3, E: C.amber, F: C.blueInk };
  function label(s, x, y, max, color = C.ink, size = fs, weight = 620) {
    g.fillStyle = color; g.font = `${weight} ${size}px Inter,system-ui,sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(s), x, y, Math.max(1, max));
  }
  function box(x, y, width, height, fill, edge, thick = 1) {
    K.round(g, x + 1, y - height / 2 + 1, width - 2, height - 2, 5);
    g.fillStyle = fill; g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = thick; g.stroke(); }
  }
  function owner(name, x, y, width, height, mini) {
    const pending = !name && !mini && a.pending && y === phys(SHARED);
    box(x, y, width, height, name === "A" ? C.orangeSoft : name ? C.paper : C.fill,
      name === "A" ? C.orange : C.line2);
    for (let j = 0; j < name.length; j++) {
      const unit = (width - 8) / name.length;
      g.fillStyle = palette[name[j]]; g.fillRect(x + 4 + j * unit, y + height / 2 - 5, unit, 3);
    }
    const text = name ? name === "BC" && !mini ? "B + C" : name
      : pending ? L("Reading", "读取中") : mini ? "·" : L("Free", "空闲");
    label(text, x + width / 2, y - 1, width - 5, name ? C.ink : C.ink2, mini ? 10 : fs);
  }

  g.save();
  label(small ? L("A · logical", "A · 逻辑块") : L("A’s logical blocks", "A 的逻辑块"), logicalW / 2, 11, logicalW, C.ink2);
  label(contig(p) ? L("Range", "连续区间") : small ? L("Table", "块表") : L("Block table", "块表"), center, 11, tableW, C.ink2);
  label(L("Physical pool", "物理块池"), poolX + poolW / 2, 11, poolW, C.ink2);

  // Token numbers stay in sequence order in both columns. Only the lookup
  // outline travels, stopping in turn on the token, table entry and GPU slot.
  const selected = v.lookup ? QUERY : a.focus, at = locate(a.table, selected || PROMPT);
  const cursor = v.lookup ? v.progress : 1;
  const onLeft = !v.lookup || cursor < .33, onTable = !v.lookup || (cursor >= .33 && cursor < .66);
  const onRight = !v.lookup || cursor >= .66;
  function slots(x, y, width, i, physical) {
    const cell = width / WIDTH;
    for (let j = 0; j < WIDTH; j++) {
      const token = i * WIDTH + j + 1, occupied = token <= a.written;
      const requested = token <= a.wanted, active = token === selected && (physical ? onRight : onLeft);
      const xx = x + cell * j;
      box(xx, y, cell, 29, occupied ? C.orangeSoft : C.paper,
        active ? C.blue : occupied ? C.orange : C.line2, active ? 2 : 1);
      if (requested) label(token, xx + cell / 2, y, cell - 3, active ? C.blueInk : occupied ? C.ink : C.ink2);
    }
  }
  for (let i = 0; i < blocks(NEXT, WIDTH); i++) {
    const y = row(i), show = i < blocks(a.wanted, WIDTH), b = a.table[i];
    const active = selected && at.logical === i;
    label("L" + (i + 1), leftID / 2, y, leftID - 2, show ? C.ink : C.ink3);
    if (show && a.step > 0) slots(leftID, y, logicalW - leftID, i, false);
    else box(leftID, y, logicalW - leftID, 29, C.fill);
    label("→", (logicalW + tableX) / 2, y, tableX - logicalW, C.ink3);
    box(tableX, y, tableW, 32, b ? C.orangeSoft : C.fill, active && onTable ? C.blue : C.line2, active && onTable ? 2 : 1);
    const entry = b ? "L" + (i + 1) + " → P" + b : show && a.waiting ? L("Wait", "等待") : "—";
    label(entry, center, y, tableW - 7, active && onTable ? C.blueInk : b ? C.ink : C.ink3);
    if (b) {
      const x = tableX + tableW, end = poolX, dy = phys(b), d = (end - x) * .6;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + d, y, end - d, dy, end, dy);
      g.strokeStyle = active && onRight ? C.blue : C.line2;
      g.lineWidth = active && onRight ? 2 : 1.3; g.stroke();
    }
  }
  a.pool.forEach((name, i) => {
    const b = i + 1, y = phys(b);
    label("P" + b, poolX + rightID / 2, y, rightID - 2, name === "A" ? C.ink : C.ink2);
    if (name === "A") slots(poolX + rightID, y, poolW - rightID, a.table.indexOf(b), true);
    else owner(name, poolX + rightID, y, poolW - rightID, 29, false);
  });
  const list = a.free.length ? address(a.free) : "∅";
  const status = a.read ? L("reading", "读取中") : L("read done", "已读完");
  const refs = L(`P${SHARED} · refs ${a.refs} · ${status}`, `P${SHARED} · 引用 ${a.refs} · ${status}`);
  box(0, 246, w, 32, C.fill);
  label(L(`Free list  ${list}`, `空闲链表  ${list}`), w * .24, 246, w * .46, C.ink2);
  label(a.pool[SHARED - 1] === "A" ? L(`P${SHARED} · A · slot ${a.at.slot}`, `P${SHARED} · A · 第 ${a.at.slot} 格`) : refs,
    w * .735, 246, w * .49, C.ink2);

  const cellW = (w - 10) / 2;
  comparisons.forEach((m, i) => {
    const x = i * (cellW + 10), width = cellW / m.pool.length, active = i === (contig(p) ? 0 : 1);
    const title = i ? L("Paged", "分页") : L("One range", "连续");
    const capacity = i ? m.capacity : m.gap;
    label(L(`${title} · ${capacity} slots`, `${title} · ${capacity} 个位置`), x + cellW / 2, 282, cellW - 4,
      active ? C.blueInk : C.ink2, fs, active ? 740 : 560);
    m.pool.forEach((s, j) => owner(a.step < 2 ? OWNERS[j] : s, x + j * width, 309, width, 26, true));
    const outcome = a.step < 2 ? L(`A needs ${PROMPT}`, `A 需要 ${PROMPT} 格`)
      : m.waiting ? L(`${capacity} < ${PROMPT} · A waits`, `${capacity} < ${PROMPT} · A 等待`)
      : L(`${address(m.table)} · A starts`, `${address(m.table)} · A 开跑`);
    label(outcome, x + cellW / 2, 338, cellW - 4, C.ink2, fs);
  });
  g.restore();
}

const DEFAULTS = { guess: "skip", alloc: "paged", stop: END, rate: 3.5, prompt: 1000, out: 300, maxout: 4096 };
const meanBlocks = p => blocks(admissionTokens(p, p.prompt, p.maxout, 0), BLK);
const rangeBlocks = meanBlocks({ ...DEFAULTS, alloc: "contig" }), pageBlocks = meanBlocks(DEFAULTS);
const admission = comparisons[1], lookup = snapshot(false, 3), lastSlot = snapshot(false, 4);
const blocked = snapshot(false, 5), canceled = snapshot(false, 7), returned = snapshot(false, 8), resumed = snapshot(false, END);
const LETTERS = ["A", "B", "C"];
const guesses = {
  2: [L("Both", "两种都行"), L("Only paging", "只有分页"), L("Neither", "都不行")],
  3: [L(`P${PAGES[0]}, slot ${lookup.at.slot}`, `P${PAGES[0]} 第 ${lookup.at.slot} 格`),
    L(`P${PAGES[1]}, slot ${lookup.at.slot}`, `P${PAGES[1]} 第 ${lookup.at.slot} 格`),
    L(`P${PAGES[1]}, slot ${WIDTH}`, `P${PAGES[1]} 第 ${WIDTH} 格`)],
  7: [EVENTS[6], EVENTS[7], EVENTS[8]]
};
function prediction(options, instruction) {
  const choices = options.map((option, i) => `<span><b>${LETTERS[i]}</b> · ${option}</span>`).join("");
  const prompt = L("Make a prediction", "选择你的预测");
  return `<div style="display:flex;flex-wrap:wrap;gap:4px 18px;margin:6px 0"><a href="#c-guess">${prompt} ↓</a>${choices}</div>${instruction}`;
}
const stopped = (v, step) => v.held && v.a.step === step && v.text === explain(v.a);
const firstTwo = a => a.table[0] === 2 && a.table[1] === 5 && a.pool[1] === "A" && a.pool[4] === "A";
const questions = [
  {
    k: L("SCATTERED SPACE", "空位不相邻"),
    q: L(`Which allocator can fit ${PROMPT} tokens in the ${CAP} free slots?`, `${CAP} 个空位分散在不同的块里，哪种分配方式放得下 ${PROMPT} 个 token？`),
    set: { ...DEFAULTS, guess: "ask", alloc: "contig", stop: 2 },
    try: prediction(guesses[2],
      L("When A stops, switch to Paged. The two snapshots use the same starting pool, so you can compare where A lands.",
        "等 A 停下来，把分配方式切到「分页」。下方两张快照从同一个池子出发，可以直接对照 A 占了哪些块。")),
    ans: () => L(`Only paging works. The longest gap holds ${GAP} tokens, so A can't fit its ${PROMPT} tokens in one range. Its table joins ${address(admission.table)}, which together hold ${CAP}. The remaining ${admission.tail} slot belongs to A. At the server preset, a ${num(DEFAULTS.prompt)}-token prompt with a ${num(DEFAULTS.maxout)}-token reply limit reserves ${rangeBlocks} blocks in one range. Paging starts with ${pageBlocks} because it only needs room for the prompt and the first output token.`,
      `只有分页能接下 A。最长的连续空位只有 ${GAP} 格，放不下 ${PROMPT} 个 token。块表把 ${address(admission.table)} 串起来，一共能放 ${CAP} 个，剩下的 ${admission.tail} 格也归 A。按服务器预设，prompt 长 ${num(DEFAULTS.prompt)} 个 token，回答上限为 ${num(DEFAULTS.maxout)} 个，连续分配要预留 ${rangeBlocks} 块。分页只需先放下 prompt 和首个输出 token，起步用 ${pageBlocks} 块。`),
    checks: [{
      set: { guess: "B" }, run: 2 * BEAT, expect: (v, p) => stopped(v, 2) && v.a.waiting && !v.a.table.length && v.a.wanted === 7 &&
        v.a.free.length * WIDTH === 8 && longest(v.a.free) * WIDTH === 4 && v.a.gap === 4 && v.a.capacity === 8 &&
        p.prompt === 1000 && p.maxout === 4096 && meanBlocks(p) === 319 && v.stats.held > 4 * v.stats.used,
      says: L("7 tokens wait with 8 free slots and a longest run of 4", "空闲 8 格，最长连续 4 格，7 个 token 只能等"),
      then: { set: { alloc: "paged" }, run: 2 * BEAT, expect: (v, p) => stopped(v, 2) && meanBlocks(p) === 63 && firstTwo(v.a) &&
        v.a.written === 7 && v.a.table.length === 2 && v.a.tail === 1 && !v.a.free.length && !v.a.waiting &&
        !v.stats.down && v.stats.used > 0 && v.stats.held >= v.stats.used + v.stats.writing &&
        v.stats.held - v.stats.used - v.stats.writing <= BLK * v.stats.running,
        says: L("P2 and P5 hold 7 tokens and leave 1 private slot", "P2 和 P5 放下 7 个 token，尾块还剩 1 格") }
    }]
  },
  {
    k: L("TOKEN LOOKUP", "查找 token"),
    q: L(`Where does the kernel read token ${QUERY}?`, `kernel 去哪里读 token ${QUERY}？`),
    set: { ...DEFAULTS, guess: "ask", stop: 3 },
    try: prediction(guesses[3],
      L(`Follow the blue outline. At the stop, change Run to from “${EVENTS[3]}” to “${EVENTS[4]}”, then “${EVENTS[5]}”.`,
        `跟着蓝框看。停下后，把「运行到」从「${EVENTS[3]}」改到「${EVENTS[4]}」，再选「${EVENTS[5]}」。`)),
    ans: () => L(`The first block takes ${WIDTH} tokens, so token ${QUERY} is in L${lookup.at.logical}, slot ${lookup.at.slot}. The table points to P${lookup.at.physical} and the slot stays the same. Token ${lastSlot.written} fills slot ${lastSlot.at.slot} there, so token ${blocked.focus} needs L${blocked.at.logical}. The free list has ${blocked.free.length} blocks left.`,
      `第一块装了 ${WIDTH} 个 token，所以 token ${QUERY} 在 L${lookup.at.logical} 的第 ${lookup.at.slot} 格。查表找到 P${lookup.at.physical}，块内位置不变。token ${lastSlot.written} 填满那里的第 ${lastSlot.at.slot} 格，token ${blocked.focus} 得另开 L${blocked.at.logical}，可空闲链表还剩 ${blocked.free.length} 块。`),
    checks: [{
      set: { guess: "B" }, run: 3 * BEAT, expect: v => stopped(v, 3) && firstTwo(v.a) && WIDTH === 4 && v.a.focus === 6 &&
        v.a.at.logical === 2 && v.a.at.physical === 5 && v.a.at.slot === 2,
      says: L("Token 6 goes through L2 to P5, slot 2", "token 6 经 L2 找到 P5 第 2 格"),
      then: { set: { stop: 4 }, run: BEAT, expect: v => stopped(v, 4) && firstTwo(v.a) && v.a.focus === 8 &&
        v.a.written === 8 && v.a.at.physical === 5 && v.a.at.slot === 4 && v.a.tail === 0 && v.a.table.length === 2,
        says: L("Token 8 fills P5 slot 4 without a new block", "token 8 填满 P5 第 4 格，无需新块"),
        then: { set: { stop: 5 }, run: BEAT, expect: v => stopped(v, 5) && v.a.waiting && v.a.focus === 9 &&
          v.a.at.logical === 3 && !v.a.at.physical && v.a.tail === 0 && !v.a.free.length && v.a.written === 8,
          says: L("Token 9 needs L3 but 0 blocks are free", "token 9 需要 L3，空闲块为 0") } }
    }]
  },
  {
    k: L("A SHARED PREFIX", "共享前缀"),
    q: L(`When can token ${NEXT} reuse P${SHARED}?`, `token ${NEXT} 什么时候能用上 P${SHARED}？`),
    set: { ...DEFAULTS, guess: "ask", stop: 7 },
    try: prediction(guesses[7],
      L(`Watch the reference count below the pool. When C cancels, set Run to “${EVENTS[8]}”, then “${EVENTS[9]}”.`,
        `看池子下方的引用数。C 取消后，把「运行到」改为「${EVENTS[8]}」，再选「${EVENTS[9]}」。`)),
    ans: () => L(`B and C release their references, so the count falls from ${PEERS.length} to ${canceled.refs}. While the GPU is reading P${SHARED}, ${canceled.free.length} blocks are free. Once it finishes, ${returned.free.length} block is available and token ${NEXT} takes slot ${resumed.at.slot}. A reads ${address(resumed.table)} in order without moving its first ${CAP} tokens.`,
      `B 和 C 先后释放引用，引用数从 ${PEERS.length} 降到 ${canceled.refs}。GPU 还在读 P${SHARED}，空闲块仍是 ${canceled.free.length} 个。等它读完，池里才有 ${returned.free.length} 个空块，token ${NEXT} 写进第 ${resumed.at.slot} 格。A 按 ${address(resumed.table)} 读，前 ${CAP} 个 token 都没搬。`),
    checks: [{
      set: { guess: "C" }, run: 7 * BEAT, expect: v => stopped(v, 7) && firstTwo(v.a) && SHARED === 4 && PEERS.length === 2 &&
        snapshot(false, 6).refs === 1 && snapshot(false, 6).pool[3] === "C" && v.a.pending && v.a.refs === 0 &&
        v.a.read && v.a.waiting && !v.a.free.length && v.a.written === 8,
      says: L("P4 drops from 2 references to 1 to 0 but a GPU read still holds it", "P4 引用数从 2 降到 1 再到 0，GPU 还在读"),
      then: { set: { stop: 8 }, run: BEAT, expect: v => stopped(v, 8) && !v.a.read && !v.a.refs &&
        v.a.free.length === 1 && v.a.free[0] === 4 && v.a.table.length === 2 && v.a.waiting,
        says: L("The last read returns exactly 1 block, P4", "最后一次读取完成，归还 1 块 P4"),
        then: { set: { stop: END }, run: BEAT, expect: v => stopped(v, END) && firstTwo(v.a) && v.a.table.length === 3 &&
          v.a.focus === 9 && v.a.written === 9 && v.a.at.physical === 4 && v.a.at.slot === 1 &&
          v.a.pool[3] === "A" && !v.a.waiting && !v.a.free.length && v.a.tail === 3,
          says: L("Token 9 takes P4 slot 1 and the table reads P2, P5, P4", "token 9 写入 P4 第 1 格，块表为 P2、P5、P4") } }
    }]
  }
];

const where = MAP.map(m => {
  const style = HERE.includes(m.id) ? "background:var(--blue-soft);border-color:var(--blue);color:var(--blue-ink);font-weight:650" : "";
  return `<span style="border:1px solid var(--line-2);border-radius:999px;padding:2px 9px;${style}">${m.label}</span>`;
}).join(" → ");
const tokens = n => L(`${num(n)} tok`, `${num(n)} token`);
const runOn = L("Keep serving", "持续运行");
const LAB = {
  makeSim, questions, speed: 4, speeds: [1, 2, 4], settle: WINDOW,
  lede: L(`Can you start A without moving anyone else's KV cache? Choose how the server allocates memory and how far to follow A. The close-up uses the talk's ${OWNERS.length} blocks so you can see every slot. The curve records your changes on a simulated L40S serving Llama 3.1 8B.`,
    `不搬别人的 KV cache，能让 A 直接开跑吗？选一种分配方式，再选跟着 A 看到哪一步。放大图沿用讲解里的 ${OWNERS.length} 个块，每个位置都看得见。曲线记录你每次改动后，一张模拟的 L40S 跑 Llama 3.1 8B 的表现。`)
    + `<span style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-top:14px;color:var(--ink-3);font-size:12.5px">${where}</span>`,
  start: L(`<b>Pick a question to predict the next move.</b> Or watch A once through. Run to lets you revisit a stop or choose “${runOn}” for a longer server run.`,
    `<b>选一个问题，先猜下一步。</b>也可以先看完 A 的全过程。用「运行到」回看任一步，或选「${runOn}」看更长时间的服务器曲线。`),
  flowTitle: L("ONE L40S · SERVER COUNTS", "一张 L40S · 服务器统计"),
  controls: [
    { id: "guess", type: "select", value: DEFAULTS.guess, label: L("Prediction", "预测"), short: L("your prediction", "预测"),
      options: [
        ["ask", L("Choose to start…", "选择后开始…")], ...LETTERS.map(letter => [letter, letter]),
        ["skip", L("Skip and run", "跳过，直接运行")]
      ],
      hint: p => p.guess === "ask" && guesses[p.stop] ?
        guesses[p.stop].map((choice, i) => LETTERS[i] + " · " + choice).join("   /   ") :
        L("Pick a question above for a new prediction.", "点上方问题可重新预测。") },
    { id: "alloc", type: "seg", value: DEFAULTS.alloc, label: L("KV allocation", "KV 分配方式"), short: L("allocation", "分配方式"),
      options: [
        ["contig", L("One range", "连续")], ["paged", L("Paged", "分页")]
      ],
      hint: p => L(`Switching replays A and reloads the server in ${fmtT(WB / LOAD)}.`, `切换后重放 A，服务器用 ${fmtT(WB / LOAD)} 重新加载权重。`) },
    { id: "stop", type: "select", value: DEFAULTS.stop, label: L("Run to", "运行到"), short: L("the stop", "停止位置"),
      options: EVENTS.map((event, i) => [i, event]).slice(2).concat([ [LIVE, runOn] ]),
      hint: p => contig(p) ? L("A needs a single gap, so its close-up ends at admission. Switch to Paged to follow it further.",
        "A 需要一段连续空位，放大图停在接纳请求这一步。切到「分页」可以继续看。")
        : L("At a checkpoint, choose a later stop to continue. The workload controls below keep the server running.",
          "到达检查点后，选后面的一步继续。调整下方负载参数，服务器会持续运行。") },
    { id: "rate", type: "range", value: DEFAULTS.rate, label: L("Server arrivals", "服务器到达速率"), short: L("arrivals", "到达速率"),
      steps: [.25, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10], fmt: n => L(`${n} req/s`, `${n} 条/秒`) },
    { id: "prompt", type: "range", value: DEFAULTS.prompt, label: L("Mean prompt", "平均 prompt 长度"), short: L("the mean prompt", "平均 prompt 长度"),
      steps: [250, 500, 1000, 2000, 4000, 8000], fmt: tokens },
    { id: "out", type: "range", value: DEFAULTS.out, label: L("Mean reply", "平均回答长度"), short: L("the mean reply", "平均回答长度"),
      steps: [100, 200, 300, 500, 800, 1200], fmt: tokens },
    { id: "maxout", type: "range", value: DEFAULTS.maxout, label: L("Reply limit", "回答上限"), short: L("the reply limit", "回答上限"),
      steps: [256, 512, 1024, 2048, 4096], fmt: tokens,
      hint: () => L("The limit cuts longer replies short. Lengths apply to new arrivals only.", "回答超过上限就截断。长度设置只影响新到的请求。") }
  ],
  probe: ({ a, stats }) => ({ written: a.written, table: a.table, refs: a.refs, free: a.free, read: a.read,
    slot: a.focus && a.at.slot, serverUsed: stats.used, reserved: stats.held }),
  flow({ stats: s }, p) {
    return {
      ctx: { text: L(`${p.rate}\nreq/s`, `${p.rate}\n条/秒`) },
      sched: { count: s.q },
      prefill: { count: s.prefill },
      kv: { text: pc(s.held / (NB * BLK)) },
      decode: { count: s.running - s.prefill },
      out: { count: s.finished }
    };
  },
  verdict: v => v.result,
  metrics({ stats: s }) {
    return [
      [L("Output tok/s", "每秒输出 token"), fmtN(s.tput), L(`${fmtN(s.demand)} requested`, `需求 ${fmtN(s.demand)}`)],
      [L("Queued", "排队中"), num(s.q), L(`${num(s.running)} running`, `${num(s.running)} 条在跑`)],
      [L("KV allocated", "已分配 KV"), pc(s.held / (NB * BLK)), L(`${num(s.free)} free blocks`, `空闲 ${num(s.free)} 块`)],
      [L("KV with tokens", "已写入 KV"), pc(s.used / (NB * BLK)), L(`${num(s.cut)} cut short`, `截断 ${num(s.cut)} 条`)]
    ];
  },
  formula(p, { stats: s }) {
    const n = admissionTokens(p, p.prompt, p.maxout, 0), k = blocks(n, BLK);
    const reason = contig(p) ? L("prompt + reply limit", "prompt 加回答上限") : L("prompt + first token", "prompt 加首个 token");
    const state = s.down ? L("Reloading weights", "正在重新加载权重") :
      L(`The server holds ${num(s.held)} slots, of which ${num(s.used)} contain tokens.`, `服务器分出 ${num(s.held)} 个位置，其中 ${num(s.used)} 个已存入 token。`);
    return L(`${state}\nAt the mean prompt length, ${reason} = ${num(n)} tokens → ${num(k)} blocks × ${fmtB(BLK * KVTOK)}.\n${num(s.evicted)} preemptions · ${num(s.dropped)} dropped requests`,
      `${state}\n按平均长度算，${reason} = ${num(n)} 个 token → ${num(k)} 块 × ${fmtB(BLK * KVTOK)}。\n抢占 ${num(s.evicted)} 次 · 拒绝 ${num(s.dropped)} 条请求`);
  },
  chart: {
    title: L(`L40S · TOKEN RATES AND KV USE · EVERY ${WINDOW} S`, `L40S · token 速率和 KV 占用 · 每 ${WINDOW} 秒采样`),
    every: WINDOW, span: BEAT * END, rightMax: 100,
    series: [
      { key: "output", label: L("output tok/s", "每秒输出 token"), color: "blue" },
      { key: "incoming", label: L("requested tok/s", "每秒请求的输出 token"), color: "ink-3", dash: true },
      { key: "held", label: L("KV allocated %", "已分配 KV %"), color: "orange", axis: "right" },
      { key: "used", label: L("KV with tokens %", "已写入 KV %"), color: "green", axis: "right", dash: true }
    ],
    sample({ stats: s, peak }) {
      // Retain the peak even when the kit downsamples its history.
      this.max = 4 * niceStep(Math.max(100, peak * 1.05) / 4);
      return { output: s.tput, incoming: s.demand, held: 100 * s.held / (NB * BLK), used: 100 * s.used / (NB * BLK) };
    }
  },
  zoom: {
    height: 354, draw: drawAllocation,
    caption: (p, v) => L(`REQUEST A · ${EVENTS[v.a.step]}`, `请求 A · ${EVENTS[v.a.step]}`),
    note: () => L(`${OWNERS.length} blocks × ${WIDTH} tokens · ${fmtB(WIDTH * KVTOK)} each`,
      `${OWNERS.length} 块 × ${WIDTH} token · 每块 ${fmtB(WIDTH * KVTOK)}`),
    legend: [
      ["orange", L("A’s KV", "A 的 KV")], ["blue", L("lookup outline", "查找路径的边框"), "line"],
      ["fill", L("free or waiting", "空闲或等待")], ["ink-3", L("letters identify requests", "字母表示请求"), "line"]
    ]
  },
  how: [
    [L("Find room for the prompt", "先给 prompt 找位置"),
      L(`The scheduler checks the first request in the queue. The small pool shows why the distinction matters. A needs ${PROMPT} slots, and the free list contains ${address(HOLES)}. The snapshots compare the same request at admission.`,
        `调度器先看队首请求能不能放下。放大图里 A 要 ${PROMPT} 个位置，空闲链表里有 ${address(HOLES)}。下方两张快照对比同一条请求到达时的分配结果。`)],
    [L("Read the block table", "按块表读取"),
      L(`Prefill writes a key and a value for each token in every layer. Count from one in the picture. For token ${QUERY}, skip the first ${WIDTH} positions and look up L${lookup.at.logical}. The kernel reads slot ${lookup.at.slot} in P${lookup.at.physical}.`,
        `prefill 为每个 token 在每层写入一份 key 和 value。图中从 1 开始编号。找 token ${QUERY} 时，跳过前 ${WIDTH} 个位置，查 L${lookup.at.logical}，kernel 就能读到 P${lookup.at.physical} 的第 ${lookup.at.slot} 格。`)],
    [L("Grow during decode", "decode 时按需扩容"),
      L(`Only A can write into its last block. Token ${CAP} fills it, so token ${NEXT} has to wait for a whole block. Other requests keep their original addresses.`,
        `A 的尾块只有 A 能写。token ${CAP} 写满了尾块，token ${NEXT} 就得等一个完整的空块。其他请求都留在原处。`)],
    [L("Wait for the last reader", "等最后一次读取完成"),
      L(`B and C share a read-only prefix. Even after both references disappear, a kernel can still be reading P${SHARED}. A completion event lets the allocator put it back on the free list, so A can append it to the table.`,
        `B 和 C 共用一块只读前缀。两条请求都释放引用后，kernel 仍可能在读 P${SHARED}。收到完成事件，分配器才把它放回空闲链表，A 就能把它接到块表末尾。`)],
    [L("Try a longer run", "看服务器长时间运行"),
      L(`Choose “${runOn}” to keep the L40S running after A stops. The server has ${num(NB)} blocks of ${BLK} tokens. A range reserves the longest allowed reply up front. Paging takes a block when the current one fills. Raise the reply limit and compare how much memory each policy reserves.`,
        `选「${runOn}」，A 停下后 L40S 还会继续跑。服务器有 ${num(NB)} 块，每块放 ${BLK} 个 token。连续分配会预留最长回答的空间，分页则在当前块写满后再拿一块。调高回答上限，看看两种方式各占多少显存。`)],
    [L("Reading the curve", "怎么读曲线"),
      L(`The dashed grey line counts output tokens requested by new arrivals after the reply limit applies. Blue counts tokens produced. Both average up to ${2 * WINDOW} seconds. When output trails demand, check the queue and the gap between allocated and written KV. The gap includes space held for future tokens and unfinished prefill writes.`,
        `灰色虚线是新请求按回答上限截断后的输出需求，蓝线是实际输出，两者都取最近最多 ${2 * WINDOW} 秒的平均值。输出低于需求时，看队列和两条 KV 曲线的间距。间距包括给后续 token 预留的位置和 prefill 还没写完的部分。`)]
  ],
  fine: L(`This is a simulation. The close-up replays the episode's pool with one event every ${BEAT} simulated seconds for readability. Its timing and shared prefix are illustrative. The separate server model uses private blocks and a fixed seed of ${SEED}. The block table follows Kwon et al., “Efficient Memory Management for Large Language Model Serving with PagedAttention” and the vLLM PagedAttention walkthrough. Meta’s Llama 3.1 8B model card and config.json give the model shape. BF16 KV takes 2 × ${LAYERS} layers × ${HEADS} KV heads × ${DIM} × ${BF16} bytes = ${fmtB(KVTOK)} per token. NVIDIA’s L40S datasheet gives ${MEM / GB} GB, ${BW / 1e9} GB/s and ${FLOPS / 1e12} dense BF16 TFLOPS. The KV budget is ${pc(UTIL)} of memory less ${WB / GB} GB of weights and ${ACT / GB} GB for activations. Decode reads weights and active KV at ${pc(BWEFF)} of peak bandwidth. Prefill uses ${pc(MFU)} of peak compute. Each batch adds ${fmtT(OVERHEAD)}. Reloads run at ${LOAD / GB} GB/s. Arrivals are Poisson, prompts vary by half either way and replies are lognormal before truncation. Batches admit up to ${MAXSEQ} requests with a soft prefill budget of ${num(BUDGET)} tokens. The queue drops arrivals at ${num(QCAP)} waiting. Paging keeps ${num(SPARE)} blocks spare at admission and can preempt the newest request for recomputation. Contiguous allocation uses first fit. All server timings are estimates.`,
    `这是模拟。放大图重放讲解中的显存池，为了看清过程，每 ${BEAT} 秒模拟时间演示一步，共享前缀和时间安排都用于举例。服务器单独模拟，每条请求独占自己的块，随机种子固定为 ${SEED}。块表机制参考 Kwon 等人的 PagedAttention 论文《Efficient Memory Management for Large Language Model Serving with PagedAttention》和 vLLM 的 PagedAttention 图解。模型结构取自 Meta 的 Llama 3.1 8B 模型卡和 config.json。BF16 下，每个 token 的 KV 占 2 × ${LAYERS} 层 × ${HEADS} 个 KV 头 × ${DIM} 维 × ${BF16} 字节 = ${fmtB(KVTOK)}。NVIDIA L40S 数据手册给出 ${MEM / GB} GB 显存、${BW / 1e9} GB/s 带宽和 ${FLOPS / 1e12} TFLOPS 的 BF16 稠密算力。取显存的 ${pc(UTIL)}，扣除 ${WB / GB} GB 权重和 ${ACT / GB} GB 激活，剩下的留给 KV。假设 decode 按峰值带宽的 ${pc(BWEFF)} 读取权重和活跃 KV，prefill 用峰值算力的 ${pc(MFU)}。每个 batch 另加 ${fmtT(OVERHEAD)}，重新加载权重按 ${LOAD / GB} GB/s 算。请求按泊松过程到达，prompt 长度上下浮动一半，截断前的回答长度服从对数正态分布。每批最多 ${MAXSEQ} 条请求，prefill 软预算为 ${num(BUDGET)} 个 token。排队达到 ${num(QCAP)} 条后拒绝新请求。分页接纳请求时留出 ${num(SPARE)} 块，必要时抢占最新请求，稍后重算。连续分配采用首次适配。这些参数用于模拟，耗时为估算值。`)
};

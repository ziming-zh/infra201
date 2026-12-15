/* Paged KV allocation: one GPU serving one model, with the KV cache handed out in blocks behind a table or in one
   contiguous range per request, live. Built by scripts/lab.py into episodes/paged-kv-allocation/interactive.html;
   checked headless by scripts/lab_check.py. Model shape: Llama 3.1 8B config.json on Hugging Face; GPU: NVIDIA L40S
   datasheet (48 GB, 864 GB/s, 362 TFLOPS dense BF16). Blocks of 16 tokens: vLLM's default block size. */
const PARAMS = 8.03e9, KVTOK = 2 * 32 * 8 * 128 * 2, WB = PARAMS * 2, MEM = 48 * GB, BW = 864e9, FLOPS = 362e12;
const BLK = 16, BWEFF = 0.8, MFU = 0.5, LOAD = 2 * GB, MAXSEQ = 256, QCAP = 3000, BUDGET = 8192;
const POOL = MEM * 0.9 - WB - 1.5 * GB, NB = Math.floor(POOL / (KVTOK * BLK)), NT = NB * BLK, SPARE = Math.ceil(NB * 0.01);   // KV blocks, token slots, and 1% kept spare for growth
const COL = id => [0, 1, 4][id % 3];   // blue, orange, amber; red marks a reply that was cut off
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pc = x => Math.round(x * 100) + "%";
const contig = p => p.alloc === "contig";
/* the back-of-envelope: tokens one request holds on average while it runs, and what each policy sets aside for it */
function est(p) {
  const avgOut = Math.min(p.out, p.maxout * 0.8), held = p.prompt + avgOut / 2;
  const paged = Math.ceil(held / BLK) * BLK + BLK / 2, resv = Math.ceil((p.prompt + p.maxout) / BLK) * BLK;
  const per = contig(p) ? resv : paged;
  return { held, paged, resv, per, n: Math.min(MAXSEQ, Math.floor(NT / per)), use: held / per };
}

/* the share of natural replies longer than a limit: replies are log-normal around 0.7 × the average, spread 0.8 */
function cutOdds(out, lim) {
  const z = Math.log(lim / (0.7 * out)) / 0.8 / Math.SQRT2, t = 1 / (1 + 0.5 * Math.abs(z));
  const erfc = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z >= 0 ? erfc / 2 : 1 - erfc / 2;
}
function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, mode: p0.alloc, next: 0, queue: [], run: [], recent: [], toks: [], qhist: [], cuts: [], id: 0, readyAt: 0, pre: 0, rej: 0, cut: 0, fin: 0, wait: 0 };
  const owner = new Int32Array(NB).fill(-1), pos = new Int32Array(NB), byId = new Map();   // who holds each block, and which of its blocks it is
  let free = [];   // paged: a stack of free block numbers, so the newest holes are reused first and a request's blocks scatter
  S.owner = owner; S.pos = pos; S.byId = byId;
  const need = r => Math.ceil(Math.max(1, r.P + r.gen + 1) / BLK);
  const reserve = r => Math.ceil((r.P + r.M) / BLK);
  /* a reply's natural length: log-normal around the average you set, cut at the limit when it runs */
  const outLen = m => Math.max(2, Math.round(m * 0.7 * Math.exp(0.8 * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()))));
  function release(r) {
    for (const b of r.blocks) owner[b] = -1;
    if (S.mode !== "contig") for (let i = r.blocks.length - 1; i >= 0; i--) free.push(r.blocks[i]);
    r.blocks = []; byId.delete(r.id);
  }
  /* contiguous: the first run of free blocks long enough, as a first-fit allocator would find it */
  function firstFit(k) {
    let run = 0;
    for (let b = 0; b < NB; b++) { if (owner[b] < 0) { if (++run === k) return b - k + 1; } else run = 0; }
    return -1;
  }
  function gaps() {   // free blocks in all, and the longest free run
    let run = 0, best = 0, n = 0;
    for (let b = 0; b < NB; b++) { if (owner[b] < 0) { n++; if (++run > best) best = run; } else run = 0; }
    return { free: n, best };
  }
  S.gaps = gaps;
  function take(r, k) {   // give r k more blocks, or its whole range at once
    if (S.mode === "contig") { const s = firstFit(k); if (s < 0) return false; for (let b = s; b < s + k; b++) { owner[b] = r.id; pos[b] = r.blocks.length; r.blocks.push(b); } return true; }
    if (free.length < k) return false;
    for (let i = 0; i < k; i++) { const b = free.pop(); owner[b] = r.id; pos[b] = r.blocks.length; r.blocks.push(b); }
    return true;
  }
  function deploy(reload) {
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; release(r); r.redo = r.P + r.gen; r.stage = 1; S.queue.unshift(r); }   // a redeploy drops the running batch back into the queue
    S.run = []; S.mode = S.p.alloc; owner.fill(-1); byId.clear();
    free = []; for (let b = NB - 1; b >= 0; b--) free.push(b);
    if (reload) S.readyAt = S.t + WB / LOAD;
  }
  function arrive() {
    const O = outLen(S.p.out), r = { id: S.id++, arr: S.next, P: Math.max(16, Math.round(S.p.prompt * (0.5 + R()))), O, M: S.p.maxout, gen: 0, blocks: [], stage: 1 };
    r.redo = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    if (S.t < S.readyAt) { S.t = Math.min(target, S.next, S.readyAt); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    if (!S.run.length && !S.queue.length) { S.t = Math.min(target, S.next); return; }
    /* paged: every running request needs room for its next token, and when blocks run out the newest is preempted and recomputed later */
    if (S.mode !== "contig") for (let i = 0; i < S.run.length; i++) {
      const r = S.run[i], k = need(r) - r.blocks.length;
      if (k <= 0) continue;
      while (free.length < k && S.run.length - 1 > i) { const v = S.run.pop(); release(v); v.redo = v.P + v.gen; v.stage = 1; S.queue.unshift(v); S.pre++; }
      if (!take(r, k)) { S.run.splice(i, 1); release(r); r.redo = r.P + r.gen; r.stage = 1; S.queue.unshift(r); S.pre++; i--; }
    }
    /* admit from the head of the queue while its memory fits: paged needs blocks for the prompt anywhere,
       contiguous needs one free range for the prompt and the longest reply allowed */
    const adm = []; let budget = BUDGET; S.headWait = null;
    while (S.queue.length && S.run.length + adm.length < MAXSEQ) {
      const r = S.queue[0], k = S.mode === "contig" ? reserve(r) : Math.ceil((r.redo + 1) / BLK);
      if (adm.length && budget < r.redo) break;
      if (!(S.mode === "contig" ? take(r, k) : free.length - k >= SPARE && take(r, k))) { S.headWait = { r, k }; break; }
      S.queue.shift(); byId.set(r.id, r); budget -= r.redo; adm.push(r); r.stage = 2;
    }
    if (S.headWait && !S.run.length && !adm.length) {   // it can never fit, even in an empty pool
      if (S.headWait.k > NB - (S.mode === "contig" ? 0 : SPARE)) { S.queue.shift(); S.rej++; }
      S.t = Math.min(target, S.next); return;
    }
    if (!S.run.length && !adm.length) { S.t = Math.min(target, S.next); return; }
    let kv = 0; for (const r of S.run) kv += (r.P + r.gen) * KVTOK;
    let tPre = 0; for (const r of adm) tPre += 2 * PARAMS * r.redo / (FLOPS * MFU);
    S.t += (S.run.length ? (WB + kv) / (BW * BWEFF) : 0) + tPre + 3e-4;
    let n = 0;
    for (const r of S.run) { r.gen++; n++; }
    for (const r of adm) { r.gen = Math.max(r.gen, 1); n++; S.run.push(r); }
    S.toks.push([S.t, n]);
    for (let i = S.run.length - 1; i >= 0; i--) {
      const r = S.run[i], cap = Math.min(r.O, r.M);
      if (r.gen >= cap) {
        S.run.splice(i, 1); release(r); S.fin++;
        const cut = r.O > r.M; if (cut) S.cut++;
        S.cuts.push([S.t, cut]); S.recent.push([r.id, cut]);
      }
    }
    if (S.recent.length > 8) S.recent.splice(0, S.recent.length - 8);
  }
  deploy(false);
  S.next = expo(R, S.p.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - Math.max(60, 30 / S.p.rate)) S.qhist.shift();
      while (S.toks.length && S.toks[0][0] < S.t - 5) S.toks.shift();
      while (S.cuts.length && S.cuts[0][0] < S.t - 60) S.cuts.shift();
    },
    set(p, id) {
      S.p = p;
      if (id === "alloc") deploy(true);   // a different allocator means restarting the engine
    },
    view() {
      const p = S.p, t = S.t, g = gaps(), q = S.queue.length;
      let used = 0, held = 0;
      for (const r of S.run) { used += Math.min(r.P + r.gen, r.blocks.length * BLK); held += r.blocks.length; }
      const span = S.toks.length > 1 ? t - S.toks[0][0] : 0; let n = 0; for (const x of S.toks) n += x[1];
      const tput = span > 0 ? n / span : 0, e = est(p), demand = p.rate * Math.min(p.out, p.maxout);
      const qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && t - qh[0][0] >= 20, full = q >= QCAP * .9;
      const growing = full || (q > 8 && (known ? q > qh[0][1] + 2 : tput < .9 * demand));
      const shrinking = !growing && q > 8 && (known ? q < qh[0][1] - 2 : tput > demand);
      let cuts = 0; for (const c of S.cuts) if (c[1]) cuts++;
      const hw = S.headWait, headNeed = hw ? hw.k : 0;
      return { S, e, q, tput, demand, growing, shrinking, used: used / NT, held: held / NB, free: g.free / NB, best: g.best, freeB: g.free, headNeed,
        scattered: !!hw && S.mode === "contig" && g.free >= headNeed && g.best < headNeed, cutFrac: S.cuts.length ? cuts / S.cuts.length : 0, down: t < S.readyAt };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("How should a server hand out KV memory, so that requests fit wherever it's free? One L40S serves Llama 3.1 8B, and every running request keeps its KV cache in one shared pool. Choose between giving each request one unbroken range, sized for the longest reply it might write, and handing out blocks of 16 tokens anywhere, tracked in a block table. Pick a question or change anything on the left, and every change is marked on the curve at the bottom.",
    "KV 显存该怎么分，才能让请求有空就放得进去？一张 L40S 服务 Llama 3.1 8B，所有在跑的请求把 KV cache 放在同一个显存池里。你来选：给每条请求一整段连续的空间，按它最长可能写多长来预留；还是按 16 个 token 一块，哪里空就放哪里，用一张块表记下来。选下面一个问题，或者随意改左边的条件，每次改动都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch the allocator on the left and watch the memory map.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边换一种分配方式，看显存图怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE GPU SERVING LLAMA 3.1 8B", "整个任务 · 一张 GPU 服务 Llama 3.1 8B"),
  enter: "ctx",
  speed: 4,
  settle: p => Math.max(6, 8 / p.rate),
  controls: [
    { id: "alloc", type: "seg", label: L("KV allocator", "KV 分配方式"), short: L("the allocator", "分配方式"), value: "paged", options: [["paged", L("Blocks + table", "分块 + 块表")], ["contig", L("One range each", "每条一整段")]],
      hint: p => contig(p) ? L("Each request gets one unbroken range for its prompt and the longest reply allowed. Changing the allocator redeploys the server.", "每条请求拿一整段连续空间，装下 prompt 和允许的最长回答。换分配方式要重新部署服务。")
        : L(`Blocks of ${BLK} tokens go anywhere, and a request takes one more each time its last block fills. Changing the allocator redeploys the server.`, `每块 ${BLK} 个 token，放哪儿都行，请求的最后一块写满再拿下一块。换分配方式要重新部署服务。`) },
    { id: "maxout", type: "range", label: L("Longest reply allowed", "允许的最长回答"), short: L("the longest reply allowed", "允许的最长回答"), value: 2048, steps: [256, 512, 1024, 2048, 4096], fmt: v => num(v) + " tok",
      hint: p => L(`A reply that would run longer is cut off here. Only new requests see a change.`, `再长的回答会在这里被截断。改动只影响之后到达的请求。`) },
    { id: "rate", type: "range", label: L("Arrivals", "到达速率"), short: L("arrivals", "到达速率"), value: 2, steps: [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10], fmt: v => v + L(" req/s", " 条/秒") },
    { id: "prompt", type: "range", label: L("Prompt length", "Prompt 长度"), short: L("the prompt length", "prompt 长度"), value: 1000, steps: [250, 500, 1000, 2000, 4000, 8000], fmt: v => num(v) + " tok",
      hint: () => L("Each prompt varies by up to half either way.", "每条 prompt 的长度在设定值上下浮动一半以内。") },
    { id: "out", type: "range", label: L("Average reply", "平均回答长度"), short: L("the average reply", "平均回答长度"), value: 300, steps: [100, 200, 300, 500, 800, 1200], fmt: v => num(v) + " tok",
      hint: () => L("Most replies are shorter than average and a few run several times longer.", "多数回答比平均短，少数会长好几倍。") }],
  questions: [
    { k: L("FREE BUT SCATTERED", "有空，但不连续"), q: L("Why do requests wait while part of the KV memory is free?", "KV 显存明明还有空，请求为什么在等？"),
      set: { alloc: "contig", maxout: 4096, rate: 3.5, prompt: 1000, out: 300 }, speed: 4,
      try: L("Each request reserves one range for its prompt and a reply of up to 4,096 tokens. Watch the memory map, where most of every range stays empty and the free gaps between ranges are too short for the next request, while the queue grows. Then switch the allocator to blocks and a table, and watch the two lines on the right axis come together.",
        "每条请求都为 prompt 和最长 4,096 token 的回答预留一整段。看显存图：每一段大半是空的，段与段之间的空隙又放不下下一条请求，队列越排越长。然后把分配方式换成分块加块表，看右轴上的两条线怎样合到一起。"),
      ans: (p, v) => { const c = est(Object.assign({}, p, { alloc: "contig" })), g = est(Object.assign({}, p, { alloc: "paged" }));
        return L(`A request holds about ${num(c.held)} tokens on average while it runs, but a contiguous allocator has to set aside ${num(c.resv)} for it, because the reply might run to ${num(p.maxout)} tokens and the range can't grow later. So only about ${c.n} requests fit in the ${num(NT)} slots, and only about ${pc(c.use)} of what's handed out ever holds a token. The gaps between ranges add to it, since a range only fits in a gap at least as long, so memory can sit free while the next request waits. Blocks of ${BLK} tokens fit in any free slot, and the block table keeps their order, so a request takes only what it has written, about ${num(g.paged)} slots, and about ${g.n} requests could fit. Here the queue drains, and what's handed out and what holds tokens become nearly the same line. Hand out KV memory in small blocks behind a table, so every free block counts wherever it is.`,
          `一条请求运行时平均只占约 ${num(c.held)} 个 token，可连续分配器得给它预留 ${num(c.resv)} 个，因为回答可能长到 ${num(p.maxout)} token，而这段空间之后没法再长。所以 ${num(NT)} 个位置只放得下约 ${c.n} 条请求，分出去的空间只有约 ${pc(c.use)} 真正存着 token。段与段之间的空隙也浪费，因为一段只能放进至少同样长的空隙，于是显存空着，下一条请求却在等。${BLK} 个 token 一块的话，哪个空位都能放，块表记住它们的顺序，请求写了多少就占多少，约 ${num(g.paged)} 个位置，大约能放 ${g.n} 条请求。这里队列被消化掉，分出去的和存着 token 的几乎成了同一条线。KV 显存按小块分配、用块表串起来，空闲的块不管在哪都用得上。`); },
      checks: [{ run: 150, expect: v => v.growing && v.held > .8 && v.used < .5, says: "with one range each, ranges fill memory but under half of it holds tokens, and the queue grows",
        then: { set: { alloc: "paged" }, run: 240, expect: v => !v.growing && v.q < 10 && v.held - v.used < .03 && v.tput > .85 * v.demand, says: "with blocks and a table the queue drains and nearly every block handed out holds tokens" } }] },
    { k: L("RESERVE LESS?", "少预留一点？"), q: L("Can a contiguous allocator just reserve less?", "连续分配，少预留一点不就行了？"),
      set: { alloc: "contig", maxout: 512, rate: 3.5, prompt: 1000, out: 300 }, speed: 4,
      try: L("With room for replies of up to 512 tokens, the server keeps up, but watch the red dots in the reply stage and the last number under the curve, which count the replies cut off at the limit. Raise the limit to 4,096 and watch the queue start to grow. Then switch the allocator to blocks and a table.",
        "回答最长只留 512 token 的位置时，服务跟得上，可看回答那一栏的红点和曲线下最后一个指标，它们是被截断的回答。把上限调到 4,096，看队列怎样开始变长。然后把分配方式换成分块加块表。"),
      ans: (p, v) => { const a = est(Object.assign({}, p, { alloc: "contig", maxout: 512 })), b = est(Object.assign({}, p, { alloc: "contig", maxout: 4096 })), g = est(Object.assign({}, p, { alloc: "paged", maxout: 4096 }));
        return L(`A contiguous range has to be sized before the reply is written, and replies vary a lot. With a limit of 512 tokens each request reserves ${num(a.resv)} slots and about ${a.n} fit, so the server keeps up, but every reply that would have run longer is cut off, which is about ${pc(cutOdds(p.out, 512))} of them here. With 4,096 almost no reply is cut, but each request reserves ${num(b.resv)} slots, only about ${b.n} fit, and the queue grows. So the guess trades memory against cut-off replies, and no single limit wins both. Blocks don't need the guess, because a request takes one more block only when its last one fills. With the 4,096 limit it holds about ${num(g.paged)} slots on average, so the queue drains and replies run to their natural length.`,
          `连续空间得在回答写出来之前就定好大小，而回答长短差得很远。上限 512 token 时，每条请求预留 ${num(a.resv)} 个位置，约能放 ${a.n} 条，服务跟得上，可凡是本该更长的回答都被截断了，这里约占 ${pc(cutOdds(p.out, 512))}。上限 4,096 时几乎没有回答被截断，但每条请求要预留 ${num(b.resv)} 个位置，只放得下约 ${b.n} 条，队列越排越长。所以这个预估是在显存和截断之间二选一，哪个上限都两头顾不全。分块就不用猜，最后一块写满才再拿一块。上限 4,096 时一条请求平均只占约 ${num(g.paged)} 个位置，队列被消化掉，回答也能写到它本来的长度。`); },
      checks: [{ run: 150, expect: v => !v.growing && v.q < 10 && v.cutFrac > .07, says: "with a 512-token limit one range each keeps up, but replies are cut off",
        then: { set: { maxout: 4096 }, run: 240, expect: v => v.growing && v.cutFrac < .04, says: "with 4,096 almost no reply is cut, but the queue grows",
          then: { set: { alloc: "paged" }, run: 300, expect: v => !v.growing && v.q < 10 && v.cutFrac < .03, says: "with blocks and a table the queue drains and replies run to their natural length" } } }] }],
  probe: (v, p) => ({ queue: v.q, running: v.S.run.length, tput: Math.round(v.tput), demand: Math.round(v.demand), tokens: pc(v.used), held: pc(v.held), free: pc(v.free), gap: v.best, head: v.headNeed, cut: pc(v.cutFrac), pre: v.S.pre }),
  flow(v, p) {
    const S = v.S, col = r => [r.id, COL(r.id)];
    return {
      ctx: { text: v.down ? L("redeploying", "重新部署") : L(`${p.rate} req/s\n~${num(p.prompt)} tok`, `${p.rate} 条/秒\n约 ${num(p.prompt)} tok`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: v.q },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col) },
      kv: { gauge: v.used, gaugeLabel: L("tokens ", "存 token ") + pc(v.used) },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.recent.map(([id, cut]) => [id, cut ? 3 : 2]), text: "\n\n" + fmtN(v.tput) + " tok/s" }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (v.down) return { head: L("Redeploying with the new allocator", "换上新的分配方式重新部署"), cls: "warn", hot: "kv",
      text: L(`The server is loading ${(WB / GB).toFixed(0)} GB of weights, so nothing runs and new requests queue up.`, `服务在加载 ${(WB / GB).toFixed(0)} GB 权重，什么都不跑，新请求只能排队。`) };
    if (S.readyAt > 0 && S.t - S.readyAt < 20 && v.q > 3) return { head: L("Back up, re-running the backlog", "恢复服务，补跑积压的请求"), cls: "warn", hot: "prefill",
      text: L("The requests that waited through the redeploy all need prefill again, so for a while the GPU spends most steps on prompts.", "重新部署期间积下的请求都要重新 prefill，所以有一阵子 GPU 大部分时间花在读提示上。") };
    if (v.growing && contig(p) && (S.headWait || v.held > .8)) return { head: L("Reservations keep requests out", "预留的空间把请求挡在外面"), cls: "bad", hot: "kv",
      text: v.scattered ? L(`${pc(v.free)} of memory is free, but the longest gap holds ${num(v.best * BLK)} tokens and the next request needs ${num(v.headNeed * BLK)} in one piece.`, `显存有 ${pc(v.free)} 空着，可最长的空隙只放得下 ${num(v.best * BLK)} 个 token，下一条请求要一整段 ${num(v.headNeed * BLK)} 个。`)
        : L(`Ranges sized for the longest reply take ${pc(v.held)} of memory, but only ${pc(v.used)} holds tokens, so the next request finds no room.`, `按最长回答预留的空间占了 ${pc(v.held)} 的显存，真正存着 token 的只有 ${pc(v.used)}，下一条请求找不到地方。`) };
    if (v.growing && (S.headWait || v.used > .9)) return { head: L("KV cache full, requests wait", "KV cache 满了，请求在等"), cls: "bad", hot: "kv",
      text: L(`Blocks holding tokens fill ${pc(v.used)} of memory, so new requests wait${S.pre ? `, and ${S.pre} have been preempted so far` : ""}.`, `存着 token 的块占了 ${pc(v.used)} 的显存，新请求只能等${S.pre ? `，到目前为止有 ${S.pre} 条被抢占` : ""}。`) };
    if (v.growing) return { head: L("The GPU can't keep up", "GPU 算不过来"), cls: "bad", hot: "decode",
      text: L("There's memory to spare, but each step takes too long, so requests arrive faster than they finish.", "显存还有空，但每一步太慢，请求来得比做完得快。") };
    if (v.shrinking) return { head: L("Catching up", "正在消化积压"), cls: "warn", hot: "sched",
      text: L("Tokens come out faster than demand, so the GPU is working through the requests that piled up.", "输出比需求快，GPU 正在处理之前积下的请求。") };
    if (v.cutFrac > .04) return { head: L("Replies cut off at the limit", "回答被上限截断"), cls: "warn", hot: "out",
      text: L(`${pc(v.cutFrac)} of replies ran into the ${num(p.maxout)}-token limit and were cut off.`, `${pc(v.cutFrac)} 的回答碰到 ${num(p.maxout)} token 的上限，被截断了。`) };
    return { head: L("Keeping up", "跟得上"), cls: "good",
      text: contig(p) ? L(`Every request starts soon after it arrives, though only ${pc(v.used)} of memory holds tokens and ${pc(v.held)} is handed out.`, `每条请求来了很快就能开始，只是存着 token 的只有 ${pc(v.used)}，分出去的却有 ${pc(v.held)}。`)
        : L("Every request starts soon after it arrives, and every block handed out holds tokens, except the tail of each request's last block.", "每条请求来了很快就能开始，分出去的块都存着 token，只有每条请求最后一块的尾巴空着。") };
  },
  metrics(v, p) {
    const S = v.S, e = v.e, hw = S.headWait;
    return [
      [L("Running together", "同时在跑"), S.run.length, L(`about ${e.n} fit at these lengths`, `按这些长度约放得下 ${e.n} 条`)],
      [L("KV memory holding tokens", "存着 token 的 KV 显存"), pc(v.used), L(`${pc(v.held)} handed out · ${pc(v.free)} free`, `分出去 ${pc(v.held)} · 空闲 ${pc(v.free)}`)],
      contig(p) ? [L("Longest free gap", "最长的空隙"), num(v.best * BLK) + " tok", hw ? L(`next request needs ${num(hw.k * BLK)}`, `下一条要连续 ${num(hw.k * BLK)}`) : L("nobody waiting for room", "没有请求在等空间")]
        : [L("Free blocks", "空闲块"), num(v.freeB), (hw ? L(`next needs ${num(hw.k)} from anywhere`, `下一条要 ${num(hw.k)} 块，在哪都行`) : L("any of them fits anyone", "谁都能用")) + (S.pre ? L(` · ${S.pre} preempted`, ` · 抢占 ${S.pre}`) : "")],
      [L("Output tokens per second", "每秒输出 token"), fmtN(v.tput), L(`demand ${fmtN(v.demand)}`, `需求 ${fmtN(v.demand)}`) + (v.cutFrac > 0 ? L(` · ${pc(v.cutFrac)} cut off`, ` · ${pc(v.cutFrac)} 被截断`) : "")]];
  },
  formula(p, v) {
    const c = est(Object.assign({}, p, { alloc: "contig" })), g = est(Object.assign({}, p, { alloc: "paged" }));
    return L(`KV pool = 48 GB × 90% − 16 GB weights − 1.5 GB = ${(POOL / GB).toFixed(1)} GB = ${num(NB)} blocks of ${BLK} tokens × 128 KiB
a running request holds about ${num(p.prompt)} prompt + half its reply ≈ ${num(c.held)} tokens
one range each: ${num(p.prompt)} + ${num(p.maxout)} = ${num(c.resv)} slots reserved → about ${c.n} requests, ${pc(c.use)} of it tokens
blocks + table: ${num(g.paged / BLK)} blocks ≈ ${num(g.paged)} slots → about ${g.n} requests`,
      `KV 池 = 48 GB × 90% − 16 GB 权重 − 1.5 GB = ${(POOL / GB).toFixed(1)} GB = ${num(NB)} 块，每块 ${BLK} 个 token × 128 KiB
一条在跑的请求约占 ${num(p.prompt)} 个 prompt token + 一半回答 ≈ ${num(c.held)} 个
每条一整段：${num(p.prompt)} + ${num(p.maxout)} = 预留 ${num(c.resv)} 个位置 → 约 ${c.n} 条请求，其中 ${pc(c.use)} 存着 token
分块 + 块表：${num(g.paged / BLK)} 块 ≈ ${num(g.paged)} 个位置 → 约 ${g.n} 条请求`);
  },
  chart: {
    title: L("OUTPUT TOKENS PER SECOND, AND WHERE THE KV MEMORY GOES", "每秒输出 token，以及 KV 显存的去向"), every: 0.5, span: 120, min: 100,
    series: [
      { key: "tput", label: L("output tokens per second", "每秒输出 token"), color: "blue" },
      { key: "demand", label: L("demand: arrivals × average reply", "需求：到达速率 × 平均回答长度"), color: "ink-3", dash: true },
      { key: "held", label: L("% of KV memory handed out", "分出去的 KV 显存 %"), color: "orange", axis: "right" },
      { key: "used", label: L("% of KV memory holding tokens", "存着 token 的 KV 显存 %"), color: "green", axis: "right" }],
    sample: (v, p) => ({ tput: v.tput, demand: v.demand, held: v.held * 100, used: v.used * 100 })
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE KV CACHE · EVERY BLOCK OF THE POOL", "放大 KV cache · 池里的每一块"),
    note: () => L(`${num(NB)} blocks of ${BLK} tokens · ${(POOL / GB).toFixed(1)} GB`, `${num(NB)} 块 × ${BLK} token · ${(POOL / GB).toFixed(1)} GB`),
    legend: [["blue", L("tokens, one color per request", "token，每条请求一种颜色")], ["blue-soft", L("handed out, still empty", "分出去了，还空着")], ["fill", L("free", "空闲")],
      ["red", L("what the next request needs", "下一条请求要的空间"), "line"], ["green", L("the longest free gap", "最长的空隙"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, foot = 34, cell = small ? 6 : 8, cols = Math.floor(w / cell), rows = Math.floor((h - foot) / cell), N = cols * rows, per = NB / N;
      const owner = S.owner, pos = S.pos, byId = S.byId;
      for (let i = 0; i < N; i++) {
        const lo = Math.floor(i * per), hi = Math.max(lo + 1, Math.floor((i + 1) * per));
        let own = -1, held = 0, tok = 0;
        for (let b = lo; b < hi && b < NB; b++) {
          const o = owner[b]; if (o < 0) continue;
          held++; const r = byId.get(o); if (own < 0) own = o;
          if (r) tok += clamp(r.P + r.gen - pos[b] * BLK, 0, BLK) / BLK;
        }
        const x = (i % cols) * cell, y = Math.floor(i / cols) * cell, n = hi - lo;
        if (!held) { g.globalAlpha = 1; g.fillStyle = C.fill; }
        else { g.fillStyle = C.req[COL(own)]; g.globalAlpha = tok > 0 ? .4 + .6 * tok / n : .16; }
        g.fillRect(x, y, cell - 1.5, cell - 1.5);
      }
      g.globalAlpha = 1;
      /* under the map: what the next request needs, against the free space as it lies */
      const y0 = rows * cell + 4, sc = w / NB, hw = S.headWait;
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left";
      if (hw) {
        g.fillStyle = C.red; g.fillRect(0, y0, Math.max(2, Math.min(w, hw.k * sc)), 5);
        if (contig(p)) { g.fillStyle = C.green; g.fillRect(0, y0 + 8, Math.max(2, v.best * sc), 5); }
        g.fillStyle = C.ink2;
        const t = contig(p) ? L(`next request needs ${num(hw.k * BLK)} tokens in one piece · longest gap ${num(v.best * BLK)} · free in all ${num(v.freeB * BLK)}`, `下一条要一整段 ${num(hw.k * BLK)} token · 最长空隙 ${num(v.best * BLK)} · 空闲合计 ${num(v.freeB * BLK)}`)
          : L(`next request needs ${num(hw.k)} blocks from anywhere · ${num(v.freeB)} free`, `下一条要 ${num(hw.k)} 块，在哪都行 · 空闲 ${num(v.freeB)} 块`);
        g.fillText(K.clip(g, t, w), 0, h - 2);
      } else { g.fillStyle = C.ink3; g.fillText(K.clip(g, L("nobody is waiting for memory", "没有请求在等显存"), w), 0, h - 2); }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, rows * cell / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Redeploying with ${contig(p) ? "one range per request" : "blocks and a table"} · ${fmtT(S.readyAt - S.t)} left`, `换成${contig(p) ? "每条一整段" : "分块加块表"}重新部署 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, rows * cell / 2 + 5);
      }
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests come in at random times, on average at the rate you set. Prompts vary by up to half either way, and replies vary a lot more. Most are shorter than the average and a few run several times longer, up to the limit you allow.", "请求在随机的时刻到来，平均速率就是你设的值。prompt 长度在设定值上下浮动一半以内，回答的长短差得更多：多数比平均短，少数会长好几倍，最长到你允许的上限。")],
    [L("They wait for KV memory", "它们等 KV 显存"), L("The scheduler takes the request at the head of the queue when its memory fits. With one range each, that means one free stretch long enough for the prompt and the longest reply allowed. With blocks, it means enough free blocks for the prompt, wherever they are.", "队首的请求放得下，调度器才把它拿走。每条一整段时，要有一段连续的空闲，装得下 prompt 和允许的最长回答；分块时，只要空闲块加起来够装 prompt，在哪都行。")],
    [L("Prefill fills the first blocks", "Prefill 填满前几块"), L("Prefill writes a key and a value for every prompt token into the request's memory. With blocks, the block table lists which physical blocks hold its tokens, in order, so the kernel finds token 37 in the table's third entry, slot 5.", "prefill 把每个 prompt token 的 key 和 value 写进这条请求的空间。分块时，块表按顺序记下哪些物理块存着它的 token，kernel 要找第 37 个 token，就去表里第三项的第 5 个位置。")],
    [L("Decode grows each request", "Decode 让请求一点点变长"), L("Every step adds one token to every running request. A range already has room for it. A request on blocks takes one more from the free list each time its last block fills, and if none is left the newest request is preempted and recomputed later.", "每一步给每条在跑的请求加一个 token。一整段的已经留好了位置；分块的请求最后一块写满，就从空闲链表再拿一块，一块都不剩时，最新的那条请求被抢占，之后重算。")],
    [L("Finishing frees the memory", "结束时释放显存"), L("When a reply ends, at its natural length or at the limit, its range or blocks go back to the pool. Ranges leave gaps of every size between the ones still running, but a freed block is as good as any other.", "回答写完，不管是写到本来的长度还是撞上上限，它的那段空间或那些块都还回池里。一整段一整段地还，会在还在跑的段之间留下大大小小的空隙；还回来的块却和别的块一样好用。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many tokens the GPU puts out each second, and the dashed line is how many your traffic asks for. On the right axis, orange is the share of KV memory handed out and green the share that holds tokens, so the space between them is memory set aside and never used. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.", "蓝线是 GPU 每秒实际输出多少 token，虚线是流量要求多少。右轴上，橙线是分出去的 KV 显存占比，绿线是存着 token 的占比，两线之间的距离就是预留了却没用上的显存。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser. One L40S serves Llama 3.1 8B in BF16, with 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 from NVIDIA's datasheet, and 128 KiB of KV per token from the model's config.json on Hugging Face, which has 32 layers and 8 KV heads of 128. The KV cache gets 90% of memory minus the weights and 1.5 GB for activations, cut into blocks of 16 tokens, which is vLLM's default. A decode step reads all the weights and every running request's KV cache at 80% of peak bandwidth, prefill runs at half of peak compute, and at most 256 requests run together. One range each is a first-fit allocator over the same blocks that reserves the prompt and the longest reply allowed in one piece, the way early serving systems reserved the maximum length up front. With blocks, a request is admitted when free blocks cover its prompt with 1% to spare, and when blocks run out the newest request is preempted and recomputed, as vLLM does by default. Replies follow a log-normal spread around the average you set. Changing the allocator redeploys the server and reloads the weights at 2 GB per second. Nothing here shares blocks between requests, so there are no reference counts, and since steps run one after another no GPU read is still in flight when a block is freed. Engines that share prefix blocks or overlap scheduling with the GPU have to wait for both before they reuse a block.",
    "这是一个近似模型，在浏览器里实时运行。一张 L40S 以 BF16 服务 Llama 3.1 8B：48 GB 显存、864 GB/s 带宽和 362 TFLOPS BF16 稠密算力取自 NVIDIA 数据手册；每个 token 128 KiB 的 KV 取自模型在 Hugging Face 上的 config.json（32 层、8 个 128 维的 KV 头）。KV cache 得到 90% 显存减去权重和 1.5 GB 激活，切成每块 16 个 token，这是 vLLM 的默认值。每步 decode 按峰值带宽的 80% 读完全部权重和所有在跑请求的 KV cache，prefill 按峰值算力的一半计算，最多 256 条请求一起跑。“每条一整段”是在同样这些块上做首次适配（first-fit），一次预留 prompt 加允许的最长回答，就像早期推理系统那样先按最大长度预留。分块时，空闲块够装下 prompt、还剩 1% 余量才接纳请求；块用完时抢占最新的请求、之后重算，这是 vLLM 的默认做法。回答长度围绕你设的平均值呈对数正态分布。换分配方式会重新部署服务，按每秒 2 GB 重新加载权重。这里请求之间不共享块，所以没有引用计数；各步依次执行，释放块时也没有还在进行的 GPU 读取。共享前缀块、或让调度与 GPU 重叠执行的引擎，回收一个块之前这两样都得等。")
};

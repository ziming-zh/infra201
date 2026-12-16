/* GPU memory fragmentation, as an investigation: an out-of-memory error with 4 GiB free in PyTorch's cache.
   Built by scripts/lab.py into episodes/allocator-fragmentation/interactive.html; walked headless by scripts/case_check.py.
   The setting is the episode's: a 24 GiB GPU, 2 GiB outside PyTorch's allocator (CUDA context, communication buffers),
   16 GiB of weights, gradients and optimizer state in their own segments, and one 6 GiB segment kept from a warm-up pass.
   Every layout, counter and replay result comes from one small model of the caching allocator below: best fit,
   splitting, merging free neighbours in the same segment, a new segment from the driver when it has room, one retry
   that returns fully free segments, the max_split_size_mb rule, and expandable segments as unmapping free pages and
   mapping the request next to the rest. Block sizes, step times and the cost of a retry are made up for the case. */
const GM = 1024, CAPG = 24 * GM, OUTSIDE = 2 * GM, PERSIST = 16 * GM, SEG = 6 * GM;   // MiB
const PFS = 2 * GM, ACTS = 2 * GM, SCRS = 3 * GM, LOGS = 1 * GM, CHUNKS = 2 * GM, SPLITCAP = 512, NSTEPS = 50;
const STEPT = 1.2, RETRYT = 0.25, CHUNKT = 0.05;   // seconds
const g2 = m => (m / GM).toFixed(2);
const code = s => `<code>${s}</code>`;
const KIND = { pf: "orange", act: "blue", log: "red", scr: "green" };
const KNAME = { pf: L("prefetch", "预取"), act: L("activations", "激活值"), log: L("logits", "logits"), scr: L("scratch", "临时空间") };
const PH = { warm: L("warm-up", "预热"), fwd: L("forward", "前向"), bwd: L("backward", "反向"), opt: L("optimizer", "优化器") };

/* the caching allocator, replayed over the same steps in the same order */
function simulate(k, fix) {
  const o = { exp: fix === "expand", cap: fix === "split" ? SPLITCAP : 0 };
  const segs = [], ev = [], at = { inact: [], largest: [] };
  let driver = CAPG - OUTSIDE - PERSIST, retries = 0, sid = 0, maxAlloc = 0, fail = 0, step = 0, ph = "warm";
  const newSeg = size => { const s = { id: ++sid, size, blocks: [{ off: 0, size, tag: null }] }; segs.push(s); driver -= size; return s; };
  const live = () => segs.reduce((a, s) => a + s.blocks.reduce((b, x) => b + (x.tag ? x.size : 0), 0), 0);
  const mapped = () => segs.reduce((a, s) => a + s.blocks.reduce((b, x) => b + (x.gap ? 0 : x.size), 0), 0);
  const largest = () => Math.max(0, ...segs.flatMap(s => s.blocks.filter(b => !b.tag && !b.gap).map(b => b.size)));
  const inactive = () => segs.filter(s => s.blocks.some(b => b.tag)).reduce((a, s) => a + s.blocks.reduce((b, x) => b + (!x.tag && !x.gap ? x.size : 0), 0), 0);
  const capOK = (bs, rs) => !o.cap || (rs < o.cap ? bs < o.cap : bs < rs + 20);   // PyTorch: blocks above the cap are never split
  function merge(s) {
    for (let i = 0; i < s.blocks.length - 1;) { const a = s.blocks[i], b = s.blocks[i + 1]; if (!a.tag && !b.tag && !!a.gap === !!b.gap) { a.size += b.size; s.blocks.splice(i + 1, 1); } else i++; }
    while (s.exp && s.blocks.length > 1 && s.blocks[s.blocks.length - 1].gap) { s.size -= s.blocks.pop().size; }   // trailing unmapped space shrinks the range
  }
  function place(s, b, size, tag, kind) {
    if (b.size > size) s.blocks.splice(s.blocks.indexOf(b) + 1, 0, { off: b.off + size, size: b.size - size, tag: null, gap: b.gap });
    Object.assign(b, { size, tag, kind, gap: false, born: step, ph });
  }
  function releaseCached() {   // what a retry and empty_cache() do: return fully free segments, unmap free pages of an expandable one
    for (const s of [...segs]) {
      if (s.exp) { for (const b of s.blocks) if (!b.tag && !b.gap) { b.gap = true; driver += b.size; } merge(s); }
      else if (!s.blocks.some(b => b.tag)) { segs.splice(segs.indexOf(s), 1); driver += s.size; }
    }
  }
  function alloc(size, tag, kind) {
    const pick = () => { let best = null; for (const s of segs) for (const b of s.blocks) if (!b.tag && !b.gap && b.size >= size && capOK(b.size, size) && (!best || b.size < best[1].size)) best = [s, b]; return best; };
    const grow = () => {
      if (o.exp) {   // map the request into unmapped space of the expandable segment, at the end if need be
        const s = segs.find(x => x.exp); if (driver < size) return false;
        const gp = s.blocks.find(b => b.gap && b.size >= size);
        if (gp) place(s, gp, size, tag, kind); else { s.blocks.push({ off: s.size, size: 0 }); s.size += size; place(s, s.blocks[s.blocks.length - 1], size, tag, kind); }
        driver -= size; return true;
      }
      if (driver < size) return false;
      const s = newSeg(size); place(s, s.blocks[0], size, tag, kind); return true;
    };
    let b = pick(), ok = true;
    if (b) place(b[0], b[1], size, tag, kind);
    else if (!grow()) { retries++; releaseCached(); b = pick(); if (b) place(b[0], b[1], size, tag, kind); else ok = grow(); }
    maxAlloc = Math.max(maxAlloc, PERSIST + live());
    note("alloc", tag, kind, size, ok);
    return ok;
  }
  function free(tag) { for (const s of segs) { const b = s.blocks.find(x => x.tag === tag); if (b) { const kind = b.kind, size = b.size; b.tag = null; b.kind = null; merge(s); note("free", tag, kind, size, true); return; } } }
  function note(op, tag, kind, size, ok) {
    ev.push({ step, ph, op, tag, kind, size, ok, alloc: PERSIST + live(), res: PERSIST + mapped(), driver, largest: largest(), inact: inactive(), retries,
      segs: segs.map(s => ({ id: s.id, size: s.size, exp: s.exp, blocks: s.blocks.map(b => ({ ...b })) })) });
  }
  const s1 = newSeg(SEG); s1.exp = o.exp;
  if (k === "prefetch") { alloc(PFS, "pf1", "pf"); }
  const scratch = () => { const size = fix === "chunk" ? CHUNKS : SCRS; at.inact.push(inactive()); at.largest.push(largest()); const ok = alloc(size, "scr", "scr"); if (ok) free("scr"); return ok; };
  for (step = 1; step <= NSTEPS && !fail; step++) {
    ph = "fwd";
    if (!alloc(ACTS, "act" + step, "act")) { fail = step; break; }
    if (k === "leak" && !alloc(LOGS, "log" + step, "log")) { fail = step; break; }
    if (k === "prefetch" && fix !== "late" && !alloc(PFS, "pf" + (step + 1), "pf")) { fail = step; break; }
    if (k === "prefetch") free("pf" + step);
    ph = "bwd";
    free("act" + step);
    if (fix === "empty") releaseCached();
    if (!scratch()) { fail = step; break; }
    ph = "opt";
    if (k === "leak" && fix === "item") free("log" + step);
    if (k === "prefetch" && fix === "late" && !alloc(PFS, "pf" + (step + 1), "pf")) { fail = step; break; }
  }
  const last = fail || NSTEPS, from = Math.max(0, ev.findIndex(e => e.step >= last - 2));
  const steps = fail || NSTEPS, time = STEPT + (fix === "chunk" ? CHUNKT : 0) + RETRYT * retries / steps;
  return { k, fix, fail, retries, maxAlloc, time, ev: ev.slice(from), at, final: ev[ev.length - 1] };
}

const BASE = { prefetch: simulate("prefetch", "none"), leak: simulate("leak", "none") };
const FIXES = [["late", L("Prefetch the next batch after backward", "反向传播之后再预取下一个 batch")], ["chunk", L("Do the 3 GiB of scratch work in 2 GiB chunks", "把 3 GiB 的临时计算拆成 2 GiB 一块做")],
  ["item", L("Log loss.item(), not the loss tensor", "记录 loss.item()，不存 loss 张量")], ["expand", L("Turn on expandable segments", "打开 expandable segments")],
  ["empty", L("Call empty_cache() before backward", "反向传播前调用 empty_cache()")], ["split", L("Set max_split_size_mb to 512", "把 max_split_size_mb 设成 512")]];
const fixName = f => FIXES.find(x => x[0] === f)[1];
const stepName = n => n ? L(`step ${n}`, `第 ${n} 步`) : PH.warm;
const where = (S, i) => { const e = S.view.ev[i]; return e ? (e.step ? stepName(e.step) + " · " + PH[e.ph] : PH.warm) : ""; };
const what = e => e.op === "alloc" ? (e.ok ? L(`allocates ${g2(e.size)} GiB of ${KNAME[e.kind]}`, `分配 ${g2(e.size)} GiB ${KNAME[e.kind]}`) : L(`asks for ${g2(e.size)} GiB of ${KNAME[e.kind]} and fails`, `申请 ${g2(e.size)} GiB ${KNAME[e.kind]}，失败`)) : L(`frees ${g2(e.size)} GiB of ${KNAME[e.kind]}`, `释放 ${g2(e.size)} GiB ${KNAME[e.kind]}`);
const BY = {
  pf: (b, k) => [L(`data_loader.py · prefetch of batch ${b.tag.slice(2)}`, `data_loader.py · 预取第 ${b.tag.slice(2)} 个 batch`), L("waits to be the next batch", "等着当下一个 batch")],
  act: () => [L("model.py · activations saved for backward", "model.py · 为反向保存的激活值"), L("freed during backward", "反向时释放")],
  log: (b, k, S) => [L(`model.py · logits of step ${b.tag.slice(3)}`, `model.py · 第 ${b.tag.slice(3)} 步的 logits`), S.view.fix === "item" ? L("freed after the step", "这一步结束后释放") : `<span class="hl">${L("still referenced by train.py:41, total_loss += loss", "仍被 train.py:41 的 total_loss += loss 引用")}</span>`],
  scr: () => [L("attention.py · scratch for the fused kernel", "attention.py · 融合 kernel 的临时空间"), L("freed right after the kernel", "kernel 跑完立刻释放")],
};

const CASE = {
  lede: L("An out-of-memory error with memory to spare. Work down the checklist on the left in order, with the tools an engineer would use, the memory counters, an allocation snapshot and replays of the same steps. Each step opens only when the one before it passes. The two cases end in the same error for different reasons.",
    "显存明明还有空余，却报了显存不足。按左边的清单一步步往下做，用工程师真正会用的工具：显存计数、分配快照、同样步骤的重放。上一步过关，下一步才打开。两个案例报的是同一个错，原因却不一样。"),
  symptom: L(`<b>Simulated case · step 2 of a training run</b><br><span class="mono" style="font-size:13px">torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 3.00 GiB. GPU 0 has a total capacity of 24.00 GiB of which 0 bytes is free. Of the allocated memory 18.00 GiB is allocated by PyTorch, and 4.00 GiB is reserved by PyTorch but unallocated. If reserved but unallocated memory is large try setting PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True to avoid fragmentation.</span>`,
    `<b>模拟案例 · 训练的第 2 步</b><br><span class="mono" style="font-size:13px">torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 3.00 GiB. GPU 0 has a total capacity of 24.00 GiB of which 0 bytes is free. Of the allocated memory 18.00 GiB is allocated by PyTorch, and 4.00 GiB is reserved by PyTorch but unallocated. If reserved but unallocated memory is large try setting PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True to avoid fragmentation.</span>`),
  cases: [
    { k: "prefetch", name: L("Case 1", "案例 1"), found: L("a prefetch buffer splits the cache", "预取缓冲区把缓存隔断了") },
    { k: "leak", name: L("Case 2", "案例 2"), found: L("old logits are never freed", "旧的 logits 一直没释放") },
  ],
  start: k => { const v = BASE[k]; return { k, n: 0, view: v, snap: false, cursor: v.ev.length - 1, fixes: [] }; },

  steps: [
    {
      k: "free", short: L("Readings", "读数"),
      title: L("How much memory can this request use?", "这次申请能用的显存有多少？"),
      why: L("Several numbers describe GPU memory, and they're read at different times and count different things. Only readings from the same moment can be subtracted.", "描述显存的数字有好几个，读的时刻不同，算的东西也不同。只有同一时刻的读数才能相减。"),
      picks: [{ id: "how", label: L("Subtract", "怎么减"), value: "peaks",
        opts: [["peaks", L("Peak reserved minus peak allocated", "reserved 峰值减 allocated 峰值")], ["device", L("The GPU's total minus allocated", "GPU 总量减 allocated")], ["now", L("Reserved minus allocated, both read at the error", "都在报错那一刻读，reserved 减 allocated")]] }],
      act: L("Work it out", "算一下"),
      run(S, p) {
        const f = BASE[S.k].final;
        if (p.how === "now") return { cls: "good", pass: true, head: L(`${g2(f.res - f.alloc)} GiB, all inside PyTorch's cache`, `${g2(f.res - f.alloc)} GiB，全在 PyTorch 的缓存里`),
          text: L(`${g2(f.res)} reserved minus ${g2(f.alloc)} allocated, both read at the error. The driver has 24 − 2 − ${g2(f.res)} = ${g2(f.driver)} left, so the 3 GiB request has to come out of those free GiB in the cache.`, `报错那一刻，reserved ${g2(f.res)} 减 allocated ${g2(f.alloc)}。驱动那边只剩 24 − 2 − ${g2(f.res)} = ${g2(f.driver)}，所以这 3 GiB 只能从缓存里的空闲显存出。`) };
        if (p.how === "peaks") return { cls: "bad", head: L(`${g2(f.res - BASE[S.k].maxAlloc)} GiB, from two different moments`, `${g2(f.res - BASE[S.k].maxAlloc)} GiB，两个数来自不同时刻`),
          text: L(`Allocated peaked at ${g2(BASE[S.k].maxAlloc)} GiB earlier in the run. A peak is the most ever held since the counters were reset, not what's held now.`, `allocated 的峰值 ${g2(BASE[S.k].maxAlloc)} GiB 出现在更早的时候。峰值是计数清零以来的最大值，不是现在占着多少。`) };
        return { cls: "bad", head: L(`${g2(CAPG - f.alloc)} GiB, but 2 of them aren't PyTorch's`, `${g2(CAPG - f.alloc)} GiB，但其中 2 GiB 不归 PyTorch 管`),
          text: L("The GPU's total also covers 2 GiB outside PyTorch's cache, the CUDA context and the communication library's buffers. PyTorch can't hand those out.", "GPU 总量里还有 2 GiB 在 PyTorch 的缓存之外，是 CUDA context 和通信库的缓冲区，PyTorch 分配不了。") };
      }
    },
    {
      k: "snap", short: L("Snapshot", "快照"),
      title: L("Where are those free GiB?", "这些空闲显存在哪？"),
      why: L("The totals don't say how the free memory is laid out, and a request has to fit in one unbroken free block. Look before you change anything.", "总数说明不了空闲显存是怎么分布的，而一次申请必须放进一整块连续的空闲块。先看清楚，再动手改。"),
      picks: [{ id: "do", label: L("Next", "下一步做什么"), value: "expand",
        opts: [["expand", L("Do what the error suggests, turn on expandable segments and rerun", "照报错的提示，打开 expandable segments 再跑")], ["empty", L("Call empty_cache() and rerun", "调用 empty_cache() 再跑")], ["snap", L("Record the allocation history and dump a snapshot at the error", "记录分配历史，在报错时导出快照")]] }],
      act: L("Do it", "执行"),
      run(S, p) {
        if (p.do === "snap") {
          S.snap = true; S.view = BASE[S.k]; S.cursor = S.view.ev.length - 1;
          const f = S.view.final;
          return { cls: "good", pass: true, head: L(`The largest free block is ${g2(f.largest)} GiB`, `最大的空闲块只有 ${g2(f.largest)} GiB`),
            text: L(`The free GiB sit in separate blocks with live memory between them, and a 3 GiB request needs one piece. Drag the time slider to watch how they got there.`, `空闲显存分成了几块，中间夹着还在用的显存，而 3 GiB 的申请需要一整块。拖动时间滑块，看它们是怎么变成这样的。`) };
        }
        if (p.do === "empty") return { cls: "bad", head: L(`Same error at step ${simulate(S.k, "empty").fail}`, `第 ${simulate(S.k, "empty").fail} 步还是同样的错`),
          text: L("empty_cache() only returns segments with nothing live in them, and this one still holds live memory. You still don't know where the free memory is.", "empty_cache() 只归还里面完全没有在用显存的段，而这一段里还有在用的显存。你仍然不知道空闲显存在哪。") };
        const r = simulate(S.k, "expand");
        return { cls: "warn", head: r.fail ? L(`Still fails, now at step ${r.fail}`, `还是失败，这次在第 ${r.fail} 步`) : L("The error is gone, but you don't know why", "错误消失了，但你不知道为什么"),
          text: L("You changed the allocator before looking at the layout, so you can't tell what the problem was or whether this is what fixed it.", "还没看分布就改了分配器，既不知道问题是什么，也说不清是不是这个改动起的作用。") };
      }
    },
    {
      k: "who", short: L("Look closer", "看细节"),
      title: L("What sits between the free blocks?", "夹在空闲块中间的是什么？"),
      why: L("The snapshot keeps who allocated every block and whether it's still in use. Drag the time slider and read the blocks below the picture.", "快照记下了每一块是谁分配的、现在还用不用。拖动时间滑块，看图下面列出的每一块。"),
      picks: [{ id: "who", label: L("The block in the way", "挡路的那一块"), value: "ctx",
        opts: [["ctx", L("Memory of the CUDA context", "CUDA context 占的显存")], ["pf", L("The next batch's prefetch buffer, alive through backward", "下一个 batch 的预取缓冲区，反向时还活着")], ["old", L("Logits from earlier steps that are still referenced", "前几步的 logits，还被引用着")]] }],
      act: L("That's it", "就是它"),
      run(S, p) {
        const ok = (S.k === "prefetch" && p.who === "pf") || (S.k === "leak" && p.who === "old");
        if (p.who === "ctx") return { cls: "bad", head: L("The context isn't in the cache", "context 不在缓存里"), text: L("The CUDA context lives in the 2 GiB outside PyTorch's cache. The blocks between the free ones were allocated by the training step.", "CUDA context 在 PyTorch 缓存之外的那 2 GiB 里。夹在空闲块中间的，是训练步骤自己分配的。") };
        if (ok && S.k === "prefetch") return { cls: "good", pass: true, head: L("The prefetch buffer splits the segment", "预取缓冲区把这一段隔开了"),
          text: L("The loader copies the next batch in during forward, so its 2 GiB lands between the activations and the current batch. When those two are freed, the buffer is still live in the middle.", "加载器在前向时就把下一个 batch 拷进来，这 2 GiB 落在激活值和当前 batch 之间。等那两块释放，它还活着，正好卡在中间。") };
        if (ok) return { cls: "good", pass: true, head: L("Old logits pile up", "旧的 logits 越积越多"),
          text: L("Each step's logits stay alive because the loss is kept as a tensor, so 1 GiB is left behind every step, right where the next free blocks would have merged.", "因为 loss 被当成张量存着，每一步的 logits 都还活着，每步留下 1 GiB，正好挡在本该合并的空闲块之间。") };
        if (S.k === "prefetch") return { cls: "bad", head: L("Nothing piles up here", "这里没有东西在累积"), text: L("Every step ends at the same allocated memory on the timeline, and the block in the middle was allocated in this step's forward.", "时间线上每一步结束时占用都回到同一水平，中间那块是这一步前向时才分配的。") };
        return { cls: "bad", head: L("This run doesn't prefetch to the GPU", "这个任务不往 GPU 上预取"), text: L("Its loader keeps the next batch in pinned CPU memory. Read the blocks in the middle, they come from earlier steps.", "它的加载器把下一个 batch 放在锁页的 CPU 内存里。看中间那几块，它们来自前几步。") };
      }
    },
    {
      k: "fix", short: L("Replay a fix", "重放修法"),
      title: L("Which fix works on the same batches, in the same order?", "同样的 batch、同样的顺序，哪个修法有效？"),
      why: L(`Replay the same ${NSTEPS} steps with one change at a time. Count failures and allocator retries, not just whether the next step passes.`, `每次只改一样，把同样的 ${NSTEPS} 步重放一遍。数失败和分配器重试的次数，不要只看下一步过没过。`),
      picks: [{ id: "fix", label: L("The change", "改动"), value: "empty", opts: FIXES }],
      act: L(`Replay ${NSTEPS} steps`, `重放 ${NSTEPS} 步`),
      run(S, p) {
        const r = simulate(S.k, p.fix);
        S.view = r; S.cursor = r.ev.length - 1;
        const i = S.fixes.findIndex(x => x.fix === p.fix); if (i >= 0) S.fixes.splice(i, 1);
        S.fixes.push({ fix: p.fix, r, n: S.n });
        const ok = !r.fail && r.retries === 0;
        const why = {
          late: { prefetch: L("The buffer now arrives after the scratch request, so the whole 6 GiB segment is free when backward asks for 3 GiB.", "缓冲区改到临时空间申请之后才来，反向要 3 GiB 时，整段 6 GiB 都是空的。"),
            leak: L("This run prefetches into pinned CPU memory, so moving the prefetch changes nothing on the GPU.", "这个任务预取到锁页 CPU 内存里，挪动预取的时机，对 GPU 没有影响。") },
          chunk: { prefetch: L("The work never needs more than 2 GiB at once, which fits a 2 GiB free block. Check that the output matches and time the extra pass.", "这段计算一次最多只要 2 GiB，放得进 2 GiB 的空闲块。记得核对输出是否一致，并测一下多出来的那一遍的时间。"),
            leak: L("The smaller request fits for a while, but every step leaves another 1 GiB of logits behind.", "小一点的申请能撑一阵子，可每一步都会再留下 1 GiB logits。") },
          item: { prefetch: L("Nothing in this run keeps the loss tensor, so this changes nothing.", "这个任务本来就没有存 loss 张量，所以这一改没有作用。"),
            leak: L("Each step's logits are freed once the loss is logged as a number, so nothing piles up between the free blocks.", "loss 记成数字以后，每一步的 logits 都能释放，空闲块之间不再有东西堆积。") },
          expand: { prefetch: L("Free pages are unmapped and mapped again next to each other, so the free GiB can serve a 3 GiB request. With the GPU this full, that remapping happens on most steps. It's still experimental, so test it on its own.", "空闲的页被解除映射，再挨在一起映射回来，这些空闲显存就能拼出 3 GiB。显存这么满，大多数步骤都要这样重新映射一次。它仍是实验性功能，要单独测试。"),
            leak: L("Remapping hides the split for a while, but the logits keep piling up.", "重新映射能把隔断掩盖一阵子，可 logits 还在不断堆积。") },
          empty: { prefetch: L("empty_cache() returns only segments with nothing live in them. This segment still holds a live block, so nothing goes back.", "empty_cache() 只归还里面没有在用显存的段。这一段里还有活着的块，所以什么也还不回去。"),
            leak: L("empty_cache() returns only segments with nothing live in them. This segment still holds live logits, so nothing goes back.", "empty_cache() 只归还里面没有在用显存的段。这一段里还有活着的 logits，所以什么也还不回去。") },
          split: { prefetch: L("Blocks above 512 MiB are never split, so every large request gets a segment of its own, and segments are handed back to the driver and asked for again.", "超过 512 MiB 的块不再切分，每个大申请都单独占一个段，段被反复还给驱动、再重新申请。"),
            leak: L("Blocks above 512 MiB are never split, so segments are handed back to the driver and asked for again, and the logits still pile up.", "超过 512 MiB 的块不再切分，段被反复还给驱动、再重新申请，logits 还在堆积。") },
        }[p.fix][S.k];
        if (ok) return { cls: "good", pass: true, head: L(`No failures and no retries in ${NSTEPS} steps`, `${NSTEPS} 步里没有失败，也没有重试`), text: why };
        if (!r.fail) return { cls: "warn", head: L(`No failures, but ${r.retries} retries in ${NSTEPS} steps`, `没有失败，但 ${NSTEPS} 步里重试了 ${r.retries} 次`), text: why + " " + L(`Every retry hands memory back to the driver and waits for the GPU, which brings the step to ${r.time.toFixed(2)} s from ${STEPT.toFixed(2)} s.`, `每次重试都要把显存还给驱动，并等 GPU 停下来，每步从 ${STEPT.toFixed(2)} s 变成 ${r.time.toFixed(2)} s。`) };
        return { cls: "bad", head: r.fail > BASE[S.k].fail ? L(`Fails later, at step ${r.fail}`, `晚一点失败，在第 ${r.fail} 步`) : L(`Fails at step ${r.fail}`, `第 ${r.fail} 步失败`), text: why };
      }
    },
    {
      k: "guard", short: L("Alert", "报警"),
      title: L("What should warn you next time?", "下次靠什么提前发现？"),
      why: L("Pick the signal to alert on. A good alarm fires before the failure and stays quiet on healthy steps. The panel below shows each counter in the recorded run.", "选一个信号来报警。好的报警在出错之前响，健康的时候不响。下面列出了记录里每个计数的数值。"),
      picks: [{ id: "on", label: L("Alert on", "报警条件"), value: "inactive",
        opts: [["inactive", L("Inactive split memory above 2 GiB", "inactive split 超过 2 GiB")], ["reserved", L("Reserved memory above 90% of the GPU", "reserved 超过 GPU 的 90%")], ["retries", L("Any allocator retry, logged with the largest free block", "出现分配器重试，同时记下最大空闲块")]] }],
      act: L("Set the alert", "设好报警"),
      run(S, p) {
        const b = BASE[S.k], ok = p.on === "retries", hi = new Set(b.at.inact).size === 1 ? L(`${g2(b.at.inact[0])} GiB each time`, `每次都是 ${g2(b.at.inact[0])} GiB`) : b.at.inact.map(g2).join(L(" and ", " 和 ")) + " GiB";
        if (ok) return { cls: "good", pass: true, head: L("Retries mark the moment nothing fits", "重试正好标出“哪块都放不下”的时刻"),
          text: L(`The allocator retries only when no cached block fits a request. The recorded run retried ${b.retries === 1 ? "once" : b.retries + " times"}, at the failure, with the largest free block at ${g2(b.final.largest)} GiB.`, `只有缓存里没有一块放得下时，分配器才会重试。记录里一共重试了 ${b.retries} 次，就在出错那一刻，当时最大的空闲块是 ${g2(b.final.largest)} GiB。`) };
        if (p.on === "inactive") return { cls: "warn", head: L("It would fire on healthy steps", "健康的步骤也会报警"),
          text: L(`At the scratch requests it read ${hi}. It was already that high on the step where the request fit.`, `每次申请临时空间时，它是 ${hi}。请求放得下的那一步，它就已经这么高了。`) };
        return { cls: "warn", head: L("It would fire all the time", "它会一直响"), text: L(`Reserved memory sat at ${g2(b.final.res)} of 24 GiB for the whole run, healthy steps included.`, `整个过程 reserved 都在 ${g2(b.final.res)} / 24 GiB，健康的步骤也一样。`) };
      }
    },
  ],

  solved: S => ({
    prefetch: L("The loader's prefetch buffer for the next batch stayed live through backward and sat between two free blocks of 2 GiB, so a 3 GiB request found 4 GiB free but no single piece big enough. Prefetching after backward lets the whole segment merge.", "加载器为下一个 batch 预取的缓冲区在反向时还活着，卡在两块 2 GiB 的空闲块中间。3 GiB 的申请面对 4 GiB 空闲，却找不到一整块够大的。改成反向之后再预取，整段显存就能合并起来。"),
    leak: L("Keeping the loss as a tensor kept every step's logits alive, 1 GiB a step, and they landed between the free blocks. Logging loss.item() frees them, and the cache stays whole.", "把 loss 当张量存着，让每一步的 logits 都活着，每步 1 GiB，正好落在空闲块之间。改成记录 loss.item()，它们就能释放，缓存保持完整。"),
  })[S.k],

  evidence: {
    height: w => w < 560 ? 330 : 310,
    title: S => S.snap ? L("ALLOCATION SNAPSHOT", "分配快照") + (S.view.fix !== "none" ? " · " + fixName(S.view.fix) : "") : L("WHAT THE COUNTERS SHOW AT THE ERROR", "报错那一刻，计数器能告诉你的"),
    note: S => CASE.cases.find(c => c.k === S.k).name,
    legend: [["orange", KNAME.pf], ["blue", KNAME.act], ["red", KNAME.log], ["green", KNAME.scr], ["ink-3", L("Free, kept in the cache", "空闲，留在缓存里"), "dash"], ["blue", L("Allocated", "allocated"), "line"]],
    scrub: { on: S => S.snap, n: S => S.view.ev.length, label: (S, i) => where(S, i), ms: 260 },
    draw(g, w, h, C, S, K, e) {
      const small = w < 560, mono = n => `600 ${n}px ui-monospace,Menlo,monospace`, sans = n => `600 ${n}px Inter,system-ui,sans-serif`;
      const v = S.view, cur = S.snap ? clamp(S.cursor, 0, v.ev.length - 1) : v.ev.length - 1, E = v.ev[cur];
      const kc = k => C[KIND[k]] || C.ink3, ks = k => C[KIND[k] + "Soft"] || C.fill;
      /* 1. the timeline: allocated and reserved over the last steps, or only the readings before a snapshot */
      const tx0 = 34, tx1 = w - 6, ty0 = 16, ty1 = small ? 116 : 118, lo = 14 * GM, hi = 24.6 * GM;
      const TY = m => ty1 - (m - lo) / (hi - lo) * (ty1 - ty0), n = v.ev.length, TX = i => tx0 + (n < 2 ? 0 : i / (n - 1)) * (tx1 - tx0);
      g.font = mono(10); g.textAlign = "right"; g.textBaseline = "middle";
      for (const m of [16, 20, 24]) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(tx0, TY(m * GM)); g.lineTo(tx1, TY(m * GM)); g.stroke(); g.fillStyle = C.ink3; g.fillText(String(m), tx0 - 5, TY(m * GM)); }
      g.textBaseline = "alphabetic"; g.strokeStyle = C.red; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(tx0, TY(CAPG - OUTSIDE)); g.lineTo(tx1, TY(CAPG - OUTSIDE)); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.red; g.textAlign = "right"; g.font = mono(10); g.fillText(L("the most PyTorch can reserve, 22 GiB", "PyTorch 最多能 reserve 22 GiB"), tx1, TY(CAPG - OUTSIDE) - 4);
      if (!S.snap) {
        g.fillStyle = C.ink3; g.font = sans(small ? 11 : 12); g.textAlign = "center";
        K.lines(g, L("No history yet. You only have the readings at the error, listed below the picture.", "还没有历史记录。现在只有报错那一刻的读数，列在图的下面。"), tx1 - tx0 - 40).forEach((s, k) => g.fillText(s, (tx0 + tx1) / 2, TY(18.5 * GM) + k * 15));
      } else {
        let ps = -1; v.ev.forEach((x, i) => { if (x.step !== ps) { ps = x.step; g.strokeStyle = C.line2; g.beginPath(); g.moveTo(TX(i), ty0); g.lineTo(TX(i), ty1); g.stroke(); g.fillStyle = C.ink3; g.font = mono(10); g.textAlign = "left"; g.fillText(x.step ? (small ? String(x.step) : stepName(x.step)) : PH.warm, TX(i) + 3, ty1 - 4); } });
        const line = (f, c, dash) => { g.strokeStyle = c; g.lineWidth = 2; g.setLineDash(dash || []); g.beginPath(); v.ev.forEach((x, i) => { const y = TY(f(x)); i ? (g.lineTo(TX(i), TY(f(v.ev[i - 1]))), g.lineTo(TX(i), y)) : g.moveTo(TX(i), y); }); g.stroke(); g.setLineDash([]); };
        line(x => x.res, C.ink3, [5, 3]); line(x => x.alloc, C.blue);
        const lastE = v.ev[n - 1];
        if (!lastE.ok) { const x = TX(n - 1), y = TY(lastE.alloc + lastE.size); g.strokeStyle = C.red; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); g.fillStyle = C.red; g.font = mono(11); g.textAlign = "right"; g.fillText("OOM", x - 9, y + 4); }
        g.strokeStyle = C.blue; g.lineWidth = 1.5; g.beginPath(); g.moveTo(TX(cur), ty0 - 4); g.lineTo(TX(cur), ty1); g.stroke();
      }
      g.fillStyle = C.ink3; g.font = mono(10); g.textAlign = "left"; g.fillText("GiB", 2, ty0 - 4);
      /* 2. the whole GPU, to scale */
      const gy = ty1 + 30, gh = 12, gw = w - 4, GX = m => 2 + m / CAPG * gw;
      g.fillStyle = C.ink3; g.font = mono(small ? 10 : 11); g.textAlign = "left"; g.fillText(L("WHOLE GPU · 24 GiB", "整张 GPU · 24 GiB"), 2, gy - 6);
      g.textAlign = "right"; g.fillText(L(`driver has ${g2(E.driver)} GiB left`, `驱动还剩 ${g2(E.driver)} GiB`), w - 2, gy - 6);
      const res = E.res - PERSIST;
      [[0, OUTSIDE, C.fill, L("outside", "缓存外")], [OUTSIDE, PERSIST, C.line2, L("weights, grads, optimizer 16 GiB", "权重、梯度、优化器 16 GiB")], [OUTSIDE + PERSIST, res, C.blueSoft, ""]].forEach(([a, m, c, t]) => {
        g.fillStyle = c; g.fillRect(GX(a), gy, Math.max(0, GX(a + m) - GX(a)), gh);
        if (t) { g.fillStyle = C.ink2; g.font = sans(10); g.textAlign = "center"; g.fillText(K.clip(g, t, GX(a + m) - GX(a) - 4), (GX(a) + GX(a + m)) / 2, gy + 10); }
      });
      g.strokeStyle = C.blue; g.lineWidth = 1.5; g.strokeRect(GX(OUTSIDE + PERSIST), gy - 1, Math.max(2, GX(res) - GX(0)), gh + 2);
      /* 3. inside the cache: the working segments, to scale, with every block */
      const sy = gy + gh + 30, sh = small ? 52 : 48, segs = E.segs, gapW = 8, gapPx = 10;
      const vsize = segs.reduce((a, s) => a + s.blocks.reduce((b, x) => b + (x.gap ? 0 : x.size), 0), 0), ngap = segs.reduce((a, s) => a + s.blocks.filter(b => b.gap).length, 0);
      const scale = (w - 4 - gapW * (segs.length - 1) - gapPx * ngap) / Math.max(SEG, vsize);
      g.fillStyle = C.ink3; g.font = mono(small ? 10 : 11); g.textAlign = "left";
      g.fillText(L("INSIDE PYTORCH'S CACHE", "PYTORCH 的缓存内部") + (S.snap ? "" : L(" · LAYOUT UNKNOWN", " · 分布未知")), 2, sy - 7);
      g.textAlign = "right"; g.fillText(S.snap ? L(`largest free block ${g2(E.largest)} GiB`, `最大空闲块 ${g2(E.largest)} GiB`) : L(`${g2(E.res - E.alloc)} GiB free in total`, `一共空闲 ${g2(E.res - E.alloc)} GiB`), w - 2, sy - 7);
      let x = 2;
      if (!S.snap) {
        const ww = SEG * scale; g.fillStyle = C.paper; K.round(g, x, sy, ww, sh, 6); g.fill(); g.strokeStyle = C.line2; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
        g.save(); K.round(g, x, sy, ww, sh, 6); g.clip(); g.strokeStyle = C.line; g.lineWidth = 1; for (let k = -sh; k < ww; k += 9) { g.beginPath(); g.moveTo(x + k, sy + sh); g.lineTo(x + k + sh, sy); g.stroke(); } g.restore();
        g.fillStyle = C.ink2; g.font = sans(small ? 11 : 12); g.textAlign = "center";
        K.lines(g, L(`6 GiB segment · ${g2(E.alloc - PERSIST)} in use, ${g2(E.res - E.alloc)} free · where, the counters can't say`, `6 GiB 的段 · ${g2(E.alloc - PERSIST)} 在用，${g2(E.res - E.alloc)} 空闲 · 在哪里，计数器说不出来`), ww - 16).forEach((s, k, a) => g.fillText(s, x + ww / 2, sy + sh / 2 + 4 + (k - (a.length - 1) / 2) * 15));
      } else segs.forEach(s => {
        for (const b of s.blocks) {
          const bw = b.gap ? gapPx : b.size * scale;
          if (b.gap) { g.strokeStyle = C.line2; g.setLineDash([2, 2]); g.strokeRect(x + 1, sy + 8, bw - 2, sh - 16); g.setLineDash([]); x += bw; continue; }
          g.fillStyle = b.tag ? ks(b.kind) : C.paper; K.round(g, x + 1, sy, bw - 2, sh, 5); g.fill();
          g.strokeStyle = b.tag ? kc(b.kind) : C.ink3; g.lineWidth = b.tag ? 2 : 1; g.setLineDash(b.tag ? [] : [4, 3]); g.stroke(); g.setLineDash([]);
          g.fillStyle = b.tag ? kc(b.kind) : C.ink3; g.font = sans(small ? 10 : 11); g.textAlign = "center";
          const t1 = b.tag ? KNAME[b.kind] : L("free", "空闲"), t2 = g2(b.size) + " GiB";
          if (bw > 34) { g.fillText(K.clip(g, t1, bw - 6), x + bw / 2, sy + sh / 2 - 2); g.font = mono(small ? 10 : 11); g.fillText(K.clip(g, t2, bw - 6), x + bw / 2, sy + sh / 2 + 13); }
          x += bw;
        }
        g.strokeStyle = s.exp ? C.blue : C.line2; g.lineWidth = 1; x += gapW;
      });
      /* 4. the request, to the same scale */
      const ry = sy + sh + 20, req = E.op === "alloc" && E.kind === "scr" ? E : v.ev.slice(cur).find(x => x.kind === "scr" && x.op === "alloc") || [...v.ev].reverse().find(x => x.kind === "scr" && x.op === "alloc");
      if (req) {
        const fits = S.snap ? E.largest >= req.size || (E === req && req.ok) : false, rw = req.size * scale;
        g.strokeStyle = !S.snap ? C.ink3 : fits ? C.green : C.red; g.lineWidth = 2; g.setLineDash([6, 3]); K.round(g, 3, ry, rw - 2, 20, 5); g.stroke(); g.setLineDash([]);
        g.fillStyle = g.strokeStyle; g.font = mono(small ? 10 : 11); g.textAlign = "center"; g.fillText(L(`asks for ${g2(req.size)} GiB`, `申请 ${g2(req.size)} GiB`), 3 + rw / 2, ry + 14);
        g.textAlign = "left"; g.font = sans(small ? 11 : 12);
        const msg = !S.snap ? L("one unbroken block needed", "需要一整块连续空间") : fits ? L("fits in one free block", "放得进一块空闲块") : L(`largest free block ${g2(E.largest)} GiB, doesn't fit`, `最大空闲块 ${g2(E.largest)} GiB，放不下`);
        g.fillText(K.clip(g, msg, w - rw - 18), rw + 12, ry + 14);
      }
      if (S.snap) { g.fillStyle = C.ink2; g.font = sans(small ? 11 : 12); g.textAlign = "left"; g.fillText(K.clip(g, where(S, cur) + " · " + what(E), w - 4), 2, h - 6); }
    }
  },

  panels: [
    { show: (S, open) => open <= 1, title: () => L("The readings you have at the error", "报错那一刻能拿到的读数"),
      html: S => { const b = BASE[S.k], f = b.final; return `<table>
        <tr><td>${code("torch.cuda.memory_allocated()")}</td><td class="mono">${g2(f.alloc)} GiB</td><td class="dim">${L("held by live tensors now", "此刻活着的张量占的")}</td></tr>
        <tr><td>${code("torch.cuda.memory_reserved()")}</td><td class="mono">${g2(f.res)} GiB</td><td class="dim">${L("held by PyTorch's cache now, tensors included", "此刻 PyTorch 缓存占的，含张量")}</td></tr>
        <tr><td>${code("torch.cuda.max_memory_allocated()")}</td><td class="mono">${g2(b.maxAlloc)} GiB</td><td class="dim">${L("the peak since the counters were reset", "计数清零以来的峰值")}</td></tr>
        <tr><td>${code("torch.cuda.max_memory_reserved()")}</td><td class="mono">${g2(f.res)} GiB</td><td class="dim">${L("the peak since the counters were reset", "计数清零以来的峰值")}</td></tr>
        <tr><td>${code("nvidia-smi")}</td><td class="mono">24.00 GiB</td><td class="dim">${L("used on the whole device, one process listed", "整张卡已用，只列出一个进程")}</td></tr></table>`; } },
    { show: S => S.snap, title: S => L("Blocks in use at this moment", "这一刻在用的块"),
      html: S => {
        const cur = clamp(S.cursor, 0, S.view.ev.length - 1), E = S.view.ev[cur], rows = [];
        for (const s of E.segs) s.blocks.forEach((b, i) => {
          if (!b.tag) return;
          const between = i > 0 && i < s.blocks.length - 1 && !s.blocks[i - 1].tag && !s.blocks[i + 1].tag && !s.blocks[i - 1].gap && !s.blocks[i + 1].gap;
          const [by, st] = BY[b.kind](b, S.k, S);
          rows.push(`<tr><td><span class="${between ? "hl" : ""}">${KNAME[b.kind]}</span></td><td class="mono">${g2(b.size)} GiB</td><td>${b.born ? stepName(b.born) + L(", ", "，") + PH[b.ph] : PH.warm}</td><td>${by}</td><td>${st}${between ? ` · <span class="hl">${L("between two free blocks", "夹在两块空闲块中间")}</span>` : ""}</td></tr>`);
        });
        return rows.length ? `<table><tr><th>${L("Block", "块")}</th><th>${L("Size", "大小")}</th><th>${L("Allocated", "分配于")}</th><th>${L("By", "来源")}</th><th>${L("Status", "状态")}</th></tr>${rows.join("")}</table>`
          : `<p class="dim">${L("Nothing in the cache is in use at this moment.", "这一刻缓存里没有在用的块。")}</p>`;
      } },
    { show: S => S.fixes.length > 0, title: () => L(`Each fix, replayed over the same ${NSTEPS} steps`, `每个修法，重放同样的 ${NSTEPS} 步`),
      html: S => `<table><tr><th>#</th><th>${L("Change", "改动")}</th><th>${L("Result", "结果")}</th><th>${L("Retries", "重试")}</th><th>${L("Largest free block at the request", "申请时的最大空闲块")}</th><th>${L("Step time", "每步耗时")}</th></tr>` +
        S.fixes.map(({ fix, r, n }) => `<tr><td class="dim">${n}</td><td>${fixName(fix)}</td><td><span class="${r.fail ? "hl" : r.retries ? "mid" : "ok"}">${r.fail ? L(`fails at step ${r.fail}`, `第 ${r.fail} 步失败`) : L("no failures", "没有失败")}</span></td><td class="mono">${r.retries}</td><td class="mono">${g2(Math.min(...r.at.largest))} GiB</td><td class="mono">${r.fail ? "—" : r.time.toFixed(2) + " s"}</td></tr>`).join("") + `</table>` },
    { show: (S, open) => open >= 4, title: () => L("The counters in the recorded run", "记录里的各项计数"),
      html: S => { const b = BASE[S.k]; return `<table><tr><th>${L("At the scratch request of", "在这一步申请临时空间时")}</th>${b.at.inact.map((_, i) => `<th>${L("step", "第")} ${i + 1}${L("", " 步")}</th>`).join("")}</tr>
        <tr><td>${L("Did it fit?", "放得下吗？")}</td>${b.at.inact.map((_, i) => `<td>${i + 1 === b.fail ? `<span class="hl">${L("no", "否")}</span>` : `<span class="ok">${L("yes", "是")}</span>`}</td>`).join("")}</tr>
        <tr><td>${L("Inactive split memory", "inactive split")}</td>${b.at.inact.map(m => `<td class="mono">${g2(m)} GiB</td>`).join("")}</tr>
        <tr><td>${L("Reserved", "reserved")}</td>${b.at.inact.map(() => `<td class="mono">${g2(b.final.res)} GiB</td>`).join("")}</tr>
        <tr><td>${L("Allocator retries so far", "累计重试")}</td>${b.at.inact.map((_, i) => `<td class="mono">${i + 1 === b.fail ? b.retries : 0}</td>`).join("")}</tr></table>`; } },
  ],

  how: [
    [L("Readings from one moment", "同一时刻的读数"), L("memory_allocated() and memory_reserved() describe now, the max_ versions are peaks since the counters were reset, and nvidia-smi counts the whole device, including memory outside PyTorch such as the CUDA context.", "memory_allocated() 和 memory_reserved() 描述的是此刻，带 max_ 的是计数清零以来的峰值，nvidia-smi 算的是整张卡，包括 CUDA context 这类 PyTorch 之外的显存。")],
    [L("The caching allocator", "缓存分配器"), L("PyTorch asks the driver for large segments and keeps freed blocks to reuse. A request takes the smallest free block that fits and splits off the rest, and a freed block merges only with free neighbours in the same segment.", "PyTorch 向驱动要大段显存，释放的块留着复用。一次申请拿能放下的最小空闲块，切走剩下的部分；释放的块只和同一段里相邻的空闲块合并。")],
    [L("When nothing fits", "哪块都放不下时"), L("It asks the driver for a new segment. If the driver has nothing left, it returns every fully free segment and tries once more, which is a retry. Then it raises the out-of-memory error.", "它先向驱动要一个新段。驱动没有余量了，就把完全空闲的段都还回去，再试一次，这就是一次重试。还不行，就报显存不足。")],
    [L("The snapshot", "分配快照"), L("torch.cuda.memory._record_memory_history() records every allocation with its stack, _dump_snapshot() saves it at the error, and PyTorch's memory viewer draws each segment's blocks over time.", "torch.cuda.memory._record_memory_history() 记下每次分配和它的调用栈，_dump_snapshot() 在出错时保存下来，PyTorch 的显存查看器能画出每个段里的块随时间的变化。")],
    [L("Replay the same steps", "重放同样的步骤"), L("The same batches in the same order give the same allocation order, so a change that removes the failure can be told apart from luck, and a change that only delays it shows up.", "同样的 batch、同样的顺序，分配顺序也一样。这样才分得清，是改动消除了失败，还是只是运气，或者只是把失败往后推了。")],
    [L("Alert on the right counter", "盯对计数"), L("Retries happen only when nothing fits. Inactive split memory and reserved memory are high on healthy steps too, so neither proves fragmentation on its own.", "只有哪块都放不下时才会重试。inactive split 和 reserved 在健康的步骤里也很高，单看哪一个都证明不了碎片化。")],
  ],
  fine: L("This is a simulated case, built to match the episode. The GPU has 24 GiB, with 2 GiB outside PyTorch for the CUDA context and the communication library's buffers, 16 GiB of weights, gradients and optimizer state in their own segments, and one 6 GiB segment kept from a warm-up pass. Each step allocates and frees blocks in that segment with best fit, splitting, merging free neighbours, one retry that returns fully free segments, and the max_split_size_mb rule from PyTorch's CUDA caching allocator. Expandable segments are modelled as unmapping free pages and mapping the request next to the rest. Block sizes, the 1.2 s step, the 0.25 s cost of a retry and the 0.05 s of the extra chunk pass are made up for the case. Real allocators also round sizes, keep a separate pool for small blocks and track which streams use a block, which this model leaves out.",
    "这是为配合讲解编的模拟案例。GPU 有 24 GiB，其中 2 GiB 在 PyTorch 之外，给 CUDA context 和通信库的缓冲区；16 GiB 是权重、梯度和优化器状态，在各自的段里；还有一个预热时留下的 6 GiB 段。每一步都在这个段里分配和释放，规则照 PyTorch 的 CUDA 缓存分配器：最佳适配、切分、合并相邻空闲块、把完全空闲的段还回去再重试一次，以及 max_split_size_mb 的规则。expandable segments 的模型是：解除空闲页的映射，再把请求挨着其余部分映射进来。块的大小、每步 1.2 s、每次重试 0.25 s、拆块多出的 0.05 s 都是为这个案例编的。真实的分配器还会对齐大小、给小块单独开一个池、记录每块被哪些 stream 用过，这个模型没有包含这些。"),

  walks: [
    { case: "prefetch", path: [["free", { how: "peaks" }, false], ["free", { how: "device" }, false], ["free", { how: "now" }, true],
      ["snap", { do: "expand" }, false], ["snap", { do: "empty" }, false], ["snap", { do: "snap" }, true],
      ["who", { who: "ctx" }, false], ["who", { who: "old" }, false], ["who", { who: "pf" }, true],
      ["fix", { fix: "empty" }, false], ["fix", { fix: "split" }, false], ["fix", { fix: "item" }, false], ["fix", { fix: "expand" }, false], ["fix", { fix: "chunk" }, true], ["fix", { fix: "late" }, true],
      ["guard", { on: "inactive" }, false], ["guard", { on: "reserved" }, false], ["guard", { on: "retries" }, true]] },
    { case: "leak", path: [["free", { how: "now" }, true], ["snap", { do: "snap" }, true], ["who", { who: "pf" }, false], ["who", { who: "old" }, true],
      ["fix", { fix: "late" }, false], ["fix", { fix: "chunk" }, false], ["fix", { fix: "expand" }, false], ["fix", { fix: "empty" }, false], ["fix", { fix: "split" }, false], ["fix", { fix: "item" }, true],
      ["guard", { on: "inactive" }, false], ["guard", { on: "retries" }, true]] },
  ],
};

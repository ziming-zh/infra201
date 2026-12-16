/* Dataset rebuild: a training run keeps reading 48 shards while workers rebuild them for a table-parser fix and a
   deletion request, live. Built by scripts/lab.py into episodes/dataset-rebuild/interactive.html; checked headless by
   scripts/lab_check.py. The corpus, the shard size, the parse times and the cache are assumptions at a scale you can
   watch, not measurements of a real pipeline. Sources A–D are plain text, E receipts, F tables, as in the episode. */
const NSH = 48, SLOTS = 32, N = NSH * SLOTS, BATCH = 16, STEP = 0.5, CKPT = 100, PREFETCH = 3;
const OVER = 4, HIT = 0.02, PARSE = [0.4, 1.2, 1.6], JIT = 1.12;   // seconds: per shard (read, write), per cached row, per parsed row (text, receipt, table); JIT is the mean slowdown
const KIND = [0, 0, 0, 0, 1, 2], SHARE = [0.30, 0.22, 0.18, 0.06, 0.14, 0.10];
const D = 3, BROKEN = 0.4, CACHED = 0.9, SLOW = 0.08;   // the new parser drops 40% of table answers; 90% of documents sit in the build cache
const pc = x => (Math.floor(x * 1000) / 10).toFixed(1) + "%";   // rounded down, so 99.97% never shows as 100%

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const src = new Int8Array(N), kind = new Int8Array(N), doc = new Int32Array(N), brk = new Uint8Array(N);
  const ver = new Int8Array(N), stamp = new Int8Array(N), gone = new Uint8Array(N);
  /* each source is crawled in runs of 3 to 10 documents of 2 to 6 rows, and the rows fill fixed slots in crawl order */
  const runs = [];
  SHARE.forEach((f, s) => {
    let left = Math.round(f * N);
    while (left > 0) { const run = { s, docs: [] }, nd = 3 + Math.floor(R() * 8); for (let k = 0; k < nd && left > 0; k++) { const r = Math.min(left, 2 + Math.floor(R() * 5)); run.docs.push(r); left -= r; } runs.push(run); }
  });
  for (let i = runs.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const x = runs[i]; runs[i] = runs[j]; runs[j] = x; }
  let i = 0, nd = 0; const docsOf = [0, 0, 0, 0, 0, 0], dkind = [];
  for (const run of runs) for (const r of run.docs) {
    for (let k = 0; k < r && i < N; k++, i++) { src[i] = run.s; kind[i] = KIND[run.s]; doc[i] = nd; brk[i] = KIND[run.s] === 2 && R() < BROKEN ? 1 : 0; ver[i] = stamp[i] = KIND[run.s] === 2 ? 2 : 0; }
    docsOf[run.s]++; dkind.push(KIND[run.s]); nd++;
  }
  for (; i < N; i++) { src[i] = 0; kind[i] = 0; doc[i] = nd - 1; }
  /* the build cache: one entry per document and parser version it was parsed with; 90% of documents are still in it */
  const cMask = new Uint8Array(nd), cLast = new Int8Array(nd);
  let cachedTables = 0;
  for (let d = 0; d < nd; d++) if (R() < CACHED) { const v = dkind[d] === 2 ? 2 : 0; cMask[d] = 1 << v; cLast[d] = v; }
  const hasT = new Uint8Array(NSH), hasD = new Uint8Array(NSH);
  for (let j = 0; j < N; j++) { const k = Math.floor(j / SLOTS); if (kind[j] === 2) { hasT[k] = 1; if (cMask[doc[j]]) cachedTables++; } if (src[j] === D) hasD[k] = 1; }
  const order = []; for (let k = 0; k < NSH; k++) order.push(k);
  const shuffle = a => { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); const x = a[k]; a[k] = a[j]; a[j] = x; } };
  shuffle(order);
  const S = { t: 0, goal: 0, p: p0, gen: 0, src, kind, doc, brk, ver, stamp, gone, hasT, hasD, docsOf, cachedTables,
    jobs: [], busy: new Uint8Array(NSH), fullNeed: new Int32Array(NSH).fill(-1), needCmp: new Uint8Array(NSH), last: [],
    builds: 0, cmps: 0, work: 0, caught: 0, caughtShards: 0, jn: 0, stepN: 0, nextStep: STEP, buf: [], cur: null,
    order, oi: 0, rp: 0, sh: order[0], epoch: 1, bid: 0, dRead: 0, dHist: [], ckpt: 0, ticks: [] };
  for (let k = 0; k < NSH; k++) S.last.push({ v: "orig", gen: -1 });
  if (p0.plan === "full" && (p0.fix || p0.drop)) S.fullNeed.fill(0);   // the changes are already waiting when the run starts

  const tv = () => S.p.fix ? 3 : 2;
  /* lineage: a shard needs a rebuild if any row's recorded parser version or deletion state differs from the recipe */
  function stampStale(k) {
    const t = tv(), dr = S.p.drop ? 1 : 0;
    for (let j = k * SLOTS; j < (k + 1) * SLOTS; j++) { if (src[j] === D && gone[j] !== dr) return true; if (kind[j] === 2 && !gone[j] && stamp[j] !== t) return true; }
    return false;
  }
  const wantBuild = k => S.p.plan === "full" ? S.fullNeed[k] >= 0 : stampStale(k);
  const jit = () => (0.8 + 0.4 * R()) * (R() < SLOW ? 2.5 : 1);   // one shard in twelve lands on a slow node

  function startJob(k, type) {
    const p = S.p, t = tv(), out = new Int8Array(SLOTS), og = new Uint8Array(SLOTS), cl = new Int8Array(SLOTS);
    let cost = OVER, clean = OVER, mism = 0;
    const cmp = type === "inc" && p.check === "compare";
    for (let j = 0; j < SLOTS; j++) {
      const i = k * SLOTS + j;
      if (src[i] === D && p.drop) { og[j] = 1; if (type === "cmp" && !gone[i]) mism++; continue; }
      const want = kind[i] === 2 ? t : 0, d = doc[i];
      cl[j] = want; clean += PARSE[kind[i]];
      if (type === "cmp") { if (gone[i] || ver[i] !== want) mism++; continue; }   // compare the published copy with a clean build
      if (type === "inc" && p.cache !== "off" && (p.cache === "doc" ? cMask[d] : cMask[d] & (1 << want))) { out[j] = p.cache === "doc" ? cLast[d] : want; cost += HIT; }
      else { out[j] = want; cost += PARSE[kind[i]]; }
    }
    if (cmp) for (let j = 0; j < SLOTS; j++) if (!og[j] && out[j] !== cl[j]) mism++;
    if (type !== "inc" || cmp) for (let j = 0; j < SLOTS; j++) if (!og[j]) { const d = doc[k * SLOTS + j]; cMask[d] |= 1 << cl[j]; cLast[d] = cl[j]; }
    else for (let j = 0; j < SLOTS; j++) if (!og[j]) { const d = doc[k * SLOTS + j]; cMask[d] |= 1 << out[j]; cLast[d] = out[j]; }
    const d1 = (type === "inc" ? cost : clean) * jit(), d2 = cmp ? clean * jit() : 0;
    S.jobs.push({ k, type, cmp, t0: S.t, mid: S.t + d1, end: S.t + d1 + d2, out: type === "inc" && !cmp ? out : cl, og, mism, gen: S.gen, tv: t, id: S.jn++ });
    S.busy[k] = 1;
  }
  function finishJob(J) {
    S.jobs.splice(S.jobs.indexOf(J), 1); S.busy[J.k] = 0;
    for (let j = 0; j < SLOTS; j++) { const i = J.k * SLOTS + j; gone[i] = J.og[j]; if (!J.og[j]) { ver[i] = J.out[j]; stamp[i] = kind[i] === 2 ? J.tv : 0; } }
    S.last[J.k] = { v: J.type === "full" ? "clean" : J.type === "cmp" || J.cmp ? "compare" : "count", gen: J.gen };
    S.needCmp[J.k] = J.type === "inc" && !J.cmp && S.p.check === "compare" ? 1 : 0;
    if (J.type === "full" && S.fullNeed[J.k] >= 0 && J.gen >= S.fullNeed[J.k]) S.fullNeed[J.k] = -1;
    if (J.type === "cmp" || J.cmp) S.cmps++;
    S.builds++; S.work += J.end - J.t0; S.caught += J.mism;
    if (J.mism && (J.type === "cmp" || J.cmp)) { S.caughtShards++; S.ticks.push([S.t, "red"]); if (S.ticks.length > 200) S.ticks.shift(); }
    schedule();
  }
  function next() {
    for (let k = 0; k < NSH; k++) if (!S.busy[k] && wantBuild(k)) return [k, S.p.plan === "full" ? "full" : "inc"];
    if (S.p.check === "compare") for (let k = 0; k < NSH; k++) if (!S.busy[k] && S.needCmp[k]) return [k, "cmp"];
    return null;
  }
  function schedule() { let n; while (S.jobs.length < S.p.workers && (n = next())) startJob(n[0], n[1]); }

  /* the loader reads the newest published copy of each shard, in a new order every epoch, 16 rows a step */
  const match = i => !(S.p.drop && src[i] === D) && (kind[i] !== 2 || ver[i] === tv());
  function fillBatch() {
    const b = { id: S.bid++, n: 0, bad: 0, d: 0, tab: 0 };
    let guard = 0;
    while (b.n < BATCH && guard++ < 2 * N) {
      if (S.rp >= SLOTS) { if (++S.oi >= NSH) { S.oi = 0; S.epoch++; shuffle(S.order); } S.rp = 0; S.sh = S.order[S.oi]; }
      const i = S.sh * SLOTS + S.rp++;
      if (gone[i] || (S.p.block && S.p.drop && src[i] === D)) continue;
      b.n++; if (!match(i)) { b.bad++; if (src[i] === D) b.d++; else b.tab++; }
    }
    b.shard = S.sh; S.buf.push(b);
  }
  function trainStep() {
    while (S.buf.length < 1 + PREFETCH) fillBatch();
    const b = S.buf.shift(); S.cur = b; S.stepN++; S.nextStep += STEP;
    if (S.p.drop) S.dRead += b.d;
    if (S.stepN % CKPT === 0) S.ckpt = S.stepN;
  }
  schedule();
  return {
    get t() { return S.t; },
    advance(sec) {   // events: a job finishing or a training step; the goal clock keeps simulated time on the wall clock
      S.goal += sec; const target = S.goal; let n = 0;
      while (S.t < target && n++ < 5000) {
        let tn = S.nextStep, J = null;
        for (const j of S.jobs) if (j.end < tn) { tn = j.end; J = j; }
        if (tn > target) { S.t = target; break; }
        S.t = tn;
        if (J) finishJob(J); else trainStep();
      }
      S.dHist.push([S.t, S.dRead]);
      while (S.dHist.length > 1 && S.dHist[0][0] < S.t - 20) S.dHist.shift();
    },
    set(p, id) {
      S.p = p;
      if (id === "fix" || id === "drop") {   // a new recipe: the plan decides what has to be rebuilt
        S.gen++;
        if (p.plan === "full") S.fullNeed.fill(S.gen);
        if (id === "drop" && p.drop) { S.dRead = 0; S.dHist = []; }
      }
      if (id === "plan") S.fullNeed.fill(p.plan === "full" ? S.gen : -1);
      if (id === "check") for (let k = 0; k < NSH; k++) S.needCmp[k] = p.check === "compare" && S.last[k].v === "count" ? 1 : 0;   // compare what the count let through
      if (id === "block") S.buf = [];   // the loader drops its read-ahead and reads again with the new rule
      schedule();
    },
    view() {
      const t = tv(), drop = S.p.drop, block = S.p.block, want = new Uint8Array(NSH);
      let vis = 0, ok = 0, miss = 0, stale = 0, slip = 0, dStored = 0, broken = 0, tabRows = 0, queued = 0, cmpLeft = 0, upToDate = 0, dShards = 0;
      for (let k = 0; k < NSH; k++) {
        let all = true, hasDk = false;
        for (let i = k * SLOTS; i < (k + 1) * SLOTS; i++) {
          const isD = src[i] === D;
          if (gone[i]) { if (!(isD && drop)) { miss++; all = false; } continue; }
          if (isD && drop) { dStored++; hasDk = true; all = false; }
          if (kind[i] === 2) { tabRows++; if (ver[i] === 2 && brk[i]) broken++; if (ver[i] !== t) { stale++; all = false; if (stamp[i] === t) slip++; } }
          if (isD && drop && block) continue;
          vis++; if (match(i)) ok++;
        }
        if (all) upToDate++;
        if (hasDk) dShards++;
        if (!S.busy[k] && wantBuild(k)) { want[k] = 1; queued++; }
        else if (!S.busy[k] && S.p.check === "compare" && S.needCmp[k]) cmpLeft++;
      }
      const buildsBusy = S.jobs.filter(j => j.type !== "cmp").length, h = S.dHist[0];
      return { S, want, share: ok / Math.max(1, vis + miss), wrong: vis - ok + miss, miss, stale, slip, dStored, dShards, broken, tabRows, queued, cmpLeft,
        busy: S.jobs.length, building: queued + buildsBusy, left: queued + cmpLeft + S.jobs.length, upToDate,
        fullRun: S.p.plan === "full" && (queued > 0 || S.jobs.some(j => j.type === "full")), dRecent: h ? S.dRead - h[1] : 0 };
    }
  };
}

/* the back-of-envelope: which shards a change touches, and what each plan costs, from the snapshot the run started on */
function est(p, S) {
  let X = 0, Y = 0, Z = 0, U = 0, full = 0, inc = 0;
  for (let k = 0; k < NSH; k++) {
    const t = S.hasT[k], d = S.hasD[k], touch = (p.fix && t) || (p.drop && d);
    X += t; Y += d; Z += t && d ? 1 : 0;
    let c = OVER, ci = OVER;
    for (let i = k * SLOTS; i < (k + 1) * SLOTS; i++) {
      if (S.src[i] === D && p.drop) continue;
      const kd = S.kind[i]; c += PARSE[kd];
      ci += (kd === 2 && p.fix) || p.cache === "off" ? PARSE[kd] : CACHED * HIT + (1 - CACHED) * PARSE[kd];
    }
    full += c; if (touch) { U++; inc += ci; }
  }
  return { X, Y, Z, U, per: full / NSH, full: full * JIT / p.workers, inc: inc * JIT / p.workers };
}

const LAB = {
  makeSim,
  lede: L("Which shards do you have to rebuild when the table parser changes or a source has to be deleted, and how do you know the result is right? A training run keeps reading 48 shards while workers rebuild them, and every row records the document and the parser version it came from, so a rebuild can follow those records. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom.",
    "表格解析器改了，或者有个来源要删，该重建哪些分片？又怎么知道重建的结果是对的？一个训练任务一直在读 48 个分片，同时有 worker 在重建它们。每一行都记着自己来自哪份文档、用哪个版本的解析器生成，重建就顺着这些记录走。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or turn the table fix or the deletion of D on and off on the left and watch which shards get rebuilt.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边打开、关掉表格修复和删除 D，看哪些分片被重建。"),
  flowTitle: L("THE WHOLE JOB · A TRAINING RUN READING 48 SHARDS", "整个任务 · 一个读 48 个分片的训练任务"),
  enter: "shards",
  speed: 4,
  settle: 4,
  controls: [
    { id: "fix", type: "check", label: L("Table fix deployed", "上线表格修复"), short: L("the table fix", "表格修复"), value: true,
      hint: p => p.fix ? L("Tables go back to the old boundary logic, and receipts keep the new parser, which fixed them.", "表格换回旧的切分逻辑，收据继续用新解析器，它修好了收据。")
        : L("The new parser misses the boundary between question and answer in about 40% of table rows.", "新解析器在约 40% 的表格行里找不到问题和答案的分界。") },
    { id: "drop", type: "check", label: L("Delete source D", "删除来源 D"), short: L("the deletion of D", "删除 D"), value: true,
      hint: () => L("Source D, a website, asked to have its pages removed from the training data.", "来源 D 是一个网站，要求把它的网页从训练数据里删掉。") },
    { id: "plan", type: "seg", label: L("What to rebuild", "重建哪些"), short: L("the plan", "重建方案"), value: "lineage", options: [["lineage", L("Shards that read a change", "读了改动的分片")], ["full", L("Every shard", "全部分片")]],
      hint: p => p.plan === "full" ? L("Parse every row of every shard again from the sources, without the cache. Slow, but it's a clean build.", "从源文件重新解析每个分片的每一行，不走缓存。慢，但就是一次全量重建。")
        : L("Follow each row's record and rebuild only the shards holding a changed or deleted input, each once.", "顺着每行的记录，只重建含有被改动或被删除输入的分片，每片只重建一次。") },
    { id: "cache", type: "seg", label: L("Build cache key", "构建缓存的键"), short: L("the cache key", "缓存的键"), value: "version", options: [["version", L("Document + parser", "文档 + 解析器")], ["doc", L("Document only", "只有文档")], ["off", L("No cache", "不用缓存")]],
      hint: p => p.cache === "doc" ? L("After a parser change the cache still answers, with the old parse.", "解析器改了以后缓存照样命中，给出的是旧的解析结果。")
        : p.cache === "off" ? L("Every row in a rebuilt shard is parsed again.", "重建的分片里每一行都重新解析。") : L("A row whose parser changed misses the cache and is parsed again, and the rest come from the cache.", "解析器变了的行不命中缓存，重新解析，其余行从缓存里取。") },
    { id: "check", type: "seg", label: L("Check before publishing", "发布前的检查"), short: L("the check", "检查方式"), value: "count", options: [["count", L("Count rows", "数行数")], ["compare", L("Compare with a clean build", "和全量重建比对")]],
      hint: p => p.check === "compare" ? L("Build the shard again without the cache and compare IDs, tokens, masks and versions row by row. That's one more parse of the shard.", "不走缓存再建一遍这个分片，逐行比对 ID、token、掩码和版本。相当于多解析一遍。")
        : L("A rebuilt shard is published once its row count is right, which costs nothing.", "重建的分片只要行数对就发布，不花时间。") },
    { id: "block", type: "check", label: L("Block deleted sources in the loader", "读取时拦截已删除的来源"), short: L("blocking in the loader", "读取时拦截"), value: true,
      hint: () => L("The loader skips rows from a deleted source as it reads, before any shard is rebuilt.", "读取器在读的时候就跳过已删除来源的行，不必等分片重建。") },
    { id: "workers", type: "range", label: L("Rebuild workers", "重建 worker 数"), short: L("the workers", "worker 数"), value: 4, steps: [1, 2, 3, 4, 6, 8, 12, 16],
      fmt: v => L(v === 1 ? "1 worker" : v + " workers", v + " 个"),
      hint: () => L("Each worker rebuilds one shard at a time, so more workers finish sooner but use the same worker time.", "每个 worker 一次重建一个分片。worker 多了完成得快，花的 worker 时间却一样。") }],
  questions: [
    { k: L("ONLY WHAT CHANGED", "只重建变了的"), q: L("Do you have to rebuild every shard after a parser fix?", "解析器修好以后，每个分片都得重建吗？"),
      set: { fix: true, drop: true, plan: "full", cache: "version", check: "count", block: true, workers: 4 }, speed: 16,
      try: L("A rebuild of every shard from scratch is running, for the table fix and the deletion of D. Watch the shards left on the right axis and how long the blue line stays under 100%. Then switch the plan to rebuilding only the shards that read a change, and watch the queue.",
        "为了表格修复和删除 D，正在从头重建全部分片。看右轴上还剩多少分片，蓝线在 100% 下方待多久。然后把方案换成只重建读了改动的分片，看队列怎么变。"),
      ans: (p, v) => { const e = est(Object.assign({}, p, { fix: true, drop: true }), v.S), f = est(Object.assign({}, p, { fix: true, drop: true, plan: "full" }), v.S);
        return L(`The table rows sit in ${e.X} shards and D's rows in ${e.Y}, and ${e.Z} of those shards hold both. So the two changes touch ${e.U} shards, and a shard on both lists is rebuilt once, for both. The other ${NSH - e.U} read nothing that changed, so they can be reused as they are. A rebuild from scratch parses every row of all ${NSH} shards again, about ${fmtT(f.full)} with ${p.workers} workers, and it reaches the shards that matter only when their turn comes. Following the records, the workers parse the table rows, drop D's rows and take everything else from the cache, which takes about ${fmtT(e.inc)}. Rebuild each shard that reads a changed or deleted input, and reuse the rest.`,
          `表格行分布在 ${e.X} 个分片里，D 的行在 ${e.Y} 个分片里，其中 ${e.Z} 个两样都有。所以两项改动一共涉及 ${e.U} 个分片，两边都有的分片只重建一次，两件事一起做。其余 ${NSH - e.U} 个分片没读任何改动过的东西，原样复用就行。从头重建要把全部 ${NSH} 个分片的每一行重新解析一遍，${p.workers} 个 worker 约需 ${fmtT(f.full)}，而且要轮到那几个分片才能修好它们。顺着记录走，worker 只解析表格行、去掉 D 的行，其余都从缓存里取，约需 ${fmtT(e.inc)}。读了被改动或被删除输入的分片才重建，其余的复用。`); },
      checks: [{ run: 60, expect: v => v.left > 30 && v.share < 0.985, says: "from scratch, most of the 48 shards are still waiting a minute in",
        then: { set: { plan: "lineage" }, run: 200, expect: v => v.left === 0 && v.share > 0.9999 && v.S.builds < NSH, says: "following the records, the changed shards are rebuilt and the queue empties with fewer than 48 builds" } }] },
    { k: L("THE COUNT MATCHES", "行数对得上"), q: L("If every rebuilt shard has the right number of rows, is the rebuild right?", "重建出的每个分片行数都对，重建就对了吗？"),
      set: { fix: true, drop: false, plan: "lineage", cache: "doc", check: "count", block: true, workers: 4 }, speed: 16,
      try: L("The table fix rebuilds the shards with table rows, and the build cache is keyed by document alone. Every shard passes the row count, so watch where the blue line ends up once nothing is left to rebuild. Then switch the check to comparing with a clean build.",
        "表格修复正在重建含表格行的分片，构建缓存只按文档做键。每个分片的行数都对得上，看队列清空后蓝线停在哪里。然后把检查换成和全量重建比对。"),
      ans: (p, v) => { const S = v.S;
        return L(`The cache is keyed by document alone, so for the ${S.cachedTables} table rows whose documents were still in it, the rebuild got back the new parser's output instead of running the fixed one. Those rows keep their IDs and their slots, so every shard has the right number of rows and the count passes. They're even recorded with the new version, so the records can't see them either. A clean build doesn't read the cache, so comparing row by row, with IDs, tokens, masks and versions, finds the stale rows and replaces them${S.caught ? `, ${S.caught} rows in ${S.caughtShards} shards here` : ""}. The comparison costs one more parse of each shard it checks. So compare a rebuild with a clean build before you trust it, and put the parser version in the cache key.`,
          `缓存只按文档做键，所以有 ${S.cachedTables} 个表格行的文档还在缓存里，重建拿回的是新解析器的旧结果，修好的解析器根本没跑。这些行的 ID 和位置都没变，每个分片的行数都对，数行数自然通过。它们记下的甚至是新版本号，所以靠记录也看不出来。全量重建不读缓存，逐行比对 ID、token、掩码和版本，就能找出这些过期的行并替换掉${S.caught ? `，这里一共 ${S.caughtShards} 个分片里的 ${S.caught} 行` : ""}。比对的代价是每个被查的分片多解析一遍。所以先拿重建结果和全量重建比对，再相信它，并且把解析器版本放进缓存的键里。`); },
      checks: [{ run: 200, expect: v => v.left === 0 && v.slip > 50 && v.share < 0.97, says: "every shard passes the count but stale table rows stay in the data",
        then: { set: { check: "compare" }, run: 320, expect: v => v.left === 0 && v.stale === 0 && v.share > 0.9999 && v.S.caught > 50, says: "comparing with a clean build finds the stale rows and replaces them" } }] },
    { k: L("A DELETION REQUEST", "删除请求"), q: L("Does training keep reading a deleted source until the rebuild is done?", "重建完成之前，训练会一直读到已删除的来源吗？"),
      set: { fix: false, drop: true, plan: "full", cache: "version", check: "count", block: false, workers: 2 }, speed: 16,
      try: L("Source D asked to be deleted, and two workers are rebuilding every shard from scratch. Watch the rows of D that training reads in the numbers. Then turn on blocking deleted sources in the loader, and watch the blue line and the copies of D still on disk. Then switch the plan to rebuilding only the shards that read a change.",
        "来源 D 要求删除，两个 worker 正从头重建全部分片。看指标里训练读到了多少 D 的行。然后打开读取时拦截已删除的来源，看蓝线，再看磁盘上还剩多少 D 的副本。最后把方案换成只重建读了改动的分片。"),
      ans: (p, v) => { const S = v.S, e = est(Object.assign({}, p, { drop: true, fix: false }), S), f = est(Object.assign({}, p, { drop: true, fix: false, plan: "full" }), S);
        return L(`Until a shard is rebuilt, its copy of D's rows is still on disk, and a loader that reads whatever a shard holds hands them to training. Rebuilding all ${NSH} shards from scratch with ${p.workers} workers takes about ${fmtT(f.full)}, and training reads ${BATCH} rows every half second the whole time. A block in the loader works on the next batch, so training stops seeing D at once, even in shards built before the request. The copies are still there, though, in ${e.Y} shards, so removing them is a task of its own, and following the records it takes about ${fmtT(e.inc)}. Block a deleted source as soon as the request comes, then track every copy until it's gone. A checkpoint saved before the block may still carry what the model learned from D.`,
          `分片重建之前，它里面 D 的行还在磁盘上，读取器分片里有什么就读什么，照样交给训练。${p.workers} 个 worker 从头重建全部 ${NSH} 个分片约需 ${fmtT(f.full)}，这段时间里训练每半秒读 ${BATCH} 行。在读取器里拦截，下一个 batch 就生效，训练马上看不到 D，连删除请求之前建好的分片也一样。可副本还在，分布在 ${e.Y} 个分片里，所以清除副本要单独当成一件事来做，顺着记录重建约需 ${fmtT(e.inc)}。收到删除请求就先拦截，再一份份追到副本全部清掉。拦截之前存下的 checkpoint，可能还带着模型从 D 学到的东西。`); },
      checks: [{ run: 40, expect: v => v.dRecent > 0 && v.dStored > 0 && v.share < 0.98, says: "training keeps reading D's rows while the rebuild runs",
        then: { set: { block: true }, run: 40, expect: v => v.dRecent === 0 && v.share > 0.9999 && v.dStored > 0, says: "with the block, training stops reading D at once but copies stay on disk",
          then: { set: { plan: "lineage" }, run: 90, expect: v => v.dStored === 0 && v.left === 0, says: "rebuilding only D's shards removes the last copies" } } }] }],

  probe: (v, p) => ({ share: pc(v.share), left: v.left, busy: v.busy, builds: v.S.builds, stale: v.stale, slip: v.slip, caught: v.S.caught, dRead: v.S.dRead, dRecent: v.dRecent, dStored: v.dStored }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, b = x => ["b" + x.id, x.d ? 3 : x.bad ? 1 : 0];
    const docs = S.docsOf.reduce((a, x) => a + x, 0);
    return {
      src: { text: L(`${docs} docs\n`, `${docs} 份文档\n`) + (p.drop ? (p.block ? L("D blocked", "D 已拦截") : L("D to delete", "D 待删除")) : L("6 sources", "6 个来源")) },
      prep: { dots: S.jobs.map(j => ["s" + j.k, j.type === "cmp" || S.t >= j.mid ? 4 : j.type === "full" ? 0 : 1, "shards"]), count: v.queued + v.cmpLeft },
      shards: { gauge: v.upToDate / NSH, gaugeLabel: `${v.upToDate}/${NSH}` },
      loader: { dots: S.buf.map(b), text: "\n\n" + (p.drop && p.block ? L("skips D", "跳过 D") : L(`epoch ${S.epoch}`, `第 ${S.epoch} 轮`)) },
      step: { dots: S.cur ? [b(S.cur)] : [], text: "\n\n" + L(`step ${S.stepN}`, `第 ${S.stepN} 步`) },
      ckpt: { text: S.ckpt ? L(`saved at\nstep ${S.ckpt}`, `存于\n第 ${S.ckpt} 步`) : L(`every ${CKPT}\nsteps`, `每 ${CKPT} 步\n存一次`) }
    };
  },
  verdict(v, p) {
    const S = v.S;
    if (p.drop && !p.block && v.dStored > 0) return { head: L("Training reads deleted rows", "训练还在读已删除的行"), cls: "bad", hot: "loader",
      text: L(`${v.dStored} rows of D are still in ${v.dShards} shards and the loader reads whatever a shard holds, so training has read ${fmtN(S.dRead)} of them since the request.`, `D 还有 ${v.dStored} 行留在 ${v.dShards} 个分片里，读取器分片里有什么就读什么，所以删除请求之后训练已经读了 ${fmtN(S.dRead)} 行。`) };
    if (v.building > 0) {
      const kept = p.drop && v.dStored ? L(` Training skips D, but ${v.dStored} copies of its rows stay on disk until their shards are rebuilt.`, ` 训练已经跳过 D，但它的 ${v.dStored} 行副本要等所在分片重建后才会消失。`) : "";
      return v.fullRun ? { head: L("Rebuilding every shard", "全部分片从头重建"), cls: "warn", hot: "prep", text: L(`Every row of every shard is parsed again, and ${v.building} shards are still to do.`, `每个分片的每一行都要重新解析，还剩 ${v.building} 个分片。`) + kept }
        : { head: L("Rebuilding the changed shards", "重建受影响的分片"), cls: "warn", hot: "prep", text: L(`${v.building} shards that read a changed input are still to do, and the rest are reused.`, `还有 ${v.building} 个读了改动的分片要重建，其余的直接复用。`) + kept };
    }
    if (v.cmpLeft + v.busy > 0) return { head: L("Comparing with a clean build", "和全量重建逐行比对"), cls: "warn", hot: "shards",
      text: L(`${v.cmpLeft + v.busy} rebuilt shards are being built again without the cache and compared row by row.`, `${v.cmpLeft + v.busy} 个重建过的分片正在不走缓存再建一遍，逐行比对。`) };
    if (v.stale > 0) return { head: L("Stale rows passed the check", "过期的行混过了检查"), cls: "bad", hot: "shards",
      text: L(`${v.stale} table rows came back from the cache with the old parse, and every shard has the right number of rows, so nothing flagged them.`, `${v.stale} 个表格行从缓存里拿回的是旧的解析结果，可每个分片的行数都对，所以什么也没查出来。`) };
    if (!p.fix) return { head: L("The clean build has the bug too", "全量重建也带着这个错"), cls: "warn", hot: "prep",
      text: L(`Every shard matches a clean build, but the new parser drops the answer from ${v.broken} table rows, so matching proves nothing about them.`, `每个分片都和全量重建一致，可新解析器让 ${v.broken} 个表格行丢了答案，一致并不能说明它们是对的。`) };
    return { head: L("Matches a clean build", "和全量重建一致"), cls: "good", text: L("Every row training reads matches what a clean build from the current parsers and allowed sources would give.", "训练读到的每一行，都和用当前解析器、只从允许的来源全量重建的结果一样。") };
  },
  metrics(v, p) {
    const S = v.S, wrong = [];
    if (v.stale) wrong.push(L(`${v.stale} stale table rows`, `${v.stale} 行过期表格`));
    if (p.drop && !p.block && v.dStored) wrong.push(L(`${v.dStored} rows of D`, `${v.dStored} 行 D`));
    if (v.miss) wrong.push(L(`${v.miss} missing`, `缺 ${v.miss} 行`));
    return [
      [L("Training reads that match", "训练读到的行里一致的"), pc(v.share), wrong.length ? wrong.join(" · ") : !p.fix ? L(`the parser still drops ${v.broken} answers`, `解析器仍丢了 ${v.broken} 个答案`) : L("matches a clean build", "和全量重建一致")],
      [L("Shards left to rebuild", "还要重建的分片"), v.left, v.cmpLeft ? L(`${v.busy} running · ${v.cmpLeft} to compare`, `${v.busy} 个进行中 · ${v.cmpLeft} 个待比对`) : L(`${v.busy} running · ${p.workers} workers`, `${v.busy} 个进行中 · ${p.workers} 个 worker`)],
      [L("Shard builds so far", "累计构建分片"), S.builds, L(`${fmtT(S.work)} worker time`, `worker 时间 ${fmtT(S.work)}`) + (S.cmps ? L(` · ${S.cmps} compared`, ` · 比对 ${S.cmps}`) : "")],
      [L("Rows of D read since the request", "删除请求后读到的 D"), p.drop ? fmtN(S.dRead) : "—", !p.drop ? L("no deletion requested", "没有删除请求") : v.dStored ? L(`${v.dStored} rows still on disk`, `磁盘上还有 ${v.dStored} 行`) + (p.block ? L(" · blocked", " · 已拦截") : "") : L("no copies left", "副本已全部清除")]];
  },
  formula(p, v) {
    const e = est(p, v.S), any = p.fix || p.drop;
    if (!any) return L(`no change from the snapshot the run started on, so nothing to rebuild
table rows sit in ${e.X} shards, D's rows in ${e.Y}`, `和任务开始时的快照相比没有改动，不用重建
表格行在 ${e.X} 个分片里，D 的行在 ${e.Y} 个分片里`);
    const sets = p.fix && p.drop ? L(`table fix ${e.X} shards + deletion ${e.Y} − ${e.Z} on both = ${e.U}`, `表格修复 ${e.X} 片 + 删除 ${e.Y} 片 − 两边都有 ${e.Z} 片 = ${e.U}`)
      : p.fix ? L(`table fix: the ${e.X} shards that hold table rows`, `表格修复：含表格行的 ${e.X} 个分片`) : L(`deletion: the ${e.Y} shards that hold rows of D`, `删除：含 D 的行的 ${e.Y} 个分片`);
    return L(`${sets}, so rebuild ${e.U} and reuse ${NSH - e.U}
every shard from scratch: ${NSH} × about ${fmtT(e.per)} ÷ ${p.workers} workers ≈ ${fmtT(e.full)}
only what changed: ${e.U} shards, mostly table rows to parse ≈ ${fmtT(e.inc)}`,
      `${sets}，重建 ${e.U} 个，复用 ${NSH - e.U} 个
全部从头重建：${NSH} × 约 ${fmtT(e.per)} ÷ ${p.workers} 个 worker ≈ ${fmtT(e.full)}
只重建变了的：${e.U} 个分片，主要是解析表格行 ≈ ${fmtT(e.inc)}`);
  },
  chart: {
    title: L("SHARE OF WHAT TRAINING READS THAT MATCHES A CLEAN BUILD", "训练读到的行里和全量重建一致的比例"), every: 0.5, span: 240, base: 70,
    series: [
      { key: "share", label: L("rows that match a clean build, %", "和全量重建一致的行，%"), color: "blue" },
      { key: "target", label: L("a clean build, 100%", "全量重建，100%"), color: "ink-3", dash: true },
      { key: "left", label: L("shards left to rebuild or compare", "还要重建或比对的分片"), color: "orange", axis: "right" }],
    sample: (v, p) => ({ share: Math.floor(v.share * 1000) / 10, target: 100, left: v.left }),
    ticks: v => v.S.ticks, tickLabel: L("a comparison caught stale rows", "比对查出过期的行"), tickColor: "red"
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE TRAINING SHARDS · 48 SHARDS OF 32 ROWS", "放大训练分片 · 48 个分片，每片 32 行"),
    note: (p, v) => { const e = est(p, v.S); return L(`table rows in ${e.X} shards · D in ${e.Y}`, `表格行在 ${e.X} 片 · D 在 ${e.Y} 片`); },
    legend: [["line-2", L("plain-text and receipt rows", "纯文本和收据的行")], ["green", L("table rows, fixed parser", "表格行，修复后的解析器")], ["orange", L("table rows, new parser", "表格行，新解析器")],
      ["red", L("rows of D to delete, faded once blocked", "待删除的 D 的行，拦截后变淡")], ["fill", L("slot emptied by the deletion", "删除后空出的位置")],
      ["blue", L("shard being rebuilt", "正在重建的分片"), "line"], ["amber", L("being compared with a clean build", "正在和全量重建比对"), "line"], ["ink-3", L("waiting", "排队中"), "line dash"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 520, cols = small ? 8 : 12, rows = NSH / cols, gap = small ? 5 : 8, foot = 16;
      const sw = (w - gap * (cols - 1)) / cols, rh = (h - foot) / rows;
      const cell = Math.max(2, Math.floor(Math.min((sw - 3) / 8, (rh - 8) / 4))), bw = cell * 8, bh = cell * 4, t = p.fix ? 3 : 2;
      const jobs = {}; for (const j of S.jobs) jobs[j.k] = j;
      for (let k = 0; k < NSH; k++) {
        const x0 = (k % cols) * (sw + gap) + (sw - bw) / 2, y0 = Math.floor(k / cols) * rh + 3;
        for (let j = 0; j < SLOTS; j++) {
          const i = k * SLOTS + j; let col, a = 1;
          if (S.gone[i]) col = C.fill;
          else if (S.src[i] === D && p.drop) { col = C.red; a = p.block ? .3 : 1; }
          else if (S.kind[i] === 2) col = S.ver[i] === 3 ? C.green : C.orange;
          else col = C.line2;
          g.globalAlpha = a; g.fillStyle = col; g.fillRect(x0 + (j % 8) * cell, y0 + Math.floor(j / 8) * cell, cell - 1, cell - 1);
        }
        g.globalAlpha = 1;
        const J = jobs[k], cq = !J && !v.want[k] && p.check === "compare" && S.needCmp[k];
        const oc = J ? (J.type === "cmp" || S.t >= J.mid ? C.amber : C.blue) : v.want[k] ? C.ink3 : cq ? C.amber : null;
        if (oc) { g.strokeStyle = oc; g.lineWidth = J ? 2 : 1.2; g.setLineDash(J ? [] : [3, 2]); g.strokeRect(x0 - 2, y0 - 2, bw + 3, bh + 3); g.setLineDash([]); }
        if (J) { const f = clamp((S.t - J.t0) / Math.max(1e-6, J.end - J.t0), 0, 1); g.fillStyle = C.line; g.fillRect(x0, y0 + bh + 3, bw, 2.5); g.fillStyle = oc; g.fillRect(x0, y0 + bh + 3, bw * f, 2.5); }
      }
      g.fillStyle = C.ink3; g.font = `500 ${small ? 10 : 11}px ui-monospace,Menlo,monospace`; g.textAlign = "left";
      const cmp = S.jobs.filter(j => j.type === "cmp" || S.t >= j.mid).length;
      g.fillText(K.clip(g, L(`${p.workers} workers · ${S.jobs.length - cmp} rebuilding · ${cmp} comparing · ${v.queued + v.cmpLeft} waiting · reused shards keep their copy`,
        `${p.workers} 个 worker · ${S.jobs.length - cmp} 个在重建 · ${cmp} 个在比对 · ${v.queued + v.cmpLeft} 个排队 · 复用的分片保留原样`), w), 0, h - 4);
    }
  },
  how: [
    [L("Documents become rows", "文档变成一行行样本"), L("Six sources are parsed into training rows. A to D are plain text, E is receipts and F is tables, and only E and F go through the parser that changed. Each row gets a fixed slot in one of 48 shards, in the order its source was crawled, so a source's rows sit in a few neighboring shards.",
      "六个来源被解析成训练样本。A 到 D 是纯文本，E 是收据，F 是表格，只有 E 和 F 经过这次改动的解析器。每一行按来源的抓取顺序，在 48 个分片中的某一个里占一个固定位置，所以同一个来源的行都挤在相邻的几个分片里。")],
    [L("Every row keeps a record", "每一行都留着记录"), L("With each row the pipeline records its document and the parser version that built it. When the table parser changes or D has to go, the shards to rebuild are the ones whose records name a table or D, and a shard on both lists is rebuilt once.",
      "流水线为每一行记下它的文档和生成它的解析器版本。表格解析器一改，或者 D 要删，该重建的就是记录里出现表格或 D 的分片，两边都有的分片只重建一次。")],
    [L("Workers rebuild shards", "worker 重建分片"), L("Each worker takes the next shard in the queue, reads its documents again, takes the rows that didn't change from the build cache and parses the rest, then writes a new copy of the shard. A shard on a slow node now and then takes two and a half times as long.",
      "每个 worker 从队列里取下一个分片，重新读它的文档，没变的行从构建缓存里取，其余重新解析，再写出这个分片的新副本。偶尔有分片落在慢节点上，要多花一倍半的时间。")],
    [L("A check before publishing", "发布前先检查"), L("A new copy replaces the old one only after a check. A row count is free, but it can't see what's inside a row. A comparison builds the shard again without the cache and compares IDs, tokens, masks and versions, which costs one more parse.",
      "新副本要通过检查才能替换旧的。数行数不花时间，却看不到行里的内容。比对是不走缓存再建一遍分片，逐行比对 ID、token、掩码和版本，代价是多解析一遍。")],
    [L("Training keeps reading", "训练一直在读"), L("The loader reads the newest published copy of each shard, in a new order every epoch, and a step takes 16 rows every half second. With blocking on, it skips rows from a deleted source as it reads them, whatever copy of the shard it has.",
      "读取器总是读每个分片最新发布的副本，每一轮换一个顺序，每半秒训练一步，每步 16 行。打开拦截后，不管读到的是哪个副本，它都在读的时候跳过已删除来源的行。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the share of what training reads that matches a clean build of the current parsers and allowed sources. Turning on a change drops it, because the old shards no longer match, and the rebuild brings it back up to the dashed line. The orange line counts the shards still to rebuild or compare, and a red mark on the time axis is a comparison that caught stale rows. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是训练读到的行里，和用当前解析器、只从允许的来源全量重建的结果一致的比例。打开一项改动，蓝线会往下掉，因为旧分片已经对不上了，重建再把它拉回虚线。橙线是还要重建或比对的分片数，时间轴上的红色小标记是一次比对查出了过期的行。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, at a scale you can watch. The dataset has 48 shards of 32 rows. Of its rows, 76% come from four plain-text sources, D among them with 6%, 14% from receipts and 10% from tables. Each source is crawled in runs of 3 to 10 documents of 2 to 6 rows, and the runs are written in a random order. The new parser is assumed to drop the answer from 40% of table rows. Parsing a row is assumed to take 0.4 s for plain text, 1.2 s for a receipt and 1.6 s for a table, a cached row 0.02 s, and reading and writing a shard 4 s more, with each shard taking 0.8 to 1.2 times that and one in twelve landing on a node that's 2.5 times slower. 90% of documents are in the build cache when the run starts. A rebuild from scratch doesn't read the cache, and a comparison is a clean build of the same shard. Training reads 16 rows every half second and saves a checkpoint every 100 steps. Real datasets have thousands of shards of millions of rows, keep content hashes so a comparison can run on a sample, and often keep one set of shards per source and mix them as they load. Deleting rows from the data doesn't remove what checkpoints already learned from them.",
    "这是一个近似模型，在浏览器里实时运行，规模小到能看清每一行。数据集有 48 个分片，每片 32 行。其中 76% 的行来自四个纯文本来源，D 是其中之一，占 6%；14% 来自收据，10% 来自表格。每个来源按 3 到 10 份文档一批抓取，每份文档 2 到 6 行，各批按随机顺序写入。假设新解析器让 40% 的表格行丢了答案。假设解析一行纯文本要 0.4 秒，收据 1.2 秒，表格 1.6 秒，缓存命中的行 0.02 秒，读写一个分片另需 4 秒；每个分片实际耗时是它的 0.8 到 1.2 倍，每 12 个里有一个落在慢 2.5 倍的节点上。任务开始时 90% 的文档在构建缓存里。从头重建不读缓存，比对就是把同一个分片不走缓存再建一遍。训练每半秒读 16 行，每 100 步存一次 checkpoint。真实的数据集有成千上万个分片，每片几百万行，会保存内容哈希，好让比对只抽样进行；也常常按来源各存一套分片，读取时再混合。从数据里删掉的行，并不会从已经学过它们的 checkpoint 里消失。")
};

/* Rolling back a release: 16 serving replicas in four pools move from release B back to A, pool by pool, with a gate
   in between. Built by scripts/lab.py into episodes/artifact-bundle/interactive.html; checked headless by
   scripts/lab_check.py. A simulated case: the error rates, token frequencies and load times are assumptions, not
   measurements of a real model. The mechanism is the episode's: a tokenizer's IDs pick rows of the weights, so a
   tokenizer and weights from different releases read the wrong rows for every token whose ID moved. */
const RPS = 40, POOLS = 4, PER = 4, NR = POOLS * PER, LOAD_ALL = 30, LOAD_W = 25, VERIFY = 5, REFETCH = 10, STALE = 0.3, SOAK = 15, WIN = 15, PROMPT = 300;
const BASE = { A: 0.02, B: 0.06 };                       // share of answers wrong on each complete release: B has a regression
const MOVED = { none: 0, rare: 0.0005, common: 0.02 };   // share of a prompt's tokens whose ID differs between B's tokenizer and A's
const P0 = x => isFinite(x) ? Math.round(100 * x) + "%" : "—";
const P1 = x => isFinite(x) ? (100 * x).toFixed(1) + "%" : "—";
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const hit = (q, L) => 1 - Math.pow(1 - q, L);            // a prompt of L tokens holds at least one moved ID
const MODES = { B: { tok: "B", w: "B", whole: true }, weights: { tok: null, w: "A", whole: false }, whole: { tok: "A", w: "A", whole: true } };
const POOLNAME = i => i === 0 ? L("Pool 1 · canary", "池 1 · 灰度") : L(`Pool ${i + 1}`, `池 ${i + 1}`);

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: p0, reps: [], heap: [], next: 0, qid: 0, jid: 0, bk: [], split: 0, splitLive: 0, splitAtPin: 0, splitT: [], mixAns: 0, caught: 0, peak: 0,
    plan: null, pid: 0 };
  for (let i = 0; i < NR; i++) S.reps.push({ id: i, pool: Math.floor(i / PER), tok: "B", w: "B", load: null, inq: new Set(), out: false, gen: 0, flipPlan: -1, flipAt: -1e9 });
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const jit = () => 0.85 + 0.3 * R();
  /* in-flight requests in a binary heap by finish time */
  function push(q) { const h = S.heap; h.push(q); let i = h.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (h[j].end <= h[i].end) break; [h[i], h[j]] = [h[j], h[i]]; i = j; } }
  function pop() {
    const h = S.heap, top = h[0], last = h.pop();
    if (h.length) { h[0] = last; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a].end < h[m].end) m = a; if (b < h.length && h[b].end < h[m].end) m = b; if (m === i) break; [h[i], h[m]] = [h[m], h[i]]; i = m; } }
    return top;
  }
  const manifest = () => S.plan && S.plan.mode === "B" ? "B" : "A";   // the release whose manifest the gate checks against
  function target(r) { const m = MODES[S.plan.mode]; return { tok: m.tok || r.tok, w: m.w, whole: m.whole }; }
  /* a replica loads the new files next to the release it serves, then flips at once */
  function startLoad(r, tg, repair) {
    let dur = (tg.whole ? LOAD_ALL : LOAD_W) * jit(), tok = tg.tok, caught = false;
    if (tg.whole && S.p.verify) dur += VERIFY;
    if (tg.whole && tg.tok === "A" && r.tok === "B" && !repair && R() < STALE) {   // B's tokenizer is still cached under the same file name
      if (S.p.verify) { dur += REFETCH; caught = true; S.caught++; } else tok = "B";
    }
    r.load = { t0: S.t, until: S.t + dur, tok, w: tg.w, whole: tg.whole, repair: !!repair, caught, id: S.jid++ };
  }
  function flip(r) {
    const ld = r.load; r.load = null;
    if (ld.repair) r.out = false; else r.flipPlan = S.plan ? S.plan.id : -1;
    if (r.tok === ld.tok && r.w === ld.w) return;
    r.tok = ld.tok; r.w = ld.w; r.gen++; r.flipAt = S.t;
    if (!S.p.pin) {   // the files change under the requests that are running: they keep their token IDs but read the new weights
      let n = 0; for (const q of r.inq) { q.wEnd = r.w; if (!q.split) { q.split = true; n++; } }
      if (n) { S.split += n; S.splitLive += n; S.splitT.push(S.t); if (S.splitT.length > 300) S.splitT.shift(); }
    }
  }
  function startPlan() {
    for (const r of S.reps) if (r.load && !r.load.repair) r.load = null;
    S.plan = { id: S.pid++, mode: S.p.mode, pool: 0, state: "load", changed: false, soakEnd: 0, checked: 0, haltPool: -1, haltAt: 0, start: S.t };
    S.peak = 0; planTick();
  }
  function planTick() {
    const P = S.plan; if (!P || P.state === "done" || P.state === "halted") return;
    if (P.state === "soak") { if (S.t >= P.soakEnd) nextPool(); return; }
    let pending = false;
    for (const r of S.reps) {
      if (r.pool !== P.pool) continue;
      if (r.load) { pending = true; continue; }
      const tg = target(r);
      if (r.tok === tg.tok && r.w === tg.w) continue;
      startLoad(r, tg, false); pending = true; P.changed = true;
    }
    if (pending) return;
    if (P.changed) { P.state = "soak"; P.soakEnd = S.t + SOAK; } else nextPool();
  }
  function nextPool() { const P = S.plan; P.pool++; P.changed = false; P.checked = 0; P.state = P.pool >= POOLS ? "done" : "load"; planTick(); }
  /* the gate found a pair the manifest doesn't list: that pool leaves rotation and goes back to the last complete release */
  function halt(pool) {
    const P = S.plan, back = manifest() === "A" ? "B" : "A";
    P.state = "halted"; P.haltPool = pool; P.haltAt = S.t;
    for (const r of S.reps) {
      if (r.pool !== pool) continue;
      if (r.load && !r.load.repair) r.load = null;
      if (r.tok === back && r.w === back) continue;
      r.out = true; startLoad(r, { tok: back, w: back, whole: true }, true);
    }
  }
  function arrive() {
    S.next = S.t + expo(R, RPS);
    const live = S.reps.filter(r => !r.out); if (!live.length) return;
    const r = live[Math.floor(R() * live.length)], dur = clamp(S.p.len * Math.exp(0.6 * gauss()), 0.3, 12 * S.p.len);
    const q = { id: S.qid++, rep: r, tok: r.tok, w: r.w, wEnd: r.w, L: clamp(Math.round(PROMPT * Math.exp(0.7 * gauss())), 10, 8000), end: S.t + dur, split: false };
    r.inq.add(q); push(q);
    const P = S.plan, M = manifest();   // the trace check: a new request on a replica that flipped in this rollback must report the manifest's pair
    if (P && (P.state === "load" || P.state === "soak") && r.pool === P.pool && r.flipPlan === P.id) {
      P.checked++;
      if (S.p.trace && (q.tok !== M || q.w !== M)) halt(r.pool);
    }
  }
  function finish(q) {
    q.rep.inq.delete(q); if (q.split) S.splitLive--;
    const w = q.split ? q.wEnd : q.w, mixed = q.tok !== w, pw = 1 - (1 - BASE[w]) * (mixed ? 1 - hit(MOVED[S.p.moved], q.L) : 1);
    const bad = R() < pw ? 1 : 0, sec = Math.floor(S.t);
    let b = S.bk[S.bk.length - 1];
    if (!b || b.s !== sec) { b = { s: sec, n: 0, bad: 0, mix: 0, onA: 0 }; S.bk.push(b); if (S.bk.length > WIN + 3) S.bk.shift(); }
    b.n++; b.bad += bad; if (mixed) { b.mix++; S.mixAns++; } if (!mixed && w === "A") b.onA++;
  }
  function win() { const W = { n: 0, bad: 0, mix: 0, onA: 0 }; for (const b of S.bk) if (b.s >= S.t - WIN) { W.n += b.n; W.bad += b.bad; W.mix += b.mix; W.onA += b.onA; } return W; }
  S.next = expo(R, RPS);
  if (p0.mode !== "B") startPlan();
  return {
    get t() { return S.t; },
    advance(sec) {   // events: arrivals, finishes, replicas finishing a load, the end of a pool's watch
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 50000) {
        let tl = Infinity, lr = null; for (const r of S.reps) if (r.load && r.load.until < tl) { tl = r.load.until; lr = r; }
        const te = S.heap.length ? S.heap[0].end : Infinity, ts = S.plan && S.plan.state === "soak" ? S.plan.soakEnd : Infinity;
        const tn = Math.min(target, S.next, tl, te, ts);
        S.t = tn;
        if (tn === te) finish(pop());
        else if (tn === tl) { flip(lr); planTick(); }
        else if (tn === S.next) arrive();
        else if (tn === ts) planTick();
      }
      const W = win(); if (W.n >= 100) S.peak = Math.max(S.peak, W.bad / W.n);
    },
    set(p, id) {
      S.p = p;
      if (id === "mode") startPlan();
      else if (id === "pin") S.splitAtPin = S.split;
      if ((id === "verify" || id === "trace") && S.plan && S.plan.state === "halted") startPlan();   // try again with the new check
    },
    view() {
      const W = win(), P = S.plan;
      const pools = []; for (let i = 0; i < POOLS; i++) { const rs = S.reps.filter(r => r.pool === i); pools.push({ A: rs.filter(r => r.tok === "A" && r.w === "A" && !r.out).length, B: rs.filter(r => r.tok === "B" && r.w === "B" && !r.out).length, mix: rs.filter(r => r.tok !== r.w && !r.out).length, load: rs.filter(r => r.load).length, out: rs.filter(r => r.out).length }); }
      const live = S.reps.filter(r => !r.out), mixedReps = live.filter(r => r.tok !== r.w).length, still = S.reps.some(r => r.load);
      const allA = !still && S.reps.every(r => !r.out && r.tok === "A" && r.w === "A"), allB = !still && S.reps.every(r => !r.out && r.tok === "B" && r.w === "B");
      return { S, P, W, wrong: W.n ? W.bad / W.n : NaN, mixShare: W.n ? W.mix / W.n : 0, onA: W.n ? W.onA / W.n : 0, pools, mixedReps, allA, allB,
        poolsA: pools.filter(x => x.A === PER).length, running: S.heap.length };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Which way of rolling back from B to A gives every request the right answer, and how would you know it did? B gets more answers wrong than A did, so it has to go. Forty requests a second run on 16 replicas in four pools, and a rollback moves them one pool at a time, with a gate that checks each pool before the next. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, and so is every change of state.",
    "从 B 回滚到 A，哪种做法能让每个请求都答对？你又怎么知道它真的答对了？B 答错的比 A 多，所以要撤下来。每秒四十个请求跑在四个池共 16 个副本上，回滚一次换一个池，每换完一个池，门槛先检查再放行下一个。选下面一个问题，或者随意改左边的设置。你的每次改动和系统状态的每次变化，都会标在底部的曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or roll back with A's weights only on the left and watch the share of wrong answers.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边选只换回 A 的权重，看答错的比例怎么变。"),
  flowTitle: L("THE WHOLE JOB · ROLLING BACK ONE RELEASE", "整个任务 · 回滚一次发布"),
  enter: "full",
  speed: 16, speeds: [4, 16, 64],
  settle: 6,
  controls: [
    { id: "mode", type: "seg", label: L("Roll back", "回滚方式"), short: L("the rollback", "回滚方式"), value: "B",
      options: [["B", L("Keep B", "继续用 B")], ["weights", L("A's weights only", "只换 A 的权重")], ["whole", L("All of release A", "整套换回 A")]],
      hint: () => L("Each choice moves the replicas one pool at a time, and the gate checks a pool before the next one starts.", "每种做法都一次换一个池，门槛检查完一个池，才开始换下一个。") },
    { id: "pin", type: "check", label: L("Running requests finish on the release they started on", "进行中的请求在原来的版本上跑完"), short: L("keeping running requests on their release", "让进行中的请求留在原版本"), value: true,
      hint: p => p.pin ? L("A replica keeps the old release loaded until the requests it's running drain.", "副本把旧版本留在显存里，直到手上的请求都跑完。") : L("A replica swaps its files under the requests it's running.", "副本直接在进行中的请求底下换文件。") },
    { id: "trace", type: "check", label: L("Gate reads the release from each request's trace", "门槛读取每个请求记录的版本"), short: L("the trace check", "版本记录检查"), value: true,
      hint: p => p.trace ? L("After a replica flips, every new request must report the tokenizer and weights that A's manifest lists.", "副本切换后，每个新请求报告的分词器和权重，都必须与 A 的清单一致。") : L("The gate only checks that every replica answers, which they always do.", "门槛只检查每个副本有没有响应，而它们总会响应。") },
    { id: "verify", type: "check", label: L("Check A's files against its manifest", "按清单核对 A 的文件"), short: L("the digest check", "摘要核对"), value: true,
      hint: () => L("About one replica in three still has B's tokenizer cached under the same name. A digest check catches it before traffic, and without one it loads silently.", "约三分之一的副本缓存里还留着同名的 B 版分词器。核对摘要能在接流量之前发现它，不核对就会悄无声息地加载进来。") },
    { id: "moved", type: "seg", label: L("Token IDs that B's tokenizer moved", "B 的分词器改了哪些编号"), short: L("the moved token IDs", "改动的 token 编号"), value: "rare",
      options: [["none", L("None", "没有")], ["rare", L("Rare tokens", "冷门 token")], ["common", L("Common tokens", "常用 token")]],
      hint: p => L(`A ${PROMPT}-token prompt then holds a moved ID ${P0(hit(MOVED[p.moved], PROMPT))} of the time.`, `这样一段 ${PROMPT} 个 token 的提示里，有 ${P0(hit(MOVED[p.moved], PROMPT))} 的概率含有改过编号的 token。`) },
    { id: "len", type: "range", label: L("Answer time", "每个回答的时长"), short: L("the answer time", "回答时长"), value: 6, steps: [2, 4, 6, 10, 20, 40], fmt: v => v + " s",
      hint: p => L(`About ${num(RPS / NR * p.len)} requests are running on each replica at any moment.`, `每个副本上随时约有 ${num(RPS / NR * p.len)} 个请求在跑。`) }],
  questions: [
    { k: L("WEIGHTS ONLY", "只换权重"), q: L("Why can rolling back only the weights change the answer?", "只回滚权重，为什么会改变答案？"),
      set: { mode: "B", pin: true, trace: false, verify: true, moved: "rare", len: 6 }, speed: 16,
      try: L("B gets about 6% of answers wrong, so it has to go, and this gate only checks that replicas respond. Roll back with A's weights only and watch the blue line as each pool flips. Every replica answers, yet more answers come back wrong than with B. Then switch to all of release A.",
        "B 大约答错 6%，所以要撤下来，而这里的门槛只检查副本有没有响应。选只换 A 的权重，看每换一个池蓝线怎么走。每个副本都在正常响应，答错的却比 B 还多。然后换成整套换回 A。"),
      ans: p => { const q = MOVED[p.moved], h = hit(q, PROMPT);
        return L(`B's tokenizer gives some tokens different IDs than A's did, here ${(100 * q).toFixed(2)}% of the tokens in a typical prompt. With A's weights loaded under B's tokenizer, each of those IDs picks a row that belongs to another token in A's table, so any prompt that holds one reads the wrong thing. A ${PROMPT}-token prompt holds at least one about ${P0(h)} of the time, and longer prompts more often, which is why about ${P0(BASE.A + (1 - BASE.A) * h)} of answers or more go wrong, worse than B's 6%. Every file loads and every replica answers, so a check that only asks whether the service responds sees nothing. Rolling back all of release A brings A's tokenizer back with its weights, so every request reads the rows A was trained with, and wrong answers fall back to A's 2%. To undo a release, bring back everything that was tested with it, tokenizer and configuration included.`,
          `B 的分词器给一部分 token 换了编号，这里约占一段普通提示中 token 的 ${(100 * q).toFixed(2)}%。在 B 的分词器下加载 A 的权重，这些编号读到的都是 A 的表里属于别的 token 的那一行，所以只要提示里有一个，读进去的就是错的。一段 ${PROMPT} 个 token 的提示约有 ${P0(h)} 的概率至少含一个，提示越长越容易碰上，所以答错的比例约在 ${P0(BASE.A + (1 - BASE.A) * h)} 以上，比 B 的 6% 还差。文件都能加载，副本也都在响应，只问服务有没有回应的检查什么也看不出来。整套换回 A，分词器和权重一起回来，每个请求读到的都是 A 训练时对应的那一行，答错的比例就回到 A 的 2%。回滚要回到一起测过的整套制品，分词器和配置都包括在内。`); },
      checks: [{ run: 40, expect: v => v.allB && v.wrong > 0.03 && v.wrong < 0.1, says: "B serves every request and gets about 6% of answers wrong",
        then: { set: { mode: "weights" }, run: 240, expect: v => v.mixedReps === NR && v.wrong > 0.12 && v.onA === 0 && v.P.state === "done",
          says: "a weights-only rollback passes the health-only gate on every pool, and more answers are wrong than with B",
          then: { set: { mode: "whole" }, run: 320, expect: v => v.allA && v.wrong < 0.045 && v.onA > 0.98, says: "rolling back all of release A brings wrong answers down to A's level" } } }] },
    { k: L("RUNNING REQUESTS", "进行中的请求"), q: L("Why keep B loaded until its running requests finish?", "为什么要把 B 留到进行中的请求跑完？"),
      set: { mode: "B", pin: false, trace: true, verify: true, moved: "common", len: 20 }, speed: 16,
      try: L("Here a replica swaps its files under the requests it's running, and each answer takes about 20 s. Roll back to all of release A and watch the blue line jump when the first pool flips, with a red mark for each replica that switched requests mid-answer. Then turn on keeping running requests on their release and watch the next pools flip cleanly.",
        "这里副本直接在进行中的请求底下换文件，每个回答约 20 秒。选整套换回 A，看第一个池切换时蓝线怎样跳起来，每个在回答中途换了版本的副本都会留下一个红色标记。然后打开让进行中的请求留在原版本，看后面几个池怎样干净地切换。"),
      ans: p => { const n = RPS / NR * p.len;
        return L(`A request turns its prompt into token IDs when it starts, and every step after that feeds those IDs, and the cache built from them, to the weights. With ${p.len} s answers and ${(RPS / NR).toFixed(1)} new requests a second per replica, about ${num(n)} requests are running on each replica when it flips. If the replica swaps its files under them, they carry on with B's token IDs and A's weights, which is the mixed pair again, and with common tokens moved nearly all of them come back wrong. That's the jump after the first pool flips. Keeping them on their release means the replica holds both releases until the last of them finishes, which takes up to a minute or so here, so new requests get A and the running ones end on B. Let every request finish on the release it started with, and unload B only once they've drained.`,
          `请求一开始就把提示变成 token 编号，之后每一步都把这些编号和由它们算出的缓存交给权重。回答要 ${p.len} 秒，每个副本每秒来 ${(RPS / NR).toFixed(1)} 个新请求，所以切换的那一刻每个副本上约有 ${num(n)} 个请求在跑。副本要是在它们底下换文件，它们就拿着 B 的编号去读 A 的权重，又成了混搭组合；常用 token 改过编号时，几乎全会答错。第一个池切换后蓝线的那一跳就是这么来的。让它们留在原版本，副本就要同时放着两个版本，直到最后一个请求结束，这里最长要一分钟上下。这样新请求用 A，进行中的请求在 B 上跑完。让每个请求在开始时的版本上跑完，等它们都结束了再卸载 B。`); },
      checks: [{ run: 30, expect: v => v.allB, says: "B serves every request",
        then: { set: { mode: "whole" }, run: 55, expect: v => v.S.split > 100 && v.pools[0].A === PER && v.S.peak > 0.1,
          says: "when the first pool flips, its running requests switch mid-answer and the share of wrong answers jumps",
          then: { set: { pin: true }, run: 300, expect: v => v.S.split === v.S.splitAtPin && v.allA && v.wrong < 0.045,
            says: "with running requests kept on B, the other pools flip without switching anyone mid-answer" } } }] },
    { k: L("THE GATE", "门槛"), q: L("How can the gate tell which release gave an answer?", "门槛怎么知道答案出自哪个版本？"),
      set: { mode: "B", pin: true, trace: true, verify: true, moved: "rare", len: 6 }, speed: 16,
      try: L("This time the gate reads the tokenizer and weights versions from each new request's trace. Roll back with A's weights only and watch where the gate stops. Then switch to all of release A and watch it pass every pool.",
        "这次门槛会读取每个新请求记录下的分词器版本和权重版本。选只换 A 的权重，看门槛停在哪里。然后换成整套换回 A，看它怎样一个池一个池地放行。"),
      ans: () => L("A right answer can't show which release gave it, because B and even the mixed pair get most questions right. So the gate reads the versions each request records and compares them with A's manifest, which names the tokenizer and the weights that were tested together. After a weights-only flip, the first new request on the canary pool reports B's tokenizer with A's weights, a pair the manifest doesn't list, so the gate takes that pool out and reloads B, and only a request or two ever sees the mixed pair. The whole release passes, because every new request reports A's tokenizer and A's weights. The digest check matters for the same reason, since a tokenizer picked up from B's cache loads cleanly and answers, and only its digest or its trace shows where it came from. After every switch, check the release on the live path, pool by pool, as well as the answers.",
        "答对了，也看不出是哪个版本答的，因为 B，甚至混搭组合，大多数题也都答得对。所以门槛读取每个请求记录的版本，拿它去对 A 的清单，清单上写着一起测过的分词器和权重。只换权重之后，灰度池上第一个新请求就报告了 B 的分词器和 A 的权重，清单里没有这一对，门槛于是把这个池撤下来，重新加载 B，只有一两个请求碰到过混搭组合。整套换回 A 就能通过，因为每个新请求报告的都是 A 的分词器和 A 的权重。核对摘要也是同一个道理，从 B 的缓存里拿到的分词器照样能加载、能回答，只有摘要或版本记录才能看出它的来历。每次切换之后，除了看答案，还要一个池一个池地检查线上实际用的版本。"),
      checks: [{ run: 30, expect: v => v.allB, says: "B serves every request",
        then: { set: { mode: "weights" }, run: 120, expect: v => v.P.state === "halted" && v.P.haltPool === 0 && v.allB && v.S.mixAns < 20,
          says: "the trace check stops a weights-only rollback at the canary pool after only a few mixed answers, and the pool goes back to B",
          then: { set: { mode: "whole" }, run: 320, expect: v => v.P.state === "done" && v.allA && v.wrong < 0.045, says: "the whole release passes the trace check on every pool and wrong answers fall to A's level" } } }] }],

  probe: (v, p) => ({ plan: v.P ? v.P.mode + " " + v.P.state + " pool " + (v.P.pool + 1) : "-", wrong: P1(v.wrong), mixed: P0(v.mixShare), onA: P0(v.onA), mixedReps: v.mixedReps,
    split: v.S.split, peak: P1(v.S.peak), mixAns: v.S.mixAns, caught: v.S.caught, pools: v.pools.map(x => x.A + "A" + x.B + "B" + x.mix + "m").join(" ") }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, P = v.P, pair = r => r.tok === "A" && r.w === "A" ? 0 : r.tok === "B" && r.w === "B" ? 1 : 3, dot = r => ["r" + r.id, pair(r)];
    const load = S.reps.filter(r => r.load && !r.load.repair), out = S.reps.filter(r => r.out);
    const jobs = load.map(r => ["j" + r.load.id, r.load.tok === "A" && r.load.w === "A" ? 0 : r.load.tok === "B" && r.load.w === "B" ? 1 : 4, "eval"]);
    const caught = load.filter(r => r.load.caught).length;
    let gt;
    if (P && P.state === "halted") gt = L("stopped\nbad pair", "已叫停\n版本不配");
    else if (!p.trace) gt = L("health only\nall answer", "只查健康\n全部响应");
    else if (P && (P.state === "load" || P.state === "soak")) gt = L(`trace check\n${P.checked} ok`, `版本检查\n${P.checked} 个通过`);
    else gt = L("trace check\nidle", "版本检查\n空闲");
    return {
      train: { text: L("releases\nA and B", "两个版本\nA 和 B") },
      eval: { text: L("each tested\nas a bundle", "各自整套\n测过") },
      bundle: { dots: jobs.concat(out.map(dot)), text: "\n\n" + (load.length || out.length ? L(`${load.length + out.length} loading`, `${load.length + out.length} 个在加载`) : L("idle", "空闲")) + (caught ? L(`\n${caught} bad digest`, `\n${caught} 个摘要不符`) : "") },
      canary: { dots: S.reps.filter(r => r.pool === 0 && !r.out).map(dot), text: "\n\n" + L("pool 1", "池 1") },
      gate: { text: gt },
      full: { dots: S.reps.filter(r => r.pool > 0 && !r.out).map(dot), text: "\n\n" + L("pools 2–4", "池 2–4") }
    };
  },
  verdict(v, p) {
    const P = v.P;
    if (P && P.state === "halted") return { head: L("Gate stopped the rollback", "门槛叫停了回滚"), cls: "warn", hot: "gate",
      text: L(`A new request on ${POOLNAME(P.haltPool).toLowerCase()} reported B's tokenizer with A's weights, a pair A's manifest doesn't list, so the gate took that pool back to B, and ` + (P.mode === "weights" ? "rolling back all of release A tries again." : "turning on the digest check tries again."), `${POOLNAME(P.haltPool)}上的一个新请求报告了 B 的分词器和 A 的权重，A 的清单里没有这一对，所以门槛把这个池退回了 B，` + (P.mode === "weights" ? "改成整套换回 A 就会再试一次。" : "打开摘要核对就会再试一次。")) };
    if (v.mixedReps > 0) return { head: L("Tokenizer and weights don't match", "分词器和权重对不上"), cls: "bad", hot: "bundle",
      text: L(`${v.mixedReps} of ${NR} replicas run B's tokenizer with A's weights, so ${P0(v.mixShare)} of answers come from a mixed pair while every replica still answers.`, `${NR} 个副本里有 ${v.mixedReps} 个用 B 的分词器配 A 的权重，${P0(v.mixShare)} 的回答出自这种混搭组合，可每个副本照常响应。`) };
    if (v.S.splitLive > 0) return { head: L("Running requests switched release", "进行中的请求换了版本"), cls: "bad", hot: P && P.pool < POOLS ? (P.pool === 0 ? "canary" : "full") : "full",
      text: L(`${v.S.splitLive} requests that started on B now read A's weights with B's token IDs, and each one whose prompt holds a moved ID comes back wrong.`, `${v.S.splitLive} 个在 B 上开始的请求，正拿着 B 的 token 编号读 A 的权重，提示里只要有一个改过编号的 token 就会答错。`) };
    if (P && (P.state === "load" || P.state === "soak")) return { head: L("Rolling back pool by pool", "正在一个池一个池地回滚"), cls: "good", hot: P.pool === 0 ? "canary" : "full",
      text: P.state === "load" ? L(`${POOLNAME(P.pool)} is loading the new files next to the release it serves, and the gate checks it once it flips.`, `${POOLNAME(P.pool)}正在旧版本旁边加载新文件，切换后门槛再检查。`)
        : L(`${POOLNAME(P.pool)} has flipped, and the gate watches it for another ${fmtT(Math.max(0, P.soakEnd - v.S.t))} before the next pool starts.`, `${POOLNAME(P.pool)}已经切换，门槛还要再看 ${fmtT(Math.max(0, P.soakEnd - v.S.t))}，然后开始换下一个池。`) };
    if (v.allA) return { head: L("All of release A serves", "整套 A 在服务"), cls: "good",
      text: L("Every replica runs A's tokenizer and A's weights, so wrong answers are back at A's usual 2%.", "每个副本都用 A 的分词器和 A 的权重，答错的比例回到 A 平常的 2%。") };
    return { head: L("B serves every request", "所有请求都由 B 处理"), cls: "warn", hot: "full",
      text: L("B gets about 6% of answers wrong where A got 2%, so it should be rolled back.", "B 大约答错 6%，A 只有 2%，所以该回滚了。") };
  },
  metrics(v, p) {
    return [
      [L("Wrong answers", "答错的比例"), P1(v.wrong), L("last 15 s · A 2%, B 6%", "最近 15 秒 · A 2%，B 6%")],
      [L("Answers from a mixed pair", "来自混搭组合的回答"), P0(v.mixShare), L(`${v.mixedReps} of ${NR} replicas mismatched`, `${NR} 个副本中 ${v.mixedReps} 个不配套`)],
      [L("Switched mid-answer", "回答到一半换了版本"), num(v.S.split), p.pin ? L("running requests stay on their release", "进行中的请求留在原版本") : L("files change under running requests", "文件在进行中的请求底下被换")],
      [L("Pools on all of release A", "整套换成 A 的池"), `${v.poolsA} / ${POOLS}`, p.trace ? L("gate reads each request's trace", "门槛读取每个请求的版本记录") : L("gate checks health only", "门槛只查健康")]];
  },
  formula(p, v) {
    const q = MOVED[p.moved], h = hit(q, PROMPT), n = RPS / NR * p.len;
    return L(`a ${PROMPT}-token prompt holds a moved ID: 1 − (1 − ${(100 * q).toFixed(2)}%)^${PROMPT} = ${P1(h)}
answers wrong on the mixed pair ≈ 2% + ${P1(h)} of the rest ≈ ${P1(BASE.A + (1 - BASE.A) * h)} for that length
running on a replica when it flips ≈ ${RPS}/s ÷ ${NR} × ${p.len} s ≈ ${num(n)} requests
one pool ≈ ${LOAD_ALL} s to load${p.verify ? ` + ${VERIFY} s of digests` : ""} + ${SOAK} s watched, four pools ≈ ${fmtT(POOLS * (LOAD_ALL + (p.verify ? VERIFY : 0) + SOAK))}`,
      `${PROMPT} 个 token 的提示含有改号 token：1 − (1 − ${(100 * q).toFixed(2)}%)^${PROMPT} = ${P1(h)}
混搭组合的答错率 ≈ 2% + 其余部分的 ${P1(h)} ≈ ${P1(BASE.A + (1 - BASE.A) * h)}（按这个长度）
副本切换时手上的请求 ≈ ${RPS}/秒 ÷ ${NR} × ${p.len} 秒 ≈ ${num(n)} 个
一个池 ≈ 加载 ${LOAD_ALL} 秒${p.verify ? ` + 核对摘要 ${VERIFY} 秒` : ""} + 观察 ${SOAK} 秒，四个池 ≈ ${fmtT(POOLS * (LOAD_ALL + (p.verify ? VERIFY : 0) + SOAK))}`);
  },
  chart: {
    title: L("SHARE OF ANSWERS THAT ARE WRONG, %, AND ANSWERS FROM ALL OF RELEASE A", "答错的回答占比（%）与整套 A 给出的回答占比"), every: 1, span: 240,
    series: [
      { key: "wrong", label: L("answers that are wrong, last 15 s", "最近 15 秒答错的比例"), color: "blue" },
      { key: "base", label: L("A's usual share of wrong answers", "A 平常的答错比例"), color: "ink-3", dash: true },
      { key: "onA", label: L("answers from all of release A, %", "整套 A 给出的回答（%）"), color: "orange", axis: "right" }],
    sample: v => ({ wrong: isFinite(v.wrong) ? 100 * v.wrong : undefined, base: 100 * BASE.A, onA: Math.round(100 * v.onA) }),
    ticks: v => v.S.splitT.map(t => [t, "red"]), tickColor: "red", tickLabel: L("a replica switched requests mid-answer", "副本在回答中途换了版本")
  },
  zoom: {
    height: 214,
    caption: () => L("ZOOM INTO THE RELEASE BUNDLE · WHAT EACH REPLICA HAS LOADED", "放大发布制品 · 每个副本加载了什么"),
    note: (p, v) => L(`${num(v.running)} requests running`, `${num(v.running)} 个请求在跑`),
    legend: [["blue", L("release A's file", "A 版的文件")], ["orange", L("release B's file", "B 版的文件")], ["red", L("a request on a mixed pair", "跑在混搭组合上的请求")], ["amber", L("loading new files", "正在加载新文件")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, P = v.P, small = w < 500, fs = small ? 9 : 11, gap = small ? 5 : 10, cw = (w - gap * (POOLS - 1)) / POOLS, top = 34, rh = (h - top) / PER;
      const rc = x => x === "A" ? C.blue : C.orange;
      for (let i = 0; i < POOLS; i++) {
        const x0 = i * (cw + gap), pl = v.pools[i];
        let st = pl.A === PER ? L("all of A", "整套 A") : pl.B === PER ? L("on B", "在 B 上") : pl.mix ? L("mixed pair", "混搭") : L("switching", "切换中"), sc = C.ink3;
        if (pl.out) { st = L("taken out", "已撤下"); sc = C.red; }
        else if (P && P.pool === i && P.state === "load") { st = L("loading", "加载中"); sc = C.amber; }
        else if (P && P.pool === i && P.state === "soak") { st = L(`watched · ${Math.ceil(Math.max(0, P.soakEnd - S.t))} s`, `观察中 · ${Math.ceil(Math.max(0, P.soakEnd - S.t))} 秒`); sc = C.blue; }
        if (pl.mix && !pl.out) sc = C.red;
        g.textAlign = "left"; g.fillStyle = C.ink; g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.fillText(K.clip(g, POOLNAME(i), cw), x0, 12);
        g.fillStyle = sc; g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.fillText(K.clip(g, st, cw), x0, 26);
        S.reps.filter(r => r.pool === i).forEach((r, k) => {
          const y = top + k * rh, ch = rh - 6, bs = Math.min(small ? 12 : 16, ch / 2 - 1), mixed = r.tok !== r.w;
          K.round(g, x0, y, cw, ch, 5); g.fillStyle = r.out ? C.redSoft : C.paper; g.fill(); g.strokeStyle = mixed && !r.out ? C.red : C.line2; g.lineWidth = mixed && !r.out ? 2 : 1; g.stroke();
          /* the two files that have to match: T the tokenizer, W the weights */
          g.font = `700 ${small ? 8 : 9.5}px ui-monospace,Menlo,monospace`; g.textAlign = "center";
          [["T", r.tok], ["W", r.w]].forEach(([lab, rel], j) => { const bx = x0 + 4 + j * (bs + 3), by = y + 4; g.fillStyle = rc(rel); g.fillRect(bx, by, bs, bs); g.fillStyle = C.paper; g.fillText(lab, bx + bs / 2, by + bs / 2 + 3.5); });
          /* the requests running on it: blue on all of A, orange on all of B, red on a mixed pair */
          let na = 0, nb = 0, nm = 0; for (const q of r.inq) { const ww = q.split ? q.wEnd : q.w; if (q.tok !== ww) nm++; else if (ww === "A") na++; else nb++; }
          const bx0 = x0 + 4 + 2 * (bs + 3) + 3, bw = Math.max(4, x0 + cw - 4 - bx0), scale = bw / Math.max(10, 2.2 * RPS / NR * p.len), by = y + 4 + bs / 2 - 3;
          let xx = bx0; for (const [n, c] of [[na, C.blue], [nb, C.orange], [nm, C.red]]) { const ww = Math.min(n * scale, bx0 + bw - xx); if (ww > 0) { g.fillStyle = c; g.fillRect(xx, by, ww, 6); xx += ww; } }
          /* a load in progress, and a digest that didn't match */
          if (r.load) {
            const f = clamp((S.t - r.load.t0) / Math.max(0.01, r.load.until - r.load.t0), 0, 1), ly = y + ch - 7;
            g.fillStyle = C.fill; g.fillRect(x0 + 4, ly, cw - 8, 4); g.fillStyle = C.amber; g.fillRect(x0 + 4, ly, (cw - 8) * f, 4);
            if (r.load.caught && !small) { g.fillStyle = C.red; g.font = `600 ${fs - 1}px Inter,system-ui,sans-serif`; g.textAlign = "right"; g.fillText(K.clip(g, L("digest ✗ · fetched again", "摘要不符 · 重新拉取"), cw - 12), x0 + cw - 5, ly - 3); }
          }
        });
      }
    }
  },
  how: [
    [L("A request takes a replica", "请求落到一个副本上"), L("Forty requests a second go to the 16 replicas, four in each pool, at random. Each request is tokenized when it starts, so its token IDs come from that replica's tokenizer, and the replica answers it with whatever weights it holds.",
      "每秒四十个请求随机分给 16 个副本，每个池四个。请求一开始就被分词，所以它的 token 编号来自那个副本的分词器，回答它的则是副本手上的权重。")],
    [L("A rollback loads files pool by pool", "回滚一个池一个池地加载文件"), L("Rolling back loads the chosen files on one pool at a time, next to the release it's serving. With all of release A, every file is hashed and compared with A's manifest, and a tokenizer picked up from B's cache fails that check and is fetched again.",
      "回滚时一次只给一个池加载选定的文件，放在正在服务的版本旁边。整套换回 A 时，每个文件都要算摘要、对 A 的清单，从 B 的缓存里拿到的分词器过不了这一关，要重新拉取。")],
    [L("The replica flips", "副本切换"), L("Once its files are in, a replica flips at once and new requests get them. A request that was already running either stays on the old release until it finishes, or, if it isn't kept there, carries on with its old token IDs and the new weights.",
      "文件加载完，副本立即切换，新请求就用新文件。已经在跑的请求，要么留在旧版本上跑完，要么在没人护着时拿着旧编号接着读新权重。")],
    [L("The gate checks the pool", "门槛检查这个池"), L("After a pool flips, the gate watches it for 15 s before the next pool starts. A health check always passes, because every replica answers. A trace check reads the tokenizer and weights versions from each new request and stops at the first pair A's manifest doesn't list, taking that pool back to B.",
      "一个池切换后，门槛先看 15 秒，再开始换下一个池。健康检查总能通过，因为每个副本都在响应。版本检查读取每个新请求记录的分词器和权重版本，一旦碰到 A 的清单里没有的组合就叫停，把这个池退回 B。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the share of answers that came back wrong over the last 15 s, and the dashed line is A's usual 2%. The orange line on the right axis is the share of answers that came from all of release A, both files, so a rollback that never brings A's tokenizer back leaves it at zero. A red mark on the time axis is a replica that switched requests mid-answer. Each change you make is marked with a solid line, and the moments the state changes with dashed ones.",
      "蓝线是最近 15 秒答错的比例，虚线是 A 平常的 2%。橙线对应右轴，是两样文件都来自 A 的回答所占的比例，所以一次始终没把 A 的分词器换回来的回滚，橙线会一直是零。时间轴上的红色标记表示有副本在回答中途换了版本。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is a simulated case with made-up numbers, not a measurement of a real model. B is assumed to get 6% of answers wrong and A 2%. A prompt's length is drawn from a log-normal distribution with a median of 300 tokens, and on a mixed pair a request is assumed to come back wrong whenever its prompt holds a token whose ID moved, since that ID then reads another token's row. Rare tokens moved means 0.05% of a prompt's tokens, and common tokens 2%. Answer times are log-normal around the value you set. A replica takes 30 s ± 15% to load a whole release, mostly the weights, or 25 s for the weights alone, and hashing every file against the manifest adds 5 s. About one replica in three is assumed to still have B's tokenizer cached under the same file name, and fetching the right one again takes 10 s. A replica can hold two releases at once while the old one drains, and capacity is never short. Real rollouts differ, for example by starting fresh replicas and draining the old ones, or by routing on a release ID at the load balancer, but the tokenizer and the weights still have to come from the same tested release.",
    "这是一个用编造数字模拟的案例，不是对真实模型的测量。假设 B 答错 6%，A 答错 2%。提示长度取自对数正态分布，中位数 300 个 token；在混搭组合上，只要提示里有一个改过编号的 token，就假设这个请求答错，因为那个编号读到的是别的 token 的那一行。冷门 token 改号指一段提示中 0.05% 的 token，常用 token 指 2%。回答时长按你设的值做对数正态分布。副本加载一整套版本需要 30 秒 ± 15%，主要花在权重上，只加载权重是 25 秒，逐个文件算摘要对清单再加 5 秒。假设约三分之一的副本缓存里还留着同名的 B 版分词器，重新拉取正确的那份需要 10 秒。副本在旧版本排空期间可以同时放两个版本，算力也不会不够。真实的回滚做法各有不同，比如新起一批副本再排空旧的，或者在负载均衡器上按版本号路由，但分词器和权重都必须来自同一个测过的版本。")
};

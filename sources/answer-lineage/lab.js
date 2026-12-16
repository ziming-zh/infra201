/* Answer lineage: a stock assistant that answers from an index of parsed scans, live. Built by scripts/lab.py into
   episodes/answer-lineage/interactive.html; checked headless by scripts/lab_check.py.
   The inventory, the parsers and the snapshots are synthetic, as in the episode. The server is Llama 3.1 8B
   (config.json on Hugging Face) on one L40S (NVIDIA datasheet: 48 GB, 864 GB/s, 362 TFLOPS dense BF16). */
const GPU = { mem: 48 * GB, bw: 864e9, flops: 362e12 }, PARAMS = 8.03e9, W = PARAMS * 2, KVT = 2 * 32 * 8 * 128 * 2;   // KVT: bytes of KV per token
const POOL = Math.floor((GPU.mem * 0.9 - W - 1.5 * GB) / KVT), MAXB = 128, BWEFF = 0.8, MFU = 0.5, LOAD = 2 * GB, WARM = 4, QCAP = 3000;
const PROMPT = 1000, OUT = 50;   // tokens: instructions, the question and three passages; a short answer
const PAGES = 3000, OLD = 2600, MAXP = 4000, LAYOUT = 0.15, PARSE = 20, CHECK = 20, INGEST = 15, MISCOPY = 0.004;
const DOWN = W / LOAD + WARM, LAYPC = Math.round(LAYOUT * 100);
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const KINDS = { ok: 2, parser: 3, model: 3, missing: 4 };   // dot colors: green, red, amber

function makeSim(p0) {
  const R = makeRng(p0.seed), vary = x => Math.max(1, Math.round(x * (0.5 + R())));
  const S = { t: 0, goal: 0, p: p0, next: 0, id: 0, queue: [], run: [], free: POOL, readyAt: 0, done: [], recent: [], traces: [], qhist: [],
    pages: [], live: null, build: null, nextIngest: INGEST, redeploys: 0, rej: 0, nb: 0, switchedAt: null };
  for (let i = 0; i < PAGES; i++) S.pages.push({ v: 10 + Math.floor(R() * 80), two: R() < LAYOUT });
  const code = x => x === "A" ? 1 : 2;
  const snap = (name, parser, n) => { const rows = new Uint8Array(MAXP); rows.fill(code(parser), 0, n); return { name, parser, rows, n }; };
  const SNAPS = { J: snap("J", "B", PAGES), I: snap("I", "A", OLD) };
  /* a rebuild reads every page with the parser set now, runs a regression check, then takes all traffic in one switch */
  function startBuild() { S.nb++; const end = S.t + S.pages.length / PARSE; S.build = { name: S.nb > 1 ? "K" + S.nb : "K", parser: S.p.parser, t0: S.t, end, ready: end + CHECK }; }
  function finishBuild() { const b = S.build; S.live = snap(b.name, b.parser, S.pages.length); S.build = null; S.switchedAt = S.t; }
  function route(p) {
    if (p.index === "K") { startBuild(); if (!S.live) S.live = SNAPS.J; }
    else { S.build = null; S.live = SNAPS[p.index] || SNAPS.J; }
  }
  function ingest() {   // a new sheet is read by the parser set now and added to the live snapshot
    if (S.pages.length < MAXP) {
      S.live.rows[S.pages.length] = code(S.p.parser); S.live.n++;
      S.pages.push({ v: 10 + Math.floor(R() * 80), two: R() < LAYOUT });
      if (S.build) { S.build.end += 1 / PARSE; S.build.ready += 1 / PARSE; }
    }
    S.nextIngest += INGEST;
  }
  /* retrieval happens as the question arrives: the passage holds whatever the parser extracted when this snapshot was built */
  function arrive() {
    const pg = Math.floor(R() * S.pages.length), page = S.pages[pg], s = S.live, c = s.rows[pg];
    const got = c ? (c === 2 && page.two ? page.v - 5 : page.v) : null;
    const tr = { id: S.id++, v: page.v, snap: s.name, parser: c === 1 ? "A" : c === 2 ? "B" : "", got, ans: null, model: "", kind: !c ? "missing" : got !== page.v ? "parser" : "ok" };
    const r = { id: tr.id, tr, P: vary(PROMPT), O: vary(OUT), gen: 0, stage: 1 }; r.redo = r.P;
    if (S.queue.length >= QCAP) S.rej++; else S.queue.push(r);
    S.next += expo(R, S.p.rate);
  }
  function finish(r) {   // the model copies the passage's number, and slips now and then
    const tr = r.tr; tr.model = S.p.model;
    if (tr.got !== null) { tr.ans = tr.got; if (R() < MISCOPY) { tr.ans += (R() < .5 ? -1 : 1) * (1 + Math.floor(R() * 3)); if (tr.kind === "ok") tr.kind = "model"; } }
    S.traces.push(tr); if (S.traces.length > 12) S.traces.shift();
    S.recent.push([r.id, KINDS[tr.kind]]); if (S.recent.length > 8) S.recent.shift();
    S.done.push([S.t, tr.kind]);
  }
  function redeploy() {   // the running answers go back to the queue and start again once the new weights are up
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; S.free += r.P + r.O; r.gen = 0; r.redo = r.P; r.stage = 1; S.queue.unshift(r); }
    S.run = []; S.readyAt = S.t + DOWN; S.redeploys++;
  }
  function step(target) {
    while (S.next <= S.t) arrive();
    while (S.nextIngest <= S.t) ingest();
    if (S.build && S.t >= S.build.ready) finishBuild();
    const ev = Math.min(target, S.next, S.nextIngest, S.build ? S.build.ready : Infinity);
    if (S.t < S.readyAt) { S.t = Math.min(ev, S.readyAt); return; }
    for (const r of S.run) if (r.stage === 2) r.stage = 3;
    const adm = []; let budget = 8192;   // the scheduler reserves a call's whole KV before admitting it
    while (S.queue.length && S.run.length + adm.length < MAXB) {
      const r = S.queue[0];
      if (r.P + r.O > S.free || (adm.length && budget < r.redo)) break;
      S.queue.shift(); S.free -= r.P + r.O; budget -= r.redo; adm.push(r); r.stage = 2;
    }
    if (!S.run.length && !adm.length) { S.t = Math.max(S.t, ev); return; }
    let kv = 0, pre = 0; for (const r of S.run) kv += r.P + r.gen; for (const r of adm) pre += r.redo;
    S.t += (S.run.length ? (W + kv * KVT) / (GPU.bw * BWEFF) : 0) + 2 * PARAMS * pre / (GPU.flops * MFU) + 3e-4;
    for (const r of S.run) r.gen++;
    for (const r of adm) { r.gen = 1; r.redo = 0; S.run.push(r); }
    for (let i = S.run.length - 1; i >= 0; i--) { const r = S.run[i]; if (r.gen >= r.O) { S.run.splice(i, 1); S.free += r.P + r.O; finish(r); } }
  }
  route(p0);
  S.next = expo(R, p0.rate);
  return {
    get t() { return S.t; },
    advance(sec) {   // the goal clock keeps the sim on real time: a step that overshoots one frame is paid back in the next
      S.goal += sec; const target = S.goal; let k = 0;
      while (S.t < target && k++ < 4000) step(target);
      S.qhist.push([S.t, S.queue.length]);
      while (S.qhist.length && S.qhist[0][0] < S.t - 60) S.qhist.shift();
      while (S.done.length && S.done[0][0] < S.t - 120) S.done.shift();
    },
    set(p, id) {
      const old = S.p; S.p = p;
      if (id === "model") redeploy();
      else if (id === "index") route(p);
      else if (id === "parser" && p.index === "K" && p.parser !== old.parser) startBuild();   // a rebuild in progress starts over with the new parser
    },
    view() {
      /* shares over the last 40 s, or 80 answers when traffic is light; rates over the last 10 s so a redeploy shows as a gap */
      const win = Math.max(40, 80 / S.p.rate), c = { ok: 0, parser: 0, model: 0, missing: 0 }, r10 = { ok: 0, wrong: 0, missing: 0 };
      let n = 0;
      for (let i = S.done.length - 1; i >= 0 && S.done[i][0] >= S.t - win; i--) {
        const k = S.done[i][1]; n++; c[k]++;
        if (S.done[i][0] >= S.t - 10) { if (k === "ok") r10.ok++; else if (k === "missing") r10.missing++; else r10.wrong++; }
      }
      const span = Math.min(10, S.t) || 1, sh = x => n ? x / n : 0, wrong = c.parser + c.model;
      const q = S.queue.length, qh = S.qhist.filter(x => x[0] >= S.readyAt), known = qh.length && S.t - qh[0][0] >= 20;
      const growing = q >= QCAP * .9 || (q > 12 && known && q > qh[0][1] + 4);
      const b = S.build, frac = b ? clamp((S.t - b.t0) / Math.max(1e-9, b.end - b.t0), 0, 1) : 0;
      return { S, n, win, c, okShare: sh(c.ok), parShare: sh(c.parser), misShare: sh(c.missing), modShare: sh(c.model), wrongShare: sh(wrong),
        firstPar: wrong ? c.parser / wrong : 0, ok: r10.ok / span, wrong: r10.wrong / span, missing: r10.missing / span,
        down: S.t < S.readyAt, growing, live: S.live.name, frac, testing: !!b && S.t >= b.end, used: (POOL - S.free) / POOL };
    }
  };
}

const pc = x => Math.round(x * 100) + "%";
const LAB = {
  makeSim,
  lede: L("Which change made the assistant give wrong counts? A stock assistant answers questions about 3,000 scanned inventory sheets from an index built out of those scans, and this week both the parser that builds the index and the model changed. Each answer is traced step by step back to its scan in the close-up, so you can see where its number first went wrong, and every change you make is marked on the curve at the bottom.",
    "到底是哪次变更让助手报错了数？一个库存助手回答关于 3,000 张扫描库存单的问题，答案来自用这些扫描件建出的索引。这周，建索引用的解析器和模型都换过。放大图把每个回答一步步追回到它的扫描件，能看出数字最早是在哪一步出错的。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change the parser, the index or the model on the left, and watch where the red starts in the traces.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边改解析器、索引或模型，看记录里红色从哪一步开始。"),
  flowTitle: L("THE WHOLE JOB · AN ASSISTANT ANSWERING FROM AN INDEX", "整个任务 · 一个靠检索作答的助手"),
  enter: "ctx",
  speed: 4,
  settle: 8,
  controls: [
    { id: "parser", type: "seg", label: L("Parser for new pages", "新页面用的解析器"), short: L("the parser", "解析器"), value: "B", options: [["A", L("A · earlier", "A · 旧版")], ["B", L("B · new", "B · 新版")]],
      hint: () => L(`Parser B misreads the ${LAYPC}% of scans in a two-column layout. A parser change reads pages from now on, and a rebuild uses it for every page.`, `解析器 B 会读错 ${LAYPC}% 的扫描件，它们是双栏排版。换解析器只影响以后读进来的页面，重建索引时每一页都用它重读。`) },
    { id: "index", type: "select", label: L("Index the assistant searches", "助手检索的索引"), short: L("the index", "索引"), value: "J",
      options: [["J", L("J · live, built with parser B", "J · 线上的，解析器 B 建的")], ["I", L("I · last week’s, built with parser A", "I · 上周的，解析器 A 建的")], ["K", L("Rebuild with the parser above", "用上面的解析器重建")]],
      hint: p => p.index === "I" ? L(`I is missing the ${PAGES - OLD} pages added this week.`, `I 里没有这周新加的 ${PAGES - OLD} 页。`)
        : p.index === "K" ? L(`A rebuild reads every page at ${PARSE} pages a second and runs a ${CHECK} s regression check, while the old snapshot keeps serving.`, `重建时每秒读 ${PARSE} 页，再跑 ${CHECK} 秒回归测试，在此期间旧快照照常服务。`)
        : L(`J holds all ${num(PAGES)} pages. New pages are added to the live snapshot.`, `J 里有全部 ${num(PAGES)} 页。新页面都加进线上的快照。`) },
    { id: "model", type: "seg", label: L("Model", "模型"), short: L("the model", "模型"), value: "r2", options: [["r2", L("Release 2 · new", "第 2 版 · 新")], ["r1", L("Release 1 · before", "第 1 版 · 旧")]],
      hint: () => L(`Changing the model redeploys the server, so nothing is answered for about ${Math.round(DOWN)} s.`, `换模型要重新部署，大约 ${Math.round(DOWN)} 秒里没有回答。`) },
    { id: "rate", type: "range", label: L("Questions", "提问速率"), short: L("the question rate", "提问速率"), value: 3, steps: [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15], fmt: v => v + L(" per s", " 条/秒"),
      hint: () => L("Each asks how many boxes of one item are left, on a sheet picked at random.", "每条问的是随机一张库存单上某样东西还剩几箱。") }],
  questions: [
    { k: L("THE MODEL OR THE INDEX", "是模型还是索引"), q: L("Counts went wrong in a week when the model and the parser both changed. Which one did it?", "这周模型和解析器都换了，数字开始报错。是哪一个造成的？"),
      set: { parser: "B", index: "J", model: "r2", rate: 3 }, speed: 4,
      try: L("Each row in the close-up is one answer traced back to its scan, and a red outline marks the first step that no longer matches it. Read where the outlines sit, then roll the model back to release 1 and watch the wrong answers on the right axis.",
        "放大图里每一行是一个回答，一路追回到它的扫描件，红框标出第一处和扫描件对不上的环节。先看红框落在哪一列，再把模型退回第 1 版，看右轴上的错误回答。"),
      ans: (p, v) => L(`About ${pc(v.wrongShare)} of the answers are wrong, and ${pc(v.firstPar)} of those traces first differ at the parser. The scan says one number and the text parser B extracted already says another, so the index, the passage and the answer all repeat it. Rolling the model back is a replay that changes only the model. After the short gap for the redeploy the wrong answers come back at the same rate, because the model copies the passage faithfully. The odd trace that first differs at the answer is the model miscopying about one answer in 250, with either release. So the parser is the change to undo, and the next question shows why switching it isn’t enough on its own.`,
        `大约 ${pc(v.wrongShare)} 的回答是错的，其中 ${pc(v.firstPar)} 的记录第一处差异出在解析器。扫描件上是一个数，解析器 B 提取出的文字已经是另一个数，于是索引、检索段落和回答全都照搬。把模型退回旧版，相当于只改模型这一处做一次重放。重新部署的那一小段空白过后，错误回答照旧，因为模型只是如实抄了段落。偶尔有记录的第一处差异在回答这一列，那是模型抄错了，大约 250 个回答里有一个，两个版本都一样。所以要撤回的是解析器，下一个问题会说明为什么光换回解析器还不够。`),
      checks: [{ run: 90, expect: v => v.parShare > .06 && v.firstPar > .85, says: "a share of answers are wrong, and nearly all of their traces first differ at the parser",
        then: { set: { model: "r1" }, run: 120, expect: v => v.S.redeploys === 1 && v.parShare > .06 && v.live === "J", says: "rolling the model back adds a gap but the wrong answers stay" } }] },
    { k: L("THE OLD ROWS STAY", "旧的行还在"), q: L("Parser A reads these scans correctly. Why are the answers still wrong after switching back to it?", "解析器 A 能把这些扫描件读对。为什么换回 A 以后，回答还是错的？"),
      set: { parser: "B", index: "J", model: "r2", rate: 3 }, speed: 16,
      try: L("Switch the parser to A and give it a minute, and the wrong answers keep coming. Then set the index to rebuild with the parser above, and watch the build in the first stage and the curve once traffic moves to the new snapshot.",
        "把解析器换成 A，等一分钟，错误回答照样出现。再把索引设成用上面的解析器重建，看第一格里的重建进度，以及流量切到新快照之后的曲线。"),
      ans: () => L(`Switching the parser only changes how pages are read from now on, and snapshot J still holds the ${num(PAGES)} rows parser B wrote. So the passages stay wrong, and so do the answers. A rebuild reads every page again with parser A, ${num(PAGES)} pages at ${PARSE} a second, which takes about ${Math.round(PAGES / PARSE)} s. Then the new snapshot passes a ${CHECK} s regression check and traffic moves over in one switch, so the old index serves until the new one is ready and there’s no gap. From then on every trace matches its scan from end to end. When you fix a step whose output was stored, rebuild what it stored, and check in the trace that answers come from the new snapshot.`,
        `换解析器只改变以后怎么读页面，快照 J 里还是解析器 B 写下的 ${num(PAGES)} 行。所以检索到的段落还是错的，回答也一样。重建会用解析器 A 把每一页重读一遍，${num(PAGES)} 页、每秒 ${PARSE} 页，大约要 ${Math.round(PAGES / PARSE)} 秒。新快照再通过 ${CHECK} 秒的回归测试，流量一次性切过去，所以新索引准备好之前旧索引照常服务，中间没有空白。从此每条记录从头到尾都和扫描件对得上。修好的环节如果产出过存下来的数据，就要把这些数据重建，再从记录里确认回答来自新快照。`),
      checks: [{ run: 90, expect: v => v.parShare > .06, says: "with parser B in snapshot J a share of answers are wrong",
        then: { set: { parser: "A" }, run: 120, expect: v => v.parShare > .06 && v.live === "J", says: "switching the parser to A leaves the wrong rows in J",
          then: { set: { index: "K" }, run: 260, expect: v => v.live === "K" && v.c.parser === 0 && v.c.missing === 0 && v.n > 60, says: "after the rebuild with parser A, every answer comes from K and none first differs at the parser" } } }] },
    { k: L("ROLL IT ALL BACK", "整个退回去"), q: L("Why not roll the index back to last week’s snapshot?", "为什么不把索引退回上周的快照？"),
      set: { parser: "B", index: "J", model: "r2", rate: 3 }, speed: 16,
      try: L("Set the index to I, last week’s snapshot, which parser A built. Watch the wrong counts and the unanswered questions on the right axis. Then switch the parser to A and set the index to rebuild.",
        "把索引换成 I，也就是上周用解析器 A 建的快照，看右轴上的错误回答和答不上来的问题。然后把解析器换成 A，再把索引设成重建。"),
      ans: () => L(`Snapshot I was built with parser A, so the misread counts disappear right away. But it predates the ${PAGES - OLD} pages added this week, so about ${Math.round((PAGES - OLD) / PAGES * 100)}% of questions find no passage, and the assistant can’t answer them. A rollback undoes every difference between the two snapshots at once, so it can’t tell you which one mattered, and it brings back problems of its own. A rebuild with parser A changes only the parser and keeps every page, so the wrong and the unanswered lines both fall to zero.`,
        `快照 I 是解析器 A 建的，所以读错的数字马上消失了。可它比这周新加的 ${PAGES - OLD} 页还早，大约 ${Math.round((PAGES - OLD) / PAGES * 100)}% 的问题检索不到段落，助手答不上来。回滚把两个快照之间的所有差别一起撤掉，既看不出到底是哪一处起了作用，又带回了它自己的问题。用解析器 A 重建只改了解析器这一处，每一页都还在，所以错误和答不上来的两条线都降到零。`),
      checks: [{ run: 90, expect: v => v.parShare > .06 && v.misShare < .03, says: "snapshot J gives wrong counts but finds every page",
        then: { set: { index: "I" }, run: 90, expect: v => v.parShare < .03 && v.misShare > .06, says: "rolled back to I, the wrong counts go but questions about this week's pages go unanswered",
          then: { set: { parser: "A", index: "K" }, run: 260, expect: v => v.live === "K" && v.c.parser === 0 && v.c.missing === 0 && v.n > 60, says: "a rebuild with parser A fixes the counts and keeps every page" } } }] }],

  probe: (v, p) => ({ live: v.live, n: v.n, ok: pc(v.okShare), parser: pc(v.parShare), missing: pc(v.misShare), model: v.c.model, firstPar: pc(v.firstPar), build: v.S.build ? pc(v.frac) : "-", queue: v.S.queue.length }),   // what lab_check prints
  flow(v, p) {
    const S = v.S, col = r => [r.id, r.tr.kind === "parser" ? 3 : r.tr.kind === "missing" ? 4 : 0];   // blue until answered, red or amber when the passage is already wrong
    const b = S.build;
    return {
      ctx: b ? { gauge: v.frac, gaugeLabel: v.testing ? L(`${b.name} check`, `${b.name} 测试`) : L(`build ${b.name}`, `重建 ${b.name}`) }
        : { text: L(`index ${S.live.name}\nparser ${S.live.parser}`, `索引 ${S.live.name}\n解析器 ${S.live.parser}`) },
      sched: { dots: S.queue.slice(0, 40).map(col), count: S.queue.length },
      prefill: { dots: S.run.filter(r => r.stage === 2).map(col) },
      kv: { gauge: v.used },
      decode: { dots: S.run.filter(r => r.stage !== 2).slice(0, 40).map(col), count: S.run.length },
      out: { dots: S.recent, text: "\n\n" + L(`${fmtN(v.wrong)} wrong/s`, `错 ${fmtN(v.wrong)} 条/秒`) }
    };
  },
  verdict(v, p) {
    const S = v.S, b = S.build;
    if (v.down) return { head: L("Redeploying the model", "模型重新部署中"), text: L(`The server is loading release ${p.model === "r1" ? 1 : 2}, so questions wait in the queue and nothing is answered.`, `服务在加载第 ${p.model === "r1" ? 1 : 2} 版模型，问题都在排队，一条也答不出来。`), cls: "warn", hot: "decode" };
    if (v.growing) return { head: L("The GPU can’t keep up", "GPU 算不过来"), text: L("Questions arrive faster than the server answers them, so the queue keeps growing.", "问题来得比答得快，队列越排越长。"), cls: "bad", hot: "decode" };
    if (b) return { head: L("Rebuilding the index", "正在重建索引"), cls: "warn", hot: "ctx",
      text: v.testing ? L(`Snapshot ${b.name} is read and runs its regression check. Until it passes, answers still come from ${S.live.name}.`, `快照 ${b.name} 已经读完，正在跑回归测试。通过之前，回答仍然来自 ${S.live.name}。`)
        : L(`Parser ${b.parser} is reading every page into snapshot ${b.name}, ${pc(v.frac)} done. Until then, answers still come from ${S.live.name}.`, `解析器 ${b.parser} 正把每一页重读进快照 ${b.name}，完成 ${pc(v.frac)}。在那之前，回答仍然来自 ${S.live.name}。`) };
    if (v.parShare >= .03) return { head: L("Wrong counts from the parser", "解析器读错了数"), cls: "bad", hot: "ctx",
      text: L(`${pc(v.parShare)} of answers repeat a number that parser B misread, and each of those traces first differs at the extracted text.`, `${pc(v.parShare)} 的回答照搬了解析器 B 读错的数，这些记录的第一处差异都在提取出的文字上。`) };
    if (v.misShare >= .03) return { head: L("Pages missing from the index", "索引里缺页"), cls: "bad", hot: "ctx",
      text: L(`${pc(v.misShare)} of questions ask about pages that snapshot ${S.live.name} doesn’t have, so the assistant can’t answer them.`, `${pc(v.misShare)} 的问题问到了快照 ${S.live.name} 里没有的页面，助手答不上来。`) };
    return { head: L("Answers match the scans", "回答和扫描件一致"), cls: "good",
      text: L(`Every step of almost every trace matches its scan. The few that don’t first differ at the answer, where the model miscopied.`, `几乎每条记录的每一步都和扫描件对得上。少数对不上的，第一处差异在回答，是模型抄错了。`) };
  },
  metrics(v, p) {
    const S = v.S;
    return [
      [L("Right answers per second", "每秒答对"), fmtN(v.ok), L(`${pc(v.okShare)} of the last ${Math.round(v.win)} s · ${p.rate} asked/s`, `近 ${Math.round(v.win)} 秒的 ${pc(v.okShare)} · 每秒 ${p.rate} 问`)],
      [L("Wrong counts per second", "每秒答错"), fmtN(v.wrong), v.c.parser ? L(`${pc(v.firstPar)} first differ at the parser`, `${pc(v.firstPar)} 首个差异在解析器`) : v.c.model ? L(`${v.c.model} miscopied by the model`, `${v.c.model} 个是模型抄错`) : L("none lately", "最近没有")],
      [L("Unanswered per second", "每秒答不上"), fmtN(v.missing), L(`pages missing from ${S.live.name}`, `${S.live.name} 里缺的页面`)],
      [L("Snapshot serving", "在服务的快照"), S.live.name, S.build ? L(`building ${S.build.name} · ${pc(v.frac)}`, `正在建 ${S.build.name} · ${pc(v.frac)}`) : L(`${num(S.live.n)} of ${num(S.pages.length)} pages · parser ${S.live.parser}`, `${num(S.pages.length)} 页里有 ${num(S.live.n)} · 解析器 ${S.live.parser}`)]];
  },
  formula(p, v) {
    const n = v.S.pages.length;
    return L(`parser B misreads the ${LAYPC}% of scans in a two-column layout\nsnapshot J: ${num(PAGES)} pages read by B → about ${LAYPC}% of answers wrong\nsnapshot I: ${num(OLD)} pages read by A → ${PAGES - OLD} missing, about ${Math.round((PAGES - OLD) / PAGES * 100)}% unanswered\nrebuild: ${num(n)} pages ÷ ${PARSE} pages/s = ${Math.round(n / PARSE)} s, then a ${CHECK} s regression check`,
      `解析器 B 会读错 ${LAYPC}% 的扫描件（双栏排版）\n快照 J：${num(PAGES)} 页都由 B 读 → 约 ${LAYPC}% 的回答出错\n快照 I：${num(OLD)} 页由 A 读 → 缺 ${PAGES - OLD} 页，约 ${Math.round((PAGES - OLD) / PAGES * 100)}% 答不上\n重建：${num(n)} 页 ÷ 每秒 ${PARSE} 页 = ${Math.round(n / PARSE)} 秒，再跑 ${CHECK} 秒回归测试`);
  },
  chart: {
    title: L("ANSWERS PER SECOND OVER TIME", "每秒回答数随时间的变化"), every: 0.5, span: 120,
    series: [
      { key: "ok", label: L("answers that match the scan", "和扫描件一致的回答"), color: "blue" },
      { key: "demand", label: L("questions asked", "提问数"), color: "ink-3", dash: true },
      { key: "missing", label: L("unanswered", "答不上来"), color: "amber", axis: "right" },
      { key: "wrong", label: L("wrong counts", "报错的数"), color: "red", axis: "right" }],
    sample: (v, p) => ({ ok: v.ok, demand: p.rate, wrong: v.wrong, missing: v.missing })
  },
  zoom: {
    height: 200,
    caption: () => L("ZOOM INTO THE TRACES · THE LATEST ANSWERS, STEP BY STEP", "放大回答记录 · 最近的回答，一步一步看"),
    note: (p, v) => v.S.build ? L(`serving ${v.live} · building ${v.S.build.name}`, `${v.live} 在服务 · 正在建 ${v.S.build.name}`) : L(`serving ${v.live}`, `${v.live} 在服务`),
    legend: [["green-soft", L("matches the scan", "和扫描件一致")], ["red-soft", L("differs from the scan", "和扫描件不一致")], ["fill", L("no row for this page", "没有这一页")], ["red", L("first difference", "第一处差异"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 10 : 12, lab = small ? 64 : 104, cw = (w - lab) / 5, top = 18, foot = 22;
      const rows = Math.max(3, Math.floor((h - top - foot) / (small ? 20 : 22))), rh = (h - top - foot) / rows;
      const heads = [L("Scan", "扫描件"), L("Parser", "解析"), L("Index", "索引"), L("Passage", "检索段落"), L("Answer", "回答")];
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillStyle = C.ink3;
      heads.forEach((t, i) => g.fillText(K.clip(g, t, cw - 4), lab + cw * (i + .5), top - 5));
      const list = S.traces.slice(-rows).reverse();
      list.forEach((tr, j) => {
        const y = top + j * rh, miss = tr.kind === "missing";
        const cells = [tr.v, miss ? null : tr.got, tr.got, tr.got, tr.ans];
        const first = tr.kind === "parser" ? 1 : miss ? 2 : tr.kind === "model" ? 4 : -1;
        g.fillStyle = C.ink2; g.textAlign = "left"; g.font = `500 ${fs}px ui-monospace,Menlo,monospace`;
        g.fillText(K.clip(g, small ? `${tr.snap}·${tr.model}` : `#${tr.id} · ${tr.snap} · ${tr.model}`, lab - 6), 2, y + rh / 2 + 4);
        cells.forEach((x, i) => {
          const cx = lab + cw * i + 2, bw = cw - 4, none = x === null || (miss && i === 1), same = x === tr.v;
          g.fillStyle = none ? C.fill : i === 0 ? C.blueSoft : same ? C.greenSoft : C.redSoft;
          K.round(g, cx, y + 2, bw, rh - 4, 4); g.fill();
          if (i === first) { g.strokeStyle = C.red; g.lineWidth = 2; K.round(g, cx, y + 2, bw, rh - 4, 4); g.stroke(); }
          g.fillStyle = none ? C.ink3 : i === 0 ? C.ink : same ? C.ink : C.red; g.textAlign = "center"; g.font = `700 ${fs}px ui-monospace,Menlo,monospace`;
          const t = none ? (miss && i === 2 ? L("none", "无") : miss && i === 4 ? L("can’t say", "答不上") : "—") : String(x);
          g.fillText(K.clip(g, t, bw - 4), cx + bw / 2, y + rh / 2 + 4);
        });
      });
      if (!list.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.font = `500 ${fs}px Inter,system-ui,sans-serif`; g.fillText(L("waiting for the first answers", "等第一批回答"), w / 2, top + 40); }
      /* under each column, how many wrong answers in the window first differ there */
      const fy = h - 6, at = [0, v.c.parser, v.c.missing, 0, v.c.model];
      g.font = `600 ${fs}px Inter,system-ui,sans-serif`; g.textAlign = "left"; g.fillStyle = C.ink3;
      g.fillText(K.clip(g, small ? L("first wrong", "首个差异") : L(`first wrong, ${Math.round(v.win)} s`, `首个差异 · ${Math.round(v.win)} 秒`), lab - 6), 2, fy);
      g.textAlign = "center";
      for (let i = 1; i < 5; i++) { g.fillStyle = at[i] ? C.red : C.ink3; g.font = `700 ${fs}px ui-monospace,Menlo,monospace`; g.fillText(String(at[i]), lab + cw * (i + .5), fy); }
      if (v.down) {
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center";
        g.fillText(K.clip(g, L(`Redeploying the model · ${fmtT(S.readyAt - S.t)} left`, `模型重新部署 · 还剩 ${fmtT(S.readyAt - S.t)}`), w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("A question comes in", "问题进来"), L(`Questions arrive at random times, on average at the rate you set. Each one asks how many boxes of one item are left, on one of ${num(PAGES)} scanned sheets picked at random.`, `问题在随机的时刻到来，平均速率就是你设的值。每条问的是 ${num(PAGES)} 张扫描库存单里随机一张上的某样东西还剩几箱。`)],
    [L("The search fills the prompt", "检索填进 prompt"), L("In this lab the first stage stands for retrieval. The service looks the sheet up in the live index snapshot and puts its passage into the prompt. That passage holds whatever number the parser extracted when the snapshot was built, right or wrong.", "在这个模拟里，第一格代表检索。服务在线上的索引快照里找到这张单子，把对应的段落放进 prompt。段落里的数字是建快照时解析器提取出来的，对也好错也好，原样带过来。")],
    [L("The model reads and answers", "模型读完再作答"), L("The question waits for a batch slot, prefill reads the prompt with its passage, and decode writes a short answer that copies the number from the passage. So a wrong passage travels through every stage as a red dot, and an amber dot is a question whose page isn’t in the index.", "问题先等一个批次的位置，prefill 读完带着段落的 prompt，decode 写出简短的回答，数字照抄段落。所以错的段落会变成红点一路走完每一环，琥珀色的点是索引里找不到那一页的问题。")],
    [L("Every answer keeps its trace", "每个回答都留着记录"), L("Each answer keeps its lineage, the number it had at every step from the scan to the reply. The close-up colors every step by whether it still matches the scan, and outlines the first one that doesn’t.", "每个回答都带着它的来龙去脉：扫描件、解析器提取的文字、索引里的那一行、检索到的段落和回答。放大图按每一步是否还和扫描件一致来着色，并框出第一处不一致。")],
    [L("Rebuilds and redeploys", "重建和重新部署"), L(`A new parser only reads pages from now on. A rebuild reads every page into a new snapshot at ${PARSE} pages a second while the old one keeps serving, runs a regression check, then takes all traffic at once. A model change redeploys the server, which answers nothing for about ${Math.round(DOWN)} s.`, `新的解析器只读以后进来的页面。重建会以每秒 ${PARSE} 页的速度把每一页读进新快照，期间旧快照照常服务，读完跑回归测试，然后一次性接过全部流量。换模型会重新部署服务，大约 ${Math.round(DOWN)} 秒里一个问题也不回答。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is how many answers each second match the scan, and the dashed line is how many questions are asked. On the right axis the red line counts wrong numbers and the amber line counts questions the index can’t answer. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是每秒有多少回答和扫描件一致，虚线是每秒有多少问题。右轴上，红线是每秒报错的数，琥珀色线是每秒因为索引缺页而答不上来的问题。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. The inventory, the parsers and the snapshots are synthetic, like the episode’s case. There are ${num(PAGES)} sheets, and ${LAYPC}% of them use a two-column layout that parser B misreads by taking 5 off the count, so 18 becomes 13. Parser A reads every sheet correctly here. Snapshot I is a week old and lacks the ${PAGES - OLD} sheets added since, and a new sheet arrives every ${INGEST} s, read by the parser you set and added to the live snapshot. Every question is about one sheet picked at random, and the search always finds that sheet’s passage when the snapshot has it. Both model releases copy the passage’s number wrong in ${+(MISCOPY * 100).toFixed(1)}% of answers. The server is Llama 3.1 8B in BF16 on one L40S, with 48 GB, 864 GB/s and 362 TFLOPS of dense BF16 from NVIDIA’s datasheet, and the KV shape from the model’s config.json. A prompt with the instructions, the question and three passages is about ${fmtN(PROMPT)} tokens and an answer about ${OUT}, each varying by up to half. Decode reads the weights and the KV cache at 80% of peak bandwidth, prefill runs at half of peak compute, and the scheduler reserves a call’s whole KV before admitting it. A redeploy reloads the weights at 2 GB/s and takes ${WARM} s to warm up. A rebuild reads ${PARSE} pages a second and runs a ${CHECK} s regression check before traffic moves over. Real searches rank several passages and sometimes miss, real parsers fail in many ways, and real traces come from a tracing system that records each step’s input and output.`,
    `这是一个近似模型，在浏览器里实时运行。库存、解析器和快照都是虚构的，和讲解里的例子一样。一共 ${num(PAGES)} 张库存单，其中 ${LAYPC}% 是双栏排版，解析器 B 会把上面的数读小 5，18 就成了 13。这里解析器 A 每张都读得对。快照 I 是一周前的，缺这周新加的 ${PAGES - OLD} 张；每 ${INGEST} 秒新来一张，用你设的解析器读，加进线上的快照。每个问题问的是随机一张单子，只要快照里有这一页，检索就一定能找到它的段落。两个版本的模型都有 ${+(MISCOPY * 100).toFixed(1)}% 的回答会把段落里的数抄错。服务用一张 L40S 跑 BF16 的 Llama 3.1 8B，显存 48 GB、带宽 864 GB/s、BF16 稠密算力 362 TFLOPS，取自 NVIDIA 数据手册，KV 结构取自模型的 config.json。带说明、问题和三段检索段落的 prompt 约 ${fmtN(PROMPT)} 个 token，回答约 ${OUT} 个，都在这个值上下浮动一半以内。decode 按峰值带宽的 80% 读权重和 KV cache，prefill 按峰值算力的一半计算，调度器在放进一次调用之前先给它预留全部 KV。重新部署按每秒 2 GB 重新加载权重，再花 ${WARM} 秒预热。重建每秒读 ${PARSE} 页，切流量之前先跑 ${CHECK} 秒回归测试。真实的检索会给几段排序后的段落，也会找漏；真实的解析器出错的方式五花八门；真实的记录来自追踪系统，它记下每一步的输入和输出。`)
};

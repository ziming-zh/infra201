/* sandbox-recovery: after a lost reply only the review service knows whether the patch went through */
const AGENTS = 16, WRITE = 120, SUITES = 4, SUITE = 60, SEND = 10, TIMEOUT = 90, LOOK = 3, RECON = 900, NOTICE = 30, CREATE = 30, RESTORE = 10;
const TASK = WRITE + SUITES * SUITE + SEND, IDEAL = AGENTS * 3600 / TASK;   // 370 s a patch, about 156 an hour with no failures
const OUT = { lost: 0.4, crash: 0.3, reply: 0.3 };   // a lost reply: the request never arrived, the service crashed while saving it, or only the reply was lost
const pc = x => Math.round(100 * x) + "%";
const landedShare = p => OUT.reply + (p.service === "two" ? OUT.crash : 0);
const PHASE = { write: "blue-soft", test: "blue", send: "green", wait: "amber", look: "orange", recon: "orange", lost: "red", restore: "red-soft" };

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const S = { t: 0, goal: 0, p: Object.assign({}, p0), agents: [], keys: new Map(), reviews: new Map(), nKey: 1, nTask: 1, nextLoss: 0, ev: [], doneT: [], bad: [],
    tot: { conf: 0, dup: 0, lost: 0, drop: 0, loss: 0, recon: 0, found: 0 }, since: null, c0: null, pruned: 0 };
  const jit = () => 0.6 + 0.8 * R();
  const lossRate = () => AGENTS / (S.p.mtbf * 60);
  const mark0 = () => { S.c0 = { t: S.t, conf: S.tot.conf, loss: S.tot.loss }; S.since = { dup: 0, lost: 0, drop: 0, recon: 0, found: 0 }; };
  mark0();
  const att = a => a.sent0 != null && a.sent0 >= S.c0.t;   // counted against the settings that were on when the patch was first sent
  function go(a, phase, dur) {
    if (a.phase !== phase) { a.seg.push({ a: S.t, k: phase }); if (a.seg.length > 40) a.seg.shift(); }
    a.phase = phase; a.until = S.t + dur;
  }
  function startTask(a) { a.task = S.nTask++; a.key = null; a.sent0 = null; a.unit = 0; a.keyLost = false; a.dying = false; a.how = null; a.resume = null; go(a, "write", WRITE * jit()); }
  function send(a, key) {
    if (key !== a.key) a.keyAt = S.t;
    if (a.sent0 == null) a.sent0 = S.t;
    a.key = key; a.sendAt = S.t; go(a, "send", SEND);
  }
  function bad(a, k, cause) {
    S.tot[k]++; if (att(a)) S.since[k]++;
    S.bad.push({ t: S.t, k, cause }); if (S.bad.length > 60) S.bad.shift();
    a.marks.push({ t: S.t, k }); if (a.marks.length > 12) a.marks.shift();
  }
  function process(a, noKey) {   // the review service handles a request under key a.key
    const rec = S.keys.get(a.key);
    if (rec && S.t - rec.t <= S.p.window * 60) return;   // a repeat of K it still remembers, so it returns the first receipt
    const n = (S.reviews.get(a.task) || 0) + 1; S.reviews.set(a.task, n);
    if (n > 1) bad(a, "dup", a.how === "same" ? (rec ? "late" : "two") : a.how);
    if (!noKey) S.keys.set(a.key, { task: a.task, t: S.t });
  }
  function confirm(a) {
    S.tot.conf++; S.doneT.push(S.t);
    if (++S.pruned >= 200) {   // forget what no agent can ask about any more
      S.pruned = 0; const lo = Math.min(...S.agents.map(x => x.task));
      for (const k of S.reviews.keys()) if (k < lo) S.reviews.delete(k);
      for (const [k, r] of S.keys) if (r.t < S.t - 300 * 60) S.keys.delete(k);
    }
    startTask(a);
  }
  function deliver(a) {
    const drop = a.dying || R() < S.p.drop / 100;
    if (!drop) { process(a, false); confirm(a); return; }
    S.tot.drop++; if (att(a)) S.since.drop++; S.ev.push({ type: "drop", t: S.t });
    const r = R(), out = r < OUT.lost ? "lost" : r < OUT.lost + OUT.crash ? "crash" : "reply";
    if (out === "crash" && S.p.service === "two") process(a, true);   // the review is saved, but K isn’t
    if (out === "reply") process(a, false);
    if (a.dying) { a.dying = false; a.keyLost = S.p.keep === "inside"; }
    go(a, "wait", Math.max(0.5, a.sendAt + TIMEOUT - S.t));
  }
  function decide(a) {
    const rule = S.p.rule;
    if (rule === "assume") { if (!(S.reviews.get(a.task) > 0)) bad(a, "lost", "assume"); confirm(a); return; }
    if (a.keyLost) { a.keyLost = false; a.how = "redo"; a.unit = 0; a.resume = null; go(a, "lost", CREATE); return; }   // K and the request went down with the sandbox
    if (rule === "new") { a.how = "new"; send(a, S.nKey++); return; }
    if (rule === "same") { a.how = "same"; send(a, a.key); return; }
    go(a, "look", LOOK);
  }
  function step(a) {
    const ph = a.phase;
    if (ph === "write") { a.unit = 0; go(a, "test", SUITE * jit()); }
    else if (ph === "test") { if (++a.unit < SUITES) go(a, "test", SUITE * jit()); else { a.how = a.how === "redo" ? "redo" : "first"; send(a, S.nKey++); } }
    else if (ph === "send") deliver(a);
    else if (ph === "wait") decide(a);
    else if (ph === "look") {
      const rec = S.keys.get(a.key), w = S.p.window * 60;
      if (rec && S.t - rec.t <= w) { S.tot.found++; if (att(a)) S.since.found++; confirm(a); }
      else if (S.t - a.keyAt <= w) { a.how = "same"; send(a, a.key); }
      else { S.tot.recon++; if (att(a)) S.since.recon++; go(a, "recon", RECON); }
    }
    else if (ph === "recon") { if (S.reviews.get(a.task) > 0) confirm(a); else { a.how = "fresh"; send(a, S.nKey++); } }
    else if (ph === "lost") { if (a.resume && S.p.keep === "outside") go(a, "restore", RESTORE); else { a.unit = 0; a.resume = null; go(a, "write", WRITE * jit()); } }
    else if (ph === "restore") { const r = a.resume; a.resume = null; if (r === "write") go(a, "write", WRITE * jit()); else go(a, "test", SUITE * jit()); }
  }
  function loss() {   // a random sandbox is lost along with its disk
    const a = S.agents[Math.floor(R() * AGENTS)];
    if (a.phase === "write" || a.phase === "test") { S.tot.loss++; S.ev.push({ type: "loss", t: S.t }); a.resume = S.p.keep === "outside" ? a.phase : null; go(a, "lost", NOTICE + CREATE); }
    else if (a.phase === "send" && !a.dying) { S.tot.loss++; S.ev.push({ type: "loss", t: S.t }); a.dying = true; }
  }
  for (let i = 0; i < AGENTS; i++) { const a = { id: i, seg: [], marks: [], phase: null }; S.agents.push(a); startTask(a); a.until = S.t + (WRITE + SUITES * SUITE) * R(); }
  S.nextLoss = expo(R, lossRate());
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec;
      for (let k = 0; k < 6000 && S.t < S.goal; k++) {
        let n = S.nextLoss; for (const a of S.agents) if (a.until < n) n = a.until;
        S.t = Math.min(S.goal, Math.max(S.t, n));
        if (S.t >= S.nextLoss) { loss(); S.nextLoss = S.t + expo(R, lossRate()); }
        for (const a of S.agents) for (let j = 0; j < 8 && a.until <= S.t; j++) step(a);
      }
      while (S.doneT.length && S.doneT[0] < S.t - 600) S.doneT.shift();
      if (S.ev.length > 600) S.ev.splice(0, S.ev.length - 400);
    },
    set(p, id) {
      S.p = Object.assign({}, p);
      if (id === "mtbf") S.nextLoss = S.t + expo(R, lossRate());
      mark0();
    },
    view() {
      const c = S.c0, E = S.t - c.t, count = ph => S.agents.filter(a => a.phase === ph).length;
      return Object.assign({ S, E, rate: E > 60 ? 3600 * (S.tot.conf - c.conf) / E : IDEAL, now: Math.min(S.t, 600) > 0 ? 3600 * S.doneT.length / Math.min(S.t, 600) : 0,
        loss: S.tot.loss - c.loss, waiting: count("recon"), rebuilding: count("lost") + count("restore") }, S.since);
    }
  };
}

const RULE = { assume: L("Take it as done", "当作已提交"), new: L("Send it again with a new key", "换个新编号重发"), same: L("Send it again under K", "用原编号 K 重发"), check: L("Look up K, then decide", "先查 K，再决定") };
const LAB = {
  makeSim,
  lede: L("The sandbox went silent. Did the patch go through? Here 16 agents each write a patch, test it in a sandbox and send it to a review service under a request key K. Sandboxes vanish at random and some replies never come back. You decide what an agent does when its reply is lost, how the service saves a request and how long it remembers K, where the work is kept, and how often things fail, and every change you make is marked on the curve at the bottom.",
    "沙箱断线了，补丁到底交上去没有？这里 16 个智能体各自写补丁，在沙箱里测试，再带着请求编号 K 发给评审服务。沙箱会随机消失，有的回执也永远回不来。回执丢了智能体怎么办、评审服务怎么保存请求、K 记多久、工作保存在哪、故障多频繁，都由你来定。你每改一次，底下的曲线上都会标出来。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or change what happens when a reply is lost, and watch the agents in the close-up.", "<b>从哪里开始都行。</b>选上面一个问题，或者改一改回执丢了之后怎么办，看特写里的智能体。"),
  flowTitle: L("THE WHOLE JOB · 16 AGENTS, EACH IN ITS OWN SANDBOX", "整个任务 · 16 个智能体，各有一个沙箱"),
  enter: "run",
  speed: 30, speeds: [10, 30, 90],
  settle: 30,
  controls: [
    { id: "rule", type: "select", label: L("When a reply doesn’t come back", "回执没回来时"), short: L("the recovery rule", "恢复规则"), value: "new",
      options: [["assume", RULE.assume], ["new", RULE.new], ["same", RULE.same], ["check", RULE.check]],
      hint: p => ({ assume: L("The agent moves on as if the patch went through.", "智能体当作补丁已经交上去，接着干别的。"),
        new: L("The agent sends the same patch as a new request, so the service can’t tell it’s a repeat.", "智能体把同一个补丁当新请求再发一次，评审服务认不出这是重发。"),
        same: L("The agent sends the identical request under K, trusting the service to drop it if it’s a repeat.", "智能体用 K 原样再发一次，指望评审服务认出重复并丢掉。"),
        check: L(`The agent asks the service about K first. A matching receipt settles it. Otherwise it resends under K while the service still remembers K, and after that a person checks the review records, which takes about ${RECON / 60} min.`, `智能体先向评审服务查 K。查到匹配的回执就结束。查不到，评审服务还记得 K 时就用 K 重发，过了这段时间，就得有人去核对评审记录，大约要 ${RECON / 60} 分钟。`) })[p.rule] + L(" It applies from the next lost reply.", " 从下一次丢回执起生效。") },
    { id: "service", type: "seg", label: L("How the review service saves a request", "评审服务怎么保存请求"), short: L("how the service saves", "服务的保存方式"), value: "txn",
      options: [["txn", L("one transaction", "一个事务")], ["two", L("review, then K", "先评审，后记 K")]],
      hint: p => p.service === "txn" ? L("The review, its receipt and K are written together, so either all of them exist or none do.", "评审、回执和 K 一起写入，要么都在，要么都不在。")
        : L("The review is saved first and K a moment later, so a crash in between leaves a review that no lookup of K can find.", "先存评审，稍后再记 K。中间崩一下，评审就在了，可按 K 查不到它。") },
    { id: "window", type: "range", label: L("The service remembers K for", "评审服务记住 K 多久"), short: L("the key memory", "编号保留时间"), value: 60, steps: [1, 5, 15, 60, 240], fmt: v => v + L(" min", " 分钟"),
      hint: () => L(`Within this time a repeat of K gets the first receipt back. A lost reply is noticed after a ${TIMEOUT} s timeout, so a retry needs more than that.`, `这段时间里，带 K 的重复请求会拿回第一次的回执。丢回执要等 ${TIMEOUT} 秒超时才发现，所以重试需要比这更长的时间。`) },
    { id: "keep", type: "seg", label: L("Where the patch, results and K are kept", "补丁、测试结果和 K 存在哪"), short: L("where the work is kept", "工作保存位置"), value: "outside",
      options: [["outside", L("outside the sandbox", "沙箱外")], ["inside", L("inside it only", "只在沙箱里")]],
      hint: p => p.keep === "outside" ? L("A new sandbox restores the patch and the finished test suites, and the runtime still has K and the exact request.", "新沙箱能恢复补丁和跑完的测试，运行时手里也还有 K 和原样的请求。")
        : L("A lost sandbox takes everything with it, so the agent writes and tests the patch again, and a lost K means a new key.", "沙箱一丢，什么都没了。智能体得重新写补丁、重新测试，K 丢了就只能用新编号。") },
    { id: "drop", type: "range", label: L("Requests whose reply is lost", "回执丢失的请求"), short: L("the lost replies", "丢回执比例"), value: 10, steps: [1, 2, 5, 10, 20], fmt: v => v + "%",
      hint: () => L(`Of those, ${pc(OUT.lost)} never reached the service, ${pc(OUT.crash)} were cut off by a service crash while it was saving, and ${pc(OUT.reply)} were saved with only the reply lost.`, `其中 ${pc(OUT.lost)} 根本没到评审服务，${pc(OUT.crash)} 赶上评审服务保存时崩溃，${pc(OUT.reply)} 已经保存，只是回执丢了。`) },
    { id: "mtbf", type: "range", label: L("A sandbox fails every", "沙箱故障间隔"), short: L("the sandbox failure rate", "沙箱故障间隔"), value: 30, steps: [10, 20, 30, 60, 120], fmt: v => L("about " + v + " min", "平均 " + v + " 分钟一次"), heavy: 10,
      hint: () => L("For each sandbox, far more often than in real life, so that you see several in a few minutes.", "这是每个沙箱的平均值，比现实中频繁得多，好让你几分钟内看到好几次。") }],
  questions: [
    { k: L("THE MISSING REPLY", "丢了的回执"), q: L("The sandbox went silent. Did the patch go through?", "沙箱断线了，补丁到底交上去没有？"),
      set: { rule: "new", service: "txn", window: 60, keep: "outside", drop: 10, mtbf: 30 }, speed: 90,
      try: L("Watch for red marks in the close-up, patches reviewed twice. Then have the agent look up K before it sends anything again.", "注意特写里的红色标记，那是被评审了两次的补丁。然后让智能体先查 K，再决定要不要重发。"),
      ans: p => L(`From the agent’s side a lost request and a lost reply look the same. But in ${pc(landedShare(p))} of lost replies here, the service had already saved the patch, and a new key makes it look like a new request, so the patch gets a second review. The sandbox can’t tell you which case it was, because it never learned how the request ended. Only the review service knows. Looking up K there finds the receipt when the patch landed, and when it didn’t, resending under K is safe while the service still remembers K.`,
        `在智能体看来，请求丢了和回执丢了是一回事。可这里 ${pc(landedShare(p))} 的丢回执，评审服务其实已经存下了补丁，换个新编号就成了新请求，补丁被评审了第二次。沙箱说不清是哪种情况，因为它从来不知道请求的结局，只有评审服务知道。去那里查 K，补丁到了就能查到回执；没到的话，评审服务还记得 K 时用 K 重发就是安全的。`),
      checks: [{ run: 7200, expect: v => v.drop >= 6 && v.dup >= 2 && v.lost === 0, says: "sending again with a new key gives some patches a second review",
        then: { set: { rule: "check" }, run: 7200, expect: v => v.drop >= 6 && v.found >= 1 && v.dup === 0 && v.lost === 0 && v.recon === 0, says: "looking up K first gives every patch exactly one review" } }] },
    { k: L("THE SERVICE’S PROMISE", "评审服务的承诺"), q: L("Why can looking up K still miss a review?", "为什么查了 K 还会漏掉一次评审？"),
      set: { rule: "check", service: "two", window: 60, keep: "outside", drop: 10, mtbf: 30 }, speed: 90,
      try: L("The agents look up K, yet some patches are still reviewed twice. Then have the service save the review and K in one transaction.", "智能体都先查 K，可还是有补丁被评审了两次。然后让评审服务把评审和 K 放进一个事务里保存。"),
      ans: p => L(`A lookup can only find what the service recorded. Here it saves the review first and K a moment later, and when it crashes in between, which is ${pc(OUT.crash)} of lost replies, the review exists but K doesn’t. The agent finds nothing, resends under K, and gets a second review. Writing the review, its receipt and K in one transaction means a missing K really means a missing review, and a request that reuses K with a different patch can be rejected.`,
        `查询只能查到评审服务记下来的东西。这里它先存评审，稍后再记 K，中间一崩溃，也就是 ${pc(OUT.crash)} 的丢回执，评审在了，K 却没有。智能体什么也查不到，用 K 重发，补丁就被评审了第二次。把评审、回执和 K 放进同一个事务里写，查不到 K 就真的说明没有评审，有人拿 K 配别的补丁也能直接拒掉。`),
      checks: [{ run: 7200, expect: v => v.drop >= 6 && v.dup >= 2, says: "with the review saved before K, a lookup misses some reviews and the retry doubles them",
        then: { set: { service: "txn" }, run: 7200, expect: v => v.drop >= 6 && v.dup === 0 && v.lost === 0, says: "saving the review and K in one transaction gives every patch one review" } }] },
    { k: L("A SHORT MEMORY", "记性太短"), q: L("When is it safe to send the same request again?", "什么时候原样重发才安全？"),
      set: { rule: "same", service: "txn", window: 1, keep: "outside", drop: 10, mtbf: 30 }, speed: 90,
      try: L("The agents resend under K, but the service forgets K after a minute. Then have them look up K first, and then give the service a longer memory.", "智能体用 K 重发，可评审服务一分钟就忘了 K。然后让它们先查 K，再让评审服务记得久一点。"),
      ans: p => L(`A retry under K is only safe while the service promises to drop repeats of K. A lost reply shows up as a ${TIMEOUT} s timeout, so with a ${p.window} min memory the retry arrives after K is forgotten and becomes a second review. Looking up K first doesn’t double anything, but past that memory nobody can tell from K alone, so a person has to check the review records, which leaves the agent idle for about ${RECON / 60} min. A memory longer than the slowest recovery lets the lookup settle almost every case.`,
        `只有在评审服务保证丢掉重复的 K 时，用 K 重试才安全。丢回执要等 ${TIMEOUT} 秒超时才知道，评审服务只记 ${p.window} 分钟的话，重试到的时候 K 早被忘了，结果多出一次评审。先查 K 不会重复，可过了这段时间光凭 K 已经说不清，只能有人去核对评审记录，智能体要闲置约 ${RECON / 60} 分钟。让评审服务记得比最慢的恢复还久，几乎每次都能靠查询解决。`),
      checks: [{ run: 7200, expect: v => v.drop >= 6 && v.dup >= 2, says: "resending under K after the service forgot it gives some patches a second review",
        then: { set: { rule: "check" }, run: 7200, expect: v => v.drop >= 6 && v.dup === 0 && v.lost === 0 && v.recon >= 3, says: "looking up K first stops the doubles, but a person has to check each lost reply",
          then: { set: { window: 60 }, run: 7200, expect: v => v.drop >= 6 && v.dup === 0 && v.recon === 0 && v.found >= 1, says: "with a longer memory the lookup settles every lost reply" } } }] }],

  probe: (v, p) => ({ drops: v.drop, dup: v.dup, lost: v.lost, found: v.found, byHand: v.recon, losses: v.loss, perHour: Math.round(v.rate) }),
  flow(v, p) {
    const S = v.S, at = (...ph) => S.agents.filter(a => ph.includes(a.phase));
    return {
      run: { dots: at("write", "test").map(a => [`a${a.id}`, a.phase === "write" ? 2 : 0]) },
      copy: { text: p.keep === "outside" ? L("saved outside\nthe sandbox", "存在\n沙箱外") : L("kept inside\nthe sandbox", "只存在\n沙箱里") },
      commit: { dots: at("send", "wait").map(a => [`a${a.id}`, a.phase === "send" ? 0 : 4]) },
      fail: { dots: at("lost").map(a => [`a${a.id}`, 3]), text: L(`\n\n${S.tot.loss} lost`, `\n\n丢了 ${S.tot.loss} 个`) },
      restore: { dots: at("restore", "look", "recon").map(a => [`a${a.id}`, a.phase === "restore" ? 2 : a.phase === "look" ? 0 : 1]), text: v.waiting ? L(`\n\n${v.waiting} by hand`, `\n\n${v.waiting} 个人工核对`) : L(`\n\n${S.tot.found} found`, `\n\n查到 ${S.tot.found} 个`) },
      resume: { text: L(`${S.tot.conf} done\n${S.tot.dup} twice\n${S.tot.lost} never`, `完成 ${S.tot.conf} 个\n重复 ${S.tot.dup} 个\n漏交 ${S.tot.lost} 个`) }
    };
  },
  verdict(v, p) {
    const S = v.S, recent = S.bad.filter(b => b.t > S.t - 900), d = recent.filter(b => b.k === "dup").pop(), l = recent.find(b => b.k === "lost");
    if (d) return { head: L("A patch was reviewed twice", "有补丁被评审了两次"), cls: "bad", hot: "restore", text: ({
      new: L("The service had saved the patch and only the reply was lost, so the retry under a new key made a second review.", "评审服务其实已经存下补丁，只是回执丢了，换新编号重发就多出一次评审。"),
      late: L(`The retry under K came after the service’s ${p.window} min memory of K ran out, so it saved the patch again.`, `用 K 重发时，评审服务对 K 的 ${p.window} 分钟记忆已经过期，于是又存了一次。`),
      two: L("The service saved the review but crashed before recording K, so the lookup found nothing and the retry made a second review.", "评审服务存了评审，没来得及记 K 就崩了，所以查不到，重发又多出一次评审。"),
      redo: L("K and the request were kept only in the sandbox, so after it was lost the agent sent the patch again under a new key.", "K 和请求只存在沙箱里，沙箱一丢，智能体只能换个新编号再发一次。"),
      fresh: L("The patch was sent again after a check found nothing.", "核对后没查到，又发了一次。") })[d.cause] || "" };
    if (l) return { head: L("A patch never reached review", "有补丁根本没交上去"), cls: "bad", hot: "commit", text: L("The agent took a missing reply as success, but the request had never landed, so this patch was never reviewed.", "智能体把没回执当成了成功，可请求根本没送到，这个补丁就没人评审。") };
    if (v.waiting) return { head: L("Waiting on a person", "在等人工核对"), cls: "warn", hot: "restore", text: L(`${v.waiting} agent${v.waiting === 1 ? " waits" : "s wait"} while someone checks the review records, because the service no longer remembers ${v.waiting === 1 ? "its" : "their"} K.`, `${v.waiting} 个智能体在等人去核对评审记录，因为评审服务已经不记得它们的 K 了。`) };
    if (p.keep === "inside" && v.rebuilding) return { head: L("Starting over in a new sandbox", "换个新沙箱从头来"), cls: "warn", hot: "restore", text: L("A lost sandbox took the patch and its test results with it, so the agent writes and tests the patch again.", "沙箱丢了，补丁和测试结果也跟着没了，智能体只能重新写、重新测。") };
    return { head: L("Every patch is reviewed once", "每个补丁只评审一次"), cls: "good", text: p.rule === "check" ? L("Each lost reply was settled by asking the review service about K, and each lost sandbox came back from what was saved outside it.", "每次丢回执，都是向评审服务查 K 解决的。每个丢掉的沙箱，都靠存在外面的东西恢复。")
      : L("Nothing has gone wrong in the last 15 minutes, but this rule doesn’t check with the review service.", "最近 15 分钟没出问题，可这条规则并不向评审服务核实。") };
  },
  metrics(v, p) {
    return [
      [L("Patches done per hour", "每小时完成的补丁"), Math.round(v.rate), L(`${Math.round(100 * v.rate / IDEAL)}% of ${Math.round(IDEAL)} with no failures`, `无故障时 ${Math.round(IDEAL)} 个的 ${Math.round(100 * v.rate / IDEAL)}%`)],
      [L("Reviewed twice", "被评审两次"), v.dup, L(`out of ${v.drop} replies that never came`, `出自 ${v.drop} 次没回来的回执`)],
      [L("Never reviewed", "根本没评审"), v.lost, L("marked done, but the request was lost", "标成完成，请求却丢了")],
      [L("Checked by a person", "人工核对"), v.recon, v.waiting ? L(`${v.waiting} agent${v.waiting === 1 ? "" : "s"} waiting now`, `现在有 ${v.waiting} 个在等`) : L(`${v.found} settled by looking up K`, `${v.found} 个靠查 K 解决`)]];
  },
  formula(p, v) {
    const per = IDEAL * p.drop / 100, w = p.window * 60, f = x => (Math.round(per * x * 10) / 10).toString();
    const line = {
      assume: L(`taking it as done loses the ${pc(1 - landedShare(p))} that never landed, about ${f(1 - landedShare(p))} patches an hour`, `当作已提交，会丢掉没送到的 ${pc(1 - landedShare(p))}，每小时约 ${f(1 - landedShare(p))} 个补丁`),
      new: L(`a new key after a request that landed makes a second review, ${pc(landedShare(p))} of them, about ${f(landedShare(p))} an hour`, `请求已经到了还换新编号，就多一次评审，占 ${pc(landedShare(p))}，每小时约 ${f(landedShare(p))} 个`),
      same: w < TIMEOUT ? L(`the retry comes ${TIMEOUT} s after the service saw K, past its ${p.window} min memory, so about ${f(landedShare(p))} an hour are reviewed twice`, `重试在评审服务见到 K 之后 ${TIMEOUT} 秒才到，已经超过 ${p.window} 分钟的记忆，每小时约 ${f(landedShare(p))} 个被评审两次`)
        : L(`the retry comes ${TIMEOUT} s after the service saw K, within its ${p.window} min memory` + (p.service === "two" ? `, but a crash before K leaves about ${f(OUT.crash)} an hour reviewed twice` : `, so a repeat is dropped`), `重试在评审服务见到 K 之后 ${TIMEOUT} 秒到，还在 ${p.window} 分钟的记忆里` + (p.service === "two" ? `，可记 K 之前崩溃，每小时仍有约 ${f(OUT.crash)} 个被评审两次` : `，重复的会被丢掉`)),
      check: w < TIMEOUT + LOOK ? L(`the lookup comes ${TIMEOUT + LOOK} s after the request, past the ${p.window} min memory, so a person checks each one for ${RECON / 60} min, about ${f(1)} an hour`, `查询在请求之后 ${TIMEOUT + LOOK} 秒，已经超过 ${p.window} 分钟的记忆，每次都要人工核对 ${RECON / 60} 分钟，每小时约 ${f(1)} 次`)
        : L(`the lookup comes ${TIMEOUT + LOOK} s after the request, within the ${p.window} min memory` + (p.service === "two" ? `, but a crash before K hides about ${f(OUT.crash)} reviews an hour, and their retry doubles them` : `, so a receipt or a safe retry settles it`), `查询在请求之后 ${TIMEOUT + LOOK} 秒，还在 ${p.window} 分钟的记忆里` + (p.service === "two" ? `，可记 K 之前崩溃，每小时约有 ${f(OUT.crash)} 次评审查不到，重发就重复了` : `，查到回执或安全重发都能解决`)) }[p.rule];
    return L(`a patch = write about ${WRITE} s + ${SUITES} test suites × ${SUITE} s + send ${SEND} s = ${TASK} s\n${AGENTS} agents × 3600 ÷ ${TASK} = ${Math.round(IDEAL)} patches an hour with no failures\nlost replies = ${p.drop}% of requests, about ${f(1)} an hour: ${pc(OUT.lost)} never arrived, ${pc(OUT.crash)} hit a service crash, ${pc(OUT.reply)} lost only the reply\n${line}`,
      `一个补丁 = 写约 ${WRITE} 秒 + ${SUITES} 组测试 × ${SUITE} 秒 + 发送 ${SEND} 秒 = ${TASK} 秒\n${AGENTS} 个智能体 × 3600 ÷ ${TASK} = 无故障时每小时 ${Math.round(IDEAL)} 个补丁\n丢回执 = 请求的 ${p.drop}%，每小时约 ${f(1)} 次：${pc(OUT.lost)} 没送到，${pc(OUT.crash)} 赶上服务崩溃，${pc(OUT.reply)} 只丢了回执\n${line}`);
  },
  chart: {
    title: L("PATCHES DONE PER HOUR, OVER THE LAST 10 MINUTES", "每小时完成的补丁（按最近 10 分钟算）"), every: 20, span: 3 * 3600,
    series: [
      { key: "now", label: L("patches done per hour", "每小时完成的补丁"), color: "blue" },
      { key: "ideal", label: L("with no failures", "无故障时"), color: "ink-3", dash: true },
      { key: "bad", label: L("patches reviewed twice or never, in all", "累计被评审两次或没评审的补丁"), color: "red", axis: "right" }],
    sample: v => ({ now: v.now, ideal: IDEAL, bad: v.S.tot.dup + v.S.tot.lost }),
    ticks: v => v.S.ev.slice(-300).map(e => [e.t, e.type === "loss" ? "red" : "amber"]),
    tickLabel: L("a sandbox is lost (amber: a reply is lost)", "沙箱丢失（琥珀色：回执丢失）")
  },
  zoom: {
    height: 210,
    caption: () => L("ZOOM INTO THE LAST 15 MINUTES · WHAT EACH OF THE 16 AGENTS WAS DOING", "放大看最近 15 分钟 · 16 个智能体各在做什么"),
    note: (p, v) => L(`${v.S.bad.filter(b => b.t > v.S.t - 900).length} gone wrong`, `出错 ${v.S.bad.filter(b => b.t > v.S.t - 900).length} 次`),
    legend: [["blue-soft", L("writing", "写补丁")], ["blue", L("testing", "测试")], ["green", L("sending", "发送")], ["amber", L("waiting for the reply", "等回执")], ["orange", L("looking up K or by hand", "查 K 或人工核对")], ["red", L("sandbox lost", "沙箱丢失")], ["red-soft", L("restoring", "恢复")], ["ink", L("× reviewed twice or never", "× 评审两次或没评审")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 600, SPAN = 900, t0 = S.t - SPAN, lw = small ? 18 : 26, top = 4, bot = 18, lh = (h - top - bot) / AGENTS, X = t => lw + (w - lw - 4) * (t - t0) / SPAN;
      g.font = `600 ${small ? 9 : 10}px ui-monospace,Menlo,monospace`; g.textAlign = "right";
      S.agents.forEach((a, i) => {
        const y = top + i * lh;
        if (i % 4 === 0) { g.fillStyle = C.ink3; g.fillText(String(i + 1), lw - 4, y + lh - 2); }
        g.fillStyle = C.fill; g.fillRect(lw, y + 1, w - lw - 4, lh - 2);
        a.seg.forEach((s, k) => {
          const b = k + 1 < a.seg.length ? a.seg[k + 1].a : S.t; if (b < t0) return;
          g.fillStyle = K.col(PHASE[s.k]); g.fillRect(X(Math.max(t0, s.a)), y + 1, Math.max(1, X(b) - X(Math.max(t0, s.a))), lh - 2);
        });
        a.marks.forEach(m => {
          if (m.t < t0) return; const x = X(m.t), r = Math.max(3, lh / 2 - 1), cy = y + lh / 2;
          g.strokeStyle = C.paper; g.lineWidth = 4; g.beginPath(); g.moveTo(x - r, cy - r); g.lineTo(x + r, cy + r); g.moveTo(x + r, cy - r); g.lineTo(x - r, cy + r); g.stroke();
          g.strokeStyle = m.k === "dup" ? C.red : C.ink; g.lineWidth = 2; g.stroke();
        });
      });
      g.fillStyle = C.ink3; g.font = `600 ${small ? 9 : 11}px Inter,system-ui,sans-serif`;
      g.textAlign = "left"; g.fillText(L("−15 min", "−15 分钟"), lw, h - 4);
      g.textAlign = "right"; g.fillText(L("now", "现在"), w - 4, h - 4);
    }
  },
  how: [
    [L("Each agent works in a sandbox", "每个智能体在沙箱里干活"), L(`An agent writes a patch, runs ${SUITES} test suites on it in its sandbox and sends it to the review service under a fresh request key K. With everything going right that takes about ${Math.round(TASK / 60)} min, and then it starts on the next patch.`, `智能体写一个补丁，在沙箱里跑 ${SUITES} 组测试，然后带上新的请求编号 K 发给评审服务。一切顺利的话大约 ${Math.round(TASK / 60)} 分钟，然后开始下一个补丁。`)],
    [L("A sandbox is lost", "沙箱丢失"), L(`A lost sandbox takes its disk with it. It takes ${NOTICE} s to notice and ${CREATE} s to create a new one. With the work saved outside, the new sandbox restores the patch and the finished suites in ${RESTORE} s and reruns only the suite that was cut off. A restored disk can’t bring back a command that was running.`, `沙箱丢了，磁盘也跟着没了。发现要 ${NOTICE} 秒，新建要 ${CREATE} 秒。工作存在沙箱外的话，新沙箱 ${RESTORE} 秒就能恢复补丁和跑完的测试，只重跑被打断的那组。恢复磁盘找不回正在运行的命令。`)],
    [L("A reply is lost", "回执丢失"), L(`After ${TIMEOUT} s with no reply, the agent can’t tell whether the request was lost on the way, cut off by a service crash, or saved with only the reply lost. A sandbox lost while sending also leaves the reply missing.`, `${TIMEOUT} 秒没有回执，智能体分不清请求是半路丢了、赶上评审服务崩溃，还是已经存好只丢了回执。发送时沙箱丢了，回执也一样回不来。`)],
    [L("Asking the review service", "问评审服务"), L(`Only the service knows how a request ended. A lookup of K that finds a matching receipt means the patch went through. Within the time the service remembers K, a retry under K is dropped if it’s a repeat. After that, a person checks the review records, which takes about ${RECON / 60} min.`, `只有评审服务知道请求的结局。按 K 查到匹配的回执，就说明补丁交上去了。在评审服务记得 K 的这段时间里，用 K 重试，重复的会被丢掉。过了这段时间，就得有人去核对评审记录，大约 ${RECON / 60} 分钟。`)],
    [L("Reading the curve", "怎么读曲线"), L("The blue line counts the patches done in the last 10 minutes, scaled to an hour. The dashed line is the rate with no failures, and the red line on the right axis adds up the patches reviewed twice or never. Red marks on the time axis are lost sandboxes and amber ones lost replies. Each change you make is marked with a solid line, and the moments the system changes state are marked with dashed ones.", "蓝线是最近 10 分钟完成的补丁数，换算成每小时。虚线是无故障时的速度，右轴的红线累计被评审两次或没评审的补丁。时间轴上的红色标记是丢失的沙箱，琥珀色是丢失的回执。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L(`This is an approximate model that runs live in your browser. The times for writing, testing and recovery, how often replies are lost and how those split into the three cases are assumptions, and failures come far more often than in real life. The service’s one-transaction mode follows the usual idempotency-key design, which stores the key, the request’s fingerprint and the result together, as payment APIs such as Stripe’s do for about a day. A lost sandbox here always loses its disk. Real sandbox services can also pause one and keep its disk, and an agent can reconnect to a running sandbox by its ID, both cheaper than the rebuild shown here.`,
    `这是一个近似模型，在浏览器里实时运行。写补丁、测试、恢复用的时间，回执丢失的频率以及三种情况各占多少，都是假设，故障也比现实中频繁得多。评审服务的单事务模式参考常见的幂等键设计：把编号、请求指纹和结果存在一起，像 Stripe 这类支付接口会保留约一天。这里丢掉的沙箱总会连磁盘一起丢。真实的沙箱服务还可以暂停沙箱并保留磁盘，智能体也能按编号重连正在运行的沙箱，这两种都比这里的重建便宜。`)
};

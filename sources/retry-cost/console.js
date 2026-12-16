/* Retry costs, as an on-call console: a service with an old release (v1) and a new one (v2), a client that retries on a
   timeout, and a bill per attempt. Built by scripts/lab.py into episodes/retry-cost/interactive.html with
   templates/console-kit.js; checked headless by scripts/console_check.py.
   As in the episode: every attempt is billed 1 credit when it's sent, compute takes about 50 ms on either release,
   v1 queues for 20 ms, the client gives each attempt 100 ms and retries on v1, and nothing cancels the attempt it gave
   up on. Requests arrive at random; each release has 16 slots. One window is one simulated second. */
const SLO = .97, SLOTS = 16, COMP = 0.05, SIG = 0.2, OLDWAIT = 0.02, DEAD = 0.15, BUDGET = 0.1, BWIN = 10;
const pc = x => isFinite(x) ? Math.round(x * 100) + "%" : "—", ms = x => isFinite(x) ? Math.round(x) + " ms" : "—";
const V = rel => rel === "new" ? "v2" : "v1";

function heap() {   // a small binary heap of [time, kind, ref], earliest first
  const a = [];
  const up = i => { while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } };
  const down = i => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } };
  return { push(e) { a.push(e); up(a.length - 1); }, pop() { const t = a[0], l = a.pop(); if (a.length) { a[0] = l; down(0); } return t; }, peek: () => a[0], get size() { return a.length; } };
}
function fresh() {
  return { sent: { old: [0, 0], new: [0, 0] }, credits: 0, resolved: 0, ok: 0, onTime: 0, failed: 0, retriedReq: 0,
    lat: { old: [], new: [] }, kept: 0, cancelled: 0, dropped: 0, timeouts: { old: 0, new: 0 }, failK: 0,
    busy: { old: 0, new: 0 }, us: 0, reqs: [] };
}

function makeSim(p0) {
  const R = makeRng(p0.seed), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const rel = () => ({ q: [], head: 0, busy: 0, run: new Set() });
  const S = { t: 0, goal: 0, p: p0, E: heap(), rels: { old: rel(), new: rel() }, nreq: 0, live: new Set(), gen: 0,
    nextUtil: 0, bud: [], bh: 0, hiRate: p0.rate, c: fresh() };
  S.E.push([expo(R, p0.rate), "arr", 0]);
  function send(r, where) {   // one attempt: billed now, then a fixed queue wait, then a slot
    const a = { r, k: r.att.length, rel: where, sent: S.t, start: NaN, end: NaN, gaveUp: NaN, cancelled: false };
    r.att.push(a); S.c.credits++; S.c.sent[where][a.k ? 1 : 0]++; S.bud.push([S.t, a.k ? 1 : 0]);
    S.E.push([S.t + (where === "new" ? S.p.newWait / 1000 : OLDWAIT), "ready", a]);
    S.E.push([S.t + S.p.timeout / 1000, "timeout", a]);
  }
  function feed(name) {
    const X = S.rels[name];
    while (X.busy < SLOTS && X.head < X.q.length) {
      const a = X.q[X.head++]; if (a.cancelled) continue;
      a.start = S.t; X.busy++; X.run.add(a);
      S.E.push([S.t + COMP * Math.exp(SIG * z()), "end", a]);
    }
    if (X.head > 4096) { X.q = X.q.slice(X.head); X.head = 0; }
  }
  function cancel(a) {   // drop an attempt the client gave up on: out of the queue, or off its slot
    if (a.cancelled || a.end <= S.t) return;
    a.cancelled = true; a.end = S.t; S.c.cancelled++;
    const X = S.rels[a.rel]; if (X.run.delete(a)) { X.busy--; feed(a.rel); }
  }
  function budgetOk() {   // the retry budget: retries may be at most 10% of first attempts over the last 10 s
    while (S.bh < S.bud.length && S.bud[S.bh][0] < S.t - BWIN) S.bh++;
    if (S.bh > 8192) { S.bud = S.bud.slice(S.bh); S.bh = 0; }
    let f = 0, r = 0; for (let i = S.bh; i < S.bud.length; i++) S.bud[i][1] ? r++ : f++;
    return r + 1 <= BUDGET * f;
  }
  function resolve(r, ok) {
    r.res = S.t; r.ok = ok; S.live.delete(r);
    const c = S.c; c.resolved++; c.reqs.push(r);
    if (r.att.length > 1) c.retriedReq++;
    if (ok) { c.ok++; if (S.t - r.t0 <= DEAD + 1e-9) c.onTime++; } else { c.failed++; c.failK = Math.max(c.failK, r.att.length); }
  }
  function handle([t, kind, a]) {
    S.t = t;
    if (kind === "arr") {
      if (a !== S.gen) return;   // an arrival drawn before the traffic changed
      const r = { id: ++S.nreq, t0: t, att: [], res: NaN, ok: false }; S.live.add(r);
      send(r, R() * 100 < S.p.share ? "new" : "old");
      S.E.push([t + expo(R, S.p.rate), "arr", S.gen]);
    } else if (kind === "ready") {
      if (a.cancelled) return;
      S.rels[a.rel].q.push(a); feed(a.rel);
    } else if (kind === "end") {
      if (a.cancelled) return;
      a.end = t; const X = S.rels[a.rel]; X.run.delete(a); X.busy--; feed(a.rel);
      S.c.lat[a.rel].push((t - a.sent) * 1000);
      if (!isNaN(a.gaveUp)) S.c.kept++;
      if (isNaN(a.r.res) && isNaN(a.gaveUp)) resolve(a.r, true);   // a reply nobody waits for any more is thrown away
    } else if (kind === "timeout") {
      const r = a.r; if (!isNaN(r.res) || !isNaN(a.end)) return;
      a.gaveUp = t; S.c.timeouts[a.rel]++;
      if (S.p.cancel === "cancel") cancel(a);
      if (r.att.length > S.p.retries) resolve(r, false);
      else if (S.p.budget === "on" && !budgetOk()) { S.c.dropped++; resolve(r, false); }
      else send(r, "old");
    }
  }
  function orphans() {
    let n = 0;
    for (const name of ["old", "new"]) { const X = S.rels[name]; for (const a of X.run) if (!isNaN(a.gaveUp)) n++; for (let i = X.head; i < X.q.length; i++) if (!X.q[i].cancelled && !isNaN(X.q[i].gaveUp)) n++; }
    return n;
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; let n = 0;
      while (S.E.size && S.E.peek()[0] <= S.goal && n++ < 400000) {
        const e = S.E.pop();
        while (S.nextUtil <= e[0]) { S.c.busy.old += S.rels.old.busy / SLOTS; S.c.busy.new += S.rels.new.busy / SLOTS; S.c.us++; S.nextUtil += 0.05; }
        handle(e);
      }
      S.t = S.goal;
    },
    set(p, id) {   // everything applies to attempts sent from now on; switching to cancel drops the ones already given up on
      S.p = p; S.hiRate = Math.max(S.hiRate, p.rate);
      if (id === "rate") S.E.push([S.t + expo(R, p.rate), "arr", ++S.gen]);
      if (id === "cancel" && p.cancel === "cancel") for (const name of ["old", "new"]) {
        const X = S.rels[name];
        for (const a of [...X.run]) if (!isNaN(a.gaveUp)) cancel(a);
        for (let i = X.head; i < X.q.length; i++) if (!isNaN(X.q[i].gaveUp) && !X.q[i].cancelled) { X.q[i].cancelled = true; X.q[i].end = S.t; S.c.cancelled++; }
        feed(name);
      }
    },
    scrape() {   // the window that just ended, then a fresh one
      const c = S.c, att = c.sent.old[0] + c.sent.old[1] + c.sent.new[0] + c.sent.new[1], nu = Math.max(1, c.us);
      const W = Object.assign(c, { t: S.t, n: c.resolved, attempts: att, retries: c.sent.old[1] + c.sent.new[1],
        retryShare: att ? (c.sent.old[1] + c.sent.new[1]) / att : 0, cpr: c.ok ? c.credits / c.ok : c.credits ? Infinity : NaN,
        onTimeShare: c.resolved ? c.onTime / c.resolved : NaN, failShare: c.resolved ? c.failed / c.resolved : 0,
        p99: { old: pct(c.lat.old, .99), new: pct(c.lat.new, .99) }, busyOld: c.busy.old / nu, busyNew: c.busy.new / nu,
        qOld: S.rels.old.q.length - S.rels.old.head, orphans: orphans(), hiRate: S.hiRate, now: S.t });
      S.c = fresh();
      return W;
    }
  };
}

function summary(Ws, p) {   // the last windows, added up
  const s = { windows: Ws.length, credits: 0, ok: 0, resolved: 0, onTime: 0, failed: 0, attempts: 0, retries: 0, dropped: 0, busyOld: 0, busyNew: 0, retriesAfterNew: 0, lat: { old: [], new: [] } };
  for (const W of Ws) {
    for (const k of ["credits", "ok", "resolved", "onTime", "failed", "attempts", "retries", "dropped", "busyOld", "busyNew"]) s[k] += W[k];
    s.retriesAfterNew += W.timeouts.new; s.lat.old.push(...W.lat.old); s.lat.new.push(...W.lat.new);
  }
  const n = Math.max(1, Ws.length), last = Ws[Ws.length - 1] || {};
  return { windows: Ws.length, cpr: s.ok ? s.credits / s.ok : s.credits ? Infinity : 1, onTime: s.resolved ? s.onTime / s.resolved : 1, failed: s.resolved ? s.failed / s.resolved : 0, failedN: s.failed,
    retryShare: s.attempts ? s.retries / s.attempts : 0, fromNew: s.retries ? Math.min(1, s.retriesAfterNew / s.retries) : 0, dropped: s.dropped,
    busyOld: s.busyOld / n, busyNew: s.busyNew / n, p99Old: pct(s.lat.old, .99), p99New: pct(s.lat.new, .99),
    qOld: last.qOld || 0, orphans: last.orphans || 0, hiRate: last.hiRate || p.rate, rate: p.rate };
}

/* a request as a trace: one row per attempt, times in ms from its arrival */
function trace(r, rule, now) {
  const rows = [], spans = [], marks = [], say = [], t0 = r.t0, m = t => (t - t0) * 1000;
  let end = 0;
  say.push({ t: 0, text: L(`Request #${r.id} arrives and the router sends it to ${V(r.att[0].rel)}.`, `请求 #${r.id} 到达，router 把它发到 ${V(r.att[0].rel)}。`) });
  r.att.forEach((a, k) => {
    rows.push({ label: V(a.rel) + " · " + (k ? L("retry " + k, "重试 " + k) : L("1st try", "第 1 次")), color: a.rel === "new" ? "orange" : "blue" });
    const s = m(a.sent), st = isNaN(a.start) ? NaN : m(a.start), en = isNaN(a.end) ? m(now) : m(a.end), gu = isNaN(a.gaveUp) ? Infinity : m(a.gaveUp), at = V(a.rel);
    const q1 = isNaN(st) ? en : st;
    spans.push({ row: k, at, kind: "queue", t0: s, t1: q1, label: L("queued", "排队") });
    if (k) say.push({ t: s, text: L(`The client retries on v1, and that attempt is billed too.`, `客户端改向 v1 重试，这次尝试也收费。`) });
    if (!isNaN(st)) {
      if (gu > st && gu < en) { spans.push({ row: k, at, kind: "run", t0: st, t1: gu, label: L("computing", "计算") }); spans.push({ row: k, at, kind: "orphan", t0: gu, t1: en, label: L("nobody waiting, still billed", "没人在等，照样收费") }); }
      else spans.push({ row: k, at, kind: a.cancelled ? "cancel" : gu <= st ? "orphan" : "run", t0: st, t1: en, label: gu <= st ? L("nobody waiting, still billed", "没人在等，照样收费") : L("computing", "计算") });
      say.push({ t: st, text: L(`After ${Math.round(st - s)} ms in ${at}'s queue, the attempt gets a slot and computes.`, `在 ${at} 排队 ${Math.round(st - s)} ms 后拿到槽位，开始计算。`) });
    }
    if (a.cancelled) spans.push({ row: k, at, kind: "cancel", t0: gu, t1: gu + 2, label: "" });
    if (isFinite(gu)) {
      marks.push({ t: gu, row: k, color: "red" });
      say.push({ t: gu, text: a.cancelled ? L(`At ${Math.round(gu)} ms the client stops waiting and the attempt is cancelled. It was billed anyway.`, `${Math.round(gu)} ms 时客户端不等了，这次尝试被取消，但已经收了费。`)
        : L(`At ${Math.round(gu)} ms the client stops waiting. Nothing cancels the ${at} attempt, so it keeps its slot.`, `${Math.round(gu)} ms 时客户端不等了。没人取消 ${at} 上的这次尝试，它继续占着槽位。`) });
      if (!a.cancelled && !isNaN(a.end)) say.push({ t: en, text: L(`${at} finishes at ${Math.round(en)} ms. Nobody is waiting, so the reply is thrown away.`, `${at} 在 ${Math.round(en)} ms 做完。没人在等，结果被丢掉。`) });
    } else if (!isNaN(a.end) && r.ok) say.push({ t: en, text: L(`${at} replies at ${Math.round(en)} ms. ${r.att.length} attempt${r.att.length > 1 ? "s" : ""} billed for one reply.`, `${at} 在 ${Math.round(en)} ms 回答。一条回答付了 ${r.att.length} 次钱。`) });
    end = Math.max(end, en);
  });
  if (!r.ok) say.push({ t: m(r.res), text: L(`The request fails after ${r.att.length} attempt${r.att.length > 1 ? "s" : ""}, all billed.`, `请求在 ${r.att.length} 次尝试后失败，每次都收了费。`) });
  say.sort((a, b) => a.t - b.t);
  return { rule, id: r.id, end: Math.max(end, m(r.res)), rows, spans, marks, say };
}

const CONSOLE = {
  makeSim, summary,
  window: 1, speeds: [1, 4], span: 90, recent: 10, speed: 1,
  lede: L("Every request succeeds, yet each reply costs more. Find out where the extra credits go.", "每条请求都成功了，每条回答却花得更多。找出多出来的钱花在了哪里。"),
  start: L("Pick a question to set up its scenario, or change any setting on the left.", "选一个问题来布置它的场景，或者直接改左边的任意设置。"),
  mapTitle: L("THE SERVICE · NUMBERS FROM THE LAST 10 SECONDS", "服务 · 最近 10 秒的数字"),
  panelTitle: L("DASHBOARD · LAST 90 SECONDS", "监控面板 · 最近 90 秒"),
  controls: [
    { id: "rate", type: "range", group: L("TRAFFIC", "流量"), label: L("Requests a second", "每秒请求数"), short: L("the traffic", "流量"), value: 150, steps: [100, 150, 200, 250, 300, 350], fmt: v => String(v), node: "client",
      annot: v => L(`traffic ${v}/s`, `流量 ${v}/s`), hint: p => L(`First attempts alone fill ${(p.rate * COMP).toFixed(1)} of a release's ${SLOTS} slots.`, `光是第一次尝试就要占 ${(p.rate * COMP).toFixed(1)} 个槽位，一个版本共 ${SLOTS} 个。`) },
    { id: "share", type: "seg", group: L("ROLLOUT", "发布"), label: L("First attempts on v2", "第一次尝试走 v2"), short: L("the rollout", "发布比例"), value: 5, options: [[0, "0%"], [5, "5%"], [25, "25%"], [50, "50%"], [100, "100%"]], node: "router",
      annot: v => v ? `setWeight ${v}%` : L("rollback: setWeight 0%", "回滚：setWeight 0%"), hint: () => L("0% is a rollback. Retries always go to v1.", "0% 就是回滚。重试总是走 v1。") },
    { id: "newWait", type: "range", label: L("Queue wait on v2", "v2 的排队时间"), short: L("v2's queue", "v2 排队"), value: 80, steps: [20, 50, 80, 120], fmt: v => v + " ms", node: "v2",
      annot: v => L(`deploy v2 with a ${v} ms queue`, `部署排队 ${v} ms 的 v2`), hint: () => L("v1 queues for 20 ms. Compute takes about 50 ms on both.", "v1 排队 20 ms。两个版本的计算都约 50 ms。") },
    { id: "timeout", type: "range", group: L("CLIENT", "客户端"), label: L("Timeout per attempt", "每次尝试的超时"), short: L("the timeout", "超时"), value: 100, steps: [60, 80, 100, 150, 200, 300], fmt: v => v + " ms", node: "client",
      hint: () => L(`A reply counts as on time within ${DEAD * 1000} ms of the request.`, `请求发出 ${DEAD * 1000} ms 内拿到回答才算按时。`) },
    { id: "retries", type: "range", label: L("Retries allowed", "最多重试几次"), short: L("the retries", "重试次数"), value: 1, steps: [0, 1, 2, 3], fmt: v => String(v), node: "client",
      hint: p => p.retries ? L("A request fails once its last attempt times out.", "最后一次尝试也超时，请求就失败。") : L("A request fails once its only attempt times out.", "唯一的一次尝试超时，请求就失败。") },
    { id: "budget", type: "seg", label: L("Retry budget", "重试预算"), short: L("the retry budget", "重试预算"), value: "off", options: [["off", L("Off", "关")], ["on", L("10% of requests", "请求数的 10%")]], node: "client",
      annot: v => v === "on" ? L("retry budget on (10%)", "开启重试预算（10%）") : L("retry budget off", "关闭重试预算"),
      hint: p => p.budget === "on" ? L("Over the last 10 s, retries may be at most 10% of first attempts. Past that, a timed-out request fails at once.", "最近 10 秒里重试最多是第一次尝试的 10%。超出之后，超时的请求直接失败。") : L("Every timed-out attempt may be retried, up to the retries allowed.", "每次超时都可以重试，直到用完重试次数。") },
    { id: "cancel", type: "seg", group: L("SERVER", "服务端"), label: L("An attempt the client gave up on", "客户端放弃的尝试"), short: L("abandoned attempts", "被放弃的尝试"), value: "keep", options: [["keep", L("Keeps running", "继续跑")], ["cancel", L("Is cancelled", "被取消")]], node: "v1",
      annot: v => v === "cancel" ? L("cancel abandoned attempts", "取消被放弃的尝试") : L("abandoned attempts keep running", "被放弃的尝试继续跑"),
      hint: p => p.cancel === "keep" ? L("It holds its slot to the end, and its reply is thrown away.", "它一直占着槽位跑完，结果被丢掉。") : L("It leaves the queue or frees its slot at once. It's still billed.", "它马上离开队列或者让出槽位，但照样收费。") }],

  map: {
    nodes: [{ id: "client", label: L("Client", "客户端"), x: .09, y: .5 }, { id: "router", label: L("Router", "router"), x: .33, y: .5 },
      { id: "v2", label: L("v2 · new release", "v2 · 新版"), x: .62, y: .22, color: "orange" }, { id: "v1", label: L("v1 · old release", "v1 · 旧版"), x: .62, y: .78, color: "blue" },
      { id: "bill", label: L("Bill", "账单"), x: .9, y: .5 }],
    edges: [{ id: "in", from: "client", to: "router" }, { id: "to2", from: "router", to: "v2" }, { id: "to1", from: "router", to: "v1" },
      { id: "retry", from: "router", to: "v1", bend: .28, dash: true, color: "amber" },
      { id: "b2", from: "v2", to: "bill", dash: true }, { id: "b1", from: "v1", to: "bill", dash: true }]
  },
  mapText(A, W, p) {
    const n = Math.max(1, A.windows), cpr = isFinite(A.cpr) ? A.cpr.toFixed(2) : "—";
    return {
      client: L(`${p.rate} req/s\ntimeout ${p.timeout} ms`, `${p.rate} 条/秒\n超时 ${p.timeout} ms`),
      router: `setWeight ${p.share}%`,
      v2: L(`busy ${pc(A.busyNew)}\np99 ${ms(A.p99New)}`, `忙 ${pc(A.busyNew)}\np99 ${ms(A.p99New)}`),
      v1: L(`busy ${pc(A.busyOld)} · q ${fmtN(A.qOld)}\np99 ${ms(A.p99Old)}`, `忙 ${pc(A.busyOld)} · 队 ${fmtN(A.qOld)}\np99 ${ms(A.p99Old)}`),
      bill: L(`${cpr} credits\nper reply`, `每条回答\n${cpr} 个单位`),
      in: `${p.rate}/s`, to2: `${Math.round(p.rate * p.share / 100)}/s`, to1: `${Math.round(p.rate * (1 - p.share / 100))}/s`,
      retry: L(`retries ${fmtN(A.retryShare * W.attempts)}/s`, `重试 ${fmtN(A.retryShare * W.attempts)}/s`)
    };
  },

  panels: [
    { id: "cost", title: L("CREDITS PER REPLY", "每条回答的费用"), series: [{ key: "cpr", label: L("credits per reply", "每条回答的费用"), color: "ink" }],
      lines: () => [{ v: 1, label: L("1 credit a reply", "每条 1 个单位"), color: "ink-3" }], min: 2, fmt: v => v.toFixed(v % 1 ? 1 : 0), head: W => isFinite(W.cpr) ? W.cpr.toFixed(2) : "—" },
    { id: "att", title: L("ATTEMPTS A SECOND, BY RELEASE", "每秒尝试数，按版本"), series: [
      { key: "v1f", label: L("v1 first attempts", "v1 第一次尝试"), color: "blue", stack: true }, { key: "v1r", label: L("retries (all on v1)", "重试（都在 v1）"), color: "amber", stack: true },
      { key: "v2f", label: L("v2 first attempts", "v2 第一次尝试"), color: "orange", stack: true }],
      lines: () => [{ v: SLOTS / COMP, label: L("one release's capacity ≈ 320/s", "一个版本的处理能力 ≈ 320/s"), color: "ink-3" }], min: 200, head: W => fmtN(W.attempts) + "/s" },
    { id: "lat", title: L("p99 LATENCY OF AN ATTEMPT, BY RELEASE (ms)", "单次尝试的 p99 延迟，按版本（ms）"), series: [
      { key: "p1", label: "v1 p99", color: "blue" }, { key: "p2", label: "v2 p99", color: "orange" }],
      lines: p => [{ v: p.timeout, label: L(`client timeout ${p.timeout} ms`, `客户端超时 ${p.timeout} ms`), color: "red" }], min: 150, head: W => `v1 ${ms(W.p99.old)} · v2 ${ms(W.p99.new)}` },
    { id: "slo", title: L("REPLIES ON TIME AND FAILED (%)", "按时和失败的回答（%）"), series: [
      { key: "on", label: L(`on time (≤ ${DEAD * 1000} ms)`, `按时（≤ ${DEAD * 1000} ms）`), color: "green" }, { key: "fail", label: L("failed", "失败"), color: "red" }],
      lines: () => [{ v: SLO * 100, label: "SLO " + SLO * 100 + "%", color: "green" }], max: 100, head: W => L(`${pc(W.onTimeShare)} on time`, `${pc(W.onTimeShare)} 按时`) }],
  sample: W => ({ cpr: isFinite(W.cpr) ? Math.min(W.cpr, 4) : NaN, v1f: W.sent.old[0], v1r: W.sent.old[1] + W.sent.new[1], v2f: W.sent.new[0],
    p1: W.p99.old, p2: W.p99.new, on: W.onTimeShare * 100, fail: W.failShare * 100 }),

  alerts: [
    { id: "retry", name: "RetryRatioHigh", expr: L("retries ÷ attempts > 10%", "重试 ÷ 尝试 > 10%"), for: 3, keep: 2, test: W => W.retryShare > BUDGET, value: W => pc(W.retryShare) },
    { id: "slo", name: "OnTimeBelowSLO", expr: L(`replies within ${DEAD * 1000} ms < 97%`, `${DEAD * 1000} ms 内的回答 < 97%`), for: 3, keep: 2, test: W => W.resolved > 0 && W.onTimeShare < SLO, value: W => pc(W.onTimeShare) }],

  logs(W, p) {
    const out = [];
    if (W.timeouts.new) out.push({ lvl: "WARN", text: L(`client timeout on v2 after ${p.timeout} ms → retry on v1`, `v2 上客户端超时（${p.timeout} ms）→ 向 v1 重试`), n: W.timeouts.new });
    if (W.timeouts.old) out.push({ lvl: "WARN", text: L(`client timeout on v1 after ${p.timeout} ms → ${p.retries ? "retry on v1" : "give up"}`, `v1 上客户端超时（${p.timeout} ms）→ ${p.retries ? "向 v1 重试" : "放弃"}`), n: W.timeouts.old });
    if (W.dropped) out.push({ lvl: "WARN", text: L("retry budget spent, request failed without a retry", "重试预算用完，请求不重试直接失败"), n: W.dropped });
    if (W.failed - W.dropped > 0) out.push({ lvl: "ERROR", text: L(`request failed: every attempt timed out`, `请求失败：每次尝试都超时`), n: W.failed - W.dropped, note: L(`up to ${W.failK} attempts each, all billed`, `每条最多 ${W.failK} 次尝试，全部收费`) });
    if (W.kept) out.push({ lvl: "INFO", text: L("abandoned attempt ran to the end, reply thrown away, billed", "被放弃的尝试跑完了，结果丢掉，照样收费"), n: W.kept });
    if (W.cancelled) out.push({ lvl: "INFO", text: L("abandoned attempt cancelled, still billed", "被放弃的尝试已取消，照样收费"), n: W.cancelled });
    const rank = { ERROR: 0, WARN: 1, INFO: 2 };
    return out.sort((a, b) => rank[a.lvl] - rank[b.lvl] || b.n - a.n).slice(0, 6);
  },
  traces(W) {   // three requests from this window, picked by a stated rule
    const pool = W.reqs, used = new Set(), out = [];
    const take = (r, rule) => { if (r && !used.has(r)) { used.add(r); out.push(trace(r, rule, W.now)); } };
    take(pool.find(r => r.att.length > 1 && r.att.some(a => !isNaN(a.gaveUp) && !a.cancelled)) || pool.find(r => r.att.length > 1), L("retried", "重试过的"));
    const failed = pool.find(r => !r.ok && !used.has(r));
    if (failed) take(failed, L("failed", "失败的"));
    else { let s = null; for (const r of pool) if (r.ok && !used.has(r) && (!s || r.res - r.t0 > s.res - s.t0)) s = r; take(s, L("slowest", "最慢的")); }
    const plain = pool.filter(r => r.ok && r.att.length === 1 && !used.has(r)).sort((a, b) => (a.res - a.t0) - (b.res - b.t0));
    take(plain[Math.floor(plain.length / 2)], L("typical", "普通的"));
    return out;
  },
  traceLines: () => [{ t: DEAD * 1000, label: L("on time", "按时"), color: "green" }],
  traceLegend: [["ink-3", L("queued", "排队"), "queue"], ["blue", L("computing on v1", "在 v1 计算")], ["orange", L("computing on v2", "在 v2 计算")], ["orange", L("still computing, nobody waiting", "还在算，没人在等"), "hollow"], ["red", L("client gave up / cancelled", "客户端放弃 / 取消")], ["green", L("on-time line", "按时线")]],

  result(A, p) {
    const cpr = isFinite(A.cpr) ? A.cpr.toFixed(2) : "—", s = L(`Last ${A.windows} s: `, `最近 ${A.windows} 秒：`);
    if (A.busyOld > .97 && A.retryShare > .3) return { head: L("Retries are keeping v1 full", "重试把 v1 一直塞满"), cls: "bad",
      text: s + L(`v1 is ${pc(A.busyOld)} busy and ${pc(A.retryShare)} of attempts are retries at ${p.rate} requests a second${A.orphans ? `; ${fmtN(A.orphans)} abandoned attempts still hold slots or wait in the queue` : ""}.`,
        `v1 忙到 ${pc(A.busyOld)}，每秒 ${p.rate} 条请求，${pc(A.retryShare)} 的尝试是重试${A.orphans ? `；还有 ${fmtN(A.orphans)} 次被放弃的尝试占着槽位或在排队` : ""}。`) };
    if (A.busyOld > .97 && A.orphans > 500) return { head: L("Abandoned work is keeping v1 full", "被放弃的工作把 v1 塞满了"), cls: "bad",
      text: s + L(`v1 is ${pc(A.busyOld)} busy with ${fmtN(A.orphans)} attempts the client already gave up on still queued or running; ${pc(A.failed)} of requests got no reply.`, `v1 忙到 ${pc(A.busyOld)}，客户端已经放弃的 ${fmtN(A.orphans)} 次尝试还在排队或在跑；${pc(A.failed)} 的请求没拿到回答。`) };
    if (A.failed > .05) { const most = A.dropped > .5 * A.failedN;
      return { head: L("Requests are failing", "请求在失败"), cls: "bad",
      text: s + L(`${pc(A.failed)} of requests got no reply${most ? ", most of them stopped by the retry budget" : ""}, and every attempt was billed.`, `${pc(A.failed)} 的请求没拿到回答${most ? "，大多是被重试预算拦下的" : ""}，每次尝试都收了费。`) }; }
    if (A.cpr >= 1.08) {
      const v2 = p.share > 0 && A.p99New > p.timeout;
      return { head: L("Paying twice for slow replies", "慢回答付了两次钱"), cls: A.cpr >= 1.3 ? "bad" : "warn",
        text: s + L(`each reply cost ${cpr} credits; ${pc(A.retryShare)} of attempts were retries${v2 ? `, ${pc(A.fromNew)} of them after v2 timed out; v2's p99 is ${ms(A.p99New)}, over the ${p.timeout} ms timeout` : `; v1's p99 is ${ms(A.p99Old)} against a ${p.timeout} ms timeout`}.`,
          `每条回答 ${cpr} 个单位；${pc(A.retryShare)} 的尝试是重试${v2 ? `，其中 ${pc(A.fromNew)} 发生在 v2 超时之后；v2 的 p99 是 ${ms(A.p99New)}，超过了 ${p.timeout} ms 的超时` : `；v1 的 p99 是 ${ms(A.p99Old)}，超时是 ${p.timeout} ms`}。`) };
    }
    if (A.onTime < SLO) return { head: L("Replies arrive late", "回答来得晚"), cls: "warn", text: s + L(`only ${pc(A.onTime)} of replies arrived within ${DEAD * 1000} ms, though few requests were retried.`, `只有 ${pc(A.onTime)} 的回答在 ${DEAD * 1000} ms 内到达，虽然重试的不多。`) };
    return { head: L("Each reply paid for once", "每条回答只付一次钱"), cls: "good", text: s + L(`each reply cost ${cpr} credits, ${pc(A.onTime)} arrived on time and ${pc(A.retryShare)} of attempts were retries.`, `每条回答 ${cpr} 个单位，${pc(A.onTime)} 按时到达，${pc(A.retryShare)} 的尝试是重试。`) };
  },

  questions: [
    { k: L("PAID TWICE", "付了两次钱"), q: L("Why does each reply cost more when every request succeeds?", "每条请求都成功了，为什么每条回答更贵了？"),
      set: { rate: 150, share: 5, newWait: 80, timeout: 100, retries: 1, budget: "off", cancel: "keep" },
      predict: { ask: L("v2 is at 5% of traffic. When the rollout moves to 50%, about how much will each reply cost?", "v2 现在承接 5% 的流量。发布推到 50% 之后，每条回答大约花多少？"), options: [L("about 1.0 credit", "约 1.0 个单位"), L("about 1.5 credits", "约 1.5 个单位"), L("about 2.0 credits", "约 2.0 个单位")], answer: 1 },
      try: L("Watch the headline panel and v2's p99 for a few windows. The run stops when something is worth a look. Then set the rollout to 50%, and after that lower v2's queue wait to 20 ms.",
        "先看几个窗口的头条面板和 v2 的 p99。值得注意的时候，模拟会自己停下来。然后把发布推到 50%，再把 v2 的排队时间降到 20 ms。"),
      pauses: [
        { when: (A, W, p) => p.share === 5 && A.windows >= 6 && A.p99New > p.timeout && A.alerts.slo === "firing", say: (A, W, p) => L(`v2's p99 is ${ms(A.p99New)}, over the ${p.timeout} ms timeout, so nearly every request sent to v2 is retried. Yet each reply costs only ${A.cpr.toFixed(2)} credits and RetryRatioHigh stays quiet at ${pc(A.retryShare)}. Only the latency alert noticed, and it can't say which release is slow: at 5% of traffic the totals hide the bad release. Now move the rollout to 50%.`,
          `v2 的 p99 是 ${ms(A.p99New)}，超过了 ${p.timeout} ms 的超时，发到 v2 的请求几乎都要重试。可每条回答只花 ${A.cpr.toFixed(2)} 个单位，RetryRatioHigh 在 ${pc(A.retryShare)} 也没响。只有延迟告警注意到了，可它说不出是哪个版本慢：只占 5% 流量时，总数把坏版本藏住了。现在把发布推到 50%。`) },
        { when: A => A.alerts.retry === "firing", say: (A, W, p) => L(`RetryRatioHigh is firing: ${pc(A.retryShare)} of attempts are retries, and each reply costs ${A.cpr.toFixed(2)} credits. Every request still gets a reply. Open a sampled trace, or follow one request on the map, to see where the second credit goes.`,
          `RetryRatioHigh 触发了：${pc(A.retryShare)} 的尝试是重试，每条回答 ${A.cpr.toFixed(2)} 个单位。每条请求还是拿到了回答。看一条抽样追踪，或者在服务图上跟踪一条请求，看看第二个单位花在哪里。`) }],
      ans: () => L("On v2 a first attempt queues 80 ms and computes about 50, so it would finish at 130, but the client stops waiting at 100 and retries on v1, which answers about 70 ms later. Nothing cancels the first attempt, so both are billed. At 50% of traffic that is half the requests paying twice, about 1.5 credits a reply, and every request still succeeds. At 5% it was only about 1.05, under the 10% alert threshold, while v2's own p99 was already past the timeout. Split the dashboard by release during a rollout, and set the timeout from the slowest release's p99.",
        "在 v2 上，第一次尝试排队 80 ms、计算约 50 ms，本该在 130 ms 结束，可客户端到 100 ms 就不等了，改向 v1 重试，v1 大约 70 ms 后回答。没人取消第一次尝试，所以两次都收费。流量推到 50%，就有一半请求付两次钱，每条回答约 1.5 个单位，而每条请求都成功了。5% 时只有约 1.05，低于 10% 的告警线，可 v2 自己的 p99 早就过了超时。发布期间要按版本拆开看监控，超时要按最慢那个版本的 p99 来定。"),
      checks: [{ run: 15, expect: A => A.cpr > 1.02 && A.cpr < 1.1 && A.p99New > 100 && A.alerts.retry === "inactive" && A.alerts.slo === "firing", says: "at 5% each reply costs about 1.05 credits, v2's p99 is over the timeout, RetryRatioHigh stays quiet and only the latency alert fires",
        then: { set: { share: 50 }, run: 20, expect: A => A.cpr > 1.4 && A.cpr < 1.6 && A.failed < .02 && A.alerts.retry === "firing", says: "at 50% each reply costs about 1.5 credits, nothing fails and RetryRatioHigh fires",
          then: { set: { newWait: 20 }, run: 20, expect: A => A.cpr < 1.03 && A.onTime > .97 && A.alerts.retry === "inactive", says: "with a 20 ms queue no retry fires, each reply costs about 1 credit and the alert resolves" } } }] },
    { k: L("A TIGHT TIMEOUT", "超时卡得太紧"), q: L("Does a short timeout make slow replies faster?", "超时设短一点，慢的回答会变快吗？"),
      set: { rate: 150, share: 0, newWait: 80, timeout: 80, retries: 1, budget: "off", cancel: "keep" },
      predict: { ask: L("Everything runs on v1, which answers in about 70 ms, give or take. The client waits only 80 ms per attempt. What share of replies will arrive within 150 ms?", "所有请求都走 v1，v1 大约 70 ms 回答，有快有慢。客户端每次只等 80 ms。150 ms 内到达的回答占多少？"),
        options: [L("almost all", "几乎全部"), L("about 9 in 10", "大约十分之九"), L("about half", "大约一半")], answer: 1 },
      try: L("Watch the on-time panel and the alerts. Then raise the timeout to 150 ms.", "看按时面板和告警。然后把超时调到 150 ms。"),
      pauses: [{ when: A => A.alerts.slo === "firing", say: (A, W, p) => L(`OnTimeBelowSLO is firing: ${pc(A.onTime)} of replies arrive within 150 ms. v1's p99 is ${ms(A.p99Old)}, so the ${p.timeout} ms timeout cuts off its slowest attempts just before they finish, and each retry starts over.`,
        `OnTimeBelowSLO 触发了：150 ms 内到达的回答只有 ${pc(A.onTime)}。v1 的 p99 是 ${ms(A.p99Old)}，${p.timeout} ms 的超时恰好在最慢的尝试快做完时把它砍掉，每次重试又从头开始。`) }],
      ans: () => L("Compute takes about 50 ms but varies, so some attempts on v1 run past 80 ms. The client gives up on them just before they would have finished and starts over, and the retry needs another 70 ms or so, which lands most of those replies past 150 ms. A timeout set below the slowest normal replies makes them slower, not faster, and pays for them twice. Set the timeout above the dependency's p99.9, and let the retry catch only real failures.",
        "计算约 50 ms，但有快有慢，v1 上有些尝试会超过 80 ms。客户端在它们快做完时放弃、从头再来，重试又要 70 ms 左右，这些回答大多落到 150 ms 之后。超时卡在正常回答的慢尾以下，慢回答只会更慢，还多付一次钱。超时要设在依赖服务的 p99.9 之上，让重试只接住真正的失败。"),
      checks: [{ run: 20, expect: A => A.cpr > 1.04 && A.onTime < .95 && A.onTime > .8 && A.alerts.slo === "firing", says: "an 80 ms timeout retries some requests, about 1 reply in 10 is late and OnTimeBelowSLO fires",
        then: { set: { timeout: 150 }, run: 20, expect: A => A.cpr < 1.02 && A.onTime > .98 && A.alerts.slo === "inactive", says: "at 150 ms almost nothing is retried, nearly every reply is on time and the alert resolves" } }] },
    { k: L("A RETRY STORM", "重试风暴"), q: L("Why does a short burst of traffic leave the service stuck?", "流量只冲高了一阵，服务为什么就卡住了？"),
      set: { rate: 200, share: 0, newWait: 80, timeout: 100, retries: 2, budget: "off", cancel: "keep" },
      predict: { ask: L("Traffic jumps to 350 a second for about 15 seconds, then drops back to 200, which v1 handles with room to spare. Afterwards the service…", "流量冲到每秒 350 条，持续 15 秒左右，再回到 200，v1 处理 200 还有富余。之后服务会……"),
        options: [L("recovers within a few seconds", "几秒内恢复"), L("stays overloaded until someone acts", "一直过载，直到有人处理"), L("recovers by itself within a minute", "一分钟内自己恢复")], answer: 1 },
      try: L("Raise the traffic to 350 for about 15 seconds, then put it back to 200 and watch. Then turn on the retry budget, and after that cancel abandoned attempts.", "把流量调到 350，持续 15 秒左右，再调回 200，看着。然后打开重试预算，再取消被放弃的尝试。"),
      pauses: [{ when: (A, W, p) => p.rate <= 200 && A.hiRate >= 300 && A.busyOld > .97 && A.retryShare > .5, say: (A, W, p) => L(`Up, but down: traffic is back to ${p.rate} a second, yet v1 is still ${pc(A.busyOld)} busy and ${pc(A.retryShare)} of attempts are retries. Every attempt now waits past the timeout, each timeout adds another attempt, and nothing cancels the old ones, so the overload feeds itself. Turn on the retry budget.`,
        `服务还在，却等于挂了：流量已经回到每秒 ${p.rate} 条，v1 还是忙到 ${pc(A.busyOld)}，${pc(A.retryShare)} 的尝试是重试。现在每次尝试都要等过超时，每次超时又多出一次尝试，旧的又没人取消，过载自己喂自己。打开重试预算。`) },
        { when: (A, W, p) => p.budget === "on" && p.cancel === "keep" && A.retryShare < .15 && A.busyOld > .97 && A.orphans > 1000, say: A => L(`The budget holds retries to ${pc(A.retryShare)} of attempts, yet v1 is still ${pc(A.busyOld)} busy: ${fmtN(A.orphans)} attempts the client gave up on are still queued or running, and every one of them will run to the end. Cancel abandoned attempts.`,
          `预算把重试压到了尝试数的 ${pc(A.retryShare)}，可 v1 还是忙到 ${pc(A.busyOld)}：客户端早已放弃的 ${fmtN(A.orphans)} 次尝试还在排队或在跑，每一次都会跑完。取消被放弃的尝试。`) }],
      ans: () => L("At 350 a second the first attempts alone need 17.5 slots, more than the 16 there are, so a queue builds. Soon every attempt waits past the 100 ms timeout, the client retries twice, and since nothing cancels the abandoned attempts, each request puts 3 attempts on the slots. Back at 200 a second that is still 600 attempts a second against a capacity of about 320, so the queue never drains: the service is up, but every request fails. A retry budget caps the extra load at 10% of requests, but by then thousands of abandoned attempts already sit in v1's queue and still run, so it stays full until they are cancelled. Cap retries with a budget and cancel work nobody is waiting for, so a burst can't outlast itself.",
        "每秒 350 条时，光是第一次尝试就要 17.5 个槽位，比 16 个多，于是排起队来。很快每次尝试都要等过 100 ms 的超时，客户端重试两次，被放弃的尝试又没人取消，每条请求就往槽位上压 3 次尝试。流量回到 200，每秒还是 600 次尝试，处理能力只有约 320，队列永远排不空：服务还在，可每条请求都失败。重试预算把额外负载限制在请求数的 10%，可这时 v1 的队列里已经积了几千次被放弃的尝试，它们照样要跑，不取消掉，v1 就一直满着。用预算给重试封顶，取消没人在等的工作，一阵突发流量才不会自己续命。"),
      checks: [{ run: 15, expect: A => A.failed < .02 && A.cpr < 1.1 && A.busyOld < .95, says: "at 200 a second v1 keeps up and almost nothing is retried",
        then: { set: { rate: 350 }, run: 15, expect: A => A.busyOld > .97 && A.failed > .3, says: "at 350 a second the queue builds and requests start to fail",
          then: { set: { rate: 200 }, run: 30, expect: A => A.busyOld > .97 && A.failed > .8 && A.alerts.retry === "firing", says: "back at 200 the retries keep the overload going",
            then: { set: { budget: "on" }, run: 20, expect: A => A.retryShare < .12 && A.busyOld > .97 && A.orphans > 1000, says: "the retry budget caps retries near 10%, but the abandoned attempts already queued keep v1 full",
              then: { set: { cancel: "cancel" }, run: 20, expect: A => A.busyOld < .95 && A.failed < .05 && A.cpr < 1.15, says: "cancelling the abandoned attempts drains the queue and the service recovers" } } } } }] }],

  how: [
    [L("One window, one point", "一个窗口，一个点"), L("Requests arrive at random, as many a second as you set. The console adds up each simulated second as one window: every panel gets one point, the alerts are checked once, the logs and the sampled traces are replaced. A real Prometheus scrapes every 15 s by default, so real feedback is coarser and later than this.", "请求随机到达，每秒的数量由你设定。值班台把每一秒模拟时间算作一个窗口：每个面板多一个点，告警检查一次，日志和抽样追踪整体换新。真实的 Prometheus 默认每 15 秒抓一次，所以线上的反馈比这里更粗、更晚。")],
    [L("Every attempt is billed", "每次尝试都收费"), L("Each attempt costs 1 credit the moment it's sent, whether or not its reply is used. The headline panel divides the credits by the replies the client actually used.", "每次尝试一发出就收 1 个单位，不管结果有没有被用上。头条面板用这些费用除以客户端真正用上的回答数。")],
    [L("A queue, then a slot", "先排队，再占槽位"), L("An attempt first waits in its release's queue, 20 ms on v1 and as long as you set on v2. Then it needs one of 16 slots and computes for about 50 ms, give or take. With every slot busy it waits longer.", "一次尝试先在所在版本的队列里等，v1 是 20 ms，v2 由你设定。然后要等到 16 个槽位中的一个，计算约 50 ms，有快有慢。槽位全忙就要等更久。")],
    [L("The client retries on a timeout", "客户端超时就重试"), L("The client waits for each attempt as long as the timeout, then sends the next one to v1, up to the retries you allow and, if it's on, within the retry budget. An abandoned attempt keeps running and its reply is thrown away, unless abandoned attempts are cancelled.", "客户端每次尝试最多等到超时，然后把下一次发给 v1，次数不超过允许的重试，打开预算时还要在预算之内。被放弃的尝试会继续跑，结果被丢掉，除非设成取消。")],
    [L("Alerts wait before they fire", "告警要等一会儿才触发"), L("An alert goes pending the first window its condition holds and fires only after 3 windows in a row. Once firing it stays on for 2 windows after the condition clears, so a flapping signal doesn't page twice.", "条件第一次成立时，告警进入待定，连续 3 个窗口都成立才触发。触发之后，条件消失还要再保持 2 个窗口，免得信号来回跳时重复报警。")],
    [L("Logs and traces are samples of the crowd", "日志和追踪是从人群里抽样"), L("At 150 requests a second nobody reads every line, so the logs come grouped by message with a count, and three traces are kept from each window by a rule: one that was retried, the slowest or a failed one, and a typical one. Follow one on the map to watch it at 25 times slower than real time.", "每秒 150 条请求，没人能一行行读，所以日志按消息合并计数，每个窗口按规则留三条追踪：一条重试过的，一条最慢或失败的，一条普通的。在服务图上跟踪一条，可以放慢 25 倍看它走一遍。")]],
  fine: L("An approximate model that runs in your browser in real milliseconds, one window per second at 1×. The timings are the episode's: compute about 50 ms on either release, give or take 20%, a 20 ms queue on v1 and 80 on v2, a 100 ms timeout and a 150 ms on-time line; each release has 16 slots, about 320 attempts a second. The 10% retry budget and its effect follow the Google SRE book (Handling Overload); the pending-then-firing alert and keep_firing_for follow Prometheus alerting rules, where real rules usually hold for minutes, not seconds; the advice to set a timeout from the dependency's p99.9 follows the AWS Builders' Library (Timeouts, retries and backoff with jitter).",
    "这是一个在浏览器里运行的近似模型，用真实的毫秒，1× 时每秒一个窗口。耗时沿用讲解里的：两个版本的计算都约 50 ms，上下浮动 20%，v1 排队 20 ms、v2 排队 80 ms，超时 100 ms，按时线 150 ms；每个版本 16 个槽位，每秒约 320 次尝试。10% 的重试预算和它的效果来自 Google SRE 书（Handling Overload）；先待定再触发的告警和 keep_firing_for 来自 Prometheus 的告警规则，真实配置通常要持续几分钟而不是几秒；超时按依赖服务的 p99.9 设定，来自 AWS Builders' Library（Timeouts, retries and backoff with jitter）。")
};

/* the walkthrough (templates/tour.js): the first question, one panel at a time */
let tourW = 0;
const alertSays = st => st === "firing" ? L("firing", "已触发") : st === "pending" ? L("pending", "待定") : L("quiet", "没响");
const TOUR = [
  { at: "#map", before: () => KIT.setup(CONSOLE.questions[0].set),
    say: L("The service. Requests go from the client through a router to two releases: the old v1, and a new v2 that gets 5% of first attempts. Every attempt a release starts is billed 1 credit.",
      "这是服务。请求从客户端经过 router，分到两个版本：旧版 v1，和承接 5% 第一次尝试的新版 v2。每个版本每启动一次尝试，账单就记 1 个单位。") },
  { at: () => KIT.panel("cost"),
    say: L("The panel the bill cares about: credits per reply. At 1.0, each reply is paid for once.", "账单关心的面板：每条回答的费用。等于 1.0，就是每条回答只付了一次钱。"),
    act: L("Run the service and watch this line", "让服务跑起来，看这条线"), until: () => KIT.windows() >= 8,
    go: L("▶ Run 8 seconds", "▶ 跑 8 秒"), show: () => KIT.play() },
  { at: () => KIT.panel("lat"), before: () => KIT.pause(),
    say: () => { const A = KIT.A(), t = KIT.p("timeout");
      return L(`v2's p99 is ${ms(A.p99New)}, over the client's ${t} ms timeout, so almost every request sent to v2 is retried on v1. Yet each reply costs only ${A.cpr.toFixed(2)} credits: v2 gets 5% of the traffic.`,
        `v2 的 p99 是 ${ms(A.p99New)}，超过了客户端 ${t} ms 的超时，所以发到 v2 的请求几乎都要去 v1 重试。可每条回答只花 ${A.cpr.toFixed(2)} 个单位：v2 只承接 5% 的流量。`); } },
  { at: () => KIT.field("share"),
    say: L("Next on the rollout plan: half the traffic to v2.", "按发布计划，下一步把一半流量交给 v2。"),
    act: L("Set the rollout to 50%", "把发布比例调到 50%"), until: () => KIT.p("share") === 50, show: () => KIT.set("share", 50) },
  { at: [() => KIT.panel("cost"), "#alerts"], before: () => { tourW = KIT.windows(); KIT.pause(); },
    say: L("Watch the cost and the two alerts while the change takes effect.", "改动生效的这段时间，看着费用和两条告警。"),
    act: L("Run it and watch both", "让它跑起来，看着这两处"), until: () => KIT.windows() >= tourW + 12,
    go: L("▶ Run 12 seconds", "▶ 跑 12 秒"), show: () => KIT.play() },
  { at: () => document.getElementById("traces").parentElement, before: () => KIT.pause(),   // a trace holds still while it is read
    say: () => { const A = KIT.A();
      return L(`Each reply now costs ${A.cpr.toFixed(2)} credits and RetryRatioHigh is ${alertSays(A.alerts.retry)}, yet ${pc(1 - A.failed)} of requests succeed. A sampled trace shows the extra credit: v2's attempt is still running when the client retries on v1, and nothing cancels it.`,
        `现在每条回答花 ${A.cpr.toFixed(2)} 个单位，RetryRatioHigh ${alertSays(A.alerts.retry)}，可请求的成功率还是 ${pc(1 - A.failed)}。抽样追踪显示了多出来的那一份：客户端去 v1 重试时，v2 上的尝试还在跑，也没有人取消它。`); } },
  { at: [() => KIT.field("newWait"), () => KIT.field("cancel")], before: () => KIT.play(),
    say: L("Two ways out: a shorter queue on v2, so it answers before the timeout, or cancelling the attempts the client gave up on. Try either, then the other two questions at the top of the page.",
      "两个办法：缩短 v2 的排队，让它在超时前回答；或者取消客户端已经放弃的尝试。任选一个试试，再去看页面顶上的另外两个问题。") },
];

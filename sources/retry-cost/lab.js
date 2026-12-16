/* Retry costs: a service with an old and a new release, a client that retries on a timeout, and a bill per attempt, live.
   Built by scripts/lab.py into episodes/retry-cost/interactive.html; checked headless by scripts/lab_check.py.
   As in the episode, every attempt is billed 1 credit when it's sent, compute takes about 50 ms on either release,
   the old release queues for 20 ms, the client gives each attempt 100 ms and retries on the old release, and nothing
   cancels the attempt it gave up on. Here many requests arrive at random and each release has a fixed number of slots. */
const SLOTS = 16, COMP = 0.05, SIG = 0.2, OLDWAIT = 0.02, DEAD = 0.15, WIN = 10;
const r1 = x => Math.round(x * 10) / 10;

function heap() {   // a small binary heap of [time, kind, ref], earliest first
  const a = [];
  const up = i => { while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } };
  const down = i => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } };
  return { push(e) { a.push(e); up(a.length - 1); }, pop() { const t = a[0], l = a.pop(); if (a.length) { a[0] = l; down(0); } return t; }, peek: () => a[0], get size() { return a.length; } };
}

function makeSim(p0) {
  const R = makeRng(p0.seed), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const rel = () => ({ q: [], head: 0, busy: 0, run: new Set() });
  const S = { t: 0, goal: 0, p: p0, E: heap(), rels: { old: rel(), new: rel() }, nreq: 0, live: new Set(),
    done: [], recent: [], util: [], ends: [], billed: 0, nextUtil: 0, gen: 0 };
  S.E.push([expo(R, p0.rate), "arr", 0]);
  function send(r, where) {   // one attempt: billed now, then a fixed queue wait, then a slot
    const a = { r, k: r.att.length, rel: where, sent: S.t, start: NaN, end: NaN, gaveUp: NaN, cancelled: false };
    r.att.push(a); S.billed++;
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
    a.cancelled = true; a.end = S.t;
    const X = S.rels[a.rel]; if (X.run.delete(a)) { X.busy--; feed(a.rel); }
  }
  function resolve(r, ok) {
    r.res = S.t; r.ok = ok; S.live.delete(r);
    S.done.push([S.t, r.att.length, ok ? S.t - r.t0 : NaN]);
    S.recent.push(r); if (S.recent.length > 12) S.recent.shift();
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
      S.ends.push([t, a.rel, a.k, t - a.sent]);
      if (isNaN(a.r.res) && isNaN(a.gaveUp)) resolve(a.r, true);   // a reply nobody waits for any more is thrown away
    } else if (kind === "timeout") {
      const r = a.r; if (!isNaN(r.res) || !isNaN(a.end)) return;
      a.gaveUp = t;
      if (S.p.cancel === "cancel") cancel(a);
      if (r.att.length <= S.p.retries) send(r, "old"); else resolve(r, false);
    }
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; let n = 0;
      while (S.E.size && S.E.peek()[0] <= S.goal && n++ < 200000) {
        const e = S.E.pop();
        while (S.nextUtil <= e[0]) { S.util.push([S.nextUtil, S.rels.old.busy / SLOTS, S.rels.new.busy / SLOTS]); S.nextUtil += 0.1; }
        handle(e);
      }
      S.t = S.goal;
      const cut = S.t - WIN;
      while (S.done.length && S.done[0][0] < cut) S.done.shift();
      while (S.ends.length && S.ends[0][0] < cut) S.ends.shift();
      while (S.util.length && S.util[0][0] < S.t - 5) S.util.shift();
    },
    set(p, id) {   // everything applies to attempts sent from now on; switching to cancel drops the ones already given up on
      S.p = p;
      if (id === "rate") S.E.push([S.t + expo(R, p.rate), "arr", ++S.gen]);
      if (id === "cancel" && p.cancel === "cancel") for (const name of ["old", "new"]) {
        const X = S.rels[name];
        for (const a of [...X.run]) if (!isNaN(a.gaveUp)) cancel(a);
        for (let i = X.head; i < X.q.length; i++) if (!isNaN(X.q[i].gaveUp)) X.q[i].cancelled = true;
        feed(name);
      }
    },
    view() {
      const D = S.done, n = D.length; let att = 0, rep = 0, onTime = 0, retried = 0, failed = 0;
      for (const [, k, lat] of D) { att += k; if (k > 1) retried++; if (isNaN(lat)) failed++; else { rep++; if (lat <= DEAD + 1e-9) onTime++; } }
      const med = arr => { if (!arr.length) return NaN; const s = arr.sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
      const firstNew = med(S.ends.filter(e => e[1] === "new" && e[2] === 0).map(e => e[3] * 1000)), firstOld = med(S.ends.filter(e => e[1] === "old" && e[2] === 0).map(e => e[3] * 1000));
      let uo = 0, un = 0; for (const u of S.util) { uo += u[1]; un += u[2]; } const nu = Math.max(1, S.util.length);
      let orphans = 0; for (const name of ["old", "new"]) { const X = S.rels[name]; for (const a of X.run) if (!isNaN(a.gaveUp)) orphans++; for (let i = X.head; i < X.q.length; i++) if (!X.q[i].cancelled && !isNaN(X.q[i].gaveUp)) orphans++; }
      return { S, n, att, rep, cpr: rep ? att / rep : n ? Infinity : 1, onTime: n ? onTime / n : 1, retried: n ? retried / n : 0, failed: n ? failed / n : 0,
        busyOld: uo / nu, busyNew: un / nu, firstNew, firstOld, orphans, qOld: S.rels.old.q.length - S.rels.old.head };
    }
  };
}

/* what the episode's arithmetic predicts at these settings, ignoring the slots: Monte Carlo with a fixed seed */
const PRED = {};
function predict(p) {
  const key = [p.share, p.newWait, p.timeout, p.retries].join("/"); if (PRED[key]) return PRED[key];
  const R = makeRng(7), z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()), N = 4000, T = p.timeout / 1000;
  let att = 0, rep = 0, on = 0, fail = 0;
  for (let i = 0; i < N; i++) {
    let t = 0, where = R() * 100 < p.share ? "new" : "old", ok = false;
    for (let k = 0; k <= p.retries; k++) {
      att++; const d = (where === "new" ? p.newWait / 1000 : OLDWAIT) + COMP * Math.exp(SIG * z());
      if (d <= T) { t += d; ok = true; break; }
      t += T; where = "old";
    }
    if (ok) { rep++; if (t <= DEAD + 1e-9) on++; } else fail++;
  }
  return (PRED[key] = { cpr: att / Math.max(1, rep), onTime: on / N, fail: fail / N, per: att / N });
}
const pc = x => Math.round(x * 100) + "%";

const LAB = {
  makeSim,
  lede: L("Why does each reply cost more when every request succeeds? A service answers requests on an old and a new release, each with 16 slots, and bills 1 credit for every attempt it starts. The client gives each attempt a timeout, then retries on the old release, and nothing stops the attempt it gave up on. You decide how much traffic goes to the new release, how slow its queue is, how long the client waits, how often it retries, and whether a timed-out attempt is cancelled. Pick a question below or change anything on the left. Every change you make is marked on the curve at the bottom, so you can see what it did.",
    "每条请求都成功了，为什么每条回答反而更贵？一个服务有旧版和新版两套实例，各有 16 个处理槽位，每启动一次尝试就收 1 个单位。客户端给每次尝试一个超时，超时就向旧版重试，被放弃的那次尝试没人去停。由你决定多少流量走新版、新版排队多慢、客户端等多久、重试几次，以及超时的尝试要不要取消。选下面一个问题，或者随意改左边的设置。你每改一次，底下的曲线上都会标出来，方便看出这次改动带来了什么。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or lower the new release's queue wait on the left and watch the bill.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边调低新版的排队时间，看账单怎么变。"),
  flowTitle: L("THE WHOLE JOB · ONE SERVICE, ITS BILL AND ITS TRACES", "整个任务 · 一个服务、它的账单和调用追踪"),
  enter: "live",
  speed: 1, speeds: [0.25, 1, 4],
  settle: 3,   // a new state is marked once it has held for three simulated seconds
  controls: [
    { id: "rate", type: "range", label: L("Requests a second", "每秒请求数"), short: L("the traffic", "流量"), value: 150, steps: [100, 150, 200, 250, 300, 350], fmt: v => String(v),
      hint: p => L(`At about 50 ms each, that's ${r1(p.rate * COMP)} slots' worth of first attempts, of ${SLOTS} on each release.`, `每次大约 50 ms，第一次尝试就要占 ${r1(p.rate * COMP)} 个槽位的工作量，每个版本有 ${SLOTS} 个。`) },
    { id: "share", type: "range", label: L("First attempts on the new release", "第一次尝试走新版"), short: L("the new release's share", "新版的流量占比"), value: 50, steps: [0, 10, 50, 100], fmt: v => v + "%",
      hint: () => L("0% is a rollback. Retries always go to the old release.", "0% 就是回滚。重试总是走旧版。") },
    { id: "newWait", type: "range", label: L("Queue wait on the new release", "新版的排队时间"), short: L("the new release's queue", "新版排队"), value: 80, steps: [20, 50, 80, 120], fmt: v => v + " ms",
      hint: () => L("The old release queues for 20 ms. Compute takes about 50 ms on both.", "旧版排队 20 ms。两个版本的计算都要 50 ms 左右。") },
    { id: "timeout", type: "range", label: L("Client timeout", "客户端超时"), short: L("the timeout", "超时"), value: 100, steps: [60, 80, 100, 150, 200, 300], fmt: v => v + " ms",
      hint: () => L(`How long the client waits for each attempt. A reply counts as on time within ${DEAD * 1000} ms.`, `客户端每次尝试等多久。${DEAD * 1000} ms 内拿到回答才算按时。`) },
    { id: "retries", type: "range", label: L("Retries allowed", "最多重试几次"), short: L("the retries", "重试次数"), value: 1, steps: [0, 1, 2, 3], fmt: v => String(v),
      hint: p => p.retries ? L("A request fails once its last attempt times out.", "最后一次尝试也超时，请求就失败。") : L("A request fails once its only attempt times out.", "唯一的一次尝试超时，请求就失败。") },
    { id: "cancel", type: "seg", label: L("An attempt the client gave up on", "客户端放弃的尝试"), short: L("what happens to abandoned attempts", "被放弃的尝试"), value: "keep", options: [["keep", L("Keeps running", "继续跑")], ["cancel", L("Is cancelled", "被取消")]],
      hint: p => p.cancel === "keep" ? L("It holds its slot to the end, and its reply is thrown away.", "它一直占着槽位跑完，结果被丢掉。") : L("It leaves the queue or frees its slot at once. It's still billed.", "它马上离开队列或者让出槽位。费用照收。") }],
  questions: [
    { k: L("PAID TWICE", "付了两次钱"), q: L("Why does each reply cost more when every request succeeds?", "每条请求都成功了，为什么每条回答更贵了？"),
      set: { rate: 150, share: 50, newWait: 80, timeout: 100, retries: 1, cancel: "keep" }, speed: 1,
      try: L("Half the first attempts go to the new release, which queues for 80 ms. Watch the credits per reply and the traces in the close-up. Then lower the new release's queue wait to 20 ms and change nothing else.",
        "一半的第一次尝试走新版，新版要排队 80 ms。看每条回答花了多少个单位，再看放大图里的调用追踪。然后只把新版的排队时间降到 20 ms，别的都不动。"),
      ans: p => { const a = predict({ share: 50, newWait: 80, timeout: 100, retries: 1 }), b = predict({ share: 50, newWait: 20, timeout: 100, retries: 1 });
        return L(`On the new release a first attempt queues 80 ms and computes about 50, so it would finish at 130, but the client stops waiting at 100 and retries on the old release, which answers about 70 ms later. Nothing cancels the first attempt, so both are billed. That's why about half the requests cost 2 credits, about ${a.cpr.toFixed(2)} a reply, even though nearly all of them get one. And those replies arrive near 170 ms, so only about ${pc(a.onTime)} are on time. With the queue at 20 ms the first attempt finishes near 70, no retry fires, and the bill drops to about ${b.cpr.toFixed(2)} a reply. Charge each billed attempt to its request, since a successful reply may have been paid for twice.`,
          `在新版上，第一次尝试排队 80 ms、计算约 50 ms，本该在 130 ms 结束，可客户端到 100 ms 就不等了，改向旧版重试，旧版大约 70 ms 后回答。没有谁取消第一次尝试，所以两次都收费。所以大约一半请求花了 2 个单位，平均每条回答约 ${a.cpr.toFixed(2)} 个，尽管几乎每条都拿到了回答。这些回答在 170 ms 左右才到，所以只有约 ${pc(a.onTime)} 按时。把排队降到 20 ms，第一次尝试在 70 ms 左右就结束，不会触发重试，账单回到每条约 ${b.cpr.toFixed(2)} 个单位。每次收费的尝试都要记到它所属的请求上，因为一条成功的回答可能付了两次钱。`); },
      checks: [{ run: 20, expect: v => v.cpr > 1.4 && v.cpr < 1.6 && v.failed < 0.02 && v.onTime > 0.4 && v.onTime < 0.6, says: "half the requests are retried, each reply costs about 1.5 credits and only about half are on time",
        then: { set: { newWait: 20 }, run: 20, expect: v => v.cpr < 1.05 && v.onTime > 0.97, says: "with a 20 ms queue no retry fires and each reply costs about 1 credit" } }] },
    { k: L("A TIGHT TIMEOUT", "超时卡得太紧"), q: L("Does a short timeout make slow replies faster?", "超时设短一点，慢的回答会变快吗？"),
      set: { rate: 150, share: 0, newWait: 80, timeout: 80, retries: 1, cancel: "keep" }, speed: 1,
      try: L("Everything runs on the old release, which answers in about 70 ms, give or take. The client waits only 80. Watch how many requests are retried and how many replies are on time. Then raise the timeout to 150 ms.",
        "所有请求都走旧版，旧版大约 70 ms 回答，有快有慢。客户端只等 80 ms。看有多少请求被重试、多少回答按时。然后把超时调到 150 ms。"),
      ans: p => { const a = predict({ share: 0, newWait: 80, timeout: 80, retries: 1 }), b = predict({ share: 0, newWait: 80, timeout: 150, retries: 1 });
        return L(`Compute takes about 50 ms but varies, so roughly 1 attempt in 5 runs past 80 ms. The client gives up on it just before it would have finished and starts over, and the retry needs another 70 ms or so, which lands most of those replies past 150. So the short timeout costs about ${a.cpr.toFixed(2)} credits a reply, gets only ${pc(a.onTime)} on time, and some requests fail when the retry is slow too. At 150 ms almost no attempt times out, each reply costs ${b.cpr.toFixed(2)}, and ${pc(b.onTime)} are on time. Set the timeout above the slow end of normal replies, or a retry pays twice for a reply that was almost there.`,
          `计算大约 50 ms，但有快有慢，大约每 5 次尝试就有 1 次超过 80 ms。客户端在它快做完时放弃，从头再来，重试又要 70 ms 左右，这些回答大多落到 150 ms 之后。所以超时卡得太紧，每条回答约 ${a.cpr.toFixed(2)} 个单位，按时的只有 ${pc(a.onTime)}，重试也慢的请求还会失败。超时设成 150 ms，几乎没有尝试超时，每条回答 ${b.cpr.toFixed(2)} 个单位，${pc(b.onTime)} 按时。超时要设在正常回答的慢端之上，否则重试会为一条快做完的回答再付一次钱。`); },
      checks: [{ run: 20, expect: v => v.cpr > 1.1 && v.cpr < 1.4 && v.onTime < 0.95 && v.failed > 0.005, says: "an 80 ms timeout retries about 1 request in 5, and fewer replies are on time",
        then: { set: { timeout: 150 }, run: 20, expect: v => v.cpr < 1.02 && v.onTime > 0.98, says: "at 150 ms almost nothing is retried and nearly every reply is on time" } }] },
    { k: L("A RETRY STORM", "重试风暴"), q: L("Why does a short burst of traffic leave the service stuck?", "流量只冲高了一阵，服务为什么就卡住了？"),
      set: { rate: 200, share: 0, newWait: 80, timeout: 100, retries: 2, cancel: "keep" }, speed: 1,
      try: L("The old release handles 200 requests a second with room to spare. Raise the traffic to 350 for about 15 seconds, then put it back to 200 and wait. Then switch abandoned attempts to be cancelled, and then allow only 1 retry.",
        "旧版每秒处理 200 条请求还有富余。把流量调到 350，持续 15 秒左右，再调回 200，等一会儿。然后改成取消被放弃的尝试，再把重试降到 1 次。"),
      ans: p => L(`At 350 a second the first attempts alone need 17.5 slots, more than the 16 there are, so a queue builds. Soon every attempt waits past the 100 ms timeout, the client retries twice, and since nothing cancels the abandoned attempts, each request puts 3 attempts' work on the slots. Back at 200 a second that's still about 600 attempts a second, ${r1(600 * COMP)} slots' worth of work for 16 slots, so the overload keeps itself going, and nearly every request fails while you pay 3 credits for it. Cancelling the attempts the client gave up on empties that queue at once. But with 2 retries the slots can stay full of attempts that each run out of time just before they finish, and with 1 retry the service recovers. Retries cost capacity as well as credits, so cancel what nobody waits for and keep retries few.`,
        `每秒 350 条时，光是第一次尝试就要 17.5 个槽位，比 16 个多，于是排起队来。很快每次尝试都要等过 100 ms 的超时，客户端重试两次，被放弃的尝试又没人取消，每条请求就往槽位上压了 3 次尝试的活。调回每秒 200 条，也还有每秒约 600 次尝试，${r1(600 * COMP)} 个槽位的工作量对 16 个槽位，过载自己维持下去，几乎每条请求都失败，每条还要付 3 个单位。把客户端放弃的尝试取消掉，那条队列马上清空。可重试 2 次时，槽位还可能一直被那些快做完就超时的尝试占满；改成只重试 1 次，服务就恢复了。重试花的不只是钱，还有处理能力，所以没人等的尝试要取消，重试次数要少。`),
      checks: [{ run: 15, expect: v => v.failed < 0.02 && v.cpr < 1.1 && v.busyOld < 0.95, says: "at 200 a second the old release keeps up and almost nothing is retried",
        then: { set: { rate: 350 }, run: 15, expect: v => v.busyOld > 0.97 && v.failed > 0.3, says: "at 350 a second the queue builds and requests start to fail",
          then: { set: { rate: 200 }, run: 30, expect: v => v.busyOld > 0.97 && v.failed > 0.8 && v.cpr > 5, says: "back at 200 the retries keep the overload going",
            then: { set: { cancel: "cancel" }, run: 15, expect: v => v.orphans === 0 && v.qOld < 100, says: "cancelling drops the abandoned attempts and the queue empties",
              then: { set: { retries: 1 }, run: 20, expect: v => v.failed < 0.02 && v.cpr < 1.15 && v.busyOld < 0.95, says: "with 1 retry the service recovers" } } } } }] }],

  probe: (v, p) => ({ cpr: isFinite(v.cpr) ? +v.cpr.toFixed(2) : "inf", onTime: +v.onTime.toFixed(2), retried: +v.retried.toFixed(2), failed: +v.failed.toFixed(2), busyOld: +v.busyOld.toFixed(2), busyNew: +v.busyNew.toFixed(2), qOld: v.qOld, orphans: v.orphans, firstNew: Math.round(v.firstNew) || 0, firstOld: Math.round(v.firstOld) || 0 }),
  flow(v, p) {
    const S = v.S, dots = [];
    for (const r of S.live) { for (const a of r.att) if (isNaN(a.end) && !a.cancelled) dots.push([a.r.id + "." + a.k, isNaN(a.gaveUp) ? (a.k ? 1 : 0) : 3]); if (dots.length >= 40) break; }
    const cpr = isFinite(v.cpr) ? v.cpr.toFixed(2) : "—";
    return {
      live: { text: L(`${p.rate} a second\n${p.share}% to new`, `每秒 ${p.rate} 条\n${p.share}% 走新版`) },
      totals: { text: L(`${cpr} credits\na reply`, `每条回答\n${cpr} 个单位`) },
      traces: { dots, count: S.live.size },
      align: { text: L(`${pc(v.retried)} tried\nmore than once`, `${pc(v.retried)} 的请求\n试了不止一次`) },
      cause: { text: L(`first tries\nnew ${isFinite(v.firstNew) ? Math.round(v.firstNew) + " ms" : "—"}\nold ${isFinite(v.firstOld) ? Math.round(v.firstOld) + " ms" : "—"}`, `第一次尝试\n新版 ${isFinite(v.firstNew) ? Math.round(v.firstNew) + " ms" : "—"}\n旧版 ${isFinite(v.firstOld) ? Math.round(v.firstOld) + " ms" : "—"}`) },
      test: { text: L(`on time\n${pc(v.onTime)}`, `按时\n${pc(v.onTime)}`) }
    };
  },
  verdict(v, p) {
    const cpr = isFinite(v.cpr) ? v.cpr.toFixed(2) : "—";
    if (v.busyOld > 0.97 && v.retried > 0.5) return { head: L("Retries feed an overload", "重试在喂养过载"), cls: "bad", hot: "live",
      text: v.orphans ? L(`Every slot on the old release is busy and ${pc(v.retried)} of requests are retried, while ${v.orphans} abandoned attempts still hold slots or queue.`, `旧版的槽位全忙，${pc(v.retried)} 的请求在重试，还有 ${v.orphans} 次被放弃的尝试占着槽位或在排队。`)
        : L(`Every slot on the old release is busy and ${pc(v.retried)} of requests are retried, because most attempts run out of time before they finish.`, `旧版的槽位全忙，${pc(v.retried)} 的请求在重试，因为大多数尝试没做完就超时了。`) };
    if (v.failed > 0.05) return { head: L("Requests are failing", "请求在失败"), cls: "bad", hot: "live",
      text: L(`${pc(v.failed)} of requests time out on every attempt and get no reply, though each attempt was billed.`, `${pc(v.failed)} 的请求每次尝试都超时，拿不到回答，可每次尝试都收了费。`) };
    if (v.cpr >= 1.1) return { head: L("Paying twice for slow replies", "慢回答付了两次钱"), cls: v.cpr >= 1.3 ? "bad" : "warn", hot: "traces",
      text: L(`${pc(v.retried)} of requests ran past the ${p.timeout} ms timeout and were tried again while the first attempt kept running, so each reply costs ${cpr} credits.`, `${pc(v.retried)} 的请求超过了 ${p.timeout} ms 的超时，第一次尝试还在跑就又试了一次，所以每条回答花了 ${cpr} 个单位。`) };
    if (v.onTime < 0.95) return { head: L("Replies arrive late", "回答来得晚"), cls: "warn", hot: "totals",
      text: L(`Only ${pc(v.onTime)} of replies arrive within ${DEAD * 1000} ms, though few requests are retried.`, `只有 ${pc(v.onTime)} 的回答在 ${DEAD * 1000} ms 内到达，虽然重试的不多。`) };
    return { head: L("Each reply paid for once", "每条回答只付一次钱"), cls: "good", text: L(`Each reply costs ${cpr} credits and ${pc(v.onTime)} arrive on time.`, `每条回答 ${cpr} 个单位，${pc(v.onTime)} 按时到达。`) };
  },
  metrics(v, p) {
    const cpr = isFinite(v.cpr) ? v.cpr.toFixed(2) : "—";
    return [
      [L("Credits per reply", "每条回答的费用"), cpr, L(`${v.att} credits, ${v.rep} replies in ${WIN} s`, `${WIN} 秒内 ${v.att} 个单位、${v.rep} 条回答`)],
      [L("Replies on time", "按时的回答"), pc(v.onTime), L(`within ${DEAD * 1000} ms · ${pc(v.failed)} failed`, `${DEAD * 1000} ms 内 · ${pc(v.failed)} 失败`)],
      [L("Requests retried", "重试过的请求"), pc(v.retried), L(`${v.orphans} abandoned attempts still running`, `${v.orphans} 次被放弃的尝试还在跑`)],
      [L("Old release busy", "旧版的槽位占用"), pc(v.busyOld), L(`new release ${pc(v.busyNew)} · ${v.qOld} queued on old`, `新版 ${pc(v.busyNew)} · 旧版排队 ${v.qOld}`)]];
  },
  formula(p, v) {
    const e = predict(p), fNew = (p.newWait / 1000 + COMP) * 1000, fOld = (OLDWAIT + COMP) * 1000;
    return L(`a first attempt takes about ${fNew} ms on the new release, ${fOld} on the old, against a ${p.timeout} ms timeout
credits per reply = attempts ÷ replies, about ${e.per.toFixed(2)} ÷ ${(1 - e.fail).toFixed(2)} = ${e.cpr.toFixed(2)} with free slots
on time within ${DEAD * 1000} ms: about ${pc(e.onTime)} · failed ${pc(e.fail)}
work on the old release ≈ ${p.rate} × (${((1 - p.share / 100)).toFixed(2)} + retries) × 50 ms, of ${SLOTS} slots`,
      `第一次尝试：新版约 ${fNew} ms，旧版约 ${fOld} ms，超时 ${p.timeout} ms
每条回答的费用 = 尝试数 ÷ 回答数，槽位充足时约 ${e.per.toFixed(2)} ÷ ${(1 - e.fail).toFixed(2)} = ${e.cpr.toFixed(2)}
${DEAD * 1000} ms 内按时：约 ${pc(e.onTime)} · 失败 ${pc(e.fail)}
旧版的工作量 ≈ ${p.rate} × (${((1 - p.share / 100)).toFixed(2)} + 重试) × 50 ms，共 ${SLOTS} 个槽位`);
  },
  chart: {
    title: L("CREDITS PER REPLY, AND REPLIES ON TIME", "每条回答的费用，以及按时的回答"), every: 0.25, span: 60, min: 2,
    series: [
      { key: "cpr", label: L("credits per reply", "每条回答的费用"), color: "blue" },
      { key: "one", label: L("1 credit a reply", "每条 1 个单位"), color: "ink-3", dash: true },
      { key: "on", label: L("replies on time, %", "按时的回答，%"), color: "green", axis: "right" },
      { key: "busy", label: L("old release busy, %", "旧版占用，%"), color: "orange", axis: "right" }],
    rightMax: 100,
    sample: (v, p) => ({ cpr: isFinite(v.cpr) ? Math.min(v.cpr, 6) : 6, one: 1, on: v.onTime * 100, busy: v.busyOld * 100 })
  },
  zoom: {
    height: 230,
    caption: () => L("ZOOM INTO THE TRACES · THE LAST FEW REQUESTS, EVERY ATTEMPT", "放大调用追踪 · 最近几条请求的每一次尝试"),
    note: (p, v) => L(`timeout ${p.timeout} ms · on time by ${DEAD * 1000} ms`, `超时 ${p.timeout} ms · ${DEAD * 1000} ms 内算按时`),
    legend: [["orange", L("queued", "排队")], ["blue", L("computing, reply used", "计算，回答被采用")], ["ink-3", L("computing, reply thrown away", "计算，回答被丢掉")], ["red", L("cancelled", "被取消")], ["green", L("on-time line", "按时线"), "line"]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 11, lw = small ? 54 : 74, top = 18, rows = S.recent.slice(-8);
      const span = clamp(Math.max(0.2, p.timeout / 1000 * Math.min(p.retries + 1, 3) + 0.08), 0.2, 0.6), X = t => lw + (w - lw - 8) * Math.min(t, span) / span;
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`; g.fillStyle = C.ink3; g.textAlign = "center";
      for (let k = 0; k <= 4; k++) { const t = span * k / 4; g.fillText(Math.round(t * 1000) + (k === 4 ? " ms" : ""), clamp(X(t), lw + 12, w - 22), h - 2); }
      g.strokeStyle = C.green; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(DEAD), top - 6); g.lineTo(X(DEAD), h - 14); g.stroke(); g.setLineDash([]);
      if (!rows.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(L("waiting for the first replies", "在等第一批回答"), w / 2, h / 2); return; }
      const rh = (h - top - 16) / 8;
      rows.forEach((r, i) => {
        const y = top + i * rh, n = r.att.length, bh = Math.max(2, (rh - 4) / n);
        g.fillStyle = r.ok ? C.ink2 : C.red; g.textAlign = "left"; g.font = `600 ${fs}px ui-monospace,Menlo,monospace`;
        g.fillText(K.clip(g, `#${r.id % 1000}` + (n > 1 ? ` ×${n}` : ""), lw - 4), 2, y + rh / 2 + 3);
        r.att.forEach((a, k) => {
          const yy = y + k * bh, s0 = a.sent - r.t0, st = isNaN(a.start) ? NaN : a.start - r.t0, en = isNaN(a.end) ? S.t - r.t0 : a.end - r.t0;
          const q1 = isNaN(st) ? en : st;
          g.fillStyle = C.orange; g.fillRect(X(s0), yy, Math.max(1, X(q1) - X(s0)), bh - 1);
          if (!isNaN(st)) { g.fillStyle = a.cancelled ? C.red : isNaN(a.gaveUp) && r.ok ? C.blue : C.ink3; g.fillRect(X(st), yy, Math.max(1, X(en) - X(st)), bh - 1); }
          if (!isNaN(a.gaveUp)) { g.fillStyle = C.ink; g.fillRect(X(a.gaveUp - r.t0) - 1, yy - 1, 2, bh + 1); }
        });
      });
    }
  },
  how: [
    [L("Requests arrive", "请求到达"), L("Requests arrive at random, as many a second as you set. Each one's first attempt goes to the new release with the share you set, and to the old one otherwise.", "请求随机到达，每秒的数量由你设定。第一次尝试按你设的比例走新版，其余走旧版。")],
    [L("Every attempt is billed", "每次尝试都收费"), L("Each attempt costs 1 credit the moment it's sent, whether or not its reply is used. Every request keeps its ID on retries, so the bill can be grouped by request.", "每次尝试一发出就收 1 个单位，不管它的回答用没用上。每条请求重试时编号不变，所以账单能按请求归类。")],
    [L("A queue, then a slot", "先排队，再占槽位"), L("An attempt first waits in its release's queue, 20 ms on the old release and as long as you set on the new one. Then it needs one of 16 slots and computes for about 50 ms, give or take. If all slots are busy, it waits for one.", "一次尝试先在所在版本的队列里等，旧版 20 ms，新版等多久由你设。然后它要占一个槽位，计算大约 50 ms，有快有慢。16 个槽位都忙时，它就要等。")],
    [L("The client retries on a timeout", "客户端超时就重试"), L("The client waits for each attempt as long as the timeout, then sends the next one to the old release, up to the retries you allow. An abandoned attempt keeps running and its reply is thrown away, unless you cancel it.", "客户端每次尝试最多等一个超时，然后向旧版发下一次，最多重试你允许的次数。被放弃的尝试会继续跑，回答被丢掉，除非你选择取消它。")],
    [L("Reading the curve", "怎么读曲线"), L("The blue line is the credits paid per reply over the last 10 seconds, and the dashed line is 1, one attempt per reply. On the right axis, green is the share of replies within 150 ms and orange is how busy the old release's slots are. When orange sits at the top while blue climbs, retries are using up the capacity. Each change you make is marked with a solid line, and the moments the system changes state with dashed ones.",
      "蓝线是最近 10 秒里每条回答付的费用，虚线是 1，也就是每条回答一次尝试。右轴上，绿线是 150 ms 内到达的回答比例，橙线是旧版槽位的占用。橙线顶到头、蓝线又往上爬时，处理能力正被重试吃掉。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出。")]],
  fine: L("This is an approximate model that runs live in your browser, in real milliseconds at 1×. The timings are the episode's: compute about 50 ms on either release, give or take 20%, a 20 ms queue on the old release and 80 on the new, a 100 ms timeout and a 150 ms target, and 1 credit for every attempt sent. Each release has 16 slots, which is this example's choice. The queue waits stand for something like a batching window, a fixed wait before a slot, and if every slot is busy an attempt waits for one too. Retries go to the old release at once, with no backoff and no jitter. Real clients usually back off between retries and cap them with a retry budget, as gRPC and the AWS SDKs do, and real servers often drop work whose client has gone, which is what cancelling stands for here.",
    "这是一个近似模型，在浏览器里实时运行，1× 时就是真实的毫秒。耗时沿用讲解里的：两个版本的计算都约 50 ms，上下浮动 20%，旧版排队 20 ms、新版 80 ms，超时 100 ms，按时线 150 ms，每发出一次尝试收 1 个单位。每个版本 16 个槽位，是这个例子的选择。排队时间代表批处理窗口这类占槽位之前的固定等待，槽位全忙时还要再等。重试立刻发往旧版，没有退避，也没有随机抖动。真实的客户端通常在重试之间退避，并用重试预算限制次数，gRPC 和 AWS SDK 都是这样；真实的服务端也常会丢掉客户端已经走掉的工作，这里的取消就代表这一点。")
};

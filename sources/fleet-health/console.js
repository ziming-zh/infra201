/* Fleet health. Replay the incident records in story.js, with one request per
   rank per step. No random arrivals or timing noise, even on restart. */
const PEERS = [100, 98, 102], BAD = [148, 150, 152], GOOD = [102, 104, 103];
const COUNTER = [10, 12, 13, 16], DELTA = BAD.map((_, i) => COUNTER[i + 1] - COUNTER[i]);
const MED = pct(PEERS, .5), HIGH = MED * 120 / 100, LOW = MED * 110 / 100;
const N = BAD.length, KEEP = 2, GPU = 8, OUT = 45 * 60, SPAN = 90, ALPHA = .5;
const RANKS = "ABCD", LONG = 1.4, SLOW = 1.5, REPLAYS = 4;
const retestStart = event => OUT - N * (event ? 2 : 1);
const cleanRun = (time, limit, delta) => time <= limit && !delta;
const ms = v => L(`${v} ms`, `${v} ms`);
const list = a => a.join(L(", ", "、"));
const hours = seconds => +(seconds * GPU / 3600).toFixed(3);
const MINUTES = OUT / 60;
function replay(swap) {
  const a = Math.round(PEERS[0] * (swap ? LONG : 1));
  const d = Math.round(PEERS[0] * (swap ? 1 : LONG) * SLOW);
  return { a, d, wait: d - a };
}
const FIRST = replay(false), SWAP = replay(true);
const names = {
  original: L("Original batches", "原分配"), swap: L("Swapped batches", "交换 batch"),
  ref: L("Matched test", "同批对照"), retest: L("After repair", "维修后复测")
};
const rule = {
  id: "slow", name: L("SlowReference", "SlowReference"),
  expr: L(`D reference > ${ms(HIGH)} · keep_firing_for ${KEEP}s`, `D 参考耗时 > ${ms(HIGH)} · keep_firing_for ${KEEP}s`),
  for: N, keep: KEEP, test: w => w.probe && w.d > w.high,
  value: w => w.probe ? ms(w.d) : L("no probe", "无样本")
};

function makeSim(p) {
  // Each recording starts at its own point in the case file. Changing the
  // recording selects a clip, never adds the maintenance gap to the panel clock.
  let t = 0, i = 0, clip = "", run = 0, closed = false, clean = 0, elapsed = 0;
  let counter, prior, changed = false, smooth = [], sample = 0, admitted = false;
  let readings = [], events = [], swapped = false, original = false, age = 0;
  function startClip() {
    clip = p.clip;
    closed = clip === "retest";
    // Open the maintenance ledger with enough time for the selected test
    // and, in the event case, one fresh test. Later action costs extra time.
    elapsed = closed ? retestStart(p.event) : 0;
    counter = closed ? COUNTER[N] : COUNTER[0];
    age = clean = run = 0; readings = []; events = []; admitted = false;
  }
  return {
    get t() { return t; },
    advance(dt) { t += dt; },
    set(next, id) {
      p = next; changed = true;
      if (id === "event" && clip === "retest" && closed) {
        run = clean = 0; readings = []; events = [];
      }
    },
    scrape() {
      if (clip !== p.clip) startClip();
      const repair = clip === "retest", live = repair && admitted;
      const train = live || clip === "original" || clip === "swap";
      const pair = clip === "swap" ? SWAP : FIRST;
      // A policy change at the firing pause can use the evidence already collected.
      if (clip === "ref" && p.cordon && prior && prior.n >= N) closed = true;
      const blocked = closed, probe = !train && (repair || !blocked);
      const k = run % N, before = counter;
      const times = PEERS.slice();
      if (train) {
        times[0] = live ? MED : pair.a;
        times.push(live ? GOOD[N - 1] : pair.d);
        original = original || clip === "original";
        swapped = swapped || clip === "swap";
      } else if (probe) {
        times.push(repair ? GOOD[k] : BAD[k]);
        counter += repair ? +(p.event && k === 1) : DELTA[k];
        run++;
        readings = readings.concat(times[3]).slice(-N);
        events = events.concat(counter - before).slice(-N);
      }
      const median = pct(times.slice(0, 3), .5), high = median * HIGH / MED, low = median * LOW / MED;
      const delta = counter - before, d = times[3] || 0;
      const barrier = train ? Math.max(...times) : 0;
      const waits = times.map(v => train ? barrier - v : 0);
      const rate = train ? REPLAYS : 1;
      // Mirror the kit's rule for the scheduler. A held alert with zero
      // current violations must never count as evidence for a new cordon.
      const w = { i: i++, age: ++age, clip, train, live, probe, repair, blocked, times, waits, barrier, rate,
        d, median, high, low, before, counter, delta, readings, events, changed,
        both: original && swapped, first: sample + 1, n: times.length * rate };
      sample += w.n;
      const [state, transition] = alertStep(prior, rule.test(w), rule);
      prior = state;
      if (state.n >= N && p.cordon) closed = true;
      if (repair && blocked) {
        elapsed++;
        clean = cleanRun(d, low, delta) ? clean + 1 : 0;
        if (clean >= N) { closed = false; admitted = true; }
      }
      smooth = times.map((v, j) => smooth[j] == null ? v : ALPHA * v + (1 - ALPHA) * smooth[j]);
      changed = false;
      return Object.assign(w, { smooth, transition, streak: state.n, hold: state.k, clean, closed, admitted,
        elapsed, cost: hours(elapsed), eligible: closed ? 0 : GPU });
    }
  };
}

// Each trace is one rank's request. Follow replays only the first, with
// the barrier wait on that same rank. Independent probes have no barrier.
function traces(w) {
  const ids = w.train ? [0, 3, 1] : w.d ? [3, 0, 1] : [0, 1, 2];
  return ids.map(j => {
    const at = RANKS[j], work = w.times[j], wait = w.waits[j], end = work + wait;
    const spans = [{ row: 0, at, kind: "run", t0: 0, t1: work, label: ms(work) }];
    const say = [{ t: 0, text: w.train
      ? L(`${at} starts its batch with the other ranks.`, `${at} 和其他 rank 一起开始算各自的 batch。`)
      : L(`${at} runs the short reference batch on an idle node.`, `${at} 在空闲时跑同一个短 batch。`) }];
    if (wait) {
      spans.push({ row: 0, at, kind: "queue", t0: work, t1: end, label: ms(wait) });
      say.push({ t: work, text: L(`${at} finished in ${ms(work)} and waits ${ms(wait)} for the last rank.`, `${at} 用了 ${ms(work)}，还要等最后一个 rank ${ms(wait)}。`) });
    }
    say.push({ t: end, text: w.train
      ? L(`The step ends at ${ms(end)}. A spent ${ms(w.waits[0])} waiting.`, `这一步在 ${ms(end)} 结束，A 等了 ${ms(w.waits[0])}。`)
      : L(`${at} took ${ms(work)} against a peer median of ${ms(w.median)}.`, `${at} 用了 ${ms(work)}，同类机器中位数为 ${ms(w.median)}。`) });
    return { rule: j === 3 ? L("Under review", "观察对象") : L("Peer", "对照"),
      id: w.first + j, end, rows: [{ label: L(`Rank ${at}`, `rank ${at}`), color: j === 3 ? "orange" : "blue" }], spans, say };
  });
}

function logs(w) {
  const rows = [];
  if (w.train) {
    rows.push({ lvl: "INFO", text: L(`A waited ${ms(w.waits[0])} at the barrier`, `A 在同步点等了 ${ms(w.waits[0])}`), n: w.rate });
    rows.push({ lvl: "INFO", text: L(`Step finished in ${ms(w.barrier)}`, `这一步用时 ${ms(w.barrier)}`), n: w.rate });
  } else {
    if (w.probe) rows.push({ lvl: w.d > w.high ? "WARN" : "INFO", text: L(`D ran the reference batch in ${ms(w.d)}`, `D 跑参考 batch 用了 ${ms(w.d)}`),
      note: L(`Throttle counter ${w.before} → ${w.counter}`, `降频计数 ${w.before} → ${w.counter}`), n: 1 });
    if (w.delta) rows.push({ lvl: "WARN", text: L("D clock throttled", "D 发生降频"), n: w.delta });
    rows.push({ lvl: "INFO", text: L("Peer completed reference batch", "同类机器跑完参考 batch"), n: PEERS.length });
    if (w.closed) rows.push({ lvl: "INFO", text: L("Scheduler excludes D from new placements", "调度器不给 D 派新作业"), n: 1 });
    if (w.admitted) rows.push({ lvl: "INFO", text: L("D passed retest, scheduling resumed", "D 通过复测，恢复派活"), n: 1 });
  }
  return rows;
}

function result(w) {
  if (w.train) return {
    head: w.live ? L("D is taking work again", "D 已经恢复接活") : L(`A waits ${ms(w.waits[0])} for D`, `A 等了 D ${ms(w.waits[0])}`),
    cls: w.live ? "good" : "warn",
    text: w.live ? L(`On the new job D takes ${ms(w.d)}. The step finishes in ${ms(w.barrier)} after ${w.cost} GPU-hours out of rotation.`,
      `新作业里 D 用了 ${ms(w.d)}，整步耗时 ${ms(w.barrier)}。此前停用的容量合计 ${w.cost} GPU 小时。`)
      : L(`A finishes in ${ms(w.times[0])} and D in ${ms(w.d)}. Their batches differ, so neither time counts toward a cordon.`,
        `A 用了 ${ms(w.times[0])}，D 用了 ${ms(w.d)}。两台机器分到的 batch 不同，这些耗时都不能作为停派依据。`)
  };
  if (w.repair) return {
    head: w.admitted ? L(`D can take work on all ${w.eligible} GPUs`, `D 的 ${w.eligible} 张 GPU 可以接活了`)
      : L(`D stays out · ${w.clean}/${N} clean runs`, `D 仍停派 · 连续通过 ${w.clean}/${N} 次`),
    cls: w.admitted ? "good" : "warn",
    text: L(`D took ${ms(w.d)} against a return limit of ${ms(w.low)}. The throttle counter went from ${w.before} to ${w.counter}, so ${w.delta ? "the count of clean runs starts over" : "this run counts"}.`,
      `D 用了 ${ms(w.d)}，恢复线为 ${ms(w.low)}。降频计数从 ${w.before} 到 ${w.counter}，${w.delta ? "连续通过次数清零" : "本次通过"}。`)
  };
  const record = L(`D took ${list(w.readings)} ms against a ${ms(w.high)} limit.`, `D 用时 ${list(w.readings)} ms，界限为 ${ms(w.high)}。`);
  if (w.closed) return { head: L("D is cordoned", "D 已停派"), cls: "warn", text: record + L(
    ` The scheduler keeps ${GPU} GPUs out of new jobs and lets running jobs finish. Only a clean retest can reopen D.`,
    ` 调度器不再把这 ${GPU} 张 GPU 分给新作业，已有作业可以收尾。D 通过复测后才能回来。`) };
  return { head: w.streak >= N ? L("The alert fired, but D can still take jobs", "告警已触发，D 仍能接活")
    : L(`D is over the limit · ${w.streak}/${N} runs`, `D 连续超线 ${w.streak}/${N} 次`), cls: "warn",
    text: record + L(` The peer median is ${ms(w.median)}. D recorded ${w.delta} new throttling event${w.delta === 1 ? "" : "s"} this run.`,
      ` 同类机器中位数为 ${ms(w.median)}。D 本轮新增 ${w.delta} 次降频。`) };
}

// Same window boundaries and left margin as the kit's panels. The final
// stripe describes admission during the window, including isolated retests.
function heatmap(el, { W, Ws, C, wi, P }) {
  if (!el.firstChild) {
    el.innerHTML = `<div class="cap">${L("WHEN DID EACH RANK FINISH?", "各个 rank 什么时候算完？")}</div>
      <canvas role="img"></canvas><div class="legend"></div><div class="hint"></div>
      <div class="comparison" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;font-size:13px"></div>`;
    el.querySelector(".legend").innerHTML = [
      ["blueSoft", L(`≤ ${ms(LOW)}`, `≤ ${ms(LOW)}`)],
      ["blue", L(`${LOW + 1}–${ms(HIGH)}`, `${LOW + 1}–${ms(HIGH)}`)],
      ["orange", L(`> ${ms(HIGH)}`, `> ${ms(HIGH)}`)],
      ["fill", L("no sample", "无样本")], ["greenSoft", L("D open", "D 接活")], ["amber", L("D cordoned", "D 停派")]
    ].map(([c, s]) => `<span><i style="background:var(--${c.replace("Soft", "-soft")})"></i>${s}</span>`).join("");
  }
  // The kit starts paused for reduced motion. Give the default view a
  // completed still without moving its clock or preempting a prediction.
  const still = !W && P.clip === "ref" && P.cordon && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) {
    const sim = makeSim(P);
    Ws = Array.from({ length: N + KEEP + 1 }, () => { sim.advance(1); return sim.scrape(); });
    wi = Ws.length; W = Ws[wi - 1];
  }
  const cv = el.querySelector("canvas"), w = cv.getBoundingClientRect().width, h = 146;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + "px";
  }
  const g = cv.getContext("2d"), left = w < 560 ? 38 : 48;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const lo = Math.max(0, wi - SPAN), hi = Math.max(30, wi);
  const x = i => left + (w - left - 8) * (i - lo) / (hi - lo);
  g.font = "600 11px ui-monospace,Menlo,monospace"; g.textAlign = "right";
  for (let j = 0; j < 5; j++) {
    g.fillStyle = C.ink2;
    g.fillText(j < 4 ? RANKS[j] : L("Gate", "派活"), left - 7, 18 + 24 * j);
    g.fillStyle = C.panel; g.fillRect(left, 4 + 24 * j, w - left - 8, 20);
  }
  for (const s of Ws) {
    const a = x(s.i), b = x(s.i + 1), width = b - a;
    for (let j = 0; j < 5; j++) {
      const v = s.times[j], y = 4 + 24 * j;
      g.fillStyle = j === 4 ? (s.blocked ? C.amber : C.greenSoft)
        : !v ? C.fill : v > s.high ? C.orange : v > s.low ? C.blue : C.blueSoft;
      g.fillRect(a, y, width - (width > 6 ? 1 : 0), 20);
      if (j === 4 && s.blocked) {
        g.fillStyle = C.ink2; g.fillRect(a, y + 8, width, 3);
      }
      if (j < 4 && width > 25) {
        g.textAlign = "center"; g.fillStyle = v > s.low ? C.paper : C.ink;
        g.fillText(v || "–", (a + b) / 2, y + 14);
      }
    }
  }
  for (const s of Ws) {
    for (const change of [true, false]) {
      if (change ? !s.changed : !s.transition) continue;
      const pos = x(s.i + (change ? 0 : 1));
      g.strokeStyle = change ? C.ink : s.transition === "fire" ? C.red : C.green;
      g.setLineDash(change ? [] : [3, 3]); g.beginPath(); g.moveTo(pos, 2); g.lineTo(pos, 122); g.stroke();
    }
  }
  g.setLineDash([]); g.fillStyle = C.ink3; g.textAlign = "center";
  for (const i of [lo, (lo + hi) / 2, hi]) g.fillText(fmtClock(i), clamp(x(i), left + 17, w - 26), 139);
  let note = L("Each column shows one second. The stripe below D marks when the scheduler blocked new jobs.",
    "每列是一秒。D 下方的色带标出调度器暂停派活的时段。");
  if (W) {
    const last = W.times.map((t, j) => RANKS[j] + " " + t).join(" · ") + " ms";
    note = L(`Latest sample · ${last}. `, `最近一次采样 · ${last}。`);
    if (W.repair) note += L(`Since drain ended, D spent ${fmtClock(W.elapsed)} out of rotation, or ${W.cost} GPU-hours.`,
      `从排空算起，D 共停用 ${fmtClock(W.elapsed)}，合计 ${W.cost} GPU 小时。`);
    else if (W.train) note += L(`A waited ${ms(W.waits[0])} for the step to finish.`, `A 等了 ${ms(W.waits[0])} 才能进入下一步。`);
    else note += L(`D can take new work on ${W.eligible} of ${GPU} GPUs.`, `D 的 ${GPU} 张 GPU 中有 ${W.eligible} 张可以接新活。`);
  }
  if (still) note = L(`Completed example · D took ${list(W.readings)} ms, so the scheduler blocked new jobs on D. `,
    `完整示例 · D 用时 ${list(W.readings)} ms，调度器暂停给 D 派活。`) + note;
  cv.setAttribute("aria-label", note);
  const caption = el.querySelector(".hint");
  if (caption.textContent !== note) caption.textContent = note;
  // Compare only after the reader has seen the evidence for this decision.
  const compare = el.querySelector(".comparison");
  let pair = [];
  if (W && W.repair && W.readings.length === N) {
    pair = [true, false].map(event => {
      const count = W.readings.reduce((n, t, i) => cleanRun(t, W.low, event && i === 1) ? n + 1 : 0, 0);
      return [event ? L("Event on run 2", "第 2 次降频") : L("Flat counter", "计数不变"),
        L(`${count}/${N} clean in a row`, `连续通过 ${count}/${N} 次`)];
    });
  } else if (W && W.clip === "ref" && W.readings.length === N) {
    pair = [false, true].map(close => {
      const available = close && W.readings.every(t => t > W.high) ? 0 : GPU;
      return [close ? L("Cordon", "暂停派活") : L("Alert only", "只告警"),
        L(`${available} GPUs for new jobs`, `${available} 张卡可接新活`)];
    });
  } else if (W && W.both && W.train) {
    pair = [FIRST, SWAP].map((v, j) => [j ? names.swap : names.original,
      L(`A ${v.a} · D ${ms(v.d)}`, `A ${v.a} · D ${ms(v.d)}`)]);
  }
  const html = pair.map(([title, value]) => `<div style="background:var(--panel);padding:6px 10px;border-radius:8px"><b>${title}</b><br>${value}</div>`).join("");
  if (compare.innerHTML !== html) compare.innerHTML = html;
}

const CONSOLE = {
  window: 1, speeds: [1, 2], speed: 1, slow: 30, span: SPAN, recent: SPAN,
  makeSim, summary: ws => ({ ...ws[ws.length - 1] }), result, logs, traces, extra: heatmap,
  lede: L("Your training job keeps waiting for node D. Before you stop sending it work, you need to find out whether the delay follows D or its batch. Replay the incident, choose what the scheduler does when the alert fires, and test D again after repair.",
    "训练作业总在等 D。要不要暂停派活，得先弄清楚是 D 慢，还是它分到的 batch 耗时长。你可以回放现场，决定告警触发后调度器怎么做，再看维修后的 D 能不能恢复接活。"),
  start: L("<b>You’re watching the matched test.</b> Pick a question to make a prediction, or choose a recording to inspect another part of the incident.",
    "<b>当前回放同批对照测试。</b>选一道题先猜结果，或者切换记录，查看这次事件的其他阶段。"),
  mapTitle: L("RANKS · BATCH AND EWMA TIME · REQUESTS/S", "各 rank · BATCH 和 EWMA 耗时 · 每秒请求数"),
  panelTitle: L(`LAST ${SPAN} SECONDS`, `最近 ${SPAN} 秒`),
  controls: [
    { id: "clip", type: "select", label: L("Recording", "回放记录"), value: "ref", node: "job",
      options: Object.entries(names), annot: v => L(`Replay · ${names[v]}`, `回放 · ${names[v]}`),
      hint: p => p.clip === "retest"
        ? L("This clip opens with D cordoned. Only probes can run there until the retest passes.", "这段记录从 D 停派期间开始。复测通过前，D 只接测试。")
        : p.clip === "ref" ? L("Each idle node runs the same short batch. The alert uses the raw time on D.", "每台空闲机器跑同一个短 batch。告警看 D 的单次耗时。")
        : L("Only the batch assignments on A and D change. The program and settings stay the same.", "只交换 A 和 D 的 batch，程序和配置保持不变。") },
    { id: "cordon", type: "seg", label: L("When the alert fires", "触发告警后"), value: true, node: "D",
      options: [ [false, L("Alert only", "只告警")], [true, L("Cordon", "暂停派活")] ],
      annot: v => v ? L("Cordon on confirmed slowdown", "确认持续变慢后停派") : L("Alert only", "只告警"),
      hint: () => L(`The rule needs ${N} runs in a row above ${ms(HIGH)}. A cordon blocks new jobs and lets current jobs finish.`,
        `连续 ${N} 次超过 ${ms(HIGH)} 才触发。停派后不接新作业，已有作业可以跑完。`) },
    { id: "event", type: "seg", label: L("Throttle counter after repair", "维修后的降频计数"), value: false, node: "D",
      options: [ [true, L("+1 on run 2", "第 2 次加 1")], [false, L("Flat", "不变")] ],
      annot: v => v ? L("Retest with a throttle event", "复测时发生一次降频") : L("Retest with a flat counter", "复测时计数不变"),
      hint: () => L(`This applies to After repair. Changing it during a retest starts a fresh set of runs. Each must take at most ${ms(LOW)} with no new events.`,
        `仅用于「维修后复测」。复测中改这里会重新测一组。每次耗时都不能超过 ${ms(LOW)}，也不能新增降频事件。`) }
  ],
  map: {
    nodes: [{ id: "job", label: L("Driver", "调度端"), x: .5, y: .5 },
      ...Array.from(RANKS, (id, j) => ({ id, label: L(`Node ${id}`, `机器 ${id}`),
        x: j % 2 ? .88 : .12, y: j < 2 ? .24 : .76, color: j === 3 ? "orange" : "blue" }))],
    edges: Array.from(RANKS, id => ({ id: "to" + id, from: "job", to: id }))
  },
  mapText(a, w) {
    const out = { job: w.train ? L(`step\n${ms(w.barrier)}`, `整步\n${ms(w.barrier)}`)
      : L(`median\n${ms(w.median)}`, `中位数\n${ms(w.median)}`) };
    Array.from(RANKS).forEach((id, j) => {
      const long = (w.clip === "original" && j === 3) || (w.clip === "swap" && j === 0);
      const batch = !w.train ? L("probe", "对照") : long ? L("long", "长") : L("short", "短");
      out[id] = w.times[j] ? batch + "\n" + ms(Math.round(w.smooth[j])) : L("blocked\n—", "停派\n—");
      out["to" + id] = L(`${w.times[j] ? w.rate : 0}/s`, `${w.times[j] ? w.rate : 0}/s`);
    });
    return out;
  },
  alerts: [rule],
  panels: [
    { id: "time", title: L("BATCH TIME (ms)", "BATCH 耗时（ms）"), max: 240,
      series: [
        { key: "a", label: L("A", "A"), color: "blue" },
        { key: "d", label: L("D", "D"), color: "orange" }
      ], lines: () => [{ v: HIGH, label: L(`test limit ${ms(HIGH)}`, `对照线 ${ms(HIGH)}`), color: "ink-3" }],
      head: w => L(`A ${w.times[0]} · D ${w.d || "—"}`, `A ${w.times[0]} · D ${w.d || "—"}`) },
    { id: "wait", title: L("TIME A WAITS (ms)", "A 等待时间（ms）"), max: 120,
      series: [{ key: "wait", label: L("Waiting at the barrier", "等待其他 rank"), color: "ink-3", stack: true }],
      head: w => w.train ? ms(w.waits[0]) : L("Independent probes", "各自独立测试") },
    { id: "events", title: L("NEW THROTTLE EVENTS ON D", "D 新增降频次数"), max: 4,
      series: [{ key: "delta", label: L("End reading minus start reading", "结束读数减去开始读数"), color: "amber", stack: true }],
      head: w => w.probe ? `${w.counter} − ${w.before} = ${w.delta}` : "—" }
  ],
  sample: w => ({ a: w.times[0], d: w.d || NaN, wait: w.train ? w.waits[0] : NaN, delta: w.probe ? w.delta : NaN }),
  // Keep the same time scale when D goes offline or comes back faster.
  traceLines: () => [{ t: FIRST.d, label: names.original, color: "ink-3" }],
  traceLegend: [
    ["blue", L("Peer", "同类机器")], ["orange", L("D", "D")],
    ["fill", L("Waiting for the last rank", "等待最慢的 rank"), "queue"],
    ["ink-3", L(`Original step · ${ms(FIRST.d)}`, `原来的一步 · ${ms(FIRST.d)}`), "hollow"]
  ],
  questions: [
    { k: L("BATCH SWAP", "交换 BATCH"), q: L("Which node finishes last after the swap?", "交换 batch 后，哪台机器最后算完？"),
      set: { clip: "original", cordon: true, event: false },
      predict: { ask: L("A gets the long batch that D had. D gets the short one. Who holds up the next step?",
        "把 D 的长 batch 交给 A，D 改跑短的。下一步还得等谁？"),
        options: [L("A", "A"), L("D", "D"), L("They tie", "同时算完")], answer: 1 },
      try: L("The first pause shows the original step. Because the batches differ, choose Swapped batches and continue. Then replay Matched test to decide whether to stop new work.",
        "第一次暂停时看原来的训练步。两台机器分到的活儿不同，选「交换 batch」再继续。然后回放「同批对照」，判断该不该停派。"),
      pauses: [
        { when: w => w.clip === "original" && w.age === 4,
          say: w => L(`A finishes in ${ms(w.times[0])}, but D takes ${ms(w.d)}, leaving A idle for ${ms(w.waits[0])}. To see how much the batch matters, choose Swapped batches and continue.`,
            `A 用了 ${ms(w.times[0])}，D 用了 ${ms(w.d)}，A 空等了 ${ms(w.waits[0])}。要看 batch 影响多大，选「交换 batch」再继续。`) },
        { when: w => w.clip === "swap" && w.both && w.age === 4,
          say: w => L(`A finishes the long batch in ${ms(w.times[0])}. D takes ${ms(w.d)} on the short one, ${ms(w.d - FIRST.a)} longer than A took. One swap could be noise, so choose Matched test and continue.`,
            `A 跑长 batch 用了 ${ms(w.times[0])}。D 跑短的用了 ${ms(w.d)}，比之前 A 跑同一批多花 ${ms(w.d - FIRST.a)}。只换一次可能有偶然性，选「同批对照」再继续。`) },
        { when: w => w.clip === "ref" && w.closed && w.streak === N,
          say: w => L(`D took ${list(w.readings)} ms on the same batch. All ${w.streak} runs exceeded ${ms(w.high)}, so the scheduler stops giving D new jobs.`,
            `D 跑同一个 batch 用了 ${list(w.readings)} ms，连续 ${w.streak} 次超过 ${ms(w.high)}，调度器暂停给 D 派新作业。`) }
      ],
      ans: () => L(`D still finishes last. A’s wait falls from ${ms(FIRST.wait)} to ${ms(SWAP.wait)} after the swap, but the short batch takes ${ms(SWAP.d)} on D and ${ms(FIRST.a)} on A. That points to D or its surroundings. The matched runs of ${list(BAD)} ms all exceed the preset ${ms(HIGH)} limit, which is enough to stop new work.`,
        `还是 D 最后算完。交换后 A 的等待从 ${ms(FIRST.wait)} 降到 ${ms(SWAP.wait)}，但同一个短 batch 在 D 上用 ${ms(SWAP.d)}，在 A 上只用 ${ms(FIRST.a)}。问题可能出在 D 或它的运行环境。对照测试的 ${list(BAD)} ms 都超过了事先定好的 ${ms(HIGH)}，这时才有依据停派。`),
      checks: [{ run: 4, expect: w => w.times[0] === 100 && w.d === 210 && w.waits[0] === 110 && w.barrier === 210 && !w.closed && w.alerts.slow === "inactive",
        says: L("A waits 110 ms from 100 to 210, no reference evidence", "A 从 100 等到 210，空等 110 ms，没有对照证据"),
        then: { set: { clip: "swap" }, run: 4, expect: w => w.both && w.times[0] === 140 && w.d === 150 && w.waits[0] === 10 && w.d - FIRST.a === 50 && w.smooth[3] === 153.75 && !w.closed && w.alerts.slow === "inactive",
          says: L("A takes 140 and D 150, the short batch costs 50 ms more on D", "A 用 140，D 用 150，短 batch 在 D 上多花 50 ms"),
          then: { set: { clip: "ref" }, run: N, expect: w => w.streak === 3 && w.readings.join() === "148,150,152" && w.median === 100 && w.high === 120 && w.alerts.slow === "firing" && w.closed && w.eligible === 0,
            says: L("Only three matched runs above 120 ms trigger the cordon", "连续三次同批对照超出 120 ms 才停派") } } }]
    },
    { k: L("ALERT AND CORDON", "告警与停派"), q: L("Does D get new work when the alert clears?", "告警恢复后，D 就能接新作业吗？"),
      set: { clip: "ref", cordon: false, event: false },
      predict: { ask: L("After you cordon D, routine probes stop. When the alert clears, how many of D’s GPUs can take new jobs?",
        "你把 D 停派后，例行探测也停了。告警恢复时，D 有几张 GPU 能接新活？"),
        options: [L(`All ${GPU}`, `全部 ${GPU} 张`), L(`Half (${GPU / 2})`, `一半（${GPU / 2} 张）`), L("None", "一张也没有")], answer: 2 },
      try: L("The scheduler starts on Alert only. Watch the counter beside the matched times. Once the alert fires, choose Cordon and continue through the hold period.",
        "调度器一开始设为「只告警」。对照耗时和降频计数一起看。等告警触发，再选「暂停派活」，继续观察告警保持多久。"),
      pauses: [
        { when: w => w.streak === 1 && w.alerts.slow === "pending",
          say: w => L(`The peer median is ${ms(w.median)}, so the limit is ${ms(w.high)}. D took ${ms(w.d)} and the counter rose by ${w.delta}. The alert is pending until ${N} runs in a row cross the limit.`,
            `同类机器中位数为 ${ms(w.median)}，界限为 ${ms(w.high)}。D 用了 ${ms(w.d)}，计数增加 ${w.delta}。告警还在待定，连续 ${N} 次超线才触发。`) },
        { when: w => !w.closed && w.streak === N && w.alerts.slow === "firing",
          say: w => L(`D took ${list(w.readings)} ms. New throttle events were ${list(w.events)}. The alert fired, but all ${w.eligible} GPUs can still take work. Choose Cordon and continue so existing jobs can finish safely.`,
            `D 用了 ${list(w.readings)} ms，分别新增 ${list(w.events)} 次降频。告警已触发，${w.eligible} 张 GPU 仍能接活。选「暂停派活」再继续，让现有作业安全收尾。`) },
        { when: w => w.blocked && w.hold === KEEP,
          say: w => L(`D has had no probe for ${w.hold} windows. The alert is still firing because keep_firing_for holds it for ${KEEP} seconds. Continue one more window.`,
            `已连续 ${w.hold} 个窗口没测 D。keep_firing_for 让告警多保持 ${KEEP} 秒，所以仍在触发。再走一个窗口。`) },
        { when: w => w.clip === "ref" && w.closed && w.transition === "resolve",
          say: w => L(`The alert cleared, but ${w.eligible} of ${GPU} GPUs can take work. There’s no fresh measurement of D. The next decision needs a retest.`,
            `告警恢复了，可 ${GPU} 张 GPU 中仍只有 ${w.eligible} 张能接活。D 没有新测量值，得靠复测决定能否恢复派活。`) }
      ],
      ans: () => L(`None. The alert fires after ${N} reference runs above ${ms(HIGH)}. The counter rises by ${list(DELTA)}, so check power, temperature and clock traces. A cordon lets current jobs finish and blocks new ones. With no more probes the alert holds for ${KEEP} seconds and clears, but all ${GPU} GPUs stay out until D passes a retest.`,
        `一张也没有。连续 ${N} 次对照耗时超过 ${ms(HIGH)}，告警才触发。降频计数分别增加 ${list(DELTA)}，还要查功率、温度和时钟记录。停派让已有作业收尾，同时挡住新作业。探测停止后告警再保持 ${KEEP} 秒就恢复，但 ${GPU} 张 GPU 都得等 D 通过复测才能回来。`),
      checks: [{ run: 1, expect: w => w.median === 100 && w.high === 120 && w.d === 148 && w.delta === 2 && w.streak === 1 && w.alerts.slow === "pending" && !w.closed,
        says: L("148 vs 120 ms and +2 events leave the rule pending", "148 超过 120 ms，新增 2 次，待定"),
        then: { run: 2, expect: w => w.readings.join() === "148,150,152" && w.events.join() === "2,1,3" && w.counter === 16 && w.streak === 3 && w.transition === "fire" && w.alerts.slow === "firing" && w.eligible === 8,
          says: L("Three slow runs fire the alert and leave 8 GPUs eligible", "三次慢触发告警，8 张卡仍可接活"),
          then: { set: { cordon: true }, run: 2, expect: w => w.hold === 2 && !w.probe && w.blocked && w.eligible === 0 && w.alerts.slow === "firing",
            says: L("Cordon blocks all new jobs, still firing after 2 missing probes", "停派后两个窗口无探测，告警仍在触发"),
            then: { run: 1, expect: w => w.transition === "resolve" && w.alerts.slow === "inactive" && w.closed && w.eligible === 0 && !w.d,
              says: L("Alert resolves on the third window, D stays out", "第三个窗口告警恢复，D 仍停派") } } } }]
    },
    { k: L("READMISSION", "恢复派活"), q: L("Can D come back if it’s fast but still throttles?", "D 跑得快了，但仍有降频，能回来吗？"),
      set: { clip: "retest", cordon: true, event: true },
      predict: { ask: L(`All ${N} runs finish within ${ms(LOW)}, but the counter ticks up on the second. How many consecutive clean runs will D have at the end?`,
        `${N} 次都没超过 ${ms(LOW)}，但第二次计数跳了一下。最后连续通过了几次？`),
        options: [L("One", "一次"), L("Two", "两次"), L("Three", "三次")], answer: 0 },
      try: L(`The recording starts ${fmtClock(retestStart(true))} after the drain. D has been repaired. After the full test, choose Flat to start a fresh test without throttling, then check D’s next job.`,
        `这段记录从排空后 ${fmtClock(retestStart(true))} 开始，维修已经结束。等整组测完，选「不变」重新跑一组没有降频的测试，再看 D 的下一份作业。`),
      pauses: [
        { when: w => w.repair && w.delta > 0,
          say: w => L(`D took only ${ms(w.d)}, but the counter rose from ${w.before} to ${w.counter}. That resets the clean count to ${w.clean}. Continue to finish the test.`,
            `D 只用了 ${ms(w.d)}，但计数从 ${w.before} 升到 ${w.counter}，连续通过次数回到 ${w.clean}。继续跑完这一组。`) },
        { when: w => w.repair && w.readings.length === N && w.clean === 1,
          say: w => L(`${list(w.readings)} ms all beat the ${ms(w.low)} limit, but only the last run counts. D stays out. Choose Flat and continue to start a fresh test.`,
            `${list(w.readings)} ms 都低于 ${ms(w.low)}，但连续通过的只有最后一次。D 仍停派。选「不变」再继续，重新测一组。`) },
        { when: w => w.admitted && !w.live,
          say: w => L(`All ${w.clean} runs passed and the counter stayed at ${w.counter}. D can take new work. Since the drain ended, ${GPU} GPUs were out for ${fmtClock(w.elapsed)}, or ${w.cost} GPU-hours. Continue to check the next job.`,
            `${w.clean} 次都通过，计数保持在 ${w.counter}。D 可以接活了。从排空算起，${GPU} 张卡停用 ${fmtClock(w.elapsed)}，合计 ${w.cost} GPU 小时。继续看下一份作业。`) },
        { when: w => w.live,
          say: w => L(`On the next job D takes ${ms(w.d)}, so A waits ${ms(w.waits[0])}. The maintenance clock has stopped at ${w.cost} GPU-hours.`,
            `下一份作业里 D 用了 ${ms(w.d)}，A 等了 ${ms(w.waits[0])}。停用容量定格在 ${w.cost} GPU 小时。`) }
      ],
      ans: () => L(`Only the last run counts because the new event on the second run breaks the streak. With the counter flat, ${list(GOOD)} ms all meet the ${ms(LOW)} limit. On this replay the clean retest ends ${MINUTES} minutes after the drain, so ${GPU} GPUs cost ${GPU * MINUTES} GPU-minutes, or ${hours(OUT)} GPU-hours. How much training that costs depends on demand and spare capacity.`,
        `只有最后一次算数，因为第二次新增降频，连续记录断了。计数不变时，${list(GOOD)} ms 都满足不超过 ${ms(LOW)} 的要求。这次回放从排空到复测通过共 ${MINUTES} 分钟，${GPU} 张卡合计停用 ${GPU * MINUTES} GPU 分钟，也就是 ${hours(OUT)} GPU 小时。实际少跑了多少训练，还要看需求和备用容量。`),
      checks: [{ run: 2, expect: w => w.elapsed - 2 === 44 * 60 + 54 && w.d === 104 && w.before === 16 && w.counter === 17 && w.clean === 0 && w.closed,
        says: L("104 ms passes, 16 → 17 resets the streak", "104 ms 合格，16 → 17 让连续次数归零"),
        then: { run: 1, expect: w => w.readings.join() === "102,104,103" && w.low === 110 && w.events.join() === "0,1,0" && w.clean === 1 && w.closed,
          says: L("One clean run despite three fast times", "三次耗时合格，只有一次连续通过"),
          then: { set: { event: false }, run: N, expect: w => w.clean === 3 && w.counter === 17 && w.events.join() === "0,0,0" && w.readings.join() === "102,104,103" && w.median === 100 && w.low === 110 && w.admitted && w.eligible === 8 && w.elapsed === 45 * 60 && w.eligible * w.elapsed / 60 === 360 && w.cost === 6,
            says: L("Three clean tests reopen 8 GPUs after 45 min, 360 GPU-min or 6 GPU-h", "连续三次通过，8 张卡停用 45 分钟，合计 360 GPU 分钟或 6 GPU 小时"),
            then: { run: 1, expect: w => w.live && w.d === 103 && w.waits[0] === 3 && w.cost === 6 && !w.closed,
              says: L("Next job takes 103 ms, A waits 3 ms and cost stops at 6 GPU-h", "新作业 103 ms，A 等 3 ms，停用容量保持在 6 GPU 小时") } } } }]
    }
  ],
  how: [
    [L("Read one step", "看一步训练"), L(`The driver sends ${REPLAYS} steps a second, one batch request per rank each step. A short batch takes ${ms(MED)} on A. A long one takes ${LONG} times as long. The last rank sets the finish time, so the grey part of a trace is time spent waiting.`,
      `每秒回放 ${REPLAYS} 步，每步给每个 rank 发一个 batch 请求。A 跑短 batch 用 ${ms(MED)}，长的耗时是它的 ${LONG} 倍。最慢的 rank 决定整步耗时，追踪里的灰色部分是等待时间。`)],
    [L("Separate the work from the node", "分清是活儿慢还是机器慢"), L(`Swapping the batches leaves the program unchanged. The map smooths each rank’s time with an exponentially weighted moving average (EWMA). Each new window gets ${ALPHA * 100}% of the weight. The heat map shows the raw times, so a change shows up there first.`,
      `交换 batch 时程序保持不变。图上每台机器的耗时用指数加权移动平均（EWMA），新窗口占 ${ALPHA * 100}% 的权重。热力图画的是原始耗时，变化会先在那里出现。`)],
    [L("Test like for like", "用同一个 batch 做对照"), L(`Each warm, idle node runs the short batch once per window. A, B and C take ${list(PEERS)} ms, so their median is ${ms(MED)}. We set the limit ${Math.round(100 * (HIGH / MED - 1))}% above that before testing D. Only ${N} consecutive runs above it trigger the alert.`,
      `预热后，每台空闲机器每个窗口跑一次同样的短 batch。A、B、C 分别用 ${list(PEERS)} ms，中位数为 ${ms(MED)}。测 D 之前把界限定在比中位数高 ${Math.round(100 * (HIGH / MED - 1))}% 的位置，连续 ${N} 轮超过才告警。`)],
    [L("Let the job finish", "让作业安全收尾"), L(`A cordon stops new placements. Let running jobs finish, or have the whole group checkpoint and restart together. Routine probes stop here. The alert stays on for ${KEEP} more windows, but clearing it leaves D cordoned.`,
      `停派挡住新作业。已有作业可以跑完，也可以让整个训练组一起存 checkpoint 再重启。这里停派后例行探测停止，告警再保持 ${KEEP} 个窗口。告警恢复后 D 仍停派。`)],
    [L("Retest before reopening", "复测通过才恢复派活"), L(`After repair, check the peer median again. A lower return limit of ${ms(LOW)} keeps D from flipping in and out near ${ms(HIGH)}. All ${N} runs must pass with no new throttling. Count unavailable GPU time from the end of the drain, then watch D’s next job.`,
      `维修后再核对同类机器中位数。恢复线降到 ${ms(LOW)}，免得 D 在 ${ms(HIGH)} 附近反复进出。${N} 次都要合格，且不能新增降频。停用容量从排空后开始算，恢复后还要看下一份作业。`)],
    [L("Follow a request", "跟踪一次请求"), L("The console samples the first request on D, A and B each window. C fills in when D has no sample. Follow pauses the dashboard and replays the first trace on the map.",
      "每个窗口抽取 D、A、B 各自的第一条请求。D 没有样本时由 C 补上。点跟踪会暂停面板，在图上放慢回放第一条追踪。")]
  ],
  fine: L(`The timings, counter readings and local thresholds come from the episode’s simulated case. Recordings replay separate parts of it. The panel clock counts playback seconds. The maintenance clock includes time already out of service before the retest clip opens. The extra throttle event is a what-if from the episode’s original exercise. We reuse the last clean time for D’s next short batch. The replay cadence and EWMA weight are illustrative. The alert uses Prometheus for and keep_firing_for rules with one evaluation per second. The Grafana Prometheus data source assumes a 15 s scrape interval by default, so production feedback can come later.`,
    `耗时、计数器读数和本例的门槛来自讲解中的模拟案例。各段记录对应不同阶段。面板时钟按回放秒数走，停用时间另计，包含复测片段开始前已停用的时间。多一次降频是假设情形，取自本集最初的练习。下一份短 batch 沿用 D 最后一次通过复测的耗时。回放频率和 EWMA 权重为演示设定。告警采用 Prometheus 的 for 和 keep_firing_for 规则，每秒评估一次。Grafana 的 Prometheus 数据源默认按 15 秒抓取间隔估算，线上反馈可能更晚。`)
};

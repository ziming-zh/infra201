/* On-call replay of story.js. A scrape every second queries the preceding ten
   seconds of completions, including for log counts and trace sampling. The
   initial lookback is warm. No random draws, even when the kit reseeds.
   Added arrival model: four simultaneous requests every two seconds. Like
   lab.js, reserve KV through the last token and include admission in TTFT. */
const PERIOD = 10, COUNT = 20, BILL = 8, FIRST = 500, GAP = 50;
const QUEUE = 240, BASE = 100, STRIDE = 15, EVERY = 5, FAST = 40, SLOW = 65, GAPS = 4;
const BLOCKS = 12, SMALL = 3, LARGE = 2 * SMALL, LIMIT = 4, BURST = 4;
const INTERVAL = BURST * PERIOD / COUNT, HISTORY = 90, HOLD = 3, KEEP = 2;
const slots = blocks => Math.min(LIMIT, Math.floor(BLOCKS / blocks));
const original = { delay: QUEUE, fifth: SLOW, blocks: SMALL };
const ms = n => L(`${n} ms`, `${n} 毫秒`);
const rate = n => L(`${n.toFixed(1)}/s`, `${n.toFixed(1)} 条/秒`);
const price = n => n ? (BILL / n).toFixed(2) : "—";
const same = (a, b) => a.delay === b.delay && a.fifth === b.fifth && a.blocks === b.blocks;

// Within a burst each slot has its own next-free clock in ms. Even the
// longest supported burst drains before the next one arrives.
function batch(p, offset) {
  const free = Array(slots(p.blocks)).fill(p.delay);
  return Array.from({ length: BURST }, (_, k) => {
    const id = offset + k + 1, q = Math.min(...free);
    const first = q + BASE + STRIDE * (id - 1), gap = id % EVERY ? FAST : p.fifth;
    const end = first + GAPS * gap;
    free[free.indexOf(q)] = end;
    return { id, q, first, gap, end, late: first > FIRST, slow: gap > GAP };
  });
}

function quantiles(values) {
  const a = values.sort((x, y) => x - y), n = a.length;
  const rank = f => a[Math.ceil(n * f) - 1];
  return { median: (rank(.5) + a[Math.floor(n / 2)]) / 2, p95: rank(.95), p99: rank(.99) };
}

function measure(rows) {
  const n = rows.length, first = rows.filter(r => !r.late).length, later = rows.filter(r => !r.slow).length;
  const good = rows.filter(r => !r.late && !r.slow).length;
  return { rows, n, first, later, good, goodput: good / PERIOD, throughput: n / PERIOD,
    cost: price(good), raw: price(n), waited: rows.filter(r => r.q > 0).length,
    maxWait: Math.max(...rows.map(r => r.q)), ttft: quantiles(rows.map(r => r.first)), tpot: quantiles(rows.map(r => r.gap)) };
}

// A complete replay also supplies the predictions and side-by-side estimates.
function replay(p) {
  const rows = [];
  for (let i = 0; i < COUNT; i += BURST) rows.push(...batch(p, i));
  return measure(rows);
}
const base = replay(original), quick = replay({ ...original, fifth: FAST });
const clear = { ...original, delay: 0 }, empty = replay(clear);
const fixed = replay({ ...clear, fifth: FAST }), tight = replay({ ...clear, blocks: LARGE });

function makeSim(initial) {
  let p = initial, t = 0, changeAt = 0, changed = false, triedLarge = false;
  let rows = [], next = -PERIOD;
  function advance(dt) {
    t += dt;
    while (next < t - 1e-8) {
      const offset = ((next + PERIOD) % PERIOD) * COUNT / PERIOD;
      for (const r of batch(p, offset)) rows.push({ ...r, arrival: next, done: next + r.end / 1000 });
      next += INTERVAL;
    }
    rows = rows.filter(r => r.done > t - PERIOD + 1e-8);
  }
  advance(0);
  return {
    get t() { return t; }, advance,
    set(params) {
      p = params;
      changeAt = Math.floor(t + 1e-8);
      changed = true;
    },
    scrape() {
      const sec = Math.round(t), age = sec - changeAt;
      const settled = !changed || age >= PERIOD + (changeAt % INTERVAL ? 1 : 0);
      if (p.blocks === LARGE && settled) triedLarge = true;
      const sample = measure(rows.filter(r => r.done <= t + 1e-8));
      // A change can shift a completion into the next scrape. Count each
      // stage at its own timestamp, even for replies still in flight.
      const flux = time => rows.filter(r => time(r) >= sec - PERIOD && time(r) < sec).length / PERIOD;
      return { ...sample, sec, p, age, settled, triedLarge, change: changed && age === 1,
        incoming: flux(r => r.arrival), admitted: flux(r => r.arrival + r.q / 1000),
        started: flux(r => r.arrival + r.first / 1000),
        capacity: slots(p.blocks), tails: sec >= HOLD };
    }
  };
}

function traces(W) {
  const rows = W.rows.slice().sort((a, b) => a.first - b.first);
  const out = [];
  function take(r, rule) {
    rows.splice(rows.indexOf(r), 1);
    const spans = [], marks = [];
    if (r.q) spans.push({ row: 0, at: "queue", kind: "queue", t0: 0, t1: r.q, label: ms(r.q) });
    spans.push({ row: 0, at: "prefill", kind: "run", t0: r.q, t1: r.first, label: ms(r.first - r.q) });
    spans.push({ row: 0, at: "decode", kind: "run", t0: r.first, t1: r.end, label: L(`${GAPS} × ${r.gap}`, `${GAPS} × ${r.gap}`) });
    for (let i = 0; i < GAPS; i++) marks.push({ t: r.first + i * r.gap, color: i ? "paper" : "ink" });
    const verdict = r.late && r.slow ? L("Misses both", "两项超时") : r.late ? L("Late start", "首 token 晚") :
      r.slow ? L("Slow stream", "后续慢") : L("Passes", "达标");
    out.push({ rule: rule + " · " + verdict, id: r.id, end: r.end, spans, marks,
      rows: [{ label: L(`${r.first}/${r.gap} ms`, `${r.first}/${r.gap} ms`), color: r.late || r.slow ? "red" : "green" }],
      say: [
        { t: 0, text: L(`Request #${r.id} waits ${ms(r.q)} for admission.`, `请求 #${r.id} 排队 ${ms(r.q)}。`) },
        { t: r.q, text: L(`Prefill takes ${ms(r.first - r.q)}. The first-token clock started at arrival.`, `prefill 要花 ${ms(r.first - r.q)}，首 token 从请求到达就开始计时。`) },
        { t: r.first, text: L(`The first token arrives at ${ms(r.first)}. Decode now sends a token every ${ms(r.gap)}.`, `${ms(r.first)} 时首 token 到达，接下来 decode 每隔 ${ms(r.gap)} 发一个 token。`) },
        { t: r.end, text: L(`${verdict}. TTFT was ${ms(r.first)} and TPOT was ${ms(r.gap)}.`, `${verdict}。TTFT 为 ${ms(r.first)}，TPOT 为 ${ms(r.gap)}。`) }
      ] });
  }
  const slow = rows.find(r => r.slow && !r.late) || rows.find(r => r.slow);
  if (slow) take(slow, L("High TPOT", "TPOT 高"));
  take(rows[rows.length - 1], L("Last to start", "首 token 最晚"));
  take(rows[0], L("First to start", "首 token 最早"));
  if (out.length < 3) take(rows[Math.floor(rows.length / 2)], L("Middle", "中间一条"));
  return out;
}

function result(A) {
  if (!A.tails) return {
    head: L(`Median TTFT ${ms(A.ttft.median)} · TPOT ${ms(A.tpot.median)}`, `中位数 · TTFT ${ms(A.ttft.median)}，TPOT ${ms(A.tpot.median)}`),
    text: L(`The targets are ${ms(FIRST)} and ${ms(GAP)}. How many of these ${A.n} replies would you count?`,
      `两条达标线分别是 ${ms(FIRST)} 和 ${ms(GAP)}。这 ${A.n} 条回答里，你会算上几条？`)
  };
  return {
    head: L(`${A.good} of ${A.n} pass both · goodput ${rate(A.goodput)}`, `${A.n} 条中有 ${A.good} 条两项都达标 · goodput ${rate(A.goodput)}`),
    cls: A.good === A.n ? "good" : "warn",
    text: L(`In the last ${PERIOD} s, ${A.first} started on time and ${A.later} streamed fast enough. The ${BILL} credits come to ${A.cost} per passing reply, versus ${A.raw} per completion.`,
      `最近 ${PERIOD} 秒有 ${A.first} 条首 token 按时，${A.later} 条后续够快。${BILL} 个计费单位分给达标回答，每条 ${A.cost}，按全部完成的回答算则是 ${A.raw}。`)
  };
}

// Each column is the same query as the rate panels. Bin upper edges include
// equality, so a value exactly on the SLO stays below the dashed line.
function heatmap(el, { W, Ws, C, wi }) {
  if (!el.firstChild) {
    el.innerHTML = `<div class="cap">${L("WHICH REQUESTS CROSS THE LINE?", "哪些请求越过了达标线？")}</div>
      <div class="hint"></div><canvas role="img"></canvas><div class="hint"></div>
      <details style="margin-top:10px;font-size:13px"><summary style="cursor:pointer;color:var(--blue-ink)">${L("Compare settings on the same requests", "用同一批请求对比设置")}</summary><table></table></details>`;
  }
  const [intro, conclusion] = el.querySelectorAll(".hint"), cv = el.querySelector("canvas"), details = el.querySelector("details");
  cv.hidden = details.hidden = !W || !W.tails;
  cv.style.display = cv.hidden ? "none" : "block";
  intro.textContent = cv.hidden ? L("Start with the medians. The next view adds p95 and p99.", "先看中位数，随后再看 p95 和 p99。") :
    L(`Each column covers the preceding ${PERIOD} s. Darker cells hold more replies. Dashes mark the SLO and vertical lines mark changes.`,
      `每列统计此前 ${PERIOD} 秒，颜色越深，回答越多。虚线是 SLO，竖线标出设置改动。`);
  conclusion.textContent = "";
  if (cv.hidden) return;
  const w = cv.getBoundingClientRect().width, h = 312, d = devicePixelRatio || 1;
  cv.style.height = h + "px";
  if (!w) return;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) {
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
  }
  const g = cv.getContext("2d"), small = w < 560;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const left = small ? 38 : 48, right = w - 8, lo = Math.max(0, wi - HISTORY), hi = Math.max(30, wi);
  const step = (right - left) / (hi - lo), x = i => left + (i - lo) * step;
  const label = (s, px, py, align, color, bold) => {
    g.font = (bold ? "700 " : "500 ") + (small ? 10 : 11) + "px ui-monospace,Menlo,monospace";
    g.textAlign = align; g.fillStyle = color; g.fillText(s, px, py);
  };
  function line(x0, y0, x1, y1, color, dash) {
    g.strokeStyle = color; g.lineWidth = 1.2; g.setLineDash(dash ? [5, 3] : []);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
  }
  function plot(title, key, stats, limit, bin, max, top) {
    const bottom = top + 100, y = v => bottom - v / max * 100;
    label(title, 0, top - (w < 260 ? 20 : 13), "left", C.ink, true);
    const readout = L(`p50 ${stats.median}   p95 ${stats.p95}   p99 ${stats.p99}`, `p50 ${stats.median}   p95 ${stats.p95}   p99 ${stats.p99}`);
    label(readout, right, top - (w < 260 ? 7 : 13), "right", C.ink2, true);
    g.fillStyle = C.panel; g.fillRect(left, top, right - left, 100);
    for (const v of [0, limit, max]) {
      label(v, left - 5, y(v) + 3, "right", v === limit ? C.ink : C.ink3, v === limit);
      if (v !== limit) line(left, y(v), right, y(v), C.line);
    }
    for (const window of Ws) {
      const counts = Array(max / bin).fill(0);
      for (const r of window.rows) counts[Math.ceil(r[key] / bin) - 1]++;
      counts.forEach((n, k) => {
        if (!n) return;
        g.fillStyle = C.blue;
        g.globalAlpha = .27 + .73 * Math.sqrt(n / window.n);
        g.fillRect(x(window.i), y((k + 1) * bin), step + .1, bin / max * 100);
      });
      g.globalAlpha = 1;
      if (window.change) line(x(window.i), top, x(window.i), bottom, C.ink);
    }
    line(left, y(limit), right, y(limit), C.ink, true);
  }
  plot(L("TTFT (ms)", "TTFT (ms)"), "first", W.ttft, FIRST, 50, 1200, 32);
  plot(L("TPOT (ms)", "TPOT (ms)"), "gap", W.tpot, GAP, 5, 80, 179);
  for (const i of [lo, (lo + hi) / 2, hi]) label(fmtClock(i), clamp(x(i), left + 14, right - 14), 301, "center", C.ink3);
  conclusion.textContent = L(`${W.n - W.first} replies missed TTFT and ${W.n - W.later} missed TPOT. The two groups overlap on ${W.n - W.first - W.later + W.good} replies.`,
    `${W.n - W.first} 条首 token 晚了，${W.n - W.later} 条后续太慢，其中 ${W.n - W.first - W.later + W.good} 条两项都没过。`);
  const exceptions = W.rows.filter(r => !r.late && r.slow).map(r => "#" + r.id);
  if (exceptions.length) conclusion.textContent += L(` ${exceptions.join(", ")} started on time but streamed too slowly.`,
    `${exceptions.join("、")} 首 token 按时，后续却太慢。`);
  cv.setAttribute("aria-label", L(`TTFT in ms, median ${W.ttft.median}, p95 ${W.ttft.p95}, p99 ${W.ttft.p99}. TPOT in ms, median ${W.tpot.median}, p95 ${W.tpot.p95}, p99 ${W.tpot.p99}. `,
    `单位为毫秒。TTFT 中位数 ${W.ttft.median}，p95 为 ${W.ttft.p95}，p99 为 ${W.ttft.p99}。TPOT 中位数 ${W.tpot.median}，p95 为 ${W.tpot.p95}，p99 为 ${W.tpot.p99}。`) + conclusion.textContent);
  const table = el.querySelector("table"), p = W.p;
  if (table.dataset.settings !== JSON.stringify([p.delay, p.fifth, p.blocks])) {
    table.dataset.settings = JSON.stringify([p.delay, p.fifth, p.blocks]);
    table.innerHTML = `<caption>${L(`Passes out of ${COUNT} if only this setting changes for a full replay`, `每行只改一个设置，完整重放 ${COUNT} 条后有几条达标`)}</caption>` +
      CONSOLE.controls.map(c => `<tr><th scope="row" style="text-align:left;width:34%">${c.label}</th>` +
        c.options.map(([v, name]) => `<td style="width:33%;color:var(--${v === p[c.id] ? "blue-ink" : "ink-2"})">${name}<br><b>${replay({ ...p, [c.id]: v }).good}/${COUNT}</b></td>`).join("") + "</tr>").join("");
  }
}

const CONSOLE = {
  window: 1, span: HISTORY, recent: HISTORY, speeds: [1, 2], slow: 8,
  makeSim, summary: windows => ({ ...windows[windows.length - 1] }), result, traces, extra: heatmap,
  lede: L(`Your service answers every request, but users still report slow replies. You can shorten the queue, speed up decode or change how much KV cache each request reserves. A reply earns its place in goodput if the first token arrives within ${ms(FIRST)} (TTFT) and the rest average at most ${ms(GAP)} apart (TPOT).`,
    `请求都收到了回答，用户却还在抱怨慢。你可以缩短排队时间、加快 decode，或调整每条请求预留的 KV cache。首 token 在 ${ms(FIRST)} 内到达（TTFT），后续 token 平均间隔不超过 ${ms(GAP)}（TPOT），这条回答才计入 goodput。`),
  start: L(`<b>The bill stays at ${BILL} credits.</b> Each second the console queries the last ${PERIOD} seconds of replies, including the logs and sampled traces. Pick a question to predict what changes.`,
    `<b>账单固定为 ${BILL} 个计费单位。</b>值班台每秒查询最近 ${PERIOD} 秒完成的回答，日志和抽样追踪也取自这段时间。选一个问题，先猜猜结果。`),
  mapTitle: L(`SERVING · ${PERIOD} s LOOKBACK · RATES IN REQUESTS/S`, `推理服务 · 最近 ${PERIOD} 秒 · 速率单位为条/秒`),
  panelTitle: L(`LAST ${HISTORY} s · ${PERIOD} s ROLLING RATES`, `最近 ${HISTORY} 秒 · ${PERIOD} 秒滚动统计`),
  controls: [
    { id: "delay", type: "seg", group: L("REPLAY", "重放"), label: L("Queue delay", "排队时间"), value: QUEUE, node: "queue",
      options: [ [QUEUE, ms(QUEUE)], [0, ms(0)] ],
      annot: v => L(`queue delay ${ms(v)}`, `排队 ${ms(v)}`),
      hint: () => L("This is the wait before admission. A full KV cache can add more.", "这是准入前的固定等待时间。KV cache 满了还得接着等。") },
    { id: "fifth", type: "seg", label: L("Every fifth stream", "每五条中的最后一条"), value: SLOW, node: "decode",
      options: [ [SLOW, ms(SLOW)], [FAST, ms(FAST)] ],
      annot: v => L(`every fifth stream ${ms(v)} per token`, `每五条中的最后一条每个 token 用 ${ms(v)}`),
      hint: () => L(`All other replies average ${ms(FAST)} per later token.`, `其余回答后续每个 token 平均用 ${ms(FAST)}。`) },
    { id: "blocks", type: "seg", group: L("ADMISSION", "准入"), label: L("KV per request", "每条请求预留 KV"), value: SMALL, node: "queue",
      options: [ [SMALL, L(`${SMALL} blocks`, `${SMALL} 块`)], [LARGE, L(`${LARGE} blocks`, `${LARGE} 块`)] ],
      annot: v => L(`reserve ${v} KV blocks per request`, `每条请求预留 ${v} 块 KV`),
      hint: () => L(`${BURST} requests arrive together. They share ${BLOCKS} blocks and the batch limit is ${LIMIT}.`,
        `每批同时到达 ${BURST} 条请求，共用 ${BLOCKS} 块，batch 上限为 ${LIMIT}。`) }
  ],
  map: {
    nodes: [
      { id: "client", label: L("Client", "客户端"), x: .14, y: .26 },
      { id: "queue", label: L("Queue", "队列"), x: .86, y: .26, color: "orange" },
      { id: "prefill", label: L("Prefill", "Prefill"), x: .86, y: .75 },
      { id: "decode", label: L("Decode", "Decode"), x: .14, y: .75 }
    ],
    edges: [
      { id: "in", from: "client", to: "queue" }, { id: "admit", from: "queue", to: "prefill" },
      { id: "first", from: "prefill", to: "decode" }, { id: "out", from: "decode", to: "client", color: "orange", dash: true }
    ]
  },
  mapText(A) {
    const flux = n => n.toFixed(1) + "/s";
    return {
      client: L(`${A.n} done\n${A.good} pass`, `完成 ${A.n}\n达标 ${A.good}`),
      queue: L(`${A.capacity} slots\n${A.maxWait} ms`, `${A.capacity} 个槽位\n${A.maxWait} ms`),
      prefill: L(`TTFT ✓\n${A.first}/${A.n}`, `TTFT ✓\n${A.first}/${A.n}`),
      decode: L(`TPOT ✓\n${A.later}/${A.n}`, `TPOT ✓\n${A.later}/${A.n}`),
      in: flux(A.incoming), admit: flux(A.admitted), first: flux(A.started), out: flux(A.throughput)
    };
  },
  panels: [
    { id: "good", title: L("GOODPUT · REQUESTS/S", "GOODPUT · 条/秒"), max: 2.5,
      series: [
        { key: "all", color: "ink-3", dash: true, label: L("all completions", "全部完成") },
        { key: "good", color: "green", label: L("passed both", "两项都达标") }
      ], head: W => rate(W.goodput), fmt: v => String(v) },
    { id: "bill", title: L("CREDITS PER REPLY", "每条回答的费用"),
      series: [
        { key: "raw", color: "ink-3", dash: true, label: L("per completion", "每条完成的回答") },
        { key: "cost", color: "blue", label: L("per passing reply", "每条达标的回答") }
      ], head: W => W.cost, fmt: v => v.toFixed(2) }
  ],
  sample: W => ({ all: W.throughput, good: W.goodput, cost: BILL / W.good, raw: BILL / W.n }),
  alerts: [
    { id: "first", name: L("LateStart", "首 token 超时"), expr: L(`p99 TTFT > ${ms(FIRST)}`, `TTFT p99 > ${ms(FIRST)}`),
      for: HOLD, keep: KEEP, test: W => W.ttft.p99 > FIRST, value: W => ms(W.ttft.p99) },
    { id: "gap", name: L("SlowStream", "后续生成慢"), expr: L(`p99 TPOT > ${ms(GAP)}`, `TPOT p99 > ${ms(GAP)}`),
      for: HOLD, keep: KEEP, test: W => W.tpot.p99 > GAP, value: W => ms(W.tpot.p99) }
  ],
  logs(W) {
    const scope = L(`last ${PERIOD} s`, `近 ${PERIOD} 秒`);
    return [
      { lvl: "WARN", n: W.n - W.first - W.later + W.good, text: L("Both targets missed", "两项都超时") },
      { lvl: "WARN", n: W.later - W.good, text: L("Late first token only", "只有首 token 超时") },
      { lvl: "WARN", n: W.first - W.good, text: L("Slow decode only", "只有后续 token 太慢") },
      { lvl: "INFO", n: W.good, text: L("Both targets met", "两项都达标") }
    ].filter(l => l.n).map(l => ({ ...l, note: scope }));
  },
  traceLines: () => [ { t: FIRST, color: "ink-3", label: L("TTFT target", "首 token 达标线") } ],
  traceLegend: [
    ["ink-3", L("queue", "排队"), "queue"], ["green", L("pass", "达标")], ["red", L("miss", "超时")],
    ["ink", L("first token", "首 token")], ["ink-3", L(`dashes at ${ms(FIRST)}`, `虚线为 ${ms(FIRST)}`)],
    ["ink-3", L(`TTFT / TPOT · last ${PERIOD} s`, `TTFT / TPOT · 近 ${PERIOD} 秒`)]
  ],
  questions: [
    { k: L("THE MEDIAN", "中位数"), q: L("Both medians look fine. How many replies pass?", "两项中位数都达标，究竟有几条合格？"),
      set: original,
      predict: {
        ask: L(`Across ${COUNT} replies the median first token takes ${ms(base.ttft.median)} and the median gap is ${ms(base.tpot.median)}. How many meet both targets?`,
          `${COUNT} 条回答里，TTFT 中位数是 ${ms(base.ttft.median)}，TPOT 中位数是 ${ms(base.tpot.median)}。猜猜有几条两项都过关？`),
        options: [base.first, base.good, base.later].map(n => L(`${n} replies`, `${n} 条`)), answer: 1
      },
      try: L("The alerts are pending. Continue to see the tails, then speed up every fifth stream.", "告警还在待定。点继续看长尾，再调快每五条中的最后一条。"),
      pauses: [
        { when: A => same(A.p, original) && A.sec === 2 && A.alerts.first === "pending" && A.alerts.gap === "pending",
          say: A => L(`The medians are ${ms(A.ttft.median)} and ${ms(A.tpot.median)}. Both fit, yet both alerts are pending. Continue to see why.`,
            `两项中位数分别是 ${ms(A.ttft.median)} 和 ${ms(A.tpot.median)}，都没越线，两个告警却都在待定。点继续看看原因。`) },
        { when: A => same(A.p, original) && A.settled && A.alerts.first === "firing" && A.alerts.gap === "firing",
          say: A => L(`TTFT reaches ${ms(A.ttft.p95)} at p95 and ${ms(A.ttft.p99)} at p99. Both TPOT tails reach ${ms(A.tpot.p99)}. Only ${A.good} pass both. Set every fifth stream to ${ms(FAST)}, then continue.`,
            `TTFT 的 p95 为 ${ms(A.ttft.p95)}，p99 为 ${ms(A.ttft.p99)}。TPOT 这两项都是 ${ms(A.tpot.p99)}。只有 ${A.good} 条两项都过关。把每五条中的最后一条调到 ${ms(FAST)}，然后继续。`) },
        { when: A => same(A.p, { ...original, fifth: FAST }) && A.settled && A.alerts.gap === "inactive",
          say: A => L(`All ${A.later} streams now pass, but only ${A.first} start on time. Goodput stops at ${rate(A.goodput)}.`,
            `${A.later} 条回答的后续速度都达标了，但只有 ${A.first} 条首 token 按时，goodput 只能到 ${rate(A.goodput)}。`) }
      ],
      ans: () => L(`${base.first} replies start on time and ${base.later} stream fast enough. Request #${EVERY} starts in ${ms(base.rows[EVERY-1].first)} but then takes ${ms(SLOW)} per token. There are ${base.first - base.good} such replies among the timely starts, so only ${base.good} pass both. Faster decode recovers those replies and brings the count to ${quick.good}.`,
        `${base.first} 条首 token 按时，${base.later} 条后续够快。比如第 ${EVERY} 条，首 token 只等了 ${ms(base.rows[EVERY-1].first)}，后面每个 token 却要 ${ms(SLOW)}。首 token 按时的回答里有 ${base.first - base.good} 条是这种情况，所以只有 ${base.good} 条两项都过。调快 decode 能救回这几条，合计 ${quick.good} 条达标。`),
      checks: [ { run: 2, expect: A => A.n === 20 && A.ttft.median === 482.5 && A.tpot.median === 40 && !A.tails &&
          A.alerts.first === "pending" && A.alerts.gap === "pending", says: L("both medians pass while both alerts pend", "中位数达标，两个告警待定"),
        then: { run: 1, expect: A => baseline(A) && A.ttft.p95 === 610 && A.ttft.p99 === 625 && A.tpot.p95 === 65 && A.tpot.p99 === 65 &&
            A.first - A.good === 2 && A.rows.some(r => r.id === 5 && r.first === 400 && r.gap === 65),
          says: L("11 start in time, 16 stream fast enough and 9 do both", "首 token 达标 11 条，后续达标 16 条，交集 9 条"),
          then: { set: { fifth: FAST }, run: 13, expect: A => A.settled && A.first === 11 && A.later === 20 && A.good === 11 && A.goodput === 1.1 &&
              A.alerts.first === "firing" && A.alerts.gap === "inactive",
            says: L("faster decode alone gets 11 passes", "只调快 decode 有 11 条达标") } } } ]
    },
    { k: L("THE BILL", "账单"), q: L("What does each good reply cost if the queue disappears?", "排队时间归零，每条达标回答要花多少？"),
      set: original,
      predict: {
        ask: L(`The same ${COUNT} replies still cost ${BILL} credits. With no wait, how much goes to each passing reply?`,
          `还是这 ${COUNT} 条回答，账单仍是 ${BILL} 个计费单位。不排队了，每条达标回答分摊多少？`),
        options: [base.raw, base.cost, empty.cost].map(v => L(`${v} credits`, `${v} 个单位`)), answer: 2
      },
      try: L("The bill covers every reply. Watch what happens to the divisor when you remove the queue and then speed up decode.", "账单包含全部回答。先去掉排队时间，再调快 decode，看看分母怎么变。"),
      pauses: [
        { when: A => same(A.p, original) && A.settled && A.sec >= HOLD,
          say: A => L(`${BILL} credits divided by ${A.n} completions gives ${A.raw}. Only ${A.good} pass, so each costs ${A.cost}. Set the queue to ${ms(0)} and continue.`,
            `${BILL} 个单位除以 ${A.n} 条是 ${A.raw}。可只有 ${A.good} 条达标，每条要摊 ${A.cost}。把排队时间改成 ${ms(0)}，然后继续。`) },
        { when: A => same(A.p, clear) && A.settled && A.alerts.first === "inactive",
          say: A => L(`Even the last first token arrives in ${ms(A.ttft.p99)}, but ${A.n - A.later} streams are still slow. Each pass costs ${A.cost}. Set every fifth stream to ${ms(FAST)} and continue.`,
            `最晚的首 token 也只用了 ${ms(A.ttft.p99)}，仍有 ${A.n - A.later} 条后续太慢。每条达标回答花 ${A.cost}。把每五条中的最后一条调到 ${ms(FAST)}，然后继续。`) },
        { when: A => same(A.p, { ...clear, fifth: FAST }) && A.settled && A.alerts.gap === "inactive",
          say: A => L(`All ${A.n} pass. The two cost curves meet at ${A.cost} credits because both now divide by ${A.good}.`,
            `${A.n} 条全过，两条成本曲线在 ${A.cost} 个单位处重合了，因为分母都是 ${A.good}。`) }
      ],
      ans: () => L(`Originally the bill bought ${base.good} passing replies in ${PERIOD} seconds, or ${rate(base.goodput)}, at ${base.cost} credits each. Removing the wait buys ${empty.good} at ${empty.cost} each. The ${empty.n - empty.later} slow streams still miss, so the price only reaches ${fixed.cost} when decode also speeds up.`,
        `原来 ${PERIOD} 秒买到 ${base.good} 条达标回答，也就是每秒 ${base.goodput} 条，每条 ${base.cost}。不用排队后能买到 ${empty.good} 条，每条 ${empty.cost}。还有 ${empty.n - empty.later} 条后续太慢，只有把 decode 也调快，每条才降到 ${fixed.cost}。`),
      checks: [ { run: 3, expect: baseline, says: L("8 credits buy 9 passes at 0.89 each", "8 个单位买到 9 条，每条 0.89"),
        then: { set: { delay: 0 }, run: 13, expect: A => withoutQueue(A) && A.n - A.later === 4 && A.cost === "0.50",
          says: L("without the queue 16 pass at 0.50 each", "去掉排队后 16 条达标，每条 0.50"),
          then: { set: { fifth: FAST }, run: 13, expect: A => A.settled && A.n === 20 && A.good === 20 && A.goodput === 2 &&
              A.raw === "0.40" && A.cost === A.raw && A.alerts.gap === "inactive" && A.alerts.first === "inactive",
            says: L("all 20 now pass at 0.40 each", "20 条全过，每条 0.40") } } } ]
    },
    { k: L("KV CACHE", "KV CACHE"), q: L("Will the queue stay empty if each request reserves twice as much KV?", "每条请求预留的 KV 翻倍，还能不排队吗？"),
      set: clear,
      predict: {
        ask: L(`${BURST} requests arrive together. With ${BLOCKS} blocks and a batch limit of ${LIMIT}, how many can start together if each needs ${LARGE} blocks?`,
          `${BURST} 条请求同时到达，KV 一共 ${BLOCKS} 块，batch 上限为 ${LIMIT}。每条要 ${LARGE} 块，几条能同时开始？`),
        options: [slots(LARGE), SMALL, slots(SMALL)].map(n => L(`${n} requests`, `${n} 条`)), answer: 0
      },
      try: L("Only the reservation changes. Watch the slot count on the map, then the TTFT heat map as the old completions leave the query.", "只改预留量。先看服务图上的槽位数，再看旧回答逐渐移出统计范围时 TTFT 热图怎么变。"),
      pauses: [
        { when: A => same(A.p, clear) && !A.triedLarge && A.sec >= HOLD,
          say: A => L(`${A.capacity} requests fit, so none waits and ${A.good} pass. Reserve ${LARGE} blocks per request and continue.`,
            `能同时放下 ${A.capacity} 条，无需排队，${A.good} 条达标。改成每条预留 ${LARGE} 块，然后继续。`) },
        { when: A => same(A.p, { ...clear, blocks: LARGE }) && A.settled && A.alerts.first === "firing",
          say: A => L(`Only ${A.capacity} fit. Of ${A.n} replies, ${A.waited} waited up to ${ms(A.maxWait)} for a slot. Only ${A.good} pass both. Restore ${SMALL} blocks and continue.`,
            `只能放下 ${A.capacity} 条。${A.n} 条中有 ${A.waited} 条等过槽位，最长等了 ${ms(A.maxWait)}，两项都过的只有 ${A.good} 条。改回 ${SMALL} 块，然后继续。`) },
        { when: A => same(A.p, clear) && A.triedLarge && A.settled && A.alerts.first === "inactive",
          say: A => L(`All ${A.capacity} fit again. The longest wait falls to ${ms(A.maxWait)} and goodput returns to ${rate(A.goodput)}.`,
            `${A.capacity} 条又能同时开始了。最长排队时间降到 ${ms(A.maxWait)}，goodput 回到${rate(A.goodput)}。`) }
      ],
      ans: () => L(`${BLOCKS} blocks divided by ${LARGE} leave ${slots(LARGE)} slots. That tells you how many fit. The longest wait of ${ms(tight.maxWait)} comes from replaying the arrivals and seeing when a reply frees a slot. Only ${tight.good} pass both, down from ${empty.good} with ${SMALL} blocks each.`,
        `${BLOCKS} 块除以每条 ${LARGE} 块，能同时跑 ${slots(LARGE)} 条。容量只能算出并发数。重放请求到达的时刻，看前面的回答何时让出槽位，才量出最长要等 ${ms(tight.maxWait)}。两项都过的从每条预留 ${SMALL} 块时的 ${empty.good} 条降到 ${tight.good} 条。`),
      checks: [ { run: 3, expect: A => withoutQueue(A) && BLOCKS === 12 && LIMIT === 4 && BURST === 4 && A.capacity === 4 && A.waited === 0,
          says: L("four fit and 16 pass", "同时放下 4 条，16 条达标"),
        then: { set: { blocks: LARGE }, run: 13, expect: A => A.settled && A.n === 20 && A.capacity === 2 && A.waited === 10 && A.maxWait === 515 &&
            A.good === 10 && A.first === 12 && A.later === 16 && A.alerts.first === "firing",
          says: L("two fit, ten wait up to 515 ms and ten pass", "放下 2 条，10 条排队，最长 515 毫秒，10 条达标"),
          then: { set: { blocks: SMALL }, run: 13, expect: A => withoutQueue(A) && A.capacity === 4 && A.triedLarge && A.maxWait === 0 && A.goodput === 1.6,
            says: L("four fit again and goodput returns to 1.6/s", "恢复 4 个槽位，goodput 回到每秒 1.6 条") } } } ]
    }
  ],
  how: [
    [L("Replay the arrivals", "重放请求"), L(`The console opens on a running service. Every second it queries the last ${PERIOD} seconds of completions. Each group of ${BURST} arrives together every ${INTERVAL} seconds, so changes take effect with the next group.`,
      `打开值班台时服务已在运行，每秒刷新一次，统计最近 ${PERIOD} 秒完成的回答。每隔 ${INTERVAL} 秒同时到达 ${BURST} 条请求，设置从下一批开始生效。`)],
    [L("Wait for a slot", "等待槽位"), L(`After the fixed delay, requests take the first available slot in order. Each holds its KV blocks until the last token. The map shows the current slot limit and the longest wait among completed requests.`,
      `过了固定等待时间，请求按顺序占用最先空出的槽位，直到最后一个 token 才释放 KV 块。图上显示当前槽位上限和已完成请求中最长的排队时间。`)],
    [L("Time each reply", "逐条计时"), L(`Prefill takes ${ms(BASE)} for the first request and ${ms(STRIDE)} more for each successive ID. TTFT includes the queue. TPOT averages the ${GAPS} gaps after the first token.`,
      `第一条请求 prefill 用 ${ms(BASE)}，编号每加一就多用 ${ms(STRIDE)}。TTFT 包括排队时间，TPOT 取首 token 之后 ${GAPS} 个间隔的平均值。`)],
    [L("Read the tails", "看长尾"), L(`The median splits the sorted replies in half. We round percentile ranks up, so p99 picks the slowest of ${COUNT}. Each alert fires after ${HOLD} consecutive breaches and stays on for ${KEEP} more scrapes after recovery.`,
      `中位数把排好序的回答分成两半。分位数的排名向上取整，所以 ${COUNT} 条里的 p99 就是最慢的一条。连续 ${HOLD} 次超标才触发告警，恢复后再保留 ${KEEP} 次采样。`)],
    [L("Follow one reply", "跟踪一条回答"), L(`Logs group the same ${PERIOD} seconds by outcome. The traces pick a slow stream if possible, then the latest and earliest remaining starts. A middle reply fills any open spot. The row shows TTFT followed by TPOT, both in milliseconds.`,
      `日志把同一段 ${PERIOD} 秒内的回答按结果合并。追踪优先挑一条后续慢的，再挑剩下首 token 最晚和最早的，缺一条就用中间那条补齐。行首依次是 TTFT 和 TPOT，单位为毫秒。`)],
    [L("Divide the bill", "分摊账单"), L(`A reply counts once if it passes both tests. Divide that count by ${PERIOD} seconds for goodput. Divide all ${BILL} credits, including idle time and retries, by the same count for the cost of a passing reply. With the original settings, ${base.good} of ${base.n} pass at ${base.cost} credits each.`,
      `同一条回答两项都过才计一次。达标数除以 ${PERIOD} 秒就是 goodput。把包括空闲和重试在内的 ${BILL} 个计费单位除以达标数，就是每条达标回答的成本。原设置下 ${base.n} 条中有 ${base.good} 条达标，每条 ${base.cost} 个单位。`)]
  ],
  fine: L(`The trace, budget, targets and KV example come from this episode’s synthetic case. The arrival pattern, fixed token spacing and independent changes to queue delay, KV reservation and decode speed are replay assumptions. They isolate each effect at constant cost. The heat maps follow Brendan Gregg’s Latency Heat Maps. Alert timing follows Prometheus alerting rules with short illustrative holds. Prometheus defaults to a 15 s scrape interval, so feedback usually comes later.`,
    `请求、预算、达标线和 KV 示例来自本集的模拟案例。同时到达的批次、固定的 token 间隔以及可以独立调整的排队时间、KV 预留量和 decode 速度都是重放假设，方便在相同成本下看清各自的影响。热图参考 Brendan Gregg 的 Latency Heat Maps。告警沿用 Prometheus 告警规则，示例缩短了等待时间。Prometheus 默认每 15 秒抓取一次，线上通常要等更久才看到变化。`)
};

function baseline(A) {
  return A.settled && A.tails && A.n === 20 && A.first === 11 && A.later === 16 && A.good === 9 &&
    A.goodput === .9 && A.cost === "0.89" && A.raw === "0.40" && BILL === 8 && PERIOD === 10 &&
    A.alerts.first === "firing" && A.alerts.gap === "firing";
}
function withoutQueue(A) {
  return A.settled && A.n === 20 && A.first === 20 && A.later === 16 && A.good === 16 &&
    A.ttft.p99 === 385 && A.maxWait === 0 && A.alerts.first === "inactive" && A.alerts.gap === "firing";
}

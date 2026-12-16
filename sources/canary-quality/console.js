/* canary-quality · console-kit.js
   The paired report belongs to the release, not the current traffic weight.
   story.js supplies the margins and the long pairs. lab.js supplies the fleet. */
const RATE = 1000, REPLICAS = 20, PER = RATE / REPLICAS, WEIGHT = 100 / REPLICAS;
const SHORT = 900, LONG = 100, TOTAL = SHORT + LONG, SHORT_A = 810, SHORT_B = 846;
const BOTH = 55, BROKEN = 25, FIXED = 5, ALLOW = 2;
const BATCH = 100, WINDOWS = TOTAL / BATCH, HOLD = 3, KEEP = 2, HISTORY = 90;
const DRAWS = 10000, CONF = 95, SEED = 201;
const pc = v => `${+v.toFixed(1)}%`;
const signed = v => (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(+v.toFixed(1));
const delta = v => L(`${signed(v)} points`, `${signed(v)} 个百分点`);
const band = s => L(`${signed(s.lo)} to ${signed(s.hi)} points`, `${signed(s.lo)} 到 ${signed(s.hi)} 个百分点`);
function scores(n, a, b) {
  return { n, a, b, pa: 100 * a / n, pb: 100 * b / n, net: b - a, gap: 100 * (b - a) / n };
}

// A document contributes -1, +1 or 0 to the paired difference. Resample whole
// documents, once for this immutable test, never once per traffic window.
function interval(s) {
  const random = makeRng(SEED), changes = [];
  for (let i = 0; i < DRAWS; i++) {
    let d = 0;
    for (let j = 0; j < s.n; j++) {
      const k = Math.floor(random() * s.n);
      d += k < s.broken ? -1 : k < s.broken + s.fixed ? 1 : 0;
    }
    changes.push(100 * d / s.n);
  }
  const tail = (100 - CONF) / 200;
  return { lo: pct(changes, tail), hi: pct(changes, 1 - tail) };
}

// Deterministic, balanced batches. Only the long slice has a published
// cross-tabulation, so only that slice gets a paired confidence interval.
function report(k) {
  const count = n => Math.round(n * k / WINDOWS);
  const short = scores(count(SHORT), count(SHORT_A), count(SHORT_B));
  const both = count(BOTH), broken = Math.floor(BROKEN * k / WINDOWS), fixed = count(FIXED);
  const long = scores(count(LONG), both + broken, both + fixed);
  Object.assign(long, { both, broken, fixed, neither: long.n - both - broken - fixed });
  const all = scores(short.n + long.n, short.a + long.a, short.b + long.b);
  const done = all.n === TOTAL, floor = long.pa - ALLOW;
  if (done) Object.assign(long, interval(long));
  return { all, short, long, done, floor, meanOK: all.net >= 0, bothOK: all.net >= 0 && long.pb >= floor };
}
const REPORTS = Array.from({ length: WINDOWS }, (_, i) => report(i + 1));
const TEST = REPORTS[WINDOWS - 1], LONG_LIMIT = 100 - TEST.floor;
const LIVE_LONG = RATE * LONG / TOTAL, LONG_PER = LIVE_LONG / REPLICAS;

// A fixed workload replays once a second. Version tags, grouped errors, edge
// rates and traces come from the same requests. No RNG redraws on restart.
function traffic(reps) {
  const a = { n: 0, misses: 0, long: 0, wrong: 0 }, b = { ...a };
  const requests = [];
  for (let r = 0; r < REPLICAS; r++) {
    const isB = r < reps, v = isB ? b : a;
    const slot = isB ? r : r - reps;
    for (let j = 0; j < PER; j++) {
      const long = j < LONG_PER, s = long ? TEST.long : TEST.short;
      const per = long ? LONG_PER : PER - LONG_PER, expected = per * (isB ? s.b : s.a) / s.n;
      const passes = Math.round((slot + 1) * expected) - Math.round(slot * expected);
      const wrong = (long ? j : j - LONG_PER) >= passes;
      v.n++; v.misses += +wrong;
      if (long) { v.long++; v.wrong += +wrong; }
      requests.push({ id: requests.length + 1, replica: r + 1, version: isB ? "B" : "A", long, wrong });
    }
  }
  const first = requests.find(x => x.long && x.wrong);
  const other = requests.find(x => x.long && !x.wrong && x.version !== first.version)
    || requests.find(x => x.long && !x.wrong);
  const typical = requests.find(x => !x.long && !x.wrong);
  return { a, b, n: requests.length, errors: a.misses + b.misses, wrong: a.wrong + b.wrong,
    samples: [first, other, typical] };
}
const BASE = traffic(0), BASE_LONG = 100 * BASE.wrong / LIVE_LONG;

function makeSim(initial) {
  let p = initial, t = 0, step = 0, clean = 0, live, replicas = -1, retest = null;
  let previousWeight, stageWindows = 0;
  return {
    get t() { return t; },
    advance(sec) { t += sec; },
    set(next) { p = next; },  // routing changes take effect at the next scrape
    scrape() {
      const { weight, protect, stale } = p;
      stageWindows = previousWeight === weight ? stageWindows + 1 : 1;
      previousWeight = weight;
      const wanted = RATE * weight / 100, routes = weight ? weight / WEIGHT : +stale;
      if (routes !== replicas) { replicas = routes; live = traffic(routes); }
      const test = REPORTS[Math.min(++step, WINDOWS) - 1];
      const blocked = test.done && !(protect ? test.bothOK : test.meanOK);
      clean = !weight && !live.b.n ? clean + 1 : 0;
      // Allow one window for earlier requests, then replay the long references
      // against the restored bundle (both-correct plus A-only correct).
      if (!clean) retest = null;
      if (clean === 2) retest = BOTH + BROKEN;
      const verified = clean > KEEP && retest === TEST.long.a && live.errors === BASE.errors;
      return { ...live, weight, wanted, protect, stale, test, blocked, stageWindows, retest, verified,
        leak: live.b.n > wanted, longError: 100 * live.wrong / LIVE_LONG, error: 100 * live.errors / live.n };
    }
  };
}

function result(w) {
  const { all, long, floor } = w.test;
  if (w.leak) return { cls: "bad", head: L("A route still sends requests to B", "还有一条路由指向 B"),
    text: L(`setWeight asks for ${pc(w.weight)}, but replica ${w.samples[0].replica} served ${w.b.n} requests on B this second. Follow a request to see its version tag.`,
      `setWeight 已调到 ${pc(w.weight)}，但这一秒副本 ${w.samples[0].replica} 还用 B 回答了 ${w.b.n} 条请求。跟踪一条请求就能看到版本标记。`) };
  if (!w.weight) return w.verified
    ? { cls: "good", head: L("Rollback verified", "已确认回滚成功"),
        text: L(`A served all ${w.n} requests, passed ${w.retest} of ${LONG} long questions again and returned to its usual ${pc(w.error)} live error rate.`,
          `${w.n} 条请求全由 A 回答，长文档复测又答对了 ${w.retest}/${LONG}，线上答错率回到平时的 ${pc(w.error)}。`) }
    : { cls: "warn", head: L("Checking the restored A bundle", "正在核对恢复后的 A 版本"),
        text: L(`B served ${w.b.n} of ${w.n} new requests. After earlier requests drain, the console checks A on the same ${LONG} long questions and compares live errors with its baseline.`,
          `新来的 ${w.n} 条请求里有 ${w.b.n} 条落到 B。等旧请求结束，再用原来 ${LONG} 道长文档题复测 A，核对线上答错率。`) };
  if (!w.test.done) return { head: L("Both models are taking the same test", "两个版本在答同一套题"),
    text: L(`The grader has checked ${all.n} of ${TOTAL} pairs, including ${long.n} long documents. B served ${w.b.n} live requests this second.`,
      `已对照评分 ${all.n}/${TOTAL} 对回答，其中 ${long.n} 对来自长文档。这一秒 B 接了 ${w.b.n} 条线上请求。`) };
  const head = w.blocked ? L("Stop the rollout and send traffic back to A", "停止放量，把流量切回 A")
    : L("The average alone lets B through", "只看平均分，B 就过关了");
  return { head, cls: w.blocked ? "bad" : "warn",
    text: L(`B beats A overall, ${pc(all.pb)} against ${pc(all.pa)}, but passes only ${pc(long.pb)} of long questions against a floor of ${pc(floor)}. B still serves ${w.b.n} requests a second.`,
      `B 的整体通过率是 ${pc(all.pb)}，高于 A 的 ${pc(all.pa)}，但长文档只过了 ${pc(long.pb)}，低于 ${pc(floor)} 的底线。B 每秒仍接 ${w.b.n} 条请求。`) };
}

function trace(r, i, w) {
  const { version, replica, long, wrong } = r, color = version === "A" ? "blue" : "orange";
  const id = (w.i || 0) * RATE + r.id, end = long ? 180 : 60;
  const rule = i === 0 ? L("Long · wrong", "长文档 · 答错") : long ? L("Long · right", "长文档 · 答对") : L("Short · right", "短文档 · 答对");
  const tag = L(`${version} · rep ${replica}`, `${version} · 副本 ${replica}`);
  return { id, rule, end, rows: [{ label: tag, color }],
    spans: [{ row: 0, at: version, kind: "run", t0: 0, t1: end, label: long ? L("long", "长文档") : L("short", "短文档") }],
    marks: wrong ? [{ t: end, color: "red" }] : [],
    say: [
      { t: 0, text: L(`The router sent request #${id} to replica ${replica} with a target of ${pc(w.weight)} for B.`,
        `目标是让 B 接 ${pc(w.weight)} 的流量。路由把请求 #${id} 发到副本 ${replica}。`) },
      { t: end / 2, text: L(`Replica ${replica} is running the model, tokenizer and configuration from ${version}.`,
        `副本 ${replica} 用的是 ${version} 的模型、tokenizer 和配置。`) },
      { t: end, text: w.leak && version === "B"
        ? L(`The reply carries version ${version} even though B's target is ${pc(w.weight)}. Refresh the route to replica ${replica}.`,
          `目标是 ${pc(w.weight)}，回答却标着 ${version}。更新副本 ${replica} 的路由。`)
        : wrong ? L(`${version} got this long question wrong. Its version tag tells you which release served it.`, `这道长文档题答错了。版本标记显示是 ${version} 回答的。`)
          : L(`${version} answered correctly.`, `${version} 答对了。`) }
    ] };
}

const pairedLoss = a => a.test.long.n === 100 && a.test.long.gap === -20 && CONF === 95 &&
  a.test.long.lo === -30 && a.test.long.hi === -10 && ALLOW === 2 && a.test.long.hi < -ALLOW;
const recovered = {
  when: a => a.verified && a.alerts.gate === "inactive" && a.alerts.route === "inactive",
  say: a => L(`All ${a.a.n} new requests reached A and ${a.b.n} reached B. A passed ${a.retest} of ${LONG} long questions again, and live errors are back at ${pc(a.error)}.`,
    `新来的 ${a.a.n} 条请求都到了 A，B 收到 ${a.b.n} 条。A 的长文档复测答对 ${a.retest}/${LONG}，线上答错率回到 ${pc(a.error)}。`)
};
const rollbackCheck = {
  set: { weight: 0 }, run: KEEP + 1,
  expect: a => a.verified && a.weight === 0 && a.a.n === 1000 && !a.b.n && a.samples.every(r => r.version === "A") &&
    a.retest === 80 && LONG === 100 && a.error === 11 && a.longError === 20 &&
    a.alerts.gate === "inactive" && a.alerts.route === "inactive",
  says: L("A serves all 1000/s, passes 80/100 on retest, errors return to 11% and alerts resolve", "A 接回每秒 1000 条，复测 80/100，答错率回到 11%，告警恢复")
};

// console-kit has a zero origin. Plot log2(error / 5%) on both panels,
// reversing the transform on the ticks. All batches lie within 5%–80%.
const LOG_BASE = 5, logError = pass => Math.log2((100 - pass) / LOG_BASE);
function slicePanel(key, title) {
  return { id: key, title, max: 4, fmt: v => pc(LOG_BASE * 2 ** v),
    series: [
      { key: key + "A", color: "blue", label: L("A · current", "A · 旧版") },
      { key: key + "B", color: "orange", label: L("B · candidate", "B · 新版") }
    ],
    lines: key === "long" ? () => [{ v: logError(TEST.floor), color: "ink-3", label: L(`limit ${pc(LONG_LIMIT)}`, `上限 ${pc(LONG_LIMIT)}`) }] : undefined,
    head(w) { const s = w.test[key]; return L(`A ${pc(100 - s.pa)} · B ${pc(100 - s.pb)}`, `A ${pc(100 - s.pa)} · B ${pc(100 - s.pb)}`); }
  };
}

// One responsive report. Keep the signed gap linear so zero and the allowed
// loss stay distinct. Reuse the same table once the fixed test has finished.
function extra(el, { W, P }) {
  const still = !W && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t = W ? W.test : still ? TEST : null;
  const protect = W ? W.protect : P.protect;
  if (el.lastTest === t && el.lastGate === protect) return;
  el.lastTest = t;
  el.lastGate = protect;
  if (!t) { el.textContent = ""; return; }
  const { all, short, long, done } = t;
  const row = (label, s) => `<tr><th scope="row" style="text-align:left">${label}<br><small>n = ${s.n}</small></th>
    <td style="color:var(--blue-ink)">${pc(s.pa)}<br><small>${s.a}</small></td>
    <td style="color:var(--orange-ink)">${pc(s.pb)}<br><small>${s.b}</small></td>
    <td style="color:var(--${s.net < 0 ? "red-ink" : "ink"})"><b>${signed(s.gap)}</b><br><small>${signed(s.net)}</small></td></tr>`;
  const title = still ? L("FINAL TEST · STILL VIEW", "评测终态 · 静态预览") : L("PAIRED TEST · PASS RATE", "配对评测 · 通过率");
  let html = `<div class="cap">${title}<span>${all.n} / ${TOTAL}</span></div>
    <div class="hint">${L("Each rate sits above its count of correct answers. B − A gives the change in percentage points and in answers.",
      "上行是通过率，下行是答对的题数。B − A 分别列出相差多少个百分点、多少题。")}</div>
    <table style="table-layout:fixed;text-align:right;font-variant-numeric:tabular-nums;margin:6px 0">
      <thead><tr><th style="text-align:left">${L("Set", "分组")}</th><th style="color:var(--blue-ink)">A</th><th style="color:var(--orange-ink)">B</th><th>B − A</th></tr></thead>
      <tbody>${row(L("All", "整体"), all)}${row(L("Short", "短文档"), short)}${row(L("Long", "长文档"), long)}</tbody></table>`;
  if (done) {
    const x = v => (v + 40) * 2;
    const ci = L(`Long documents · B − A is ${delta(long.gap)}. The ${CONF}% paired bootstrap interval runs from ${band(long)}.`,
      `长文档通过率相差 ${delta(long.gap)}，配对 bootstrap 的 ${CONF}% 置信区间是 ${band(long)}。`);
    const pairs = L(`Of the long questions, ${long.both} were right on both versions and ${long.neither} were wrong on both. B fixed ${long.fixed} answers but broke ${long.broken} that A got right.`,
      `长文档里，两版都答对的有 ${long.both} 题，都答错的有 ${long.neither} 题。B 改对了 ${long.fixed} 题，却把 A 原本答对的 ${long.broken} 题答错了。`);
    const decision = (label, active, ok, score, threshold) => `<div style="padding:8px;border:1px solid var(--${active ? "ink" : "line"});border-radius:9px">
      ${label}${active ? L(" · selected", " · 已选") : ""}<br>
      <b class="${ok ? "good" : "bad"}">${ok ? L("Pass", "通过") : L("Stop", "拦截")}</b>
      <span style="white-space:nowrap">${pc(score)} ${score >= threshold ? "≥" : "&lt;"} ${pc(threshold)}</span></div>`;
    const limit = L(`limit ${signed(-ALLOW)}`, `底线 ${signed(-ALLOW)}`);
    html += `<div style="font-size:13px;color:var(--ink-2)">${pairs}</div>
      <div class="cap">${L(`LONG · B − A · ${CONF}% CI (points)`, `长文档 · B − A · ${CONF}% 置信区间（百分点）`)}</div>
      <div role="img" aria-label="${ci}" style="position:relative;margin:0 18px;height:64px;font:600 12px ui-monospace,monospace">
        <div style="position:absolute;top:32px;width:100%;border-top:1px solid var(--line-2)"></div>
        ${[-40, -30, -20, -10, 0, 10].map(d => `<span style="position:absolute;top:37px;left:${x(d)}%;transform:translateX(-50%);color:var(--ink-3)">${signed(d)}</span>`).join("")}
        <div style="position:absolute;top:29px;left:${x(long.lo)}%;width:${x(long.hi) - x(long.lo)}%;height:7px;border-radius:5px;background:var(--red)"></div>
        <div style="position:absolute;top:26px;left:${x(long.gap)}%;transform:translateX(-50%);width:13px;height:13px;border:2px solid var(--paper);border-radius:50%;background:var(--ink)"></div>
        <span style="position:absolute;left:${x(-ALLOW)}%;transform:translateX(-50%);white-space:nowrap">${limit}</span>
        <div style="position:absolute;left:${x(-ALLOW)}%;top:16px;height:21px;border-left:2px solid var(--ink)"></div>
      </div>
      <div style="font-size:13px">${ci}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;font-size:13px">
        ${decision(L("Average", "只看整体"), !protect, t.meanOK, all.pb, all.pa)}
        ${decision(L("Both rules", "两项都查"), protect, t.bothOK, long.pb, t.floor)}
      </div>`;
  }
  el.innerHTML = html;
}

const CONSOLE = {
  makeSim, result, extra, summary: windows => ({ ...windows[windows.length - 1] }),
  window: 1, recent: 1, span: HISTORY, speeds: [1, 2], speed: 1, slow: 50,
  lede: L(`You're on call for a document assistant. Should you give B more traffic or switch back to A? You set the release rules, route traffic and check that every replica switches back. Whatever the traffic split, both versions take the same separate test of ${TOTAL} questions.`,
    `你负责文档问答服务的值班。该给 B 继续放量，还是切回 A？你来定发布门槛、分配流量，回滚时还要核对每个副本。无论线上怎么分流，两版都要另答同一套 ${TOTAL} 道题。`),
  start: L(`<b>B starts at ${pc(WEIGHT)}.</b> The gate tells you whether to proceed. You control the switch. Each question starts a fresh run after your prediction.`,
    `<b>B 从 ${pc(WEIGHT)} 开始灰度。</b>门槛决定能否放量，流量由你切换。选一道题，先预测，再从头跑一遍。`),
  mapTitle: L("LIVE REQUESTS · LAST SECOND", "线上请求 · 最近一秒"),
  panelTitle: L(`DASHBOARD · LAST ${HISTORY} s`, `监控面板 · 最近 ${HISTORY} 秒`),
  controls: [
    { id: "protect", type: "seg", value: true, label: L("Release gate", "发布门槛"), node: "router",
      options: [ [false, L("Average", "只看整体")], [true, L("Both rules", "两项都查")] ],
      hint: () => L(`The average must hold. The second rule lets B lose at most ${ALLOW} points on long documents.`,
        `整体通过率不能降。第二条要求长文档通过率最多降 ${ALLOW} 个百分点。`),
      annot: v => v ? L("Check both rules", "两项都查") : L("Check the average alone", "只看整体") },
    { id: "weight", type: "seg", value: WEIGHT, label: L("B traffic · setWeight", "B 流量 · setWeight"), node: "router",
      options: [0, WEIGHT, 25].map(v => [v, pc(v)]),
      hint: p => L(`Target ${RATE * p.weight / 100} requests/s. Set ${pc(0)} to restore A's model, tokenizer and configuration.`,
        `目标每秒 ${RATE * p.weight / 100} 条。调到 ${pc(0)} 就切回 A 的模型、tokenizer 和配置。`),
      annot: v => v ? L(`setWeight ${pc(v)} · pause`, `setWeight ${pc(v)} · 暂停放量`)
        : L(`rollback · setWeight ${pc(v)}`, `回滚 · setWeight ${pc(v)}`) },
    { id: "stale", type: "seg", value: false, label: L("Routes after rollback", "回滚后的路由"), node: "router",
      options: [ [true, L("One stale", "漏一个")], [false, L("All updated", "全部更新")] ],
      hint: () => L("This takes effect at rollback. A stale route keeps sending new requests to B.", "回滚时生效。漏更新的路由还会把新请求发给 B。"),
      annot: v => v ? L("One route misses rollback", "回滚漏掉一条路由") : L("Refresh all routes", "更新所有路由") }
  ],
  map: {
    nodes: [
      { id: "router", label: L("Router", "路由"), x: .15, y: .5 },
      { id: "A", label: L("A", "A"), color: "blue", x: .84, y: .25 },
      { id: "B", label: L("B", "B"), color: "orange", x: .84, y: .75 }
    ],
    edges: [{ id: "toA", from: "router", to: "A", color: "blue" }, { id: "toB", from: "router", to: "B", color: "orange" }]
  },
  mapText(a, w) {
    const tag = v => v.n ? L(`${pc(v.n * 100 / w.n)}\n${v.misses} err`, `${pc(v.n * 100 / w.n)}\n错 ${v.misses} 条`) : L("idle", "空闲");
    return { router: L(`${w.n}/s\nB → ${pc(w.weight)}`, `${w.n}/s\nB → ${pc(w.weight)}`), A: tag(w.a), B: tag(w.b),
      toA: `${w.a.n}/s`, toB: `${w.b.n}/s` };
  },
  panels: [
    { id: "served", title: L("LIVE · REQUESTS TO B / s", "线上 · 每秒到 B 的请求数"), max: RATE * .3,
      series: [
        { key: "served", label: L("Served by B", "B 实际接到"), color: "orange" },
        { key: "wanted", label: L("setWeight target", "setWeight 目标"), color: "ink-3", dash: true }
      ], head: w => L(`${w.b.n}/s · target ${w.wanted}`, `${w.b.n}/s · 目标 ${w.wanted}`) },
    { id: "live", title: L("LIVE · WRONG ANSWERS", "线上 · 答错率"), max: 30, fmt: pc,
      series: [
        { key: "error", label: L("All documents", "整体"), color: "ink-3" },
        { key: "longError", label: L("Long documents", "长文档"), color: "ink" }
      ],
      lines: () => [{ v: BASE_LONG, label: L(`A alone · long ${pc(BASE_LONG)}`, `全走 A · 长文档 ${pc(BASE_LONG)}`), color: "blue" }],
      head: w => L(`all ${pc(w.error)} · long ${pc(w.longError)}`, `整体 ${pc(w.error)} · 长文档 ${pc(w.longError)}`) },
    slicePanel("short", L("TEST · SHORT · WRONG ANSWERS (log)", "评测 · 短文档答错率（对数轴）")),
    slicePanel("long", L("TEST · LONG · WRONG ANSWERS (log)", "评测 · 长文档答错率（对数轴）"))
  ],
  sample(w) {
    const { short, long } = w.test;
    return { served: w.b.n, wanted: w.wanted, error: w.error, longError: w.longError,
      shortA: logError(short.pa), shortB: logError(short.pb), longA: logError(long.pa), longB: logError(long.pb) };
  },
  alerts: [
    { id: "gate", name: L("LongDrop", "长文档退步"), for: HOLD, keep: KEEP,
      expr: L(`B live, both rules, long pass < ${pc(TEST.floor)}`, `B 在线，两项都查，长文档通过率 < ${pc(TEST.floor)}`),
      test: w => w.b.n > 0 && w.protect && w.test.done && w.test.long.pb < w.test.floor,
      value: w => w.test.done ? pc(w.test.long.pb) : L("grading", "评分中") },
    { id: "route", name: L("RouteDrift", "路由偏差"), for: HOLD, keep: KEEP,
      expr: L("B served more than its target", "B 实际接到的请求数超过目标"),
      test: w => w.leak, value: w => L(`${w.b.n} vs ${w.wanted}`, `实际 ${w.b.n}，目标 ${w.wanted}`) }
  ],
  logs(w) {
    const out = [];
    if (w.leak) out.push({ lvl: "ERROR", text: L(`replica ${w.samples[0].replica} still serves B`, `副本 ${w.samples[0].replica} 仍在用 B`), n: w.b.n - w.wanted });
    for (const name of ["B", "A"]) {
      const v = name === "A" ? w.a : w.b;
      if (!v.n) continue;
      out.push({ lvl: "WARN", text: L(`${name} · long answer wrong`, `${name} · 长文档答错`), n: v.wrong,
        note: L(`out of ${v.long} long requests`, `共 ${v.long} 条长文档请求`) });
      out.push({ lvl: "INFO", text: L(`${name} · short answer wrong`, `${name} · 短文档答错`), n: v.misses - v.wrong });
    }
    return out;
  },
  traces: w => w.samples.map((r, i) => trace(r, i, w)),
  traceLegend: [
    ["blue", L("A", "A")], ["orange", L("B", "B")], ["red", L("Wrong answer", "答错")]
  ],

  questions: [
    { k: L("THE GATE", "发布门槛"), q: L("Would the average alone let B ship?", "只看平均分，B 能过关吗？"),
      set: { weight: WEIGHT, protect: false, stale: false },
      predict: { ask: L(`B handles ${pc(WEIGHT)} of traffic. Once both models finish the same test, which rules will B pass?`,
        `B 接了 ${pc(WEIGHT)} 的流量。两版答完同一套题，B 能过哪几关？`),
        options: [L("Both rules", "两项都过"), L("Only the average", "只过整体"), L("Neither rule", "两项都没过")], answer: 1 },
      try: L("The grader counts the same questions for A and B. At the first pause, compare the gains and losses in the table, then select Both rules and continue.",
        "评分器对照同一批问题给 A 和 B 打分。第一次暂停时，先对照表里的得失，再选“两项都查”，点继续。"),
      pauses: [
        { when: a => a.test.done && !a.protect && a.weight === WEIGHT,
          say: ({ test: { short, long, all } }) => L(`B gained ${short.net} correct answers on short documents and lost ${-long.net} on long ones. That's ${all.net} more overall, so the average passes. Select Both rules and continue.`,
            `短文档多答对 ${short.net} 题，长文档少答对 ${-long.net} 题，合起来多答对 ${all.net} 题，整体就过关了。选“两项都查”，点继续。`) },
        { when: a => a.blocked && a.weight === WEIGHT && a.alerts.gate === "pending",
          say: ({ test: { long, floor } }) => L(`A passed ${pc(long.pa)} on long documents, so the floor is ${pc(floor)}. B's ${pc(long.pb)} blocks expansion now. The alert needs ${HOLD} consecutive breaches. Continue to see it fire.`,
            `A 的长文档通过率是 ${pc(long.pa)}，底线就是 ${pc(floor)}。B 只有 ${pc(long.pb)}，已经不能放量。告警要等条件连续成立 ${HOLD} 个窗口，点继续看它触发。`) },
        { when: a => a.blocked && a.weight === WEIGHT && a.alerts.gate === "firing",
          say: a => L(`LongDrop is firing. Blocking expansion still leaves ${a.b.n} requests a second on B. Set B to ${pc(0)} and continue.`,
            `长文档退步告警已触发。停止放量后，B 每秒还在接 ${a.b.n} 条请求。把 B 调到 ${pc(0)}，点继续。`) },
        recovered
      ],
      ans: () => L(`The ${SHORT} short documents outnumber the ${LONG} long ones. B gains ${TEST.short.net} correct answers on the short ones and loses ${-TEST.long.net} on the long ones. That takes the total from ${TEST.all.a} to ${TEST.all.b}, or ${pc(TEST.all.pa)} to ${pc(TEST.all.pb)}. But B passes only ${pc(TEST.long.pb)} of long questions, below the ${pc(TEST.floor)} floor. Requiring both rules stops the rollout, so send traffic back to A.`,
        `${SHORT} 份短文档、${LONG} 份长文档，短文档多答对 ${TEST.short.net} 题，盖过了长文档少答对的 ${-TEST.long.net} 题。总数从 ${TEST.all.a} 题涨到 ${TEST.all.b} 题，通过率从 ${pc(TEST.all.pa)} 涨到 ${pc(TEST.all.pb)}。可 B 的长文档通过率只有 ${pc(TEST.long.pb)}，没达到 ${pc(TEST.floor)} 的底线。两项都得过，所以要停下灰度，切回 A。`),
      checks: [
        { run: WINDOWS, expect: a => a.test.done && !a.blocked && a.test.meanOK && !a.test.bothOK &&
            a.test.short.n === 900 && a.test.short.net === 36 && a.test.long.n === 100 && a.test.long.net === -20 &&
            a.test.all.a === 890 && a.test.all.b === 906 && a.test.all.net === 16 && a.test.all.pa === 89 && a.test.all.pb === 90.6 &&
            a.weight === 5 && a.alerts.gate === "inactive",
          says: L("36 gains outweigh 20 losses, so 890 → 906 passes the average", "短文档多对 36 题盖过长文档少对 20 题，890 → 906，整体过关"),
          then: { set: { protect: true }, run: 1, expect: a => a.blocked && a.test.long.pa === 80 && a.test.floor === 78 &&
              a.test.long.pb === 60 && a.alerts.gate === "pending",
            says: L("60% misses the 78% floor immediately, alert pending", "60% 低于 78% 底线，告警待定"),
            then: { run: HOLD - 1, expect: a => HOLD === 3 && a.b.n === 50 && a.alerts.gate === "firing",
              says: L("the third breach fires while 50/s still reach B", "连续 3 个窗口后触发，B 每秒仍接 50 条"),
              then: rollbackCheck } } }
      ] },
    { k: L("EXPOSURE", "影响范围"), q: L("What changes with a smaller canary?", "缩小灰度，哪些数字会变？"),
      set: { weight: 25, protect: true, stale: false },
      predict: { ask: L(`You cut B's share from ${pc(25)} to ${pc(WEIGHT)}. What improves on long documents?`,
        `把 B 的流量从 ${pc(25)} 降到 ${pc(WEIGHT)}，长文档的哪项表现会好转？`),
        options: [L("Only the paired score", "只有配对评测分数"), L("Both scores", "两项都好转"), L("Only live accuracy", "只有线上正确率")], answer: 2 },
      try: L(`The live panel mixes both releases. The test panels keep them separate. Once the alert fires, reduce B to ${pc(WEIGHT)} and continue.`,
        `线上面板把两版合在一起算，评测面板按版本分开看。等告警触发，把 B 降到 ${pc(WEIGHT)}，点继续。`),
      pauses: [
        { when: a => a.weight === 25 && a.protect && a.alerts.gate === "firing",
          say: a => L(`Users got ${a.wrong} wrong answers on ${LIVE_LONG} long documents this second. In the separate test B broke ${a.test.long.broken} answers and fixed ${a.test.long.fixed}. Cut B to ${pc(WEIGHT)} and continue.`,
            `这一秒线上 ${LIVE_LONG} 道长文档题错了 ${a.wrong} 道。另看配对评测，B 改错了 ${a.test.long.broken} 题，改对了 ${a.test.long.fixed} 题。把 B 降到 ${pc(WEIGHT)}，点继续。`) },
        { when: a => a.weight === WEIGHT && a.stageWindows >= HOLD && a.protect && a.alerts.gate === "firing",
          say: a => L(`Live long errors fell to ${a.wrong}/s, but B still trails A by ${-a.test.long.gap} points. Even the upper end of the interval is ${signed(a.test.long.hi)}, below ${signed(-ALLOW)}. Set B to ${pc(0)} and continue.`,
            `线上长文档每秒错题数降到 ${a.wrong}，但评测里 B 仍落后 ${-a.test.long.gap} 个百分点。区间上端也只有 ${signed(a.test.long.hi)}，低于 ${signed(-ALLOW)}。把 B 调到 ${pc(0)}，点继续。`) },
        recovered
      ],
      ans: () => {
        const large = traffic(25 / WEIGHT), small = traffic(1), s = TEST.long;
        return L(`B gets ${large.b.long} long requests a second at ${pc(25)} and ${small.b.long} at ${pc(WEIGHT)}, so live long errors fall from ${large.wrong} to ${small.wrong} per second. The same ${s.n} test documents still give ${s.both} right on both and ${s.neither} wrong on both. B's ${s.fixed} fixes and ${s.broken} regressions give ${delta(s.gap)}, with a ${CONF}% interval of ${band(s)}. Changing the traffic leaves that gap intact.`,
          `灰度从 ${pc(25)} 降到 ${pc(WEIGHT)}，B 每秒接到的长文档从 ${large.b.long} 条降到 ${small.b.long} 条，线上每秒错题数就从 ${large.wrong} 降到 ${small.wrong}。评测还是那 ${s.n} 份长文档，两版都对 ${s.both} 题，都错 ${s.neither} 题。B 改对 ${s.fixed} 题，改错 ${s.broken} 题，差值仍为 ${delta(s.gap)}，${CONF}% 置信区间为 ${band(s)}。`);
      },
      checks: [
        { run: WINDOWS + HOLD - 1, expect: a => a.weight === 25 && a.b.long === 25 && a.wrong === 25 && a.a.long + a.b.long === 100 &&
            a.test.long.both === 55 && a.test.long.neither === 15 && a.test.long.broken === 25 && a.test.long.fixed === 5 &&
            pairedLoss(a) && a.alerts.gate === "firing",
          says: L("25 live long misses/s, 25 regressions and 5 fixes in the separate test", "线上长文档每秒错 25 道，另做的评测改错 25 道、改对 5 道"),
          then: { set: { weight: WEIGHT }, run: HOLD, expect: a => a.weight === 5 && a.b.long === 5 && a.wrong === 21 &&
              pairedLoss(a) && a.alerts.gate === "firing",
            says: L("21 live long misses/s, paired gap still −20 with interval [−30, −10]", "线上长文档每秒错 21 道，配对差值仍为 −20，区间 [−30, −10]"),
            then: rollbackCheck } }
      ] },
    { k: L("VERIFY ROLLBACK", "验证回滚"), q: L("Did every route switch back to A?", "所有路由都切回 A 了吗？"),
      set: { weight: 25, protect: true, stale: true },
      predict: { ask: L(`${REPLICAS} routes split ${RATE} requests a second evenly. If one route misses the switch to ${pc(0)}, how many requests still reach B each second?`,
        `${REPLICAS} 条路由均分每秒 ${RATE} 条请求。把 B 调到 ${pc(0)} 时，假如漏更新一条路由，每秒还有多少请求落到 B？`),
        options: [0, PER, RATE * .25].map(n => L(`${n} requests`, `${n} 条`)), answer: 1 },
      try: L(`When the gate blocks B, set B to ${pc(0)} and continue. If the two routing lines separate, follow a request to find the replica that missed the change.`,
        `门槛拦住 B 时，把 B 调到 ${pc(0)}，点继续。要是实际流量和目标分开了，就跟踪一条请求，找出漏掉的副本。`),
      pauses: [
        { when: a => a.stale && a.weight === 25 && a.alerts.gate === "firing",
          say: a => L(`B still serves ${a.b.n} of ${a.n} requests a second. Set B to ${pc(0)} and continue, then compare the target with the version tags.`,
            `每秒 ${a.n} 条请求中，B 还在接 ${a.b.n} 条。把 B 调到 ${pc(0)}，点继续，对照目标和请求上的版本标记。`) },
        { when: a => a.leak && a.alerts.route === "firing",
          say: a => L(`The target is ${a.wanted}/s, yet ${a.b.n} replies carry B's tag. Follow the first wrong answer to replica ${a.samples[0].replica}. Back in the console, choose All updated and continue.`,
            `目标是每秒 ${a.wanted} 条，却有 ${a.b.n} 条回答标着 B。跟踪第一条长文档错题就能找到副本 ${a.samples[0].replica}。回到值班台，选“全部更新”，点继续。`) },
        recovered
      ],
      ans: () => L(`A target of ${pc(0)} still left one route on B, serving ${RATE} ÷ ${REPLICAS} = ${PER} requests a second. After the route refreshed, all ${RATE} new requests carried A's tag. With A's model, tokenizer and configuration back together, A passed ${TEST.long.a} of ${LONG} long questions again and live errors returned to ${pc(100 * BASE.errors / RATE)}.`,
        `目标虽然是 ${pc(0)}，还有一条路由指向 B，每秒接 ${RATE} ÷ ${REPLICAS} = ${PER} 条。更新后，新来的 ${RATE} 条请求都标着 A。恢复 A 的模型、tokenizer 和配置后，长文档复测又答对了 ${TEST.long.a}/${LONG}，线上答错率回到 ${pc(100 * BASE.errors / RATE)}。`),
      checks: [
        { run: WINDOWS + HOLD - 1, expect: a => a.blocked && a.b.n === 250 && a.n === 1000 && REPLICAS === 20 &&
            a.alerts.gate === "firing" && a.alerts.route === "inactive",
          says: L("250/s reach B before rollback", "回滚前每秒 250 条走 B"),
          then: { set: { weight: 0 }, run: 1, expect: a => a.wanted === 0 && a.b.n === 50 && a.alerts.route === "pending" && !a.verified,
            says: L("a zero target leaves 50/s on B and a pending alert", "目标归零，B 还接 50 条，告警待定"),
            then: { run: HOLD - 1, expect: a => a.leak && a.alerts.route === "firing" && a.b.n === 50 && a.wanted === 0 &&
                a.samples[0].replica === 1 && a.samples[0].version === "B" && a.samples[0].wrong && a.samples[0].long,
              says: L("replica 1 still serves B when RouteDrift fires", "路由告警触发时副本 1 仍在用 B"),
              then: { set: { stale: false }, run: KEEP, expect: a => a.b.n === 0 && a.retest === 80 && !a.verified && a.alerts.route === "firing",
                says: L("A passes 80 again while the alert holds", "A 又答对 80 题，告警仍在保持期"),
                then: { ...rollbackCheck, set: {}, run: 1 } } } } }
      ] }
  ],

  how: [
    [L("Who gets B?", "谁会用到 B？"),
      L(`Each of ${REPLICAS} routes handles ${PER} requests a second. At ${pc(WEIGHT)}, one route goes to B. The solid line counts replies tagged B, while the dashed line shows how many you asked for.`,
        `${REPLICAS} 条路由每条每秒接 ${PER} 条请求。灰度到 ${pc(WEIGHT)} 时有一条指向 B。实线按回答上的 B 标记计数，虚线是你设定的目标。`)],
    [L("How do the scores compare?", "怎么比两版的分数？"),
      L(`A and B answer the same ${SHORT} short and ${LONG} long questions. The grader checks ${BATCH} pairs per second against the same references. Both test panels show cumulative error rates on matching log scales, so equal distances mean equal ratios. The final test stays on screen through rollback.`,
        `两版答同样的 ${SHORT} 道短文档题和 ${LONG} 道长文档题，每秒对照同一份参考答案评 ${BATCH} 对。两个评测面板都画累计答错率，用同样的对数轴，相同距离代表相同比例。回滚后保留最终评测结果。`)],
    [L("How certain is the loss?", "差值有多大把握？"),
      L(`The interval comes from ${DRAWS} samples of ${LONG} long documents drawn with replacement. Each draw keeps both answers together. The gate uses the observed scores. The interval shows how much the gap could vary across samples.`,
        `从长文档里有放回地抽 ${LONG} 份，每份都带着两版回答，一共重复 ${DRAWS} 次。区间反映换一批样本时差值可能有多大变化。发布门槛按实测分数判断。`)],
    [L("When does the alert fire?", "告警何时触发？"),
      L(`The gate decides as soon as grading finishes. An alert goes pending first and fires after ${HOLD} consecutive breaches. It stays on for ${KEEP} more windows after the condition clears. You control the traffic switch separately.`,
        `评分一结束就能判断是否放量。告警先进入待定，连续 ${HOLD} 个窗口越线才触发，条件消失后再保持 ${KEEP} 个窗口。线上流量由你另行切换。`)],
    [L("Which request should you follow?", "该跟踪哪条请求？"),
      L("The logs count repeated messages. Each second the console keeps the first wrong long answer, a correct long answer from the other version if possible, and a correct short answer. Follow the first one to check the replica and version.",
        "日志把相同消息合并计数。每秒留三条追踪，先取第一条答错的长文档请求，再尽量从另一版取一条答对的长文档请求，最后取一条答对的短文档请求。跟踪第一条就能核对副本和版本。")],
    [L("Is the rollback complete?", "回滚完成了吗？"),
      L(`After every route points to A, allow a window for earlier requests to finish. Then repeat the long test on A's full bundle and compare live errors with the ${pc(100 * BASE.errors / RATE)} baseline. A wrong answer counts as an error even when the server replied successfully.`,
        `所有路由切回 A 后，留一个窗口等旧请求结束。再用 A 的完整版本复测长文档，对照 ${pc(100 * BASE.errors / RATE)} 的线上答错率基线。服务正常返回但答错了，也算错。`)]
  ],
  fine: L(`Simulated case. The questions, scores and ${ALLOW}-point allowance come from the episode. Its original lab supplies ${RATE} requests/s and ${REPLICAS} replicas. Here the bundles are ready to serve, live traffic repeats the test mix with counts rounded per release, and the grader knows every reference. Trace times, grading speed and alert holds are illustrative. One second per scrape compresses the wait for feedback. The release comparison follows the Google SRE Workbook, “Canarying Releases”, with Argo Rollouts steps and Prometheus alert states.`,
    `模拟案例。题数、分数和允许下降的 ${ALLOW} 个百分点沿用讲解，每秒 ${RATE} 条请求和 ${REPLICAS} 个副本沿用原实验。假设两版都已加载，线上长短文档比例与测试集相同，按版本把题数取整，评分器能准确判断对错。追踪耗时、评分速度和告警等待时间为示例。这里每秒采集一次，线上通常要等更久才有反馈。版本对照参考 Google SRE Workbook 的 Canarying Releases，放量步骤参考 Argo Rollouts，告警状态参考 Prometheus。`)
};

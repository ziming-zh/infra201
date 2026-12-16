/* One incident, in seconds. Inputs from story.js. A rack is represented by one
   four-GPU node. As in lab.js a split is a fallback and slows training by 30%.
   The background changes touch A4 and B3 only. Running workers never migrate. */
const MIN = 60, NEED = 4, NODES = "ABC", LOW = 2;
const QUOTA_AT = 2 * MIN, MOVE_AT = QUOTA_AT + 3 * MIN, RETEST = 2 * MIN;
const FAST = MIN, BOOT = MIN, STEP = 2 * MIN, SPLIT = 1.3;
const PASS = MOVE_AT + RETEST, READY = PASS + BOOT, UPDATE = READY + STEP;
const HOLD = 3, KEEP = 2, SEED = 201, RATE = 2, SLOW = 50, REPLAY = 15;
const OPENING = [3, 3, 2], LATER = [4, 2, 2];
const base = { quota: LOW, rule: "rack", retest: RETEST };
const sum = a => a.reduce((x, y) => x + y, 0);
const max = a => Math.max(...a);
const rackName = i => L(`Rack ${NODES[i]}`, `机架 ${NODES[i]}`);
const reason = {
  quota: L("Waiting for quota", "等待配额"),
  rack: L("No rack has room", "没有机架能放下整组"),
  health: L("A4 needs a retest", "A4 等待复测"),
  boot: L("Starting the workers", "正在启动进程"),
  step: L("Running the first step", "正在跑第一步"),
  done: L("First update complete", "首次更新已完成")
};
const rackRule = L("One rack", "同机架"), allowSplit = L("Allow split", "允许跨架");
const blank = () => Array(NODES.length).fill(0);

// Evaluate all gates against the same snapshot. The allocation is atomic.
function inspect(t, p, passed) {
  const idle = t < MOVE_AT ? OPENING : LATER;
  const failed = t >= MOVE_AT && !passed;
  const healthy = idle.slice();
  if (failed) healthy[0]--;
  const quota = t >= QUOTA_AT ? NEED : p.quota;
  const plan = blank();
  let block = null;
  if (quota < NEED) block = "quota";
  else if (max(healthy) >= NEED) plan[healthy.findIndex(n => n >= NEED)] = NEED;
  else if (p.rule === "split" && sum(healthy) >= NEED) {
    let left = NEED;
    for (const i of healthy.map((_, i) => i).sort((a, b) => healthy[b] - healthy[a])) {
      plan[i] = Math.min(left, healthy[i]);
      left -= plan[i];
    }
  } else block = max(idle) >= NEED ? "health" : "rack";
  return { idle, healthy, failed, quota, plan, block };
}

// Paired, read-only placement trials. Each submission has its own copy of
// the fleet and both rules see the same arrival. All waits close by PASS.
function compare() {
  const R = makeRng(SEED), arrivals = [];
  for (let t = PASS - MIN + expo(R, RATE); t < PASS; t += expo(R, RATE)) arrivals.push(t);
  function stats(rule) {
    const waits = arrivals.map(t => {
      const p = Object.assign({}, base, { rule });
      for (const at of [t, PASS]) if (!inspect(at, p, at >= PASS).block) return at - t;
      throw Error("unplaced trial");
    });
    return [.5, .95, .99].map(q => +pct(waits, q).toFixed(1));
  }
  return { n: arrivals.length, rack: stats("rack"), split: stats("split") };
}
const trial = compare();

function reserve(plan, at) {
  const split = max(plan) < NEED, ready = at + BOOT;
  return { plan, split, at, ready, update: ready + STEP * (split ? SPLIT : 1) };
}

function makeSim(initial) {
  let p = initial, clock = 0, passed = false;
  const waits = { quota: 0, rack: 0, health: 0 };
  const rng = makeRng(SEED);
  // Keep the illustrative timing of each node stable between polls.
  const delays = Array.from(NODES, () => ({
    read: 40 + Math.floor(20 * rng()), filter: 20 + Math.floor(10 * rng())
  }));
  const first = inspect(0, p, false);
  let last = first.block, job = last ? null : reserve(first.plan, 0);
  return {
    get t() { return clock; },
    advance(sec) { clock += sec; },
    set(next) { p = next; },
    scrape() {
      // The kit may call advance in fractions. Only commit at a scrape.
      const t = Math.round(clock);
      if (last) waits[last]++;
      const retested = !passed && t >= MOVE_AT + p.retest;
      passed = passed || retested;
      const x = inspect(t, p, passed);
      if (!job && !x.block) job = reserve(x.plan, t);
      last = job ? null : x.block;
      const plan = job ? job.plan : blank();
      const remaining = a => a.map((v, i) => v - plan[i]);
      const idle = remaining(x.idle), healthy = remaining(x.healthy);
      const state = !job ? x.block : t < job.ready ? "boot" : t < job.update ? "step" : "done";
      const elapsed = job ? Math.min(t, job.update) - job.at : 0;
      const bootCost = NEED * Math.min(BOOT, elapsed) / MIN;
      const stepCost = NEED * Math.max(0, elapsed - BOOT) / MIN;
      const probes = healthy.map((free, i) => Object.assign({}, delays[i], {
        i, free, held: plan[i], bad: idle[i] - free
      }));
      return { t, n: probes.length, probes, state, quota: x.quota, rule: p.rule, failed: x.failed, retested,
        raw: x.idle, usable: x.healthy, idle, healthy, total: sum(idle), best: max(healthy),
        plan, held: sum(plan), job, pending: Number(!job), wait: job ? job.at : t,
        waits: Object.assign({}, waits), bootCost, stepCost, charge: bootCost + stepCost };
    }
  };
}

function summary(windows) { return windows[windows.length - 1]; }
function outcome(w) {
  const { state, total, best, quota, job, wait, held } = w;
  const head = reason[state], cls = w.pending ? "warn" : "good";
  let text;
  if (state === "quota") text = L(`${total} GPUs sit idle, but the team can claim only ${quota}. All ${NEED} workers must start together, so the job holds ${held} GPUs.`,
    `空着 ${total} 张卡，团队的配额却只够 ${quota} 张。${NEED} 个进程要一起启动，作业目前拿到 ${held} 张卡。`);
  else if (state === "rack") text = L(`The team has quota for ${quota}, but the ${total} idle GPUs are split ${w.idle.join(" + ")}. The largest group has ${best} of the ${NEED} it needs.`,
    `配额够 ${quota} 张了，可 ${total} 张空卡分成了 ${w.idle.join(" + ")}。同一机架最多凑出 ${best} 张，还差 ${NEED - best} 张。`);
  else if (state === "health") text = L(`Of ${total} idle GPUs, ${w.idle[0]} are in A. One failed its check, so only ${best} are usable there. All ${NEED} workers have to wait.`,
    `空着的 ${total} 张卡里有 ${w.idle[0]} 张在 A 架，其中一张没通过检查，只能用 ${best} 张。${NEED} 个进程都得等。`);
  else if (state === "done") text = L(`The job waited ${fmtClock(wait)} and held ${held} GPUs for ${fmtClock(job.update - wait)} through the first update at ${fmtClock(job.update)}. That cost ${fmtN(w.charge)} GPU·min.`,
    `作业排了 ${fmtClock(wait)} 的队，随后占用 ${held} 张卡 ${fmtClock(job.update - wait)}，在 ${fmtClock(job.update)} 完成首次更新，共计 ${fmtN(w.charge)} GPU·min。`);
  else text = L(`At ${fmtClock(job.at)} the scheduler reserved ${held} GPUs ${job.split ? "across racks" : "in A"}. The workers ${state === "boot" ? "will be ready" : "were ready"} at ${fmtClock(job.ready)}, and the first update is due at ${fmtClock(job.update)}.`,
    `调度器在 ${fmtClock(job.at)} ${job.split ? "跨机架" : "在 A 架"}分配了 ${held} 张卡。进程在 ${fmtClock(job.ready)} 就绪，预计 ${fmtClock(job.update)} 完成首次更新。`);
  return { head, cls, text };
}

// Three read-only requests, one per node. The filter reports inventory
// even while admission is blocked. It never bypasses the quota gate.
function probeTrace(w, r) {
  const at = NODES[r.i], end = r.read + r.filter;
  const decision = r.held ? L(`This job holds ${r.held} GPUs here.`, `本作业在这里占用 ${r.held} 张卡。`)
    : w.job ? L("The group has already been placed elsewhere.", "整组已分配到别处。")
    : w.state === "quota" ? L(`The team's quota covers only ${w.quota} GPUs, so the scheduler can't reserve the group.`, `团队配额只够 ${w.quota} 张卡，调度器还不能给整组分卡。`)
    : r.bad ? L(`A4 failed, leaving ${r.free} healthy GPUs here.`, `A4 没通过检查，这里只剩 ${r.free} 张健康卡。`)
    : L(`Only ${r.free} healthy GPUs are idle here. The job needs ${NEED} together.`, `这里只有 ${r.free} 张健康卡空着，作业需要同时拿到 ${NEED} 张。`);
  return {
    rule: rackName(r.i), id: at + w.t, end,
    rows: [{ label: L("Check", "查询"), color: "blue" }],
    spans: [
      { row: 0, at, kind: "queue", t0: 0, t1: r.read, label: L("read", "读取") },
      { row: 0, at: "fit", kind: "run", t0: r.read, t1: end, label: L("filter", "筛选") }
    ],
    marks: [],
    say: [
      { t: 0, text: L(`The scheduler asks rack ${at} which GPUs are idle.`, `调度器查询机架 ${at} 上的空闲卡。`) },
      { t: r.read, text: L(`Rack ${at} reports ${w.idle[r.i]} idle and ${r.free} healthy among them.`, `机架 ${at} 有 ${w.idle[r.i]} 张空卡，其中 ${r.free} 张健康。`) },
      { t: end, text: decision }
    ]
  };
}

function logs(w) {
  const rows = [];
  if (w.failed) rows.push({ lvl: "WARN", text: L("A4 excluded until retest", "A4 待复测，暂不分配"), n: 1 });
  if (w.retested) rows.push({ lvl: "INFO", text: L("A4 passed its retest", "A4 复测通过"), n: 1 });
  if (w.pending) rows.push({ lvl: "WARN", text: L("Pending", "排队中"), n: w.pending, note: reason[w.state] });
  const short = w.probes.filter(r => r.free < NEED && !r.held);
  if (short.length) rows.push({ lvl: "INFO", text: L(`Fewer than ${NEED} healthy GPUs free`, `健康空卡不足 ${NEED} 张`),
    note: short.map(r => NODES[r.i] + " · " + r.free).join(" / "), n: short.length });
  if (w.job) rows.push({ lvl: "INFO", text: reason[w.state], n: 1, note: L(`${w.held} workers placed at ${fmtClock(w.wait)}`, `${fmtClock(w.wait)} 为 ${w.held} 个进程分配了卡`) });
  return rows;
}

// A single scheduler table. The inventory is a snapshot, the last two
// columns of the trial table always share a fixed 0–60 s scale.
function inventory(w) {
  const labels = {
    free: L("healthy idle", "健康空卡"), bad: L("failed", "检查失败"),
    busy: L("other job", "其他作业"), held: L("this job", "本作业")
  };
  const symbols = { free: "○", bad: "×", busy: "▨", held: "✓" };
  const colors = { free: "fill", busy: "line-2", held: "blue-soft", bad: "red-soft" };
  const ink = { free: "ink-3", busy: "ink-2", held: "blue-ink", bad: "red-ink" };
  const rows = w.probes.map(r => {
    const i = r.i;
    const cells = Array.from({ length: NEED }, (_, k) => {
      const type = k < r.held ? "held" : k < w.usable[i] ? "free" : k < w.raw[i] ? "bad" : "busy";
      return `<td aria-label="${NODES[i]}${k + 1} · ${labels[type]}" style="background:var(--${colors[type]});color:var(--${ink[type]});border-radius:5px;font-weight:700">${symbols[type]}</td>`;
    });
    return `<tr><th scope="row">${NODES[i]}</th>${cells.join("")}<td>${w.idle[i]}</td><td><b>${r.free}</b></td></tr>`;
  }).join("");
  const queue = L(`Pending · ${w.pending}`, `排队 · ${w.pending}`);
  const status = L(`Job #1 · ${NEED} GPUs · ${reason[w.state]} · ${fmtClock(w.wait)} in queue`,
    `作业 #1 · ${NEED} 张卡 · ${reason[w.state]} · 排队 ${fmtClock(w.wait)}`);
  const keys = Object.keys(labels).map(k => `<span style="color:var(--${ink[k]})">${symbols[k]} ${labels[k]}</span>`).join("");
  const heads = Array.from({ length: NEED }, (_, i) => `<th scope="col">G${i + 1}</th>`).join("");
  const title = L("Which node can take the group?", "哪个节点放得下整组？");
  const history = L(`Quota ${fmtClock(w.waits.quota)} · Rack ${fmtClock(w.waits.rack)} · Health ${fmtClock(w.waits.health)}`,
    `等配额 ${fmtClock(w.waits.quota)} · 等机架 ${fmtClock(w.waits.rack)} · 等复测 ${fmtClock(w.waits.health)}`);
  const line = w.job
    ? L(`The job reserved ${w.held} GPUs at ${fmtClock(w.job.at)}. Startup and training cost ${fmtN(w.bootCost)} + ${fmtN(w.stepCost)} = ${fmtN(w.charge)} GPU·min through ${fmtClock(Math.min(w.t, w.job.update))}.`,
      `从 ${fmtClock(w.job.at)} 起占用 ${w.held} 张卡。截至 ${fmtClock(Math.min(w.t, w.job.update))}，启动和训练合计 ${fmtN(w.bootCost)} + ${fmtN(w.stepCost)} = ${fmtN(w.charge)} GPU·min。`)
    : L(`The best rack offers ${w.best} healthy GPUs and the team can claim ${w.quota}. The job needs ${NEED} at once.`,
      `单架最多有 ${w.best} 张健康空卡，配额够 ${w.quota} 张。作业要同时拿到 ${NEED} 张。`);
  return `<div class="cap">${title}<span>${queue}</span></div>
    <div style="font-size:13px;color:var(--ink-2)">${status}</div>
    <table aria-label="${title} ${status} ${line}" style="text-align:center;border-collapse:separate;border-spacing:3px;font-variant-numeric:tabular-nums">
    <thead><tr><th scope="col">${L("Node", "节点")}</th>${heads}<th scope="col">${L("Idle", "空闲")}</th><th scope="col">${L("Usable", "可用")}</th></tr></thead>
    <tbody>${rows}</tbody></table><div class="legend">${keys}</div>
    <p style="font-size:13px;margin:7px 0;color:var(--ink-2);font-variant-numeric:tabular-nums"><b>${history}</b><br>${line}</p>`;
}

function bars() {
  const title = L(`How long would a new job wait in the ${MIN} s before A4 passes?`, `A4 复测通过前的 ${MIN} 秒里，新作业要等多久？`);
  const note = L(`We replayed ${trial.n} submissions from ${fmtClock(PASS - MIN)} to ${fmtClock(PASS)} on separate copies of the original fleet. Each bar spans up to ${MIN} s.`,
    `按原始设置回放 ${fmtClock(PASS - MIN)} 至 ${fmtClock(PASS)} 的 ${trial.n} 次提交，每次都用独立的集群副本。满格为 ${MIN} 秒。`);
  const cell = (v, c) => `<td style="font:600 12px ui-monospace,monospace">${v.toFixed(1)} s<div style="background:var(--fill);margin-top:4px;border-radius:3px"><div style="height:6px;background:var(--${c});width:${100 * v / MIN}%;border-radius:3px"></div></div></td>`;
  const rows = [50, 95, 99].map((q, i) => `<tr><th scope="row">p${q}</th>${cell(trial.rack[i], "blue")}${cell(trial.split[i], "orange")}</tr>`).join("");
  const extraStep = STEP * SPLIT - STEP;
  const result = L(`A split saves ${trial.rack[1] - trial.split[1]} s of waiting at p95. At the median it saves only ${trial.rack[0] - trial.split[0]} s, less than the ${extraStep} s it adds to the first step.`,
    `跨架能让排队时间的 p95 缩短 ${trial.rack[1] - trial.split[1]} 秒。但看中位数，只省了 ${trial.rack[0] - trial.split[0]} 秒，还抵不上第一步多花的 ${extraStep} 秒。`);
  return `<div class="cap">${title}</div><div style="font-size:13px;color:var(--ink-2)">${note}</div>
    <table aria-label="${title} ${result}" style="table-layout:fixed;text-align:left"><thead><tr><th style="width:48px">${L("Wait", "排队")}</th><th>${rackRule}</th><th>${allowSplit}</th></tr></thead>
    <tbody>${rows}</tbody></table><p style="font-size:13px;color:var(--ink-2);margin:6px 0">${result}</p>`;
}
function extra(el, { W, P }) {
  if (!W) {
    el.textContent = "";
    // The kit starts paused for reduced motion. Supply a still of the
    // completed incident until the reader chooses to inspect live windows.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const sim = makeSim(P);
      let end;
      do { sim.advance(1); end = sim.scrape(); } while (end.state !== "done");
      const label = L("Preview through the first update with these settings", "按当前设置预览至首次更新");
      el.innerHTML = `<section class="gpu-preview"><style>#scenario:has(.pick) ~ .console .gpu-preview{display:none}</style>
        <div class="cap">${label}</div>${outcome(end).text}${inventory(end)}${bars()}</section>`;
    }
    return;
  }
  if (el.firstElementChild && el.firstElementChild.className === "gpu-preview") el.textContent = "";
  if (!el.firstElementChild) el.innerHTML = `<div></div>${bars()}`;
  el.firstElementChild.innerHTML = inventory(W);
}

const CONSOLE = {
  makeSim, summary, extra, result: outcome, logs,
  window: 1, recent: 1, span: 90, speeds: [1, 4, REPLAY], speed: 1, slow: SLOW,
  lede: L(`Your training job is pending. Would more quota help, can the workers run across racks, or does a GPU need a retest? The scheduler has to place all ${NEED} workers together. Each rack here has one node with ${NEED} GPUs.`,
    `训练作业还在排队。加配额有用吗？能不能跨机架跑？还是得等某张卡复测？调度器要一次给 ${NEED} 个进程分好卡。这里每架一台机器，每台 ${NEED} 张 GPU。`),
  start: L(`The queue shows the first check that failed. Pick a question to pause at each decision. The longer replays start at ${REPLAY}× and still record every second.`,
    `队列显示最先没通过的那一项。选一个问题，模拟会在关键时刻停下。较长的回放从 ${REPLAY} 倍速开始，仍然逐秒记录。`),
  mapTitle: L("SCHEDULER · RACK CHECKS PER SECOND", "调度器 · 每秒机架查询数"),
  panelTitle: L("JOB #1 · LAST 90 SECONDS", "作业 #1 · 最近 90 秒"),
  controls: [
    { id: "quota", type: "seg", group: L("ADMISSION", "准入"), label: L("Quota before minute 2", "前两分钟的配额"), node: "watch", value: LOW,
      options: [LOW, NEED].map(n => [n, L(`${n} GPUs`, `${n} 张卡`)]),
      annot: v => L(`Early quota · ${v} GPUs`, `初始配额 · ${v} 张卡`),
      hint: () => L(`At ${fmtClock(QUOTA_AT)} another job returns quota, so the team can claim ${NEED} GPUs either way.`, `${fmtClock(QUOTA_AT)} 另一个作业归还配额，此后团队都能申请 ${NEED} 张卡。`) },
    { id: "rule", type: "seg", group: L("PLACEMENT", "放置"), label: L("Where workers can run", "进程可以放在哪儿"), node: "fit", value: "rack",
      options: [ ["rack", rackRule], ["split", allowSplit] ],
      annot: v => v === "rack" ? rackRule : allowSplit,
      hint: () => L(`A split is a fallback for jobs that allow it. Cross-rack all-reduce adds ${STEP * SPLIT - STEP} s to the first step here. Running workers stay put.`,
        `只有作业允许、同架又放不下时才跨架。这里跨架 all-reduce 会让第一步多花 ${STEP * SPLIT - STEP} 秒。已启动的进程不会迁移。`) },
    { id: "retest", type: "seg", label: L("Delay before retesting A4", "A4 等多久复测"), node: "A", value: RETEST,
      options: [RETEST, FAST].map(v => [v, L(`${v / MIN} min`, `${v / MIN} 分钟`)]),
      annot: v => L(`Retest after ${v / MIN} min`, `${v / MIN} 分钟后复测`),
      hint: () => L("The delay starts when A4 fails. Only a passing retest puts it back in the pool.", "从 A4 检查失败时开始计时。只有复测通过，这张卡才能重新分配。") }
  ],
  map: {
    nodes: [
      { id: "watch", label: L("Queue", "队列"), x: .12, y: .51 },
      ...Array.from(NODES, (id, i) => ({ id, label: rackName(i), x: .50, y: .22 + i * .29 })),
      { id: "fit", label: L("Fit", "放置"), x: .88, y: .51, color: "blue" }
    ],
    edges: Array.from(NODES, id => ({ id: "ask" + id, from: "watch", to: id }))
      .concat(Array.from(NODES, id => ({ id: "read" + id, from: id, to: "fit" })))
  },
  mapText(w) {
    const text = {
      watch: L(`wait ${w.pending}\nquota ${w.quota}`, `等待 ${w.pending}\n配额 ${w.quota}`),
      fit: L(`best ${w.best}\nheld ${w.held}`, `最多 ${w.best}\n已占 ${w.held}`)
    };
    for (const id of NODES) {
      const checks = w.probes.filter(r => NODES[r.i] === id), r = checks[0];
      text[id] = L(`idle ${w.idle[r.i]}\nusable ${r.free}`, `空闲 ${w.idle[r.i]}\n可用 ${r.free}`);
      text["ask" + id] = text["read" + id] = L(`${checks.length}/s`, `${checks.length}/秒`);
    }
    return text;
  },
  panels: [
    { id: "capacity", title: L("FREE GPUs", "空闲 GPU"), max: NEED * NODES.length,
      series: [{ key: "total", label: L("Idle across racks", "全局空闲"), color: "ink-3" },
        { key: "best", label: L("Most usable in one rack", "单架最多可用"), color: "blue" }],
      lines: () => [{ v: NEED, label: L(`Group of ${NEED}`, `整组 ${NEED} 张`), color: "ink-2" }],
      head: w => L(`${w.total} idle · best ${w.best}`, `空闲 ${w.total} · 单架最多 ${w.best}`) },
    { id: "alloc", title: L("JOB #1 · GPUs", "作业 #1 · GPU"), max: NEED + 2,
      series: [{ key: "quota", label: L("Quota", "配额"), color: "ink-2", dash: true },
        { key: "held", label: L("Reserved", "实际占用"), color: "green" }],
      head: w => L(`${w.held} of ${w.quota} reserved`, `占用 ${w.held} / ${w.quota}`) },
    { id: "cost", title: L("GPU·MIN TO FIRST UPDATE", "截至首次更新 · GPU·min"),
      series: [{ key: "bootCost", label: L("Startup", "启动"), color: "blue", stack: true },
        { key: "stepCost", label: L("First step", "第一步"), color: "green", stack: true }],
      min: NEED * (BOOT + STEP) / MIN, head: w => L(`${fmtN(w.charge)} GPU·min`, `${fmtN(w.charge)} GPU·min`) }
  ],
  sample: w => ({ total: w.total, best: w.best, quota: w.quota, held: w.held, bootCost: w.bootCost, stepCost: w.stepCost }),
  alerts: [
    { id: "blocked", name: L("GroupPending", "整组等待"), expr: L("pending jobs > 0", "排队作业数 > 0"),
      for: HOLD, keep: KEEP, test: w => w.pending, value: w => w.pending },
    { id: "bad", name: L("RetestDue", "等待复测"), expr: L("failed GPUs > 0", "检查失败的卡 > 0"),
      for: HOLD, keep: KEEP, test: w => w.failed, value: w => Number(w.failed) }
  ],
  traces: w => w.probes.map(r => probeTrace(w, r)),
  traceLegend: [ ["ink-3", L("Waiting for inventory", "等设备清单"), "queue"], ["blue", L("Checking fit", "检查能否放下")] ],
  questions: [
    { k: L("ADMISSION", "准入"), q: L("Will more quota get the job running?", "配额加够了，作业就能启动吗？"),
      set: base,
      predict: {
        ask: L(`The idle GPUs are split ${OPENING.join(" + ")} across the racks. If the quota rises to ${NEED} now, how many GPUs will the scheduler reserve under the one-rack rule?`,
          `三个机架各空着 ${OPENING.join("、")} 张卡。现在把配额加到 ${NEED} 张，要求同架时，调度器会分几张卡？`),
        options: [0, max(OPENING), NEED].map(n => L(`${n} GPUs`, `${n} 张`)), answer: 0
      },
      try: L("When the queue alert fires, raise the early quota and continue. At the next pause, try Allow split for a job that can run across racks.",
        "等整组等待告警触发，调高前两分钟的配额，点继续。下次暂停时，假设作业可以跨架，试试“允许跨架”。"),
      pauses: [
        { when: w => w.state === "quota" && w.alerts.blocked === "firing",
          say: w => L(`The queue alert fired with ${w.total} GPUs idle. The quota covers ${w.quota} of ${NEED}, so the job holds ${w.held}. Raise the quota to ${NEED} and continue.`,
            `整组等待告警触发了。空着 ${w.total} 张卡，配额只够 ${w.quota} 张，作业要 ${NEED} 张，拿到 ${w.held} 张。把配额调到 ${NEED} 张再继续。`) },
        { when: w => w.state === "rack",
          say: w => L(`Quota now covers ${w.quota}, but the best rack has ${w.best} usable GPUs. The job still holds ${w.held}. If the model can run across racks, choose Allow split and continue.`,
            `配额够 ${w.quota} 张了，可单架最多只有 ${w.best} 张可用，作业仍拿到 ${w.held} 张。如果模型可以跨架跑，选“允许跨架”再继续。`) },
        { when: w => w.job && w.job.split && w.alerts.blocked === "inactive",
          say: w => L(`The scheduler took ${w.plan[0]} GPUs in A and ${w.plan[1]} in B together. The alert cleared, but the first step now takes ${w.job.update - w.job.ready} s.`,
            `调度器同时分了 A 架 ${w.plan[0]} 张、B 架 ${w.plan[1]} 张。告警恢复了，但第一步现在要跑 ${w.job.update - w.job.ready} 秒。`) }
      ],
      ans: () => L(`With ${NEED} GPUs of quota, the job clears admission. The best rack still offers only ${max(OPENING)}, so the scheduler reserves nothing until the group fits. If the job allows a split, A contributes ${OPENING[0]} and B contributes ${NEED - OPENING[0]}. In this model the cross-rack all-reduce stretches the first step from ${STEP} to ${STEP * SPLIT} seconds.`,
        `配额加到 ${NEED} 张，作业就过了准入这一关。可同架最多凑出 ${max(OPENING)} 张，整组放不下，调度器就一张也不分。如果允许跨架，可以从 A 架拿 ${OPENING[0]} 张、B 架拿 ${NEED - OPENING[0]} 张。这里跨架 all-reduce 让第一步从 ${STEP} 秒延长到 ${STEP * SPLIT} 秒。`),
      checks: [
        { run: HOLD, expect: w => w.state === "quota" && w.total === 8 && w.quota === 2 && w.held === 0 && w.alerts.blocked === "firing",
          says: L("8 idle, quota 2, none held and GroupPending fires", "空 8 张，配额 2，分配 0，整组等待告警触发"),
          then: { set: { quota: NEED }, run: 1,
            expect: w => w.state === "rack" && w.quota === 4 && w.idle.join() === "3,3,2" && w.best === 3 && w.held === 0 && w.pending === 1,
            says: L("quota 4 leaves the group pending on 3/3/2", "配额 4，空卡 3/3/2，整组仍在等"),
            then: { set: { rule: "split" }, run: KEEP + 1,
              expect: w => w.plan.join() === "3,1,0" && w.held === 4 && !w.pending && w.alerts.blocked === "inactive" &&
                w.job.split && w.job.update - w.job.ready === 156 && STEP === 120,
              says: L("3 + 1 reserved, alert clears and first step takes 156 s", "分到 3 + 1 张，告警恢复，第一步 156 秒") } } }
      ]
    },
    { k: L("DEVICE HEALTH", "设备健康"), q: L("Can the job use all of rack A?", "A 架空出来的卡能全用吗？"),
      set: { quota: NEED, rule: "rack", retest: RETEST }, speed: REPLAY,
      predict: {
        ask: L(`At minute ${MOVE_AT / MIN}, A has ${NEED} idle GPUs but A4 fails its check. If the retest passes a minute later, when can the workers start booting?`,
          `第 ${MOVE_AT / MIN} 分钟，A 架空出 ${NEED} 张卡，但 A4 没通过检查。如果一分钟后复测通过，进程最早何时能启动？`),
        options: [MOVE_AT, MOVE_AT + FAST, PASS].map(t => L(`Minute ${t / MIN}`, `第 ${t / MIN} 分钟`)), answer: 1
      },
      try: L("The job has full quota from submission. Watch the idle and usable counts when A4 comes free. Once the retest alert fires, shorten the delay to a minute and continue.",
        "作业提交时配额就够了。等 A4 空出来，对照空闲数和可用数。复测告警触发后，把复测等待调成一分钟再继续。"),
      pauses: [
        { when: w => w.t === MOVE_AT && w.state === "health",
          say: w => L(`A now has ${w.idle[0]} idle GPUs but only ${w.healthy[0]} usable. The fleet still has ${w.total} idle. The retest alert is pending. Continue to see whether it fires.`,
            `A 架现在空着 ${w.idle[0]} 张卡，能用的只有 ${w.healthy[0]} 张。全局依然空着 ${w.total} 张。复测告警还在待定，点继续看它会不会触发。`) },
        { when: w => w.alerts.bad === "firing" && w.failed,
          say: (w, W, p) => L(`A4 has been out for ${w.t - MOVE_AT + 1} consecutive polls. Its retest is due at ${fmtClock(MOVE_AT + p.retest)}. Set the delay to ${FAST / MIN} min and continue.`,
            `连续 ${w.t - MOVE_AT + 1} 次查询都显示 A4 异常。原定 ${fmtClock(MOVE_AT + p.retest)} 复测，把等待调到 ${FAST / MIN} 分钟再继续。`) },
        { when: w => w.job && w.job.at === MOVE_AT + FAST && w.alerts.bad === "inactive",
          say: w => L(`A4 passed at ${fmtClock(w.job.at)}, so the scheduler reserved all ${w.plan[0]} GPUs in A. The shorter retest saved ${PASS - w.job.at} s without moving a worker across racks.`,
            `A4 在 ${fmtClock(w.job.at)} 复测通过，调度器一次分配了 A 架的 ${w.plan[0]} 张卡。提前复测省了 ${PASS - w.job.at} 秒，进程仍在同一机架。`) }
      ],
      ans: () => L(`At minute ${MOVE_AT / MIN}, A4 is idle and still excluded. A passing retest at minute ${(MOVE_AT + FAST) / MIN} makes A usable a minute earlier than the original minute ${PASS / MIN}. For jobs that can split, the paired replay below gives another option. Across ${trial.n} trials, p95 falls from ${trial.rack[1]} s to ${trial.split[1]} s because healthy GPUs in B can fill the gap.`,
        `第 ${MOVE_AT / MIN} 分钟，A4 虽空着，却还不能分配。第 ${(MOVE_AT + FAST) / MIN} 分钟复测通过后，A 架就能放下整组，比原定的第 ${PASS / MIN} 分钟早一分钟。如果允许跨架，下方的对照回放还给出另一种选择。B 架的健康卡可以补缺，${trial.n} 次试验的排队时间 p95 从 ${trial.rack[1]} 秒降到 ${trial.split[1]} 秒。`),
      checks: [
        { run: MOVE_AT, expect: w => w.state === "health" && w.quota === 4 && w.idle.join() === "4,2,2" && w.total === 8 &&
            w.healthy.join() === "3,2,2" && w.failed && !w.held && w.alerts.bad === "pending",
          says: L("at 5 min A has 4 idle, 3 usable and RetestDue pending", "第 5 分钟 A 架空 4 张，可用 3 张，复测告警待定"),
          then: { run: HOLD - 1, expect: (w, p) => w.t === 302 && w.alerts.bad === "firing" && MOVE_AT + p.retest === 420 && w.failed && w.pending,
            says: L("third failed poll fires RetestDue with retest due at 7 min", "第 3 次查询仍异常，告警触发，原定第 7 分钟复测"),
            then: { set: { retest: FAST }, run: FAST - HOLD + 1,
              expect: w => w.retested && w.t === 360 && w.usable[0] === 4 && w.held === 4 && w.state === "boot" &&
                w.alerts.bad === "firing" && w.alerts.blocked === "firing",
              says: L("A4 passes at 6 min and all 4 are reserved while both alerts are still firing", "第 6 分钟 A4 复测通过，4 张一起分配，两条告警还在保持期"),
              then: { run: KEEP,
              expect: w => !w.failed && w.plan.join() === "4,0,0" && w.wait === 360 && PASS - w.wait === 60 && w.waits.health === 60 &&
                w.alerts.bad === "inactive" && w.alerts.blocked === "inactive" && trial.n === 119 &&
                trial.rack.join() === "34.4,58.2,59.4" && trial.split.join() === "0,0,0",
              says: L("A holds 4 at minute 6, saving 60 s. In 119 trials p50/95/99 are 34.4/58.2/59.4 s vs zero", "第 6 分钟分到 4 张，省 60 秒。119 次对照的等待分位数为 34.4/58.2/59.4 秒和全零") } } } }
      ]
    },
    { k: L("FIRST UPDATE", "首次更新"), q: L("How much GPU time did the job use?", "这次作业用了多少 GPU 时间？"),
      set: base, speed: REPLAY,
      predict: {
        ask: L(`The original run takes ${UPDATE / MIN} minutes to produce its first update. If billing starts at reservation, how many GPU·min does the job owe?`,
          `按讲解里的设置，首次更新要等 ${UPDATE / MIN} 分钟。从分到卡才开始计费，这个作业要付多少 GPU·min？`),
        options: [STEP, BOOT + STEP, UPDATE].map(t => L(`${NEED * t / MIN} GPU·min`, `${NEED * t / MIN} GPU·min`)), answer: 1
      },
      try: L("Leave the settings as they are. Continue at each pause and compare the reservation time with the worker and update times.",
        "保持原设置，每次暂停后点继续。记下拿到卡、进程就绪和首次更新的时刻。"),
      pauses: [
        { when: w => w.t === QUOTA_AT && w.state === "rack",
          say: w => L(`After ${w.waits.quota / MIN} minutes, quota reaches ${w.quota} GPUs. The best rack still has only ${w.best} healthy GPUs free, so the job owes ${w.charge} GPU·min.`,
            `等了 ${w.waits.quota / MIN} 分钟，配额升到 ${w.quota} 张。单架最多只有 ${w.best} 张健康空卡，作业计费仍为 ${w.charge} GPU·min。`) },
        { when: w => w.t === MOVE_AT && w.state === "health",
          say: w => L(`It took another ${w.waits.rack / MIN} minutes for A to have ${w.idle[0]} idle GPUs. A4 failed, so the job still holds ${w.held} GPUs. Continue to the retest.`,
            `又过了 ${w.waits.rack / MIN} 分钟，A 架才空出 ${w.idle[0]} 张卡。A4 检查没过，作业仍然一张卡也没拿到。继续等复测。`) },
        { when: w => w.retested && w.job && w.job.at === PASS,
          say: w => L(`A4 passed after ${w.waits.health / MIN} more minutes. The job wasn’t billed for those ${w.wait / MIN} minutes in the queue. Billing starts now for all ${w.held} GPUs, including startup.`,
            `再等 ${w.waits.health / MIN} 分钟，A4 复测通过。排队的 ${w.wait / MIN} 分钟都没收费。现在 ${w.held} 张卡一起开始计费，启动时间也算。`) },
        { when: w => w.state === "done",
          say: w => L(`Workers were ready at ${fmtClock(w.job.ready)} and finished the first update at ${fmtClock(w.job.update)}. Startup used ${w.bootCost} GPU·min and the step used ${w.stepCost}, for ${w.charge} in all.`,
            `进程在 ${fmtClock(w.job.ready)} 就绪，${fmtClock(w.job.update)} 完成首次更新。启动用了 ${w.bootCost} GPU·min，第一步用了 ${w.stepCost}，合计 ${w.charge}。`) }
      ],
      ans: () => L(`Quota took ${QUOTA_AT / MIN} minutes, rack space took ${(MOVE_AT - QUOTA_AT) / MIN} more and the retest took ${RETEST / MIN}. The scheduler reserved the group at minute ${PASS / MIN}, so those minutes cost the job nothing. The workers were ready at minute ${READY / MIN} and finished at minute ${UPDATE / MIN}. Each of the ${NEED} GPUs was held for ${(BOOT + STEP) / MIN} minutes, which comes to ${NEED * (BOOT + STEP) / MIN} GPU·min. Recording both reservation and first update tells you how much time went to the queue and how much went to the workers.`,
        `配额等了 ${QUOTA_AT / MIN} 分钟，凑齐同架空卡又等了 ${(MOVE_AT - QUOTA_AT) / MIN} 分钟，复测再等 ${RETEST / MIN} 分钟。第 ${PASS / MIN} 分钟才分到卡，之前都不向作业收费。进程第 ${READY / MIN} 分钟就绪，第 ${UPDATE / MIN} 分钟完成首次更新。${NEED} 张卡各占用 ${(BOOT + STEP) / MIN} 分钟，合计 ${NEED * (BOOT + STEP) / MIN} GPU·min。把分到卡和首次更新的时刻分开记，就知道时间花在排队还是进程上。`),
      checks: [
        { run: QUOTA_AT, expect: w => w.state === "rack" && w.waits.quota === 120 && w.quota === 4 && w.best === 3 && w.charge === 0,
          says: L("2 min on quota, best 3, no charge", "等配额 2 分钟，单架最多 3 张，费用为零"),
          then: { run: MOVE_AT - QUOTA_AT, expect: w => w.state === "health" && w.waits.rack === 180 && w.idle[0] === 4 && w.failed && w.held === 0 && w.charge === 0,
            says: L("3 more min for the rack, A4 failed, still no charge", "再等机架 3 分钟，A4 检查失败，仍未计费"),
            then: { run: RETEST, expect: w => w.retested && w.waits.health === 120 && w.wait === 420 && w.held === 4 && w.charge === 0 && w.state === "boot",
              says: L("2 more min for health, reserve 4 at 7 min", "复测再等 2 分钟，第 7 分钟分配 4 张"),
              then: { run: BOOT, expect: w => w.state === "step" && w.job.ready === 480 && w.charge === 4 && w.stepCost === 0,
                says: L("ready at minute 8 after 4 GPU·min", "第 8 分钟就绪，用了 4 GPU·min"),
                then: { run: STEP, expect: w => w.state === "done" && w.job.update === 600 && w.job.update - w.job.at === 180 &&
                    w.bootCost === 4 && w.stepCost === 8 && w.charge === 12 && w.alerts.blocked === "inactive" && w.alerts.bad === "inactive",
                  says: L("first update at 10 min, 4 + 8 = 12 GPU·min", "第 10 分钟首次更新，4 + 8 = 12 GPU·min") } } } } }
      ]
    }
  ],
  how: [
    [L("Which check stopped the job?", "作业卡在哪一关？"),
      L(`The scheduler checks the team's quota first. If it covers ${NEED} GPUs, the scheduler looks for a rack with that many idle GPUs and checks their health. Until all the workers fit together, the job holds nothing.`,
        `调度器先查团队配额。够 ${NEED} 张卡后，再看有没有机架空出这么多卡，并核对健康状态。整组凑齐之前，作业一张卡也不占。`)],
    [L("Why does the idle total stay flat?", "空卡总数怎么没变？"),
      L(`At ${fmtClock(MOVE_AT)}, another job releases A4 while a new one takes B3. A4 counts as idle even when it fails its health check. The grid below the panels separates idle GPUs from those ready to use.`,
        `${fmtClock(MOVE_AT)}，别的作业放出 A4，另一个作业拿走 B3。A4 健康检查没过，依然算空闲。面板下的表格把空卡和可用的卡分开列了出来。`)],
    [L("What does a trace follow?", "追踪里跟的是什么？"),
      L(`Each second the monitor asks every node for its inventory, even while the job waits for quota. The map shows these checks per second. We keep one trace per rack, all ${NODES.length} requests. The Follow button replays the check on A at 1/${SLOW} speed while the clock stops.`,
        `即使作业还在等配额，监控也每秒向每个节点查询一次设备清单。图上标的是每秒查询数。每架保留一条追踪，共 ${NODES.length} 条。点“跟踪一条请求”后，时钟暂停，按 1/${SLOW} 的速度回放 A 架这次查询。`)],
    [L("When does the alert fire?", "告警什么时候响？"),
      L(`The first matching window makes the alert pending. It fires on window ${HOLD} in a row and stays on for ${KEEP} clear windows. The panels mark changes, and the logs count matching messages in the latest second.`,
        `条件第一次成立时告警进入待定，连续 ${HOLD} 个窗口成立才触发。条件消失后再保留 ${KEEP} 个窗口。面板标出变化，日志按消息统计最近一秒的次数。`)],
    [L("What do the bars compare?", "柱子比较的是什么？"),
      L(`For a separate replay we submit jobs at random, averaging ${RATE} per second in the last minute before the original retest. Each trial starts with the same fleet and full quota. We try both rack rules on each arrival and measure until reservation. The bars stay fixed as you change the live job.`,
        `另做一组对照，按原定复测前的最后一分钟随机提交作业，平均每秒 ${RATE} 个。每次试验都从同一份集群状态和足额配额开始。每个提交时刻分别试两种机架规则，计时到分配为止。改动当前作业不会改变这组对照。`)],
    [L("When does the bill stop here?", "费用算到什么时候？"),
      L(`The panel counts GPU time from reservation through the first update. The job still owns the GPUs afterward. Idle hardware also costs the operator money while the job waits, but the operator doesn't charge this job for it.`,
        `面板从分到卡开始计费，统计到首次更新为止。之后作业仍占着卡。排队期间闲置的设备也有成本，这笔钱由集群承担。`)]
  ],
  fine: L(`This fictional incident uses the episode's rack counts, quota and times. The one-minute retest is a what-if. The split policy and its assumed ${Math.round((SPLIT - 1) * 100)}% training penalty come from the earlier GPU placement lab. The actual cost depends on the network. Probe timings and the replay workload are illustrative, with seed ${SEED}. Alerts use the site's Prometheus-style for and keep_firing_for rules. One-second windows make this exercise faster than monitoring with a 15-second scrape interval.`,
    `这个虚构案例的机架容量、配额和时间来自本集讲解。等一分钟就复测是假设情形。跨架策略和训练耗时增加 ${Math.round((SPLIT - 1) * 100)}% 的假设沿用旧版 GPU 放置实验，实际开销取决于网络。查询耗时和回放负载为示例，固定种子 ${SEED}。告警沿用站内模拟的 Prometheus 规则 for 和 keep_firing_for。这里每秒一个窗口，比每 15 秒采集一次的监控更快看到变化。`)
};

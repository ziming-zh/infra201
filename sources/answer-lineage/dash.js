/* answer-lineage · Each incident is a separate week's release. A step is one hourly
   eval against the versions serving traffic. The paper question is in every run. */
const HOURS = 168, LIVE = 120, LIMIT = .9, TOP = 3, COUNTS = 500, PLACES = 100;
const OLD = 2600, PAGES = 3000, LAYOUT = .15, MISCOPY = .004, DEADLINE = 5;
// Pick weeks with identical readings when the alert fires.
const SEEDS = { a: 626, b: 257, c: 750, d: 31 };
const pc = v => +(100 * v).toFixed(1) + "%";
const boxes = n => L(`${n} boxes`, `${n} 箱`);
const paper = L("Paper", "打印纸"), question = L("How many boxes of paper?", "还有多少箱纸？");
const components = {
  parser: L("Parser", "解析器"), chunk: L("Chunk size", "分块大小"),
  model: L("Model M", "模型 M"), prompt: L("Prompt", "提示词模板")
};
const previous = { parser: "A", chunk: 512, model: "r1", prompt: "v1" };
const version = (key, v) => key === "chunk" ? L(`${v} tokens`, `${v} 个 token`) : v;

/* parse and index at build time, then retrieve, render the prompt, generate and
   score. The same function serves the weekly eval and the isolated replays. */
function query(q, cfg, fault) {
  const parsed = q.value - (q.two && cfg.parser === "B" && fault === "a" ? 5 : 0);
  const stored = parsed;
  const cut = q.two && cfg.chunk < q.rowSpan;
  const rank = cut ? TOP + 1 : q.rank;
  const passage = rank <= TOP ? stored : null;
  const units = q.units || (q.two && cfg.prompt === "v2" && fault === "d");
  const slip = q.two && cfg.model === "r2" && fault === "c" ? -2 : q.slip;
  const answer = passage === null ? null : passage + slip;
  const raw = answer === null ? L("No evidence", "未找到依据") : units ? boxes(answer) : String(answer);
  const invalid = answer !== null && !/^\d+$/.test(raw);
  return { parsed, stored, cut, rank, passage, units, answer, raw, invalid,
    correct: !invalid && answer === q.value };
}

function week(k) {
  const R = makeRng(SEEDS[k]), jitter = () => R() + R() + R() - 1.5;
  const next = { parser: "B", chunk: k === "b" ? 128 : previous.chunk, model: "r2", prompt: "v2" };
  const toolAt = 28, tool = x => x < toolAt ? "v1" : "v2";
  const D = { k, next, tool, limit: LIMIT, onset: null, firing: [], trace: [],
    accuracy: [], locations: [], scan: [], digital: [], hit: [], copy: [], format: [], empty: [], latency: [],
    marks: [
      { x: toolAt, kind: "tool", label: L(`Search tool ${tool(toolAt)}`, `检索工具 ${tool(toolAt)}`) },
      { x: 56, kind: "model", label: L(`Model M ${next.model} staged`, `模型 M ${next.model} 待上线`) },
      { x: 79, kind: "prompt", label: L(`Prompt ${next.prompt} staged`, `模板 ${next.prompt} 待上线`) },
      { x: 98, kind: "build", label: L(`Parser ${next.parser} builds J`, `解析器 ${next.parser} 构建 J`) },
      { x: LIVE, kind: "live", label: L(`J, M ${next.model} and prompt ${next.prompt} go live`, `快照 J、模型 M ${next.model} 和模板 ${next.prompt} 上线`) }
    ] };

  // The eval oversamples two-column scans. All questions refer to pages common
  // to I and J. Other rows can be hard to retrieve, copy or format in either build.
  const sheet = { value: 18, two: true, rank: 1, rowSpan: 176, slip: 0, units: false };
  for (let x = 1; x <= HOURS; x++) {
    const live = x >= LIVE, cfg = live ? next : previous;
    const scans = .8 * COUNTS, two = Math.round(.26 * COUNTS + 6 * jitter());
    const times = [];
    let right = 0, hits = 0, copies = 0, invalid = 0, scan = 0, digital = 0;
    for (let i = 0; i < COUNTS; i++) {
      const tricky = i < two;
      const q = i === 0 ? sheet : {
        value: 10 + Math.floor(80 * R()), two: tricky, rowSpan: tricky ? 140 + Math.floor(80 * R()) : 48,
        rank: !tricky && R() < .043 ? TOP + 1 : 1 + Math.floor(TOP * R()),
        slip: R() < MISCOPY ? 1 : 0, units: R() < .004
      };
      const t = query(q, cfg, k);
      if (i === 0) D.trace.push({ q, cfg, snap: live ? "J" : "I", t });
      if (t.parsed !== q.value) { if (i < scans) scan++; else digital++; }
      if (t.passage !== null) hits++;
      if (t.invalid) invalid++;
      else if (t.answer !== t.passage) copies++;
      if (t.correct) right++;
      times.push(1.45 + .52 * jitter());
    }
    let found = 0;
    for (let i = 0; i < PLACES; i++) if (R() < .975) found++; // shelf labels are plain text
    D.accuracy.push(right / COUNTS); D.locations.push(found / PLACES);
    D.scan.push(scan / scans); D.digital.push(digital / (COUNTS - scans));
    D.hit.push(hits / COUNTS); D.empty.push(1 - hits / COUNTS);
    D.copy.push(copies / (hits - invalid)); D.format.push(invalid / hits);
    D.latency.push(pct(times, .95));
    if (right / COUNTS < D.limit) {
      if (D.onset === null) D.onset = x;
      const last = D.firing[D.firing.length - 1];
      if (last && last[1] === x - 1) last[1] = x;
      else D.firing.push([x, x]);
    }
  }
  return D;
}

const replay = (D, r, key) => query(r.q, { ...r.cfg, [key]: previous[key] }, D.k);
const row = n => `${paper} · ${boxes(n)}`;
const count = n => n === null ? L("No match", "未命中") : String(n);
const cells = a => a.map(v => `<td>${v}</td>`).join("");
function table(head, body) {
  return `<div style="overflow-x:auto"><table style="max-width:none"><thead><tr>${head.map(v => `<th>${v}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function inspect(D, x) {
  const r = D.trace[x - 1], { q, cfg, snap, t } = r, id = x === D.onset ? "R" : "R-" + x;
  const staff = L("Staff access", "员工权限"), hit = t.passage !== null;
  const spec = !hit ? L("Abstain if evidence is missing", "没有依据时不作答") :
    t.units ? L("Include the unit", "带上单位") : L("Digits only", "只写数字");
  const indexed = t.cut ? L(`${paper} in one chunk, ${boxes(t.stored)} in the next`, `${paper}和 ${boxes(t.stored)} 分属相邻两块`) : row(t.stored);
  const prompt = hit ? row(t.passage) : L("No matching passage", "没有匹配段落");
  const result = t.correct ? L("Pass", "通过") : t.invalid ? L("Invalid format", "格式错误") :
    hit ? L("Wrong count", "数量错误") : L("Unanswered", "未作答");
  const spans = [
    [L(`Parse · ${cfg.parser}`, `解析 · ${cfg.parser}`), L(`Scan · ${row(q.value)}`, `扫描件 · ${row(q.value)}`), row(t.parsed)],
    [L(`Index · ${snap}`, `建索引 · ${snap}`), L(`${row(t.parsed)} · ${version("chunk", cfg.chunk)} per chunk`, `${row(t.parsed)} · 每块 ${version("chunk", cfg.chunk)}`), indexed],
    [L(`Search · ${D.tool(x)}`, `检索 · ${D.tool(x)}`), L(`${question} · ${snap} · ${staff}`, `${question} · ${snap} · ${staff}`),
      L(`Row rank ${t.rank} · ${prompt}`, `目标行排第 ${t.rank} · ${prompt}`)],
    [L(`Prompt · ${cfg.prompt}`, `模板 · ${cfg.prompt}`), prompt, spec],
    [L(`Model M · ${cfg.model}`, `模型 M · ${cfg.model}`), L(`${prompt} · ${spec}`, `${prompt} · ${spec}`), t.raw],
    [L("Eval", "评测"), L(`Expected “${q.value}” · received “${t.raw}”`, `期望 “${q.value}” · 收到 “${t.raw}”`), result]
  ];
  const first = t.parsed !== q.value ? 0 : !hit ? 2 : t.units ? 3 : !t.correct ? 4 : -1;
  const heading = s => `<tr><td colspan="3" style="font-size:12px;color:var(--ink-2);background:var(--panel)">${s}</td></tr>`;
  let html = table([L("Span", "操作"), L("Input", "输入"), L("Output", "输出")],
    spans.map((s, i) => (i === 0 ? heading(L(`Build record · snapshot ${snap} · two-column scan`, `构建记录 · 快照 ${snap} · 双栏扫描件`)) :
      i === 2 ? heading(L(`Request ${id} · top ${TOP} passages · greedy decoding`, `请求 ${id} · 取前 ${TOP} 个段落 · 贪心解码`)) : "") +
      `<tr${i === first ? ' class="hl"' : ""}>${cells(s)}</tr>`).join(""));
  if (!t.correct) {
    const line = (label, run) => `<tr>${cells([label, run.parsed, run.stored, count(run.passage), run.raw])}</tr>`;
    html += `<details style="margin-top:12px;font-size:13.5px"><summary style="cursor:pointer;color:var(--blue-ink);font-weight:650">${L("Replay this request with one change at a time", "重放这条请求，每次只换一项")}</summary>` +
      `<p>${L("Each run builds a fresh index from the same pages in a test environment. Only the setting in the first column changes. The question, staff access and decoding stay fixed.", "每次都在测试环境用同一批页面重新建索引，只改首列写的那一项。问题、员工权限和解码设置都保持不变。")}</p>` +
      table([L("Change", "改动"), L("Extracted", "解析"), L("Stored", "入库"), L("Passage", "段落"), L("Reply", "回答")],
        line(L("None", "不变"), query(q, cfg, D.k)) + Object.keys(components).filter(key => cfg[key] !== previous[key]).map(key =>
          line(`${components[key]} · ${version(key, previous[key])}`, replay(D, r, key))).join("")) + "</details>";
  }
  return { title: L(`Hour ${x} · Request ${id} · ${question}`, `第 ${x} 小时 · 请求 ${id} · ${question}`), html };
}

const WINDOW = 6;
const atAlert = D => [D.onset - WINDOW, D.onset + WINDOW - 1];
const mean = a => a.reduce((sum, v) => sum + v, 0) / a.length;
function levels(D, key) {
  const [a, b] = atAlert(D), y = D[key];
  return [mean(y.slice(a - 1, D.onset - 1)), mean(y.slice(D.onset - 1, b))];
}

// All readings compare the two halves of the highlighted interval.
function change(panel, text, test, reading) {
  return { panel, text, at: atAlert, read(D) {
    const [a, b] = levels(D, panel);
    return { ok: test(a, b), text: reading(pc(a), pc(b)) };
  } };
}
const steady = (a, b) => Math.abs(a - b) < .03;
const jumps = (a, b) => b - a > .1;
const hitRate = (a, b) => L(`Search found the right row ${a} of the time before and ${b} after.`, `检索命中率告警前为 ${a}，告警后为 ${b}。`);
const copyRate = (a, b) => L(`Counts differed from the passage in ${a} of replies before and ${b} after.`, `回答和段落里的数字不一致，告警前占 ${a}，告警后占 ${b}。`);
const formatRate = (a, b) => L(`Format errors affected ${a} of replies before and ${b} after.`, `格式不合要求的回答，告警前占 ${a}，告警后占 ${b}。`);
const emptyRate = (a, b) => L(`The assistant left ${a} unanswered before and ${b} after.`, `没能作答的占比，告警前为 ${a}，告警后为 ${b}。`);
const hitHolds = change("hit", L("Search still finds the right row as often", "检索命中率保持稳定"), steady, hitRate);
const copyHolds = change("copy", L("The rate of copying errors stays flat", "模型抄错数字的比例保持稳定"), steady, copyRate);
const single = (k, title, color, min = 0, max = .4) => ({
  k, title, fmt: pc, y: { min, max }, series: D => [{ label: title, color, ys: D[k], w: 1.7 }]
});

const DASH = {
  lede: L("Your stock assistant answers questions about uploaded inventory sheets. Several changes went live together, and now it fails the hourly stock test. Each incident shows a separate week, with one step per hour. Hover to line up the panels, split accuracy by question, or click a step to trace the answer about boxes of paper. Which change explains what you see?",
    "库存助手根据上传的库存单回答问题。几项改动一起上线后，每小时跑一次的评测发现，报错库存数量的情况多了。每个事故对应不同的一周，每一步是一小时。悬停可以对齐各面板的时间，按题型拆开看准确率，点任一步可以追踪询问打印纸库存的请求。哪项改动能解释这些现象？"),
  x: { from: 1, to: HOURS, name: L("hour", "小时"), span: (a, b) => L(`Hours ${a}–${b}`, `第 ${a}–${b} 小时`) },
  incidents: Object.keys(SEEDS).map((k, i) => ({ k, name: L(`Incident ${i + 1}`, `事故 ${i + 1}`) })),
  data: week, cause: { a: "parser", b: "index", c: "model", d: "prompt" },
  alert: D => {
    const x = D.onset, a = pc(D.accuracy[x - 2]), b = pc(D.accuracy[x - 1]);
    return L(`<b>StockCountAccuracyLow</b> fired at hour ${x}. Stock count accuracy fell from ${a} to ${b}, below the ${pc(D.limit)} threshold.`,
      `<b>StockCountAccuracyLow</b> 在第 ${x} 小时触发。库存数量题的准确率从 ${a} 降到 ${b}，低于 ${pc(D.limit)} 的告警线。`);
  },
  alertView: D => [D.onset - 26, D.onset + 18],
  marks: {
    tool: ["ink3", L("Search tool", "检索工具")], model: ["blue", components.model],
    prompt: ["amber", components.prompt], build: ["orange", L("Index build", "构建索引")],
    live: ["green", L("Release", "上线")]
  },
  panels: [
    { k: "accuracy", title: L("Hourly eval accuracy (%)", "每小时评测准确率（%）"), wide: true, h: 158, alert: true, fmt: pc, y: { min: .5, max: 1 },
      split: [["stock", L("Counts", "数量")], ["type", L("By question", "按题型")]],
      series(D, s) {
        const series = [{ label: L("Stock count", "库存数量"), color: "blue", ys: D.accuracy, w: 1.8 }];
        if (s === "type") series.push({ label: L("Shelf location", "货架位置"), color: "green", ys: D.locations });
        return series;
      },
      lines: D => [{ y: D.limit, label: L(`Counts below ${pc(D.limit)}`, `数量题低于 ${pc(D.limit)}`) }] },
    { k: "scan", title: L("Extraction errors (%)", "数量提取错误率（%）"), fmt: pc, y: { min: 0, max: .45 },
      series: D => [{ label: L("Scans", "扫描件"), color: "red", ys: D.scan, w: 1.9 },
        { label: L("Digital sheets", "电子表格"), color: "ink2", ys: D.digital, dash: true }] },
    single("hit", L(`Retrieval hit@${TOP} (%)`, `检索命中率 hit@${TOP}（%）`), "blue", .5, 1),
    single("copy", L("Count differs from passage (%)", "回答与段落数字不符（%）"), "red"),
    single("format", L("Invalid answer format (%)", "回答格式错误率（%）"), "red"),
    single("empty", L("Unanswered questions (%)", "未作答比例（%）"), "red"),
    { k: "latency", title: L("Request latency p95 (s)", "请求耗时 p95（秒）"), fmt: v => v.toFixed(1), y: { min: 0, max: DEADLINE + 1 },
      series: D => [{ label: L("Latency", "耗时"), color: "ink2", ys: D.latency }],
      lines: () => [{ y: DEADLINE, label: L(`Timeout at ${DEADLINE} s`, `${DEADLINE} 秒超时`) }] }
  ],
  inspect, inspectCap: L("Request trace and linked index build", "请求 trace 和关联的索引构建记录"),
  inspectHint: L("Click a point in the red band to open a failed request and its replays. Click before the release to see the same question when it passed.",
    "点红色区域内的任一点，查看失败请求和重放结果。点上线前的时间，可以对照同一题答对时的记录。"),
  hypotheses: [
    { k: "model", name: L("The new model copies counts incorrectly", "新模型抄错了段落里的数量"), checks: [
      change("copy", L("More replies give a different number from the passage", "回答和段落里的数字对不上的情况变多"), jumps, copyRate),
      change("format", L("The scorer can still read the replies", "评测程序仍能正常读出数字"), steady, formatRate)
    ] },
    { k: "parser", name: L("The parser misreads scanned tables", "解析器读错了扫描表格"), checks: [
      { panel: "scan", text: L("Extraction errors rise on scans alone", "只有扫描件的提取错误率上升"), at: atAlert,
        read(D) {
          const [a, b] = levels(D, "scan"), [c, d] = levels(D, "digital");
          return { ok: jumps(a, b) && steady(c, d), text: a === b && b === c && c === d
            ? L(`Extraction errors stayed at ${pc(b)} for both types of sheet.`, `扫描件和电子表格的提取错误率都保持在 ${pc(b)}。`)
            : L(`Errors on scans rose from ${pc(a)} to ${pc(b)}. Digital sheets stayed at ${pc(d)}.`,
              `扫描件的提取错误率从 ${pc(a)} 升到 ${pc(b)}，电子表格保持在 ${pc(d)}。`) };
        } },
      copyHolds
    ] },
    { k: "index", name: L("Shorter chunks push the right row out of the results", "索引分块变短，检索漏掉了目标行"), checks: [
      change("hit", L(`Fewer searches find the row in the top ${TOP}`, `前 ${TOP} 个结果里命中目标行的比例下降`), (a, b) => jumps(b, a), hitRate),
      change("empty", L("More questions go unanswered", "答不上来的问题变多"), jumps, emptyRate)
    ] },
    { k: "prompt", name: L("The prompt asks for a format the scorer rejects", "模板要求的回答格式不符合评分规则"), checks: [
      change("format", L("More replies fail the format check", "更多回答没通过格式检查"), jumps, formatRate),
      hitHolds
    ] },
    { k: "timeout", name: L("Requests across the service are timing out", "整个服务都在大量超时"), checks: [
      { panel: "latency", text: L("Request latency at p95 reaches the timeout", "请求耗时 p95 触及超时线"), at: atAlert,
        read(D) {
          const [, b] = levels(D, "latency");
          return { ok: b >= DEADLINE, text: L(`After the alert, p95 averaged ${b.toFixed(1)} s against a ${DEADLINE} s timeout.`,
            `告警后 p95 平均为 ${b.toFixed(1)} 秒，超时线为 ${DEADLINE} 秒。`) };
        } },
      { panel: "accuracy", split: "type", text: L("Accuracy drops on shelf questions too", "货架位置题的准确率也下降"), at: atAlert,
        read(D) {
          const [a, b] = levels(D, "locations");
          return { ok: jumps(b, a), text: L(`Shelf accuracy was ${pc(a)} before and ${pc(b)} after.`, `货架位置题的准确率告警前为 ${pc(a)}，告警后为 ${pc(b)}。`) };
        } }
    ] }
  ],
  solved(D) {
    const r = D.trace[D.onset - 1], { t, q, cfg } = r, x = D.onset;
    const normal = key => pc(levels(D, key)[0]), after = key => pc(levels(D, key)[1]);
    const key = { a: "parser", b: "chunk", c: "model", d: "prompt" }[D.k];
    const fixed = replay(D, r, key);
    const recovery = L(`Stock accuracy should return to about ${normal("accuracy")}.`, `库存数量题的准确率应回到 ${normal("accuracy")} 左右。`);
    const reason = {
      a: L(`For request R, model M copied ${boxes(t.answer)} straight from the passage. The first error came when parser ${cfg.parser} read ${q.value} as ${t.parsed} while building snapshot ${r.snap}. Changing only the parser to ${previous.parser} in a fresh build restored ${fixed.parsed} in the text and ${fixed.answer} in the answer. Switching parsers leaves the old rows in place, so rebuild them and test with staff access before moving traffic. Verify the new snapshot in the trace. Scan errors should fall from ${after("scan")} to ${normal("scan")}.`,
        `请求 R 回答 ${boxes(t.answer)}，因为检索到的段落写的就是 ${boxes(t.passage)}。构建快照 ${r.snap} 时，解析器 ${cfg.parser} 把扫描件上的 ${q.value} 读成了 ${t.parsed}。只把解析器换成 ${previous.parser} 重建索引，提取结果就变回 ${fixed.parsed}，回答也变回 ${fixed.answer}。换解析器不会改写已有条目，要重建受影响的行，用员工权限验证后再切流量，并从 trace 确认请求用上了新快照。扫描件提取错误率应从 ${after("scan")} 降回 ${normal("scan")}。`),
      b: L(`At ${cfg.chunk} tokens per chunk, the index split the item from its count. The row still held ${t.stored}, but it ranked ${t.rank} and search returned only the top ${TOP}. Changing only the chunk size back to ${previous.chunk} tokens brought back ${boxes(fixed.passage)}. Keep each row together when you rebuild and verify it with staff access. Hit@${TOP} should rise from ${after("hit")} to ${normal("hit")}.`,
        `每块缩到 ${cfg.chunk} 个 token 后，品名和数量被拆开了。索引里仍存着 ${t.stored}，但目标行只排第 ${t.rank}，检索只取前 ${TOP} 段。只把分块大小改回 ${previous.chunk} 个 token 重建，就能查到 ${boxes(fixed.passage)}。重建时把整行放在同一块里，再用员工权限验证。命中率应从 ${after("hit")} 回升到 ${normal("hit")}。`),
      c: L(`The passage gave model M ${cfg.model} the right count, ${t.passage}, but it answered ${t.answer}. Replaying the same prompt with ${previous.model} alone gave ${fixed.answer}. Restore ${previous.model} and test whether each release copies counts from two-column sheets correctly. Disagreements should fall from ${after("copy")} to ${normal("copy")}.`,
        `传给模型 M ${cfg.model} 的段落写着 ${t.passage}，回答却是 ${t.answer}。同一份 prompt 只换回 ${previous.model}，结果就是 ${fixed.answer}。先恢复 ${previous.model}，以后每次发版都用双栏库存单测试模型能否抄对数量。回答与段落数字不符的比例应从 ${after("copy")} 降回 ${normal("copy")}。`),
      d: L(`At hour ${x}, prompt ${cfg.prompt} asked for units on two-column sheets. The scorer expects digits alone, so it rejected “${t.raw}”. Replaying with only ${previous.prompt} restored gave “${fixed.raw}”. Restore the digits-only instruction and test replies with the production scorer. Format errors should fall from ${after("format")} to ${normal("format")}.`,
        `第 ${x} 小时上线的模板 ${cfg.prompt} 要求双栏库存单的回答带单位。评分程序只收纯数字，所以把“${t.raw}”判错了。只换回模板 ${previous.prompt} 重放，输出就是“${fixed.raw}”。恢复只写数字的指令，用线上评分程序验证。格式错误率应从 ${after("format")} 降回 ${normal("format")}。`)
    };
    return reason[D.k] + L(" ", "") + recovery;
  },
  how: [
    [L("What counts as correct", "怎样才算答对"), L("The stock test expects the exact count in digits. A wrong number, a reply with extra words and a missing answer all lower accuracy. Split by question to see whether shelf locations also got harder.",
      "库存数量题只接受与原单一致的纯数字。数字错、多写了字、没有作答，都会拉低准确率。按题型拆开，就能看出货架位置题有没有一起变差。")],
    [L("When a change reaches users", "变更何时生效"), L(`A build can finish hours before traffic moves. The snapshot ID tells you which build supplied the passage. Checks use the average over ${WINDOW} hours before the alert and the next ${WINDOW} hours starting when it fired.`,
      `建完索引可能还要等几小时才切流量。看请求里的快照 ID，才能确定段落来自哪次构建。核对时取告警前 ${WINDOW} 小时和从触发当小时算起的 ${WINDOW} 小时，分别看均值。`)],
    [L("What search found", "检索命中了什么"), L(`Hit@${TOP} measures how often the expected row appears in the first ${TOP} results. It checks the row ID. To check its contents, compare the extracted count with the same revision of the sheet.`,
      `hit@${TOP} 看前 ${TOP} 个结果里有没有目标行，核对的是行 ID。要知道内容对不对，还得拿提取的数量和同一版原单对照。`)],
    [L("What the model saw", "模型看到了什么"), L("Open a request to see the passage that went into its prompt. The disagreement panel compares valid numeric replies with that passage, so a faithful copy can still fail the stock test.",
      "点开请求就能看到放进 prompt 的段落。数字不符的面板只比较格式合规的回答和这段原文，所以模型一字不差地照抄，也可能答错库存数量。")],
    [L("Which replies got scored", "哪些回答能读出数字"), L("The format panel covers replies that gave an answer. When there's no answer, look at search and latency together. A request can finish quickly even if it found no evidence.",
      "格式错误率只统计给出了答案的请求。没答上来时，把检索命中率和耗时放在一起看。即使没找到依据，请求也可能很快结束。")],
    [L("How to isolate a change", "怎样单独验证一次变更"), L("A full rollback can change which pages are available. Replay the failed request with the same access rules and change one setting per run. A fresh index keeps old rows from carrying over.",
      "整体回滚可能连能查到哪些页面都变了。重放失败请求时沿用原权限，每次只改一项。每次重新建索引，就不会混入上一次留下的行。")]
  ],
  fine: L(`Simulated case. Each week tests a separate release. Snapshot I has ${OLD} sheets and J has ${PAGES}. Each hour the test asks ${COUNTS} count questions and ${PLACES} shelf questions on pages both snapshots contain. Two-column layouts make up ${pc(LAYOUT)} of scans and appear more often in the test. The model normally miscopies about ${pc(MISCOPY)} of counts. Search uses a simulated rank, and latency leaves out queues and retries.`,
    `模拟案例。每周对应一次独立发版。快照 I 有 ${OLD} 张库存单，J 有 ${PAGES} 张。每小时从两份快照共有的页面中抽取 ${COUNTS} 道数量题和 ${PLACES} 道货架位置题。双栏排版占扫描件的 ${pc(LAYOUT)}，评测时提高了这类样本的占比。模型平时约有 ${pc(MISCOPY)} 的概率抄错数字。检索排名为模拟值，耗时不含排队和重试。`)
};

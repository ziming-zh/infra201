/* The episode's fixed manifest. Plan every edit against the same staged build.
   Counts are rows. Worker seconds use the original lab's illustrative rates. */
const BENCH = (() => {
  const config = {
    layout: [
      ["A1", "A2", "B1"], ["B2", "C1", "F1"],
      ["C2", "D1", "F2"], ["D2", "E1", "E2"]
    ],
    receipt: "E2", table: "F2", remove: "D",
    file: 4, hit: .02, parse: { text: .4, receipt: 1.2, table: 1.6 }
  };
  const { layout, receipt, table, remove } = config;
  const ids = layout.flat(), docs = Array.from(new Set(ids.map(id => id[0]))).sort();
  const E = receipt[0], F = table[0];
  const kind = d => d === E ? "receipt" : d === F ? "table" : "text";
  const kinds = {
    text: { label: L("Text", "文本"), color: "blue" },
    receipt: { label: L("Receipt", "收据"), color: "green" },
    table: { label: L("Table", "表格"), color: "amber" }
  };
  const formats = {
    keep: { label: L("Keep", "保留"), pattern: "solid" },
    drop: { label: L("Delete", "删除"), pattern: "dots" },
    old: { label: L("Old", "旧版"), pattern: "dots" },
    new: { label: L("New", "新版"), pattern: "hatch" }
  };
  const count = n => L(n === 1 ? `${n} row` : `${n} rows`, `${n} 行`);
  const seconds = n => L(`${+n.toFixed(2)} s`, `${+n.toFixed(2)} 秒`);
  const list = a => a.join(L(", ", "、"));
  const pair = a => a.join(L(" and ", "、"));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ratio = (n, d) => `${n} / ${d}`;
  const mask = row => `[${row.mask.join(" ")}]`;
  const parts = docs.map(id => {
    const rows = ids.filter(x => x[0] === id);
    const choices = id === remove ? ["keep", "drop"] : kind(id) === "text" ? ["keep"] : ["old", "new"];
    const why = id === remove
      ? L("Deleting this document leaves its slots empty so the other rows keep their addresses.",
          "删除这份文档后，原来的位置留空，其他行不用挪动。")
      : id === E ? L("The receipt parser decides where the answer starts on each line item.",
          "收据解析器决定每条明细从哪里开始算作答案。")
      : id === F ? L("Both rows record the table parser version, even if only one mask changes.",
          "即使只有一行的掩码变了，两行都要记录表格解析器的版本。")
      : L("This document uses a separate text parser and stays in every build.",
          "这份文档走独立的文本解析器，每次构建都保留。");
    return { id, label: L(`${id} · ${kinds[kind(id)].label}`, `${id} · ${kinds[kind(id)].label}`),
      kind: kind(id), choices, shape: rows.join(" · "), rows, why };
  });
  const staged = Object.fromEntries(parts.map(p => [p.id, p.kind === "text" ? "keep" : "new"]));
  const original = { ...staged, [E]: "old", [F]: "old" };
  const fix = { ...staged, [F]: "old" };
  const recipes = [
    { label: L("Staged build", "待发布版本"), set: staged },
    { label: L("Old parser on both", "都用旧版解析器"), set: original },
    { label: L("Change table parser only", "只改表格解析器"), set: fix },
    { label: L(`Delete ${remove} only`, `只删 ${remove}`), set: { ...staged, [remove]: "drop" } },
    { label: L(`Fix table + delete ${remove}`, `修表格并删除 ${remove}`), set: { ...fix, [remove]: "drop" } }
  ];
  const devices = [
    { label: L("ID + parser version", "ID + 解析器版本"), versioned: true },
    { label: L("ID only", "只用 ID"), versioned: false }
  ];

  function parse(id, state) {
    const parser = state[id[0]];
    if (parser === "drop") throw Error("blocked input");
    const bad = (id === receipt && parser === "old") || (id === table && parser === "new");
    return { id, source: "r", parser: parser === "keep" ? "text" : parser, tokenizer: "fixed",
      tokens: [id.charCodeAt(0), Number(id[1])], mask: [0, bad ? 0 : 1] };
  }
  const snapshot = layout.map(file => file.map(id => parse(id, staged)));
  const cached = snapshot.flat().find(row => row.id === table);
  const allowed = (id, state) => state[id[0]] !== "drop";
  const passes = r => r.mask.some(Boolean);
  function audit(files) {
    const rows = files.flat();
    const bySource = {};
    for (const k of Object.keys(kinds)) {
      const group = rows.filter(r => kind(r.id[0]) === k);
      bySource[k] = group.filter(passes).length;
    }
    return { bySource, n: rows.length, good: rows.filter(passes).length,
      failed: rows.filter(r => !passes(r)).map(r => r.id),
      e: rows.find(r => r.id === receipt), f: rows.find(r => r.id === table) };
  }
  const before = audit(layout.map(file => file.map(id => parse(id, original))));

  // Each file is a single job, even if more than one edge reaches it.
  function build(state, plan, full, device) {
    let work = 0, hits = 0, writes = 0;
    const files = plan.map(({ changes }, i) => {
      if (!full && !changes.length) return snapshot[i];
      work += config.file;
      writes++;
      return layout[i].filter(id => allowed(id, state)).map(id => {
        if (!full && id === cached.id && (!device.versioned || cached.parser === state[id[0]])) {
          work += config.hit;
          hits++;
          return cached;
        }
        work += config.parse[kind(id[0])];
        return parse(id, state);
      });
    });
    return { files, writes, hits, work: +work.toFixed(2), ...audit(files) };
  }
  function measure(run, clean, full) {
    const { files, n, good, failed, writes, work, bySource, e, f } = run;
    const diff = files.flatMap((file, i) => file.filter((row, j) => !same(row, clean.files[i][j])).map(r => r.id));
    const matches = n - diff.length;
    const fits = same(files, clean.files) && good === n;
    const point = {
      label: full ? L("Clean replay", "全量重跑") : L("Incremental build", "增量重建"),
      detail: L(`${writes} of ${layout.length} files written · ${seconds(work)}`, `写入 ${writes} / ${layout.length} 个文件 · ${seconds(work)}`)
    };
    const result = diff.length
      ? L(`The cache returned ${list(diff)} with mask ${mask(f)}. Replay gives ${mask(clean.f)}, so include the parser version in the key.`,
          `缓存返回的 ${list(diff)} 掩码是 ${mask(f)}，全量重跑得到 ${mask(clean.f)}。缓存键里要带上解析器版本。`)
      : failed.length
      ? L(`The mask skips the answer on ${list(failed)}, so only ${good} of ${n} rows contribute to the loss.`,
          `${list(failed)} 的掩码跳过了答案，${n} 行里只有 ${good} 行能学到答案。`)
      : full
      ? L(`After replay, the mask scores an answer on each of the ${n} allowed rows.`,
          `把允许使用的 ${n} 行全部重新解析，每行都至少有一个答案 token 参与计算 loss。`)
      : L(`All ${matches} rows match replay. Reusing ${layout.length - writes} files saves ${seconds(clean.work - work)} of worker time.`,
          `${matches} 行都与全量重跑一致。复用 ${layout.length - writes} 个文件，少花 ${seconds(clean.work - work)} 的 worker 时间。`);
    return { ...run, diff, matches, point, reads: bySource, total: good, duration: matches, fits,
      view: {
        headline: ratio(good, n), estimate: ratio(matches, clean.n),
        breakdown: Object.keys(kinds).map(k => [k, String(bySource[k])]),
        formula: L(`Masks · ${e.id} ${mask(e)} · ${f.id} ${mask(f)}`, `掩码 · ${e.id} ${mask(e)} · ${f.id} ${mask(f)}`),
        fit: diff.length ? L(`Mismatch on ${list(diff)}`, `${list(diff)} 与全量结果不一致`)
          : failed.length ? L(`No answer on ${list(failed)}`, `${list(failed)} 没有答案`)
          : L("All answers pass", "答案检查全部通过"), result
      } };
  }
  function model(state, device) {
    const sizes = {}, details = {};
    const plan = layout.map((file, i) => ({ shard: i + 1,
      changes: file.filter(id => state[id[0]] !== staged[id[0]]) }));
    const clean = build(state, plan, true, devices[device]);
    const inc = build(state, plan, false, devices[device]);
    const rows = [measure(inc, clean, false), measure(clean, clean, true)];
    const owners = d => plan.filter(p => p.changes.some(id => id[0] === d)).map(p => p.shard);
    const changed = plan.filter(p => p.changes.length).map(p => p.shard);
    const reused = plan.filter(p => !p.changes.length).map(p => p.shard);
    const both = owners(F).filter(n => owners(remove).includes(n));
    for (const p of parts) {
      sizes[p.id] = p.rows.filter(id => allowed(id, state)).length;
      const files = layout.flatMap((file, i) => file.some(id => id[0] === p.id) ? [i + 1] : []);
      details[p.id] = L(`${count(sizes[p.id])} · shard IDs ${list(files)}`, `${count(sizes[p.id])} · 分片编号 ${list(files)}`);
    }
    return { sizes, details, stores: [], rows, plan, changed, reused, both, repair: owners(F), deletion: owners(remove),
      summary: L(`${count(inc.n)} · ${changed.length} files to rebuild · ${reused.length} to reuse`,
        `${count(inc.n)} · 重建 ${changed.length} 个文件，复用 ${reused.length} 个`) };
  }

  const presets = [
    { k: L("File dependencies", "文件依赖"), q: L("Which files need a rewrite?", "哪些文件要重写？"),
      ask: L(`Starting from the new parser, you switch ${F} back to the old parser and delete ${remove}. How many distinct shards need rebuilding?`,
        `从新版出发，把表格 ${F} 换回旧版解析器，同时删除 ${remove}。一共要重建几个不同的分片？`),
      choices: [layout.length - 2, layout.length - 1, layout.length].map(n => L(`${n} shards`, `${n} 个分片`)),
      answer: 1, recipe: 4, device: 0,
      says: L("One file needs both changes.", "有一个分片涉及两项改动。"),
      explain: m => L(`Table ${F} feeds shards ${pair(m.repair)}, while ${remove} feeds shards ${pair(m.deletion)}. Shard ${list(m.both)} only needs one rewrite, so you write ${m.changed.length} files and reuse shard ${list(m.reused)}. All ${m.rows[0].matches} rows match replay.`,
        `${F} 影响分片 ${list(m.repair)}，${remove} 影响分片 ${list(m.deletion)}。分片 ${list(m.both)} 一次就能改完，共重写 ${m.changed.length} 片，分片 ${list(m.reused)} 原样复用。${m.rows[0].matches} 行都和全量重跑一致。`),
      check: m => same(m.repair, [2, 3]) && same(m.deletion, [3, 4]) && same(m.both, [3]) &&
        same(m.changed, [2, 3, 4]) && same(m.reused, [1]) && m.rows[0].writes === 3 &&
        m.rows[0].files[0] === snapshot[0] && m.rows[0].work === 18.8 && m.rows[1].work === 24 &&
        same(m.plan[2].changes, ["D1", "F2"]) && same(m.plan[1].changes, ["F1"]) &&
        same(m.plan[3].changes, ["D2"]) && m.rows[1].writes === 4 &&
        m.rows.every(r => r.fits && r.n === 10 && r.matches === 10 && r.good === 10 &&
          r.files.flat().every(row => row.id[0] !== remove && (row.id[0] !== F || row.parser === "old"))) },
    { k: L("Parser rollout", "解析器升级"), q: L("Did the same answers pass?", "通过检查的还是原来那些答案吗？"),
      ask: L(`Before deletion, both versions pass ${before.good} of ${before.n} rows. All ${before.bySource.text} text rows still pass and the new parser now scores both receipt rows. How many table rows still pass?`,
        `删除前，两版解析器都是 ${before.n} 行里通过 ${before.good} 行。文本的 ${before.bySource.text} 行全都通过，新版还让收据的两行都通过了。表格有几行能通过？`),
      choices: Array.from({ length: before.bySource.table + 1 }, (_, i) => count(i)), answer: 1, recipe: 0, device: 0,
      says: L("The total hides a regression.", "总数没变，表格却退步了。"),
      explain: m => {
        const r = m.rows[0], a = before.bySource, b = r.bySource;
        return L(`Both versions pass ${ratio(r.good, r.n)}. Receipts go from ${a.receipt} to ${b.receipt}, but tables fall from ${a.table} to ${b.table}. On ${table}, “Tuesday” moves into the prompt and the mask changes from ${mask(before.f)} to ${mask(r.f)}.`,
          `两版都通过了 ${ratio(r.good, r.n)}。收据从 ${a.receipt} 行升到 ${b.receipt} 行，表格却从 ${a.table} 行降到 ${b.table} 行。${table} 的“星期二”被划进提示词，掩码从 ${mask(before.f)} 变成了 ${mask(r.f)}。`);
      },
      check: m => before.n === 12 && before.good === 11 && same(before.failed, ["E2"]) &&
        before.bySource.text === 8 && before.bySource.receipt === 1 && before.bySource.table === 2 && same(before.f.mask, [0, 1]) &&
        m.rows.every(r => r.n === 12 && r.good === 11 && r.matches === 12 && !r.fits &&
          same(r.failed, ["F2"]) && r.bySource.text === 8 && r.bySource.receipt === 2 && r.bySource.table === 1 && same(r.f.mask, [0, 0])) },
    { k: L("Cache key", "缓存键"), q: L("Can you trust the row count?", "行数对了就能发布吗？"),
      ask: L(`After the table fix and deletion, the cache still holds the staged copy of ${table}. If it looks up rows by ID alone, what will a clean replay find?`,
        `修表格、删文档后，缓存里还有待发布版本的 ${table}。如果只按 ID 查缓存，全量重跑会发现什么？`),
      choices: [L("A missing row", "少了一行"), L("An exact match", "逐行一致"), L("A stale mask", "掩码过期")],
      answer: 2, recipe: 4, device: 1,
      says: L("The counts agree, but the mask is stale.", "行数相同，掩码却过期了。"),
      explain: m => {
        const [a, b] = m.rows;
        return L(`Both builds produce ${count(a.n)}. Only ${a.matches} match because ${table} still has ${mask(a.f)} instead of ${mask(b.f)}. Adding the parser version to the cache key makes all ${b.n} match.`,
          `两边都产出 ${count(a.n)}，却只有 ${a.matches} 行一致。${table} 还在用 ${mask(a.f)}，重跑得到的是 ${mask(b.f)}。把解析器版本加进缓存键，${b.n} 行就都对上了。`);
      },
      check: m => {
        const [a, b] = m.rows, corrected = model(recipes[4].set, 0).rows[0];
        return a.n === 10 && b.n === 10 && b.matches === 10 && b.fits && a.matches === 9 && a.good === 9 && !a.fits &&
          a.hits === 1 && a.work === 17.22 && same(a.diff, ["F2"]) && same(a.f.mask, [0, 0]) &&
          same(b.f.mask, [0, 1]) && same(a.f.tokens, b.f.tokens) && a.f.parser !== b.f.parser &&
          corrected.hits === 0 && corrected.matches === 10 && corrected.fits && same(corrected.files, b.files);
      } }
  ];

  // The shell provides a single extra figure. Keep it beside its input controls.
  // All coordinates share the slot grid. The SVG has no text to scale on phones.
  function extra(el, { view }) {
    if (!el.firstChild) {
      const where = document.createElement("div");
      where.className = "where";
      where.setAttribute("role", "group");
      where.setAttribute("aria-label", L("Where this sits", "所在环节"));
      MAP.forEach(({ id, label }, i) => {
        const node = document.createElement("span");
        if (HERE.includes(id)) node.className = "here";
        node.textContent = label;
        if (i) where.append("→");
        where.append(node);
      });
      document.getElementById("lede").after(where);
      document.getElementById("map").after(el);
      el.setAttribute("role", "group");
      el.setAttribute("aria-labelledby", "mapTitle");
      el.innerHTML = `<style>
        .where{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 18px;color:var(--ink-3);font-size:12.5px}
        .where span{border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper)}
        .where .here{border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650}
        /* Align the input cards with their edges. Repeat the letters when the cards wrap. */
        @media(min-width:681px){
          #map:has(+ #extra){grid-template-columns:repeat(var(--count),minmax(0,1fr));margin-bottom:0}
          #extra .band.sources{display:none}
        }
        @media(max-width:680px){#map:has(+ #extra){grid-template-columns:repeat(3,minmax(0,1fr))}}
        #extra{margin:0 0 12px;text-align:center;font:600 12px/1.5 ui-monospace,Menlo,monospace}
        #extra .band{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
        #extra svg{display:block;width:100%;height:54px}
        #extra .band span{border-radius:4px;margin:0 1px;padding:3px 0;overflow-wrap:anywhere;background:var(--panel);color:var(--ink-2)}
        #extra .band .edit{background:var(--orange-soft);color:var(--orange-ink);font-weight:750}
        #extra .band .gone{text-decoration:line-through;border:1px dashed var(--orange);padding:2px 0}
        #extra .band .bad{color:var(--red-ink);box-shadow:inset 0 0 0 1.5px var(--red)}
        #extra .files span{margin-top:3px;border-top:3px solid var(--blue);color:var(--blue-ink);background:var(--blue-soft)}
        #extra .files .edit{border-color:var(--orange)}
        #extra .files b{display:block}
        #extra .guide{margin:8px 0 0;font:500 13px/1.5 Inter,system-ui,sans-serif;text-align:left}
        .blind #extra{filter:grayscale(1)}
        @media(max-width:650px){#extra{font-size:11px}#extra svg{height:42px}}
      </style><div class="band sources"></div><svg viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true"></svg>
      <div class="band"></div><div class="band files"></div><p class="guide" aria-live="polite"></p>`;
    }
    const [sources, slots, files] = el.querySelectorAll(".band");
    const [inc] = view.rows;
    const changed = view.plan.flatMap(p => p.changes);
    const touched = d => changed.some(id => id[0] === d);
    const cell = (text, edit, more = "", description = "") => {
      const aria = description ? `role="img" aria-label="${description}"` : "";
      return `<span class="${edit ? "edit" : ""} ${more}" ${aria}>${text}</span>`;
    };
    sources.innerHTML = docs.map(d => cell(d, touched(d))).join("");
    // Draw the selected paths last so a crossing never hides an edit.
    const lines = ids.map((id, i) => {
      const x = 1200 * (docs.indexOf(id[0]) + .5) / docs.length, y = 1200 * (i + .5) / ids.length;
      const on = changed.includes(id);
      return { on, path: `<path d="M${x} 0 C${x} 30 ${y} 30 ${y} 60" vector-effect="non-scaling-stroke"
        fill="none" stroke="var(--${on ? "orange" : "line-2"})" stroke-width="${on ? 2.5 : 1.25}"/>` };
    });
    el.querySelector("svg").innerHTML = lines.sort((a, b) => a.on - b.on).map(l => l.path).join("");
    slots.innerHTML = ids.map(id => cell(id, changed.includes(id),
      !view.sizes[id[0]] ? "gone" : inc.failed.includes(id) ? "bad" : "")).join("");
    files.innerHTML = view.plan.map(({ shard, changes }) => {
      const action = changes.length ? L("Rebuild", "重建") : L("Reuse", "复用");
      const label = L(`Shard ${shard}`, `分片 ${shard}`);
      const description = L(`${label} holds slots ${list(layout[shard - 1])}. ${action}.`,
        `${label} 的位置对应 ${list(layout[shard - 1])}。${action}。`);
      return cell(`${label}<b>${action}</b>`, changes.length, "", description);
    }).join("");
    const status = changed.length
      ? L(`Changes to ${list(changed)} reach ${view.changed.length} of ${layout.length} files.`,
          `${list(changed)} 的改动影响了 ${layout.length} 个文件中的 ${view.changed.length} 个。`)
      : L(`No inputs changed, so all ${layout.length} files can stay in place.`, `输入没变，${layout.length} 个文件都能原样保留。`);
    const error = inc.failed.length ? L(` Red outlines mark missing answers on ${list(inc.failed)}.`, ` 红框标出的 ${list(inc.failed)} 没有答案。`) : "";
    el.querySelector("p").textContent = status + error;
  }

  const example = model(recipes[4].set, 0);
  const [partial, replay] = example.rows;
  const matchTitle = L("Rows matching replay", "与重跑一致的行");
  return {
    config, parts, kinds, formats, devices, recipes, presets, model, extra,
    groups: [ [L("Receipt and table parsers", "收据和表格解析器"), [E, F]] ],
    bytes: count, time: count, laneValue: seconds,
    limits: { part: Math.max(...parts.map(p => p.rows.length)), store: ids.length, total: ids.length, duration: ids.length },
    lede: L(`You’re reviewing a training set before release. The new parser changed where answers start, and a request to delete ${remove} just came in. Pick a parser for ${E} or ${F}, or remove ${remove}, then follow the affected rows to their files. Change the cache key to test whether the result matches a clean replay.`,
      `训练集即将发布。新版解析器改了答案的起点，这时又收到了删除 ${remove} 的请求。点收据 ${E} 或表格 ${F} 切换解析器，也可以删掉 ${remove}，顺着连线看哪些文件受影响。缓存键决定了重建时会不会读回旧行。`),
    mapTitle: L("Which shards depend on each document?", "每份文档会影响哪些分片？"),
    guide: L(`Each block counts rows. The staged build uses the new parser for ${E} and ${F}. Orange paths lead to files that need a rewrite. Blue labels mark files you can reuse.`,
      `色块大小表示行数。待发布版本的 ${E} 和 ${F} 都用新版解析器。橙色连线指向要重建的文件，蓝色标签表示可以复用。`),
    storeTitle: L("Rows in the output", "输出行数"), common: L("By document", "按文档排列"),
    hint: L(`Each row keeps its slot. A crossed-out ID marks the hole left by deleting ${remove}.`,
      `每行的位置固定。删掉 ${remove} 后，划线的 ID 表示空位。`),
    budgetTitle: L("Does the rebuild match a clean replay?", "重建结果和全量重跑一致吗？"),
    budgetHint: L(`Only the incremental build checks the cache, which holds ${table} from the staged build. A row passes if its mask scores an answer. Replay checks whether the entire row matches.`,
      `只有增量重建会查缓存，里面存着待发布版本的 ${table}。掩码给答案计分，这一行才通过答案检查。和全量重跑比对时，还要核对整行内容。`),
    mode: L("Cache key", "缓存键"), cost: L("Rows with answers", "有答案的行"),
    duration: matchTitle, hypothetical: matchTitle,
    worked: [
      L(`How much work does reusing shard ${list(example.reused)} save?`, `复用分片 ${list(example.reused)} 能省多少时间？`),
      L(`With the table fix, deletion and versioned cache, the incremental build takes ${seconds(partial.work)}. The untouched file holds ${count(layout[example.reused[0] - 1].length)} of text. Replaying it adds ${seconds(config.file)} for the file plus ${seconds(config.parse.text)} per row, bringing the total to ${seconds(replay.work)}. Reuse saves ${seconds(replay.work - partial.work)} on the build itself. Running both for verification costs ${seconds(partial.work + replay.work)}.`,
        `修表格、删文档，缓存键带版本时，增量重建要 ${seconds(partial.work)}。没改动的文件里有 ${count(layout[example.reused[0] - 1].length)}文本。重跑这个文件要花 ${seconds(config.file)} 读写，每行再花 ${seconds(config.parse.text)} 解析，全量共需 ${seconds(replay.work)}。单看构建，复用省了 ${seconds(replay.work - partial.work)}。如果两边都跑一遍做验收，共需 ${seconds(partial.work + replay.work)}。`)
    ],
    how: [
      [L("Check answers by source", "分来源检查答案"), L(`A mask tells training which tokens to score. If the parser treats “Tuesday” as part of the question, ${table} loses its answer. A gain on ${receipt} can hide that loss in the total.`,
        `掩码决定哪些 token 要算 loss。如果解析器把“星期二”也算进问题，${table} 就没有答案了。只看总数，${receipt} 的改善会掩盖这次退步。`)],
      [L("Follow the parser version", "追踪解析器版本"), L(`Switching the table parser changes the version recorded on ${list(parts.find(p => p.id === F).rows)}. Even a row whose mask stayed the same needs a fresh record.`,
        `切换表格解析器后，${list(parts.find(p => p.id === F).rows)} 记录的版本都要更新。即使掩码没变，也得重新生成这一行。`)],
      [L("Combine the file lists", "合并文件清单"), L(`Block reads of ${remove} immediately, including from older builds. Add its files to the repair list and write each file once. Track removal of other copies separately.`,
        `收到删除请求就要拦截对 ${remove} 的读取，旧版本也不例外。把涉及的文件并入修复清单，每个文件只重写一次。其他副本的清理要单独跟进。`)],
      [L("Compare in slot order", "按位置逐行核对"), L("A clean replay uses only allowed sources and bypasses the cache. Compare IDs and tokens in order, then check the masks and recorded versions. A parser bug can show up in both builds.",
        "全量重跑只读允许使用的来源，绕过缓存。按顺序核对 ID 和 token，再比对掩码和版本记录。解析器本身的错误可能在两边同时出现。")]
    ],
    fine: [
      L(`This is the episode’s synthetic example. Its ${docs.length} documents produce ${count(ids.length)} in ${layout.length} independent files. Source revisions and the tokenizer stay fixed. Repacking rows across files would change the dependencies.`,
        `沿用本集的模拟数据，${docs.length} 份文档产出 ${count(ids.length)}，分存在 ${layout.length} 个独立文件里。源文件版本和 tokenizer 固定。如果跨文件重新打包，依赖关系也会变。`),
      L(`Worker time uses the original simulation’s assumptions. Reading and writing a file costs ${seconds(config.file)}. Parsing a row costs ${seconds(config.parse.text)} for text, ${seconds(config.parse.receipt)} for a receipt and ${seconds(config.parse.table)} for a table. A cache hit costs ${seconds(config.hit)}. We add these times without scheduling delays or comparison overhead.`,
        `worker 时间沿用原模拟的假设。每个文件读写共 ${seconds(config.file)}。解析一行文本、收据、表格分别要 ${seconds(config.parse.text)}、${seconds(config.parse.receipt)}、${seconds(config.parse.table)}，命中缓存要 ${seconds(config.hit)}。各项直接相加，忽略调度和比对开销。`)
    ],
    links: [
      [L("Follow the table row", "追踪表格行"), "index.html#mask"],
      [L("Trace the files", "追踪文件依赖"), "index.html#owners"],
      [L("Check the replay", "核对全量重跑"), "index.html#replay"]
    ]
  };
})();

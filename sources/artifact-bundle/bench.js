/* The episode's classifier, with small, inspectable ASCII files. No sampling or clock.
   A recipe stages files next to B. Its dry run never changes the pinned request. */
const BENCH = (() => {
  const files = {
    A: { template: "user {word}", tokenizer: ["cat", "dog"], weights: [2, -2],
      runtime: { prefix: "user ", end: "</s>" }, generation: { threshold: 0, stop: "</s>" } },
    B: { template: "<user> {word}", tokenizer: ["dog", "cat"], weights: [-3, 3],
      runtime: { prefix: "<user> ", end: "[end]" }, generation: { threshold: 0, stop: "[end]" } }
  };
  const versions = Object.keys(files);
  const kinds = {
    A: { label: L("From A", "来自 A"), color: "blue" },
    B: { label: L("From B", "来自 B"), color: "orange" }
  };
  const formats = {
    A: { label: L("Release A", "A 版"), pattern: "solid" },
    B: { label: L("Release B", "B 版"), pattern: "hatch" }
  };
  const devices = [
    { word: "cat", expected: "meow", label: L("Cat", "猫") },
    { word: "dog", expected: "woof", label: L("Dog", "狗") }
  ];
  const word = w => w === "cat" ? L("cat", "猫") : L("dog", "狗");
  const score = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  const bytes = n => L(`${n} B`, `${n} 字节`);
  const count = files.A.weights.length;
  const parts = [
    { id: "template", label: L("Chat template", "对话模板"), path: "chat.tmpl",
      shape: L("prefix + word", "前缀 + 词"),
      why: L("The template puts a role before the animal so the runtime can find the user’s word.",
        "模板在动物名前加上角色前缀，运行时靠它找到用户输入的词。") },
    { id: "tokenizer", label: L("Tokenizer", "分词器"), path: "tokenizer.json",
      shape: L(`${files.A.tokenizer.length} words`, `${files.A.tokenizer.length} 个词`),
      why: L("A word’s position in this list gives its token ID, so swapping the words changes which row gets read.",
        "词在列表里的位置就是 token ID，两个词对调，读的权重行也就换了。") },
    { id: "weights", label: L("Weights", "权重"), path: "weights.json",
      shape: L(`${count} rows`, `${count} 行`),
      why: L("Each ID selects a single score, so either table loads as long as it has a row for every ID.",
        "每个 ID 只查一个分数，只要每个 ID 都有对应的行，两张表都能加载。") },
    { id: "runtime", label: L("Runtime", "运行时"), path: "runtime.json",
      shape: L("prefix + end", "前缀 + 结束符"),
      why: L("The runtime expects the template’s prefix on input and appends its own end marker to the sound.",
        "运行时按约定的前缀读取输入，在输出的叫声后加上自己的结束符。") },
    { id: "generation", label: L("Generation config", "生成配置"), path: "generation_config.json",
      shape: L("threshold + stop", "阈值 + 停止符"),
      why: L("The threshold picks the sound, and the stop string tells the server which ending to strip.",
        "阈值决定输出哪种叫声，停止字符串告诉服务该去掉哪个结尾。") }
  ].map(p => ({ ...p, kind: "A", choices: versions }));
  const ids = parts.map(p => p.id);
  const perFile = fn => Object.fromEntries(ids.map(id => [id, fn(id)]));
  const allA = perFile(() => "A"), allB = perFile(() => "B");
  const serialize = (id, v) => id === "template" ? files[v][id] : JSON.stringify(files[v][id]);
  const manifest = Object.freeze(perFile(id => serialize(id, "A")));
  const sizesOf = state => perFile(id => serialize(id, state[id]).length);
  const sum = values => values.reduce((a, b) => a + b, 0);
  const maxSizes = ids.map(id => Math.max(...versions.map(v => serialize(id, v).length)));
  const groups = [
    [L("Tokenizer + weights", "分词器和权重"), ["tokenizer", "weights"]],
    [L("Template + runtime + config", "模板、运行时和生成配置"), ["template", "runtime", "generation"]]
  ];
  const recipes = [
    { label: L("Start on B", "从整套 B 开始"), set: allB },
    { label: L("A weights only", "只换 A 的权重"), set: { ...allB, weights: "A" } },
    { label: L("A tokenizer + weights", "换回 A 的分词器和权重"), set: { ...allB, tokenizer: "A", weights: "A" } },
    { label: L("A with cached B tokenizer", "A 混入缓存的 B 分词器"), set: { ...allA, tokenizer: "B" } },
    { label: L("Whole release A", "整套回滚到 A"), set: allA }
  ];

  function probe(state, input) {
    const { template, tokenizer, weights, runtime, generation } = perFile(id => files[state[id]][id]);
    const prompt = template.replace("{word}", input.word);
    const id = prompt.startsWith(runtime.prefix) ? tokenizer.indexOf(prompt.slice(runtime.prefix.length)) : -1;
    if (id < 0) return { state, prompt, id, ok: false, answer: L("Bad prefix", "前缀不符") };
    const value = weights[id], meaning = files[state.weights].tokenizer[id];
    const sound = value > generation.threshold ? "meow" : "woof";
    const tail = runtime.end === generation.stop ? "" : runtime.end;
    const answer = L(sound, sound === "meow" ? "喵" : "汪") + tail;
    return { state, prompt, id, value, meaning, sound, tail, answer, ok: sound + tail === input.expected };
  }

  const points = [
    { label: L("Dry run", "离线试跑"), detail: L("Staged files", "待验证的文件") },
    { label: L("New request", "线上新请求"), detail: L("After verification", "核验后的路由") }
  ];
  const trace = p => p.id < 0 ? p.answer : L(`ID ${p.id} → ${score(p.value)} → ${p.answer}`, `ID ${p.id} → ${score(p.value)} → ${p.answer}`);
  const matchCount = n => L(`${n}/${ids.length} files match A`, `${n}/${ids.length} 个文件与 A 一致`);
  function panel(p, input, index, matches, ready) {
    const sizes = sizesOf(p.state);
    const reads = { A: 0, B: 0 };
    for (const id of ids) reads[p.state[id]] += sizes[id];
    const total = reads.A + reads.B, duration = p.prompt.length;
    const version = p.state.weights, animal = word(input.word);
    const formula = L(`“${p.prompt}” → ${trace(p)}`, `“${p.prompt}” → ${trace(p)}`);
    let result;
    if (index) {
      result = ready
        ? L(`A served ${animal} from row ${p.id}. The earlier request still uses B until it finishes.`,
          `新请求查的是 A 的第 ${p.id} 行。先前的请求继续用 B，直到跑完。`)
        : L(`The live worker used B’s row ${p.id} for ${animal}, so “${p.answer}” came from B.`,
          `进程报告的版本还是 B。这次查的是 B 的第 ${p.id} 行，答出的“${p.answer}”来自 B。`);
    } else if (p.id < 0) {
      result = L(`The runtime couldn’t parse the ${bytes(duration)} prompt, so it never reached the tokenizer.`,
        `运行时认不出这段 ${bytes(duration)} 输入的前缀，还没到分词这一步就停了。`);
    } else {
      const owner = word(p.meaning);
      result = p.tail ? L(`Row ${p.id} belongs to ${owner}, but the stop string missed “${p.tail}”, so the reply includes it.`,
        `第 ${p.id} 行对应${owner}，但停止字符串没匹配到“${p.tail}”，这个标记也跟着返回了。`)
        : L(`${p.state.tokenizer} gives ${animal} ID ${p.id}. In ${version}’s weights that row belongs to ${owner}, so you get “${p.answer}”.`,
          `${p.state.tokenizer} 把${animal}编成 ${p.id} 号。这一行在 ${version} 的权重里属于${owner}，所以答的是“${p.answer}”。`);
    }
    const fit = index ? (ready ? L("Serving A", "已切到 A") : L("Still serving B", "仍由 B 服务"))
      : matchCount(matches) + (p.ok ? L(" · Reply correct", " · 回答正确") : L(" · Probe failed", " · 试跑失败"));
    return { point: points[index], reads, total, duration, fits: p.ok, probe: p,
      view: { headline: bytes(total), breakdown: versions.map(v => [v, bytes(reads[v])]),
        estimate: bytes(duration), formula, fit, result } };
  }

  function contents(id, v) {
    const data = files[v][id];
    if (id === "weights") return data.map(score).join(" / ");
    if (id === "tokenizer") return data.map(word).join(" / ");
    if (id === "template") return data;
    if (id === "runtime") return L(`“${data.prefix}” / ${data.end}`, `“${data.prefix}” / ${data.end}`);
    return L(`> ${data.threshold} / ${data.stop}`, `> ${data.threshold} / ${data.stop}`);
  }

  function model(state, device) {
    const sizes = sizesOf(state), input = devices[device];
    const matches = ids.filter(id => serialize(id, state[id]) === manifest[id]).length;
    // Even a rejected mix can be inspected offline. Only a verified A can take traffic.
    const tests = devices.map(d => probe(state, d));
    const passed = tests.filter(p => p.ok).length;
    const ready = matches === ids.length && passed === tests.length;
    const live = ready ? allA : allB;
    const staged = tests[device], served = probe(live, input), pinned = probe(allB, input);
    const rows = [panel(staged, input, 0, matches, ready), panel(served, input, 1, matches, ready)];
    const details = perFile(id => [state[id], bytes(sizes[id]), contents(id, state[id])].join(" · "));
    const answers = tests.map((p, i) => word(devices[i].word) + " → " + trace(p)).join("  ·  ");
    return { sizes, details, stores: [], rows, matches, ready, tests, passed, staged, served, pinned,
      summary: L(`${matchCount(matches)} · ${answers}`, `${matchCount(matches)} · ${answers}`) };
  }

  const stale = model(recipes[3].set, 0);
  const restored = model(allA, 0);
  const rowScores = files.A.weights.map(score);
  const presets = [
    { k: L("Weights only", "只换权重"), q: L("What will cat sound like?", "猫会怎么叫？"),
      ask: L(`B gives cat ID ${stale.staged.id}. In A’s table, row ${restored.staged.id} holds ${rowScores[0]} and row ${stale.staged.id} holds ${rowScores[1]}. Positive means meow. What happens if you roll back only the weights?`,
        `B 把猫编成 ${stale.staged.id} 号。A 的权重表第 ${restored.staged.id} 行是 ${rowScores[0]}，第 ${stale.staged.id} 行是 ${rowScores[1]}，正分才答喵。只把权重换回 A，试跑会怎样？`),
      choices: [L("Meow", "喵"), L("Woof", "汪"), L("The table won’t load", "权重表加载失败")],
      answer: 1, recipe: 1, device: 0, open: "weights",
      says: L("The table loads and cat gets woof.", "权重表照常加载，猫却叫汪。"),
      check: m => count === 2 && files.B.weights.length === count && m.staged.id === 1 &&
        m.staged.meaning === "dog" && m.staged.value === -2 && m.staged.sound === "woof" &&
        m.served.id === 1 && m.served.value === 3 && m.served.sound === "meow" && !m.ready &&
        stale.sizes.tokenizer === 13 && stale.sizes.tokenizer === restored.sizes.tokenizer &&
        stale.matches === 4 && !stale.ready && stale.staged.id === 1 && stale.staged.value === -2 &&
        restored.staged.id === 0 && restored.staged.value === 2 && restored.staged.sound === "meow" &&
        versions.every(v => files[v].generation.threshold === 0),
      explain: m => L(`Both tables have ${count} rows. B still sends cat to row ${m.staged.id}, where A stores dog’s score of ${score(m.staged.value)}. The live worker kept B, so it reads ${score(m.served.value)} there and says meow.`,
        `两张表都有 ${count} 行。B 仍把猫送到第 ${m.staged.id} 行，A 在那里存的是狗的分数 ${score(m.staged.value)}。线上还在用 B，读到的是 ${score(m.served.value)}，答的还是喵。`) },
    { k: L("Manifest check", "核对清单"), q: L("Do correct replies prove A is live?", "答对就说明切回 A 了吗？"),
      ask: L("You restore A’s tokenizer and weights together. The other files still come from B. What passes?",
        "把分词器和权重一起换回 A，其他文件仍用 B。哪些检查能通过？"),
      choices: [L("Only the manifest", "只有清单核对"), L("Both checks", "两项都能过"), L("Only the animal probes", "只有叫声测试")],
      answer: 2, recipe: 2, device: 1,
      says: L("Both sounds are right, but the files don’t match A.", "两种叫声都对，文件却和 A 的清单对不上。"),
      check: m => m.matches === 2 && ids.length === 5 && m.passed === 2 && m.tests.length === 2 &&
        m.staged.id === 1 && m.staged.value === -2 && m.served.id === 0 && m.served.value === -3 &&
        m.staged.sound === "woof" && m.served.sound === "woof" && ids.every(id => m.served.state[id] === "B") && !m.ready,
      explain: m => L(`Only ${m.matches} of ${ids.length} files match, so the router keeps B. Dog gets woof either way, but the dry run reads row ${m.staged.id} at ${score(m.staged.value)} and the live worker reads row ${m.served.id} at ${score(m.served.value)}.`,
        `只有 ${m.matches} 个文件对得上，清单里一共 ${ids.length} 个，所以路由仍指向 B。狗两次都叫汪，离线读的是第 ${m.staged.id} 行的 ${score(m.staged.value)}，线上读的是第 ${m.served.id} 行的 ${score(m.served.value)}。`) },
    { k: L("Whole release", "整套回滚"), q: L("When can you unload B?", "什么时候能卸载 B？"),
      ask: L("A passes every check. A cat request started on B before the switch and another arrives afterward. Which versions finish them, in that order?",
        "A 通过了全部检查。切换前有一条问猫的请求已经在 B 上跑，切换后又来一条。按先后顺序，它们分别在哪一版上跑完？"),
      choices: [L("B then A", "先 B 后 A"), L("Both on A", "都用 A"), L("Both on B", "都用 B")],
      answer: 0, recipe: 4, device: 0,
      says: L("B finishes the earlier request while A takes the new one.", "先来的请求留在 B 跑完，新请求交给 A。"),
      check: m => m.ready && m.matches === 5 && m.passed === 2 &&
        ids.every(id => m.pinned.state[id] === "B" && m.served.state[id] === "A") &&
        m.pinned.id === 1 && m.pinned.value === 3 && m.pinned.sound === "meow" &&
        m.served.id === 0 && m.served.value === 2 && m.served.sound === "meow",
      explain: m => L(`Both say meow. The earlier trace shows B’s row ${m.pinned.id} at ${score(m.pinned.value)}, while the new trace shows A’s row ${m.served.id} at ${score(m.served.value)}. B can unload once its last request finishes.`,
        `两条都答喵。先来的请求查 B 的第 ${m.pinned.id} 行，得 ${score(m.pinned.value)}。新请求查 A 的第 ${m.served.id} 行，得 ${score(m.served.value)}。等 B 上最后一条请求结束，才能卸载 B。`) }
  ];

  // A file diff and the corresponding worker traces. Keep cells in place on edits.
  function extra(el, { view: m, device }) {
    const make = (parent, tag, text = "") => {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    if (!el.firstChild) {
      const where = document.createElement("div");
      where.id = where.className = "where";
      where.setAttribute("aria-label", L("Where this sits", "所在环节"));
      MAP.forEach((stage, i) => {
        if (i) where.append("→");
        const chip = make(where, "span", stage.label);
        if (HERE.includes(stage.id)) chip.setAttribute("aria-current", "step");
      });
      document.getElementById("lede").after(where);
      // The kit normally keys colour to a fixed part kind. Here the release changes
      // with the choice, so use its hatch to colour B and keep the two encodings aligned.
      make(el, "style", `
        .where{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:0 0 18px;color:var(--ink-3);font-size:12.5px}
        .where span{padding:2px 10px;background:var(--paper);border:1px solid var(--line-2);border-radius:999px}
        .where [aria-current]{color:var(--blue-ink);background:var(--blue-soft);border-color:var(--blue);font-weight:650}
        /* The two paths may have different files, so omit the kit's duplicate shared inventory. */
        #stores,.blind .inventory,.blind .budget{display:none}
        #diagram .part:has(.hatch){--tone:var(--orange)!important;--tone-ink:var(--orange-ink)!important}
        #diagram .part:has(.hatch) rect{fill:url(#B-hatch)}
        #diagram .part .dim:after{content:attr(data-size);display:block;font-weight:650;color:var(--ink)}
        @media(min-width:651px){#map{grid-template-columns:repeat(var(--count),minmax(0,1fr))}}
        #key>span:has(.swatch.solid),#key>span:has(.swatch.hatch){display:none}
        #extra{margin-top:20px;border-top:1px solid var(--line-2);overflow-wrap:anywhere}
        #extra table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:13px}
        #extra caption{text-align:left;font-size:17px;font-weight:700;padding:14px 0 6px}
        #extra th,#extra td{padding:5px 7px;text-align:left;border-bottom:1px solid var(--line)}
        #extra tbody th,#extra td{font-family:ui-monospace,Menlo,monospace;font-weight:500}
        #extra td.A{color:var(--blue-ink);background:var(--blue-soft)}
        #extra td.B{color:var(--orange-ink);background:var(--orange-soft)}
        #extra td[data-release]:before{content:attr(data-release);margin-right:8px;font-weight:750}
        #extra td.error{color:var(--red-ink)}
        #extra tbody tr:last-child td{font-weight:700}
        #extra p{margin:10px 0 0}
        @media(max-width:650px){
          #extra table{font-size:12px}#extra th,#extra td{padding:5px 3px}
          #extra thead th:first-child{width:32%}
          #extra tbody th{font-family:inherit}
          #extra .path{display:none}
          #extra td[data-release]:before{display:block}
        }
        @media(min-width:651px){#extra .short{display:none}}
      `);
      const table = make(el, "table");
      make(table, "caption", L("Which files did each request use?", "每条请求用了哪些文件？"));
      const header = make(make(table, "thead"), "tr");
      for (const title of [L("File", "文件"), L("Dry run", "试跑"), L("New", "新请求"), L("In flight", "进行中")])
        make(header, "th", title).scope = "col";
      const body = make(table, "tbody");
      for (const item of [...parts, L("Token ID", "Token ID"), L("Score", "分数"), L("Reply", "回答")]) {
        const tr = make(body, "tr"), th = make(tr, "th");
        th.scope = "row";
        if (item.id) {
          make(th, "span", item.path).className = "path";
          make(th, "span", item.label).className = "short";
        } else th.textContent = item;
        for (let i = 0; i < 3; i++) make(tr, "td");
      }
      make(el, "p").setAttribute("role", "status");
    }
    document.querySelectorAll("#map .part .dim").forEach((dim, i) => {
      dim.dataset.size = bytes(m.sizes[ids[i]]);
    });
    const table = el.querySelector("table"), rows = table.tBodies[0].rows;
    const traces = [m.staged, m.served, m.pinned];
    traces.forEach((p, col) => {
      const cell = (i, text, cls = "") => {
        const td = rows[i].cells[col + 1];
        td.textContent = text;
        td.className = cls;
      };
      ids.forEach((id, i) => {
        const v = p.state[id];
        cell(i, contents(id, v), v);
        rows[i].cells[col + 1].dataset.release = v;
      });
      cell(ids.length, p.id < 0 ? "—" : p.id);
      cell(ids.length + 1, p.id < 0 ? "—" : score(p.value));
      cell(ids.length + 2, p.answer, p.ok ? "" : "error");
    });
    const result = m.ready
      ? L(`All ${m.matches} files match A and both probes passed, so the new request used A. The request that started on B still reads B’s row ${m.pinned.id}.`,
        `${m.matches} 个文件都与 A 一致，两项试跑也都通过，新请求已经切到 A。先前在 B 上开始的请求仍查 B 的第 ${m.pinned.id} 行。`)
      : L(`${matchCount(m.matches)} and ${m.passed}/${devices.length} probes passed offline. The router keeps new requests on B until every check passes.`,
        `${matchCount(m.matches)}，离线试跑通过 ${m.passed}/${devices.length}。所有检查通过前，新请求仍走 B。`);
    el.querySelector("p").textContent = result;
    table.setAttribute("aria-label", [table.caption.textContent, devices[device].label, ...traces.map(trace), result].join(" · "));
  }

  const promptLimit = Math.max(...versions.flatMap(v => devices.map(d => files[v].template.replace("{word}", d.word).length)));
  const promptLabel = L("Prompt size", "输入大小");
  return {
    parts, groups, recipes, formats, kinds, devices, model, presets, extra, bytes, time: bytes,
    limits: { part: Math.max(...maxSizes), store: sum(maxSizes), total: sum(maxSizes), duration: promptLimit },
    lede: L("You need to roll back from B to A while requests are still running. Which files have to move together? Pick a file to change its version, then follow the same animal through a dry run and the live worker.",
      "B 还在处理请求，你要把服务回滚到 A。哪些文件得一起换？点开文件切换版本，用同一种动物试跑，再看线上进程给出了什么答案。"),
    mapTitle: L("What’s in the staged bundle?", "准备回滚的这套制品里有什么？"),
    guide: L("Each block shows the file’s share of the bytes in this tiny classifier. Solid files come from A and striped files come from B.",
      "色块面积正比于这个小分类器的文件大小。实色来自 A，斜纹来自 B。"),
    storeTitle: L("Dry run against A’s manifest", "对照 A 的清单试跑"),
    common: L("Files submitted for verification", "提交核验的文件"),
    hint: L(`The tokenizer picks a row. A score above ${files.A.generation.threshold} gives meow and anything lower or equal gives woof.`,
      `分词器决定查哪一行。分数大于 ${files.A.generation.threshold} 就答喵，否则答汪。`),
    mode: L("Probe input", "探测输入"),
    budgetTitle: L("What does the worker serve?", "线上进程用哪一版回答？"),
    budgetHint: L("The dry run can try any mix. New requests switch to A only after its files match the manifest and both animals get the expected sound.",
      "离线可以试任意组合。只有文件和 A 的清单全部相符，两种动物的叫声也都答对，新请求才会切到 A。"),
    cost: L("Bundle size", "制品大小"), duration: promptLabel, hypothetical: promptLabel,
    worked: [
      L("What if the cache returns B’s tokenizer under A’s filename?", "如果同名缓存里取出的是 B 的分词器呢？"),
      L(`The file is ${bytes(stale.sizes.tokenizer)} in both releases. Its contents differ, so only ${stale.matches} of ${ids.length} files match. The dry run sends cat to row ${stale.staged.id} at ${score(stale.staged.value)}. Fetching A’s tokenizer sends cat to row ${restored.staged.id} at ${score(restored.staged.value)} and restores meow. Once both probes pass on the verified files, the router can switch.`,
        `两版分词器文件都是 ${bytes(stale.sizes.tokenizer)}，内容却不同，${ids.length} 个文件里只有 ${stale.matches} 个对得上。试跑时猫查第 ${stale.staged.id} 行，得 ${score(stale.staged.value)}。重新拉取 A 的分词器后，猫查第 ${restored.staged.id} 行，得 ${score(restored.staged.value)}，又答喵了。核对文件后，两种动物都测过关，才可以切流量。`)
    ],
    how: [
      [L("Check the files", "核对文件"), L("A filename can point to a stale copy, so compare each file’s digest with the immutable manifest for the release you tested.",
        "同名文件可能是缓存里的旧副本。发布时把一起测过的文件摘要写进不可修改的清单，回滚时逐个比对。")],
      [L("Test the assembled model", "整套试跑"), L("A digest tells you which bytes arrived. To check what they do together, run known inputs and compare the full replies, including any stray end markers.",
        "摘要能确认拿到的是哪份文件。要知道它们合在一起能不能用，还得拿已知输入试跑，连回答末尾多出来的结束符也要查。")],
      [L("Switch new requests together", "一次切换整套版本"), L("A running request already has B’s token IDs. If you replace its weights in place, those IDs now read A’s rows. Switch a single release pointer for new requests and let B finish its own.",
        "进行中的请求已经拿到 B 的 token ID。原地替换权重，这些编号就会去查 A 的行。让新请求通过同一个指针切到整套 A，旧请求留在 B 跑完。")],
      [L("Read the worker’s trace", "看进程的请求记录"), L("Both releases can give the same answer. After each pool switches, send a fresh request through the live route and compare the worker’s loaded version with A’s manifest.",
        "两个版本可以给出相同答案。每切完一个池，都从线上入口发一条新请求，拿进程实际加载的版本和 A 的清单核对。")]
    ],
    fine: [
      L("The vocabulary, scores and decision rule come from the episode’s fictional classifier. The template, runtime settings and generation config are small examples added here. Sizes count the exact ASCII bytes of the template and compact JSON files, excluding the manifest and runtime binary. The prompt bar counts the rendered English input in both languages.",
        "词表、分数和判定规则取自本集的虚构分类器。模板、运行时设置和生成配置是为试验补充的示例。大小按模板和紧凑 JSON 文件的 ASCII 字节数计算，不含清单和运行时程序。两种语言的输入条都按套用模板后的英文输入计算。"),
      L("The bench compares file contents directly and lets you inspect rejected combinations offline. A deployment would check digests before loading the candidate, then run the probes. Each edit starts from a worker serving B with an earlier request pinned to B.",
        "这里直接比较文件内容，核验不过的组合也能离线试跑。实际部署会先核对摘要，再加载并测试。每次修改都从 B 正在服务的状态重新推演，先前的请求始终绑定 B。")
    ],
    links: [
      [L("The two score tables", "两版分数表"), L("index.html#swap", "index.html#swap")],
      [L("Checking the manifest", "核对清单"), L("index.html#stage", "index.html#stage")],
      [L("Switching the release pointer", "切换版本指针"), L("index.html#switch", "index.html#switch")]
    ]
  };
})();

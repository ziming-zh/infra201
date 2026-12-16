/* Per request. Tensor shapes and the H200 memory budget follow this episode's lab.js.
   The scalar trace follows story.js and is separate from the Gated DeltaNet byte counts. */
const BENCH = (() => {
  const config = {
    layers: 48, full: 12, valueHeads: 32, keyHeads: 16, width: 128, kernel: 4,
    kvHeads: 2, kvWidth: 256, memory: 141 * GB, usable: .9, weights: 80 * GB,
    reserve: 3 * GB, maxBatch: 256, bandwidth: 4.8e12, efficiency: .8
  };
  const { layers, valueHeads: H, keyHeads: K, width: D, kvHeads: A, kvWidth: W } = config;
  const history = config.kernel - 1, channels = (2 * K + H) * D;
  const pool = config.memory * config.usable - config.weights - config.reserve;
  const bandwidth = config.bandwidth * config.efficiency;
  const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const bytes = n => n >= MiB ? +(n / MiB).toFixed(2) + L(" MiB", " MiB") : fmtB(n);
  const time = s => (s * 1e6).toFixed(1) + L(" µs", " µs");
  const tokens = n => n === 1 ? L(`${n} token`, `${n} 个 token`) : L(`${num(n)} tokens`, `${num(n)} 个 token`);
  const short = 1024, long = 4096, maxContext = long * 2;
  const points = [
    { label: L("Short prompt", "短 prompt"), ctx: short, detail: tokens(short) },
    { label: L("Long prompt", "长 prompt"), ctx: long, detail: tokens(long) }
  ];
  const devices = [config.full, layers / 2].map(full => ({
    full, linear: layers - full, label: L(`${full} full · ${layers - full} linear`, `全注意力 ${full} 层 · 线性 ${layers - full} 层`)
  }));
  const kinds = {
    s: { label: L("Linear state", "线性层状态"), color: "green" },
    kv: { label: L("KV cache", "KV cache"), color: "orange" }
  };
  const formats = {
    p: { label: L("FP32", "FP32"), bytes: 4, pattern: "solid" },
    b: { label: L("BF16", "BF16"), bytes: 2, pattern: "hatch" },
    f: { label: L("FP8", "FP8"), bytes: 1, pattern: "dots" }
  };
  const parts = [
    { id: "s", kind: "s", label: L("State matrix S", "状态矩阵 S"), choices: ["p", "b"],
      shape: L(`${H} × ${D} × ${D}`, `${H} × ${D} × ${D}`),
      why: L("Each value head updates its own matrix in place, so the next chunk needs only the last matrix.",
        "每个 value 头都在原位更新自己的矩阵，下一块只需接手这份最新的矩阵。") },
    { id: "conv", kind: "s", label: L("Convolution history", "卷积历史"), choices: ["b"],
      shape: L(`${history} × ${channels}`, `${history} × ${channels}`),
      why: L(`A convolution of width ${config.kernel} needs the last ${history} inputs alongside the new one, so we keep those rows in the input format.`,
        `宽度为 ${config.kernel} 的卷积要把前 ${history} 行和新输入一起算，所以这几行沿用输入的 BF16 格式。`) },
    { id: "k", kind: "kv", label: L("Keys", "Key"), choices: ["b", "f"],
      shape: L(`T × ${A} × ${W}`, `T × ${A} × ${W}`),
      why: L("A new query scores every past key, so each KV head keeps a row per token.",
        "新 query 要和过去所有 key 算分，每个 KV 头都得为每个 token 留一行。") },
    { id: "v", kind: "kv", label: L("Values", "Value"), choices: ["b", "f"],
      shape: L(`T × ${A} × ${W}`, `T × ${A} × ${W}`),
      why: L("Each attention score weights the value at the same position, so every key has a matching value.",
        "注意力分数要乘上同一位置的 value，所以每个 key 都要配一个 value。") }
  ];
  const groups = [
    [L("Keys and values together", "同时改 Key 和 Value"), ["k", "v"]]
  ];
  const base = { s: "p", conv: "b", k: "b", v: "b" };
  const recipes = [
    { label: L("FP32 matrix · BF16 KV", "FP32 矩阵 · BF16 KV"), set: base },
    { label: L("BF16 throughout", "全部 BF16"), set: { ...base, s: "b" } },
    { label: L("FP32 matrix · FP8 KV", "FP32 矩阵 · FP8 KV"), set: { ...base, k: "f", v: "f" } },
    { label: L("BF16 matrix · FP8 KV", "BF16 矩阵 · FP8 KV"), set: { ...base, s: "b", k: "f", v: "f" } }
  ];

  // One scalar head with unit keys and queries. Prefix sums inside each chunk start at zero.
  function trace(values, split, next) {
    function scan(xs, s = 0) { return xs.map(x => s += x); }
    const first = scan(values.slice(0, split)), carry = first[first.length - 1];
    const local = scan(values.slice(split)), second = local.map(x => carry + x);
    const last = second[second.length - 1], output = last + next;
    return { values, first, carry, local, second, last, next, output, pairs: values.length + 1 };
  }
  const example = trace([1, 2, 3, 4], 2, 5);
  const list = xs => L(xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1], xs.join("、"));
  function lane(t) {
    const alone = t.local[t.local.length - 1];
    return {
      title: L("What crosses the chunk boundary?", "两块之间传什么？"),
      note: L(`In the episode’s scalar head, every key and query equals one. The first chunk gives ${list(t.first)}. On its own, the second gives ${list(t.local)}. The mark shows where prefill ends with the carry.`,
        `本集的一维例子里，key 和 query 都是 1。第一块算出 ${list(t.first)}，第二块单独算得 ${list(t.local)}。竖线标出带上前一块状态后 prefill 的结果。`),
      rows: [
        [L("Second chunk alone", "第二块单独算"), alone],
        [L(`With carry · ${t.carry} + ${alone}`, `加上前一块 · ${t.carry} + ${alone}`), t.last],
        [L(`Decode · ${t.last} + ${t.next}`, `Decode · ${t.last} + ${t.next}`), t.output]
      ],
      reference: t.last,
      result: L(`Adding ${t.carry} to both local sums gives ${list(t.second)}. Decode updates the same slot to ${t.output}, while a full head now holds ${t.pairs} KV pairs.`,
        `两个局部和都加上 ${t.carry}，得到 ${list(t.second)}。decode 在原位把状态更新到 ${t.output}，旁边的全注意力头已经存了 ${t.pairs} 对 KV。`)
    };
  }

  function layout(state, device) {
    const { linear, full } = devices[device], width = id => formats[state[id]].bytes;
    const s = linear * H * D * D * width("s"), conv = linear * history * channels * width("conv");
    const k = full * A * W * width("k"), v = full * A * W * width("v");
    return { linear, full, s, conv, k, v, fixed: s + conv, perToken: k + v, cross: Math.ceil((s + conv) / (k + v)) };
  }
  function measure(x, ctx) {
    const cache = ctx * x.perToken, total = x.fixed + cache;
    const stateIO = 2 * x.fixed, cacheIO = cache + x.perToken;
    const capacity = Math.min(config.maxBatch, Math.floor(pool / total));
    return { ctx, cache, total, stateIO, cacheIO, capacity, duration: (stateIO + cacheIO) / bandwidth };
  }
  function budget(x, point) {
    const m = measure(x, point.ctx);
    const { cache, total, stateIO, cacheIO, capacity, duration } = m;
    const reads = { s: x.fixed, kv: cache };
    const result = stateIO > cacheIO
      ? L(`Decode reads and rewrites the state, so it moves ${bytes(stateIO)} of state against ${bytes(cacheIO)} of KV.`,
          `decode 读完状态还要写回，状态读写共 ${bytes(stateIO)}，超过 KV 的 ${bytes(cacheIO)}。`)
      : L(`Reading the cache and appending one pair per head moves ${bytes(cacheIO)}, more than the ${bytes(stateIO)} state update.`,
          `读完整个缓存，再给每个头追加一对 KV，共读写 ${bytes(cacheIO)}，超过更新状态的 ${bytes(stateIO)}。`);
    return { ...m, point, reads, fits: capacity > 0, view: {
      headline: bytes(total), breakdown: Object.keys(kinds).map(id => [id, bytes(reads[id])]),
      estimate: time(duration),
      formula: L(`${bytes(stateIO + cacheIO)} ÷ ${bandwidth / 1e12} TB/s`, `${bytes(stateIO + cacheIO)} ÷ ${bandwidth / 1e12} TB/s`),
      fit: capacity === config.maxBatch
        ? L(`All ${capacity} request slots fit`, `能放下全部 ${capacity} 条请求`)
        : L(`Room for ${capacity} requests`, `能放下 ${capacity} 条请求`),
      result
    } };
  }
  function model(state, device) {
    const x = layout(state, device), rows = points.map(p => budget(x, p));
    const sizes = { s: x.s, conv: x.conv, k: x.k * short, v: x.v * short };
    const stores = ["k", "v"].map(id => ({ id, values: points.map(p => x[id] * p.ctx) }));
    const details = {};
    for (const id of ["s", "conv"]) details[id] = L(`${bytes(sizes[id])} across ${x.linear} layers`, `${x.linear} 层共 ${bytes(sizes[id])}`);
    for (const id of ["k", "v"]) details[id] = L(`${bytes(x[id])} per token across ${x.full} layers`, `${x.full} 层每个 token 共 ${bytes(x[id])}`);
    return { x, rows, sizes, stores, details, trace: example, lanes: { s: lane(example) },
      summary: L(`${x.linear} linear layers keep ${bytes(x.fixed)} · ${x.full} full layers add ${bytes(x.perToken)} per token`,
        `${x.linear} 个线性层共占 ${bytes(x.fixed)} · ${x.full} 个全注意力层每个 token 增加 ${bytes(x.perToken)}`) };
  }

  const reference = model(base, 0), compactKV = model(recipes[2].set, 0);
  const { x: ref } = reference;
  const savedState = m => reference.rows[1].stateIO - m.rows[1].stateIO;
  const savedKV = reference.rows[1].cacheIO - compactKV.rows[1].cacheIO;
  const presets = [
    { k: L("Chunked prefill", "分块 prefill"), q: L("Which value reaches decode?", "decode 接手的状态是多少？"),
      ask: L(`A scalar head sums ${list(example.values)} in two equal chunks. Each key and query equals one. What’s in S just before it adds ${example.next}?`,
        `一维注意力头的 key 和 query 都是 1，把 ${list(example.values)} 平分成两块累加。decode 加上 ${example.next} 之前，S 是多少？`),
      choices: [example.local[1], example.last, example.output].map(String),
      answer: 1, recipe: 0, device: 0, open: "s",
      says: L("The second chunk starts with the first chunk’s final state.", "第二块接着第一块的最终状态往下算。"),
      explain: m => {
        const t = m.trace;
        return L(`Its own sum is ${t.local[1]}, so prefill hands over ${t.carry} + ${t.local[1]} = ${t.last}. Decode adds ${t.next} and reads back ${t.output}. The full head beside it now has ${t.pairs} KV pairs.`,
          `第二块自己算出 ${t.local[1]}，加上第一块传来的 ${t.carry}，prefill 交给 decode 的就是 ${t.last}。再加 ${t.next}，query 读到 ${t.output}。旁边的全注意力头已经存了 ${t.pairs} 对 KV。`);
      },
      check: m => {
        const t = m.trace;
        return t.values.join() === "1,2,3,4" && t.first.join() === "1,3" && t.carry === 3 &&
          t.local.join() === "3,7" && t.second.join() === "6,10" && t.last === 10 &&
          t.next === 5 && t.output === 15 && t.pairs === 5 &&
          m.lanes.s.rows.map(r => r[1]).join() === "7,10,15" && m.lanes.s.reference === 10;
      } },
    { k: L("Hybrid model", "混合模型"), q: L("Which bytes grow with the prompt?", "prompt 变长，哪部分占用会增加？"),
      ask: L(`The same request goes from ${tokens(short)} to ${tokens(long)}. Which part takes ${long / short} times as much space?`,
        `同一条请求从 ${tokens(short)} 增至 ${tokens(long)}，哪部分的显存占用变成原来的 ${long / short} 倍？`),
      choices: [L("Only the state", "只有状态"), L("Both", "两者都会"), L("Only the KV cache", "只有 KV cache")],
      answer: 2, recipe: 0, device: 0,
      says: L("Only the full attention layers keep a row for every token.", "只有全注意力层要给每个 token 单独留位置。"),
      explain: m => L(`The ${m.x.linear} linear layers reuse ${bytes(m.x.fixed)}. The ${m.x.full} full layers add ${bytes(m.x.perToken)} per token, so their cache grows from ${bytes(m.rows[0].cache)} to ${bytes(m.rows[1].cache)}.`,
        `${m.x.linear} 个线性层一直复用 ${bytes(m.x.fixed)}。${m.x.full} 个全注意力层每个 token 多存 ${bytes(m.x.perToken)}，所以 KV cache 从 ${bytes(m.rows[0].cache)} 增至 ${bytes(m.rows[1].cache)}。`),
      check: m => {
        const [a, b] = m.rows;
        return a.ctx === 1024 && b.ctx === 4096 && m.x.linear === 36 && m.x.full === 12 &&
          m.x.s === 72 * MiB && m.x.conv === 1728 * KiB && m.x.perToken === 24 * KiB &&
          a.reads.s === 73.6875 * MiB && b.reads.s === a.reads.s && a.cache === 24 * MiB &&
          b.cache === 96 * MiB && b.cache === 4 * a.cache && a.capacity === 256 && b.capacity === 246 &&
          probe(m.x, short).cross === 3144 && probe(m.x, 3144).cache === m.x.fixed &&
          probe(m.x, 3145).total - probe(m.x, 3144).total === 24 * KiB;
      } },
    { k: L("Decode · HBM", "Decode · 显存读写"), q: L("Which change saves more traffic?", "哪种改法更省显存带宽？"),
      ask: L(`At ${tokens(long)} with FP32 matrices and BF16 KV, which change moves fewer bytes per decode step?`,
        `上下文有 ${tokens(long)}，状态矩阵用 FP32，KV 用 BF16。哪种改法能让每步 decode 的读写量更小？`),
      choices: [L("Store S in BF16", "S 改存 BF16"), L("Store KV in FP8", "KV 改存 FP8"), L("They tie", "一样多")],
      answer: 0, recipe: 1, device: 0,
      says: L("Storing S in BF16 saves more because decode reads it and writes it back.", "矩阵既要读又要写回，所以压缩矩阵省得更多。"),
      explain: m => L(`Halving the ${bytes(ref.s)} matrix saves ${bytes(savedState(m))} per step. Although the cache takes ${bytes(reference.rows[1].cache)}, decode only writes the new entry, so FP8 KV saves ${bytes(savedKV)}.`,
        `KV 占 ${bytes(reference.rows[1].cache)}，但旧的 KV 只读一次。KV 减半，每步少读写 ${bytes(savedKV)}。把 ${bytes(ref.s)} 的矩阵减半，读写合计能省 ${bytes(savedState(m))}。`),
      check: m => long === 4096 && ref.s === 72 * MiB && m.x.s === 36 * MiB && m.x.conv === ref.conv &&
        reference.rows[1].cache === 96 * MiB && reference.rows[1].cacheIO === 98328 * KiB &&
        compactKV.rows[1].cacheIO === 49164 * KiB && savedKV === 49164 * KiB &&
        savedState(m) === 72 * MiB && savedState(m) > savedKV && m.rows[1].duration < compactKV.rows[1].duration }
  ];

  // A movable third sample. The kit keeps the two reference columns pinned.
  const largest = layout(base, 1);
  const scale = largest.perToken * maxContext;
  function probe(x, ctx) {
    const m = measure(x, ctx);
    const relation = m.cache === x.fixed ? L("matches", "等于") : m.cache < x.fixed ? L("is smaller than", "小于") : L("is larger than", "大于");
    return { ...m, cross: x.cross,
      result: L(`At ${tokens(ctx)}, the cache ${relation} the linear state. Together they take ${bytes(m.total)}. Each new token adds ${bytes(x.perToken)} of KV and reuses the same ${bytes(x.fixed)} of state.`,
        `上下文有 ${tokens(ctx)} 时，KV cache ${relation}线性层状态，两者合计 ${bytes(m.total)}。每多一个 token，KV 增加 ${bytes(x.perToken)}，状态仍占 ${bytes(x.fixed)}。`) };
  }
  function extra(el, { view }) {
    if (!el.firstChild) {
      function add(parent, tag, cls, text) {
        const node = document.createElement(tag);
        node.className = cls;
        if (text !== undefined) node.textContent = text;
        parent.appendChild(node);
        return node;
      }
      // The bench shell supplies the same map as the console, without its strip.
      const where = document.createElement("div");
      where.className = "where line";
      where.style.cssText = "margin:0 0 18px;font-size:12.5px;color:var(--ink-3)";
      MAP.forEach((stage, i) => {
        if (i) where.append("→");
        const here = HERE.includes(stage.id), node = add(where, "span", here ? "here" : "", stage.label);
        node.style.cssText = "border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper)";
        if (here) {
          node.style.cssText += ";border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650";
          node.setAttribute("aria-current", "step");
        }
      });
      document.getElementById("lede").after(where);

      const box = add(el, "section", "");
      box.style.cssText = "margin-top:20px;border-top:1px solid var(--line);padding-top:16px";
      const heading = add(box, "h2", "", L("When does the cache catch up?", "KV cache 什么时候追上状态？"));
      add(box, "p", "guide", L("Drag the context length between the two prompts or past them. Both bars use the same scale.",
        "拖动滑块，试试介于两条 prompt 之间的长度，也可以继续加长。两根条用同一刻度。"));
      function bar(kind) {
        const line = add(box, "div", "topline cap");
        const name = add(line, "span", "", kinds[kind].label);
        name.style.color = `var(--${kinds[kind].color}-ink)`;
        const amount = add(line, "b", ""), rail = add(box, "div", "rail");
        rail.style.margin = "3px 0 8px";
        rail.setAttribute("aria-hidden", "true");
        const fill = add(rail, "i", "");
        fill.style.setProperty("--tone", `var(--${kinds[kind].color})`);
        return n => { amount.textContent = bytes(n); fill.style.width = 100 * n / scale + "%"; };
      }
      const fixedBar = bar("s"), cacheBar = bar("kv");
      const line = add(box, "div", "topline");
      const label = add(line, "label", "", L("Context length", "上下文长度"));
      const value = add(line, "b", "");
      const input = add(box, "input", "");
      input.id = label.htmlFor = "context";
      input.type = "range";
      input.min = 1;
      input.max = maxContext;
      input.step = 1;
      input.value = short;
      input.style.cssText = "width:100%;margin:0;height:30px;accent-color:var(--blue)";
      const buttons = add(box, "div", "chips");
      const result = add(box, "p", "result");
      result.style.marginTop = "10px";
      result.setAttribute("role", "status");
      function jump(text, target) {
        const b = add(buttons, "button", "", text);
        b.type = "button";
        b.onclick = () => { input.value = target(); input.oninput(); };
        return b;
      }
      jump(tokens(short), () => short);
      const tie = jump("", () => +tie.value);
      jump(tokens(long), () => long);
      const step = jump(L("Decode one token", "再 decode 一个 token"), () => +input.value + 1);
      el.update = x => {
        fixedBar(x.fixed);
        const { cross } = x;
        tie.value = cross;
        tie.textContent = L(`KV ≥ state · ${num(cross)}`, `KV ≥ 状态 · ${num(cross)}`);
        let previous;
        input.oninput = () => {
          if (previous === input.value) return;
          previous = input.value;
          const p = probe(x, +input.value);
          cacheBar(p.cache);
          value.textContent = tokens(p.ctx);
          input.setAttribute("aria-valuetext", value.textContent);
          step.disabled = p.ctx === maxContext;
          result.textContent = p.result;
          box.setAttribute("aria-label", L(`${heading.textContent} KV ${bytes(p.cache)}. ${p.result}`, `${heading.textContent} KV ${bytes(p.cache)}。${p.result}`));
        };
        input.oninput();
      };
    }
    el.update(view.x);
  }

  const peak = measure(largest, long);
  const roundUp = n => Math.ceil(n / (10 * MiB)) * 10 * MiB;
  const cross = ref.cross;
  return {
    config, kinds, formats, parts, groups, devices, recipes, presets, model, extra, probe, bytes, time,
    laneValue: n => String(n),
    limits: { part: ref.s, store: largest.k * long, total: roundUp(peak.total),
      duration: Math.ceil(peak.duration * 1e5) / 1e5 },
    lede: L("You’re reserving memory for a request that’s about to leave prefill. Which buffers will need more room as the reply grows? Pick a block to change its precision, then drag the context length below the budget to see when the cache catches up.",
      "一条请求刚跑完 prefill，接下来生成回答，哪些缓冲区还得再留空间？点色块可以换存储精度，拖动预算下方的上下文滑块，看看 KV cache 什么时候追上状态。"),
    mapTitle: L("What does one request keep?", "一条请求要留住什么？"),
    guide: L(`Each linear layer has one matrix per value head. Its convolution needs the last ${history} inputs. Shapes show one layer of Qwen3-Next, while the filled areas count bytes across all layers of that kind.`,
      `线性层的每个 value 头都要更新一份矩阵，卷积还需要最近 ${history} 行输入。标注是 Qwen3-Next 单层的形状，色块面积按所有同类层合计的字节数画。`),
    storeTitle: L("State and cache on the same scale", "状态和缓存共用一个刻度"),
    common: L("Matrix + convolution", "矩阵和卷积历史"),
    hint: L("T counts tokens. Each full attention head needs past keys to score the next query and their values to form the output. The group editor shows the short prompt’s size.",
      "T 是 token 数。全注意力头要用过去的 key 给新 query 算分，再用对应的 value 算输出。成组修改时显示的是短 prompt 的占用。"),
    budgetTitle: L("What does the first decode step cost?", "第一步 decode 需要多少显存和带宽？"),
    mode: L("Full and linear layers", "全注意力层和线性层的数量"),
    budgetHint: L(`Both prompts use the same layer mix. The first bar counts bytes kept after prefill. The second estimates how long an H200 spends moving that history for one request, including the new KV pair per head.`,
      `两条 prompt 用同一种层配置。上面的条表示 prefill 结束后留下的字节数，下面的条估算 H200 为一条请求读写这些历史数据的时间，包括每个头新增的一对 KV。`),
    cost: L("Kept per request", "每条请求保留"), duration: L("HBM transfer", "显存读写时间"),
    hypothetical: L("Transfer if it fit", "假设能放下的读写时间"),
    worked: [
      L(`With ${ref.full} full layers, FP32 matrices and BF16 KV, when do both kinds of history take the same space?`,
        `有 ${ref.full} 个全注意力层，状态矩阵存 FP32，KV 存 BF16。上下文多长时，两类历史占用一样大？`),
      L(`The ${ref.linear} linear layers keep ${bytes(ref.s)} of matrices and ${num(ref.conv / KiB)} KiB of convolution history, or ${num(ref.fixed / KiB)} KiB together. Each token adds ${ref.full} × ${A} × ${W} × ${formats.b.bytes} B for keys and as much for values. Dividing by ${bytes(ref.perToken)} per token gives ${tokens(cross)}. The next token puts KV ahead by ${bytes(ref.perToken)}.`,
        `${ref.linear} 个线性层的矩阵占 ${bytes(ref.s)}，卷积历史占 ${num(ref.conv / KiB)} KiB，合计 ${num(ref.fixed / KiB)} KiB。每个 token 的 key 占 ${ref.full} × ${A} × ${W} × ${formats.b.bytes} B，value 也一样大。用总状态除以每个 token 的 ${bytes(ref.perToken)}，得到 ${tokens(cross)}。再来一个 token，KV 就多占 ${bytes(ref.perToken)}。`)
    ],
    how: [
      [L("Compute each chunk", "块内并行算"), L(`In the episode’s unnormalized head, S starts at zero. Each token adds k vᵀ and the query reads qᵀS. When keys and queries equal one, each chunk can compute its own running sums in parallel.`,
        "本集用一个不做归一化的注意力头举例。S 从零开始，每个 token 加入 k vᵀ，query 再读 qᵀS。key 和 query 都取 1 时，各块可以独立算出块内的前缀和。")],
      [L("Carry the last state", "传递最后的状态"), L(`The first chunk ends at ${example.carry}, so the second chunk’s local sums of ${list(example.local)} become ${list(example.second)}. Decode adds ${example.next} to ${example.last} in the same slot and reads ${example.output}.`,
        `第一块结束时状态是 ${example.carry}，第二块的局部和 ${list(example.local)} 加上它，得到 ${list(example.second)}。decode 就在原位给 ${example.last} 加上 ${example.next}，读出 ${example.output}。`)],
      [L("Keep both histories", "两种历史都要留"), L(`Qwen3-Next uses a gated update, so the arithmetic changes. Each linear layer still hands over its final state, while each full layer keeps the keys and values for every position.`,
        "Qwen3-Next 用门控来更新状态，具体算法不同。每个线性层仍然交出最终状态，每个全注意力层则保留所有位置的 key 和 value。")],
      [L("Count the write too", "写回也占带宽"), L(`A new token appends a pair to each KV head, but the linear layer rewrites its state. That’s why the smaller buffer can take more bandwidth.`,
        "每个 KV 头只需追加一对 key 和 value，线性层却要把更新后的状态写回。占用更小的缓冲区，读写量也可能更大。")]
    ],
    fine: [
      L(`The shapes follow Qwen3-Next-80B-A3B. Of ${layers} layers, ${ref.full} use full attention with ${A} KV heads of width ${W}. Each Gated DeltaNet layer has ${H} value heads and ${K} key heads of width ${D}. Its convolution covers ${channels} channels for queries, keys and values. For comparison, we also model ${largest.full} full attention layers with the same head sizes and weight budget.`,
        `形状取自 Qwen3-Next-80B-A3B。共 ${layers} 层，其中 ${ref.full} 个全注意力层各有 ${A} 个 ${W} 维 KV 头。每个 Gated DeltaNet 层有 ${H} 个 value 头和 ${K} 个 key 头，维度都是 ${D}。卷积覆盖 query、key 和 value 共 ${channels} 个通道。改成 ${largest.full} 个全注意力层是为了对比，假设各头维度和权重总字节数不变。`),
      L(`As in the episode’s serving model, requests share ${config.memory / GB} GB × ${100 * config.usable}% − ${config.weights / GB} GB of FP8 weights − ${config.reserve / GB} GB of workspace = ${(pool / GB).toFixed(1)} GB. We divide by bytes held at handoff and cap the batch at ${config.maxBatch}. Longer replies need more space. GB is decimal and MiB is binary.`,
        `沿用本集服务模型的假设。H200 的 ${config.memory / GB} GB 显存取 ${100 * config.usable}%，扣掉 ${config.weights / GB} GB 的 FP8 权重和 ${config.reserve / GB} GB 工作区，剩 ${(pool / GB).toFixed(1)} GB。按交接时每条请求的占用算能放几条，batch 上限为 ${config.maxBatch}。继续生成还要留空间。GB 用十进制，MiB 用二进制。`),
      L(`We assume ${100 * config.efficiency}% of the H200’s ${config.bandwidth / 1e12} TB/s peak bandwidth. We count one read and write of all linear state, one read of prior KV and one append. These transfer estimates omit weights, compute and launches. The precision settings change only how many bytes we count. Check kernel support, scales and accuracy before deploying, and profile prefill and decode separately.`,
        `带宽按 H200 峰值 ${config.bandwidth / 1e12} TB/s 的 ${100 * config.efficiency}% 算。线性层状态全部读写各一次，旧 KV 读一遍，再追加新 KV。这里只估算历史数据的读写时间，省略权重、计算和 kernel 启动开销。切换精度只估算存储变化，部署前要核对 kernel 支持、量化 scale 和精度，分别测 prefill 和 decode。`)
    ],
    links: [
      [L("Qwen3-Next-80B-A3B config", "Qwen3-Next-80B-A3B 配置"), "https://huggingface.co/Qwen/Qwen3-Next-80B-A3B-Instruct/blob/main/config.json"],
      [L("NVIDIA H200", "NVIDIA H200"), "https://www.nvidia.com/en-us/data-center/h200/"],
      [L("Chunked prefill in the episode", "本集的分块 prefill"), "index.html#chunks"]
    ]
  };
})();


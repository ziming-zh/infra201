/* One causal head in one layer. Both bench scales count query–key pairs.
   The second scale is the decode row, so no kernel timing assumptions enter. */
const BENCH = (() => {
  const config = { previous: "ABCDEFGH", instructions: "ABCDEF", edits: "PRS", question: "XY", reply: "Z", span: 2 };
  const { previous, instructions, edits, question, reply, span } = config;
  const n = previous.length, decode = n + reply.length;
  const triangle = x => x * (x + 1) / 2;
  const cold = triangle(n);
  const count = x => L(`${x} ${x === 1 ? "pair" : "pairs"}`, `${x} 对`);
  const kinds = {
    cached: { label: L("With cached keys", "与缓存 key 配对"), color: "blue" },
    fresh: { label: L("With new keys", "与新 key 配对"), color: "green" }
  };
  const formats = {
    keep: { label: L("Keep IDs", "保留 ID"), pattern: "solid" },
    edit: { label: L("Edit last", "改末尾"), pattern: "hatch" },
    ask: { label: L("Question", "提问"), pattern: "dots" }
  };
  const devices = [span, span * 2].map(block => ({
    block, label: L(`${block} tokens/block`, `每块 ${block} 个 token`)
  }));

  // Group adjacent rows for editing. The groups stay put when the cache block size changes.
  const parts = Array.from({ length: n / span }, (_, i) => {
    const start = i * span, end = start + span, fixed = start === instructions.length;
    const ids = fixed ? question : instructions.slice(start, end);
    const replacement = fixed ? ids : ids.slice(0, -1) + edits[i];
    const size = triangle(end) - triangle(start);
    const shape = `${start + 1} + ${end} = ${size}`;
    return { id: ids, label: L(ids, ids), kind: "fresh", start, end, replacement, size, shape: L(shape, shape),
      choices: fixed ? ["ask"] : ["keep", "edit"],
      why: fixed
        ? L(`The question always replaces ${previous.slice(start)} with ${ids}, so its queries see ${start + 1} and ${end} keys even on a hit.`,
          `问题固定把 ${previous.slice(start)} 换成 ${ids}，所以即使命中前缀，这两行 query 也要分别看 ${start + 1} 和 ${end} 个 key。`)
        : L(`On a miss these rows see ${start + 1} and ${end} keys. Changing ${ids} to ${replacement} breaks the match at position ${end}.`,
          `未命中时这两行分别看 ${start + 1} 和 ${end} 个 key。把 ${ids} 改成 ${replacement}，就从第 ${end} 个位置开始不同。`) };
  });
  const editable = parts.filter(p => p.choices.length > 1).map(p => p.id);
  const groups = [
    [L("All instructions", "全部指令"), editable]
  ];
  const base = Object.fromEntries(parts.map(p => [p.id, p.choices[0]]));
  const recipes = [
    { label: L("Only the question changes", "只换问题"), set: base },
    ...parts.filter(p => editable.includes(p.id)).map(p => ({
      label: L(`Also change ${p.id} → ${p.replacement}`, `同时改 ${p.id} → ${p.replacement}`),
      set: { ...base, [p.id]: "edit" }
    }))
  ];

  function measure(hit, lookup, matched, block) {
    const tail = n - hit, skipped = triangle(hit);
    const reads = { cached: hit * tail, fresh: triangle(tail) };
    const total = reads.cached + reads.fresh;
    // Explicit row counts also drive every cell and output in the inspector.
    const queries = Array.from({ length: decode }, (_, k) => {
      const i = k + 1, skip = i <= hit;
      return { i, skip, cached: skip ? 0 : hit, fresh: skip ? 0 : i - hit, pairs: skip ? 0 : i };
    });
    const duration = queries[n].pairs;
    const point = {
      label: lookup ? L("Cache lookup", "查前缀缓存") : L("Cache miss", "未命中"),
      detail: lookup ? L(`Matching prefix ${matched} / ${n} · Full blocks ${hit / block}`, `连续匹配 ${matched} 个 ID · ${hit / block} 个整块`)
        : L(`Empty cache · ${n} prompt tokens`, `缓存为空 · prompt 共 ${n} 个 token`)
    };
    const result = !lookup
      ? L(`Each query sees its own key and all earlier keys, so the ${n} rows cost ${total} pairs.`,
        `每个 query 都看自己和之前的 key，${n} 行共算 ${total} 对。`)
      : hit
        ? L(`Skipping ${hit} rows saves ${skipped} pairs. The remaining queries still use cached keys in ${reads.cached} of their ${total} pairs.`,
          `跳过 ${hit} 行能省 ${skipped} 对。剩下的 ${total} 对里，还有 ${reads.cached} 对用到了缓存的 key。`)
        : L(`The first edit falls inside the first block, so no block qualifies and all ${total} pairs remain.`,
          `开头只匹配了 ${matched} 个 ID，凑不齐一整块，${total} 对都得算。`);
    const view = {
      headline: count(total), estimate: count(duration),
      breakdown: Object.keys(kinds).map(k => [k, String(reads[k])]),
      formula: L(`${n} prompt keys + ${reply.length} for ${reply}`, `prompt 的 ${n} 个 key + ${reply} 自己的 ${reply.length} 个`),
      fit: L(`Prefill · ${tail} queries × ${hit} cached keys + ${reads.fresh} = ${count(total)}`,
        `Prefill · ${tail} 行 × ${hit} 个缓存 key + ${reads.fresh} = ${count(total)}`),
      result
    };
    return { hit, tail, skipped, reads, total, duration, queries, fits: true, point, view };
  }

  function model(state, device) {
    const block = devices[device].block;
    const prompt = parts.map(p => state[p.id] === "edit" ? p.replacement : p.id).join("");
    let matched = 0;
    while (matched < n && prompt[matched] === previous[matched]) matched++;
    const hit = Math.floor(matched / block) * block;
    const rows = [measure(0, false, matched, block), measure(hit, true, matched, block)];
    const sizes = {}, details = {};
    for (const p of parts) {
      sizes[p.id] = p.size;
      const ids = prompt.slice(p.start, p.end);
      details[p.id] = L(`Now ${ids} · ${p.size} pairs on a miss`, `当前 ${ids} · 未命中时算 ${p.size} 对`);
    }
    return { prompt, matched, block, sizes, details, rows, stores: [],
      summary: L(`Earlier ${previous} → Now ${prompt}`, `上次 ${previous} → 这次 ${prompt}`) };
  }

  const example = model(base, 0), [miss, hit] = example.rows;
  const middle = model(recipes[2].set, 0), changed = middle.rows[1];
  const wider = model(base, 1);
  const options = values => values.map(count);
  const presets = [
    { k: L("Prefill", "Prefill"), q: L("How many pairs remain after a hit?", "命中后还要算多少对？"),
      ask: L(`A miss costs ${miss.total} pairs. If the cache supplies the first ${hit.hit} tokens of ${example.prompt}, how many pairs does prefill still score?`,
        `未命中要算 ${miss.total} 对。${example.prompt} 的前 ${hit.hit} 个 token 命中缓存，prefill 还要算多少对？`),
      choices: options([hit.reads.fresh, hit.total, miss.total]), answer: 1, recipe: 0, device: 0,
      says: L("The prefix queries drop out, but their keys stay in use.", "前缀的 query 省了，key 还要用。"),
      explain: ({ rows: [a, b] }) => L(
        `Skipping ${b.hit} rows removes ${b.skipped} of ${a.total} pairs. The last rows cost ${b.queries[n - 2].pairs} + ${b.queries[n - 1].pairs} = ${b.total}. Of those, ${b.reads.cached} use cached keys and ${b.reads.fresh} use new keys.`,
        `跳过前 ${b.hit} 行，${a.total} 对里省了 ${b.skipped} 对。末尾两行还要算 ${b.queries[n - 2].pairs} + ${b.queries[n - 1].pairs} = ${b.total} 对，其中 ${b.reads.cached} 对用缓存的 key，${b.reads.fresh} 对用新算的 key。`),
      check: ({ rows: [a, b], prompt, block }) => prompt === "ABCDEFXY" && block === 2 &&
        a.total === 36 && b.hit === 6 && b.skipped === 21 && b.tail === 2 && b.queries[6].pairs === 7 &&
        b.queries[7].pairs === 8 && b.total === 15 && b.reads.cached === 12 && b.reads.fresh === 3 },
    { k: L("Block lookup", "按块匹配"), q: L("Can a later block still hit?", "后面相同的块还能命中吗？"),
      ask: L(`The cache holds ${previous} in blocks of ${middle.block}. You send ${middle.prompt}. How many tokens can you reuse?`,
        `缓存里是 ${previous}，每块 ${middle.block} 个 token。这次发来 ${middle.prompt}，能复用几个 token？`),
      choices: [changed.hit, middle.matched, changed.hit + middle.block].map(x => L(`${x} tokens`, `${x} 个 token`)),
      answer: 0, recipe: 2, device: 0, focusRow: parts[2].start,
      says: L(`Only ${middle.prompt.slice(0, changed.hit)} hits.`, `只有 ${middle.prompt.slice(0, changed.hit)} 命中。`),
      explain: ({ matched, block, prompt, rows: [, b] }) => L(
        `The first ${matched} IDs match, so only ${b.hit} tokens fill a complete block. ${prompt.slice(b.hit + block, instructions.length)} follows a different prefix, so prefill recomputes it too. That leaves ${b.total} pairs.`,
        `开头连续 ${matched} 个 ID 相同，只有前 ${b.hit} 个凑成整块。${prompt.slice(b.hit + block, instructions.length)} 的前文变了，也得重算，prefill 共算 ${b.total} 对。`),
      check: m => previous === "ABCDEFGH" && m.prompt === "ABCREFXY" && m.block === 2 &&
        m.matched === 3 && m.rows[1].hit === 2 && m.rows[1].total === 33 && m.rows[1].queries[4].pairs === 5 },
    { k: L("Decode", "Decode"), q: L("How far back can the reply see?", "回答能看到多早的内容？"),
      ask: L(`After ${hit.hit} tokens hit, the model feeds ${reply} back in at position ${decode}. How many keys can its query see?`,
        `前 ${hit.hit} 个 token 命中后，模型把回答的第一个 token ${reply} 放回第 ${decode} 个位置。它的 query 能看到几个 key？`),
      choices: [hit.queries[n].fresh, n, decode].map(x => L(`${x} keys`, `${x} 个 key`)),
      answer: 2, recipe: 0, device: 0, focusRow: n,
      says: L("Both decode rows span the full context.", "两边的 decode 都能看到完整上下文。"),
      explain: ({ rows: [a, b] }) => L(
        `${reply} sees all ${n} prompt keys and its own, so both rows have ${a.duration} pairs. On a hit, ${b.queries[n].cached} keys came from the cache and ${b.queries[n].fresh} were computed on this request.`,
        `${reply} 能看到 prompt 的全部 ${n} 个 key 和自己的 key，所以两边都算 ${a.duration} 对。命中时其中 ${b.queries[n].cached} 个来自缓存，${b.queries[n].fresh} 个由本次请求算出。`),
      check: ({ rows: [a, b] }) => n === 8 && decode === 9 && b.hit === 6 && a.duration === 9 &&
        b.duration === 9 && b.queries[8].cached === 6 && b.queries[8].fresh === 3 }
  ];

  // Both matrices share one row selection. Whole rows are native button targets
  // so the small output cells also work on touch screens and with the keyboard.
  function extra(el, { view }) {
    function add(parent, tag, cls, text) {
      const node = document.createElement(tag);
      node.className = cls;
      if (text !== undefined) node.textContent = text;
      parent.appendChild(node);
      return node;
    }
    if (!el.firstElementChild) {
      add(el, "style", "", `
        .where{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 18px;font-size:12.5px;color:var(--ink-3)}
        .where span{border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper)}
        .where .here{border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650}
        #bench.blind :is(#results,#extra){display:none}
        #bench #map{grid-template-columns:repeat(${parts.length},minmax(0,1fr))}
        #extra{margin-top:18px;padding-top:16px;border-top:1px solid var(--line-2)}
        #extra .masks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
        #extra .mask{width:100%;max-width:440px;justify-self:center;min-width:0;text-align:center}
        #extra .lineup{display:grid;grid-template-columns:1.3fr repeat(${decode},minmax(0,1fr)) 1.3fr;
          width:100%;height:32px;align-items:center;justify-items:center;font:650 13px/1 ui-monospace,Menlo,monospace;
          color:var(--ink-2);border:0;border-radius:5px;background:transparent;padding:0}
        #extra .lineup>*{min-width:0}
        #extra .lineup[aria-pressed=true]{background:var(--fill);box-shadow:inset 0 0 0 1px var(--ink-2);color:var(--ink)}
        #extra .decode{margin-top:7px;position:relative}
        #extra .decode:before{content:"";position:absolute;top:-4px;left:0;width:100%;border-top:1px dashed var(--line-2)}
        #extra .cached{--key:var(--blue);--soft:var(--blue-soft);--text:var(--blue-ink)}
        #extra .fresh{--key:var(--green);--soft:var(--green-soft);--text:var(--green-ink)}
        #extra .keys span{padding:5px 0;width:100%;border-bottom:3px solid var(--key);color:var(--text)}
        #extra .keys .used{background:var(--soft);box-shadow:inset 0 0 0 1px var(--key)}
        #extra .keys .boundary{border-right:2px solid var(--line-2)}
        #extra .lineup i{display:grid;place-items:center;width:min(76%,23px);aspect-ratio:1;border-radius:4px;
          background:var(--soft);color:var(--text)}
        #extra i.cached:after,#extra i.fresh:after{content:"";width:38%;aspect-ratio:1;background:var(--key)}
        #extra i.fresh:after{border-radius:50%}
        #extra [aria-pressed=true] i:is(.cached,.fresh){box-shadow:inset 0 0 0 1.5px var(--key)}
        #extra .lineup .skip{border:1px dashed var(--line-2);color:var(--ink-3)}
        #extra .skip:after{content:"";width:50%;height:1px;background:currentColor}
        #extra .lineup .out{background:var(--green);border-radius:2px}
        #extra .lineup .split{background:linear-gradient(135deg,var(--blue) 49%,var(--paper) 49% 51%,var(--green) 51%)}
        #extra .read{margin:12px 0 0;padding:9px 12px;background:var(--panel);border-radius:8px;font-size:14px}
        @media(max-width:650px){
          #extra .masks{gap:12px}
          #extra .mask{font-size:13px}
          #extra .lineup{font-size:11px;height:27px}
          #extra .lineup i{border-radius:2px;width:min(84%,19px)}
          #extra .keys .boundary{border-right-width:1px}
          #extra .read{font-size:13px}
          #bench .part .tag{font-size:10px}
        }
      `);
      const where = document.createElement("div");
      where.id = "where";
      where.className = "where";
      where.setAttribute("role", "group");
      where.setAttribute("aria-label", L("Where this sits in serving", "在推理流程中的位置"));
      MAP.forEach((stage, i) => {
        if (i) where.append("→");
        add(where, "span", HERE.includes(stage.id) ? "here" : "", stage.label);
      });
      document.getElementById("qs").before(where);
      add(el, "b", "", L("Which keys and values feed each output?", "每个输出用了哪些 K 和 V？"));
      add(el, "p", "guide", L(
        "Hover, focus or tap an output in the O column to light up its K/V above. Blue squares use cached keys, green dots use new keys and dashes mark skipped pairs. A split output uses both groups in one softmax.",
        "悬停、用键盘选中或轻点 O 列的输出，上方对应的 K/V 就会亮起。蓝色方点用缓存的 key，绿色圆点用新 key，短线表示跳过。输出格分成两个三角，表示两组一起做 softmax。"));
      add(el, "div", "masks");
      add(el, "p", "read").setAttribute("role", "status");
    }

    const masks = el.querySelector(".masks"), read = el.querySelector(".read");
    masks.replaceChildren();
    const tokens = view.prompt + reply;
    const panels = view.rows.map(m => {
      const box = add(masks, "section", "mask");
      const title = L(`${m.point.label} · ${m.total} + ${m.duration} pairs`, `${m.point.label} · ${m.total} + ${m.duration} 对`);
      add(box, "b", "", m.point.label);
      add(box, "div", "cap", L("K/V by token", "各 token 的 K/V"));
      box.setAttribute("aria-label", title);
      const header = add(box, "div", "lineup keys");
      add(header, "b", "", L("Q", "Q"));
      const keys = Array.from(tokens, (id, j) => {
        const boundary = (j + 1) % view.block === 0;
        const kind = j < m.hit ? "cached" : "fresh";
        return add(header, "span", kind + (boundary ? " boundary" : ""), id);
      });
      add(header, "b", "", L("O", "O"));
      const buttons = m.queries.map((q, index) => {
        const button = add(box, "button", "lineup" + (index === n ? " decode" : ""));
        button.type = "button";
        add(button, "b", "", String(q.i));
        keys.forEach((key, j) => add(button, "i", j >= q.i ? "" : q.skip ? "skip" : j < q.cached ? "cached" : "fresh"));
        add(button, "i", q.skip ? "skip" : q.cached ? "out split" : "out");
        const label = q.skip ? L(`Q${q.i} skipped`, `跳过 Q${q.i}`)
          : L(`Q${q.i} sees ${tokens.slice(0, q.i)} · ${q.cached} cached + ${q.fresh} new = ${count(q.pairs)}`,
              `Q${q.i} 看 ${tokens.slice(0, q.i)} · 缓存 ${q.cached} + 新算 ${q.fresh} = ${q.pairs} 对`);
        button.setAttribute("aria-label", m.point.label + " · " + label);
        button.onmouseenter = button.onfocus = button.onclick = () => inspect(index);
        return button;
      });
      return { keys, buttons };
    });
    let selected = -1;
    function inspect(index) {
      if (selected === index) return;
      selected = index;
      panels.forEach(({ keys, buttons }, k) => {
        const q = view.rows[k].queries[index];
        keys.forEach((key, j) => key.classList.toggle("used", j < q.pairs));
        buttons.forEach((button, j) => button.setAttribute("aria-pressed", String(j === index)));
      });
      const a = view.rows[0].queries[index], b = view.rows[1].queries[index];
      const ids = tokens.slice(0, a.pairs);
      read.textContent = b.skip
        ? L(`Q${a.i} would use K/V from ${ids} on a miss. The cache supplies this token’s K/V, so prefill skips this row and saves ${count(a.pairs)}.`,
            `未命中时，Q${a.i} 要用 ${ids} 的 K/V。这个 token 的 K/V 已有缓存，所以 prefill 跳过整行 ${a.pairs} 对。`)
        : L(`Q${a.i} uses K/V from ${ids} in both cases. After the lookup, the row costs ${b.cached} cached + ${b.fresh} new = ${count(b.pairs)}.`,
            `两边的 Q${a.i} 都用 ${ids} 的 K/V。查缓存后，${b.cached} 个缓存 key 加上 ${b.fresh} 个新 key，共算 ${b.pairs} 对。`);
    }
    // The kit exposes the selected question through the cards' pressed state.
    const cards = Array.from(document.querySelectorAll("#qs .q"));
    const preset = presets[cards.findIndex(card => card.getAttribute("aria-pressed") === "true")];
    inspect(preset?.focusRow ?? (view.rows[1].hit || n - 1));
  }

  // The previous lab's shared-document workload, with the same pair accounting.
  const shared = 16000, own = 500, block = 16;
  const reused = Math.floor(shared / block) * block;
  const tail = shared + own - reused, cross = reused * tail, local = triangle(tail);
  const num = x => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return {
    config, kinds, formats, devices, parts, groups, recipes, presets, model, extra,
    bytes: count, time: count, laneValue: count,
    limits: { part: Math.max(...parts.map(p => p.size)), store: cold, total: cold, duration: decode },
    lede: L("Your server has already seen the instructions, but the user’s question has changed. Which attention rows can you skip? Edit the instructions or change the cache block size, then trace an output back to its keys and values.",
      "服务已经处理过同一段指令，这次用户换了个问题。哪些 attention 行能跳过？改一处指令，或换个缓存块大小，再从一个输出反查它用到的 K 和 V。"),
    mapTitle: L("How much work does each part cost on a miss?", "没命中时，每段要算多少对？"),
    guide: L(`Each letter is a token ID. Bar height counts query–key pairs for ${span} adjacent rows on a miss. Select an instruction pair to change its last ID. The question stays ${question}.`,
      `每个字母代表一个 token ID。柱高表示未命中时相邻 ${span} 行要算的 query 和 key 配对数。点一段指令可以改末尾的 ID，问题固定为 ${question}。`),
    common: L("Pairs on a miss", "未命中时的配对"),
    storeTitle: L("Same prompt in both runs", "两边用同一条 prompt"),
    hint: L("A block can match only if every earlier ID matches too. Try changing the middle of the instructions while keeping the end the same.",
      "块内和前面的 ID 都相同，才能复用这一块。试着只改指令中间，保留末尾。"),
    budgetTitle: L("How much attention work remains?", "还要算多少对？"),
    budgetHint: L(`One head in one layer. The first bar counts prefill pairs. The second counts the next decode row when the model feeds ${reply} back in.`,
      `只看一层的一个头。第一条统计 prefill 的配对，第二条统计把 ${reply} 送回模型时，下一行 decode 要算的配对。`),
    mode: L("Tokens per cache block", "每个缓存块的 token 数"),
    cost: L("Prefill", "Prefill"), duration: L("Decode", "Decode"), hypothetical: L("Decode", "Decode"),
    worked: [
      L(`What if ${num(shared)} tokens of shared documents precede a ${own}-token question?`,
        `如果共享文档长 ${num(shared)} 个 token，后面跟着 ${own} 个 token 的问题呢？`),
      L(`With ${block} tokens per block, all ${num(reused / block)} document blocks hit. The question still costs ${tail} × ${num(reused)} = ${num(cross)} pairs with cached keys, plus ${num(local)} with new keys. That’s ${num(cross + local)} pairs per head, down from ${num(triangle(shared + own))} on a miss.`,
        `每块 ${block} 个 token，文档的 ${num(reused / block)} 块全部命中。问题仍要和缓存的 key 算 ${tail} × ${num(reused)} = ${num(cross)} 对，再和新 key 算 ${num(local)} 对。每个头从未命中的 ${num(triangle(shared + own))} 对降到 ${num(cross + local)} 对。`)
    ],
    how: [
      [L("Match whole blocks", "按整块匹配"), L(`With ${example.block} tokens per block, the first ${example.matched} IDs fill ${hit.hit / example.block} blocks. With ${wider.block} per block, only ${wider.rows[1].hit} tokens qualify because the question changes the last block.`,
        `开头 ${example.matched} 个 ID 相同，每块 ${example.block} 个 token 就能复用 ${hit.hit / example.block} 块。换成每块 ${wider.block} 个，问题改动了最后一块，只能复用前 ${wider.rows[1].hit} 个 token。`)],
      [L("Skip the prefix queries", "跳过前缀的 query"), L(`Causal attention keeps later edits from changing earlier K/V. With ${hit.hit} tokens cached, the first new query still needs all ${hit.hit} cached keys plus its own.`,
        `因果 attention 让后面的改动影响不到前面的 K/V。命中 ${hit.hit} 个 token 后，第一行新 query 仍得看这 ${hit.hit} 个缓存 key 和自己的 key。`)],
      [L("Mix the values", "给 V 加权求和"), L("Each query uses one softmax across all its visible keys. The triangles in an output show where its inputs came from. The attention scores determine the weights.",
        "每行 query 对所有可见 key 一起做 softmax。输出格的三角形标出输入来自哪一组，权重由 attention 分数决定。")],
      [L("Feed the reply back in", "把回答送回模型"), L(`The last prompt row predicts ${reply}. When the model uses ${reply} to predict the next token, the entire prompt is still visible, whether the cache hit or missed.`,
        `prompt 的最后一行预测出 ${reply}。再用 ${reply} 预测下一个 token 时，无论之前有没有命中，整段 prompt 仍然可见。`)]
    ],
    fine: [
      L(`The episode uses ${previous} and ${example.prompt} as exact token IDs. All earlier blocks are resident, and both requests use the same model, adapter, positions and cache namespace. The block sizes illustrate full-block reuse. The longer example uses the original lab’s workload.`,
        `沿用本集的 ${previous} 和 ${example.prompt}，每个字母对应一个确定的 token ID。上次的块都还在缓存里，两次请求使用相同的模型、adapter、位置和缓存命名空间。块大小用来演示整块复用，长文档例子沿用原实验的负载。`),
      L("Each pair counts a query scoring one key under a full causal mask. A kernel can tile those operations and share memory reads, so the counts alone can’t predict latency.",
        "按完整因果掩码计数，一个 query 和一个 key 算一次分数就记一对。kernel 可以分块计算、共用读取，单靠配对数推不出耗时。")
    ],
    links: [
      [L("Episode example", "本集示例"), "index.html#blocks"],
      [L("vLLM prefix caching", "vLLM 前缀缓存设计"), "https://docs.vllm.ai/en/latest/design/prefix_caching/"],
      [L("Attention Is All You Need", "Attention Is All You Need"), "https://arxiv.org/abs/1706.03762"]
    ]
  };
})();

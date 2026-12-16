/* One source rank's slice of an MoE all-to-all. Payload in bytes, time in seconds. */
const BENCH = (() => {
  const config = { hidden: 4096, bf16: 2, tokens: 4096, efficiency: .8, latency: 40e-6,
    dispatch: .002, compute: .003, chunks: 2 };
  const { hidden, bf16, tokens, efficiency, latency, dispatch, compute, chunks } = config;
  const width = hidden * bf16;
  const experts = [
    { id: "a", name: L("A", "A"), weight: .25, value: 8 },
    { id: "b", name: L("B", "B"), weight: .75, value: 4 }
  ];
  const gpu = i => L(`GPU ${i}`, `GPU ${i}`);
  const devices = [
    { label: L("NVLink", "NVLink"), rate: 450 * GB },
    { label: L("InfiniBand", "InfiniBand"), rate: 400 * GB / 8 }
  ];
  const formats = {
    one: { label: gpu(1), pattern: "solid" },
    two: { label: gpu(2), pattern: "hatch" },
    bf: { label: L("BF16", "BF16"), pattern: "dots" }
  };
  const kinds = { x: { label: L("Activation", "激活"), color: "green" } };
  const copies = n => L(n === 1 ? `${n} copy` : `${n} copies`, `${n} 份`);
  const ms = t => L(`${+(1000 * t).toFixed(2)} ms`, `${+(1000 * t).toFixed(2)} ms`);
  const parts = [
    { label: L("Token x", "输入 x"), note: L(`${hidden} × BF16`, `${hidden} × BF16`),
      why: L(`The source GPU holds one row of ${hidden} values, so x takes ${fmtB(width)}.`,
        `源卡上这个 token 的激活 x 有 ${hidden} 个数，占 ${fmtB(width)}。`) },
    { label: L("Router", "Router"), note: L(`top-${experts.length}`, `top-${experts.length}`),
      why: L(`The router gives A a weight of ${experts[0].weight} and B a weight of ${experts[1].weight}. Both read x in full.`,
        `router 给 A 和 B 的权重分别是 ${experts[0].weight} 和 ${experts[1].weight}，两位专家都要读完整的 x。`) },
    ...experts.map(e => ({
      id: e.id, label: L(`Expert ${e.name} · w = ${e.weight}`, `专家 ${e.name} · 权重 ${e.weight}`), kind: "x", choices: ["one", "two"],
      shape: L(`1 × ${hidden}`, `1 × ${hidden}`),
      why: L(`${e.name} needs the full input row on its GPU. Its weight of ${e.weight} applies to the output.`,
        `${e.name} 所在的卡要拿到一整行输入，权重 ${e.weight} 乘在输出上。`)
    })),
    { label: L("Combine", "Combine"), note: L("Σ w·E(x)", "Σ w·E(x)"),
      why: L("The source matches each result to its token and applies that expert’s weight once.",
        "源卡把结果对回原来的 token，每份结果乘上对应的权重，再相加。") },
    { id: "send", label: L("Dispatch", "分发"), kind: "x", choices: ["bf"],
      shape: L(`copies × ${hidden}`, `份数 × ${hidden}`),
      why: L("The payload stays in BF16 so each copy has the same size. Open this row to compare two schedules.",
        "传输格式固定为 BF16，每份激活一样大。点开这一行可以比较两种分块调度。") }
  ];
  const base = { a: "one", b: "two", send: "bf" };
  const recipes = [
    { label: L(`A on ${gpu(1)}, B on ${gpu(2)}`, `A 在 ${gpu(1)}，B 在 ${gpu(2)}`), set: base },
    { label: L(`Both on ${gpu(1)}`, `都在 ${gpu(1)}`), set: { ...base, b: "one" } },
    { label: L(`Both on ${gpu(2)}`, `都在 ${gpu(2)}`), set: { ...base, a: "two" } }
  ];
  const points = [
    { label: L("Per expert", "按专家发"), detail: L("Send x for every route", "每条路由发一份 x") },
    { label: L("Per GPU", "按目的卡发"), detail: L("Group routes by destination", "先把同一张卡的路由合在一起") }
  ];

  // A separate scheduling example from the talk, independent of link bandwidth.
  const serial = chunks * (dispatch + compute);
  const overlap = dispatch + (chunks - 1) * Math.max(dispatch, compute) + compute;
  const saved = serial - overlap;
  const lane = {
    title: L("How much of dispatch can the first GEMM hide?", "第一块的 GEMM 能盖住多少分发时间？"),
    note: L(`The talk uses ${chunks} independent chunks. Each takes ${ms(dispatch)} to send and ${ms(compute)} to compute. The mark shows the serial finish.`,
      `讲解里把 batch 切成 ${chunks} 个独立的块，每块分发 ${ms(dispatch)}，计算 ${ms(compute)}。竖线标出串行结束的时刻。`),
    rows: [
      [L("Serial", "串行"), serial],
      [L("Overlap", "重叠"), overlap]
    ],
    reference: serial,
    result: L(`Sending the second chunk at ${ms(dispatch)} instead of ${ms(dispatch + compute)} saves ${ms(saved)}. The first send and the last GEMM still take ${ms(dispatch + compute)} together.`,
      `第二块从 ${ms(dispatch + compute)} 提前到 ${ms(dispatch)} 开始发，省下 ${ms(saved)}。第一块的分发和最后一块的 GEMM 仍要花 ${ms(dispatch + compute)}。`)
  };

  function model(state, device) {
    const link = devices[device], bw = link.rate * efficiency;
    const routes = experts.map(e => ({ ...e, gpu: formats[state[e.id]].label, term: e.weight * e.value }));
    const sum = routes.reduce((v, r) => v + r.term, 0);
    const destinations = [...new Set(routes.map(r => r.gpu))];
    // Keep the route records even when several refer to the same send-buffer row.
    const separate = routes.map(r => [r]);
    const grouped = destinations.map(g => routes.filter(r => r.gpu === g));
    const rows = [separate, grouped].map((packets, i) => {
      const count = packets.length, total = count * width, payload = tokens * total;
      const duration = latency + payload / bw;
      const result = count > destinations.length
        ? L(`Sending x twice to ${destinations[0]} adds ${fmtB((count - destinations.length) * width * tokens)} to this batch.`,
          `同一份 x 往 ${destinations[0]} 发了两次，整个 batch 多传 ${fmtB((count - destinations.length) * width * tokens)}。`)
        : count < routes.length
        ? L(`${destinations[0]} can feed both experts from ${copies(count)}, so the batch sends ${fmtB(payload)}.`,
          `${destinations[0]} 收到 ${copies(count)} x 就能分给两位专家，整个 batch 只传 ${fmtB(payload)}。`)
        : i === 0
        ? L(`Each expert gets a full row, so ${copies(count)} leave the source for each token.`,
          `每位专家各拿一整行，源卡为每个 token 发出 ${copies(count)}。`)
        : L(`The experts sit on different GPUs, so grouping still sends ${copies(count)} per token.`,
          `两位专家分在不同的卡上，按目的卡分组后，每个 token 仍要发 ${copies(count)}。`);
      return { point: points[i], packets, count, payload, total, reads: { x: total }, duration, fits: true,
        view: {
          headline: copies(count), breakdown: [ ["x", fmtB(total)] ], estimate: ms(duration),
          formula: L(`${fmtB(payload)} ÷ ${bw / GB} GB/s + ${fmtT(latency)}`,
            `${fmtB(payload)} ÷ ${bw / GB} GB/s + ${fmtT(latency)}`),
          fit: L(`${tokens} tokens × ${fmtB(total)} = ${fmtB(payload)}`, `${tokens} 个 token × ${fmtB(total)} = ${fmtB(payload)}`),
          result
        } };
    });
    const sizes = Object.fromEntries(routes.map(r => [r.id, width]));
    const details = Object.fromEntries(routes.map(r => [r.id, L(`${r.gpu} · ${fmtB(width)}`, `${r.gpu} · ${fmtB(width)}`)]));
    sizes.send = rows[1].total;
    details.send = rows.map(r => L(`${r.point.label} · ${fmtB(r.total)}`, `${r.point.label} ${fmtB(r.total)}`)).join(" / ");
    return { rows, routes, destinations, sum, sizes, details, lanes: { send: lane },
      stores: [{ id: "send", values: rows.map(r => r.total) }],
      summary: L(`${routes.length} routes → ${destinations.length} remote ${destinations.length === 1 ? "GPU" : "GPUs"}`,
        `${routes.length} 条路由 → ${destinations.length} 张远端卡`) };
  }

  const together = model(recipes[1].set, 0), apart = model(base, 0);
  const [a, b] = apart.routes;
  const equation = routes => routes.map(r => `${r.weight} × ${r.value}`).join(" + ");
  const presets = [
    { k: L("Dispatch", "分发"), q: L("Can A and B share x?", "A 和 B 能共用一份 x 吗？"),
      ask: L(`Both experts sit on ${gpu(1)}, away from the source. What’s the smallest number of copies of x that must cross the link?`,
        `两位专家都在远端的 ${gpu(1)} 上。源卡最少要把 x 传几份？`),
      choices: [0, together.rows[1].count, together.rows[0].count].map(copies), answer: 1, recipe: 1, device: 0,
      says: L("The receiver can share x locally.", "目的卡可以在本地把 x 分给两位专家。"),
      check: m => m.routes.length === 2 && m.destinations.length === 1 && m.destinations[0] === gpu(1)
        && m.rows[0].count === 2 && m.rows[0].total === 16384 && m.rows[0].payload === 64 * MiB
        && m.rows[1].count === 1 && m.rows[1].total === 8192 && m.rows[1].payload === 32 * MiB
        && m.rows[1].packets[0].length === 2 && tokens === 4096,
      explain: m => {
        const [each, shared] = m.rows;
        return L(`The sender keeps both routes and sends ${copies(shared.count)} of x. That cuts traffic from ${fmtB(each.total)} to ${fmtB(shared.total)} per token, so the buffer for ${tokens} tokens shrinks from ${fmtB(each.payload)} to ${fmtB(shared.payload)}.`,
          `两条路由都保留，x 只传 ${copies(shared.count)}，每个 token 从 ${fmtB(each.total)} 减到 ${fmtB(shared.total)}。${tokens} 个 token 的发送缓冲区就从 ${fmtB(each.payload)} 减到 ${fmtB(shared.payload)}。`);
      } },
    { k: L("Combine", "合并"), q: L("What changes when B moves?", "把 B 挪到另一张卡，什么会变？"),
      ask: L(`Move B off A’s GPU. For one output coordinate, A gives ${a.value} and B gives ${b.value}, with weights ${a.weight} and ${b.weight}. How many copies must you send, and what comes back after combine?`,
        `把 B 挪到另一张远端卡。看输出的一个分量，A 算出 ${a.value}，B 算出 ${b.value}，权重分别是 ${a.weight} 和 ${b.weight}。最少传几份 x，combine 后这个分量是多少？`),
      choices: [
        [together.rows[1].count, together.sum], [apart.rows[1].count, a.term], [apart.rows[1].count, apart.sum]
      ].map(([n, y]) => L(`${copies(n)} · y = ${y}`, `${copies(n)} · y = ${y}`)),
      answer: 2, recipe: 0, device: 0, open: "b",
      says: L("Moving B adds a destination and leaves the sum alone.", "B 换了卡，多了一个目的地，加权和没变。"),
      check: m => m.destinations.length === 2 && m.rows.every(r => r.count === 2 && r.total === 16384)
        && m.routes[0].weight === .25 && m.routes[0].value === 8 && m.routes[0].term === 2
        && m.routes[1].weight === .75 && m.routes[1].value === 4 && m.routes[1].term === 3
        && m.sum === 5 && together.sum === m.sum && together.rows[1].count === 1,
      explain: m => L(`The GPUs now need ${copies(m.rows[1].count)} in all. Combine still gives ${equation(m.routes)} = ${m.sum}. Getting ${m.routes[0].term} would mean you lost B’s contribution.`,
        `现在要传 ${copies(m.rows[1].count)}。combine 仍然算出 ${equation(m.routes)} = ${m.sum}。如果只得到 ${m.routes[0].term}，说明漏掉了 B 的贡献。`) },
    { k: L("Overlap", "重叠"), q: L("How early can the last GEMM finish?", "最后一个 GEMM 最早何时算完？"),
      ask: L(`Each of ${chunks} independent chunks takes ${ms(dispatch)} to send and ${ms(compute)} to compute. They have separate buffers and share one compute stream. If transfers can overlap compute, when can the last GEMM finish?`,
        `${chunks} 个独立的块，每块分发要 ${ms(dispatch)}，计算要 ${ms(compute)}。两块各用自己的缓冲区，共用一条计算 stream。分发和计算可以重叠，最后一个 GEMM 最早何时算完？`),
      choices: [overlap, chunks * compute, serial].map(ms), answer: 0, recipe: 1, device: 0, open: "send",
      says: L("The second send fits inside the first GEMM.", "第一块做 GEMM 时，第二块就能发完。"),
      check: m => chunks === 2 && dispatch === .002 && compute === .003 && dispatch + compute === .005
        && m.lanes.send.rows[0][1] === .010 && m.lanes.send.rows[1][1] === .008 && saved === .002
        && dispatch * 2 === .004 && chunks * compute === .006 && dispatch <= compute,
      explain: m => L(`The second send runs from ${ms(dispatch)} to ${ms(2 * dispatch)}. Its GEMM waits until ${ms(dispatch + compute)}, so the pair finishes in ${ms(m.lanes.send.rows[1][1])} instead of ${ms(serial)}.`,
        `第二块从 ${ms(dispatch)} 发到 ${ms(2 * dispatch)}，等到 ${ms(dispatch + compute)} 才能开始 GEMM。两块共用 ${ms(m.lanes.send.rows[1][1])}，串行则要 ${ms(serial)}。`) }
  ];

  // The kit owns the transitions. This static trace shows which routes use each row.
  function extra(el, { view }) {
    function add(parent, tag, text, cls) {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      if (cls) node.className = cls;
      parent.appendChild(node);
      return node;
    }
    if (!el.firstChild) {
      const where = document.createElement("div");
      where.id = where.className = "where";
      MAP.forEach((stage, i) => {
        if (i) where.append("→");
        const here = HERE.includes(stage.id);
        const chip = add(where, "span", stage.label, here ? "here" : "");
        if (here) chip.setAttribute("aria-current", "step");
      });
      document.getElementById("lede").after(where);
      add(el, "style", `
        .where{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 18px;font-size:12.5px;color:var(--ink-3)}
        .where span{border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper)}
        .where .here{border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650}
        .blind #extra figure{display:none}
        #extra figure{margin:16px 0 0;border-top:1px solid var(--line);padding-top:12px}
        #extra .sends{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;font-size:13.5px}
        #extra .packets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:6px 0 12px;text-align:center}
        #extra .packet{border:1.5px dashed var(--orange-ink);border-radius:7px;background:var(--panel);padding:5px 0;color:var(--orange-ink)}
        #extra .packet b{display:block;color:var(--green-ink);background:var(--green-soft);margin:0 4px 4px;border-radius:4px}
        #extra .targets{color:var(--ink-2);margin-top:3px}
        #extra .result{font-size:14px}
        @media(max-width:650px){
          #map{grid-template-columns:repeat(2,minmax(0,1fr))}
          #map .op:last-child{grid-column:1/-1}
          #extra .sends{gap:12px;font-size:12px}
          #extra .packets{gap:4px}
        }
      `);
      const fig = add(el, "figure");
      add(fig, "b", L("Who reads each copy of x?", "每份 x 交给谁？"));
      add(fig, "p", L(`Each dashed box is one ${fmtB(width)} row in the all-to-all send buffer. The arrow shows who reads it on arrival.`,
        `每个虚线框是 all-to-all 发送缓冲区里的一行，占 ${fmtB(width)}。箭头指向目的卡上读取这一行的专家。`), "guide");
      const grid = add(fig, "div", "", "sends");
      for (const point of points) {
        const col = add(grid, "div");
        add(col, "b", point.label);
        add(col, "div", "", "packets");
      }
      add(fig, "figcaption", "", "result");
    }
    el.querySelectorAll(".packets").forEach((box, i) => {
      box.textContent = "";
      for (const routes of view.rows[i].packets) {
        const cell = add(box, "div");
        const packet = add(cell, "div", "", "packet");
        add(packet, "b", L("x", "x"));
        add(packet, "span", routes[0].gpu);
        const names = routes.map(r => r.name).join(" + ");
        add(cell, "div", L(`↓ ${names}`, `↓ ${names}`), "targets");
      }
    });
    const [each, shared] = view.rows;
    const result = L(`Sending per GPU takes ${copies(shared.count)} for ${view.routes.length} routes. Both policies give y = ${equation(view.routes)} = ${view.sum}.`,
      `按目的卡发，${view.routes.length} 条路由共传 ${copies(shared.count)} x。两种发法都得到 y = ${equation(view.routes)} = ${view.sum}。`);
    el.querySelector("figcaption").textContent = result;
    el.querySelector("figure").setAttribute("aria-label", L(`${each.point.label} · ${copies(each.count)}. ${result}`,
      `${each.point.label} ${copies(each.count)}。${result}`));
  }

  const maxBytes = width * experts.length;
  const slow = devices[1], slowRate = slow.rate * efficiency;
  const batch = together.rows[1].payload;
  const before = together.rows[0].duration, after = together.rows[1].duration;
  return {
    config, parts, formats, kinds, devices, recipes, presets, model, extra,
    groups: [
      [L("Move both experts", "同时移动两位专家"), experts.map(e => e.id)],
      [L("Inspect dispatch timing", "查看分发与计算的重叠"), ["send"]]
    ],
    bytes: fmtB, time: ms, laneValue: ms,
    limits: { part: width, store: maxBytes, total: maxBytes,
      duration: niceStep(latency + tokens * maxBytes / slowRate) },
    lede: L("You’re packing a send buffer for an MoE layer. The router picked A and B for the same token. Move either expert between remote GPUs and compare sending x for every route with sending it once to each GPU.",
      "你要给 MoE 层准备发送缓冲区。router 为同一个 token 选了 A 和 B。点任一位专家换张远端卡，看看按专家发和按目的卡发，哪种能少传几份 x。"),
    mapTitle: L("From token x to the expert inputs", "从 token 的激活 x 到专家输入"),
    guide: L(`Each green block is a full ${fmtB(width)} input. The pattern tells you which GPU holds the expert. Select A or B to move it.`,
      `每个绿色块是一整行 ${fmtB(width)} 的输入，纹理表示专家在哪张卡。点 A 或 B 可以换卡。`),
    storeTitle: L("How much does one token send?", "一个 token 要发多少数据？"),
    common: L("Both expert inputs", "两位专家的输入"),
    hint: L("The top strip counts what the experts read. Dispatch counts what leaves the source GPU.",
      "上排是两位专家各自要读的输入，下排是源卡发出去的激活。"),
    budgetTitle: L("How many copies cross the link?", "跨链路传了几份？"),
    budgetHint: L(`The count is per token. For the time estimate, all ${tokens} tokens on one source GPU take these routes and share its outgoing bandwidth.`,
      `份数按单个 token 算。估算耗时时，假设源卡上的 ${tokens} 个 token 都走图中的路由，共用这张卡的发送带宽。`),
    mode: L("Outgoing link", "发送链路"), cost: L("Copies per token", "每个 token 发出"),
    duration: L("Batch dispatch", "整个 batch 的分发耗时"), hypothetical: L("Estimated dispatch", "预计分发耗时"),
    worked: [
      L(`If both experts sit together, does halving the bytes halve the time on ${devices[0].label}?`,
        `两位专家在同一张卡上，字节数减半，${devices[0].label} 上的分发时间也减半吗？`),
      L(`The shared buffer holds ${tokens} × ${hidden} × ${bf16} B = ${fmtB(batch)}. At ${devices[0].rate * efficiency / GB} GB/s, sending it takes ${ms(after - latency)} plus ${fmtT(latency)} to start the exchange. That fixed cost stays, so dispatch falls from ${ms(before)} to ${ms(after)}.`,
        `合并后要发 ${tokens} × ${hidden} × ${bf16} B = ${fmtB(batch)}。按 ${devices[0].rate * efficiency / GB} GB/s 算，传数据要 ${ms(after - latency)}，启动通信还要 ${fmtT(latency)}。启动开销没变，分发时间从 ${ms(before)} 降到 ${ms(after)}。`)
    ],
    how: [
      [L("Read the router’s choices", "看 router 选了谁"),
        L(`A and B both need x. The router records a weight of ${a.weight} for A and ${b.weight} for B so the source can combine their results later.`,
          `A 和 B 都需要 x。router 记下 A 的权重 ${a.weight} 和 B 的权重 ${b.weight}，等结果回来再做加权求和。`)],
      [L("Pack by destination", "按目的卡打包"),
        L(`For each token, put one row in the send buffer for each distinct remote GPU. Putting A and B together cuts the payload from ${fmtB(apart.rows[1].total)} to ${fmtB(together.rows[1].total)} because the receiver can reuse the row.`,
          `对每个 token，每张不同的远端目的卡在发送缓冲区占一行。A 和 B 放在一起，就能共用收到的这一行，传输量从 ${fmtB(apart.rows[1].total)} 降到 ${fmtB(together.rows[1].total)}。`)],
      [L("Check the return", "核对回传结果"),
        L(`Sharing x leaves both routes intact. For the coordinate shown here, A contributes ${a.term} and B contributes ${b.term}, so the source gets ${apart.sum} in either placement.`,
          `共用 x 也得保留两条路由。图里这个分量，A 贡献 ${a.term}，B 贡献 ${b.term}，无论怎么放，源卡都该得到 ${apart.sum}。`)],
      [L("Overlap the next send", "提前发下一块"),
        L(`With separate buffers, the second chunk can travel while the first computes. The talk’s example saves ${ms(saved)}. A busy receiver or a late combine can eat into that saving, so check the slowest GPU.`,
          `缓冲区分开，第一块做计算时就能分发第二块。讲解里的例子省了 ${ms(saved)}。接收端太忙或 combine 太晚都可能抵消这点收益，要看最慢的那张卡。`)]
    ],
    fine: [
      L(`The episode supplies the router weights and sample outputs. The original MoE lab uses ${hidden} BF16 values per token and ${tokens} tokens per GPU. Here all picks are remote and dispatch is direct. Only outgoing activations count. Local picks, route metadata, padding and return traffic are outside this budget.`,
        `路由权重和输出示例取自本集讲解。沿用原实验的设定，每个 token 有 ${hidden} 个 BF16 数，每张卡有 ${tokens} 个 token。这里选中的专家都在远端，源卡直接发往目的卡。只统计发出的激活，不计本卡路由、路由元数据、补齐和回传。`),
      L(`The H100 SXM example uses ${devices[0].rate / GB} GB/s one way over NVLink within a node or one ${slow.rate * 8 / GB} Gb/s InfiniBand adapter per GPU across nodes. As in the lab, assume ${efficiency * 100}% of line rate and ${fmtT(latency)} per all-to-all. This estimates one sender’s time. Other ranks may finish later.`,
        `H100 SXM 机内走 NVLink，单向 ${devices[0].rate / GB} GB/s。跨机时每张卡配一块 ${slow.rate * 8 / GB} Gb/s 的 InfiniBand 网卡。沿用原实验的假设，带宽取线速的 ${efficiency * 100}%，每次 all-to-all 另加 ${fmtT(latency)}。这里只估算一张卡发送所需的时间，其他卡可能更晚完成。`),
      L(`The overlap question uses the talk’s fixed times of ${ms(dispatch)} for dispatch and ${ms(compute)} for a GEMM per chunk, independently of the link estimate. It assumes one communication stream and one compute stream with no contention, and stops before combine.`,
        `重叠问题单独用讲解里的固定耗时，每块分发 ${ms(dispatch)}，GEMM 用 ${ms(compute)}，与上面的链路估算无关。假设通信和计算各用一条 stream，互不争用资源，计时到 combine 前为止。`)
    ],
    links: [
      [L("Episode · dispatch", "本集讲解 · 分发"), "index.html#copies"],
      [L("Episode · overlap", "本集讲解 · 重叠"), "index.html#overlap"],
      [L("NVIDIA H100", "NVIDIA H100"), "https://www.nvidia.com/en-us/data-center/h100/"],
      [L("NVIDIA DGX H100", "NVIDIA DGX H100"), "https://www.nvidia.com/en-us/data-center/dgx-h100/"],
      [L("The Scaling Book · collectives", "The Scaling Book · 集合通信"), "https://jax-ml.github.io/scaling-book/sharding/"]
    ]
  };
})();

/* story.js supplies the two batches. Use lab.js's nominal token sizes and
   single-request inference model. Here the agent explicitly searches memory
   and inspects the selected losses in a Python session before answering. */
const TRAJECTORY = (() => {
  const loss = [4, 8, 0, 0], previous = [1, 1, 0, 0], current = [1, 1, 1, 0];
  const vector = xs => `[${xs.join(", ")}]`;
  const sum = xs => xs.reduce((a, b) => a + b, 0);
  function measure(bits) {
    const values = loss.filter((_, i) => bits[i]);
    const total = sum(values), count = values.length, mean = total / count;
    return { bits, values, total, count, mean, equation: `${total} ÷ ${count} = ${mean}` };
  }
  const old = measure(previous), target = measure(current), full = measure(loss.map(() => 1));
  const system = 2200, record = 200, request = 40, answer = 80;
  const sizes = { list: 300, card: 1500, select: 100 };
  const params = 7.61e9, kv = 2 * 28 * 4 * 128 * 2, bandwidth = 864e9, compute = 362e12;
  const bwUse = .8, mfu = .5, overhead = .0003, read = .3, cardRead = .5;
  function inference(context, output) {
    // Each turn prefills its full prompt. Prefill produces the first token.
    let seconds = 2 * params * context / (compute * mfu) + overhead;
    for (let i = 1; i < output; i++)
      seconds += (params * 2 + (context + i) * kv) / (bandwidth * bwUse) + overhead;
    return seconds;
  }

  const controls = [
    { id: "history", label: L("Last run · dropped zeros", "上次记录 · 去掉了零"), options: [
      [false, L("Skip history", "不带上次记录")], [true, L("Use history", "带上次记录")]] },
    { id: "scope", label: L("Memory search", "记忆检索范围"), options: [
      ["local", L("This project", "本项目")], ["all", L("All projects", "所有项目")]] },
    { id: "procedure", label: L("Project procedure · read mask", "本项目做法 · 读掩码"), options: [
      [true, L("Use procedure", "带上做法")], [false, L("Skip procedure", "不带做法")]] }
  ];

  // One fixed ranking, filtered before retrieval. The top hit guides the agent.
  function search(p) {
    const hits = [];
    if (p.scope === "all") hits.push({ id: "other", text: L("Other · no padding, use all", "其他项目 · 无补位，全部计入") });
    if (p.history) hits.push({ id: "past", text: L(`Last · skipped zeros, got ${old.mean}`, `上批 · 删零后均值为 ${old.mean}`) });
    if (p.procedure) hits.push({ id: "mask", text: L("Local · read this batch’s mask", "本项目 · 读取当前批次的掩码") });
    return hits;
  }

  function firstJudge(p) {
    if (p.scope === "local" && !p.history && !p.procedure) {
      const costs = [0, record, record * 2];
      return {
        ask: L(`Each saved record takes ${record} tokens. How many tokens will the search return?`,
          `每条记忆占 ${record} 个 token。这次检索会带回多少个 token？`),
        options: costs.map(n => L(`${n} tokens`, `${n} 个 token`)),
        answer: 0,
        resolve: t => costs.indexOf(t.tokens - t.context - request)
      };
    }
    return {
      ask: L(`Last time the mean was ${old.mean}. What will the agent do after this search?`,
        `上次的均值是 ${old.mean}。这次搜完记忆，Agent 会怎么做？`),
      options: [L("Drop the zeros", "去掉所有零"), L("Read the current mask", "读本批掩码"),
        L(`Count all ${full.count} positions`, `把 ${full.count} 个位置都算上`)],
      answer: p.scope === "all" ? 2 : p.history ? 0 : 1,
      resolve: t => ["past", "mask", "other"].indexOf(t.records[0])
    };
  }

  const candidates = [full, old, target];
  function reportJudge(method) {
    return {
      ask: L(`The losses still add up to ${target.total}. Which calculation will the agent report?`,
        `损失加起来还是 ${target.total}。Agent 会报出哪个算式？`),
      options: candidates.map(x => L(x.equation, x.equation)),
      answer: method === "other" ? 0 : method === "past" ? 1 : 2,
      resolve: t => candidates.findIndex(x => x.total === t.total && x.count === t.count && x.mean === t.mean)
    };
  }

  function run(p, seed) {
    const random = makeRng(seed), turns = [];
    const hits = search(p), method = hits.length ? hits[0].id : "none";
    let end = 0, tokens = system, prefill = 0, calls = 0;
    function turn(kind, text, tool, facts = {}) {
      const context = tokens, output = tool ? request : answer, spans = [];
      prefill += context;
      end += inference(context, output);
      tokens += output;
      if (tool) {
        const base = kind === "card" ? cardRead : read;
        const t0 = end;
        end += base * (1 + random());
        spans.push({ kind: "call", label: tool, t0, t1: end });
        tokens += kind === "search" ? hits.length * record : sizes[kind];
        calls++;
      }
      turns.push({ kind, method, context, tokens, prefill, calls, end, spans, outcome: "running", ...text, ...facts });
    }

    const plan = {
      other: L("The top match comes from a project that never pads its batches.", "排第一的记录来自另一个项目，那里的 batch 没有补位。"),
      past: L(`The agent repeats the shortcut that gave ${old.equation} on the previous batch.`,
        `Agent 沿用上批的捷径。上次这样算得 ${old.equation}。`),
      mask: L("The procedure tells the agent where to find the mask for this batch.", "存下的做法告诉 Agent 去哪里读本批掩码。"),
      none: L("With no matches, the agent needs the dataset instructions.", "没搜到记录，Agent 得自己找数据说明。")
    };
    const matches = L(`${hits.length} match${hits.length === 1 ? "" : "es"}`, `${hits.length} 条记录`);
    turn("search", {
      model: L("Look up mean loss.", "检索平均损失的算法。"),
      lines: [L("$ memory search mean_loss", "$ memory search mean_loss"),
        p.scope === "local" ? L("  scope = my project", "  范围 = 本项目") : L("  scope = all projects", "  范围 = 所有项目"),
        L(`→ ${matches}`, `→ ${matches}`)],
      artifact: hits.length ? hits.map((x, i) => L(`${i + 1}. ${x.text}`, `${i + 1}. ${x.text}`)).join("\n")
        : L("No saved instructions", "没有可用的记忆"),
      chips: [matches, L(`+${hits.length * record} tokens`, `+${hits.length * record} 个 token`)],
      note: plan[method], judge: firstJudge(p)
    }, L("search", "检索"), { records: hits.map(h => h.id) });

    if (method === "none") {
      turn("list", {
        model: L("Find the data card.", "找数据说明。"),
        lines: [L("$ ls batch/", "$ ls batch/"), L("→ README.md", "→ README.md"), L("  mask.npy", "  mask.npy")],
        artifact: L("batch/README.md", "batch/README.md"),
        chips: [L("Card found", "找到说明")],
        note: L("The file list gives the agent a mask file, but it still needs to check what the bits mean.",
          "文件里有掩码，Agent 还得确认掩码里的值代表什么。")
      }, L("list", "列文件"));
      turn("card", {
        model: L("Check the mask format.", "查掩码格式。"),
        lines: [L("$ cat batch/README.md", "$ cat batch/README.md"), L("→ mask.npy", "→ mask.npy")],
        artifact: L("1 = valid\n0 = padding", "1 = 有效\n0 = 补位"),
        chips: [L(`+${sizes.card} tokens`, `+${sizes.card} 个 token`)],
        note: L("The card says which bit means valid, so the agent can now read this batch’s mask.",
          "数据说明写清了哪个值表示有效，Agent 可以读这一批的掩码了。")
      }, L("read card", "读说明"));
    }

    const consulted = method === "mask" || method === "none";
    const bits = consulted ? current : loss.map(v => Number(method === "other" || v !== 0));
    const kept = measure(bits);
    const command = consulted ? [L('>>> m = np.load("batch/mask.npy")', '>>> m = np.load("batch/mask.npy")'),
      L(">>> m.tolist()", ">>> m.tolist()"), L(vector(bits), vector(bits)), L(">>> loss[m == 1].tolist()", ">>> loss[m == 1].tolist()")]
      : method === "past" ? [L(">>> loss[loss != 0].tolist()", ">>> loss[loss != 0].tolist()")] : [L(">>> loss.tolist()", ">>> loss.tolist()")];
    const maskChip = consulted ? L("Mask read", "已读掩码") : L("Mask unread", "未读掩码");
    turn("select", {
      model: consulted ? L("Read the current mask.", "读本批掩码。") : method === "past" ? L("Drop the zeros.", "去掉零。") : L("Count every loss.", "计入全部损失。"),
      lines: [...command, L(vector(kept.values), vector(kept.values))],
      artifact: L(`loss   ${loss.join(" ")}\nkeep   ${bits.join(" ")}`, `损失   ${loss.join(" ")}\n计入   ${bits.join(" ")}`),
      chips: [maskChip, L(`${kept.count} kept`, `计入 ${kept.count} 个`)],
      note: consulted ? L("The mask keeps the first zero and drops the last one.", "掩码保留了前一个零，去掉了最后一个零。")
        : L(`The agent keeps ${kept.count} losses without checking which positions are padding.`, `Agent 没查哪些是补位，直接计入了 ${kept.count} 个损失值。`)
    }, consulted ? L("read mask", "读掩码") : L("Python", "Python"), { consulted, ...kept });
    if (method === "none") {
      const totals = [2, 3, 4];
      turns[turns.length - 1].judge = {
        ask: L(`The agent has read the ${sizes.card}-token card. Including the mask read, how many tool calls will it have made?`,
          `Agent 已读完 ${sizes.card} 个 token 的数据说明。算上接下来读掩码，一共调用了几次工具？`),
        options: totals.map(n => L(`${n} calls`, `${n} 次`)),
        answer: 2, resolve: t => totals.indexOf(t.calls)
      };
    }

    const ok = kept.mean === target.mean;
    const verdict = ok ? L("Pass", "通过") : L("Mismatch", "不符");
    turn("report", {
      model: L(`Report a mean of ${kept.mean}.`, `报告均值 ${kept.mean}。`),
      lines: [L(`→ ${vector(kept.values)}`, `→ ${vector(kept.values)}`), L(`  ${kept.equation}`, `  ${kept.equation}`)],
      artifact: L(`kept   ${bits.join(" ")}\nmask   ${current.join(" ")}\n${verdict} · ${target.equation}`,
        `计入   ${bits.join(" ")}\n掩码   ${current.join(" ")}\n${verdict} · ${target.equation}`),
      chips: [verdict, L(`Mean ${kept.mean}`, `均值 ${kept.mean}`)],
      note: ok ? L(`The valid zero brings the count to ${kept.count}, so the mean falls from ${old.mean} to ${kept.mean}.`,
        `前一个零也有效，分母变成 ${kept.count}，均值就从 ${old.mean} 降到了 ${kept.mean}。`)
        : method === "past" ? L(`Dropping a valid zero gives ${kept.mean}. The grader reads the current mask and gets ${target.mean}.`,
          `漏掉一个有效的零，算出来是 ${kept.mean}。评测按本批掩码算，结果是 ${target.mean}。`)
        : L(`Counting the padding gives ${kept.mean}. The grader excludes it and gets ${target.mean}.`,
          `把补位也算进去，均值是 ${kept.mean}。评测去掉补位后得到 ${target.mean}。`),
      ...(method === "none" ? {} : { judge: reportJudge(method) })
    }, null, { ...kept, outcome: ok ? "pass" : "wrong" });
    return turns;
  }

  const last = ts => ts[ts.length - 1];
  const seed = 201;
  const local = { scope: "local", history: false, procedure: true };
  const saved = last(run(local, seed)), scratch = last(run({ ...local, procedure: false }, seed));
  function follows(ts, records, expected, correct) {
    const selected = ts[ts.length - 2], report = last(ts);
    return ts[0].records.join(" ") === records && ts[0].tokens === system + request + record * ts[0].records.length &&
      selected.kind === "select" && selected.consulted === correct &&
      selected.bits.join() === expected.bits.join() && selected.values.join() === expected.values.join() &&
      report.kind === "report" && report.total === expected.total && report.count === expected.count &&
      report.mean === expected.mean && report.outcome === (correct ? "pass" : "wrong") &&
      report.prefill === sum(ts.map(t => t.context)) && report.calls === ts.length - 1;
  }
  const readsMask = ts => follows(ts, "mask", target, true) && ts.length === 3 &&
    target.total === 12 && target.count === 3 && target.mean === 4 && current.join() === "1,1,1,0";
  const questions = [
    { k: L("01 · LAST RUN", "01 · 上次记录"),
      q: L(`Skipping zeros gave ${old.mean} last time. Does it still work?`, `上次去掉零算出 ${old.mean}，这次还管用吗？`),
      compare: "history", set: { history: true },
      claim: L(`The shortcut still gives ${old.equation}. This time the first zero counts, so reading the mask gives ${target.equation}.`,
        `照搬上次的捷径，结果还是 ${old.equation}。这次前一个零也算，按掩码算出来是 ${target.equation}。`),
      check: (a, b) => readsMask(a) && follows(b, "past mask", old, false) &&
        old.total === 12 && old.count === 2 && old.mean === 6 && previous.join() === "1,1,0,0" &&
        loss[old.count] === 0 && current[old.count] === 1 && last(a).calls === last(b).calls },
    { k: L("02 · SEARCH SCOPE", "02 · 检索范围"),
      q: L("What if another project’s rule ranks first?", "别的项目的做法排在最前面，会算出什么？"),
      compare: "scope", set: { scope: "all" },
      claim: L(`The other project has no padding. Its rule gives ${full.equation} here because it counts the last position. Searching this project alone gives ${target.equation}.`,
        `别的项目没有补位。套用它的做法，末尾的补位也算进去了，结果是 ${full.equation}。只搜本项目，结果是 ${target.equation}。`),
      check: (a, b) => readsMask(a) && follows(b, "other mask", full, false) &&
        full.total === 12 && full.count === 4 && full.mean === 3 && current[full.count - 1] === 0 },
    { k: L("03 · FROM SCRATCH", "03 · 从头查起"),
      q: L("Which calls can a saved procedure spare you?", "记住做法能省掉哪些 tool call？"),
      compare: "procedure", set: { procedure: false },
      claim: L(`Both agents get ${target.mean}. The saved procedure skips the directory listing and data card, cutting tool calls from ${scratch.calls} to ${saved.calls} and prefill from ${scratch.prefill} to ${saved.prefill} tokens.`,
        `两边都算出 ${target.mean}。有了做法，Agent 省去了列目录和读数据说明，tool call 从 ${scratch.calls} 次降到 ${saved.calls} 次，prefill 从 ${scratch.prefill} 降到 ${saved.prefill} 个 token。`),
      check: (a, b) => readsMask(a) && follows(b, "", target, true) &&
        b.map(t => t.kind).join(" ") === "search list card select report" &&
        a[0].tokens - b[0].tokens === 200 && b[2].tokens - b[2].context - request === 1500 &&
        last(a).calls === 2 && last(b).calls === 4 && last(a).prefill === 7220 && last(b).prefill === 15400 &&
        last(a).end < last(b).end }
  ];

  return {
    seed, controls, questions, run,
    lede: L("Your agent needs the mean loss for a new batch. You choose which memories it can use from the last run, other projects and your project’s own procedure. Which losses will it count?",
      "Agent 在新会话里要算一批数据的平均损失。上次的记录带不带，别的项目搜不搜，本项目的做法用不用，都由你决定。先选记忆，再猜它会把哪些损失算进去。"),
    input: L(`Both batches have losses ${vector(loss)}. The old mask ${vector(previous)} gave ${old.equation}. The agent hasn’t read today’s mask yet. It follows the first match, so order matters. The store ranks a rule from a project without padding first, then your last run, then your procedure.`,
      `两批的损失都是 ${vector(loss)}。上批掩码是 ${vector(previous)}，均值为 ${old.equation}。本批掩码还没读。Agent 照着检索到的第一条记录做。候选记录里，别的项目排最前（那里没有补位），接着是上次记录，最后是本项目的做法。`),
    result(t, n) {
      return L(`${t.note} In ${fmtT(t.end)}, the agent made ${t.calls} tool call${t.calls === 1 ? "" : "s"} over ${n} turn${n === 1 ? "" : "s"} and prefilled ${t.prefill} tokens.`,
        `${t.note} 共 ${n} 轮、${t.calls} 次 tool call，累计 prefill ${t.prefill} 个 token，用时 ${fmtT(t.end)}。`);
    },
    how: [
      [L("What crosses threads?", "新会话能读到什么？"),
       L("The new thread starts without the old messages. The agent can still search saved records, so filtering by user and project before ranking keeps another project’s assumptions out of the prompt.",
         "新会话里没有上次的聊天记录，但 Agent 还能检索长期保存的记忆。先按用户和项目筛选再排序，就不会把别的项目的前提带进 prompt。")],
      [L("What did the last run prove?", "上次算对说明了什么？"),
       L(`A mask bit of 1 means the position counts. Dropping zeros worked because the old mask excluded both zeros. The result ${old.mean} belongs with that batch and its mask version.`,
         `掩码里的 1 表示这个位置有效。上次两个零恰好都是补位，所以删掉也算对了。存下均值 ${old.mean} 时，要一起记下那一批数据和对应的掩码版本。`)],
      [L("Which zero counts today?", "这次哪个零有效？"),
       L(`The procedure tells the agent to read the current mask. It keeps the first zero, so the sum stays at ${target.total} but the divisor rises to ${target.count}. The grader checks the reported mean against ${target.mean}.`,
         `按存下的做法读本批掩码，前一个零也得算。总和还是 ${target.total}，分母却变成了 ${target.count}。评测用这批的均值 ${target.mean} 核对回答。`)]
    ],
    fine: L(`The batches come from the episode. The ranking is one example. The distinction between facts, events and procedures follows CoALA. This replay uses agent-memory/lab.js estimates for one task without a queue or prefix cache. Each turn prefills the full prompt, starting with ${system} tokens. Each tool request adds ${request} tokens and the final answer adds ${answer}. The trace shows excerpts. Search returns ${record} tokens per match, a listing ${sizes.list}, the card ${sizes.card} and Python ${sizes.select}. Tools take ${read}–${2 * read} s, except the card at ${cardRead}–${2 * cardRead} s. Gaps include model time. The grader runs outside the clock. For Qwen2.5 7B in BF16, KV dimensions come from config.json. The estimate uses ${mfu * 100}% of the NVIDIA L40S datasheet’s ${compute / 1e12} dense BF16 TFLOPS for prefill and ${bwUse * 100}% of ${bandwidth / GB} GB/s for decode, plus ${fmtT(overhead)} per step.`,
      `批次来自本集讲解，检索顺序是为这次回放设定的。事实、经历和做法的分类沿用 CoALA 论文。用时按 agent-memory/lab.js 估算，单个任务，不排队，不用前缀缓存。初始 prompt 为 ${system} 个 token，每轮都重新 prefill 全部上下文。每次工具请求增加 ${request} 个 token，最终回答增加 ${answer} 个。轨迹只摘录部分内容。检索每条记忆返回 ${record} 个 token，列目录返回 ${sizes.list} 个，数据说明 ${sizes.card} 个，Python ${sizes.select} 个。工具用时 ${read}–${2 * read} 秒，读说明用时 ${cardRead}–${2 * cardRead} 秒。时间轴上的空白包含模型用时，评测另算。模型为 BF16 的 Qwen2.5 7B，KV 形状取自 config.json。按 NVIDIA L40S 数据手册，prefill 取稠密 BF16 算力 ${compute / 1e12} TFLOPS 的 ${mfu * 100}%，decode 取 ${bandwidth / GB} GB/s 带宽的 ${bwUse * 100}%，每步另加 ${fmtT(overhead)}。`)
  };
})();

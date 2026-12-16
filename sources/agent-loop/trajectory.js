/* The batch and the two divisors come from story.js. Follow the one-read, first-patch
   path in lab.js, with its nominal token counts and a single cached session. */
const TRAJECTORY = (() => {
  const losses = [4, 8, 0, 0], mask = [1, 1, 0, 0];
  const sum = xs => xs.reduce((a, b) => a + b, 0);
  const total = sum(losses), all = losses.length, valid = sum(mask);
  const got = total / all, want = total / valid;
  const prompt = 4000, output = { read: 60, edit: 250, test: 60, report: 150 };
  const reply = { read: 1200, edit: 60, pass: 120, fail: 500 };
  const params = 7.61e9, kv = 2 * 28 * 4 * 128 * 2;
  function inference(context, fresh, n) {
    // Prefill produces token one. Each subsequent step reads weights and the growing KV.
    let seconds = 2 * params * fresh / (362e12 * .5) + .0003;
    for (let i = 1; i < n; i++) seconds += (params * 2 + (context + i) * kv) / (864e9 * .8) + .0003;
    return seconds;
  }

  const controls = [
    { id: "policy", label: L("After a failure", "测试失败后"), options: [
      ["read", L("Read code", "读代码")], ["rerun", L("Repeat test", "重跑测试")]] },
    { id: "stop", label: L("Report a fix after", "何时报告修好"), options: [
      ["pass", L("Test passes", "测试通过")], ["save", L("File saved", "保存文件")]] },
    { id: "budget", label: L("Tool call limit", "工具调用上限"), options: [
      [3, L("3 calls", "3 次")], [2, L("2 calls", "2 次")]] }
  ];

  const first = {
    ask: L("What will the first tool call tell the model?", "第一次 tool call 会给模型带回什么信息？"),
    options: [L(`The divisor is ${all}`, `分母是 ${all}`), L(`The test still gets ${got}`, `测试结果还是 ${got}`), L("The file was saved", "文件已保存")],
    answer: 0, resolve: t => t.divisor === all && t.kind === "read" ? 0 : t.actual === got ? 1 : t.changed ? 2 : -1
  };
  const saved = {
    ask: L("What can the runtime confirm when the edit returns?", "编辑工具返回时，运行时能确认什么？"),
    options: [L("The patch passed", "补丁通过了测试"), L("The file was written", "文件已写入"), L("The patch failed", "补丁没通过测试")],
    answer: 1, resolve: t => !t.changed ? -1 : ["pass", "pending", "fail"].indexOf(t.test)
  };
  const again = {
    ask: L("What will another test on this file return?", "对这份文件再跑一次测试，结果是多少？"),
    options: [got, want, total].map(n => L(String(n), String(n))),
    answer: 0, resolve: t => [got, want, total].indexOf(t.actual)
  };
  const next = {
    ask: L("The file is on disk. What comes back next?", "文件已保存。接下来会收到什么？"),
    options: [L("Another edit", "又一次修改"), L("A report without a test", "没测就报告修好"), L("A passing test", "测试通过的结果")],
    answer: 2, resolve: t => t.test === "pass" ? 2 : t.outcome === "claimed" ? 1 : t.kind === "edit" ? 0 : -1
  };

  function run(p, seed) {
    const random = makeRng(seed), turns = [];
    let end = 0, tokens = prompt, fresh = prompt, calls = 0;
    let changed = false, divisor = all, test = "fail", outcome = "running";
    while (outcome === "running") {
      const report = test === "pass" || (changed && p.stop === "save");
      const kind = report ? "report" : (p.policy === "rerun" || changed) ? "test" : calls ? "edit" : "read";
      const retry = kind === "test" && test === "fail";
      const start = end, spans = [], context = tokens;
      end += inference(context, fresh, output[kind]);
      tokens += output[kind];
      let model, lines, artifact, note, label;
      if (kind === "read") {
        model = L("Check the divisor.", "查一下分母。");
        lines = [L(`I got ${got}, half of ${want}.`, `结果是 ${got}，只有期望值 ${want} 的一半。`),
          L("$ read loss.py", "$ read loss.py"), L("→ count = len(losses)", "→ count = len(losses)")];
        artifact = L(`loss.py   ${total} ÷ ${divisor} = ${got}`, `loss.py   ${total} ÷ ${divisor} = ${got}`);
        note = L(`The code counts all ${divisor} positions, so the model can see that the divisor includes padding.`,
          `代码把 ${divisor} 个位置都算进去了。模型下一轮就能看到多算的两个位置是怎么来的。`);
        label = L("read", "读取");
        fresh = reply.read;
      } else if (kind === "edit") {
        model = L("Count only valid positions.", "只数有效位置。");
        lines = [L(`The code counts ${divisor}. The mask counts ${valid}.`, `代码数了 ${divisor} 个位置，mask 里只有 ${valid} 个有效。`),
          L("$ edit loss.py", "$ edit loss.py"), L("→ saved loss.py", "→ 已保存 loss.py")];
        artifact = L("− count = len(losses)\n+ count = sum(mask)", "− count = len(losses)\n+ count = sum(mask)");
        changed = true; divisor = valid; test = "pending"; fresh = reply.edit;
        label = L("edit", "编辑");
        note = L("The edit changed the divisor. The last test ran on the old file.", "分母改了，上一次测试跑的还是旧文件。");
      } else if (kind === "test") {
        const actual = total / divisor, ok = actual === want;
        test = ok ? "pass" : "fail"; fresh = reply[test];
        model = changed ? L("Test the new divisor.", "验证新分母。") : L("Run the same test again.", "重跑原来的测试。");
        lines = [model, L("$ pytest -k masked_mean", "$ pytest -k masked_mean"),
          L(`→ got ${actual}, expected ${want}`, `→ 实际 ${actual}，期望 ${want}`)];
        artifact = L(`${ok ? "PASS" : "FAIL"}   ${total} ÷ ${divisor} = ${actual}`, `${ok ? "通过" : "失败"}   ${total} ÷ ${divisor} = ${actual}`);
        label = L("test", "测试");
        note = ok ? L(`The test got ${want} on the saved file, so the model can report the fix.`, `新文件测出来是 ${want}，模型可以报告修好了。`)
          : L(`The divisor is still ${divisor}, so the model gets the same failure back.`, `分母还是 ${divisor}，模型收到的报错也一样。`);
      } else {
        const verified = test === "pass";
        outcome = verified ? "verified" : "claimed";
        model = L("Report the fix.", "报告修好。");
        lines = [L("→ Fixed the mean loss.", "→ 已修复平均损失的计算。"),
          verified ? L(`  masked_mean passed with ${want}.`, `  masked_mean 通过，结果是 ${want}。`) : L("  Saved loss.py.", "  已保存 loss.py。")];
        artifact = verified ? L("✓ Verified on the new file", "✓ 已在新文件上验证") : L("No test on the new file", "新文件还没测过");
        note = verified ? L(`The agent verified the fix when the patched code returned ${total} ÷ ${divisor} = ${want}.`,
          `修补后的代码算出 ${total} ÷ ${divisor} = ${want}，Agent 据此确认修复成功。`)
          : L("The agent reported success using only the save receipt.", "Agent 只凭保存回执就报告修好了。");
        fresh = 0;
      }
      if (!report) {
        const duration = (kind === "read" ? .5 : kind === "edit" ? .3 : 6) * (1 + random());
        if (retry) spans.push({ kind: "wait", label: L("retry wait", "等待重试"), t0: start, t1: end });
        spans.push({ kind: test === "fail" && kind === "test" ? "fail" : "call", label, t0: end, t1: end + duration });
        end += duration; tokens += fresh; calls++;
        if (calls === p.budget && test !== "pass" && !(changed && p.stop === "save")) {
          outcome = changed ? "unverified" : "failing";
          note = changed ? L("The edit used the last call, so the runtime stopped before a retest.", "编辑用完了最后一次调用，运行时没法复测，只能停下。")
            : L(`All ${calls} calls repeated the same failure. The file never changed.`, `${calls} 次调用都报同一个错，文件一直没改。`);
        }
      }
      const chips = [changed ? L("1 file changed", "改了 1 个文件") : L("No edits", "未修改"),
        test === "pass" ? L("✓ 1/1 passed", "✓ 通过 1/1") : test === "pending" ? L("Untested", "未复测") : L("✕ 0/1 passed", "✕ 通过 0/1"),
        L(`${calls}/${p.budget} calls`, `已用 ${calls}/${p.budget} 次`)];
      const t = { kind, model, lines, artifact, spans, chips, end, tokens, context, calls, note, changed, divisor, test, outcome };
      if (kind === "test") t.actual = total / divisor;
      if (!turns.length) t.judge = { ...first, answer: p.policy === "read" ? 0 : 1 };
      else if (retry && calls === 2) t.judge = again;
      else if (kind === "edit" && p.budget === 2) t.judge = saved;
      else if (turns.length === 2 && changed && p.budget === 3) t.judge = { ...next, answer: p.stop === "pass" ? 2 : 1 };
      turns.push(t);
    }
    return turns;
  }

  const path = ts => ts.map(t => t.kind).join(" ");
  const verified = ts => path(ts) === "read edit test report" && ts[2].actual === want && ts[3].outcome === "verified";
  const questions = [
    { k: L("01 · THE FAILURE", "01 · 报错"), q: L("What do you learn by rerunning the test?", "重跑测试能多知道什么？"),
      set: { policy: "rerun" }, compare: "policy",
      claim: L("Every retry returns the same value. Reading the code leads to a verified fix.", "每次重试结果都一样，读代码才能找到并验证修复办法。"),
      check: (a, b) => verified(a) && b.length === 3 && b.every(t => !t.changed && t.actual === got && t.spans.some(s => s.kind === "fail")) && b[2].outcome === "failing" },
    { k: L("02 · THE REPORT", "02 · 报告"), q: L("What does a save receipt prove?", "保存成功能证明什么？"),
      set: { stop: "save" }, compare: "stop",
      claim: L("Both save the same patch. Only one report has a passing test behind it.", "两边保存了同一份补丁，只有一边的报告有测试结果作证。"),
      check: (a, b) => verified(a) && path(b) === "read edit report" && a[1].artifact === b[1].artifact && b[2].outcome === "claimed" && b[2].test === "pending" },
    { k: L("03 · THE LIMIT", "03 · 调用上限"), q: L("What does one more tool call buy?", "多一次工具调用能做什么？"),
      set: { budget: 2 }, compare: "budget",
      claim: L("Two calls leave a saved patch untested. A third call verifies it.", "两次调用只够读和改，第三次才能验证补丁。"),
      check: (a, b) => verified(a) && path(b) === "read edit" && b[1].changed && b[1].outcome === "unverified" && b[1].test === "pending" }
  ];

  return {
    seed: 201, controls, questions, run,
    lede: L("Your agent gets a failing test. Each tool result goes into the next prompt, so reading the code can change what the model tries next. You decide how it handles failure, when it can report a fix and how many tools it can call.",
      "Agent 收到一条测试报错。每次 tool call 的结果都会进入下一轮 prompt，读到的代码会影响模型接下来怎么做。你可以决定失败后做什么、何时报告修好，以及最多能调用几次工具。"),
    input: L(`The test got ${got} instead of ${want}. The losses are [${losses.join(", ")}], but only the first ${valid} count. The initial prompt includes this failure, so the agent still has its full tool budget.`,
      `测试期望 ${want}，实际得到 ${got}。损失是 [${losses.join(", ")}]，只有前 ${valid} 个有效。初始 prompt 已带上这条报错，还没用掉 Agent 的工具调用次数。`),
    result(t, n) {
      return L(`${t.note} In ${fmtT(t.end)}, the agent made ${t.calls} tool call${t.calls === 1 ? "" : "s"} over ${n} turn${n === 1 ? "" : "s"}, bringing the context to ${t.tokens} tokens.`,
        `${t.note} 共 ${n} 轮、${t.calls} 次 tool call，上下文 ${t.tokens} 个 token，用时 ${fmtT(t.end)}。`);
    },
    how: [
      [L("Read the failure", "先看报错"), L(`The mean is half what you expect. Reading loss.py shows why the code divides ${total} by ${all} even though two positions are padding.`,
        `平均值只有期望的一半。读了 loss.py 就知道，两个补位也算进了分母，所以代码拿 ${total} 除以 ${all}。`)],
      [L("Change the file", "改文件"), L("The runtime checks the proposed call against the budget. If it runs the edit, the next prompt gets a save receipt. The old test result still describes the old code.",
        "运行时先看调用次数够不够。编辑执行后，保存回执进入下一轮 prompt。上一次测试说的还是旧代码。")],
      [L("Test the patch", "复测补丁"), L(`A fresh test checks that ${total} ÷ ${valid} gives ${want}. The model can then report the fix in another turn without spending a tool call.`,
        `复测确认 ${total} ÷ ${valid} 得到 ${want}。模型下一轮就能报告修好，写报告不占工具调用次数。`)]
    ],
    fine: L(`This replay uses the episode’s example and the estimates in agent-loop/lab.js. One cached Qwen2.5 7B session starts with ${prompt} tokens. A read or test adds ${output.read} model tokens, an edit ${output.edit} and a report ${output.report}. Tool replies add ${reply.read}, ${reply.edit}, ${reply.pass} or ${reply.fail} tokens for a read, save, pass or failure. Reads take 0.5–1 s, edits 0.3–0.6 s and tests 6–12 s. The retry clock covers the model’s next decision. Wall time includes inference on one L40S, using NVIDIA’s 864 GB/s and 362 dense BF16 TFLOPS at 80% and 50% respectively, with the KV shape from Qwen’s config.json. These are estimates for one task without a queue.`,
      `回放采用讲解里的例子和 agent-loop/lab.js 的估算。一个保留 KV cache 的 Qwen2.5 7B 会话从 ${prompt} 个 token 开始。读代码或测试时模型输出 ${output.read} 个 token，编辑 ${output.edit} 个，报告 ${output.report} 个。读取、保存、测试通过、测试失败分别返回 ${reply.read}、${reply.edit}、${reply.pass}、${reply.fail} 个 token。读取用 0.5–1 秒，编辑 0.3–0.6 秒，测试 6–12 秒。重试时的小钟表示等模型做下一次决定的时间。总用时含推理，按 NVIDIA L40S 标称带宽 864 GB/s 的 80% 和 BF16 稠密算力 362 TFLOPS 的 50% 估算，KV 结构取自 Qwen 的 config.json。这里只跑一个任务，不计排队。`)
  };
})();

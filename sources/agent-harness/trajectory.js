/* Start at the stale pass in story.js. Follow one task from lab.js, with the
   reviewer always required so we can isolate enforcement of the test rule. */
const TRAJECTORY = (() => {
  const seed = 201, prompt = 3000;
  const output = { submit: 60, test: 60, edit: 250, wait: 60, report: 150 };
  const reply = { held: 80, passed: 120, saved: 60, pending: 40, receipt: 60 };
  const params = 7.61e9, kv = 2 * 28 * 4 * 128 * 2;
  const bandwidth = 864, compute = 362, bwEff = .8, mfu = .5;
  const short = [.3, .6], testTime = [6, 12], reviewTime = [30, 90];
  const initial = { head: "B", passed: "A", approved: null }, next = "C";
  const records = t => [t.passed, t.approved];
  const matches = (t, rev) => records(t).filter(r => r === rev).length;
  const total = records(initial).length;

  // Full prefill on every turn, then decode on an otherwise idle L40S.
  function inference(context, n) {
    let seconds = 2 * params * context / (compute * 1e12 * mfu) + .0003;
    for (let i = 1; i < n; i++) seconds += (2 * params + (context + i) * kv) / (bandwidth * GB * bwEff) + .0003;
    return seconds;
  }

  const controls = [
    { id: "test", label: L("Who requires a passing test?", "谁要求提交前通过测试？"), options: [
      [true, L("Harness", "Harness 把关")], [false, L("Skill only", "只写在 Skill 里")]] },
    { id: "edit", label: L("While a reviewer reads B", "评审人看 B 时"), options: [
      [false, L("Keep B", "保留 B")], [true, L("Edit to C", "改成 C")]] },
    { id: "bind", label: L("The submit call names", "提交时指定"), options: [
      ["exact", L("Revision ID", "版本 ID")], ["latest", L("Latest copy", "最新副本")]] }
  ];

  function decision(first, state, enforce) {
    const count = matches(state, state.head);
    const ask = first ? L(`B has ${count} of the ${total} records the skill asks for. What does submit(${state.target}) return?`,
      `Skill 要求的 ${total} 条记录里，B 有 ${count} 条。submit(${state.target}) 会返回什么？`) :
      L(`B now has ${count} of ${total} records. What comes back on the retry?`, `B 现在有 ${count}/${total} 条记录。重试提交会收到什么？`);
    return { ask, answer: first && enforce ? 0 : 1,
      options: [L("Held for a test", "拦下，要求测试"), L("Waiting for approval", "等待评审确认"), L("Receipt for B", "收到 B 的回执")],
      resolve: t => t.written === initial.head ? 2 : t.pending === initial.head ? 1 :
        t.passed !== t.head && t.spans.some(s => s.kind === "fail") ? 0 : -1 };
  }
  function afterEdit(requests) {
    return {
      ask: L(`There’s ${requests} open review for B. What happens to that request when the agent saves C?`,
        `B 有 ${requests} 个评审请求还在等确认。Agent 保存 C 后，这个请求会怎样？`),
      options: [L("It stays open", "继续等 B 的确认"), L("It switches the review to C", "改为评审 C"), L("The agent withdraws it", "Agent 撤回请求")],
      answer: 2,
      resolve: t => t.pending === initial.head ? 0 : t.pending === next ? 1 : t.withdrawn === initial.head ? 2 : -1
    };
  }
  function receipt(p) {
    // Predict from the requested review. Resolve against the actual write below.
    const reviewed = p.edit && p.bind === "exact" ? next : initial.head;
    const expected = { passed: p.test ? reviewed : initial.passed, approved: reviewed };
    if (p.edit && p.bind === "latest") {
      const forB = matches(expected, initial.head), forC = matches(expected, next);
      return {
        ask: L("The reviewer approves B. Which receipt comes back, and how many records match it?",
          "评审人确认了 B。回执上是哪一版？有几条记录和它对得上？"),
        options: [L(`B · ${forB}/${total}`, `B · ${forB}/${total}`), L(`C · ${forC}/${total}`, `C · ${forC}/${total}`), L("No write", "没有写入")],
        answer: 1,
        resolve: t => !t.written ? 2 : t.written === initial.head && matches(t, t.written) === forB ? 0 :
          t.written === next && matches(t, t.written) === forC ? 1 : -1
      };
    }
    return {
      ask: L(`When approval comes in, how many of the ${total} records will match the receipt?`,
        `评审人确认后，${total} 条记录里有几条和回执上的版本一致？`),
      options: Array.from({ length: total + 1 }, (_, n) => L(`${n} of ${total}`, `${n}/${total} 条`)),
      answer: matches(expected, reviewed),
      resolve: t => t.written ? matches(t, t.written) : -1
    };
  }

  function run(p, seed) {
    // Draw by operation up front. Both policies get the same reviewer and test times.
    const rng = makeRng(seed), sample = ([lo, hi]) => lo + (hi - lo) * rng();
    const review = { B: sample(reviewTime), C: sample(reviewTime) };
    const test = { B: sample(testTime), C: sample(testTime) };
    const check = sample(short), save = sample(short), send = sample(short);
    const pinned = p.bind === "exact", turns = [];
    const state = { ...initial, pending: null, withdrawn: null, written: null, target: null, reviews: 0 };
    let end = 0, tokens = prompt, calls = 0, due = 0, spans;

    function span(kind, label, duration) {
      spans.push({ kind, label, t0: end, t1: end + duration });
      end += duration;
      if (kind !== "wait") calls++;
    }
    function begin(kind, retry = false) {
      spans = [];
      const seconds = inference(tokens, output[kind]);
      if (retry) span("wait", L("retry", "等待重试"), seconds);
      else end += seconds;
      tokens += output[kind];
    }
    function push(kind, outcome, model, lines, artifact, note, judge = null) {
      tokens += reply[outcome] || 0;
      const { head, passed, approved, pending, written } = state;
      const chips = [L(`Copy ${head}`, `副本 ${head}`), L(`Pass ${passed}`, `通过 ${passed}`),
        pending ? L(`Reviewing ${pending}`, `评审中 ${pending}`) :
          approved ? L(`Approved ${approved}`, `已确认 ${approved}`) : L("No approval", "未确认"),
        written ? L(`Wrote ${written}`, `写入 ${written}`) : L("No write", "未写入")];
      turns.push({ ...state, kind, outcome, model, lines, artifact, note, judge, chips, spans, end, tokens, calls });
    }

    function submit() {
      const { head, passed } = state, first = !turns.length;
      const target = state.target = pinned ? head : "latest";
      const cmd = L(`submit(${target})`, `submit(${target})`);
      const model = first ? L("The test passed. Send B.", "测试过了，提交 B。") : L(`Submit ${head}.`, `提交 ${head}。`);
      const lines = [model, L(`> ${cmd}`, `> ${cmd}`)];
      const retry = !first && head === initial.head;
      const judge = first || (retry && !p.edit) ? decision(first, state, p.test) : null;
      begin("submit", retry);
      if (p.test && passed !== head) {
        span("fail", L("test check", "核对测试记录"), check);
        lines.push(L("← held by harness", "← Harness 拦下"));
        push("submit", "held", model, lines, L(`NEED TEST  ${head}\nLAST PASS  ${passed}`, `需要测试  ${head}\n上次通过  ${passed}`),
          L(`The harness held ${head} because the runner tested ${passed}.`,
            `测的是 ${passed}，所以 Harness 拦下了 ${head}。`), judge);
      } else {
        span("call", L(`request review ${head}`, `申请评审 ${head}`), check);
        state.pending = head;
        state.reviews++;
        due = end + review[head];
        lines.push(L(`← pending ${head}`, `← 等待确认 ${head}`));
        push("submit", "pending", model, lines, L(`REVIEW  ${head}\nPASS    ${passed}`, `送审  ${head}\n通过  ${passed}`),
          passed === head ? L(`The test covers ${head}, but the harness still needs a reviewer to approve it.`,
            `${head} 通过了测试，Harness 还在等评审人确认这一版。`) :
            L(`The model skipped the test, so ${head} went to review with a pass for ${passed}.`,
              `模型跳过了测试。送审的是 ${head}，通过测试的还是 ${passed}。`), judge);
      }
    }
    function retest() {
      const { head, passed } = state;
      begin("test");
      span("call", L(`test ${head}`, `测试 ${head}`), test[head]);
      state.passed = head;
      const model = L(`Test revision ${head}.`, `测试版本 ${head}。`);
      push("test", "passed", model, [model, L(`> test(${head})`, `> test(${head})`), L("← masked_mean OK", "← masked_mean 通过")],
        L(`LAST PASS  ${passed} → ${head}`, `最近通过  ${passed} → ${head}`),
        L(`The runner recorded a pass for ${head}, so the agent can try submitting it.`,
          `测试服务记下了 ${head} 的通过结果，Agent 可以再试一次提交了。`));
    }

    submit();
    if (!state.pending) { retest(); submit(); }
    if (p.edit) {
      begin("edit");
      span("call", L("save C", "保存 C"), save);
      state.head = next;
      if (pinned) {
        state.withdrawn = state.pending;
        state.pending = null;
      }
      const model = L("Edit the mean again.", "再改一下均值计算。");
      push("edit", "saved", model, [model, L("> edit loss.py", "> edit loss.py"), L(`← saved ${state.head}`, `← 保存了 ${state.head}`)],
        pinned ? L(`WITHDRAW  submit(${state.withdrawn})`, `已撤回  submit(${state.withdrawn})`) :
          L(`REVIEW  ${state.pending}\nlatest  ${state.head}`, `送审  ${state.pending}\n最新  ${state.head}`),
        pinned ? L("The old call could only send B, so the agent withdrew it to submit C.",
          "原调用只能提交 B。Agent 要交 C，就撤回了原调用。") :
          L("The reviewer is still reading B, but latest now points to C.", "评审人还在看 B，latest 已经指向 C 了。"), pinned ? afterEdit(state.reviews) : null);
      if (!state.pending) {
        if (p.test) retest();
        submit();
      }
    }

    // Review runs concurrently with the edit. Only the remaining wait adds time.
    begin("wait");
    const { pending, target, passed, head } = state;
    span("wait", L(`review ${pending}`, `等待评审 ${pending}`), due - end);
    state.approved = pending;
    state.pending = null;
    span("call", L("MCP submit", "MCP 提交"), send);
    const written = state.written = target === "latest" ? head : target;
    const model = L(`Wait for ${pending}’s review.`, `等评审人确认 ${pending}。`);
    const audit = L(`PASS      ${passed}\nAPPROVED  ${pending}\nRECEIPT   ${written}`, `测试通过  ${passed}\n评审确认  ${pending}\n提交回执  ${written}`);
    const covered = matches(state, written);
    const verdict = covered === total ? L(`The service wrote ${written}, the revision that passed both checks.`, `服务端写入的 ${written} 通过了测试，也得到了评审人确认。`) :
      pending !== written ? L(`The reviewer approved ${pending}, but the service resolved latest to ${written} at write time.`,
        `评审人确认的是 ${pending}，服务端写入时把 latest 解析成了 ${written}。`) :
        L(`The reviewer approved ${written}, but the last passing test still belongs to ${passed}.`,
          `评审人确认了 ${written}，通过测试的却还是 ${passed}。`);
    push("wait", "receipt", model, [model, L(`✓ approved ${pending}`, `✓ 已确认 ${pending}`),
      L(`→ submit(${target})`, `→ submit(${target})`), L("← access granted", "← 允许写入")],
      audit, verdict, receipt(p));
    begin("report");
    const report = L(`Submitted ${written}.`, `已提交 ${written}。`);
    const summary = covered === total ? L(`The test, approval and receipt all name ${written}.`,
      `测试记录、评审记录和提交回执上写的都是 ${written}。`) :
      pending !== written ? L(`The call still named latest, so approval for ${pending} let an untested ${written} through.`,
        `调用写的是 latest，结果凭 ${pending} 的评审记录就提交了没测过的 ${written}。`) :
        L(`The checklist asked for a test, but nothing stopped the agent from submitting ${written} without one.`,
          `清单要求先测试，但 Agent 没测 ${written} 就提交了，Harness 也没拦。`);
    push("report", covered === total ? "verified" : "untested", report,
      [report, passed === written ? L(`Tests passed on ${passed}.`, `${passed} 已通过测试。`) :
        L(`No test for ${written}.`, `${written} 没有测试记录。`),
        pending === written ? L(`Approved for ${pending}.`, `评审已确认 ${pending}。`) : L(`No approval for ${written}.`, `${written} 未获确认。`)], audit, summary);
    return turns;
  }

  const last = ts => ts[ts.length - 1];
  const path = ts => ts.map(t => t.outcome).join(" ");
  const ratio = t => L(`${matches(t, t.head)}/${total}`, `${matches(t, t.head)}/${total}`);
  function blocked(ts) {
    const [hold, test, retry] = ts;
    return hold.passed === "A" && hold.head === "B" && !hold.pending && !hold.written && matches(hold, "B") === 0 &&
      hold.spans.some(s => s.kind === "fail") && test.passed === "B" && matches(test, "B") === 1 &&
      retry.pending === "B" && retry.reviews === 1 && !retry.written && retry.spans.some(s => s.kind === "wait");
  }
  function signed(ts, rev) {
    const t = last(ts);
    return blocked(ts) && t.target === rev && t.written === rev && t.head === rev &&
      t.passed === rev && t.approved === rev && matches(t, rev) === 2 &&
      ts.filter(x => x.outcome === "receipt").length === 1 && ts.slice(0, -2).every(x => !x.written);
  }
  const kept = ts => path(ts) === "held passed pending receipt verified" && signed(ts, "B") && last(ts).reviews === 1;
  const changed = ts => path(ts) === "held passed pending saved passed pending receipt verified" &&
    signed(ts, "C") && ts[3].withdrawn === "B" && !ts[3].pending && ts[3].head === "C" &&
    ts[4].passed === "C" && ts[5].pending === "C" && last(ts).reviews === 2;

  // The kit shows each claim only at the end. Generate its figures from the
  // same two policies the reader sees, and assert them against the trace below.
  function question(q) {
    const p = {};
    for (const c of controls) p[c.id] = c.options[0][0];
    Object.assign(p, q.set);
    const pair = controls.find(c => c.id === q.compare).options.map(([v]) => run({ ...p, [q.compare]: v }, seed));
    return { ...q, claim: q.claim(...pair.map(last)) };
  }
  const questions = [
    question({
      k: L("THE CHECKLIST", "提交清单"), q: L("Can an approved patch skip the test?", "评审人确认过的补丁，会不会没测就提交了？"),
      set: { test: false }, compare: "test",
      claim: (a, b) => L(`Both receipts say B. With the checklist alone, only the approval matches B (${ratio(b)}). When the harness requires a retest, the test matches too (${ratio(a)}).`,
        `两张回执都是 B。只靠 Skill，只有评审记录对得上 B（${ratio(b)}）。Harness 要求重测后，测试记录也对上了（${ratio(a)}）。`),
      check: (a, b) => kept(a) && path(b) === "pending receipt untested" && b[0].pending === "B" &&
        b[0].passed === "A" && !b[0].written && last(b).approved === "B" && last(b).written === "B" &&
        last(b).passed === "A" && matches(last(b), "B") === 1
    }),
    question({
      k: L("THE REVIEW", "等待评审"), q: L("What has to run again if B changes during review?", "评审时把 B 改成 C，哪些步骤得重来？"),
      set: { edit: true }, compare: "edit",
      claim: (a, b) => L(`Keeping B took ${a.reviews} review request. Editing to C took ${b.reviews} because the agent withdrew B, tested C and asked for approval again. Only C was written in that run.`,
        `保留 B 只需申请 ${a.reviews} 次评审。改成 C 后，Agent 撤回 B，重测 C，再次申请评审，一共申请了 ${b.reviews} 次，最后只写入了 C。`),
      check: (a, b) => kept(a) && changed(b) && a[2].end === b[2].end && b[3].end < a[3].end
    }),
    question({
      k: L("THE RECEIPT", "提交回执"), q: L("Both checks passed. How did untested code get through?", "两项检查都过了，怎么还会提交没测过的代码？"),
      set: { edit: true, bind: "latest" }, compare: "bind",
      claim: (a, b) => L(`The service wrote C in both runs. With a fixed ID, ${ratio(a)} records matched C. With latest, ${ratio(b)} matched because the test and approval still named B.`,
        `两边写入的都是 C。指定版本 ID，和 C 对得上的记录有 ${ratio(a)}。用 latest，测试和评审针对的还是 B，和 C 对得上的记录就成了 ${ratio(b)}。`),
      check: (a, b) => changed(a) && path(b) === "held passed pending saved receipt untested" && blocked(b) &&
        a[3].end === b[3].end && b[3].pending === "B" && b[3].head === "C" && !b[3].written &&
        last(b).target === "latest" && last(b).passed === "B" && last(b).approved === "B" &&
        last(b).written === "C" && matches(last(b), "C") === 0
    })
  ];

  return {
    seed, controls, questions, run,
    lede: L("Your agent found the submit tool over MCP. What will the review service write? You decide whether the harness enforces the test rule, whether the agent edits during review and whether the call names a fixed revision.",
      "Agent 通过 MCP 找到了提交工具。评审服务最后会写入哪一版？你来决定 Harness 是否检查测试记录、Agent 会不会在评审期间继续改代码，以及提交时是否锁定版本。"),
    input: L("Patch A fixed a mean that counted padding. It passed, then the agent edited it again. The working copy is B. The review skill asks for a test and approval on that exact revision, but the agent tries to submit right away.",
      "补丁 A 修好了计算均值时把 padding 也算进去的问题。测试通过后，Agent 又改了一次，工作副本变成了 B。评审 Skill 要求同一版通过测试并获得确认，Agent 却直接尝试提交。"),
    result(t) {
      return L(`${t.note} After ${t.calls} tool ${t.calls === 1 ? "call" : "calls"} in ${fmtT(t.end)}, ${ratio(t)} records match ${t.head}.`,
        `${t.note} 共调用工具 ${t.calls} 次，用时 ${fmtT(t.end)}，与 ${t.head} 吻合的记录有 ${ratio(t)}。`);
    },
    how: [
      [L("Find the tool", "发现工具"), L("The MCP server lists submit(revision) in tools/list. The model reads the review checklist in SKILL.md, but it can still propose a call that skips a step.",
        "MCP 服务端在 tools/list 里列出 submit(revision)。模型读过 SKILL.md 里的评审清单，提出调用时仍然可能跳过某一步。")],
      [L("Check the request", "核对提交请求"), L("Every call goes through the harness, the software around the model. When it checks the runner’s record and finds A, it tells the agent to test B. Even a pass leaves the request waiting for approval.",
        "每次调用都要经过模型外面的 Harness。它查测试服务的记录，发现测的是 A，就让 Agent 去测 B。即使 B 通过了，也要等评审人确认。")],
      [L("Read the receipt", "看回执"), L("Once the reviewer approves, the harness forwards the call via tools/call. The service checks access and writes the patch. Since latest can change during review, the request, test and approval should all name the same immutable revision.",
        "评审人确认后，Harness 通过 tools/call 转发请求。服务端检查权限，写入补丁并返回回执。评审期间 latest 可能变化，所以提交请求、测试和评审记录都得指向同一个固定的版本 ID。")]
    ],
    fine: L(`This replay follows the episode’s example. The account has write access, each test passes and the reviewer approves the revision they received. Times are estimates from agent-harness/lab.js. Tests take ${testTime.join("–")} s and reviews take ${reviewTime.join("–")} s. We use the ${short.join("–")} s edit and write range for the harness check too. The trace counts the local check and the remote write separately. Gaps include model time. Each turn prefills the full context, starting at ${prompt} tokens, using the lab’s nominal token counts. The estimate uses Qwen2.5 7B’s config.json for KV size and NVIDIA’s L40S specs of ${bandwidth} GB/s and ${compute} dense BF16 TFLOPS at ${bwEff * 100}% and ${mfu * 100}% respectively.`,
      `本次回放沿用讲解里的例子。假设账号有写权限，每次测试都通过，评审人也会确认收到的那一版。时间按 agent-harness/lab.js 估算，测试 ${testTime.join("–")} 秒，评审 ${reviewTime.join("–")} 秒。Harness 检查和编辑、写入一样，按 ${short.join("–")} 秒估算。本地检查和远程写入分开计次，时间轴上的空白包含模型推理时间。初始上下文有 ${prompt} 个 token，每轮都重新 prefill 全文，输入输出长度取原模拟的标称值。KV 大小取自 Qwen2.5 7B 的 config.json，带宽和算力分别按 NVIDIA L40S 标称 ${bandwidth} GB/s 的 ${bwEff * 100}% 和 BF16 稠密算力 ${compute} TFLOPS 的 ${mfu * 100}% 估算。`)
  };
})();

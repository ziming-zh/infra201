/* One submission from story.js, with sandbox-recovery/lab.js timings in seconds.
   Hold the crash point fixed at the first durable commit. Only a human reviewer
   and the closing audit see the journal. The client sees replies and the advertised TTL. */
const TRAJECTORY = (() => {
  const SUITES = 4, SEND = 10, TIMEOUT = 90, CREATE = 30, RESTORE = 10, LOOK = 3, RECON = 900;
  const seed = 201, LONG = 60, SHORT = 1, ready = TIMEOUT + CREATE + RESTORE, checked = ready + LOOK;
  const original = { account: "ci", key: "K", body: "B" };
  const fresh = { ...original, key: "J" };
  const matches = (r, req) => r && r.account === req.account && r.key === req.key && r.body === req.body;
  const minutes = n => L(`${n} min`, `${n} 分钟`);
  const reviews = n => L(`${n} review${n === 1 ? "" : "s"}`, `${n} 份评审`);
  const controls = [
    { id: "policy", label: L("After restoring B", "恢复补丁 B 后"), options: [
      ["lookup", L("Look up K", "查 K")], ["new", L("Send with J", "换 J 重发")]] },
    { id: "commit", label: L("How the service saves B and K", "评审服务怎么保存 B 和 K"), options: [
      ["atomic", L("One transaction", "同一事务")], ["split", L("B first, then K", "先存 B，再记 K")]] },
    { id: "window", label: L("How long the service keeps K", "评审服务保留 K 多久"), options: [
      [LONG, minutes(LONG)], [SHORT, minutes(SHORT)]] }
  ];

  // A review survives expiry. Only the account's index of receipts expires.
  function service(p) {
    const journal = [], receipts = new Map();
    const scope = r => r.account + "/" + r.key;
    function lookup(req, at) {
      const r = receipts.get(scope(req));
      return r && at - r.at <= p.window * 60 ? r : null;
    }
    function submit(req, at, crash = false) {
      const old = lookup(req, at);
      if (old) {
        if (!matches(old, req)) throw Error("request fingerprint mismatch");
        return old;
      }
      const indexed = !crash || p.commit === "atomic";
      const record = { ...req, at, id: journal.length + 1, key: indexed ? req.key : null };
      journal.push(record);
      if (indexed) receipts.set(scope(req), record);
      return crash ? null : record;
    }
    return { journal, lookup, submit };
  }

  const timeout = {
    ask: L(`After ${TIMEOUT} s without a reply, can you tell whether B went through?`,
      `等了 ${TIMEOUT} 秒还没收到回复，能判断补丁 B 交上去了吗？`),
    options: [L("B went through", "已提交"), L("The submission failed", "提交失败"), L("Still unknown", "还不能确定")],
    answer: 2, resolve: t => t.receipt ? 0 : t.outcome === "rejected" ? 1 : t.end === TIMEOUT && t.sends === 1 ? 2 : -1
  };
  const proof = {
    ask: L(`The sandbox recovered ${SUITES} passing results. Which record would prove the original submission went through?`,
      `新沙箱恢复了 ${SUITES} 组通过的测试结果。哪条记录能证明上次提交成功了？`),
    options: [L("The test log for B", "B 的测试日志"), L("A receipt matching ci, K and B", "账号 ci、K 和 B 都匹配的回执"), L("The saved request", "保存的原请求")],
    answer: 1, resolve: t => t.suites === SUITES && t.sends === 1 && matches(t.receipt, original) ? 1 : -1
  };
  const duplicate = (key, reason) => ({
    ask: L(`${reason} If the agent now sends B under ${key}, how many reviews will B have?`,
      `${reason}现在用 ${key} 重发 B，最后会有几份评审？`),
    options: [0, 1, 2].map(reviews),
    answer: 2, resolve: (t, ts) => t.receipt && t.receipt.key === key ? ts[ts.length - 1].audit.length : -1
  });
  const expired = {
    ask: L(`It’s been ${checked} s since the send. The service keeps K for ${SHORT * 60} s. What can you safely do next?`,
      `发出请求已有 ${checked} 秒，K 只保留 ${SHORT * 60} 秒。现在怎么做才稳妥？`),
    options: [L("Resend under K", "用 K 重发"), L("Send with J", "换 J 重发"), L("Check the review records", "核对评审记录")],
    answer: 2, resolve: t => t.kind === "reconcile" && t.sends === 1 ? 2 : t.kind === "retry" ? 0 : t.kind === "new" ? 1 : -1
  };

  function run(p, seed) {
    const api = service(p), turns = [];
    const box = 1 + Math.floor(makeRng(seed)() * 100), next = box + 1;
    let end = 0, calls = 0, sends = 0, receipt = null, suites = 0, spans = [];
    // Nominal context budgets from agent-loop/lab.js. The recovery clock tracks
    // tools and waits only, as in the sandbox lab. Model text is scripted.
    let tokens = 4000;
    function span(kind, label, duration) {
      spans.push({ kind, label, t0: end, t1: end + duration });
      end += duration;
      if (kind !== "wait") calls++;
    }
    function turn(kind, model, lines, artifact, status, note, judge = null) {
      const chips = [suites ? L(`Sandbox ${next} · B`, `沙箱 ${next} · B`) : L(`Sandbox ${box} lost`, `沙箱 ${box} 已销毁`), status];
      if (suites) chips.push(L(`${suites}/${SUITES} passed`, `通过 ${suites}/${SUITES}`));
      tokens += kind === "report" ? 150 : 60 + spans.filter(s => s.kind !== "wait").length * 60;
      const t = { kind, model, lines, artifact, chips, note, judge, end, spans, tokens, calls, sends, receipt, suites,
        outcome: receipt ? "confirmed" : "unknown" };
      turns.push(t);
      spans = [];
      return t;
    }
    const send = req => L(`$ submit ${req.account} ${req.key} ${req.body}`, `$ submit ${req.account} ${req.key} ${req.body}`);
    const saved = r => L(`receipt #${r.id} · ${r.account} / ${r.key} / ${r.body}`, `回执 #${r.id} · ${r.account} / ${r.key} / ${r.body}`);
    const unknown = L("K unchecked", "K 未查");
    span("fail", L("connection", "连接"), SEND);
    receipt = api.submit(original, end, true);
    sends++;
    span("wait", L("until timeout", "等待超时"), TIMEOUT - end);
    turn("send", L("Submit B for review.", "提交 B 评审。"),
      [send(original), L(`→ timeout after ${end} s`, `→ ${end} 秒后超时`), L(`→ sandbox ${box} gone`, `→ 沙箱 ${box} 已销毁`)],
      L("Outbox   ci / K / B\nReceipt  —", "发件箱   ci / K / B\n回执     —"), unknown,
      L("The request could have gone missing on the way out, or the reply on the way back.",
        "请求可能在去程丢了，也可能是回执在回程丢了。"), timeout);

    span("call", L("create", "新建沙箱"), CREATE);
    span("call", L("restore", "恢复补丁"), RESTORE);
    suites = SUITES;
    turn("restore", L("Recover the tested patch.", "恢复测过的补丁。"),
      [L(`$ create → ${next}`, `$ create → ${next}`), L(`$ restore ${next} B`, `$ restore ${next} B`), L("→ version B matches", "→ 版本 B 一致")],
      L(`B   ${suites}/${SUITES} passed\nK   no local receipt`, `B   ${suites}/${SUITES} 组通过\nK   本地无回执`), unknown,
      L(`The new sandbox has all ${suites} test results, but it still can’t tell whether the review exists.`,
        `新沙箱找回了 ${suites} 组测试结果，还是不知道评审建好了没有。`));

    if (p.policy === "lookup") {
      span("call", L("lookup K", "查 K"), LOOK);
      const found = api.lookup(original, end);
      const active = end + SEND <= p.window * 60;
      if (matches(found, original)) receipt = found;
      turn("lookup", L("Check the original request.", "核对原请求。"),
        [L("$ lookup ci K", "$ lookup ci K"), receipt ? L(`→ #${receipt.id} for B`, `→ #${receipt.id} 对应 B`) : L("→ no receipt", "→ 未查到回执")],
        receipt ? saved(receipt) : L(`K   no match\nWindow   ${minutes(p.window)}`, `K   无记录\n保留期   ${minutes(p.window)}`),
        receipt ? L("K matches B", "K 与 B 匹配") : L("K missing", "未查到 K"),
        receipt ? L(`Receipt #${receipt.id} matches the saved request, so the agent can stop without resending B.`,
          `回执 #${receipt.id} 和原请求一致，确认 B 已提交，无需重发。`)
          : active ? L(`The lookup came back empty, but the service still promises to drop repeats for ${minutes(p.window)} from submission.`,
            `没查到回执，但还在服务承诺的 ${minutes(p.window)} 去重期内。`)
          : L(`The service may have forgotten K after ${minutes(p.window)}, so an empty lookup leaves the outcome open.`,
            `服务只保留 K ${minutes(p.window)}，查不到也可能是过期了，提交结果仍然未知。`),
        receipt ? proof : null);

      if (!receipt && !active) {
        span("wait", L("manual check", "人工核对"), RECON);
        // The human can search by account and exact patch even without a key.
        receipt = api.journal.find(r => r.account === original.account && r.body === original.body);
        turn("reconcile", L("Hold the retry.", "暂停重发。"),
          [L("→ ask a reviewer", "→ 请评审人核对"), L(`→ found B at +${receipt.at} s`, `→ 查到 B 于第 ${receipt.at} 秒入库`)],
          L(`Review #${receipt.id} · ci / B\nConfirmed by hand`, `评审 #${receipt.id} · ci / B\n人工确认`), L("Window closed", "去重期已过"),
          L(`A reviewer found B in the service’s records after ${minutes(RECON / 60)}, so the agent never resent it.`,
            `人工核对花了 ${minutes(RECON / 60)}，在评审记录里找到了 B，Agent 没有重发。`), expired);
      }
    }

    if (!receipt) {
      const retry = p.policy === "lookup", req = retry ? original : fresh;
      span("call", retry ? L("retry K", "重试 K") : L("submit J", "提交 J"), SEND);
      receipt = api.submit(req, end);
      sends++;
      const reason = retry
        ? L(`The service saved B at ${SEND} s, then crashed before recording K.`, `服务在第 ${SEND} 秒存好 B，还没记 K 就崩了。`)
        : L(`Suppose the first request created a review at ${SEND} s.`, `假设第 ${SEND} 秒就已经建好了评审。`);
      turn(retry ? "retry" : "new", retry ? L("Replay the saved request.", "原样重发请求。") : L("Send B as a new request.", "换新编号重发 B。"),
        [send(req), L(`→ created #${receipt.id}`, `→ 新建 #${receipt.id}`)],
        saved(receipt), retry ? L("K recorded", "已记 K") : L("K skipped", "未查 K"),
        retry ? L("The agent trusted the advertised window. Without a record of K, the service accepted the same request again.",
          "Agent 信了服务承诺的去重期。服务没记下 K，又把原请求处理了一遍。")
          : L("J gives the service a new request, so it creates another review even though the patch is identical.",
            "换成 J，服务就当成新请求。补丁没变，却又多了一份评审。"), duplicate(req.key, reason));
    }

    // The report uses only client evidence. Show the postmortem alongside it
    // so a successful second submission cannot hide the original write.
    const audit = api.journal, count = audit.length;
    const records = audit.map(r => {
      const key = r.key || L("no key", "未记编号");
      return L(`+${r.at} s  #${r.id}  ${r.body}  ${key}`, `+${r.at} 秒  #${r.id}  ${r.body}  ${key}`);
    });
    const report = turn("report", L("Report the confirmed review.", "报告已确认的评审。"),
      [L(`→ B is in review #${receipt.id}.`, `→ B 已提交，评审 #${receipt.id}。`),
        L("→ confirmation saved", "→ 确认记录已保存")],
      [L("Service commit log", "服务端提交日志"), ...records].join("\n"), reviews(count),
      L(`The service log shows ${reviews(count)} for B after ${sends} submission${sends === 1 ? "" : "s"}.`,
        `B 共提交了 ${sends} 次，服务端日志里有 ${reviews(count)}。`));
    report.audit = audit;
    report.outcome = count > 1 ? "duplicate" : "confirmed";
    return turns;
  }

  const last = ts => ts[ts.length - 1];
  const path = ts => ts.map(t => t.kind).join(" ");
  function recovered(ts) {
    const [fail, restore] = ts;
    return fail.end === TIMEOUT && fail.spans[0].kind === "fail" && fail.spans[0].t1 === SEND &&
      fail.spans[1].kind === "wait" && restore.end === ready && restore.suites === SUITES &&
      [fail, restore].every(t => !t.receipt && t.outcome === "unknown" && t.sends === 1) &&
      last(ts).audit[0].at === SEND && last(ts).audit[0].body === original.body && last(ts).audit[0].account === original.account;
  }
  function found(ts) {
    const t = last(ts);
    return recovered(ts) && path(ts) === "send restore lookup report" && ts[2].end === checked &&
      matches(ts[2].receipt, original) && ts[2].receipt.id === t.audit[0].id &&
      t.outcome === "confirmed" && t.sends === 1 && t.audit.length === 1 && t.end === checked;
  }
  function doubled(ts, req, at) {
    const t = last(ts);
    return recovered(ts) && t.outcome === "duplicate" && t.sends === 2 && t.audit.length === 2 &&
      matches(t.audit[1], req) && t.audit[1].id === t.receipt.id && t.audit[1].at === at && t.end === at;
  }

  // Generate the summary from the same two traces the viewer will display.
  // The checks below independently require the predicted counts and times.
  function preset(q) {
    const defaults = {};
    for (const c of controls) defaults[c.id] = c.options[0][0];
    const pair = controls.find(c => c.id === q.compare).options.map(([v]) =>
      last(run({ ...defaults, ...q.set, [q.compare]: v }, seed)));
    return { ...q, claim: q.claim(...pair) };
  }
  const questions = [
    { k: L("THE MISSING REPLY", "丢失的回复"), q: L("Did B already go through?", "补丁 B 已经交上去了吗？"),
      set: { policy: "new" }, compare: "policy",
      claim: (a, b) => L(`At ${a.end} s the receipt for K confirms that B already went through. Switching to J leaves B with ${reviews(b.audit.length)} by ${b.end} s.`,
        `第 ${a.end} 秒查到 K 的回执，确认 B 早已提交。换 J 重发，到第 ${b.end} 秒就有了 ${reviews(b.audit.length)}。`),
      check: (a, b) => found(a) && path(b) === "send restore new report" && b[0].artifact === a[0].artifact &&
        b[1].artifact === a[1].artifact && matches(last(b).audit[0], original) && doubled(b, fresh, ready + SEND) },
    { k: L("THE CRASH", "写入时崩溃"), q: L("How can a retry under K create a duplicate?", "用原编号 K 重试，为什么还会重复？"),
      set: { commit: "split" }, compare: "commit",
      claim: (a, b) => L(`Both saved B at ${a.audit[0].at} s. Saving K in the same transaction kept B at ${reviews(a.audit.length)}. The other service crashed before recording K, so the retry at ${b.end} s brought the total to ${reviews(b.audit.length)}.`,
        `两边都在第 ${a.audit[0].at} 秒存下 B。同一事务写入 K，B 只有 ${reviews(a.audit.length)}。另一边还没记 K 就崩了，第 ${b.end} 秒重试后共有 ${reviews(b.audit.length)}。`),
      check: (a, b) => found(a) && path(b) === "send restore lookup retry report" && !b[2].receipt &&
        b[2].end === checked && last(b).audit[0].key === null &&
        checked + SEND <= LONG * 60 && doubled(b, original, checked + SEND) },
    { k: L("THE DEADLINE", "去重期限"), q: L("What if K expires during recovery?", "恢复时 K 过期了怎么办？"),
      set: { window: SHORT }, compare: "window",
      claim: (a, b) => L(`Keeping K for ${minutes(LONG)} lets the agent confirm B at ${a.end} s. With only ${minutes(SHORT)}, a reviewer takes another ${minutes((b.end - a.end) / 60)} to confirm the same review.`,
        `K 保留 ${minutes(LONG)}，第 ${a.end} 秒就能确认 B 已提交。只保留 ${minutes(SHORT)}，人工核对同一份评审还要再花 ${minutes((b.end - a.end) / 60)}。`),
      check: (a, b) => found(a) && recovered(b) && path(b) === "send restore lookup reconcile report" &&
        b[2].end === checked && checked - SEND > SHORT * 60 && checked - SEND <= LONG * 60 && !b[2].receipt &&
        b[3].spans[0].kind === "wait" && last(b).end - last(a).end === RECON && last(b).sends === 1 &&
        last(b).audit.length === 1 && matches(last(b).audit[0], original) && last(b).receipt.id === last(a).receipt.id }
  ].map(preset);

  return {
    seed, controls, questions, run,
    lede: L("Your agent sent patch B for review and the sandbox went silent. Would you send it again? You can change how the agent recovers, how the service saves the request key and how long it remembers it.",
      "Agent 把补丁 B 发去评审，沙箱随即断了线。要不要重发？你可以改 Agent 的恢复策略，也可以改评审服务怎么写入请求编号、保留多久。"),
    input: L(`B passed all ${SUITES} test suites. Before sending it, the runtime saved the sandbox ID, patch and results outside the sandbox. It also saved the exact request from account ci with idempotency key K.`,
      `补丁 B 通过了全部 ${SUITES} 组测试。发送前，运行时已在沙箱外存好沙箱 ID、补丁和测试结果，还保存了账号 ci 的完整请求和幂等键 K。`),
    result: t => L(`${t.end} s · ${t.calls} tool call${t.calls === 1 ? "" : "s"} · ${t.note}`,
      `第 ${t.end} 秒，已调用工具 ${t.calls} 次。${t.note}`),
    how: [
      [L("Recover the workspace", "找回工作区"), L("If the sandbox survives, the agent can reconnect by ID and check which commands are still running. Here the disk vanished, so the agent restores B and checks its version against the saved test results.",
        "沙箱还在就按 ID 重连，查过进程再接回仍在运行的命令。这里连磁盘也丢了，Agent 得在新沙箱恢复 B，核对版本和测试记录。")],
      [L("Find the receipt", "向评审服务查回执"), L("Only the review service can confirm the submission. If the receipt matches the account, K and the exact patch, save it and stop. A new key can create another review.",
        "只有评审服务能确认提交结果。查到回执后，核对账号、K 和补丁内容。都对得上就保存回执，到此为止。换新编号可能多建一份评审。")],
      [L("Decide whether to retry", "判断能否重试"), L("While the service guarantees it will drop duplicates, the same account can resend the exact request under K. A crash between saving the review and recording K can break that promise. If the guarantee is missing or has expired, check the records first.",
        "服务仍能保证去重时，才可以用原账号、原编号 K 和原请求重试。评审和回执分开写，中途崩溃就可能让承诺落空。没有保证或已过期，就先停下来核对记录。")]
    ],
    fine: L(`This scripted trace follows sandbox-recovery/story.js. The final log shows the service’s first commit before it crashed and any later writes. B stands for the exact request content. The clock starts at submission and counts only tools and waits. The scenario uses estimates from sandbox-recovery/lab.js. Sending takes ${SEND} s and the request times out after ${TIMEOUT} s in total. Creating a sandbox takes ${CREATE} s and restoring B takes ${RESTORE} s. Looking up K takes ${LOOK} s and a manual check takes ${minutes(RECON / 60)}.`,
      `回放取自 sandbox-recovery/story.js，最后的日志列出评审服务崩溃前首次提交的记录和后续写入。B 代表完整的请求内容。从发送开始计时，只计工具执行和等待时间。按 sandbox-recovery/lab.js 的设定，发送用 ${SEND} 秒，从发送到超时共 ${TIMEOUT} 秒，新建沙箱 ${CREATE} 秒，恢复 B 用 ${RESTORE} 秒，查 K 用 ${LOOK} 秒，人工核对用 ${minutes(RECON / 60)}。这些时间都是示例假设。`)
  };
})();

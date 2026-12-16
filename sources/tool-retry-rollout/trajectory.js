/* story.js rollouts A–D, identified here by action key K–N to keep them
   distinct from the viewer's comparison lanes A/B. Only K changes on retry.
   The worker clock follows K. The review window includes all four workers. */
const TRAJECTORY = (() => {
  const learner = 10, limit = 2, seconds = 10, hit = 1, miss = 0;
  const timeout = 2, latency = .5, generation = .8, pWindow = .6;
  // Nominal output count for each of the two abbreviated model replies.
  const seed = 201, tokensPerReply = 200, rule = 1;
  const windowSeat = "window", aisle = "aisle";
  const seatName = s => s === windowSeat ? L("window", "靠窗") : L("aisle", "靠过道");
  const logP = Math.log(pWindow).toFixed(3);
  const controls = [
    { id: "retry", label: L("Retry under K", "用 K 重试"), options: [
      ["saved", L("Resend exactly", "原样重发")], ["changed", L("Ask for aisle", "改订过道座")]] },
    { id: "version", label: L("Learner at selection", "选取样本时的训练端版本"), options: [
      learner, learner + 1
    ].map(v => [v, L(`v${v}`, `v${v}`)]) },
    { id: "limit", label: L("Maximum lag", "允许落后几个版本"), options: [
      limit, limit + 1
    ].map(n => [n, L(`${n} updates`, `${n} 个版本`)]) }
  ];

  // One account per rollout. A commit creates both the seat and its receipt.
  // The worker sees only the last reply when the first one is lost.
  function booking(key, version, retrySeat) {
    const ledger = new Map(), requests = [];
    function send(id, seat) {
      requests.push(seat);
      if (!ledger.has(id)) ledger.set(id, { key: id, seat });
      const saved = ledger.get(id);
      return saved.seat === seat ? saved : null;
    }
    const stored = send(key, windowSeat), initial = ledger.size;
    const receipt = retrySeat ? send(key, retrySeat) : stored;
    const reward = receipt ? (receipt.seat === windowSeat ? hit : miss) : null;
    return { key, version, requests, stored, initial, booked: ledger.size, receipt, reward };
  }
  function review(p) {
    const rows = [
      booking("K", 8, p.retry === "saved" ? windowSeat : aisle),
      booking("L", 9), booking("M", 8, aisle), booking("N", 7)
    ].map(r => {
      const lag = p.version - r.version;
      const outcome = !r.receipt ? "conflict" : lag < 0 || lag > p.limit ? "old" : "keep";
      return { ...r, lag, outcome };
    });
    const calls = rows.reduce((n, r) => n + r.requests.length, 0);
    const kept = rows.filter(r => r.outcome === "keep").map(r => r.key);
    return { rows, calls, kept, rate: kept.length / seconds };
  }
  const baseline = { retry: "saved", version: learner, limit };
  const batch = review(baseline), later = review({ ...baseline, version: learner + 1 });
  const wider = review({ ...baseline, limit: limit + 1 }), original = batch.rows[0];
  const attempts = original.requests.length, seats = original.booked;
  const points = n => L(`+${n}`, `+${n}`);
  const rate = n => L(`${n / seconds} rollouts/s`, `每秒 ${n / seconds} 条`);
  const command = seat => L(`$ book K ${seat}`, `$ book K ${seat}`);

  const timeoutJudge = {
    ask: L(`After ${timeout} s with no reply, what reward can the worker record for K?`,
      `等了 ${timeout} 秒还没收到回执，worker 能给 K 记多少分？`),
    options: [L(`${miss} for a miss`, `没订到，记 ${miss} 分`), L("Leave it open", "先不打分"),
      L(`${points(hit)} for a window seat`, `订到靠窗座，记 ${points(hit)} 分`)],
    answer: 1, resolve: t => [miss, null, hit].indexOf(t.reward)
  };
  function retryJudge(seat) {
    return {
      ask: L(`Call ${attempts} sends K with “${seat}”. What comes back?`,
        `第 ${attempts} 次调用，沿用 K 订${seatName(seat)}座。工具会返回什么？`),
      options: [L(`Saved receipt · ${seats} seat`, `原回执 · ${seats} 个座位`),
        L(`New receipt · ${attempts} seats`, `新回执 · ${attempts} 个座位`),
        L(`Key conflict · ${seats} seat`, `编号冲突 · ${seats} 个座位`)],
      answer: seat === windowSeat ? 0 : 2,
      resolve: t => t.booked === attempts ? 1 : t.receipt === t.stored ? 0 : t.outcome === "conflict" ? 2 : -1
    };
  }
  function selectionJudge(p) {
    if (p.version > learner && p.retry === "saved") {
      const lags = [0, original.lag, later.rows[0].lag];
      return {
        ask: L(`At v${p.version}, how far behind is K? The limit is ${p.limit} updates.`,
          `训练端到了 v${p.version}，最多允许落后 ${p.limit} 个版本。K 落后了多少？`),
        options: lags.map(n => n <= p.limit ? L(`Lag ${n} · keep`, `落后 ${n} · 接收`) : L(`Lag ${n} · drop`, `落后 ${n} · 丢弃`)),
        answer: lags.indexOf(p.version - original.version),
        resolve: t => lags.findIndex(n => n === t.lag && t.outcome === (n <= p.limit ? "keep" : "old"))
      };
    }
    const counts = [1, 2, 3];
    return {
      ask: L(`At v${p.version} with lag ≤ ${p.limit}, how many of these ${batch.rows.length} rollouts can train in ${seconds} s?`,
        `训练端在 v${p.version}，版本差上限为 ${p.limit}。${seconds} 秒内这 ${batch.rows.length} 条 rollout 有几条能训练？`),
      options: counts.map(n => L(`${n} · ${rate(n)}`, `${n} 条 · ${rate(n)}`)),
      // L always qualifies, M always conflicts. K needs a match and N needs enough slack.
      answer: counts.indexOf(1 + Number(p.retry === "saved" && p.version - original.version <= p.limit)
        + Number(p.version - batch.rows[3].version <= p.limit)),
      resolve: t => counts.findIndex(n => n === t.review.kept.length && n / seconds === t.review.rate)
    };
  }

  function run(p, seed) {
    const rng = makeRng(seed);
    const generate = () => Math.round(generation * (.75 + .5 * rng()) * 10) / 10;
    const group = review(p), k = group.rows[0], ok = !!k.receipt;
    const [first, retry] = k.requests, calls = k.requests.length, booked = k.booked;
    const sent = generate(), lost = sent + latency, deadline = sent + timeout;
    const received = deadline + latency, report = generate(), end = received + report;
    const saved = L(`v${k.version} · log p ${logP}`, `v${k.version} · log p ${logP}`);
    const conflict = L("conflict", "冲突"), hold = L("hold", "暂存");
    const evidence = r => r.receipt ? L("receipt", "有回执") : conflict;
    const verdict = r => r.outcome === "keep" ? L("keep", "接收") :
      r.outcome === "old" ? L("too old", "过旧") : conflict;
    const score = ok ? L(`reward ${points(k.reward)}`, `奖励 ${points(k.reward)}`) : L("unscored", "未打分");
    const records = Number(ok);
    const time = L(`${timeout} s`, `${timeout} 秒`);
    const keep = group.kept.join(" + ");
    return [
      {
        model: L(`Book a window seat · ${fmtT(sent)}`, `订靠窗座 · ${fmtT(sent)}`),
        lines: [saved, command(first), L(`→ timeout after ${time}`, `→ ${time}后超时`)],
        artifact: L(`Tool log · K ${first}\n+${fmtT(latency / 2)} booked\n+${fmtT(latency)} reply lost`,
          `工具日志 · K ${seatName(first)}\n+${fmtT(latency / 2)} 订座成功\n+${fmtT(latency)} 回执丢失`),
        spans: [
          { kind: "fail", label: L("book · reply", "订座回执"), t0: sent, t1: lost },
          { kind: "wait", label: L("to timeout", "等到超时"), t0: lost, t1: deadline }
        ],
        chips: [L(`v${k.version}`, `v${k.version}`), L("No receipt", "无回执"), L("Reward ?", "奖励待定")],
        end: deadline, tokens: tokensPerReply, calls: 1, outcome: "timeout", booked: k.initial, reward: null, receipt: null,
        note: L(`The tool booked ${k.initial} seat, but after ${time} the worker still has no receipt to score.`,
          `工具已订好 ${k.initial} 个座位，但 worker 等了 ${time} 还没收到回执，暂时无法打分。`),
        judge: timeoutJudge
      },
      {
        model: L(`Worker retries K · ${retry}`, `worker 重试 K · ${seatName(retry)}`),
        lines: [L(`saved   K ${first}`, `原请求  K ${first}`), command(retry),
          ok ? L("→ receipt K", "→ 回执 K") : L("→ key conflict", "→ 编号冲突")],
        artifact: ok ? L(`K · ${k.receipt.seat}\noriginal receipt`, `K · ${seatName(k.receipt.seat)}\n原始回执`)
          : L(`K · ${first} ≠ ${retry}\nrequest refused`, `K · ${seatName(first)} ≠ ${seatName(retry)}\n请求被拒`),
        spans: [{ kind: ok ? "call" : "fail", label: L("retry K", "重试 K"), t0: deadline, t1: received }],
        chips: [L(`${calls} calls`, `${calls} 次调用`), L(`${booked} seat`, `${booked} 个座位`), evidence(k)],
        end: received, tokens: tokensPerReply, calls, outcome: ok ? "recovered" : "conflict",
        booked, receipt: k.receipt, stored: k.stored, requests: k.requests,
        note: ok ? L(`The seat matches the request saved under K, so the tool returns the original receipt and leaves ${booked} seat booked.`,
          `${calls} 次请求都和 K 的记录一致，工具返回原回执，座位仍然只订了 ${booked} 个。`)
          : L(`K already names a window seat, so the tool refuses the aisle request and leaves ${booked} seat booked.`,
            `K 绑定的是靠窗座，工具拒绝了过道座请求，已订的座位仍是 ${booked} 个。`),
        judge: retryJudge(retry)
      },
      {
        model: ok ? L(`Confirm the booking · ${fmtT(report)}`, `确认订座 · ${fmtT(report)}`)
          : L(`Report uncertainty · ${fmtT(report)}`, `报告无法确认 · ${fmtT(report)}`),
        lines: [ok ? L("→ Window seat confirmed.", "→ 已确认订到靠窗座。") : L("→ Booking unconfirmed.", "→ 无法确认订座结果。"),
          saved, ok ? L(`rule v${rule} · K ${points(k.reward)}`, `规则 v${rule} · K ${points(k.reward)}`) : L(`K · ${hold}`, `K · ${hold}`)],
        artifact: [L(`Calls in ${seconds} s`, `${seconds} 秒内的调用`), ...group.rows.map(r =>
          L(`${r.key}×${r.requests.length} v${r.version} ${evidence(r)}`, `${r.key}×${r.requests.length} v${r.version} ${evidence(r)}`))].join("\n"),
        spans: [], chips: [score, L(`${records} scored`, `已打分 ${records} 条`), L(`v${k.version}`, `v${k.version}`)],
        end, tokens: 2 * tokensPerReply, calls, outcome: ok ? "scored" : "held",
        version: k.version, records, reward: k.reward, logP, rule,
        note: ok ? L(`The worker sent ${calls} requests for the same action, so the decision from v${k.version} earns ${points(k.reward)} once.`,
          `重试没有重新采样。${calls} 次调用对应 v${k.version} 的同一个动作，只记一次 ${points(k.reward)} 分。`)
          : L(`With no receipt for K, the worker holds it out of training. A score of ${miss} would mean a verified miss.`,
            `K 没拿到回执，先不送去训练。只有确认没订到靠窗座，才记 ${miss} 分。`)
      },
      {
        model: L(`Learner v${p.version} reviews K`, `训练端 v${p.version} 审核 K`),
        lines: [L(`$ select --lag ${p.limit}`, `$ select --lag ${p.limit}`),
          L(`K  ${p.version} − ${k.version} = ${k.lag}`, `K  ${p.version} − ${k.version} = ${k.lag}`),
          L(`→ ${keep}`, `→ ${keep}`)],
        artifact: [L("ID lag  verdict", "编号 版本差 结果"), ...group.rows.map(r =>
          L(`${r.key}   ${r.lag}   ${verdict(r)}`, `${r.key}     ${r.lag}    ${verdict(r)}`))].join("\n"),
        spans: [], chips: [L(`K · ${verdict(k)}`, `K · ${verdict(k)}`),
          L(`${group.kept.length}/${group.rows.length} usable`, `可用 ${group.kept.length}/${group.rows.length}`), rate(group.kept.length)],
        end, tokens: 2 * tokensPerReply, calls, outcome: k.outcome, lag: k.lag, review: group,
        note: L(`The learner keeps ${keep} from ${group.calls} calls, giving ${group.kept.length} ÷ ${seconds} = ${rate(group.kept.length)}.`,
          `共 ${group.calls} 次调用，${keep} 符合条件。${seconds} 秒内有 ${group.kept.length} 条可用，平均${rate(group.kept.length)}。`),
        judge: selectionJudge(p)
      }
    ];
  }

  function checked(ts, outcome, kept, expectedRate) {
    const [send, retry, report, pick] = ts, g = pick.review;
    const ok = outcome !== "conflict";
    return timeout === 2 && latency === .5 && seconds === 10 && limit === 2 && miss === 0 &&
      send.outcome === "timeout" && send.reward === null && send.booked === 1 &&
      send.spans[0].kind === "fail" && send.spans[1].kind === "wait" &&
      send.end === send.spans[0].t0 + timeout && retry.spans[0].t0 === send.end &&
      send.spans[0].t1 === send.spans[1].t0 && send.spans[1].t1 === send.end &&
      Math.abs(send.end - send.spans[1].t0 - 1.5) < 1e-9 &&
      retry.spans[0].kind === (ok ? "call" : "fail") && retry.calls === 2 && retry.booked === 1 &&
      retry.tokens === send.tokens && retry.receipt === (ok ? retry.stored : null) &&
      report.version === 8 && report.logP === "-0.511" && report.rule === 1 &&
      report.records === Number(ok) && report.reward === (ok ? 1 : null) &&
      pick.outcome === outcome && g.calls === 6 && g.rows.map(r => r.requests.length).join() === "2,1,2,1" &&
      g.rows.map(r => r.version).join() === "8,9,8,7" &&
      g.kept.join("") === kept && g.rate === expectedRate && g.rows[2].outcome === "conflict";
  }
  const questions = [
    { k: L("RETRY", "重试"), q: L("Is keeping the same key enough?", "只保留编号 K 就够了吗？"),
      set: { retry: "changed" }, compare: "retry",
      claim: L(`Each run ends with ${seats} seat booked. Only the exact retry recovers K’s receipt, so the worker can score those ${attempts} calls once for ${points(hit)}.`,
        `两边都只订了 ${seats} 个座位。只有原样重发才能拿回 K 的回执，${attempts} 次调用只记一次 ${points(hit)} 分。`),
      check: (a, b) => checked(a, "keep", "KL", .2) && checked(b, "conflict", "L", .1) &&
        a[1].requests[1] === windowSeat && b[1].requests[1] === aisle && b[2].outcome === "held" },
    { k: L("POLICY VERSION", "策略版本"), q: L("Can a verified booking arrive too late?", "有回执也会太晚吗？"),
      set: { version: learner + 1 }, compare: "version",
      claim: L(`K keeps v${original.version}. Its lag rises from ${original.lag} to ${later.rows[0].lag} when the learner advances to v${learner + 1}, so K exceeds the limit of ${limit}.`,
        `K 保留采样版本 v${original.version}。训练端更新到 v${learner + 1}，版本差就从 ${original.lag} 变成 ${later.rows[0].lag}，超过了上限 ${limit}。`),
      check: (a, b) => checked(a, "keep", "KL", .2) && checked(b, "old", "L", .1) &&
        a[3].lag === 2 && b[3].lag === 3 && a[1].artifact === b[1].artifact && a[2].logP === b[2].logP },
    { k: L("USABLE ROLLOUTS", "可用轨迹"), q: L("How many more rollouts pass at a higher limit?", "放宽版本差上限，每秒能多用几条？"),
      set: { limit: limit + 1 }, compare: "limit",
      claim: L(`The same ${batch.calls} calls in ${seconds} s give ${rate(batch.kept.length)} at lag ≤ ${limit} and ${rate(wider.kept.length)} at lag ≤ ${limit + 1}. N gets in, but M still has a key conflict.`,
        `同样是 ${seconds} 秒内 ${batch.calls} 次调用，版本差上限从 ${limit} 放宽到 ${limit + 1}，可用轨迹从${rate(batch.kept.length)}增至${rate(wider.kept.length)}。N 能用了，M 仍有编号冲突。`),
      check: (a, b) => checked(a, "keep", "KL", .2) && checked(b, "keep", "KLN", .3) &&
        a[3].review.rows[3].lag === 3 && a[3].review.rows[3].outcome === "old" && b[3].review.rows[3].outcome === "keep" }
  ];
  return {
    seed, controls, questions, run, result: t => t.note,
    lede: L("Your booking worker timed out. Can you use its rollout for training? Choose what the worker resends, then see how the learner’s version and its limit on lag affect which rollouts it accepts.",
      "订座的 worker 等到超时，这条 rollout 还能拿来训练吗？你可以决定重试时发什么，再看训练端的版本和允许的版本差怎样影响筛选结果。"),
    input: L(`“A window seat, please.” Policy v${original.version} chose a window seat under key K. The worker saved the input, action and log probability. It retries from the same account while the tool still remembers K.`,
      `“请帮我订个靠窗座。”策略 v${original.version} 选了靠窗座，动作编号为 K。worker 保存了输入、动作和对数概率。两种重试都用原账号，工具仍保留着 K 的记录。`),
    how: [
      [L("Read both logs", "对照两边的日志"), L(`The tool saves the seat and receipt together. If the reply gets lost after ${fmtT(latency)}, the worker waits another ${fmtT(timeout - latency)} before retrying. A timeout alone leaves the reward open.`,
        `工具把座位和回执一起写入。${fmtT(latency)} 后回执丢了，worker 还要再等 ${fmtT(timeout - latency)} 才重试。光凭超时还不能打分。`)],
      [L("Match the request", "核对原请求"), L(`With the same account, key and seat, the tool returns the original receipt without booking again. This makes the call idempotent. Keep the receipt and scoring rule together so a confirmed window seat always scores ${points(hit)}.`,
        `账号、编号和座位都对得上，工具就交回原回执，不会重复订座。这就是幂等。把回执和打分规则的版本一起保存，以后重算，确认订到靠窗座仍得 ${points(hit)} 分。`)],
      [L("Check the sampling version", "看采样版本"), L(`The saved log probability belongs to v${original.version}, even after a retry. At v${learner} the lag is ${original.lag}, so a verified K meets the limit of ${limit}. Together with L that gives ${rate(batch.kept.length)}.`,
        `重试后，对数概率仍属于采样时的 v${original.version}。训练端在 v${learner} 时，版本差为 ${original.lag}，刚好满足上限 ${limit}。K 核实后和 L 一起计入，每秒可用 ${batch.rate} 条。`)]
    ],
    fine: L(`The ${seconds} s review window comes from this episode’s story.js. Keys K through N correspond to rollouts A through D. K and M each retry once. The waterfall times K alone, with selection at a fixed learner version. From lab.js we use a ${timeout} s deadline, the median ${fmtT(latency)} tool time and a ${pWindow * 100}% chance of choosing a window seat. Model replies take ${fmtT(generation * .75)} to ${fmtT(generation * 1.25)} with seed ${seed}. These are simulation inputs. We label the scoring rule v${rule} and assume ${tokensPerReply} output tokens per model reply.`,
      `本集 story.js 的审核窗口长 ${seconds} 秒。编号 K 到 N 对应轨迹 A 到 D，K 和 M 各重试一次。瀑布图只计 K 的用时，筛选时固定训练端版本。沿用 lab.js 的假设，超时为 ${timeout} 秒，工具用时取中位数 ${fmtT(latency)}，模型选靠窗座的概率为 ${pWindow * 100}%。模型每次生成耗时 ${fmtT(generation * .75)} 到 ${fmtT(generation * 1.25)}，随机种子为 ${seed}。这里把打分规则标为 v${rule}，假设模型每次输出 ${tokensPerReply} 个 token。`)
  };
})();

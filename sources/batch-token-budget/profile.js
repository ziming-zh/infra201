/* Replay story.js's fixed arrivals, step costs and latency targets. As in lab.js,
   decode gets first claim on each batch and the last prefill chunk emits token 1. */
const PROFILE = (() => {
  const requests = [
    {id:L("A","A"), color:"blue", arrival:0, prompt:2},
    {id:L("B","B"), color:"orange", arrival:4, prompt:6}
  ];
  const outputs = 3, budgets = [4,7], overhead = 2, perToken = 1;
  const firstLimit = 12, meanLimit = 6, cost = n => overhead + n * perToken;
  const ms = n => L(`${n} ms`, `${n} ms`);
  const labels = {
    large:budgets.map(n => L(`${n} slots`, `${n} 个位置`)),
    join:[L("B waits","B 等待"), L("B joins A","B 加入 A")]
  };

  function replay(budget, join) {
    const seq = requests.map(r => ({...r, left:r.prompt, times:[]}));
    const steps = [];
    let end = 0;
    while (seq.some(r => r.times.length < outputs)) {
      const t0 = end, work = [];
      let free = budget;
      for (const decode of [true,false]) {
        for (const [i,r] of seq.entries()) {
          if (!free || r.arrival > t0 || r.times.length === outputs || decode !== (r.left === 0)) continue;
          if (!join && i && seq[0].times.length < outputs) continue;
          const n = decode ? 1 : Math.min(r.left,free);
          free -= n;
          if (!decode) r.left -= n;
          work.push({i,n,decode,left:r.left});
        }
      }
      const used = budget - free;
      end += cost(used);
      for (const w of work) {
        if (!w.left) seq[w.i].times.push(end);
        w.out = seq[w.i].times.length;
      }
      steps.push({t0,t1:end,used,work});
    }
    for (const r of seq) {
      r.ttft = r.times[0] - r.arrival;
      r.gaps = r.times.slice(1).map((t,i) => t - r.times[i]);
      r.mean = (r.times[outputs-1] - r.times[0]) / r.gaps.length;
      r.pass = r.ttft <= firstLimit && r.mean <= meanLimit;
    }
    const pass = seq.filter(r => r.pass).length;
    const rate = n => Math.round(n * 1000 / end);
    return {budget,join,steps,seq,end,pass,good:rate(pass),raw:rate(seq.length),
      tokens:rate(seq.length * outputs)};
  }

  function lanes(run) {
    const rows = run.seq.map(r => ({label:r.id, boxes:[]}));
    for (const {t0,t1,used,work} of run.steps) {
      // Follow the serialized passes to the final output, through B once it joins.
      for (const {i,n,decode,left,out} of work) {
        const r = run.seq[i], boxes = rows[i].boxes;
        if (!boxes.length && t0 > r.arrival) boxes.push({
          t0:r.arrival,t1:t0,color:"idle",name:L("B queued","B 排队"),
          why:L(`B arrives at ${r.arrival} ms but waits ${t0-r.arrival} ms for A to finish. That wait counts toward B’s first token.`,
            `B 在 ${r.arrival} ms 到达，还得等 ${t0-r.arrival} ms，A 才生成完。这段排队时间也算进 B 的首 token 延迟。`)
        });
        const done = r.prompt-left;
        const name = decode ? L(`${r.id} decode #${out}`, `${r.id} decode #${out}`)
          : L(`${r.id} prefill ${done-n+1}–${done}`, `${r.id} prefill ${done-n+1}–${done}`);
        const detail = decode
          ? L(`${r.id} gets token ${out} at ${t1} ms, ${t1-t0} ms after its previous token.`,
              `${r.id} 在 ${t1} ms 拿到第 ${out} 个 token，距上一个 ${t1-t0} ms。`)
          : left ? L(`${r.id} processes ${n} prompt tokens but still needs ${left} more before it can reply.`,
              `${r.id} 这一轮处理了 ${n} 个 prompt token，还剩 ${left} 个，暂时没有输出。`)
          : L(`${r.id} finishes prefill and emits its first token at ${t1} ms. Its first wait is ${t1} − ${r.arrival} = ${r.ttft} ms.`,
              `${r.id} 在 ${t1} ms 跑完 prefill，输出首个 token。首 token 延迟为 ${t1} − ${r.arrival} = ${r.ttft} ms。`);
        const extra = !i && decode ? (used-n)*perToken : 0;
        boxes.push({t0,t1,name,color:r.color,critical:i === work[work.length-1].i,
          highlight:extra ? [t1-extra,t1] : null,
          why:detail + L(` The batch takes ${overhead} + ${used} × ${perToken} = ${t1-t0} ms.`,
            `整个 batch 用时 ${overhead} + ${used} × ${perToken} = ${t1-t0} ms。`) +
            (extra ? L(` Sharing with B adds ${extra} ms to A’s gap.`, `和 B 同批让 A 多等了 ${extra} ms。`) : "")});
      }
    }
    return rows;
  }

  const runs = budgets.flatMap(b => [false,true].map(join => replay(b,join)));
  const tick = cost(requests[0].prompt);
  const span = Math.ceil(Math.max(...runs.map(r => r.end))/tick)*tick;
  function model(p, compare) {
    const active = +p[compare], traces = [false,true].map((value,i) => {
      const state = {...p,[compare]:value};
      const run = runs.find(r => r.join === state.join && r.budget === budgets[+state.large]);
      return {...run, label:labels[compare][i], rows:lanes(run)};
    });
    const [a,b] = traces, focus = traces[active], other = traces[1-active];
    const stops = [0,...focus.steps.map(s => s.t1),...other.steps.filter(s => s.t1 > focus.end).map(s => s.t1)];
    let guide, result;
    if (compare === "join") {
      guide = L("When B joins A, both requests share the cost of starting a forward pass.",
        "B 加入 A 的 batch 后，同一轮只付一次前向计算的固定开销。");
      result = L(`Letting B join cuts the run from ${a.steps.length} steps to ${b.steps.length}, saving ${a.end-b.end} ms and bringing B’s first wait down from ${a.seq[1].ttft} to ${b.seq[1].ttft} ms.`,
        `让 B 加入后，总轮数从 ${a.steps.length} 轮降到 ${b.steps.length} 轮，省下 ${a.end-b.end} ms，B 的首 token 延迟也从 ${a.seq[1].ttft} ms 降到 ${b.seq[1].ttft} ms。`);
    } else if (p.join) {
      guide = L("Fitting B’s whole prompt into one step gets B an earlier answer, but A waits for that whole step.",
        "B 的 prompt 一轮就能跑完，首个 token 来得更早，可 A 也得等这一整轮。");
      result = L(`With ${b.budget} slots the run ends ${a.end-b.end} ms sooner, but A’s average gap rises from ${a.seq[0].mean} to ${b.seq[0].mean} ms, so goodput falls from about ${a.good} to ${b.good} requests/s.`,
        `预算调到 ${b.budget} 后，整批提前 ${a.end-b.end} ms 跑完，可 A 的平均间隔从 ${a.seq[0].mean} ms 升到 ${b.seq[0].mean} ms，每秒达标的请求从约 ${a.good} 条降到 ${b.good} 条。`);
    } else {
      guide = L("A runs alone, so a higher budget can only shorten B’s prefill after A finishes.",
        "A 独占 batch，调大预算只能缩短 A 结束后 B 的 prefill 时间。");
      result = L(`B’s first wait drops from ${a.seq[1].ttft} to ${b.seq[1].ttft} ms, so even with ${b.budget} slots it still misses the ${firstLimit} ms target.`,
        `B 的首 token 延迟从 ${a.seq[1].ttft} ms 降到 ${b.seq[1].ttft} ms，即使用上 ${b.budget} 个位置，还是超过了 ${firstLimit} ms 的目标。`);
    }
    return {traces,active,stops,guide,result};
  }

  // The kit's stacked bands measure bytes. This strip uses equal-height token
  // slots instead, sharing the lane plot's time scale and responsive margins.
  let rendered, narrow;
  function extra(el,{m}) {
    const small = el.getBoundingClientRect().width < 520;
    if (rendered === m && narrow === small) return;
    rendered = m;
    narrow = small;
    const note = L("Column height shows the token budget. Grey is unused. Each step ends at the time below it (ms).",
      "列高代表每轮的 token 预算，灰色是空位。列下方标出这一轮的结束时刻（ms）。");
    const slot = 15;
    el.innerHTML = `<div class="note">${note}</div>` + m.traces.map((a,i) => {
      const columns = a.steps.map(s => {
        const cells = s.work.map(w => {
          const {id,color} = a.seq[w.i], h = w.n*slot;
          const name = w.n === 1 ? id : L(`${id}×${w.n}`, `${id}×${w.n}`);
          return `<div style="height:${h}px;line-height:${h}px;background:var(--${color}-soft);color:var(--${color}-ink);box-shadow:inset 0 1px var(--${color})">${name}</div>`;
        });
        return `<div style="width:${(s.t1-s.t0)*100/span}%;padding-right:2px">
          <div style="height:${a.budget*slot}px;background:var(--fill);display:flex;flex-direction:column-reverse">${cells.join("")}</div>
          <div style="line-height:18px">${s.t1}</div></div>`;
      }).join("");
      const [A,B] = a.seq;
      const stats = L(`A’s mean gap ${A.mean} ms · B’s first wait ${B.ttft} ms · ${a.pass}/${a.seq.length} pass`,
        `A 平均间隔 ${A.mean} ms · B 首 token 延迟 ${B.ttft} ms · ${a.pass}/${a.seq.length} 条达标`);
      return `<div class="note" style="margin:10px 0 5px"><b>${i === m.active ? "●" : "○"} ${a.label}</b> · ${stats}</div>
        <div style="display:flex;margin:0 19px 0 ${small ? 62 : 100}px;text-align:center;font:600 11px ui-monospace,Menlo,monospace">${columns}</div>`;
    }).join("");
  }

  const [wait,small,,large] = runs;
  const [A,B] = requests, [slowA,fastB] = large.seq;
  const stamp = times => times.join(" → ");
  const rate = n => L(`${n} req/s`, `${n} 条/秒`);
  return {
    view:"lanes", total:L("Both done","两条都完成"), model, extra, unit:L("ms","ms"), span, ticks:span / tick,
    lede:L(`A is streaming a reply when B arrives. Should you let B into the batch right away? Choose when B joins and how many tokens fit in a step. A reply passes if its first token takes at most ${firstLimit} ms and later gaps average at most ${meanLimit} ms.`,
      `A 正在逐个输出 token，B 来了。要让 B 马上加入 batch 吗？选好 B 加入的时机和每轮的 token 预算，看看哪些请求能达标。首 token 延迟要在 ${firstLimit} ms 以内，后续平均间隔不能超过 ${meanLimit} ms。`),
    head:L("How long does each reply wait for its next token?","两条回答各要等多久才能拿到下一个 token？"),
    read:L("The two runs differ only in the last setting you changed. Step follows ●, then finishes the other run. The underline leads to the last output. Solid blue shows A’s extra wait for B. Pick a block for the timing.",
      "上下两组只差你刚改的那一项。点单步先沿 ● 逐轮走，再走完另一组。下划线标出通往最后一个输出的关键路径，蓝色实心段是 A 因为和 B 同批而多等的时间。点方块看计时。"),
    controls:[
      {id:"large",label:L("Token budget per step","每轮 token 预算"),value:false,options:labels.large},
      {id:"join",label:L("When can B join?","B 什么时候加入？"),value:true,
        options:[L("After A finishes","等 A 完成"),L("At the next step","下一轮就加入")]}
    ],
    questions:[
      {k:L("01 / BATCHING","01 / 组批"),
        q:L("How much time does sharing a batch save?","让 B 和 A 同批跑，能省多久？"),
        set:{large:false,join:true},compare:"join",
        predict:{ask:L(`With ${small.budget} slots, A can share its last ${outputs-1} steps with B’s prefill. Each step costs ${overhead} ms plus ${perToken} ms per token. How much sooner does the run end if B joins A?`,
          `每轮有 ${small.budget} 个位置，A 的最后 ${outputs-1} 轮可以同时跑 B 的 prefill。每轮固定花 ${overhead} ms，每个 token 再花 ${perToken} ms。比起让 B 排队，两条请求全部完成能提前多久？`),
          options:[overhead,wait.end-small.end,small.seq[0].mean].map(ms),answer:1},
        says:L(`A takes one slot in each shared step, leaving ${small.budget-1} for B. That cuts ${wait.steps.length} steps to ${small.steps.length}. At ${overhead} ms of overhead per step, the run drops from ${wait.end} to ${small.end} ms, saving ${wait.end-small.end} ms.`,
          `每轮 A 占一个位置，给 B 留下 ${small.budget-1} 个。合批后从 ${wait.steps.length} 轮减到 ${small.steps.length} 轮，每少跑一轮就省 ${overhead} ms，总用时从 ${wait.end} ms 降到 ${small.end} ms，省了 ${wait.end-small.end} ms。`),
        check:({traces:[a,b],stops}) => overhead === 2 && perToken === 1 && a.steps.length === 7 && b.steps.length === 5 &&
          a.end === 26 && b.end === 22 && a.end-b.end === 4 && a.seq[1].ttft === 16 &&
          b.seq[1].ttft === 12 && a.rows[1].boxes[0].color === "idle" &&
          b.steps.slice(1,3).every(s => s.used === 4 && s.work[0].decode && s.work[0].n === 1 &&
            !s.work[1].decode && s.work[1].n === 3) &&
          [a,b].every(r => r.steps.reduce((sum,s) => sum+s.used,0) === 12) &&
          stops.join() === "0,4,10,16,19,22,23,26"},
      {k:L("02 / TOKEN GAPS","02 / 输出间隔"),
        q:L("What happens to A when B’s whole prompt fits?","B 的 prompt 一轮跑完，A 会怎样？"),
        set:{large:true,join:true},compare:"large",
        predict:{ask:L(`With ${large.budget} slots, A shares a step with ${B.prompt} prompt tokens, then a step with B’s next decode. At ${overhead} ms per step plus ${perToken} ms per token, what’s A’s average gap?`,
          `预算为 ${large.budget} 时，A 先和 B 的 ${B.prompt} 个 prompt token 同批跑，下一轮两条请求一起 decode。每轮固定花 ${overhead} ms，每个 token 再花 ${perToken} ms。A 的平均输出间隔是多少？`),
          options:[small.seq[0].mean,slowA.gaps[0],slowA.mean].map(ms),answer:2},
        says:L(`B’s first wait drops from ${small.seq[1].ttft} to ${fastB.ttft} ms. A emits at ${stamp(slowA.times)} ms, so its gaps average (${slowA.gaps.join(" + ")}) ÷ ${slowA.gaps.length} = ${slowA.mean} ms.`,
          `B 的首 token 延迟从 ${small.seq[1].ttft} ms 降到 ${fastB.ttft} ms。A 的输出时刻是 ${stamp(slowA.times)} ms，平均间隔为 (${slowA.gaps.join(" + ")}) ÷ ${slowA.gaps.length} = ${slowA.mean} ms。`),
        check:({traces:[a,b],stops}) => a.seq[0].times.join() === "4,10,16" && a.seq[0].mean === 6 &&
          a.seq[1].times.join() === "16,19,22" && a.seq[1].ttft === 12 &&
          b.seq[0].times.join() === "4,13,17" && b.seq[0].gaps.join() === "9,4" && b.seq[0].mean === 6.5 &&
          b.seq[1].times.join() === "13,17,20" && b.seq[1].ttft === 9 &&
          b.steps[1].work[1].n === 6 && b.rows[0].boxes[1].highlight.join() === "7,13" &&
          stops.join() === "0,4,13,17,20,22"},
      {k:L("03 / GOODPUT","03 / 达标请求数"),
        q:L("How many requests per second meet both targets?","每秒有多少条请求两项都达标？"),
        set:{large:true,join:true},compare:"large",
        predict:{ask:L(`With ${large.budget} slots, ${requests.length} requests finish in ${large.end} ms. Both first tokens arrive within ${firstLimit} ms. A’s gaps average ${slowA.mean} ms and B’s average ${fastB.mean} ms. What’s goodput if the mean must be at most ${meanLimit} ms?`,
          `预算为 ${large.budget} 时，${requests.length} 条请求共用 ${large.end} ms，都在 ${firstLimit} ms 内拿到首个 token。A 的平均间隔是 ${slowA.mean} ms，B 是 ${fastB.mean} ms。如果要求平均间隔不超过 ${meanLimit} ms，每秒有多少条达标？`),
          options:[large.good,small.good,large.raw].map(rate),answer:0},
        says:L(`With ${large.budget} slots you get ${large.tokens} output tokens/s and ${large.raw} requests/s, but only B passes, giving ${large.good} good requests/s. With ${small.budget} slots both pass in ${small.end} ms, or about ${small.good} good requests/s.`,
          `预算为 ${large.budget} 时，每秒输出 ${large.tokens} 个 token，完成 ${large.raw} 条请求。只有 B 达标，折合每秒 ${large.good} 条。预算为 ${small.budget} 时，两条都达标，共用 ${small.end} ms，折合每秒约 ${small.good} 条。`),
        check:({traces:[a,b],stops}) => firstLimit === 12 && meanLimit === 6 &&
          a.end === 22 && a.pass === 2 && a.good === 91 && b.end === 20 && b.raw === 100 &&
          b.tokens === 300 && b.pass === 1 && b.good === 50 &&
          b.seq.every(r => r.ttft <= firstLimit) && !b.seq[0].pass && b.seq[0].mean === 6.5 &&
          b.seq[1].pass && b.seq[1].mean === 3.5 && stops.join() === "0,4,13,17,20,22"}
    ],
    how:[
      [L("Who gets a slot?","位置怎么分？"),
        L(`A arrives at ${A.arrival} ms with ${A.prompt} prompt tokens and B at ${B.arrival} ms with ${B.prompt}. Each wants ${outputs} output tokens. The scheduler gives each running decode one slot, then fills the rest with as much prefill as fits.`,
          `A 在 ${A.arrival} ms 到达，带着 ${A.prompt} 个 prompt token。B 在 ${B.arrival} ms 到达，带着 ${B.prompt} 个。两条请求各要输出 ${outputs} 个 token。调度器先给每条正在 decode 的请求留一个位置，剩下的分给 prefill。`)],
      [L("When does a token appear?","什么时候出 token？"),
        L(`Each batch shares a forward pass that takes ${overhead} ms plus ${perToken} ms per occupied slot. The last prefill chunk produces the first output. Each decode produces another at the end of the step.`,
          `同一批请求共用一次前向计算，固定花 ${overhead} ms，每用一个位置再花 ${perToken} ms。最后一块 prefill 跑完才出首个 token，之后每轮 decode 结束时再出一个。`)],
      [L("Which replies count?","哪些请求算达标？"),
        L(`The first wait (TTFT) starts at arrival and must stay within ${firstLimit} ms. Later gaps must average at most ${meanLimit} ms per reply (TPOT). Goodput divides the number passing both tests by the full replay time in seconds.`,
          `从到达到首个 token 的时间（TTFT）不能超过 ${firstLimit} ms。每条回答后续 token 的平均间隔（TPOT）不能超过 ${meanLimit} ms。两项都达标的请求数除以整段回放的秒数，就是 goodput。`)]
    ],
    fine:L("The arrivals, costs and targets come from the episode’s simulated example. The scheduler follows the earlier lab’s model of vLLM’s decode-first chunked prefill. Making B wait for A gives a baseline with the same work. Rates are rounded over this short replay. GPU timings also depend on context length and memory traffic.",
      "到达时刻、用时和目标取自本集的模拟示例。调度沿用原实验对 vLLM 分块 prefill 的简化，优先安排 decode。让 B 等 A 完成再跑，作为工作量相同的对照。速率按整段回放折算并取整。实际 GPU 用时还受上下文长度和访存量影响。")
  };
})();

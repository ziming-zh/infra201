/* The talk's independent branches and its one extra dependency. Times in ms.
   As in lab.js a transfer starts only after its gradients are ready. */
const PROFILE = (() => {
  const kernel = 12, quick = kernel / 2, transfer = 18, short = 4;
  // The old lab's idealized ring, as a scale reference independent of the story's timings.
  const ranks = 8, bucketMB = 25, linkGbps = 200, efficiency = .8;
  const payloadMB = 2 * (ranks-1) / ranks * bucketMB;
  const wireMs = (payloadMB * 8 / (linkGbps * efficiency)).toFixed(2);
  const names = {
    fast: [L("Original kernel", "原 kernel"), L("2× kernel", "两倍速 kernel")],
    overlap: [L("Serial", "串行"), L("Overlap", "重叠")],
    short: [L("Long transfer", "长传输"), L("Short transfer", "短传输")]
  };
  function trace(p, compare) {
    const k = p.fast ? quick : kernel, t = p.short ? short : transfer;
    const start = p.overlap ? 0 : k, finish = start + t, end = Math.max(k, finish);
    const exposed = Math.max(0, finish - k), slack = p.overlap ? end - k : 0;
    const compute = [{
      t0: 0, t1: k, color: "blue", critical: !slack,
      name: L("Backward kernel", "反向 kernel"),
      why: p.fast ? L(`The same backward pass runs at twice the rate, so it takes ${kernel} ÷ 2 = ${k} ms.`,
        `计算量没变，吞吐翻倍，反向用时就从 ${kernel} ms 降到 ${k} ms。`)
        : L(`The original kernel takes ${k} ms to compute this batch of gradients.`, `原 kernel 算这批梯度要 ${k} ms。`)
    }];
    if (exposed) compute.push({
      t0: k, t1: end, color: "idle", name: p.overlap ? L("Slack", "余量") : L("Wait", "等待"),
      why: p.overlap ? L(`Compute could finish ${slack} ms later without delaying the step, because the all-reduce runs until ${end} ms.`,
        `all-reduce 到 ${end} ms 才结束，所以计算再晚 ${slack} ms 完成也不耽误整步。`)
        : L("The stream is idle, but the kernel has no slack. If it finishes later, the all-reduce starts later too.",
          "计算 stream 虽然空着，kernel 却没有余量。它晚结束多久，all-reduce 就晚开始多久。")
    });
    const comm = [{
      t0: start, t1: finish, color: "orange", dashed: true, critical: exposed > 0,
      highlight: exposed ? [k, finish] : null, name: L("All-reduce", "all-reduce"),
      why: (p.overlap ? L("These gradients are ready at the start. ", "这批梯度一开始就已算好。")
        : L(`This transfer needs the kernel’s output at ${k} ms. `, `要等 kernel 在 ${k} ms 算出梯度才能开始传。`)) +
        L(`At the assumed link rate this bucket takes ${t} ms to send. Compute hides ${t-exposed} ms of that time.`,
          `按假设的链路速率，这个桶要传 ${t} ms，其中 ${t-exposed} ms 和计算重叠。`)
    }];
    return {label: names[compare][+p[compare]], end, k, t, start, slack, exposed,
      rows: [{label: L("Compute", "计算"), boxes: compute}, {label: L("Comm", "通信"), boxes: comm}]};
  }
  function model(p, compare) {
    const traces = [false, true].map(v => trace({...p, [compare]: v}, compare));
    const [a,b] = traces, saved = a.end - b.end;
    const times = L(`The step goes from ${a.end} to ${b.end} ms, saving ${saved} ms.`, `整步从 ${a.end} ms 变成 ${b.end} ms，省下 ${saved} ms。`);
    let result;
    if (compare === "fast" && b.slack) {
      result = L(`The kernel drops from ${a.k} to ${b.k} ms, but the all-reduce still ends at ${b.end} ms, so slack grows from ${a.slack} to ${b.slack} ms and the step saves ${saved} ms.`,
        `kernel 从 ${a.k} ms 缩短到 ${b.k} ms，all-reduce 仍在 ${b.end} ms 结束。余量从 ${a.slack} ms 增到 ${b.slack} ms，整步省了 ${saved} ms。`);
    } else if (compare === "overlap") {
      result = L(`Starting the all-reduce at 0 instead of ${a.start} ms hides ${saved} ms of communication. `,
        `all-reduce 从第 ${a.start} ms 提前到起点就开始传，和计算重叠了 ${saved} ms。`) + times;
    } else if (compare === "short") {
      result = L(`The transfer shrinks by ${a.t - b.t} ms, `, `传输缩短了 ${a.t - b.t} ms，`) +
        (p.overlap ? L(`but the step still needs ${b.k} ms of compute. `, `但计算仍要 ${b.k} ms。`)
          : L("and all of it comes after compute. ", "这段时间全在计算之后。")) + times;
    } else {
      result = (p.overlap ? L(`The ${b.t} ms transfer finishes first, so the kernel sets the finish. `, `传输只要 ${b.t} ms，先传完了，整步得等 kernel。`)
        : L(`The faster kernel lets the all-reduce start ${a.k - b.k} ms earlier. `, `kernel 加速后，all-reduce 也能提前 ${a.k - b.k} ms 开始。`)) + times;
    }
    return {traces, active: +p[compare], saved, result,
      guide: p.overlap && compare !== "overlap" ? L("Both streams start together, so whichever finishes last sets the step time.", "两条 stream 同时开始，谁最后结束，整步就得等谁。")
        : L("When the all-reduce needs this kernel’s output, both lie on the critical path.", "如果 all-reduce 要用这个 kernel 的输出，两者就在同一条关键路径上。")};
  }
  return {
    view: "lanes", model, unit: L("ms", "ms"), span: kernel + transfer, ticks: 5,
    lede: L("Your backward kernel got faster. Did training speed up? Change the kernel speed, when the all-reduce can start, or how long it takes. The two traces isolate the last choice you changed.",
      "反向 kernel 快了，训练也跟着快了吗？可以改 kernel 的速度、all-reduce 的启动时机和传输用时。上下两张时间线只差你刚改的那一项。"),
    head: L("What holds up the end of the step?", "这一步最后在等谁？"),
    read: L("The underline follows the critical path. The solid orange part runs after compute ends. Pick a box to see why.",
      "下划线标出关键路径，橙色实心段是计算结束后还在传的部分。点方块看原因。"),
    controls: [
      {id: "fast", label: L("Double the kernel speed?", "kernel 加速一倍？"), value: true, options: [L("No", "否"), L("Yes", "是")]},
      {id: "overlap", label: L("Overlap the all-reduce?", "让 all-reduce 和计算重叠？"), value: true, options: [L("Wait for output", "等输出"), L("Start together", "同时开始")]},
      {id: "short", label: L("All-reduce time", "all-reduce 用时"), value: false, options: [L(`${transfer} ms`, `${transfer} ms`), L(`${short} ms`, `${short} ms`)]}
    ],
    questions: [
      {k: L("01 / OVERLAP", "01 / 重叠"), q: L("How much does the faster kernel save?", "kernel 快一倍，整步省多久？"),
       set: {fast:true, overlap:true, short:false}, compare:"fast",
       predict: {ask:L("Both start together. The kernel drops from 12 to 6 ms while the transfer takes 18 ms.", "两边同时开始，kernel 从 12 ms 降到 6 ms，传输仍要 18 ms。"),
         options:[L("0 ms","0 ms"), L("6 ms","6 ms"), L("12 ms","12 ms")], answer:0},
       says:L("Both steps take 18 ms and slack doubles from 6 to 12 ms.", "两步都用 18 ms，余量从 6 ms 翻倍到 12 ms。"),
       check: m => m.saved === 0 && m.traces[0].slack === 6 && m.traces[1].slack === 12 && m.traces[1].end === 18},
      {k:L("02 / DEPENDENCY","02 / 依赖"), q:L("What if the transfer needs the kernel’s output?", "如果要等 kernel 出结果才能传呢？"),
       set:{fast:true, overlap:false, short:false}, compare:"fast",
       predict:{ask:L("The faster kernel takes 6 ms and the transfer takes 18 ms. When does the step end?", "加速后 kernel 用 6 ms，传输用 18 ms。整步要多久？"),
         options:[L("18 ms","18 ms"), L("24 ms","24 ms"), L("30 ms","30 ms")], answer:1},
       says:L("Starting the transfer 6 ms earlier cuts the step from 30 to 24 ms.", "提前 6 ms 开始传，整步从 30 ms 降到 24 ms。"),
       check:m => m.traces[0].end === 30 && m.traces[1].end === 24 && m.traces[0].start - m.traces[1].start === 6},
      {k:L("03 / SHORTER TRANSFER","03 / 缩短传输"), q:L("How much of a shorter transfer reaches the finish?", "传输少花的时间，整步能省下多少？"),
       set:{fast:true, overlap:true, short:true}, compare:"short",
       predict:{ask:L("The 6 ms kernel overlaps a transfer that drops from 18 to 4 ms. How much time do you save?", "6 ms 的 kernel 和传输同时开始，传输从 18 ms 降到 4 ms。整步省多久？"),
         options:[L("4 ms","4 ms"), L("14 ms","14 ms"), L("12 ms","12 ms")], answer:2},
       says:L("The kernel now finishes last at 6 ms, so the step saves 12 of the 14 ms.", "kernel 最后结束，整步要 6 ms，传输省下的 14 ms 里有 12 ms 真正省了下来。"),
       check:m => m.saved === 12 && m.traces[1].end === 6 && m.traces[1].t === 4 && !m.traces[1].exposed}
    ],
    how:[
      [L("When are the gradients ready?", "梯度什么时候算好？"), L("A gradient bucket from an earlier layer can travel while the GPU computes the next one. If the bucket needs this kernel’s output, the two times add up.", "前一层的梯度凑成一桶就能发，GPU 同时可以算下一层。如果这一桶要等当前 kernel 的输出，两段时间就要相加。")],
      [L("Which stream finishes last?", "哪条 stream 最后结束？"), L("The vertical mark at the end of each trace is the join. Follow it back along the longest chain to find the critical path.", "每组时间线末尾的竖线是汇合点。从这里沿依赖往回找，最长的那条链就是关键路径。")],
      [L("Could the kernel finish later?", "kernel 能晚点结束吗？"), L("Slack is how far the kernel can slip without delaying the join. A grey wait after a kernel only counts as slack if the transfer can start independently.", "不推迟汇合点的前提下，kernel 可以晚结束的时间叫余量。只有传输不依赖这个 kernel，灰色等待段才算它的余量。")]
    ],
    fine:L(`These are the talk’s illustrative timings. The join costs nothing and the streams don’t slow each other down. For scale, the earlier lab models a ${bucketMB} MB gradient bucket on ${ranks} GPUs. The NCCL ring formula gives ${payloadMB} MB per GPU, about ${wireMs} ms on a ${linkGbps} Gb/s HDR link at an assumed ${efficiency*100}% of line rate before launch and synchronization. On your machine, time both streams during overlap.`,
      `图中用时来自讲解里的示例，假设汇合不耗时，两条 stream 互不拖慢。作为参照，原实验里 ${ranks} 张卡对一个 ${bucketMB} MB 的梯度桶做 all-reduce。按 NCCL 的环形通信公式，每张卡传 ${payloadMB} MB。假设 ${linkGbps} Gb/s 的 HDR 链路跑到线速的 ${efficiency*100}%，光传输就要约 ${wireMs} ms，另有启动和同步开销。换到自己的机器上，要在 overlap 时给两边计时。`)
  };
})();

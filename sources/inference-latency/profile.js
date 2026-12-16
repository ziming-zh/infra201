/* Simulated client replay from story.js. Use the talk's accounting clock:
   all serial costs precede the fork, including the lab's delivery allowance.
   Times in ms, decimal GB and TB/s. The workload is fixed, with no RNG. */
const PROFILE = (() => {
  const count = 100, percentile = 95, rank = Math.ceil(count * percentile / 100);
  const input = 10, prefill = 35, delivery = 5, io = input + delivery, serial = io + prefill;
  const host = 12, longer = 20, gap = 12, shifts = [-1, 0, 1];
  const work = 360, traffic = 36, peak = 100, bandwidth = 2, rate = 1.8;
  const ridge = peak / bandwidth, utilization = Math.round(100 * rate / bandwidth);
  const queues = Array.from({length: count}, (_, i) => i < rank - 1 ? 10 : i === count - 1 ? 70 : 30);
  const ms = n => L(`${n} ms`, `${n} ms`);
  const names = {
    reuse: [L("Original", "原 kernel"), L("Tile reuse", "片上复用")],
    long: [host, longer].map(n => L(`CPU · ${ms(n)}`, `CPU · ${ms(n)}`))
  };

  // Rank whole requests independently for each run, breaking ties by request ID.
  function replay(shift, gpu, cpu) {
    const requests = queues.map((q,i) => {
      const queue = q + shift, fork = queue + serial;
      return {id:i+1, queue, fork, end:fork + Math.max(gpu,cpu)};
    });
    return requests.sort((a,b) => a.end - b.end || a.id - b.id)[rank-1];
  }

  function trace(p, compare) {
    const gb = p.reuse ? traffic / 2 : traffic, gpu = gb / rate, cpu = p.long ? longer : host;
    const runs = shifts.map(shift => replay(shift,gpu,cpu));
    const {id,queue,fork,end} = runs[shifts.indexOf(0)];
    const gpuEnd = fork + gpu, cpuEnd = fork + cpu, overlap = Math.min(gpu,cpu);
    const intensity = work / gb, throughput = work / gpu;
    const label = names[compare][+p[compare]], color = p.reuse ? "orange" : "blue";
    const client = {
      t0:0, t1:end, color, name:L("Time to first token", "首 token 延迟"),
      why:L(`Request #${id} takes ${queue} + ${serial} + max(${gpu}, ${cpu}) = ${end} ms from send to first token. The kernel occupies ${Math.round(100*gpu/end)}% of that span.`,
        `请求 #${id} 从发出到收到首 token 共用 ${queue} + ${serial} + max(${gpu}, ${cpu}) = ${end} ms。这个 kernel 占全程的 ${Math.round(100*gpu/end)}%。`)
    };
    const service = [
      {t0:0, t1:queue, color:"idle", critical:true, name:L("Queue", "排队"),
       why:L(`This request waits ${queue} ms for a slot. Both versions replay the same queue times to isolate the change in processing time.`,
         `这条请求等了 ${queue} ms 才轮到。为了单看处理时间的变化，两版重放时每条请求的排队时间都保持一致。`)},
      {t0:queue, t1:queue+io, color:"orange", dashed:true, critical:true, name:L("I/O + tokens", "收发和分词"),
       why:L(`Receiving and tokenizing the prompt takes ${input} ms. Delivery takes ${delivery} ms after the reply is ready. The talk counts both costs up front, so they share this ${io} ms block.`,
         `接收输入并切成 token 用 ${input} ms，响应就绪后传回首 token 还要 ${delivery} ms。图中沿用讲解的记法，把两笔时间合成 ${io} ms，统一算在前面。`)}
    ];
    const earlier = {
      t0:queue+io, t1:fork, color:"green", critical:true, name:L("Earlier prefill", "前段 prefill"),
      why:L(`The GPU spends ${prefill} ms processing the prompt before the kernel we're tuning. Together with I/O and tokenization, that accounts for ${serial} ms after queueing. The kernel and CPU work start together at ${fork} ms.`,
        `在要优化的 kernel 之前，GPU 已经花了 ${prefill} ms 处理 prompt。加上收发和分词，排完队后共用 ${serial} ms。到第 ${fork} ms，kernel 和 CPU 分支同时开始。`)
    };
    // Both branches are critical in a tie. A grey gap belongs to this request
    // alone. The device may already be working on another one.
    function branch(finish, ink, name, why) {
      const exposed = finish - (fork + overlap);
      const boxes = [{t0:fork, t1:finish, color:ink, name, why, critical:finish === end,
        highlight:exposed ? [fork + overlap, finish] : null}];
      if (finish < end) boxes.push({
        t0:finish, t1:end, color:"idle", name:L("Slack", "余量"),
        why:L(`This branch finishes at ${finish} ms. It could finish ${end-finish} ms later without moving the first token. The worker can take other work in that gap.`,
          `这条分支在第 ${finish} ms 结束，再晚 ${end-finish} ms 也不影响首 token 到达。空出的时间可以用来处理别的请求。`)
      });
      return boxes;
    }
    const kernel = branch(gpuEnd,color,L("Kernel","kernel"),
      L(`The prefill kernel moves ${gb} GB at ${rate} TB/s, so it runs for ${gpu} ms and ends at ${gpuEnd} ms. Nsight Compute would show ${work} GFLOP ÷ ${gb} GB = ${intensity} FLOP/B and ${throughput} TFLOP/s.`,
        `这个 prefill kernel 按 ${rate} TB/s 读写 ${gb} GB 显存，用时 ${gpu} ms，在第 ${gpuEnd} ms 结束。按 Nsight Compute 的计数，算术强度为 ${work} GFLOP ÷ ${gb} GB = ${intensity} FLOP/B，吞吐量为 ${throughput} TFLOP/s。`));
    const prep = branch(cpuEnd,"green",L("Prep","准备响应"),
      L(`The CPU prepares the response from ${fork} to ${cpuEnd} ms. It overlaps ${overlap} ms of GPU work, so it adds ${cpu-overlap} ms beyond the kernel.`,
        `CPU 从第 ${fork} ms 到第 ${cpuEnd} ms 准备响应。其中 ${overlap} ms 和 GPU 重叠，kernel 结束后还要等 ${cpu-overlap} ms。`));
    return {label, end, id, queue, fork, gpu, cpu, gb, gpuEnd, cpuEnd, overlap, runs,
      rows:[
        {label:L("Client","客户端"), boxes:[client]},
        {label:L("Service","服务端"), boxes:service},
        {label:L("GPU","GPU"), boxes:[earlier,...kernel]},
        {label:L("CPU","CPU"), boxes:prep}
      ]};
  }

  function model(p, compare) {
    const traces = [false,true].map(v => trace({...p,[compare]:v},compare));
    const [a,b] = traces, saved = a.end - b.end, cut = a.gpu - b.gpu;
    let guide, result;
    if (compare === "reuse") {
      guide = saved
        ? L("The original kernel finishes last. With tile reuse, the CPU is still preparing the reply when the kernel ends.",
            "原来是 GPU 最后结束。片上复用后，kernel 跑完时 CPU 还在准备响应。")
        : L("The two branches originally finish together. With tile reuse, the reply still has to wait for the CPU.",
            "原来两条分支同时结束。片上复用后，回复仍要等 CPU 准备好。");
      result = saved
        ? L(`The kernel saves ${cut} ms, but the CPU needs another ${b.cpuEnd-b.gpuEnd} ms after it finishes, so the client saves ${saved} ms and P${percentile} falls from ${a.end} to ${b.end} ms.`,
            `kernel 省了 ${cut} ms，跑完后还得等 CPU ${b.cpuEnd-b.gpuEnd} ms，所以客户端少等 ${saved} ms，首 token 延迟的 P${percentile} 从 ${a.end} ms 降到 ${b.end} ms。`)
        : L(`The kernel saves ${cut} ms, but the CPU works until ${b.cpuEnd} ms in both runs, so P${percentile} stays at ${b.end} ms.`,
            `kernel 省了 ${cut} ms，但两版的 CPU 都要忙到第 ${b.cpuEnd} ms，所以首 token 延迟的 P${percentile} 仍是 ${b.end} ms。`);
    } else {
      guide = p.reuse
        ? L("With tile reuse the CPU finishes last in both traces, so every extra millisecond of preparation delays the reply.",
            "片上复用后，两张图里都是 CPU 最后结束。准备响应多花多久，首 token 就晚到多久。")
        : L("The CPU uses up its slack in the lower trace and finishes alongside the original kernel.",
            "下图里 CPU 刚好用完了余量，和原 kernel 同时结束。");
      result = p.reuse
        ? L(`As CPU work grows from ${a.cpu} to ${b.cpu} ms, P${percentile} rises from ${a.end} to ${b.end} ms because the kernel already finishes at ${a.gpuEnd} ms.`,
            `kernel 在第 ${a.gpuEnd} ms 就已结束，所以 CPU 用时从 ${a.cpu} ms 增到 ${b.cpu} ms，P${percentile} 也从 ${a.end} ms 升到 ${b.end} ms。`)
        : L(`After ${a.fork} ms the GPU needs ${a.gpu} ms, so both ${a.cpu} and ${b.cpu} ms of CPU work fit inside it and P${percentile} stays at ${a.end} ms.`,
            `前面用了 ${a.fork} ms，接着 GPU 跑 ${a.gpu} ms。CPU 无论用 ${a.cpu} ms 还是 ${b.cpu} ms 都能在这段时间内做完，P${percentile} 都是 ${a.end} ms。`);
    }
    return {traces, active:+p[compare], guide, result, saved, cut};
  }

  // Derive the prediction and reveal from the preset. Check the timings against
  // the episode independently, including what the reader sees on the two lanes.
  function question(set, compare, describe) {
    const m = model(set,compare), [a,b] = m.traces;
    const {k,q,ask,choices,answer,says,check} = describe(a,b,m);
    return {k,q,set,compare,predict:{ask,options:choices.map(ms),answer:choices.indexOf(answer)},says,
      check:run => run.traces.every(t => {
        const [earlier,...gpu] = t.rows[2].boxes, cpu = t.rows[3].boxes;
        return count === 100 && percentile === 95 && t.id === 95 && t.queue === 30 && t.fork === 80 &&
          earlier.t0 === 45 && earlier.t1 === t.fork && t.runs.length === 3 &&
          t.runs.every((r,i) => r.end === t.end + i - 1) &&
          gpu[0].t0 === t.fork && cpu[0].t0 === t.fork &&
          gpu[0].t1 === t.gpuEnd && cpu[0].t1 === t.cpuEnd &&
          gpu[0].critical === (t.gpu >= t.cpu) && cpu[0].critical === (t.cpu >= t.gpu) &&
          [gpu,cpu].every(boxes => {
            const [work,slack] = boxes;
            return (work.t1 === t.end ? boxes.length === 1 :
              slack.color === "idle" && slack.t0 === work.t1 && slack.t1 === t.end) &&
              (work.t1 === t.fork+t.overlap ? !work.highlight :
                work.highlight[0] === t.fork+t.overlap && work.highlight[1] === t.end);
          });
      }) && check(run.traces[0],run.traces[1],run)};
  }
  const questions = [
    question({reuse:false,long:false},"long", (a,b) => ({
      k:L("01 / REQUEST LOG","01 / 请求日志"),
      q:L("When does the first token arrive?", "首 token 什么时候到？"),
      ask:L(`After ${a.queue} ms in the queue and ${serial} ms of other work, the GPU runs for ${a.gpu} ms while the CPU works for ${a.cpu} ms. What time does the client record?`,
        `排队 ${a.queue} ms，其他串行工作用 ${serial} ms，接着 GPU 跑 ${a.gpu} ms，CPU 同时忙 ${a.cpu} ms。客户端一共等多久？`),
      choices:[a.cpuEnd,a.end,a.gpuEnd+a.cpu], answer:a.end,
      says:L(`The CPU finishes at ${a.cpuEnd} ms, but the GPU runs until ${a.end} ms. Even if the CPU takes ${b.cpu} ms, the first token arrives at the same time.`,
        `CPU 在第 ${a.cpuEnd} ms 就已结束，GPU 要到第 ${a.end} ms 才跑完。即使 CPU 用时增到 ${b.cpu} ms，首 token 也不会晚到。`),
      check:(x,y) => serial === 50 && x.gpu === 20 && x.cpu === 12 && x.cpuEnd === 92 &&
        x.gpuEnd === x.end && x.end === 100 && y.cpu === 20 && y.end === x.end && y.cpuEnd === y.gpuEnd
    })),
    question({reuse:true,long:false},"reuse", (a,b,m) => ({
      k:L("02 / TILE REUSE","02 / 片上复用"),
      q:L("How much sooner does the first token arrive?", "首 token 能早到多久？"),
      ask:L(`Reusing a tile cuts memory traffic from ${a.gb} to ${b.gb} GB and kernel time from ${a.gpu} to ${b.gpu} ms. The CPU still takes ${b.cpu} ms in parallel.`,
        `片上复用让显存读写量从 ${a.gb} GB 降到 ${b.gb} GB，kernel 从 ${a.gpu} ms 缩到 ${b.gpu} ms。并行的 CPU 工作仍用 ${b.cpu} ms。`),
      choices:[m.cut,b.cpu-b.gpu,m.saved], answer:m.saved,
      says:L(`The GPU finishes at ${b.gpuEnd} ms, but the CPU needs another ${b.cpuEnd-b.gpuEnd} ms. P${percentile} falls from ${a.end} to ${b.end} ms, a drop of ${100*m.saved/a.end}%.`,
        `GPU 在第 ${b.gpuEnd} ms 跑完，还得等 CPU ${b.cpuEnd-b.gpuEnd} ms。P${percentile} 从 ${a.end} ms 降到 ${b.end} ms，降幅是 ${100*m.saved/a.end}%。`),
      check:(x,y,r) => x.gb === 36 && y.gb === 18 && x.gpu === 20 && y.gpu === 10 &&
        x.cpu === 12 && y.cpu === 12 && y.gpuEnd === 90 && y.cpuEnd-y.gpuEnd === 2 &&
        x.end === 100 && y.end === 92 && r.cut === 10 && r.saved === 8 && 100*r.saved/x.end === 8 &&
        x.runs.every((v,i) => v.end - y.runs[i].end === 8)
    })),
    question({reuse:true,long:true},"reuse", (a,b,m) => ({
      k:L("03 / LONGER CPU WORK","03 / CPU 耗时增加"),
      q:L("Can a faster kernel save the client any time?", "kernel 提速，客户端一定能少等吗？"),
      ask:L(`Now the CPU takes ${a.cpu} ms in both versions. How much does P${percentile} fall when the kernel drops from ${a.gpu} to ${b.gpu} ms?`,
        `现在两版的 CPU 都用 ${a.cpu} ms。kernel 从 ${a.gpu} ms 缩到 ${b.gpu} ms，P${percentile} 能降多少？`),
      choices:[m.saved,a.gpu-host,m.cut], answer:m.saved,
      says:L(`Both branches originally finish at ${a.end} ms. The new kernel finishes at ${b.gpuEnd} ms, but the CPU still finishes at ${b.cpuEnd} ms, so all ${m.cut} ms turn into slack.`,
        `原来两条分支都在第 ${a.end} ms 结束。新 kernel 在第 ${b.gpuEnd} ms 跑完，CPU 仍要到第 ${b.cpuEnd} ms 才结束。省下的 ${m.cut} ms 全变成了 GPU 分支的余量。`),
      check:(x,y,r) => x.cpu === 20 && y.cpu === 20 && x.gpu === 20 && y.gpu === 10 &&
        x.cpuEnd === x.gpuEnd && x.end === 100 && y.gpuEnd === 90 && y.cpuEnd === 100 &&
        y.end === x.end && r.cut === 10 && r.saved === 0
    }))
  ];

  // The replay table is static throughout a sweep, including while stepping.
  function extra(el,{m}) {
    if (el.replay === m) return;
    el.replay = m;
    const [a,b] = m.traces;
    const rows = shifts.map((shift,i) => {
      const x = a.runs[i], y = b.runs[i];
      return `<tr class="${shift === 0 ? "active" : ""}"><th scope="row">${i+1}</th><td>${x.queue}</td><td>${x.end}</td><td>${y.end}</td></tr>`;
    }).join("");
    el.innerHTML = `<details class="note"><summary>${L(`Client replay · P${percentile} over ${count} requests per run`, `客户端重放 · 每轮 ${count} 条请求的 P${percentile}`)}</summary>
      <table><thead><tr><th>${L("Run","轮次")}</th><th>${L("Queue","排队")}</th><th>${a.label}</th><th>${b.label}</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <div class="note">${L(`All times are in ms. The shaded row is the trace above. Queue shows the wait for the request at rank ${rank}. The last two columns show client time to first token.`,
        `单位为 ms，底色标出上图对应的那轮。排队一栏是排名第 ${rank} 的请求等了多久，最后两列是客户端测到的首 token 延迟。`)}</div></details>`;
  }

  return {
    view:"lanes", total:L("First token","首 token"), model, extra, unit:L("ms","ms"), span:queues[rank-1]+serial+Math.max(traffic/rate,longer), ticks:5,
    lede:L("Your prefill kernel got faster. How much of that saving reaches the client? Change whether the kernel reuses data on chip or how long the CPU spends preparing the reply. The traces compare the last setting you changed.",
      "prefill 里的一个 kernel 跑快了，用户能少等多久？试试让 kernel 在片上复用数据，或改变 CPU 准备响应的用时。上下两张图只对比你刚改的那一项。"),
    head:L(`What holds up the first token at P${percentile}?`,`在 P${percentile} 这条请求上，首 token 最后在等谁？`),
    read:L(`The client bar spans the whole request at rank ${rank} of ${count}. Underlines trace the critical path. Solid color marks work left after the other branch finishes. Pick a block to inspect it.`,
      `客户端一行画出 ${count} 条请求中按耗时排第 ${rank} 的那条。下划线标出关键路径，实色是另一条分支结束后还要做的工作。点方块看详情。`),
    controls:[
      {id:"reuse", value:true, label:L("Prefill kernel · memory traffic","Prefill kernel · 显存读写量"),
       options:[L(`Original · ${traffic} GB`,`原 kernel · ${traffic} GB`),L(`Tile reuse · ${traffic/2} GB`,`片上复用 · ${traffic/2} GB`)]},
      {id:"long", value:false, label:L("CPU time to prepare the reply","CPU 准备响应的用时"), options:[ms(host),ms(longer)]}
    ],
    questions,
    how:[
      [L("Find a slow request","找到一条慢请求"),
       L(`The client clock starts when you send the request and stops at the first token. Sort those times for each run separately. At P${percentile}, follow request #${rank} here by its ID from the service log into the trace.`,
         `从客户端发出请求开始计时，收到首 token 就停。每轮分别把耗时从短到长排序。本例中 P${percentile} 对应请求 #${rank}，用这个 ID 就能从服务日志找到对应的 trace。`)],
      [L("Line up the two branches","对齐两条分支"),
       L("PyTorch Profiler links a tensor operation to its GPU kernel. Because the reply also needs the CPU, check both finish times in Nsight Systems. Grey after a branch shows how much later it could finish without delaying the reply.",
         "用 PyTorch Profiler 找到张量操作对应的 GPU kernel。响应还要等 CPU 准备好，所以要在 Nsight Systems 里对齐两边的结束时间。分支末尾的灰块表示它再晚多久结束也不耽误回复。")],
      [L("Check the kernel counters","查看 kernel 计数器"),
       L(`The original kernel does ${work/traffic} FLOP/B. The GPU’s limits meet at ${peak} TFLOP/s ÷ ${bandwidth} TB/s = ${ridge} FLOP/B. Since the kernel already uses ${utilization}% of peak bandwidth, try moving fewer bytes and time the whole request again.`,
         `原 kernel 的算术强度是 ${work/traffic} FLOP/B。算力和带宽两条上限在 ${peak} TFLOP/s ÷ ${bandwidth} TB/s = ${ridge} FLOP/B 处相交。原 kernel 已经用到峰值带宽的 ${utilization}%，可以试着减少显存读写，再测整条请求。`)]
    ],
    fine:L(`These are the episode’s simulated timings. The trace groups transport with prompt processing, including the original lab’s ${delivery} ms for delivery. Tile reuse keeps the work and the ${rate} TB/s transfer rate fixed. Both versions replay the same waits, so this comparison excludes changes in queueing under load. The talk assumes matching outputs and a P${percentile} gap of ${gap} ms between later tokens. For a real comparison, warm up both builds and replay with profiling off.`,
      `用时来自本集的模拟案例。图中把传输和处理 prompt 合在一起，包含原实验中传回首 token 的 ${delivery} ms。片上复用后计算量不变，读写速率仍为 ${rate} TB/s。两版重放相同的排队时间，没计入高负载下队列变化的影响。讲解假设输出在误差范围内一致，后续 token 平均间隔的 P${percentile} 都是 ${gap} ms。实测时要先预热两个版本，再关闭 profiler 重放。`)
  };
})();

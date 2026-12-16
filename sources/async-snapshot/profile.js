/* One checkpoint from story.js. As in experiment.js, a read samples a whole
   shard at its right edge, before a simultaneous update. Times are in ms. */
const PROFILE = (() => {
  const old = [1, 9], delta = 1;
  const update = ([a, b]) => [a + delta, b - delta];
  const sum = ([a, b]) => a + b;
  const pair = ([a, b]) => L(`(${a}, ${b})`, `(${a}, ${b})`);
  const next = update(old), total = sum(old);
  const ready = 3, copy = 4, write = 6, publish = copy + write, crash = 7;
  const fullWait = publish - ready, copyWait = copy - ready;
  const ms = v => L(`${v} ms`, `${v} ms`);
  const names = {
    protect: [L("No wait", "直接更新"), L("Wait for B", "等 B 读完")],
    fail: [L("No failure", "无故障"), L(`Fail at ${ms(crash)}`, `${ms(crash)} 故障`)]
  };

  function trace(p, compare, first) {
    const at = p.protect ? Math.max(ready, copy) : ready;
    const wait = at - ready, end = p.fail ? crash : publish;
    const published = end >= publish;
    const reads = [first, copy].map((time, i) => {
      const changed = time > at;
      return {time, value: (changed ? next : old)[i], step: changed ? L("n+1", "n+1") : L("n", "n"),
        color: changed ? "orange" : "blue"};
    });
    const saved = reads.map(r => r.value), torn = reads[0].step !== reads[1].step;
    const replay = published ? update(saved) : null;
    const train = [{
      t0: 0, t1: ready, color: "blue", name: L("Step n", "第 n 步"),
      why: L(`Training still reads ${pair(old)} while it computes the update. It’s ready to write ${pair(next)} at ${ms(ready)}.`,
        `训练用第 n 步的权重 ${pair(old)} 计算更新，到 ${ms(ready)} 就能写入 ${pair(next)}。`)
    }];
    if (wait) train.push({
      t0: ready, t1: at, color: "idle", name: L("Wait for B", "等 B 读完"),
      why: L(`The last read finishes at ${ms(at)}, so the update waits ${ms(wait)}. Holding the weights until publication would cost ${ms(fullWait)}.`,
        `最后一次读取在 ${ms(at)} 完成，更新只等 ${ms(wait)}。如果等到发布，更新就得等 ${ms(fullWait)}。`)
    });
    train.push({
      t0: at, t1: end, color: "orange", name: L("Step n+1", "第 n+1 步"),
      why: L(`At ${ms(at)} training moves ${delta} from B to A, so the live weights become ${pair(next)}. `,
        `${ms(at)} 时，训练从 B 挪 ${delta} 给 A，原地把权重改成 ${pair(next)}。`) +
        (torn ? L("The worker has read A but still needs B.", "后台已经读完 A，还没读完 B。")
          : L("The worker already has both values in its own buffer.", "这时两个值都已经拷进了独立缓冲区。"))
    });
    const save = reads.map((r, i) => ({
      t0: i ? first : 0, t1: r.time, color: r.color, critical: true,
      name: i ? L("Read B", "读 B") : L("Read A", "读 A"),
      why: i ? L(`At ${ms(r.time)} the worker reads B = ${r.value} from step ${r.step}. `,
        `${ms(r.time)} 时，后台从第 ${r.step} 步读到 B = ${r.value}。`) +
        (torn ? L(`A came from the previous step, so the copy adds up to ${sum(saved)}. Each file can still pass its checksum.`,
          `A 来自上一步，两个值加起来只有 ${sum(saved)}，各自的文件校验却都能通过。`)
          : L("This read finishes before training overwrites B, so the writer can now use the private copy alone.",
            "这次读取赶在训练改写 B 之前完成，接下来写盘只用独立副本。"))
        : L(`At ${ms(r.time)} the worker copies A = ${r.value} from step ${r.step}. Later updates can’t change that copy.`,
          `${ms(r.time)} 时，后台从第 ${r.step} 步拷走 A = ${r.value}。之后训练再更新，副本里的 A 也不会变。`)
    }));
    save.push({
      t0: copy, t1: end, color: "orange", dashed: true, critical: true,
      name: published ? L("Write and publish", "写盘并发布") : L("Write interrupted", "写盘中断"),
      why: published ? L(`Storage takes ${ms(write)}. Once both files are durable, the writer publishes the manifest at ${ms(end)}. File checks only confirm that storage kept the bytes it received.`,
        `写盘和发布共用 ${ms(write)}。两片都持久化后，后台在 ${ms(end)} 发布清单。文件校验只能确认落盘的字节和收到的一致。`)
        : L(`The host fails ${ms(end - copy)} into a ${ms(write)} write. The buffer disappears, so recovery uses the previous published checkpoint.`,
          `写盘和发布需要 ${ms(write)}，才写了 ${ms(end - copy)} 主机就宕机了。缓冲区也丢了，恢复时只能用上一份已发布的检查点。`)
    });
    return {label: names[compare][+p[compare]], end, at, wait, reads, saved, torn, published, replay,
      rows: [{label: L("Train", "训练"), boxes: train}, {label: L("Save", "快照"), boxes: save}]};
  }

  // Sample one whole millisecond before the update. Seed 11 reproduces
  // experiment.js's 2 ms first read for both traces and the prediction.
  const seed = 11;
  const firstRead = seed => 1 + Math.floor(makeRng(seed)() * (ready - 1));
  function model(p, compare) {
    const first = firstRead(p.seed ?? seed);
    const traces = [false, true].map(v => trace({...p, [compare]: v}, compare, first));
    const [a,b] = traces, end = Math.max(a.end,b.end);
    const stops = Array.from({length: end + 1}, (_, i) => i);
    let guide, result;
    if (compare === "protect") {
      guide = L(`Training can write at ${ms(ready)}, but the worker needs B until ${ms(copy)}. The grey gap holds the update until that read finishes.`,
        `训练在 ${ms(ready)} 就能改权重，后台却要到 ${ms(copy)} 才读完 B。灰色那段是训练为这次读取等的时间。`);
      if (!b.published) {
        result = L(`Waiting ${ms(b.wait)} keeps ${pair(b.saved)} together, but a failure at ${ms(b.end)} loses either copy before publication.`,
          `等 ${ms(b.wait)} 能保住同一步的 ${pair(b.saved)}，但 ${ms(b.end)} 宕机时两种方案都没发布，只能用上一份检查点。`);
      } else if (p.protect) {
        result = L(`Once the buffer holds ${pair(b.saved)}, training can overlap the ${ms(b.end-b.at)} write, cutting its wait from ${ms(fullWait)} to ${ms(b.wait)}.`,
          `缓冲区存好 ${pair(b.saved)} 后，接下来写盘的 ${ms(b.end-b.at)} 里训练可以照常进行，等待从 ${ms(fullWait)} 缩到 ${ms(b.wait)}。`);
      } else {
        result = L(`Updating at ${ms(a.at)} gives ${pair(a.saved)} with a sum of ${sum(a.saved)}, so replay yields ${pair(a.replay)}. Waiting ${ms(b.wait)} preserves ${pair(b.saved)} and replay matches ${pair(b.replay)}.`,
          `${ms(a.at)} 就更新，存下的 ${pair(a.saved)} 加起来只有 ${sum(a.saved)}，重放得到 ${pair(a.replay)}。多等 ${ms(b.wait)} 就能保住 ${pair(b.saved)}，重放也能得到预期的 ${pair(b.replay)}。`);
      }
    } else {
      guide = L("Finishing the copy lets the writer work independently. Recovery still needs every file and the published manifest.",
        "拷完后，后台就能独立写盘。要从这份快照恢复，还得等所有文件落盘、清单发布。");
      result = L(`At ${ms(b.end)} the host loses ${pair(b.saved)}, so recovery uses the previous checkpoint. With no failure, publication at ${ms(a.end)} lets you replay the update and get ${pair(a.replay)}`,
        `${ms(b.end)} 宕机时，缓冲区里的 ${pair(b.saved)} 丢了，只能从上一份检查点恢复。若主机正常，${ms(a.end)} 发布后再恢复，重放更新得到 ${pair(a.replay)}`) +
        (a.torn ? L(`, which differs from the uninterrupted run’s ${pair(next)}.`, `，与连续训练的 ${pair(next)} 不符。`)
          : L(", matching uninterrupted training.", "，和连续训练一致。"));
    }
    const events = [...new Set([first, copy, Math.min(a.end,b.end), end])];
    return {traces, active: +p[compare], stops, events, guide, result, fullWait};
  }

  // The lanes show time. This table shows the values at the cursor. Stops are
  // equally spaced, so seeking and stepping use the same clock as the kit.
  let lastModel, lastEvent;
  function extra(el, {m, t, duration}) {
    const stop = Math.floor(t / duration * (m.stops.length - 1) + 1e-8);
    const now = m.stops[stop];
    const event = m.events.findIndex(time => time > now);
    if (m === lastModel && event === lastEvent) return;
    const empty = L("—", "—");
    const rows = m.traces.map((a, i) => {
      const complete = now >= a.reads[1].time, bad = complete && a.torn;
      const error = bad ? ' style="background:var(--red-soft);color:var(--red-ink)"' : "";
      const cells = a.reads.map(r => now < r.time ? `<td>${empty}</td>` :
        `<td${error || ` style="color:var(--${r.color}-ink)"`}>${r.value} · ${r.step}</td>`).join("");
      const check = complete ? (bad ? L(`${sum(a.saved)} ≠ ${total}`, `${sum(a.saved)} ≠ ${total}`) : sum(a.saved)) : empty;
      const after = now < a.end ? empty : a.published ? pair(a.replay) : L("Previous", "回退");
      return `<tr class="${i === m.active ? "active" : ""}"><th scope="row">${a.label}</th>${cells}<td${error}>${check}</td><td${now >= a.end && a.published ? error : ""}>${after}</td></tr>`;
    }).join("");
    el.innerHTML = `<table aria-label="${L("Copied weights by step and first update after restore","分片权重、步号和恢复后的第一次更新")}" style="margin-top:8px;table-layout:fixed;font-family:system-ui,sans-serif;font-variant-numeric:tabular-nums">
      <thead><tr><th style="width:26%">${L("Trace","方案")}</th><th style="width:14%">${L("A","A")}</th><th>${L("B","B")}</th>
      <th>${L("Sum","合计")}</th><th style="width:24%">${L("Restore","恢复后")}</th></tr></thead><tbody>${rows}</tbody></table>`;
    lastModel = m;
    lastEvent = event;
  }

  // For scale only, use the earlier lab's sharded Adam checkpoint and
  // independent concurrent GPU copies. These seconds don't set the trace axis.
  const billions = 70, bytes = 14, nodes = 8, gpus = 64, bandwidth = 32;
  const sizeGB = billions * bytes, perNode = sizeGB / nodes;
  const seconds = (sizeGB / gpus / bandwidth).toFixed(2);
  const mixed = [old[0], next[1]], wrong = update(mixed);
  const same = (a,b) => a && a.length === b.length && a.every((v,i) => v === b[i]);
  const timed = a => a.reads[0].time === 2 && a.reads[1].time === 4;
  const protectedCopy = a => timed(a) && !a.torn && a.at === 4 && a.wait === 1 &&
    same(a.saved, [1,9]) && sum(a.saved) === 10;
  return {
    view: "lanes", unit: L("ms","ms"), span: publish, ticks: publish / 2, model, extra,
    lede: L(`Your checkpoint passed every file check. Would you trust it to restart training? Choose when training can overwrite the weights and whether the host survives the save. Here each update moves ${delta} from B to A, taking ${pair(old)} to ${pair(next)}. Every step sums to ${total}.`,
      `检查点的每个文件都通过了校验，你敢用它恢复训练吗？试着改一改训练何时能覆盖权重，再看看写盘途中宕机会怎样。这里每次更新都从 B 挪 ${delta} 给 A，把 ${pair(old)} 变成 ${pair(next)}，每一步的和都是 ${total}。`),
    head: L("Which step did each shard come from?", "两片权重各来自哪一步？"),
    read: L("Solid blue and orange mark steps n and n+1. The underline tracks the save and dashes mark storage writes. Click a block for details. Red flags a mixed pair. The last column shows the first update after restore.",
      "实线框里，蓝色是第 n 步，橙色是第 n+1 步。下划线标出保存的关键路径，虚线框表示写盘。点方块看详情。表里混了步的权重会标红，末列显示恢复后第一次更新的结果。"),
    controls: [
      {id:"protect", label:L("When can training update?", "训练何时更新？"), value:false, options:names.protect},
      {id:"fail", label:L("Host during the write", "写盘时的主机状态"), value:false, options:names.fail}
    ],
    questions: [
      {k:L("01 / SHARD READS","01 / 读取分片"), q:L("Which pair gets written if training keeps going?", "训练照常更新，写进文件的是哪一对？"),
       set:{seed, protect:false, fail:false}, compare:"protect",
       predict:{ask:L(`The worker reads A at ${ms(firstRead(seed))} and B at ${ms(copy)}. Training changes ${pair(old)} to ${pair(next)} at ${ms(ready)}.`,
         `后台在 ${ms(firstRead(seed))} 读到 A，在 ${ms(copy)} 读到 B。训练在 ${ms(ready)} 把 ${pair(old)} 改成 ${pair(next)}。`),
         options:[pair(old), pair(mixed), pair(next)], answer:1},
       says:L(`A = ${mixed[0]} came from step n and B = ${mixed[1]} from n+1. Both files pass, but the sum is ${sum(mixed)} and replay gives ${pair(wrong)}. The uninterrupted run gets ${pair(next)}.`,
         `A = ${mixed[0]} 来自第 n 步，B = ${mixed[1]} 来自第 n+1 步。两份文件都通过了校验，和却只有 ${sum(mixed)}。恢复后重放得到 ${pair(wrong)}，连续训练则得到 ${pair(next)}。`),
       check:({traces:[a,b]}) => timed(a) && a.at === 3 && a.torn && a.published && a.end === 10 &&
         a.reads[0].step === "n" && a.reads[1].step === "n+1" &&
         same(a.saved,[1,8]) && sum(a.saved) === 9 && same(a.replay,[2,7]) &&
         protectedCopy(b) && same(b.replay,[2,8])},
      {k:L("02 / PRIVATE COPY","02 / 独立副本"), q:L("How long does the update have to wait?", "为了存对这一步，训练要等多久？"),
       set:{seed, protect:true, fail:false}, compare:"protect",
       predict:{ask:L(`Training is ready at ${ms(ready)}. Both shards are in a private buffer at ${ms(copy)}, and the writer publishes at ${ms(publish)}. What’s the shortest safe wait?`,
         `训练在 ${ms(ready)} 就能更新，${ms(copy)} 时两片都已拷进独立缓冲区，${ms(publish)} 才发布。最短要等多久？`),
         options:[ms(fullWait), ms(0), ms(copyWait)], answer:2},
       says:L(`Waiting ${ms(copyWait)} preserves ${pair(old)}. Waiting for publication would take ${ms(fullWait)}, because the writer spends another ${ms(write)} working from the buffer.`,
         `等 ${ms(copyWait)} 就能保住 ${pair(old)}。之后的 ${ms(write)} 只用缓冲区写盘，要是等到发布，训练就得等 ${ms(fullWait)}。`),
       check:({traces:[a,b],fullWait}) => a.wait === 0 && a.at === 3 && a.torn && protectedCopy(b) &&
         b.published && b.end === 10 && b.end - b.at === 6 && fullWait === 7 && b.end - a.at === fullWait},
      {k:L("03 / RECOVERY","03 / 恢复"), q:L("Which checkpoint survives a host failure?", "主机宕机后，能从哪份检查点恢复？"),
       set:{seed, protect:true, fail:true}, compare:"fail",
       predict:{ask:L(`The private copy finishes at ${ms(copy)}. Writing and publishing takes ${ms(write)} more, but the host fails at ${ms(crash)}.`,
         `${ms(copy)} 时独立副本已备好，写盘和发布还要 ${ms(write)}，主机却在 ${ms(crash)} 宕机了。`),
         options:[L("Previous checkpoint","上一份检查点"), L("New checkpoint","新检查点"), L("Host buffer","主机缓冲区")], answer:0},
       says:L(`At ${ms(crash)} the buffer disappears with ${ms(publish-crash)} left to go. Without the failure, the manifest appears at ${ms(publish)} and replay gives ${pair(next)}.`,
         `${ms(crash)} 时缓冲区丢了，离发布还差 ${ms(publish-crash)}。如果没有故障，${ms(publish)} 时清单发布，恢复后重放得到 ${pair(next)}。`),
       check:({traces:[a,b]}) => protectedCopy(a) && protectedCopy(b) && b.end === 7 &&
         !b.published && b.replay === null && a.end - b.end === 3 && a.end === 10 &&
         a.end - a.at === 6 && a.published && same(a.replay,[2,8])}
    ],
    how: [
      [L("Find the overwrite","找到改写权重的时刻"),
       L(`The training lane turns orange when the update lands. If that boundary falls between the reads, the worker saves parts of different steps. Checksums can pass because each file matches what the worker read.`,
         "训练泳道变橙的那一刻，权重被改写了。要是它落在两次读取之间，后台就把两步的权重拼到了一起。每个文件都和当时读到的内容一致，所以校验仍然能过。")],
      [L("Release the weights after the last read","最后一片拷完就能更新"),
       L(`Once every shard is in a private buffer, training can change the originals. Keep that buffer unchanged until storage finishes. Here that cuts the wait from ${ms(fullWait)} to ${ms(copyWait)}.`,
         `所有分片都拷进独立缓冲区后，训练就能改原来的权重，等待从 ${ms(fullWait)} 缩到 ${ms(copyWait)}。写盘结束前，缓冲区里的内容要保持不变。`)],
      [L("Test the first update after restore","核对恢复后的第一次更新"),
       L(`The sum of ${total} is a shortcut for this example. For a real run, save the optimizer, sample position and random state at the same step too. After restoring, compare the next batch and update with an uninterrupted run.`,
         `用和是否等于 ${total} 来判断，只适用于这个例子。实际训练还要保存同一步的优化器状态、样本位置和随机状态。恢复后，把下一批输入和第一次更新都跟连续训练的结果对一遍。`)]
    ],
    fine:L(`The timings come from the episode’s simulated checkpoint. Each read takes its value at the end of its block, before any simultaneous update. The step time above each trace runs from the start of the save to publication or failure. For scale, the earlier lab used ${billions}B parameters and ${bytes} bytes each for mixed-precision Adam without gradients, following the ZeRO paper. That’s ${sizeGB} GB across ${nodes} nodes, or ${perNode} GB of host buffer per node. With ${gpus} GPUs copying in parallel at an assumed ${bandwidth} GB/s each, staging alone takes about ${seconds} s.`,
      `图中用时来自讲解里的模拟案例。每片在方块末端取值，若读写同时发生，先读后改。图中“整步”指保存开始到发布或故障的用时。作为量级参考，原实验按 ZeRO 论文的算法，混合精度 Adam 不含梯度每个参数占 ${bytes} 字节。${billions}B 模型共 ${sizeGB} GB，分到 ${nodes} 个节点，每个节点要留 ${perNode} GB 主机内存做缓冲。假设 ${gpus} 张 GPU 并行拷贝，每张卡 ${bandwidth} GB/s，光拷到主机就要约 ${seconds} 秒。`)
  };
})();

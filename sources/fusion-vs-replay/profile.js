/* One warmed-up chain. story.js supplies the exposed launch and GPU times
   in µs. lab.js supplies the FP32 tensor size and the queued launch rule.
   Each group uses eager as its step marker. Its rows are independent runs. */
const PROFILE = (() => {
  const launch = 3, each = 4, fusedTime = 6;
  const scale = 2, shift = 1;
  const ops = [L(`x × ${scale}`, `x × ${scale}`), L(`a + ${shift}`, `a + ${shift}`), L("ReLU(b)", "ReLU(b)")];
  const arrays = [L("x","x"), L("a","a"), L("b","b"), L("y","y")], count = ops.length;
  const elements = 2 ** 20, bytesPerValue = 4, arrayBytes = elements * bytesPerValue;
  const passes = 2, kernelBytes = passes * arrayBytes;
  const unit = L("µs", "µs"), us = t => `${t} ${unit}`;
  const labels = {
    queued: [L("Late launches", "等上一个跑完"), L("Queued ahead", "提前下发")],
    heavy: [L("Original chain", "原算例"), L("More arithmetic", "增加计算量")]
  };

  function lane(p, graph, fused) {
    const name = fused ? L("Fused", "融合") : graph ? L("Graph", "重放") : L("Eager", "逐个");
    const kernels = fused ? 1 : count, launches = graph ? 1 : kernels;
    // Counterfactual: arithmetic alone takes the entire original GPU time.
    const floor = p.heavy ? count * each : 0;
    const duration = fused ? Math.max(fusedTime, floor) : each;
    const boxes = [];
    let host = 0, end = 0, wait = 0;
    for (let i = 0; i < kernels; i++) {
      const op = fused ? L("Fused", "融合") : ops[i];
      if (i < launches) host = (p.queued ? host : end) + launch;
      const start = Math.max(host, end);
      if (start > end) {
        const gap = start - end;
        wait += gap;
        const why = graph
          ? L(`The host submits the captured CUDA Graph once. After ${us(gap)} the GPU can run all ${kernels} kernels in order.`,
              `主机只下发一次捕获好的 CUDA Graph。等 ${us(gap)}，GPU 就能依次跑完 ${kernels} 个 kernel。`)
          : i === 0
            ? L(`The stream starts empty, so the GPU waits ${us(gap)} for the host to launch the first kernel.`,
                `stream 开始时是空的，GPU 得等主机下发第一个 kernel，耗时 ${us(gap)}。`)
            : L(`The previous kernel finished at ${us(end)}, but the host only gets ${op} to the GPU at ${us(start)}. Replay removes this ${us(gap)} wait.`,
                `上一个 kernel 在 ${us(end)} 跑完，主机到 ${us(start)} 才把 ${op} 下发到 GPU。图重放能省掉这 ${us(gap)}。`);
        boxes.push({t0:end, t1:start, color:"idle", critical:true, why,
          name:graph ? L("Graph launch", "下发整张图") : L(`Launch ${op}`, `下发 ${op}`)});
      }
      end = start + duration;
      let why;
      if (fused) {
        why = L(`Each thread keeps a and b in registers. Reading x and writing y takes ${passes} array passes (${fmtB(kernelBytes)}).`,
                `每个线程把 a 和 b 留在寄存器里，只读 x、写 y，共访问整张数组 ${passes} 次（${fmtB(kernelBytes)}）。`) +
          (p.heavy
            ? L(` The math still takes ${count} × ${us(each)} = ${us(floor)}.`,
                `光是计算就要 ${count} × ${us(each)} = ${us(floor)}。`)
            : L(` We assume the kernel takes ${us(duration)} once those intermediate reads and writes are gone.`,
                `省去中间结果的读写后，假设这个 kernel 用 ${us(duration)}。`));
      } else {
        why = L(`${op} reads ${arrays[i]} and writes ${arrays[i+1]}, requesting ${fmtB(kernelBytes)} in ${us(duration)}.`,
                `${op} 读 ${arrays[i]}、写 ${arrays[i+1]}，用时 ${us(duration)}，共请求读写 ${fmtB(kernelBytes)}。`);
        if (graph) why += L(" Replay keeps this kernel and both array accesses.", "图重放保留了这个 kernel，读写也都还在。");
        else if (p.queued && i) why += L(` The host submitted it at ${us(host)}, so it starts as soon as the previous kernel finishes at ${us(start)}.`,
                                        `主机在 ${us(host)} 就下发了它，前一个 kernel 在 ${us(start)} 一结束，它就能开跑。`);
      }
      const kernel = graph ? L(`Graph ${op}`, `重放 ${op}`) : op;
      boxes.push({t0:start, t1:end, color:fused ? "green" : "blue", critical:true, why,
        name:L(`${kernel} · ${fmtB(kernelBytes)}`, `${kernel} · ${fmtB(kernelBytes)}`)});
    }
    return {label:L(`${name} ${end}`, `${name} ${end}`), boxes, end, kernels, launches, wait,
      busy:end-wait, passes:kernels*passes, bytes:kernels*kernelBytes};
  }

  function trace(p, compare) {
    const eager = lane(p,false,false), graph = lane(p,true,false), fused = lane(p,false,true);
    return {label:labels[compare][+p[compare]], end:eager.end, rows:[eager, graph, fused],
      replaySaved:eager.end-graph.end, fusionSaved:graph.end-fused.end};
  }
  function model(p, compare) {
    const traces = [false,true].map(v => trace({...p, [compare]:v}, compare));
    const active = +p[compare], [e,g,f] = traces[active].rows;
    const guide = compare === "queued"
      ? L("When the host queues work early, the gaps close and eager catches up with graph replay.",
          "主机提前下发，kernel 之间的空档就消失了，逐个下发也能和图重放一样快。")
      : L("Fusion saves the same number of bytes in both groups, but only the original chain finishes sooner than replay.",
          "两组里融合省下的读写量一样多，但只有原算例中融合比图重放快。");
    const result = (p.queued
      ? L(`Eager and replay tie at ${us(g.end)} because the GPU only waits for the first launch`,
          `GPU 只等第一次下发，逐个下发和图重放都用 ${us(g.end)}`)
      : L(`Replay cuts the wait from ${us(e.wait)} to ${us(g.wait)}, bringing the step from ${us(e.end)} to ${us(g.end)}`,
          `图重放把等待从 ${us(e.wait)} 减到 ${us(g.wait)}，整步从 ${us(e.end)} 降到 ${us(g.end)}`)) +
      (p.heavy
        ? L(`, and fusion still takes ${us(f.end)} because the math needs ${us(f.busy)} even as array traffic falls from ${fmtB(g.bytes)} to ${fmtB(f.bytes)}.`,
            `。融合把读写量从 ${fmtB(g.bytes)} 降到 ${fmtB(f.bytes)}，但光计算就要 ${us(f.busy)}，整步仍要 ${us(f.end)}。`)
        : L(`, while fusion cuts array traffic from ${fmtB(g.bytes)} to ${fmtB(f.bytes)} and finishes in ${us(f.end)}.`,
            `。融合把读写量从 ${fmtB(g.bytes)} 降到 ${fmtB(f.bytes)}，整步只用 ${us(f.end)}。`));
    return {traces, active, result, guide};
  }

  const late = {queued:false, heavy:false}, early = {...late, queued:true}, heavy = {...early, heavy:true};
  const [e,g,f] = trace(late,"queued").rows, math = trace(heavy,"heavy");
  const saved = e.end-g.end, skipped = g.bytes-f.bytes;
  return {
    view:"lanes", model, unit, span:e.end, ticks:e.end/launch,
    lede:L("Should you replay a chain of PyTorch operations as a CUDA Graph or fuse it with torch.compile? Change when the host submits the next kernel or how much arithmetic each operation needs. The two groups differ only in the setting you last changed.",
           "这串运算该用 CUDA Graph 重放，还是用 torch.compile 融合？试着改一改主机下发下一个 kernel 的时机，或是 GPU 的计算量。上下两组只差你刚改的那一项。"),
    head:L(`Where does the GPU spend time on ReLU(x × ${scale} + ${shift})?`, `算 ReLU(x × ${scale} + ${shift}) 时，GPU 的时间花在哪儿？`),
    read:L("Grey marks launch waits, blue shows separate kernels and green shows fusion. Each row is a run with its finish time in µs and its critical path underlined. The vertical mark shows when eager finishes. Pick a block to inspect it.",
           "灰块是等下发的时间，蓝块是单独的 kernel，绿块是融合后的 kernel。下划线标出每行的关键路径，行名旁是总用时（微秒）。竖线标出逐个下发的终点。点方块看详情。"),
    controls:[
      {id:"queued", label:L("When does eager submit the next kernel?", "逐个下发时，主机何时提交下一个 kernel？"), value:false,
        options:[L("After this one ends", "等当前的跑完"), L("Queue ahead", "提前排队")]},
      {id:"heavy", label:L("Arithmetic per operation", "每个算子的计算量"), value:false, options:labels.heavy}
    ],
    questions:[
      {k:L("01 / LAUNCH OVERHEAD", "01 / 下发开销"), q:L("How long does graph replay take?", "图重放要多久？"),
        set:late, compare:"queued",
        predict:{ask:L(`Each of the ${e.kernels} kernels runs for ${us(each)}. The GPU waits ${us(launch)} per launch, and replay submits all the kernels in one launch.`,
                      `逐个下发时，${e.kernels} 个 kernel 各跑 ${us(each)}，每次开跑前都要等 ${us(launch)}。整张图一次就能下发。`),
          options:[us(g.busy),us(g.end),us(e.end)], answer:1},
        says:L(`Replay keeps all ${g.kernels} kernels and their ${us(g.busy)} of GPU work. It removes ${us(saved)} of gaps, so the step drops from ${us(e.end)} to ${us(g.end)}.`,
               `重放保留了全部 ${g.kernels} 个 kernel，GPU 仍要跑 ${us(g.busy)}。省掉 ${us(saved)} 的空档后，整步从 ${us(e.end)} 降到 ${us(g.end)}。`),
        check:m => {
          const [a,b,c] = m.traces[m.active].rows;
          return a.end===21 && a.wait===9 && a.launches===3 && b.end===15 && b.wait===3 &&
            b.launches===1 && b.kernels===3 && b.busy===12 && a.busy===b.busy && a.end-b.end===6 &&
            a.bytes===b.bytes && c.end===9 && m.traces[1].replaySaved===0 &&
            a.boxes.filter(box => box.color==="idle").length===3 &&
            b.boxes.filter(box => box.color==="idle").length===1;
        }},
      {k:L("02 / BANDWIDTH", "02 / 显存带宽"), q:L("How much data does the fused kernel read and write?", "融合后还要读写多少数据？"),
        set:early, compare:"queued",
        predict:{ask:L(`Each array takes ${fmtB(arrayBytes)}. Replay reads and writes a whole array per kernel. Fusion keeps both intermediate results in registers.`,
                       `每个数组占 ${fmtB(arrayBytes)}。图重放时每个 kernel 读一个数组、写一个数组。融合后两个中间结果都留在寄存器里。`),
          options:[fmtB(g.bytes),fmtB(skipped),fmtB(f.bytes)], answer:2},
        says:L(`With later launches hidden, eager and replay both take ${us(g.end)}. Fusion reads x and writes y, cutting ${g.passes} passes to ${f.passes} (${fmtB(g.bytes)} to ${fmtB(f.bytes)}), and finishes in ${us(f.end)}.`,
               `后续下发都和计算重叠，逐个下发和图重放都要 ${us(g.end)}。融合只读 x、写 y，整张数组的读写从 ${g.passes} 次减到 ${f.passes} 次（${fmtB(g.bytes)} 降到 ${fmtB(f.bytes)}），整步只要 ${us(f.end)}。`),
        check:m => {
          const [a,b,c] = m.traces[m.active].rows;
          return a.end===15 && b.end===15 && a.wait===3 && b.passes===6 && b.bytes===24*MiB &&
            c.passes===2 && c.bytes===8*MiB && c.kernels===1 && c.busy===6 && c.end===9 && b.end-c.end===6 &&
            a.boxes.every((box,i) => box.t0===b.boxes[i].t0 && box.t1===b.boxes[i].t1);
        }},
      {k:L("03 / COMPUTE", "03 / 计算"), q:L("If math takes longer, how much does fusion save over replay?", "计算量变大，融合比重放还能省多久？"),
        set:heavy, compare:"heavy",
        predict:{ask:L(`Suppose arithmetic alone now needs all ${us(g.busy)} of GPU time, even in a fused kernel. Both runs wait ${us(launch)} for the first launch.`,
                       `假设现在光计算就得用满 ${us(g.busy)}，融合也要算这么久。两种方式首次下发都要等 ${us(launch)}。`),
          options:[us(math.fusionSaved),us(launch),us(g.end-f.end)], answer:0},
        says:L(`Fusion still skips ${fmtB(skipped)}, but the math takes ${us(g.busy)} either way. Both finish at ${us(math.rows[2].end)}, so fusion saves ${us(math.fusionSaved)}.`,
               `融合仍能少读写 ${fmtB(skipped)}，但两边计算都要 ${us(g.busy)}，整步都用 ${us(math.rows[2].end)}，省下 ${us(math.fusionSaved)}。`),
        check:m => {
          const [light,heavy] = m.traces, [a,b,c] = heavy.rows;
          return m.active===1 && light.fusionSaved===6 && heavy.fusionSaved===0 && a.end===15 &&
            b.end===15 && c.end===15 && b.busy===12 && c.busy===12 && b.wait===3 && c.wait===3 && b.bytes-c.bytes===16*MiB;
        }}
    ],
    how:[
      [L("Why is there a gap?", "空档从哪来？"),
       L("In Nsight Systems, line up the host calls with the GPU stream. If the stream runs dry between kernels, replaying a captured sequence can close those gaps. If the next kernel is already queued when the current one ends, there’s no gap to close.",
         "在 Nsight Systems 里把主机调用和 GPU stream 对齐。上一个 kernel 跑完了，下一个还没下发，就可以试试图重放。如果 GPU 还在忙时就下发完了，这次下发本来就没拖慢整步。")],
      [L("Where did the arrays go?", "中间数组去哪了？"),
       L("The multiply writes a, the add reads a and writes b, then ReLU reads b. TorchInductor can keep both values in registers. Check the generated code for a single kernel and use Nsight Compute to see how much traffic reached device memory. Cache hits can reduce it.",
         "乘法写 a，加法读 a、写 b，ReLU 再读 b。TorchInductor 可以把这两个值留在寄存器里。看生成的代码确认是否合成了一个 kernel，再用 Nsight Compute 查实际显存流量。命中缓存后，显存流量可能更低。")],
      [L("What still has to run?", "还有哪些工作省不掉？"),
       L("If arithmetic already sets the runtime, fewer reads may leave the finish unchanged. You can also capture a fused chain if its operations are safe to capture and its shapes, addresses and control flow stay fixed. For a fair comparison, synchronize before and after a batch of calls. Include setup and copies in the total and check the outputs.",
         "如果耗时已经由计算决定，少读几次数组也可能一样慢。形状、地址和控制流固定且能安全捕获时，融合后也可以再做图重放。实测要多跑几次，把准备和输入拷贝算进去，计时前后做同步，最后核对输出。")]
    ],
    fine:L(`These are the episode’s illustrative timings after warmup with input on the GPU. A launch takes ${us(launch)}, a separate kernel ${us(each)} and the fused kernel ${us(fusedTime)}. The heavier example assumes each operation needs ${us(each)} of arithmetic even after fusion. Each array holds ${elements.toLocaleString("en-US")} FP32 values at ${bytesPerValue} bytes each, as in the original lab. The trace counts the bytes the kernels request. The three bottlenecks follow Horace He’s discussion of overhead, bandwidth and compute (horace.io/brrr_intro.html).`,
           `用时沿用讲解里的假设，已预热，输入已在 GPU 上。下发一次 ${us(launch)}，单个原始 kernel 跑 ${us(each)}，融合后跑 ${us(fusedTime)}。计算量大的例子另假设每个算子即便融合后也要算 ${us(each)}。沿用原实验的 ${elements.toLocaleString("en-US")} 个 FP32 元素，每个 ${bytesPerValue} 字节，按程序请求的读写量计数。下发开销、带宽和计算这三类瓶颈的划分参考 Horace He 的文章（horace.io/brrr_intro.html）。`)
  };
})();

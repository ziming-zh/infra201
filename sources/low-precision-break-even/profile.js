/* Fictional devices and serial layer costs from story.js and lab.js.
   Shared reference ceilings from sources/fp8-kv-prefill/lab.js. */
const PROFILE = (() => {
  const n = 4096, flops = 2 * n ** 3, seconds = 25e-6;
  const base = 10, mul = 6, budget = base - mul;
  const formats = [L("BF16","BF16"), L("FP8","FP8")];
  const devices = [
    {name:L("Device A","设备 A"), scale:1, fast:0.75, pack:1},
    {name:L("Device B","设备 B"), scale:4, fast:3, pack:2}
  ];
  // Count useful GEMM FLOPs and HBM traffic across the SAME layer boundary.
  function point(i, time, bytes) {
    return {label:formats[i], time, intensity:flops / (n * n * bytes), rate:flops / (time * seconds * 1e12)};
  }
  function panel(d, p) {
    const scale = p.tuned ? d.fast : d.scale, pack = p.direct ? 0 : d.pack;
    const overhead = scale + pack, total = mul + overhead;
    const points = [point(0, base, 2 + 2 + 2), point(1, total, 3 + (pack ? 2 : 0) + 1 + 1 + 2)];
    return {name:d.name, bandwidth:3.35, peaks:[989,1979], points, scale, pack, overhead, total,
      note:L(`FP8 takes ${scale} to scale, ${pack} to pack and ${mul} to multiply, or ${total} units in all.`,
        `FP8 缩放用 ${scale}，重排用 ${pack}，乘法用 ${mul}，整层共 ${total} 个时间单位。`)};
  }
  function model(p) {
    const panels = devices.map(d => panel(d,p)), [a,b] = panels;
    const guide = b.overhead > budget ? L("The multiply gets faster on both devices, but the extra work on B costs more than the multiply saves.",
      "两台设备上的乘法都变快了，但 B 的额外开销超过了乘法省下的时间。")
      : b.overhead === budget ? L("With packing gone, scaling alone uses up all the time B saves in the multiply.", "省掉重排后，B 光是缩放就用完了乘法省下的时间。")
      : L("Both devices now spend less on preparation than they save in the multiply.", "两台设备准备数据的开销都低于乘法省下的时间。");
    const result = p.low ? L(`The multiply saves ${budget} units on each device, so after ${a.overhead} units of overhead on A and ${b.overhead} on B, FP8 takes ${a.total} and ${b.total} units against ${base} for BF16.`,
      `乘法都省了 ${budget} 个单位，A 额外花 ${a.overhead}，B 额外花 ${b.overhead}。算上这些开销，FP8 整层分别用 ${a.total} 和 ${b.total} 个单位，BF16 都用 ${base} 个。`)
      : L(`BF16 takes ${base} units on either device, so the ${mul}-unit FP8 multiply leaves ${budget} units for scaling and packing to break even. A needs ${a.overhead} and B needs ${b.overhead}.`,
        `BF16 都用 ${base} 个单位，FP8 乘法用 ${mul} 个，缩放加重排用 ${budget} 个就持平。A 需要 ${a.overhead} 个，B 需要 ${b.overhead} 个。`);
    return {panels, active:+p.low, guide, result, budget};
  }
  return {
    view:"roofline", model, format:"low", x:[128,2048], y:[128,4096],
    lede:L("Would you switch this layer to FP8? The two devices run the same GEMM but spend different amounts of time getting its input ready. Choose a format to follow, then change the FP8 layout or scaling kernel.",
      "这一层该换成 FP8 吗？两台设备跑同一个 GEMM，准备输入花的时间却不同。选一种精度看它的工作点，再试试改 FP8 的布局或缩放 kernel。"),
    head:L("How fast is the whole layer?", "整层到底有多快？"),
    read:L("Each point counts useful GEMM work over the whole layer. The bands show which ceiling limits the selected format. Both axes use a log scale.",
      "每个点用 GEMM 的有效计算量除以整层用时。色带表示所选格式受哪一项峰值限制，两轴都是对数刻度。"),
    controls:[
      {id:"low", label:L("Follow this format","跟踪精度"), value:true, options:formats},
      {id:"direct", label:L("Who packs the FP8 input?","谁来重排 FP8 输入？"), value:false, options:[L("Separate copy","单独拷贝"), L("Producer writes it","上游直接写")]},
      {id:"tuned", label:L("FP8 scaling kernel","FP8 缩放 kernel"), value:false, options:[L("Original","原版"), L("Tuned","优化版")]}
    ],
    questions:[
      {k:L("01 / WHOLE LAYER","01 / 整层计时"), q:L("Which device finishes sooner with FP8?","换成 FP8，哪台设备会更快？"),
       set:{low:true,direct:false,tuned:false},
       predict:{ask:L("The multiply drops from 10 to 6 units. Scaling and packing add 1 + 1 on A and 4 + 2 on B.","乘法从 10 降到 6 个单位。缩放加重排，A 要 1 + 1，B 要 4 + 2。"),
         options:[L("Both","都更快"), L("Only A","只有 A"), L("Only B","只有 B")], answer:1},
       says:L("A finishes in 8 units and B in 12, on opposite sides of the 10-unit baseline.", "原来都是 10 个单位，A 降到 8 个，B 却升到 12 个。"),
       check:m => m.panels[0].total === 8 && m.panels[1].total === 12 && m.panels.every(d => d.points[0].time === 10)},
      {k:L("02 / LAYOUT","02 / 布局"), q:L("Does skipping the copy make FP8 faster on B?","B 省去拷贝就能超过 BF16 吗？"),
       set:{low:true,direct:true,tuned:false},
       predict:{ask:L("The producer writes the packed layout for free. B still needs 4 units to scale and 6 to multiply. How does it compare with 10?", "上游直接写出所需布局，不增加开销。B 还要花 4 个单位缩放、6 个单位做乘法。和原来的 10 个单位比呢？"),
         options:[L("Faster","更快"),L("Slower","更慢"),L("A tie","持平")], answer:2},
       says:L("B breaks even because scaling takes all 4 units the multiply saves.", "B 正好持平，缩放用完了乘法省下的 4 个单位。"),
       check:m => m.panels[1].pack === 0 && m.panels[1].scale === m.budget && m.budget === 4 && m.panels[1].total === 10},
      {k:L("03 / SCALING","03 / 缩放"), q:L("What does tuning the scaling kernel buy on B?","优化缩放 kernel，B 能省多少？"),
       set:{low:true,direct:true,tuned:true},
       predict:{ask:L("With the copy gone, scaling falls from 4 to 3 units. The multiply still takes 6. How long does the layer take?","已经省去拷贝，缩放从 4 个单位降到 3 个，乘法仍用 6 个。整层用多久？"),
         options:[L("9 units","9 个单位"), L("10 units","10 个单位"), L("11 units","11 个单位")], answer:0},
       says:L("With no copy and 3 units of scaling, B beats BF16 by 1 unit.", "免拷贝后，缩放只用 3 个单位，B 比 BF16 快了 1 个单位。"),
       check:m => m.panels[1].pack === 0 && m.panels[1].scale === 3 && m.panels[1].points[0].time - m.panels[1].total === 1}
    ],
    problem:{
      ask:L("B now takes 9 units with direct writes and tuned scaling. Suppose the producer takes 2 extra units to write that layout. Against the original 10, how much does the pair of operations save?",
        "B 用上游直写和优化版缩放，整层只用 9 个单位。如果上游为此多用 2 个单位，和原来的 10 个相比，两道算子合起来省了多少？"),
      answer:L("The producer’s original time is common to both runs, so it cancels. The new path costs 9 + 2 = 11 units against 10. You lose 1 unit even though the layer timer shows a win.",
        "上游原本的耗时两边都有，可以抵消。新方案用 9 + 2 = 11 个单位，比原来的 10 个多花 1 个。只看这一层的计时会以为变快了。")
    },
    how:[
      [L("Read the bend","看拐点"), L("Multiply FLOPs per byte by memory bandwidth to get the sloping limit. It meets the flat compute limit at the ridge. Yellow spans 0.8 to 1.25 times that intensity.", "每字节的 FLOP 数乘以显存带宽，就是斜线上的吞吐上限。它和水平算力上限交在拐点，黄色区间取拐点算术强度的 0.8 到 1.25 倍。")],
      [L("Count every pass","每次访存都要算"), L("BF16 reads two matrices and writes one, or 6 bytes per matrix position. FP8 reads packed weights and inputs and writes BF16, costing 4 bytes. Scaling adds 3 and a separate copy adds 2, so FP8 can move more bytes overall.", "BF16 读两个矩阵写一个，每个位置共 6 字节。FP8 读压好的权重和输入，写 BF16 输出，共 4 字节。缩放另加 3 字节，单独重排再加 2 字节，合起来反而可能搬得更多。")],
      [L("Time the full call","从准备输入开始计时"), L("B needs extra instructions to scale and a copy to pack. Even in the green region those passes take time, so a higher peak alone can’t tell you which layer finishes first.", "B 做缩放需要更多指令，重排还要拷贝。即便工作点落在绿色区域，这些操作也要耗时，所以光看算力峰值判断不了整层谁快。")]
    ],
    fine:L("A and B are fictional, with the talk’s serial timings and the lab’s 25% scaling improvement. Both use NVIDIA’s H100 SXM datasheet as a reference for dense peaks and bandwidth. The points are estimates for a 4,096 × 4,096 square GEMM with 2 × 4,096³ FLOPs. We assume 25 μs per unit, prepacked FP8 weights, negligible scale metadata, no cache reuse between passes and free direct writes. Real measurements should include the producer and check accuracy.",
      "A、B 是虚构设备，沿用讲解中的串行计时和原实验里缩放用时减少 25% 的设定。两图的稠密算力峰值和带宽都参考 NVIDIA H100 SXM 数据手册。工作点按 4,096 阶方阵 GEMM 估算，计算量为 2 × 4,096³ FLOP。假设每单位 25 μs，FP8 权重预先打包，缩放系数的存储忽略不计，各阶段间不复用缓存，上游直写不增加开销。实测要把上游一起计时，还要检查精度。")
  };
})();

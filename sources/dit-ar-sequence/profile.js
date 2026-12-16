/* One attention call on the two ranks in story.js. Keep the model shape fixed
   to isolate the causal mask. Rates and launch costs come from lab.js.
   All dependencies use the same rounded microseconds as the inspector. */
const PROFILE = (() => {
  const ranks = 2, positions = 4096, heads = 24, width = 128, bf16 = 2;
  const local = positions / ranks, split = heads / ranks;
  const peak = 989, utilization = .55, link = 450, efficiency = .8;
  const collective = 30, hop = 15, launch = 10;
  const vector = heads * width * bf16, shard = local * vector;
  const kv = 2 * shard, output = shard * (ranks - 1) / ranks, qkv = 3 * output;
  const wire = (bytes, overhead) => Math.round(overhead + bytes / (link * efficiency * GB) * 1e6);
  const kernel = (pairs, h) => Math.round(launch + 4 * pairs * h * width / (peak * utilization * 1e6));
  const pairs = (n, causal) => causal ? n * (n + 1) / 2 : n * n;
  const us = n => L(`${n} µs`, `${n} µs`);
  const mib = b => L(`${b / MiB} MiB`, `${b / MiB} MiB`);
  const shape = (n,h) => L(`${n} × ${h}`, `${n} × ${h}`);
  const input = shape(local,heads), transposed = shape(positions,split);
  const methods = [L("Ulysses","Ulysses"), L("Ring","Ring")];
  const passes = [L("DiT","DiT"), L("AR prefill","AR prefill")];
  const lane = (g,boxes) => ({label:L(`GPU ${g}`,`GPU ${g}`),boxes});
  const comm = boxes => ({label:L("Comm","通信"), boxes});
  const wait = (t0,t1,name,why) => ({t0,t1,name,why,color:"idle"});
  const math = (t0,t1,name,why,critical) => ({t0,t1,name,why,critical,color:"green"});
  function transfer(t0,t1,ready,bytes,name,why) {
    return {t0,t1,bytes,name,why,color:"orange",dashed:true,critical:t1>ready,
      highlight:t1>ready ? [ready,t1] : null};
  }

  function ulysses(causal) {
    const first = wire(qkv,collective), work = kernel(pairs(positions,causal),split);
    const done = first + work, end = done + wire(output,collective);
    const rows = [];
    for (let g=0; g<ranks; g++) {
      const lo = g*split+1, hi = (g+1)*split;
      rows.push(lane(g,[
        wait(0,first,L(`GPU ${g} waits for QKV`,`卡 ${g} 等 QKV`),
          L(`GPU ${g} needs the other GPU’s positions for heads ${lo}–${hi} before it can start.`,
            `GPU ${g} 要先拿到另一张卡上第 ${lo}–${hi} 个头对应的那段位置，才能开始计算。`)),
        math(first,done,L(`Heads ${lo}–${hi}`,`头 ${lo}–${hi}`),
          L(`GPU ${g} now has all ${positions} positions for heads ${lo}–${hi}. `,
            `GPU ${g} 现在有第 ${lo}–${hi} 个头的全部 ${positions} 个位置。`) +
          (causal ? L("Both GPUs apply the same triangular mask, so they finish together.","两张卡都算同样大小的下三角，同时算完。")
            : L("Every patch attends to every patch in these heads.","每个头里，每个 patch 都能看到所有 patch。")),true),
        wait(done,end,L(`GPU ${g} waits for output`,`卡 ${g} 等输出`),
          L(`GPU ${g} has to collect the remaining heads for its ${local} positions.`,
            `GPU ${g} 还得为自己的 ${local} 个位置收齐其余头的输出。`))
      ]));
    }
    rows.push(comm([
      transfer(0,first,0,qkv,L("QKV all-to-all","QKV all-to-all"),
        L(`Each GPU receives ${mib(output)} of Q and as much again for K and for V. The all-to-all changes positions × heads from ${input} to ${transposed}.`,
          `每张卡收进 Q、K、V 各 ${mib(output)}。这次 all-to-all 把每卡的位置数 × 头数从 ${input} 换成 ${transposed}。`)),
      transfer(done,end,done,output,L("Inverse all-to-all","反向 all-to-all"),
        L(`The reverse all-to-all returns ${mib(output)} of output to each GPU, restoring ${input}. Both head groups must finish first.`,
          `两组头都算完才能反向做 all-to-all。每张卡收回 ${mib(output)} 的输出，恢复成 ${input}。`))
    ]));
    return {rows,end,work,positions,heads:split};
  }

  function ring(causal) {
    const work = kernel(pairs(local,causal),heads), arrive = wire(kv,hop);
    const next = Math.max(work,arrive), remote = kernel(local*local,heads), end = next+remote;
    const rows = [];
    for (let g=0; g<ranks; g++) {
      const skip = causal && g===0, lo = g*local+1, hi = (g+1)*local;
      const boxes = [math(0,work, L(`Local ${g}`,`本地块 ${g}`),
        causal ? L(`Queries ${lo}–${hi} can each see their own position and earlier ones. Only the lower triangle of the local block needs work.`,
          `第 ${lo}–${hi} 个 query 只能看到自己和之前的位置，本地块只算下三角。`)
          : L(`Queries ${lo}–${hi} use local K/V while GPU ${g} sends that same block to its neighbor.`,
            `第 ${lo}–${hi} 个 query 先用本地 K/V，GPU ${g} 同时把这块 K/V 发给邻卡。`),!skip && work>=arrive)];
      if (skip) {
        boxes.push(wait(work,end,L("Future masked","跳过未来块"),
          L(`All keys on GPU ${g+1} come after query ${hi}. This stream has no more work, but the layer waits until ${us(end)} for the other GPU.`,
            `GPU ${g+1} 上的 key 都排在第 ${hi} 个 query 之后。这条 stream 已经算完，整层还得等另一张卡算到 ${us(end)}。`)));
      } else {
        if (work<arrive) boxes.push(wait(work,arrive,L("Wait for K/V","等 K/V"),
          L(`Local attention ends at ${us(work)}, but K/V arrives at ${us(arrive)}. The gap costs ${us(arrive-work)}.`,
            `本地块在 ${us(work)} 算完，K/V 到 ${us(arrive)} 才到，中间空等 ${us(arrive-work)}。`)));
        const src = ranks-1-g;
        boxes.push(math(next,end,L(`K/V from ${src}`,`用卡 ${src} 的 K/V`),
          L(`Queries ${lo}–${hi} stay on GPU ${g}. Each sees all ${local} keys from GPU ${src}. The kernel tracks the maximum score so it can rescale the running sum and weighted values before merging.`,
            `第 ${lo}–${hi} 个 query 留在 GPU ${g}，都能看到 GPU ${src} 的全部 ${local} 个 key。kernel 记录最大分数，把累计的权重和、加权值换到同一尺度再合并。`),true));
      }
      rows.push(lane(g,boxes));
    }
    rows.push(comm([transfer(0,arrive,work,kv,L("K/V hop","传 K/V"),
      (causal ? L("Only the later queries need the other block, so K/V travels from the first GPU to the second. ",
        "只有后半段的 query 需要另一块，K/V 从前一张卡发往后一张卡。")
        : L("Both GPUs exchange K/V at the same time. ","两张卡同时互发 K/V。")) +
      L(`GPU ${ranks-1} receives ${mib(kv)}. Local attention covers ${us(Math.min(work,arrive))} of the ${us(arrive)} transfer.`,
        `GPU ${ranks-1} 收到 ${mib(kv)}。传输共用 ${us(arrive)}，其中 ${us(Math.min(work,arrive))} 和本地计算重叠。`))]));
    return {rows,end,work,arrive,remote,positions:local,heads};
  }

  function trace(p,compare) {
    const a = p.ring ? ring(p.causal) : ulysses(p.causal);
    const transfers = a.rows[ranks].boxes;
    a.received = transfers.reduce((s,b) => s+b.bytes,0);
    a.exposed = transfers.reduce((s,b) => s+(b.highlight ? b.highlight[1]-b.highlight[0] : 0),0);
    a.label = compare==="ring" ? methods[+p.ring] : passes[+p.causal];
    return a;
  }

  function model(p,compare) {
    const traces = [false,true].map(v => trace({...p,[compare]:v},compare));
    const [a,b] = traces;
    let guide,result;
    if (compare==="ring") {
      guide = L(`${passes[+p.causal]} starts with ${local} positions and ${heads} heads per GPU. Ulysses uses two all-to-alls to split by head and then restore the original layout. Ring keeps Q local and passes K/V.`,
        `${passes[+p.causal]} 开始时每张卡有 ${local} 个位置、${heads} 个头。Ulysses 用两次 all-to-all 按头重排，算完再换回来。Ring 把 Q 留在原地，沿环传 K/V。`);
      result = p.causal ? L(`Both GPUs compute for ${us(a.work)} with Ulysses, but the all-to-alls add ${us(a.exposed)}, so prefill takes ${us(a.end)} against ${us(b.end)} with Ring.`,
        `Ulysses 让两张卡各算 ${us(a.work)}，但两次 all-to-all 还要 ${us(a.exposed)}，prefill 共用 ${us(a.end)}。Ring 只用 ${us(b.end)}。`)
        : L(`Each GPU receives ${mib(a.received)} either way, but Ulysses spends ${us(a.exposed)} waiting for the two all-to-alls while Ring hides the entire ${us(b.arrive)} K/V exchange.`,
          `两种切法每张卡都收 ${mib(a.received)}。Ulysses 要等两次 all-to-all，共 ${us(a.exposed)}，Ring 的 K/V 传输用 ${us(b.arrive)}，全部和计算重叠。`);
    } else if (p.ring) {
      guide = L("Ring keeps each GPU’s queries in place. The causal mask cuts local work short, so the later queries have to wait for K/V.",
        "Ring 让 query 留在原卡。因果掩码减少了本地计算，后半段的 query 算完本地块还得等 K/V。");
      result = L(`The K/V hop still takes ${us(b.arrive)}, but local work falls from ${us(a.work)} to ${us(b.work)}, leaving ${us(b.exposed)} of communication exposed in prefill.`,
        `K/V 传输仍要 ${us(b.arrive)}，本地计算却从 ${us(a.work)} 降到 ${us(b.work)}，所以 prefill 有 ${us(b.exposed)} 的通信没能藏住。`);
    } else {
      guide = L(`Ulysses gives both GPUs all ${positions} positions for ${split} heads each. The mask saves the same work on both GPUs.`,
        `Ulysses 让两张卡各拿 ${split} 个头的全部 ${positions} 个位置，因果掩码在两张卡上省掉的计算一样多。`);
      result = L(`The mask shortens attention from ${us(a.work)} to ${us(b.work)}, but both passes still spend ${us(b.exposed)} in all-to-all calls.`,
        `掩码把注意力计算从 ${us(a.work)} 缩到 ${us(b.work)}，两次 all-to-all 加起来仍要 ${us(b.exposed)}。`);
    }
    return {traces,active:+p[compare],guide,result};
  }

  // The kit can fit only a duration in narrow boxes. Keep the tensor shape
  // and receive counters beside the trace, even on a phone.
  function extra(el,{m}) {
    if (el.lastModel===m) return;
    el.lastModel = m;
    const columns = [L("Trace","时间线"),L("Q shape","Q 形状"),L("Rx","接收"),L("Exposed","未重叠")];
    el.innerHTML = `<table>
      <caption class="note" style="text-align:left;padding:8px 0 2px">${L(
        `GPU ${ranks-1} during attention · Q positions × heads, bytes received and time waiting for data`,
        `GPU ${ranks-1} · 计算时 Q 的位置数 × 头数、接收量和等待数据的时间`)}</caption>
      <thead><tr>${columns.map(s=>`<th scope="col">${s}</th>`).join("")}</tr></thead>
      <tbody>${m.traces.map((a,i)=>`<tr class="${i===m.active ? "active" : ""}">
        <th scope="row">${a.label}</th><td>${shape(a.positions,a.heads)}</td>
        <td>${mib(a.received)}</td><td>${us(a.exposed)}</td></tr>`).join("")}</tbody></table>`;
  }

  // Derive the prediction cards from the same boundaries as the timelines.
  const dit = {ring:true,causal:false}, prefill = {ring:true,causal:true};
  const [u,r] = model(dit,"ring").traces, [uc,rc] = model(prefill,"ring").traces;
  const idle = rc.end-rc.work;
  const toyPositions = 8, toyHeads = 4;
  const before = shape(toyPositions/ranks,toyHeads), after = shape(toyPositions,toyHeads/ranks);
  const weights = [3,1], means = [2,10], sum = weights[0]+weights[1];
  const merged = (weights[0]*means[0]+weights[1]*means[1])/sum;
  const average = (means[0]+means[1])/means.length;
  // For decode, send BF16 Q and return a BF16 partial mean plus FP32 logsumexp per head.
  const stats = heads * 4, roundTrip = vector*2 + stats;
  const ticks = 4, span = ticks * niceStep(Math.max(u.end,r.end,uc.end,rc.end)/ticks);
  return {
    view:"lanes",unit:L("µs","µs"),span,ticks,model,extra,
    lede:L("Your GPUs each hold part of a sequence. Which exchange lets attention finish sooner? Switch between Ulysses and Ring, or change full attention in a DiT denoising step to causal attention in AR prefill. The traces compare the last choice you changed.",
      "每张 GPU 只拿到一段序列，怎么交换数据能让注意力更早算完？可以切换 Ulysses 和 Ring，也可以把 DiT 去噪时的全注意力换成 AR prefill 的因果注意力。上下两组时间线只差你刚改的那一项。"),
    head:L("How much time does communication add?","通信让注意力多花了多久？"),
    read:L("Green shows compute and grey shows idle time. The underline follows the critical path. Solid orange marks communication that delays the next step. Pick a block to see why.",
      "绿色是计算，灰色是空等。下划线标出关键路径，橙色实心段是让下一步推迟的通信。点方块看原因。"),
    controls:[
      {id:"ring",label:L("Sequence parallelism","序列并行方式"),value:true,options:methods},
      {id:"causal",label:L("Attention pass","注意力计算"),value:false,options:[L("DiT denoising","DiT 去噪"),passes[1]]}
    ],
    questions:[
      {k:L("01 / TRAFFIC","01 / 传输量"),
       q:L("Which method receives fewer bytes in DiT?","DiT 去噪时，哪种切法收的数据更少？"),
       set:dit,compare:"ring",
       predict:{ask:L(`Each GPU starts with ${mib(shard)} each of Q, K and V. Ulysses exchanges half of each and half the output. Ring exchanges all local K and V. Count one GPU’s incoming bytes.`,
         `每张卡上 Q、K、V 各占 ${mib(shard)}。Ulysses 交换三者各一半，再换回一半输出。Ring 交换本地全部 K 和 V。只算一张卡收到的数据。`),
         options:[methods[0],methods[1],L("Same amount","一样多")],answer:2},
       says:L(`Ulysses receives ${mib(qkv)} of QKV and ${mib(output)} of output. Ring receives ${mib(r.received)} of K/V while it computes, so it finishes in ${us(r.end)} against ${us(u.end)} for Ulysses.`,
         `Ulysses 收到 ${mib(qkv)} 的 QKV 和 ${mib(output)} 的输出。Ring 边算边收 ${mib(r.received)} 的 K/V，用了 ${us(r.end)}，Ulysses 则要 ${us(u.end)}。`),
       check:({traces:[a,b]})=>shard===12*MiB && a.positions===4096 && a.heads===12 &&
         b.positions===2048 && b.heads===24 && a.rows[ranks].boxes[0].bytes===18*MiB &&
         a.rows[ranks].boxes[1].bytes===6*MiB && a.received===b.received && b.received===24*MiB &&
         a.rows[ranks].boxes.length===2 && a.work===200 && a.exposed===129 && b.exposed===0 && b.arrive===85 && b.work===105 && a.end===329 && b.end===210},
      {k:L("02 / OVERLAP","02 / 通信重叠"),
       q:L("How long does Ring wait for K/V in prefill?","做 prefill 时，Ring 要等多久的 K/V？"),
       set:prefill,compare:"causal",
       predict:{ask:L(`The hop takes ${us(rc.arrive)}. GPU ${ranks-1} starts its local block at the same time, but the mask cuts that work from ${us(r.work)} to ${us(rc.work)}.`,
         `传一块要 ${us(rc.arrive)}。GPU ${ranks-1} 同时开始算本地块，掩码让计算从 ${us(r.work)} 缩短到 ${us(rc.work)}。`),
         options:[us(r.exposed),us(rc.exposed),us(rc.arrive)],answer:1},
       says:L(`The hop fits inside ${us(r.work)} of DiT compute. In prefill the GPU waits ${us(rc.exposed)} after ${us(rc.work)} of work, then spends ${us(rc.remote)} on the earlier keys.`,
         `DiT 的本地计算要 ${us(r.work)}，足够盖住传输。prefill 算完 ${us(rc.work)} 后还要等 ${us(rc.exposed)}，再花 ${us(rc.remote)} 算前半段的 key。`),
       check:({traces:[a,b]})=>a.work===105 && a.exposed===0 && a.arrive===85 && b.arrive===85 &&
         b.work===57 && b.exposed===28 && b.remote===105 && b.rows[1].boxes[1].color==="idle" &&
         b.rows[1].boxes[1].t0===57 && b.rows[1].boxes[1].t1===85 &&
         b.rows[ranks].boxes[0].critical && b.rows[1].boxes[2].t0===85 && b.end===190},
      {k:L("03 / LOAD BALANCE","03 / 负载均衡"),
       q:L("Does an even split of the work win prefill?","prefill 把计算分匀，就能更快吗？"),
       set:prefill,compare:"ring",
       predict:{ask:L(`Ulysses gives both GPUs ${us(uc.work)} of work and adds ${us(uc.exposed)} of communication. Ring’s busiest GPU starts its ${us(rc.remote)} remote block at ${us(rc.arrive)}. Which finishes first?`,
         `Ulysses 每张卡算 ${us(uc.work)}，另有 ${us(uc.exposed)} 的通信。Ring 最忙的卡在 ${us(rc.arrive)} 开始算远端块，还要算 ${us(rc.remote)}。谁先结束？`),
         options:[methods[1],methods[0],L("A tie","同时结束")],answer:0},
       says:L(`Ring finishes in ${us(rc.end)} even though the first GPU sits idle for ${us(idle)}. Ulysses balances the work, but its two all-to-alls push the finish to ${us(uc.end)}.`,
         `Ring 的第一张卡虽然闲了 ${us(idle)}，整层也只用 ${us(rc.end)}。Ulysses 分匀了计算，但两次 all-to-all 把结束时间推到 ${us(uc.end)}。`),
       check:({traces:[a,b]})=>a.work===105 && a.exposed===129 && a.end===234 && a.rows[ranks].boxes.length===2 &&
         a.rows.slice(0,ranks).every(row=>row.boxes[1].t1-row.boxes[1].t0===105) &&
         b.arrive===85 && b.remote===105 && b.end===190 && b.rows[0].boxes[1].color==="idle" &&
         b.rows[0].boxes[1].t1-b.rows[0].boxes[1].t0===133 && b.end-b.work===133}
    ],
    problem:{
      ask:L(`Now decode one token after the ${positions}-token prompt. The new query and its own K/V are on the second GPU. Would you fetch the first GPU’s ${mib(kv)} of cached K/V or send it the query and get a partial result back? Count traffic in both directions.`,
        `${positions} 个 token 的 prompt 做完 prefill，现在 decode 一个 token。新 query 和它自己的 K/V 在第二张卡上。是取回第一张卡上 ${mib(kv)} 的 KV cache，还是把 query 发过去，再收回部分结果？算算往返一共传多少。`),
      answer:L(`A single query leaves little work to hide a cache transfer. Sending Q costs ${heads} × ${width} × ${bf16} B = ${fmtB(vector)}. A BF16 partial output costs another ${fmtB(vector)}, plus ${stats} B for one FP32 log-sum-exp per head so the two results can be merged. That’s ${roundTrip} B round trip, so it’s cheaper to send Q to the cache.`,
        `只有一个 query，没多少计算能盖住搬缓存的时间。发送 Q 要 ${heads} × ${width} × ${bf16} B = ${fmtB(vector)}。传回 BF16 部分输出也要 ${fmtB(vector)}，每个头再带一个 FP32 的 log-sum-exp，合计另加 ${stats} B，方便合并两边的结果。往返只传 ${roundTrip} B，把 Q 发过去更省流量。`)
    },
    how:[
      [L("Follow the heads","跟着头看布局"),
       L(`Ulysses needs an even head split. In the talk, each GPU goes from ${before} to ${after} and back. Here ${heads} heads divide evenly across ${ranks} GPUs, so the first all-to-all changes ${input} to ${transposed}. The second returns the output to the GPU that owns each position.`,
         `Ulysses 要求头数能均分。讲解里每张卡从 ${before} 换成 ${after}，再换回来。这里 ${heads} 个头能均分给 ${ranks} 张卡，第一次 all-to-all 把 ${input} 换成 ${transposed}，第二次把输出送回各位置原来所在的卡。`)],
      [L("Follow a query","跟着 query 看合并"),
       L(`Ring leaves Q in place. For the talk’s last query the block means are ${means[0]} and ${means[1]}. On a common softmax scale their weights are ${weights[0]} and ${weights[1]}, so the result is (${weights[0]} × ${means[0]} + ${weights[1]} × ${means[1]}) ÷ ${sum} = ${merged}. Averaging the means would give ${average}.`,
         `Ring 把 Q 留在原地。讲解里最后一个 query 在两块上的均值分别是 ${means[0]} 和 ${means[1]}。换到同一 softmax 尺度后，两块权重是 ${weights[0]} 和 ${weights[1]}，所以结果是 (${weights[0]} × ${means[0]} + ${weights[1]} × ${means[1]}) ÷ ${sum} = ${merged}。直接平均会得到 ${average}。`)],
      [L("Find the last kernel","看谁最后算完"),
       L("Every patch can change at each denoising step, so both GPUs need fresh K/V from each other. In causal prefill, the first GPU can skip the entire future block. The second GPU still needs the past, so its last kernel sets Ring’s finish.",
         "每步去噪都可能改变所有 patch，两张卡都要用对方新算的 K/V。因果 prefill 时，第一张卡可以跳过整块未来位置。第二张卡还得看前面的 token，所以 Ring 要等它的最后一个 kernel 算完。")]
    ],
    fine:L(`These are estimates for one attention forward pass without projections. To isolate the mask, both passes use HunyuanVideo’s ${heads} heads of width ${width}. Following the earlier lab, QKᵀ and PV cost four FLOPs per allowed pair per head dimension. We assume ${Math.round(utilization*100)}% of the NVIDIA H100 SXM datasheet’s ${peak} dense BF16 TFLOPS and ${Math.round(efficiency*100)}% of ${link} GB/s per direction on NVLink. Add ${us(launch)} per kernel, ${us(collective)} per all-to-all and ${us(hop)} per hop, rounding each operation to the nearest microsecond. The schedules follow DeepSpeed-Ulysses and Ring Attention with ideal overlap on separate streams. Decode compares payload bytes only.`,
      `这里只估算一次注意力前向，不含投影。两种计算都用 HunyuanVideo 的 ${heads} 个头，头宽 ${width}，只改掩码。沿用原实验的估算，每个有效配对在每个头的每一维上，QKᵀ 和 PV 共需四次浮点运算。按 NVIDIA H100 SXM 数据手册，BF16 稠密峰值为 ${peak} TFLOPS，这里取 ${Math.round(utilization*100)}%。NVLink 单向 ${link} GB/s，取 ${Math.round(efficiency*100)}%。每个 kernel 另加 ${us(launch)}，每次 all-to-all 加 ${us(collective)}，每跳加 ${us(hop)}，各项四舍五入到微秒。调度参考 DeepSpeed-Ulysses 和 Ring Attention，假设不同 stream 重叠时互不拖慢。decode 只比较传输的数据量。`)
  };
})();

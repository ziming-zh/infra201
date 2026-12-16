/* story.js supplies the simulated prefill times. lab.js supplies the Llama 3.1
   8B shape, causal FLOP estimate, H100 SXM specs and bandwidth efficiency.
   Split heads evenly across two GPUs. Times are wall times, roofs per GPU. */
const PROFILE = (() => {
  const layers = 32, hidden = 4096, kvHeads = 8, headDim = 128;
  const gpus = 2, bandwidth = 3.35, efficiency = .8, peaks = [989, 1979];
  const prompt = 8192, tile = 128, widths = [2, 1];
  const baseline = 100, attention = 20, conversion = 2, kernelGain = 2;
  const formats = [L("BF16", "BF16"), L("FP8", "FP8")];
  const ridge = i => Math.round(peaks[i] / bandwidth);
  const num = n => n.toLocaleString("en-US");
  const size = bytes => bytes >= GiB ? L(`${bytes / GiB} GiB`, `${bytes / GiB} GiB`) : fmtB(bytes);
  const ms = n => L(`${n} ms`, `${n} ms`);
  const us = n => L(`${Math.round(n)} µs`, `${Math.round(n)} µs`);

  function profile(tokens) {
    const scale = tokens / prompt, other = (baseline - attention) * scale;
    const kv = widths.map(b => 2 * layers * kvHeads * headDim * tokens * b);
    const work = attention * scale ** 2, convert = conversion * scale;
    const path = (name, bytes, attn, extra) => ({
      name, bytes, other, attn, extra, total:other + attn + extra
    });
    const base = path(L("BF16", "BF16"), kv[0], work, 0);
    const store = path(L("FP8 storage only", "只用 FP8 存储"), kv[1], work, convert);
    const fast = path(L("FP8 attention", "FP8 attention"), kv[1], work / kernelGain, convert);
    const saved = base.total - fast.total, cut = 100 * saved / base.total;
    const speedup = (base.total / fast.total).toFixed(2);

    // A causal tile reads through its last key. Across tiles the number of
    // full-cache equivalents is (1 + ... + tiles) / tiles, plus one KV write.
    const passes = (tokens / tile + 1) / 2;
    const io = 2 * layers * hidden * tokens * widths[0] + kv[0]; // BF16 Q in, O out, K/V in
    const pairFlops = 4 * layers * hidden;
    function point(i, flops, bytes, seconds, time) {
      return {label:formats[i], intensity:flops / bytes, rate:flops / (gpus * seconds * 1e12), time, bytes};
    }
    const pre = [base, fast].map((r,i) => {
      const elapsed = r.attn + r.extra;
      return point(i, pairFlops * tokens ** 2 / 2, io + (passes + 1) * r.bytes, elapsed / 1000, elapsed);
    });
    // A single decode query scans the resident keys and values once.
    // Isolate that scan from projections, launches and writing the new token.
    const scan = kv.map(bytes => bytes / (gpus * bandwidth * efficiency * 1e12) * 1e6);
    const dec = kv.map((bytes,i) => point(i, pairFlops * tokens, bytes, scan[i] / 1e6, Math.round(scan[i])));
    return {tokens, base, store, fast, saved, cut, speedup, pre, dec, scan, passes};
  }

  function model(p) {
    const data = profile(prompt * (p.long ? 2 : 1));
    const {tokens, base, store, fast, saved, cut, speedup, pre, dec} = data;
    const active = +p.low, focus = p.low ? fast : base;
    const guide = L(`Prefill attention does ${Math.round(pre[active].intensity)} FLOP/B, above the ${formats[active]} ridge of ${ridge(active)}. The decode scan does only ${dec[active].intensity} FLOP/B, so memory bandwidth limits it.`,
      `Prefill 的 attention 每字节做 ${Math.round(pre[active].intensity)} 次浮点运算，超过 ${formats[active]} 的拐点 ${ridge(active)} FLOP/B。decode 读 KV 时每字节只算 ${dec[active].intensity} 次，受显存带宽限制。`);
    const panels = [
      {name:L(`Prefill · ${num(tokens)} tokens · ms`, `Prefill · ${num(tokens)} 个 token · ms`), bandwidth, peaks, points:pre,
       note:L(`FP8 attention and cache writes take ${ms(fast.attn)}. Conversion adds ${ms(fast.extra)}, so this part of prefill takes ${ms(pre[1].time)}.`,
         `FP8 attention 和写 cache 用了 ${ms(fast.attn)}，转换再花 ${ms(fast.extra)}，这部分合计 ${ms(pre[1].time)}。`)},
      {name:L("Decode · one query · µs", "Decode · 单个 query · µs"), bandwidth, peaks, points:dec,
       note:L(`Each GPU reads ${size(focus.bytes / gpus)} of ${formats[active]} KV in about ${us(dec[active].time)}. This times only the scan, so a full decode step takes longer.`,
         `每张卡读 ${size(focus.bytes / gpus)} 的 ${formats[active]} KV 约用 ${us(dec[active].time)}。这里只算读 KV 的时间，完整的 decode 步还要更久。`)}
    ];
    const result = p.low
      ? L(`Both FP8 paths store ${size(fast.bytes)}, but storage alone takes ${ms(store.total)} while FP8 attention cuts prefill from ${ms(base.total)} to ${ms(fast.total)}, saving ${ms(saved)} (${cut}%, or ${speedup}×).`,
          `两条 FP8 路径都存 ${size(fast.bytes)}。只改存储要 ${ms(store.total)}，连 attention 也改用 FP8 才把 prefill 从 ${ms(base.total)} 降到 ${ms(fast.total)}，省了 ${ms(saved)}（${cut}%，加速比 ${speedup}×）。`)
      : L(`BF16 doubles the KV read from ${us(dec[1].time)} to ${us(dec[0].time)}, but only ${ms(base.attn)} of the ${ms(base.total)} prefill goes to attention and cache writes.`,
          `换回 BF16，读 KV 的时间从 ${us(dec[1].time)} 翻倍到 ${us(dec[0].time)}。而 ${ms(base.total)} 的 prefill 里，只有 ${ms(base.attn)} 用在 attention 和写 cache 上。`);
    return {...data, panels, active, guide, result};
  }

  // One static breakdown on a common scale. Keep open rows intact during playback.
  function extra(el, {m}) {
    if (el.profile === m) return;
    el.profile = m;
    const {base, store, fast} = m;
    const parts = [L("Other work", "其余工作"), L("Attention + KV write", "Attention 和写 KV"), L("Conversion", "转换")];
    const colors = ["blue", "green", "orange"];
    const why = [
      L(`Projections, feed-forward layers and the rest take ${ms(base.other)}. They do the same work on all three paths.`,
        `投影、前馈层等工作共用 ${ms(base.other)}，三条路径都要做这些计算。`),
      L(`Storing each value in ${widths[1]} byte instead of ${widths[0]} halves the cache. The kernel still computes attention in BF16, so conversion adds ${ms(store.extra)} to the original ${ms(base.total)}.`,
        `每个数从 ${widths[0]} 字节缩到 ${widths[1]} 字节，cache 就小了一半。kernel 仍用 BF16 算 attention，转换 K、V 又在原来的 ${ms(base.total)} 上多花了 ${ms(store.extra)}。`),
      L(`The kernel quantizes queries too. Cutting attention and writes from ${ms(base.attn)} to ${ms(fast.attn)} saves ${ms(base.attn - fast.attn)} before conversion.`,
        `这条路径连 query 也量化。attention 和写 cache 从 ${ms(base.attn)} 缩短到 ${ms(fast.attn)}，扣除转换开销前省了 ${ms(base.attn - fast.attn)}。`)
    ];
    const width = v => 100 * v / store.total + "%";
    const key = parts.map((s,i) => `<span><i style="display:inline-block;width:10px;height:10px;background:var(--${colors[i]});margin-right:5px"></i>${s}</span>`).join("");
    const rows = [base, store, fast].map((r,i) => {
      const values = [r.other, r.attn, r.extra].filter(Boolean);
      const bars = values.map((v,k) => `<span style="width:${width(v)};background:var(--${colors[k]})"></span>`).join("");
      return `<details style="margin-top:10px"><summary style="color:var(--ink)">
        ${r.name} · ${size(r.bytes)}
        <span style="display:inline-block;float:right;font-variant-numeric:tabular-nums">${values.join(" + ")} = ${ms(r.total)}</span>
        <span aria-hidden="true" style="clear:both;display:flex;height:12px;margin-top:4px;position:relative;background:var(--fill)">${bars}<i style="position:absolute;left:${width(base.total)};top:-2px;bottom:-2px;border-left:1px dashed var(--ink)"></i></span>
      </summary><div class="note">${why[i]}</div></details>`;
    }).join("");
    el.innerHTML = `<div style="border-top:1px solid var(--line-2);margin-top:16px;padding-top:12px;font-size:14px">
      <b>${L("Whole prefill · open a row to inspect it", "整段 prefill · 点开任意一行看用时")}</b>
      <div class="note" style="display:flex;gap:4px 16px;flex-wrap:wrap">${key}</div>${rows}</div>`;
  }

  const short = profile(prompt), long = profile(prompt * 2);
  const {base, store, fast} = short;
  const oppositeSides = m => m.pre.every((pt,i) => pt.intensity > 1.25 * peaks[i] / bandwidth)
    && m.dec.every((pt,i) => pt.intensity < .8 * peaks[i] / bandwidth);
  return {
    view:"roofline", format:"low", model, extra, x:[3,1200], y:[8,4096],
    lede:L("You’ve enabled FP8 KV in vLLM. Did the backend also switch the attention kernel? Follow either format through prefill and decode, then change the prompt length to see how much of prefill the kernel can save.",
      "在 vLLM 里开了 FP8 KV，后端跑的 attention kernel 也换了吗？选一种精度，看它在 prefill 和 decode 的工作点，再改 prompt 长度，看看换 kernel 能给整段 prefill 省多少时间。"),
    head:L("Where does a smaller cache save time?", "cache 变小，时间省在哪儿？"),
    read:L(`These simulated profiles show one of ${gpus} GPUs on log scales. Each point uses the same format for attention and KV. The bands apply to the selected format. The rows below include the storage-only path.`,
      `两张模拟图都取 ${gpus} 张 GPU 中的一张，双轴用对数刻度。图中每个点的 attention 和 KV 精度一致，色带按所选精度划分。下方另列了只改存储的路径。`),
    controls:[
      {id:"low", label:L("Follow attention and KV", "跟踪 attention 和 KV 的精度"), value:true, options:formats},
      {id:"long", label:L("Prompt length", "Prompt 长度"), value:false,
       options:[short,long].map(d => L(`${num(d.tokens)} tokens`, `${num(d.tokens)} 个 token`))}
    ],
    questions:[
      {k:L("01 / BACKEND", "01 / 后端"), q:L(`Which FP8 path beats ${ms(base.total)}?`, `哪条 FP8 路径能跑进 ${ms(base.total)}？`),
       set:{low:true, long:false},
       predict:{ask:L(`Both shrink the cache from ${size(base.bytes)} to ${size(fast.bytes)} and add ${ms(fast.extra)} of conversion. Attention and writes take ${ms(store.attn)} with storage alone or ${ms(fast.attn)} with FP8 attention. The rest takes ${ms(base.other)}.`,
         `两条路径都把 cache 从 ${size(base.bytes)} 压到 ${size(fast.bytes)}，转换都要 ${ms(fast.extra)}。只改存储，attention 和写 cache 仍要 ${ms(store.attn)}，改用 FP8 计算则要 ${ms(fast.attn)}。其余工作占 ${ms(base.other)}。`),
         options:[L("Both","都能"),L("Only FP8 attention","只有 FP8 attention"),L("Neither","都不能")], answer:1},
       says:L(`Storage alone takes ${ms(store.total)}. FP8 attention takes the whole pass down to ${ms(fast.total)}, an ${short.cut}% cut or a speedup of about ${short.speedup}×.`,
         `只改存储要 ${ms(store.total)}，用 FP8 算 attention 才把整段时间降到 ${ms(fast.total)}，耗时减少 ${short.cut}%，加速比约 ${short.speedup}×。`),
       check:m => oppositeSides(m) && m.base.bytes === GiB && m.fast.bytes === 512 * MiB && m.store.bytes === m.fast.bytes
         && m.base.total === 100 && m.base.other === 80 && m.base.attn === 20 && m.store.attn === 20 && m.fast.attn === 10
         && m.store.extra === 2 && m.fast.extra === 2 && m.store.total === 102 && m.fast.total === 92
         && m.pre[0].time === 20 && m.pre[1].time === 12 && m.saved === 8 && m.cut === 8 && m.speedup === "1.09"},
      {k:L("02 / LONGER PROMPT","02 / 加长 prompt"), q:L("How much time does FP8 attention save on a longer prompt?", "prompt 变长后，FP8 attention 能省多久？"),
       set:{low:true, long:true},
       predict:{ask:L(`At ${num(long.tokens)} tokens, attention and writes drop from ${ms(long.base.attn)} to ${ms(long.fast.attn)}. Conversion takes ${ms(long.fast.extra)} and other work stays at ${ms(long.base.other)}.`,
         `prompt 加长到 ${num(long.tokens)} 个 token，attention 和写 cache 从 ${ms(long.base.attn)} 降到 ${ms(long.fast.attn)}。转换要 ${ms(long.fast.extra)}，其余工作仍要 ${ms(long.base.other)}。`),
         options:[long.fast.extra, long.base.attn - long.fast.attn, long.saved].map(ms), answer:2},
       says:L(`Each new query sees all earlier keys, so attention takes a bigger share. Prefill falls from ${ms(long.base.total)} to ${ms(long.fast.total)}, saving ${ms(long.saved)} or ${long.cut}%.`,
         `每个 query 都要看前面的 key，attention 的占比随之上升。prefill 从 ${ms(long.base.total)} 降到 ${ms(long.fast.total)}，省了 ${ms(long.saved)}，耗时减少 ${long.cut}%。`),
       check:m => oppositeSides(m) && m.tokens === 16384 && m.base.attn === 80 && m.fast.attn === 40 && m.fast.extra === 4
         && m.base.other === 160 && m.base.total === 240 && m.fast.total === 204 && m.saved === 36 && m.cut === 15
         && m.base.attn / m.base.total > base.attn / base.total},
      {k:L("03 / DECODE","03 / DECODE"), q:L("Which operation hits the bandwidth limit?", "哪一项受显存带宽限制？"),
       set:{low:false, long:false},
       predict:{ask:L(`The BF16 roof flattens at ${ridge(0)} FLOP/B. Prefill attention does about ${Math.round(short.pre[0].intensity)} FLOP/B and the decode scan does ${short.dec[0].intensity}.`,
         `BF16 的 roofline 到 ${ridge(0)} FLOP/B 就转为水平。prefill 的 attention 约为 ${Math.round(short.pre[0].intensity)} FLOP/B，decode 读 KV 时为 ${short.dec[0].intensity} FLOP/B。`),
         options:[L("Only the decode scan","只有 decode 读 KV"),L("Only prefill attention","只有 prefill 的 attention"),L("Both","两者都是")], answer:0},
       says:L(`The scan stays left of the ridge in both formats. FP8 halves each GPU’s read from ${size(base.bytes / gpus)} to ${size(fast.bytes / gpus)}, so the scan falls from about ${us(short.dec[0].time)} to ${us(short.dec[1].time)}. The rest of decode still has to run.`,
         `两种精度下，decode 读 KV 的工作点都在拐点左侧。换成 FP8，每张卡从读 ${size(base.bytes / gpus)} 减到读 ${size(fast.bytes / gpus)}，用时也从约 ${us(short.dec[0].time)} 降到 ${us(short.dec[1].time)}。decode 的其余计算还得照做。`),
       check:m => oppositeSides(m) && m.active === 0 && ridge(0) === 295 && Math.round(m.pre[0].intensity) === 426
         && m.base.bytes / gpus === 512 * MiB && m.fast.bytes / gpus === 256 * MiB
         && m.dec[0].time === 200 && m.dec[1].time === 100 && m.scan[0] === 2 * m.scan[1]
         && m.dec[0].intensity === 4 && m.dec[1].intensity === 8}
    ],
    how:[
      [L("What bends the roof?", "拐点在哪儿？"), L("Each byte of memory traffic buys more work as you move right. The slope ends where bandwidth times FLOP per byte reaches peak compute. Prefill reuses keys across queries, while decode scans the cache for a single query.",
        "越往右，每搬一个字节能做的计算越多。显存带宽乘以每字节的 FLOP 数，达到算力峰值时就是拐点。prefill 的多个 query 能复用同一批 key，decode 却要为单个 query 读完整份 cache。")],
      [L("Which kernel ran?", "跑的是哪个 kernel？"), L("In vLLM, --kv-cache-dtype fp8 sets the storage format. FlashAttention 3 can also quantize queries and run FP8 attention. Because both paths write the same cache, check the kernel trace to tell them apart.",
        "vLLM 的 --kv-cache-dtype fp8 指定了存储格式。FlashAttention 3 还可以量化 query，用 FP8 算 attention。两条路径写出的 cache 一样大，要看 trace 才能分清跑的是哪个 kernel。")],
      [L("What should you time?", "实测时怎么计时？"), L("Warm up both paths with the same batch and prefix reuse on the same hardware. Time prefill separately from queueing and decode. Check peak memory and answer quality after loading calibrated scales.",
        "两条路径用相同的硬件、batch 和前缀复用比例，预热后单独测 prefill，把排队和 decode 分开。确认校准过的 scale 已加载，再检查显存峰值和回答质量。")]
    ],
    fine:L(`Simulated times from the talk, with no prefix reuse. Doubling the prompt quadruples attention and writes as a group and doubles the other costs. Llama 3.1 8B’s config gives ${layers} layers, width ${num(hidden)} and ${kvHeads} KV heads of width ${headDim}. We split heads evenly across ${gpus} H100 SXMs and use NVIDIA’s dense peaks. We count ${4 * layers * hidden} FLOPs per query and key pair across layers, approximating causal pairs by half the square of the prompt length. Each tile of ${tile} queries reads all KV through its last key. We count BF16 inputs and output plus the cache write, with fused conversion and no scales or padding in the byte count. The decode scan assumes ${efficiency * 100}% of peak bandwidth as in the original lab.`,
      `用时取自讲解中的模拟案例，不复用前缀。假设 prompt 长度翻倍，attention 和写 cache 合计用时变为四倍，其余开销翻倍。按 Llama 3.1 8B 的配置，模型有 ${layers} 层，隐藏维度 ${num(hidden)}，每层有 ${kvHeads} 个 ${headDim} 维 KV 头。各头均分给 ${gpus} 张 H100 SXM，稠密峰值取自 NVIDIA 数据手册。每对 query 和 key 跨层共算 ${4 * layers * hidden} FLOP，因果 attention 的配对数约为 prompt 长度平方的一半。每块 ${tile} 个 query，读到该块最后一个 key 为止。流量还包括 BF16 输入、输出和写 cache，假设融合转换，不计 scale 和填充。decode 读 KV 沿用原实验的假设，带宽取峰值的 ${efficiency * 100}%。`)
  };
})();

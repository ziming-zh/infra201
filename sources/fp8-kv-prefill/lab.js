/* FP8 KV cache and prefill: two servers time the same prompts, live. Built by scripts/lab.py into
   episodes/fp8-kv-prefill/interactive.html; checked headless by scripts/lab_check.py.
   Model: Llama 3.1 8B (config.json on Hugging Face: 32 layers, hidden 4096, FFN 14336, 8 KV heads of size 128).
   GPU: NVIDIA H100 SXM datasheet (989 TFLOPS dense BF16, 1,979 dense FP8, 3.35 TB/s). */
const GPU = { bf16: 989e12, fp8: 1979e12, bw: 3.35e12 * 0.8 };
const LIN = 6.98e9;                  // weights in the projections and the feed-forward layers, used once per new token
const KVB = 2 * 32 * 8 * 128 * 2;    // KV bytes per token in BF16, 128 KiB
const QB = 4096 * 2 * 32;            // query bytes per token across the layers, quantized for FP8 attention
const MM = 0.6, AE = 0.55, AE8 = 0.5, FIX = 0.0015, INKERNEL = 0.05, RESTART = 20, WIN = 60, QCAP = 2000;
const NAME = { bf16: L("BF16", "BF16"), store: L("FP8 storage only", "仅 FP8 存储"), attn: L("FP8 attention", "FP8 注意力") };
const SHORT = { bf16: "BF16", store: L("FP8 store", "FP8 存储"), attn: L("FP8 attn", "FP8 注意力") };
/* one prompt's prefill on one path: P tokens, C of them already cached as a prefix */
function cost(path, P, C) {
  const n = P - C, af = 4 * 32 * 4096 * (n * C + n * n / 2), fp8 = path !== "bf16";
  const other = 2 * LIN * n / (GPU.bf16 * MM) + FIX;
  const a16 = af / (GPU.bf16 * AE), attn = path === "attn" ? af / (GPU.fp8 * AE8) : a16;
  const write = n * KVB * (fp8 ? 1.5 : 2) / GPU.bw;   // read K and V once, write them back at 2 bytes or 1 byte a number
  const conv = path === "store" ? INKERNEL * a16 : path === "attn" ? 32 * 3e-6 + 1.5 * n * QB / GPU.bw : 0;
  return { n, C, other, attn: attn + write, conv, total: other + attn + write + conv, kv: P * KVB / (fp8 ? 2 : 1), share: (a16 + n * KVB * 2 / GPU.bw) / (other + a16 + n * KVB * 2 / GPU.bw) };
}
const nominal = (p, path) => cost(path, p.prompt, Math.round(p.prompt * p.prefix));
const ms = s => s < 0.1 ? (s * 1000).toFixed(1) + " ms" : fmtN(Math.round(s * 1000)) + " ms";
const tok = v => v >= 1024 ? (v / 1024 >= 10 ? Math.round(v / 1024) : +(v / 1024).toFixed(1)) + "k" : String(v);
const pc = x => (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0) + "%";

function makeSim(p0) {
  const R = makeRng(p0.seed);
  const srv = path => ({ path, q: [], cur: null, end: 0, mode: "up", readyAt: 0, epoch: 0, done: [] });
  const S = { t: 0, goal: 0, p: p0, A: srv("bf16"), B: srv(p0.path), next: expo(R, p0.rate), id: 0, pairs: [], drop: 0, qh: [], prevGain: null };
  function begin(X) {
    if (X.cur || X.mode !== "up" || !X.q.length) return;
    const r = X.q.shift(); X.cur = { r, start: S.t, c: cost(X.path, r.P, r.C) }; X.end = S.t + X.cur.c.total;
  }
  function arrive() {
    const P = Math.max(64, Math.round(S.p.prompt * (0.75 + 0.5 * R()))), r = { id: S.id++, arr: S.next, P, C: Math.round(P * S.p.prefix) };
    if (S.A.q.length + S.B.q.length >= QCAP) S.drop++;
    else { S.A.q.push(r); begin(S.A); if (S.B.mode === "up") { r.ep = S.B.epoch; S.B.q.push(r); begin(S.B); } }   // the test sends the same prompt to both
    S.next += expo(R, S.p.rate);
  }
  function finish(X, key) {
    const { r, start, c } = X.cur, rec = { t: S.t, ttft: S.t - r.arr, pre: S.t - start, c, P: r.P, C: r.C, id: r.id };
    r[key] = rec; X.done.push(rec); X.cur = null;
    if (r.a && r.b && r.ep === S.B.epoch) S.pairs.push({ t: S.t, a: r.a, b: r.b });
    begin(X);
  }
  return {
    get t() { return S.t; },
    advance(sec) {
      S.goal += sec; const target = S.goal, A = S.A, B = S.B;
      for (let k = 0; k < 20000; k++) {
        const ea = A.cur ? A.end : Infinity, eb = B.cur ? B.end : Infinity, er = B.mode === "restart" ? B.readyAt : Infinity;
        const next = Math.min(S.next, ea, eb, er);
        if (next > target) break;
        S.t = next;
        if (next === er) { B.mode = "up"; B.path = S.p.path; }
        else if (next === ea) finish(A, "a");
        else if (next === eb) finish(B, "b");
        else arrive();
      }
      S.t = target;
      const cut = S.t - 120;
      for (const X of [A, B]) while (X.done.length && (X.done[0].t < cut || X.done.length > 3000)) X.done.shift();
      while (S.pairs.length && (S.pairs[0].t < cut || S.pairs.length > 3000)) S.pairs.shift();
      S.qh.push([S.t, A.q.length + B.q.length]); while (S.qh.length && S.qh[0][0] < S.t - 30) S.qh.shift();
    },
    set(p, id) {
      const v = this.view(); S.prevGain = v.n ? v.gain : null; S.prevTtft = v.n ? v.ttftGain : null;
      S.p = p;
      if (id === "rate") S.next = S.t + expo(R, p.rate);
      if (id === "path") {   // a launch flag: your server restarts, and the test skips it until it’s back
        const B = S.B; B.epoch++; B.mode = "restart"; B.readyAt = S.t + RESTART; B.cur = null; B.q = [];
      }
    },
    view() {
      const A = S.A, B = S.B, from = S.t - WIN, own = X => X.done.filter(r => r.t >= from);
      const pr = S.pairs.filter(x => x.t >= from && x.b.c && true), n = pr.length;
      const a = own(A), med = (xs, f) => xs.length ? pct(xs.map(f), .5) : NaN;
      const gain = n ? pct(pr.map(x => 1 - x.b.pre / x.a.pre), .5) : NaN;
      const tA = med(pr, x => x.a.ttft), tB = med(pr, x => x.b.ttft);
      const sum = k => n ? pr.reduce((s, x) => s + x.b.c[k], 0) / n : 0, sumA = k => n ? pr.reduce((s, x) => s + x.a.c[k], 0) / n : 0;
      const q = A.q.length + B.q.length, known = S.qh.length && S.t - S.qh[0][0] >= 20;
      const growing = q >= QCAP * .9 || (q > 60 && known && q > S.qh[0][1] + 30);
      return { S, n, gain, ttftGain: n ? 1 - tB / tA : NaN, preA: med(a, r => r.pre), ttftA: med(a, r => r.ttft), preB: med(pr, x => x.b.pre), ttftB: tB,
        share: n ? pct(pr.map(x => x.a.c.share), .5) : nominal(S.p, "bf16").share, seg: { other: sum("other"), attn: sum("attn"), conv: sum("conv") }, segA: { other: sumA("other"), attn: sumA("attn") },
        kvB: n ? sum("kv") : nominal(S.p, B.path).kv, kvA: n ? sumA("kv") : nominal(S.p, "bf16").kv, restart: B.mode === "restart", path: B.path, q, qB: B.q.length, growing };
    }
  };
}

const LAB = {
  makeSim,
  lede: L("Does an FP8 KV cache make prefill twice as fast? Two H100 servers run Llama 3.1 8B on the same prompts, the baseline with a BF16 cache and yours with the path you pick, and each prompt asks for a single token, so the time is prefill. FP8 halves the bytes of the cache, but it can only speed up the part of prefill that touches the cache. Pick a question below or change anything on the left, and every change is marked on the curve.",
    "FP8 KV cache 能让 prefill 快一倍吗？两台 H100 服务器跑 Llama 3.1 8B，处理同一批提示。基线用 BF16 cache，你的服务器用你选的路径；每条提示只要一个 token，所以测到的就是 prefill 时间。FP8 让 cache 的字节数减半，但它只能加速 prefill 里碰到 cache 的那一部分。选下面一个问题，或者随意改左边的设置，每次改动都会标在曲线上。"),
  start: L("<b>Start anywhere.</b> Pick a question above, or switch your KV cache on the left and compare the blue line with the dashed one.", "<b>从哪里开始都行。</b>选上面一个问题，或者在左边切换你的 KV cache，对比蓝线和虚线。"),
  flowTitle: L("THE WHOLE JOB · PREFILL ON TWO H100S, SAME PROMPTS", "整个任务 · 两张 H100 做 prefill，提示相同"),
  enter: "ctx",
  speed: 4,
  settle: 8,
  controls: [
    { id: "path", type: "select", label: L("Your KV cache", "你的 KV cache"), short: L("your KV cache", "你的 KV cache"), value: "attn",
      options: [["bf16", L("BF16, same as the baseline", "BF16，和基线相同")], ["store", L("FP8, storage only", "FP8，只改存储")], ["attn", L("FP8, attention in FP8", "FP8，注意力也用 FP8")]],
      hint: p => (p.path === "attn" ? L("--kv-cache-dtype fp8 with FlashAttention 3, which quantizes the queries too and computes attention in FP8. ", "--kv-cache-dtype fp8 加 FlashAttention 3，query 也量化，注意力用 FP8 计算。")
        : p.path === "store" ? L("--kv-cache-dtype fp8 with a backend that converts K and V back to BF16 inside attention. ", "--kv-cache-dtype fp8 加一个在注意力内部把 K、V 转回 BF16 的后端。") : "")
        + L("It’s a launch flag, so a change restarts your server for 20 s.", "这是启动参数，改它会让你的服务器重启 20 秒。") },
    { id: "prompt", type: "range", label: L("Prompt length", "提示长度"), short: L("the prompt length", "提示长度"), value: 8192, steps: [256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072], fmt: v => tok(v) + L(" tokens", " token"),
      hint: p => L(`Each prompt varies by up to a quarter either way. In BF16 its cache takes ${fmtB(p.prompt * KVB)}.`, `每条提示的长度在这个值上下浮动四分之一以内。BF16 下它的 cache 占 ${fmtB(p.prompt * KVB)}。`) },
    { id: "prefix", type: "seg", label: L("Prompt already cached", "已缓存的前缀"), short: L("the cached prefix", "已缓存的前缀"), value: 0, options: [[0, L("none", "无")], [0.5, L("half", "一半")], [0.9, "90%"]],
      hint: () => L("Both servers reuse the same share of each prompt from their prefix cache, so the test stays fair.", "两台服务器从前缀缓存里复用的比例相同，对比才公平。") },
    { id: "rate", type: "range", label: L("Prompts per second", "每秒提示数"), short: L("the arrival rate", "到达速率"), value: 1, steps: [0.05, 0.1, 0.2, 0.5, 1, 2, 3, 4, 5, 6, 8], fmt: v => v + L(" /s", " 条/秒"),
      hint: p => { const c = nominal(p, "bf16").total; return L(`The BF16 server is busy about ${Math.min(100, Math.round(p.rate * c * 100))}% of the time. A new rate applies at once.`, `BF16 服务器大约 ${Math.min(100, Math.round(p.rate * c * 100))}% 的时间在忙。新的速率立即生效。`); } }],
  questions: [
    { k: L("TWICE AS FAST?", "快一倍？"), q: L("The cache is half the size. Is prefill twice as fast?", "cache 小了一半，prefill 就快一倍吗？"),
      set: { path: "attn", prompt: 8192, prefix: 0, rate: 1 }, speed: 4,
      try: L("Your server stores the cache in FP8 and computes attention in FP8, and the baseline runs BF16 on the same prompts. Compare the cache per prompt with the prefill time, then switch your KV cache to FP8 storage only and watch again after the restart.",
        "你的服务器用 FP8 存 cache，注意力也用 FP8 算；基线在同一批提示上跑 BF16。对比每条提示的 cache 大小和 prefill 时间，再把你的 KV cache 切到“只改存储”，等重启完再看一遍。"),
      ans: p => { const b = nominal(p, "bf16"), a = nominal(p, "attn"), s = nominal(p, "store"), g = 1 - a.total / b.total, gs = 1 - s.total / b.total;
        return L(`Both FP8 paths cut the cache per prompt from ${fmtB(b.kv)} to ${fmtB(a.kv)}. But prefill spends ${ms(b.other)} of its ${ms(b.total)} on the projections and the feed-forward layers, which never touch the cache, and only ${ms(b.attn)} on attention and the cache writes, ${pc(b.share)} of the pass. FP8 attention brings that part down to ${ms(a.attn)}, and quantizing the queries adds ${ms(a.conv)}, so prefill takes ${ms(a.total)}, ${pc(g)} ${g >= 0 ? "faster" : "slower"}, not twice as fast. Storage only keeps attention in BF16 and converts the cache back inside the kernel, which adds ${ms(s.conv)}, so it saves nothing and comes out ${pc(Math.abs(gs))} ${gs >= 0 ? "faster" : "slower"}. The same cache size gives different times, so check which kernel ran, and measure how much of the phase the smaller format touches, because the rest of the time stays the same.`,
          `两条 FP8 路径都把每条提示的 cache 从 ${fmtB(b.kv)} 降到 ${fmtB(a.kv)}。可 prefill 的 ${ms(b.total)} 里，有 ${ms(b.other)} 花在投影和前馈层上，这些根本不碰 cache；注意力加写 cache 只占 ${ms(b.attn)}，是整段的 ${pc(b.share)}。FP8 注意力把这部分压到 ${ms(a.attn)}，量化 query 又多花 ${ms(a.conv)}，prefill 用时 ${ms(a.total)}，${g >= 0 ? "快了" : "慢了"} ${pc(Math.abs(g))}，远不是快一倍。只改存储时注意力还是 BF16，要在 kernel 里把 cache 转回去，多花 ${ms(s.conv)}，什么也没省下，反而${gs >= 0 ? "快了" : "慢了"} ${pc(Math.abs(gs))}。同样大小的 cache 可以对应不同的时间，所以要查清实际跑的是哪个 kernel，再量一量更小的格式碰到了这个阶段的多少，因为其余的时间一点没变。`); },
      checks: [{ run: 40, expect: v => Math.abs(v.kvB / v.kvA - 0.5) < 0.01 && v.gain > 0.03 && v.gain < 0.09, says: "FP8 attention halves the cache and makes prefill only about 6% faster",
        then: { set: { path: "store" }, run: 60, expect: v => Math.abs(v.kvB / v.kvA - 0.5) < 0.01 && v.gain < 0 && v.gain > -0.02, says: "storage only halves the cache too and makes prefill slightly slower" } }] },
    { k: L("LONGER PROMPTS", "提示变长"), q: L("Which prompts does FP8 attention speed up the most?", "FP8 注意力最能加速哪种提示？"),
      set: { path: "attn", prompt: 1024, prefix: 0, rate: 0.2 }, speed: 4,
      try: L("With 1k-token prompts FP8 attention saves almost nothing. Raise the prompt length to 32k tokens and watch the green parts of the bars in the close-up, then cache 90% of each prompt as a prefix.",
        "提示只有 1k 个 token 时，FP8 注意力几乎什么都省不下。把提示长度调到 32k，看放大图里绿色那段，再把每条提示的 90% 设成已缓存的前缀。"),
      ans: p => { const k1 = { prompt: 1024, prefix: 0 }, k2 = { prompt: 32768, prefix: 0 }, k3 = { prompt: 32768, prefix: 0.9 };
        const g = q => { const b = nominal(q, "bf16"), a = nominal(q, "attn"); return [b, a, 1 - a.total / b.total]; };
        const [b1, , g1] = g(k1), [b2, , g2] = g(k2), [b3, , g3] = g(k3);
        return L(`Each new token costs the same projections and feed-forward work, but its attention has to look at every token before it, so attention grows with the square of the prompt. At 1k tokens it’s ${pc(b1.share)} of prefill, and the queries’ quantization costs about as much as FP8 saves, so prefill comes out ${Math.abs(g1) < 0.005 ? "no faster at all" : pc(Math.abs(g1)) + (g1 >= 0 ? " faster" : " slower")}. At 32k it’s ${pc(b2.share)}, so prefill gets ${pc(g2)} faster. With 90% of the prompt cached, only the last tenth goes through the projections, but its attention still covers the whole prompt, so attention is ${pc(b3.share)} and prefill gets ${pc(g3)} faster. The gain follows attention’s share of the time, never the halved cache.`,
          `每个新 token 的投影和前馈计算量都一样，可它的注意力要看前面所有的 token，所以注意力随提示长度的平方增长。1k 个 token 时注意力只占 prefill 的 ${pc(b1.share)}，量化 query 花的时间和 FP8 省下的差不多，prefill ${Math.abs(g1) < 0.005 ? "一点也没快" : (g1 >= 0 ? "快了 " : "慢了 ") + pc(Math.abs(g1))}。32k 时它占 ${pc(b2.share)}，prefill 快了 ${pc(g2)}。前缀缓存了 90% 时，只有最后十分之一要过投影层，但它的注意力仍然要看整条提示，注意力占到 ${pc(b3.share)}，prefill 快了 ${pc(g3)}。省下多少，跟的是注意力占时间的比例，而不是减半的 cache。`); },
      checks: [{ run: 40, expect: v => Math.abs(v.gain) < 0.01, says: "with 1k-token prompts FP8 attention changes prefill by under 1%",
        then: { set: { prompt: 32768 }, run: 60, expect: v => v.gain > 0.14 && v.gain < 0.22, says: "with 32k-token prompts prefill gets about 18% faster",
          then: { set: { prefix: 0.9 }, run: 60, expect: v => v.gain > 0.2 && v.gain > v.S.prevGain + 0.03, says: "with 90% of each prompt cached the gain grows past 20%" } } }] },
    { k: L("TIME PREFILL ALONE", "单独计时 prefill"), q: L("The first token comes much sooner. Is prefill that much faster?", "首 token 来得早多了，prefill 就快了这么多吗？"),
      set: { path: "attn", prompt: 8192, prefix: 0, rate: 4 }, speed: 4,
      try: L("At 4 prompts a second the BF16 server is busy about nine tenths of the time. Compare the first-token lines on the right axis with the prefill lines on the left, then lower the rate to 1 prompt a second.",
        "每秒 4 条提示时，BF16 服务器大约九成时间都在忙。对比右轴上的首 token 曲线和左轴上的 prefill 曲线，再把速率降到每秒 1 条。"),
      ans: (p, v) => { const b = nominal(p, "bf16"), a = nominal(p, "attn"), g = 1 - a.total / b.total, ub = Math.min(1, 4 * b.total), ua = Math.min(1, 4 * a.total), live = v && v.n && v.S.prevTtft != null;
        return L(`Prefill itself got ${pc(g)} faster. At 4 prompts a second that’s enough to take the GPU from ${Math.round(ub * 100)}% busy to ${Math.round(ua * 100)}%, and a queue that’s nearly full shrinks much faster than the work, so the first token came ${live ? pc(v.S.prevTtft) : "far more than that"} sooner. At 1 prompt a second the queue is almost empty, and the first token gains ${live ? pc(v.ttftGain) + ", about" : "about"} what prefill gains. So time prefill on its own, with the same prompts on both paths and no queue, and report the queue’s effect separately.`,
          `prefill 本身快了 ${pc(g)}。每秒 4 条时，这点差别让 GPU 的繁忙比例从 ${Math.round(ub * 100)}% 降到 ${Math.round(ua * 100)}%，而一个快满的队列缩短得比工作量快得多，所以首 token 早到了 ${live ? pc(v.S.prevTtft) : "远不止这么多"}。每秒 1 条时队列几乎是空的，首 token 省下的${live ? `是 ${pc(v.ttftGain)}，` : ""}和 prefill 差不多。所以要单独给 prefill 计时：两条路径用同样的提示、不排队，队列的影响另外报告。`); },
      checks: [{ run: 90, expect: v => v.ttftGain > 0.15 && v.ttftGain > 2.5 * v.gain && v.gain < 0.08, says: "under load the first token gains over 2.5 times what prefill gains, which is about 6%",
        then: { set: { rate: 1 }, run: 90, expect: v => v.ttftGain < 0.12 && v.ttftGain < 2 * v.gain, says: "at 1 prompt a second the first token gains about what prefill gains" } }] }],

  probe: v => ({ pre: Math.round(v.preB * 1000), base: Math.round(v.preA * 1000), gain: pc(v.gain || 0), ttft: Math.round(v.ttftB * 1000), ttftBase: Math.round(v.ttftA * 1000), ttftGain: pc(v.ttftGain || 0),
    share: pc(v.share), kv: fmtB(v.kvB), kvBase: fmtB(v.kvA), n: v.n, queue: v.q }),
  flow(v, p) {
    const S = v.S, B = S.B, last = S.pairs.slice(-8);
    const col = x => { const g = 1 - x.b.pre / x.a.pre; return g > 0.005 ? 2 : g < -0.005 ? 1 : 0; };
    const out = v.n ? (Math.abs(v.gain) < 0.005 ? L("same time", "时间相同") : v.gain > 0 ? L(`${pc(v.gain)} faster`, `快 ${pc(v.gain)}`) : L(`${pc(-v.gain)} slower`, `慢 ${pc(-v.gain)}`)) : "—";
    return {
      ctx: { text: tok(p.prompt) + L(" tokens", " token") + "\n" + (p.prefix ? L(`${p.prefix * 100}% cached`, `缓存 ${p.prefix * 100}%`) : L("no cache hit", "无缓存命中")) },
      sched: { dots: B.q.slice(0, 40).map(r => [r.id, 0]), count: B.q.length },
      prefill: v.restart ? { text: L("restarting", "重启中") } : { dots: B.cur ? [[B.cur.r.id, 0]] : [], text: "\n\n" + SHORT[B.path] },
      kv: { gauge: v.kvB / v.kvA, gaugeLabel: fmtB(nominal(p, v.restart ? p.path : B.path).kv) },
      decode: { text: L("1 token,\nnot timed", "只要 1 个\ntoken，不计时") },
      out: { dots: last.map(x => [x.b.id, col(x)]), text: "\n\n" + out }
    };
  },
  verdict(v, p) {
    if (v.restart) return { head: L("Restarting your server", "你的服务器重启中"), cls: "warn", hot: "prefill",
      text: L("The KV cache format is a launch flag, so your server reloads the model for 20 s while the baseline keeps running.", "KV cache 格式是启动参数，你的服务器要花 20 秒重新加载模型，基线照常运行。") };
    if (v.growing) return { head: L("Falling behind", "跟不上了"), cls: "bad", hot: "sched",
      text: L("Prompts arrive faster than a GPU can prefill them, so the queue grows and first tokens come later and later.", "提示来得比 GPU 做 prefill 快，队列越排越长，首 token 越来越晚。") };
    if (v.n < 5) return { head: L("Timing prompts", "正在计时"), cls: "warn", text: L("Both servers are still running the first prompts.", "两台服务器还在跑头几条提示。") };
    if (v.path === "bf16") return { head: L("Same as the baseline", "和基线一样"), cls: "good", hot: "kv",
      text: L("Both servers store BF16 and compute in BF16, so they take the same time on the same prompts.", "两台服务器都用 BF16 存、用 BF16 算，同样的提示用时相同。") };
    if (v.path === "store") return { head: L("Half the cache, no faster", "cache 减半，速度没变"), cls: "warn", hot: "prefill",
      text: L(`The cache halves but attention still runs in BF16, so converting K and V back costs ${ms(v.seg.conv)} and prefill comes out ${pc(Math.abs(v.gain))} ${v.gain >= 0 ? "faster" : "slower"}.`, `cache 减半了，注意力却还是 BF16，把 K、V 转回去要花 ${ms(v.seg.conv)}，prefill ${v.gain >= 0 ? "快了" : "慢了"} ${pc(Math.abs(v.gain))}。`) };
    if (v.ttftGain > 0.12 && v.ttftGain > 2 * v.gain) return { head: L("The queue magnifies the gain", "队列放大了收益"), cls: "warn", hot: "sched",
      text: L(`Prefill is only ${pc(v.gain)} faster, but the GPU was nearly full, so the wait in the queue shrank much more and the first token comes ${pc(v.ttftGain)} sooner.`, `prefill 只快了 ${pc(v.gain)}，可 GPU 几乎满载，排队时间缩短得多得多，首 token 早到了 ${pc(v.ttftGain)}。`) };
    if (v.gain < 0.01) return { head: L("Conversion eats the gain", "转换吃掉了收益"), cls: "warn", hot: "prefill",
      text: L(`Attention is only ${pc(v.share)} of a prefill this short, so quantizing the queries costs about as much as FP8 attention saves.`, `这么短的 prefill 里注意力只占 ${pc(v.share)}，量化 query 的开销和 FP8 注意力省下的差不多。`) };
    return { head: L("Attention got faster, the rest didn’t", "注意力快了，其余没变"), cls: "good", hot: "prefill",
      text: L(`Attention was ${pc(v.share)} of the BF16 prefill and FP8 runs it about 1.8 times as fast, so prefill gets ${pc(v.gain)} faster while the cache halves.`, `注意力占 BF16 prefill 的 ${pc(v.share)}，FP8 把它提速约 1.8 倍，于是 prefill 快了 ${pc(v.gain)}，cache 减半。`) };
  },
  metrics(v, p) {
    const NA = "—", ok = v.n > 0;
    return [
      [L("Prefill time, median", "prefill 用时，中位数"), ok ? ms(v.preB) : NA, isFinite(v.preA) ? L(`BF16 baseline ${ms(v.preA)}`, `BF16 基线 ${ms(v.preA)}`) : L("baseline still timing", "基线还在计时")],
      [L("Prefill time saved", "prefill 省下的时间"), ok ? pc(v.gain) : NA, L(`attention was ${pc(v.share)} of BF16 prefill`, `注意力占 BF16 prefill 的 ${pc(v.share)}`)],
      [L("KV cache per prompt", "每条提示的 KV cache"), fmtB(v.kvB), L(`BF16 baseline ${fmtB(v.kvA)}`, `BF16 基线 ${fmtB(v.kvA)}`)],
      [L("First token, median", "首 token，中位数"), ok ? ms(v.ttftB) : NA, isFinite(v.ttftA) ? L(`baseline ${ms(v.ttftA)}, queue included`, `基线 ${ms(v.ttftA)}，含排队`) : L("queue included", "含排队")]];
  },
  formula(p, v) {
    const path = v.restart ? p.path : v.path, b = nominal(p, "bf16"), y = nominal(p, path), g = 1 - y.total / b.total;
    return L(`per prompt: ${tok(b.n)} new tokens through the model, ${tok(b.C)} cached
BF16: ${ms(b.other)} other work + ${ms(b.attn)} attention and cache writes = ${ms(b.total)}
${NAME[path]}: ${ms(y.other)} + ${ms(y.attn)} + ${ms(y.conv)} conversion = ${ms(y.total)} · ${Math.abs(g) < 0.0005 ? "same time" : pc(Math.abs(g)) + (g >= 0 ? " faster" : " slower")}
KV cache = ${tok(p.prompt)} tokens × ${path === "bf16" ? "128" : "64"} KiB = ${fmtB(y.kv)}`,
      `每条提示：${tok(b.n)} 个新 token 过模型，${tok(b.C)} 个已缓存
BF16：其余工作 ${ms(b.other)} + 注意力与写 cache ${ms(b.attn)} = ${ms(b.total)}
${NAME[path]}：${ms(y.other)} + ${ms(y.attn)} + 转换 ${ms(y.conv)} = ${ms(y.total)} · ${Math.abs(g) < 0.0005 ? "时间相同" : (g >= 0 ? "快 " : "慢 ") + pc(Math.abs(g))}
KV cache = ${tok(p.prompt)} 个 token × ${path === "bf16" ? "128" : "64"} KiB = ${fmtB(y.kv)}`);
  },
  chart: {
    title: L("PREFILL AND FIRST-TOKEN TIME, MEDIAN OF THE LAST 60 SECONDS, IN MILLISECONDS", "prefill 与首 token 用时，最近 60 秒的中位数，单位毫秒"), every: 0.5, span: 120, min: 50,
    series: [
      { key: "pa", label: L("prefill, BF16 baseline", "prefill，BF16 基线"), color: "ink-3", dash: true },
      { key: "pb", label: L("prefill, your server", "prefill，你的服务器"), color: "blue" },
      { key: "ta", label: L("first token, baseline", "首 token，基线"), color: "orange", dash: true, axis: "right" },
      { key: "tb", label: L("first token, your server", "首 token，你的服务器"), color: "orange", axis: "right" }],
    sample: v => ({ pa: v.preA * 1000, pb: v.n ? v.preB * 1000 : undefined, ta: v.ttftA * 1000, tb: v.n ? v.ttftB * 1000 : undefined })
  },
  zoom: {
    height: 220,
    caption: () => L("ZOOM INTO THE LAST FOUR PROMPTS · THE SAME PROMPT ON BOTH SERVERS", "放大最近四条提示 · 同一条提示在两台服务器上"),
    note: () => L("dashed line = where BF16 ended", "虚线 = BF16 结束的位置"),
    legend: [["blue", L("other work", "其余工作")], ["green", L("attention and cache writes", "注意力与写 cache")], ["orange", L("conversion", "转换")]],
    draw(g, w, h, C, v, p, K) {
      const S = v.S, small = w < 500, fs = small ? 9.5 : 10.5, padL = small ? 58 : 82, padR = small ? 52 : 64, W = w - padL - padR;
      const rows = S.pairs.slice(-4);
      g.font = `500 ${fs}px ui-monospace,Menlo,monospace`;
      if (!rows.length) { g.fillStyle = C.ink3; g.textAlign = "center"; g.fillText(K.clip(g, L("Waiting for both servers to finish a prompt", "等两台服务器各做完一条提示"), w - 20), w / 2, h / 2); }
      let hi = 1e-6; for (const x of rows) hi = Math.max(hi, x.a.pre, x.b.pre);
      const X = s => padL + W * s / hi, rowH = (h - 8) / 4, bh = Math.min(16, rowH * 0.3);
      rows.forEach((x, i) => {
        const y0 = 4 + i * rowH, gl = 1 - x.b.pre / x.a.pre;
        g.fillStyle = C.ink; g.textAlign = "left"; g.font = `700 ${fs}px Inter,system-ui,sans-serif`;
        const head = tok(x.a.P) + L(" tokens", " token") + (x.a.C ? L(`, ${tok(x.a.C)} cached`, `，${tok(x.a.C)} 已缓存`) : "") + " · " + (Math.abs(gl) < 0.005 ? L("same time", "时间相同") : gl > 0 ? L(`${pc(gl)} faster`, `快 ${pc(gl)}`) : L(`${pc(-gl)} slower`, `慢 ${pc(-gl)}`));
        g.fillText(K.clip(g, head, w - 8), 4, y0 + fs + 1);
        g.font = `500 ${fs}px ui-monospace,Menlo,monospace`;
        [[x.a, "BF16"], [x.b, SHORT[S.B.path]]].forEach(([r, lab], j) => {
          const yy = y0 + fs + 6 + j * (bh + 3), c = r.c;
          let at = 0; for (const [d, cl] of [[c.other, C.blue], [c.attn, C.green], [c.conv, C.orange]]) { if (d > 0) { g.fillStyle = cl; g.fillRect(X(at), yy, Math.max(1, X(at + d) - X(at)), bh); } at += d; }
          g.fillStyle = C.ink3; g.textAlign = "right"; g.fillText(K.clip(g, lab, padL - 6), padL - 5, yy + bh - 3);
          g.fillStyle = C.ink; g.textAlign = "left"; g.fillText(ms(r.pre), X(r.pre) + 4, yy + bh - 3);
        });
        const xa = X(x.a.pre); g.strokeStyle = C.ink; g.lineWidth = 1; g.setLineDash([3, 3]);
        g.beginPath(); g.moveTo(xa, y0 + fs + 4); g.lineTo(xa, y0 + fs + 8 + 2 * bh + 3); g.stroke(); g.setLineDash([]);
      });
      if (v.restart) {
        const t = L("Your server is restarting with the new KV cache format", "你的服务器正在用新的 KV cache 格式重启");
        g.fillStyle = C.paper; g.globalAlpha = .9; g.fillRect(0, h / 2 - 20, w, 40); g.globalAlpha = 1;
        g.fillStyle = C.ink; g.font = `700 ${small ? 12 : 14}px Inter,system-ui,sans-serif`; g.textAlign = "center"; g.fillText(K.clip(g, t, w - 20), w / 2, h / 2 + 5);
      }
    }
  },
  how: [
    [L("The same prompts go to both", "同一批提示发给两台"), L("A fair test runs the same tokens twice. Each prompt goes to both H100s with the same prefix already cached, and asks for a single token, so what you time is prefill and the queue in front of it.", "公平的测试要让同样的 token 跑两遍。每条提示同时发给两张 H100，已缓存的前缀也一样，而且只要一个 token，所以测到的是 prefill 和它前面的排队。")],
    [L("Most of prefill never touches the cache", "prefill 大部分不碰 cache"), L("Every new token goes through the projections and the feed-forward layers, about 14 billion operations that read only the weights. That part takes the same time whatever format the cache uses.", "每个新 token 都要过投影层和前馈层，大约 140 亿次运算，只读权重。不管 cache 用什么格式，这部分的时间都一样。")],
    [L("Attention grows with the context", "注意力随上下文增长"), L("Each new token’s attention looks at every token before it, cached prefix included, so its work grows with the square of the prompt. FP8 attention runs on FP8 tensor cores at about 1.8 times the speed.", "每个新 token 的注意力要看它前面所有的 token，包括已缓存的前缀，所以计算量随提示长度的平方增长。FP8 注意力跑在 FP8 Tensor Core 上，速度约是 BF16 的 1.8 倍。")],
    [L("Conversion is extra work", "转换是额外的工作"), L("FP8 attention quantizes the queries in every layer before it runs. Storage only keeps attention in BF16, so the kernel converts each cached key and value back as it reads them.", "FP8 注意力在每一层运行前都要先量化 query。只改存储时注意力还是 BF16，kernel 每读一个缓存的 key 和 value 都要转回去。")],
    [L("The cache halves either way", "cache 都会减半"), L("Both FP8 paths store each number in one byte instead of two, so a token’s keys and values take 64 KiB instead of 128 KiB, and a 8k-token prompt takes 512 MiB instead of 1 GiB.", "两条 FP8 路径都用 1 个字节存一个数，而不是 2 个，所以一个 token 的 key 和 value 从 128 KiB 降到 64 KiB，8k 个 token 的提示从 1 GiB 降到 512 MiB。")],
    [L("Reading the curve", "怎么读曲线"), L("On the left axis, the blue line is your server’s median prefill time and the dashed line is the BF16 baseline on the same prompts. On the right axis, the orange lines are the time to the first token, queue included. Each change you make is marked with a solid line, and the moments the state changes with dashed ones, and the blue line breaks while your server restarts.", "左轴上，蓝线是你的服务器 prefill 用时的中位数，虚线是 BF16 基线在同一批提示上的用时。右轴上，橙线是首 token 的用时，含排队。你的每次改动用实线标出，系统状态发生变化的时刻用虚线标出；你的服务器重启时蓝线会断开。")]],
  fine: L("This is an approximate model that runs live in your browser. Llama 3.1 8B’s shape comes from its config.json on Hugging Face, 32 layers, hidden size 4,096, feed-forward size 14,336 and 8 KV heads of size 128, so a token’s KV cache takes 128 KiB in BF16. The H100 SXM’s 989 TFLOPS of dense BF16, 1,979 of dense FP8 and 3.35 TB/s come from NVIDIA’s datasheet. The projections and feed-forward layers are assumed to run at 60% of the BF16 peak plus 1.5 ms per pass, attention at 55% of the BF16 peak, and FP8 attention at half the FP8 peak, about 1.8 times as fast, in line with the FlashAttention-3 paper’s reports of about 740 TFLOPS in BF16 and 1.2 PFLOPS in FP8. Cache writes and query quantization run at 80% of memory bandwidth. Converting the cache back to BF16 inside attention is assumed to cost 5% of attention, which depends on the kernel. The episode’s own numbers are simulated, 100 ms with 20 of attention, and this page computes its own from the shapes. Real servers batch several prompts per step, split long ones into chunks, and need calibrated scales for FP8, so real times differ, but only the part of prefill that touches the cache can get faster.",
    "这是一个近似模型，在浏览器里实时运行。Llama 3.1 8B 的结构取自它在 Hugging Face 上的 config.json：32 层，隐藏维度 4,096，前馈维度 14,336，8 个 KV 头，每个头 128 维，所以一个 token 的 BF16 KV cache 占 128 KiB。H100 SXM 的 989 TFLOPS BF16 稠密算力、1,979 TFLOPS FP8 稠密算力和 3.35 TB/s 带宽取自 NVIDIA 数据手册。这里假设投影和前馈层跑到 BF16 峰值的 60%，每遍另加 1.5 毫秒；注意力跑到 BF16 峰值的 55%；FP8 注意力跑到 FP8 峰值的一半，约快 1.8 倍，和 FlashAttention-3 论文里 BF16 约 740 TFLOPS、FP8 约 1.2 PFLOPS 的结果相符。写 cache 和量化 query 按显存带宽的 80% 算。在注意力内部把 cache 转回 BF16，假设要多花注意力时间的 5%，实际取决于 kernel。讲解里的数字是模拟的，100 毫秒里注意力占 20；这个页面按模型结构自己算。真实服务器会把几条提示放在一步里一起做、把长提示切块，FP8 还需要校准过的 scale，所以真实的时间会不一样，但 prefill 里能变快的，只有碰到 cache 的那一部分。")
};

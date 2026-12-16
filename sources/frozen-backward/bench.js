/* One scalar autograd check from story.js, then the batch model from lab.js.
   The two columns differ only in the grad context around the language model. */
const BENCH = (() => {
  const config = {
    x: 2, a: 1, b: 3, target: 4, rate: .05,
    encoder: 400e6, adapter: 12.6e6, lm: 3e9, layers: 28, hidden: 3072, vocab: 128256,
    image: 576, text: 256, bf: 2, fp: 4, train: 32, frozen: 22,
    gpu: "L40S", memory: 48 * GB, reserve: .5 * GiB, throughput: 362e12, bandwidth: 864 * GB,
    compute: .45, bandwidthUse: .8, ramp: 512, load: .02, lossFraction: .02, sync: .002, update: .002, optBytes: 30
  };
  const c = config, tokens = c.image + c.text, limit = c.memory - c.reserve;
  const { x, a, b, target, rate } = c;
  const h = x * a, y = h * b, error = y - target, loss = error ** 2 / 2;
  const round = n => +n.toFixed(6);
  const bytes = n => n >= GB ? (n / GB).toFixed(2) + " GB" : n ? (n / 1e6).toFixed(1) + " MB" : "0 B";
  const time = s => Math.round(s * 1000) + " ms";
  const devices = [8, 32].map(batch => ({ batch, label: L(`Batch ${batch}`, `batch ${batch}`) }));
  const points = [
    { label: L("Grad mode", "正常记录"), detail: L("y = lm(h)", "y = lm(h)"), record: true },
    { label: L("LM in no_grad", "语言模型用 no_grad"), detail: L("with torch.no_grad()", "with torch.no_grad()"), record: false }
  ];
  const kinds = {
    w: { label: L("Weights", "权重"), color: "blue" },
    s: { label: L("Adam + master", "Adam 和主副本"), color: "ink-3" },
    g: { label: L("Gradients", "梯度"), color: "amber" },
    v: { label: L("Activations + work", "激活和临时缓冲"), color: "green" }
  };
  const formats = {
    train: { label: L("Train", "训练"), pattern: "solid" },
    freeze: { label: L("Freeze", "冻结"), pattern: "hatch" },
    save: { label: L("Save", "保存"), pattern: "solid" },
    ckpt: { label: L("Checkpoint", "重算"), pattern: "dots" }
  };
  const weights = [
    { id: "encoder", label: L("Image encoder", "图像编码器"), choices: ["freeze"],
      why: L(`The image and encoder stay fixed, so the adapter can take its ${c.image} feature tokens from no_grad.`,
        `图片和编码器都固定，编码器可以在 no_grad 里运行，把 ${c.image} 个特征 token 交给适配器。`) },
    { id: "adapter", label: L("Adapter · a", "适配器 · a"), choices: ["train", "freeze"],
      why: L("The adapter maps image features into the language model’s input space. Its weight gradient needs the original features.",
        "适配器把图像特征映射到语言模型的输入空间，算权重梯度时还要用到原始特征。") },
    { id: "lm", label: L("Language model · b", "语言模型 · b"), choices: ["train", "freeze"],
      why: L(`The ${c.layers} layers mix image and text tokens. Freezing sets requires_grad_(False) on their weights.`,
        `这 ${c.layers} 层一起处理图像和文字 token。冻结时，给权重设置 requires_grad_(False)。`) }
  ];
  for (const p of weights) {
    p.kind = "w";
    const n = c[p.id] / 1e6;
    p.shape = L(`${n}M × BF16`, `${n}M × BF16`);
  }
  const parts = weights.concat(
    { label: L("Loss", "损失"), note: L(`${c.text} × ${c.vocab}`, `${c.text} × ${c.vocab}`),
      why: L("Each caption position scores the whole vocabulary. The small example below scores a single prediction.",
        "每个文字位置都给整个词表打分。下方的小算例只给一个预测值打分。") },
    { id: "saved", kind: "v", label: L("LM activations", "模型激活"), choices: ["save", "ckpt"],
      shape: L(`B × ${tokens} × ${c.hidden} × ${c.layers} layers`, `B × ${tokens} × ${c.hidden} × ${c.layers} 层`),
      why: L("Checkpointing keeps each layer’s input and runs the layer again during backward. With no graph there’s nothing to replay.",
        "开激活检查点后，每层只存输入，反向时再跑一遍。没有计算图就不用重算。") }
  );
  const groups = [
    [L("Adapter and language model", "适配器和语言模型"), ["adapter", "lm"]]
  ];
  const base = { encoder: "freeze", adapter: "train", lm: "freeze", saved: "save" };
  const recipes = [
    { label: L("Train the adapter", "只训练适配器"), set: base },
    { label: L("Train both", "两者都训练"), set: { ...base, lm: "train" } },
    { label: L("Freeze both", "两者都冻结"), set: { ...base, adapter: "freeze" } },
    { label: L("Adapter + checkpoints", "只训练适配器，开检查点"), set: { ...base, saved: "ckpt" } }
  ];

  // "None" means no autograd edge. A computed zero would still be a number.
  function probe(state, point) {
    const A = state.adapter === "train", B = state.lm === "train";
    const graph = point.record && (A || B);
    const dy = graph ? error : "None", dh = graph && A ? dy * b : "None";
    const da = graph && A ? dh * x : "None", db = graph && B ? dy * h : "None";
    const nextA = da === "None" ? a : round(a - rate * da);
    const nextB = db === "None" ? b : round(b - rate * db);
    const nextY = round(x * nextA * nextB), nextLoss = round((nextY - target) ** 2 / 2);
    return { graph, h, y, loss, dy, dh, da, db, nextA, nextB, nextY, nextLoss };
  }

  const sizes = Object.fromEntries(weights.map(p => [p.id, c[p.id] * c.bf]));
  const stored = Object.values(sizes).reduce((s, n) => s + n, 0);
  function measure(state, batch, point) {
    const p = probe(state, point), A = state.adapter === "train", B = state.lm === "train";
    const ck = p.graph && state.saved === "ckpt", n = batch * tokens;
    const factor = !p.graph ? 0 : ck ? c.bf : B ? c.train : c.frozen;
    const keep = factor * n * c.hidden * c.layers;
    const scratch = c.train * n * c.hidden, scores = batch * c.text * c.vocab;
    const logits = scores * (c.bf + c.fp), logitGrad = scores * c.bf;
    // A warm optimizer and a preallocated adapter grad buffer, even for the failed call.
    const master = 3 * c.fp * ((A ? c.adapter : 0) + (B ? c.lm : 0));
    const buffer = A ? sizes.adapter : 0, grad = B && p.graph ? sizes.lm : 0;
    const flops = c.throughput * c.compute * n / (n + c.ramp);
    const enc = 2 * batch * c.encoder * c.image / flops, ad = 2 * batch * c.adapter * c.image / flops;
    const lm = batch * (2 * c.lm * tokens + 4 * c.layers * tokens ** 2 * c.hidden) / flops;
    const start = c.load + enc + ad, forward = start + lm, backward = forward + c.lossFraction * lm;
    const passes = p.graph ? Number(A) + Number(B) + Number(ck) : 0;
    const end = backward + passes * lm + (p.graph && A ? ad : 0);
    const opt = B ? c.optBytes * c.lm / (c.bandwidth * c.bandwidthUse) : c.update;
    const duration = p.graph ? end + c.sync + opt : backward;

    // The trace and the budget use the very same allocation events.
    const trace = [];
    function sample(t, v, g = 0) {
      const reads = { w: stored, s: master, g: buffer + g, v };
      trace.push({ t, reads, total: stored + master + buffer + g + v });
    }
    sample(0, 0);
    sample(start, 0);
    sample(start, scratch);
    sample(forward, scratch + keep);
    sample(forward, scratch + keep + logits);
    sample(backward, scratch + keep + logits);
    if (p.graph) {
      const replay = ck ? scratch : 0;
      sample(backward, keep + logits + replay, logitGrad);
      sample(backward, keep + replay);
      sample(end, replay, grad);
      sample(end, 0, grad);
      sample(duration, 0, grad);
    }
    const peak = trace.reduce((best, s) => s.total > best.total ? s : best);
    const { total, reads } = peak, fits = total <= limit;
    const fail = !fits ? (trace.some(s => s.t <= forward && s.total > limit) ? "forward" : "backward")
      : p.graph ? "" : "graph";
    const status = !fits ? (fail === "forward" ? L("Out of memory in forward", "前向显存不足") : L("Out of memory in backward", "反向显存不足"))
      : p.graph ? L(`${bytes(limit - total)} free at peak`, `峰值时还剩 ${bytes(limit - total)}`)
      : L("loss.backward() → RuntimeError", "loss.backward() → RuntimeError");
    const trained = A && B ? L("both weights", "两个权重") : A ? L("the adapter", "适配器") : L("the language model", "语言模型");
    const result = !fits ? L(`The batch needs ${bytes(total - limit)} more than the GPU can spare. No weights change.`,
        `这个 batch 超出可用显存 ${bytes(total - limit)}，权重没能更新。`)
      : !p.graph ? L(`The prediction is still ${y}, but loss.grad_fn is None. Neither weight gets a gradient.`,
        `预测仍是 ${y}，但 loss.grad_fn 为 None，两个权重都拿不到梯度。`)
      : L(`The model saves ${bytes(keep)} for backward. The ${time(duration)} step updates ${trained}.`,
        `模型为反向留了 ${bytes(keep)} 激活。整步用时 ${time(duration)}，更新了${trained}。`);
    const formula = p.graph ? L(`LM backward ≈ ${passes} × ${time(lm)}${ck ? " including replay" : ""}`,
        `模型反向约 ${passes} × ${time(lm)}${ck ? "，含重算" : ""}`)
      : L("Forward and loss only", "只算前向和 loss");
    return { point, batch, p, ck, keep, factor, trace, total, reads, duration, backward, passes, lm, fits, fail,
      view: { headline: bytes(total), estimate: time(duration), formula, fit: status, result,
        breakdown: Object.keys(kinds).map(k => [k, bytes(reads[k])]) } };
  }

  function model(state, device) {
    const batch = devices[device].batch, rows = points.map(pt => measure(state, batch, pt));
    const kept = rows.map(r => r.keep);
    return { rows, sizes: { ...sizes, saved: kept[0] }, stores: [{ id: "saved", values: kept }],
      details: { saved: L(`${bytes(kept[0])} in grad mode · ${bytes(kept[1])} in no_grad`,
        `正常记录 ${bytes(kept[0])} · no_grad ${bytes(kept[1])}`) },
      summary: L(`Batch ${batch} · ${bytes(stored)} in weights`, `batch ${batch} · 权重共 ${bytes(stored)}`) };
  }

  const small = model(base, 0).rows[0], large = model(base, 1).rows[0];
  const both = model(recipes[1].set, 0).rows[0];
  const presets = [
    { k: L("Frozen weights", "冻结权重"), q: L("Which gradient crosses the language model?", "哪个梯度能穿过语言模型？"),
      ask: L(`The adapter makes h = ${x} × ${a}. The frozen model multiplies by ${b}, and the loss sends back ${error}. What will a.grad hold?`,
        `适配器输出 h = ${x} × ${a}，冻结的模型再乘 ${b}。loss 传回 ${error}，a.grad 会是多少？`),
      choices: [L("None", "None"), String(small.p.dh), String(small.p.da)], answer: 2, recipe: 0, device: 0,
      says: L("The adapter gets a gradient through the frozen multiplier.", "梯度穿过冻结的乘法，回到了适配器。"),
      explain: m => {
        const p = m.rows[0].p;
        return L(`At h the gradient is ${p.dy} × ${b} = ${p.dh}. The saved feature gives a.grad = ${p.dh} × ${x} = ${p.da}, while b.grad stays None. With a learning rate of ${rate}, a moves from ${a} to ${p.nextA} and loss falls from ${p.loss} to ${p.nextLoss}.`,
          `传到 h 的梯度是 ${p.dy} × ${b} = ${p.dh}。乘上存下的特征，a.grad = ${p.dh} × ${x} = ${p.da}，b.grad 仍是 None。学习率取 ${rate}，a 从 ${a} 变成 ${p.nextA}，loss 从 ${p.loss} 降到 ${p.nextLoss}。`);
      },
      check: m => {
        const r = m.rows[0], p = r.p;
        return x === 2 && a === 1 && b === 3 && target === 4 && rate === .05 && !r.fail &&
          p.h === 2 && p.y === 6 && p.loss === 2 && p.dy === 2 && p.dh === 6 && p.da === 12 && p.db === "None" &&
          p.nextA === .4 && p.nextB === 3 && p.nextY === 2.4 && p.nextLoss === 1.28 &&
          r.passes === 1 && r.keep === 12595494912 && r.total === 21827416064 && Math.round(r.duration * 1000) === 609 &&
          both.batch === 8 && both.p.db === 4 && both.p.nextA === .4 && both.p.nextB === 2.8 &&
          both.reads.s - small.reads.s === 36 * GB && both.total === 63552641024 && both.fail === "forward";
      } },
    { k: L("Recording", "计算图"), q: L("Where can you use no_grad?", "哪里可以用 no_grad？"),
      ask: L(`The encoder already runs in no_grad. If you wrap the language model too, what happens to the prediction of ${y} and the adapter update?`,
        `编码器已经用了 no_grad。语言模型也包进 no_grad 后，预测值 ${y} 和适配器更新会怎样？`),
      choices: [L("The prediction changes", "预测值变了"), L("Same prediction, backward fails", "预测不变，反向报错"), L("Same prediction and update", "预测和更新都不变")],
      answer: 1, recipe: 0, device: 0,
      says: L("The prediction still matches, but the loss has no grad_fn.", "预测值还对得上，loss 却没有 grad_fn 了。"),
      explain: m => {
        const [on, off] = m.rows;
        return L(`Both give y = ${off.p.y} and loss = ${off.p.loss}. The adapter needs the encoder’s feature ${x} and the slope at h. With the model in no_grad, backward fails about ${time(off.duration)} into the step, so a.grad stays None instead of reaching ${on.p.da}.`,
          `两边都是 y = ${off.p.y}、loss = ${off.p.loss}。编码器只要留下特征 ${x} 就够了，语言模型还得把梯度传回 h。模型用了 no_grad，大约 ${time(off.duration)} 后反向报错，a.grad 是 None，拿不到原来的 ${on.p.da}。`);
      },
      check: m => {
        const [on, off] = m.rows;
        return x === 2 && on.p.y === 6 && off.p.y === 6 && on.p.loss === 2 && off.p.loss === 2 &&
          on.p.da === 12 && off.fail === "graph" && !off.p.graph && off.p.dh === "None" && off.p.da === "None" &&
          off.p.db === "None" && off.p.nextA === a && off.p.nextB === b && off.keep === 0 &&
          off.total === 9231921152 && Math.round(off.duration * 1000) === 327 && off.duration === off.backward;
      } },
    { k: L("Peak memory", "显存峰值"), q: L("Can the adapter still learn on a larger batch?", "batch 变大后，怎样让适配器继续训练？"),
      ask: L(`With ${large.batch} images the frozen model runs out of memory on an ${c.gpu}. Which change fits the batch and keeps a.grad?`,
        `冻结模型后，${c.gpu} 还是放不下 ${large.batch} 张图。哪种改法能装下这个 batch，又保住 a.grad？`),
      choices: [L("Checkpoint the layers", "给每层开激活检查点"), L("Run the LM in no_grad", "语言模型用 no_grad"), L("Train both weights", "两个权重都训练")],
      answer: 0, recipe: 3, device: 1,
      says: L("Recomputing each layer keeps the path intact.", "逐层重算，反向路径还在。"),
      explain: m => {
        const r = m.rows[0];
        return L(`Saving layer inputs cuts saved activations from ${bytes(large.keep)} to ${bytes(r.keep)}. The peak drops from ${bytes(large.total)} to ${bytes(r.total)}, under the ${bytes(limit)} available. Replaying the model costs about ${time(r.lm)} of the ${time(r.duration)} step.`,
          `只存各层输入，保留的激活从 ${bytes(large.keep)} 减到 ${bytes(r.keep)}。峰值从 ${bytes(large.total)} 降到 ${bytes(r.total)}，低于可用的 ${bytes(limit)}。整步 ${time(r.duration)}，其中重算模型约占 ${time(r.lm)}。`);
      },
      check: m => {
        const r = m.rows[0];
        return large.batch === 32 && large.fail === "forward" && large.keep === 50381979648 && large.total === 66304864256 &&
          r.batch === 32 && r.ck && r.keep === 4580179968 && r.total === 22604410880 && r.total < limit &&
          limit === 47463129088 && r.passes === 2 && Math.round(r.lm * 1000) === 1047 && Math.round(r.duration * 1000) === 3285 &&
          r.p.da === 12 && !r.fail && m.rows[1].fail === "graph" && model(recipes[1].set, 1).rows[0].fail === "forward";
      } }
  ];

  const max = measure(recipes[1].set, devices[1].batch, points[0]);
  const limits = { part: sizes.lm, store: max.keep, total: Math.ceil(max.total / (10 * GB)) * 10 * GB,
    duration: Math.ceil(measure({ ...recipes[1].set, saved: "ckpt" }, devices[1].batch, points[0]).duration) };

  // Both halves of the inspection use the same columns as the kit. SVG points
  // are in data units and all text is HTML so it wraps at phone widths.
  function extra(el, { view }) {
    function add(parent, tag, text, cls) {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    }
    if (!el.firstChild) {
      const where = document.createElement("div");
      where.className = "where";
      MAP.forEach((m, i) => {
        if (i) where.append("→");
        add(where, "span", m.label, HERE.includes(m.id) ? "here" : "");
      });
      document.getElementById("lede").after(where);
      add(el, "style", `
        .where{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 18px;font-size:12.5px;color:var(--ink-3)}
        .where span{border:1px solid var(--line-2);border-radius:999px;padding:2px 10px;background:var(--paper)}
        .where .here{border-color:var(--blue);background:var(--blue-soft);color:var(--blue-ink);font-weight:650}
        #bench{--ink-3-ink:var(--ink-2)}
        #w-hatch path{stroke:var(--ink-3)} #w-hatch rect{fill:var(--fill)}
        #map .tag:has(.hatch),#stores .common i.hatch{--tone:var(--ink-3)!important;color:var(--ink-2)}
        #bench.blind #results,#bench.blind #extra{display:none}
        #extra figure{margin:18px 0 0;border-top:1px solid var(--line-2);padding-top:14px;font-size:14px}
        #extra .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
        #extra .probe{border:1px solid var(--line-2);border-radius:10px;background:var(--panel);padding:10px;text-align:center;overflow-wrap:anywhere}
        #extra .path{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));position:relative;gap:4px;margin:8px 0}
        #extra .path span{font:600 13px/1.65 ui-monospace,Menlo,monospace;white-space:pre-line}
        #extra .path .edge{position:absolute;left:50%;transform:translateX(-50%);top:1.65em;white-space:nowrap}
        #extra .grad{color:var(--amber-ink)} #extra .cut{color:var(--red-ink)}
        #extra .plot{display:block;width:100%;height:155px;background:var(--panel);border-bottom:1px solid var(--line-2)}
        #extra .scale{overflow-wrap:anywhere} #extra figcaption{margin-top:8px}
        @media(max-width:410px){#map{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:650px){
          #extra .pair{gap:12px} #extra figure{font-size:12px} #extra .probe{padding:7px 2px}
          #extra .path span{font-size:11px} #extra .scale{font-size:10px}
          #stores .tag{white-space:normal}
        }`);
      add(el, "figure");
    }
    const fig = el.querySelector("figure");
    fig.replaceChildren();
    const [left, right] = view.rows;
    add(fig, "b", L("What would a backward check show?", "单独跑一次反向，会看到什么？"));
    add(fig, "p", L(`One feature, before the GPU size check. Both runs give h = ${x} × ${a} = ${h}, y = ${h} × ${b} = ${y} and loss = ½ × (${y} − ${target})² = ${loss}.`,
      `先用一个特征验算，不受整批显存限制。两边都是 h = ${x} × ${a} = ${h}，y = ${h} × ${b} = ${y}，loss = ½ × (${y} − ${target})² = ${loss}。`), "guide");
    const probes = add(fig, "div", undefined, "pair");
    for (const { p, point } of view.rows) {
      const box = add(probes, "div", undefined, "probe");
      add(box, "b", point.label);
      const path = add(box, "div", undefined, "path");
      const flow = p.dh !== "None";
      const branch = (name, val) => val === "None" ? `╵\n${name}.grad\nNone` : `↓\n${name}.grad\n${val}`;
      add(path, "span", `dL/dh\n${p.dh}`, flow ? "grad" : "muted");
      add(path, "span", `dL/dy\n${p.dy}`, p.graph ? "grad" : "muted");
      add(path, "span", flow ? `← ×${b}` : p.graph ? "⊣" : "×", "edge " + (flow ? "grad" : p.graph ? "muted" : "cut"));
      add(path, "span", branch("a", p.da), flow ? "grad" : "muted");
      add(path, "span", branch("b", p.db), p.db === "None" ? "muted" : "grad");
      add(box, "div", p.graph ? `a ${a} → ${p.nextA} · b ${b} → ${p.nextB}` : L("loss.grad_fn = None", "loss.grad_fn = None"), p.graph ? "" : "cut");
      add(box, "div", p.graph ? L(`y′ = ${p.nextY} · loss′ = ${p.nextLoss}`, `y′ = ${p.nextY} · loss′ = ${p.nextLoss}`)
        : L("No update", "没有更新"), "muted");
    }
    add(fig, "p", L(`← carries the input gradient. ↓ computes a weight gradient. A grey stub means autograd skipped that calculation. To inspect h.grad and y.grad, call retain_grad() on each tensor that requires a gradient. Updates use SGD with learning rate ${rate}.`,
      `← 回传输入梯度，↓ 计算权重梯度，灰色短线表示跳过该计算。要查看 h.grad 和 y.grad，先在需要梯度的张量上调用 retain_grad()。更新用 SGD，学习率为 ${rate}。`), "guide");

    // Grow in whole seconds and 50 GB increments. The pair always shares axes.
    const unit = 50 * GB;
    const top = Math.max(+fig.dataset.top || 0, Math.ceil(Math.max(left.total, right.total) / unit) * unit);
    const span = Math.max(+fig.dataset.span || 0, Math.ceil(Math.max(left.duration, right.duration)));
    fig.dataset.top = top;
    fig.dataset.span = span;
    add(fig, "b", L(`How much memory does batch ${left.batch} need over time?`, `batch ${left.batch} 在各个时刻需要多少显存？`));
    add(fig, "p", L(`The horizontal line marks ${bytes(limit)} available. The dot marks peak demand. The vertical line marks the start of backward at ${time(left.backward)} if memory allows. The no_grad trace stops there.`,
      `横向虚线标出可用的 ${bytes(limit)}，圆点标出需求峰值。竖线是显存足够时反向开始的时刻（${time(left.backward)}），no_grad 的曲线到这里就结束了。`), "guide");
    const charts = add(fig, "div", undefined, "pair");
    for (const r of view.rows) {
      const panel = add(charts, "div");
      add(panel, "b", r.point.label);
      add(panel, "div", L(`Peak ${bytes(r.total)}`, `峰值 ${bytes(r.total)}`), r.fits ? "muted" : "cut");
      const scale = add(panel, "div", undefined, "scale");
      add(scale, "span", `${top / GB} GB`);
      add(scale, "span", L(`End ${time(r.duration)}`, `结束 ${time(r.duration)}`));
      function svg(tag, attrs, parent) {
        const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v);
        parent.appendChild(item);
        return item;
      }
      const plot = svg("svg", { class: "plot", role: "img",
        "aria-label": L(`${r.point.label}, ${bytes(r.total)} peak over ${time(r.duration)}. ${r.view.fit}.`,
          `${r.point.label}，${time(r.duration)} 内峰值 ${bytes(r.total)}。${r.view.fit}。`) }, panel);
      const chart = svg("svg", { width: "100%", height: "100%", viewBox: "0 0 100 100", preserveAspectRatio: "none" }, plot);
      const X = s => 100 * s.t / span, Y = n => 100 * (1 - n / top);
      let low = r.trace.map(() => 0);
      const line = values => values.map((n, i) => `${X(r.trace[i])},${Y(n)}`);
      for (const [key, kind] of Object.entries(kinds)) {
        const high = low.map((n, i) => n + r.trace[i].reads[key]);
        const area = svg("polygon", { points: line(low).concat(line(high).reverse()).join(" "),
          fill: `var(--${kind.color})`, opacity: .72 }, chart);
        const title = svg("title", {}, area);
        title.textContent = L(`${kind.label} at peak · ${bytes(r.reads[key])}`, `峰值时的${kind.label} · ${bytes(r.reads[key])}`);
        low = high;
      }
      svg("polyline", { points: line(low).join(" "), stroke: "var(--ink)", "stroke-width": 1.4,
        fill: "none", "vector-effect": "non-scaling-stroke" }, chart);
      const yLimit = Y(limit) + "%";
      svg("line", { x1: 0, x2: "100%", y1: yLimit, y2: yLimit, stroke: "var(--ink-2)", "stroke-dasharray": "5 4" }, plot);
      const at = 100 * r.backward / span + "%";
      svg("line", { x1: at, x2: at, y1: 0, y2: "100%", stroke: "var(--ink-2)", "stroke-dasharray": "2 3" }, plot);
      const peak = r.trace.find(s => s.total === r.total);
      svg("circle", { cx: X(peak) + "%", cy: Y(peak.total) + "%", r: 3.5, fill: r.fits ? "var(--ink)" : "var(--red)" }, plot);
      const axis = add(panel, "div", undefined, "scale");
      for (const t of [0, span / 2, span]) add(axis, "span", t + " s");
    }
    const caption = !left.fits ? L(`Demand exceeds the limit by ${bytes(left.total - limit)} in grad mode. The trace projects the full step on a larger device.`,
        `正常记录时超出上限 ${bytes(left.total - limit)}。图中按显存足够时的情况推算整步需求。`)
      : left.p.graph ? L(`Grad mode saves ${bytes(left.keep)} for the language model. The smaller no_grad trace ends at ${time(right.duration)} with no adapter update.`,
        `正常记录时，语言模型留了 ${bytes(left.keep)} 激活。no_grad 占用更少，但到 ${time(right.duration)} 就停了，适配器没有更新。`)
      : L(`Both traces stop at ${time(left.duration)} because neither weight requires a gradient.`,
        `两个权重都不求梯度，两条曲线都在 ${time(left.duration)} 停下。`);
    add(fig, "figcaption", caption);
  }

  return {
    config, kinds, formats, parts, groups, recipes, devices, presets, model, extra, limits, bytes, time, laneValue: time,
    lede: L("You’re training a vision adapter between two frozen networks. Can you turn off recording to save memory? Choose which weights train and what each layer saves, then compare the same step with and without recording through the language model.",
      "你要训练一个视觉适配器，前后的网络都冻住了。能关掉计算图记录来省显存吗？点选要训练的权重和每层要保留的激活，看看语言模型开关记录时，同一步训练有什么不同。"),
    mapTitle: L("From image features to caption loss", "从图像特征到文字 loss"),
    guide: L("Bar area shows BF16 weight bytes. Grey hatching marks frozen weights. The adapter is tiny, so its name is also a button.",
      "色块面积按 BF16 权重的字节数画，灰色斜纹表示冻结。适配器很小，也可以点名称修改。"),
    storeTitle: L("What stays in memory for backward?", "反向要留多少显存？"),
    common: L("All weights", "全部权重"),
    hint: L("The two columns use identical weights. Select LM activations to keep just the layer inputs and recompute the rest.",
      "两列用同一套权重。点模型激活，试试每层只存输入，其余部分反向时重算。"),
    budgetTitle: L(`Does a step fit on the ${c.gpu}?`, `${c.gpu} 能跑完一步吗？`),
    mode: L("Images per batch", "每批图片数"),
    budgetHint: L(`The ${c.memory / GB} GB card has ${bytes(limit)} available after the runtime reserve. Each bar counts what’s live at the peak. A failed backward ends the clock before any update.`,
      `这张卡共 ${c.memory / GB} GB，扣掉运行时预留，还能用 ${bytes(limit)}。色条按峰值时同时占用的显存拆分。反向报错时计时结束，权重还没更新。`),
    cost: L("Peak demand", "峰值需求"), duration: L("Time to update or error", "到更新或报错的时间"),
    hypothetical: L("Time if memory allowed", "假设显存足够时的耗时"),
    worked: [
      L(`What if you train both weights at batch ${small.batch}?`, `batch ${small.batch} 时，把两个权重都解冻会怎样？`),
      L(`In the small example, the same error gives b.grad = ${error} × ${h} = ${both.p.db}. Updating both weights together gives a = ${both.p.nextA} and b = ${both.p.nextB}. At full size, a master copy and Adam’s two moments add ${bytes(both.reads.s - small.reads.s)} for the language model alone. Peak demand grows from ${bytes(small.total)} to ${bytes(both.total)}, so the batch runs out of memory in forward.`,
        `小算例中，同一个误差给出 b.grad = ${error} × ${h} = ${both.p.db}。一起更新后 a = ${both.p.nextA}，b = ${both.p.nextB}。换到完整模型，光是语言模型的主副本和 Adam 的一阶、二阶矩就多占 ${bytes(both.reads.s - small.reads.s)}。峰值从 ${bytes(small.total)} 涨到 ${bytes(both.total)}，前向就放不下了。`)
    ],
    how: [
      [L("Keep the encoder’s output", "留下编码器的输出"),
        L(`The image and encoder stay fixed, so recording can start at the adapter. It still needs the feature x = ${x} because h = x × a.`,
          `图片和编码器都固定，可以从适配器才开始记录。因为 h = x × a，算 a 的梯度还得用到特征 x = ${x}。`)],
      [L("Follow the input gradient", "看输入梯度往哪走"),
        L(`For y = h × b the loss sends back y − ${target}. Even a frozen b scales that slope by ${b} on the way to h. The separate product with h is needed only when b trains.`,
          `y = h × b，loss 传回 y − ${target}。即使 b 冻住了，传给 h 时仍要乘 ${b}。只有训练 b 时，才另算一次传回的梯度乘 h。`)],
      [L("Check the first update", "核对第一次更新"),
        L("With fresh gradients, inspect loss.grad_fn before calling backward. If the call succeeds, check a.grad and compare both weights after the step. A separate penalty on a can give it a gradient even when the task path is broken.",
          "先清空梯度，在 backward 前检查 loss.grad_fn。反向成功后看 a.grad，再对比更新前后的两份权重。如果另加了 a 的惩罚项，即使任务梯度断了，a 也可能有梯度。")],
      [L("Measure the peak", "实测显存峰值"),
        L("A frozen transformer can still need activations for its input gradient. Because kernels save different tensors, reset peak memory stats and read torch.cuda.max_memory_allocated() after a real batch.",
          "冻结的 Transformer 算输入梯度时仍可能要用到激活。各个 kernel 保存的张量不同，先重置峰值统计，再跑一个真实 batch，读取 torch.cuda.max_memory_allocated()。")]
    ],
    fine: [
      L(`The scalar check uses the episode’s half squared error and one SGD step. The GPU estimate uses the episode lab’s rounded Llama 3.2 3B dimensions, with ${c.layers} layers of width ${c.hidden}, ${c.image} image tokens and ${c.text} caption tokens per example. The encoder and adapter sizes are illustrative. We assume warm Adam state with an FP32 master copy and two FP32 moments per trainable weight. The adapter reserves BF16 gradients in advance. LM gradients accumulate during backward.`,
        `小算例按本集的半平方误差做一步 SGD。显存估算沿用原实验取整后的 Llama 3.2 3B 规模，${c.layers} 层、宽度 ${c.hidden}，每条样本含 ${c.image} 个图像 token 和 ${c.text} 个文字 token。编码器和适配器大小为示例值。假设 Adam 已初始化，每个可训练权重有 FP32 主副本和两份 FP32 矩估计。适配器预留 BF16 梯度，语言模型梯度在反向时逐层累积。`),
      L(`Saved LM bytes = batch × ${tokens} × ${c.hidden} × ${c.layers} × a factor. Following the lab’s approximation to Korthikanti et al., the factor is ${c.train} for training. We assume ${c.frozen} for frozen layers, ${c.bf} for checkpoints and zero without a graph. We include a layer of scratch at factor ${c.train}, BF16 and FP32 caption logits and their BF16 gradient. The traces interpolate between allocations and omit encoder workspace, adapter features, fragmentation and allocator caching. The runtime reserve is ${c.reserve / GiB} GiB. All GB are decimal.`,
        `语言模型保留的激活字节数 = batch × ${tokens} × ${c.hidden} × ${c.layers} × 系数。原实验参考 Korthikanti 等人的估算，训练时系数取 ${c.train}，冻结时假设为 ${c.frozen}，开检查点取 ${c.bf}，没有计算图则为零。另算系数为 ${c.train} 的单层临时空间、BF16 和 FP32 文字 logits，以及 BF16 的 logits 梯度。曲线在分配事件间做线性插值，略去编码器工作区、适配器特征、碎片和分配器缓存。运行时预留 ${c.reserve / GiB} GiB，GB 按十进制。`),
      L(`These are estimates. For N tokens the lab uses ${100 * c.compute}% of NVIDIA’s ${c.throughput / 1e12} dense BF16 TFLOPS times N / (N + ${c.ramp}). Each input gradient, weight gradient and replay costs about one forward through the LM. We count only the adapter’s weight gradient since its input is fixed. Loading takes ${time(c.load)}, loss takes ${100 * c.lossFraction}% of LM forward and synchronization takes ${time(c.sync)}. The update takes ${time(c.update)} for the adapter alone or moves ${c.optBytes} bytes per LM parameter at ${100 * c.bandwidthUse}% of ${c.bandwidth / GB} GB/s.`,
        `耗时均为估算。N 个 token 时，按 NVIDIA 稠密 BF16 峰值 ${c.throughput / 1e12} TFLOPS 的 ${100 * c.compute}% 再乘 N / (N + ${c.ramp})。语言模型的输入梯度、权重梯度和重算各约相当于一次前向。适配器输入固定，所以只算权重梯度。加载用 ${time(c.load)}，loss 用模型前向的 ${100 * c.lossFraction}%，同步用 ${time(c.sync)}。只更新适配器按 ${time(c.update)} 算，更新语言模型按每个参数读写 ${c.optBytes} 字节、带宽取 ${c.bandwidth / GB} GB/s 的 ${100 * c.bandwidthUse}% 估算。`)
    ],
    links: [
      [L("PyTorch autograd mechanics", "PyTorch 自动求导机制"), "https://docs.pytorch.org/docs/stable/notes/autograd.html"],
      [L("PyTorch checkpointing", "PyTorch 激活检查点"), "https://docs.pytorch.org/docs/stable/checkpoint.html"],
      [L("Llama 3.2 3B config", "Llama 3.2 3B 配置"), "https://huggingface.co/meta-llama/Llama-3.2-3B/blob/main/config.json"],
      [L("NVIDIA L40S", "NVIDIA L40S"), "https://www.nvidia.com/en-us/data-center/l40s/"],
      [L("Korthikanti et al. on activation memory", "Korthikanti 等人的激活显存估算"), "https://arxiv.org/abs/2205.05198"]
    ]
  };
})();

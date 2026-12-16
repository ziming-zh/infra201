/* Serial, illustrative timings in ms from story.js. Keep the original setup
   time and one batch of each length per round. The length sweep uses the
   old lab's 16-token spacing below the second batch, so shapes stay distinct. */
const PROFILE = (() => {
  const first = 64, middle = 96, last = 128, stride = 16;
  const dispatch = 4, launch = 2, tokensPerMs = 32, mibPerToken = 1;
  const compile = 6, warmup = 9, capture = 3, setup = compile + warmup + capture;
  const budget = 192, horizon = 15;
  const names = [L("Eager","直接执行"), L("Exact","分开建图"), L("Padded","统一补齐")];
  const sum = a => a.reduce((s,x) => s+x,0);
  const roundsText = n => L(n === 1 ? "one round" : `${n} rounds`,`${n} 轮`);
  const number = n => String(+n.toFixed(2));
  const threshold = n => n === +number(n) ? number(n) : L(`about ${number(n)}`,`约 ${number(n)}`);

  // Both the curve and the profiler use these same batch boundaries.
  function plan(lengths, kind) {
    const graph = kind !== 0, padded = kind === 2;
    const shapes = padded ? [last] : graph ? lengths : [];
    const cold = shapes.length * setup, mem = sum(shapes) * mibPerToken;
    let round = 0;
    const batches = lengths.map(n => {
      const start = round, ready = start + (graph ? launch : dispatch);
      const useful = ready + n / tokensPerMs;
      round = ready + (padded ? last : n) / tokensPerMs;
      return {n, start, ready, useful, end:round};
    });
    return {label:names[kind], cold, mem, round, batches};
  }
  const total = (a,r) => a.cold + r*a.round;
  const tie = (a,b) => (a.cold-b.cold)/(b.round-a.round);
  function sample(n) {
    const lengths = [n,middle,last];
    const [eager,exact,pad] = names.map((_,i) => plan(lengths,i));
    return {n,eager,exact,pad, exactTie:tie(exact,eager), padTie:tie(pad,eager), cross:tie(exact,pad)};
  }
  const points = Array.from({length:middle/stride-1},(_,i) => sample((i+1)*stride));
  const ref = points.find(d => d.n === first);

  function trace(a, padded) {
    const host = [], gpu = [], color = padded ? "orange" : "blue";
    for (const {n,start,ready,useful,end} of a.batches) {
      const shape = padded ? last : n;
      host.push({t0:start,t1:ready,color,critical:true,
        name:L(`Launch ${n}`,`下发 ${n}`),
        why:L(`For this ${n}-token batch, copying the input into the fixed buffer and launching the ${shape}-token graph takes ${ready-start} ms. Eager dispatch takes ${dispatch} ms.`,
          `这批有 ${n} 个 token，拷进固定缓冲区并下发 ${shape} 个 token 的图共用 ${ready-start} ms。eager 逐个下发 kernel 要 ${dispatch} ms。`)});
      host.push({t0:ready,t1:end,color:"idle",name:L(`Wait for ${n}`,`等 ${n}`),
        why:L(`The host waits ${end-ready} ms for this batch to finish. We assume it can’t submit another batch in parallel.`,
          `这里假设各批串行，主机等 GPU 算完这批，要等 ${end-ready} ms。`)});
      gpu.push({t0:start,t1:ready,color:"idle",name:L(`Before ${n}`,`${n} 等待下发`),
        why:L(`The GPU waits ${ready-start} ms for the input and launch. This gap is ${dispatch-launch} ms shorter than with eager.`,
          `GPU 等待输入和下发，共 ${ready-start} ms，比 eager 少等 ${dispatch-launch} ms。`)});
      gpu.push({t0:ready,t1:useful,color,critical:true,name:L(`${n} tokens`,`${n} 个 token`),
        why:L(`At ${tokensPerMs} tokens per ms, the ${n} real positions cost ${useful-ready} ms with either plan.`,
          `每毫秒算 ${tokensPerMs} 个 token，两种方案算 ${n} 个有效位置都要 ${useful-ready} ms。`)});
      if (end > useful) gpu.push({t0:useful,t1:end,color,critical:true,highlight:[useful,end],
        name:L(`Pad ${shape-n}`,`补 ${shape-n}`),
        why:L(`The dense kernel also processes ${shape-n} masked positions. That adds ${end-useful} ms to the ${n}-token batch on every replay.`,
          `稠密 kernel 还要算被 mask 掉的 ${shape-n} 个位置，所以这批 ${n} 个 token 每次重放都多花 ${end-useful} ms。`)});
    }
    return {label:a.label,end:a.round,rows:[
      {label:L("Host","主机"),boxes:host},{label:L("GPU","GPU"),boxes:gpu}
    ]};
  }

  function model(p) {
    const d = points.find(pt => pt.n === p.tokens) || ref;
    const {n,eager,exact,pad,exactTie,padTie,cross} = d;
    const rounds = p.rounds || horizon, chosen = p.padded ? pad : exact;
    const plans = [eager,exact,pad], totals = plans.map(a => total(a,rounds));
    const [e,x,b] = totals, delta = e - total(chosen,rounds);
    const payback = p.padded ? padTie : exactTie;
    const gap = Math.abs(x-b);
    const race = x === b
      ? L(`Both graph plans take ${x} ms after ${roundsText(rounds)}.`,`${rounds} 轮后，两种图方案都用 ${x} ms。`)
      : x < b ? L(`After ${roundsText(rounds)}, separate graphs beat padding by ${gap} ms.`,`${rounds} 轮下来，分开建图比统一补齐快 ${gap} ms。`)
      : L(`After ${roundsText(rounds)}, padding beats separate graphs by ${gap} ms.`,`${rounds} 轮下来，统一补齐比分开建图快 ${gap} ms。`);
    const verdict = b < e
      ? L(`Only the padded graph fits in ${budget} MiB, and it saves ${e-b} ms over eager.`,
          `${budget} MiB 只够放补齐后的那张图，比 eager 省 ${e-b} ms。`)
      : b === e ? L(`Padding draws level with eager at ${e} ms and pulls ahead next round.`,
          `补齐和 eager 都用 ${e} ms，再跑一轮补齐就更快。`)
      : L(`With ${budget} MiB free, eager wins because padding still costs ${b-e} ms more.`,
          `只有 ${budget} MiB 可用时，eager 最快，补齐还要多花 ${b-e} ms。`);
    const guide = L(`With ${n}, ${middle} and ${last} tokens, eager takes ${eager.round} ms per round. Replay saves ${eager.round-exact.round} ms in launches, but padding adds ${pad.round-exact.round} ms of GPU work.`,
      `每轮分别跑 ${n}、${middle}、${last} 个 token，eager 共用 ${eager.round} ms。重放省下 ${eager.round-exact.round} ms 的下发时间，但补齐让 GPU 多算 ${pad.round-exact.round} ms。`);
    const detail = x === b ? race : L(`The graph plans tie at ${threshold(cross)} rounds. ${race}`,
      `两种图方案在 ${threshold(cross)} 轮时持平。${race}`);
    const saving = eager.round-chosen.round;
    const breakEven = p.padded
      ? L(`Padding saves ${saving} ms per round, so it earns back ${chosen.cold} ms of setup in ${threshold(payback)} rounds.`,
          `统一补齐每轮省 ${saving} ms，跑 ${threshold(payback)} 轮就能赚回 ${chosen.cold} ms 的准备时间。`)
      : L(`Separate graphs save ${saving} ms per round, so they earn back ${chosen.cold} ms of setup in ${threshold(payback)} rounds.`,
          `分开建图每轮省 ${saving} ms，跑 ${threshold(payback)} 轮就能赚回 ${chosen.cold} ms 的准备时间。`);
    const traces = [trace(exact,false),trace(pad,true)];
    const stops = [...new Set([0,...exact.batches.map(a=>a.end),...pad.batches.map(a=>a.end)])].sort((a,b)=>a-b);
    return {traces,active:+p.padded,stops,guide,result:breakEven+" "+verdict,
      d,rounds,totals,plans,detail,delta,cross};
  }

  // The curve is static during playback. Its two selectors belong to this
  // figure, and changing a sample goes through the kit's normal control path
  // so the inspector, playback stops and prediction state reset together.
  function extra(el,{m,p,C,duration}) {
    const get = id => document.getElementById(id);
    if (!el.innerHTML) {
      const selector = (id,label,values) =>
        `<label>${label} <select id="${id}" style="font:inherit;color:var(--ink);background:var(--paper);padding:4px;border:1px solid var(--line-2);border-radius:6px">${values.map(v=>`<option>${v}</option>`).join("")}</select></label>`;
      el.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,365px),1fr));gap:20px;margin-top:16px";
      el.innerHTML = `<div class="plot">
        <b>${L("Rounds to match eager","追平 eager 需要几轮")}</b>
        <div class="note" style="display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px">
          <span style="color:var(--blue-ink)">● ${names[1]}</span>
          <span style="color:var(--orange-ink)">◇ ${names[2]}</span>
        </div>
        <canvas id="payback" role="img" style="cursor:pointer"></canvas>
        <div class="note" style="text-align:center">${selector("shortest",L("Shortest input in tokens","最短输入的 token 数"),points.map(pt=>pt.n))}</div>
      </div>
      <div class="plot">
        <b>${L("Total time including setup","计入准备时间")}</b>
        <div class="note">${selector("rounds",L("Rounds","轮数"),Array.from({length:horizon},(_,i)=>i+1))} · ${L("Times in ms","时间单位为 ms")}</div>
        <table><thead><tr>${[L("Plan","方案"),L("Setup","准备"),L("Round","每轮"),L("Total","总计"),L("MiB","MiB")].map(s=>`<th>${s}</th>`).join("")}</tr></thead><tbody id="jobs"></tbody></table>
        <div class="note" id="balance"></div>
      </div>`;
    }
    const cv = get("payback"), w = cv.getBoundingClientRect().width, h = 148, scale = devicePixelRatio || 1;
    const key = [w,scale,C.ink,C.paper,C.blue,C.orange].join("/");
    if (el.lastModel === m && el.lastStyle === key) return;
    const left = 30, right = w-20, top = 14, bottom = h-24;
    const x = n => left+(right-left)*(n-stride)/(middle-2*stride);
    const tick = niceStep(Math.max(...points.map(d=>Math.max(d.padTie,d.exactTie)))/4);
    const y = r => bottom-(bottom-top)*r/(4*tick);
    const change = (tokens,rounds,active=m.active) => {
      p.tokens = tokens;
      p.rounds = rounds;
      const radio = document.querySelector(`input[name="padded"][value="${active}"]`);
      radio.checked = true;
      radio.dispatchEvent(new Event("change",{bubbles:true}));
    };
    if (el.lastModel !== m) {
      get("shortest").value = m.d.n;
      get("rounds").value = m.rounds;
      get("shortest").onchange = e => change(+e.target.value,m.rounds);
      get("rounds").onchange = e => {
        change(m.d.n,+e.target.value);
        // The length hasn't changed, so the warm trace is identical.
        window.__seek(duration);
      };
      get("jobs").innerHTML = m.plans.map((a,i) =>
        `<tr class="${i===m.active+1 ? "active" : ""}"><th scope="row" style="color:var(--${["ink","blue-ink","orange-ink"][i]})">${a.label}</th>
         <td>${a.cold}</td><td>${a.round}</td><td>${m.totals[i]}</td><td>${a.mem}</td></tr>`).join("");
      get("balance").textContent = m.detail;
      cv.setAttribute("aria-label",L("Input tokens, then rounds to match eager for exact and padded graphs. ","输入 token 数及分开建图、统一补齐追平 eager 所需的轮数。") +
        points.map(d=>`${d.n} → ${number(d.exactTie)}, ${number(d.padTie)}`).join(" · "));
    }
    el.lastModel = m;
    el.lastStyle = key;
    cv.onclick = e => {
      const rect = cv.getBoundingClientRect(), u = e.clientX-rect.left, v = e.clientY-rect.top;
      const nearest = points.reduce((a,b) => Math.abs(u-x(b.n)) < Math.abs(u-x(a.n)) ? b : a);
      const blue = Math.abs(v-y(nearest.exactTie)), orange = Math.abs(v-y(nearest.padTie));
      // Clicking a tick, or the shared marker, keeps the current plan.
      change(nearest.n,m.rounds,blue === orange || v > bottom ? m.active : +(orange < blue));
      const trace = get("trace");
      if (trace.getBoundingClientRect().top < 0) trace.scrollIntoView({block:"nearest"});
    };
    cv.style.height = h+"px";
    cv.width = Math.round(w*scale);
    cv.height = Math.round(h*scale);
    const g = cv.getContext("2d");
    g.setTransform(scale,0,0,scale,0,0);
    g.clearRect(0,0,w,h);
    g.font = "500 12px ui-monospace,Menlo,monospace";
    g.fillStyle = C["ink-2"]; g.textAlign = "right";
    g.strokeStyle = C.line; g.lineWidth = 1;
    for (let i=0;i<=4;i++) {
      const v = tick*i;
      g.beginPath(); g.moveTo(left,y(v)); g.lineTo(right,y(v)); g.stroke();
      g.fillText(String(v),left-9,y(v)+4);
    }
    g.textAlign = "center";
    for (const {n} of points) {
      const selected = n === m.d.n;
      if (selected) {
        g.fillStyle = C.fill; g.fillRect(x(n)-16,top-8,32,bottom-top+30);
      }
      g.fillStyle = selected ? C.ink : C["ink-2"];
      g.fillText(String(n),x(n),bottom+16);
    }
    // A hollow diamond surrounds the dot where both plans tie together.
    for (const i of [0,1]) {
      const col = C[i ? "orange-ink" : "blue-ink"], value = d => i ? d.padTie : d.exactTie;
      g.beginPath(); g.strokeStyle = col; g.lineWidth = i === m.active ? 2.8 : 1.6;
      points.forEach((d,j) => j ? g.lineTo(x(d.n),y(value(d))) : g.moveTo(x(d.n),y(value(d))));
      g.stroke();
      for (const d of points) {
        const u = x(d.n), v = y(value(d));
        g.beginPath(); g.lineWidth = 2;
        if (i) {
          g.moveTo(u,v-7); g.lineTo(u+7,v); g.lineTo(u,v+7); g.lineTo(u-7,v); g.closePath();
          g.fillStyle=C.paper; g.fill(); g.stroke();
        }
        if (!i || d.padTie === d.exactTie) {
          g.beginPath(); g.arc(u,v,3.5,0,Math.PI*2); g.fillStyle=C["blue-ink"]; g.fill();
        }
      }
    }
  }

  const {eager,exact,pad,padTie,exactTie,cross} = ref;
  const gain = eager.round-pad.round, extraSetup = exact.cold-pad.cold;
  const overhead = pad.round-exact.round;
  const job = a => total(a,horizon);
  return {
    view:"lanes", total:L("Round","每轮"), unit:L("ms","ms"), span:pad.round, ticks:6, model, extra,
    lede:L("Should you capture a CUDA graph for each input length or pad every batch to share one graph? Pick a plan to follow. Each point on the curve opens the launch trace for that input mix, and the table shows how the totals change as you run more rounds.",
      "每种输入长度各捕获一张 CUDA graph，还是把每批都补齐，共用一张图？选一个方案，点曲线上的点看这组输入的下发时间线，再到表里改轮数，看看总用时怎么变。"),
    head:L("Where does the time saved on launches go?","下发省下的时间花到哪儿去了？"),
    read:L("The traces show one round after setup. The underline follows the critical path, grey marks waiting and solid orange marks padding. Pick a block to inspect it.",
      "时间线画的是准备好之后的一轮。下划线标出关键路径，灰色表示等待，橙色实心块是补齐多算的时间。点方块看详情。"),
    controls:[
      {id:"padded",label:L("Which graph plan do you want to follow?","想跟踪哪种建图方案？"),value:true,
       options:[L("One per length","每种长度一张图"),L(`Pad to ${last}`,`统一补到 ${last}`)]}
    ],
    questions:[
      {k:L("01 / SETUP","01 / 准备时间"),q:L("Which plan catches eager first?","哪种方案先追平 eager？"),
       set:{padded:true,rounds:padTie},compare:"padded",
       predict:{ask:L(`Eager takes ${eager.round} ms per round. Separate graphs take ${exact.round} ms after ${exact.cold} ms of setup. Padding takes ${pad.round} ms after ${pad.cold} ms of setup. Assume both fit.`,
         `假设显存足够。eager 每轮 ${eager.round} ms，分开建图准备 ${exact.cold} ms，每轮 ${exact.round} ms。统一补齐准备 ${pad.cold} ms，每轮 ${pad.round} ms。`),
         options:[L("Separate graphs","分开建图"),L("One padded graph","统一补齐"),L("Same round","同一轮")],answer:1},
       says:L(`Padding saves ${gain} ms per round, so it ties eager at ${total(eager,padTie)} ms after ${padTie} rounds and wins from round ${padTie+1}. Separate graphs take ${exactTie} rounds to catch eager.`,
         `补齐每轮省 ${gain} ms，跑完 ${padTie} 轮和 eager 都用 ${total(eager,padTie)} ms，从第 ${padTie+1} 轮起更快。分开建图要 ${exactTie} 轮才追平 eager。`),
       check:m=>m.active===1 && m.rounds===6 && m.d.n===64 && m.d.padTie===6 && m.d.exactTie===9 &&
         m.d.eager.round===21 && m.d.pad.cold===18 && m.d.exact.cold===54 &&
         m.traces[0].end===15 && m.traces[1].end===18 && m.d.eager.round-m.d.pad.round===3 &&
         m.totals[0]===126 && m.totals[2]===126 && total(m.d.pad,7)<total(m.d.eager,7) &&
         total(m.d.exact,9)===total(m.d.eager,9) &&
         points.every(d=>d.exactTie===9 && Math.abs(total(d.pad,d.padTie)-total(d.eager,d.padTie))<1e-8 &&
           Math.abs(total(d.exact,d.cross)-total(d.pad,d.cross))<1e-8 && d.pad.mem<=budget && d.exact.mem>budget)},
      {k:L("02 / CROSSOVER","02 / 反超"),q:L("When do separate graphs catch the padded graph?","分开建图多久能追平统一补齐？"),
       set:{padded:false,rounds:cross},compare:"padded",
       predict:{ask:L(`With room for either plan, separate graphs cost ${extraSetup} ms more to prepare but skip ${overhead} ms of padding each round. When do the totals tie?`,
         `显存够用时，分开建图要多花 ${extraSetup} ms 准备，但每轮少算 ${overhead} ms 的补齐部分。跑多少轮总用时相同？`),
         options:[exactTie,horizon,cross].map(roundsText),answer:2},
       says:L(`After ${cross} rounds both plans take ${total(exact,cross)} ms. From round ${cross+1}, separate graphs pull ahead by another ${overhead} ms each round.`,
         `${cross} 轮后两种方案都用 ${total(exact,cross)} ms。从第 ${cross+1} 轮起，分开建图每轮多领先 ${overhead} ms。`),
       check:m=>m.active===0 && m.rounds===12 && m.cross===12 && m.totals[1]===234 && m.totals[2]===234 &&
         m.d.exact.cold-m.d.pad.cold===36 && m.traces[1].end-m.traces[0].end===3 &&
         sum(m.traces[1].rows[1].boxes.filter(b=>b.highlight).map(b=>b.t1-b.t0))===3 &&
         total(m.d.pad,13)-total(m.d.exact,13)===3},
      {k:L("03 / MEMORY","03 / 显存"),q:L("Which plan would you deploy?","上线选哪种方案？"),
       set:{padded:true,rounds:horizon},compare:"padded",
       predict:{ask:L(`You’ll run ${horizon} rounds with ${budget} MiB free. Each graph reserves ${mibPerToken} MiB per token it can hold. The batches have ${first}, ${middle} and ${last} tokens. Which plan finishes soonest and fits?`,
         `要跑 ${horizon} 轮，可用显存 ${budget} MiB。每张图按容量每个 token 预留 ${mibPerToken} MiB。三批分别有 ${first}、${middle}、${last} 个 token。能放得下的方案里哪个最快？`),
         options:[names[2],names[0],names[1]],answer:0},
       says:L(`Separate graphs would finish in ${job(exact)} ms but need ${exact.mem} MiB. The padded graph fits in ${pad.mem} MiB and finishes in ${job(pad)} ms, saving ${job(eager)-job(pad)} ms over eager.`,
         `分开建图只用 ${job(exact)} ms，却需要 ${exact.mem} MiB。统一补齐只占 ${pad.mem} MiB，用时 ${job(pad)} ms，比 eager 省 ${job(eager)-job(pad)} ms。`),
       check:m=>m.rounds===15 && m.active===1 && budget===192 && mibPerToken===1 &&
         m.d.exact.batches.map(a=>a.n).join(",")==="64,96,128" &&
         m.d.exact.mem===288 && m.d.exact.mem>budget && m.d.pad.mem===128 && m.d.pad.mem<=budget &&
         m.totals[0]===315 && m.totals[1]===279 && m.totals[2]===288 && m.delta===27}
    ],
    how:[
      [L("Time the same batches","给同一组 batch 计时"),
       L(`Eager launches kernels one by one, spending ${dispatch} ms per batch. Copying the input and launching a captured graph takes ${launch} ms. Both paths compute ${tokensPerMs} tokens per ms, including masked positions.`,
         `eager 逐个下发 kernel，每批花 ${dispatch} ms。重放时拷贝输入并下发整张图共用 ${launch} ms。两条路径每毫秒都算 ${tokensPerMs} 个 token，被 mask 掉的位置也算。`)],
      [L("Count how often you reuse each graph","算每张图能复用几次"),
       L(`Each shape takes ${compile} ms to compile, ${warmup} ms to warm up and ${capture} ms to capture. The curve divides total setup by the saving per round. If the result falls between rounds, the next full round puts you ahead.`,
         `每种形状编译用 ${compile} ms，预热 ${warmup} ms，捕获 ${capture} ms。曲线用总准备时间除以每轮省下的时间。算出来有小数时，跑完下一整轮就领先了。`)],
      [L("Check the shortest batch","用最短的一批验算"),
       L("It has the most padding, so mask those positions and compare valid outputs with eager at your chosen tolerance. For random kernels, match the initial RNG state and check that successive replays advance it.",
         "最短的一批补得最多。把补齐的位置 mask 掉，检查有效位置的输出和 eager 的差距是否在容差内。如果 kernel 用到随机数，先对齐随机数生成器的初始状态，再检查连续重放时状态是否按预期推进。")]
    ],
    fine:L(`These are the episode’s illustrative costs. Batches run in sequence and each graph keeps a private buffer of ${mibPerToken} MiB per token of capacity. The curve varies the first batch in ${stride}-token steps from the original lab and holds the other two at ${middle} and ${last}. It assumes enough memory to time both plans. The deployment decision allows ${budget} MiB for graphs.`,
      `用时沿用讲解里的示例。各批串行，每张图独占缓冲区，按容量每个 token 预留 ${mibPerToken} MiB。曲线沿用原实验的 ${stride} 个 token 间隔，只改第一批，后两批固定为 ${middle} 和 ${last}。计时假设显存充足，上线时留给图的显存为 ${budget} MiB。`)
  };
})();

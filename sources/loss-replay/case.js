/* Loss replay, as an investigation: one loss spike, two spare GPUs, and the checklist an engineer works down.
   Built by scripts/lab.py into episodes/loss-replay/interactive.html; walked headless by scripts/case_check.py.
   The case matches the episode: a batch of 4 short questions with one-token answers, split over 2 GPUs,
   answers 1-3 scoring 1.20 and answer 4 scoring 11.60, so the mean is 15.20 / 4 = 3.80.
   Three causes give that same spike. The losses for other weights, for repacking and under the bug are made up. */
const SPIKE = 1840, CKPT = 1750, NEWCODE = 1600, X0 = 1560, X1 = 1900;
const REC = [1.20, 1.20, 1.20, 11.60];
const f2 = x => x.toFixed(2);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < .005);
const code = s => `<code>${s}</code>`;
const ANS = { label: "blue", code: "blue", hard: "periwinkle" };            // what the source says
const TGT = { label: "red", code: "blue", hard: "periwinkle" };             // what the shard holds
const QS = ["What shape has three sides?", "What is 7 + 5?", "What is the opposite of hot?", "What color is the square?"];
const IDS = [50117, 50140, 50188, 50213];
const TOK = ["triangle", "12", "cold"];

/* the replay: per-answer losses from some weights, under some code, for the spike batch or an ordinary one */
function replay(k, o) {
  const bug = k === "code" && o.code === "new" && o.pack !== "repack" && o.batch !== "control" && !o.fixed;   // only at a sequence's very end
  const wrong4 = o.batch !== "control" && (k !== "code" ? !(k === "label" && o.fixed) : bug);
  if (o.batch === "control") return o.w === "before" ? [1.22, 1.19, 1.21, 1.22] : [1.27, 1.24, 1.25, 1.26];
  const base = o.w === "ckpt" ? [1.27, 1.31, 1.24] : o.w === "after" ? [1.18, 1.19, 1.18] : [1.20, 1.20, 1.20];
  const packed = o.pack === "repack" ? (o.w === "ckpt" ? [1.30, 1.25, 1.24] : o.w === "after" ? [1.21, 1.15, 1.18] : [1.23, 1.17, 1.20]) : base;
  const hi = o.w === "ckpt" ? 12.30 : o.w === "after" ? 9.89 : 11.60, lo = o.w === "ckpt" ? 1.28 : o.w === "after" ? 1.19 : 1.20;
  return [...packed, wrong4 ? hi : lo];
}

function curve() {   // the run's loss, step by step, around the spike
  const R = makeRng(7), pts = [];
  for (let s = X0; s <= X1; s++) pts.push([s, s === SPIKE ? 3.80 : s === SPIKE + 1 ? 1.21 : 1.25 - (s - X0) * 1.2e-4 + (R() - .5) * .07]);
  return pts;
}
const CURVE = curve();

const CASE = {
  lede: L("This page puts you at the desk with one loss spike and two spare GPUs. Work down the checklist on the left in order. Each step opens only when the one before it passes, as in a real investigation. The three cases show the same spike with different causes, so the same steps lead to different answers.",
    "这个页面把你放到排查现场：一个 loss 尖峰，两块空闲的 GPU。按左边的清单一步步往下做，上一步过关，下一步才打开，和真实排障一样。三个案例的尖峰一模一样，原因各不相同，同样的步骤会把你带到不同的答案。"),
  symptom: L("<b>Simulated case · step 1,840</b><br>A fine-tuning run's loss sits near 1.2, jumps to 3.80 for one step, and is back at 1.21 the next. Was it the data or the code?",
    "<b>模拟案例 · 第 1,840 步</b><br>一个微调任务的 loss 一直在 1.2 左右，这一步跳到 3.80，下一步又回到 1.21。是数据的问题，还是代码的问题？"),
  cases: [
    { k: "label", name: L("Case 1", "案例 1"), found: L("a wrong label", "标注错了") },
    { k: "code", name: L("Case 2", "案例 2"), found: L("a bug in the new code", "新代码有 bug") },
    { k: "hard", name: L("Case 3", "案例 3"), found: L("a correct hard example", "正确但难的样本") },
  ],
  start: k => ({ k, n: 0, from: "ckpt", replays: [], grid: {}, inside: [], decided: null, repro: false }),

  steps: [
    {
      k: "reproduce", short: L("Replay", "重放"),
      title: L("Does the replay match the run?", "重放能对上原来的 loss 吗？"),
      why: L("Before you test anything, make the replay give exactly what the run recorded. If it doesn't, any difference you see later could come from the replay itself.",
        "改任何东西之前，先让重放得出和训练记录一模一样的结果。对不上的话，后面看到的任何差别都可能是重放自己造成的。"),
      picks: [
        { id: "w", label: L("Start from which weights", "从哪份权重开始"), value: "ckpt",
          opts: [["ckpt", L("The last checkpoint, step 1,750", "最近的 checkpoint，第 1,750 步")], ["before", L("The copy saved right before step 1,840's update", "第 1,840 步更新前存下的那份")], ["after", L("The weights after step 1,840's update", "第 1,840 步更新之后的权重")]],
          hint: L("A checkpoint is what's usually on disk. This run also copies the weights whenever a step's loss jumps.", "平时磁盘上只有 checkpoint。这个任务还会在 loss 突跳时，把那一步更新前的权重另存一份。") },
        { id: "pack", label: L("How the batch is packed", "batch 怎么打包"), value: "keep",
          opts: [["keep", L("As the run packed it, 1 and 2 on GPU 0, 3 and 4 on GPU 1", "和训练时一样，1、2 在 GPU 0，3、4 在 GPU 1")], ["repack", L("Let the replay script pack it again", "让重放脚本重新打包")]] },
      ],
      act: L("Run the replay", "运行重放"),
      preview: (S, p) => { S.from = p.w; },
      run(S, p) {
        const per = replay(S.k, { w: p.w, pack: p.pack, code: "new" }), m = mean(per);
        let r;
        if (same(per, REC)) { S.repro = true; S.grid.newspike = { loss: m, n: S.n }; r = { cls: "good", pass: true, head: L("It matches the run", "对上了"), text: L(`Mean ${f2(m)}, and each answer scores what the run recorded, 1.20, 1.20, 1.20 and 11.60.`, `均值 ${f2(m)}，四个答案的分数也和记录逐个一致：1.20、1.20、1.20、11.60。`) }; }
        else if (p.w !== "before") r = { cls: "bad", head: L(`${f2(m)} against the recorded 3.80`, `得到 ${f2(m)}，记录是 3.80`),
          text: p.w === "ckpt" ? L("These weights are 90 steps older, so every answer scores differently. This replay isn't the step that spiked.", "这份权重早了 90 步，每个答案的分数都变了，重放的已经不是出尖峰的那一步。")
            : L("These weights already took step 1,840's update, so the model has partly learned from this very batch.", "这份权重已经用这个 batch 更新过一次，模型已经从它身上学到了一点。") };
        else if (Math.abs(m - 3.80) < .005) r = { cls: "warn", head: L("The mean matches, but two answers don't", "均值对上了，但有两个答案对不上"),
          text: L(`Repacking let attention cross between examples 1 and 2, so they score ${f2(per[0])} and ${f2(per[1])} instead of 1.20. A matching mean can hide that.`, `重新打包后，第 1、2 条之间的注意力不再隔开，它们的分数变成 ${f2(per[0])} 和 ${f2(per[1])}，不再是 1.20。只看均值会把这种差别藏起来。`) };
        else r = { cls: "bad", head: L(`The spike is gone, ${f2(m)}`, `尖峰消失了，只有 ${f2(m)}`),
          text: L("Whatever caused it depends on how the batch was packed, so this replay can't show it.", "原因和打包方式有关，所以这次重放看不到它。") };
        S.replays.push({ n: S.n, loss: m, cls: r.cls });
        return r;
      }
    },
    {
      k: "bisect", short: L("Test", "对照"),
      title: L("Is it the batch or the code?", "是 batch 的问题，还是代码的问题？"),
      why: L("The run switched to new packing code at step 1,600. From the same weights, change one thing per replay, either the batch or the code, so each result points at one cause.",
        "训练在第 1,600 步换上了新的打包代码。从同一份权重出发，每次重放只改一样，要么换 batch，要么换代码，这样每个结果只指向一个原因。"),
      picks: [
        { id: "code", label: L("Code", "代码"), value: "new", opts: [["new", L("The run's code, new packing", "训练用的代码，新的打包")], ["old", L("The code before the change", "改动之前的代码")]] },
        { id: "batch", label: L("Batch", "batch"), value: "control", opts: [["spike", L("The spike batch, step 1,840", "出尖峰的 batch，第 1,840 步")], ["control", L("An ordinary batch, step 1,839", "一个普通的 batch，第 1,839 步")]] },
      ],
      act: L("Run this replay", "运行这次重放"),
      run(S, p) {
        const per = replay(S.k, { w: "before", code: p.code, batch: p.batch }), m = mean(per), key = p.code + p.batch;
        S.grid[key] = { loss: m, n: S.n };
        let r;
        if (key === "newspike") r = { cls: "info", head: L(`${f2(m)} again`, `还是 ${f2(m)}`), text: L("That's the reproduction. Change one thing.", "这就是刚才的复现。改一样再试。") };
        else if (key === "oldcontrol") r = { cls: "warn", head: L("Two things changed at once", "一次改了两样"), text: L(`The loss is ${f2(m)}, but with both the code and the batch changed, you can't tell which one brought it down.`, `loss 是 ${f2(m)}，但代码和 batch 都换了，分不清是哪一样让它降下来的。`) };
        else if (key === "newcontrol") r = { cls: "info", head: L(`New code, ordinary batch, ${f2(m)}`, `新代码、普通 batch，${f2(m)}`), text: L("So the new code doesn't spike on every batch.", "所以新代码不是每个 batch 都出尖峰。") };
        else r = { cls: "info", head: L(`Old code, spike batch, ${f2(m)}`, `旧代码、尖峰 batch，${f2(m)}`), text: m > 3 ? L("The old code spikes on this batch too.", "旧代码跑这个 batch 也出尖峰。") : L("The old code handles this batch normally.", "旧代码跑这个 batch 一切正常。") };
        if (S.grid.newcontrol && S.grid.oldspike && key !== "newspike" && key !== "oldcontrol") {
          const follows = S.grid.oldspike.loss > 3;
          r = { cls: "good", pass: true, what: r.head,
            head: follows ? L("The spike follows the batch", "尖峰跟着 batch 走") : L("It takes this batch and the new code", "要这个 batch 加上新代码才出尖峰"),
            text: follows ? L("Whichever code runs it, this batch gives 3.80, and an ordinary batch gives about 1.2. Look inside the batch next.", "不管用哪版代码，这个 batch 都是 3.80，普通 batch 都在 1.2 左右。下一步看 batch 里面。")
              : L("Only the new code on this batch gives 3.80. The old code handles this batch, and the new code handles other batches. Look inside the batch to find where the two versions differ.", "只有新代码跑这个 batch 才是 3.80。旧代码跑它没事，新代码跑别的 batch 也没事。下一步看 batch 里面，找两版代码在哪里分叉。") };
        }
        S.replays.push({ n: S.n, loss: m, cls: r.cls });
        return r;
      }
    },
    {
      k: "inside", short: L("Look inside", "看 batch 内部"),
      title: L("Which answer carries the loss?", "loss 集中在哪个答案上？"),
      why: L("The replay can print every scored position with its token and its loss. Pick the code to print it under.", "重放可以把每个被计分的位置、它的 token 和 loss 都打出来。选一版代码来看。"),
      picks: [{ id: "code", label: L("Code", "代码"), value: "new", opts: [["new", L("The run's code, new packing", "训练用的代码，新的打包")], ["old", L("The code before the change", "改动之前的代码")]] }],
      act: L("Print the scored positions", "打印计分位置"),
      run(S, p) {
        if (!S.inside.includes(p.code)) S.inside.push(p.code);
        const per = replay(S.k, { w: "before", code: p.code });
        if (per[3] < 3) return { cls: "info", head: L("Nothing stands out", "看不出异常"), text: L("Under the old code every answer scores about 1.20. Look under the code that spikes.", "旧代码下每个答案都在 1.20 左右。去看会出尖峰的那版代码。") };
        if (S.k === "code") return { cls: "good", pass: true, head: L("Example 4 scores 11.60 at the wrong position", "第 4 条在错误的位置上计分，得了 11.60"),
          text: L("The new code scores the question's last token, ?, instead of the answer. Example 4 is the one that ends exactly where GPU 1's packed sequence ends.", "新代码计分的是问题的最后一个 token「?」，不是答案。第 4 条正好在 GPU 1 的打包序列末尾结束。") };
        return { cls: "good", pass: true, head: L("Example 4 carries 11.60 of the 15.20", "第 4 条一条就占了 15.20 里的 11.60"),
          text: L(`Its scored token is its answer, ${TGT[S.k]}. The other three score 1.20 each.`, `它被计分的就是答案 ${TGT[S.k]}，另外三条各 1.20。`) };
      }
    },
    {
      k: "decide", short: L("Decide", "下结论"),
      title: L("Is the data wrong, the code, or neither?", "错在数据、代码，还是都没错？"),
      why: L("Before you change data, read the original document next to what the shard holds. A correct but rare answer can score high too.", "改数据之前，先把原始文档和分片里存的内容放在一起读。答案正确但很少见，loss 也可能很高。"),
      picks: [{ id: "fix", label: L("Your call", "你的判断"), value: "label",
        opts: [["label", L("Fix example 4's label", "改正第 4 条的标注")], ["code", L("Fix the new code's answer mask", "修新代码的答案 mask")], ["none", L("Change nothing, it's a correct hard example", "什么都不改，这是一条正确但难的样本")]] }],
      act: L("Decide", "就这么定"),
      run(S, p) {
        const ok = { label: "label", code: "code", hard: "none" }[S.k] === p.fix;
        if (ok) S.decided = p.fix;
        const T = {
          label: { label: [L("The label is wrong", "标注错了"), L("The source says blue, and the shard says red.", "原始文档写的是 blue，分片里却是 red。")],
            code: [L("Not the code", "不是代码的问题"), L("The old code gives the same 3.80 on this batch.", "旧代码跑这个 batch 也是 3.80。")],
            none: [L("The source disagrees", "原始文档和它对不上"), L("The source says blue. Leaving red teaches the model a wrong answer.", "原始文档写的是 blue。留着 red，就是在教模型一个错的答案。")] },
          code: { label: [L("The label is right", "标注没错"), L("The source and the shard both say blue. Changing it would break correct data.", "原始文档和分片都是 blue。改了它反而把正确的数据改坏。")],
            code: [L("It's the new code", "是新代码的问题"), L("The label matches the source, and only the new code scores the wrong position.", "标注和原始文档一致，只有新代码在错误的位置上计分。")],
            none: [L("It's not a hard example", "这不是难样本"), L("The old code scores it at 1.20, so 11.60 under the new code is a bug.", "旧代码给它打 1.20，新代码下的 11.60 是 bug。")] },
          hard: { label: [L("The label is right", "标注没错"), L("The source says periwinkle too. Editing it would make correct data wrong.", "原始文档写的也是 periwinkle。改了它就把正确的数据改错了。")],
            code: [L("Not the code", "不是代码的问题"), L("The old code gives the same 3.80 on this batch.", "旧代码跑这个 batch 也是 3.80。")],
            none: [L("Nothing is broken", "没有东西坏了"), L("The source says periwinkle too. The model rarely sees that word, so it scores high, and the next step was back at 1.21.", "原始文档写的也是 periwinkle。模型很少见到这个词，所以 loss 很高，下一步就回到了 1.21。")] },
        }[S.k][p.fix];
        return { cls: ok ? "good" : "bad", pass: ok, head: T[0], text: T[1] };
      }
    },
    {
      k: "verify", short: L("Verify", "验证"),
      title: L("Check the fix and keep a test", "验证修复，留一个测试"),
      why: L("Replay the spike batch from the same weights with your decision in place. Then decide what to keep, so the same problem is caught next time.", "从同一份权重出发，按你的结论再重放一次出尖峰的 batch。然后决定留下什么，让下次同样的问题能被抓住。"),
      picks: [{ id: "keep", label: L("Afterwards", "之后"), value: "test", opts: [["test", L("Save the spike batch and its result as a test", "把这个 batch 和结果存成测试")], ["none", L("Move on without a test", "不留测试，直接继续")]] }],
      act: L("Replay with the fix", "带上修复重放"),
      run(S, p) {
        const per = replay(S.k, { w: "before", code: "new", fixed: S.k !== "hard" }), m = mean(per), keep = p.keep === "test";
        S.replays.push({ n: S.n, loss: m, cls: keep ? "good" : "warn" });
        S.fixedLoss = m;
        const head = S.k === "hard" ? L("Nothing to fix, and the run moved on", "没有要修的，训练也已经恢复") : L(`Back to ${f2(m)}`, `回到了 ${f2(m)}`);
        const text = {
          label: L("With blue as the target, example 4 scores 1.20.", "目标改成 blue 后，第 4 条得 1.20。"),
          code: L("With the mask fixed, the new code scores the answer blue at 1.20.", "修好 mask 后，新代码给答案 blue 计分，得 1.20。"),
          hard: L("The replay still gives 3.80, as it should, and the next step was 1.21.", "重放仍然是 3.80，本该如此，下一步也已经是 1.21。"),
        }[S.k];
        if (keep) return { cls: "good", pass: true, head, text: text + " " + {
          label: L("Keeping the original and the fixed example as a test catches the same mistake next time.", "把原来的和改正后的样本都存成测试，下次同样的错误会被抓住。"),
          code: L("A test with an example that ends exactly at a sequence's end keeps the bug from coming back.", "加一个正好在序列末尾结束的样本做测试，这个 bug 就回不来。"),
          hard: L("Saving it as a known hard example means its next spike isn't investigated from scratch.", "把它记成已知的难样本，下次它再出尖峰，就不用从头查一遍。"),
        }[S.k] };
        return { cls: "warn", head: L(head + ", but nothing will catch it again", head + "，但下次没人会发现"), text: text + " " + L("Without a test, the same problem can come back unnoticed.", "不留测试，同样的问题回来时没人会注意到。") };
      }
    },
  ],

  solved: S => ({
    label: L("Example 4's target said red, but its source says blue. Fixing the label brought the replay back to 1.20.", "第 4 条的目标写的是 red，原始文档写的是 blue。改正标注后，重放回到 1.20。"),
    code: L("The new packing code scored the wrong position for an example that ends exactly at the end of a packed sequence. Fixing the answer mask brought the replay back to 1.20.", "新的打包代码，在样本正好落在打包序列末尾时，计分位置错了一位。修好答案 mask 后，重放回到 1.20。"),
    hard: L("Example 4's answer is a rare word, periwinkle, and both the source and the shard have it right. Nothing needed fixing.", "第 4 条的答案是一个少见的词 periwinkle，原始文档和分片都写对了，没有东西需要修。"),
  })[S.k],

  evidence: {
    height: w => w < 560 ? 250 : 280,
    title: S => L("THE RUN'S LOSS, AND EVERY REPLAY OF ITS SPIKE", "训练的 loss，以及对尖峰的每次重放"),
    note: S => CASE.cases.find(c => c.k === S.k).name,
    legend: [["ink-3", L("Training loss", "训练 loss"), "line"], ["red", L("Recorded 3.80", "记录的 3.80"), "dash"], ["green", L("Replay passes a check", "重放过关"), "dot"], ["blue", L("A test result", "测试结果"), "dot"], ["amber", L("Ambiguous", "说明不了问题"), "dot"], ["red", L("Doesn't match the run", "和训练对不上"), "dot"]],
    draw(g, w, h, C, S, K, e) {
      const small = w < 560, rw = small ? Math.max(120, w * .4) : Math.max(170, w * .32), x0 = 34, x1 = w - rw - (small ? 10 : 22), y0 = 18, y1 = h - 34, top = 4.5;
      const X = s => x0 + (s - X0) / (X1 - X0) * (x1 - x0), Y = v => y1 - Math.min(v, top) / top * (y1 - y0);
      const rx0 = w - rw, mono = n => `600 ${n}px ui-monospace,Menlo,monospace`;
      g.font = mono(11); g.textAlign = "right"; g.textBaseline = "middle";
      for (const v of [0, 1, 2, 3, 4]) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(w - 4, Y(v)); g.stroke(); g.fillStyle = C.ink3; g.fillText(String(v), x0 - 6, Y(v)); }
      g.textBaseline = "alphabetic";
      /* markers on the step axis: the code change and the last checkpoint */
      const vmark = (s, c, t, row) => { g.strokeStyle = c; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(s), y0); g.lineTo(X(s), y1); g.stroke(); g.setLineDash([]); g.fillStyle = c; g.font = mono(small ? 10 : 11); g.textAlign = "left"; g.fillText(t, X(s) + 4, y0 + 10 + row * 14); };
      vmark(NEWCODE, C.blue, small ? L("new code", "新代码") : L("new packing code", "新的打包代码"), 0);
      vmark(CKPT, C.ink3, small ? "ckpt" : L("checkpoint", "checkpoint"), 1);
      g.fillStyle = C.ink3; g.font = mono(11); g.textAlign = "center";
      for (const s of small ? [1600, 1840] : [1600, 1700, 1750, 1840]) g.fillText(s.toLocaleString("en-US"), X(s), y1 + 16);
      g.textAlign = "left"; g.fillText(L("step", "步"), x0, y1 + 30);
      /* the curve */
      g.strokeStyle = C.ink3; g.lineWidth = 1.5; g.beginPath(); CURVE.forEach(([s, v], i) => i ? g.lineTo(X(s), Y(v)) : g.moveTo(X(s), Y(v))); g.stroke();
      g.fillStyle = C.red; g.beginPath(); g.arc(X(SPIKE), Y(3.8), 4.5, 0, 7); g.fill();
      g.font = `700 ${small ? 11 : 12}px ui-monospace,Menlo,monospace`; g.textAlign = "right"; g.fillText("3.80", X(SPIKE) - 8, Y(3.8) + 4);
      /* where the replay starts: the ring moves with the weights you pick */
      const fs = S.repro ? "before" : S.from, at = fs === "ckpt" ? [CKPT, CURVE[CKPT - X0][1]] : fs === "after" ? [SPIKE + 1, 1.21] : [SPIKE, 3.8];
      g.strokeStyle = C.blue; g.lineWidth = 2; g.beginPath(); g.arc(X(at[0]), Y(at[1]), 9, 0, 7); g.stroke();
      g.setLineDash([2, 4]); g.beginPath(); g.moveTo(X(at[0]) + 9, Y(at[1])); g.lineTo(rx0 + 6, Y(at[1])); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.blueInk; g.font = mono(small ? 10 : 11); g.textAlign = "left";
      const lab = L("replays start here", "重放从这里开始"), ly = at[1] > 2 ? Y(at[1]) - 14 : Y(at[1]) + 22, lx = Math.min(X(at[0]) - 30, x1 - g.measureText(lab).width);
      g.fillText(lab, Math.max(x0 + 2, lx), ly);
      /* the replays, on the same scale */
      g.fillStyle = C.paper; K.round(g, rx0, y0 - 8, rw - 4, y1 - y0 + 16, 10); g.fill(); g.strokeStyle = C.line2; g.lineWidth = 1; g.stroke();
      g.fillStyle = C.ink3; g.font = mono(small ? 10 : 11); g.textAlign = "left"; g.fillText(L("REPLAYS", "重放"), rx0 + 10, y0 + 6);
      g.strokeStyle = C.red; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X(SPIKE) + 6, Y(3.8)); g.lineTo(w - 8, Y(3.8)); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.red; g.textAlign = "right"; g.fillText(L("recorded", "记录"), w - 12, Y(3.8) - 6);
      const R = S.replays, fitN = Math.max(1, Math.floor((rw - 30) / (small ? 20 : 24))), shown = R.slice(-fitN), dx = Math.min(small ? 20 : 24, (rw - 30) / Math.max(1, shown.length));
      shown.forEach((r, i) => {
        const newest = i === shown.length - 1, t = newest ? e : 1, x = rx0 + 18 + i * dx, y = Y(4.4) + (Y(r.loss) - Y(4.4)) * t;   // the newest one drops in
        const c = { good: C.green, info: C.blue, warn: C.amber, bad: C.red }[r.cls] || C.ink3, rad = small ? 8 : 9;
        g.fillStyle = c; g.globalAlpha = .25 + .75 * t; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.globalAlpha = 1;
        g.fillStyle = C.paper; g.font = `700 ${small ? 9 : 10}px ui-monospace,Menlo,monospace`; g.textAlign = "center"; g.fillText(String(r.n), x, y + 3.5);
      });
      if (!R.length) { g.fillStyle = C.ink3; g.font = `500 ${small ? 11 : 12}px Inter,system-ui,sans-serif`; g.textAlign = "center"; K.lines(g, L("Each replay lands here, at its loss", "每次重放都落在这里，高度就是它的 loss"), rw - 24).forEach((s, k) => g.fillText(s, rx0 + rw / 2 - 2, Y(2.2) + k * 15)); }
    }
  },

  panels: [
    { show: (S, open) => open <= 1, title: () => L("What the run saved at step 1,840", "训练在第 1,840 步存下的东西"),
      html: S => `<table><tr><td class="dim">${L("Weights", "权重")}</td><td>${L("a copy from right before this step's update. The last checkpoint is step 1,750.", "这一步更新之前的一份拷贝。最近的 checkpoint 是第 1,750 步。")}</td></tr>
        <tr><td class="dim">${L("Batch", "batch")}</td><td class="mono">${IDS.join(", ")}</td></tr>
        <tr><td class="dim">${L("Packing", "打包")}</td><td>${L("examples 1 and 2 on GPU 0, 3 and 4 on GPU 1, attention kept inside each example", "第 1、2 条在 GPU 0，第 3、4 条在 GPU 1，注意力只在每条样本内部")}</td></tr>
        <tr><td class="dim">${L("Code", "代码")}</td><td>${L("commit", "提交")} ${code("a41f")}, ${L("the new packing, running since step 1,600. The one before is", "新的打包，从第 1,600 步开始用。之前的是")} ${code("7c2e")}</td></tr>
        <tr><td class="dim">${L("Loss per answer", "每个答案的 loss")}</td><td class="mono">1.20 · 1.20 · 1.20 · 11.60 → ${L("mean", "均值")} 3.80</td></tr></table>` },
    { show: (S, open, reached) => reached >= 1, title: () => L("One change at a time, from the same weights", "同一份权重，一次只改一样"),
      html: S => {
        const cell = k => { const c = S.grid[k]; return c ? `<span class="${c.loss > 3 ? "hl" : "ok"}">${f2(c.loss)}</span> <span class="dim">#${c.n}</span>` : `<span class="dim">${L("not run", "还没跑")}</span>`; };
        return `<table><tr><th></th><th>${L("Spike batch, step 1,840", "尖峰 batch，第 1,840 步")}</th><th>${L("Ordinary batch, step 1,839", "普通 batch，第 1,839 步")}</th></tr>
          <tr><th>${L("New code", "新代码")} ${code("a41f")}</th><td>${cell("newspike")}</td><td>${cell("newcontrol")}</td></tr>
          <tr><th>${L("Old code", "旧代码")} ${code("7c2e")}</th><td>${cell("oldspike")}</td><td>${cell("oldcontrol")}</td></tr></table>`;
      } },
    { show: S => S.inside.length > 0, title: () => L("Inside the spike batch, each scored position", "尖峰 batch 内部，每个计分位置"),
      html: S => {
        const cols = S.inside.map(c => [c, replay(S.k, { w: "before", code: c })]);
        const head = cols.map(([c]) => `<th>${c === "new" ? L("Scored, new code", "新代码计分") : L("Scored, old code", "旧代码计分")}</th><th>loss</th>`).join("");
        const rows = QS.map((q, i) => `<tr><td class="mono">${i + 1}</td><td class="dim">GPU ${i < 2 ? 0 : 1}</td><td>${q}</td><td>${code(i < 3 ? TOK[i] : TGT[S.k])}</td>` + cols.map(([c, per]) => {
          const wrongPos = S.k === "code" && c === "new" && i === 3, tok = wrongPos ? "?" : i < 3 ? TOK[i] : TGT[S.k];
          return `<td>${wrongPos ? `<span class="hl">${code(tok)} ${L("(the question)", "（问题）")}</span>` : code(tok)}</td><td class="mono"><span class="${per[i] > 3 ? "hl" : ""}">${f2(per[i])}</span></td>`;
        }).join("") + `</tr>`).join("");
        return `<table><tr><th>#</th><th></th><th>${L("Question", "问题")}</th><th>${L("Target", "目标")}</th>${head}</tr>${rows}</table>`;
      } },
    { show: (S, open) => open >= 3, title: () => L("Example 4, in the source and in the shard", "第 4 条：原始文档 vs 分片"),
      html: S => `<table><tr><td class="dim">${L("Source document", "原始文档")}</td><td>${L("image", "图片")} <span class="mono">#${IDS[3]}</span>, ${L("caption", "图片说明")} ${code("a " + ANS[S.k] + " square on a white background")}</td></tr>
        <tr><td class="dim">${L("Question", "问题")}</td><td>${QS[3]}</td></tr>
        <tr><td class="dim">${L("Answer in the source", "原始文档的答案")}</td><td>${code(ANS[S.k])}</td></tr>
        <tr><td class="dim">${L("Target in the shard", "分片里的目标")}</td><td><span class="${TGT[S.k] === ANS[S.k] ? "ok" : "hl"}">${code(TGT[S.k])}</span></td></tr></table>` },
  ],

  how: [
    [L("The spike hook", "尖峰钩子"), L("When a step's loss jumps, the run copies the weights from before that step's update, the batch's example ids, how they were packed, and the loss of every scored answer. Without that copy, the nearest thing is a checkpoint, often hundreds of steps older.", "某一步 loss 突跳时，训练把这一步更新前的权重、batch 里的样本编号、打包方式和每个计分答案的 loss 都存下来。没有这份拷贝，最近的只有 checkpoint，往往早了几百步。")],
    [L("Reproduce first", "先复现"), L("A replay loads those weights on two GPUs, packs the batch the same way, keeps attention inside each example, and never updates the weights. It counts only if the mean and every answer's score match the record.", "重放把这份权重加载到两块 GPU 上，用同样的方式打包，注意力只在每条样本内部，而且从不更新权重。只有均值和每个答案的分数都和记录一致，才算复现。")],
    [L("One change per replay", "每次只改一样"), L("From the same weights, swap either the batch for an ordinary one or the code for the version before the change. Changing both at once can bring the loss down without telling you why.", "从同一份权重出发，要么把 batch 换成普通的，要么把代码换回改动之前的版本。两样一起改，loss 可能降下来，却说明不了原因。")],
    [L("Look inside the batch", "看 batch 内部"), L("The replay prints each scored position with its token and loss. One answer carrying most of the loss points at that example, and a scored token that isn't the answer points at the code.", "重放把每个计分位置的 token 和 loss 打出来。一个答案占了大部分 loss，问题在那条样本上；计分的 token 不是答案，问题在代码上。")],
    [L("Read the source", "读原始文档"), L("Compare the original document with what the shard holds before editing data. A wrong label, a code bug and a correct but rare answer can all give the same spike.", "改数据之前，先把原始文档和分片里的内容对一遍。标注错误、代码 bug、答案正确但罕见，都可能造成同样的尖峰。")],
    [L("Fix, replay, keep a test", "修复、重放、留测试"), L("Replay from the same weights with the fix. Keep the batch as a test, so the same problem is caught the next time it shows up.", "带上修复，从同一份权重再重放一次。把这个 batch 留作测试，同样的问题再出现时就能被抓住。")],
  ],
  fine: L("This is a simulated case, built to match the episode. The run fine-tunes a small vision-language model, and its batch of 4 short questions, each with a one-token answer, is split across 2 GPUs. An ordinary answer scores about 1.2, and the loss is the sum of the scored answers' losses divided by their count. The losses for older or later weights, for a repacked batch and under the new code's bug are made up to show each effect. Real spikes also come from the optimizer's state and from numerics, and some appear only at the run's full scale or with its communication timing. A small replay that can't reproduce a spike is a sign to test again on the original layout.",
    "这是为配合讲解编的模拟案例。训练在微调一个小型视觉语言模型，每个 batch 有 4 个简短的问题，每个答案只有一个 token，分到 2 块 GPU 上。普通答案的 loss 在 1.2 左右，整步的 loss 是计分答案的 loss 之和除以答案个数。换成更早或更晚的权重、重新打包、以及新代码 bug 下的 loss，都是为了展示各自的效果编的。真实的尖峰也可能来自优化器状态和数值问题，有些只在完整规模或原来的通信时序下才出现。小规模重放复现不了尖峰时，就该回到原来的布局上再测。"),

  /* scripts/case_check.py walks these: [step, picks, should it pass] */
  walks: [
    { case: "label", path: [["reproduce", { w: "ckpt", pack: "keep" }, false], ["reproduce", { w: "before", pack: "repack" }, false], ["reproduce", { w: "after", pack: "keep" }, false], ["reproduce", { w: "before", pack: "keep" }, true],
      ["bisect", { code: "old", batch: "control" }, false], ["bisect", { code: "new", batch: "control" }, false], ["bisect", { code: "old", batch: "spike" }, true],
      ["inside", { code: "old" }, true], ["decide", { fix: "code" }, false], ["decide", { fix: "none" }, false], ["decide", { fix: "label" }, true], ["verify", { keep: "none" }, false], ["verify", { keep: "test" }, true]] },
    { case: "code", path: [["reproduce", { w: "before", pack: "repack" }, false], ["reproduce", { w: "before", pack: "keep" }, true],
      ["bisect", { code: "old", batch: "spike" }, false], ["bisect", { code: "new", batch: "control" }, true],
      ["inside", { code: "old" }, false], ["inside", { code: "new" }, true], ["decide", { fix: "label" }, false], ["decide", { fix: "none" }, false], ["decide", { fix: "code" }, true], ["verify", { keep: "test" }, true]] },
    { case: "hard", path: [["reproduce", { w: "before", pack: "keep" }, true], ["bisect", { code: "new", batch: "control" }, false], ["bisect", { code: "old", batch: "spike" }, true],
      ["inside", { code: "new" }, true], ["decide", { fix: "label" }, false], ["decide", { fix: "code" }, false], ["decide", { fix: "none" }, true], ["verify", { keep: "test" }, true]] },
  ],
};

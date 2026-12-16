/* One question: does activation checkpointing lower the step's peak? Built by scripts/lab.py into
   episodes/training-memory-peak/interactive.html; checked by scripts/insight_check.py.
   The model is the episode's: 2^30 parameters, 32 layers, hidden 2048, a 32,768-token vocabulary, 16 B of state per
   parameter, 4 saved tensors per layer (1 with checkpointing), FP32 logits and their gradient (8 B per token and
   vocabulary entry), 2 sequences per microbatch, and an Adam update that needs 2.5 GiB of scratch. */
const PARAMS = 2 ** 30, LAYERS = 32, HID = 2048, VOCAB = 32768, MICRO = 2, SCRATCH = 2.5 * GiB;
const STATE = PARAMS * 16;   // BF16 weight and gradient, FP32 master copy, Adam's two moments
const mem = (seq, ckpt) => {
  const T = MICRO * seq, saved = LAYERS * (ckpt ? 1 : 4) * T * HID * 2, logits = T * VOCAB * 8;
  const backward = STATE + saved + logits, update = STATE + SCRATCH;
  return { backward, update, peak: Math.max(backward, update), freed: LAYERS * 3 * T * HID * 2 };
};
const gib = b => +(b / GiB).toFixed(2) + " GiB";
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const ASK = 1024, TALK = 2048;
const saving = s => mem(s, false).peak - mem(s, true).peak;

const INSIGHT = {
  question: L(`Checkpointing lowered the peak by only ${gib(saving(TALK))} at ${num(TALK)} tokens. What does it save at ${num(ASK)}?`,
    `${num(TALK)} 个 token 时，激活重算只把峰值降了 ${gib(saving(TALK))}。换成 ${num(ASK)} 个 token 呢？`),
  setup: L(`Same 1B model and Adam update; only the sequences are half as long, so checkpointing frees ${gib(mem(ASK, false).freed)} of activations.`,
    `同一个 1B 模型、同样的 Adam 更新，只是序列短了一半，重算能少存 ${gib(mem(ASK, false).freed)} 激活值。`),
  choices: [
    L(`All ${gib(mem(ASK, false).freed)} it frees`, `少存多少就降多少，${gib(mem(ASK, false).freed)}`),
    L(`About ${gib(saving(TALK) / 2)}, half as much as before`, `约 ${gib(saving(TALK) / 2)}，比原来少一半`),
    L("Nothing at all", "一点也不降")],
  answer: 2,
  reveal: () => {
    const a = mem(ASK, false), b = mem(ASK, true);
    return L(`Backward needs ${gib(a.backward)} without checkpointing and ${gib(b.backward)} with it, but the Adam update needs ${gib(a.update)} either way. The update sets the peak, so freeing activations changes nothing.`,
      `不重算时反向要 ${gib(a.backward)}，重算后要 ${gib(b.backward)}，可 Adam 更新无论如何都要 ${gib(a.update)}。峰值由更新决定，少存激活值一点用也没有。`);
  },
  x: { label: L("Tokens per sequence", "每条序列的 token 数"), steps: [512, 768, 1024, 1536, 2048, 3072, 4096, 6144, 8192], value: ASK, fmt: num, log: true },
  plot: {
    fmt: v => +(v / GiB).toFixed(0) + " GiB", unit: GiB, min: 14 * GiB, smooth: true,
    lines: [
      { label: L("Step peak without checkpointing", "不重算时整步的峰值"), color: "orange", f: s => mem(s, false).peak },
      { label: L("Step peak with checkpointing", "重算时整步的峰值"), color: "blue", f: s => mem(s, true).peak }],
    marks: [{ y: STATE + SCRATCH, label: L("the Adam update alone", "单是 Adam 更新"), color: "ink-3" }]},
  read: s => {
    const a = mem(s, false), b = mem(s, true), d = a.peak - b.peak;
    const why = d <= 1e-9 ? L("the update still sets the peak", "峰值仍由更新决定")
      : b.backward >= b.update ? L("backward sets the peak either way, so all of it counts", "两种情况下峰值都在反向，省下的全都算数")
      : L("the update now sets the peak, so only part of it counts", "重算后峰值落到了更新上，只算得上一部分");
    return L(`At ${num(s)} tokens, checkpointing frees ${gib(a.freed)} and lowers the peak by <b>${gib(d)}</b>: ${why}.`,
      `${num(s)} 个 token 时，重算少存 ${gib(a.freed)}，峰值降了 <b>${gib(d)}</b>：${why}。`);
  },
  act: L("Drag the sequence length to find where checkpointing starts to lower the peak, and where it pays in full.",
    "拖动序列长度，看重算从哪里开始降低峰值，又从哪里起省多少降多少。"),
  fine: L("Simulated case. The model and update are the episode's. Memory counts the training state, the saved activations, and the logits with their gradient. It leaves out the CUDA context, allocator fragmentation and communication buffers, which raise every curve by about the same amount.",
    "模拟案例，模型和参数更新沿用讲解里的设定。显存只算训练状态、保存的激活值，以及 logits 和它的梯度。CUDA context、分配器碎片和通信缓冲区都没算，它们会让每条曲线大致抬高同样的量。"),
};

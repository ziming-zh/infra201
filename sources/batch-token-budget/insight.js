/* The fixed pair from story.js and profile.js. B arrives just as A emits
   its first token, so A has two decode rounds left at every budget here. */
const A_PROMPT = 2, B_PROMPT = 6, OUTPUTS = 3, OVERHEAD = 2, PER_TOKEN = 1;
const FIRST_LIMIT = 12, GAP_LIMIT = 6, BASE = 4, ASK = 6;
const cost = n => OVERHEAD + PER_TOKEN * n;
const ms = n => `${n} ms`;

function latency(budget) {
  const spare = budget - 1;  // A decodes first
  const first = Math.min(spare, B_PROMPT);
  const second = Math.min(spare, B_PROMPT - first);
  const left = B_PROMPT - first - second;
  const gap1 = cost(1 + first);
  // If B finished prefill in the first round, it decodes alongside A in the next.
  const gap2 = cost(1 + (first === B_PROMPT ? 1 : second));
  const mean = (gap1 + gap2) / (OUTPUTS - 1);
  // Once A finishes, any remaining prefill can use the entire budget.
  const extra = Math.ceil(left / budget);
  const wait = first === B_PROMPT ? gap1 : gap1 + gap2 + extra * OVERHEAD + left * PER_TOKEN;
  return { first, second, left, extra, gap1, gap2, mean, wait };
}

const budgets = [2, 3, 4, 5, 6, 7, 8];
const passing = budgets.filter(b => {
  const { wait, mean } = latency(b);
  return wait <= FIRST_LIMIT && mean <= GAP_LIMIT;
});
const base = latency(BASE), ask = latency(ASK);
const low = passing[0], high = passing[passing.length - 1];

const INSIGHT = {
  question: L(`At ${BASE} tokens per round, both requests hit their limits exactly. What changes at ${ASK}?`,
    `每轮预算为 ${BASE} 个 token 时，A 和 B 都刚好达标。调到 ${ASK} 个会怎样？`),
  setup: L(`As A streams its reply, B needs its first token within ${ms(FIRST_LIMIT)} and A’s gaps must average at most ${ms(GAP_LIMIT)}.`,
    `B 到达时 A 还在生成，B 的首 token 延迟不能超过 ${ms(FIRST_LIMIT)}，A 的平均间隔不能超过 ${ms(GAP_LIMIT)}。`),
  choices: [
    L("B replies sooner and A’s average gap grows", "B 更早开始回复，A 的平均间隔变长"),
    L("B replies sooner and A’s average gap stays the same", "B 更早开始回复，A 的平均间隔不变"),
    L("B waits just as long and A’s average gap grows", "B 等得一样久，A 的平均间隔变长"),
    L("Neither B’s wait nor A’s average gap changes", "B 的等待时间和 A 的平均间隔都不变")],
  answer: 3,
  reveal: () => L(`A needs a slot, so only ${ask.first} of B’s ${B_PROMPT} prompt tokens fit in the first round. B still needs the next round and waits ${ms(ask.wait)} in all. A’s gaps change from ${ms(base.gap1)} each to ${ms(ask.gap1)} and ${ms(ask.gap2)}, so they still average ${ms(ask.mean)}.`,
    `A 要占一个位置，B 的 ${B_PROMPT} 个 prompt token 这轮只能跑 ${ask.first} 个，剩下 ${ask.second} 个还得等下一轮，所以首个 token 还是要等 ${ms(ask.wait)}。A 的间隔从每次 ${ms(base.gap1)} 变成 ${ms(ask.gap1)} 和 ${ms(ask.gap2)}，平均仍是 ${ms(ask.mean)}。`),
  x: { label: L("Token budget per round", "每轮 token 预算"), steps: budgets, value: ASK, fmt: String },
  plot: {
    fmt: ms, min: 0,
    lines: [
      { label: L("B’s wait for its first token", "B 等首 token 的时间"), color: "orange", f: b => latency(b).wait },
      { label: L("A’s average gap between tokens", "A 的平均出词间隔"), color: "blue", f: b => latency(b).mean }],
    marks: [   // each request's own target: a line must stay on or under its dashed limit
      { y: FIRST_LIMIT, label: L(`B’s limit, ${ms(FIRST_LIMIT)}`, `B 的上限 ${ms(FIRST_LIMIT)}`), color: "orange" },
      { y: GAP_LIMIT, label: L(`A’s limit, ${ms(GAP_LIMIT)}`, `A 的上限 ${ms(GAP_LIMIT)}`), color: "blue" }]
  },
  read: b => {
    const { first, second, left, extra, gap1, gap2, wait, mean } = latency(b);
    if (wait > FIRST_LIMIT) return L(
      `A’s gaps average ${ms(mean)}, but B still has ${left} prompt tokens left when A finishes. Processing them takes ${extra} more ${extra === 1 ? "round" : "rounds"}, so B waits ${ms(wait)} and <b>misses its target</b>.`,
      `A 的平均间隔是 ${ms(mean)}，但 A 结束时，B 还有 ${left} 个 prompt token 没处理完。再跑 ${extra} 轮，B 才拿到首个 token，等了 ${ms(wait)}，<b>B 超时</b>。`);
    if (mean > GAP_LIMIT) return L(
      `B’s whole prompt fits in one round, so B waits only ${ms(wait)}. A waits ${ms(gap1)} for that round and ${ms(gap2)} while both decode. At ${ms(mean)} on average, <b>A misses its target</b>.`,
      `B 的 prompt 一轮就跑完，只等了 ${ms(wait)}。下一轮 B 和 A 一起 decode，A 的两次间隔是 ${ms(gap1)} 和 ${ms(gap2)}，平均 ${ms(mean)}，<b>A 超时</b>。`);
    return L(`B waits ${ms(wait)} as the scheduler processes ${first} prompt tokens in one round and ${second} in the next. A’s gaps of ${ms(gap1)} and ${ms(gap2)} average ${ms(mean)}. <b>Both pass</b> at every budget from ${low} to ${high}.`,
      `B 的 prompt 先跑 ${first} 个 token，再跑 ${second} 个，B 等了 ${ms(wait)} 才拿到首个 token。A 的间隔是 ${ms(gap1)} 和 ${ms(gap2)}，平均 ${ms(mean)}。每轮预算从 ${low} 到 ${high} 个 token，<b>两条请求都达标</b>。`);
  },
  act: L("Drag the budget to find where B first meets its limit and where A starts missing its own.",
    "拖动每轮预算，看 B 从哪里开始达标，A 又从哪里开始超时。"),
  fine: L(`In this simulated case, A starts with ${A_PROMPT} prompt tokens and B arrives ${ms(cost(A_PROMPT))} later with ${B_PROMPT}. Each reply has ${OUTPUTS} tokens. The last prefill chunk produces the first token. Each running reply gets a slot for decode before prefill takes the rest. Each round costs ${ms(OVERHEAD)} plus ${ms(PER_TOKEN)} per token processed.`,
    `模拟案例。A 的 prompt 有 ${A_PROMPT} 个 token，${ms(cost(A_PROMPT))} 后 B 带着 ${B_PROMPT} 个 token 到达。每条请求输出 ${OUTPUTS} 个 token，prefill 的最后一块跑完就出首个 token。每轮先给正在生成的请求各留一个位置做 decode，剩下的位置用来跑 prefill。每轮固定开销 ${ms(OVERHEAD)}，每处理一个 token 再加 ${ms(PER_TOKEN)}。`)
};

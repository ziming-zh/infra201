/* ---------- the story ---------- */
/* Acts group scenes on the rail. RAIL holds the short names shown above the stage. */
const ACTS = ["The tempting picture", "Two phases", "Why it works", "The answer"];
const RAIL = ["Picture", "Phases", "Why", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Every number shown or said is computed here. */
const R_PASS = 1, R_FAIL = -1;                          // the reward: +1 if the tests pass, -1 if they fail
const P0A = 0.30, ETA = 0.5;                            // step 1: p(A) before the update, and the step size
// one gradient step on the two logits of step 1, for the loss -R log p(A):
// d log p(A) / d zA = 1 - p(A),  d log p(A) / d zB = -p(B)
const ZA0 = 0, ZB0 = Math.log((1 - P0A) / P0A);
const ZA1 = ZA0 + ETA * R_PASS * (1 - P0A), ZB1 = ZB0 - ETA * R_PASS * (1 - P0A);
const P1A = 1 / (1 + Math.exp(ZB1 - ZA1));
const PCT = p => Math.round(p * 100);                   // 30 → 46, and 70 → 54
const RUNS = [["A", R_PASS], ["B", R_FAIL], ["A", R_PASS], ["B", R_FAIL], ["A", R_FAIL], ["A", R_PASS]];
const FAILED = 4;                                       // the A run that failed anyway
const tally = f => { const r = RUNS.filter(x => x[0] === f); return `${f}: ${r.filter(x => x[1] > 0).length} of ${r.length} passed`; };
const NSTEP = 20, JAC = 0.7;                            // a 20-step run; each Jacobian shrinks the gradient to 70%
const FIRST = JAC ** (NSTEP - 1);                       // what reaches step 1: about 0.001
const SUP = n => String(n).split("").map(d => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("");

/* Pictures that carry over from one scene to the next are drawn by one function, at one place. */
const STEPS3 = [["① read the code", "cat app.py"], ["② edit it", "apply a patch"], ["③ run the tests", "pytest"]];
const AX = [115, 385, 655], ROW_Y = 200;                // the three actions, 220 wide, 96 tall
const lag = (o, k, dt) => (o.s != null ? { ...o, d: (o.d || 0) + k * dt } : o);
const modelBar = (o = {}) => B(115, 60, 970, 64, "model (parameters θ)", { k: "blue", size: 22, ...o });
function writes(o = {}) {                               // the model writes each action
  return AX.map((x, i) => AR(x + 110, 128, x + 110, 194, { col: "blue", ...lag(o, i, 0.15) })).join("");
}
function actions(o = {}) {
  let s = "";
  STEPS3.forEach(([t, sub], i) => {
    s += B(AX[i], ROW_Y, 220, 96, t, { k: "card", size: 21, sub, sf: "mono", ss: 17, ...lag(o, i, 0.35) });
    s += AR(AX[i] + 224, ROW_Y + 48, AX[i] + 266, ROW_Y + 48, { col: "ink3", ...lag(o, i, 0.35) });
  });
  return s;
}
const reward = (o = {}) => B(925, ROW_Y, 160, 96, "R = +1", { k: "green", size: 26, sub: "tests pass", ...o });
const savedRun = (o = {}) => B(250, 380, 700, 96, "saved run · plain data", { k: "tile", size: 22, sub: "(s₁, a₁)  (s₂, a₂)  (s₃, a₃)  R = +1", sf: "mono", ss: 20, ...o });
const COLS = [260, 600, 940], SUBN = ["₁", "₂", "₃"];
function logRow(o = {}) {                               // the three log-probabilities, one per step
  return COLS.map((c, i) => B(c - 120, 368, 240, 60, `log π(a${SUBN[i]} | s${SUBN[i]})`, { k: "card", size: 21, f: "mono", ...lag(o, i, 0.2) })).join("");
}
const LOSS = "L = −R · [ log π(a₁|s₁) + log π(a₂|s₂) + log π(a₃|s₃) ]";
const lossLine = (o = {}) => T(600, 345, LOSS, { f: "mono", size: 24, a: "middle", w: 600, ...o });
const CHAIN = "∂R/∂code · ∂code/∂patch · ∂output/∂command";
// two probability bars for step 1: A (open the file with the bug) and B (open another file)
const BX = [220, 420], BASE = 470, BH = 280;
function barFrame(o = {}) {
  let s = "";
  [["A", "cat app.py"], ["B", "cat utils.py"]].forEach(([n, cmd], i) => {
    s += B(BX[i], BASE - BH, 120, BH, "", { k: "panel", r: 4, ...o });
    s += T(BX[i] + 60, 502, n, { f: "disp", size: 24, w: 750, a: "middle", ...o });
    s += T(BX[i] + 60, 528, cmd, { f: "mono", size: 15, a: "middle", col: "ink2", ...o });
  });
  return s;
}
const bar = (x, y, w, h, col, o = {}, op = 1, rx = 2) => G(`<rect x="${x}" y="${y.toFixed(1)}" width="${w}" height="${h.toFixed(1)}" rx="${rx}" class="c-${col}"${op < 1 ? ` opacity="${op}"` : ""}/>`, o);
const barFill = (i, p0, p1, o = {}) => bar(BX[i], BASE - p1 * BH, 120, (p1 - p0) * BH, i ? "ink3" : "blue", o, i ? 0.45 : 1, 0);
const pctLabel = (i, p, o = {}) => T(BX[i] + 60, 172, PCT(p) + "%", { f: "disp", size: 28, w: 750, a: "middle", col: i ? "ink2" : "blue-ink", ...o });
function barsAfter(o = {}) {                            // the bars once the step is done
  return barFrame(o) + barFill(0, 0, P1A, o) + barFill(1, 0, 1 - P1A, o) + pctLabel(0, P1A, o) + pctLabel(1, 1 - P1A, o);
}
const ROWY = i => 245 + i * 46;
function runRow(y, first, r, o = {}) {                  // one sampled run: its first step, then its reward
  return B(70, y, 150, 34, "step 1: " + first, { k: first === "A" ? "blue" : "tile", size: 17, ...o }) +
    L(228, y + 17, 642, y + 17, { col: "line2", sw: 2, dash: true, ...o }) +
    B(650, y, 120, 34, r > 0 ? "R = +1" : "R = −1", { k: r > 0 ? "green" : "red", size: 17, ...o });
}
const mistakeTag = (y, o = {}) => B(360, y + 4, 150, 26, "a later mistake", { k: "red", size: 15, ...o });
const failedRun = (y, o = {}) => runRow(y, "A", R_FAIL, o) + mistakeTag(y, o);
// twenty bars per panel: x of step k (0-based) in a panel starting at x0
const BARX = (x0, k) => x0 + k * 24, PB = 380, PH = 170;

/* Every scene keeps exactly this shape: the voice and Chinese build scripts find scenes by it.
     id: "x", act: N, title: "...",
     steps: [ one narration string per step ],
     svg() { ... }
   cont: true goes before id, on the same line: the scene opens on the last one's picture.            */

/* 0 · the question */
scene({
  id: "start", act: 0, title: "If the reward comes only at the end, must the gradient flow back through the environment?",
  steps: [
    "When you train an agent with reinforcement learning, the reward often arrives only once the whole task is done. Does the gradient then have to travel back through the environment, through every tool the agent used, to reach its first step?"
  ],
  svg() {
    let s = "";
    s += T(80, 150, ["If the reward comes", "only at the end, must", "the gradient flow back", "through the environment?"], { f: "disp", size: 56, w: 750, lh: 1.12, s: 0, d: 0.1, fx: "rise" });
    s += T(84, 420, "Infra 201 · post-training", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 });
    const btn = B(80, 470, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M104 487v24l20-12z" class="c-paper"/>`;
    s += G(btn, { s: 0, d: 0.6, act: "play", c: "cta" });
    return s;
  }
});

/* 1 · the running example */
scene({
  id: "agent", act: 0, title: "A coding agent is rewarded only at the end",
  steps: [
    "Take a coding agent that fixes a bug, cut down to three steps so each one is easy to follow. It reads the code, edits it and runs the tests. The model writes every step as text, and a tool such as the shell carries it out.",
    "Nothing comes back until the end, when the tests give plus one if they pass and minus one if they fail. Training has to make the steps that led to plus one more likely."
  ],
  svg() {
    let s = modelBar({ s: 0, fx: "pop" });
    s += writes({ s: 0, d: 0.5 });
    s += actions({ s: 0, d: 0.7, fx: "rise" });
    s += reward({ s: 1, d: 0.2, fx: "pop" });
    s += T(1005, 330, "−1 if they fail", { size: 17, a: "middle", col: "ink3", s: 1, d: 0.8 });
    return s;
  }
});

/* 2 · the tempting picture */
scene({
  cont: true, id: "backprop", act: 0, title: "Backpropagation would need derivatives the tools don't have",
  steps: [
    "The tempting picture is ordinary backpropagation. You start at the reward and send the gradient back along this chain, through the test run, the file edit and the shell, until it reaches the model.",
    "For that, every link needs a derivative. You'd have to know how the reward changes with the code, how the code changes with the patch, and how the shell's output changes with the command.",
    "None of these exists. A test either passes or fails, and the shell and the file system are ordinary programs with no derivative to take. That's why the usual algorithms, REINFORCE and PPO among them, never take this path."
  ],
  svg() {
    let s = modelBar() + writes() + actions() + reward();
    s += P("M1005 300L1005 350L60 350L60 92L104 92", { col: "red", sw: 3, s: 0, d: 0.4, fx: "draw", dur: 2.2 });
    s += G(head(115, 92, 0, { col: "red" }), { s: 0, d: 2.5 });
    s += T(640, 338, "the gradient, sent back?", { size: 17, a: "middle", col: "red", s: 0, d: 1.2 });
    const need = ["∂output / ∂command", "∂code / ∂patch", "∂R / ∂code"];
    need.forEach((t, i) => {
      s += T(AX[i] + 110, 392, t, { f: "mono", size: 18, a: "middle", col: "red-ink", s: 1, d: 0.2 + (2 - i) * 0.35 });
      s += badge(AX[i] + 110, 350, 14, "bad", { s: 2, d: 0.2 + (2 - i) * 0.25, fx: "pop" });
    });
    s += T(600, 460, "no derivative at any link", { f: "disp", size: 28, w: 750, a: "middle", col: "red", s: 2, d: 1.1 });
    return s;
  }
});

/* 3 · phase one: rollout */
scene({
  cont: true, id: "rollout", act: 1, title: "Phase one runs the agent and keeps only data",
  steps: [
    "Instead, these algorithms split training into two phases. The first is the rollout, where the agent does the task for real. The shell runs the commands, the file changes on disk, the tests run, and the reward comes back.",
    "All that's kept is plain data, meaning every input the model saw, the tokens it sampled and the reward, and it can all go to disk. Nobody saves a computation graph of the environment, because nothing will ever be differentiated through it."
  ],
  svg() {
    let s = modelBar() + writes() + actions() + reward();
    AX.forEach((x, i) => { s += badge(x + 204, ROW_Y + 2, 12, "ok", { s: 0, d: 0.6 + i * 0.6, fx: "pop" }); });
    s += badge(1069, ROW_Y + 2, 12, "ok", { s: 0, d: 2.4, fx: "pop" });
    s += AR(600, 304, 600, 374, { col: "ink3", s: 1, d: 0.1 });
    s += savedRun({ s: 1, d: 0.4, fx: "rise" });
    s += T(600, 522, "no graph of the environment: only tokens and numbers", { size: 19, a: "middle", col: "ink2", s: 1, d: 1.2 });
    return s;
  }
});

/* 4 · phase two: teacher forcing */
scene({
  cont: true, id: "replay", act: 1, title: "Phase two rescores the saved actions",
  steps: [
    "The second phase is training, and it starts from this saved run. Each saved input goes into the current model.",
    "This time the model doesn't sample. Instead, training asks how much probability it now gives the action that was taken back then. That's teacher forcing, the same as in supervised fine-tuning, with the saved action playing the label.",
    "All three come out of a single forward pass over the saved sequence. That pass builds a fresh computation graph, and the only thing inside it is the model."
  ],
  svg() {
    let s = savedRun({ m: 0, md: 0.3, my: -340 });
    COLS.forEach((c, i) => {
      const d = 1.1 + i * 0.2;
      s += AR(c, 140, c, 172, { col: "ink3", s: 0, d });
      s += B(c - 120, 176, 240, 52, `input s${SUBN[i]}`, { k: "tile", size: 20, s: 0, d: d + 0.2, fx: "pop" });
      s += AR(c, 232, c, 262, { col: "ink3", s: 0, d: d + 0.5 });
      s += B(c - 120, 266, 240, 64, "model", { k: "blue", size: 21, sub: "current θ", s: 0, d: d + 0.7, fx: "pop" });
      s += AR(c, 334, c, 364, { col: "ink3", s: 1, d: 0.2 + i * 0.2 });
      s += T(c, 456, `a${SUBN[i]}: fixed, from disk`, { size: 16, a: "middle", col: "ink3", s: 1, d: 1 + i * 0.2 });
    });
    s += logRow({ s: 1, d: 0.5, fx: "pop" });
    s += B(108, 256, 984, 84, "", { k: "ghost", r: 16, s: 2, d: 0.2 });
    s += T(600, 508, "one forward pass · a new graph with only the model in it", { size: 20, a: "middle", col: "blue-ink", s: 2, d: 0.6 });
    return s;
  }
});

/* 5 · the reward multiplies each term */
scene({
  cont: true, id: "loss", act: 1, title: "The reward multiplies every step's log-probability",
  steps: [
    "Now bring in the reward. It arrived after step three, but it's only a number, and a number can multiply each of these three terms.",
    "The loss is minus R times the sum of the three log-probabilities. So its gradient is a sum of three terms, one per step, each scaled by R.",
    "That's what the tempting picture got wrong. There's no product of derivatives through the environment, only a sum of terms, so the first step gets R directly, without going through the shell or the tests."
  ],
  svg() {
    let s = G(logRow(), { m: 0, md: 0.3, my: -160 });
    s += B(530, 46, 140, 64, "R = +1", { k: "green", size: 26, s: 0, d: 1.1, fx: "pop" });
    [[565, 260], [600, 600], [635, 940]].forEach(([x0, c], i) => { s += AR(x0, 114, c, 202, { col: "green", s: 0, d: 1.5 + i * 0.15 }); });
    s += T(430, 250, "+", { f: "disp", size: 34, w: 700, a: "middle", s: 1 });
    s += T(770, 250, "+", { f: "disp", size: 34, w: 700, a: "middle", s: 1 });
    s += lossLine({ s: 1, d: 0.3, type: true, tdur: 1600 });
    s += T(600, 420, "a sum with one term per step, each × R", { f: "disp", size: 24, w: 700, a: "middle", col: "green-ink", s: 2, fx: "rise" });
    s += T(600, 490, CHAIN, { f: "mono", size: 20, a: "middle", col: "red-ink", s: 2, d: 0.8 });
    s += L(330, 484, 870, 484, { col: "red", sw: 3, s: 2, d: 1.4, fx: "draw" });
    s += T(600, 528, "not needed", { size: 17, a: "middle", col: "red", s: 2, d: 1.8 });
    return s;
  }
});

/* 6 · a fixed action still has a gradient */
scene({
  cont: true, id: "prob", act: 2, title: "The action is fixed, but its probability is not",
  steps: [
    "Look at the first term. Here the agent opened the file with the bug, and that action is read back from disk, so it can't change. What does have a gradient is the probability the model gives that action, because the probability depends on the parameters.",
    "An image classifier works the same way. The label “cat” is fixed, yet you can still take the gradient of the probability the model gives to “cat”.",
    "This run passed, so R is plus one, and one gradient step raises that probability, here from thirty to forty-six percent. If the tests had failed, R would be minus one, and the same term would push it down."
  ],
  svg() {
    let s = lossLine({ m: 0, md: 0.3, my: -275 });
    s += barFrame({ s: 0, d: 0.8 });
    s += barFill(0, 0, P0A, { s: 0, d: 1.1, fx: "grow-y" });
    s += barFill(0, P0A, P1A, { s: 2, d: 0.5, fx: "grow-y", tt: 1.4 });
    s += barFill(1, 0, 1 - P1A, { s: 0, d: 1.2, fx: "grow-y" });
    s += barFill(1, 1 - P1A, 1 - P0A, { s: 0, x: 2, d: 1.2, xd: 0.5, fx: "grow-y", tt: 1.4 });
    s += pctLabel(0, P0A, { s: 0, x: 2, d: 1.3 });
    s += pctLabel(1, 1 - P0A, { s: 0, x: 2, d: 1.3 });
    s += T(BX[0] + 60, 172, "0", { f: "disp", size: 28, w: 750, a: "middle", col: "blue-ink", s: 2, d: 0.5, count: PCT(P1A), from: PCT(P0A), fmt: "{}%", cdur: 1400 });
    s += T(BX[1] + 60, 172, "0", { f: "disp", size: 28, w: 750, a: "middle", col: "ink2", s: 2, d: 0.5, count: PCT(1 - P1A), from: PCT(1 - P0A), fmt: "{}%", cdur: 1400 });
    s += B(640, 190, 470, 60, "a₁ = A: fixed, read from disk", { k: "tile", size: 19, s: 0, d: 1.6, fx: "rise" });
    s += B(640, 266, 470, 60, "p(A | s₁): depends on θ", { k: "blue", size: 19, s: 0, d: 2.2, fx: "rise" });
    s += T(875, 372, "like a classifier", { size: 16, a: "middle", col: "ink3", s: 1 });
    s += B(640, 386, 225, 64, "label “cat”", { k: "tile", size: 19, sub: "fixed", s: 1, d: 0.2, fx: "pop" });
    s += B(885, 386, 225, 64, "p(cat | image)", { k: "blue", size: 19, sub: "has a gradient", s: 1, d: 0.5, fx: "pop" });
    s += T(875, 500, `R = +1 · one gradient step, η = ${ETA}`, { size: 18, a: "middle", col: "green-ink", s: 2 });
    return s;
  }
});

/* 7 · the first step's effect is learned from many runs */
scene({
  cont: true, id: "samples", act: 2, title: "Many runs teach what the first step was worth",
  steps: [
    "But opening the right file pays off only later, because it changes everything the agent sees next, and no term in this sum computes that effect. To see why none has to, write the probability of a whole run as the model's choices times the environment's responses.",
    "The environment's part doesn't depend on the parameters, so its gradient is zero. What's left is the policy gradient, where the gradient of the expected reward is the reward times the sum of the log-probability gradients, averaged over runs.",
    "So that effect is learned from statistics. Across many runs, the ones that open the right file pass more often, here three times out of four against none out of two, and on average its probability goes up.",
    "The price is noise. This run opened the right file and still failed, because of a mistake later on. A single run tells you little, which is why training needs so many."
  ],
  svg() {
    let s = G(barsAfter(), { m: 0, md: 0.3, mx: 620, my: 85, ms: 0.6 });
    s += T(70, 101, "p(τ) =", { f: "mono", size: 22, s: 0, d: 0.9 });
    s += B(170, 68, 270, 50, "Π π(aₜ | sₜ)", { k: "blue", size: 21, f: "mono", s: 0, d: 1.1, fx: "pop" });
    s += T(470, 101, "×", { f: "disp", size: 28, a: "middle", s: 0, d: 1.2 });
    s += B(500, 68, 330, 50, "Π P(sₜ₊₁ | sₜ, aₜ)", { k: "tile", size: 21, f: "mono", s: 0, d: 1.4, fx: "pop" });
    s += T(305, 142, "the model, which depends on θ", { size: 16, a: "middle", col: "blue-ink", s: 0, d: 1.6 });
    s += T(665, 142, "the environment, how each step shapes the next", { size: 16, a: "middle", col: "ink2", s: 0, d: 1.8 });
    s += L(510, 93, 820, 93, { col: "red", sw: 3, s: 1, d: 0.3, fx: "draw" });
    s += T(665, 166, "no θ here, so its gradient is 0", { size: 16, a: "middle", col: "red", s: 1, d: 0.8 });
    s += T(450, 214, "∇J = E[ R(τ) · Σ ∇ log π(aₜ | sₜ) ]", { f: "mono", size: 22, a: "middle", w: 600, s: 1, d: 1.6, type: true, tdur: 1400 });
    RUNS.forEach(([f, r], i) => { s += runRow(ROWY(i), f, r, { s: 2, d: 0.2 + i * 0.3 }); });
    s += T(995, 246, tally("A"), { size: 18, a: "middle", col: "blue-ink", w: 600, s: 2, d: 2.2 });
    s += T(995, 272, tally("B"), { size: 18, a: "middle", col: "ink2", w: 600, s: 2, d: 2.4 });
    s += B(60, ROWY(FAILED) - 6, 720, 46, "", { k: "ring-red", r: 10, s: 3, d: 0.2 });
    s += mistakeTag(ROWY(FAILED), { s: 3, d: 0.6, fx: "pop" });
    return s;
  }
});

/* 8 · vanishing gradients versus credit assignment */
scene({
  cont: true, id: "credit", act: 2, title: "The signal reaches every step, and blames them all",
  steps: [
    "Now take that failed run and say it had twenty steps. If you could backpropagate through time, as in a recurrent network, the gradient would pass through a Jacobian at every step on its way back. If each one shrinks it to seventy percent, step one ends up with about a thousandth. That's a vanishing gradient.",
    "The policy gradient has no such product. Every step's term is multiplied by the same R, so step one gets the full signal, however long the run is.",
    "Its trouble is a different one, because the signal can be wrong. Here nineteen steps were right and only the last was a mistake, yet R is minus one for the whole run, so all twenty get pushed down. That's the credit assignment problem.",
    "Critics, GAE and process rewards go after exactly this. They estimate how much each step helped, or reward each step directly, so the steps that were right take less of the blame."
  ],
  svg() {
    let s = G(failedRun(ROWY(FAILED)), { m: 0, md: 0.3, my: 40 - ROWY(FAILED) });
    const L0 = 70, R0 = 650;
    s += T(306, 140, "backprop through time", { f: "disp", size: 23, w: 750, a: "middle", s: 0, d: 0.9 });
    s += T(306, 165, `each Jacobian × ${JAC}`, { size: 16, a: "middle", col: "ink3", s: 0, d: 1 });
    for (let k = 0; k < NSTEP; k++) {
      const h = Math.max(PH * JAC ** (NSTEP - 1 - k), 1.5);
      s += bar(BARX(L0, k), PB - h, 16, h, "blue", { s: 0, d: 1.3 + (NSTEP - 1 - k) * 0.08, fx: "grow-y" });
    }
    [[L0, 0], [R0, 1]].forEach(([x0, st]) => {
      s += T(x0, 404, "step 1", { size: 15, col: "ink3", s: st, d: st ? 0.4 : 1.2 });
      s += T(BARX(x0, NSTEP - 1) + 16, 404, "step 20", { size: 15, a: "end", col: "ink3", s: st, d: st ? 0.4 : 1.2 });
    });
    s += T(306, 445, `step 1 gets ${JAC}${SUP(NSTEP - 1)} ≈ ${FIRST.toPrecision(1)}`, { f: "mono", size: 18, a: "middle", col: "red-ink", s: 0, d: 3 });
    s += T(306, 478, "vanishing gradient", { f: "disp", size: 22, w: 750, a: "middle", col: "red", s: 0, d: 3.3 });
    s += T(886, 140, "policy gradient", { f: "disp", size: 23, w: 750, a: "middle", s: 1 });
    s += T(886, 165, "every step × R", { size: 16, a: "middle", col: "ink3", s: 1, d: 0.1 });
    for (let k = 0; k < NSTEP; k++) {
      s += bar(BARX(R0, k), PB - PH, 16, PH, "blue", { s: 1, x: 3, d: 0.3 + (NSTEP - 1 - k) * 0.02, fx: "grow-y" });
      s += bar(BARX(R0, k), PB - PH, 16, PH, "red", { s: 2, x: 3, d: 0.6 + k * 0.03 });
      s += k < NSTEP - 1 ? CK(BARX(R0, k) + 8, 192, 12, "green", { sw: 2.5, s: 2, d: 0.2 + k * 0.03 })
        : XX(BARX(R0, k) + 8, 192, 13, "red", { sw: 3, s: 2, d: 0.9 });
      const h = k < NSTEP - 1 ? PH * 0.12 : PH;
      s += bar(BARX(R0, k), PB - h, 16, h, k < NSTEP - 1 ? "ink3" : "red", { s: 3, d: 0.4 + k * 0.03, fx: "grow-y" }, k < NSTEP - 1 ? 0.45 : 1);
    }
    s += T(886, 445, "step 1 gets all of R", { f: "mono", size: 18, a: "middle", col: "green-ink", s: 1, x: 2, d: 0.9 });
    s += T(886, 445, "19 right steps pushed down too", { f: "mono", size: 18, a: "middle", col: "red-ink", s: 2, x: 3, d: 1 });
    s += T(886, 445, "credit per step", { f: "mono", size: 18, a: "middle", col: "green-ink", s: 3, d: 1 });
    s += T(886, 478, "critic · GAE · process reward", { f: "disp", size: 22, w: 750, a: "middle", s: 3, d: 1.2 });
    return s;
  }
});

/* 9 · inside the Transformer */
scene({
  cont: true, id: "attention", act: 2, title: "Inside the model, gradients do reach earlier tokens",
  steps: [
    "All twenty steps were written by one model, so there's one more place a gradient could travel, inside the model itself. To the model, a run is one long token sequence, its own actions with the tools' output in between. Only the model's tokens get a term in the loss, and the tools' output is context it reads.",
    "Here, gradients do flow backwards. Later tokens read earlier positions through attention, so the loss at a later token also updates the parameters that computed those earlier positions.",
    "But they stop in two places. An earlier token is a fixed input, so no gradient asks why it was sampled, and none passes through the shell that wrote the output. Each earlier choice is updated by its own term in the sum."
  ],
  svg() {
    let s = failedRun(40);
    s += L(70, 82, 110, 294, { col: "line2", sw: 1.5, dash: true, s: 0, d: 0.3 }) + L(770, 82, 1090, 294, { col: "line2", sw: 1.5, dash: true, s: 0, d: 0.3 });
    s += T(600, 150, "one run, as the model reads it", { size: 18, a: "middle", col: "ink3", s: 0, d: 0.6 });
    const TOK = [["cat app.py", 1], ["file contents", 0], ["patch", 1], ["pytest", 1], ["test output", 0]];
    TOK.forEach(([t, m], i) => {
      s += B(110 + i * 200, 300, 180, 52, t, { k: m ? "blue" : "tile", size: 19, f: m ? "mono" : undefined, s: 0, d: 0.8 + i * 0.2, fx: "pop" });
    });
    s += B(230, 498, 26, 26, "", { k: "blue", r: 6, s: 0, d: 2 });
    s += T(268, 518, "the model's tokens each get a loss term", { size: 17, s: 0, d: 2 });
    s += B(660, 498, 26, 26, "", { k: "tile", r: 6, s: 0, d: 2.3 });
    s += T(698, 518, "tool output is context, with no loss term", { size: 17, s: 0, d: 2.3 });
    [[200, 200], [400, 228], [600, 256]].forEach(([x, cy], i) => {
      s += ARC([800, 296, 800, cy, x, cy, x, 296], { col: "blue", sw: 2.5, s: 1, d: 0.3 + i * 0.3 });
    });
    s += T(500, 205, "gradient through attention", { size: 18, a: "middle", col: "blue-ink", w: 600, s: 1, d: 1.3 });
    [[200, "not through the sampling"], [400, "not through the shell"]].forEach(([x, t], i) => {
      s += L(x, 356, x, 396, { col: "red", sw: 2.5, dash: true, s: 2, d: 0.2 + i * 0.5 });
      s += badge(x, 410, 13, "bad", { s: 2, d: 0.4 + i * 0.5, fx: "pop" });
      s += T(x, 446, t, { size: 16, a: "middle", col: "red-ink", s: 2, d: 0.5 + i * 0.5 });
    });
    s += T(820, 446, "each choice is updated by its own term", { size: 17, a: "middle", col: "green-ink", s: 2, d: 1.8 });
    return s;
  }
});

/* 10 · the answer */
scene({
  id: "answer", act: 3, title: "No, the environment stays outside the graph",
  steps: [
    "So the answer is no. The environment stays outside the computation graph, and the rollout only records what the model saw, what it did and the reward that came back.",
    "Training then weights each action's log-probability by the reward and adds up the terms. That's how the first step gets its signal, without any derivative of the shell or the tests.",
    "What stays hard isn't a vanishing gradient. It's deciding which steps earned the reward, and that takes many runs, helped by critics, GAE or process rewards."
  ],
  svg() {
    let s = "";
    [
      ["No, the environment stays outside the graph.", "Rollouts save inputs, sampled tokens and the reward as plain data.", "green"],
      ["The reward weights each action's log-probability.", "−R · Σ log π(aₜ | sₜ) adds terms and never chains through the tools.", "blue"],
      ["The hard part is giving each step its credit.", "Many runs, plus critics, GAE or process rewards, decide which step earned R.", "orange"]
    ].forEach(([t, sub, col], i) => {
      const y = 70 + i * 160;
      s += G(B(80, y, 1040, 135, "", { k: "card", r: 16 }) + circ(130, y + 67, 24, { col }), { s: i, fx: "rise" });
      s += T(190, y + 60, t, { f: "disp", size: 29, w: 750, s: i, d: 0.15, fx: "rise" });
      s += T(190, y + 98, sub, { size: 20, col: "ink2", s: i, d: 0.3 });
    });
    return s;
  }
});

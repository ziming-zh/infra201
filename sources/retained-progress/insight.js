/* One question: how soon after its checkpoint can the faster loop fail and still finish ahead? Built by
   scripts/lab.py into episodes/retained-progress/interactive.html; checked by scripts/insight_check.py.
   The talk's hour: the original loop spends 6 minutes starting up and saving and trains at 100 thousand tokens a
   minute, keeping 5.4 million. The faster loop trains at 120 thousand a minute, saves once at minute 24 (saving takes
   no time here, as in the talk), fails once, and takes 12 minutes to recover. Updates since the save are lost. */
const HOUR = 60, SAVE = 24, RESTORE = 12, BASE = 100, FAST = 120, STARTUP = 6, TALK = 32;   // minutes, thousand tokens a minute
const ORIGINAL = BASE * (HOUR - STARTUP);
const kept = t => SAVE + (HOUR - t - RESTORE);   // minutes of training left in the final state after a failure at minute t
const tokens = t => FAST * kept(t);
const budget = HOUR - ORIGINAL / FAST;   // minutes the faster loop can lose and still tie
const TIE = SAVE + budget - RESTORE;     // the failure minute at which it ties
const M = k => L(`${+(k / 1000).toFixed(2)}M`, `${+(k / 10).toFixed(0)} 万`);
const mins = n => L(`${n} minute${n === 1 ? "" : "s"}`, `${n} 分钟`);

const INSIGHT = {
  question: L(`A failure ${TALK - SAVE} minutes after the checkpoint put the faster loop behind. How soon after the checkpoint must it fail to stay ahead?`,
    `存完检查点 ${TALK - SAVE} 分钟后出故障，快的方案就落后了。故障要在存档后多久之内来，它才能保持领先？`),
  setup: L(`It can lose ${budget} minutes in all and still tie the original loop's ${M(ORIGINAL)} tokens.`,
    `它总共能丢 ${budget} 分钟，还能追平原方案的 ${M(ORIGINAL)} token。`),
  choices: [
    L(`Within ${budget} minutes, its whole budget`, `${budget} 分钟内，正好是它的预算`),
    L(`Within ${TIE - SAVE} minutes`, `${TIE - SAVE} 分钟内`),
    L("Never: any failure costs the lead", "不可能，一出故障就落后")],
  answer: 1,
  reveal: L(`Recovery alone takes ${RESTORE} of the ${budget} minutes, whenever the failure comes. That leaves ${TIE - SAVE} minutes of unsaved updates to lose: a failure before minute ${TIE} keeps the faster loop ahead, and at minute ${TIE} it ties at ${M(tokens(TIE))}.`,
    `不管故障什么时候来，光恢复就要占掉 ${budget} 分钟里的 ${RESTORE} 分钟，只剩 ${TIE - SAVE} 分钟能丢给没存下的更新。第 ${TIE} 分钟之前出故障，快的方案还领先；正好第 ${TIE} 分钟，两边打平，都是 ${M(tokens(TIE))}。`),
  x: { label: L("Minute of the failure", "故障发生在第几分钟"), steps: Array.from({ length: 17 }, (_, i) => SAVE + i), value: TALK,
    fmt: t => L(`min ${t}`, `第 ${t} 分`) },
  plot: {
    fmt: M, unit: 1000, min: 0,
    lines: [
      { label: L("Tokens the original loop keeps", "原方案保住的 token"), color: "blue", dash: true, f: () => ORIGINAL },
      { label: L("Tokens the faster loop keeps", "快的方案保住的 token"), color: "orange", f: tokens }]},
  read: t => {
    const k = tokens(t), vs = k > ORIGINAL ? L("ahead of", "领先") : k === ORIGINAL ? L("tied with", "追平") : L("behind", "落后于");
    return L(`A failure at minute ${t} loses ${mins(t - SAVE)} of updates plus ${mins(RESTORE)} of recovery. The faster loop keeps ${mins(kept(t))}, <b>${M(k)} tokens</b>, ${vs} the original's ${M(ORIGINAL)}.`,
      `第 ${t} 分钟出故障，丢掉 ${mins(t - SAVE)}的更新，再花 ${mins(RESTORE)}恢复。快的方案保住 ${mins(kept(t))}，<b>${M(k)} token</b>，${vs}原方案的 ${M(ORIGINAL)}。`);
  },
  act: L("Drag the failure time back toward the checkpoint and find the minute where the two lines cross.",
    "把故障时刻往检查点那边拖，找到两条线相交的那一分钟。"),
  fine: L(`Simulated hour, with the talk's numbers. The original loop spends ${STARTUP} minutes starting up and saving and trains on ${BASE} thousand tokens a minute. The faster loop trains on ${FAST} thousand, saves once at minute ${SAVE} in no time, fails once and takes ${RESTORE} minutes to recover. A failure before minute ${SAVE} would find no checkpoint, so the slider starts there.`,
    `模拟的一小时，数字和讲解里一样。原方案启动和保存共用 ${STARTUP} 分钟，每分钟训练 ${BASE / 10} 万个 token。快的方案每分钟 ${FAST / 10} 万个，第 ${SAVE} 分钟存一次检查点，不花时间，只出一次故障，恢复要 ${RESTORE} 分钟。第 ${SAVE} 分钟之前出故障就没有检查点可回退，所以滑块从这里开始。`),
};

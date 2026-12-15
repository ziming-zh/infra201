/* ---------- the story ---------- */
const ACTS = ["Finding the critical path", "Changing the schedule", "The answer"];
const RAIL = ["Timing", "Speedups", "Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Invented durations in ms. The join has no cost. Only the serial case adds an edge.
const kernel = 12, transfer = 18, speedup = 2, quick = kernel / speedup, shortCopy = 4;
function timing(k, t, depends = false) {
  const start = depends ? k : 0;
  const end = Math.max(k, start + t);
  return { k, t, start, end, slack: depends ? 0 : end - k };
}
const initial = timing(kernel, transfer), fast = timing(quick, transfer), flipped = timing(quick, shortCopy);
const serial = timing(kernel, transfer, true), serialFast = timing(quick, transfer, true);
const ms = n => n + " ms";
const cx = (v, unit = 43) => 244 + unit * v;
const centerText = (x, y, str, o = {}) => T(x, y, str, { a: "middle", size: 25, w: 600, ...o });
const lane = i => 196 + 148 * i;
function symbol(i, y = lane(i)) {
  let s = "";
  if (i) {
    s = AR(111, y - 27, 169, y - 27, { fx: "", sw: 4, col: "orange" }) +
      AR(111, y - 10, 169, y - 10, { fx: "", sw: 4, col: "orange" });
  } else {
    for (let j = 0; j < 9; j++) s += B(117 + j % 3 * 16, y - 40 + Math.floor(j / 3) * 16, 12, 12, "", { k: "solid-blue", r: 3 });
  }
  return s + centerText(140, y + 39, i ? "Transfer" : "Kernel", { size: 25 });
}
const legend = () => symbol(0) + symbol(1);
function scale(unit = 43, top = initial.end) {
  let s = L(cx(0), 416, cx(top, unit), 416, { col: "line2" });
  for (let v = 0; v <= top; v++) {
    const x = cx(v, unit);
    if (v % quick === 0) {
      s += L(x, 140, x, 421, { col: "line", dash: true }) +
        centerText(x, 451, ms(v), { f: "mono", size: 19, col: "ink2" });
    }
    s += L(x, 414, x, v % quick ? 421 : 428, { col: "ink3", sw: 1.5 });
  }
  return s;
}
function bar(i, start, duration, unit = 43, o = {}) {
  const x = cx(start, unit), w = duration * unit;
  return G(B(x, lane(i) - 38, w, 76, ms(duration), { size: 27, k: i ? "orange" : "blue", r: 10 }), o);
}
function joinLine(end, unit = 43, o = {}) {
  const x = cx(end, unit);
  return G(L(x, 119, x, 405, { col: "ink", sw: 3.5 }) + circ(x, 119, 6) +
    centerText(x, 91, "Join  " + ms(end), { size: 26, f: "disp", w: 720 }), o);
}
function equation(t, o = {}) {
  return centerText(600, 529, "max(" + t.k + ", " + t.t + ")  =  " + ms(t.end),
    { size: 37, f: "disp", w: 740, ...o });
}
function gap(t, o = {}) {
  const a = cx(t.k), b = cx(t.end), y = lane(0);
  let s = "";
  for (let x = a + 18; x < b - 8; x += 14) s += L(x - 8, y + 29, x + 4, y - 29, { col: "line2", sw: 3 });
  s += B((a + b) / 2 - 93, y - 24, 186, 48, ms(t.slack) + " slack", { k: "card", size: 22, r: 24 });
  return G(s, o);
}
function critical(i, t, o = {}) {
  const ink = i ? "orange" : "blue";
  return G(L(cx(0) + 3, lane(i) + 49, cx(i ? t.t : t.k) - 3, lane(i) + 49, { sw: 5, col: ink }) +
    centerText(i ? 550 : 830, i ? 73 : 91, i ? "Critical path · transfer" : "Critical path · kernel",
      { col: ink + "-ink", size: 26 }), o);
}
const saved = (a, b, o = {}) => centerText(600, 528, "Step  " + ms(a.end) + "  →  " + ms(b.end) + "     ·     " + "Saved  " + ms(a.end - b.end),
  { size: 32, f: "disp", w: 720, col: a.end === b.end ? "ink" : "green-ink", ...o });

scene({
  id: "start", act: 0, title: "When does a faster kernel leave the step time unchanged?",
  steps: [
    "When does a faster kernel leave the step time unchanged?"
  ],
  svg() {
    return T(78, 216, ["When does a faster kernel", "leave the step time unchanged?"], { f: "disp", size: 62, w: 750, lh: 1.15, s: 0, fx: "rise" }) +
      T(82, 383, "Infra 201 · parallelism and communication", { f: "mono", size: 18, col: "ink3", ls: 1, s: 0, d: 0.35 }) +
      G(B(80, 457, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
        `<path d="M104 474v24l20-12z" class="c-paper"/>`, { s: 0, d: 0.55, act: "play", c: "cta" });
  }
});

scene({
  id: "fork", act: 0, title: "Independent work can start together",
  steps: [
    "Strip that overlap down to two pieces of work. One kernel stands for the backward compute, and one transfer stands for the all-reduce of the gradients. The transfer sends gradients that are already finished, so it doesn't have to wait for the kernel.",
    "That means both can start at the same moment. For now, assume they run side by side without slowing each other down."
  ],
  svg() {
    let s = G(legend(), { s: 0, fx: "rise" });
    [0, 1].forEach(i => {
      const y = lane(i);
      s += B(267, y - 37, 242, 74, i ? "Data ready" : "Inputs ready", { s: 0, d: 0.18 + 0.25 * i, k: "card", size: 23 });
      s += AR(525, y, 683, y, { s: 1, col: i ? "orange" : "blue", sw: 3 });
      s += B(704, y - 37, 325, 74, i ? "Transferring" : "Computing", { s: 1, d: 0.7, k: i ? "orange" : "blue", size: 24, fx: "grow-x" });
    });
    return s + L(693, 123, 693, 416, { s: 1, col: "ink3", sw: 2, dash: true }) +
      centerText(693, 98, "Same start", { s: 1, d: 0.2, size: 25 });
  }
});

scene({
  cont: true, id: "join", act: 0, title: "The step waits for both results",
  steps: [
    "Now give the two branches some made-up times. Say the kernel takes 12 milliseconds and the transfer takes 18.",
    "The step can't end until both are done, and the moment they meet is called the join. Here it comes at 18 milliseconds, when the transfer finishes."
  ],
  svg() {
    return legend() + G(scale(), { s: 0, d: 0.3 }) +
      bar(0, 0, kernel, 43, { s: 0, d: 0.65, tt: 1.4, fx: "grow-x" }) +
      bar(1, 0, transfer, 43, { s: 0, d: 0.65, tt: 1.4 * transfer / kernel, fx: "grow-x" }) +
      joinLine(initial.end, 43, { s: 1, fx: "rise" }) + equation(initial, { s: 1, d: 0.6, fx: "rise" });
  }
});

scene({
  cont: true, id: "slack", act: 0, title: "The later finish sets the step time",
  steps: [
    "Walk back from the join and ask what the step was waiting for. The longest chain of work behind it is the transfer, and that chain is called the critical path.",
    "The kernel finishes 6 milliseconds early. That margin is its slack, how much later it could finish without delaying the step."
  ],
  svg() {
    return legend() + scale() + bar(0, 0, kernel) + bar(1, 0, transfer) + joinLine(initial.end) +
      equation(initial) + critical(1, initial, { s: 0, d: 0.75, fx: "rise" }) +
      circ(cx(transfer), lane(1) + 49, 8, { s: 0, m: 0, md: 0.4, mx: -43 * transfer, col: "orange", x: 1 }) +
      gap(initial, { s: 1, fx: "grow-x" });
  }
});

scene({
  cont: true, id: "faster", act: 1, title: "Halving the kernel only adds slack",
  steps: [
    "Now leave the transfer alone and make the kernel twice as fast, so it finishes in 6 milliseconds.",
    "All the kernel gains is a longer wait, with 12 milliseconds of slack. The join is still at 18, so the step is exactly 0 milliseconds faster."
  ],
  svg() {
    return legend() + scale() + bar(1, 0, transfer) + joinLine(fast.end) + critical(1, fast) +
      bar(0, 0, kernel, 43, { x: 0, xd: 0.45 }) + bar(0, 0, quick, 43, { s: 0, d: 0.65 }) +
      circ(cx(kernel), lane(0), 8, { m: 0, md: 0.35, col: "blue", mx: cx(quick) - cx(kernel) }) +
      gap(fast, { s: 1, fx: "grow-x" }) + equation(fast, { s: 0, x: 1, d: 1, fx: "rise" }) +
      saved(initial, fast, { s: 1, d: 0.7, fx: "rise" });
  }
});

scene({
  cont: true, id: "switch", act: 1, title: "The critical path can switch branches",
  steps: [
    "Keep the faster kernel, and this time shorten the transfer to 4 milliseconds. Which branch finishes last now?",
    "The kernel does, so the step now takes 6 milliseconds. The transfer got 14 milliseconds shorter, but the step saves only 12, because once the transfer is quicker the kernel sets the finish."
  ],
  svg() {
    return legend() + scale() + bar(0, 0, quick) +
      bar(1, 0, transfer, 43, { x: 0, xd: 0.55 }) + bar(1, 0, shortCopy, 43, { s: 0, d: 0.8 }) +
      circ(cx(transfer), lane(1), 8, { m: 0, md: 0.35, col: "orange", mx: cx(shortCopy) - cx(transfer) }) +
      G(L(cx(fast.end), 119, cx(fast.end), 405, { col: "ink", sw: 3.5 }) + circ(cx(fast.end), 119, 6),
        { m: 0, md: 0.6, mx: cx(flipped.end) - cx(fast.end) }) +
      centerText(cx(flipped.end), 91, "Join  " + ms(flipped.end), { s: 0, d: 1.55, size: 26, f: "disp", w: 720 }) +
      critical(0, flipped, { s: 1, fx: "rise" }) +
      equation(flipped, { s: 0, d: 1.7, x: 1, fx: "rise" }) + saved(fast, flipped, { s: 1, d: 0.4, fx: "rise" });
  }
});

scene({
  cont: true, id: "serial", act: 1, title: "A dependency puts both on the critical path",
  steps: [
    "Now go back to the original times. What if the transfer has to send the kernel's output?",
    "Then the transfer can't start until the kernel finishes. The two run one after the other, and the step takes 12 plus 18, or 30 milliseconds.",
    "Halve the kernel again. This time the transfer starts earlier too, so the step drops to 24 milliseconds, and every one of the 6 milliseconds saved reaches the finish."
  ],
  svg() {
    const unit = 26;
    let s = legend() + G(scale(unit, serial.end), { s: 0, d: 0.25 });
    s += bar(0, 0, kernel, unit, { s: 0, x: 2, fx: "grow-x", d: 0.6 }) +
      bar(1, 0, transfer, unit, { s: 0, x: 2, fx: "grow-x", d: 0.6, m: 1, md: 0.28, mx: kernel * unit });
    s += AR(cx(kernel, unit), 246, cx(kernel, unit), 293, { s: 1, x: 2, d: 0.8, col: "ink", sw: 3 }) +
      centerText(620, 84, "What if the transfer needs the kernel output?", { s: 0, d: 1, size: 26 });
    s += bar(0, 0, quick, unit, { s: 2, d: 0.4 }) +
      bar(1, kernel, transfer, unit, { s: 2, m: 2, md: 0.5, mx: -unit * (kernel - quick) }) +
      AR(cx(quick, unit), 246, cx(quick, unit), 293, { s: 2, d: 1.15, col: "ink", sw: 3 });
    [serial, serialFast].forEach((t, i) => {
      s += L(cx(t.end, unit), 139, cx(t.end, unit), 407, { s: i + 1, x: i + 2, d: 1.1, col: "ink", sw: 3, fx: "draw" });
      s += centerText(600, 528, t.k + " + " + transfer + "  =  " + ms(t.end),
        { s: i + 1, x: i + 2, d: 1.2, fx: "rise", size: 37, f: "disp", w: 720, col: i ? "green-ink" : "ink" });
    });
    return s;
  }
});

// Invented traces. Both branches start together and include concurrent slowdowns.
const targetDevice=timing(15,9),probe=timing(targetDevice.k,targetDevice.t*2),observed=20;
const simHeading=()=>centerText(600,76,"Device calibration  ·  independent branches",{size:30,w:690});
function simLine(t,i,test=false){
 const y=136+i*160,x=270,u=36;
 return centerText(151,y+55,test?"More bytes":i?"New timings":"Old timings",{size:22})+
 B(x,y,u*t.k,47,"Compute  "+ms(t.k),{k:'blue',size:21})+
 B(x,y+53,u*t.t,47,"Transfer  "+ms(t.t),{k:'orange',size:21})+
 L(x+u*t.end,y-10,x+u*t.end,y+111,{sw:3,col:'ink'})+
 centerText(1022,y+59,ms(t.end),{size:29,w:670});
}


scene({
  id: "calibrate", act: 1, title: "On a new machine the simulator needs new times",
  steps: [
    "Back to the two independent branches, now on a new machine. A simulator that still uses the old machine's times predicts a step of 18 milliseconds, but say we measure 15. Which of its inputs is wrong?",
    "To find out, time each branch on the new machine while the two overlap. The compute takes 15 milliseconds and the transfer only 9, so here the compute is the slower branch, and it sets the step."
  ],
  svg() {
    return simHeading()+simLine(initial,0)+
     G(B(318,310,638,75,"Observed step  "+ms(targetDevice.end),{k:'card',size:25}),{s:0,x:1,d:.65,fx:'rise'})+
     G(simLine(targetDevice,1),{s:1,fx:'rise'})+
     centerText(600,505,"Critical path  ·  transfer → compute",{s:1,d:.53,size:28,w:650,col:'blue-ink'});
  }
});

scene({
  cont: true, id: "holdout", act: 1, title: "A second input tests the prediction",
  steps: [
    "But matching one step only shows that the simulator fits the case it was tuned on. So keep the new times per unit of work, double the bytes to send, and assume the transfer time grows with the bytes.",
    "The simulator now predicts 18 milliseconds, and suppose we measure 20. Before you trust that rule about bytes, find the missing 2 milliseconds in the trace. Startup costs and contention between the branches are the first places to look."
  ],
  svg() {
    return simHeading()+simLine(targetDevice,1)+
     G(simLine(probe,0,true),{s:0,fx:'rise'})+
     G(B(177,458,846,73,"Measured  "+ms(observed)+'     −     '+ms(probe.end)+'     =     '+ms(observed-probe.end),{k:'orange',size:25}),{s:1,d:.2,fx:'rise'});
  }
});

scene({
  id: "answer", act: 2, title: "An independent transfer can still set the finish time",
  steps: [
    "So a faster kernel leaves the step time unchanged whenever another chain of work, here the transfer, still finishes at the same moment.",
    "But when the transfer has to wait for the kernel, the kernel is on the critical path, and the same speedup brings the finish forward.",
    "In a real trace, start at the end of the step and follow the dependencies backward. Speeding up work on that chain moves the finish, and speeding up anything else only adds slack."
  ],
  svg() {
    let s = "";
    [initial, serial].forEach((before, i) => {
      const after = i ? serialFast : fast, y = 132 + i * 202, px = n => 345 + 22 * n;
      let bars = T(80, y - 16, i ? "Dependent" : "Independent", { size: 27, w: 650 }) +
        T(80, y + 31, ms(before.end) + "  →  " + ms(after.end), { size: 25, w: 650, col: i ? "green-ink" : "ink2" });
      [before, after].forEach((t, j) => {
        const y0 = y - 65 + j * 74;
        bars += B(px(0), y0, t.k * 22, 28, ms(t.k), { size: 18, k: "blue", r: 6 }) +
          B(px(t.start), y0 + 30, t.t * 22, 28, ms(t.t), { size: 18, k: "orange", r: 6 }) +
          L(px(t.end), y0 - 4, px(t.end), y0 + 62, { col: "ink", sw: 3 });
      });
      s += G(bars, { s: i, fx: "rise" });
    });
    return s + centerText(600, 506, "Trace dependencies back from the finish.", { s: 2, fx: "rise", size: 34, f: "disp", w: 710 });
  }
});

// Each spoken time is checked against the corresponding schedule.
(() => {
  const zh = SCENES.find(sc => sc.id === 'serial').steps[2].includes('毫秒');
  const expected = {
    start: [[]], fork: [[], []], join: [[kernel, transfer], [initial.end]],
    slack: [[], [initial.slack]], faster: [[speedup, quick], [fast.slack, fast.end, initial.end - fast.end]],
    switch: [[shortCopy], [flipped.end, transfer - shortCopy, fast.end - flipped.end]],
    serial: [[], [kernel, transfer, serial.end], [serialFast.end, ...(zh ? [kernel - quick] : []), serial.end - serialFast.end]],
    calibrate: [[initial.end,targetDevice.end],[targetDevice.k,targetDevice.t]], holdout: [[],[probe.end,observed,observed-probe.end]],
    answer: [[], [], []]
  };
  if (initial.end !== fast.end || flipped.end !== quick || kernel - quick !== serial.end - serialFast.end || speedup !== 2) throw Error('timeline geometry');
  for (const sc of SCENES) sc.steps.forEach((phrase, i) => {
    const normalized = phrase.replace(/twice|两倍/g, '2');
    const found = (normalized.match(/\d+/g) || []).map(Number);
    if (JSON.stringify(found) !== JSON.stringify(expected[sc.id][i])) throw Error(sc.id + '/' + i + ' ' + found);
  });
})();

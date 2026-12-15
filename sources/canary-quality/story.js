/* ---------- the story ---------- */
const ACTS = ["A limited release", "Who lost ground?", "Rolling back"];
const RAIL = ["Canary", "Results", "Rollback"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

const mid = (x, y, t, o = {}) => T(x, y, t, { a: "middle", size: 24, w: 610, ...o });
const callout = (x, y, t, o = {}) => mid(x, y, t, { f: "disp", size: 36, w: 730, ...o });
// Illustrative paired evaluation. The canary traffic fraction is independent
// of the report mix on the fixed evaluation set.
const share = 5, tolerance = 2, shortN = 900, longN = 100;
const both = 55, lost = 25, gained = 5, neither = longN - both - lost - gained;
const aShort = 810, bShort = 846, aLong = both + lost, bLong = both + gained;
const totalN = shortN + longN, aTotal = aShort + aLong, bTotal = bShort + bLong;
const rate = (n, total) => Math.round(1000 * n / total) / 10;
const shortA = rate(aShort, shortN), shortB = rate(bShort, shortN);
const longA = rate(aLong, longN), longB = rate(bLong, longN);
const allA = rate(aTotal, totalN), allB = rate(bTotal, totalN);
const floorLong = longA - tolerance;
const ok = allB >= allA && longB >= floorLong;
const pct = n => n + "%";
if (ok || neither < 0 || lost - gained !== aLong - bLong) throw Error('paired counts');

function traffic(fraction, o = {}) {
  const cells = 100 / share, n = cells * fraction / 100;
  let s = "";
  for (let j = 0; j < cells; j++) {
    s += B(279 + j * 28, 64, 22, 36, "", { k: j >= cells - n ? "orange" : "blue", r: 4 });
  }
  s += B(867, 53, 117, 57, "A   " + pct(100 - fraction), { k: "blue", size: 22 }) +
    B(995, 53, 117, 57, "B   " + pct(fraction), { k: fraction ? "orange" : "ghost", size: 22 });
  return G(s, o);
}
function trafficHeader() {
  return T(87, 91, "Live traffic", { size: 25, w: 660 }) + L(86, 136, 1114, 136, { col: "line2" });
}
const cap = (x, y, t, o = {}) => mid(x, y, t, { size: 22, col: "ink2", ...o });
function docTile(x, y, large) {
  const h = large ? 101 : 72, col = large ? "orange" : "blue";
  let s = B(x, y, 65, h, "", { k: col, r: 7 });
  for (let j = 0; j < (large ? 6 : 4); j++) {
    s += L(x + 13, y + 17 + j * 13, x + (j % 3 === 2 ? 36 : 51), y + 17 + j * 13, { col, sw: 3 });
  }
  return s;
}
function mix(o = {}) {
  const reports = totalN / longN;
  let s = "";
  for (let j = 0; j < reports; j++) s += docTile(163 + j * 90, 206, j === reports - 1);
  return G(s + L(163, 323, 948, 323, { col: "blue", sw: 3 }) +
    cap(553, 366, shortN + " short documents") + cap(1004, 366, longN + " long", { col: "orange-ink" }), o);
}
function passRow(y, name, old, next, o = {}) {
  let s = T(100, y + 8, name, { size: 26, w: 650 });
  [old, next].forEach((p, j) => {
    const c = j ? (next < old ? "red" : "green") : "blue", y0 = y - 38 + 45 * j;
    s += mid(341, y0 + 23, j ? "B" : "A", { size: 22, col: c + "-ink" }) +
      B(379, y0, 577, 30, "", { k: "panel", r: 5 }) +
      B(379, y0, 577 * p / 100, 30, "", { k: c, r: 5 }) +
      T(984, y0 + 23, pct(p), { size: 25, w: 680, col: c + "-ink" });
  });
  return G(s, o);
}
const shorts = o => passRow(218, "Short", shortA, shortB, o);
const longs = o => passRow(360, "Long", longA, longB, o);

function changes(o = {}) {
  return G(B(115, 456, 290, 68, "Short   +" + (bShort - aShort), { k: "green", size: 27 }) +
    B(455, 456, 290, 68, "Long   −" + (aLong - bLong), { k: "red", size: 27 }) +
    B(795, 456, 290, 68, "Net   +" + (bTotal - aTotal), { k: "blue", size: 27 }), o);
}
function checkRow(y, name, a, b, floor, o = {}) {
  const x = v => 324 + v * 6, pass = b >= floor, col = pass ? "green" : "red";
  return G(T(95, y + 9, name, { size: 26, w: 670 }) +
    B(324, y - 17, 600, 34, "", { k: "panel", r: 5 }) +
    B(324, y - 17, b * 6, 34, "", { k: col, r: 5 }) +
    L(x(floor), y - 34, x(floor), y + 28, { col: "ink", sw: 3.5 }) +
    mid(x(floor), y - 46, "Floor  " + pct(floor), { size: 22 }) +
    mid(624, y + 56, pct(a) + "    →    " + pct(b), { f: "mono", col: col + "-ink", size: 25 }) +
    badge(1042, y, 28, pass ? "ok" : "bad"), o);
}
const decision = o => B(305, 468, 590, 66, ok ? "Expand" : "Stop and roll back", { size: 30, k: ok ? "green" : "red", ...o });

scene({
  id: "start", act: 0, title: "Why roll back a model with a higher average score?",
  steps: [
    "Why roll back a model with a higher average score?"
  ],
  svg() {
    return T(78, 216, ["Why roll back a model", "with a higher average score?"], { f: "disp", size: 62, w: 750, lh: 1.15, s: 0, fx: "rise" }) +
      T(82, 383, "Infra 201 · simulated case", { f: "mono", size: 18, col: "ink3", ls: 1, s: 0, d: 0.35 }) +
      G(B(80, 457, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
        '<path d="M104 474v24l20-12z" class="c-paper"/>', { s: 0, d: 0.55, act: "play", c: "cta" });
  }
});

scene({
  id: "canary", act: 0, title: "Only a small share gets the new model",
  steps: [
    "The model under release is an assistant that answers questions about documents. Version A answers every live request; each block stands for an equal share of traffic.",
    "Route 5% to version B. That's a canary release. We can test the change while limiting how many users it reaches.",
    "Before looking at scores, set two rules. The overall pass rate must hold, and long documents can lose at most 2 percentage points."
  ],
  svg() {
    return trafficHeader() + traffic(0, { s: 0, x: 1 }) + traffic(share, { s: 1, d: 0.25 }) +
      B(179, 215, 321, 106, "Current model A", { s: 0, k: "blue", size: 30, fx: "rise" }) +
      B(700, 215, 321, 106, "Candidate B", { s: 1, k: "orange", size: 30, fx: "rise" }) +
      circ(341, 157, 8, { s: 0, m: 0, my: 48, md: 0.32, col: "blue" }) +
      circ(820, 157, 8, { s: 1, m: 1, my: 48, md: 0.32, col: "orange" }) +
      G(B(112, 400, 464, 96, "Overall", { sub: "No decline", k: "card", size: 27, ss: 23 }) +
        B(624, 400, 464, 96, "Long documents", { sub: "Max drop   " + tolerance + " points", k: "card", size: 27, ss: 23 }), { s: 2, fx: "rise" });
  }
});

scene({
  cont: true, id: "sample", act: 0, title: "Test both versions on the same documents",
  steps: [
    "The live split limits exposure. For a fair comparison, give both models a separate test set of 1000 questions, one per document.",
    "There are 900 short documents and 100 long ones. Grade every answer against the same reference for that question."
  ],
  svg() {
    return trafficHeader() + traffic(share) + callout(600, 299, totalN + " paired questions", { s: 0, m: 1, my: -120, size: 32 }) +
      mix({ s: 1, fx: "rise", d: 0.6 }) +
      B(205, 430, 344, 82, "A   ×   " + totalN, { s: 0, k: "blue", size: 29 }) +
      B(651, 430, 344, 82, "B   ×   " + totalN, { s: 0, k: "orange", size: 29 });
  }
});

scene({
  cont: true, id: "rates", act: 1, title: "The groups move in opposite directions",
  steps: [
    "On those short documents, A passes 90% of the questions. B passes 94%.",
    "On long documents the pattern flips. A passes 80%, but B manages only 60%.",
    "Count correct answers. B gains 36 on short documents and loses 20 on long documents, for a net gain of 16."
  ],
  svg() {
    return trafficHeader() + traffic(share) + mix({ x: 0, xd: 0.35 }) +
      shorts({ s: 0, d: 0.65, fx: "rise" }) + longs({ s: 1, fx: "rise" }) + changes({ s: 2, fx: "pop" });
  }
});

scene({
  cont: true, id: "aggregate", act: 1, title: "The larger group dominates the average",
  steps: [
    "Those 16 extra correct answers take the total from 890 to 906.",
    "Divide each by 1000. The overall score rises from 89% to 90.6%, even as performance on long documents falls.",
    "Short documents carry 9 times as much weight in this average. A small improvement there can outweigh a steep decline on long ones."
  ],
  svg() {
    return trafficHeader() + traffic(share) + changes() +
      callout(600, 315, aTotal + "    →    " + bTotal, { s: 0, m: 1, my: -150, x: 2, size: 34 }) +
      G(passRow(273, "All documents", allA, allB), { s: 1, d: 0.5, fx: "grow-x" }) +
      G(B(213, 346, 774 * shortN / totalN, 56, pct(rate(shortN, totalN)) + " short", { k: "blue", size: 23 }) +
        B(213 + 774 * shortN / totalN, 346, 774 * longN / totalN, 56, pct(rate(longN, totalN)), { k: "orange", size: 20 }), { s: 2, fx: "grow-x" });
  }
});

scene({
  cont: true, id: "pairs", act: 1, title: "Look at the questions where the answers changed",
  steps: [
    "Look inside the smaller group. Of 100 long questions, 55 pass on both versions and 15 fail on both.",
    "B fixes 5 answers but breaks 25 that A got right. These are the cases to investigate first.",
    "These counts describe this test set. To estimate uncertainty, resample whole document pairs together, keeping both answers attached to each document."
  ],
  svg() {
    let s = trafficHeader() + traffic(share);
    const key = [both, neither, gained, lost], colors = ["blue", "panel", "green", "red"];
    const labels = ["Both correct", "Both wrong", "Fixed by B", "Broken by B"];
    let n = 0;
    for (let i = both + neither; i < longN; i++) {
      s += B(135 + (i % 10) * 33, 170 + Math.floor(i / 10) * 33, 26, 26, "", { s:0,x:1,k:"ghost",r:4,dash:true });
    }
    key.forEach((count, i) => {
      const step = i < 2 ? 0 : 1;
      for (let j = 0; j < count; j++, n++) {
        s += B(135 + (n % 10) * 33, 170 + Math.floor(n / 10) * 33, 26, 26, "", { s: step, d: j * 0.014 + (i % 2) * 0.25, k: colors[i], r: 4 });
      }
      const y = 188 + 74 * i;
      s += G(B(560, y - 26, 85, 49, String(count), { k: colors[i], size: 24 }) +
        T(678, y + 6, labels[i], { size: 25, w: 650 }), { s: step, d: (i % 2) * 0.35, fx: "rise" });
    });
    // Draw one discordant pair twice to show sampling with replacement.
    const example = longN - 1;
    const px = 148 + (example % 10) * 33, py = 183 + Math.floor(example / 10) * 33;
    for (let j = 0; j < 2; j++) {
      const tx = 552 + 232 * j;
      s += G(B(tx, 453, 210, 47, "", { k:"card",r:7 }) +
        mid(tx+42,485,"A") + CK(tx+82,477,23) + mid(tx+131,485,"B") + XX(tx+168,477,23),
        { s:2,d:0.48 + j * 0.8,fx:"rise" });
      s += circ(px,py,6,{s:2,m:2,md:0.2 + j * 0.8,mx:tx-px-10,col:"red"});
    }
    return s + cap(778, 540, "Resample each document with both answers", { s: 2, fx: "rise", col: "blue-ink", size: 23 });
  }
});

scene({
  cont: true, id: "gate", act: 2, title: "The long-document score misses its release threshold",
  steps: [
    "Now apply the rules we set. At 90.6% overall, B clears the original 89% threshold.",
    "Long documents started at 80%. Allowing a loss of 2 points puts the floor at 78%. B scores 60%.",
    "Both conditions must hold. Stop the release and route requests back to A."
  ],
  svg() {
    return trafficHeader() + traffic(share) + checkRow(224, "All documents", allA, allB, allA, { s: 0, fx: "rise" }) +
      checkRow(389, "Long documents", longA, longB, floorLong, { s: 1, fx: "rise" }) +
      decision({ s: 2, fx: "pop" });
  }
});

scene({
  cont: true, id: "rollback", act: 2, title: "Verify the version each request actually reached",
  steps: [
    "Set B's traffic share to zero and restore A's complete bundle, including its tokenizer and configuration.",
    "Check the version recorded on new requests after the switch. If a replica still serves B, follow that route before declaring recovery.",
    "After old requests drain, repeat the long questions on A and check the live error rate against its baseline."
  ],
  svg() {
    let s = trafficHeader() + traffic(share, { x: 0, xd: 0.45 }) + decision({ x: 0 }) + traffic(0, { s: 0, d: 0.75 });
    s += B(96, 230, 300, 150, "Version A", { sub: "Model + tokenizer + config", k: "blue", size: 29, ss: 19, s: 0, fx: "rise" });
    for (let i = 0; i < 3; i++) {
      const y = 195 + i * 111;
      s += ARC([400, 303, 514, 303, 496, y + 28, 601, y + 28], { s: 1, d: 0.27 * i, sw: 3, col: "blue" }) +
        B(619, y, 345, 56, "Served by A", { s: 1, d: 0.65 + 0.27 * i, k: "card", size: 22 }) +
        badge(1017, y + 28, 20, "ok", { s: 1, d: 0.89 + 0.27 * i, fx: "pop" });
    }
    return s + cap(600, 535, "Retest long documents   ·   Check live errors", { s: 2, fx: "rise", size: 26 });
  }
});

scene({
  id: "answer", act: 2, title: "A better average can conceal a serious regression",
  steps: [
    "The average rose because there were many more short documents. The regression on long ones was large enough to trigger a rollback.",
    "Before the next release, name the groups you need to protect. Give each a threshold, and verify that you can switch back."
  ],
  svg() {
    return checkRow(155, "All documents", allA, allB, allA, { s: 0, fx: "rise" }) +
      checkRow(322, "Long documents", longA, longB, floorLong, { s: 0, d: 0.5, fx: "rise" }) +
      G(B(100, 439, 280, 77, "Select groups", { k: "card", size: 24 }) +
        AR(391, 477, 449, 477, { col: "blue", fx: "" }) +
        B(460, 439, 280, 77, "Set thresholds", { k: "blue", size: 24 }) +
        AR(751, 477, 809, 477, { col: "blue", fx: "" }) +
        B(820, 439, 280, 77, "Test rollback", { k: "green", size: 24 }), { s: 1, fx: "rise" });
  }
});

// Both language builds execute this check against the same worked example.
(() => {
  const expected = {
    start: [[]],
    canary: [[], [share], [tolerance]],
    sample: [[totalN], [shortN,longN]],
    rates: [[shortA,shortB], [longA,longB], [bShort - aShort,aLong - bLong,bTotal - aTotal]],
    aggregate: [[bTotal - aTotal,aTotal,bTotal], [totalN,allA,allB], [shortN / longN]],
    pairs: [[longN,both,neither], [gained,lost], []],
    gate: [[allB,allA], [longA,tolerance,floorLong,longB], []],
    rollback: [[], [], []],
    answer: [[], []]
  };
  for (const sc of SCENES) sc.steps.forEach((line, k) => {
    const said = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (JSON.stringify(said) !== JSON.stringify(expected[sc.id][k])) throw Error(sc.id + '/' + k + ' ' + said);
  });
})();

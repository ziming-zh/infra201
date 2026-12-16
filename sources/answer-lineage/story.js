/* ---------- the story ---------- */
const ACTS = ["Following one request", "Isolating the change", "Keeping the fix"];
const RAIL = ["Trace", "Replay", "Verify"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

const mid = (x, y, t, o = {}) => T(x, y, t, { a: "middle", size: 24, w: 610, ...o });
const callout = (x, y, t, o = {}) => mid(x, y, t, { f: "disp", size: 36, w: 730, ...o });
// A synthetic inventory sheet. The replay holds the source, index builder,
// access rules, query, model and decoding settings fixed.
const quantity = 18;
const parsedBy = { A: quantity, B: 13 };
function runQuery(parser) {
  const parsed = parsedBy[parser];
  const passage = { item: 'paper', boxes: parsed };
  const snapshot = [passage];
  const retrieved = snapshot.find(row => row.item === 'paper');
  return [quantity, parsed, snapshot[0].boxes, retrieved.boxes, retrieved.boxes];
}
const before = runQuery('A'), after = runQuery('B');
const correct = before[4], observed = after[4], firstChange = before.findIndex((n, i) => n !== after[i]);
if (firstChange !== 1 || observed === quantity || correct !== quantity) throw Error('replay');
const pos = i => 152 + 224 * i;
const labels = ["Scan", "Parser", "Index", "Passage", "Answer"];
const quantityLabel = n => n + " boxes";
function symbolAt(i, x, y, col) {
  const path = d => P(d, { col, sw: 3.5 });
  const line = (x1,y1,x2,y2) => L(x+x1, y+y1, x+x2, y+y2, { col, sw: 3.5 });
  if (i === 0) {
    return path(`M${x-16} ${y-23} h22 l11 11 v35 h-33 Z M${x+6} ${y-23} v12 h11`) +
      line(-9,-3,10,-3) + line(-9,6,10,6) + line(-9,15,2,15);
  }
  if (i === 1) {
    return path(`M${x-12} ${y-18}h-9v10 M${x+12} ${y-18}h9v10 M${x-12} ${y+18}h-9v-10 M${x+12} ${y+18}h9v-10`) +
      line(-9,-9,9,-9) + line(0,-9,0,10) + line(-6,10,6,10);
  }
  if (i === 2) {
    let s = "";
    for (let j = -1; j <= 1; j++) {
      s += B(x-24,y+15*j-6,48,12,"",{k:"card",r:3}) + circ(x-15,y+15*j,2.8,{col}) + line(-5,15*j,14,15*j);
    }
    return s;
  }
  if (i === 3) {
    return line(-22,-16,18,-16) + line(-22,-5,9,-5) + line(-22,6,11,6) + line(-22,17,2,17) +
      path(`M${x+28} ${y+21}l-9 -10 a8 8 0 1 1 1 -1`);
  }
  return path(`M${x-22} ${y-18} h44 v31 h-20 l-11 10 v-10 h-13 Z`) +
    [-9, 0, 9].map(dx => circ(x+dx,y-3,2.5,{col})).join("");
}
function tile(i, y, record, o = {}) {
  const x = pos(i), n = record[i], col = i === 0 ? "blue" : n === quantity ? "green" : "red";
  return G(B(x - 83, y - 79, 166, 158, "", { k: i === 0 ? "blue" : "card", r: 17 }) +
    symbolAt(i, x, y - 41, col) +
    mid(x, y + 9, labels[i], { size: 22, col: "ink2" }) +
    callout(x, y + 55, String(n), { size: 40, col: col+"-ink" }), o);
}
function wire(i, y, o = {}) {
  return AR(pos(i) + 90, y, pos(i + 1) - 90, y, { col: "ink3", sw: 3, fx: "", ...o });
}
function series(y, record, start = 0, end = 4) {
  let s = "";
  for (let i = start; i <= end; i++) s += tile(i, y, record) + (i < end ? wire(i, y) : "");
  return s;
}
const focusY = 271;
function banner(o = {}) {
  return G(B(81, 57, 207, 58, "Request R", { k: "blue", size: 24 }) +
    mid(504, 94, "How many boxes of paper?", { size: 25 }) +
    B(752, 57, 166, 58, "Model M", { k: "card", size: 21 }) +
    B(938, 57, 177, 58, "Staff access", { k: "card", size: 21 }), o);
}
function proof(o = {}) {
  return G(B(67, 176, 290, 224, "", { k: "card", r: 8 }) +
    T(91, 223, "Inventory", { size: 28, w: 720 }) +
    L(93, 246, 331, 246, { col: "ink", sw: 3 }) +
    T(93, 288, "Paper", { size: 24, w: 600 }) +
    T(326, 288, quantityLabel(quantity), { size: 25, w: 700, a: "end", col: "blue-ink" }) +
    L(93, 309, 331, 309, { col: "line2", sw: 2 }) +
    L(93, 339, 177, 339, { col: "line2", sw: 9 }) +
    L(255, 339, 326, 339, { col: "line2", sw: 9 }) +
    L(93, 368, 145, 368, { col: "line2", sw: 9 }) +
    L(255, 368, 326, 368, { col: "line2", sw: 9 }), o);
}
function snapshotPair(o = {}) {
  return G(B(132, 422, 403, 89, "Old snapshot" + "  I", { sub: "Parser A", k: "blue", size: 25, ss: 21 }) +
    B(665, 422, 403, 89, "Active snapshot" + "  J", { sub: "Parser B", k: "orange", size: 25, ss: 21 }), o);
}
const bottom = (v,o={}) => callout(600, 490, v, { size: 30, ...o });
function lane(y, parser, data, step, o = {}) {
  let s = mid(148, y - 103, parser, { size: 24, col:"ink2" });
  for (let i = 0; i < data.length; i++) {
    const delay = 0.25 + i * 0.28;
    s += tile(i, y, data, { s: step, fx: "rise", d: delay });
    if (i) s += wire(i - 1, y, { s: step, d:delay - 0.22, fx:"draw", dur:0.32 });
  }
  return G(s, { s: step, ...o });
}

scene({
  id: "start", act: 0, title: "Which change made the assistant give a wrong answer?",
  steps: [
    "Which change made the assistant give a wrong answer?"
  ],
  svg() {
    return T(78, 216, ["Which change made the assistant", "give a wrong answer?"], { f: "disp", size: 62, w: 750, lh: 1.15, s: 0, fx: "rise" }) +
      T(82, 383, "Infra 201 · serving  /  simulated case", { f: "mono", size: 18, col: "ink3", ls: 1, s: 0, d: 0.35 }) +
      G(B(80, 457, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
        '<path d="M104 474v24l20-12z" class="c-paper"/>', { s: 0, d: 0.55, act: "play", c: "cta" });
  }
});

scene({
  id: "question", act: 0, title: "A wrong count could come from several places",
  steps: [
    "Take a simulated stock assistant. Its index holds scanned inventory sheets, and it builds each answer from the passages a search finds there. Asked how many boxes of paper are left, it says 13, and a single number like that is easy to check at every step along the way.",
    "But the sheet itself says 18. So either the model changed the number, or the passage it was given was already wrong."
  ],
  svg() {
    return callout(600, 102, "How many boxes of paper?", { s: 0, fx: "rise" }) +
      tile(4, focusY, after, { s: 0, d:0.4, fx:"rise" }) + proof({ s: 1, fx: "rise" }) +
      G(L(366, focusY, 516, focusY, { col:"line2", dash:true }) +
        L(678, focusY, 950, focusY, { col:"line2", dash:true }) +
        B(531, 205, 132, 132, "?", { k:"orange", size:65, r:66 }), { s:1, d:0.5, fx:"pop" }) +
      bottom(quantityLabel(quantity) + "    ≠    " + quantityLabel(observed), { s:1, d:0.75, col:"red-ink",size:37 });
  }
});

scene({
  cont: true, id: "request", act: 0, title: "The trace shows exactly what the model saw",
  steps: [
    "To explain one answer, you need the run that produced it. So look up the request's ID, call it R. Its trace links every operation behind this reply.",
    "The trace also records which model answered and which access rules applied, because the assistant may only retrieve pages this user is allowed to read.",
    "And it shows the exact passage that went into the model's prompt. That passage already says 13 boxes."
  ],
  svg() {
    return tile(4, focusY, after) +
      B(81, 57, 207, 58, "Request R", { s:0, x:1, k:"blue", size:24 }) +
      G(P("M184 117V157H1048V183", { col:"blue", sw:3, dash:true }), { s:0, x:1 }) +
      banner({ s:1 }) + tile(3, focusY, after, { s:2, fx:"rise" }) +
      wire(3, focusY, { s:2, fx:"draw", d:0.25 }) +
      G(B(89, 215, 493, 117, "Retrieved text", { k:"panel", sub: "Paper" + "   ·   " + quantityLabel(observed), size:24, ss:28 }) +
        AR(594, focusY, 727, focusY, {col:"ink3",fx:""}), { s:2, fx:"rise", d:0.55 });
  }
});

scene({
  cont: true, id: "snapshot", act: 0, title: "The passage came from a new snapshot",
  steps: [
    "The assistant doesn't search the scans themselves, but an index of text prepared from them. The trace says this passage came from snapshot J of that index, and the row stored there says 13 as well.",
    "A parser turns each scanned page into searchable text. The previous snapshot was built with parser A, and snapshot J with a new one, parser B.",
    "Rolling back to the old snapshot would change several things at once, so it couldn't tell you which one mattered. Look at what the parser produced first, before you blame the index."
  ],
  svg() {
    return banner() + series(focusY, after, 3, 4) + tile(2, focusY, after, { s:0,fx:"rise" }) +
      wire(2, focusY, { s:0,fx:"draw", d:0.25 }) + snapshotPair({ s:1,fx:"rise" }) +
      AR(826, 413, 637, 357, { s:1, col:"orange", sw:3 }) +
      mid(270, 262, "Check the parser output", { s:2,fx:"rise",size:26,col:"orange-ink" }) +
      AR(493, focusY, 441, focusY, { s:2,col:"orange", sw:3 });
  }
});

scene({
  cont: true, id: "source", act: 0, title: "The number changed before indexing",
  steps: [
    "The build record for J keeps the text parser B extracted, and that text already says 13.",
    "Line it up with the same revision of the page and the same table row. The scan says 18, so the number first goes wrong when the text is extracted."
  ],
  svg() {
    return banner() + series(focusY, after, 2, 4) +
      tile(1, focusY, after, { s:0,fx:"rise" }) + wire(1, focusY, { s:0,fx:"draw" }) +
      tile(0, focusY, after, { s:1,fx:"rise" }) + wire(0, focusY, { s:1,fx:"draw" }) +
      G(L(pos(0),371,pos(0),388,{col:"red",sw:3}) + L(pos(0),388,pos(1),388,{col:"red",sw:3}) +
        L(pos(1),388,pos(1),371,{col:"red",sw:3}) + mid(264,434,"First mismatch",{col:"red-ink",size:27}),{s:1,d:0.6,fx:"rise"});
  }
});

scene({
  cont: true, id: "isolate", act: 1, title: "The replay changes nothing but the parser",
  steps: [
    "But does that one extraction error explain the whole wrong answer? To find out, copy the same page into an approved test environment, and ask the same question under the same access rules.",
    "Hold the indexing recipe, the model and the decoding settings fixed as well. Then build a fresh index for each parser, so results left over from one run can't leak into the other."
  ],
  svg() {
    return banner() + tile(0, focusY, after) +
      G(series(focusY, after,1,4)+wire(0,focusY),{x:0,xd:0.28}) +
      AR(251,focusY,356,focusY,{s:0,d:0.65,col:"blue",sw:3}) +
      B(374,204,382,134,"Controlled replay",{s:0,d:0.88,fx:"rise",size:29,k:"blue",sub:"Same page and query",ss:22}) +
      G(B(833,173,270,79,"Parser B",{k:"orange",size:25}) +
        B(833,290,270,79,"Parser A",{k:"blue",size:25}) +
        AR(770,256,820,217,{col:"orange",fx:""}) + AR(770,286,820,325,{col:"blue",fx:""}),{s:1,fx:"rise"}) +
      bottom("Fixed   ·   Index recipe   /   Model   /   Decoding",{s:1,d:0.45,size:27});
  }
});

scene({
  cont: true, id: "replay", act: 1, title: "Swapping the parser fixes the count downstream",
  steps: [
    "With parser B, the replay reads 18 as 13, and every step after that repeats the mistake. The index stores the number, the search returns it, and the model copies it.",
    "Now switch to parser A, change nothing else, and rebuild. This time the extracted text says 18, and so does the final answer.",
    "So for this page, the parser is the change that broke the answer. Other scans may have the same problem, so check them before you decide how far it reaches."
  ],
  svg() {
    return tile(0,focusY,after,{m:0,my:-101,x:1}) +
      G(series(170,after,1,4)+wire(0,170),{s:0,d:0.72,fx:"rise"}) +
      mid(148,67,"Parser B",{s:0,size:24,col:"ink2"}) +
      tile(0,170,after,{s:1}) +
      lane(421,"Parser A",before,1) +
      G(L(279,83,279,509,{col:"orange",sw:4,dash:true}) +
        mid(698,292,"First difference   ·   Extracted text",{size:24,col:"orange-ink"}),{s:2,fx:"rise"});
  }
});

scene({
  cont: true, id: "repair", act: 2, title: "Changing the parser leaves old index entries behind",
  steps: [
    "Parser A reads the page correctly, but switching the parser doesn't touch the live index, which still holds the wrong row.",
    "So rebuild the entries the bad parse affected, and test the new snapshot under the original access rules. Then move traffic over to it, and check in the trace that the query was served from the new snapshot."
  ],
  svg() {
    return series(170,after) + G(series(421,before),{x:0,xd:0.2}) +
      mid(600,307,"Live index still contains the old row",{s:0,x:1,fx:"rise",col:"red-ink",size:27}) +
      G(series(421,before),{s:1,fx:"rise",d:0.3}) +
      AR(600,258,600,332,{s:1,col:"blue",sw:4}) +
      mid(836,301,"Rebuild and verify",{s:1,d:0.55,fx:"rise",col:"blue-ink",size:25});
  }
});

scene({
  id: "answer", act: 2, title: "A regression test checks each step separately",
  steps: [
    "So the parser was the first step to change the count. You found it by tracing the request back to the original page, then replaying with only that change.",
    "To catch it next time, save a synthetic scan with the same layout as a regression test, and check the extracted count, the allowed passage and the final answer each on their own. If a count goes wrong again, the first check that fails points to the step that changed."
  ],
  svg() {
    return proof({s:0,fx:"rise"}) + tile(1,focusY,after,{s:0,d:0.4,m:0,mx:195,md:0.05,x:1}) +
      AR(382,focusY,470,focusY,{s:0,x:1,col:"red",sw:3}) +
      callout(897,284,"Parser B",{s:0,x:1,col:"red-ink",size:33}) +
      G(B(455,151,520,79,"Extracted count" + "    " + correct,{k:"green",size:24}) +
        B(455,250,520,79,"Allowed passage" + "    " + correct,{k:"green",size:24}) +
        B(455,349,520,79,"Final answer" + "    " + correct,{k:"green",size:24}) +
        [191,290,389].map(y=>badge(1033,y,25,"ok")).join(""),{s:1,fx:"rise"}) +
      bottom("Synthetic regression test",{s:1,d:0.55,col:"green-ink"});
  }
});

// Both language builds execute this check against the same worked example.
(() => {
  const expected = {
    start: [[]],
    question: [[observed], [quantity]],
    request: [[], [], [observed]],
    snapshot: [[observed], [], []],
    source: [[observed], [quantity]],
    isolate: [[], []],
    replay: [[quantity,observed], [correct], []],
    repair: [[], []],
    answer: [[], []]
  };
  for (const sc of SCENES) sc.steps.forEach((line, k) => {
    const said = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (JSON.stringify(said) !== JSON.stringify(expected[sc.id][k])) throw Error(sc.id + '/' + k + ' ' + said);
  });
})();

/* ---------- the story ---------- */
const ACTS = ["After dequeue", "Bounding the buffers", "The answer"];
const RAIL = ["Queue", "Buffer pool", "Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Toy converter. File names refer to disk, and a write retains its whole pair.
const names = ["A", "B", "C"], slots = 1, workers = names.length;
const inputMB = 64, outputMB = 32, availableMB = 256, chunks = 4, pairs = 2;
const wholeMB = inputMB + outputMB, peakMB = workers * wholeMB;
const shortMB = peakMB - availableMB, smallMB = wholeMB / chunks, poolMB = pairs * smallMB;
const mb = n => n + " MB";
const mid = (x, y, label, o = {}) => T(x, y, label, { a: "middle", size: 24, w: 600, ...o });
const rowY = i => 140 + 142 * i;
function slotBox() {
  return mid(178, 209, "Queue", { size: 28 }) +
    B(76, 235, 204, 94, "", { k: "ghost", r: 16 }) +
    mid(178, 374, "Capacity  " + slots, { size: 21, col: "ink2" });
}
function tag(i, x = 178, y = 282, o = {}) {
  return G(B(x - 83, y - 31, 166, 62, "File " + names[i], { k: "solid-ink", size: 23, r: 11 }), o);
}
function emptyQ(o = {}) {
  return mid(178, 290, "Empty", { col: "ink3", ...o });
}
function buffers(x, y, div = 1, o = {}) {
  const a = div === 1 ? 258 : 156, b = div === 1 ? 162 : 115;
  return G(B(x, y - 38, a, 76, mb(inputMB / div), { k: "blue", size: 24, sub: "input", ss: 18 }) +
    B(x + a + 10, y - 38, b, 76, mb(outputMB / div), { k: "orange", size: 24, sub: "output", ss: 18 }), o);
}
function writer(i, withTag = true) {
  const y = rowY(i);
  return (withTag ? tag(i, 438, y) : "") + buffers(546, y) +
    mid(1060, y + 8, "writing", { size: 21, col: "orange-ink" }) +
    L(1010, y + 24, 1110, y + 24, { col: "line2", sw: 6 }) +
    L(1010, y + 24, 1010 + [74, 45, 16][i], y + 24, { col: "orange", sw: 6 });
}
const workerTitle = () => mid(438, 66, "Worker", { size: 21, col: "ink2" });
const required = () => mid(757, 527, workers + " × " + mb(wholeMB) + "  =  " + mb(peakMB), { size: 36, f: "disp" });
const bound = () => mid(600, 524, pairs + " × " + mb(smallMB) + "  =  " + mb(poolMB), { size: 38, f: "disp", col: "green-ink" });
function poolBase() {
  let s = mid(224, 62, "Shared pool", { size: 27 }) + mid(1020, 62, "Worker", { size: 23 });
  for (let i = 0; i < pairs; i++) s += B(72, rowY(i) - 49, 304, 98, "", { k: "ghost" });
  return s;
}
const loan = (i, o = {}) => buffers(84, rowY(i), chunks, o);
const inUse = (i, o = {}) => buffers(533, rowY(i), chunks, o);
const waiting = (o = {}) => B(533, rowY(2) - 38, 281, 76, "Waiting to read", { k: "amber", size: 23, ...o });
const workerTags = () => names.map((_, i) => tag(i, 1020, rowY(i))).join("");

scene({
  id: "start", act: 0, title: "Why can a queue of one still run out of memory?",
  steps: [
    "Why can a queue of one still run out of memory?"
  ],
  svg() {
    return T(78, 216, ["Why can a queue of one", "still run out of memory?"], { f: "disp", size: 62, w: 750, lh: 1.15, s: 0, fx: "rise" }) +
      T(82, 383, "Infra 201 · data pipeline", { f: "mono", size: 18, col: "ink3", ls: 1, s: 0, d: 0.35 }) +
      G(B(80, 457, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
        `<path d="M104 474v24l20-12z" class="c-paper"/>`, { s: 0, d: 0.55, act: "play", c: "cta" });
  }
});

scene({
  id: "slot", act: 0, title: "One slot holds a file name",
  steps: [
    "Look at that queue up close. It has one slot, which can hold a single file name and nothing else.",
    "The name only tells a worker which file to open. The file itself stays on disk until the worker reads it."
  ],
  svg() {
    let s = G(slotBox(), { s: 0, fx: "rise" }) + tag(0, 178, 282, { s: 0, d: 0.5, fx: "pop" });
    s += AR(312, 282, 618, 282, { col: "ink3", s: 1, dash: true });
    s += mid(465, 251, "File name", { s: 1, size: 23, col: "ink2" });
    s += B(648, 152, 424, 260, "", { k: "panel", s: 1, d: 0.3, r: 18 });
    s += mid(860, 208, "On disk", { s: 1, d: 0.5, size: 27 });
    names.forEach((n, i) => {
      const x = 687 + 119 * i;
      s += G(B(x, 241, 106, 132, n, { k: i ? "card" : "blue", size: 35 }) +
        [0, 1].map(j => L(x + 22, 342 + j * 10, x + 84, 342 + j * 10, { col: i ? "line2" : "blue", sw: 3 })).join(""),
        { s: 1, d: 0.55 + i * 0.1, fx: "rise" });
    });
    return s;
  }
});

scene({
  cont: true, id: "hold", act: 0, title: "Taking the name frees the slot",
  steps: [
    "When a worker takes the name, the queue is empty again.",
    "The worker then reads the file, 64 megabytes, into an input buffer, and sets aside 32 megabytes for the output.",
    "It keeps both buffers until the output is written to disk, so 96 megabytes stay in use long after the queue has emptied."
  ],
  svg() {
    return slotBox() + tag(0, 178, 282, { m: 0, md: 0.4, mx: 260, my: rowY(0) - 282 }) +
      emptyQ({ s: 0, d: 1.2 }) + G(workerTitle(), { s: 0, d: 0.6 }) +
      buffers(546, rowY(0), 1, { s: 1, fx: "grow-x", x: 2 }) +
      G(writer(0, false), { s: 2 }) +
      P("M546 200v13H976v-13", { s: 2, d: 0.2, fx: "draw", sw: 3, col: "ink3" }) +
      mid(761, 295, mb(wholeMB), { f: "disp", size: 60, s: 2, d: 0.7, fx: "rise" }) +
      mid(761, 348, "Held until the write finishes", { size: 25, col: "ink2", s: 2, d: 1 });
  }
});

scene({
  cont: true, id: "overlap", act: 0, title: "Several writes are in progress at once",
  steps: [
    "While that write is still going, the producer that fills the queue sees a free slot and adds the next name.",
    "A second worker takes it, reads its file and starts a write of its own.",
    "The same thing happens once more before any write finishes. Now 3 workers each hold a pair of buffers, while the queue sits empty."
  ],
  svg() {
    let s = slotBox() + workerTitle() + writer(0);
    s += emptyQ({ x: 0, xd: 0.4 }) + tag(1, 178, 282, { s: 0, d: 0.7, fx: "pop", m: 1, mx: 260, md: 0.2 });
    s += G(writer(1, false), { s: 1, d: 1, fx: "rise" }) + emptyQ({ s: 1, x: 2, d: 1 });
    s += tag(2, 178, 282, { s: 2, d: 0.4, fx: "pop", m: 2, md: 1.25, mx: 260, my: rowY(2) - 282 });
    s += G(writer(2, false), { s: 2, d: 1.95, fx: "rise" }) + emptyQ({ s: 2, d: 2 });
    return s + G(required(), { s: 2, d: 2.5, fx: "rise" });
  }
});

scene({
  cont: true, id: "peak", act: 0, title: "The overlapping writes need 288 MB",
  steps: [
    "Add up the buffers that are alive at the same moment. Those 3 pairs need 288 megabytes at once.",
    "If the machine can spare only 256 megabytes for them, the last pair doesn't fit, and the job is 32 megabytes short."
  ],
  svg() {
    let s = G(required(), { m: 0, my: -442, mx: -157, md: 0.4 });
    const dx = 960 / peakMB, limit = 120 + availableMB * dx;
    names.forEach((n, i) => {
      const x = 120 + i * wholeMB * dx;
      s += G(mid(x + wholeMB * dx / 2, 212, "File " + n) +
        B(x, 242, inputMB * dx - 4, 84, mb(inputMB), { k: "blue", size: 23, r: 6 }) +
        B(x + inputMB * dx, 242, outputMB * dx - 4, 84, mb(outputMB), { k: "orange", size: 21, r: 6 }),
        { s: 0, d: 1.15 + i * 0.4, fx: "grow-x" });
    });
    return s + B(limit + 1, 236, shortMB * dx, 96, "", { k: "ring-red", s: 1, d: 0.55, fx: "pop", r: 7 }) +
      L(limit, 176, limit, 410, { s: 1, fx: "draw", col: "red", sw: 3 }) +
      L(120, 410, limit, 410, { s: 1, d: 0.4, fx: "draw", col: "ink2", sw: 3 }) +
      mid((120 + limit) / 2, 462, "Available  " + mb(availableMB), { s: 1, d: 0.8, size: 30 }) +
      mid(limit + shortMB * dx / 2, 462, "Short  " + mb(shortMB), { s: 1, d: 1.1, size: 25, col: "red-ink", fx: "rise" });
  }
});

scene({
  cont: true, id: "chunk", act: 1, title: "A smaller piece needs a smaller pair",
  steps: [
    "One way to shrink the pairs is to convert each file in pieces. Suppose the conversion can run on 4 equal chunks, each independent of the others.",
    "Then a chunk is read into a 16 megabyte buffer and written out from an 8 megabyte one, so each pair drops to 24 megabytes."
  ],
  svg() {
    let s = G(required(), { m: 0, my: 0, mx: -256, md: 0.35 });
    s = `<g transform="translate(-157 -442)">${s}</g>`;
    s += mid(860, 85, "File A" + "  ·  " + chunks + " chunks", { s: 0, d: 1, size: 28 });
    for (let i = 0; i < chunks; i++) {
      const x = 120 + i * 960 / chunks;
      s += G(B(x, 185, 228, 68, mb(inputMB / chunks), { k: "blue", size: 23 }) +
        B(x, 261, 228, 48, mb(outputMB / chunks), { k: "orange", size: 21 }),
        { s: 0, d: 1.1 + i * 0.17, fx: "grow-x", st: i ? "filter:saturate(.55)" : "" });
    }
    return s + ARC([234, 325, 234, 385, 395, 367, 411, 418], { s: 1, col: "blue", sw: 3 }) +
      buffers(460, 433, chunks, { s: 1, d: 0.65, fx: "pop" }) +
      mid(600, 527, mb(smallMB) + " per pair", { size: 32, s: 1, d: 1, fx: "rise" });
  }
});

scene({
  cont: true, id: "pool", act: 1, title: "A fixed pool limits how many pairs exist",
  steps: [
    "Smaller pairs alone don't cap the total, since more workers could still take more pairs. So keep 2 of them in a shared pool, and make every worker borrow a pair before it reads a chunk.",
    "The workers on files A and B borrow both pairs. The worker with file C already has its name, but it has to wait for a pair before it can read anything."
  ],
  svg() {
    let s = buffers(460, 433, chunks, { m: 0, md: 0.35, mx: 84 - 460, my: rowY(0) - 433, x: 1, xd: 0.08 });
    s += G(poolBase(), { s: 0, d: 0.8 }) + loan(1, { s: 0, d: 1.28, fx: "pop", x: 1, xd: 0.08 });
    s += G(workerTags(), { s: 0, d: 1.45, fx: "rise" });
    for (let i = 0; i < pairs; i++) s += loan(i, { s: 1, m: 1, mx: 449, md: 0.28 + i * 0.35 });
    return s + waiting({ s: 1, d: 1.45, fx: "rise" }) + G(bound(), { s: 1, d: 1.8, fx: "rise" });
  }
});

scene({
  cont: true, id: "reuse", act: 1, title: "A finished write makes room for the next read",
  steps: [
    "As soon as one chunk finishes writing, its pair goes back to the pool, and the waiting worker can go on.",
    "It reads into that same memory. So when writes are slow, new reads wait for them, which is called backpressure, and the buffers never grow past 48 megabytes."
  ],
  svg() {
    return poolBase() + workerTags() + inUse(1) + bound() +
      inUse(0, { m: 0, md: 0.7, mx: -449, x: 1, xd: 0.12 }) +
      G(CK(673, rowY(0), 36, "green", { sw: 5 }) + mid(673, rowY(0) + 55, "Write complete", { size: 21, col: "green-ink" }),
        { s: 0, d: 1.4, fx: "pop" }) +
      waiting({ x: 1 }) + loan(0, { s: 1, m: 1, md: 0.35, mx: 449, my: rowY(2) - rowY(0) }) +
      AR(822, rowY(2), 902, rowY(2), { s: 1, d: 1.34, col: "green", sw: 3 }) +
      mid(862, rowY(2) - 25, "Read", { s: 1, d: 1.55, size: 21, col: "green-ink" });
  }
});

scene({
  id: "answer", act: 2, title: "Workers hold memory after the queue empties",
  steps: [
    "So a queue of one can still run out of memory, because workers keep their buffers long after they take a name.",
    "What counts is how many buffers are alive at the same time, from when each is allocated until its last use. To cap that, limit both how big each buffer is and how many can exist.",
    "That 48 megabyte cap covers only the data buffers in the pool. The rest of the machine's memory has to be budgeted separately."
  ],
  svg() {
    let s = "";
    const lines = [
      ["An empty queue can still have busy workers", "Names leave the queue before writes finish."],
      ["Count the buffers alive at once", "Limit the size of each pair and how many can be in use."],
      [mb(poolMB) + " for the data buffers", "The rest of the machine needs its own budget."]
    ];
    lines.forEach(([main, sub], i) => {
      const y = 121 + 156 * i;
      let icon = "";
      if (!i) {
        icon = B(90, y - 28, 70, 56, "", { k: "ghost" });
        names.forEach((_, j) => { icon += B(181, y - 38 + j * 28, 80, 20, "", { k: "orange", r: 4 }); });
      } else {
        const n = i === 1 ? workers : pairs;
        for (let j = 0; j < n; j++) {
          const x = i === 1 ? 85 + j * 23 : 119;
          const v = y + (j - (n - 1) / 2) * 34;
          icon += B(x, v - 12, 81, 24, "", { k: "blue", r: 5 }) + B(x + 86, v - 12, 41, 24, "", { k: "orange", r: 5 });
        }
      }
      s += G(icon + T(313, y - 3, main, { size: 33, w: 720, f: "disp" }) + T(313, y + 42, sub, { size: 23, col: "ink2" }),
        { s: i, fx: "rise" });
    });
    return s;
  }
});

// Match all spoken byte counts and quantities in both languages to the toy inputs.
(() => {
  const expected = {
    start: [[slots]], slot: [[slots], []], hold: [[], [inputMB, outputMB], [wholeMB]],
    overlap: [[], [], [workers]], peak: [[workers, peakMB], [availableMB, shortMB]],
    chunk: [[chunks], [inputMB / chunks, outputMB / chunks, smallMB]],
    pool: [[pairs], []], reuse: [[], [poolMB]], answer: [[slots], [], [poolMB]]
  };
  if (inputMB % chunks || outputMB % chunks || shortMB !== outputMB || pairs >= workers) throw Error('buffer geometry');
  for (const sc of SCENES) sc.steps.forEach((phrase, i) => {
    const normalized = phrase.replace(/queue of one|single file name|只放一项|只能放一个|只有一个/gi, '1');
    const found = (normalized.match(/\d+/g) || []).map(Number);
    if (JSON.stringify(found) !== JSON.stringify(expected[sc.id][i])) throw Error(sc.id + '/' + i + ' ' + found);
  });
  if (!SCENES.find(sc => sc.id === 'peak').title.includes(String(peakMB))) throw Error('peak');
})();

/* ---------- the story ---------- */
const ACTS = ["Splitting the sequence", "Changing the split", "The answer"];
const RAIL = ["Positions", "Heads", "Answer"];
const PARTS = [], SCENES = [];
const scene = item => SCENES.push(item);
function chapter(n) { return ""; }

scene({
  id: "start", act: 0, title: "How can a GPU that owns half a sequence attend to all of it?",
  steps: [
    "How can a GPU that owns half a sequence attend to all of it?"
  ],
  svg() {
    const button = B(80, 440, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      '<path d="M104 457v24l20-12z" class="c-paper"/>';
    return T(80, 211, ["How can a GPU that owns half", "a sequence attend to all of it?"], { f: "disp", size: 60, w: 750, lh: 1.19, s: 0, d: 0.1, fx: "rise" }) +
      T(83, 363, "Infra 201 · parallelism and communication", { f: "mono", size: 17, col: "ink3", ls: 1.2, s: 0, d: 0.4 }) +
      G(button, { s: 0, d: 0.6, act: "play", c: "cta" });
  }
});

scene({
  id: "rows", act: 0, title: "Each GPU starts with half the positions",
  steps: [
    "A sequence gets split like this when a long context's activations outgrow one GPU's memory. To draw every cell, take only 6 tokens and 4 attention heads, with one row per position and one column per head.",
    "Now split the rows across 2 GPUs, so each GPU gets 3 positions for every head."
  ],
  svg() {
    return drawRows();
  }
});

scene({
  cont: true, id: "need", act: 0, title: "A query may need data on the other GPU",
  steps: [
    "Inside each cell on GPU B sit the query, key and value for that position and head.",
    "Take the query at position 5. It scores the keys in its own head, and those scores decide how much of each value it takes.",
    "A causal mask blocks later tokens, but this query still reads the earlier positions, and those sit on GPU A. B doesn't have their keys and values."
  ],
  svg() {
    return drawNeed();
  }
});

scene({
  cont: true, id: "groups", act: 1, title: "Attention can run separately for each head",
  steps: [
    "Everything it's missing belongs to the query's own head, and during attention each head works on its own.",
    "So give heads 1 and 2 to A, and heads 3 and 4 to B. Each GPU already holds part of its new columns."
  ],
  svg() {
    return drawGroups();
  }
});

scene({
  cont: true, id: "exchange", act: 1, title: "An all-to-all assembles full columns",
  steps: [
    "Each GPU keeps the pieces that are already in the right place, and sorts the others by which GPU now owns their head.",
    "Then an all-to-all sends each GPU the rows it's missing, and the pieces fall into place in sequence order.",
    "Now each GPU holds all 6 positions for 2 heads, and every cell still has exactly one owner."
  ],
  svg() {
    return drawExchange();
  }
});

scene({
  cont: true, id: "mask", act: 1, title: "The full sequence is local, and the mask still applies",
  steps: [
    "So the query at position 5 finds its whole column on B, and with the causal mask it uses positions 1 through 5, itself included.",
    "Position 6 is on B as well, but the mask still keeps it out.",
    "Both GPUs compute their heads at the same time, and each cell now holds one head's output at that position."
  ],
  svg() {
    return drawMask();
  }
});

scene({
  cont: true, id: "restore", act: 1, title: "The inverse exchange puts outputs back by position",
  steps: [
    "But these outputs are split by head, and the next operation needs all the heads together for each position.",
    "So run the all-to-all in reverse on the outputs, which sends the early rows back to A and the later ones back to B.",
    "Each GPU is back to 3 positions and all 4 heads."
  ],
  svg() {
    return drawRestore();
  }
});

scene({
  id: "takeaways", act: 2, title: "Split by head while attention runs",
  steps: [
    "So a GPU that owns half the sequence can still attend to all of it, if it trades its positions for a share of the heads while attention runs. The attention mask doesn't change.",
    "Afterward, the reverse exchange gives each GPU back its own positions, now attended over the whole sequence. The trade needs a head count that divides evenly across the GPUs, and other methods move the keys and values instead."
  ],
  svg() {
    return drawTakeaways();
  }
});

/* Every cell has one address (position, head). Only its owner changes.
   Each query uses the causal mask in this six-token example. */
const devices = ["GPU A", "GPU B"], N = 6, H = 4, D = devices.length;
const localRows = N / D, localHeads = H / D;
const range = n => Array.from({ length: n }, (_, i) => i);
const positions = range(N), heads = range(H), focus = N - 2, column = localHeads;
const partitionRow = r => Math.floor(r / localRows);
const partitionHead = h => Math.floor(h / localHeads);
const allowed = r => r <= focus;
const addresses = positions.flatMap(r => heads.map(h => ({
  r, h, home: partitionRow(r), dest: partitionHead(h)
})));
const midpoint = i => 302 + i * 596;
const px = (i,h) => midpoint(i) + 82 * (h - (H-1)/2);
const py = r => 156 + 54 * r;
const hue = i => i ? "orange" : "blue";
const center = (x,y,str,o={}) => T(x,y,str,{ size: 23, w: 600, a: "middle", ...o });
const both = render => devices.map((name,i) => render(i)).join("");
const eachCell = render => addresses.map(render).join("");
function cell(i,r,h,output=false) {
  return B(px(i,h)-37,py(r)-22,74,44,output ? "O" : "Q K V",
    { k: hue(partitionHead(h)), r: 8, f: "mono", size: output ? 22 : 17, w: 700 });
}
function labels(i) {
  return heads.map(h => center(px(i,h),107,"H"+(h+1), { f: "mono", size: 19 })).join("") +
    positions.map(r => center(midpoint(i)-190,py(r)+7,String(r+1), { f: "mono", size: 19 })).join("");
}
function frame(i) {
  return center(midpoint(i),61,devices[i],{ f: "disp", size: 30, w: 750 }) + labels(i) +
    eachCell(({r,h}) => B(px(i,h)-37,py(r)-22,74,44,"",{ k:"ghost",dash:true,r:8 }));
}
function grid(byHead=false,output=false) {
  return both(frame) + eachCell(({r,h,home,dest}) => cell(byHead ? dest : home,r,h,output));
}
function dims(byHead) {
  const n = byHead ? N : localRows, h = byHead ? localHeads : H;
  return both(i => center(midpoint(i),513,n + " positions  ×  " + h + " heads"));
}
function drawRows() {
  return G(labels(.5) + center(600,61,"Heads") + center(310,299,"Position"),{ s:0,x:1 }) +
    G(both(frame),{ s:1,d:.18 }) +
    eachCell(({r,h,home}) => G(cell(.5,r,h),{
      s:0,d:.14*r+.05*h,fx:"pop",m:1,mx:midpoint(home)-600,md:.16
    })) + G(dims(false),{ s:1,d:1.05,fx:"rise" });
}
function ring(i,r,h,col,o={}) {
  const x = px(i,h)-39, y = py(r)-24;
  return P(`M${x+8} ${y}h62q8 0 8 8v32q0 8 -8 8h-62q-8 0 -8 -8v-32q0 -8 8 -8Z`,
    { col, sw: 3.3, ...o });
}
function drawNeed() {
  const x = px(1,column), y = py(focus);
  let s = grid() + ring(1,focus,column,"ink",{ s:0,d:.36,fx:"draw" });
  s += B(489,213,222,110,"Q   K   V",{ k:"card",sub:"Query · Key · Value",size:31,ss:18,s:0,fx:"pop",d:.58 });
  // Follow the gutter between rows so the leader never crosses the Q, K or V labels.
  s += P(`M690 323 Q690 ${y-27} 710 ${y-27} H${x}`,{ s:0,d:.56,fx:"draw",sw:2.6,col:"ink" });
  s += circ(x,y-26,4,{ s:0,d:1.33,fx:"pop",col:"ink" });
  s += center(600,386,"Query "+(focus+1),{ s:1,fx:"rise" });
  for (let r of positions.filter(allowed)) {
    if (r === focus) continue;
    const remote = partitionRow(r) !== partitionRow(focus);
    s += ring(partitionRow(r),r,column,remote ? "orange" : "green",
      { s:remote ? 2 : 1, d:.26+.12*r, fx:"draw" });
  }
  s += center(midpoint(0),513,"Earlier keys and values",{ s:2,d:.4,col:"orange-ink" });
  s += center(midpoint(1),513,"Missing on B",{ s:2,d:.65,col:"orange-ink" });
  return s;
}
function groupLabels() {
  return both(i => {
    const hs = heads.filter(h => partitionHead(h)===i);
    return center(midpoint(i),513,devices[i] + "   ←   " + hs.map(h => "H"+(h+1)).join(" + "),
      { col:hue(i)+"-ink", size:25 });
  });
}
function drawGroups() {
  return grid() +
    both(i => B(px(i,column)-40,128,80,326,"",{ k:"ring-amber",s:0,x:1,d:.38,fx:"pop",r:12 })) +
    center(600,282,"Same head",{ s:0,x:1,d:.58,fx:"rise" }) +
    G(groupLabels(),{ s:1,fx:"rise" }) + eachCell(({r,h,home,dest}) => home === dest
      ? ring(home,r,h,hue(dest),{ s:1,d:.24+.075*r,fx:"draw" }) : "");
}
// A cell moving right occupies the upper half. A cell moving left occupies
// the lower half. Reverse the same paths on the outputs.
function exchange(back) {
  let s = both(frame);
  s += eachCell(({r,h,home,dest}) => {
    const from = back ? dest : home, to = back ? home : dest;
    const block = cell(from,r,h,back);
    if (from === to) return block;
    return G(block,{ m:1,mx:midpoint(to)-midpoint(from),md:.28 }) +
      ring(from,r,h,"ink",{ s:0,x:1,d:.5,fx:"draw" });
  });
  s += G(back ? dims(true) : groupLabels(),{ x:1 });
  s += both(i => {
    const sign = (i ? -1 : 1) * (back ? -1 : 1);
    const y = py(i*localRows + (localRows-1)/2);
    return AR(600-91*sign,y,600+91*sign,y,{ s:0,x:1,d:.75,col:hue(1-i),sw:3.5,hs:16 });
  });
  s += center(600,296,back ? "Inverse all-to-all" : "All-to-all",{ s:0,x:2,d:.62,size:21 });
  return s + G(dims(!back),{ s:2,fx:"rise" });
}
function drawExchange() { return exchange(false); }
function drawRestore() { return exchange(true); }
function outputLabel() {
  return center(600,295,"O = output",{ col:"ink2",size:22 });
}
function drawMask() {
  let s = both(frame) + G(dims(true),{ x:2 });
  s += eachCell(({r,h,dest}) => G(cell(dest,r,h),{ x:2 }) +
    G(cell(dest,r,h,true),{ s:2,d:.12*r,fx:"pop" }));
  s += center(600,257,"Query " + (focus+1),{ s:0,x:2,d:.35,fx:"rise" });
  s += center(600,301,"Causal mask",{ s:0,x:2,d:.56,col:"ink2" });
  s += AR(675,316,px(1,column)-74,py(focus),{ s:0,x:2,d:.58,col:"ink" });
  for (let r of positions) {
    const yes = allowed(r), o = { s:yes ? 0 : 1,x:2,d:yes ? .5+r*.13 : .12 };
    s += ring(1,r,column,yes ? "green" : "red",{ ...o,fx:"draw" });
    s += yes ? CK(px(1,column)-57,py(r),18,"green",o) : XX(px(1,column)-57,py(r),19,"red",o);
  }
  s += center(600,429,"Masked",{ s:1,x:2,d:.4,col:"red-ink" });
  s += G(outputLabel(),{ s:2,d:.25 });
  return s + G(dims(true),{ s:2,d:.7 });
}
function drawTakeaways() {
  const x = [216,600,984], pitch = 43, top = 171;
  let s = "";
  x.forEach((mid,k) => {
    const byHead = k===1, step = k===2 ? 1 : 0;
    let picture = center(mid,107,["Input","Attention","Output"][k],{ f:"disp",size:30,w:750 });
    picture += eachCell(({r,h,home,dest}) => {
      const i = byHead ? dest : home;
      return B(mid+(h-H/2)*pitch+2,top+r*pitch+2,pitch-5,pitch-5,i ? "B" : "A",
        { k:hue(i),r:7,size:17,f:"mono" });
    });
    picture += center(mid,493,byHead ? "By head" : "By position");
    s += G(picture,{ s:step,fx:"rise",d:k===1 ? .7 : k===2 ? .55 : 0 });
    if(k) s += AR(mid-263,300,mid-120,300,{ s:step,col:"ink",sw:3,d:.1 }) +
      center(mid-192,273,k===1 ? "All-to-all" : "Inverse",{ s:step,size:19 });
  });
  return s;
}
(function checkNarration(){
  if (localRows % 1 || localHeads % 1 || partitionHead(column)!==1 || partitionRow(focus)!==1)
    throw Error('incompatible layout');
  for (let i=0;i<D;i++) {
    const from = addresses.filter(a => a.home===i), to = addresses.filter(a => a.dest===i);
    if (from.length!==localRows*H || to.length!==N*localHeads ||
        new Set(to.map(a => a.r)).size!==N || new Set(from.map(a => a.h)).size!==H)
      throw Error('incomplete shard');
  }
  const expected = {
    rows:[[N,H],[D,localRows]],need:[[],[focus+1]],
    groups:[[],heads.map(h=>h+1)],exchange:[[],[],[N,localHeads]],
    mask:[[focus+1,positions[0]+1,focus+1],[N]],restore:[[],[],[localRows,H]]
  };
  for (const sc of SCENES) sc.steps.forEach((line,k) => {
    const values = (line.match(/\d+/g)||[]).map(Number);
    const want = (expected[sc.id]||[])[k]||[];
    // The Chinese sentence names the head count before the sequence length.
    if(sc.id==='exchange' && k===2 && line.includes('个头')) {
      if(String(values)!==String([...want].reverse())) throw Error('exchange mismatch');
    } else if(String(values)!==String(want)) throw Error(sc.id+'-'+k+' narration mismatch');
  });
})();

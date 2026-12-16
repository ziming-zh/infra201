/* ---------- the story ---------- */
const ACTS = ["Testing the data", "Tracing dependencies", "Checking the rebuild"];
const RAIL = ["Quality", "Lineage", "Rebuild"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

const mid = (x, y, t, o = {}) => T(x, y, t, { a: "middle", size: 24, w: 610, ...o });
const callout = (x, y, t, o = {}) => mid(x, y, t, { f: "disp", size: 36, w: 730, ...o });
// Six synthetic documents. Identifiers stay tied to their source rows across
// parser changes. Each shard is stored independently, in the listed order.
const docs = ['A','B','C','D','E','F'];
const layout = [['A1','A2','B1'], ['B2','C1','F1'], ['C2','D1','F2'], ['D2','E1','E2']];
const perDoc = 2, textDocs = docs.slice(0,4), ids = layout.flat();
const target = 'F2', receipt = 'E2', tableDoc = target[0], removed = 'D';
const rowsOf = doc => ids.filter(id => id[0] === doc);
const owners = doc => layout.flatMap((list,j) => list.some(id => id[0] === doc) ? [j+1] : []);
const repairSet = owners(tableDoc), deletionSet = owners(removed);
const dirty = Array.from(new Set([...repairSet, ...deletionSet]));
const clean = layout.map((_, j) => j+1).filter(n => !dirty.includes(n));
const overlap = repairSet.filter(n => deletionSet.includes(n));
const ref = { update:false, repair:false, deleteD:false };
const candidate = { update:true, repair:false, deleteD:false };
const desired = { update:true, repair:true, deleteD:true };
const permitted = (id, plan) => !(plan.deleteD && id[0] === removed);

// Stand-ins for a fixed tokenizer and a parser whose field boundary controls
// the answer mask. Tokens are held constant in this example.
function derive(id, plan) {
  if (!permitted(id, plan)) throw Error('forbidden input');
  const plain = textDocs.includes(id[0]);
  const changed = !plain && plan.update && !(plan.repair && id[0] === tableDoc);
  const bad = (id === target && changed) || (id === receipt && !changed);
  const tokens = [id.charCodeAt(0), Number(id[1])];
  return { id, source:'r', parser:plain?'text':changed?'new':'old', tokenizer:'fixed',
    tokens, mask:[0,bad ? 0 : 1] };
}
function materialize(list, plan) {
  return list.filter(id => permitted(id, plan)).map(id => derive(id, plan));
}
const fullBuild = plan => layout.map(list => materialize(list,plan));
const original = fullBuild(ref), staged = fullBuild(candidate);
const rebuilt = layout.map((list,j) => dirty.includes(j+1) ? materialize(list,desired) : staged[j]);
const replayed = fullBuild(desired);
const usable = row => row.mask.some(Boolean);
const passCount = rows => rows.filter(usable).length;
const ratio = rows => passCount(rows) + ' / ' + rows.length;
const subset = (data, letters) => data.flat().filter(r => letters.includes(r.id[0]));
const groups = [textDocs, ['E'], ['F']];
const comparable = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stale = rebuilt.map(shard => shard.map(r => r.id === target ? derive(target,candidate) : r));
const surviving = rebuilt.flat().length, changedN = dirty.length;
const oldN = passCount(original.flat()), newN = passCount(staged.flat());
if (docs.some(d => rowsOf(d).length !== perDoc) || new Set(ids).size !== ids.length ||
    oldN !== newN || passCount(rebuilt.flat()) !== surviving || !comparable(rebuilt,replayed) ||
    comparable(stale,replayed) || stale.flat().length !== surviving ||
    rebuilt.flat().some(r => !permitted(r.id,desired))) throw Error('lineage checks');

const dx = i => 170 + i * 172;
const sy = j => 245 + 76 * j;
const sx = j => 183 + 278 * j;
const small = (x, y, text, o = {}) => mid(x,y,text,{size:22,col:"ink2",...o});
const subtitle = (text, o = {}) => callout(600,519,text,{size:30,...o});
const docName = i => i < textDocs.length ? "Text" : i === textDocs.length ? "Receipt" : "Table";
function paper(i, y, o = {}) {
  const x = dx(i), accented = i >= textDocs.length, c = accented ? "orange" : "blue";
  let s = B(x-51,y-53,102,106,"",{k:c,r:8}) +
    P(`M${x+28} ${y-52}v23h22`,{col:c,sw:2.5}) +
    mid(x-20,y-16,docs[i],{size:25,col:c+"-ink",f:"mono"});
  for (let k = 0; k < 3; k++) {
    const yy = y+3+k*15;
    s += L(x-33,yy,x+(k===2&&!accented?8:31),yy,{col:c,sw:2.8});
    if (i === textDocs.length) s += circ(x+19,yy-5,2.5,{col:c});
  }
  if (i===docs.length-1) for (let k=-1;k<2;k++) s+=L(x+23*k,y+2,x+23*k,y+34,{sw:2.6,col:c});
  return G(s+small(x,y+86,docName(i)),o);
}
const papers = (y,o={}) => G(docs.map((_,i)=>paper(i,y)).join(""),o);
function pairs(data, y, o = {}) {
  let s = "";
  docs.forEach((doc,i)=>{
    rowsOf(doc).forEach((id,j)=>{
      const x=dx(i)-36+72*j, row=data && data.flat().find(r=>r.id===id);
      const k = !row?"card":usable(row)?"green":"red";
      s += B(x-32,y-23,64,51,id,{k,r:8,size:23,f:"mono"});
      if (row) s += badge(x,y+41,13,usable(row)?"ok":"bad");
    });
  });
  return G(s,o);
}
const titleN = (y,o={}) => callout(600,y,ratio(original.flat())+"     →     "+ratio(staged.flat()),{size:38,...o});
function bySource(i,o={}) {
  const x = 83+357*i, src = groups[i], a = subset(original,src), b = subset(staged,src);
  const k=passCount(a)===passCount(b)?"card":passCount(a)>passCount(b)?"red":"green";
  const name = ["Text  A–D", "Receipt  E", "Table  F"][i];
  let s = B(x,162,320,248,"",{k,r:18}) + mid(x+160,212,name,{size:26}) +
    mid(x+160,353,ratio(a)+"   →   "+ratio(b),{size:26,f:"mono"});
  [a,b].forEach((rows,j)=>{
    rows.forEach((row,m)=>{
      const cx = x + 160 + (m-(rows.length-1)/2)*31;
      s += badge(cx,261+40*j,13,usable(row)?"ok":"bad");
    });
  });
  return G(s,o);
}
function fields(y,plan,o={}) {
  const row=derive(target,plan), good=usable(row);
  const k=good?"green":"red";
  return G(B(111,y-43,201,86,good?"Old parser":"New parser",{k:"card",size:23}) +
    AR(326,y,418,y,{fx:"",col:"ink3"}) +
    B(432,y-43,169,86,"Day",{k:"panel",size:24}) +
    B(612,y-43,169,86,"Tuesday",{k:good?"green":"panel",size:24}) +
    mid(515,y+75,String(row.mask[0]),{f:"mono",size:23}) +
    mid(697,y+75,String(row.mask[1]),{f:"mono",size:23,col:k+"-ink"}) +
    B(838,y-36,240,72,good?"Answer kept":"No target",{k,size:22}),o);
}

const repairTag = (o={}) => B(105,57,398,68,"Repair   "+rowsOf(tableDoc).join("   "),{k:"orange",size:25,...o});
const deleteTag = (o={}) => B(697,57,398,68,"Remove   "+rowsOf(removed).join("   "),{k:"red",size:25,...o});
function shelf(j,o={}) {
  const x=sx(j);
  return G(B(x-120,157,240,302,"",{k:"card",r:18})+
    mid(x,198,"Shard "+(j+1),{size:24,w:700}),o);
}
const shelves = (o={})=>G(layout.map((_,j)=>shelf(j)).join(""),o);
function record(id, key, o = {}) {
  const j=layout.findIndex(shard=>shard.includes(id)), k=layout[j].indexOf(id);
  return B(sx(j)-93,sy(k)-24,186,53,id,{k:key,size:25,r:8,f:"mono",...o});
}
function layer(docsToShow,key,o={}) {
  return G(ids.filter(id=>docsToShow.includes(id[0])).map(id=>record(id,key)).join(""),o);
}
const stable = () => layer(['A','B','C','E'],"blue");
const tableRows = (o={}) => layer([tableDoc],"orange",o);
const deletedRows = (o={}) => layer([removed],"red",o);
const activeRows = (o={}) => layer([removed],"blue",o);
function flags(set, label, kind, o={}) {
  return G(set.map(j=>B(sx(j-1)-105,478,210,55,label,{k:kind,r:27,size:23})).join(""),o);
}
function maskCompare(data,o={}) {
  const read = rows => rows.flat().find(r=>r.id===target).mask.join(" ");
  const txt = target+"   ·   "+"Mask"+"   ["+read(replayed)+"]   "+(comparable(data,replayed) ? "=" : "≠")+"   ["+read(data)+"]";
  return mid(600,447,txt,{f:"mono",size:24,col:comparable(data,replayed)?"green-ink":"red-ink",...o});
}
function checkedRows(x,y,data,o={}) {
  const slots=ids;
  return G(data.flat().map(r=>{
    const i=slots.indexOf(r.id),k=usable(r)?"green":"red";
    return B(x+66*i,y,58,56,r.id,{k,size:20,r:8,f:"mono"});
  }).join(""),o);
}

scene({
  id: "start", act: 0, title: "Which training shards need a rebuild after a parser change?",
  steps: [
    "Which training shards need a rebuild after a parser change?"
  ],
  svg() {
    return T(78, 216, ["Which training shards need a", "rebuild after a parser change?"], { f: "disp", size: 62, w: 750, lh: 1.15, s: 0, fx: "rise" }) +
      T(82, 383, "Infra 201 · data pipeline  /  simulated case", { f: "mono", size: 18, col: "ink3", ls: 1, s: 0, d: 0.35 }) +
      G(B(80, 457, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
        '<path d="M104 474v24l20-12z" class="c-paper"/>', { s: 0, d: 0.55, act: "play", c: "cta" });
  }
});

scene({
  id: "input", act: 0, title: "Each document gives two training examples",
  steps: [
    "To follow every example by hand, take a tiny training set built from 6 documents. A through D are plain text, E is a receipt, and F is a table.",
    "Each document yields 2 question and answer pairs, so there are 12 training examples, each named after its document and row.",
    "The parser being updated splits each question from its answer, and only the receipt and the table go through it."
  ],
  svg() {
    let s = "";
    docs.forEach((doc,i)=>{
      const x=dx(i);
      s+=paper(i,192,{s:0,fx:"rise",d:i*0.13,m:1,my:-85,md:0.1});
      s+=AR(x,212,x,298,{s:1,d:0.5+i*0.08,col:"ink3",sw:2.8});
    });
    return s+pairs(null,343,{s:1,fx:"rise",d:1.35}) +
      G(P("M781 390v27h311v-27",{col:"orange",sw:4}) +
        mid(936,465,"Updated parser",{col:"orange-ink",size:25}),{s:2,fx:"rise"});
  }
});

scene({
  cont: true, id: "compare", act: 0, title: "Both builds pass the same number of checks",
  steps: [
    "A simple check runs on every build. An example passes if some of its answer text still counts toward the training loss, and of the 12 examples, 11 pass with the old parser.",
    "Built with the new parser, the same 12 examples again give 11 passes. So the total looks fine, but a different answer has gone missing."
  ],
  svg() {
    return papers(107) + mid(70,274,"Old",{s:0,size:20}) +
      pairs(original,267,{s:0,fx:"rise"}) + mid(70,398,"New",{s:1,size:20}) +
      pairs(staged,391,{s:1,fx:"rise"}) + titleN(526,{s:1,d:0.62,fx:"pop"});
  }
});

scene({
  cont: true, id: "slice", act: 0, title: "A receipt improves while a table gets worse",
  steps: [
    "To find it, split the totals by kind of document. All 8 plain text examples pass with both parsers.",
    "The receipt goes from 1 passing example to 2, but the table drops from 2 to 1, so in the total the two changes cancel out.",
    "The failed example comes from a table row. Its source file and the tokenizer are the same as before, so the parser is the only thing that changed."
  ],
  svg() {
    return titleN(526,{m:0,my:-434,md:0.15}) + bySource(0,{s:0,d:0.85,fx:"rise"}) +
      bySource(1,{s:1,fx:"rise"}) + bySource(2,{s:1,d:0.58,fx:"rise"}) +
      AR(951,425,951,455,{s:2,col:"red",sw:3}) +
      B(810,468,292,62,"Table row   "+target,{s:2,d:0.6,k:"orange",size:24}) +
      small(416,507,"Same source revision   ·   Same tokenizer",{s:2,d:1.1,col:"blue-ink",size:24});
  }
});

scene({
  cont: true, id: "mask", act: 1, title: "The new parser puts the answer inside the prompt",
  steps: [
    "That table row asks for a day, and the answer is Tuesday. To keep it small, each field here is a single token.",
    "The loss mask tells training which tokens to score, and the old parser marks Tuesday, so the model learns the answer.",
    "The new parser misses the boundary between question and answer. It treats the whole row as the prompt, so there's no answer token left to learn from."
  ],
  svg() {
    return B(810,468,292,62,"Table row   "+target,{m:0,mx:-356,my:-413,md:0.08,k:"orange",size:24}) +
      G(B(365,216,469,117,"Day   ·   Tuesday",{k:"card",size:32}),{s:0,d:0.94,x:1,fx:"rise"}) +
      fields(219,ref,{s:1,fx:"rise"}) + small(221,294,"Loss mask",{s:1,d:0.6}) +
      fields(406,candidate,{s:2,fx:"rise"}) +
      P("M435 351v-15h343v15",{s:2,fx:"draw",sw:3,col:"red"});
  }
});

scene({
  cont: true, id: "trace", act: 1, title: "Both table rows have to be rebuilt",
  steps: [
    "The fix is to keep the new parser for receipts, where it helped, and switch tables back to the old one. Then the missing answer is marked for training again.",
    "The other table row passed, but it went through the new parser too. So regenerate both rows, and the version recorded with each row will match how it was built.",
    "Each example also records the shard it lives in, the file that stores it, so you can follow those links to the files that need fixing."
  ],
  svg() {
    let s = B(454,55,292,62,"Table row   "+target,{k:"orange",size:24,x:1}) +
      fields(219,ref,{x:1}) + small(221,294,"Loss mask",{x:1}) +
      G(B(320,361,559,77,"Tables only   ·   Restore old parser",{k:"green",size:24}) +
        badge(929,399,25,"ok"),{s:0,x:1,fx:"rise"}) + repairTag({s:1,fx:"rise"}) +
      shelves({s:2,fx:"rise"});
    rowsOf(tableDoc).forEach((id,i)=>{
      const j=repairSet[i]-1, x=sx(j);
      s+=AR(257+i*87,138,x,212,{s:1,x:2,d:0.22*i,col:"orange",sw:3});
      s+=B(x-93,226,186,53,id,{s:1,d:0.7+i*0.3,k:"orange",size:25,r:8,f:"mono",m:2,my:sy(layout[j].indexOf(id))-250,md:0.46});
    });
    return s+G(stable()+activeRows(),{s:2,d:1.29,fx:"rise"});
  }
});

scene({
  cont: true, id: "owners", act: 1, title: "A deletion touches one of the same shards",
  steps: [
    "The table rows sit in shards 2 and 3. Every sample has a fixed slot in its shard, so repairing one leaves the others where they are.",
    "Then a request arrives to delete document D. Block any use of it right away, including through old builds, and track the removal of every copy as a task of its own.",
    "D's samples sit in shards 3 and 4, so one shard is now on both lists."
  ],
  svg() {
    return repairTag() + shelves() + stable() + tableRows() + activeRows({x:1}) +
      flags(repairSet,"Fix rows", "orange",{s:0,fx:"rise",x:2}) +
      deleteTag({s:1,fx:"rise"}) + deletedRows({s:1,fx:"pop"}) +
      flags(deletionSet,"Drop rows", "red",{s:2,fx:"rise"}) +
      flags([repairSet[0]],"Fix rows", "orange",{s:2});
  }
});

scene({
  cont: true, id: "rebuild", act: 2, title: "Rebuild each affected file once",
  steps: [
    "Start with the repair list, where the table touches shards 2 and 3.",
    "Then add the deletion list. Shard 3 is on both, so one rewrite can do the repair and the deletion together.",
    "That's 3 files to rebuild, while shard 1 is reused as it is. This only works because each shard is stored on its own. If a rebuild repacked the whole dataset, other samples could move too."
  ],
  svg() {
    return repairTag() + deleteTag() + shelves() + stable() + tableRows({x:2}) + deletedRows({x:2}) +
      flags(repairSet,"Fix rows", "orange",{s:0,x:1,fx:"rise"}) +
      flags([dirty[0]],"Fix rows", "orange",{s:1,x:2}) +
      flags(overlap,"Both", "red",{s:1,x:2,fx:"pop"}) +
      flags([deletionSet[1]],"Drop rows", "red",{s:1,x:2,fx:"rise"}) +
      layer([tableDoc],"green",{s:2,d:0.58,fx:"pop"}) +
      flags(dirty,"Rebuilt", "green",{s:2,d:0.8,fx:"rise"}) +
      flags(clean,"Reused", "blue",{s:2,d:0.35,fx:"rise"});
  }
});

scene({
  cont: true, id: "replay", act: 2, title: "Equal counts can hide a stale mask",
  steps: [
    "The new build has 10 examples. Because this dataset is small, you can check it against a full replay, which rebuilds every shard from scratch out of the sources you're still allowed to use.",
    "Now suppose a cache hands back the old mask for the table row. The count still matches, so counting can't catch it. Comparing the examples in order, with their IDs, tokens and masks, finds the stale row.",
    "Once that row is regenerated, all 10 examples match. Then check the recorded source and parser versions as well, and make sure nothing from D is left."
  ],
  svg() {
    return G(shelves()+stable()+layer([tableDoc],"green"),{x:0,xd:0.36}) +
      flags(dirty,"Rebuilt", "green",{m:0,my:-414,x:1}) +
      flags(clean,"Reused", "blue",{m:0,my:-414,x:1}) +
      T(89,210,"Full replay",{s:0,d:0.9,size:26,w:650}) +
      checkedRows(292,172,replayed,{s:0,d:1.13,fx:"rise"}) +
      T(89,357,"Partial build",{s:1,size:26,w:650}) +
      checkedRows(292,319,stale,{s:1,x:2,fx:"rise"}) +
      checkedRows(292,319,rebuilt,{s:2,fx:"rise"}) +
      maskCompare(stale,{s:1,x:2,d:0.6,fx:"rise"}) + maskCompare(rebuilt,{s:2,d:0.33,fx:"pop"}) +
      small(600,98,"Same count   ·   Stale mask",{s:1,x:2,size:27,col:"red-ink"}) +
      G(callout(600,102,ratio(rebuilt.flat())+" match",{col:"green-ink"})+badge(831,91,25,"ok"),{s:2,fx:"pop"}) +
      subtitle("IDs   ·   Tokens   ·   Masks   ·   Versions",{s:1,fx:"rise"});
  }
});

scene({
  id: "answer", act: 2, title: "Rebuild the shards that depend on the change",
  steps: [
    "So rebuild every shard that depends on an input you changed or removed. And because a steady total can hide a problem in one source, check each source on its own.",
    "A shard you leave alone is safe to reuse only if none of its inputs changed and all of them are still allowed. Then compare the result with a clean rebuild."
  ],
  svg() {
    return G(repairTag()+deleteTag(),{s:0,fx:"rise"}) +
      G(shelves()+stable()+layer([tableDoc],"green"),{s:0,d:0.42,fx:"rise"}) +
      flags(dirty,"Rebuilt", "green",{s:0,d:0.73,fx:"rise"}) +
      flags(clean,"Reused", "blue",{s:1,fx:"pop"});
  }
});

// Both language builds execute this check against the same worked example.
(() => {
  const expected = {
    start: [[]],
    input: [[docs.length], [perDoc,ids.length], []],
    compare: [[ids.length,oldN], [ids.length,newN]],
    slice: [[textDocs.length*perDoc], [passCount(subset(original,['E'])),passCount(subset(staged,['E'])),passCount(subset(original,['F'])),passCount(subset(staged,['F']))], []],
    mask: [[], [], []],
    trace: [[], [], []],
    owners: [[...repairSet], [], [...deletionSet]],
    rebuild: [[...repairSet], [...overlap], [changedN,...clean]],
    replay: [[surviving], [], [surviving]],
    answer: [[], []]
  };
  for (const sc of SCENES) sc.steps.forEach((line, k) => {
    const said = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (JSON.stringify(said) !== JSON.stringify(expected[sc.id][k])) throw Error(sc.id + '/' + k + ' ' + said);
  });
})();

/* ---------- the story ---------- */
const ACTS=["A mismatched pair","A safe rollback","The answer"], RAIL=["Lookup","Rollback","Answer"];
const PARTS=[], SCENES=[];
const scene=o=>SCENES.push(o);
function chapter(){return "";}

// Fictional one-token classifier. Versions pin runtime and configuration too.
const cat="cat", dog="dog", sound1="meow", sound2="woof";
const table={A:{voc:[cat,dog],w:[2,-2]},B:{voc:[dog,cat],w:[-3,3]}};
const threshold=0;
function predict(tok,weights,word=cat) {
  const id=table[tok].voc.indexOf(word), value=table[weights].w[id];
  return {tok,weights,id,value,word,meaning:table[weights].voc[id],
    result:value>threshold?sound1:sound2};
}
const old=predict('A','A'), fresh=predict('B','B'), mixed=predict('B','A');
const display=n=>(n<0?'−':'+')+Math.abs(n);
const mid=(x,y,t,o={})=>T(x,y,t,{a:"middle",size:26,w:650,...o});
const note=(text,o={})=>mid(600,518,text,{f:"disp",size:32,w:740,...o});
const fillOf=v=>v==='A'?'blue':'orange';
function face(x,y,word,o={}){
  const c=word===cat?'blue':'orange',ink=c+'-ink';
  const d=word===cat?
    'M-29 0 L-27 -30 L-12 -17 Q0 -21 12 -17 L27 -30 L29 0 Q30 25 0 25 Q-30 25 -29 0 Z':
    'M-22 -13 Q0 -29 22 -13 L26 7 Q22 25 0 25 Q-22 25 -26 7 Z';
  let v=P(d,{col:c,sw:3,st:'fill:var(--'+c+'-soft);'});
  for(let i of [-1,1]){
    v+=circ(i*11,-2,3,{col:ink});
    if(word===cat) v+=L(i*19,7,i*38,4,{sw:2.5,col:c})+L(i*19,11,i*37,14,{sw:2.5,col:c});
    else v+=P('M'+i*16+' -16 Q'+i*37+' -15 '+i*36+' 10 Q'+i*28+' 21 '+i*22+' 7 Z',{col:c,sw:3,st:'fill:var(--'+c+'-soft);'});
  }
  v+=P('M-4 6 H4 L0 10 Z M0 10 V13 Q-3 17 -7 14 M0 13 Q3 17 7 14',{sw:2.5,col:ink});
  return G('<g transform="translate('+x+' '+y+')">'+v+'</g>',o);
}
const headings=()=>["Input","Tokenizer","Weights","Answer"].map((t,i)=>mid([138,391,718,1036][i],83,t,{size:23,col:'ink2'})).join("");
const wordAt=(y,o={})=>G(face(94,y,cat)+T(145,y+9,cat,{size:29,w:650}),o);
function moduleAt(x,y,v,body,o={}){
  const c=fillOf(v);
  return G(B(x-109,y-40,218,80,"",{k:c,r:15})+
    B(x-97,y-28,54,56,v,{k:'card',size:26,r:9})+
    mid(x+32,y+9,body,{f:'mono',size:26,col:c+'-ink'}),o);
}
const left=x=>moduleAt(391,x.y,x.r.tok,"ID "+x.r.id);
const right=x=>moduleAt(718,x.y,x.r.weights,display(x.r.value));
const soundAt=(r,y,o={})=>B(941,y-37,190,74,r.result,{k:r.meaning===r.word?'green':'red',size:30,r:37,...o});
const linkAt=(x,x1,y,o={})=>AR(x,y,x1,y,{sw:3,fx:"",col:"ink3",...o});
function inference(r,y,part=3) {
  let a=wordAt(y);
  if(part>0)a+=linkAt(212,270,y)+left({y,r});
  if(part>1)a+=linkAt(512,598,y)+right({y,r});
  if(part>2)a+=linkAt(838,929,y)+soundAt(r,y);
  return a;
}
const ya=163,yb=282,ym=404;
const correct=()=>headings()+inference(old,ya)+inference(fresh,yb);
function rowTable(v,y,o={}){
  const c=fillOf(v);
  return G(B(157,y-57,886,114,"",{k:"panel",r:19})+B(181,y-35,75,70,v,{k:c,size:29})+
    table[v].voc.map((a,i)=>{
      const x=335+i*381;
      return face(x,y,a)+mid(x+84,y+9,a,{size:26})+
        mid(x+189,y+8,"ID "+i,{size:23,f:'mono',col:'ink2'})+
        B(x+241,y-28,69,56,display(table[v].w[i]),{f:'mono',k:c,size:23});
    }).join("")+L(675,y-39,675,y+39,{col:"line2"}),o);
}
const pieces=["Tokenizer","Weights","Runtime","Config"];
const stamp=(v,o={})=>B(80,63,323,68,"Manifest "+v,{size:26,k:fillOf(v),r:34,...o});
const px=i=>199+i*266;
function box(i,v,expected=false){
  const x=px(i),kind=fillOf(v);
  return B(x-113,187,226,133,"",{r:16,k:kind})+
    mid(x,232,pieces[i],{size:24,col:kind+'-ink'})+
    B(x-47,250,94,50,v,{k:"card",size:24,r:9})+
    (expected?AR(x,157,x,178,{col:kind,sw:3,fx:""}):"");
}
// These stripes are visual placeholders for content digests, never security checks.
function stripes(i,v,y,o={}){
  const x=px(i),c=fillOf(v);
  let z=B(x-95,y-21,190,42,"",{k:"card",r:7});
  for(let j=0;j<23;j++){
    const bar=x-77+j*7,w=1+((i+3)*(j+7)+(v==='B'?3:1)*j)%5;
    z+=L(bar,y-11,bar,y+11,{sw:w,col:c});
  }
  return G(z,o);
}
function files(v='A',hash=false){
  return pieces.map((_,i)=>box(i,v)+(hash?stripes(i,v,367):'')).join("");
}
const badgeA=(o={})=>B(161,93,321,81,"Bundle A",{k:"blue",size:29,sub:"Ready",ss:22,...o});
const badgeB=(o={})=>B(718,93,321,81,"Bundle B",{k:"orange",size:29,sub:"Serving",ss:22,...o});
const header=()=>badgeA()+badgeB();
const routing=(v,o={})=>G(B(446,304,308,74,"Active  "+v,{size:26,k:fillOf(v)})+
  AR(600,293,v==='A'?321:879,186,{sw:4,col:fillOf(v),fx:""}),o);
function ticket(v,o={}) {
  const x=v==='A'?321:879;
  return G(B(x-138,440,276,78,v==='A'?"New request":"In flight",{k:fillOf(v),sub:"Pinned to "+v,size:24,ss:21})+
    AR(x,427,x,188,{sw:3,col:fillOf(v),dash:true}),o);
}

scene({
  id: "start", act: 0, title: "Why can rolling back only the weights change the answer?",
  steps: [
    "Why can rolling back only the weights change the answer?"
  ],
  svg() {
    return T(78,216,["Why can rolling back only","the weights change the answer?"],{f:"disp",size:62,w:750,lh:1.15,s:0,fx:"rise"})+
      T(82,383,"Infra 201 · evaluation and release  /  simulated case",{f:"mono",size:18,col:"ink3",ls:1,s:0,d:0.35})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        `<path d="M104 474v24l20-12z" class="c-paper"/>`,{s:0,d:0.55,act:"play",c:"cta"});
  }
});
scene({
  id: "lookup", act: 0, title: "The tokenizer picks a row in the weights",
  steps: [
    "In a served model, the tokenizer turns each word into an ID, and the ID picks a row of the weights. The tokenizer and the weights ship as separate files, so they can come apart. To follow every row by hand, shrink the model to a tiny classifier that takes cat or dog and answers with the animal's sound.",
    "In release A, the tokenizer gives cat the ID 0, so the model reads that row of A's weights.",
    "That row holds a score of 2, and since a positive score means meow and anything else means woof, the model says meow."
  ],
  svg() {
    return G(headings()+wordAt(ya),{s:0,fx:"rise"})+rowTable('A',350,{s:0,d:0.45,fx:'rise'})+
      linkAt(212,270,ya,{s:1,fx:"draw"})+G(left({y:ya,r:old}),{s:1,d:0.48,fx:'pop'})+
      G(AR(518,280,408,225,{sw:3,col:'blue',fx:''}),{s:1,d:0.8})+
      linkAt(512,598,ya,{s:2,fx:"draw"})+G(right({y:ya,r:old}),{s:2,d:0.45,fx:'pop'})+
      linkAt(838,929,ya,{s:2,d:0.85,fx:'draw'})+soundAt(old,ya,{s:2,d:1.35,fx:'pop'})+
      note("Score > "+threshold+"   →   "+sound1+"      ·      "+"Otherwise  "+sound2,{s:2,d:1.75});
  }
});
scene({
  cont: true, id: "swap", act: 0, title: "Release B gives the words new IDs",
  steps: [
    "Release B swaps the IDs around, so cat now has ID 1 and dog has ID 0.",
    "B's weights were built for that numbering, so row 1 holds cat's score, a positive 3, and cat still gets meow.",
    "The two weight tables have the same shape. That tells you how many rows there are to read, but not which animal each row belongs to."
  ],
  svg() {
    return headings()+inference(old,ya)+rowTable('B',427,{s:0,fx:'rise'})+
      G(inference(fresh,yb,1),{s:0,d:0.65,fx:'rise'})+
      linkAt(512,598,yb,{s:1,fx:"draw"})+G(right({y:yb,r:fresh}),{s:1,d:0.45,fx:'pop'})+
      linkAt(838,929,yb,{s:1,d:0.85,fx:'draw'})+soundAt(fresh,yb,{s:1,d:1.35,fx:'pop'})+
      mid(600,543,"Rows per table  "+table.A.w.length,{s:2,d:0.3,size:28,col:'ink2'});
  }
});
scene({
  cont: true, id: "mismatch", act: 0, title: "A valid row number can select the wrong animal",
  steps: [
    "Each release works on its own. Now suppose B has to be undone, and only the weights get rolled back to A's.",
    "B's tokenizer is still in place, so it sends cat to row 1. But in A's weights that row belongs to dog, and its score is negative 2.",
    "Nothing fails to load and the lookup succeeds, yet the classifier says woof. A health check that only asks whether the service responds would never notice."
  ],
  svg() {
    return correct()+G(inference(mixed,ym,1),{s:0,d:0.45,fx:"rise"})+
      linkAt(512,598,ym,{s:1,fx:"draw",col:"red"})+
      G(right({y:ya,r:mixed}),{s:1,d:0.2,m:1,my:ym-ya,md:0.42})+
      linkAt(838,929,ym,{s:2,fx:"draw",col:"red"})+soundAt(mixed,ym,{s:2,d:0.65,fx:'pop'})+
      note("Same shape, different row meaning",{s:2,col:"red-ink",d:1,fx:"rise"});
  }
});
scene({
  cont: true, id: "manifest", act: 1, title: "A manifest keeps the tested files together",
  steps: [
    "To stop that pair from coming apart, give every tested release a manifest that can't be edited, naming the tokenizer and the weights that passed their tests together.",
    "The runtime and its configuration belong in it too, because a different decision threshold could change the answer even when the score is the same.",
    "The manifest also records a digest of each file, so if any bytes change, the digests stop matching. That catches a wrong file, but it doesn't prove the assembled model works, so the model still needs its own test."
  ],
  svg() {
    return G(inference(mixed,ym),{x:1,m:0,my:69,md:0.3})+stamp('A',{s:0,d:0.4,fx:"pop"})+
      pieces.map((_,i)=>G(box(i,'A'),{s:i<2?0:1,d:0.58+0.12*(i%2),fx:'rise'})).join("")+
      note("Threshold  "+threshold,{s:1,x:2,d:0.9,fx:"rise"})+
      pieces.map((_,i)=>stripes(i,'A',367,{s:2,d:0.13*i,fx:'grow-x'})).join("")+
      note("Digest per file",{s:2,d:0.85,fx:'rise'});
  }
});
scene({
  cont: true, id: "stage", act: 1, title: "Check the old bundle before routing traffic to it",
  steps: [
    "B keeps serving while A is prepared on the side, and the first attempt picks up B's tokenizer by mistake.",
    "Its digest doesn't match the one in A's manifest, so the setup stops there until the right tokenizer is fetched and every digest matches.",
    "Then A is loaded and tried on both animals. Cat gets meow and dog gets woof, so only now is A marked ready for traffic."
  ],
  svg() {
    return stamp('A',{x:2})+files('A',true)+badgeB({s:0,fx:"rise"})+
      pieces.map((_,i)=>stripes(i,i?'A':'B',442,{s:0,x:i?2:1,d:0.13*i,fx:'grow-x'})).join("")+
      badge(px(0)+94,440,16,'bad',{s:0,x:1,d:0.53,fx:"pop"})+
      note("Wrong tokenizer",{s:0,x:1,d:0.78,fx:'rise',col:"red-ink"})+
      stripes(0,'A',442,{s:1,x:2,d:0.3,fx:"grow-x"})+
      pieces.map((_,i)=>badge(px(i)+94,442,16,"ok",{s:1,d:0.65+0.12*i,x:2,fx:"pop"})).join("")+
      note("Files verified",{s:1,x:2,d:1.05,fx:"rise",col:"green-ink"})+
      
      B(153,405,434,74,cat+"  →  "+sound1,{s:2,k:"green",size:26,fx:"pop"})+
      B(613,405,434,74,dog+"  →  "+sound2,{s:2,d:0.25,k:"green",size:26,fx:"pop"})+
      badgeA({s:2,d:0.65,fx:"pop"});
  }
});
scene({
  cont: true, id: "switch", act: 1, title: "New requests follow a single release pointer",
  steps: [
    "A is ready, but the release pointer still points at B. A request that's already running took B when it started, and it keeps B until it's done.",
    "The router then moves the pointer to A in one atomic step, so each new request gets one whole release from it, never a mix of two.",
    "A new request now goes to A. The earlier one stays on B until it finishes, which is why B has to stay loaded until those requests drain."
  ],
  svg() {
    return header()+routing('B',{s:0,d:0.65,x:1,fx:'pop'})+
      ticket('B',{s:0,d:1.04,fx:'rise'})+routing('A',{s:1,d:0.15,fx:"pop"})+
      ticket('A',{s:2,fx:'rise'});
  }
});
scene({
  cont: true, id: "probe", act: 1, title: "A right answer can't confirm the rollback",
  steps: [
    "Now send cat through the live route. Both releases answer meow, so a correct answer can't tell you which one handled the request.",
    "So ask the serving worker which release it has loaded, and match that against A's manifest. The rollback spreads pool by pool, so check each serving pool as it gets there.",
    "Here the trace also shows row 0 and a score of 2, so the request took A's path all the way through."
  ],
  svg() {
    return G(ticket('B')+ticket('A'),{x:0})+header()+routing('A',{x:0})+
      G(wordAt(yb)+soundAt(old,yb)+wordAt(ym)+soundAt(fresh,ym),{s:0,d:0.5,fx:'rise'})+
      G(left({y:yb,r:old})+right({y:yb,r:old})+linkAt(212,270,yb)+linkAt(512,598,yb)+linkAt(838,929,yb),{s:2,fx:"rise"})+
      G(B(476,ym-35,286,70,"Bundle B",{k:'orange',size:24})+linkAt(212,459,ym)+linkAt(777,929,ym),{s:0,d:0.9,x:2})+
      B(476,yb-35,286,70,"Bundle A",{k:'blue',size:24,s:1,x:2,fx:'pop'})+
      G(left({y:ym,r:fresh})+right({y:ym,r:fresh})+linkAt(212,270,ym)+linkAt(512,598,ym)+linkAt(838,929,ym),{s:2,d:0.44})+
      note("Check the served version",{s:1,x:2,fx:"rise"})+note("New request   →   A",{s:2,d:0.85,fx:'rise',col:"green-ink"});
  }
});
scene({
  id: "answer", act: 2, title: "Roll back the complete serving bundle",
  steps: [
    "Rolling back only the weights can give a token a different meaning, and every file still loads cleanly.",
    "And since a correct answer can't show which release served it, check the version on the live path after every switch, as well as the answer.",
    "So roll back the whole release that was tested together. Check its files and test it before it takes traffic, and let each request finish on the release it started with."
  ],
  svg() {
    let v='';
    ["Token IDs and weights","Live verification","Complete release"].forEach((a,i)=>{
      const y=121+165*i;
      const x=i===0?face(124,y,cat)+AR(178,y,258,y,{col:'red',sw:3,fx:''})+face(308,y,dog):
        i===2?pieces.map((_,j)=>B(79+70*j,y-27,58,55,'A',{size:23,k:'blue'})).join(''):
          B(79,y-31,274,62,'A   ·   '+cat+'  →  '+sound1,{k:'green',size:25});
      v+=G(x+T(400,y-2,a,{size:35,w:710,f:'disp'})+
        T(400,y+40,["Matching shapes can hide a mix-up.","Check the version and the answer.","Pin the whole bundle per request."][i],{size:25,col:'ink2'}),{s:i,fx:'rise'});
    });
    return v;
  }
});
(() => {
  const expected={start:[[]],lookup:[[],[old.id],[old.value]],swap:[[fresh.id,table.B.voc.indexOf(dog)],[fresh.id,fresh.value],[]],mismatch:[[],[mixed.id,Math.abs(mixed.value)],[]],
    manifest:[[],[],[]],stage:[[],[],[]],switch:[[],[],[]],probe:[[],[],[old.id,old.value]],answer:[[],[],[]]};
  if(old.result!==fresh.result||old.result===mixed.result||mixed.meaning!==dog||table.A.w.length!==table.B.w.length||mixed.value>=threshold) throw Error('bundle');
  SCENES.forEach(sc=>sc.steps.forEach((line,i)=>{
    const digits=(line.match(/\d+/g)||[]).map(Number);
    if(JSON.stringify(digits)!==JSON.stringify(expected[sc.id][i])) throw Error(sc.id+' '+i+' '+digits);
  }));
})();

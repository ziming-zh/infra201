/* ---------- the story ---------- */
const ACTS = ["One result", "Slot width", "Total bytes"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }
const mid=(x,y,t,size=24,col="ink",o={})=>T(x,y,t,{size,col,a:"middle",w:650,f:"disp",...o});

function startFrame() {
  const btn=B(80,465,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 482v24l20-12z" class="c-paper"/>';
  return T(78,192,["Why can smaller shards", "save zero bytes", "in an all-gather?"],{size:62,lh:1.12,f:"disp",w:760,s:0,fx:"rise"})+
    T(82,411,"Infra 201 · parallelism and communication",{size:18,f:"mono",col:"ink3",s:0,d:.3})+
    G(btn,{s:0,d:.52,act:"play",c:"cta"});
}

// Equal counts and a 32-byte alignment are choices of this example.
// Totals describe one logical output buffer, independent of network topology.
const rawSize=256, quantum=32, sizes=[80,112,224], extraByte=1;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const cards=sizes.length, base=rawSize*cards;
function layout(arr) {
  const longest=Math.max(...arr), width=Math.ceil(longest/quantum)*quantum;
  const used=sum(arr), total=width*arr.length;
  return {arr,longest,width,used,total,pad:total-used,saved:base-total};
}
const small=layout(sizes), big=layout(sizes.map(v=>v===small.longest?v+extraByte:v));
const gap=big.width-small.width, px=v=>v*3, end=v=>202+px(v), yOf=i=>144+i*95;
const bytes=v=>v+" B", gid=i=>"GPU "+String.fromCharCode(65+i);
function basePill(o={}) {
  return B(782,42,324,59,"Raw result"+"    "+bytes(base),{size:23,k:"tile",...o});
}
function rows(d,kind,opts={}) {
  return d.arr.map((v,i)=>{
    const y=yOf(i), k=i===cards-1?"blue":"design";
    let block="";
    if(kind==="raw") block=B(202,y,px(rawSize),64,bytes(rawSize),{k:"tile",size:23,r:5});
    if(kind==="data") block=B(202,y,px(v),64,bytes(v),{k,size:23,r:5});
    if(kind==="pad"&&v<d.width) block=padding(end(v),y,px(d.width-v),bytes(d.width-v));
    return block?G(block,{...opts,...(opts.s==null?{}:{d:(opts.d||0)+i*.13})}):"";
  }).join("");
}
function padding(x,y,w,t) {
  let p=B(x,y,w,64,"",{k:"amber",r:3});
  for(let a=7;a<w-8;a+=12){
    const span=Math.min(16,w-a-1);
    p+=L(x+a,y+19,x+a+span,y+3,{col:"amber",sw:1.6})+L(x+a,y+61,x+a+span,y+45,{col:"amber",sw:1.6});
  }
  if(w>70)p+=mid(x+w/2,y+39,t,18,"amber-ink");
  return p;
}
function names(o={}) {
  return sizes.map((_,i)=>mid(122,yOf(i)+40,gid(i),23,"ink2",o)).join("");
}
function ruler(o={}) {
  let s=L(202,118,end(rawSize),118,{col:"line2",sw:2});
  for(let t=0;t<=rawSize;t+=quantum){
    s+=L(end(t),108,end(t),127,{col:"line2",sw:2});
    s+=mid(end(t),97,t,17,"ink3");
  }
  return G(s,o);
}
function limit(d,o={}) {
  const x=end(d.width);
  return G(L(x,119,x,415,{sw:3,col:"orange"})+
    P("M"+(x-7)+" 420h14l-7 -8Z",{col:"orange",sw:2}),o);
}
function holes(o={}) {
  return G(sizes.map((v,i)=>B(202,yOf(i),px(rawSize),64,"",{k:"ghost",r:5})).join(""),o);
}
function summary(d,o={}) {
  return G(B(108,451,572,78,cards+" × "+bytes(d.width)+"   =   "+bytes(d.total),
    {k:"tile",size:30,f:"disp"})+
    B(707,451,384,78,"Saved"+"   "+bytes(d.saved),{k:d.saved?"green":"red",size:30,f:"disp"}),o);
}
function rawFrame() {
  return names({s:0})+rows(small,"raw",{s:0,fx:"grow-x"})+basePill({s:1,d:.55})+
    mid(600,463,cards+" × "+bytes(rawSize)+" = "+bytes(base),35,"ink",{s:1,fx:"rise"})+
    mid(600,523,"One result, including the local shard",24,"blue-ink",{s:2});
}
function encodeFrame() {
  return names()+basePill()+rows(small,"raw",{x:0})+holes({s:0})+
    rows(small,"data",{s:0,d:.28,fx:"grow-x"})+
    mid(600,467,sizes.join("  +  ")+"  =  "+bytes(small.used),33,"blue-ink",{s:1,fx:"rise"})+
    mid(600,519,"Encoded sizes include headers",22,"ink2",{s:1,d:.3});
}
function slotsFrame() {
  return names()+holes()+rows(small,"data")+G(basePill(),{m:0,mx:0,my:-33,x:0})+
    limit(small,{s:0,fx:"grow-y"})+ruler({s:1})+
    mid(600,469,"One width for all senders",27,"ink",{s:0,d:.55})+
    mid(600,524,bytes(quantum)+"  ×  "+small.width/quantum+"  =  "+bytes(small.width),30,"orange-ink",{s:1,fx:"rise"});
}
function paddingFrame() {
  return names()+holes()+ruler()+rows(small,"data")+limit(small)+rows(small,"pad",{s:0,fx:"grow-x"})+
    mid(600,492,"Padding"+"    "+bytes(small.pad),32,"amber-ink",{s:0,d:.55,x:1})+
    summary(small,{s:1,fx:"rise"});
}
function oneFrame() {
  const edge=end(small.width), y=yOf(cards-1);
  return names()+ruler()+holes()+rows(small,"data",{x:0})+rows(small,"pad",{x:0})+
    summary(small,{x:0})+rows(big,"data",{s:0})+
    limit(small,{m:1,mx:px(gap)})+
    B(edge,y,px(extraByte),64,"",{s:0,k:"red",r:0})+
    ARC([1011,y+29,962,y+29,949,y+30,edge+7,y+30],{s:0,d:.22,hs:10,sw:2.4,col:"red"})+
    mid(1063,y+37,"+"+bytes(extraByte),24,"red-ink",{s:0,d:.45})+
    mid(600,475,small.width+" < "+big.longest+" < "+big.width,32,"ink",{s:0,fx:"rise"})+
    mid(600,531,bytes(quantum)+"  ×  "+big.width/quantum+"  =  "+bytes(big.width),29,"orange-ink",{s:1,fx:"pop"});
}
function gatherFrame() {
  return names()+ruler()+holes()+rows(big,"data")+limit(big)+rows(big,"pad",{s:0,fx:"grow-x"})+
    sizes.map((_,i)=>mid(1063,yOf(i)+40,"+"+bytes(gap),21,"orange-ink",{s:0,d:i*.15+.35})).join("")+
    mid(600,490,cards+" × "+bytes(gap)+"  =  "+bytes(big.total-small.total),31,"orange-ink",{s:0,d:.68,x:1})+
    summary(big,{s:1,fx:"rise"});
}
function resultBar(d,y,i) {
  const scale=864/base;
  let x=166,s="";
  for (const v of d.arr) {
    s+=B(x,y,v*scale,55,"",{r:3,k:"blue"});
    if(d.width>v)s+=B(x+v*scale,y,(d.width-v)*scale,55,"",{r:2,k:"amber"});
    x+=d.width*scale;
  }
  if(d.saved)s+=B(x,y,d.saved*scale,55,"",{k:"ghost",r:3});
  return G(mid(598,y-19,"Longest"+"   "+bytes(d.longest)+"      →      "+cards+" × "+bytes(d.width)+"   =   "+bytes(d.total),26)+s,{s:i,d:.18,fx:"rise"});
}
function answerFrame() {
  return B(233,68,230,47,"Encoded data",{s:0,k:"blue",size:20})+
    B(487,68,220,47,"Padding",{s:0,k:"amber",size:20})+B(731,68,236,47,"Saved",{s:0,k:"ghost",size:20})+
    resultBar(small,197,0)+resultBar(big,326,0)+
    mid(600,449,"Raw"+"   "+bytes(base)+"    =    "+bytes(big.total)+"   "+"Padded",31,"red-ink",{s:1,fx:"pop"})+
    mid(600,516,"Bytes are saved only when the widest shard fits a smaller slot",24,"ink2",{s:1,d:.45});
}

scene({
  id: "start", act: 0, title: "Why can smaller shards save zero bytes in an all-gather?",
  steps: [
    "If every shard gets smaller, how can an all-gather still produce a result as large as the original?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "raw", act: 0, title: "Each GPU's result holds all three shards",
  steps: [
    "Here each of three GPUs holds a slice of one layer's weights, and each slice is only 256 bytes, small enough to count by hand.",
    "The all-gather gives every GPU all three shards, its own included, so each GPU ends up with a result of 768 bytes.",
    "So count the bytes in that result. The traffic on the links depends on how the collective runs, but every way of running it has to produce the same result."
  ],
  svg() { return rawFrame(); }
});

scene({
  cont: true, id: "encode", act: 0, title: "The encoded data adds up to 416 bytes",
  steps: [
    "To send fewer bytes, each GPU encodes its shard first. With their headers, the three come to 80, 112 and 224 bytes.",
    "Together that's 416 bytes. But can the result hold them packed that tightly?"
  ],
  svg() { return encodeFrame(); }
});

scene({
  cont: true, id: "slots", act: 1, title: "One slot width has to fit all three",
  steps: [
    "Not with this all-gather, because it expects every GPU to send the same size. So even the shortest shard gets a slot as wide as the longest.",
    "Each slot is also rounded up to a multiple of 32 bytes, a choice made for this example, and the longest shard, at 224, fits exactly."
  ],
  svg() { return slotsFrame(); }
});

scene({
  cont: true, id: "padding", act: 1, title: "The gaps travel with the data",
  steps: [
    "The shorter shards are padded up to that boundary, and the padding alone takes 256 bytes.",
    "Three slots of 224 bytes make 672 bytes in all, which still saves 96 against the original."
  ],
  svg() { return paddingFrame(); }
});

scene({
  cont: true, id: "one", act: 1, title: "A single byte crosses the boundary",
  steps: [
    "Now keep the first two sizes and let the longest shard grow by a single byte, to 225.",
    "It's still smaller than the original shard, but it no longer fits the old slot, and the next multiple of 32 is 256."
  ],
  svg() { return oneFrame(); }
});

scene({
  cont: true, id: "gather", act: 2, title: "All three slots grow together",
  steps: [
    "Since every GPU sends the same size, all three slots widen, each by 32 bytes.",
    "Those three increases eat up all 96 bytes of savings, so each result is back to 768 bytes."
  ],
  svg() { return gatherFrame(); }
});

scene({
  id: "answer", act: 2, title: "The widest shard sets every slot",
  steps: [
    "So the widest shard sets the slot for every GPU, and what each receiver gets is that slot times the number of shards.",
    "Here the compressed result ties with the raw one, so sending the raw data would at least skip the decoding. Compression saves bytes only when the widest shard fits a smaller slot, and shrinking the others changes nothing."
  ],
  svg() { return answerFrame(); }
});

if (base!==768 || small.used!==416 || small.width!==224 || small.pad!==256 || small.total!==672 ||
    small.saved!==96 || big.longest!==225 || big.width!==256 || gap!==32 || big.total-small.total!==96 ||
    big.saved!==0 || !big.arr.every(x=>x<rawSize)) throw Error("alignment");
const spokenNumbers = SCENES.flatMap(s=>s.steps.map(t=>(t.match(/\d+/g)||[]).map(Number)));
const expected = [[], [256], [768], [], [80, 112, 224], [416], [], [32, 224], [256], [224, 672, 96], [225], [32, 256], [32], [96, 768], [], []];
if (JSON.stringify(spokenNumbers)!==JSON.stringify(expected)) throw Error("narration");

/* ---------- the story ---------- */
const ACTS = ["Initial weights", "Shard boundaries", "Random state", "Check"], RAIL = ACTS.slice();
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
const label=(x,y,v,o={})=>T(x,y,v,{size:22,w:600,col:'ink2',...o});
const lineTitle=(v,o={})=>mid(600,78,v,{size:32,...o});
const note=(v,o={})=>mid(600,511,v,{size:27,col:'blue-ink',...o});
const appear=(s=0,d=0)=>({s,d,fx:'rise'});
const link=(x,y,u,v,o={})=>AR(x,y,u,v,{sw:3,col:'ink3',...o});
// Letters denote draw positions. Repeated letters mean a repeated position.
const n=8, two=[3,5], three=[2,3,3];
const range=k=>Array.from({length:k},(_,i)=>i);
const indices=range(n), nameAt=i=>String.fromCharCode(65+i), px=i=>179+121*i;
const offsets=sh=>sh.map((_,i)=>sh.slice(0,i).reduce((s,x)=>s+x,0));
const stream=(sh,local)=>sh.flatMap((len,i)=>range(len).map(j=>j+(local?0:offsets(sh)[i])));
const full=stream([n]), dup=stream(two,true), triple=stream(three,true);
const starts=offsets(three).map(i=>i+1);
const draw=(x,y,w,k,z)=>B(x-w/2,y-35,w,70,nameAt(z),{r:12,k,f:'mono',size:33});
function tape(y=157,values=full,k='blue',o={},seq=false){
 return values.map((v,i)=>G(draw(px(i),y,99,v!==i?'orange':k,v),{...o,d:(o.d||0)+(seq?.105*i:0)})).join('');
}
function slots(){
 return indices.map(i=>mid(px(i),100,i+1,{size:20,f:'mono',col:'ink3'})).join('');
}
function cuts(sh,y,withStart=false){
 return sh.map((k,i)=>{
  const a=offsets(sh)[i],left=px(a)-49,right=px(a+k-1)+49;
  return P('M'+left+' '+y+'v12H'+right+'v-12',{sw:3,col:i%2?'orange':'blue'})+
    mid((left+right)/2,y+48,withStart?"Start at "+(a+1):k+" weights",{size:23,col:i%2?'orange-ink':'blue-ink'});
 }).join('');
}
function marker(i,y,k='blue'){
 return AR(px(i),y,px(i),y+47,{sw:4,col:k});
}
function guide(){return lineTitle("Reference draws")+tape()}
function aligned(sh){return guide()+G(cuts(sh,210))}
function flow(v,target=352,step=0,delay=0){
 return v.map((src,i)=>G(draw(px(src),157,99,src===i?'green':'orange',src),{s:step,d:delay+.07*i,m:step,mx:px(i)-px(src),my:target-157,md:delay+.34+.07*i})).join('');
}
function rowCaption(y,v,opts={}){return label(132,y,v,{size:21,...opts})}

scene({
  id: "start", act: 0, title: "Same seed, different shards. Why did the weights change?",
  steps: [
    "Same seed, different shards. Why did the weights change?"
  ],
  svg() {
    return T(78,212,["Same seed, different shards.", "Why did the weights change?"],{f:'disp',size:60,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · parallelism and communication",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "draws", act: 0, title: "The reference run fills one layer in order",
  steps: [
    "A model too big for one GPU can't be created whole and then cut up, so each GPU creates only its own shard. Together, the shards should match what a single worker would draw for the whole layer, and a layer of 8 weights is small enough to follow every draw.",
    "The seed sets where the generator starts. Each draw gets a letter here, so you can tell the draws apart by their order even if two values happen to match."
  ],
  svg() {
    let s=lineTitle("One layer",appear());
    indices.forEach(i=>{s+=G(B(px(i)-50,284,100,74,'',{k:'card',dash:true})+mid(px(i),402,i+1,{size:20,col:'ink3'}),appear(0,i*.06))});
    return s+tape(157,full,'blue',{s:1,d:.15,fx:'pop'},true)+
     G(flow(full,321,1,.65),{s:1})+note("One seed  ·  one sequence",appear(1,1.55));
  }
});

scene({
  cont: true, id: "split", act: 0, title: "Each worker owns a slice of the same layer",
  steps: [
    "Now split the layer between two workers, giving the first 3 positions and the second 5. Each piece is a shard.",
    "Suppose each worker creates its own generator with the original seed. Then both start at the beginning of the same sequence."
  ],
  svg() {
    return guide()+G(cuts(two,210),appear(0,.2))+
     two.map((k,i)=>{const x=px(offsets(two)[i])+121*(k-1)/2;return G(B(x-122,345,244,66,"Same seed",{k:'blue',size:24})+
     link(x,334,x,282)+mid(x,461,"Draw "+1,{size:25,col:'orange-ink'}),appear(1,.24*i))}).join('');
  }
});

scene({
  cont: true, id: "repeat", act: 1, title: "The second shard repeats the first draws",
  steps: [
    "The first shard gets the first 3 draws, and the second starts over and takes the first 5.",
    "Put the pieces back together, and the first weight of the second shard, which should have used draw 4, got draw 1. So the model is already different before it sees its first batch."
  ],
  svg() {
    return aligned(two)+flow(dup)+G(marker(two[0],267,'orange'),{s:1})+
     note("First mismatch at position "+(two[0]+1)+'     '+nameAt(two[0])+'  ≠  '+nameAt(dup[two[0]]),appear(1,.28));
  }
});

scene({
  cont: true, id: "offset", act: 1, title: "A weight keeps its place in the full tensor",
  steps: [
    "The fix keeps the same cut but changes the question each worker asks. For each weight, it asks which draw a single worker would have used at that weight's position in the full tensor.",
    "Here each weight takes one draw. The first shard uses draws 1 through 3, so the second starts at draw 4, and each worker still writes only its own slice."
  ],
  svg() {
    return aligned(two)+tape(352,dup,'green',{x:1})+
     G(indices.map(i=>mid(px(i),440,i+1,{size:21,col:'blue-ink'})).join(''),{s:0})+
     flow(full,352,1)+note("Global position → draw position",appear(1,1.2));
  }
});

scene({
  cont: true, id: "repack", act: 1, title: "Moving the cuts preserves the draw order",
  steps: [
    "Now cut the same layer into shards of 2, 3 and 3 weights. If every worker restarts its generator, the first draw shows up 3 times.",
    "With global positions, the shards begin at draws 1, 3 and 6, and when you join them, every weight matches the reference."
  ],
  svg() {
    return guide()+G(cuts(three,210,true),appear(1,.04))+G(cuts(three,210),{s:0,x:1})+
     tape(352,triple,'green',{s:0,x:1,fx:'rise'},true)+flow(full,352,1)+
     note("Restart each shard",{s:0,x:1,d:.6})+
     note("Same sequence, different cuts",appear(1,1.2));
  }
});

scene({
  cont: true, id: "nextlayer", act: 2, title: "The next layer shares the same stream",
  steps: [
    "There's one more place this goes wrong, because the next layer draws from the same stream. If the first worker counts only its own weights, it reuses draw 3.",
    "The full layer used 8 draws, so every worker has to move on to draw 9, no matter where the cuts were."
  ],
  svg() {
    let s=guide()+cuts(three,210,true);
    const start=three[0];
    return s+G(B(126,338,265,80,"Next layer",{k:'card',size:25})+link(410,378,501,378),appear())+
     G(draw(566,378,100,'orange',start)+mid(838,386,"Local count"+'   '+start+' + 1',{col:'orange-ink'}),{s:0,x:1,d:.4})+
     G(draw(566,378,100,'green',n)+mid(838,386,"Full count"+'   '+n+' + 1',{col:'green-ink'}),appear(1,.26))+
     note("Next draw"+'  =  '+(n+1),appear(1,.65));
  }
});

scene({
  cont: true, id: "normal", act: 2, title: "One draw per weight was a simplifying assumption",
  steps: [
    "A real initializer may produce its values in pairs. If a cut splits a pair, the next worker has to know which member of the pair is its own.",
    "So match how the reference generator groups and computes its values, because even identical random bits can give slightly different weights when two devices round a transformation differently."
  ],
  svg() {
    let s=guide();
    for(let i=0;i<n;i+=2)s+=G(B(px(i)-50,245,221,94,'',{k:'card',r:18})+draw(px(i)+6,292,86,'blue',i)+draw(px(i+1)-6,292,86,i+1===two[0]?'green':'blue',i+1),appear(0,.12*i));
    const edge=px(two[0])-60.5;
    return s+L(edge,108,edge,399,{s:0,d:1.1,col:'orange',sw:4,dash:true})+
     mid(edge,430,"Shard boundary",{s:0,d:1.1,col:'orange-ink',size:22})+
     note("Check the grouping and the rounding",appear(1));
  }
});

scene({
  id: "answer", act: 3, title: "Check the values and the next draw",
  steps: [
    "So the seed fixes only where the sequence starts. Sharding changes which worker asks for each value, so tie each draw to the weight's position in the full tensor.",
    "To check it, move the cuts, rebuild the layer and see where the next layer starts. When each draw follows the weight's global position, every cut gives the same weights."
  ],
  svg() {
    return rowCaption(81,"Single worker")+tape(145,full,'blue',{s:0,fx:'rise'},true)+
     G(cuts(three,197,true),appear(0,.5))+flow(full,338,0,.6)+
     G(B(213,435,480,78,"Next layer starts at draw "+(n+1),{size:24,k:'green'})+link(713,474,836,474)+draw(914,474,107,'green',n),appear(1));
  }
});

if(stream(three).join()!==full.join()||stream(two).join()!==full.join()||dup[two[0]]!==0)throw Error('index map');
const expected=[[[]],[[n],[]],[two,[]],[two,[two[0]+1,dup[two[0]]+1]],[[],[1,two[0],two[0]+1]],[[...three,three.length],starts],[[three[0]+1],[n,n+1]],[[],[]],[[],[]]];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

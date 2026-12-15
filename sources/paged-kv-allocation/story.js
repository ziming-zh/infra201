/* ---------- the story ---------- */
const ACTS=["Fragmentation","Block table","Recycling","Resume"], RAIL=ACTS.slice();
const SCENES=[], PARTS=[], scene=o=>SCENES.push(o);
function chapter(){return ''}
// Both page IDs and positions on screen are one-based. A page holds KV for four tokens.
const width=4, n=7, query=6;
const owners=['D',null,'E','B + C',null,'F'], peers=['B','C'];
const shared=owners.indexOf(peers.join(' + '))+1;
const free=owners.flatMap((owner,i)=>owner?[]:[i+1]);
const capacity=width*free.length, next=capacity+1;
let gap=0, run=0;
for(const owner of owners){run=owner?0:run+width; gap=Math.max(gap,run)}
const ids=free.slice(0,Math.ceil(n/width)), finalIds=[...ids,shared];
const seq=len=>Array.from({length:len},(_,i)=>i);
const chunk=(i,len)=>seq(width).map(j=>i*width+j+1).filter(t=>t<=len);
const which=Math.floor((query-1)/width), slot=(query-1)%width, target=ids[which];
const px=p=>600+(p-(owners.length+1)/2)*180, lx=i=>445+310*i, by=161;
const sx=(x,i)=>x+38*(i-(width-1)/2);
const mid=(x,y,t,o={})=>T(x,y,t,{size:27,f:'disp',a:'middle',w:660,...o});
const rise=(s,d=0)=>({s,d,fx:'rise'});
const tile=(x,y,v,k,w=34,h=48,o={})=>B(x-w/2,y-h/2,w,h,String(v),{k,r:7,size:w>40?29:21,f:'mono',...o});
function chips(x,y,values){
  return seq(width).map(i=>tile(sx(x,i),y,values[i]||'',values[i]?'blue':'card',34,48,{dash:!values[i]})).join('');
}
const empty=p=>B(px(p)-84,124,168,74,"Free",{k:'green',size:23});
const filled=(p,a)=>B(px(p)-84,124,168,74,'',{k:'card'})+chips(px(p),by,a);
function pool(len){
  let s=mid(600,60,"GPU memory"+'   ·   '+width+" tokens per block",{col:'ink2',size:23});
  owners.forEach((owner,i)=>{
    const p=i+1, logicalIndex=ids.indexOf(p);
    s+=mid(px(p),107,'P'+p,{f:'mono',size:23,col:'ink2'});
    s+=owner?B(px(p)-84,124,168,74,owner,{k:'tile',size:26}):
      len?filled(p,chunk(logicalIndex,len)):empty(p);
  });
  return s;
}
const bracket=(x,u,y,col,s)=>P('M'+x+' '+y+'v15H'+u+'v-15',{s,sw:3,col,fx:'draw'});
const logical=()=>ids.map((_,i)=>mid(lx(i),350,'A   ·   L'+(i+1),{size:26,col:'blue-ink'})+chips(lx(i),428,chunk(i,n))).join('');
const table=s=>ids.map((p,i)=>B(lx(i)-124,316,248,65,'A · L'+(i+1)+'  →  P'+p,{k:'blue',f:'mono',size:24,s,d:.15*i,fx:s==null?undefined:'pop'})).join('');
const waiting=()=>B(437,337,326,70,'A   ·   token '+next+'   ·   '+"Wait",{k:'amber',size:25});
const returned=()=>mid(600,511,"Free list"+'     [ '+shared+' ]',{col:'green-ink'});

scene({
  id: "start", act: 0, title: "Can a new request start when the free KV blocks are scattered?",
  steps: [
    "Can a new request start when the free KV blocks are scattered?"
  ],
  svg() {
    return T(78,205,["Can a new request start when", "the free KV blocks are scattered?"],{f:'disp',size:54,w:760,lh:1.16,s:0,fx:'rise'})+
      T(81,370,"Infra 201 · serving",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "holes", act: 0, title: "The longest gap fits only four tokens",
  steps: [
    "The pool is cut into blocks of equal size, and each block holds the keys and values of a few tokens. Shrink it to 6 blocks of 4 tokens, with other requests holding most of them, and every slot fits on the screen.",
    "Request A needs room for 7 tokens, and the pool has 8 free slots, so in total there's enough.",
    "But if A needs one unbroken range, it's stuck, because other requests sit between the free blocks and the largest gap has only 4 slots."
  ],
  svg() {
    return G(pool(0),rise(0))+mid(600,313,"Request A"+'   ·   '+n+' tokens',rise(1))+
      seq(n).map(i=>tile(384+i*72,391,i+1,'blue',60,60,{s:1,d:.09*i,fx:'pop'})).join('')+
      mid(600,512,"Free slots"+'   '+capacity,{s:1,x:2,col:'green-ink',d:.65})+
      bracket(px(free[0])-79,px(free[0])+79,219,'red',2)+
      mid(600,512,"Largest gap"+'   '+gap+'   <   '+n,{...rise(2,.6),col:'red-ink'});
  }
});

scene({
  cont: true, id: "map", act: 1, title: "A block table connects the gaps",
  steps: [
    "So split A's 7 tokens into two logical blocks instead, the first holding 4 tokens and the second 3.",
    "The allocator takes blocks 2 and 5 off its free list, and writes their numbers, in order, into a block table for A.",
    "Now the scheduler can run A. PagedAttention looks each block up in the table, so it doesn't matter that other requests sit in between."
  ],
  svg() {
    let s=pool(0)+G(logical(),rise(0));
    s+=mid(600,513,"Free list"+'     [ '+free.join(' , ')+' ]',{s:0,x:1,col:'green-ink'});
    s+=table(1)+mid(600,513,"Block table"+'  ·  A',{s:1,x:2,col:'blue-ink'});
    ids.forEach((p,i)=>{
      s+=B(px(p)-84,124,168,74,'A',{k:'blue',s:1,d:.15*i,size:26});
      s+=AR(lx(i),307,px(p),211,{s:2,sw:4,col:'blue',d:.25*i});
      const a=chunk(i,n);
      s+=G(chips(lx(i),428,a),{s:2,d:.15,m:2,mx:px(p)-lx(i),my:by-428,md:.49+.25*i});
      s+=G(filled(p,a),{s:2,d:1.30+.25*i});
    });
    return s+mid(600,513,'PagedAttention    ·    '+"Run A",{...rise(2,1.8),col:'green-ink'});
  }
});

scene({
  cont: true, id: "lookup", act: 1, title: "A token keeps its position inside the block",
  steps: [
    "Follow token 6 through the table. The first logical block takes the first 4 tokens, so this one sits in slot 2 of the second.",
    "The table points to physical block 5, so the kernel reads slot 2 there. Which tokens it may attend to still follows their order in the sequence, not where they sit in memory."
  ],
  svg() {
    return pool(n)+logical()+table()+
      tile(sx(lx(which),slot),428,query,'orange',34,48,{s:0,fx:'pop'})+
      mid(600,513,query+'  −  '+width+'  =  '+(slot+1),{...rise(0,.3),x:1})+
      AR(lx(which),307,sx(px(target),slot),212,{s:1,sw:4,col:'orange'})+
      tile(sx(px(target),slot),by,query,'orange',34,48,{s:1,d:.8,fx:'pop'})+
      mid(600,513,"Physical block"+' '+target+'     ·     '+"Slot"+' '+(slot+1),rise(1,.9));
  }
});

scene({
  cont: true, id: "tail", act: 1, title: "The last block still has one slot",
  steps: [
    "Now A grows. Its last block still has 1 slot free, and since only A can use that slot, token 8 goes straight in.",
    "Token 9 needs a new block, but the free list is empty, so this scheduler pauses A."
  ],
  svg() {
    const to=sx(px(ids[ids.length-1]),width-1);
    return pool(n)+G(tile(600,372,capacity,'blue',34,48),{s:0,m:0,mx:to-600,my:by-372,md:.4})+
      G(B(395,306,410,130,'',{k:'card'})+mid(475,379,'P'+ids[ids.length-1],{col:'blue-ink'})+
        seq(width).map(i=>tile(560+60*i,371,capacity-width+i+1,i===width-1?'green':'blue',52,66)).join(''),
        {...rise(0,1.3),x:1})+
      AR(810,343,to,211,{s:0,x:1,d:1.5,col:'green',sw:3})+
      mid(600,511,"Tail space"+'     '+(capacity-n)+'  →  '+((width-capacity%width)%width),{...rise(0,.4),x:1})+
      G(waiting(),rise(1))+mid(600,510,"Free list"+'     [  ]',{...rise(1,.38),col:'red-ink'});
  }
});

scene({
  cont: true, id: "shared", act: 2, title: "One request ends, another still reads the block",
  steps: [
    "While A waits, look at block 4. Requests B and C share a read-only prefix there, so the block has 2 references.",
    "When B finishes, the count falls to 1. The block isn't free yet, because overwriting it now would change what C reads.",
    "Then C is canceled, its reference goes too, and the count reaches 0."
  ],
  svg() {
    let s=pool(capacity)+G(waiting(),{x:1,m:0,mx:-365,my:-76,md:.08,ms:.8});
    s+=B(px(shared)-84,124,168,74,peers[1],{k:'tile',s:1,x:2,size:26})+
      B(px(shared)-84,124,168,74,"Pending",{k:'orange',s:2,size:21});
    // Keep the page positions fixed while the two ownership links disappear.
    peers.forEach((peer,i)=>{
      const x=420+i*360;
      s+=G(B(x-88,370,176,72,peer,{k:'blue',size:30}),{s:0,x:i+1,d:.5+i*.15,fx:'rise'});
      s+=AR(x,359,px(shared)+(i?32:-32),211,{s:0,x:i+1,sw:3,d:.65+i*.15,col:'blue'});
      s+=B(x-88,370,176,72,peer+'   ×',{s:i+1,k:'tile',size:28,fx:'pop'});
    });
    return s+seq(peers.length+1).map(i=>mid(600,510,"References"+'     '+(peers.length-i),
      {s:i,x:i===peers.length?undefined:i+1,col:i===peers.length?'orange-ink':'blue-ink',d:i?.3:1.2})).join('');
  }
});

scene({
  cont: true, id: "retire", act: 2, title: "The last GPU read must finish before reuse",
  steps: [
    "Even with 0 references, a GPU kernel on another stream may still be reading that block, so the allocator sets it aside for now.",
    "Once a completion event confirms that the last read has finished, the allocator returns block 4 to the free list."
  ],
  svg() {
    return pool(capacity)+B(px(shared)-84,124,168,74,"Pending",{k:'orange',size:21})+
      mid(600,510,"References"+'     '+(refs-2),{x:1,col:'orange-ink'})+
      T(127,348,'GPU',{size:26,w:650})+B(239,300,450,78,"Last read",{k:'orange',size:26,s:0,fx:'grow-x'})+
      L(700,270,700,409,{col:'green',sw:4,s:1,fx:'draw'})+
      mid(700,447,"Complete",{...rise(1,.2),col:'green-ink',size:23})+
      B(722,300,338,78,"Return block"+' '+shared,{k:'green',s:1,d:.4,fx:'grow-x',size:25})+
      G(empty(shared),rise(1,.85))+G(returned(),rise(1,.9));
  }
});

scene({
  cont: true, id: "resume", act: 3, title: "A grows without moving its earlier tokens",
  steps: [
    "So block 4 comes off the free list and goes at the end of A's table, and token 9 takes its first slot.",
    "A now runs on blocks 2, 5 and 4, in that order. Paging let it use the gaps wherever they were, without moving any of its earlier tokens."
  ],
  svg() {
    let s=pool(capacity)+empty(shared)+mid(600,511,"Free list"+'     [  ]',{s:0,x:1,col:'ink2',d:.8})+G(filled(shared,[next]),rise(0,.8));
    finalIds.forEach((p,i)=>{
      const x=306+i*294, last=i===finalIds.length-1;
      s+=B(x-127,348,254,82,'L'+(i+1)+'   →   P'+p,{s:0,d:last?.35:0,k:last?'green':'blue',size:28,f:'mono',fx:'rise'});
      s+=AR(x,338,px(p),214,{s:1,d:.32*i,sw:3,col:last?'green':'blue'});
    });
    return s+mid(600,511,"Resume A"+'     ·     '+next+' tokens',{...rise(1,1.05),col:'green-ink'});
  }
});

if(gap>=n||capacity<n||new Set(finalIds).size!==finalIds.length||
   finalIds.flatMap((_,i)=>chunk(i,next)).length!==next) throw Error('pool');
const spare=ids.length*width-n, refs=peers.length;
const numbers=[[[]],[[owners.length,width],[n,capacity],[gap]],[[n,width,n-width],ids,[]],
 [[query,width,slot+1],[target,slot+1]],[[spare,capacity],[next]],
 [[shared,refs],[refs-1],[refs-2]],[[refs-2],[shared]],[[shared,next],finalIds]];
SCENES.forEach((sc,i)=>sc.steps.forEach((step,j)=>{
  const said=(step.match(/\d+/g)||[]).map(Number);
  if(JSON.stringify(said)!==JSON.stringify(numbers[i][j])) throw Error(sc.id+'-'+j+' '+said);
}));

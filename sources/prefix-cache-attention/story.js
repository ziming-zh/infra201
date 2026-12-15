/* ---------- the story ---------- */
const ACTS = ["Shared prefix","Prefill","Decode","Comparison"], RAIL=ACTS.slice();
const PARTS=[], SCENES=[];
const scene=o=>SCENES.push(o);
function chapter(){return ''}

// Each letter denotes an exact token ID. All full blocks of the earlier prompt are resident.
// The two requests have identical model, adapter, position convention and cache namespace.
const previous='ABCDEFGH', current='ABCDEFXY', block=2, n=current.length;
const positions=k=>Array.from({length:k},(_,i)=>i+1);
const match=positions(n).findIndex(i=>previous[i-1]!==current[i-1]);
const hit=Math.floor((match<0?n:match)/block)*block, tail=n-hit;
const pairs=k=>k*(k+1)/2, cold=pairs(n), skip=pairs(hit), cross=hit*tail, local=pairs(tail), warm=cold-skip;
const resultToken='Z', decode=n+1;
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',f:'disp',size:27,w:670,...o});
const pop=(s,d=0)=>({s,d,fx:'pop'}), up=(s,d=0)=>({s,d,fx:'rise'});
const column=i=>250+96*(i-1), upper=165, lower=366;
const kx=i=>170+48*(i-1), qy=i=>143+47*(i-1), capY=85;
const middle=(a,b)=>(a+b)/2;
function token(x,y,str,k,scale=1){
 return B(x-40*scale,y-34*scale,80*scale,68*scale,str,{k,r:13*scale,size:42*scale,f:'mono'});
}
function strip(text,y,color,step){
 return positions(n).map(i=>G(token(column(i),y,text[i-1],color(i)),step==null?{}:pop(step,.08*i))).join('');
}
function old(step){return strip(previous,upper,()=> 'blue',step)}
function fresh(step){return strip(current,lower,()=> 'blue',step)}
function checked(){return strip(current,lower,i=>i<=hit?'green':'orange')}
function brace(i,j,y,label,col,o={}){
 const a=column(i)-39,b=column(j)+39;
 return G(P('M'+a+' '+y+'v13H'+b+'v-13',{col,sw:3})+
  mid(middle(a,b),y+56,label,{size:25,col:col+'-ink'}),o);
}
function headers(h=0){
 return positions(n).map(i=>token(kx(i),capY,current[i-1],h?(i<=h?'green':'orange'):'blue',.5)).join('');
}
const axis=()=>mid(99,94,'Q ↓',{size:24,col:'ink2'})+
 mid(middle(kx(1),kx(n)),43,'K / V',{size:23,col:'ink2'});
function query(i,k='ink2'){
 return mid(100,qy(i)+8,'Q'+i,{size:23,col:k,f:'mono'});
}
function cell(i,j,k){
 const x=kx(j),y=qy(i);
 return k==='skip'?B(x-19,y-18,38,36,'',{k:'card',r:7,dash:true})+L(x-6,y,x+6,y,{col:'line2',sw:3})
  :B(x-19,y-18,38,36,'',{k,r:7})+circ(x,y,5,{col:k+'-ink'});
}
function row(i,k){
 return query(i)+positions(i).map(j=>cell(i,j,typeof k==='function'?k(j):k)).join('');
}
const skipped=()=>positions(hit).map(i=>row(i,'skip')).join('');
const suffix=(split=false)=>positions(tail).map(a=>row(hit+a,j=>split&&j<=hit?'green':'orange')).join('');
const panel=(tag,main,sub,k='blue',o={})=>G(
 mid(873,150,tag,{size:29,col:k+'-ink'})+mid(873,283,main,{size:74,col:k+'-ink',w:770})+
 mid(873,356,sub,{size:26,col:'ink2'}),o);
const label=(v,k='blue',o={})=>mid(873,481,v,{size:28,col:k+'-ink',...o});
const keys=(h,s)=>G(headers(h)+axis(),s==null?{}:up(s,.25));
const total=(s)=>label(cold+'  −  '+skip+'  =  '+warm,'blue',up(s,1.05));

scene({
  id: "start", act: 0, title: "What does attention still compute after a prefix cache hit?",
  steps: [
    "What does attention still compute after a prefix cache hit?"
  ],
  svg() {
    return T(78,206,["What does attention still compute", "after a prefix cache hit?"],{f:'disp',size:55,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,365,"Infra 201 · serving",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,437,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 458v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "prompts", act: 0, title: "Two questions start with the same instructions",
  steps: [
    "Take one prompt that opens with such instructions, and shrink it to 8 tokens, one letter per token ID, so that every attention pair can be counted. Its keys and values are already in the cache.",
    "Then a second question comes in. It starts with the same instructions, but its last 2 tokens are different."
  ],
  svg() {
    return mid(586,89,"Earlier prompt",up(0))+old(0)+
     positions(n).map(i=>B(column(i)-37,211,74,36,'K V',{r:9,k:'blue',size:19,...pop(0,.9+.06*i)})).join('')+
     mid(586,304,"New prompt",up(1))+fresh(1)+
     brace(1,hit,423,"Instructions",'blue',up(1,.85))+brace(hit+1,n,423,"Question",'orange',up(1,1.1));
  }
});

scene({
  cont: true, id: "blocks", act: 0, title: "Reuse depends on everything before the block",
  steps: [
    "Can those saved keys and values be reused? Suppose the cache keeps complete blocks of 2 tokens, and both prompts use the same model, adapter and positions.",
    "A block's keys and values depend on every token before it, so a change early on alters later blocks even when their own IDs match. That's why each block is checked together with the prefix that led to it.",
    "Here the first 3 blocks match. With causal attention, a change at the end can't reach back to the first 6 tokens, so their keys and values can be reused."
  ],
  svg() {
    let s=old()+G(fresh(),{x:2})+G(checked(),{s:2})+
      mid(586,80,"Same model, adapter and positions",{size:29,...up(0)});
    for(const b of positions(n/block)){
      const first=(b-1)*block+1,last=b*block,x=middle(column(first),column(last));
      const ok=last<=hit,col=ok?'green':'orange';
      s+=G(P('M'+(x-89)+' 211v14h178v-14',{col:'blue',sw:3}),up(0,.13*b))+
        B(x-78,254,156,46,current.slice(first-1,last).split('').join('  '),{k:'card',f:'mono',r:12,size:23,s:1,x:2,d:b*.32})+
        B(x-78,254,156,46,ok?"Reuse KV":"Compute",{k:col,r:12,size:22,s:2,d:b*.18});
      if(b>1)s+=AR(x-106,277,x-80,277,{s:1,d:b*.32-.15,col:'ink3',sw:3,hs:9,dur:.28});
    }
    return s+mid(586,484,block+" tokens per block",{s:0,x:1,size:26})+
      mid(586,484,"Earlier context + this block",{s:1,x:2,size:26})+
      brace(1,hit,423,hit+" cached tokens",'green',up(2,.85))+brace(hit+1,n,423,tail+" new tokens",'orange',up(2,1.03));
  }
});

scene({
  cont: true, id: "miss", act: 1, title: "With a miss, every prompt position makes a query",
  steps: [
    "To see what the hit saves, first imagine the same new prompt missing the cache, and look at a single attention head. Each query is compared against the keys, and the scores then weight the matching values.",
    "With full causal attention, a query sees its own position and every earlier one. So row 1 has a single pair, and row 2 has 2.",
    "Keep counting down to row 8, and this head has 36 query and key pairs to score."
  ],
  svg() {
    let s=G(checked(),{m:0,mx:kx(1)-column(1)+(48-96)*(n-1)/2,my:capY-lower,ms:.5,md:.09,x:1})+
     G(axis(),up(0,.6))+G(headers(),{s:1})+
     G(positions(n).map(i=>query(i)+positions(i).map(j=>B(kx(j)-19,qy(i)-18,38,36,'',{k:'card',r:7})).join('')).join(''),{s:0,x:1,d:1.12})+
     G(B(690,151,138,72,"Query",{k:'blue',size:24})+B(916,151,138,72,"Key",{k:'blue',size:24})+
       mid(872,198,'×',{size:40})+AR(872,240,872,307,{sw:3,col:'blue'})+
       B(696,320,352,73,"Weighted values",{k:'card',size:26}),{s:0,x:1,d:.56,fx:'rise'})+
     mid(873,91,"Cache miss",{size:28,col:'blue-ink',...up(0,.6)});
    for(const i of positions(n)){
     const st=i<=block?1:2,delay=(st===1?i-1:i-block-1)*.18;
     s+=G(query(i),up(st,delay))+positions(i).map(j=>G(cell(i,j,'blue'),pop(st,delay+.055*j))).join('');
    }
    return s+mid(873,258,'1 + 2 + … + '+n,{s:1,size:44})+
     mid(873,377,String(cold),{size:84,col:'blue-ink',s:2,count:cold,cdur:1350})+
     label("Visible pairs per head",'blue',up(2,1.2));
  }
});

scene({
  cont: true, id: "hit", act: 1, title: "The hit drops rows but keeps the prefix keys",
  steps: [
    "Now turn the cache hit back on. The first 6 query rows drop out of this prefill, which saves 21 pairs.",
    "But the query at position 7 still needs all 6 cached keys plus its own, so it has 7 pairs.",
    "The last query sees all 8 positions, so the 2 remaining rows hold 15 pairs in all."
  ],
  svg() {
    let s=axis()+headers(hit)+
      G(skipped(),up(0,.22))+panel("Prefix hit","−"+skip,"Skipped pairs",'green',{s:0,x:1,d:.4,fx:'rise'});
    for(const a of positions(tail)){
     const i=hit+a;
     s+=row(i,'blue')+positions(i).map(j=>G(cell(i,j,'orange'),pop(a,.085*j))).join('');
    }
    return s+panel("Query "+(hit+1),hit+' + 1',"Visible pairs",'orange',{s:1,x:2,fx:'rise'})+
      panel("Remaining queries",(hit+1)+' + '+n,"Visible pairs",'orange',up(2,.1))+total(2);
  }
});

scene({
  cont: true, id: "cross", act: 1, title: "Most remaining pairs reach back into the prefix",
  steps: [
    "How many of those 15 pairs use cached keys? Each of the 2 new queries reaches back to all 6 prefix positions, which makes 12 pairs.",
    "Only 3 pairs stay inside the new tokens. Each query puts both groups into one softmax, then mixes the values with the weights it gets."
  ],
  svg() {
    let s=keys(hit)+skipped()+suffix();
    for(const j of positions(hit)){
      const x=kx(j);
      s+=G(circ(x,capY+24,6,{col:'green'}),{s:0,x:1,d:.055*j,m:0,my:qy(hit+1)-capY-24,md:.2+.065*j});
      for(const a of positions(tail))s+=G(cell(hit+a,j,'green'),pop(0,.8+.065*j+.16*a));
    }
    return s+mid(873,118,"Pairs per head",{size:29,col:'ink2',...up(0)})+
      B(670,162,406,95,"Cached keys",{size:25,sub:tail+' × '+hit+' = '+cross,ss:26,k:'green',...up(0,1.3)})+
      B(670,282,406,95,"New keys",{size:25,sub:positions(tail).join(' + ')+' = '+local,ss:26,k:'orange',...up(1)})+
      label(cross+' + '+local+' = '+warm,'blue',up(1,.5));
  }
});

scene({
  cont: true, id: "decode", act: 2, title: "The next decode query sees the whole prompt",
  steps: [
    "After those 2 rows, the model picks the first answer token, and feeds it back in at position 9 to predict the next one.",
    "This new query sees all 8 prompt positions and itself, so it has 9 pairs, whether the prefix hit or missed."
  ],
  svg() {
    let s=keys(hit)+skipped()+suffix(true)+
     G(token(873,262,resultToken,'blue',1.5),{s:0,x:1,m:0,mx:kx(decode)-873,my:capY-262,ms:1/3,md:1.5,fx:'pop'})+
     G(token(kx(decode),capY,resultToken,'blue'),{s:1})+
     mid(873,158,"First answer token",{s:0,x:1,size:28,col:'blue-ink'})+
     G(AR(873,218,873,321,{sw:3,col:'blue'})+
      mid(873,382,"Predict the next token",{size:27,col:'ink2'}),{s:0,x:1,d:2.15});
    return s+G(query(decode,'blue-ink'),up(1))+rowCells(decode)+
     panel("Decode",n+" + 1 = "+decode,"Visible pairs",'blue',up(1,.5))+
     label("Same row on a miss",'blue',up(1,1.3));
    function rowCells(i){return positions(i).map(j=>G(cell(i,j,'blue'),pop(1,.09*j))).join('')}
  }
});

scene({
  id: "answer", act: 3, title: "Prefix reuse saves prefill work and preserves the context",
  steps: [
    "Counted in attention pairs, the hit cuts prefill from 36 to 15, while the next decode row still has 9.",
    "So what a hit saves is the prefix's own queries. Its keys and values are still in use, because every new query, in prefill and in decode, attends to the whole prefix."
  ],
  svg() {
    function chart(cx,reuse){
      let s=mid(cx,77,reuse?"Prefix hit":"Cache miss",{size:30,col:reuse?'green-ink':'blue-ink'});
      for(const i of positions(decode)){
       for(const j of positions(i)){
        const x=cx+(j-(decode+1)/2)*31,y=113+31*(i-1);
        const k=i===decode?'solid-blue':!reuse?'blue':i<=hit?'card':j<=hit?'green':'orange';
        s+=B(x-13,y-13,26,26,'',{k,r:5,dash:k==='card',...pop(0,.1*i+.03*j)});
       }
      }
      return s+mid(cx,428,"Prefill"+'   '+(reuse?warm:cold),{size:27,col:reuse?'green-ink':'blue-ink',...up(0,1.1)})+
       mid(cx,477,"Decode"+'   '+decode,{size:27,col:'blue-ink',...up(0,1.32)});
    }
    return chart(346,false)+chart(854,true)+
     AR(532,260,664,260,{s:0,d:1.2,col:'green',sw:4})+
     mid(600,536,"Prefix queries skipped  ·  prefix keys still used",{size:28,col:'green-ink',...up(1)});
  }
});

if(cross+local!==warm||positions(tail).reduce((t,i)=>t+hit+i,0)!==warm)throw Error('pair count');
const expected=[[[]],[[n],[tail]],[[block],[],[hit/block,hit]],[[],[1,2,2],[n,cold]],[[hit,skip],[hit+1,hit,hit+1],[n,tail,warm]],[[warm,tail,hit,cross],[local]],[[tail,decode],[n,decode]],[[cold,warm,decode],[]]];
SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j]))throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

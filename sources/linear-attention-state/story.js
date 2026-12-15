/* ---------- the story ---------- */
const ACTS=["State", "Prefill", "Decode"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const v=[1,2,3,4,5],sums=vs=>vs.map((_,i)=>vs.slice(0,i+1).reduce((a,b)=>a+b,0));
const p=sums(v),q=[...sums(v.slice(0,2)),...sums(v.slice(2,4))],nx=i=>358+169*i;
const vals=()=>mid(163,120,"Values",27,'ink2')+many(4,i=>tile(nx(i),110,146,77,v[i],i<2?'blue':'orange',32));
const hist=(len,y)=>mid(165,y+10,"Full attention",27)+many(len,i=>tile(343+i*162,y,144,76,'KV '+(i+1),i<4?'blue':'orange',27));
const state=(x,y,t)=>tile(x,y,209,81,'S = '+t,'green',32);
const streamEnd=()=>state(970,242,p[4])+hist(5,412);
scene({
  id: "start", act: 0, title: "What does linear attention keep between prefill and decode?",
  steps: ["What does linear attention keep between prefill and decode?"],
  svg() {
return T(78,209,["What does linear attention keep", "between prefill and decode?"],{f:'disp',size:54,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · serving  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "layers", act: 0, title: "Each kind of layer keeps the past differently",
  steps: ["Models with linear attention are often hybrids that keep some full attention layers too. So give one layer of each kind the same four tokens, which is few enough to follow every number.", "After those four tokens, the full layer has cached four key and value pairs. The linear layer has folded them all into one state matrix, S, whose shape never changes."],
  svg() {
return reveal(0,vals())+reveal(0,mid(164,272,"Full attention",27)+mid(167,426,"Linear attention",27))+
 many(4,i=>arr(nx(i),157,nx(i),214,0,i*.14+.32))+
 many(4,i=>reveal(1,tile(nx(i),261,146,74,'KV '+(i+1),'blue'),.13*i))+
 reveal(1,tile(607,416,358,81,"State matrix  S", 'green',30),.57)+
 reveal(1,mid(607,517,"Fixed shape per head",26,'ink2'),.83);
  }
});
scene({
  cont: true, id: "rule", act: 0, title: "One small recurrence makes the state visible",
  steps: ["Take an unnormalized linear attention head. Each token adds the outer product of its key and value to the state matrix, and then the token's query reads that matrix.", "To follow the numbers, shrink it to one dimension and set every key and query to one. Then, with values 1, 2, 3 and 4, the state becomes a running sum.", "Other variants decay the state with a gate or keep an extra normalizer, so their updates differ from this one."],
  svg() {
return reveal(0,mid(600,88,"Unnormalized linear attention",27,'ink2'))+
 reveal(0,tile(413,208,538,104,'Sₜ = Sₜ₋₁ + kₜ vₜᵀ','green',36))+
 arr(696,208,768,208,0,.37,'green')+reveal(0,tile(925,208,283,104,'oₜ = qₜᵀ Sₜ','blue',34),.6)+
 reveal(1,mid(600,320,'k = q = 1      ·      S₀ = 0',27))+
 G(vals(),{s:1,d:.23,m:1,my:286})+
 reveal(2,mid(600,512,"Other variants may add a gate or a normalizer",26,'ink2'));
  }
});
scene({
  cont: true, id: "chunks", act: 1, title: "Local prefixes can run in parallel",
  steps: ["Prefill doesn't have to go one token at a time. Split the prompt into two chunks, and inside each chunk, one causal matrix operation can compute both local prefixes at once.", "Starting each chunk from an empty state, the first chunk gives 1 and 3, and the second gives 3 and 7. But that second pair is still missing everything before its chunk.", "So carry the first chunk’s final state, 3, into the second, and its outputs become 6 and 10. Without the carry, it would have ended at 7."],
  svg() {
return vals()+reveal(0,L(611,51,611,451,{dash:true,sw:2})+
 many(2,i=>mid(442+338*i,56,'Chunk '+(i+1),23,'ink2')))+
 many(4,i=>arr(nx(i),158,nx(i),229,0,(i%2)*.16,i<2?'blue':'orange')+(i%2?arr(nx(i-1)+32,158,nx(i)-23,229,0,.34,i<2?'blue':'orange'):''))+
 reveal(1,mid(160,288,"Local prefix",27)+many(4,i=>tile(nx(i),278,146,79,q[i],i<2?'blue':'orange',32)))+
 reveal(2,mid(160,432,"With carry",27)+many(4,i=>tile(nx(i),422,146,79,p[i],'green',32)),.55)+
 arr(nx(1),328,nx(2),376,2,0,'green')+arr(nx(1),328,nx(3),376,2,.2,'green')+
 reveal(2,mid(603,535,'S = '+p[1]+'      →      '+p[1]+' + '+q[3]+' = '+p[3],33,'green-ink'),.8);
  }
});
scene({
  cont: true, id: "stream", act: 2, title: "Prefill hands its last state to decode",
  steps: ["That's how a chunked prefill works for linear attention. It computes each chunk's part in parallel and passes the state from one chunk to the next, which here ends at 10.", "Decode then goes one token at a time. With the key and query still at one, the next value, 5, brings the state to 15, and the query reads back 15.", "The linear layer still holds a single state, while in a hybrid model, the full attention layer beside it now holds five KV pairs."],
  svg() {
return reveal(0,mid(364,92,'Prefill',27,'ink2')+tile(220,241,214,80,'1, 2   →   '+p[1],'blue',29))+
 arr(338,241,404,241,0,.23)+reveal(0,state(523,242,p[3])+mid(513,164,p[1]+' + '+v[2]+' + '+v[3],27,'ink2'),.4)+
 reveal(1,mid(969,92,'Decode',27,'ink2')+tile(743,171,119,61,'+ '+v[4],'orange',29))+arr(645,242,847,242,1,.23,'green')+
 reveal(1,state(970,242,p[4])+mid(970,329,'o₅ = '+p[4],29,'green-ink'),.57)+
 reveal(2,hist(5,412))+reveal(2,mid(600,526,"Hybrid   ·   one state and five KV pairs",29,'blue-ink'),.41);
  }
});
scene({
  id: "profile", act: 2, title: "A fixed shape still costs bandwidth",
  steps: ["A fixed size doesn't make the state small, though. In a real model it can be a large matrix per head, and if it lives in high bandwidth memory, every update reads and writes it, so measure those bytes.", "The reductions inside each update can cost time too, and so can exponential gates, which run on the special function units. With small batches, kernel launches may take most of the time.", "Prefill works in chunks and decode one token at a time, so profile the two phases separately. Whatever the profiles show, prefill hands decode the same things. Each linear layer passes on its last state, the same size for any prompt, and each full attention layer passes on its cache, which grows with the prompt."],
  svg() {
return reveal(0,mid(600,80,"Decode   /   one head",28,'ink2'))+
 reveal(0,tile(200,212,214,102,'HBM','blue',33)+tile(1000,212,214,102,'HBM','blue',33))+
 arr(322,212,463,212,0,.25)+arr(737,212,878,212,0,.82)+
 reveal(0,mid(396,177,"Read",23)+mid(806,177,"Write",23),.33)+
 many(32,i=>reveal(0,tile(499+i%8*29,168+Math.floor(i/8)*29,25,25,'','green',20,{r:4}),.32+i*.013))+
 reveal(1,tile(254,388,304,90,"Reduction", 'card',28)+tile(602,388,312,90,"Gate  ·  SFU", 'orange',28)+tile(945,388,312,90,"Kernel launch", 'card',28))+
 reveal(2,mid(600,519,"Handed to decode   ·   last state  +  KV cache",30,'green-ink'));

  }
});

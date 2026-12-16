/* ---------- the story ---------- */
const ACTS=["Workload", "Exchange", "Decision"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const pos=8,H=4,D=2,half=pos/D;
const xs=i=>282+i*100;
const line8=(y,c,s,off=0)=>many(pos,i=>tile(xs(i),y,88,76,i+1,typeof c==='function'?c(i):c,29,s==null?{}:{s,d:off+.07*i,fx:'pop'}));
const row8=(y,t,c,s)=>mid(134,y+9,t,26,'ink2',s==null?{}:{s})+line8(y,c,s);
const input=()=>row8(112,'Q K V',i=>i<half?'blue':'orange')+many(D,i=>mid(xs(i*half)+150,203,'GPU '+i+'   ·   '+half+' × '+H,27,i?'orange-ink':'blue-ink'));
const weights=[3,1],av=[2,10],merged=weights.reduce((n,w,i)=>n+w*av[i],0)/weights.reduce((x,y)=>x+y);
const rkv=(y)=>tile(474,y,296,74,'Q₁₋₄  +  KV₅₋₈','blue',25)+tile(936,y,296,74,'Q₅₋₈  +  KV₁₋₄','orange',25);
scene({
  id: "start", act: 0, title: "For long DiT and AR sequences, what do Ulysses and Ring move?",
  steps: ["When a diffusion transformer or an autoregressive model works on a long sequence, what do Ulysses and Ring move between the GPUs?"],
  svg() {
return T(78,209,["For long DiT and AR sequences,", "what do Ulysses and Ring move?"],{f:'disp',size:54,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · parallelism and communication  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "work", act: 0, title: "Each denoising step can change every patch",
  steps: ["Take the diffusion model first. A video's patches, across all of its frames, make one very long sequence, but eight image patches are enough to show how it splits.", "At the next denoising step the whole latent can change, so ordinary full self-attention recomputes the queries, keys and values across the entire sequence."],
  svg() {
return row8(168,'DiT · t','blue',0)+many(pos,i=>arr(xs(i),219,xs(i),328,1,i*.07,'orange'))+
 reveal(1,row8(385,'t − 1','orange'),.6)+reveal(1,mid(632,515,"Denoise every patch again",31,'orange-ink'),1.13);
  }
});
scene({
  cont: true, id: "causal", act: 0, title: "An autoregressive decoder extends a fixed prefix",
  steps: ["An autoregressive language model works differently. It reads the eight prompt tokens in a causal prefill, where each query can use only its own position and the ones before it.", "Then decoding adds one position at a time for each active request, and the new query reads the history from the KV cache instead of recomputing it.", "Start with the long passes, the denoising step and the prefill. Split across two GPUs, each GPU holds four positions and all four attention heads, so a query needs keys that sit on the other GPU. How does it reach them?"],
  svg() {
return row8(112,'Prefill','blue',0)+
 many(pos,i=>reveal(0,many(i+1,k=>tile(xs(k),182+i*35,85,29,'',i===pos-1?'green':'blue',20,{r:6})),.55+.1*i,1))+
 reveal(1,row8(284,'KV cache','green'))+reveal(1,tile(1082,284,87,76,'9','orange',29),.27)+
 reveal(1,tile(1082,432,87,68,'Q₉','orange'),.37)+many(pos,i=>arr(1064,393,xs(i),328,1,.66+i*.08,'green'))+arr(1082,387,1082,328,1,1.31,'orange')+
 reveal(2,mid(575,520,"Split the prefill   ·   4 positions per GPU",30));
  }
});
scene({
  cont: true, id: "exchange", act: 1, title: "Ulysses swaps heads, Ring passes keys and values",
  steps: ["Either way, each GPU starts with four of the eight positions and all four heads.", "Ulysses uses an all-to-all to give each GPU all eight positions for two of the heads, and after attention, a reverse all-to-all restores the original layout.", "Ring leaves the queries where they are and passes blocks of keys and values from GPU to GPU around a ring. Each GPU merges in a partial result as every block arrives."],
  svg() {
return reveal(0,input())+reveal(0,mid(600,492,"Positions × heads per GPU",29,'ink2'),.2,1)+
 reveal(1,mid(167,290,'Ulysses',32,'blue-ink')+mid(167,326,'All-to-All',22,'ink2')+
 many(D,i=>tile(474+i*462,299,296,76,pos+' × '+H/D+'    H'+(i*2+1)+'–'+(i*2+2),'green',25)))+
 arr(628,284,779,284,1,.3,'green')+arr(779,315,628,315,1,.55,'green')+
 reveal(1,mid(704,437,"Inverse All-to-All after attention",26,'ink2'),.74,2)+
 reveal(2,mid(167,447,'Ring',32,'orange-ink')+rkv(437))+
 ARC([636,422,667,378,744,378,773,422],{s:2,col:'orange',sw:3,d:.22})+
 ARC([773,450,744,494,667,494,636,450],{s:2,col:'blue',sw:3,d:.22})+
 reveal(2,mid(702,535,"Q stays local  ·  KV travels",26,'ink2'),.53);
  }
});
scene({
  cont: true, id: "blocks", act: 1, title: "The two blocks share a softmax denominator",
  steps: ["That merge has to be done carefully. Follow the last query, and suppose that on a common exponential scale, its local block carries a total attention weight of three and the remote block one.", "If the two blocks average two and ten, the right result weights them three to one, which gives four. A plain average would give six. So Ring keeps a running maximum, a running sum and the weighted values, and updates all three as each block comes in."],
  svg() {
return G(tile(474,437,296,74,'Q₈  +  KV₅₋₈','orange',25)+tile(936,437,296,74,'Q₈  +  KV₁₋₄','blue',25),{m:0,my:-330,mx:-100})+
 reveal(0,mid(596,199,"Last query   ·   common scale",27,'ink2'),.48)+
 many(2,i=>reveal(0,tile(374+i*462,283,296,83,"Weight "+weights[i]+'   ·   '+"Mean "+av[i],i?'blue':'orange',26),.7+i*.21))+
 reveal(1,mid(600,409,'('+weights[0]+' × '+av[0]+'  +  '+weights[1]+' × '+av[1]+')  ÷  4  =  '+merged,38,'green-ink'))+
 reveal(1,mid(600,502,'('+av[0]+' + '+av[1]+') ÷ 2 = '+(av[0]+av[1])/2+'   ✕',29,'red-ink'),.48);
  }
});
scene({
  id: "choice", act: 2, title: "The useful split depends on the pass",
  steps: ["Which one to use depends on the pass. For the long passes, Ulysses needs a head count that divides evenly across the GPUs, and it costs an all-to-all. Ring's cost depends on how much of each transfer hides behind the computation of a block.", "A causal prefill can skip future positions, which leaves some GPUs with less work than others, so check the load on each one. At decode, a single new query leaves little computation to hide any transfer behind.", "There the cache is far larger than the one new query reading it, so it's cheaper to move the query. Keep the keys and values where they are and send the query to them."],
  svg() {
return reveal(0,mid(600,70,"DiT   /   AR prefill",28,'ink2'))+
 reveal(0,tile(345,177,469,118,'Ulysses','blue',33,{sub:"Head count  ·  All-to-All",ss:24}))+
 reveal(0,tile(857,177,469,118,'Ring','orange',33,{sub:"Block compute  ·  KV transfer",ss:24}),.37)+
 reveal(1,mid(600,310,"Causal mask  →  check work per GPU",29))+
 reveal(1,row8(416,'KV cache','green'),.29)+reveal(1,tile(1082,416,87,76,'Q₉','orange',27),.46)+
 reveal(2,mid(600,528,"AR decode   ·   move the query, not the cache",30,'blue-ink'));

  }
});

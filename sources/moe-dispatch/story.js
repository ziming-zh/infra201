/* ---------- the story ---------- */
const ACTS=["Route", "Combine", "Overlap"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const wt=[.25,.75], expertValues=[8,4], dot=wt.reduce((a,w,i)=>a+w*expertValues[i],0);
const tok=(y=248)=>tile(160,y,164,86,'x','blue',42);
const expert=(i,y)=>tile(932,y,232,72,'E'+['A','B'][i]+'   ×   '+wt[i],'green',28);
const rank=(y,h,t)=>tile(932,y,340,h,'','ghost')+mid(932,y-h/2+35,t,22,'ink2');
const vec=(x,y)=>many(4,i=>tile(x+i*33,y,29,50,'',i%2?'blue':'solid-blue',20,{r:6}));
const routes=()=>tok()+expert(0,169)+expert(1,327);
const wire=(a,b,c,d)=>AR(a,b,c,d,{col:'blue',sw:3,fx:''});
const split=()=>routes()+rank(144,146,'GPU 1')+rank(302,146,'GPU 2')+
 wire(253,246,422,169)+wire(253,250,422,327)+vec(454,169)+vec(454,327)+wire(589,169,803,169)+wire(589,327,803,327);
const net=2,math=3,serialTime=2*(net+math),end=net+Math.max(math,net)+math;
const axis=()=>L(230,388,1080,388,{sw:2})+many(serialTime+1,i=>mid(230+i*84,427,i,22,'ink2'))+mid(1132,427,'ms',22,'ink3')+
 mid(130,167,"Dispatch",25,'blue-ink')+mid(130,293,"Compute",25,'green-ink');
function op(i,t,s,d=0,moving=false){
 const w=84*(i%2?math:net),y=i%2?284:158;
 return tile(230+84*t+w/2,y,w-5,83,(i%2?'GEMM ':'EP ')+(1+Math.floor(i/2)),i%2?'green':'blue',28,
 {...(s==null?{}:{s,d,fx:'grow-x'}),...(moving?{m:0,mx:-84*(i===2?math:net),md:i===2?.14:.56}:{})});
}
const seq=()=>op(0,0)+op(1,net)+op(2,net+math,null,0,true)+op(3,2*net+math,null,0,true);
scene({
  id: "start", act: 0, title: "One token picks two experts. How many copies cross the link?",
  steps: ["One token picks two experts. How many copies cross the link?"],
  svg() {
return T(78,209,["One token picks two experts.", "How many copies cross the link?"],{f:'disp',size:54,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · parallelism and communication  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "route", act: 0, title: "The router picks experts, the network sees destinations",
  steps: ["Expert parallelism spreads the experts across GPUs, a few on each. To count every copy, follow a single token, x. On its source GPU, the router picks experts A and B for it.", "It gives A a quarter of the weight and B three quarters, and the token's output will be that weighted sum. But both experts read the same input vector, x."],
  svg() {
return reveal(0,tok()+mid(160,336,"Source GPU",24,'ink2'))+
 reveal(0,tile(501,248,238,108,"Router", 'card',32),.24)+arr(254,248,370,248,0,.1)+
 many(2,i=>arr(630,248,799,169+158*i,0,.47+.2*i)+reveal(0,tile(932,169+i*158,232,72,'E'+['A','B'][i],'green',28),.91+.2*i,1)+reveal(1,expert(i,169+i*158),i*.18))+
 reveal(1,mid(600,470,'y = '+wt[0]+' × A(x)  +  '+wt[1]+' × B(x)',38,'blue-ink'),.43);
  }
});
scene({
  cont: true, id: "copies", act: 0, title: "One copy per token per destination GPU",
  steps: ["If A and B sit on the same remote GPU, they can share one copy of x, so it crosses the link once.", "The dispatch still records both routes and both weights, so the receiving GPU can hand each expert its own copy to compute on.", "Now move B to a different GPU. A direct dispatch has to send x to both GPUs, which makes two copies, so what counts is how many different GPUs each token goes to."],
  svg() {
return G(tok()+rank(236,342,'GPU 1')+vec(454,248)+wire(255,248,422,248)+wire(590,248,690,248)+
 mid(505,185,"1 copy",30,'blue-ink'),{s:0,x:2})+
 reveal(0,tile(930,245,240,83,'A  +  B','green',32),.48,1)+
 reveal(1,expert(0,169)+expert(1,327)+wire(690,248,803,169)+wire(690,248,803,327),0,2)+
 reveal(1,mid(600,490,"Two routes  ·  both weights retained",32,'green-ink'),.35,2)+
 reveal(2,split())+reveal(2,mid(600,490,"2 destination GPUs  ·  2 copies of x",32,'blue-ink'),.5);
  }
});
scene({
  cont: true, id: "combine", act: 1, title: "Two contributions must return to the right token",
  steps: ["On the way back, each expert's result has to reach the right token. Keep the same routes, and say that for one coordinate of the output, A gives 8 and B gives 4.", "The combine step puts the tokens back in order and applies each weight once, so a quarter of eight plus three quarters of four gives two plus three, which is five. If B's result were dropped, only two would be left."],
  svg() {
return G(rank(144,146,'GPU 1')+rank(302,146,'GPU 2')+expert(0,169)+expert(1,327),{m:0,my:-47})+
 reveal(0,tile(161,201,168,86,'y','green',38),.9)+
 many(2,i=>arr(802,122+158*i,269,201,0,.22+i*.16,'orange'))+
 many(2,i=>reveal(0,tile(658,122+158*i,200,65,['A','B'][i]+'(x) = '+expertValues[i],'orange',33),.4+i*.21))+
 reveal(1,tile(600,407,863,82,wt[0]+' × '+expertValues[0]+'  +  '+wt[1]+' × '+expertValues[1]+'   =   '+dot,'green',36))+
 reveal(1,mid(600,518,"If B is dropped"+'   →   '+wt[0]*expertValues[0],28,'red-ink'),.51);
  }
});
scene({
  id: "serial", act: 2, title: "The first chunk must arrive before it can run",
  steps: ["Sending x also takes time, and the experts can't start until it arrives. Say the tokens go out in two independent chunks, where each dispatch takes two milliseconds and each expert computation takes three.", "Run the four operations one after another and they take ten milliseconds, not counting the return path, which stays the same throughout."],
  svg() {
return axis()+op(0,0,0)+op(1,net,0,.45)+op(2,net+math,1)+op(3,2*net+math,1,.5)+
 reveal(0,mid(600,75,"Two chunks  ·  return path excluded",26,'ink2'))+
 reveal(1,mid(600,519,'2 × ('+net+' + '+math+') = '+serialTime+' ms',34),.85);
  }
});
scene({
  cont: true, id: "overlap", act: 2, title: "The second chunk travels while the first computes",
  steps: ["But the second chunk doesn't need to wait. Once the first chunk arrives, the experts can compute on it while the second is dispatched into a separate buffer.", "In this ideal schedule the second transfer finishes before the first computation does, so the last computation ends at eight milliseconds, two sooner than before.", "So send each token once per destination GPU, and overlap independent chunks. But before you count on the speedup, check the slowest GPU, because contention there or a late combine can eat it."],
  svg() {
return axis()+seq()+reveal(0,mid(600,75,"Separate buffers  ·  no resource contention",26,'ink2'))+
 reveal(1,L(230+84*end,105,230+84*end,388,{col:'green',sw:3,dash:true})+mid(995,225,end+' ms',35,'green-ink'))+
 reveal(1,mid(600,511,serialTime+' ms   →   '+end+' ms',36,'green-ink'),.1,2)+
 reveal(2,mid(600,511,"Check the slowest rank and the return path",32,'blue-ink'));

  }
});

// Where A and B sit in the answer: the same GPU, then two GPUs. A token sends one copy per distinct GPU.
const placeSame=[1,1], placeApart=[1,2], copiesTo=p=>new Set(p).size;
const copyLabel=n=>n+(n===1?' copy':' copies');
function placement(ox,p,o){
 const n=copiesTo(p), tx=ox+70, gx=ox+390, h=n===1?230:120, ys=n===1?[270]:[190,350];
 let s=mid(ox+250,92,n===1?"A and B on one GPU":"A and B on two GPUs",27,'ink2')+tile(tx,270,110,80,'x','blue',40)+
  mid(tx,352,copyLabel(n),26,'blue-ink');
 ys.forEach((y,g)=>{
  s+=tile(gx,y,220,h,'','ghost')+mid(gx,y-h/2+33,'GPU '+p[g],22,'ink2');
  s+=AR(tx+60,270+(n===1?0:g?10:-10),gx-118,y+(n===1?0:5),{col:'blue',sw:3,fx:''});
 });
 p.forEach((gpu,i)=>{ const y=n===1?[245,317][i]:ys[gpu-1]+14; s+=tile(gx,y,150,52,'E'+['A','B'][i],'green',25); });
 return G(s,o);
}
scene({
  id: "answer", act: 2, title: "One copy per destination GPU, not per expert",
  steps: ["So two experts don't have to mean two copies. With A and B on one GPU, x crosses the link once, and that GPU feeds both.", "With A and B on two GPUs, x crosses twice. A token sends one copy to each different GPU that holds one of its experts, however many experts it picks."],
  svg() {
return placement(60,placeSame,atStep(0))+G(L(590,120,590,420,{col:'line',sw:2}),atStep(1))+placement(630,placeApart,atStep(1,.2))+
 reveal(1,mid(600,505,"Copies = destination GPUs, not experts",32,'blue-ink'),.7);
  }
});

/* ---------- the story ---------- */
const ACTS=["Batch", "Budget", "Latency"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const requests=[{t:0,n:2},{t:4,n:6}],goal=3;
function sim(b){
 let t=0,r=requests.map(({n})=>n),times=[[],[]],rounds=[];
 while(times.some(x=>x.length<goal)){
  let free=b,step=[0,0];
  for(let decode of [true,false]) for(let i=0;i<2;i++){
   if(t<requests[i].t||times[i].length===goal||decode!==(r[i]===0))continue;
   const d=Math.min(free,r[i]||1);
   step[i]=d;free-=d;r[i]=Math.max(0,r[i]-d);
  }
  t+=2+b-free;rounds.push({step,t});
  step.forEach((n,i)=>{if(n&&r[i]===0)times[i].push(t)});
 }
 const wait=times.map((x,i)=>x[0]-requests[i].t),avg=times.map(x=>(x[2]-x[0])/2);
 const pass=wait.filter((tt,i)=>tt<=12&&avg[i]<=6).length;
 return {b,t,rounds,times,avg,wait,pass,good:Math.round(1000*pass/t)};
}
const sm=sim(4),lg=sim(7),letters=['A','B'],hue=['blue','orange'];
const tag=(i,x,y)=>tile(x,y,65,65,letters[i],hue[i],30);
function space(m,k,s){
 const {step,t}=m.rounds[k],y=86+k*98;
 return reveal(s,mid(124,y+9,'R'+(k+1),27,'ink2')+many(m.b,i=>tile(286+i*111,y,102,70,i<step[0]?'A':i<step[0]+step[1]?'B':'·',i<step[0]?'blue':i<step[0]+step[1]?'orange':'ghost',27))+
 mid(1028,y+9,t+' ms',27),.07*k);
}
function clock(m,i,y,s){
 const x=t=>192+t*39;
 return reveal(s,tag(i,89,y)+L(x(0),y,x(23),y,{sw:3})+
 many(3,j=>{
  const t=m.times[i][j],prev=j?m.times[i][j-1]:requests[i].t;
  return tile(x(t),y,83,63,t,hue[i],28)+mid((x(t)+x(prev))/2,y-51,(j?'': 'TTFT ')+(t-prev),23,hue[i]+'-ink');
 })+circ(x(requests[i].t),y,9,{col:hue[i]})+mid(x(requests[i].t),y+54,requests[i].t,21,'ink2')+mid(1132,y+9,'ms',23,'ink2'));
}
scene({
  id: "start", act: 0, title: "What do batching and scheduling each optimize in LLM serving?",
  steps: ["What do batching and scheduling each optimize in LLM serving?"],
  svg() {
return T(78,209,["What do batching and scheduling", "each optimize in LLM serving?"],{f:'disp',size:54,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · serving  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "traffic", act: 0, title: "Batching shares a pass, scheduling divides it",
  steps: ["Batching and scheduling settle that between them. Batching puts work from several requests into one forward pass, so they share its overhead and the GPU stays busy. Scheduling decides who runs in each pass, and how much of their work goes in.", "Two requests are enough to show the trade-off. A arrives at time zero with two prompt tokens, and B arrives four milliseconds later with six, while A is still writing its answer. Each of them wants three output tokens.", "To keep the timing simple, say each round takes two milliseconds, plus one for every token it processes. A runs its prefill in the first round, so its first token comes out at four milliseconds."],
  svg() {
return G(tile(364,260,440,74,"Batching  ·  shared work",'blue',28)+tile(862,260,480,74,"Scheduling  ·  who and how much",'orange',27),{s:0,fx:'rise',m:1,my:-160})+
 many(2,i=>reveal(1,tag(i,110,218+i*121)+mid(225,227+i*121,requests[i].t+' ms',26,'ink2')+
 many(requests[i].n,j=>tile(362+j*79,218+i*121,71,67,j+1,hue[i],25))+
 mid(973,227+i*121,'→   '+goal+' tokens',26),.32*i))+
 reveal(2,tile(600,480,757,78,'A    2 ms + 2 × 1 ms = '+sm.times[0][0]+' ms','blue',32));
  }
});
scene({
  cont: true, id: "budget", act: 1, title: "Each round saves a slot for A",
  steps: ["Say the scheduler allows four tokens per round. A needs one of them to decode its next token, which leaves three for B's prompt.", "So B's six prompt tokens are split into two chunks of three, which is called chunked prefill, and A keeps generating in both rounds.", "B joined while A was still running, and A leaves the batch as soon as it finishes. That's continuous batching, and it gives B the next two rounds to itself."],
  svg() {
return space(sm,0,0)+space(sm,1,0)+space(sm,2,1)+space(sm,3,2)+space(sm,4,2)+
 reveal(0,mid(786,96,"4 slots",24,'ink2'))+
 reveal(0,mid(786,194,'1 + 3',27,'ink2'))+reveal(1,mid(786,292,'1 + 3',27,'ink2'))+
 reveal(2,mid(786,390,"A finished",24,'ink2'))+reveal(2,mid(786,488,"B finished",24,'ink2'));
  }
});
scene({
  cont: true, id: "gaps", act: 2, title: "Each reply has a first wait, then gaps",
  steps: ["A's tokens come out at 4, 10 and 16 milliseconds. So its first token took four milliseconds, and the two gaps after it are six each.", "B's come out at 16, 19 and 22. Since B arrived at four, its time to first token is twelve milliseconds, and that includes the time it spent waiting."],
  svg() {
return clock(sm,0,162,0)+clock(sm,1,387,1)+reveal(0,mid(606,263,'ITL = 6, 6     ·     TPOT = '+sm.avg[0]+' ms',28,'blue-ink'))+
 reveal(1,mid(600,506,'TTFT = '+sm.times[1][0]+' − '+requests[1].t+' = '+sm.wait[1]+' ms',28,'orange-ink'));
  }
});
scene({
  cont: true, id: "trade", act: 2, title: "A bigger budget can lengthen one gap",
  steps: ["Now raise the budget to seven tokens. A's next token shares a round with all six of B's prompt tokens, so B waits only nine milliseconds for its first token.", "But that long round holds A up. Its tokens now come out at 4, 13 and 17, with gaps of nine and four, and their average, the time per output token, is six and a half."],
  svg() {
return reveal(0,mid(600,72,"Budget"+'   '+sm.b+'  →  '+lg.b,29,'ink2'))+
 clock(lg,1,201,0)+clock(lg,0,393,1)+reveal(1,mid(604,516,'TPOT = (9 + 4) ÷ 2 = '+lg.avg[0]+' ms',32,'blue-ink'),.47);
  }
});
scene({
  cont: true, id: "score", act: 2, title: "Count the requests that pass both targets",
  steps: ["Say the targets are a first token within twelve milliseconds and an average gap of at most six. With a budget of four, both requests pass, but with seven, A misses the second target.", "On raw numbers, the bigger budget looks better. It finishes six output tokens in twenty milliseconds, which is three hundred tokens a second, or a hundred requests a second. But only one of the two requests passes, so its goodput is fifty a second.", "The smaller budget delivered about ninety-one passing requests a second. So when you compare scheduling policies, replay the same traffic and count the requests that meet both latency targets."],
  svg() {
const row=(m,y)=>mid(141,y+10,m.b,30)+many(2,i=>tile(377+264*i,y,238,82,m.wait[i]+'  /  '+m.avg[i],m.avg[i]>6?'red':'green',30))+
 mid(959,y+9,m.pass+' ÷ '+m.t+' ms',28,'ink2');
return reveal(0,mid(600,65,'TTFT ≤ 12 ms     ·     TPOT ≤ 6 ms',30,'ink2')+
 mid(141,142,"Budget",24)+mid(377,142,'A   ·   ms',25)+mid(641,142,'B   ·   ms',25)+mid(959,142,"Pass / time",25)+row(sm,213)+row(lg,320))+
 reveal(1,mid(600,430,lg.b+'   →   '+2*goal*1000/lg.t+' token/s    ·    '+2000/lg.t+' req/s    ·    '+lg.good+' good req/s',29,'orange-ink'))+
 reveal(2,mid(600,515,"Goodput   ·   budget "+sm.b+'   ≈   '+sm.good+' req/s',31,'green-ink'));

  }
});

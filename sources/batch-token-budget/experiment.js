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
$('intro').textContent='[[How many tokens should each round run? A bigger budget starts a new prompt sooner, but it can stretch the gaps in a reply that’s already running. A arrives at 0 ms with two prompt tokens and B at 4 ms with six, and each wants three output tokens. Every round serves the running decodes first and fills the spare slots with prefill chunks, and it takes 2 ms plus 1 ms per token. Move the token budget and the two latency limits to see how many requests pass both, and what that makes per second.|A 在 0 毫秒到达，输入两个 token。B 在 4 毫秒到达，输入六个。各输出三个 token。每轮先排解码，再用预填充分块填空。每轮固定 2 毫秒，每处理一个 token 再加 1 毫秒。]]';
slider('budget','[[Token budget per round|每轮 token 预算]]',2,8,4);
slider('first','[[TTFT limit|首 token 延迟上限]]',6,24,12,' ms');
slider('mean','[[TPOT limit|平均间隔上限]]',3,10,6,' ms',.5);
function run(){
 const b=read('budget'),m=sim(b),ok=i=>m.wait[i]<=read('first')&&m.avg[i]<=read('mean'),count=Number(ok(0))+Number(ok(1));
 const rate=n=>+(1000*n/m.t).toFixed(1);
 status(rate(count)+' req/s','Goodput · '+count+' / 2',count===2);
 const seq=m.rounds.map(({step,t},j)=>[('R'+(j+1)+'　'+['A','B'].map((id,i)=>step[i]?id+' × '+step[i]:'').filter(Boolean).join(' + ')),t+' ms',step[0]&&step[1]?'green':step[0]?'blue':'orange']);
 show(cap('[[Continuous batching · work and end time by round|连续组批 · 每轮工作量与结束时刻]]')+steps(seq)+
 '<div class="rule"></div>'+cap('[[Emission times · ITL · TTFT / TPOT in ms|输出时刻 · 逐次间隔 ITL · TTFT / TPOT，单位毫秒]]')+
 steps(m.times.map((x,i)=>['AB'[i]+'　'+x.join(' → ')+'<br><small>ITL　'+(x[1]-x[0])+' / '+(x[2]-x[1])+'</small>',m.wait[i]+' / '+m.avg[i],ok(i)?'green':'red']))+
 '<div class="rule"></div>'+cap('[[Six output tokens · two completions|六个输出 token · 两条完成请求]]')+
 grid(2,[[rate(6)+'<small>token/s</small>','blue'],[rate(2)+'<small>request/s</small>','orange']]),
 '[[TTFT is the time from arrival to the first token. ITL is each gap between tokens, and TPOT is the average of those gaps within one request. Goodput counts the requests per second that meet both limits. All the rates here are over the whole replay window of |TTFT 是首次输出时刻减到达时刻。ITL 逐次看间隔，TPOT 在单条请求内取这些间隔的均值。Goodput 只算同时达标的请求。所有速率均用整个重放窗口换算，窗口长 ]]'+m.t+' [[ms. The budget limits how much work goes into a round, but on a real GPU a round’s time also depends on context length and memory traffic.|毫秒。token 预算约束每轮处理量，实际用时还受上下文长度与访存影响。]]');
}

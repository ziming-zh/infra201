/* ---------- the story ---------- */
const ACTS = ["Capacity changes", "Inside the queue", "Outside the gate", "Answer"], RAIL = ["Capacity", "Queue", "Demand", "Answer"];
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
// A fluid queue sampled once a second, equal tasks, immediate service and no
// cancellation. Deferred work stays outside the gate until we admit it.
const permanent=3,temp=2,speed=4,demand=16,lagTime=4,gate=8;
const base=permanent*speed,peak=(permanent+temp)*speed,margin=peak-demand;
const excess=demand-base,waiting=excess*lagTime,drainRate=base-gate,seconds=Math.ceil(waiting/drainRate);
const total=demand*seconds,inside=gate*seconds,outside=total-inside,exits=waiting+inside;
const added=1,level=base+added*speed,clear=Math.ceil(outside/(peak-demand));
const qs=Array.from({length:lagTime+1},(_,i)=>excess*i),ds=Array.from({length:seconds+1},(_,i)=>Math.max(0,waiting-i*drainRate));
const rate=n=>n+" / s",time=n=>n+" s",tasks=n=>n+" tasks";
const cap=(t,o={})=>mid(600,77,t,{size:32,w:740,...o});
const note=(v,o={})=>mid(600,514,v,{size:29,...o});
const workerX=i=>210+195*i;
const poolName="Permanent",burstName="Temporary";
function machine(i){
 const x=workerX(i),k=i<permanent?'blue':'orange',y=205;
 let a=B(x-83,y-85,166,175,'',{k:'card',r:18})+
 mid(x,y-51,i<permanent?poolName:burstName,{size:20,col:k+'-ink'})+
 mid(x,y+63,rate(speed),{size:23,col:k+'-ink'});
 for(let j=0;j<2;j++){
  const top=y-33+31*j;
  a+=B(x-64,top,128,26,'',{k,r:7})+circ(x+47,top+13,5,{col:k});
  for(let n=0;n<5;n++)a+=L(x-50+n*10,top+7,x-50+n*10,top+19,{col:k,sw:3});
 }
 return a;
}
const fleet=(start,n,o={})=>Array.from({length:n},(_,j)=>G(machine(j+start),{...o,d:(o.d||0)+.12*j})).join('');
const tag=(x,y,txt,k,n)=>B(x-128,y-45,256,90,txt,{size:21,k,sub:rate(n),ss:26,r:17});
const intake=n=>tag(256,394,"Admitted",'orange',n);
const service=n=>tag(944,394,"Capacity",'blue',n);
const edge=()=>AR(389,394,479,394,{fx:'',col:'orange',sw:3})+AR(719,394,809,394,{fx:'',sw:3,col:'blue'});
const balance=(a,b)=>intake(a)+edge()+service(b)+B(485,349,228,90,"Queue change",{size:20,k:a>b?'red':a<b?'green':'card',sub:(a>b?'+':'')+rate(a-b),ss:25});
const scale=v=>463-16*v,px=i=>342+171*i;
function axes(){
 let s=L(342,463,1067,463,{col:'line2',sw:2.7})+L(342,180,342,463,{col:'line2',sw:2.7});
 for(let n=0;n<=lagTime;n++){
   s+=mid(px(n),500,time(n),{size:20,col:'ink2'})+L(px(n),459,px(n),469,{col:'line2'});
 }
 return s;
}
function chart(values,clr,o={}){
 const k=clr+'-ink';
 return values.map((v,i)=>{
  const px0=px(i),y=scale(v);
  let point=circ(px0,y,9,{col:clr})+mid(px0,y-20,''+v,{size:25,f:'mono',col:k});
  if(i)point=L(px(i-1),scale(values[i-1]),px0,y,{col:clr,sw:5})+point;
  return G(point,typeof o==='function'?o(i):o);
 }).join('');
}
const scaleTag=(a,b)=>B(44,216,224,82,"In each second",{size:20,sub:''+a,k:'orange',ss:27})+
 B(44,324,224,82,"Out each second",{size:20,sub:''+b,k:'blue',ss:27});
const plotTop=v=>cap("Tasks waiting inside")+mid(600,128,v,{size:24,col:'ink2'});
const slope=(a,b)=>a+' − '+b+' = '+(a>b?'+':'')+(a-b);
const carried=(a,b,values,k)=>axes()+scaleTag(a,b)+chart(values,k);
const dots=(x,y,n,k)=>Array.from({length:n},(_,i)=>B(x+(i%8)*26,y+Math.floor(i/8)*26,19,19,'',{k,r:5})).join('');
const bin=(x,y,n,name,k)=>B(x-24,y-64,249,184,'',{k:'card',r:17})+mid(x+100,y-26,name+'  ·  '+n,{size:22,col:k+'-ink'})+dots(x,y,n,k);
const backlog=()=>bin(131,347,outside,"Upstream",'orange');
function newTasks(){
 return B(415,82,370,74,tasks(total),{size:28,k:'card'})+
 AR(506,161,232,267,{col:'orange',fx:'',sw:3})+AR(698,161,950,267,{col:'blue',fx:'',sw:3});
}
function bar(y,name,n,k){

 return T(392,y+8,name,{a:'start',size:22,w:660})+B(611,y-24,21*n,48,rate(n),{k,size:22,r:9});
}

scene({
  id: "start", act: 0, title: "Why is the queue still full after the extra workers leave?",
  steps: [
    "Why is the queue still full after the extra workers leave?"
  ],
  svg() {
    return T(78,212,["Why is the queue still full", "after the extra workers leave?"],{f:'disp',size:62,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · GPU fleet  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "pool", act: 0, title: "The workers that stay set the capacity",
  steps: [
    "Picture one queue, with the admission controller at its entrance and GPU workers taking tasks from the other end. If every task is the same size, like inference requests of equal length, the tasks can be counted one by one. Here 3 permanent workers each finish 4 tasks a second.",
    "Together they finish at most 12 a second. Say tasks flow in steadily and the queue starts empty."
  ],
  svg() {
    return cap("Service capacity",{s:0})+fleet(0,permanent,{s:0,d:.26,fx:'rise'})+
     G(service(base),{s:1,d:.26,fx:'rise'})+mid(409,408,permanent+' × '+speed+' = '+rate(base),{s:1,size:36})+
     G(AR(666,394,803,394,{fx:'',col:'blue',sw:3}),{s:1,d:.31});
  }
});

scene({
  cont: true, id: "warm", act: 0, title: "Borrowed workers make the pool look bigger",
  steps: [
    "During warmup, 2 temporary workers join the permanent ones, and capacity rises to 20 tasks a second.",
    "New work now arrives at 16 tasks a second, and since the pool can handle it, the admission controller lets all of it in.",
    "That leaves room for 4 more a second, but only as long as the temporary workers stay."
  ],
  svg() {
    return fleet(0,permanent)+G(service(base),{x:0,xd:.22})+
     cap("Warmup · extra workers",{s:0})+fleet(permanent,temp,{s:0,d:.34,fx:'rise'})+
     G(service(peak),{s:0,d:.9})+G(intake(demand)+edge(),{s:1})+
     B(485,349,228,90,"Spare capacity",{s:2,size:20,k:'green',sub:rate(margin),ss:25});
  }
});

scene({
  cont: true, id: "remove", act: 1, title: "Admission lags behind the smaller pool",
  steps: [
    "Then both temporary workers leave. The controller takes 4 seconds to notice, and the whole time it keeps admitting 16 tasks a second.",
    "But only 12 finish each second, so every second leaves 4 more waiting in the queue."
  ],
  svg() {
    return fleet(0,permanent)+G(fleet(permanent,temp),{m:0,my:-61,x:0,xd:.35})+
     G(intake(demand)+edge(),{x:1})+G(service(peak),{x:0,xd:.34})+
     cap("Feedback delay · "+time(lagTime),{s:0,d:.53})+G(service(base),{s:0,d:.78,x:1})+
     G(balance(demand,base),{s:1})+note(slope(demand,base),{s:1,d:.49,col:'red-ink',size:34});
  }
});

scene({
  cont: true, id: "build", act: 1, title: "The delay builds a backlog",
  steps: [
    "After the first second the queue holds 4, and those tasks are still waiting when the next second begins.",
    "Every second adds new work and takes away what finished, so after 4 seconds the queue holds 16 tasks."
  ],
  svg() {
    return G(fleet(0,permanent)+balance(demand,base),{x:0,m:0,my:-27,xd:.38})+
     G(axes()+scaleTag(demand,base)+plotTop(slope(demand,base)),{s:0,d:.63})+
     chart(qs,'red',i=>i<2?{s:0,d:.9+.36*i,fx:'rise'}:{s:1,d:.26*(i-2),fx:'rise'});
  }
});

scene({
  cont: true, id: "steady", act: 1, title: "Equal rates keep the queue the same length",
  steps: [
    "Then the controller notices the smaller pool and admits 12 a second, and the workers complete 12 a second as well.",
    "The oldest tasks do leave, but new ones take their place, so the queue stays at 16.",
    "So matching the rates only stops the growth. The queue gets shorter only while the workers finish more tasks than the controller lets in."
  ],
  svg() {
    return axes()+G(scaleTag(demand,base)+chart(qs,'red'),{x:0,xd:.32,m:0,mx:-13})+
     G(scaleTag(base,base)+plotTop(slope(base,base)),{s:0,d:.55})+
     chart(qs.map(()=>waiting),'orange',i=>i?{s:1,d:.21*i,fx:'rise'}:{s:0,d:.76})+
     B(466,324,446,67,"Admit less than capacity",{s:2,k:'green',r:34,size:25,fx:'rise'});
  }
});

scene({
  cont: true, id: "drain", act: 2, title: "Admitting less lets the queue drain",
  steps: [
    "Start again from 16 waiting, but this time hold admission down to 8 a second for a while.",
    "The workers still finish 12 a second, so the backlog shrinks by 4 every second.",
    "After 4 seconds the queue is empty. But the work that was held back had to go somewhere, so look outside the gate."
  ],
  svg() {
    return axes()+G(scaleTag(base,base)+chart(qs.map(()=>waiting),'orange'),{x:0,xd:.24})+
     G(scaleTag(gate,base)+plotTop(slope(gate,base)),{s:0,d:.48})+
     chart(ds,'green',i=>i===0?{s:0,d:.5}:i<seconds?{s:1,d:.24*i,fx:'rise'}:{s:2,fx:'rise'})+
     B(740,207,324,62,tasks(waiting)+' → 0',{s:2,d:.64,k:'green',r:31,size:23});
  }
});

scene({
  cont: true, id: "outside", act: 2, title: "Held-back tasks wait outside the gate",
  steps: [
    "During those 4 seconds, demand stayed at 16 a second, which makes 64 new tasks.",
    "The controller let in 32 and held back 32. Those have to wait upstream, go somewhere else, or be turned away with a clear refusal.",
    "The workers completed 48 tasks, counting the original 16. So the queue here is empty, while the wait upstream has grown."
  ],
  svg() {
    return G(carried(gate,base,ds,'green'),{x:0,m:0,my:-23,xd:.22})+
     G(newTasks(),{s:0,d:.6})+mid(600,217,seconds+' × '+demand+' = '+total,{s:0,d:.98,size:29})+
     G(backlog()+bin(870,347,inside,"Admitted",'blue'),{s:1,fx:'rise'})+
     B(434,304,332,131,"Completed",{k:'green',sub:waiting+' + '+inside+' = '+exits,ss:29,size:23,s:2,fx:'pop'})+
     note("A shorter queue here can mean a longer wait elsewhere",{s:2,d:.48,size:25});
  }
});

scene({
  cont: true, id: "control", act: 2, title: "Clearing the backlog needs capacity to spare",
  steps: [
    "If all the deferred work still has to run, it stays on the books. And demand that holds at 16 a second needs more than the current pool.",
    "Adding 1 permanent worker brings capacity to 16, which keeps up with new demand but leaves nothing to clear the backlog upstream.",
    "A second extra worker lifts capacity to 20, so the held tasks can come back in alongside the new ones. At that rate, the 32 waiting tasks clear in 8 seconds."
  ],
  svg() {
    return backlog()+G(newTasks()+bin(870,347,inside,"Admitted",'blue'),{x:0,xd:.23})+
     cap("Return deferred work to service",{s:0,d:.42})+
     G(bar(172,"Demand",demand,'orange')+bar(250,"Original pool",base,'blue'),{s:0,d:.64})+
     G(bar(328,"One more",level,'blue'),{s:1,fx:'rise'})+
     G(bar(406,"Two more",peak,'green'),{s:2,fx:'rise'})+
     note(outside+' ÷ ('+peak+' − '+demand+') = '+time(clear),{s:2,d:.58,col:'green-ink'});
  }
});

scene({
  id: "answer", act: 3, title: "Plan for the workers that stay",
  steps: [
    "The temporary workers made the pool look bigger, and because admission changed too late, a queue built up.",
    "Admitting less than the workers can finish drains it. But before calling that a recovery, check how long the held-back tasks have waited, and count the refusals separately.",
    "So the queue stayed full because admission only matched the workers that were left. At equal rates a backlog holds its size, and it shrinks only while fewer tasks come in than the workers finish."
  ],
  svg() {
    return cap("Plan for the capacity that stays",{s:0})+
     G(scaleTag(demand,base)+axes()+chart(qs,'red'),{s:0,d:.44,x:1})+
     G(scaleTag(gate,base)+axes(),{s:1})+
     chart(ds,'green',i=>({s:1,d:i*.13,fx:'rise'}))+
     B(685,186,414,108,"Check outside the gate",{k:'orange',size:24,ss:20,sub:"Age · deferrals · refusals",s:1,d:.9,fx:'rise'})+
     mid(600,128,"Fewer in than out  ·  the queue shrinks",{s:2,size:26,col:'green-ink',fx:'rise'});
  }
});

const expected=[[[]],[[permanent,speed],[base]],[[temp,peak],[demand],[margin]],[[lagTime,demand],[base,excess]],[[excess],[lagTime,waiting]],[[base,base],[waiting],[]],[[waiting,gate],[base,drainRate],[seconds]],[[seconds,demand,total],[inside,outside],[exits,waiting]],[[demand],[added,level],[peak,outside,clear]],[[],[],[]]];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

/* ---------- the story ---------- */
const ACTS=["Locating the slowdown","Draining and retesting","The answer"], RAIL=["Evidence","Recovery","Answer"];
const PARTS=[], SCENES=[];
const scene=o=>SCENES.push(o);
function chapter(){return "";}

// Fictional matched timing samples in ms. These thresholds are local to this example.
const shortA=100,longA=140,longD=210,shortD=150;
const jobs=[{name:"Short",color:"blue",a:shortA,d:shortD},{name:"Long",color:"orange",a:longA,d:longD}];
const peers=[shortA,98,102], reference=[148,150,152], after=[102,104,103];
const counter=[10,12,13,16], restored=[16,16,16,16];
const deltas=arr=>arr.slice(1).map((v,i)=>v-arr[i]);
const extra=deltas(counter), clean=deltas(restored);
const median=arr=>[...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)];
const usual=median(peers), highPercent=120, lowPercent=110;
const limit=usual*highPercent/100, pass=usual*lowPercent/100, repeats=reference.length;
const isolate=reference.length===repeats && reference.every(ms=>ms>limit);
const allow=after.length===repeats && after.every((ms,i)=>ms<=pass&&clean[i]===0);
const waitTime=longD-shortA, gpus=8, duration=45, gpuMinutes=duration*gpus, gpuHours=gpuMinutes/60;
const mid=(x,y,t,o={})=>T(x,y,t,{a:'middle',size:25,w:650,...o});
const heading=(t,o={})=>mid(600,94,t,{f:'disp',size:34,w:730,...o});
const note=(t,o={})=>mid(600,519,t,{f:'disp',size:31,w:730,...o});
const ms=t=>t+" ms";
const nodeName=i=>["Node A","Node B","Node C","Node D"][i];
function machine(x,y,i,k='blue',o={}){
  let out=B(x-80,y-58,160,116,'',{k:'card',r:15})+
    mid(x,y+42,nodeName(i),{size:22,col:k+'-ink'});
  for(let j=0;j<2;j++){
    const t=y-45+j*30;
    out+=B(x-64,t,128,25,'',{k,r:5})+circ(x+48,t+12,5,{col:k});
    for(let n=0;n<5;n++)out+=L(x-51+n*11,t+7,x-51+n*11,t+17,{sw:3,col:k});
  }
  return G(out,o);
}
const sx=t=>272+4*t, by=i=>199+i*174;
const servers=()=>machine(151,by(0),0)+machine(151,by(1),3);
const timeline=(o={})=>G(L(sx(0),451,sx(longD),451,{col:"line2"})+
  [0,shortA,shortD,longD].map(v=>L(sx(v),446,sx(v),461,{col:'ink2'})+
    mid(sx(v),481,ms(v),{size:19,f:'mono',col:'ink2'})).join(''),o);
function workBar(i,j,o={}){
  const job=jobs[j],v=i?job.d:job.a;
  return B(sx(0),by(i)-39,sx(v)-sx(0),78,job.name+"   ·   "+ms(v),{size:26,k:job.color,r:11,...o});
}
const wait=()=>{
  const a=sx(shortA),b=sx(longD),y=by(0);
  let v='';
  for(let x=a+15;x<b-11;x+=16)v+=L(x-5,y+32,x+6,y-32,{col:'line2',sw:4});
  return v+B((a+b)/2-107,y-27,214,54,"Wait  "+ms(waitTime),{size:24,k:"card",r:27});
};
const pivot=()=>L(sx(shortA),by(1)-62,sx(shortA),by(1)-43,{sw:3,col:'blue'})+
  L(sx(shortA),by(1)+43,sx(shortA),by(1)+57,{sw:3,col:'blue'});
// Only the assignments move. Each elapsed time belongs to its original host.
const movingWork=(i,x)=>B(x,by(i)-35,242,70,jobs[i].name,{
  s:0,x:1,k:jobs[i].color,size:25,r:12,d:0.34,m:0,md:0.98,my:by(1-i)-by(i)
});
const center=i=>425+i*267, slot=i=>center(i)-117;
function peerRow(o={}){
  let s=T(64,125,"Peers",{size:25,w:700});
  peers.forEach((v,i)=>{
    s+=B(slot(i),70,234,103,nodeName(i),{k:'blue',sub:ms(v),size:23,ss:24});
  });
  return G(s,o);
}
function samples(series,changes,showCounters=false,animate=false){
  let s='';
  series.forEach((value,i)=>{
    const k=value>limit?'red':value<=pass?'green':'orange';
    const x=slot(i),y=335,w=234;
    s+=G(B(x,y,w,93,ms(value),{k,size:29,r:13})+
      (showCounters?mid(center(i),474,"+"+changes[i],{col:k+'-ink',size:25,f:'mono'}):''),
        animate?{s:2,d:i*0.5,fx:"pop"}:{});
  });
  return s;
}
const ruleLabel=(n,o={})=>mid(600,253,n,{size:26,f:'disp',w:720,...o});
function ticks(o={}){
  return G(reference.map((_,i)=>mid(center(i),310,"Run "+(i+1),{size:20,col:"ink2"})).join(''),o);
}
function countLabel(o={}){return T(63,474,"New events",{size:22,w:650,...o});}
const slowBlock=()=>machine(151,382,3,'red')+samples(reference,extra)+ticks();
const gate=(x,y,closed,o={})=>{
  const k=closed?'red':'green';
  let s=L(x,y-49,x,y+49,{sw:8,col:k})+circ(x,y,17,{col:k})+
    (closed?L(x-9,y,x+9,y,{sw:4,col:'paper'}):CK(x,y,16,"paper"));
  return G(s,o);
};
function isolated(o={}) {
  return G(machine(151,382,3,'orange')+gate(259,382,true)+
    B(62,223,217,60,"Isolated",{k:'orange',r:30,size:23}),o);
}
function request(x,y,label,k,o={}){
  return B(x-103,y-31,206,62,label,{k,size:23,r:31,...o});
}
const nodeOK=(o={})=>G(machine(151,382,3,'green')+gate(259,382,false)+
  B(62,223,217,60,"Readmitted",{k:'green',r:30,size:23}),o);

scene({
  id: "start", act: 0, title: "When should a slow node stop taking new work?",
  steps: [
    "When should a slow node stop taking new work?"
  ],
  svg() {
    return T(78,216,["When should a slow node","stop taking new work?"],{f:"disp",size:65,w:750,lh:1.15,s:0,fx:"rise"})+
      T(82,383,"Infra 201 · GPU fleet  /  simulated case",{f:"mono",size:18,col:"ink3",ls:1,s:0,d:0.35})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        `<path d="M104 474v24l20-12z" class="c-paper"/>`,{s:0,d:0.55,act:"play",c:"cta"});
  }
});
scene({
  id: "trace", act: 0, title: "The slowest worker sets the finish time",
  steps: [
    "Pausing a node helps only when the node itself causes the delay, because a long batch would be slow on any node. So follow two of the job's nodes, A and D, through one training step. Node A finishes a short batch in 100 milliseconds.",
    "Node D gets a long batch and takes 210 milliseconds, and training can't move on until both have finished.",
    "So A sits waiting for 110 milliseconds. But how much of that delay comes from the batch, and how much from D?"
  ],
  svg() {
    return G(servers()+timeline(),{s:0})+heading("Original assignment",{s:0})+
      workBar(0,0,{s:0,fx:"grow-x",tt:1.1,d:0.4})+workBar(1,1,{s:1,fx:'grow-x',tt:1.5})+
      L(sx(longD),133,sx(longD),436,{s:1,d:1.5,sw:3,col:'ink',fx:'draw'})+
      G(wait(),{s:2,fx:'grow-x'})+AR(sx(longD)-22,273,sx(shortA)+18,273,{s:2,sw:3,col:'orange'});
  }
});
scene({
  cont: true, id: "swap", act: 0, title: "Swapping the batches separates work from node",
  steps: [
    "To separate the two, replay the batches with the assignments swapped, keeping the model, the program and the settings the same.",
    "On A, the long batch takes 140 milliseconds. But D still takes 150, even with the short batch.",
    "That same short batch took 100 milliseconds on A, so the extra time stays with D. It points to something about the node, or its surroundings."
  ],
  svg() {
    return servers()+timeline({s:1})+heading("Swap the batches",{s:0,fx:"rise"})+
      movingWork(0,338)+movingWork(1,775)+
      AR(459,252,459,318,{s:0,x:1,d:0.65,col:"blue",sw:3})+
      AR(896,318,896,252,{s:0,x:1,d:0.65,col:"orange",sw:3})+
      workBar(0,1,{s:1,fx:"grow-x",tt:0.8})+workBar(1,0,{s:1,fx:"grow-x",tt:0.9})+
      G(pivot(),{s:2})+mid(sx(shortA)-105,294,"Short on A  "+ms(shortA),{size:22,s:2,fx:"rise",col:'blue-ink'})+
      AR(sx(shortA)+6,311,sx(shortD)-4,311,{s:2,sw:3,col:"blue"});
  }
});
scene({
  cont: true, id: "reference", act: 0, title: "D stays slow next to matched peers",
  steps: [
    "One swap could still be noise, so compare D with similar nodes that run the same short reference batch, warmed up and with no other jobs. Their median time is 100 milliseconds.",
    "Decide the rule before the test, so the results can't shape it. Say new work stops after 3 runs in a row above 120 percent of the peer median, which puts the limit at 120 milliseconds.",
    "Node D takes 148, 150 and 152 milliseconds, so every run crosses the line."
  ],
  svg() {
    return machine(151,by(0),0,"blue",{m:0,my:-78,mx:center(0)-151,ms:0.7,md:0.2,x:1})+
      machine(151,by(1),3,"blue",{m:0,my:9,md:0.25,x:2})+
      peerRow({s:0,d:1})+ruleLabel("Peer median  "+ms(usual),{s:0,x:1,d:1.4,fx:'rise'})+
      ruleLabel("Example limit  "+ms(usual)+" × "+highPercent+"% = "+ms(limit),{s:1,fx:"rise"})+
      ticks({s:1,d:0.5})+machine(151,382,3,"red",{s:2,d:0.2})+
      samples(reference,extra,false,true)+note("All above "+ms(limit),{s:2,col:'red-ink',d:1.4,fx:"rise"});
  }
});
scene({
  cont: true, id: "signals", act: 1, title: "A throttling counter narrows the search",
  steps: [
    "Those timings cross the limit, but they don't say why. So check a counter that records how often the clocks were throttled during each run.",
    "Taking each run's end reading minus its start reading, the counter rises by 2, then 1, then 3.",
    "A counter alone can't point to a faulty part, so look at power limits, temperature and clock traces next to the timings."
  ],
  svg() {
    return slowBlock()+heading("Throttling events",{s:0,fx:"rise"})+
      counter.slice(1).map((end,i)=>B(slot(i),152,234,82,end+" − "+counter[i],{s:0,d:i*0.23,k:'panel',size:27,f:'mono'})).join("")+
      countLabel({s:1})+extra.map((n,i)=>mid(center(i),474,"+"+n,{col:"red-ink",size:25,f:'mono',s:1,d:i*0.4,fx:"pop"})).join("")+
      mid(600,542,"Power    ·    Temperature    ·    Clocks",{s:2,size:27,col:'orange-ink',fx:'rise'});
  }
});
scene({
  cont: true, id: "drain", act: 1, title: "Stop new work and let running jobs finish",
  steps: [
    "With repeated slow runs on record, stop assigning new jobs to D, while the other healthy nodes keep taking work.",
    "If a job is still running on D, let it finish, or have the whole training group save a checkpoint and restart safely together.",
    "Once D is empty, it stays out of normal scheduling while it's diagnosed and repaired."
  ],
  svg() {
    return machine(151,382,3,"red",{x:2})+machine(151,130,0,"blue",{s:0,fx:'rise'})+
      gate(259,382,true,{s:0,x:2,fx:'pop'})+
      request(945,130,"New job","blue",{s:0,m:0,mx:-560,md:0.7})+
      AR(267,130,242,130,{s:0,d:1.4,col:'blue',sw:4})+
      request(385,382,"Current job","orange",{s:1,m:1,mx:517,md:0.65})+
      AR(518,382,772,382,{s:1,d:0.6,col:'orange',sw:4})+
      B(773,468,259,66,"Safe stop",{s:1,d:1.5,k:'green',size:24,fx:'pop'})+
      isolated({s:2})+mid(600,263,"No new assignments",{s:0,x:2,col:'red-ink',size:27,fx:'rise'})+
      mid(655,263,"Maintenance",{s:2,col:'orange-ink',size:29,fx:'rise'});
  }
});
scene({
  cont: true, id: "retest", act: 1, title: "Readmission needs its own, stricter rule",
  steps: [
    "After the repair, D stays isolated for one more controlled test with the same reference batch, and the peers are checked again to make sure their baseline hasn't moved.",
    "To come back, this example asks for 3 runs in a row at or below 110 milliseconds, with no new throttling events. That bar sits below the one for pausing, so a node near the limit doesn't flip in and out.",
    "Now D takes 102, 104 and 103 milliseconds, and the counter stays flat. So the node goes back into service, and its next real job is watched closely."
  ],
  svg() {
    return isolated({x:2})+peerRow({s:0,fx:'rise'})+
      ruleLabel("Peer median  "+ms(usual),{s:0,x:1})+
      mid(702,248,"Each run  ≤  "+ms(pass)+"    ·    "+"No new events",{s:1,col:'green-ink',size:26,fx:"rise"})+
      ticks({s:1,d:0.35})+samples(after,clean,true,true)+
      G(countLabel(),{s:2,d:0.8})+nodeOK({s:2,d:1.76,fx:"pop"});
  }
});
scene({
  cont: true, id: "capacity", act: 1, title: "Count the GPU time the node was out",
  steps: [
    "Taking D out also cost capacity. Count it from the end of the drain until D was readmitted, which here was 45 minutes.",
    "The node holds 8 GPUs, so that stretch took 360 GPU minutes, or 6 GPU hours, away from normal scheduling.",
    "Count the drain itself separately, since some of its GPUs may still be doing useful work then. And how much training was lost in the end depends on demand, and on how much spare capacity the cluster had."
  ],
  svg() {
    const left=311, width=804, x=i=>left+i*width/gpus;
    let v=nodeOK()+heading("Unavailable for new jobs",{s:0,fx:"rise"})+
      P('M311 220v-18H1115v18',{col:'orange',sw:3,s:0,fx:"draw"})+
      mid(713,179,duration+" min",{s:0,d:0.65,size:28,fx:'pop'});
    for(let i=0;i<gpus;i++){
      const a=x(i)+4,y=260;
      let card=B(a,y,width/gpus-8,152,"",{k:'orange',r:10});
      card+=B(a+20,y+23,52,52,"",{k:'card',r:8})+B(a+30,y+33,32,32,"",{k:'orange',r:4});
      for(let j=0;j<4;j++){
        const b=a+31+j*10;
        card+=L(b,y+16,b,y+23,{sw:3,col:'orange'})+L(b,y+75,b,y+82,{sw:3,col:'orange'});
      }
      card+=mid(a+46,y+122,"GPU "+(i+1),{size:19,col:"orange-ink"});
      v+=G(card,{s:1,d:0.09*i,fx:"rise"});
    }
    return v+mid(715,472,gpus+' × '+duration+" min"+"  =  "+gpuMinutes+" GPU·min"+"  =  "+gpuHours+" GPU·h",{size:26,s:1,d:1.1,fx:'rise'})+
      mid(715,534,"Drain time counted separately",{s:2,size:24,col:'ink2',fx:'rise'});
  }
});
scene({
  id: "answer", act: 2, title: "Pause a node when its slowdown repeats",
  steps: [
    "First make sure the slowdown follows the node. Swap the work, then rerun the same reference batch next to matched peers, against a limit agreed before the test.",
    "When you pause it, let running work finish safely, retest before letting the node back in, and count the capacity it held out until its next job runs normally.",
    "So a slow node should stop taking new work once the same work stays slow on it, run after run, past a limit you set in advance."
  ],
  svg() {
    let v="";
    ["Repeat the same work","Drain, repair and retest","Account for capacity"].forEach((t,i)=>{
      const y=120+i*160;
      const icon=i===0?mid(208,y+10,ms(median(reference))+" > "+ms(limit),{f:"mono",size:22,col:"red-ink"}):
        i===1?machine(193,y,3,'green')+badge(260,y-43,19,"ok"):
          mid(205,y+11,gpuHours+" GPU·h",{size:35,f:'mono',col:'orange-ink'});
      v+=G(icon+T(405,y-3,t,{f:'disp',size:33,w:720})+
        T(405,y+39,["Use comparable peers and a clear limit.","Resume scheduling after a clean retest.","Track downtime and the next live job."][i],{size:24,col:'ink2'}),{s:Math.min(i,1),d:i===2?0.6:0,fx:'rise'});
    });
    return v+B(925,92,230,56,"Stop new work",{k:'red',size:23,r:28,s:2,fx:'pop'});
  }
});
(() => {
  const nums={
    start:[[]],trace:[[shortA],[longD],[waitTime]],swap:[[],[longA,shortD],[shortA]],
    reference:[[usual],[repeats,highPercent,limit],reference],
    signals:[[],extra,[]],drain:[[],[],[]],retest:[[],[repeats,pass],after],
    capacity:[[duration],[gpus,gpuMinutes,gpuHours],[]],answer:[[],[],[]]
  };
  if(!allow||!isolate||pass>=limit||clean.length!==repeats||extra.some(v=>v<=0)) throw Error('threshold');
  SCENES.forEach(sc=>sc.steps.forEach((t,i)=>{
    const ns=(t.match(/\d+/g)||[]).map(Number);
    if(JSON.stringify(ns)!==JSON.stringify(nums[sc.id][i])) throw Error(sc.id+' '+i+' '+ns);
  }));
})();

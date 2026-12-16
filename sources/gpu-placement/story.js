/* ---------- the story ---------- */
const ACTS = ["Finding a group", "Time to the first update", "The answer"];
const RAIL = ["Placement","Timing","Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Fictional queue. The scheduler checks in order, enforces a hard rack
// constraint, and allocates nothing until the entire group can start.
const rackNames = ['A','B','C'], needed=4, slots=4, initialQuota=2;
const initialSlots=[3,3,2], laterSlots=[4,2,2];
const addAll = a => a.reduce((a,b)=>a+b,0);
const durations=[2,3,2,1,2];
const atTime=i=>addAll(durations.slice(0,i));
const [quotaTime,rackTime,placed,booted,finished]=[1,2,3,4,5].map(atTime);
function snapshot(i,quota,free,badRack=-1) {
  const usable=free.map((n,j)=>n-Number(j===badRack));
  const selected=quota>=needed?usable.findIndex(n=>n>=needed):-1;
  return {time:atTime(i),quota,free,usable,badRack,selected,total:addAll(free),most:Math.max(...usable)};
}
const initial=snapshot(0,initialQuota,initialSlots), scattered=snapshot(1,needed,initialSlots);
const changed=snapshot(2,needed,laterSlots,0), cleared=snapshot(3,needed,laterSlots);
const bootCharge=needed*durations[3], stepCharge=needed*durations[4];
const queueCharge=0, charged=needed*(finished-placed)+queueCharge;
const mid=(x,y,a,o={})=>T(x,y,a,{size:24,a:"middle",w:650,...o});
const minutes=n=>n+" min";
const bottom=(a,o={})=>mid(600,519,a,{f:"disp",size:32,w:720,...o});
const clock=(r,o={})=>G(G(circ(107,91,27,{k:"card"}),{c:"k-card"})+
  L(107,91,107,75,{col:"ink",sw:3})+
  L(107,91,107+19*Math.sin(r.time*Math.PI/6),91-19*Math.cos(r.time*Math.PI/6),{col:"blue",sw:4})+
  circ(107,91,4,{col:"blue"})+T(152,102,minutes(r.time),{f:"disp",size:31,w:710}),o);
const rule=(o={})=>B(343,58,513,68,needed+" GPUs   ·   Same rack",{size:27,k:"blue",r:34,...o});
const quotaTag=(r,o={})=>B(916,58,220,68,"Quota  "+r.quota,{size:26,k:r.quota<needed?"orange":"green",r:34,...o});
const heading=r=>clock(r)+rule()+quotaTag(r);
const rackX=i=>245+355*i;
const chipX=(i,j)=>rackX(i)-72+144*(j%2);
const chipY=j=>276+83*Math.floor(j/2);
function chip(i,j,kind,o={}) {
  const x=chipX(i,j), y=chipY(j);
  if(kind==='busy'){
    let v=B(x-65,y-33,130,66,"",{k:"tile",r:10});
    for(let l=0;l<7;l++) v+=L(x-50+l*14,y+17,x-34+l*14,y-17,{col:"line2",sw:3});
    return G(v,o);
  }
  const color=kind==='bad'?"red":kind==='taken'?"green":"blue";
  let v=B(x-65,y-33,130,66,"",{k:color,r:10});
  const cx=x-23;
  for(let d=-1;d<=1;d++) for(let e of [-1,1]){
    v+=L(cx+15*e,y+d*8,cx+21*e,y+d*8,{col:color,sw:3})+
      L(cx+d*8,y+15*e,cx+d*8,y+21*e,{col:color,sw:3});
  }
  v+=B(cx-14,y-14,28,28,"",{k:color,r:3})+B(cx-7,y-7,14,14,"",{k:"card",r:2});
  if(kind==='bad'||kind==='taken') v+=badge(x+30,y,15,kind==='bad'?"bad":"ok");
  else v+=circ(x+30,y,7,{col:color});
  return G(v,o);
}
function rack(i,r,mode="free",o={}) {
  const x=rackX(i), taken=mode==='reserve'&&i===r.selected;
  const usable=mode!=='free';
  const count=usable?r.usable[i]:r.free[i];
  let v=B(x-153,161,306,274,"",{k:taken?"green":"card",r:23})+
    T(x-132,211,"Rack "+rackNames[i],{size:26,w:720,f:"disp"})+
    T(x+130,210,(taken?"Reserved  ":usable?"Healthy  ":"Idle  ")+count,{a:"end",size:23,w:650,col:taken?"green-ink":"ink2"});
  for(let j=0;j<slots;j++){
    const kind=j>=r.free[i]?'busy':taken?'taken':usable&&j>=r.usable[i]?'bad':'idle';
    v+=chip(i,j,kind);
  }
  return G(v,o);
}
const fleet=(r,m="free",o={})=>rackNames.map((_,i)=>rack(i,r,m,o)).join("");
const maskPair=()=>G([1,2].map(i=>rack(i,cleared,"reserve")).join(""),{x:0,xd:0.3});
const totals=(r,o={})=>bottom("Idle  "+r.free.join(" + ")+"  =  "+r.total,{...o});
const brace=(i,o={})=>{
  const x=rackX(i);
  return P('M'+(x-156)+' 449v11h312v-11',{sw:4,col:"orange",...o});
};
const ticks=["Quota","Rack","Health","Boot","Step"];
const stageColors=["orange","orange","orange","blue","green"];
const placeAt=i=>80+atTime(i)*1040/finished;
function timeline(k,s=-1) {
  const x=placeAt(k),w=placeAt(k+1)-x;
  const o=s<0?{}:{s,fx:"grow-x",d:s===0?0.5+k*0.32:0.15};
  return G(B(x+2,271,w-4,96,ticks[k],{size:k===3?21:24,sub:minutes(durations[k]),ss:20,k:stageColors[k],r:10})+
    (k===0?L(x,382,x,398,{col:"ink2",sw:2})+mid(x,428,String(atTime(k)),{f:"mono",size:22}):"")+
    L(placeAt(k+1),382,placeAt(k+1),398,{col:"ink2",sw:2})+
    mid(placeAt(k+1),428,String(atTime(k+1)),{f:"mono",size:22}),o);
}
const queueBand=(o={})=>G(P('M80 248v-20H'+placeAt(3)+'v20',{sw:3,col:"orange"})+
  mid((80+placeAt(3))/2,211,"Queued  "+minutes(placed),{size:25,col:"orange-ink"}),o);
const useBand=(o={})=>G(P('M'+placeAt(3)+' 248v-20H1120v20',{sw:3,col:"green"})+
  mid((placeAt(3)+1120)/2,211,"Allocated  "+minutes(finished-placed),{size:25,col:"green-ink"}),o);

scene({
  id: "start", act: 0, title: "Why can a job wait with eight GPUs idle?",
  steps: [
    "Why can a job wait with eight GPUs idle?"
  ],
  svg() {
    return T(78,216,["Why can a job wait","with eight GPUs idle?"],{f:"disp",size:68,w:750,lh:1.15,s:0,fx:"rise"})+
      T(82,383,"Infra 201 · GPU fleet  /  simulated case",{f:"mono",size:18,col:"ink3",ls:1,s:0,d:0.35})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        `<path d="M104 474v24l20-12z" class="c-paper"/>`,{s:0,d:0.55,act:"play",c:"cta"});
  }
});
scene({
  id: "idle", act: 0, title: "The job needs four GPUs in one rack",
  steps: [
    "In a real cluster, the idle GPUs are scattered across the racks, between slots that other jobs keep busy. Here's one small enough to draw, where the striped slots are busy and the other 8 GPUs are idle.",
    "The training job needs 4 workers, each with its own GPU, and they have to start together. This job also needs the whole group in the same rack."
  ],
  svg() {
    return clock(initial,{s:0})+rackNames.map((_,i)=>rack(i,initial,"free",{s:0,fx:"rise",d:i*0.23})).join("")+
      totals(initial,{s:0,d:0.85,fx:"rise"})+rule({s:1,fx:"pop"});
  }
});
scene({
  cont: true, id: "quota", act: 0, title: "Quota has to cover the whole request",
  steps: [
    "Before it looks at racks, this scheduler checks how much quota the team has left, and right now it can grant only 2 GPUs.",
    "Since the job needs 4 at once, the scheduler leaves it in the queue and reserves nothing.",
    "After 2 minutes, another job gives back some quota, and now the team can ask for all 4 GPUs."
  ],
  svg() {
    return rule()+clock(initial,{x:2})+fleet(initial)+
      totals(initial,{x:0})+quotaTag(initial,{s:0,d:0.25,x:2,fx:"rise"})+
      bottom("Remaining quota  "+initial.quota+"  <  "+needed,{s:1,x:2,col:"orange-ink",fx:"rise"})+
      clock(scattered,{s:2,fx:"pop"})+quotaTag(scattered,{s:2,fx:"pop",d:0.32})+
      bottom("Quota available",{s:2,d:0.65,fx:"rise",col:"green-ink"});
  }
});
scene({
  cont: true, id: "fit", act: 0, title: "The largest free group is too small",
  steps: [
    "With the quota in hand, the scheduler looks at the racks, which have 3, 3 and 2 idle GPUs.",
    "The job's rule doesn't allow splitting the workers across racks, and the best rack offers only 3 of the 4 slots."
  ],
  svg() {
    let v=heading(scattered)+fleet(scattered)+totals(scattered,{s:0,d:0.25,x:1});
    rackNames.forEach((_,i)=>v+=brace(i,{s:0,fx:"draw",d:i*0.32}));
    return v+bottom("Largest group  "+scattered.most+"  <  "+needed,{s:1,col:"orange-ink",fx:"rise"})+
      G(badge(chipX(0,3),chipY(3),18,"bad")+badge(chipX(1,3),chipY(3),18,"bad"),{s:1,d:0.4,fx:"pop"});
  }
});
scene({
  cont: true, id: "health", act: 0, title: "An idle GPU can still be unusable",
  steps: [
    "By minute 5, other jobs have come and gone, and rack A now has 4 idle GPUs.",
    "But the newly freed GPU failed a health check, so it stays out of the pool until it passes a retest.",
    "That leaves 3 usable GPUs in rack A, so even with the quota, the scheduler still can't place the group."
  ],
  svg() {
    return rule()+quotaTag(changed)+clock(scattered,{x:0,xd:0.32})+clock(changed,{s:0,d:0.4})+
      rack(2,changed,"free",{x:1})+
      [0,1].map(i=>rack(i,scattered,"free",{x:0,xd:0.4})+rack(i,changed,"free",{s:0,d:0.35,x:1})).join("")+
      totals(changed,{s:0,d:1,x:1,fx:"rise"})+fleet(changed,"health",{s:1})+
      bottom("Retest required",{s:1,x:2,fx:"pop",col:"red-ink"})+
      brace(0,{s:2,fx:"draw"})+bottom("Largest healthy group  "+changed.most+"  <  "+needed,{s:2,d:0.4,col:"orange-ink",fx:"rise"});
  }
});
scene({
  cont: true, id: "place", act: 0, title: "The group is placed once rack A qualifies",
  steps: [
    "So the failed GPU keeps the job waiting. There are 8 idle GPUs in total, but only 3 in rack A are healthy.",
    "At minute 7 that GPU passes its retest, which gives rack A 4 usable GPUs.",
    "The scheduler reserves the whole group at once, and the workers can start. Training still hasn't produced a single update, though."
  ],
  svg() {
    return rule()+quotaTag(changed)+clock(changed,{x:1})+
      fleet(changed,"health",{x:1})+brace(0,{x:1})+totals(changed,{s:0,x:1,fx:"rise"})+
      clock(cleared,{s:1})+fleet(cleared,"health",{s:1,x:2})+
      badge(chipX(0,3)+30,chipY(3),15,"ok",{s:1,x:2,fx:"pop",d:0.4})+
      bottom("Healthy in rack A  "+cleared.most,{s:1,x:2,d:0.7,fx:"rise",col:"green-ink"})+
      fleet(cleared,"reserve",{s:2})+bottom("Group reserved",{s:2,col:"green-ink",fx:"rise",d:0.4});
  }
});
scene({
  cont: true, id: "first-step", act: 1, title: "Ten minutes pass before the first update",
  steps: [
    "Reserving the group took 7 minutes. Quota held it up for the first 2, the rack layout for the next 3, and the failed health check for the last 2.",
    "Starting the workers and loading their state takes 1 more minute, so training begins at minute 8.",
    "The first step takes 2 minutes, which means the first update lands 10 minutes after the job was submitted."
  ],
  svg() {
    return G(rack(0,cleared,"reserve"),{m:0,my:-212,mx:354,ms:0.48,md:0.15})+
      maskPair()+clock(cleared,{x:1})+clock({time:booted},{s:1,x:2})+clock({time:finished},{s:2})+
      durations.map((_,k)=>timeline(k,Math.max(0,k-2))).join("")+queueBand({s:0,d:1.45})+
      bottom("Ready at  "+minutes(booted),{s:1,x:2,d:0.6,fx:"rise"})+
      useBand({s:2,d:0.5})+bottom("First update  ·  "+minutes(finished),{s:2,d:0.9,fx:"rise",col:"green-ink"});
  }
});
scene({
  cont: true, id: "cost", act: 1, title: "Only allocated GPUs are charged to the job",
  steps: [
    "Of those 10 minutes, the job held no GPUs for the first 7. Say the cluster charges a job only for the GPUs it has been given.",
    "Starting up holds 4 GPUs for 1 minute, which costs 4 GPU minutes before training has even begun.",
    "The step itself uses 8 GPU minutes, so the job has used 12 GPU minutes in all. The GPUs that sat idle while it waited still cost the cluster something, but that cost isn't charged to this job."
  ],
  svg() {
    const move={m:0,my:-110,md:0.25};
    return G(durations.map((_,k)=>timeline(k)).join("")+queueBand()+useBand(),move)+
      B(82,380,300,125,"Queued",{k:"panel",sub:queueCharge+" GPU·min",size:26,ss:26,s:0,d:0.9,fx:"rise"})+
      B(397,380,300,125,"Boot",{k:"blue",sub:bootCharge+" GPU·min",size:26,ss:26,s:1,fx:"rise"})+
      B(712,380,408,125,"Step",{k:"green",sub:stepCharge+" GPU·min",size:26,ss:26,s:2,fx:"rise"})+
      mid(600,551,"Total  "+charged+" GPU·min",{s:2,d:0.5,size:28,f:"disp",fx:"rise"});
  }
});
scene({
  id: "answer", act: 2, title: "Count healthy GPUs where the job may run",
  steps: [
    "So a cluster can have plenty of idle GPUs and still have no group the job is allowed to use.",
    "When a job is slow to start, record when its group was reserved and when its first update finished, as separate times. Then you'll know whether to look at the queue or at the workers.",
    "And to tell whether a job can start, check its quota, then count the healthy GPUs inside each placement it allows. That count decides, whatever the idle total says."
  ],
  svg() {
    let v="";
    ["Idle capacity","Time to first update","A feasible group"].forEach((label,i)=>{
      const y=120+160*i;
      const icon=i===0?initialSlots.join(" + "):i===2?cleared.most+" ≥ "+needed:minutes(finished);
      v+=G(mid(207,y+12,icon,{size:35,col:i===2?"green-ink":"blue-ink",f:"mono"})+
        T(377,y-2,label,{size:35,w:720,f:"disp"})+
        T(377,y+40,["Count each rack separately.","Separate queue, startup and training.","Check quota and device health."][i],{size:25,col:"ink2"}),{s:i,fx:"rise"});
    });
    return v;
  }
});
(() => {
  const checks={
    start:[[initial.total]],idle:[[initial.total],[needed]],quota:[[initial.quota],[needed],[quotaTime,needed]],
    fit:[initialSlots,[scattered.most,needed]],health:[[rackTime,changed.free[0]],[],[changed.most]],
    place:[[changed.total,changed.most],[placed,cleared.most],[]],
    'first-step':[[placed,...durations.slice(0,3)],[durations[3],booted],[durations[4],finished]],
    cost:[[finished,placed],[needed,durations[3],bootCharge],[stepCharge,charged]],answer:[[],[],[]]
  };
  if (cleared.selected!==0||changed.selected>=0||scattered.selected>=0||charged!==bootCharge+stepCharge) throw Error('schedule');
  for (const sc of SCENES) sc.steps.forEach((s,i)=>{
    const ns=(s.replace(/eight|八/g,'8').match(/\d+/g)||[]).map(Number);
    if(JSON.stringify(ns)!==JSON.stringify(checks[sc.id][i])) throw Error(sc.id+' '+i+' '+ns);
  });
})();

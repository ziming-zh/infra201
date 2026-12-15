/* ---------- the story ---------- */
const ACTS = ["Defining the target", "Training time", "Checking the evidence"], RAIL = ["Target", "Time", "Evidence"];
const PARTS = [], SCENES = [];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,t,o={})=>T(x,y,String(t),{a:'middle',size:24,w:650,f:'disp',...o});
// Synthetic paired measurements at a common evaluation cadence. Durations exclude evaluation.
const checkEvery=10,goal=80,sec=[1,.8],saving=Math.round(100*(1-sec[1]/sec[0]));
const quality=[
 [42,49,56,59,64,68,70,73,75,78,80,82,83,84,85,85,86],
 [42,49,55,59,63,67,69,70,71,72,74,76,78,80,81,82,83]
];
const maxStep=(quality[0].length-1)*checkEvery,early=50;
const scoreAt=(k,n)=>quality[k][n/checkEvery],coarse=2*checkEvery;
const firstPass=(k,freq)=>quality[k].findIndex((v,j)=>v>=goal&&(j*checkEvery)%freq===0)*checkEvery;
const finish=sec.map((_,k)=>firstPass(k,checkEvery)),sparse=sec.map((_,k)=>firstPass(k,coarse));
const elapsed=(k,n)=>Math.round(sec[k]*n*100)/100;
const time=finish.map((n,k)=>elapsed(k,n)),gapSecs=time[1]-time[0],extra=finish[1]-finish[0];
const limit=time[0]/sec[1],prev=Math.floor(limit/checkEvery)*checkEvery,next=prev+checkEvery;
const scheme=["Baseline","New run"],colors=['blue','orange'];
const inkAt=k=>colors[k]+'-ink';
const seconds=t=>t+" s";
const nSteps=n=>n+" steps";
const tag=(k,x,y,o={})=>B(x,y,178,54,scheme[k],{k:colors[k],size:23,r:27,...o});
const note=(v,o={})=>mid(600,519,v,{size:29,w:720,...o});
const target=(o={})=>B(433,51,334,61,"Target score  "+goal,{k:'green',size:25,r:30,...o});
function bench(k,o={}){
 const y=163+k*140,dt=sec[k],w=595*dt/sec[0];
 return G(tag(k,74,y+8)+B(282,y,595,70,'',{r:9,k:'tile'})+
  B(282,y,w,70,'',{r:9,k:colors[k],fx:'grow-x',...o})+
  Array.from({length:Math.round(dt*10)-1},(_,j)=>L(282+(j+1)*59.5,y+9,282+(j+1)*59.5,y+61,{sw:2,col:'paper'})).join('')+
  mid(997,y+45,seconds(dt),{size:32,col:inkAt(k)}),o);
}
const pair=(o={})=>G(tag(0,75,55)+tag(1,948,55),o);
const px=n=>138+n*876/maxStep,py=v=>443-(v-40)*5.8;
const dot=(k,n,o={})=>circ(px(n),py(scoreAt(k,n)),6,{col:colors[k],...o});
function gridLines(stride=checkEvery,o={}){
 let s=L(px(0),445,1045,445,{col:'line2',sw:2})+L(px(0),134,px(0),445,{col:'line2',sw:2});
 for(let n=0;n<=maxStep;n+=stride){
   s+=L(px(n),445,px(n),453,{col:'ink2',sw:2});
   if(n%20===0)s+=mid(px(n),477,n,{size:19,col:'ink2',f:'mono'});
 }
 [40,60,goal].forEach(q=>{
   s+=mid(93,py(q)+7,q,{size:20,col:q===goal?'green-ink':'ink2',f:'mono'})+
    L(px(0),py(q),px(maxStep),py(q),{col:q===goal?'green':'line2',dash:true,sw:2});
 });
 return G(s+mid(1088,460,"Step",{size:20,col:'ink2'}),o);
}
function trace(k,start,end,stride=checkEvery,o={}){
 let pts='',dots='';
 for(let n=start;n<=end;n+=stride){
   pts+=(n===start?'M':'L')+px(n)+' '+py(scoreAt(k,n))+' ';
   dots+=dot(k,n,{...o,d:o.s==null?0:((o.d||0)+.85*(n-start)/(end-start)),fx:o.s==null?undefined:'pop'});
 }
 return P(pts,{col:colors[k],sw:4,...o,fx:o.s==null?undefined:'draw'})+dots;
}
function marker(k,n,o={}){
 const x=px(n),y=py(scoreAt(k,n));
 return G(L(x,y,x,442,{sw:2,dash:true,col:colors[k]})+
 circ(x,y,11,{col:'paper'})+circ(x,y,8,{col:colors[k]})+
 B(x-62,y-70,124,46,nSteps(n),{k:colors[k],size:18,r:8}),o);
}
const board=()=>target()+pair()+gridLines();
const shortTrace=()=>trace(0,0,early)+trace(1,0,early);
const unit=6.12,origin=252,level=k=>194+144*k;
function clockRow(k,o={}){
 const y=level(k),w=time[k]*unit,x=origin+w;
 return G(tag(k,50,y+6)+B(origin,y,w,66,'',{k:colors[k],r:9,fx:'grow-x',...o})+
  mid(origin+w/2,y+42,finish[k]+' × '+seconds(sec[k]),{f:'mono',size:25,col:inkAt(k),...o,d:(o.d||0)+.42})+
  mid(1022,y+44,seconds(time[k]),{size:32,col:inkAt(k),...o,d:(o.d||0)+.7}),o);
}
function finishLine(o={}){
 const x=origin+time[0]*unit,z=origin+time[1]*unit;
 return G(L(x,151,x,442,{sw:2,dash:true,col:'blue'})+
  L(z,409,z,442,{sw:2,col:'orange'})+L(x,441,z,441,{sw:3,col:'orange'})+
  mid((x+z)/2,480,'+'+seconds(gapSecs),{size:28,col:'orange-ink'}),o);
}
const eq=(o={})=>mid(600,115,seconds(time[0])+' ÷ '+seconds(sec[1]),{f:'mono',size:33,...o});
const ticksN=n=>prev-checkEvery*2<=n&&n<=next+checkEvery;
const stepX=n=>600+(n-limit)*17;
function ruler(o={}){
 let s=L(stepX(prev-checkEvery*2),358,stepX(next+checkEvery),358,{sw:3,col:'ink2'});
 for(let n=0;n<=maxStep;n+=checkEvery){
   if(!ticksN(n))continue;
   s+=L(stepX(n),349,stepX(n),367,{sw:2,col:'ink2'})+mid(stepX(n),400,n,{size:23,f:'mono'});
 }
 return G(s,o);
}
const budgetPin=(o={})=>G(B(461,179,278,64,nSteps(limit),{k:'green',size:28,r:32})+
 AR(600,247,600,347,{col:'green',sw:4}),o);
function checkPair(stride,o={}){
 let s='';
 for(let n of [prev,next]){
  const k=+(scoreAt(1,n)>=goal);
  if(n%stride)continue;
  s+=circ(stepX(n),358,16,{col:k?'green':'red'})+
   (k?CK:XX)(stepX(n),358,14,'paper')+
   mid(stepX(n),319,scoreAt(1,n)+" pts",{col:k?'green-ink':'red-ink',size:22});
 }
 return G(s,o);
}

scene({
  id: "start", act: 0, title: "Why can 20% less time per step mean a longer wait for quality?",
  steps: [
    "Why can 20% less time per step mean a longer wait for quality?"
  ],
  svg() {
    return T(77,210,["Why can 20% less time per step", "mean a longer wait for quality?"],{f:'disp',size:59,w:760,lh:1.15,s:0,fx:'rise'})+
      T(80,392,"Infra 201 · evaluation and release  /  simulated case",{f:'mono',size:19,col:'ink3',s:0,d:.35})+
      G(B(80,452,242,62,"Play the story",{k:'solid-blue',r:31,size:21,a:'start',pad:60})+
      '<path d="M105 470v25l20-12.5z" class="c-paper"/>',{s:0,d:.6,act:'play',c:'cta'});
  }
});

scene({
  id: "speed", act: 0, title: "The new run saves time on every step",
  steps: [
    "To compare the two formats fairly, train the same candidate twice, on the same hardware and with the same useful tokens in every step. Both runs are kept short here, so you can follow every step and every check. The baseline takes 1 second per step.",
    "The new number format brings that down to 0.8 seconds, which is 20 percent less time for every step.",
    "But different arithmetic can also change the updates, so the new run might need more of them. Before timing anything, decide how to compare what the two runs have learned."
  ],
  svg() {
    return mid(600,98,"Time for one training step",{size:32,s:0,fx:'rise'})+
     bench(0,{s:0,d:.32})+bench(1,{s:1})+
     mid(600,446,'−'+saving+'%',{s:1,d:.72,col:'orange-ink',size:36})+
     note("Do both runs need the same number of steps?",{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "rule", act: 0, title: "Decide what counts as reaching the target",
  steps: [
    "Both runs are scored on the same held-out examples by the same evaluator, and the target is 80 points.",
    "The score is checked every 10 steps, and for now a run counts as finished at its first passing check. To keep the arithmetic simple, the checks themselves take no time."
  ],
  svg() {
    return bench(0,{x:1})+bench(1,{x:1})+target({s:0,fx:'rise'})+
     note("Same validation set · same evaluator",{s:0,x:1,fx:'rise'})+
     pair({s:1,d:.3})+gridLines(checkEvery,{s:1,d:.46})+
     note("Evaluate every "+nSteps(checkEvery)+" · first pass",{s:1,d:.86,col:'green-ink'});
  }
});

scene({
  cont: true, id: "early", act: 0, title: "A short trial can't measure time to target",
  steps: [
    "Over the first 50 steps, the two scores climb together.",
    "The new run gets through those steps in 40 seconds, while the baseline takes 50.",
    "But neither score has reached the target yet. So this trial shows which steps are faster, and says nothing about which run finishes first."
  ],
  svg() {
    return board()+trace(0,0,early,checkEvery,{s:0})+trace(1,0,early,checkEvery,{s:0,d:.45})+
     L(px(early),160,px(early),441,{col:'ink2',s:0,d:1.34,dash:true})+
     G(B(538,267,195,93,scheme[0],{k:'blue',sub:seconds(elapsed(0,early)),size:21,ss:25})+
     B(754,267,195,93,scheme[1],{k:'orange',sub:seconds(elapsed(1,early)),size:21,ss:25}),{s:1,fx:'rise'})+
     note("No passing score yet",{s:2,col:'orange-ink',fx:'pop'});
  }
});

scene({
  cont: true, id: "later", act: 1, title: "The scores pull apart later in training",
  steps: [
    "So keep the same test and let both runs go on. The baseline first reaches 80 points at step 100.",
    "At that step the new run scores only 74, so it needs more updates.",
    "It first passes at step 130, which is 30 steps more than the baseline needed."
  ],
  svg() {
    return board()+shortTrace()+
     trace(0,early,finish[0],checkEvery,{s:0})+marker(0,finish[0],{s:0,fx:'pop',d:1.1})+
     trace(1,early,finish[0],checkEvery,{s:1})+
     mid(px(finish[0]),py(scoreAt(1,finish[0]))+49,scoreAt(1,finish[0])+" pts",{s:1,x:2,fx:'rise',d:1,col:'orange-ink'})+
     trace(1,finish[0],finish[1],checkEvery,{s:2})+marker(1,finish[1],{s:2,fx:'pop',d:1})+
     note('+'+nSteps(extra),{s:2,d:1.3,col:'orange-ink',fx:'rise'});
  }
});

scene({
  cont: true, id: "clock", act: 1, title: "Turn each run's steps into seconds",
  steps: [
    "Now turn steps into time. At 1 second each, the baseline's 100 steps take 100 seconds.",
    "The new run's steps take 0.8 seconds each, and 130 of them add up to 104 seconds.",
    "So even with shorter steps, the new run reaches the same target 4 seconds later."
  ],
  svg() {
    return target()+clockRow(0,{s:0,d:.2})+clockRow(1,{s:1,d:.2})+
     finishLine({s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "budget", act: 1, title: "The saved time covers 25 extra steps",
  steps: [
    "How many steps could the new run afford? Divide the baseline's 100 seconds by the new step time of 0.8 seconds.",
    "That gives 125 steps, so the new run would break even if a check confirmed a pass right there.",
    "But the checks fall on steps 120 and 130. The first fails and the second passes, so the exact step where the score crossed the target is never seen."
  ],
  svg() {
    return clockRow(0,{x:1})+clockRow(1,{x:1})+finishLine({x:1})+
     eq({s:0,d:.35,fx:'rise'})+ruler({s:1,d:.48})+budgetPin({s:1,d:.6,fx:'rise'})+
     checkPair(checkEvery,{s:2,fx:'pop'})+
     note("Unobserved at the break-even step",{s:2,d:.6,fx:'rise'});
  }
});

scene({
  cont: true, id: "cadence", act: 2, title: "Checking less often moves the recorded finish",
  steps: [
    "Now keep the same scores, but suppose the runs had been checked only every 20 steps.",
    "The baseline still passes at step 100. But the new run's first passing check is gone, and its pass only shows up at step 140.",
    "That moves its recorded finish to 112 seconds, even though the run itself didn't change, only how often it was checked."
  ],
  svg() {
    return ruler({x:1})+checkPair(checkEvery,{x:1})+budgetPin({x:1,m:0,my:-25,md:.18})+
     mid(600,99,"Evaluate every "+nSteps(coarse)+" instead",{s:0,fx:'rise',size:30})+
     G(L(stepX(next)-31,283,stepX(next)+34,406,{col:'red',sw:4,fx:'draw'}),{s:0,x:1,d:.6})+
     G(gridLines(coarse)+pair(),{s:1,d:.4})+
     trace(0,0,sparse[0],coarse,{s:1,d:.6})+trace(1,0,sparse[1],coarse,{s:1,d:1.1})+
     marker(0,sparse[0],{s:1,d:1.6,fx:'pop'})+marker(1,sparse[1],{s:1,d:2.1,fx:'pop'})+
     note(sparse[1]+' × '+seconds(sec[1])+' = '+seconds(elapsed(1,sparse[1])),{s:2,fx:'rise',col:'orange-ink'});
  }
});

scene({
  id: "answer", act: 2, title: "Extra steps can eat the time saved per step",
  steps: [
    "Each step was 20 percent shorter, but the new run needed 30 more steps, so it reached the target at 104 seconds, after the baseline's 100.",
    "And since the checking schedule alone can move a finish, measure both runs the same way. Use one schedule and one stopping rule, pair the random seeds, and count evaluation time on the clock.",
    "So a faster step only counts as a speedup if the run reaches the same target sooner, and that's the time to compare."
  ],
  svg() {
    return G(target()+pair(),{s:0})+
     G(B(108,186,455,113,seconds(time[0]),{k:'blue',size:39,sub:nSteps(finish[0]),ss:23})+
     B(638,186,455,113,seconds(time[1]),{k:'orange',size:39,sub:nSteps(finish[1]),ss:23}),{s:0,d:.45,fx:'rise'})+
     mid(600,382,"Same checks · paired seeds · evaluation time counted",{s:1,fx:'rise',size:28})+
     note("Time to target, not time per step",{s:2,d:.2,fx:'pop',col:'green-ink'});
  }
});

const expected={
 start:[[saving]],speed:[[sec[0]],[sec[1],saving],[]],rule:[[goal],[checkEvery]],early:[[early],[elapsed(1,early),elapsed(0,early)],[]],
 later:[[goal,finish[0]],[scoreAt(1,finish[0])],[finish[1],extra]],clock:[[sec[0],finish[0],time[0]],[sec[1],finish[1],time[1]],[gapSecs]],
 budget:[[time[0],sec[1]],[limit],[prev,next]],cadence:[[coarse],[sparse[0],sparse[1]],[elapsed(1,sparse[1])]],answer:[[saving,extra,time[1],time[0]],[],[]]
};

SCENES.forEach(sc=>sc.steps.forEach((line,j)=>{
  const said=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(said)!==JSON.stringify(expected[sc.id][j])) throw Error(sc.id+'-'+j+' '+said+' vs '+expected[sc.id][j]);
}));

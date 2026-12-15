/* ---------- the story ---------- */
const ACTS = ["Two policies", "Measuring KL", "Training choices"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

function startFrame() {
  const btn=B(80,455,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 472v24l20-12z" class="c-paper"/>';
  return T(78,215,["Why does GRPO use a reference", "policy as well as an old policy?"],{size:60,lh:1.16,f:"disp",w:760,s:0,fx:"rise"})+
    G(btn,{s:0,d:.38,act:"play",c:"cta"});
}

const mid = (x,y,z,size=25,col='ink',o={})=>T(x,y,z,{size,col,w:655,a:'middle',f:'disp',...o});
const tile = (x,y,w,z,k='blue',o={})=>B(x-w/2,y-33,w,66,z,{k,r:13,size:27,w:710,f:'disp',...o});
const dot = (x,y,col,o={})=>G(circ(x,y,15,{col:'paper'})+circ(x,y,11,{col}),o);
const number = (n,d=2)=>Number(n.toFixed(d));
const signed = (n,d=2)=>(n>0?'+':n<0?'−':'')+number(Math.abs(n),d);
const rise=(s,d=0)=>({s,d,fx:'rise'});
const pop=(s,d=0)=>({s,d,fx:'pop'});
const stroke=(s,d=0,col='blue',sw=4)=>({s,d,col,sw,fx:'draw'});
const lift=(my,mx=0)=>({m:0,my,mx});

// One prefix, two outcomes. p is current, q is reference. The sampler can change.
const pair=a=>[a,number(1-a)], p=pair(.8), q=pair(.5), old=pair(.6), fresh=p.slice();
const names=['A','B'], ratio=p[0]/old[0], reset=p[0]/fresh[0];
const logRatios=p.map((v,i)=>Math.log(v/q[i])), u=q.map((v,i)=>v/p[i]);
const estimates=u.map(z=>z-Math.log(z)-1);
const average=(dist,values)=>dist.reduce((sum,w,i)=>sum+w*values[i],0);
const exact=average(p,logRatios), onPolicy=average(p,estimates), offPolicy=average(old,estimates);
const dec=z=>z.toFixed(3);
const oldLabel="Old", refLabel="Reference", nowLabel="Current";
const leftEdge=322, width=769, split=d=>leftEdge+d[0]*width;
const column=i=>356+488*i;
function distribution(d,label,y,o={}) {
  const cut=split(d);
  return G(mid(193,y+9,label,27,'ink')+
    B(leftEdge,y-31,cut-leftEdge-3,62,'A   '+d[0],{k:'blue',r:8,size:25})+
    B(cut+3,y-31,leftEdge+width-cut-3,62,'B   '+d[1],{k:'orange',r:8,size:25}),o);
}
function policiesFrame() {
  return tile(600,76,280,"Same prefix",'tile',rise(0))+
    AR(600,129,600,172,stroke(0,.24))+
    distribution(old,oldLabel,222,{s:0,d:.72,fx:'grow-x'})+
    distribution(q,refLabel,385,{s:1,fx:'grow-x'})+
    mid(704,485,"Fixed during these updates",24,'ink2',rise(1,.45));
}
function refreshFrame() {
  return distribution(old,oldLabel,222,{...lift(-140),x:1})+
    distribution(q,refLabel,385,lift(-72))+
    distribution(p,nowLabel,198,rise(0,.68))+
    distribution(fresh,oldLabel,82,rise(1,.18))+
    L(split(old),118,split(old),159,{s:0,x:1,d:1.1,col:'orange',dash:true})+
    L(split(p),118,split(p),159,{s:1,d:.35,col:'blue',sw:4})+
    mid(600,462,'r(A) = '+p[0]+' / '+old[0]+' ≈ '+number(ratio),34,'blue-ink',{...rise(0,.97),x:1})+
    P('M'+split(q)+' 359v18H'+split(p)+'v-18',stroke(1,.44,'orange',4))+
    mid(348,464,'r(A) = '+p[0]+' / '+fresh[0]+' = '+reset,30,'blue-ink',rise(1,.47))+
    mid(827,464,'Δp(A) = '+signed(p[0]-q[0]),30,'orange-ink',rise(1,.85));
}
function exactTag(y,o={}) {
  return tile(600,y,492,'KL(p ‖ q) ≈ '+dec(exact)+" nats",'green',o);
}
function exactFrame() {
  let s=distribution(p,nowLabel,198,lift(-122))+
    distribution(q,refLabel,313,lift(-141))+
    mid(91,86,'p',26,'ink',rise(0,.65))+
    mid(91,182,'q',26,'ink',rise(0,.65));
  names.forEach((z,i)=>{
    const k=i?'orange':'blue', x=column(i);
    s+=mid(x,280,z+'   ·   ln('+p[i]+' / '+q[i]+') ≈ '+signed(logRatios[i],3),27,k+'-ink',rise(0,.85+i*.25))+
      AR(x,298,x,332,stroke(1,.11*i,k,3))+
      mid(x,390,p[i]+' × ('+signed(logRatios[i],3)+') ≈ '+signed(p[i]*logRatios[i],3),27,'ink',rise(1,.49+i*.11));
  });
  return s+mid(600,389,'+',32,'ink2',rise(1,.68))+exactTag(492,pop(1,.97));
}
function sampleTag(i,y,o={}) {
  return tile(column(i),y,309,names[i]+'   ·   '+dec(estimates[i]),i?'orange':'blue',o);
}
function sampleFrame() {
  return exactTag(492,lift(-415))+
    mid(600,192,'u = q / p',34,'ink',rise(0,.69))+
    u.map((v,i)=>mid(column(i),274,names[i]+'   ·   '+q[i]+' / '+p[i]+' = '+number(v,3),30,i?'orange-ink':'blue-ink',rise(0,.94+.22*i))).join('')+
    mid(600,381,'k(u) = u − ln u − 1',34,'ink',rise(1))+
    estimates.map((_,i)=>AR(column(i),326,column(i),420,stroke(1,.25+i*.13,i?'orange':'blue',3))+
      sampleTag(i,475,pop(1,.84+i*.29))).join('');
}
function averageRow(d,label,y,step=null) {
  const entry=o=>step===null?{}:o;
  const k=step?'orange':'green', result=average(d,estimates);
  let s=mid(181,y+9,label,25,'ink2',entry(rise(step,.54)))+
    mid(560,y+9,d.map((v,i)=>v+' × '+estimates[i].toFixed(5)).join('   +   '),26,'ink',entry(rise(step,.76)))+
    tile(994,y,205,'≈ '+dec(result),k,entry(pop(step,1.21)));
  const x=338,w=444;
  return s+L(x,y+49,x+w*d[0],y+49,{col:'blue',sw:10,...entry(stroke(step,.95,'blue',10))})+
    L(x+w*d[0]+8,y+49,x+w,y+49,{col:'orange',sw:10,...entry(stroke(step,1.16,'orange',10))});
}
function expectationFrame() {
  return estimates.map((_,i)=>sampleTag(i,475,lift(-392))).join('')+
    averageRow(p,nowLabel,205,0)+
    mid(600,333,'Eₚ [u] = Σ q = '+number(average(p,u))+'    ·    Eₚ [k] = KL(p ‖ q)',28,'green-ink',rise(0,1.47))+
    averageRow(old,oldLabel,429,1);
}
function term(y,o={}) {
  return tile(810,y,392,'− β KL(p ‖ q)','orange',o);
}
function policy(y,o={}) {
  return tile(356,y,416,"Clipped policy term",'blue',o);
}
function penaltyFrame() {
  return G(averageRow(p,nowLabel,205),lift(-132))+
    tile(335,240,350,"Group rewards",'green',rise(0,.7))+
    tile(810,240,392,"Reference policy",'orange',rise(0,1.1))+
    AR(335,285,335,405,stroke(1,.05,'green',3))+
    mid(210,354,"Advantage",23,'green-ink',rise(1,.29))+
    AR(810,285,810,405,stroke(1,.16,'orange',3))+
    policy(456,pop(1,.72))+term(456,pop(1,.94))+
    mid(83,465,'max',25,'ink2',rise(1,.8));
}
function dapoFrame() {
  return policy(456,lift(-351))+term(456,{...lift(-351),x:1})+
    mid(810,116,"No reference KL",29,'orange-ink',rise(1,.22))+
    tile(204,300,224,"Problem",'tile',rise(0,.65))+
    Array.from({length:8},(_,i)=>B(352+53*i,277,44,46,'',{k:'blue',r:7,...pop(0,.94+i*.12)})).join('')+
    AR(793,300,876,300,stroke(0,1.78,'green',3))+
    tile(1010,300,227,"Check answer",'green',pop(0,2.3))+
    mid(560,374,"Long reasoning",23,'ink2',rise(0,1.84))+
    ratioRule(476,rise(1,.63));
}
function ratioRule(y,o={}) {
  return tile(600,y,554,"r = p(token) / p<tspan baseline-shift='sub' font-size='70%'>old</tspan>(token)",'blue',{...o,raw:true});
}
function gspoFrame() {
  return ratioRule(476,lift(-395))+
    ['r₁','r₂','…','r(T)'].map((v,i)=>tile(273+218*i,196,123,v,'tile',pop(0,.64+i*.13))+
      P('M'+(273+218*i)+' 240 Q'+(273+218*i)+' 278 600 292',stroke(0,1.18+i*.12,'blue',2))).join('')+
    tile(600,344,770,'GSPO    ·    clip( exp( Σ ln rᵢ / T ) )','blue',pop(0,1.9))+
    mid(600,477,"KL omitted from the equations for brevity",30,'orange-ink',rise(1));
}
function answerFrame() {
  return distribution(p,nowLabel,79,rise(0))+
    distribution(fresh,oldLabel,175,rise(0,.34))+
    L(split(p),115,split(fresh),137,stroke(0,.54,'green',4))+
    mid(599,274,'r(A) = '+p[0]+' / '+fresh[0]+' = '+reset,32,'blue-ink',rise(0,.81))+
    distribution(q,refLabel,366,rise(1))+
    P('M'+split(q)+' 407v14H'+split(p)+'v-14',stroke(1,.38,'orange',4))+
    exactTag(494,pop(1,.93));
}

scene({
  id: "start", act: 0, title: "Why does GRPO use a reference policy as well as an old policy?",
  steps: [
    "Why does GRPO use a reference policy as well as an old policy?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "policies", act: 0, title: "The sampler and the reference have different jobs",
  steps: [
    "The old policy is the copy of the weights that sampled this batch during rollout; each weight sync replaces it. Suppose only two tokens, A and B, can follow a prefix, so one number describes each policy. The old policy gives A probability 0.6 and B the rest.",
    "The reference is a separate copy, often the model training started from. It generates nothing and stays fixed during these updates; only the loss reads it. It gives A probability 0.5, the behavior we might want to stay close to."
  ],
  svg() { return policiesFrame(); }
});

scene({
  cont: true, id: "refresh", act: 0, title: "Refreshing the old policy can hide accumulated drift",
  steps: [
    "Now the current policy gives A probability 0.8. Its ratio to the old policy is about 1.33.",
    "Sample a fresh batch with the current policy. The old policy catches up, so the ratio resets to 1. The gap to the reference remains."
  ],
  svg() { return refreshFrame(); }
});

scene({
  cont: true, id: "exact", act: 1, title: "KL averages log ratios under the current policy",
  steps: [
    "Measure that gap at this prefix. For each token take the natural log of its current probability divided by its reference probability.",
    "Weight those log ratios by the current probabilities. One contribution is negative, yet their sum, the exact KL, is about 0.193 nats."
  ],
  svg() { return exactFrame(); }
});

scene({
  cont: true, id: "sample", act: 1, title: "One sampled token gives an estimate",
  steps: [
    "Instead of summing over the vocabulary, DeepSeekMath uses a sample estimate. Call the reference probability divided by the current probability u. Notice the order flipped.",
    "Subtract its natural log and then subtract 1. Sampling A gives about 0.095. Sampling B gives about 0.584."
  ],
  svg() { return sampleFrame(); }
});

scene({
  cont: true, id: "expectation", act: 1, title: "The sampling distribution determines the expectation",
  steps: [
    "Average those estimates using the current probabilities. Both tokens have positive probability under both policies. The extra ratio term averages to 1, so we recover the exact KL.",
    "Reuse the earlier batch instead, where A had probability 0.6. The uncorrected estimate now averages about 0.290. With stale samples the equality can fail."
  ],
  svg() { return expectationFrame(); }
});

scene({
  cont: true, id: "penalty", act: 2, title: "GRPO charges for drift separately from reward",
  steps: [
    "Why charge for this gap? A reward can miss behavior worth keeping. A policy can earn more while moving away from that behavior.",
    "DeepSeekMath’s GRPO subtracts a weighted reference KL from its policy objective. The group scores still determine advantage. The penalty separately discourages drift."
  ],
  svg() { return penaltyFrame(); }
});

scene({
  cont: true, id: "dapo", act: 2, title: "DAPO allows more drift for long reasoning",
  steps: [
    "That penalty can also discourage useful changes. DAPO trains for long reasoning with answers a rule can check.",
    "The authors expected substantial changes from the initial model and removed the reference KL. They kept clipping against the sampling policy."
  ],
  svg() { return dapoFrame(); }
});

scene({
  cont: true, id: "gspo", act: 2, title: "GSPO changes the unit of clipping",
  steps: [
    "GSPO changes what gets clipped. It takes the geometric mean of the token ratios against the old policy and clips at the response level.",
    "The paper explicitly omits KL regularization from the formulas for brevity. That tells us nothing about whether a particular run used it."
  ],
  svg() { return gspoFrame(); }
});

scene({
  id: "answer", act: 2, title: "The old policy tracks a batch, the reference tracks drift",
  steps: [
    "The old policy tells us how likely a sampled token was when we collected it. After a refresh its ratio can be 1.",
    "Whether to penalize drift depends on the task. Measuring it takes the reference: its KL shows how far the current distribution has moved, across every batch, from the behavior we chose to preserve."
  ],
  svg() { return answerFrame(); }
});

if([p,q,old].some(d=>d.length!==2||d.some(x=>x<=0)||d[0]+d[1]!==1)||
   Math.abs(exact-onPolicy)>1e-12||Math.abs(average(p,u)-1)>1e-12||
   Math.abs(offPolicy-exact)<.01||reset!==1||logRatios[1]>=0) throw Error('distribution');
const narrated={
  policies:[[old[0]],[q[0]]],refresh:[[p[0],number(ratio)],[reset]],
  exact:[[],[number(exact,3)]],sample:[[],[1,...estimates.map(x=>number(x,3))]],
  expectation:[[number(average(p,u))],[old[0],number(offPolicy,3)]],answer:[[reset]]
};
for(const sc of SCENES) {
  const vals = sc.steps.map(line=>(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number));
  const expected = sc.steps.map((_,i)=>(narrated[sc.id]||[])[i]||[]);
  if(JSON.stringify(vals)!==JSON.stringify(expected)) throw Error('narration '+sc.id);
}

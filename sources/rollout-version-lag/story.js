/* ---------- the story ---------- */
const ACTS = ["Sampling and training", "The version limit", "The answer"];
const RAIL = ["Rollouts", "Limit", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* The sampler keeps one snapshot. Trainer versions advance on their own schedule. */
const sampleV = 7, limits = [1, 2];
const runs = ['A', 'B'].map((name,i) => {
  const picked = sampleV + i + 1;
  return {name, picked, lag:picked-sampleV, y:275+i*152};
});
const v = n => 'v' + n;
const vx = n => 332 + 298*(n-sampleV);
const mid = (x,y,label,o={}) => T(x,y,label,{a:"middle",size:24,w:600,...o});
const version = (n,o={}) => B(vx(n)-60,78,120,70,v(n),{f:"mono",k:"solid-blue",size:34,...o});
function advance(i,o={}) {
  const n = runs[i].picked;
  return AR(vx(n-1)+70,113,vx(n)-70,113,{col:"blue",sw:4,...o}) +
    version(n,o.s==null?o:{...o,d:(o.d||0)+0.7,fx:"pop"});
}
function track(r) {
  return mid(116,r.y+12,r.name,{f:"disp",size:40,w:800}) +
    B(260,r.y-34,144,68,v(sampleV),{k:"blue",size:28,f:"mono"}) +
    L(428,r.y,1076,r.y,{sw:2,dash:true});
}
function board() {
  return mid(116,121,"Trainer") + version(sampleV) + runs.map(track).join('');
}
function eventAt(r,x,msg,col,o={}) {
  return B(x-102,r.y-32,204,64,msg,{size:23,k:col,r:32,...o});
}
function picked(i,o={}) {
  const r=runs[i], x=vx(r.picked);
  return L(x,155,x,r.y-40,{col:"blue",dash:true,...o}) +
    L(418,r.y,x-106,r.y,{col:"blue",sw:5,...o}) +
    eventAt(r,x,"Selected","blue",{...o,d:(o.d||0)+0.5});
}
function wait(o={}) {
  const x=vx(runs[0].picked), y=runs[1].y;
  return eventAt(runs[1],x,"Waiting","orange",o) +
    G(G(cycle(x+72,y,13,"orange",2),{c:"spin"}),o);
}
function lagLabel() {
  return mid(600,109,"Version lag",{f:"disp",size:38,w:750}) +
    mid(455,171,"at selection",{col:"blue-ink"}) + mid(600,171,"−") + mid(745,171,"at sampling",{col:"blue-ink"});
}
function receipt(r) {
  return B(132,r.y-52,936,104,"",{r:22}) + mid(202,r.y+12,r.name,{f:"disp",size:38,w:800}) +
    mid(455,r.y+14,String(r.picked),{size:40,f:"mono",col:"blue-ink"}) +
    mid(600,r.y+12,"−",{size:36}) + mid(745,r.y+14,String(sampleV),{size:40,f:"mono",col:"blue-ink"}) +
    mid(850,r.y+12,"=",{size:36}) + B(916,r.y-37,106,74,String(r.lag),{k:"blue",size:40,f:"mono"});
}
const receipts = () => runs.map(receipt).join('');
const bound = n => "Lag ≤ "+n;
const gate = (n,o={}) => B(406,66,388,78,bound(n),{size:34,k:"amber",r:39,...o});
const allowed = (r,n) => r.lag<=n;
const passList = n => runs.filter(r=>allowed(r,n)).map(r=>r.name).join(" + ");
function status(r,n,o={}) {
  const ok=allowed(r,n);
  return G(B(871,r.y-42,244,84,ok?"Pass":"Reject",{k:ok?"green":"red",size:29}) +
    badge(906,r.y,19,ok?"ok":"bad"),o);
}
function reduced() {
  return runs.map(r=>B(90,r.y-42,142,84,r.name,{k:"card",size:30}) +
    B(253,r.y-42,192,84,"Lag "+"= "+r.lag,{k:"blue",size:27})).join('');
}

scene({
  id: "start", act: 0, title: "How can two rollouts from the same policy have different version lags?",
  steps: [
    "How can two rollouts from the same policy have different version lags?"
  ],
  svg() {
    const title = T(82, 185, ["How can two rollouts", "from the same policy have", "different version lags?"], {f:"disp", size:61, w:750, lh:1.16, s:0, fx:"rise"});
    const button = B(82, 452, 240, 60, "Play the story", {k:"solid-blue", r:30, size:20, a:"start", pad:58}) +
      `<path d="M108 470v24l20-12z" class="c-paper"/>`;
    return title + G(button, {s:0, d:0.5, act:"play", c:"cta"});
  }
});

scene({
  id: "pin", act: 0, title: "Both rollouts keep the same sampling policy",
  steps: [
    "Rollouts finish at different times, and the trainer doesn't wait for any of them. To see what that does, follow two rollouts from an agent with only two actions, answering directly or calling a tool. The trainer's current policy is v7, and it gives each action a probability.",
    "Rollouts A and B each take a copy of v7 when they start, and they keep sampling with it to the end, however far the trainer moves on."
  ],
  svg() {
    let s = mid(116,121,"Trainer",{s:0}) + version(sampleV,{s:0,fx:"pop"});
    const x = vx(sampleV);
    ["Answer","Tool call"].forEach((msg,i)=>{
      s+=ARC([x+64,113,590,113,580,74+104*i,735,74+104*i],{s:0,d:0.3,col:"blue",x:1}) +
        B(744,42+i*104,270,64,msg,{k:"blue",s:0,x:1,d:0.9});
    });
    runs.forEach((r,i)=>{
      s+=G(track(r),{s:1,fx:"rise",d:0.3*i}) + eventAt(r,630,"Sampling","panel",{s:1,d:0.45+i*0.3});
    });
    return s + mid(x,205,"Pinned",{col:"blue-ink",s:1,d:0.7});
  }
});

scene({
  cont: true, id: "fork", act: 0, title: "A finishes while B waits for a tool",
  steps: [
    "Even with the same policy, the two can sample different actions. A answers directly, while B calls a tool.",
    "While B waits for the result, the trainer updates on other data and reaches v8."
  ],
  svg() {
    let s=board();
    runs.forEach(r=>{s+=eventAt(r,630,"Sampling","panel",{x:0});});
    return s + eventAt(runs[0],630,"Ready","green",{s:0,d:0.4,fx:"pop"}) +
      eventAt(runs[1],630,"Tool call","orange",{s:0,d:0.7,x:1,fx:"pop"}) +
      wait({s:1}) + advance(0,{s:1,d:0.4});
  }
});

scene({
  cont: true, id: "select", act: 0, title: "The trainer selects the rollouts at different versions",
  steps: [
    "At v8 the trainer picks A and gets ready to check whether it can learn from it. The version at that moment goes into the log, because a later check needs it.",
    "Meanwhile the trainer moves on again and reaches v9, and B is still waiting.",
    "Then the tool returns. B finishes with the v7 policy it pinned at the start, and the trainer selects it at v9."
  ],
  svg() {
    return board()+advance(0)+eventAt(runs[0],630,"Ready","green",{x:0})+
      wait({x:2})+picked(0,{s:0,d:0.25})+advance(1,{s:1})+picked(1,{s:2,d:0.5});
  }
});

scene({
  cont: true, id: "lag", act: 1, title: "Version lag is the gap at selection",
  steps: [
    "For each selection, take the trainer's version at that moment and subtract the version the rollout sampled with. The difference is called the version lag.",
    "For A, 8 minus 7 gives a lag of 1.",
    "For B, 9 minus 7 gives a lag of 2. Its wait added to the lag only because the trainer kept updating in the meantime."
  ],
  svg() {
    let s=G(board()+advance(0)+advance(1)+picked(0)+picked(1),{x:1,m:0,my:54,md:0.3});
    s+=mid(600,78,"Version lag",{s:0,d:0.8,x:1,size:38,f:"disp",w:750})+G(lagLabel(),{s:1});
    runs.forEach((r,i)=>{s+=G(receipt(r),{s:i+1,fx:"rise",d:0.4});});
    return s;
  }
});

scene({
  cont: true, id: "limit", act: 1, title: "A limit of one admits only A",
  steps: [
    "Now say you allow a lag of at most 1. A sits right at the limit, so it passes.",
    "B is over the limit, so this check rejects it."
  ],
  svg() {
    let s=G(lagLabel(),{x:0})+gate(limits[0],{s:0,d:0.4,fx:"pop"});
    s+=G(receipts(),{m:0,mx:-125,ms:0.73,md:0.25,x:0,xd:0.6});
    s+=G(reduced(),{s:0,d:0.95});
    runs.forEach((r,i)=>{
      s+=status(r,limits[0],{s:i,d:i?1.1:2.05,fx:"pop"});
      s+=AR(481,r.y,848,r.y,{s:i,col:i?"red":"green",sw:4,d:i?0.3:1.25});
    });
    return s;
  }
});

scene({
  cont: true, id: "replay", act: 1, title: "The same selections pass a wider limit",
  steps: [
    "Keep the same selection records and raise the limit to 2.",
    "Now B passes as well as A, and neither rollout changed. Only the rule did."
  ],
  svg() {
    let s=reduced()+gate(limits[0],{x:0})+gate(limits[1],{s:0,d:0.45,fx:"pop"});
    runs.forEach((r,i)=>{
      if(!i) s+=status(r,limits[0])+AR(481,r.y,848,r.y,{col:"green",sw:4});
      else s+=status(r,limits[0],{x:0})+
        B(871,r.y-42,244,84,"?",{k:"panel",size:33,s:0,d:0.5,x:1})+
        AR(481,r.y,848,r.y,{col:"line2",dash:true,sw:3,s:0,x:1});
      if(i) s+=AR(481,r.y,848,r.y,{s:1,col:"green",sw:4,d:0.3})+status(r,limits[1],{s:1,d:1,fx:"pop"});
    });
    return s;
  }
});

scene({
  cont: true, id: "distance", act: 1, title: "A version gap leaves the probability change unknown",
  steps: [
    "B passed. Now go back to the prompt where B called the tool. How likely was that call under v7, and how likely is it under v9?",
    "The version numbers can't tell you either probability, because a single update can move them a little or a lot.",
    "So whether the trainer can learn from B depends on what its algorithm requires of data that an older policy sampled."
  ],
  svg() {
    let s=G(gate(limits[1])+reduced()+runs.map(r=>AR(481,r.y,848,r.y,{col:"green",sw:4})+status(r,limits[1])).join(''),{m:0,md:0.3,mx:-363,my:0,ms:0.33});
    s+=mid(240,176,"Version check",{s:0,d:1.1});
    s+=mid(814,103,"Chance of a tool call",{s:0,d:1.1,size:30})+mid(814,148,"Same prompt",{s:0,d:1.3,col:"ink2"});
    [sampleV,runs[1].picked].forEach((n,i)=>{
      const x=671+i*284;
      s+=B(x-115,194,230,134,v(n),{sub:"?",size:30,ss:45,k:"blue",s:0,d:1.4+i*0.4,fx:"rise"});
    });
    s+=mid(814,273,"→",{size:34,s:0,d:1.8})+mid(814,395,"Change in probability"+"  ?",{s:1,fx:"pop",col:"orange-ink"});
    return s+B(505,454,620,76,"What the algorithm requires"+"  ?",{k:"amber",s:2,fx:"rise",size:27});
  }
});

scene({
  id: "takeaways", act: 2, title: "The trainer moved ahead while B waited",
  steps: [
    "So the two rollouts lag differently because the trainer moved ahead between the two selections, even though both of them sampled with v7.",
    "With a limit of 1 only A passes, and with a limit of 2 both do.",
    "Passing only means the gap is allowed, and whether the algorithm can learn from B is a separate check. And B lags more for one reason only. The trainer picked it later."
  ],
  svg() {
    let s="";
    const rows=[
      ["Different selection times","Same sampling version"+"  ·  "+v(sampleV)],
      ["Apply the chosen limit",limits.map(n=>bound(n)+" → "+passList(n)).join("       ")],
      ["Check the learning rule","Version numbers can't show how far the action probabilities moved."]
    ];
    rows.forEach(([title,sub],i)=>{
      const y=115+i*164;
      const icon=i===0?runs.map((r,j)=>mid(181,y-9+j*41,r.name+" → "+v(r.picked),{size:24,col:"blue-ink",f:"mono"})).join(''):
        i===1?badge(153,y,20,"ok")+badge(209,y,20,"bad"):G(warn(181,y,58,"amber"));
      s+=G(B(78,y-61,1044,130,"",{r:20})+icon+T(301,y-5,title,{f:"disp",size:30,w:750})+T(301,y+36,sub,{size:21,col:"ink2"}),{s:i,fx:"rise"});
    });
    return s;
  }
});

(function checkNarration(){
  const [a,b]=runs, [lo,hi]=limits;
  const expected={
    pin:[[sampleV],[sampleV]],fork:[[],[a.picked]],select:[[a.picked],[b.picked],[sampleV,b.picked]],
    lag:[[],[a.picked,sampleV,a.lag],[b.picked,sampleV,b.lag]],limit:[[lo],[]],replay:[[hi],[]],
    distance:[[sampleV,b.picked],[],[]],takeaways:[[sampleV],[lo,hi],[]]
  };
  for (const sc of SCENES) sc.steps.forEach((line,k)=>{
    const nums=(line.match(/\d+/g)||[]).map(Number);
    if(sc.id==='start' && (!/two rollouts|两条 rollout/.test(line) || runs.length!==2)) throw new Error('rollout count');
    if (String(nums)!==String(expected[sc.id]?.[k]||[])) throw new Error('number mismatch '+sc.id+k);
  });
  if(limits.map(n=>runs.filter(r=>allowed(r,n)).length).join()!=='1,2') throw new Error('gate changed');
})();

/* ---------- the story ---------- */
const ACTS = ["The missing receipt", "Eligibility for training", "Usable rollouts"];
const RAIL = ["Retry", "Evidence", "Rate"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// A toy service stores one (caller, action key) → (payload, receipt) entry per booking.
// Different rollouts use different keys. C's retry conflicts, so its record is quarantined.
const selectedAt = 10, limit = 2, seconds = 10, success = 1, miss = 0;
const runs = [
  {id:'A', behavior:8, calls:['window','window']},
  {id:'B', behavior:9, calls:['window']},
  {id:'C', behavior:8, calls:['window','aisle']},
  {id:'D', behavior:7, calls:['window']}
].map(r => {
  const lag = selectedAt - r.behavior, verified = r.calls.every(c => c === r.calls[0]);
  return {...r, lag, verified, accepted: verified && lag >= 0 && lag <= limit};
});
const chosen = runs[0], attempts = runs.reduce((n,r) => n + r.calls.length, 0);
const kept = runs.filter(r=>r.accepted).length, rate = kept / seconds;
const score = chosen.calls[0] === 'window' ? success : miss;
const v = n => 'v' + n;
const ct = (x, y, t, o={}) => T(x,y,t,{a:"middle",size:25,w:650,...o});
const pill = (x, y, w, t, k, o={}) => B(x-w/2,y-27,w,54,t,{k,r:27,size:23,...o});
const sub = (x, y, t, o={}) => ct(x,y,t,{size:21,col:'ink2',w:550,...o});
function chair(x,y,col) {
  let s = B(x-29,y-34,58,51,"",{k:col,r:13});
  s+=B(x-29,y+10,58,18,"",{k:col,r:5});
  for(const d of [-1,1]) s+=B(x+32*d-6,y-12,12,35,"",{k:col,r:5});
  return s;
}
function seats(booked=false, live=false) {
  let s=B(812,109,316,288,"",{r:30}) + ct(970,157,"Booking tool",{size:26});
  s+=L(1068,194,1068,301,{sw:4,col:'blue'}) + L(1078,208,1078,287,{sw:4,col:'blue'});
  const label=ok=>chair(1003,250,ok?"green":"blue")+
    (ok?badge(1003,241,18,"ok"):"")+pill(970,342,230,ok?"Booked":"Window",ok?"green":"blue");
  s+=chair(893,250,"card");
  return s+(live?G(label(false),{x:0,xd:.32})+G(label(true),{s:0,d:.5}):label(booked));
}
function worker() {
  return B(72,109,302,288,"",{r:30}) + ct(223,157,"Rollout A",{size:26}) +
    G(circ(223,240,55,{col:'blue-soft'})+B(177,210,92,60,"",{k:"blue",r:24})+
    circ(206,236,6,{col:'blue'})+circ(240,236,6,{col:'blue'})+
    L(215,252,231,252,{sw:4,col:'blue'})+L(223,210,223,192,{sw:4,col:'blue'})+
    circ(223,187,7,{col:'blue'})) + pill(223,342,230,"Policy "+v(chosen.behavior),"blue");
}
function outward(o={}) {
  return G(AR(395,236,785,236,{col:'blue',fx:"",sw:4}) +
    pill(588,174,252,"K   ·   Window","blue"),o);
}
function receipt(x,y,o={}) {
  const ticket = B(x-153,y-40,306,80,"",{k:"green",r:10})+
    L(x-78,y-34,x-78,y+34,{col:'green',sw:2,dash:true})+badge(x-116,y,22,"ok")+
    ct(x+36,y-3,"Receipt   K",{size:22,col:'green-ink'})+
    sub(x+36,y+23,"Window",{size:19,col:'green-ink'});
  return G(ticket,o);
}
function reward(o={}) {
  return G(B(838,389,260,115,"+"+score,{k:"green",size:42,sub:"Reward · A",ss:23}),o);
}
function lagBox(o={}) {
  return G(B(334,422,532,87,selectedAt+"  −  "+chosen.behavior+"  =  "+chosen.lag,{k:"blue",size:36,sub:"Version lag · A",ss:21}),o);
}
const xs = i=>186+276*i;
function checks(i,o={}) {
  const r=runs[i],k=r.accepted?"green":r.verified?"orange":"red";
  return G(B(xs(i)-119,284,238,126,"",{k,r:17})+
    ct(xs(i)-23,334,r.id+"   ·   "+v(r.behavior),{size:28,col:k+'-ink'})+
    badge(xs(i)+80,325,17,r.accepted?"ok":"bad")+
    sub(xs(i),378,r.verified?"Lag  "+r.lag:"Key conflict",{size:24,col:k+'-ink'}),o);
}

scene({
  id: "start", act: 0, title: "Can a rollout survive a tool timeout?",
  steps: [
    "Can a rollout survive a tool timeout?"
  ],
  svg() {
    return T(78,214,["Can a rollout survive","a tool timeout?"],{f:'disp',size:68,w:750,lh:1.17,s:0,fx:'rise'})+
      T(82,386,"Infra 201 · post-training",{size:19,f:'mono',col:'ink3',ls:1,s:0,d:.3})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        '<path d="M104 474v24l20-12z" class="c-paper"/>',{s:0,d:.5,act:"play",c:"cta"});
  }
});

scene({
  id: "seat", act: 0, title: "The agent chooses a booking action",
  steps: [
    "A tool action changes something outside the model, so doing it twice can be a real mistake. Take an agent that's learning, in a simulator, to book a window seat. Each run through the task is one rollout.",
    "In rollout A, policy version 8 picks the seat. The worker saves the input, the action and the action's log probability under that version, because training will need all three.",
    "It also gives the action a unique key, K, and sends the key along with the seat request to the booking tool."
  ],
  svg() {
    return G(B(99,189,463,121,"A window seat, please.",{k:"card",size:30,sub:"Simulated request"})+
      AR(586,249,770,249,{col:'blue',fx:"",sw:3}),{s:0,x:1,fx:'rise'})+
      G(seats(),{s:0,fx:'rise'})+G(worker(),{s:1,d:.3,fx:'rise'})+
      G(B(66,450,312,60,"Input  ·  action  ·  log p",{size:21,k:"panel"}),{s:1,d:.5,fx:'rise'})+
      outward({s:2,fx:'grow-x'})+
      G(circ(400,236,10,{col:'blue'}),{s:2,m:2,mx:375,md:.3,x:3});
  }
});

scene({
  cont: true, id: "lost", act: 0, title: "The seat is booked before the reply disappears",
  steps: [
    "The tool books the seat, and in the same transaction it saves the key, the request and the receipt, so either all of it is stored or none of it is.",
    "Now the reply gets lost on its way back. The worker times out without knowing whether the booking went through.",
    "If it scored the timeout as a failed booking, it would punish an action that worked."
  ],
  svg() {
    return worker()+outward()+seats(false,true)+
      B(668,452,458,62,"K  +  request  +  receipt  +  seat",{k:"green",s:0,d:.9,size:23,fx:"rise"})+
      AR(785,331,605,331,{s:1,col:'green',sw:4,dur:.55})+
      L(551,331,392,331,{s:1,col:'line2',dash:true,d:.62,sw:4})+
      XX(578,331,39,"red",{s:1,sw:6,fx:"pop",d:.45})+
      sub(577,395,"Reply lost",{s:1,col:'red-ink',d:.6})+
      G(cycle(128,484,24,'orange')+ct(253,493,"Timeout",{col:'orange-ink'}),{s:1,d:.9,fx:'rise'})+
      ct(492,498,"Reward ?",{s:2,size:33,col:'red-ink',fx:'pop'});
  }
});

scene({
  cont: true, id: "retry", act: 0, title: "The same key and request recover the receipt",
  steps: [
    "So the worker retries, sending the exact saved request with the same key K, from the same account, while the tool still keeps its record of K.",
    "The tool finds K, sees that the request matches, and returns the saved receipt instead of booking a second seat. A request you can repeat without doing the action twice is called idempotent.",
    "A retry that keeps K but asks for a different seat gets refused, because the key no longer names one action. And if the outcome can't be verified at all, keep the rollout out of training."
  ],
  svg() {
    return worker()+seats(true)+outward()+
      G(cycle(437,167,20,'blue')+ct(592,103,"Retry",{col:'blue-ink'}),{s:0,fx:'rise'})+
      G(circ(400,236,10,{col:'blue'}),{s:0,m:0,mx:375,md:.5})+
      AR(787,325,392,325,{s:1,d:.2,col:'green',sw:4})+
      receipt(589,325,{s:1,d:.85,fx:'pop'})+
      G(pill(223,482,244,"K   ·   Aisle","red")+
        AR(368,482,538,482,{fx:"",sw:3,col:'red'})+XX(574,482,33,"red",{sw:6})+
        T(618,491,"Changed request · hold",{size:25,w:620,col:'red-ink'}),{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "reward", act: 1, title: "One action earns one reproducible reward",
  steps: [
    "The recovered receipt shows which seat was booked. The scoring rule here gives 1 point for a confirmed window seat and 0 for a verified miss.",
    "The send and the retry are one action, K. Store the receipt with the version of the scoring rule, so that scoring it again later gives the same reward.",
    "So this rollout gets a single training record for action K, and replaying the receipt always gives a reward of 1."
  ],
  svg() {
    return receipt(589,325,{m:0,mx:-365,my:-175,md:.24})+
      AR(404,150,535,150,{s:0,d:.85,col:'green',sw:3})+
      B(560,104,535,92,"Window seat   +"+success+"      /      "+"Miss   "+miss,{s:0,d:1.2,k:"panel",size:25,sub:"Scoring rule"})+
      G(B(90,296,235,66,"K   ·   Send",{k:"blue",size:22})+
        B(90,437,235,66,"K   ·   Retry",{k:"blue",size:22})+
        ARC([342,329,407,329,402,398,460,398],{fx:"",sw:3,col:'blue'})+
        ARC([342,470,407,470,402,398,460,398],{fx:"",sw:3,col:'blue'}),{s:1,fx:'rise'})+
      B(475,330,250,136,"A   ·   K",{size:31,k:"card",s:1,d:.6,sub:["Receipt","Rule version"],ss:19,fx:'pop'})+
      AR(739,402,824,432,{s:2,col:'green',sw:4})+reward({s:2,d:.7,fx:'pop'});
  }
});

scene({
  cont: true, id: "policy", act: 1, title: "A retry does not resample the action",
  steps: [
    "That reward belongs to the decision made by version 8. But while the worker waited on the tool, the learner moved on to version 10.",
    "The retry resent a saved request and sampled nothing new. So labeling the action with version 10 would hide the delay and attach the wrong log probability.",
    "When the learner picks the rollout, it subtracts the version that sampled it from its own, which gives a lag of 2 updates."
  ],
  svg() {
    let s=reward({m:0,mx:-766,my:-312,md:.22});
    const x = i=>460+286*i;
    for(let i=0;i<=chosen.lag;i++){
      if(i) s+=AR(x(i-1)+83,132,x(i)-86,132,{s:0,d:1+i*.3,col:'ink3',sw:3});
      s+=G(pill(x(i),132,150,v(chosen.behavior+i),i?"panel":"blue")+
        sub(x(i),204,i===0?"Sampled":i===chosen.lag?"Learner":""),{s:0,d:.9+i*.4,fx:'rise'});
    }
    return s+G(pill(x(0),308,202,"K  ·  log p","blue")+
      AR(x(0),269,x(0),220,{col:'blue',sw:3,fx:""})+
      L(x(0)+130,308,x(chosen.lag)-140,308,{col:'line2',sw:3,dash:true})+
      pill(x(chosen.lag),308,188,"Retry K","panel")+
      XX(x(chosen.lag),247,33,"red",{sw:5}),{s:1,fx:'rise'})+
      lagBox({s:2,fx:'pop'});
  }
});

scene({
  cont: true, id: "gate", act: 1, title: "Verify the outcome and then apply a lag limit",
  steps: [
    "Say this learner accepts verified records up to 2 updates old. That cutoff is a design choice, and another training rule might allow more.",
    "A makes it with exactly that lag. B has a clean receipt and a lag of 1. C is held back, because its retry changed the seat.",
    "D has a valid receipt, but its lag is 3, so even a confirmed booking can arrive too late to train on."
  ],
  svg() {
    let s=lagBox({m:0,my:-344,md:.25})+
      ct(600,232,"Verified   ·   lag ≤ "+limit,{s:0,d:.95,size:29,fx:'rise'});
    runs.forEach((r,i)=>s+=checks(i,{s:i===runs.length-1?2:1,d:i===runs.length-1?.1:i*.4,fx:'rise'}));
    return s+ct(600,508,"Learner   "+v(selectedAt),{s:0,d:1.3,col:'ink2'});
  }
});

scene({
  cont: true, id: "throughput", act: 2, title: "Count usable rollouts per second",
  steps: [
    "Those four rollouts were all reviewed within a 10 second window. Counting the retries on A and C, they sent 6 requests.",
    "But count rollouts rather than requests, and each one once. C's requests conflict and D is too old, which leaves 2 for training.",
    "That's 0.2 usable rollouts per second. If you add workers, watch this rate along with the spread of version lags, since faster sampling doesn't help if the rollouts arrive too old."
  ],
  svg() {
    let s="";
    runs.forEach((r,i)=>{
      s+=checks(i);
      for(let c=0;c<r.calls.length;c++){
        const px=xs(i)+(c-(r.calls.length-1)/2)*92;
        s+=B(px-36,150,72,52,r.id,{k:c?"orange":"blue",size:23,s:0,d:.3+i*.18+c*.15,fx:'pop'});
        s+=AR(px,213,xs(i),269,{sw:2.5,col:c?"orange":"blue",s:1,d:.16*i});
      }
      if(r.accepted)s+=CK(xs(i),452,29,"green",{s:1,d:1,sw:5,fx:'pop'});
    });
    return s+ct(600,98,attempts+" calls in "+seconds+" s",{s:0,size:31,fx:'rise'})+
      ct(600,515,kept+"  ÷  "+seconds+"  =  "+rate+" rollouts/s",{s:2,fx:'rise',f:'disp',size:39,col:'green-ink',w:730});
  }
});

scene({
  id: "answer", act: 2, title: "A verified retry can still supply a training example",
  steps: [
    "So yes, a rollout can survive a timeout, as long as the worker recovers the original result with the same action key. If it can't, hold the rollout back.",
    "Score the action once, from the saved receipt, and keep the version of the policy that chose it.",
    "When the learner picks rollouts, apply its limit on lag, and measure how many distinct rollouts per second pass every check. A rollout that hit a timeout trains only if its outcome is verified and its policy is recent enough."
  ],
  svg() {
    const rows=[
      [receipt(230,135),"Recover the confirmed outcome","Same account, key and request"],
      [reward({m:1,mx:-738,my:-143,md:0}),"Score each action once","Keep the receipt and the original policy"],
      [pill(230,468,270,rate+" rollouts/s","blue"),"Check lag at selection","Count distinct, usable rollouts"]
    ];
    return rows.map(([icon,title,detail],i)=>{
      const y=135+i*166;
      return G(icon+T(438,y-4,title,{size:32,w:740,f:'disp'})+T(438,y+39,detail,{size:24,col:'ink2'}),{s:i,fx:'rise'});
    }).join("");
  }
});

// Numeric assertions run against both languages and the overview's embedded copy.
(() => {
  const expected={
    start:[[]], seat:[[],[chosen.behavior],[]], lost:[[],[],[]], retry:[[],[],[]],
    reward:[[success,miss],[],[score]], policy:[[chosen.behavior,selectedAt],[selectedAt],[chosen.lag]],
    gate:[[limit],[runs[1].lag],[runs[3].lag]],
    throughput:[[seconds,attempts],[kept],[rate]], answer:[[],[],[]]
  };
  if (chosen.calls.length!==2 || runs.length!==4 || !chosen.accepted || chosen.lag!==limit) throw Error('fixture');
  for (const sc of SCENES) sc.steps.forEach((t,i)=>{
    const nums=(t.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(nums)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+nums);
  });
})();

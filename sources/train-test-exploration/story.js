/* ---------- the story ---------- */
const ACTS = ["A policy in a maze", "Training", "Inference", "Limits"];
const RAIL = ["Maze", "Train", "Test", "Limits"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter() { return ""; }
// Shared stage conventions. A carried drawing has no entrance animation.
const label = (x,y,t,size=27,col="ink",o={}) => T(x,y,String(t),{size,col,a:"middle",w:640,...o});
const reveal = (s,d=.55,fx="rise") => ({s,d,fx});
const lift = my => ({m:0,my,md:.08});
const pc = v => Math.round(100*v)+"%";
const strip = (x,y,w,h,col,o={}) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+Math.min(6,w/2,h/2)+'"'+at(o,"c-"+col)+'/>';
const arrow = (x,y,u,v,s,d=.6,col="blue") => AR(x,y,u,v,{s,d,col,sw:3,hs:15});

// Routes through a toy maze, with one exact simulator. C reaches the exit.
// The updated probabilities are an illustrative input, not a measured training result.
const roads=["A","B","C","D"], finish=2, trap=1;
const reward=i=>Number(i===finish), prior=roads.map(()=>1/roads.length);
const success=.4, updated=roads.map((_,i)=>i===finish?success:(1-success)/(roads.length-1));
const attempts=[0,2,1,1], k=attempts.length, p=prior[finish], miss=1-p;
const pass=1-miss**k, rounded=v=>Math.round(v*100);
const trial=[finish,trap], pathY=i=>136+102*i, slot=j=>282+212*j;
const strokes=[
  "M193 136H289V102H370V136H489",
  "M193 238H272V204H402V246H529V299",
  "M193 340H295V303H375V340H583",
  "M193 442H282V409H391V462H482"
];
function trace(i,step,d=0,col="blue"){
  return P(strokes[i],{s:step,d,col,sw:8,fx:"draw",dur:1.2});
}
function mapBoard(){
  const walls=["M135 181H232","M327 179H483V215","M233 277H340","M423 280H486V319H557V177","M213 387H334","M431 390H559V489","M508 93V156","M507 433V489"];
  let s=B(93,63,517,458,"",{k:"panel",r:30});
  walls.forEach(d=>s+=P(d,{col:"line2",sw:12}));
  roads.forEach((r,i)=>{
    s+=circ(151,pathY(i),26,{col:"blue-soft"})+label(151,pathY(i)+9,r,26,"blue-ink");
    s+=P(strokes[i],{col:"line",sw:10});
  });
  return s+badge(585,pathY(finish),23,"ok");
}
function policy(prob,animate=false,step=1){
  let s=label(902,98,"Policy",28);
  roads.forEach((r,i)=>{
    const y=177+88*i, col=reward(i)?"green":"blue";
    const o=animate?reveal(step,.28+i*.12,"grow-x"):{};
    s+=label(720,y+8,r,26)+strip(766,y-17,255,34,"line")+strip(766,y-17,255*prob[i],34,col,o);
    s+=label(1087,y+9,pc(prob[i]),27,col+"-ink",animate?reveal(step,.45+i*.12):{});
  });
  return s;
}
function result(i){
  const y=199+195*trial.indexOf(i);
  return badge(823,y,28,reward(i)?"ok":"bad")+label(979,y+10,"r = "+reward(i),34,reward(i)?"green-ink":"red-ink");
}
const moveLeft = mx=>({m:0,mx,md:.08});
function chip(x,y,i,w=134){
  return B(x-w/2,y-39,w,78,roads[i],{size:35,k:"blue",r:19});
}
function deck(y,ids=attempts,animated=false){
  return ids.map((r,j)=>G(chip(slot(j),y,r),animated?reveal(1,.35+.2*j,"pop"):{})).join("");
}
const chance=()=>label(600,457,"pass@"+k+" = 1 − "+miss+'<tspan baseline-shift="super" font-size="70%">'+k+'</tspan>'+" ≈ "+pc(pass),38,"green-ink",{raw:true});
const selection=()=>label(600,186,"Best-of-N",30)+deck(279);
function shadowCheck(){
  // The proxy only sees the penultimate waypoint, before the last move.
  const waypoints=[[370,136],[529,246],[375,340],[391,462]];
  const distance=attempts.map(i=>Math.round(Math.hypot(585-waypoints[i][0],340-waypoints[i][1])));
  const j=distance.indexOf(Math.min(...distance)),x=slot(j);
  if(attempts[j]!==trap) throw Error('proxy');
  const score=distance.map((d,index)=>label(slot(index),368,"d = "+d,23,"ink2")).join("");
  return G(selection()+B(x-73,235,146,88,"",{k:"ring-amber",r:21})+
    score+badge(x+64,242,21,"bad")+label(600,435,"Distance before the last move",27,"orange-ink"),{});
}
scene({
  id: "start", act: 0, title: "What changes when a model explores at test time?",
  steps: [
    "What changes when a model explores at test time, instead of during training?"
  ],
  svg() {
    const title = T(82, 172, ["What changes when a model", "explores at test time?"], {f:"disp",size:61,w:760,lh:1.14,s:0,fx:"rise"});
    const button = B(82,458,240,60,"Play the story",{k:"solid-blue",a:"start",pad:58,size:21,r:30}) + '<path d="M107 476v24l20-12z" class="c-paper"/>';
    return title + G(button, {s:0,d:.45,act:"play",c:"cta"});
  }
});

scene({
  id: "maze", act: 0, title: "A policy puts probabilities on routes",
  steps: [
    "To compare the two, put one task through both kinds of exploring. Its answers are routes through a small maze, few enough to count, and of the 4 routes the model can propose, only one reaches the exit.",
    "Say the model gives every route the same probability. That distribution is its policy for this maze, and a single try succeeds 25% of the time."
  ],
  svg() {
    let s=G(mapBoard(),reveal(0,.05));
    roads.forEach((_,i)=>s+=trace(i,0,.32+i*.28,reward(i)?"green":"blue"));
    return s+G(policy(prior,true),reveal(1,.12));
  }
});

scene({
  cont: true, id: "train", act: 1, title: "Training turns attempts into feedback",
  steps: [
    "In reinforcement learning, you sample routes from that policy, and this batch happens to hold the exit route and a dead end.",
    "A simulator runs both routes, and the exit earns a reward of 1 while the dead end earns 0."
  ],
  svg() {
    let s=G(policy(prior),{...moveLeft(-635),x:1});
    trial.forEach((r,j)=>{
      const y=199+195*j;
      s+=G(arrow(528,y,667,y,0,.67+j*.28),{x:1});
      s+=G(chip(757,y,r,108),{...reveal(0,1.14+j*.29,"pop"),m:1,mx:-61});
      s+=G(result(r),reveal(1,.48+j*.35));
    });
    s+=G(mapBoard(),reveal(1,.6));
    trial.forEach((r,j)=>s+=trace(r,1,.85+j*.27,reward(r)?"green":"red"));
    return s;
  }
});

scene({
  cont: true, id: "update", act: 1, title: "An update can change the next attempt",
  steps: [
    "The difference between those rewards drives an update to the model's parameters, and a policy gradient step can make the successful route more likely.",
    "Say its probability rises to 40%, an illustrative number. Because the weights changed, even a fresh request benefits from what the model learned."
  ],
  svg() {
    let s=G(trial.map(result).join(""),moveLeft(-724));
    s+=arrow(360,293,415,293,0,.7);
    s+=B(430,242,218,102,"θ → θ′",{k:"blue",size:35,sub:"Policy update",ss:20,...reveal(0,1)});
    s+=label(955,283,"P(C)",29,"ink2",{...reveal(0,1.35),x:1});
    s+=label(955,345,pc(p)+"  ↑",44,"green-ink",{...reveal(0,1.55),x:1});
    return s+G(policy(updated,true),reveal(1,.5));
  }
});

scene({
  cont: true, id: "budget", act: 2, title: "More attempts can use the same parameters",
  steps: [
    "For a fair comparison, go back to the original model. Its parameters stay frozen, and the extra computation goes to this one request alone.",
    "One way to spend it is to draw 4 complete routes, score them and keep the best. Another is search, which extends the partial routes that look promising."
  ],
  svg() {
    let s=G(policy(updated),{...moveLeft(-650),x:1});
    s+=G(policy(prior,true,0),{...reveal(0,.7),x:1});
    s+=label(252,523,"After training",24,"ink2",{s:0,d:.6,x:1});
    s+=label(902,523,"Original · frozen",24,"blue-ink",{s:0,d:.8,x:1});
    s+=label(600,96,"Fixed policy",28,"blue-ink",reveal(1,.15));
    s+=G(deck(205,attempts,true),{s:1});
    s+=label(600,302,"Score complete routes",24,"ink2",reveal(1,1.22));
    const branches=[[168,438,395,382],[168,438,395,494],[395,382,595,363],[395,382,595,414]];
    branches.forEach(([x,y,u,v],i)=>{
      const col=i===1?"line2":"blue";
      s+=arrow(x,y,u,v,1,1.45+(i>=2?.55:0),col)+circ(u,v,12,{col,...reveal(1,i>=2?2.6:2.05,"pop")});
    });
    return s+circ(168,438,12,{col:"blue",...reveal(1,1.25)})+label(906,449,"Search partial routes",25,"blue-ink",reveal(1,2));
  }
});

scene({
  cont: true, id: "pass", act: 2, title: "How often does the set contain a solution?",
  steps: [
    "Take complete routes first, and assume the draws are independent and the policy stays fixed. Then each attempt misses with probability 75%.",
    "Multiply the four misses together and subtract the result from 1, and the chance that at least one route works comes out at about 68%. That's pass at 4 for this maze."
  ],
  svg() {
    let s=G(deck(205),lift(-93));
    s+=label(600,222,"Independent draws · miss probability",27,"ink2",reveal(0));
    attempts.forEach((_,j)=>{
      const x=slot(j);
      s+=G(strip(x-74,277,148,38,"green")+strip(x-74,277,148*miss,38,"orange")+
        label(x,369,pc(miss),29,"orange-ink"),reveal(0,.75+j*.18,"grow-x"));
      if(j) s+=label(x-106,369,"×",30,"ink2",reveal(1,j*.14));
    });
    return s+G(chance(),reveal(1,.72));
  }
});

scene({
  cont: true, id: "choose", act: 2, title: "Finding a route and choosing it are separate",
  steps: [
    "But that 68% only says whether a working route is somewhere in the set. If you pick one of the four at random, you still succeed 25% of the time overall.",
    "A perfect verifier can simulate each route and pick a success whenever there is one. Only with a verifier like that does this example get the whole gain.",
    "An imperfect scorer might prefer a dead end that gets close to the exit, and best of N hands back whatever scores highest."
  ],
  svg() {
    let s=G(chance(),lift(-367));
    s+=G(deck(279),{...reveal(0),x:2});
    s+=label(600,186,"Uniform pick",30,"ink",{...reveal(0,.54),x:1});
    s+=label(600,438,"P("+ "success" +") = "+pc(p),34,"blue-ink",{...reveal(0,1.03),x:1});
    s+=label(600,186,"Perfect verifier",30,"ink",{...reveal(1,.17),x:2});
    attempts.forEach((r,j)=>s+=badge(slot(j),359,22,reward(r)?"ok":"bad",{...reveal(1,.25+j*.2,"pop"),x:2}));
    s+=label(600,451,"P("+ "success" +") ≈ "+pc(pass),34,"green-ink",{...reveal(1,1.26),x:2});
    return s+G(shadowCheck(),reveal(2,.16));
  }
});

scene({
  cont: true, id: "limits", act: 3, title: "Repeated mistakes cost compute too",
  steps: [
    "Now suppose every candidate repeats the same randomly chosen route. Even a perfect verifier then succeeds only 25% of the time.",
    "Generating and checking those duplicates still costs work. And if the policy never proposes the exit at all, drawing more complete routes from it can't help."
  ],
  svg() {
    let s=G(shadowCheck(),{m:0,my:-132,ms:.69,x:1});
    s+=G(deck(340,attempts.map(()=>trap)),{...reveal(0,.86),m:1,my:-213});
    s+=label(600,464,"pass@"+k+" = "+pc(p),34,"orange-ink",{...reveal(0,1.45),x:1});
    attempts.forEach((_,j)=>s+=G(cycle(slot(j),240,22,"orange"),{s:1,d:.7+j*.14,c:"spin"}));
    s+=label(600,336,"Generation + verification",27,"orange-ink",reveal(1,1.3));
    return s+label(600,453,"P(C) = 0    →    pass@"+k+" = 0",34,"red-ink",reveal(1,1.95));
  }
});

scene({
  id: "answer", act: 3, title: "Training changes later requests, search only this one",
  steps: [
    "So training uses what exploring found to update the parameters, and that can change the odds on future requests.",
    "A frozen model at inference spends its budget on search and selection for this request alone, and those tries pay off only when the selection picks a route that works."
  ],
  svg() {
    let s=G(mapBoard(),reveal(0,.1))+trace(finish,0,.52,"green");
    s+=label(896,121,"Training · update θ",31,"blue-ink",reveal(0,.25));
    s+=label(896,198,"P(C)    "+pc(p)+"  →  "+pc(success),36,"ink",reveal(0,.78));
    s+=label(896,245,"Illustrative update",22,"ink2",reveal(0,1));
    s+=L(666,290,1120,290,{s:1});
    s+=label(896,356,"Inference · fixed θ",31,"blue-ink",reveal(1,.2));
    s+=label(896,422,"pass@"+k+" ≈ "+pc(pass),35,"green-ink",reveal(1,.54));
    return s+label(896,481,"Uniform pick"+"   "+pc(p),27,"orange-ink",reveal(1,.9));
  }
});
if(prior.reduce((a,b)=>a+b)!==1||Math.abs(updated.reduce((a,b)=>a+b)-1)>1e-9||
   attempts.filter(reward).length!==1 || roads.filter((_,i)=>reward(i)).length!==1) throw Error('routes');
const spoken=[[],[roads.length],[rounded(p)],[],trial.map(reward),[],[rounded(success)],[],[k],[rounded(miss)],
  [1,rounded(pass),k],[rounded(pass),rounded(p)],[],[],[rounded(p)],[],[],[]];

// Both scripts keep the same ordered numeric literals. Compare every beat to its inputs.
const beats = SCENES.flatMap(sc=>sc.steps);
if (beats.length!==spoken.length) throw Error('step count');
beats.forEach((line,i)=>{
  const nums = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if (JSON.stringify(nums)!==JSON.stringify(spoken[i])) throw Error('spoken values at step '+i+' '+nums);
});

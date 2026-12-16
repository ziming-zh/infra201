/* ---------- the story ---------- */
const ACTS = ["Choosing a token", "Learning from returns", "The answer"];
const RAIL = ["Choice", "Gradient", "Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Each illustration lives in the lower part of the stage. Replay it without
// its entrance effects at the cut, then lift it to make room for the next beat.
const beat = (live, k, delay = 0, fx = 'rise') =>
  live ? {s:k, d:(k ? .12 : .78) + delay, fx} : {};
const lift = (art, dy = -253, scale = .86) =>
  G(art(false), {m:0, my:dy, ms:scale, md:.16});
const mid = (x,y,t,size=28,col='ink',o={}) =>
  T(x,y,String(t), {a:'middle',size,col,w:630,f:'disp',...o});
const block = (x,y,w,t,k='card',o={}) =>
  B(x-w/2,y-35,w,70,t,{size:26,k,r:15,...o});
const fmt = (v,p=3) => Number(v.toFixed(p)).toString().replace('-', '−');
const pair = draw => draw(0)+draw(1);


// Two actions, a deterministic continuation, a single logit coordinate.
const prob=[.75,.25], returns=[8,4], next=6, reward=0, gamma=1;
const mean = a => prob.reduce((v,p,i)=>v+p*a[i],0);
const V=mean(returns), adv=returns.map(r=>r-V);
const slope=prob.map((_,i)=>Number(i===0)-prob[0]);
const timesScore = a => a.map((v,i)=>v*slope[i]);
const raw=timesScore(returns), centered=timesScore(adv);
const variance=a=>mean(a.map(n=>(n-mean(a))**2));
const td=reward+gamma*next-V, pct=prob.map(p=>p*100);
const signed = n => (n>0?'+':'')+fmt(n);
const choice=["Yes","No"], hue=['blue','orange'];
const yy = i=>340+i*124;
function tree(live){
  const q=beat(live,0,-.64);
  return block(205,402,228,"Prompt  s",'tile',q)+pair(i=>{
    const y=yy(i),col=hue[i];
    return ARC([320,402,394,402,398,y,488,y],{col,sw:4,...beat(live,0,-.4,'draw')})+
      block(577,y,166,choice[i],col,beat(live,0,.12,'pop'))+
      L(708,y,1008,y,{sw:22,...beat(live,1,0)})+
      L(708,y,708+300*prob[i],y,{sw:22,col,...beat(live,1,.15,'draw')})+
      mid(1090,y+10,pct[i]+'%',30,col+'-ink',beat(live,1,.65));
  });
}
function values(live){
  let s='';
  for (let i=0;i<2;i++){
    const y=yy(i), col=hue[i], f=beat(live,0,.2*i);
    s+=block(190,y,164,choice[i],col,f)+
      [0,1,2].map(j=>B(288+j*48,y-23,39,46,'',{k:'tile',...beat(live,0,.24+j*.15,'pop')})).join('')+
      mid(505,y+12,returns[i],41,col+'-ink',beat(live,0,.64))+
      mid(639,y+9,'×  '+pct[i]+'%',29,'ink2',beat(live,1))+
      ARC([727,y,795,y,810,402,881,402],{col,sw:4,...beat(live,1,.26,'draw')});
  }
  return s+block(1000,402,218,'V(s) = '+V,'green',beat(live,1,.84,'pop'));
}
function separate(live){
  return pair(i=>{
    let y=yy(i),col=hue[i];
    return mid(287,y+10,'Q(s, '+choice[i]+')',32,col+'-ink',beat(live,1))+
      L(416,y,416+returns[i]*55,y,{col,sw:30,...beat(live,1,.26,'draw')})+
      mid(474+returns[i]*55,y+12,returns[i],36,col+'-ink',beat(live,1,.76));
  })+badge(1035,yy(0),27,'ok',beat(live,1,1.05,'pop'));
}
function sample(live){
  const left=360,width=688,split=left+width*prob[0], hit=split+width*prob[1]/2;
  return pair(i=>{
    const y=yy(i),a=beat(live,0,.32*i);
    return mid(209,y+8,i?"Actor  π":"Greedy",29,'ink2',a)+
      block(left+(i?width*prob[0]:width)/2,y,i?width*prob[0]-6:width,choice[0]+'   '+(i?pct[0]:pct.reduce((a,b)=>a+b))+'%','blue',{...a,fx:live?'grow-x':''});
  })+block(hit,yy(1),width*prob[1]-6,choice[1]+'   '+pct[1]+'%','orange',beat(live,0,.86,'grow-x'))+
    AR(hit,385,hit,422,{col:'orange',sw:4,...beat(live,1,0,'draw')})+
    mid(1105,yy(1)+10,'+'+returns[1],36,'orange-ink',beat(live,1,.55,'pop'));
}
function advantage(live){
  const x=n=>282+65*n;
  return pair(i=>{
    const y=yy(i),k=1-i,c=hue[i],d=beat(live,k);
    return block(152,y,135,choice[i],c,d)+L(x(0),y,x(9),y,{sw:3,...d})+
      circ(x(returns[i]),y,14,{col:c,...d})+
      AR(x(V),y,x(returns[i]),y,{col:c,sw:7,hs:17,...beat(live,k,.4,'draw')})+
      mid(1020,y+10,returns[i]+' − '+V+' = '+signed(adv[i]),29,c+'-ink',beat(live,k,1));
  })+L(x(V),302,x(V),500,{col:'green',sw:3,dash:true,...beat(live,0)})+
    mid(x(V),282,'V = '+V,23,'green-ink',beat(live,0));
}
function derivatives(live){
  return pair(i=>block(323+i*554,312,492,'∂ log π('+choice[i]+') / ∂z = '+fmt(slope[i]),hue[i],beat(live,0,.48*i)));
}
function spread(live){
  const x=n=>671+113*n;
  let s='';
  for(const [k,a] of [raw,centered].entries()){
    let y=421+k*84;
    s+=mid(157,y+9,k?"With baseline":"Raw return",25,'ink2',beat(live,1,k*.78))+
       L(273,y,1026,y,{sw:2,...beat(live,1,k*.78)})+
       L(x(a[0]),y,x(a[1]),y,{sw:8,...beat(live,1,k*.78,'draw')})+
       pair(i=>G(circ(x(a[i]),y,11,{col:hue[i]})+mid(x(a[i]),y-20,fmt(a[i]),25,hue[i]+'-ink'),beat(live,1,k*.78+.4,'pop')));
  }
  return s+L(x(mean(raw)),372,x(mean(raw)),530,{sw:3,col:'green',dash:true,...beat(live,2)})+
    mid(1088,455,'μ = '+fmt(mean(raw)),24,'green-ink',beat(live,2,.34));
}
function cancel(live){
  const term=prob.map((p,i)=>p*slope[i]),z=mean(slope);
  return pair(i=>{
    let x=600+term[i]*1680;
    return L(600,342,x,342,{sw:22,col:hue[i],...beat(live,0,.12,'draw')})+
      mid((600+x)/2,308,pct[i]+'% × '+fmt(slope[i]),26,hue[i]+'-ink',beat(live,0));
  })+circ(600,342,13,{col:'green',...beat(live,0,.76,'pop')})+
    mid(600,388,'E[∂ log π / ∂z] = '+z,26,'green-ink',beat(live,0,.92))+
    block(600,479,694,'E[(G − b) ∂ log π / ∂z] = E[G ∂ log π / ∂z]','green',beat(live,1,.1));
}

scene({
  id: "start", act: 0, title: "Why train an actor if you already have a critic?",
  steps: [
    "Why train an actor if you already have a critic?"
  ],
  svg() {
    const button = B(84, 464, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M108 481v24l20-12z" class="c-paper"/>`;
    return T(80, 210, ["Why train an actor", "if you already have a critic?"], { f: "disp", size: 62, w: 750, lh: 1.18, s: 0, fx: "rise" }) +
      G(button, { s: 0, d: 0.4, act: "play", c: "cta" });
  }
});

scene({
  id: "policy", act: 0, title: "The actor assigns probabilities to tokens",
  steps: [
    "The actor is the policy model being trained, and the critic is a second model that predicts how much reward a state will earn. To keep the numbers easy to follow, shrink a reply down to its first token, Yes or No. The prompt is the state, and the token is the action.",
    "Replies are sampled from the actor, and here it gives Yes 75% and No 25%."
  ],
  svg() {
    return tree(true)+mid(602,154,"Next token",36,'ink',{s:0,fx:'rise'})+
      mid(858,266,'π(a | s)',26,'blue-ink',{s:1,fx:'rise'});
  }
});

scene({
  cont: true, id: "value", act: 0, title: "A state value averages over both choices",
  steps: [
    "Now follow each choice to the end of the reply. In this example the rest of the reply always earns 8 points after Yes and 4 after No, and that total from here on is called the return.",
    "Weight those returns by how often the actor takes each branch, and the average comes out at 7. A state-value critic sees only the prompt, so that average is what it learns to predict."
  ],
  svg() {
    return lift(tree)+values(true);
  }
});

scene({
  cont: true, id: "rank", act: 0, title: "An average can't rank actions",
  steps: [
    "But knowing the average is 7 doesn't tell you which token did better. If both tokens had earned the same, the average would look no different.",
    "An action value, called Q, keeps the two scores apart. Once you know both, a greedy rule picks Yes, and that rule can act without any separate actor."
  ],
  svg() {
    return lift(values)+G(pair(i=>block(362+i*476,375+i*60,330,choice[i]+'   →   '+V,'tile'))+
      mid(600,524,'V(s) = '+mean([V,V])+'   ?',33,'ink2'),{s:0,x:1,d:.85,fx:'rise'})+separate(true);
  }
});

scene({
  cont: true, id: "sample", act: 0, title: "A score and a sampling probability do different jobs",
  steps: [
    "A greedy rule would take Yes every time. A language model instead learns a probability distribution over its whole vocabulary, so it can sample different continuations.",
    "Say it samples No this time, which earns 4 points. Should training make No more likely only because the score was positive?"
  ],
  svg() {
    return lift(separate)+sample(true);
  }
});

scene({
  cont: true, id: "advantage", act: 1, title: "The advantage compares a return with the baseline",
  steps: [
    "Those 4 points fall 3 short of the 7 the critic expected. Subtracting the critic’s prediction from the return gives an estimate of the advantage.",
    "Against the same baseline, Yes beats the prediction by 1. In a policy gradient, this difference is what multiplies the gradient of the sampled token’s log probability."
  ],
  svg() {
    return lift(sample)+advantage(true);
  }
});

scene({
  cont: true, id: "gradient", act: 1, title: "The sample gradients move closer together",
  steps: [
    "Look at the gradient with respect to the Yes logit, the score before the softmax. The derivative of the log probability is 0.25 when Yes is sampled and negative 0.75 when No is.",
    "Multiply by the raw returns and the two gradients are 2 and negative 3. Multiply by the advantages instead, and they become 0.25 and 2.25.",
    "Weighted by how often each token is sampled, both means are 0.75. But the two values now sit much closer together, so a single sample gives a less noisy update."
  ],
  svg() {
    return lift(advantage,-260,.8)+derivatives(true)+spread(true);
  }
});

scene({
  cont: true, id: "cancel", act: 1, title: "A fixed baseline cancels in expectation",
  steps: [
    "Why didn't the mean move? Average the log probability derivatives on their own, and they cancel to zero, because the probabilities always sum to one.",
    "So any baseline that's fixed before sampling, and held constant in this gradient, cancels out on average. That doesn't make every baseline useful, because a poor one can still raise the variance."
  ],
  svg() {
    return lift(derivatives,-161,.94)+cancel(true);
  }
});

scene({
  cont: true, id: "bootstrap", act: 1, title: "Predicting future rewards can introduce bias",
  steps: [
    "Subtracting a baseline is one thing, and predicting the rest of the reply is another. Take Yes again, with no reward at this step and no discounting.",
    "Say the critic predicts 6 for the next state. A one-step temporal-difference estimate then gives negative 1, where the return said positive 1. If errors like this differ from branch to branch, they can bias the gradient."
  ],
  svg() {
    return lift(cancel)+block(176,339,186,choice[0],'blue',beat(true,0))+
      AR(280,339,526,339,{col:'blue',sw:4,...beat(true,0,.25,'draw')})+
      mid(411,310,'r = '+reward,25,'ink2',beat(true,0,.24))+
      block(666,339,258,'V̂(s′) = '+next,'orange',beat(true,1))+
      mid(969,349,'γ = '+gamma,28,'ink2',beat(true,0,.5))+
      block(328,474,476,'G − V = '+returns[0]+' − '+V+' = '+signed(adv[0]),'green',beat(true,1,.35))+
      block(872,474,476,'TD = '+reward+' + '+next+' − '+V+' = '+signed(td),'orange',beat(true,1,.76));
  }
});

scene({
  id: "answer", act: 2, title: "The actor chooses and the critic estimates",
  steps: [
    "So the actor is trained to decide how likely each token should be. A state-value critic gives one prediction for the whole prefix, and on its own it can't rank the tokens.",
    "The critic doesn't replace the actor. It serves it, because subtracting the critic's prediction from each return makes the actor's update less noisy without changing it on average."
  ],
  svg() {
    return G(tree(false),{s:0,d:.15,fx:'rise',m:0,my:-163})+
      mid(601,97,"Actor   ·   token probabilities",39,'blue-ink',{s:0,fx:'rise'})+
      mid(600,404,"Critic   ·   expected return"+'     V(s) = '+V,32,'green-ink',{s:0,d:.95,fx:'rise'})+
      block(600,501,640,"Actor update   ·   weight  G − V",'tile',{s:1,fx:'rise'});
  }
});
if(mean(raw)!==mean(centered)||variance(raw)<=variance(centered)||mean(slope)!==0||mean([1,1])!==1)throw Error('policy identities');
const expected={
  policy:[[],pct],value:[returns,[V]],rank:[/均值/.test(SCENES[3].steps[0])?[V,V]:[V]],sample:[[],[returns[1]]],
  advantage:[[returns[1],adv[1],V],[adv[0]]],
  gradient:[slope,[...raw,...centered],[mean(raw)]],bootstrap:[[],[next,td,adv[0]]]
};

// The build reads steps as literals. Verify spoken numerical quantities against
// the same calculations in both languages, even when their order changes.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const values = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number).sort((a,b)=>a-b);
  const wanted = ((expected[sc.id]||[])[i]||[]).map(Math.abs).sort((a,b)=>a-b);
  if (JSON.stringify(values)!==JSON.stringify(wanted)) throw Error(sc.id+' '+i+' / '+values+' vs '+wanted);
});

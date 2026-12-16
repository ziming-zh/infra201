/* ---------- the story ---------- */
const ACTS = ["A prediction", "Group scores", "Scaling"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

function startFrame() {
  const btn=B(80,455,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 472v24l20-12z" class="c-paper"/>';
  return T(78,215,["How do PPO and GRPO", "estimate advantage?"],{size:60,lh:1.16,f:"disp",w:760,s:0,fx:"rise"})+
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

// One two-token suffix. The endpoint has no continuation value.
const scores=[0,0,0,1], n=scores.length, win=scores[n-1], eps=1e-6;
const V=[.2,.7,0], gamma=1, lambda=.5, rewards=[0,win];
const td=rewards.map((r,i)=>r+gamma*V[i+1]-V[i]);
const gae=td.map((_,i)=>td.slice(i).reduceRight((a,v)=>v+gamma*lambda*a,0));
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
function normalize(xs) {
  const mu=mean(xs), diff=xs.map(x=>x-mu), sigma=Math.sqrt(mean(diff.map(d=>d*d)));
  const factor=1/(sigma+eps);
  return {xs,mu,diff,sigma,factor,adv:diff.map(x=>x*factor)};
}
const regular=normalize(scores), tied=normalize(scores.map(()=>0)), tiny=normalize([0,0,0,.01]);
const xCol=i=>225+250*i, xTok=i=>400+400*i;
const suffix=["Earlier token","Final token"];
function scoreStrip(group,y,o={}) {
  return G(group.xs.map((v,i)=>tile(xCol(i),y,177,String(v),v?'green':'tile',{size:34})).join(''),o);
}
function suffixStrip(y,o={}) {
  return G(suffix.map((z,i)=>tile(xTok(i),y,246,z,'green')).join('')+
    AR(542,y,658,y,{col:'green',sw:3,fx:null}),o);
}
function rewardFrame() {
  let s=tile(600,84,320,"Same prompt",'blue',rise(0));
  scores.forEach((v,i)=>{
    s+=P('M600 117 C600 165 '+xCol(i)+' 145 '+xCol(i)+' 192',stroke(0,.28+i*.12,'line2',3))+
      mid(xCol(i),225,'ABCD'[i],24,'ink2',rise(0,.56+i*.12));
  });
  return s+scoreStrip(regular,285,pop(0,.95))+
    ARC([975,326,975,396,800,335,800,400],stroke(1,0,'green'))+
    suffixStrip(442,rise(1,.5));
}
function forecast(y,o={}) {
  let s='';
  V.forEach((v,i)=>{
    const x=200+i*400;
    s+=tile(x,y,208,'V = '+v,i===V.length-1?'tile':'blue')+
      mid(x,y+73,i===V.length-1?"End":"Prefix"+'  '+(i?'β':'α'),21,'ink2');
    if(i<rewards.length)s+=AR(x+120,y,x+280,y,{sw:3,col:'ink2',fx:null})+
      mid(x+200,y-25,'r = '+rewards[i],26,'green-ink');
  });
  return G(s,o);
}
function criticFrame() {
  return suffixStrip(442,lift(-276))+
    mid(600,75,"PPO  ·  learned value function",30,'blue-ink',rise(0,.56))+
    suffix.map((_,i)=>AR(xTok(i),213,xTok(i),302,stroke(0,.7+i*.2,'green',3))).join('')+
    forecast(375,rise(1));
}
function deltaLabel(i,y,o={}) {
  return tile(xTok(i),y,260,'δ = '+signed(td[i]),'blue',o);
}
function residualFrame() {
  return forecast(375,lift(-244))+
    mid(600,284,'δ = r + γ V′ − V      ·      γ = '+gamma,33,'ink',rise(0,.55))+
    td.map((v,i)=>{
      const d=i?0:.9;
      return mid(xTok(i),367,rewards[i]+' + '+V[i+1]+' − '+V[i],31,'ink2',rise(i,d))+
        AR(xTok(i),384,xTok(i),423,stroke(i,d+.22,'blue',3))+deltaLabel(i,471,pop(i,d+.52));
    }).join('');
}
function ppoResult(i,y,o={}) {
  return tile(xTok(i),y,260,'A = '+signed(gae[i]),'green',o);
}
function gaeFrame() {
  return td.map((_,i)=>deltaLabel(i,471,lift(-324))).join('')+
    mid(600,61,'GAE     A(t) = δ(t) + γλ A(t+1)',32,'ink',rise(0,.65))+
    AR(800,198,800,381,stroke(0,.7,'green'))+ppoResult(1,429,pop(0,1.45))+
    ARC([653,428,542,428,623,272,534,272],stroke(1,.15,'orange'))+
    mid(606,245,'× '+lambda,28,'orange-ink',pop(1,.18))+
    AR(400,198,400,238,stroke(1,.2))+
    mid(400,288,number(td[0])+' + '+number(lambda*gamma*td[1]),32,'ink',rise(1,.72))+
    AR(400,310,400,381,stroke(1,.86,'green'))+ppoResult(0,429,pop(1,1.36))+
    suffix.map((label,i)=>mid(xTok(i),509,label,22,'ink2',rise(0,.8))).join('');
}
function centered(y,o={}) {
  return G(regular.diff.map((v,i)=>tile(xCol(i),y,177,signed(v),v>0?'green':'orange')).join(''),o);
}
function groupFrame() {
  return gae.map((_,i)=>ppoResult(i,429,lift(-343))).join('')+
    mid(126,95,'GAE',28,'ink2',rise(0,.58))+
    mid(600,179,"GRPO  ·  same prompt",30,'ink',rise(0,.72))+
    scoreStrip(regular,250,rise(0,1))+
    mid(600,365,'μ = ('+scores.join(' + ')+') ÷ '+n+' = '+regular.mu,34,'blue-ink',rise(1))+
    scores.map((_,i)=>AR(xCol(i),384,xCol(i),425,stroke(1,.22+i*.07,'line2',3))).join('')+
    centered(468,pop(1,.9));
}
function advantages(group,y,o={}) {
  return G(group.adv.map((v,i)=>tile(xCol(i),y,177,signed(v),!v?'tile':v>0?'green':'orange',{size:32})).join(''),o);
}
function scaleFrame() {
  return centered(468,lift(-377))+
    mid(600,186,'σ = √(Σ (R − μ)² / '+n+') ≈ '+number(regular.sigma,3),34,'blue-ink',rise(0,.65))+
    mid(600,258,'A = (R − μ) / (σ + ε)   ·   ε = '+eps.toFixed(6),30,'ink',rise(1))+
    scores.map((_,i)=>AR(xCol(i),289,xCol(i),339,stroke(1,.25+i*.12,'blue',3))).join('')+
    advantages(regular,390,pop(2))+
    P('M975 430v17h-98v14m98-14h98v14',stroke(2,.42,'green',3))+
    suffix.map((_,i)=>tile(877+196*i,498,171,signed(regular.adv[n-1]),'green',pop(2,.95+i*.1))).join('')+
    mid(655,507,"Per token",22,'ink2',rise(2,.94));
}
function tiesFrame() {
  return advantages(regular,390,{...lift(-312),x:1})+
    mid(600,162,"If every answer misses",29,'ink',rise(0,.62))+
    scoreStrip(tied,229,rise(0,.86))+
    mid(600,335,'μ = '+tied.mu+'   ·   σ = '+tied.sigma,34,'blue-ink',rise(0,1.15))+
    mid(600,400,'A = '+tied.diff[0]+' / ε = '+tied.adv[0],31,'ink',rise(1))+
    advantages(tied,484,pop(1,.39));
}
function spreadFrame() {
  let s=advantages(tied,484,lift(-415))+
    mid(600,166,"Partial credit for the last answer",30,'ink',rise(0,.62))+
    scoreStrip(tiny,228,rise(0,.85))+
    advantages(tiny,324,pop(0,1.38));
  [regular,tiny].forEach((g,i)=>{
    const y=422+i*80;
    s+=mid(235,y+9,'σ ≈ '+number(g.sigma,5),25,'ink2',rise(1,.22*i))+
     B(405,y-13,525*g.factor/tiny.factor,26,'',{r:3,k:'solid-blue',s:1,d:.28+i*.22,fx:'grow-x'})+
     mid(1044,y+9,'× '+number(g.factor),26,'blue-ink',pop(1,.7+i*.22));
  });
  return s;
}
function answerFrame() {
  let s='';
  const row=(i,y,name,rule,a)=>{
    let out=mid(225,y,name,36,'ink')+mid(225,y+48,rule,23,'ink2');
    a.forEach((v,j)=>{
      const x=580+j*365;
      out+=mid(x,y-47,suffix[j],23,'ink2')+
        B(x-120,y-20,240,50,'',{r:8,k:'tile'})+
        B(x-120,y-20,240*v/regular.adv[n-1],50,'',{r:8,k:'solid-blue',s:i,d:.3+j*.15,fx:'grow-x'})+
        mid(x,y+78,signed(v),33,'blue-ink',pop(i,.55+j*.15));
    });
    return G(out,rise(i));
  };
  return row(0,152,'PPO + GAE',"Prefix values",gae)+
    L(97,285,1103,285,stroke(1,0,'line2',2))+
    row(1,394,'GRPO',"Outcome scores",suffix.map(()=>regular.adv[n-1]));
}

scene({
  id: "start", act: 0, title: "How do PPO and GRPO estimate advantage?",
  steps: [
    "How do PPO and GRPO estimate advantage?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "reward", act: 0, title: "A score needs a baseline",
  steps: [
    "Credit matters because the loss makes a token with a positive advantage more likely, and one with a negative advantage less likely. To work both methods out by hand, take one question answered four times. Only the last answer, D, is right, so the scores are 0, 0, 0 and 1.",
    "Now follow the correct answer, and in particular its last two tokens. They share the answer's single score, so it's the baseline that decides how much credit each of them gets."
  ],
  svg() { return rewardFrame(); }
});

scene({
  cont: true, id: "critic", act: 0, title: "A critic predicts the return at each prefix",
  steps: [
    "A common PPO setup trains a second network, the critic, to predict before each token how much reward is still to come.",
    "Say it predicts 0.2 before the earlier token and 0.7 before the final one. Only the final token earns a reward, and after it nothing is left to predict."
  ],
  svg() { return criticFrame(); }
});

scene({
  cont: true, id: "residual", act: 0, title: "A TD error measures how the prediction changed",
  steps: [
    "A TD error checks each prediction against what came right after it, the reward plus the next prediction. With a discount of 1, the first error is 0.5, because the prediction rose by that much and no reward came in between.",
    "At the end there's nothing left to predict, so the reward itself takes the place of the next prediction. The last error is 1 minus 0.7, or 0.3."
  ],
  svg() { return residualFrame(); }
});

scene({
  cont: true, id: "gae", act: 0, title: "GAE carries later errors back to earlier tokens",
  steps: [
    "GAE turns these errors into advantages by adding each token's own error to the later ones, with weights that shrink the further away they are. The last token has no later errors, so its advantage is its own error, 0.3.",
    "With lambda set to 0.5, the earlier token gets its own error plus half of the last one, which comes to 0.65."
  ],
  svg() { return gaeFrame(); }
});

scene({
  cont: true, id: "group", act: 1, title: "GRPO takes its baseline from the same prompt",
  steps: [
    "GRPO does without the critic. When the reward only scores the outcome, it compares each whole answer with the other answers to the same question.",
    "The group's mean, counting the correct answer itself, is 0.25. Subtract it from every score, and the correct answer comes out 0.75 ahead."
  ],
  svg() { return groupFrame(); }
});

scene({
  cont: true, id: "scale", act: 1, title: "The spread sets the size of the advantage",
  steps: [
    "Next GRPO scales those differences by the group's standard deviation. Averaging the squared differences over all 4 answers and taking the square root, we get about 0.433.",
    "Each difference is divided by that spread plus a tiny epsilon, one millionth here, so the denominator can never be zero.",
    "Each miss ends up at about minus 0.58. The correct answer gets about 1.73, and every one of its tokens shares it, so the earlier token and the final one get the same credit."
  ],
  svg() { return scaleFrame(); }
});

scene({
  cont: true, id: "ties", act: 2, title: "A tied group gives every token zero",
  steps: [
    "What if the last answer misses as well? Then every score equals the mean, and the standard deviation is zero.",
    "Epsilon keeps the division from blowing up, but zero divided by anything is still zero, so every advantage is zero. Only other terms in the objective, such as a KL penalty, can still move the weights."
  ],
  svg() { return tiesFrame(); }
});

scene({
  cont: true, id: "spread", act: 2, title: "A tiny spread blows up a tiny gap",
  steps: [
    "Now give the last answer only 0.01 as partial credit. The scores barely differ, yet that answer still gets an advantage of about 1.73.",
    "That's because the gap and the spread shrank together. Dividing by each group's own spread makes a near tie push as hard as a clear win, so a little scoring noise can turn into a full-sized advantage."
  ],
  svg() { return spreadFrame(); }
});

scene({
  id: "answer", act: 2, title: "The baseline decides what counts as better",
  steps: [
    "So PPO, with a critic and GAE, can give each token in the same successful answer its own share of the credit.",
    "GRPO, scoring only outcomes, gives every token in an answer the same credit. It saves you the critic, but it needs several answers per question, and their scores have to differ."
  ],
  svg() { return answerFrame(); }
});

// Pin the assumptions expressed in words as well as the numbers spoken aloud.
if(n!==4||win!==1||eps!==1e-6||gamma!==1||lambda!==.5||td.length!==2||
   tied.sigma!==0||tied.adv.some(Boolean)||number(tiny.adv[n-1])!==number(regular.adv[n-1])||
   Math.abs(mean(regular.adv))>1e-10) throw Error('advantage');
const narrated={
  reward:[scores],critic:[[],V.slice(0,2)],residual:[[gamma,number(td[0])],[win,V[1],number(td[1])]],
  gae:[[number(gae[1])],[lambda,number(gae[0])]],group:[[],[regular.mu,regular.diff[n-1]]],
  scale:[[n,number(regular.sigma,3)],[],[number(-regular.adv[0]),number(regular.adv[n-1])]],
  spread:[[tiny.xs[n-1],number(tiny.adv[n-1])]]
};
for(const sc of SCENES) {
  const vals = sc.steps.map(line=>(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number));
  const expected = sc.steps.map((_,i)=>(narrated[sc.id]||[])[i]||[]);
  if(JSON.stringify(vals)!==JSON.stringify(expected)) throw Error('narration '+sc.id);
}

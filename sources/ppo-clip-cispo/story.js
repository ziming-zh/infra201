/* ---------- the story ---------- */
const ACTS = ["One token", "The two signs", "CISPO"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

function startFrame() {
  const btn=B(80,455,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 472v24l20-12z" class="c-paper"/>';
  return T(78,215,["When does PPO clipping silence", "a token’s gradient?"],{size:60,lh:1.16,f:"disp",w:760,s:0,fx:"rise"})+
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

// One sampled action at one fixed prefix. Derivatives below are for maximization
// with respect to the current log probability. Avoid evaluating at either kink.
const old=.2, current=.3, lowerP=.1, epsilon=.2;
const lo=number(1-epsilon), hi=number(1+epsilon), cap=hi;
const right=number(current/old), left=number(lowerP/old), good=1, bad=-good;
const clipped=r=>Math.max(lo,Math.min(r,hi));
const raw=(r,a)=>r*a, objective=(r,a)=>Math.min(raw(r,a),clipped(r)*a);
const slope=(r,a)=>((r>hi&&a>0)||(r<lo&&a<0))?0:raw(r,a);
const weight=r=>Math.min(r,cap), cispo=(r,a)=>weight(r)*a;
const inkFor=a=>a>0?'green':'orange';
const gradLabel='∂J / ∂ log p';
function ratioBadge(r,x,y,o={}) {
  return tile(x,y,236,'r = '+number(r),'blue',o);
}
function probBar(x,y,label,p,k,o={}) {
  return G(mid(x,y+8,label,28,k+'-ink')+
    B(x+122,y-30,592,60,'',{k:'tile',r:10})+
    B(x+122,y-30,592*p/(2*old),60,'',{k:'solid-blue',r:10,...o,fx:'grow-x'})+
    mid(x+815,y+12,String(p),36,k+'-ink'),o);
}
function ratioFrame() {
  return mid(600,83,"Same prefix  ·  same token",35,'ink',rise(0))+
    probBar(184,190,"Old",old,'blue',rise(0,.28))+
    probBar(184,310,"Current",current,'blue',rise(0,.9))+
    mid(384,459,"p / p<tspan baseline-shift='sub' font-size='70%'>old</tspan> = "+current+' / '+old,32,'ink',{...rise(1),raw:true})+
    AR(610,448,734,448,stroke(1,.27))+ratioBadge(right,888,448,pop(1,.8));
}
function rawBadge(x,y,o={}) {
  return tile(x,y,295,'rA = '+raw(right,good),'green',o);
}
function rawFrame() {
  return ratioBadge(right,888,448,lift(-365,67))+
    mid(405,93,'max  J = rA',37,'ink',rise(0,.6))+
    L(127,354,721,354,stroke(0,.68,'line2',2))+
    L(127,350,127,133,stroke(0,.68,'line2',2))+
    P('M127 354 L710 162',stroke(0,.95,'green',6))+
    mid(416,217,'A > 0',27,'green-ink',rise(0,1))+
    mid(731,363,'r',23,'ink2',rise(0,.77))+
    AR(630,308,695,261,stroke(0,1.2,'green'))+
    tile(953,213,256,'A < 0','orange',rise(0,1.28))+
    AR(1025,294,881,294,stroke(0,1.52,'orange'))+
    mid(953,345,'p ↓',26,'orange-ink',rise(0,1.9))+
    mid(392,463,gradLabel+' = rA',32,'ink',rise(1))+
    mid(690,461,'A = '+signed(good),27,'ink2',rise(1,.28))+
    rawBadge(959,452,pop(1,.68));
}
function minimumBadge(x,y,o={}) {
  return tile(x,y,382,'J = min('+raw(right,good)+', '+clipped(right)*good+') = '+objective(right,good),'green',o);
}
function minimumFrame() {
  let s=rawBadge(959,452,lift(-367,-44))+
    mid(341,97,'A = '+signed(good)+'   ·   ε = '+epsilon,33,'ink',rise(0,.55));
  const X=r=>108+560*r, y=206;
  s+=L(108,y,1092,y,stroke(0,.66,'line2',3))+
    L(X(lo),y,X(hi),y,stroke(0,.95,'green',11));
  [lo,hi,right].forEach((r,i)=>{
    s+=dot(X(r),y,i===2?'blue':'green',pop(0,1.15+i*.11))+
      mid(X(r),y+48,String(r),25,'ink2',rise(0,1.2+i*.12));
  });
  return s+ARC([X(right),181,X(right),125,X(hi),125,X(hi),181],stroke(0,1.66,'blue',3))+
    mid(600,335,'max   J = min(rA, clip(r, '+lo+', '+hi+') A)',35,'ink',rise(1))+
    minimumBadge(600,450,pop(1,.55));
}

// These two charts have the same horizontal scale and the same slope scale.
// At a fixed sign the flat branch is on one side only.
const xR=r=>129+363*r, endR=1.8, yR=(v,a)=>(a>0?451:163)-145*v;
function plot(a,r,next,carry) {
  const k=inkFor(a), pivot=a>0?hi:lo, base=yR(0,a), xs=[0,pivot,endR];
  let s=carry+mid(938,78,'A = '+signed(a),32,k+'-ink',rise(0,.48))+
    mid(84,153,'J',27,'ink2',rise(0,.54))+
    L(xR(0),143,xR(0),464,stroke(0,.56,'line2',2))+
    AR(xR(0),base,xR(endR)+29,base,stroke(0,.56,'ink2',2))+
    mid(830,base+9,'r',26,'ink2',rise(0,.56));
  [lo,hi].forEach(t=>{
    s+=L(xR(t),154,xR(t),464,{s:0,d:.8,col:t===pivot?k:'line2',sw:2,dash:true})+
      mid(xR(t),510,String(t),24,t===pivot?k+'-ink':'ink2',rise(0,.82));
  });
  s+=L(xR(0),base,xR(endR),yR(raw(endR,a),a),{s:0,d:.9,col:'ink3',sw:3,dash:true})+
    P(xs.map((t,i)=>(i?'L':'M')+xR(t)+' '+yR(objective(t,a),a)).join(' '),stroke(0,1.02,k,7));
  [r,next].forEach((z,i)=>{
    const d=i?.12:1.63, opts={...pop(i,d),...(!i?{x:1}:{})};
    const v=objective(z,a), g=slope(z,a);
    s+=L(xR(z),yR(v,a),xR(z),466,{...opts,col:'blue',sw:2,dash:true})+
      dot(xR(z),yR(v,a),'blue',opts)+mid(xR(z),510,String(z),27,'blue-ink',opts)+
      ratioBadge(z,972,191,opts)+mid(972,289,'J = '+signed(v),32,k+'-ink',opts)+
      mid(972,386,gradLabel,24,'ink2',opts)+
      tile(972,449,230,signed(g),g?k:'tile',{...opts,size:34});
  });
  return s;
}
function positiveFrame() {
  return plot(good,right,left,minimumBadge(600,450,{...lift(-381,-286),x:1})+mid(314,79,'p = '+lowerP+'   ·   r = '+left,32,'blue-ink',rise(1)));
}
function negativeFrame() {
  return plot(bad,left,right,ratioBadge(left,972,191,{...lift(-123,-665),x:1})+mid(307,78,'p = '+current+'   ·   r = '+right,32,'blue-ink',rise(1)));
}
function sidePlot(x,y,a,o={}) {
  const k=inkFor(a), xx=r=>x+212*r, yy=v=>y-86*v;
  const pivot=a>0?hi:lo;
  return G(L(x,y,xx(endR),y,{sw:2,col:'line2'})+
    P([0,pivot,endR].map((r,i)=>(i?'L':'M')+xx(r)+' '+yy(objective(r,a))).join(' '),{sw:6,col:k})+
    dot(xx(a>0?left:right),yy(objective(a>0?left:right,a)),k)+
    mid(x+190,y+(a>0?41:-28),'A = '+signed(a),25,k+'-ink'),o);
}
function limitFrame() {
  let s=ratioBadge(right,972,191,lift(-128,-379))+
    sidePlot(119,256,good,rise(0,.59))+sidePlot(698,151,bad,rise(0,.59))+
    AR(235,233,311,203,stroke(0,.95,'green'))+
    AR(1000,298,924,268,stroke(0,.95,'orange'));
  const X=r=>125+515*r, y=446;
  s+=L(125,y,X(endR),y,stroke(1,0,'line2',3))+
    L(X(lo),y,X(hi),y,stroke(1,.2,'green',9))+
    mid(X(hi),505,String(hi),25,'green-ink',rise(1,.35))+
    mid(495,391,"Shared parameters",29,'ink',rise(1))+
    ARC([652,380,756,355,855,359,X(right),413],stroke(1,.37,'blue',3))+
    dot(X(hi),y,'blue',{...pop(1,.08),m:1,md:.86,mx:X(right)-X(hi)})+
    ratioBadge(right,X(right),510,pop(1,1.47));
  return s;
}
function weightBadge(x,y,o={}) {
  return tile(x,y,389,'w = min(r, '+cap+')','blue',o);
}
function weightFrame() {
  const X=r=>121+353*r, Y=w=>486-201*w;
  return ratioBadge(right,125+515*right,510,{...lift(-436,58),x:1})+
    mid(382,83,"w = clip(r, 1 − ε<tspan baseline-shift='sub' font-size='70%'>low</tspan>, 1 + ε<tspan baseline-shift='sub' font-size='70%'>high</tspan>)",29,'ink',{...rise(0,.65),raw:true})+
    L(X(0),Y(0),X(endR),Y(0),stroke(0,.65,'line2',3))+
    L(X(0),Y(0),X(0),Y(endR),stroke(0,.65,'line2',3))+
    mid(85,151,'w',26,'ink2',rise(0,.8))+mid(793,494,'r',25,'ink2',rise(0,.8))+
    P('M'+X(0)+' '+Y(lo)+' H'+X(lo),{...stroke(0,1,'orange',6),x:1})+
    P('M'+X(lo)+' '+Y(lo)+' L'+X(hi)+' '+Y(hi)+' H'+X(endR),stroke(0,1.15,'blue',6))+
    mid(80,Y(lo)+8,String(lo),23,'orange-ink',{...rise(0,.85),x:1})+
    mid(80,Y(cap)+8,String(cap),23,'blue-ink',rise(0,.85))+
    tile(960,210,292,"Two bounds",'orange',{...rise(0,1),x:1})+
    P('M'+X(0)+' '+Y(0)+' L'+X(lo)+' '+Y(lo),stroke(1,.12,'blue',6))+
    dot(X(left),Y(weight(left)),'green',pop(1,.69))+
    mid(X(left),532,String(left),25,'ink2',rise(1,.62))+
    mid(963,201,"Upper cap only",27,'blue-ink',rise(1))+
    weightBadge(952,290,pop(1,.34))+
    mid(959,397,'w('+left+') = '+weight(left),29,'green-ink',rise(1,.75));
}
function gradientFrame() {
  return weightBadge(952,290,lift(-217,-361))+
    ratioBadge(right,192,217,rise(0,.59))+
    AR(325,217,438,217,stroke(0,.8))+
    tile(595,217,276,'w = '+weight(right),'blue',pop(0,1.24))+
    AR(749,217,838,217,stroke(0,1.45,'orange'))+
    tile(983,217,258,'stopgrad(w)','orange',pop(0,1.92))+
    mid(397,349,'J = stopgrad(w) × A × log p',34,'ink',rise(1))+
    mid(930,349,'A = '+signed(good),30,'green-ink',rise(1,.24))+
    AR(585,368,585,422,stroke(1,.55,'green',4))+
    mid(261,478,gradLabel,29,'ink2',rise(1,.78))+
    tile(585,468,304,'CISPO   '+signed(cispo(right,good)),'green',pop(1,.94))+
    tile(945,468,278,'PPO   '+slope(right,good),'tile',pop(1,1.26));
}
function answerFrame() {
  let s=mid(638,77,gradLabel,32,'ink',rise(0))+
    mid(668,157,'PPO',31,'ink',rise(0,.22))+
    mid(978,157,'CISPO',31,'ink',rise(1));
  [[good,right],[bad,left]].forEach(([a,r],i)=>{
    const y=259+183*i, col=inkFor(a);
    s+=mid(189,y+6,'A = '+signed(a),30,col+'-ink',rise(0,.2*i))+
      mid(389,y+6,'r = '+r,30,'blue-ink',rise(0,.27*i))+
      tile(668,y,213,String(slope(r,a)),'tile',pop(0,.38+.2*i))+
      tile(978,y,213,signed(cispo(r,a)),col,pop(1,.33+.25*i));
    const xx=z=>82+222*z;
    s+=L(xx(0),y+54,xx(endR),y+54,{s:0,d:.3,col:'line2',sw:4})+
      L(xx(lo),y+54,xx(hi),y+54,stroke(0,.4,'blue',9))+
      dot(xx(r),y+54,col,pop(0,.66+.3*i));
  });
  return s;
}

scene({
  id: "start", act: 0, title: "When does PPO clipping silence a token’s gradient?",
  steps: [
    "When does PPO clipping silence a token’s gradient?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "ratio", act: 0, title: "The ratio compares one token under two policies",
  steps: [
    "Each batch gets reused for several updates, so the policy being trained drifts away from the one that sampled it, and the ratio keeps track of how far. Clipping works token by token, so follow a single sampled token. The old policy gave it probability 0.2, and at the same prefix the current policy gives it 0.3.",
    "Current divided by old gives a ratio of 1.5. Anything above 1 means the token has become more likely since it was sampled."
  ],
  svg() { return ratioFrame(); }
});

scene({
  cont: true, id: "raw", act: 0, title: "A large ratio can amplify a noisy advantage",
  steps: [
    "Before any clipping, the objective is the ratio times the advantage, and training tries to make it larger. With a positive advantage that means raising the token's probability, and with a negative one, lowering it.",
    "Set the advantage to 1. Then the gradient with respect to the log probability is the ratio itself, 1.5. So the further a token has already moved, the harder it gets pushed, and a noisy advantage can end up with too much say."
  ],
  svg() { return rawFrame(); }
});

scene({
  cont: true, id: "minimum", act: 1, title: "PPO takes the smaller of two products",
  steps: [
    "To rein that in, PPO computes the product twice, once with the raw ratio and once with the ratio clipped to a range, here from 0.8 to 1.2.",
    "Both use the same advantage, and PPO keeps the smaller of the two. Here that's 1.2 rather than 1.5. Which one is smaller depends on the advantage's sign, so the two signs behave differently."
  ],
  svg() { return minimumFrame(); }
});

scene({
  cont: true, id: "positive", act: 1, title: "A positive advantage flattens only the top",
  steps: [
    "Keep the positive advantage and trace the objective as the ratio grows. Past 1.2 the curve goes flat, so at 1.5 this token's term gives no gradient at all.",
    "Now say the current probability had dropped to 0.1 instead, a ratio of 0.5. Here the raw product is the smaller one, so the gradient is still there, and it pushes the probability back up."
  ],
  svg() { return positiveFrame(); }
});

scene({
  cont: true, id: "negative", act: 1, title: "A negative advantage flattens only the bottom",
  steps: [
    "Keep that low ratio and flip the advantage to minus 1. Now the clipped product, minus 0.8, is smaller than the raw minus 0.5, so PPO takes it, and the curve goes flat below the lower bound.",
    "Go back to a ratio of 1.5. This time the raw product is the smaller one, so the gradient with respect to the log probability is minus 1.5, and it pushes the probability down."
  ],
  svg() { return negativeFrame(); }
});

scene({
  cont: true, id: "limit", act: 1, title: "Clipping removes the push but sets no limit",
  steps: [
    "So outside the range, either sign can still get a gradient, as long as the probability moved the wrong way for its advantage.",
    "And a flat branch doesn't hold the token in place. Other tokens still update the parameters it shares with them, so its ratio can keep drifting past the bound."
  ],
  svg() { return limitFrame(); }
});

scene({
  cont: true, id: "weight", act: 2, title: "CISPO clips the importance weight",
  steps: [
    "What if a token kept its gradient past the bound? CISPO does that by treating the ratio as an importance weight and clipping the weight instead. Its general formula allows both a floor and a ceiling.",
    "In the MiniMax experiments the floor was switched off and only the ceiling was tuned. Here we set the ceiling to 1.2, so a ratio of 0.5 passes through unchanged."
  ],
  svg() { return weightFrame(); }
});

scene({
  cont: true, id: "gradient", act: 2, title: "The gradient passes through the log probability",
  steps: [
    "At a ratio of 1.5, the weight is capped at 1.2. A stop-gradient then treats that weight as a constant during backpropagation.",
    "The gradient flows through the log probability instead, scaled by the weight and the advantage. With an advantage of 1 it comes out at 1.2, where PPO gave zero."
  ],
  svg() { return gradientFrame(); }
});

scene({
  id: "answer", act: 2, title: "PPO flattens the objective where CISPO caps a weight",
  steps: [
    "So PPO silences a token in two cases, a positive advantage with the ratio above the ceiling, or a negative advantage with the ratio below the floor. Both are one rule. The gradient stops only once the ratio has moved past the bound its advantage was pushing it toward.",
    "CISPO keeps a gradient in both cases, as long as the advantage isn't zero. The price is that a capped weight can bias the gradient estimate."
  ],
  svg() { return answerFrame(); }
});

const narrated={
 ratio:[[old,current],[right,good]],raw:[[],[good,raw(right,good)]],
 minimum:[[lo,hi],[objective(right,good),raw(right,good)]],positive:[[hi,right],[lowerP,left]],
 negative:[[Math.abs(bad),-clipped(left)*bad,-left*bad],[right,-slope(right,bad)]],
 weight:[[],[cap,left]],gradient:[[right,weight(right)],[good,cispo(right,good)]]
};
if(!(left<lo&&right>hi&&good===1&&bad===-1&&cap===hi)) throw Error('thresholds');
for(const a of [good,bad]) for(const r of [left,1,right]) {
  const h=1e-6, numerical=(objective(r*Math.exp(h),a)-objective(r*Math.exp(-h),a))/(2*h);
  if(Math.abs(numerical-slope(r,a))>1e-8||!cispo(r,a)) throw Error('derivative');
}
for(const sc of SCENES) {
  const vals = sc.steps.map(line=>(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number));
  const expected = sc.steps.map((_,i)=>(narrated[sc.id]||[])[i]||[]);
  if(JSON.stringify(vals)!==JSON.stringify(expected)) throw Error('narration '+sc.id);
}

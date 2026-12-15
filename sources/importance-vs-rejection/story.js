/* ---------- the story ---------- */
const ACTS = ["The wrong mix", "Importance sampling", "Rejection sampling", "The choice"];
const RAIL = ["Draws", "Weights", "Acceptance", "Choice"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter() { return ""; }
// Shared stage conventions. A carried drawing has no entrance animation.
const label = (x,y,t,size=27,col="ink",o={}) => T(x,y,String(t),{size,col,a:"middle",w:640,...o});
const reveal = (s,d=.55,fx="rise") => ({s,d,fx});
const lift = my => ({m:0,my,md:.08});
const pc = v => Math.round(100*v)+"%";
const strip = (x,y,w,h,col,o={}) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+Math.min(6,w/2,h/2)+'"'+at(o,"c-"+col)+'/>';

// Index 0 is a star, index 1 a dot. Values here are exact probabilities.
const target=[.5,.5], proposal=[.25,.75], scores=[1,0], draws=[1,0,1,1];
const ratio=target.map((p,i)=>p/proposal[i]), bound=Math.max(...ratio), loose=bound*2;
const accept=ratio.map(r=>r/bound), retained=accept.map((a,i)=>a*proposal[i]);
const total=xs=>xs.reduce((s,v)=>s+v,0), rate=total(retained);
const raw=draws.map(i=>scores[i]), weighted=draws.map(i=>scores[i]*ratio[i]);
const mean=xs=>total(xs)/xs.length, rare=.01, spike=target[0]/rare;
const variance=q=>target[0]**2*(1/q-1);
const frac=v=>Number.isInteger(v)?String(v):Math.round(v*3)+"/"+3;
function token(x,y,i,r=30,o={}) {
  if(i) return circ(x,y,r*.79,{col:"orange",...o});
  const path=Array.from({length:10},(_,j)=>{
    const a=j*Math.PI/5,t=j%2?r*.48:r;
    return (j?"L":"M")+(x+t*Math.sin(a))+" "+(y-t*Math.cos(a));
  }).join("");
  return '<path d="'+path+'Z"'+at(o,"c-blue")+'/>';
}
function pool(y,p,name) {
  const w=680;
  let s=label(175,y+10,name,29);
  p.forEach((v,i)=>{
    const x=315+(i?w*p[0]:0),mid=x+w*v/2;
    s+=strip(x+3,y-49,w*v-6,98,i?"orange-soft":"blue-soft");
    s+=token(mid-42,y,i,26)+label(mid+26,y+10,pc(v),28,i?"orange-ink":"blue-ink");
  });
  return s;
}
const sampler=()=>pool(383,proposal,"Proposal q");
function batch(y,values,animated=false){
  return values.map((v,j)=>{
    const x=318+j*188,o=animated?reveal(0,.65+j*.22,"pop"):{};
    return G(token(x,y,draws[j],35)+label(x,y+77,v,32),o);
  }).join("");
}
function weight(i) {
  const x=i?850:350;
  return token(x-170,398,i)+label(x-42,408,pc(target[i])+" / "+pc(proposal[i]),29)+
    label(x+75,408,"=")+B(x+110,358,104,80,frac(ratio[i]),{size:33,k:i?"orange":"blue"});
}
const expectation=sub=>'E<tspan baseline-shift="sub" font-size="70%">'+sub+'</tspan>';
const equal=()=>label(600,464,expectation("q")+" [ w · f ]  =  Σ q · (p / q) · f  =  "+expectation("p")+" [ f ]",32,"blue-ink",{raw:true});
function grid(q,y=204) {
  let s="";
  for(let j=0;j<100;j++) s+=token(232+j%20*28,y+Math.floor(j/20)*30,j<Math.round(q*100)?0:1,11);
  return s;
}
const rarePlot=()=>grid(rare)+label(960,242,"q = "+pc(rare),29)+label(960,304,"w = "+spike,42,"blue-ink");
function restoreMarks(){
  let s="";
  for(let j=rare*100;j<proposal[0]*100;j++){
    const x=232+j%20*28,y=59+Math.floor(j/20)*30;
    s+=G(circ(x,y,10,{col:"paper"})+token(x,y,0,11),reveal(0,1+j*.035,"pop"));
  }
  return s;
}
function envelope(){
  let s=label(600,253,"M = max (p / q) = "+bound+"     ·     Mq ≥ p",28,"blue-ink");
  target.forEach((p,i)=>{
    const x=267+i*500,h=110;
    s+=token(x-110,412,i,34)+strip(x,485-proposal[i]*bound*h,126,proposal[i]*bound*h,"line2")+
       strip(x,485-p*h,126,p*h,"blue")+L(x-17,485,x+145,485,{sw:3})+
       label(x+222,393,"Mq = "+proposal[i]*bound,24)+label(x+222,438,"p = "+p,24,"blue-ink");
  });
  return s;
}
function kept(){
  return retained.map((v,i)=>{
    const x=330+540*i;
    return token(x-160,464,i)+label(x+28,474,pc(proposal[i])+" × "+frac(accept[i])+" = "+pc(v),30);
  }).join("");
}
function costLine(y,m,k){
  const prob=1/m;
  return label(172,y+10,"M = "+m,30)+strip(290,y-27,558,54,"line")+
    strip(290,y-27,558*prob,54,"green",{...reveal(k,.8,"grow-x")})+
    label(985,y+10,"1 / "+m+" = "+pc(prob),30,"green-ink",reveal(k,1.25));
}
scene({
  id: "start", act: 0, title: "How do importance sampling and rejection sampling differ?",
  steps: [
    "How do importance sampling and rejection sampling differ?"
  ],
  svg() {
    const title = T(82, 172, ["How do importance sampling", "and rejection sampling", "differ?"], {f:"disp",size:61,w:760,lh:1.14,s:0,fx:"rise"});
    const button = B(82,458,240,60,"Play the story",{k:"solid-blue",a:"start",pad:58,size:21,r:30}) + '<path d="M107 476v24l20-12z" class="c-paper"/>';
    return title + G(button, {s:0,d:.45,act:"play",c:"cta"});
  }
});

scene({
  id: "draw", act: 0, title: "The sampler draws too few stars",
  steps: [
    "A rollout can turn out in countless ways, but here there are only two, a star or a dot, so each distribution fits on one bar. The target is the policy being trained, which gives both outcomes equal chances, and the goal is to estimate how often it produces a star.",
    "But the rollouts came from a sampler, the older policy, and it draws a star only 25% of the time. The distribution the samples come from is called the proposal."
  ],
  svg() {
    return G(pool(198,target,"Target p"),reveal(0,.1))+G(sampler(),reveal(1,.15));
  }
});

scene({
  cont: true, id: "mean", act: 0, title: "A plain average follows the proposal",
  steps: [
    "Take 4 independent draws from that sampler, and score each star 1 and each dot 0.",
    "Averaging the scores gives a Monte Carlo estimate. With more and more draws it settles at 25%, but the number we wanted was 50%."
  ],
  svg() {
    let s=G(sampler(),lift(-271))+batch(247,raw,true);
    s+=label(600,435,"("+raw.join(" + ")+") / "+raw.length+" = "+pc(mean(raw)),36,"orange-ink",reveal(1,.15));
    return s+label(600,504,"q ≠ p",28,"ink2",reveal(1,.85));
  }
});

scene({
  cont: true, id: "weight", act: 1, title: "Weights make up for the missing stars",
  steps: [
    "Stars turn up only half as often as the target wants, so each star should count double.",
    "In general, divide each outcome's target probability by its proposal probability. For a dot, that gives a weight of two thirds."
  ],
  svg() {
    return G(batch(247,raw),lift(-151))+label(600,271,"w = p / q",35,"ink",reveal(0))+
      G(weight(0),reveal(0,1))+G(weight(1),reveal(1,.2));
  }
});

scene({
  cont: true, id: "estimate", act: 1, title: "The weights correct the average",
  steps: [
    "Multiply each score by its weight and divide the sum by all 4 draws. This batch comes out at exactly 50%.",
    "Another batch might miss every star, so one batch can still be off. On average, though, importance sampling is unbiased here, because the proposal probability cancels in the expectation."
  ],
  svg() {
    let s=G(weight(0)+weight(1),lift(-296));
    s+=batch(228,weighted,true);
    s+=label(600,375,"("+weighted.join(" + ")+") / "+weighted.length+" = "+pc(mean(weighted)),34,"green-ink",reveal(0,1.9));
    return s+G(equal(),reveal(1,.2));
  }
});

scene({
  cont: true, id: "variance", act: 1, title: "Rare stars make the estimate jump",
  steps: [
    "Now let the sampler draw a star only 1% of the time. Then a single star carries a weight of 50.",
    "Most scores are zero, and the occasional huge one drives the variance up. If the sampler never draws a star at all, no weight can bring stars back."
  ],
  svg() {
    let s=G(equal(),lift(-363));
    s+=G(rarePlot(),reveal(0,.65));
    s+=label(600,411,"Var (w · f)    "+variance(proposal[0])+"   →   "+variance(rare),30,"orange-ink",reveal(1,.08));
    return s+G(warn(285,491,28)+label(642,500,"q = 0,  p > 0     ·     "+"Missing support",28,"red-ink"),reveal(1,1));
  }
});

scene({
  cont: true, id: "envelope", act: 2, title: "Drawing from the target needs a weight bound",
  steps: [
    "Go back to the original sampler. This time you want to hand someone a sample that follows the target, and a weight can't do that, because a weighted dot is still a dot.",
    "Rejection sampling starts by choosing a constant that covers every probability ratio. The largest ratio here is 2, so scaling the proposal by that much covers the target everywhere."
  ],
  svg() {
    let s=G(rarePlot(),{...lift(-145),x:1});
    s+=G(strip(205,38,578,164,"paper")+strip(824,49,254,165,"paper")+label(960,97,"q = "+pc(proposal[0]),29)+
      label(960,159,"w = "+ratio[0],42,"blue-ink")+
      grid(rare,59)+restoreMarks(),{s:0,d:1,x:1});
    s+=G(token(380,396,1,49)+label(600,408,"× "+frac(ratio[1])+"   →",40)+token(812,396,1,49),{...reveal(0,2),x:1});
    return s+G(sampler(),{...reveal(1,.2),m:1,my:-274,md:.2})+G(envelope(),reveal(1,1));
  }
});

scene({
  cont: true, id: "accept", act: 2, title: "A random test turns the bound into a sample",
  steps: [
    "Dividing each weight by that bound gives an acceptance probability. So every star is kept, and each dot is kept with probability one third, decided by a fresh random draw.",
    "That makes a quarter of all proposals accepted stars and another quarter accepted dots. So among the samples you keep, stars and dots are equally likely."
  ],
  svg() {
    let s=G(envelope(),lift(-186));
    s+=label(600,361,"a = p / (M q)     ·     u ~ U(0, 1)     ·     u ≤ a",30,"blue-ink",reveal(0));
    accept.forEach((a,i)=>{
      const x=330+540*i;
      s+=G(token(x-182,469,i)+strip(x-101,453,200,32,"line")+strip(x-101,453,200*a,32,"green")+
        label(x+180,480,frac(a),31,"green-ink"),{...reveal(0,.95+i*.3),x:1});
    });
    return s+G(kept(),reveal(1,.28));
  }
});

scene({
  cont: true, id: "cost", act: 2, title: "A loose bound wastes draws",
  steps: [
    "Together, that's an acceptance rate of 50%. When both distributions are normalized, the rate is one over the bound.",
    "If you use 4 as the bound instead, the mix you keep is still right, but you accept only 25% of the proposals."
  ],
  svg() {
    let s=G(kept(),lift(-357));
    s+=label(600,211,"P("+ "accept" +") = Σ q · p / (M q) = 1 / M",30,"ink",reveal(0));
    return s+G(costLine(314,bound,0),reveal(0,.7))+G(costLine(456,loose,1),reveal(1,.1));
  }
});

scene({
  id: "answer", act: 3, title: "Pick the method by what you need back",
  steps: [
    "So to estimate an average, use importance sampling and weight the scores. Make sure the proposal can draw everything that contributes, and keep an eye on the variance.",
    "To hand back samples from the target, use rejection sampling. It needs an envelope that covers the target everywhere, and the tighter that envelope, the fewer draws you waste.",
    "In reinforcement learning, filtering rollouts by reward or keeping the best of several follows neither rule, so what comes out isn't automatically a sample from the target you chose."
  ],
  svg() {
    let s="";
    [ ["Importance sampling","Weighted mean","Support and variance"],
      ["Rejection sampling","Target draw","Envelope and acceptance rate"],
      ["Reward filters · best-of-N","Selected candidate","Check the output distribution"]
    ].forEach(([method,result,limit],j)=>{
      const y=128+j*160;
      const icon=j===0?token(115,y,0)+label(190,y+9,"× "+ratio[0],30):
        j===1?token(115,y,1)+badge(194,y,26,"ok"):token(115,y,0)+token(194,y,1)+badge(217,y-19,14,"ok");
      s+=G(icon+T(285,y-3,method,{size:30,w:740})+T(285,y+39,limit,{size:24,col:"ink2"})+
        B(804,y-40,318,80,result,{k:["blue","green","amber"][j],size:25}),reveal(j,.1));
      if(j) s+=L(80,y-80,1120,y-80,{s:j});
    });
    return s;
  }
});
// Spoken fractions are words in both languages.
if (ratio[0]!==2 || ratio[1]!==2/3 || accept[0]!==1 || accept[1]!==1/3 ||
    !retained.every(v=>v===1/4) || rate!==1/bound || variance(rare)<=variance(proposal[0]) ||
    !target.every((p,i)=>p===retained[i]/rate)) throw Error('fractions');
const percent=v=>100*v;
const spoken=[[],[],[percent(proposal[0])],[raw.length,...scores],[percent(mean(raw)),percent(target[0])],
  [],[],[raw.length,percent(mean(weighted))],[],[percent(rare),spike],[],[],[bound],[],[],
  [percent(rate)],[loose,percent(1/loose)],[],[],[]];

// Both scripts keep the same ordered numeric literals. Compare every beat to its inputs.
const beats = SCENES.flatMap(sc=>sc.steps);
if (beats.length!==spoken.length) throw Error('step count');
beats.forEach((line,i)=>{
  const nums = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if (JSON.stringify(nums)!==JSON.stringify(spoken[i])) throw Error('spoken values at step '+i+' '+nums);
});

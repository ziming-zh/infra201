/* ---------- the story ---------- */
const ACTS = ["A preference pair", "Implicit reward", "What the model learns"];
const RAIL = ["Pair", "Reward", "Bias"];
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

// Toy conditional probabilities of full responses. A third bucket holds all other text.
const aTerm=8, bTerm=7, answer=aTerm+bTerm, answers=[answer,answer+1];
const ref=[.2,.4], policyP=[.4,.2], beta=.5, offset=0;
const ratios=policyP.map((p,i)=>p/ref[i]), logs=ratios.map(Math.log);
const values=logs.map(z=>beta*z+offset), gap=values[0]-values[1];
const sigmoid=t=>1/(1+Math.exp(-t)), preference=sigmoid(gap), loss=-Math.log(preference);
const rounded=v=>Number(v.toFixed(2));
const signed=v=>(v<0?"−":"+")+Math.abs(v).toFixed(2);
const names=["A","B"], colors=["blue","orange"];
const side=i=>332+536*i, sumText=aTerm+" + "+bTerm;
const promptLine=()=>label(600,120,sumText+" = ?",54);
const keyLabel=(x,y,i)=>circ(x,y,29,{col:colors[i]+"-soft"})+label(x,y+10,names[i],29,colors[i]+"-ink");
function response(i,mode=-1,y=295){
  const full=mode===i;
  const base=10, carry=base-aTerm, rest=bTerm-carry;
  const text=full?aTerm+" + ("+carry+" + "+rest+") = "+base+" + "+rest+" = "+answers[i]:String(answers[i]);
  return keyLabel(157,y,i)+B(222,y-41,full?588:188,82,text,{k:colors[i],size:33,r:17});
}
function pair(mode) {
  return response(0,mode,196)+response(1,mode,326);
}
const verdict=()=>B(397,425,406,88,"A ≻ B",{k:"green",size:36,sub:"Recorded preference",ss:20});
const pill=(x,y,t,w=276,color="blue")=>B(x-w/2,y-39,w,78,t,{k:color,size:29,r:16});
function probs(i,y,model,probs){
  const x=side(i),p=probs[i];
  return label(x-150,y+8,model,22,"ink2")+strip(x-70,y-19,193,38,"line")+
    strip(x-70,y-19,193*p,38,colors[i])+label(x+182,y+9,pc(p),26,colors[i]+"-ink");
}
function ratioCards(y=360){
  return ratios.map((r,i)=>pill(side(i),y,names[i]+"     "+pc(policyP[i])+" / "+pc(ref[i])+"  =  "+r,397,colors[i])).join("");
}
const logCards=()=>logs.map((v,i)=>label(side(i),472,"ln "+ratios[i]+" ≈ "+signed(v),31,colors[i]+"-ink")).join("");
const referenceSymbol='π<tspan baseline-shift="sub" font-size="70%">ref</tspan>';
const rewardFn=()=>label(600,262,"r(x, y) = β ln [ π(y | x) / "+referenceSymbol+"(y | x) ] + C(x)",33,"ink",{raw:true});
function rewardCards() {
  return values.map((v,i)=>pill(side(i),457,names[i]+"     "+signed(v),315,colors[i])).join("");
}
function sigmoidPlot() {
  const X=t=>372+109*t,Y=p=>521-219*p;
  let s=L(X(-2),Y(0),X(2.1),Y(0))+L(X(0),Y(0),X(0),Y(1));
  const pts=Array.from({length:101},(_,j)=>j/25-2);
  s+=P(pts.map((v,i)=>(i?"L":"M")+X(v)+" "+Y(sigmoid(v))).join(""),{col:"blue",sw:5,s:1,fx:"draw"});
  return s+L(X(gap),Y(0),X(gap),Y(preference),{col:"green",dash:true})+
    L(X(gap),Y(preference),X(2.18),Y(preference),{col:"green",dash:true})+
    circ(X(gap),Y(preference),10,{col:"green",...reveal(1,.85,"pop")})+
    label(X(gap),548,rounded(gap),22,"ink2");
}
const pred=()=>B(641,338,388,106,"σ(Δ) ≈ "+pc(preference),{k:"green",size:37,sub:"Preference probability",ss:21});
const update=()=>pill(600,438,"θ → θ′",235);
const audit=()=>label(600,487,"Preference flips"+"    /    "+"Arithmetic accuracy",28,"ink2");
scene({
  id: "start", act: 0, title: "Where does DPO get its reward?",
  steps: [
    "Where does direct preference optimization, or DPO, get its reward?"
  ],
  svg() {
    const title = T(82, 172, ["Where does DPO", "get its reward?"], {f:"disp",size:61,w:760,lh:1.14,s:0,fx:"rise"});
    const button = B(82,458,240,60,"Play the story",{k:"solid-blue",a:"start",pad:58,size:21,r:30}) + '<path d="M107 476v24l20-12z" class="c-paper"/>';
    return title + G(button, {s:0,d:.45,act:"play",c:"cta"});
  }
});

scene({
  id: "pair", act: 0, title: "A preference only says which answer won",
  steps: [
    "Standard DPO samples no rollouts and trains no reward model, because a fixed set of recorded answer pairs stands in for both. Take one pair whose right answer anyone can check. Asked what 8 plus 7 is, one answer works through the sum and gets 15, and the other says 16 with no working.",
    "A reviewer prefers the worked answer, and the record says only that A beat B. There's no score attached."
  ],
  svg() {
    let s=G(promptLine(),reveal(0,.1));
    s+=G(response(0,0,234)+response(1,0,349),reveal(0,.58));
    return s+badge(868,234,28,"ok",reveal(1,.05,"pop"))+G(verdict(),reveal(1,.5));
  }
});

scene({
  cont: true, id: "reference", act: 0, title: "Compare each answer to a fixed reference",
  steps: [
    "To learn from the pair, DPO asks a frozen reference model how likely each complete answer is. Say it gives the winner 20% and the loser 40%.",
    "Then it asks the same of the policy being trained, which gives the winner 40% and the loser 20%. Every other possible answer shares the rest."
  ],
  svg() {
    let s=G(verdict(),lift(-368));
    names.forEach((_,i)=>{
      s+=G(keyLabel(side(i),212,i),reveal(0,.62));
      s+=G(probs(i,316,"Ref",ref),reveal(0,1+i*.28,"grow-x"));
      s+=G(probs(i,448,"Policy",policyP),reveal(1,.2+i*.28,"grow-x"));
    });
    return s;
  }
});

scene({
  cont: true, id: "ratio", act: 1, title: "The policy shifts probability relative to the reference",
  steps: [
    "Divide each policy probability by the reference's. Compared with the reference, the policy makes the winner twice as likely and the loser half as likely.",
    "Taking the natural log turns those ratios into amounts you can add, so doubling and halving become equal steps up and down."
  ],
  svg() {
    let s="";
    names.forEach((_,i)=>{
      s+=G(probs(i,316,"Ref",ref)+probs(i,448,"Policy",policyP),lift(-216));
      s+=arrow(side(i),264,side(i),307,0,.6);
    });
    return s+G(ratioCards(),reveal(0,1.08))+G(logCards(),reveal(1,.25));
  }
});

scene({
  cont: true, id: "reward", act: 1, title: "A scaled log ratio acts as a reward",
  steps: [
    "DPO scales that log ratio by a positive coefficient called beta, and treats the result as the answer's reward, up to an offset that depends only on the prompt. This reward is never trained or stored on its own, which is why it's called implicit.",
    "With beta at 0.5 and the offset at zero, the winner's reward is about plus 0.35 and the loser's about minus 0.35."
  ],
  svg() {
    let s=G(logCards(),lift(-360))+G(rewardFn(),reveal(0,.7));
    s+=label(600,358,"β = "+beta+"     ·     C(x) = "+offset,29,"ink2",reveal(1,.15));
    return s+G(rewardCards(),reveal(1,.64,"pop"));
  }
});

scene({
  cont: true, id: "gap", act: 1, title: "Subtracting cancels the shared offset",
  steps: [
    "Now subtract the loser's reward from the winner's. Both answers come from the same prompt, so the offset cancels, and the gap, worked out before rounding, is about 0.69.",
    "A sigmoid turns that gap into the probability that a reviewer prefers the winner, here about 67%. So the policy's own probabilities now predict the label."
  ],
  svg() {
    let s=G(rewardCards(),lift(-351));
    s+=label(600,222,"Δ = β (ln "+ratios[0]+" − ln "+ratios[1]+") ≈ "+rounded(gap),33,"ink",reveal(0,.6));
    s+=label(600,340,"+ C(x) − C(x)",37,"ink2",{...reveal(0,.8),x:1});
    s+=L(452,328,748,328,{col:"red",sw:4,s:0,x:1,d:1.55,fx:"draw"});
    return s+G(sigmoidPlot(),reveal(1,.1))+G(pred(),reveal(1,1.14));
  }
});

scene({
  cont: true, id: "loss", act: 1, title: "Each pair gives a training loss",
  steps: [
    "The loss is the negative log of that probability. Lowering it pushes the policy to favor the winner even more, compared with the reference.",
    "All this needs is the recorded pairs and a reference that stays fixed, so standard DPO trains offline, without a separate reward model."
  ],
  svg() {
    let s=G(pred(),{m:0,mx:-235,my:-275});
    s+=label(600,261,"L = −ln σ(Δ) ≈ "+rounded(loss),37,"ink",reveal(0,.7));
    s+=arrow(600,298,600,382,0,1.11);
    s+=G(update(),reveal(0,1.55));
    s+=G(pill(247,438,"Fixed reference",286,"orange"),reveal(1,.1));
    s+=G(pill(948,438,"Offline pairs",263,"green"),reveal(1,.3));
    return s+arrow(399,438,470,438,1,.8)+arrow(804,438,733,438,1,.8);
  }
});

scene({
  cont: true, id: "shortcut", act: 2, title: "Correctness and length both explain this label",
  steps: [
    "Look again at the winning answer, though. It's correct, and it's also longer, and this pair alone can't tell which of the two won it.",
    "If longer answers keep winning across the data, the policy may learn to pad its answers even when the arithmetic is wrong. That's one way to game a preference signal."
  ],
  svg() {
    let s=G(update(),lift(-350));
    s+=G(pair(0),reveal(0,.6));
    s+=G(badge(858,196,24,"ok")+label(990,205,"Correct",25,"green-ink"),reveal(0,.99));
    s+=G(L(425,261,810,261,{col:"orange",sw:3})+label(952,269,"Longer",25,"orange-ink"),reveal(0,1.38));
    s+=G(strip(425,294,382,64,"orange-soft")+label(615,335,"Extra words",24,"orange-ink"),reveal(1,.12,"grow-x"));
    return s+G(badge(858,326,24,"bad")+label(983,335,"Still wrong",25,"red-ink"),reveal(1,.88));
  }
});

scene({
  cont: true, id: "test", act: 2, title: "Change the length and keep the math fixed",
  steps: [
    "To test for that shortcut, give both answers the same format and length. If the policy still favors the correct one more than the reference does, length wasn't the whole story.",
    "Then give the wrong answer the longer working. On held-out problems, count how often the preference flips to it, and measure arithmetic accuracy on its own."
  ],
  svg() {
    let s=G(pair(0),{m:0,my:-69,x:1});
    // Cover only the old answer bubble. Preserve the A and B labels.
    s+=G(strip(204,68,630,118,"paper")+B(222,86,188,82,String(answer),{k:"blue",size:33,r:17}),{...reveal(0,.95),x:1});
    s+=label(600,427,"Matched length",30,"blue-ink",{...reveal(0,1.38),x:1});
    s+=G(pair(1),reveal(1,.23));
    s+=G(pill(780,194,"Δ > 0 ?",224)+label(780,267,"Preference for A",25,"ink2"),{...reveal(0,1.48),x:1});
    return s+G(audit(),reveal(1,.85));
  }
});

scene({
  id: "answer", act: 2, title: "The reward is the policy's shift from the reference",
  steps: [
    "So DPO's reward is hidden in the policy itself. It's how far the policy has moved an answer's probability away from the reference, on a log scale and times beta, and only the difference between the two answers in a pair matters.",
    "That's why there's no separate reward model to train. But it also means a bias in the comparisons becomes a bias in the reward, so test the skill itself separately."
  ],
  svg() {
    let s=label(600,99,"DPO",29,"blue-ink",reveal(0,.1));
    s+=G(rewardFn(),{s:0,d:.42,m:0,my:-67});
    s+=G(pill(278,309,"A ≻ B",218,"green")+pill(844,309,"L = −ln σ("+ "Δ" +")",348),reveal(0,.85));
    s+=arrow(408,309,648,309,0,1.15);
    s+=G(label(600,433,"Δ = r(A) − r(B)",32),reveal(0,1.6));
    return s+G(audit(),reveal(1,.33));
  }
});
if(answers[0]!==aTerm+bTerm||ratios[0]!==2||ratios[1]!==.5||
   Math.abs(gap-beta*Math.log(ratios[0]/ratios[1]))>1e-10||
   Math.abs(preference-2/3)>1e-10) throw Error('preference pair');
const spoken=[[],[aTerm,bTerm,...answers],[],ref.map(v=>v*100),policyP.map(v=>v*100),
  [],[],[],[beta,...values.map(v=>rounded(Math.abs(v)))],[rounded(gap)],[Math.round(preference*100)],
  [],[],[],[],[],[],[],[]];

// Both scripts keep the same ordered numeric literals. Compare every beat to its inputs.
const beats = SCENES.flatMap(sc=>sc.steps);
if (beats.length!==spoken.length) throw Error('step count');
beats.forEach((line,i)=>{
  const nums = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if (JSON.stringify(nums)!==JSON.stringify(spoken[i])) throw Error('spoken values at step '+i+' '+nums);
});

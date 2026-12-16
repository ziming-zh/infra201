/* ---------- the story ---------- */
const ACTS = ["Choosing targets", "Loss and gradients", "The first update"];
const RAIL = ["Targets", "Loss", "Update"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(){return "";}

// Synthetic packed pair. The model has a single shared bias and two logits [0,w].
// Each segment ends independently. Padding, BOS and EOS are absent in this fixture.
const data = [
  {name:'A', prompt:[0,0], answer:[1]},
  {name:'B', prompt:[1,0], answer:[1]}
];
const initial=0, lr=.2, classes=[0,1];
const inputs=data.map(r=>[...r.prompt,...r.answer]);
const slots=inputs.map((r,i)=>r.map((t,j)=>({
  token:t, pos:j, prompt:j<data[i].prompt.length,
  label:j+1<r.length?r[j+1]:null, selected:j+1>=data[i].prompt.length && j+1<r.length
})));
const soft=w=>1/(1+Math.exp(-w)), avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
function evaluate(extraShift) {
  const mask=slots.map(seg=>seg.map((token,j)=>token.label!==null && !!seg[j+extraShift]?.selected));
  const labels=slots.flatMap((seg,i)=>seg.filter((t,j)=>mask[i][j]).map(t=>t.label));
  const p=soft(initial), probs=[1-p,p];
  const nll=labels.map(y=>-Math.log(probs[y]));
  const loss=avg(nll), grad=avg(labels.map(y=>p-y));
  const weight=initial-lr*grad;
  return {mask,labels,p,probs,nll,loss,grad,weight,next:soft(weight)};
}
const ref=evaluate(0), port=evaluate(1), fixed=evaluate(0);
const round3=x=>+x.toFixed(3);
const signed=x=>(x>0?'+':x<0?'−':'')+Math.abs(x);
const ct=(x,y,t,o={})=>T(x,y,t,{a:'middle',size:25,w:650,...o});
const note=(x,y,t,o={})=>ct(x,y,t,{size:21,col:'ink2',w:550,...o});
const pill=(x,y,w,t,k,o={})=>B(x-w/2,y-27,w,54,t,{size:23,k,r:27,...o});
const col=(i,j)=>[232,738][i]+150*j;
const center=i=>col(i,1);
const lane=i=>331+538*i;
const role=t=>t.prompt?"Prompt":"Answer";
const nameFor=i=>i?"New loop":"Reference";
const pathColor=i=>i?'orange':'blue';
function tiles(fn) {return slots.map((seg,i)=>seg.map((t,j)=>fn(t,i,j,col(i,j))).join('')).join('')}
function packed(o={}) {
  return G(tiles((t,i,j,x)=>B(x-55,161,110,82,t.token,{size:36,k:t.prompt?'card':'green',r:12}))+
    data.map((r,i)=>ct(center(i),119,r.name,{size:30,col:'ink2'})).join('')+
    L(600,89,600,264,{dash:true,col:'ink3'}),o);
}
function target(t,i,j,x) {
  const ok=t.label!==null;
  return B(x-55,338,110,72,ok?t.label:'—',{k:!ok?'ghost':t.selected?'green':'panel',size:33,dash:!ok,r:12});
}
function targetRow(o={}) {
  return G(tiles(target)+T(40,383,"Labels",{size:23,w:650,col:'ink2'}),o);
}
function selection(i,y,move) {
  const r=i?port:ref, k=pathColor(i);
  let s=T(40,y+8,nameFor(i),{w:650,size:22,col:k+'-ink'});
  s+=tiles((t,a,j,x)=>{
    if(t.label===null)return ct(x,y+9,'—',{col:"ink3"});
    return B(x-55,y-35,110,70,"",{k:'ghost',r:12})+
      (!r.mask[a][j]?ct(x,y+9,'·',{size:38,col:'ink3',s:move?1:0,d:move?1:.8}):'');
  });
  data.forEach((d,a)=>{
    const to=r.mask[a].indexOf(true), from=ref.mask[a].indexOf(true);
    const x=col(a,from), end=col(a,to);
    const box=B(x-55,y-35,110,70,"",{k,r:12});
    s+=G(box,move?{m:1,mx:end-x,md:.45}:{});
    s+=ct(end,y+11,r.labels[a],{size:32,w:750,col:k+'-ink',s:move?1:0,d:move?1:.4,fx:'pop'});
  });
  return s;
}
function pairTag(o={}) {
  let s='';
  [ref,port].forEach((r,i)=>{
    s+=pill(lane(i),501,395,nameFor(i)+"   ·   y = ["+r.labels.join(', ')+"]",pathColor(i));
  });
  return G(s,o);
}
function gauge(o={}) {
  const w=640, x=600-w/2;
  let s=ct(600,400,"Next token",{size:22,col:'ink2'});
  classes.forEach((t,i)=>{
    const width=ref.probs[i]*w, a=i?x+ref.probs[0]*w:x;
    s+=B(a+2,425,width-4,76,t+"   →   "+ref.probs[t],{k:i?'green':'panel',size:30,r:12});
  });
  return G(s,o);
}
function lossPair(o={}) {
  return G([ref,port].map((r,i)=>B(lane(i)-213,421,426,94,nameFor(i),{
    k:pathColor(i),size:22,sub:"loss ≈ "+round3(r.loss),ss:28
  })).join('') + ct(600,481,"=",{size:37}),o);
}
function gradPair(o={}) {
  return G([ref,port].map((r,i)=>B(lane(i)-232,405,464,117,
    (i?"Prompt":"Answer")+" · y = ["+r.labels.join(', ')+"]",{
      k:pathColor(i),size:24,sub:"g = "+r.p+" − "+avg(r.labels)+" = "+signed(r.grad),ss:26
    })).join(''),o);
}
const wx=w=>600+290*w/Math.abs(ref.weight);
function axis() {
  return L(125,401,1075,401,{sw:3,col:'line2'})+
    [port.weight,initial,ref.weight].map(w=>L(wx(w),389,wx(w),414,{col:'ink2',sw:2.4})+
      ct(wx(w),460,signed(w),{size:28,col:'ink2'})).join('')+
    ct(1110,408,'w',{size:25,f:'mono',col:'ink2'});
}
function marker(w,i,o={},merge=false) {
  const x=wx(w), y=346;
  return G(pill(x,y,221,nameFor(i),pathColor(i))+
    G(L(x,y+27,x,401,{sw:3,col:pathColor(i)})+circ(x,401,10,{col:pathColor(i)}),merge?{x:1}:{}),o);
}
function startBtn(){
  return G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
    '<path d="M104 474v24l20-12z" class="c-paper"/>',{s:0,d:.5,act:"play",c:"cta"});
}

scene({
  id: "start", act: 0, title: "Can a matching loss still give the opposite update?",
  steps: [
    "Can two fine-tuning loops report the same loss and still move the model in opposite directions?"
  ],
  svg() {
    return T(78,212,["Can a matching loss still","give the opposite update?"],{f:'disp',size:63,w:750,lh:1.2,s:0,fx:'rise'})+
      T(82,381,"Infra 201 · model training",{size:19,f:'mono',col:'ink3',ls:1,s:0,d:.3})+
      startBtn();
  }
});

scene({
  id: "pack", act: 0, title: "Both loops get the same tiny batch",
  steps: [
    "In fine-tuning, each example is a prompt followed by an answer, and only the answer gets scored. Both loops get the same examples here, kept small enough that every probability can be read straight off the screen.",
    "The vocabulary has only two tokens. Examples A and B are packed into one row, each a short prompt followed by a single answer token.",
    "For a fair comparison, freeze this batch. Both loops should see the same token IDs, positions that restart at the boundary, and attention that stays inside each example."
  ],
  svg() {
    let s=G(pill(322,257,326,"Prompt","card")+AR(506,257,685,257,{sw:3,col:'ink2',fx:""})+
      pill(877,257,326,"Answer","green")+ct(877,335,"Score this",{col:'green-ink'}),{s:0,x:1,fx:'rise'});
    s+=packed({s:1,d:.27,fx:'rise'});
    data.forEach((r,i)=>{
      s+=G(note(col(i,0)+75,293,"Prompt")+note(col(i,2),293,"Answer",{col:'green-ink'}),{s:1,d:.6});
    });
    s+=G(T(40,379,"Position",{size:22,w:620,col:'ink2'})+
      tiles((t,i,j,x)=>ct(x,379,t.pos,{size:24,f:'mono',col:'ink2'}))+
      L(600,265,600,524,{dash:true,col:'ink3'}),{s:2,fx:'rise'});
    for(let i=0;i<data.length;i++){
      s+=G(pill(center(i),476,386,"Attention within "+data[i].name,"blue"),{s:2,d:.4+i*.3,fx:'rise'});
    }
    return s;
  }
});

scene({
  cont: true, id: "shift", act: 0, title: "A prediction is scored against the next token",
  steps: [
    "Each position in the row predicts the token to its right. So its label is a copy of that next token, written underneath it.",
    "A's last token has nothing after it inside A, and B's first token doesn't continue A, so that position gets no label. The last position of B gets none either.",
    "That leaves each example with two targets. The first still belongs to the prompt, and only the second is the answer the model should learn."
  ],
  svg() {
    let s=packed()+T(40,211,"Input",{size:23,col:'ink2',w:650})+
      T(40,383,"Labels",{size:23,w:650,col:'ink2',s:0})+
      L(600,265,600,523,{col:'ink3',dash:true,s:0});
    s+=tiles((t,i,j,x)=>{
      if(t.label===null)return G(target(t,i,j,x),{s:1,d:.45,fx:'rise'});
      const d=j*.45;
      return AR(col(i,j+1),251,x,327,{s:0,d,sw:3,col:t.selected?'green':'ink3',dur:.62})+
        G(target(t,i,j,x),{s:0,d:d+.53,fx:'pop'})+
        note(x,459,role(slots[i][j+1]),{s:2,fx:'rise',col:t.selected?'green-ink':'ink2'});
    });
    return s+G(L(col(1,0),251,col(0,2),327,{col:'red',sw:3,dash:true})+
      XX(600,300,32,'red',{sw:5}),{s:1,fx:'rise'});
  }
});

scene({
  cont: true, id: "mask", act: 0, title: "An extra shift selects the last prompt token",
  steps: [
    "A loss mask marks which of those targets count, so it has to line up with the shifted labels. The reference loop's mask picks the answer token, 1, in each example.",
    "Now suppose the new loop shifts the mask left one more time. Then it picks the last prompt token, 0, in each example instead.",
    "Both loops still pick two positions, so a check that only counts them would miss this bug."
  ],
  svg() {
    return targetRow({m:0,my:-258,md:.2})+
      G(selection(0,255,false),{s:0,d:.65,fx:'rise'})+
      G(selection(1,382,true),{s:1,fx:'rise'})+
      pairTag({s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "forward", act: 1, title: "The model can still produce identical scores",
  steps: [
    "To see why it matters, keep those two sets of targets and shrink the model to one trainable bias, w. Both loops start with w at 0.",
    "At every position, the first token gets a raw score of zero and the second gets w, so both loops compute exactly the same scores.",
    "Softmax turns those scores into probabilities, and since the two scores are equal, each token gets 0.5."
  ],
  svg() {
    return pairTag({m:0,my:-400,md:.25})+
      modInit()+
      B(281,281,638,74,"["+classes[0]+", w]    →    ["+classes[0]+", "+initial+"]",{k:'panel',size:32,s:1,fx:'rise'})+
      T(130,329,"Logits",{size:23,w:620,col:'ink2',s:1})+
      gauge({s:2,fx:'grow-x'})+
      T(130,471,"Softmax",{size:23,w:620,col:'ink2',s:2});
  }
});

function modInit() {
  return G(ct(600,216,"w = "+initial,{size:41,f:'disp',w:760})+
    L(lane(0),155,510,200,{sw:2.5,col:'blue'})+L(lane(1),155,690,200,{sw:2.5,col:'orange'}),
    {s:0,d:.85,fx:'rise'});
}

scene({
  cont: true, id: "loss", act: 1, title: "Different targets can have exactly the same loss",
  steps: [
    "Each loop now looks up the probability of its own targets. Because both tokens are equally likely, the reference and the new loop both find 0.5.",
    "The cross-entropy for one target is minus the natural log of its probability, which comes to about 0.693 at every selected position.",
    "Averaged over each loop's targets, the two losses agree exactly. But will the first update of the weight agree too?"
  ],
  svg() {
    let s=gauge({m:0,my:-310,md:.22});
    [ref,port].forEach((r,i)=>{
      s+=G(ct(lane(i),311,"y = ["+r.labels.join(', ')+"]",{size:29,col:pathColor(i)+'-ink'})+
        ARC([600+(i?-152:152),200,600+(i?-152:152),233,lane(i),243,lane(i),273],{sw:3,col:pathColor(i),fx:""}),{s:0,d:.95,fx:'rise'});
    });
    return s+ct(600,381,"−ln("+ref.p+")  ≈  "+round3(ref.loss),{s:1,size:37,f:'disp',w:740,fx:'rise'})+
      lossPair({s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "gradient", act: 1, title: "The slope depends on which token was selected",
  steps: [
    "Not necessarily, because two equal losses can still have different slopes. Call the target y, and call p the probability of token 1, which rises as w grows.",
    "Written out, the loss is the log of the softmax denominator minus the target's score. Its derivative with respect to w is p minus y.",
    "The reference's targets are both 1, so its mean gradient is negative 0.5. The shifted mask picks two zeros instead, which gives positive 0.5."
  ],
  svg() {
    return lossPair({m:0,my:-362,md:.2})+
      ct(600,217,"p = P(y = "+classes[1]+") = exp(w) / ("+classes[1]+" + exp(w))",{s:0,d:.85,size:27,fx:'rise'})+
      G(ct(600,290,"L = ln("+classes[1]+" + exp(w)) − y · w",{size:28})+
        ct(600,363,"g = dL/dw = p − y",{size:36,w:745,f:'disp',col:'blue-ink'}),{s:1,fx:'rise'})+
      gradPair({s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "update", act: 2, title: "The first step moves the same weight in opposite directions",
  steps: [
    "Now take one step of plain gradient descent. Each loop starts at 0 and subtracts its gradient times a learning rate of 0.2.",
    "The reference subtracts a negative number, so its weight moves right to positive 0.1, and the answer becomes more likely.",
    "The new loop moves left, to negative 0.1. The scores, the counts and the loss all matched, and still its update went the wrong way."
  ],
  svg() {
    let s=gradPair({m:0,my:-342,md:.25})+
      ct(600,260,"w′ = "+initial+" − "+lr+" × g",{s:0,d:.9,size:36,f:'disp',w:740,fx:'rise'})+
      G(axis(),{s:0,d:1.15})+
      circ(wx(initial),401,11,{s:0,d:1.35,col:'ink2'});
    [ref,port].forEach((r,i)=>{
      const x=wx(r.weight), y=401;
      s+=AR(wx(initial)+(i?-19:19),y,x+(i?12:-12),y,{s:i+1,sw:5,col:pathColor(i),dur:.75,hs:16})+
        marker(initial,i,{s:i+1,m:i+1,md:.3,mx:x-wx(initial)});
    });
    return s+ct(600,530,"Same loss   ·   |g| = "+Math.abs(port.grad),{s:2,d:1,fx:'rise',size:23,col:'ink2'});
  }
});

scene({
  cont: true, id: "repair", act: 2, title: "Fixing the mask makes the updates agree",
  steps: [
    "To find the cause, walk back to the first place where the two loops differ. The token IDs and the shifted labels agree, but the new loop's mask starts one position too early.",
    "Remove the extra shift, then restore the starting weights and optimizer state, so the step repeats from the same place. This time both loops reach positive 0.1.",
    "On the next forward pass, both give the answer a probability of about 0.525. Before the fix, the new loop would have given it about 0.475."
  ],
  svg() {
    let s=axis()+marker(ref.weight,0)+marker(port.weight,1,{m:1,mx:wx(fixed.weight)-wx(port.weight),my:-73,md:.82},true)+
      L(wx(ref.weight),300,wx(ref.weight),318,{s:1,d:1.4,sw:3,col:'orange'})+
      circ(wx(ref.weight),401,5,{s:1,d:1.4,col:'orange'});
    s+=G(T(60,100,"New mask",{size:23,w:650,col:'ink2'})+
      T(70,192,"Labels",{size:23,w:650,col:'ink2'}),{s:0});
    data.forEach((r,i)=>{
      const first=335+i*397, gap=136;
      slots[i].filter(t=>t.label!==null).forEach((t,j)=>{
        const x=first+gap*j;
        s+=G(B(x-51,61,102,62,"",{k:'ghost',r:10})+ct(x,192,t.label,{size:30}),{s:0,d:.25});
      });
      s+=G(B(first-51,61,102,62,"✓",{k:"orange",size:30,r:10}),{s:0,d:.6,m:1,mx:gap,md:.12});
    });
    return s+G(ct(305,533,"Before   ·   "+"p = "+round3(port.next),{size:25,col:'orange-ink'})+
      ct(890,533,"Both   ·   "+"p = "+round3(fixed.next),{size:25,col:'green-ink'}),{s:2,fx:'rise'});
  }
});

scene({
  id: "answer", act: 2, title: "A matching loss doesn't prove a matching update",
  steps: [
    "When you port a real training loop, fix the starting weights and the randomness first, so that any difference comes from the code. Then compare the inputs, labels and masks, and the scores the model gives them, before moving on to gradients and updated weights.",
    "Agree up front on how much numerical difference you'll accept. Then repeat the check with other sequence lengths and a short training run before you scale up.",
    "So yes. When the probabilities start out equal, scoring the wrong token can leave the loss unchanged and still reverse the update."
  ],
  svg() {
    const rows=[
      ["y = ["+ref.labels.join(', ')+"]","Find the first mismatch","Inputs and boundaries, labels and masks, then logits",'blue'],
      ["w′ = "+signed(fixed.weight),"Retest before scaling up","More lengths, a short run, agreed tolerances",'green'],
      ["loss ≈ "+round3(ref.loss),"Compare the first update","A shifted mask can reverse the gradient",'orange']
    ];
    return rows.map(([n,title,sub,k],i)=>{
      const y=122+165*i;
      return G(B(75,y-54,301,108,n,{k,size:31})+
        T(421,y-4,title,{size:33,w:730,f:'disp'})+T(421,y+38,sub,{size:24,col:'ink2'}),{s:i,fx:'rise'});
    }).join("");
  }
});

// All numbers spoken in both languages are checked against the miniature training run.
(()=>{
  const expected={
    start:[[]], pack:[[],[],[]], shift:[[],[],[]], mask:[[ref.labels[0]],[port.labels[0]],[]],
    forward:[[initial],[],[ref.p]], loss:[[ref.p],[round3(ref.loss)],[]],
    gradient:[[classes[1]],[],[ref.labels[0],ref.grad,port.grad]],
    update:[[initial,lr],[ref.weight],[port.weight]], repair:[[],[fixed.weight],[round3(fixed.next),round3(port.next)]],
    answer:[[],[],[]]
  };
  if(ref.loss!==port.loss||ref.grad!==-port.grad||fixed.weight!==ref.weight||
    ref.labels.length!==port.labels.length||ref.labels.length!==data.length||
    !ref.labels.every(y=>y===1)||!port.labels.every(y=>y===0)) throw Error('fixture');
  for(const r of [ref,port,fixed]){
    const lossAt=w=>avg(r.labels.map(y=>Math.log1p(Math.exp(w))-w*y));
    const h=1e-5, numericGrad=(lossAt(initial+h)-lossAt(initial-h))/(2*h);
    if(Math.abs(numericGrad-r.grad)>1e-8)throw Error('slope check');
  }
  for(const sc of SCENES)sc.steps.forEach((t,i)=>{
    const nums=(t.replace(/negative |负 ?/g,'-').match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(nums)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+nums);
  });
})();

/* ---------- the story ---------- */
const PARTS=[],SCENES=[],scene=obj=>SCENES.push(obj);
function chapter(){return '';}
const seq=n=>Array.from({length:n},(_,i)=>i);
const pop=(s=0,d=0,x)=>({s,d,x,fx:'pop'}),rise=(s=0,d=0,x)=>({s,d,x,fx:'rise'});
const txt=(x,y,v,o={})=>T(x,y,v,{a:'middle',f:'disp',w:650,size:28,...o});
const topLine=(v,o={})=>txt(600,82,v,{size:33,...o});
const foot=(v,s,d=.25,col='blue-ink',x)=>txt(600,514,v,{size:31,col,...rise(s,d,x)});
const tile=(x,y,w,h,v,k='card',o={})=>B(x-w/2,y-h/2,w,h,v,{size:27,r:13,k,...o});
const arrow=(x,y,u,v,s,d=0,col='blue')=>AR(x,y,u,v,{sw:3,s,d,col});
const ms=t=>t+' ms', change=(a,b)=>a+'  →  '+b;
const ACTS=["Model state","Activations","Peak","Measure"], RAIL=ACTS.slice();

const Gi=1024**3, params=2**30,groups=[2,2,4,4,4],sum=xs=>xs.reduce((a,b)=>a+b,0);
const byteCount=sum(groups),baseMem=params*byteCount/Gi,b=2,slen=2048,h=2048,prec=2;
const layers=32,copies=4,single=b*slen*h*prec/1024**2,stack=layers*single/1024;
const acts=copies*stack,saved=acts-stack,work=1,update=2.5;
const series=n=>[baseMem+n,baseMem+n+work,baseMem+update],old=series(acts),now=series(stack);
const high=Math.max(...old),low=Math.max(...now),diff=high-low,bwd=old[1],redo=now[1];
const names=[ "Weights","Gradients","Master copy","Moment m","Moment v"];
const phases=[ "Forward","Backward","Adam update"];
function state(o={}){
 return G(groups.map((v,i)=>B(72+sum(groups.slice(0,i))*66,146,v*66-6,95,v+' B',
  {k:i<2?'blue':'orange',size:29,sub:names[i],ss:19})).join(''),o)
}
const floorLine=()=>topLine("Resident state"+'    '+baseMem+' GiB');
function ladder(n,animate=false){
 return seq(copies).map(row=>G(seq(layers).map(i=>B(120+30*i,134+row*70,23,52,'',
  {r:5,k:row<n?'blue':'panel',dash:row>=n})).join(''),animate?rise(0,.16*row):{})).join('')
}
const labelGi=v=>v+' GiB';
function phasesPlot(values,y,o={}){
 // The fixed floor is called out separately. Bar height is the additional memory above that floor.
 return G(values.map((v,i)=>{
 const x=246+i*357,z=(v-baseMem)*45;
 return B(x-119,y-z,238,z,'',{k:v===Math.max(...values)?'orange':'blue',r:8})+
  txt(x,y-z-17,labelGi(v),{size:26})+txt(x,y+38,phases[i],{size:24});
 }).join('')+L(88,y,1112,y,{sw:3,col:'ink3'}),o);
}
function compare(ix,o={}){
 const x=306+ix*314;
 return G(txt(x,161,phases[ix],{size:24})+
  [old,now].map((a,k)=>tile(x,243+k*110,270,86,labelGi(a[ix]),a[ix]===Math.max(...a)?'orange':'card',{size:33})).join(''),o)
}
const labels=()=>txt(98,250,"Before",{size:22})+txt(98,361,"After",{size:22});


scene({
  id: "start", act: 0, title: "Why did saving less for backward barely lower peak memory?",
  steps: [
    "You cut the activations saved for backward, and yet the step's peak memory hardly moved. Why?"
  ],
  svg() {
    return T(80,204,["Why did saving less for backward", "barely lower peak memory?"],{f:'disp',size:57,lh:1.22,w:760,...rise()})+
      T(81,365,"Infra 201 · model training  /  simulated case",{f:'mono',size:21,col:'ink3',s:0,d:.28})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
  }
});

scene({
  id: "state", act: 0, title: "This Adam setup keeps 16 bytes per parameter",
  steps: [
    "A training step runs forward, then backward, then the Adam update, and its peak is the most memory in use at any one moment along the way. To add it up, take one simulated GPU with no sharding, so every byte sits on that one device.",
    "Start with what stays for the whole step. Each parameter has a 2 byte weight, plus a gradient of the same size that's allocated ahead of time.",
    "This Adam setup also keeps a full precision master copy of the weight and two moment estimates, at 4 bytes each, which brings the total to 16 bytes per parameter. Other precision setups store different things, so that total belongs to this layout."
  ],
  svg() {
    return topLine("One training step",rise(0,0,1))+
      ["Forward pass","Backward pass","Adam update"].map((p,i)=>tile(265+i*336,290,260,84,p,i===2?'orange':'blue',rise(0,.3+i*.35,1))).join('')+
      [0,1].map(i=>AR(401+i*336,290,465+i*336,290,{sw:3,col:'ink3',s:0,d:.5+i*.35,x:1})).join('')+
      foot("Step peak = the highest total at any moment",0,1.3,'blue-ink',1)+
      topLine("Memory per parameter",rise(1))+
      G(state(),{s:1,x:2})+B(335,137,801,115,'',{k:'panel',s:1,x:2,r:8})+G(state(),rise(2))+
      txt(204,321,'BF16',{...rise(1),col:'blue-ink'})+txt(733,321,'FP32',{...rise(2),col:'orange-ink'})+
      foot(groups.join(' + ')+'   =   '+byteCount+' B',2);
  }
});

scene({
  cont: true, id: "floor", act: 0, title: "Persistent buffers already use 16 GiB",
  steps: [
    "To keep the conversion easy, give the model 2 to the power of 30 parameters. At 16 bytes each, the model state takes 16 gibibytes for the whole step.",
    "What else is in memory during the step? Backward needs some of the tensors that forward computed, so forward keeps them around, and those are the saved activations."
  ],
  svg() {
    return state()+floorLine()+txt(600,345,'2³⁰ × '+byteCount+' B   =   '+baseMem+' GiB',{size:40,...rise()})+
     G(tile(282,461,280,69,"Forward",'blue')+arrow(430,461,765,461,1)+
      txt(598,435,"Saved tensors",{size:21})+tile(917,461,278,69,"Backward",'orange'),rise(1));
  }
});

scene({
  cont: true, id: "tensor", act: 1, title: "One saved tensor takes 16 MiB",
  steps: [
    "Each microbatch holds 2 sequences of 2048 tokens, and each token carries 2048 hidden features.",
    "At 2 bytes per feature, one such tensor takes 16 mebibytes. A layer can save several tensors, though, and not all of them have this shape."
  ],
  svg() {
    return floorLine()+seq(b).map(i=>G(B(289+i*74,137+i*55,537,198,'',{k:'blue'})+
      seq(7).map(j=>L(290+i*74,162+i*55+j*24,825+i*74,162+i*55+j*24,{col:'blue',sw:1})).join('')+
      seq(10).map(j=>L(338+i*74+j*49,139+i*55,338+i*74+j*49,333+i*55,{col:'blue',sw:1})).join(''),rise(0,i*.31))).join('')+
      txt(194,278,slen+' tokens',{size:22,...rise()})+txt(624,433,'H = '+h,rise())+
      foot(b+' × '+slen+' × '+h+' × '+prec+' B   =   '+single+' MiB',1);
  }
});

scene({
  cont: true, id: "live", act: 1, title: "Only tensors alive at once add up",
  steps: [
    "Suppose each of the 32 layers keeps 4 separate tensors of this size until backward starts. Then the saved activations come to 2 gibibytes.",
    "In a real model, some saved tensors share storage, and some attention implementations never save the full score matrix. So count the storage that's live at the same time, instead of multiplying by a fixed number of tensors per layer."
  ],
  svg() {
    return floorLine()+ladder(copies,true)+
      foot(layers+' × '+copies+' × '+single+' MiB   =   '+acts+' GiB',0,.75,'blue-ink',1)+
      foot("Count storage that's live at the same time",1);
  }
});

scene({
  cont: true, id: "peak", act: 2, title: "Peak memory depends on when temporary buffers appear",
  steps: [
    "At the end of forward, the saved activations sit 2 gibibytes above the resident state. Each bar shows only the memory above that floor.",
    "Say backward's temporary buffers take another 1 gibibyte when it starts, which brings the total to 19.",
    "By the update, the activations have been freed, but Adam needs 2.5 gibibytes of temporary space. The step's peak is the largest of these totals at any one moment, so don't add the three peaks together."
  ],
  svg() {
    return floorLine()+phasesPlot(old,367)+
      [0,1,2].map(i=>G(arrow(246+i*357,452,246+i*357,425,i,0,'orange')+
      txt(600,522,labelGi(baseMem)+'   +   '+labelGi(old[i]-baseMem)+'   =   '+labelGi(old[i]),{col:'blue-ink',size:32}),{s:i,x:i+1})).join('');
  }
});

scene({
  cont: true, id: "recompute", act: 2, title: "Checkpointing cuts saved activations by 1.5 GiB",
  steps: [
    "Now turn on activation checkpointing. Each layer keeps only its input and recomputes the rest during backward, so the saved activations fall from 2 to 0.5 gibibytes.",
    "If the recomputation fits in the same 1 gibibyte of temporary space, backward now peaks at 17.5 gibibytes. But before counting on the whole saving, look at the update."
  ],
  svg() {
    return floorLine()+G(ladder(copies),{x:0,xd:.46})+G(ladder(1),rise(0,.46))+
      foot("Saved"+'   '+change(labelGi(acts),labelGi(stack)),0,.74,'blue-ink',1)+
      foot("Backward"+'    '+change(labelGi(bwd),labelGi(redo)),1);
  }
});

scene({
  cont: true, id: "shift", act: 2, title: "The update sets the new peak",
  steps: [
    "Before the change, the highest total was 19 gibibytes, at the start of backward. Now that stage takes 17.5.",
    "But the update didn't change, and at 18.5 gibibytes it now sets the peak for the whole step.",
    "So saving 1.5 gibibytes of activations lowers the peak by only 0.5, and the recomputation costs time on top."
  ],
  svg() {
    return floorLine()+labels()+compare(0,rise())+compare(1,rise(0,.2))+compare(2,rise(1))+
      foot("Step peak"+'   '+change(labelGi(high),labelGi(low))+'    (−'+labelGi(diff)+')',2,.32,'green-ink');
  }
});

scene({
  cont: true, id: "answer", act: 3, title: "Only a whole-step measurement shows the new peak",
  steps: [
    "To measure this on a real run, warm up first, because the optimizer state doesn't exist until the first update. Then synchronize the device, reset the peak counter, run one full step and synchronize again.",
    "Read the peak memory held by tensors and compare it with the peak the allocator reserved. A memory snapshot then shows which phase hit the peak. The device's own total can be higher still, because it includes memory that PyTorch didn't allocate.",
    "Measured over the whole step, the peak falls only from 19 to 18.5 gibibytes, because the Adam update now sets it instead of backward."
  ],
  svg() {
    return floorLine()+tile(600,179,880,72,'torch.cuda.reset_peak_memory_stats()','card',{f:'mono',size:26,...rise()})+
      G(phases.map((p,i)=>tile(265+i*336,285,300,67,p,i===2?'orange':'blue',rise(0,.3+i*.3))).join(''),{s:0})+
      tile(600,394,880,72,'max_memory_allocated()   ·   max_memory_reserved()','green',{size:24,f:'mono',...rise(1)})+
      foot(change(labelGi(high),labelGi(low))+'    ·    '+"Peak set by the Adam update",2);
  }
});

// Validate every spoken number in both languages against the model.
(()=>{
  const expected={
    "start":[[]],
    "state":[[],[prec],[4,byteCount]],
    "floor":[[2,30,byteCount,baseMem],[]],
    "tensor":[[b,slen,h],[prec,single]],
    "live":[[layers,copies,acts],[]],
    "peak":[[acts],[work,bwd],[update]],
    "recompute":[[acts,stack],[work,redo]],
    "shift":[[high,redo],[low],[saved,diff]],
    "answer":[[],[],[high,low]]
  };
  SCENES.forEach(sc=>sc.steps.forEach((line,i)=>{
    const got=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(got)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+got);
  }));
})();

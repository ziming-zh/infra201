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
    "Why did saving less for backward barely lower peak memory?"
  ],
  svg() {
    return T(80,204,["Why did saving less for backward", "barely lower peak memory?"],{f:'disp',size:57,lh:1.22,w:760,...rise()})+
      T(81,365,"Infra 201 · Simulated case",{f:'mono',size:21,col:'ink3',s:0,d:.28})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
  }
});

scene({
  id: "state", act: 0, title: "This Adam setup keeps 16 bytes per parameter",
  steps: [
    "The step's peak is the most memory live at any one moment, across forward, backward and the Adam update. Add it up on one simulated GPU with no sharding, so every byte sits on that one device.",
    "Start with what stays all step. Each parameter has a 2 byte weight and a preallocated gradient of the same size.",
    "Our Adam implementation also keeps a full precision master weight and two moment estimates. Each uses 4 bytes. The total is 16 bytes per parameter. Different layouts change that number."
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
    "Choose 2 to the power of 30 parameters to make the conversion easy. Multiply by 16 bytes. The model state occupies 16 gibibytes throughout this step.",
    "What else is live during training? Backward needs some tensors from the forward pass. We call those saved activations."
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
    "Our microbatch holds 2 sequences of 2048 tokens. Each token has 2048 hidden features.",
    "At 2 bytes per feature, one tensor takes 16 mebibytes. That is one shape. A layer can save several tensors of different shapes."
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
  cont: true, id: "live", act: 1, title: "Only count tensors that coexist",
  steps: [
    "Suppose each of 32 layers keeps 4 distinct tensors of this size until backward starts. The saved activations total 2 gibibytes.",
    "Check which tensors really share storage. Attention implementations may avoid saving the full score matrix, so a fixed multiplier will not fit every model."
  ],
  svg() {
    return floorLine()+ladder(copies,true)+
      foot(layers+' × '+copies+' × '+single+' MiB   =   '+acts+' GiB',0,.75,'blue-ink',1)+
      foot("Count distinct live storage",1);
  }
});

scene({
  cont: true, id: "peak", act: 2, title: "Peak memory depends on when temporary buffers appear",
  steps: [
    "At the end of forward, the model and saved activations use 2 gibibytes above the resident state. The bars show just that extra memory.",
    "At the start of backward, allow another 1 gibibyte for temporary buffers. That brings the total to 19.",
    "By the update, activations have been released. Adam uses 2.5 gibibytes of temporary space. Take the largest simultaneous total, never the sum of these separate peaks."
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
    "Try activation checkpointing. Keep each layer input and regenerate intermediate values during backward. Here the saved set falls from 2 to 0.5 gibibytes.",
    "Suppose the recomputation fits in the same 1 gibibyte temporary budget. Backward now peaks at 17.5 gibibytes. Check the update before claiming that whole saving."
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
    "Before the change the highest total was 19 gibibytes at the start of backward. Now that stage takes 17.5.",
    "The update still takes 18.5 gibibytes. It now sets the peak for the whole step.",
    "So saving 1.5 gibibytes of activations saves only 0.5 gibibytes at peak. Recomputing also costs time."
  ],
  svg() {
    return floorLine()+labels()+compare(0,rise())+compare(1,rise(0,.2))+compare(2,rise(1))+
      foot("Step peak"+'   '+change(labelGi(high),labelGi(low))+'    (−'+labelGi(diff)+')',2,.32,'green-ink');
  }
});

scene({
  cont: true, id: "answer", act: 3, title: "Measure the entire step, including the update",
  steps: [
    "Warm up until the optimizer state exists. Synchronize the device, reset the peak counter, run a full step, then synchronize again.",
    "Read the peak allocated tensor memory and compare with the allocator’s reserved peak. Check a memory snapshot for the peak phase. Device totals can include allocations outside PyTorch.",
    "Measured over the whole step, the peak falls only from 19 to 18.5 gibibytes: the Adam update, not backward, now sets it."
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

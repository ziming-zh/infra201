/* ---------- the story ---------- */
const ACTS = ["Local gradients", "Logging", "Update and cost"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }
const mid=(x,y,t,size=24,col="ink",o={})=>T(x,y,t,{size,col,a:"middle",w:650,f:"disp",...o});
function startFrame() {
  const btn=B(80,434,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 451v24l20-12z" class="c-paper"/>';
  return T(78,218,["Does reducing the loss", "twice change the gradient?"],{size:62,lh:1.12,f:"disp",w:760,s:0,fx:"rise"})+
    G(btn,{s:0,d:.52,act:"play",c:"cta"});
}

// Each worker backpropagates its own scalar. The logging branch cannot reach that graph.
const theta=2, slopes=[1,3], workers=slopes.length;
const sum=xs=>xs.reduce((a,b)=>a+b,0), mean=xs=>sum(xs)/xs.length;
const loss=slopes.map(a=>a*theta), grad=mean(slopes);
const reduce=(xs,op)=>xs.map(()=>op(xs));
const once=reduce(loss,sum), twice=reduce(once,sum), correct=reduce(loss,mean), again=reduce(correct,mean);
const scaled=slopes.map(v=>v/workers);
const xpos=i=>293+614*i;
function twins(y,vs,k,o={}){
 return vs.map((v,i)=>B(xpos(i)-117,y,234,64,String(v),{k,r:11,f:"disp",size:30,...o})).join("");
}
function workersRow(o={}){
 return G(mid(xpos(0),77,"Worker A",22,"ink2")+mid(xpos(1),77,"Worker B",22,"ink2"),o);
}
function losses(o={}){
 return G(twins(109,loss,"blue")+mid(600,152,"Local loss",22,"blue-ink"),o);
}
function deriv(vs,y,o={}){
 return G(twins(y,vs,"green")+mid(600,y+41,"Derivative",22,"green-ink"),o);
}
function down(y1,y2,k,o={}) {
 return slopes.map((_,i)=>AR(xpos(i),y1,xpos(i),y2,{col:k,sw:2.5,...o})).join("");
}
function average(vs,y,o={}){
 return G(B(332,y,536,79,"("+vs.join(" + ")+") ÷ "+workers+"  =  "+mean(vs),{k:"green",f:"disp",size:30}),o);
}
function localFrame(){
 return workersRow({s:0})+B(430,36,340,64,"Weight w  =  "+theta,{k:"tile",size:28,s:0})+
   losses({s:1,fx:"rise"})+mid(xpos(0),225,"loss = w",26,"blue-ink",{s:1})+mid(xpos(1),225,"loss = "+slopes[1]+"w",26,"blue-ink",{s:1})+
   down(257,343,"green",{s:2})+deriv(slopes,368,{s:2,d:.5,fx:"rise"});
}
function baselineFrame(){
 return workersRow()+losses()+G(deriv(slopes,368),{m:0,my:-141})+down(178,218,"green",{s:0,d:.48})+
   mid(600,355,"Mean of parameter gradients",25,"green-ink",{s:0,d:.6})+
   average(slopes,383,{s:1,fx:"pop"})+mid(600,522,"Same gradient on both workers",23,"ink2",{s:1,d:.36});
}
const gradBadge=(o={})=>B(404,39,392,62,"Gradient"+"    =    "+grad,{k:"green",size:24,...o});
function op(y,x,kind,o={}) {
 const v=kind==="SUM"?sum(x):mean(x);
 const t=x.join(" + ");
 return G(twins(y,[v,v],"amber")+mid(600,y+40,kind+"   "+(kind==="SUM"?t:"("+t+") ÷ "+workers),22,"amber-ink"),o);
}
function logFrame(){
 return workersRow()+losses()+G(average(slopes,383),{x:0})+
   mid(600,224,"Detached copy",22,"ink2",{s:0})+down(181,248,"amber",{s:0})+
   op(266,loss,"SUM",{s:1,fx:"rise"})+
   B(323,404,554,77,"Mean loss"+"     "+once[0]+" ÷ "+workers+" = "+correct[0],{k:"amber",size:27,s:1,d:.6})+
   gradBadge({s:2,fx:"pop"});
}
function twiceFrame(){
 return workersRow()+gradBadge()+G(op(266,loss,"SUM"),{m:0,my:-140})+
   down(204,254,"amber",{s:0,d:.58})+op(268,once,"SUM",{s:1,fx:"pop"})+
   B(320,381,560,73,"Reported mean"+"     "+twice[0]+" ÷ "+workers+" = "+twice[0]/workers,{s:1,d:.54,size:28,k:"red"})+
   mid(600,522,"Display only  ·  no training feedback",23,"green-ink",{s:2,fx:"rise"});
}
function meanFrame(){
 return workersRow()+gradBadge()+G(op(126,loss,"SUM")+op(268,once,"SUM"),{x:0})+
   op(126,loss,"MEAN",{s:0,fx:"rise"})+down(204,254,"amber",{s:1})+op(268,correct,"MEAN",{s:1,d:.35})+
   mid(600,445,"Same metric, another collective",29,"ink",{s:1,d:.67,fx:"rise"});
}
function scaleFrame(){
 return workersRow()+G(gradBadge(),{x:0})+losses({s:0})+
   down(180,241,"green",{s:0,d:.2})+mid(600,225,"Divide loss before backward"+"   ÷ "+workers,21,"red-ink",{s:0,d:.4})+
   deriv(scaled,258,{s:1,fx:"rise"})+average(scaled,375,{s:1,d:.5})+
   mid(600,525,"Gradient"+"     "+grad+"   →   "+mean(scaled),32,"red-ink",{s:2,fx:"pop"});
}
// An illustrative dependency diagram, with no assumed network latency.
function costFrame(){
 const x=238,finish=953;
 let a=G(average(scaled,375),{x:0})+mid(600,96,"When is the result needed?",33,"ink",{s:0})+
   mid(135,209,"Worker A",22,"ink2",{s:0})+mid(135,321,"Worker B",22,"ink2",{s:0})+
   B(x,167,192,66,"Ready",{k:"blue",size:22,s:0,fx:"grow-x"})+
   B(x,279,451,66,"Other work",{s:0,k:"tile",size:22,fx:"grow-x"})+
   B(434,167,255,66,"Waiting",{s:0,x:1,k:"ghost",size:21,d:.3})+
   B(434,167,255,66,"Overlap",{s:1,k:"green",size:21,fx:"grow-x"});
 for(const y of [167,279])a+=B(694,y,finish-694,66,"All-reduce",{s:0,d:.55,k:"amber",size:22});
 return a+L(finish,146,finish,368,{col:"red",sw:2,s:1})+
   mid(1047,268,"Read",21,"red-ink",{s:1,d:.3})+
   AR(x,389,1070,389,{s:0,col:"ink3"})+mid(650,429,"Time  ·  schematic",19,"ink2",{s:0})+
   mid(600,519,"Compare wall time and gradients separately",26,"blue-ink",{s:2,fx:"rise"});
}
function answerFrame(){
 const labels=["Operation","Logged mean","Gradient"];
 let a=labels.map((s,i)=>mid([335,728,982][i],106,s,24,"ink2",{s:0})).join("");
 const data=[["One mean",correct[0],grad],["Two sums, divide once",twice[0]/workers,grad],["Two means",again[0],grad],["Scale loss before backward","—",mean(scaled)]];
 data.forEach(([s,l,v],i)=>{
  const y=142+85*i,k=i===3?1:0;
  a+=G(B(98,y,475,64,s,{k:"tile",size:23})+B(606,y,244,64,String(l),{k:i===1?"red":"amber",size:26})+
    B(879,y,206,64,String(v),{k:i===3?"red":"green",size:26}),{s:k,d:i===3?0:.16*i,fx:"rise"});
 });
 return a+mid(600,535,"Which tensor reaches backward?",25,"blue-ink",{s:1,d:.5});
}

scene({
  id: "start", act: 0, title: "Does reducing the loss twice change the gradient?",
  steps: [
    "If we run another all-reduce on the loss, will the model update change?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "local", act: 0, title: "Shrink the model to one weight",
  steps: [
    "To check every number by hand, shrink the model to a single weight, w, equal to two. Both workers hold it and see the same number of examples.",
    "Say worker A's loss works out to w, and worker B's to three times w. Their losses are two and six.",
    "Their derivatives with respect to w are one and three. Those are gradients, not losses: keep the two pairs apart."
  ],
  svg() { return localFrame(); }
});

scene({
  cont: true, id: "baseline", act: 0, title: "The optimizer receives the mean gradient",
  steps: [
    "Use ordinary data parallel training that averages the parameter gradients. Each worker backpropagates its own loss.",
    "One plus three, divided by two, gives a gradient of two on both workers. This is our baseline."
  ],
  svg() { return baselineFrame(); }
});

scene({
  cont: true, id: "log", act: 1, title: "Make a separate copy for logging",
  steps: [
    "Keep that backward path intact. For logging, detach and copy each loss into a separate buffer.",
    "A sum all-reduce adds two and six and returns eight to each worker. Dividing once by two gives the mean loss of four.",
    "The logger has no path back to the parameter. The gradient is still two."
  ],
  svg() { return logFrame(); }
});

scene({
  cont: true, id: "twice", act: 1, title: "A second sum counts replicas again",
  steps: [
    "Go back to the two copies of eight, before division. Suppose a second logger sums them again on the same group.",
    "Both workers now get sixteen. Dividing only once reports eight, double the correct mean.",
    "The gradient is still two, as long as the logged value never feeds back into training decisions."
  ],
  svg() { return twiceFrame(); }
});

scene({
  cont: true, id: "mean", act: 1, title: "A repeated mean keeps the same value",
  steps: [
    "What if both operations compute a mean? The first returns four on each worker.",
    "Averaging four and four gives four again. This second collective costs communication even though the number stays put."
  ],
  svg() { return meanFrame(); }
});

scene({
  cont: true, id: "scale", act: 2, title: "Follow the scalar that drives backward",
  steps: [
    "Now change the training path itself. Suppose we divide each original local loss by two before backward, expecting a sum of gradients.",
    "The local derivatives fall to one half and one and a half. Our data parallel reducer still averages them.",
    "The optimizer now gets one instead of two. The extra division changed the gradient, though an adaptive optimizer may respond differently."
  ],
  svg() { return scaleFrame(); }
});

scene({
  cont: true, id: "cost", act: 2, title: "A small scalar can still make a worker wait",
  steps: [
    "Return to the logging branch. Suppose one worker reaches the collective early. It cannot use the final result until the other contributes.",
    "Independent work can overlap that wait. Reading the result on the host immediately can put the wait on the critical path.",
    "Compare timelines with logging on and off. Check the gradients on an identical batch as a separate test."
  ],
  svg() { return costFrame(); }
});

scene({
  id: "answer", act: 2, title: "Check the path, the group and the divisor",
  steps: [
    "Reducing a detached logging copy again can distort a metric or delay the step. By itself it leaves the current gradient alone.",
    "If the result drives backward or controls training, trace every sum and divisor. For a differentiable collective, check its backward rule too."
  ],
  svg() { return answerFrame(); }
});

if (theta!==2 || workers!==2 || loss.join()!=="2,6" || grad!==2 || once[0]!==8 || twice[0]!==16 ||
  correct[0]!==4 || again[0]!==4 || scaled.join()!=="0.5,1.5" || mean(scaled)!==1) throw Error("reduction");
const spokenNumbers = SCENES.flatMap(s=>s.steps.map(t=>(t.match(/\d+/g)||[]).map(Number)));
const expected = [[], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], []];
if (JSON.stringify(spokenNumbers)!==JSON.stringify(expected)) throw Error("narration");

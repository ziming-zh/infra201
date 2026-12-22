/* ---------- the story ---------- */
const ACTS=["Peak", "Throughput", "Step time"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));

const pN=2250,pA=2500,uN=50,uA=30,n=pN*uN/100,a=pA*uA/100,equal=100*n/pA,
 tN=40,tA=tN*n/a,delta=tA-tN,math=28;
const pair=(y)=>tile(600,y,880,80,'B300     '+uN+'%                 MI355X     '+uA+'%','ghost',33);
const header=()=>mid(600,75,"Simulated  ·  BF16  ·  TFLOP/s per GPU",26,'ink2');
function rate(y,name,peak,v){
 const x=307,w=600/pA;
 return mid(156,y+(name==='B300'?10:-2),name,28)+(name==='B300'?'':mid(156,y+28,v===n?"At parity":"Simulated",19,'ink2'))+B(x,y-34,w*peak,68,'',{k:'ghost'})+
 B(x,y-34,w*v,68,v,{k:'blue',size:29})+mid(x+w*peak-70,y+10,peak,27,'ink2')+
 mid(1030,y+11,(100*v/peak)+'%',35,'blue-ink');
}
function times(y,name,total,g){
 return mid(162,y+9,name,26)+B(310,y-33,g*12,66,g,{k:'blue',size:27})+
 B(310+g*12,y-33,(total-g)*12,66,total-g,{k:'orange',size:27})+mid(1108,y+9,total+' ms',24);
}
scene({
  id: "start", act: 0, title: "Why does the same 3B model reach 50% MFU on B300 and 30% on MI355X?",
  steps: ["Why does the same 3B model reach 50% MFU on B300 and 30% on MI355X?"],
  svg() {
return T(78,194,["Same 3B model. Why 50% MFU on","B300 and 30% on MI355X?"],{f:'disp',size:52,w:760,lh:1.25,s:0,fx:'rise'})+
 T(81,365,"Infra 201  /  Model training  ·  Simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
 G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
 '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "ratio", act: 0, title: "What does MFU measure?",
  steps: ["Model FLOPs utilization divides the useful work done each second by the GPU’s theoretical peak. Raise that peak alone and the percentage falls.", "For the same model and sequence length, count the same operations per token on both GPUs. Include attention consistently and leave out repeated work from checkpointing.", "Now only tokens per second can change the numerator. A GPU can stay busy moving data without adding anything to it."],
  svg() {
return reveal(0,mid(225,206,'MFU  =',43)+tile(710,131,656,84,"Model FLOPs per second",'blue',32)+B(370,194,680,4,'',{k:'solid-blue'})+tile(710,258,656,84,"Dense BF16 peak",'ghost',32))+
reveal(1,mid(600,385,"Same work per token",29,'ink2'))+reveal(2,tile(600,475,782,74,'FLOP/token   ×   token/s   =   FLOP/s','blue',30));
  }
});
scene({
  id: "case3b", act: 0, title: "Read the two peaks",
  steps: ["Take a simulated run of one dense three billion parameter model. We use rounded specifications for one GPU in an HGX B300 and one MI355X.", "At dense BF16 precision, their peaks are 2,250 and 2,500 trillion operations per second. Sparse peaks would give a different denominator.", "Suppose the B300 reaches fifty percent. That puts its useful work at 1,125 trillion operations per second. What would the other GPU show at that speed?"],
  svg() {
return reveal(0,header()+pair(165))+reveal(1,mid(162,293,"Peak",27)+tile(468,283,317,65,'B300    '+pN,'ghost')+tile(867,283,329,65,'MI355X    '+pA,'ghost'))+reveal(2,rate(424,'B300',pN,n));
  }
});
scene({
  cont: true, id: "equal", act: 1, title: "Change only the peak",
  steps: ["Keep the blue bar at 1,125 and extend the full bar to 2,500. The very same throughput now reads forty five percent.", "At thirty percent the MI355X delivers only 750. The B300 therefore processes one and a half times as many tokens per second.", "So five points come from changing the peak at fixed throughput. The remaining fifteen come from lower throughput at the new peak."],
  svg() {
return G(rate(424,'B300',pN,n),{my:-300,m:1,s:0})+reveal(0,header()+rate(232,'MI355X',pA,n)+mid(600,324,"Same throughput",26,'blue-ink',{x:1}))+reveal(1,rate(341,'MI355X',pA,a))+reveal(2,tile(600,476,860,74,uN+'%    →    '+equal+'%    →    '+uA+'%','orange',34));
  }
});
scene({
  id: "timegap", act: 1, title: "How much time is missing?",
  steps: ["Compare equal amounts of work. If the B300 takes forty milliseconds for a step, how long does the MI355X need?", "Divide the same work by the lower rate. The step takes sixty milliseconds.", "That leaves twenty milliseconds to explain. Two very different traces can hide behind that same number."],
  svg() {
return reveal(0,mid(600,74,"Same work per step",30)+mid(153,183,'B300')+B(310,138,tN*12,68,tN+' ms',{k:'blue',size:29}))+reveal(1,mid(153,300,'MI355X')+B(310,255,tA*12,68,tA+' ms',{k:'blue',size:29})+mid(600,397,tN+' × '+n+' ÷ '+a+' = '+tA+' ms',30))+reveal(2,tile(600,492,521,70,"Extra time"+'    +'+delta+' ms','orange',29));
  }
});
scene({
  id: "trace", act: 2, title: "Two ways to spend the extra time",
  steps: ["Split the forty milliseconds into twenty eight for linear layer matrix multiplies, also called GEMMs, and twelve for everything else. Count overlapping time only once.", "In trace A, all twenty extra milliseconds land in GEMMs. Replay the exact forward, input gradient and weight gradient shapes. A large square benchmark can miss a slow backward kernel.", "In trace B, the blue segment stays put. Check attention backward, memory traffic between kernels and communication that extends the step.", "For instance, fusing two kernels can keep an intermediate on chip. That saves a write and a read without changing the model FLOPs."],
  svg() {
return reveal(0,mid(600,59,"Two possible traces  ·  ms",27,'ink2')+tile(438,119,240,52,'GEMM','blue',23)+tile(730,119,301,52,"Other work",'orange',23)+times(201,'B300',tN,math))+reveal(1,times(305,'MI355X  A',tA,math+delta))+reveal(2,times(409,'MI355X  B',tA,math))+reveal(3,mid(600,520,'HBM   →   GPU   →   HBM',29,'orange-ink'));
  }
});
scene({
  id: "batchtest", act: 2, title: "Which change makes the GEMM larger?",
  steps: ["For a small model, even a few microseconds between short kernels can add up. Try a single GPU, fixed context and eight thousand tokens per update.", "Two passes of four thousand tokens accumulate gradients, but each matrix multiply still sees only four thousand rows.", "If memory allows, run all eight thousand together. More rows can fill more GPU tiles and spread launch costs over more tokens.", "Measure tokens per second at both sizes, then repeat across GPUs. If the gap only opens up there, inspect communication overlap."],
  svg() {
return reveal(0,mid(600,82,"Fixed context  ·  tokens per GPU per forward pass",29)+mid(600,159,'8,000 token / update',32,'blue-ink'))+reveal(1,mid(165,255,"Accumulation",25)+B(325,209,333,70,'4,000',{k:'blue',size:29})+B(685,209,333,70,'4,000',{k:'blue',size:29}))+reveal(2,mid(165,365,"Local batch",25)+B(325,319,693,70,'8,000',{k:'blue',size:29}))+reveal(3,tile(600,486,720,76,'1 GPU    →    8 GPU     ·     token/s/GPU','ghost',28));
  }
});
scene({
  id: "answer", act: 2, title: "What should you expect on MI355X?",
  steps: ["Use the B300 run to set a target. Forty five percent on this MI355X would match fifty percent on the B300.", "Thirty percent leaves a real throughput gap. Find the extra twenty milliseconds in the trace before choosing an optimization.", "For an expected range, repeat warmed up runs at matched settings and report the spread in tokens per second alongside MFU. A single pair of runs cannot set a ceiling for either GPU."],
  svg() {
return reveal(0,header()+rate(153,'B300',pN,n)+rate(261,'MI355X',pA,n))+reveal(1,rate(369,'MI355X',pA,a))+reveal(2,tile(600,492,765,73,'MFU   +   token/s/GPU','blue',31));
  }
});

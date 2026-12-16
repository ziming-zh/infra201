/* ---------- the story ---------- */
const ACTS = ["Reference", "Device support", "Acceptance tests", "Decision"], RAIL = ACTS.slice();
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
const label=(x,y,v,o={})=>T(x,y,v,{size:22,w:600,col:'ink2',...o});
const lineTitle=(v,o={})=>mid(600,78,v,{size:32,...o});
const note=(v,o={})=>mid(600,511,v,{size:27,col:'blue-ink',...o});
const appear=(s=0,d=0)=>({s,d,fx:'rise'});
const link=(x,y,u,v,o={})=>AR(x,y,u,v,{sw:3,col:'ink3',...o});
// Fully specified toy layer. The training loss is the sum of the two outputs.
const xIn=[1,0,2],wMat=[[1,2],[3,4],[5,6]],rows=xIn.length,cols=wMat[0].length;
const serialized=wMat[0].flatMap((_,j)=>wMat.map(r=>r[j]));
const wrong=wMat.map((_,j)=>serialized.slice(j*cols,(j+1)*cols));
const mm=w=>w[0].map((_,j)=>xIn.reduce((s,x,i)=>s+x*w[i][j],0));
const result=mm(wMat),bad=mm(wrong),dx=wMat.map(r=>r.reduce((a,b)=>a+b,0));
const cpuTime=1,deviceTime=4,total=cpuTime+deviceTime,limit=4;
const cell=(x,y,n,k='blue')=>B(x-39,y-34,78,68,''+n,{size:30,k,f:'mono',r:10});
const vector=(x,y,v,k='blue')=>v.map((n,i)=>cell(x+91*i,y,n,k)).join('');
const mx=j=>539+118*j,my=i=>186+106*i;
const grid=(w=wMat,colors=false)=>w.map((r,i)=>r.map((v,j)=>cell(mx(j),my(i),v,colors?(i===1?'card':'amber'):'blue')).join('')).join('');
const dataRow=()=>vector(142,my(1),xIn,'green')+mid(234,193,"Input")+mid(426,301,'×',{size:44});
const ans=(w,k)=>mid(779,301,'=',{size:42})+vector(903,my(1),mm(w),k)+mid(947,192,"Output");
const fileX=i=>276+i*130;
function fileRow(){return serialized.map((v,i)=>cell(fileX(i),157,v,i<rows?'blue':'amber')).join('')}
function unpack(correct,beat){
 return serialized.map((n,j)=>{
   const a=correct?j%rows:Math.floor(j/cols),b=correct?Math.floor(j/rows):j%cols;
   return G(cell(fileX(j),157,n,j<rows?'blue':'amber'),{s:beat,m:beat,mx:mx(b)-fileX(j),my:my(a)+41-157,md:.16*j+.3,d:.16*j});
 }).join('');
}
function plane(){return T(94,144,"Host",{size:27,w:680})+T(836,144,'GPU',{size:27,w:680})+
 B(84,172,289,232,'',{k:'card',r:18})+B(822,172,289,232,'',{k:'card',r:18})+
 link(388,288,805,288,{s:0,d:.4});}
function route(){
 return B(82,209,270,90,"Matrix multiply",{size:25,k:'blue'})+
 P('M352 254H484V154H619M484 254V363H619',{sw:3,col:'ink3'})+
 B(619,110,390,88,"Special instruction",{size:25,k:'card'})+badge(1069,154,23,'bad');
}
const msT=n=>n+' ms',tick=n=>260+n*154;
function schedule(){
 return G(B(tick(0),196,154*limit,66,msT(limit),{k:'card',size:26})+
 label(72,238,"Budget")+label(72,362,"Observed")+
 B(tick(0),313,cpuTime*154,76,"Host  "+msT(cpuTime),{k:'blue',size:20})+
 B(tick(cpuTime),313,deviceTime*154,76,"Fallback  "+msT(deviceTime),{k:'orange',size:24,fx:'grow-x',s:0,d:.57})+
 L(tick(limit),152,tick(limit),434,{col:'ink',dash:true,sw:3}),appear());
}

scene({
  id: "start", act: 0, title: "The code runs on a new GPU. Is the job ready?",
  steps: [
    "The code runs on a new GPU. Is the job ready?"
  ],
  svg() {
    return T(78,212,["The code runs on a new GPU.", "Is the job ready?"],{f:'disp',size:60,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · kernels and numerics",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "input", act: 0, title: "Test one layer all the way through",
  steps: [
    "A run without errors tells you nothing about what each stage computed, from how the input was packed to which kernel ran. So move the training job to the new machine with its Python code unchanged, and cut it down to one input and one small layer, so every value can be worked out by hand. Then follow that input from the host processor to the GPU.",
    "Even the host side changes. The old host packed the input with a vector instruction that the new host doesn't have, so pick the portable implementation, and check that the GPU still receives the same values, 1, 0 and 2."
  ],
  svg() {
    return lineTitle("One job on a new machine",appear())+plane()+G(B(115,254,224,68,"Pack input",{k:'blue',size:24})+B(855,254,224,68,"Layer",{k:'blue',size:24}),{s:0,x:1})+
     G(B(105,208,246,60,"Vector path",{k:'orange',size:22})+badge(341,211,16,'bad')+
     B(105,306,246,60,"Portable path",{k:'green',size:22})+badge(341,309,16,'ok'),appear(1))+
     G(vector(506,241,xIn,'green'),{s:1,d:.6,m:1,mx:369,my:47,md:1.3})+
     note("Check what the GPU receives",appear(1,1.7));
  }
});

scene({
  cont: true, id: "matrix", act: 0, title: "The reference layer has two outputs",
  steps: [
    "The layer multiplies that row by a matrix of 3 rows and 2 columns, so each output is a weighted sum down one column.",
    "Because the middle input is zero, each output is the top row plus twice the bottom row, which gives the reference outputs, 11 and 14."
  ],
  svg() {
    return lineTitle("Reference output",appear())+dataRow()+G(grid(),{s:0,x:1})+
     G(grid(wMat,true)+ans(wMat,'green'),appear(1))+
     G(mid(600,507,'['+wMat[0].join(', ')+']    +    '+xIn[2]+' × ['+wMat[2].join(', ')+']    →    ['+result.join(', ')+']',{size:26}),appear(1,.45));
  }
});

scene({
  cont: true, id: "layout", act: 1, title: "Identical bytes can describe different rows",
  steps: [
    "Now the weights. The checkpoint stores them by column, the whole first column and then the second, but the new kernel expects them row by row.",
    "If it reads those bytes as rows anyway, all 6 values are there and the multiply runs without complaint, but the outputs come out as 9 and 15."
  ],
  svg() {
    return lineTitle("Stored by column",appear())+G(fileRow(),appear())+
     G(B(275,309,650,84,"Kernel reads consecutive rows",{size:28,k:'card'}),{s:0,x:1,d:.66})+
     unpack(false,1)+G(vector(142,331,xIn,'green')+mid(426,340,'×',{size:44})+mid(779,340,'=',{size:44})+vector(903,331,bad,'orange')+badge(1080,331,19,'bad'),appear(1,1.3))+
     note("Same values, different rows",appear(1,1.6));
  }
});

scene({
  cont: true, id: "convert", act: 1, title: "Convert the layout before dispatch",
  steps: [
    "So read the layout tag when you load the weights. Here both layouts are known, so every weight can go back into the row it belongs to. If the layout is unknown, stop before anything runs.",
    "The converted matrix gives 11 and 14 again. Keep this small input and its reference as a test that every implementation has to pass."
  ],
  svg() {
    return lineTitle("Stored by column")+fileRow()+unpack(true,0)+
     G(B(804,274,289,99,"Layout known",{size:23,k:'green'}),{s:0,x:1,d:1.22})+
     G(vector(142,331,xIn,'green')+mid(426,340,'×',{size:44})+mid(779,340,'=',{size:44})+vector(903,331,result,'green')+badge(1080,331,19,'ok'),appear(1))+
     note("Check against the same reference",appear(1,.4));
  }
});

scene({
  cont: true, id: "dispatch", act: 1, title: "A fallback changes which kernel runs",
  steps: [
    "With the layout right, there's one more difference. The kernel the framework prefers needs a matrix instruction that the new GPU can't execute.",
    "So a fallback has to run instead, and the caller, which still asks for a matrix multiply as before, never sees the switch. That's why you choose a tested fallback, record its name, and read the trace to see which kernel ran."
  ],
  svg() {
    return lineTitle("Which kernel ran?")+G(route(),appear())+
     G(B(619,319,390,88,"Fallback kernel",{size:25,k:'green'})+badge(1069,363,23,'ok')+
     circ(484,254,8,{col:'green',m:1,my:109,md:.3})+note("Trace  →  fallback"),appear(1));
  }
});

scene({
  cont: true, id: "backward", act: 2, title: "The backward pass needs its own check",
  steps: [
    "Matching outputs don't prove the fallback trains correctly, so test the backward pass too. If the loss is the sum of both outputs, each output sends a gradient of 1 back through the layer.",
    "Then each input's gradient is the sum of its row of weights, so we expect 3, 7 and 11. Compare the weight gradients and the first optimizer update as well."
  ],
  svg() {
    let s=lineTitle("Loss = sum of outputs")+grid();
    s+=G(vector(903,my(1),result,'green')+mid(951,195,"Output")+
     mid(949,383,'∂L / ∂y  =  [1, 1]',{size:23,col:'green-ink'}),appear());
    
    dx.forEach((v,i)=>s+=G(cell(235,my(i),v,'green')+link(463,my(i),303,my(i)),appear(1,.26*i)));
    return s+mid(235,122,"Input gradient",{s:1,size:23})+note("Then compare weight gradients and the update",appear(1,1.1));
  }
});

scene({
  cont: true, id: "budget", act: 2, title: "The fallback can pass the math and miss the deadline",
  steps: [
    "Correct isn't the same as fast enough, so time a representative batch too. In this made-up test the budget is 4 milliseconds. The host work takes 1 millisecond, and then the fallback takes 4.",
    "That's 5 milliseconds, 1 over the budget, even though the fallback passed every numerical test. If you had only checked that it launched, you'd never have seen that cost."
  ],
  svg() {
    return lineTitle("Representative batch  ·  example times")+schedule()+
     G(mid(tick(total),239,msT(total),{size:30,col:'orange-ink'})+
     L(tick(limit),424,tick(total),424,{sw:4,col:'orange'})+
     note("Over budget by "+msT(total-limit)),appear(1));
  }
});

scene({
  id: "answer", act: 3, title: "Name the path and the tests it passed",
  steps: [
    "So is the job ready? Not yet. This path launches and matches the reference, but it misses its time budget, so it needs a faster kernel or a new budget.",
    "Before you call it ready, repeat these checks on real shapes and on other machines, and record the peak memory and which kernel ran. A clean launch only tells you that some kernel ran, not whether it's correct or fast enough."
  ],
  svg() {
    const verdicts=[["Launch","Fallback"],["Reference",result.join(' , ')],["Time limit",msT(total)+' > '+msT(limit)]];
    return verdicts.map(([a,b],i)=>G(B(70+i*365,125,330,210,'',{k:'card',r:21})+
     mid(235+i*365,186,a,{size:24})+mid(235+i*365,266,b,{size:29,col:i===2?'orange-ink':'green-ink'})+
     badge(235+i*365,335,23,i===2?'bad':'ok'),appear(0,.26*i))).join('')+
     G(mid(600,441,"Real shapes  ·  multiple hosts  ·  peak memory",{size:27})+note("Record the implementation that ran"),appear(1));
  }
});

const expected=[[[]],[[],xIn],[[rows,cols],result],[[],[serialized.length,...bad]],[[],result],[[],[]],[[1],dx],[[limit,cpuTime,deviceTime],[total,total-limit]],[[],[]]];
if(serialized.some((v,j)=>wMat[j%rows][Math.floor(j/rows)]!==v)||total<=limit)throw Error('device example');

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

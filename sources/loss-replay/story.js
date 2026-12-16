/* ---------- the story ---------- */
const ACTS = ["Recreate the run", "Compare the inputs", "Change the evidence", "The answer"];
const RAIL = ["Replay", "Batches", "Checks", "Answer"];
const PARTS = [], SCENES = [];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid = (x,y,v,o={}) => T(x,y,v,{a:'middle',size:25,w:640,f:'disp',...o});
const note = (v,o={}) => mid(600,516,v,{size:30,w:720,...o});
const topLabel = (v,o={}) => mid(600,90,v,{size:29,w:700,...o});
const conclusion = (rows) => rows.map(([icon,title,line],i)=>{
  const y=145+i*156;
  return G(icon+T(360,y-10,title,{f:'disp',size:31,w:730})+
    T(360,y+32,line,{size:24,col:'ink2'})+
    (i===2?'':L(92,y+78,1108,y+78,{col:'line'})),{s:i,fx:'rise'});
}).join('');
// All four prompts have one scored target. Keep sums in tenths for an exact example.
const score=[12,12,12,116], ordinary=score[0], last=score.length-1, count=score.length;
const sum=a=>a.reduce((s,x)=>s+x,0), mean=a=>sum(a)/a.length;
const fixed=score.map((v,i)=>i===last?ordinary:v), base=mean(fixed), high=mean(score);
const fmt=t=>(t/10).toFixed(1), q=['P','Q','R','X'], hot='X', peer='S';
const series=[11,13,12,12,11,12,13,high,12,11,12,13];
const px=i=>149+i*80, py=v=>384-6.7*v;
const ix=series.indexOf(high), center=i=>224+250*i;
const runPin=(o={})=>B(px(ix)-99,45,198,58,"Spike"+'  ·  '+fmt(high),{k:'orange',size:23,r:30,...o});
const state=(o={})=>B(269,410,346,68,"Pre-update weights",{k:'blue',size:25,...o});
function plot(){
  let s=L(96,118,96,356,{sw:2})+L(96,356,1102,356,{sw:2})+
    L(99,py(base),1102,py(base),{dash:true,col:'blue'})+
    mid(57,py(base)+8,fmt(base),{col:'blue-ink',size:21})+
    T(101,97,"Mean loss",{size:24,w:660});
  series.forEach((x,i)=>{
    const k=i===ix||i===ix+1?'orange':'blue';
    if(i)s+=L(px(i-1),py(series[i-1]),px(i),py(x),{s:0,d:i*.125,col:k,sw:5,fx:'draw',dur:.28});
    s+=circ(px(i),py(x),i===ix?11:6,{s:0,d:i*.125+.2,col:k});
  });
  return s;
}
const lane=(i,o={})=>G(B(center(i*2)-118,133,486,248,'',{k:'card',r:20})+
 mid(center(i*2)+125,180,i?'GPU B':'GPU A',{size:23,col:'ink2'})+
 L(center(i*2)+125,203,center(i*2)+125,349,{dash:true,sw:2,col:'line2'}),o);
function piece(i,o={}){
 const x=center(i),k=i===last?'orange':'blue';
 return G(mid(x,242,q[i],{f:'mono',size:23,col:k+'-ink'})+
   B(x-94,269,117,59,"Prompt",{k:'panel',size:20,r:8})+
   B(x+28,269,66,59,"Ans",{k,size:18,r:8}),o);
}
const strip=()=>q.map((_,i)=>piece(i)).join('');
const mask=i=>CK(center(i)+61,350,19,'green');
const masks=()=>q.map((_,i)=>mask(i)).join('');
const means=(o={})=>B(366,434,468,82,fmt(sum(score))+'  ÷  '+count+'  =  '+fmt(high),{k:'orange',size:31,f:'mono',...o});
const cols=[561,901],rowY=i=>158+144*i;
function tableAxes(o={}){
 let s=mid(cols[0],119,"Original code",{size:27})+mid(cols[1],119,"New code",{size:27});
 for(let i=0;i<2;i++){
   const x=111,y=rowY(i);
   s+=T(x,y+35,i?"Spike batch":"Control batch",{f:'disp',size:23,w:660});
   s+=q.map((v,j)=>B(x+j*60,y+51,52,45,j===last&&!i?peer:v,{size:20,r:9,k:j===last?(i?'orange':'green'):'card'})).join('');
 }
 return G(s,o);
}
const cell=(r,c,v,o={})=>B(cols[c]-146,rowY(r),292,111,fmt(v),{k:v===high?'orange':'blue',size:39,f:'mono',...o});
const matrix=(single=false)=>tableAxes()+cell(0,0,base)+cell(0,1,base)+cell(1,0,single?base:high)+cell(1,1,high);
const barY=v=>388-v*1.89;
function contribution(i,v,o={}){
 const x=center(i),y=barY(v),k=v===ordinary?'blue':'orange';
 return G(B(x-68,y,136,388-y,'',{k,r:5})+
 mid(x,y-21,fmt(v),{size:28,col:k+'-ink',f:'mono'})+
 mid(x,427,q[i],{f:'mono',size:25}),o);
}
const focusBar=()=>contribution(last,score[last]);
function prompt(o={}){
 return G(B(97,134,544,246,'',{k:'card',r:18})+
 T(137,192,hot+'    '+"What color is the square?",{size:28,w:660})+
 B(309,212,127,127,'',{k:'solid-blue',r:1}),o);
}
function target(correct,o={}){
 const v=correct?ordinary:score[last];
 return G(B(748,153,339,207,'',{k:correct?'green':'red',r:16})+
  mid(917,205,"Target",{col:'ink2',size:23})+
  mid(917,264,correct?"blue":"red",{size:37,col:correct?'blue-ink':'red-ink'})+
  mid(917,318,'loss  '+fmt(v),{size:25,f:'mono'}),o);
}

scene({
  id: "start", act: 0, title: "Can two GPUs help isolate a loss spike?",
  steps: [
    "Can two GPUs help isolate a loss spike?"
  ],
  svg() {
    return T(78,202,["Can two GPUs help isolate", "a loss spike?"],{f:'disp',size:61,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,361,"Infra 201 · data pipeline  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.3})+
      G(B(80,443,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 464v24l20-12z" class="c-paper"/>',{s:0,d:.5,act:'play',c:'cta'});
  }
});

scene({
  id: "spike", act: 0, title: "Find the inputs behind the spike",
  steps: [
    "On the loss curve, the run sits near 1.2, jumps to 3.8 for a single step, and settles again right after.",
    "Pick out that step. The log gives you the batch it used and the model's weights from right before its update.",
    "Start every test from those same weights. If you compared the spike with the steps around it, the weights would differ as well as the data, and you couldn't tell which one mattered."
  ],
  svg() {
    return plot()+runPin({s:0,d:1.18,fx:'pop'})+
     L(px(ix),py(high)+16,px(ix),421,{s:1,col:'orange',dash:true,sw:3})+
     B(637,410,284,68,"Spike batch",{k:'orange',size:25,s:1,fx:'rise'})+
     state({s:1,d:.56,fx:'rise'})+
     G(AR(258,442,212,442,{col:'blue'})+B(72,413,133,60,"Reuse",{k:'blue',size:21}),{s:2})+
     CK(581,445,20,'green',{s:2,d:.55});
  }
});

scene({
  cont: true, id: "batch", act: 0, title: "Rebuild the batch exactly as it ran",
  steps: [
    "The spike batch holds four short prompts, each followed by a single answer token, and the replay feeds them in their original order.",
    "Two GPUs are enough to replay it. The first pair of examples goes on the left GPU and the second pair on the right, and attention stays inside each example, as in the original run.",
    "Only the answers count toward the loss. Each example keeps the random choices it had before, and the replay never updates the weights, so every test starts from the same place."
  ],
  svg() {
    return state({m:0,mx:-168,my:-349,md:.12})+runPin()+
     [0,1].map(i=>lane(i,{s:1,d:i*.3})).join('')+
     q.map((_,i)=>piece(i,{s:0,fx:'rise',d:.4+i*.17})).join('')+
     G(mid(600,476,"Keep each prompt with its answer",{size:27}),{s:1,x:2})+
     q.map((_,i)=>G(mask(i),{s:2,d:i*.21})).join('')+
     note("Fixed randomness   ·   No update",{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "match", act: 1, title: "Match the recorded loss before changing anything",
  steps: [
    "Across both GPUs, the answer mask marks 4 positions to score. So add up their losses first, and only then divide by that count.",
    "The losses add up to 15.2, which gives a mean of 3.8, the same as the original run.",
    "But a matching mean could still hide a change in which answers were scored. So also check each score against the one the original run recorded."
  ],
  svg() {
    return lane(0)+lane(1)+strip()+masks()+
     topLabel(count+" scored positions",{s:0})+
     means({s:1,fx:'rise'})+
     q.map((_,i)=>G(CK(center(i)-45,236,17,'green'),{s:2,d:i*.2})).join('')+
     mid(600,50,"Match each recorded score",{size:22,col:'green-ink',s:2,d:.7});
  }
});

scene({
  cont: true, id: "cross", act: 1, title: "Change the batch and the code one at a time",
  steps: [
    "So the new code reproduces the spike. Now make a control batch that swaps only the last example, and on it the loss drops to 1.2.",
    "Then run the original code on both batches, from the same weights. It also gives 1.2 on the control and 3.8 on the spike batch.",
    "Both columns move together, so the spike follows the batch, whichever code runs it. Look inside the batch before you blame the new code. A hard example with a correct label could cause this too."
  ],
  svg() {
    return G(means(),{m:0,my:-411,mx:-378,ms:.53,md:.05})+
     tableAxes({s:0,d:.75})+cell(1,1,high,{s:0,d:.86,fx:'pop'})+cell(0,1,base,{s:0,d:1.45,fx:'pop'})+
     cell(0,0,base,{s:1,fx:'pop'})+cell(1,0,high,{s:1,d:.54,fx:'pop'})+
     B(373,rowY(1)-10,710,131,'',{s:2,k:'ring-amber',r:20})+
     note("The spike follows the batch",{s:2,d:.5,col:'orange-ink',fx:'rise'});
  }
});

scene({
  cont: true, id: "inspect", act: 1, title: "One answer carries most of the loss",
  steps: [
    "Inside the spike batch, the first three answers each contribute 1.2.",
    "The last answer contributes 11.6, so that one position makes up most of the total.",
    "First check that the scored token is the answer, then read the original question next to its label."
  ],
  svg() {
    return G(cell(1,1,high),{m:0,mx:13,my:-271,ms:.58})+
     T(113,97,"Loss per answer",{size:28,w:650,s:0,d:.6})+
     L(98,391,1108,391,{s:0,sw:3})+
     score.map((v,i)=>contribution(i,v,{s:i===last?1:0,d:i===last?.1:.6+.18*i,fx:'grow-y'})).join('')+
     note("Inspect the answer token",{s:2,fx:'rise'})+
     AR(808,508,center(last)-11,446,{s:2,d:.5,col:'orange',sw:3});
  }
});

scene({
  cont: true, id: "label", act: 2, title: "The source shows the label is wrong",
  steps: [
    "That last question asks for the color of a blue square, but the recorded target says red.",
    "The source confirms the label is wrong. So in a separate replay, change only the target to blue, and that answer's loss falls to 1.2.",
    "The batch mean drops back to 1.2 as well. Keep both the original and the corrected example, so future tests can catch the same mistake."
  ],
  svg() {
    return G(focusBar(),{m:0,mx:-675,my:181,ms:.44,x:1})+
     T(356,481,"Check X against its source",{s:0,d:1,x:1,size:25,w:620,col:'orange-ink'})+
     prompt({s:0,d:.9,fx:'rise'})+target(false,{s:0,d:1.25,x:1})+
     G(target(true),{s:1,d:.3,fx:'pop'})+
     AR(658,256,731,256,{s:0,d:1.09,col:'ink2',sw:3})+
     topLabel("Check the original",{s:0})+
     note("Mean loss"+'   '+fmt(high)+'   →   '+fmt(base),{s:2,fx:'rise',col:'green-ink'});
  }
});

scene({
  cont: true, id: "joint", act: 2, title: "When only the new code spikes",
  steps: [
    "Now go back to the same four tests and imagine a different result, where the last question's label is correct.",
    "This time only the new code on the spike batch gives 3.8, while the old code handles the same input normally.",
    "Then the spike needs both that example and the new code. To find the first place the two runs differ, compare how each packs the examples, which positions it scores, and the scores themselves."
  ],
  svg() {
    return G(prompt(),{m:0,mx:-168,my:-173,ms:.31})+
     tableAxes({s:0,d:.8})+cell(0,0,base,{s:0,d:.85})+cell(0,1,base,{s:0,d:1})+
     cell(1,0,base,{s:1,fx:'pop'})+cell(1,1,high,{s:1,d:.55,fx:'pop'})+
     B(cols[1]-157,rowY(1)-10,314,131,'',{k:'ring-amber',s:2})+
     note("Check the input and code together",{s:2,d:.5,col:'orange-ink',fx:'rise'});
  }
});

scene({
  id: "answer", act: 3, title: "A small replay can narrow the search",
  steps: [
    "So yes, two GPUs can isolate the spike, as long as the small run reproduces what matters. Before trusting it, check that it scores the same positions and gets the same loss as the original run.",
    "Then change one thing at a time, the batch or the code, and read the source before you change a label.",
    "And if the problem depends on communication timing, or on how the work is split across GPUs, test again on the original layout."
  ],
  svg() {
    return conclusion([
     [B(90,106,113,70,'GPU A',{size:22,k:'blue'})+B(212,106,113,70,'GPU B',{size:22,k:'blue'}),"Small replays can narrow the search","Match the scored positions and losses first."],
     ['<g transform="translate(74 253) scale(.22)">'+matrix()+'</g>',"Test the batch and the code separately","Check the original labels before editing data."],
     [[0,1,2,3].map(i=>B(105+i*54,431,43,50,'',{k:'orange',r:6})).join('')+L(126,496,289,496,{col:'orange',sw:4}),"Return to the original layout","Recheck effects that depend on scale or timing."]
    ]);
  }
});

const expected=[
  [[]],[[base/10,high/10],[],[]],[[],[],[]],[[count],[sum(score)/10,high/10],[]],
  [[base/10],[base/10,high/10],[]],[[ordinary/10],[score[last]/10],[]],
  [[],[ordinary/10],[mean(fixed)/10]],[[],[high/10],[]],[[],[],[]]
];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const values=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(values)!==JSON.stringify(expected[i][j]))throw Error(sc.id+'-'+j+' '+values+' expected '+expected[i][j]);
}));

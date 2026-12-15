/* ---------- the story ---------- */
const ACTS = ["Time budget", "Overhead", "Attribution", "Decision"], RAIL = ACTS.slice();
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
const label=(x,y,v,o={})=>T(x,y,v,{size:22,w:600,col:'ink2',...o});
const lineTitle=(v,o={})=>mid(600,78,v,{size:32,...o});
const note=(v,o={})=>mid(600,511,v,{size:27,col:'blue-ink',...o});
const appear=(s=0,d=0)=>({s,d,fx:'rise'});
const link=(x,y,u,v,o={})=>AR(x,y,u,v,{sw:3,col:'ink3',...o});
// Fictional serial timings. All comparisons include the same layer boundary.
const base=10,mul=6,spare=base-mul;
const path=(scale,pack)=>({scale,pack,cost:scale+pack,time:scale+pack+mul});
const a=path(1,1),b=path(4,2),direct=path(b.scale,0),tuned=path(3,0);
const xAt=v=>238+70*v,yAt=i=>202+166*i;
const dev=i=>"Device "+(i?'B':'A');
function axis(){
 let s='';
 for(let v=0;v<=b.time;v+=2)s+=L(xAt(v),135,xAt(v),431,{col:v===base?'ink':'line2',dash:true,sw:v===base?3:1.5})+
 mid(xAt(v),465,v,{f:'mono',size:20,col:'ink2'});
 return s;
}
function segment(at,v,y,k,name,o={}){
 if(!v)return '';
 return B(xAt(at),y-39,v*70-3,78,(v>2?name+'  ':'')+v,{k,r:9,size:24,...o});
}
const keys=[["Multiply",'blue'],["Scale",'orange'],["Pack",'green']];
function legend(){
 return keys.map(([t,k],i)=>circ(374+216*i,72,11,{col:k})+label(400+216*i,80,t)).join('')+
 mid(xAt(base),80,"Baseline",{size:22});
}
function stacked(r,i,o={},start=0){
 const y=yAt(i);
 let s=segment(0,r.scale,y,'orange',keys[1][0],{s:start,fx:'grow-x',d:.15})+
 segment(r.scale,r.pack,y,'green',keys[2][0],{s:start,fx:'grow-x',d:.42})+
 segment(r.cost,mul,y,'blue',keys[0][0],{s:start,fx:'grow-x',d:.66})+
 mid(xAt(r.time)+38,y+10,r.time,{size:29,col:r.time>base?'orange-ink':'blue-ink',s:start,d:1,fx:'pop'});
 return G(s,o);
}
const names=(n=[dev(0),dev(1)])=>n.map((s,i)=>mid(128,yAt(i)+9,s,{size:24})).join('');
function block(x,y,v,k){
 return B(x,y,86,68,String(v),{size:24,k,r:12,f:'mono'});
}
function lineCompare(u,v,first,second){
 return axis()+legend()+names([first,second])+stacked(u,0)+
 stacked(v,1,{s:0})+note(u.time+' − '+(u.time-v.time)+'  =  '+v.time,appear(1));
}

scene({
  id: "start", act: 0, title: "Why does lower precision help on one GPU and hurt on another?",
  steps: [
    "Why does lower precision help on one GPU and hurt on another?"
  ],
  svg() {
    return T(78,212,["Why does lower precision help", "on one GPU and hurt on another?"],{f:'disp',size:60,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · hardware portability",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "baseline", act: 0, title: "Time the same work on each device",
  steps: [
    "Real GPUs differ in many ways at once, which would blur the cost of scaling and packing. Devices A and B are made up to differ in that extra work alone. Follow one layer on both, with the input shape, output layout and accuracy target fixed.",
    "Time the original layer on each device. To make the comparison easy, both baselines take 10 time units in this example."
  ],
  svg() {
    return lineTitle("One layer  ·  same accuracy target")+names()+
     [0,1].map(i=>G(B(xAt(0),yAt(i)-39,700,78,"Original layout",{k:'card',size:25}),{s:0,x:1,d:.2*i})).join('')+
     G(axis()+[0,1].map(i=>segment(0,base,yAt(i),'blue',"Baseline",{s:1,d:.4*i,fx:'grow-x'})).join(''),{s:1})+
     note("Illustrative time units",appear(1,.65));
  }
});

scene({
  cont: true, id: "multiply", act: 0, title: "A faster multiply leaves a budget for everything else",
  steps: [
    "The new low-precision multiply takes 6 units on either device. Stop the timer there and both devices seem to win.",
    "Subtract that time from the baseline. Only 4 units remain for everything else if the new layer is to break even."
  ],
  svg() {
    return axis()+names()+lineTitle("Time the multiply alone")+
     [0,1].map(i=>segment(0,mul,yAt(i),'blue',keys[0][0],{s:0,d:.15*i,fx:'grow-x'})+
     segment(mul,spare,yAt(i),'card',"Budget",{s:1,d:.1*i,fx:'rise',dash:true})).join('')+
     note(base+' − '+mul+' = '+spare,appear(1,.7));
  }
});

scene({
  cont: true, id: "blocks", act: 1, title: "The multiply needs values, scales and a layout",
  steps: [
    "What is missing from the timer? In our format a block of values shares a scale. The scale lets small stored numbers represent a larger range.",
    "We have to prepare the scales and arrange the data in the order the multiply expects. Count both costs. In this example none of the work overlaps."
  ],
  svg() {
    const values=[2,6,4,8],scale=Math.min(...values);
    let s=lineTitle("One scale for a block");
    values.forEach((n,i)=>s+=G(block(210+i*123,129,n,'blue')+link(253+i*123,207,253+i*123,268)+block(210+i*123,283,n/scale,'green'),appear(0,.15*i)));
    return s+G(mid(847,166,"Original")+mid(862,325,'× '+scale,{size:33,col:'orange-ink'})+
     B(735,280,91,70,"Scale",{k:'orange',size:21}),appear(0,.8))+
     G(keys.map((_,i)=>{const j=(i+1)%3;return B(163+i*310,426,254,76,keys[j][0],{k:keys[j][1],size:26})+
     (i<2?link(425+i*310,464,465+i*310,464):'')}).join(''),appear(1));
  }
});

scene({
  cont: true, id: "cost", act: 1, title: "The same format takes two different paths",
  steps: [
    "On the first device the data is close to the expected layout. Scaling takes 1 unit and packing takes 1 more. Add the multiply and the total is 8.",
    "On the second device our implementation needs extra instructions and a separate copy. Scaling takes 4 units and packing takes 2. Now the total is 12."
  ],
  svg() {
    return axis()+legend()+names()+stacked(a,0)+stacked(b,1,{},1)+
     note(a.cost+' + '+mul+' = '+a.time+ '      ·      ' +b.cost+' + '+mul+' = '+b.time,appear(1,1.25));
  }
});

scene({
  cont: true, id: "compare", act: 1, title: "The overhead crosses the break-even point",
  steps: [
    "Compare each total with its own baseline. The first layer saves 2 units. The second costs 2 extra, even though the multiply takes exactly the same time.",
    "The dividing line is 4 units of overhead. Below that line the layer finishes earlier. Exactly on the line, the two versions tie."
  ],
  svg() {
    return axis()+legend()+names()+stacked(a,0)+stacked(b,1)+
     [a,b].map((r,i)=>G(mid((xAt(r.time)+xAt(base))/2,yAt(i)-62,(r.time>base?'+':'−')+Math.abs(r.time-base),{col:i?'orange-ink':'green-ink',size:25}),appear(0,1.15))).join('')+
     note("Break-even overhead  =  "+base+' − '+mul+' = '+spare,appear(1));
  }
});

scene({
  cont: true, id: "fuse", act: 2, title: "Test a layout change separately",
  steps: [
    "Keep the second device and the same multiply. Suppose the preceding operation can write the packed layout directly at no extra cost. That removes 2 units.",
    "The layer now takes 10 units. Removing the copy got us back to a tie. Check the preceding operation in the trace to make sure the cost did not move there."
  ],
  svg() {
    return lineCompare(b,direct,dev(1),"Direct write");
  }
});

scene({
  cont: true, id: "attribute", act: 2, title: "Measure what changed in the winning version",
  steps: [
    "With packing already removed, change only the scale implementation. Let its cost fall from 4 units to 3. The total falls to 9.",
    "The multiply never changed during these last two tests. We can now say what the layout change saved and what the scale change saved."
  ],
  svg() {
    return lineCompare(direct,tuned,"Direct write","New scaling");
  }
});

scene({
  id: "answer", act: 3, title: "Measure the full layer on the target device",
  steps: [
    "Lower precision helps when the time it saves exceeds the extra work on that device. If operations overlap, measure how much of that work actually delays the finish.",
    "Before changing the default, repeat on representative shapes, keep the accuracy check, and time the full training step. On both devices the multiply got faster; the work around it decided which way the layer went."
  ],
  svg() {
    let s=lineTitle("Compare the complete layer");
    [a,b,tuned].forEach((r,i)=>{
     const y=175+108*i;
     s+=G(mid(126,y+9,[dev(0),dev(1),"After tuning"][i])+
     segment(0,r.cost,y,'orange',"Overhead")+segment(r.cost,mul,y,'blue',keys[0][0])+
     mid(xAt(r.time)+40,y+8,r.time,{size:26}),appear(0,.23*i));
    });
    return s+L(xAt(base),110,xAt(base),448,{sw:3,col:'ink',dash:true})+
     note("Check accuracy and step time on real inputs",appear(1));
  }
});

const expected=[[[]],[[],[base]],[[mul],[spare]],[[],[]],[[a.scale,a.pack,a.time],[b.scale,b.pack,b.time]],[[base-a.time,b.time-base],[spare]],[[b.pack],[direct.time]],[[direct.scale,tuned.scale,tuned.time],[]],[[],[]]];
if(!(a.time<base&&base<b.time&&direct.time===base&&tuned.time<base))throw Error('budget');

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

/* ---------- the story ---------- */
const ACTS = ["Read the trace", "Test one change", "Compare two runs", "The answer"];
const RAIL = ["Arrival", "Delay", "Exchange", "Answer"];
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
// A simplified synchronization model: four aligned GPU clocks, no early data movement.
// All durations are illustrative. The width of each band is proportional to elapsed time.
const ids=['A','B','C','D'], last=ids.length-1, prep=1, compute=1, logging=8, transfer=2;
function example(extra,cost){
 const entry=ids.map((_,i)=>prep+compute+(i===last?extra:0));
 const ready=Math.max(...entry),end=ready+cost;
 return {entry,ready,end,cost,wait:entry.map(t=>ready-t),inside:entry.map(t=>end-t)};
}
const lag=example(logging,transfer),clean=example(0,transfer),slow=example(0,transfer+logging);
const saved=lag.end-clean.end,ms=v=>v+" ms";
const px=v=>188+v*76,by=i=>146+i*75;
const track=(i,o={})=>G(mid(108,by(i)+8,'GPU '+ids[i],{f:'mono',size:22})+
 B(px(0),by(i)-27,px(lag.end)-px(0),54,'',{k:'panel',r:6}),o);
function axis(o={}){
 let s=L(px(0),428,px(lag.end),428,{col:'line2',sw:3});
 for(let t=0;t<=lag.end;t+=2){
   s+=L(px(t),423,px(t),438,{col:'ink2'})+mid(px(t),465,ms(t),{size:20,f:'mono',col:'ink2'});
 }
 return G(s,o);
}
const frame=()=>ids.map((_,i)=>track(i)).join('')+axis();
function band(i,a,b,txt,k,o={}){
 return b>a?B(px(a)+1,by(i)-27,px(b)-px(a)-2,54,txt,{k,r:6,size:20,...o}):'';
}
const row=(t,i,o={})=>band(i,t.entry[i],t.end,"All-reduce"+' · '+ms(t.inside[i]),'blue',o);
const run=(t,i,o={})=>band(i,t.ready,t.end,ms(t.cost),'green',o);
const wait=(t,i,o={})=>band(i,t.entry[i],t.ready,"Wait"+' · '+ms(t.wait[i]),'orange',o);
function prior(i,o={}){
 return G(band(i,0,prep,"Read",'blue')+band(i,prep,prep+compute,"Calc",'blue'),o);
}
const logBand=(o={})=>band(last,clean.ready,lag.ready,"Write log"+' · '+ms(logging),'red',o);
function mark(t,i,o={}){
 const x=px(t.entry[i]),y=by(i);
 return G(L(x,y-32,x,y+32,{sw:4,col:'ink2'})+circ(x,y-34,6,{col:'ink2'}),o);
}
const arrivals=t=>ids.map((_,i)=>mark(t,i)).join('');
const early=(t,o={})=>ids.slice(0,last).map((_,i)=>mark(t,i,o)).join('');
const late=(o={})=>mark(lag,last,o);
const here=(o={})=>G(AR(px(lag.ready)-130,94,px(lag.ready)-5,94,{col:'ink2',sw:3})+
 mid(px(lag.ready)-264,101,"All present"+' · '+ms(lag.ready),{size:22}),o);
function legend(x,label,k,o={}){
 return G(B(x,62,29,24,'',{k,r:5})+T(x+44,82,label,{size:23,w:610,col:k+'-ink'}),o);
}
const topKeys=()=>legend(203,"Before entry",'blue')+legend(511,"Waiting",'orange')+legend(789,"Exchange",'green');
function compact(t,y,label,o={}){
 const h=91,w=px(t.end)-px(0);
 return G(T(55,y+15,label,{size:24,w:620})+T(55,y+60,'GPU A',{size:19,f:'mono',col:'ink2'})+
   B(px(0),y,w,h,'',{k:'panel',r:10})+
   B(px(0),y,px(t.entry[0])-px(0)-2,h,ms(t.entry[0]),{k:'blue',size:23,r:8})+
   (t.wait[0]?B(px(t.entry[0]),y,px(t.ready)-px(t.entry[0])-2,h,"Wait"+' · '+ms(t.wait[0]),{k:'orange',size:25,r:8}):'')+
   B(px(t.ready),y,px(t.end)-px(t.ready),h,ms(t.cost),{k:'green',size:25,r:8}),o);
}
const outcome=(o={})=>B(743,480,361,63,"Step"+' · '+ms(lag.end),{k:'card',size:26,...o});
const allBefore=()=>ids.map((_,i)=>prior(i)).join('');
const allAfter=t=>ids.map((_,i)=>run(t,i)).join('');
const allWait=()=>ids.map((_,i)=>wait(lag,i)).join('');
const plain=(i,o={})=>band(i,lag.entry[i],lag.end,ms(lag.inside[i]),'blue',o);

scene({
  id: "start", act: 0, title: "Which GPU held up the collective?",
  steps: [
    "Which GPU held up the collective?"
  ],
  svg() {
    return T(78,202,["Which GPU held up", "the collective?"],{f:'disp',size:61,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,361,"Infra 201 · operations  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.3})+
      G(B(80,443,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 464v24l20-12z" class="c-paper"/>',{s:0,d:.5,act:'play',c:'cta'});
  }
});

scene({
  id: "trace", act: 0, title: "GPU A spends a long time in the all-reduce",
  steps: [
    "An all-reduce leaves every GPU holding the same sum of gradients, so none of them can finish until all of them have sent their part. With four GPUs and round numbers of milliseconds, every interval is easy to add up.",
    "GPU A's own trace shows its time in the all-reduce as a single block, 10 milliseconds from the moment it enters to the moment it finishes.",
    "The step ends at 12 milliseconds. So how much of A's block was spent waiting for another GPU, and how much exchanging data?"
  ],
  svg() {
    return ids.map((id,i)=>{
     const x=196+i*274;
     return G(B(x-89,224,178,91,'GPU '+id,{k:'card',size:25})+
       L(x,317,x,359,{col:'blue',sw:4})+circ(x,359,8,{col:'blue'}),{s:0,x:1,d:.12*i,fx:'rise'});
    }).join('')+
     G(L(196,359,1018,359,{col:'blue',sw:4})+mid(606,425,"Same gradient sum on every GPU",{size:27}),{s:0,x:1,d:.75})+
     topLabel("All-reduce",{s:0,x:1})+
     G(track(0)+axis(),{s:1,d:.3})+row(lag,0,{s:1,d:.6,fx:'grow-x'})+
     mid(700,301,"How much time was spent waiting?",{s:2,size:33,fx:'rise'})+
     outcome({s:2,d:.5});
  }
});

scene({
  cont: true, id: "arrival", act: 0, title: "Line up all the clocks",
  steps: [
    "A's trace alone can't show who it waited for, so line up all four GPU clocks from a common start. A, B and C enter at 2 milliseconds.",
    "D enters only at 10 milliseconds, because it still has work to finish after the others have arrived.",
    "In this example, the exchange starts once everyone has arrived, so all the GPUs finish together."
  ],
  svg() {
    return track(0)+axis()+G(row(lag,0),{x:1})+
     ids.slice(1).map((_,j)=>track(j+1,{s:0,d:.12*j})).join('')+
     early(lag,{s:0,d:.35})+
     [1,2].map(i=>plain(i,{s:0,x:1,fx:'grow-x',d:.5})).join('')+
     mid(px(clean.ready),80,'A · B · C   '+ms(clean.ready),{size:24,s:0})+
     late({s:1})+
     mid(px(lag.ready),80,'D   '+ms(lag.ready),{size:24,s:1,x:2,col:'orange-ink'})+
     band(last,0,lag.ready,"Prior work",'card',{s:1,x:2,fx:'grow-x'})+
     G(L(px(lag.ready),107,px(lag.ready),411,{dash:true,sw:3,col:'ink2'}),{s:2})+
     here({s:2})+outcome();
  }
});

scene({
  cont: true, id: "split", act: 1, title: "Most of A's time is spent waiting",
  steps: [
    "The last GPU arrives at 10 milliseconds, and exchanging the gradients takes 2 milliseconds more.",
    "Because A entered early, it spends 8 milliseconds waiting before it joins the same exchange as D.",
    "D spends only 2 milliseconds inside the operation, the least of any GPU, but its late arrival holds up all the others."
  ],
  svg() {
    return frame()+arrivals(lag)+
     legend(760,"Exchange"+' · '+ms(lag.cost),'green',{s:0})+
     ids.map((_,i)=>run(lag,i,{s:0,d:i*.1,fx:'grow-x'})).join('')+
     legend(260,"Waiting"+' · '+ms(lag.wait[0]),'orange',{s:1})+
     ids.map((_,i)=>wait(lag,i,{s:1,d:i*.12,fx:'grow-x'})).join('')+
     G(AR(584,by(last),px(lag.ready)-12,by(last),{sw:4,col:'red'})+
     mid(398,by(last)+8,"Last arrival"+' · '+ms(lag.ready),{size:24,col:'red-ink'}),{s:2})+
     note("D arrives last and waits the least",{s:2,d:.7,fx:'rise'});
  }
});

scene({
  cont: true, id: "before", act: 1, title: "Look at what D did before it arrived",
  steps: [
    "So follow D back from its arrival. Every GPU prepares data for 1 millisecond and computes for 1 more.",
    "But D alone writes a diagnostic record before it enters, and here that write blocks it for 8 milliseconds.",
    "To check that the write is the cause, a test moves it off the critical path and changes nothing else, with the same input, message size and GPU placement."
  ],
  svg() {
    return frame()+arrivals(lag)+allAfter(lag)+allWait()+
     ids.map((_,i)=>prior(i,{s:0,d:(last-i)*.18,fx:'grow-x'})).join('')+
     legend(196,"Read"+' · '+ms(prep),'blue',{s:0})+legend(496,"Calc"+' · '+ms(compute),'blue',{s:0,d:.45})+
     logBand({s:1,d:.2,fx:'grow-x'})+legend(769,"Write log"+' · '+ms(logging),'red',{s:1})+
     B(px(clean.ready)-6,by(last)-34,px(lag.ready)-px(clean.ready)+12,68,'',{s:2,k:'ring-red',r:10})+
     note("Test a nonblocking write",{s:2,fx:'rise',col:'red-ink'});
  }
});

scene({
  cont: true, id: "intervene", act: 1, title: "Without the blocking write, D arrives on time",
  steps: [
    "With the write out of the way, D arrives together with A, at 2 milliseconds.",
    "The exchange still takes 2 milliseconds, so now the step finishes at 4.",
    "Changing only the work before the exchange saved 8 milliseconds. The records still matter, though, so check that they reach their destination."
  ],
  svg() {
    return frame()+allBefore()+early(clean)+

     late({m:0,mx:px(clean.ready)-px(lag.ready),md:.18})+
     topLabel("All present"+' · '+ms(clean.ready),{s:0,d:.72})+
     ids.map((_,i)=>run(clean,i,{s:1,d:.09*i,fx:'grow-x'})).join('')+
     G(L(px(clean.end),113,px(clean.end),407,{col:'green',sw:3,dash:true})+
     B(537,190,459,114,"Step"+' · '+ms(clean.end),{k:'green',size:32}),{s:1,d:.64})+
     note(ms(lag.end)+'  −  '+ms(clean.end)+'  =  '+ms(saved),{s:2,col:'green-ink',fx:'rise'});
  }
});

scene({
  cont: true, id: "twin", act: 2, title: "The same total can hide a different delay",
  steps: [
    "But a long block doesn't always mean a GPU was late. Starting from those aligned arrivals, suppose another run with the same input size has an exchange that takes 10 milliseconds.",
    "That brings the step back to 12 milliseconds, but this time all four GPUs enter together and spend the same time inside.",
    "Here no GPU is late, so the exchange itself is slow. To test that, time the exchange on its own, with the same message size, group of GPUs and placement."
  ],
  svg() {
    return frame()+allBefore()+arrivals(clean)+
     G(ids.map((_,i)=>band(i,clean.ready,clean.end,'','green')).join(''),{x:1})+
     ids.map((_,i)=>band(i,clean.end,slow.end,'','green',{s:0,x:1,d:.07*i,fx:'grow-x'})).join('')+
     topLabel("Exchange"+' · '+ms(slow.cost),{s:0})+
     G(allAfter(slow),{s:1})+outcome({s:1})+
     mid(542,515,"No waiting",{s:2,size:29,col:'green-ink',fx:'rise'});
  }
});

scene({
  cont: true, id: "compare", act: 2, title: "Two runs finish together for different reasons",
  steps: [
    "Both runs finish at 12 milliseconds. In run X, A waits for D and then does a short exchange.",
    "In run Y, A spends the whole time exchanging data, yet its total time inside the operation is the same.",
    "Real collectives can start moving data before the last GPU arrives, so treat the timeline as a first guess, and test it by changing one thing at a time."
  ],
  svg() {
    return topKeys()+axis()+
     compact(lag,141,"Run X",{s:0,d:.7,fx:'rise'})+
     compact(slow,285,"Run Y",{s:1,fx:'rise'})+
     G(L(px(clean.ready),268,px(lag.end),268,{sw:3,col:'ink2'})+
     [clean.ready,lag.end].map(v=>L(px(v),258,px(v),278,{sw:3,col:'ink2'})).join(''),{s:1,d:.5})+
     note("Test one change at a time",{s:2,d:.3,fx:'rise'});
  }
});

scene({
  id: "answer", act: 3, title: "The last GPU to arrive held it up",
  steps: [
    "So in run X, D held everyone up, and most of A's long block was time spent waiting for D.",
    "If all the GPUs arrive together, the time inside is the exchange itself. Then test the exchange on its own, and check what a fix does to the whole step.",
    "Otherwise, start with the GPU that arrived last, and look at the work it did right before, such as preparing data, computing or writing logs."
  ],
  svg() {
    return conclusion([
     [B(88,117,175,52,ms(lag.wait[0]),{size:21,k:'orange'})+B(268,117,62,52,''+lag.cost,{size:21,k:'green'}),"D held up the first run","A arrived early and had to wait."],
     [B(90,274,229,52,ms(slow.cost),{k:'green',size:22}),"Test the exchange separately","Measure the whole step again."],
     [B(91,432,58,51,'',{k:'blue'})+B(155,432,166,51,"Write log",{k:'red',size:21}),"Trace the last arrival back","Inspect the work before the collective."]
    ]);
  }
});

const expected=[
 [[]],[[],[lag.inside[0]],[lag.end]],[[clean.ready],[lag.ready],[]],[[lag.ready,lag.cost],[lag.wait[0]],[lag.inside[last]]],
 [[prep,compute],[logging],[]],[[clean.ready],[clean.cost,clean.end],[saved]],[[slow.cost],[slow.end],[]],[[lag.end],[],[]],[[],[],[]]
];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const values=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(values)!==JSON.stringify(expected[i][j]))throw Error(sc.id+'-'+j+' '+values+' expected '+expected[i][j]);
}));

/* ---------- the story ---------- */
const ACTS = ["Restored state", "Reduction trees", "First update", "Check"], RAIL = ACTS.slice();
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
const label=(x,y,v,o={})=>T(x,y,v,{size:22,w:600,col:'ink2',...o});
const lineTitle=(v,o={})=>mid(600,78,v,{size:32,...o});
const note=(v,o={})=>mid(600,511,v,{size:27,col:'blue-ink',...o});
const appear=(s=0,d=0)=>({s,d,fx:'rise'});
const link=(x,y,u,v,o={})=>AR(x,y,u,v,{sw:3,col:'ink3',...o});
const precisionBits=24,M=2**precisionBits,unit=1,gradient=[M,unit,-M,0], w0=5, lr=.25;
const math=x=>x===M?'M':x===-M?'−M':String(x);
const pair=(u,v)=>Math.fround(u+v);
const reduceIn=order=>{
 const x=order.map(i=>gradient[i]),y=[pair(x[0],x[1]),pair(x[2],x[3])],sum=pair(...y);
 return {order,x,y,sum,weight:w0-lr*sum};
};
const routes=[reduceIn([0,1,2,3]),reduceIn([0,2,1,3])];
const names=["Original hosts","New hosts"];
const parts=["Weights","Optimizer","Random state","First batch"];
const titlePair=(y=80)=>names.map((v,i)=>mid(310+i*580,y,v,{size:28,col:i?'orange-ink':'blue-ink'})).join('');
const xt=(i,j)=>310+580*i+(j-1.5)*120;
function restoreRow(i,y=142){
 return B(111,y-34,198,68,names[i],{k:i?'orange':'blue',size:21})+
 parts.map((v,j)=>G(B(334+j*190,y-32,173,64,v,{size:19,k:'card'})+badge(490+j*190,y-31,14,'ok'),appear(1,j*.25))).join('');
}
function leaves(i,ordered,y=155){
 return gradient.map((v,j)=>{
 const dest=routes[i].order.indexOf(j);
 return G(B(xt(i,j)-49,y-30,98,60,math(v),{size:27,k:v===1?'amber':'blue',f:'mono'})+
 mid(xt(i,j),y-46,'ABCD'[j],{size:18,col:'ink3'}),ordered?{m:i,mx:(dest-j)*120,md:.16}:{});}).join('');
}
function tree(i,done=false){
 const r=routes[i],cx=310+i*580;
 let s=leaves(i,true);
 r.y.forEach((v,j)=>{
  const x=cx+(j-.5)*240;
  [-1,1].forEach(a=>s+=link(x+a*60,192,x+a*12,244,{s:i,d:.4,col:'ink3'}));
  s+=B(x-78,249,156,62,done?math(v):math(r.x[j*2])+' + '+(r.x[j*2+1]===-M?'(−M)':math(r.x[j*2+1])),{s:i,d:.67,k:done?'blue':'card',size:24,fx:'rise'});
  if(done)s+=link(x,319,cx+(j-.5)*40,378,{s:i,d:.94});
 });
 if(done)s+=B(cx-72,385,144,73,String(r.sum),{k:i?'green':'orange',size:38,s:i,d:1.14,fx:'pop'});
 return s;
}
function result(i,y=210){
 const r=routes[i],x=310+i*580;
 return B(x-215,y-35,430,70,w0+' − '+lr+' × '+r.sum,{k:'card',f:'mono',size:28})+
   link(x,y+43,x,y+95,{s:1})+B(x-123,y+104,246,76,String(r.weight),{s:1,d:.28,fx:'rise',k:i?'green':'orange',size:36});
}

scene({
  id: "start", act: 0, title: "Why can the same checkpoint give a different first update?",
  steps: [
    "Why can the same checkpoint give a different first update on another machine?"
  ],
  svg() {
    return T(78,212,["Why can the same checkpoint", "give a different first update?"],{f:'disp',size:60,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · state and recovery",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "restore", act: 0, title: "The saved state matches in both runs",
  steps: [
    "Resume the same run twice, once on the original machines and once on a new set, and look only at the first update each one computes.",
    "Right after loading, the two runs agree on everything. The weights, the optimizer state and the random state match, and both read the same batch with the same masks."
  ],
  svg() {
    return lineTitle("One checkpoint",appear())+
     G(B(475,133,250,78,"Saved state",{k:'blue',size:25})+
     link(600,219,600,272)+L(83,272,600,272,{sw:3,col:'ink3'})+L(83,272,83,442,{sw:3,col:'ink3'})+
     [0,1].map(i=>link(83,337+105*i,106,337+105*i)+restoreRow(i,337+105*i)).join(''),appear(0,.25));
  }
});

scene({
  cont: true, id: "local", act: 0, title: "Each worker's gradient matches before communication",
  steps: [
    "Now pick one weight. Each of 4 workers computes its own piece of that weight's gradient, so compare each piece with its counterpart in the other run before anything is sent between workers.",
    "All four match. And to make rounding easy to see, the pieces are two large numbers that cancel, a small one and a zero."
  ],
  svg() {
    return titlePair()+G(leaves(0,false)+leaves(1,false),appear())+
     gradient.map((_,j)=>G(B(168+j*224,269,194,74,'ABCD'[j]+'   =   '+'ABCD'[j],{size:23,k:'green'})+
     badge(262+j*224,384,17,'ok'),appear(1,.21*j))).join('')+note("Local gradients match",appear(1,.95));
  }
});

scene({
  cont: true, id: "trees", act: 1, title: "The same values can meet in a different order",
  steps: [
    "The pieces are summed in pairs. In the original run, the large positive number is added to the small one first.",
    "On new machines with different connections, the communication library can pick a different reduction tree, and in this one the two large numbers meet first. Can the pairing alone change the sum?"
  ],
  svg() {
    return titlePair()+tree(0)+tree(1)+
     mid(310,412,"Add the small term first",{s:0,d:.94,col:'orange-ink'})+
     mid(890,412,"Cancel the large terms first",{s:1,d:.94,col:'green-ink'})+
     note("Single precision  ·  round after each addition",appear(1,1.22));
  }
});

scene({
  cont: true, id: "round", act: 1, title: "The halfway value rounds to the even neighbor",
  steps: [
    "Call the large number M, which is 2 to the power of 24. At that size, the next number single precision can hold above M is M plus 2.",
    "So M plus 1 lands exactly halfway between them. Rounding goes to the nearest value, and a tie goes to the one whose last bit is even, which is M, so the small piece disappears."
  ],
  svg() {
    const pitch=Math.fround(M+2)-M;
    let s=G(B(232,69,156,62,'M + '+unit,{k:'amber',size:27}),{m:0,mx:290,my:50,md:.25})+
     mid(600,77,'M = 2²⁴ = '+M.toLocaleString('en-US'),{size:28,s:0,d:.7})+
     L(110,298,1090,298,{sw:3,col:'ink2',s:0,d:.36});
    [0,pitch].forEach((v,j)=>{const x=200+j*800;
     s+=G(L(x,271,x,323,{sw:4,col:'ink'})+mid(x,366,math(M+v).replace(String(M+pitch),'M + '+pitch),{size:28})+
     mid(x,414,(M+v).toLocaleString('en-US'),{size:23,f:'mono',col:'ink2'}),appear(0,.4+j*.3))});
    return s+G(L(600,189,600,300,{sw:3,col:'orange',dash:true})+mid(600,359,"Halfway",{col:'orange-ink'}),appear(1))+
     G(circ(600,298,13,{col:'orange'}),{s:1,m:1,mx:-400,md:1})+
     link(573,248,221,248,{s:1,d:.64,col:'green'})+
     note("Even last bit  →  M",appear(1,1.22));
  }
});

scene({
  cont: true, id: "order", act: 1, title: "Only one tree keeps the small piece",
  steps: [
    "Now finish the first tree. The rounded M cancels against negative M, and the sum comes out as 0.",
    "In the other tree, the large numbers cancel before the small one comes in, so the sum is 1, even though every addition followed the same rounding rule."
  ],
  svg() {
    return titlePair()+tree(0,true)+tree(1,true)+note("Same local values, different sums",appear(1,1.7));
  }
});

scene({
  cont: true, id: "update", act: 2, title: "The first difference reaches a weight",
  steps: [
    "Now follow that sum into a plain gradient step. The weight starts at 5, and the step subtracts the sum times a learning rate of 0.25.",
    "One run leaves the weight at 5 and the other moves it to 4.75. So the runs first parted in the reduction, well after loading had succeeded."
  ],
  svg() {
    return titlePair()+routes.map((r,i)=>{
     const x=310+i*580;
     return G(B(x-72,385,144,73,String(r.sum),{k:i?'green':'orange',size:38}),{m:0,my:-291,md:.12})+
     G(result(i,222),appear(0,.65+.22*i));
    }).join('')+note("Weight − learning rate × sum",appear(0,.64));
  }
});

scene({
  cont: true, id: "isolate", act: 2, title: "Replay the first operation that disagrees",
  steps: [
    "To prove the order is the cause, save the local pieces and replay both orders with the same arithmetic. If the difference follows the order, you've found the cause in this example.",
    "On a real job, read the reduction plan the communication library chose. And if the local gradients already differ, the cause is earlier, in the inputs, the random draws or the kernels."
  ],
  svg() {
    const tests=["State","Inputs","Local gradients","Sum","Update"];
    let s=lineTitle("Where did the runs first disagree?",appear());
    tests.forEach((v,j)=>{
     const x=155+j*222;
     s+=G(B(x-95,151,190,72,v,{k:j<3?'green':j===3?'orange':'card',size:21})+
       (j<3?badge(x,270,17,'ok'):mid(x,281,j===3?'≠':'…',{size:38,col:'orange-ink'})),appear(0,j*.16));
     if(j)s+=link(x-124,187,x-99,187,{s:0,d:.12*j});
    });
    return s+G(B(298,352,604,75,"Replay the two reduction trees",{k:'blue',size:26})+
     link(821,300,782,344),appear(0,1.1))+note("If local values differ, look earlier",appear(1));
  }
});

scene({
  id: "answer", act: 3, title: "The checkpoint matched, but the sum didn't",
  steps: [
    "Both runs loaded identical state, and the first place they disagreed was the sum, 0 on the original machines and 1 on the new ones.",
    "That's because a checkpoint restores the state but says nothing about the order of the arithmetic. The new machines added the same values in another order, and rounding after each addition changed the update."
  ],
  svg() {
    return lineTitle("One checkpoint  ·  two sums",appear())+
     routes.map((r,i)=>G(B(137,148+i*130,232,76,names[i],{k:'blue',size:23})+link(377,186+i*130,476,186+i*130)+
     B(486,148+i*130,217,76,"Sum  "+r.sum,{k:'card',size:24})+link(712,186+i*130,804,186+i*130)+
     B(815,148+i*130,239,76,"Weight  "+r.weight,{k:i?'green':'orange',size:26}),appear(0,i*.34))).join('')+
     note("State restored  ·  order changed",appear(1));
  }
});

if(routes[0].sum!==0||routes[1].sum!==unit||Math.fround(M+unit)!==M)throw Error('binary32');
const expected=[[[]],[[],[]],[[gradient.length],[]],[[],[]],[[2,precisionBits,2],[unit]],[[routes[0].sum],[routes[1].sum]],[[w0,lr],routes.map(r=>r.weight)],[[],[]],[routes.map(r=>r.sum),[]]];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

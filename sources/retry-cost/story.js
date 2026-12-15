/* ---------- the story ---------- */
const ACTS = ["The bill", "A trace", "Incident response", "Answer"], RAIL = ["Costs", "Timing", "Recovery", "Answer"];
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
// Illustrative trace. Requests keep a stable ID. A started attempt is always billed.
// A timeout abandons the response, with no cancellation. The retry goes to the old queue.
const ids=['A','B','C','D','E','F'], count=ids.length, rollout=count/2;
const queueOld=20,queueNew=80,compute=50,timeout=100,credit=1,limit=150;
const oldTime=queueOld+compute,newTime=queueNew+compute;
const trace=ids.map((id,i)=>{
  const isNew=i>=count-rollout,first=isNew?newTime:oldTime,retry=first>timeout;
  const latency=retry?timeout+oldTime:first;
  return {id,isNew,first,retry,latency,onTime:latency<=limit};
});
const focus=trace.findIndex(t=>t.retry), sample=trace[focus];
const overlap=Math.max(0, Math.min(sample.first,sample.latency)-timeout);
const retries=trace.filter(t=>t.retry).length, totalCost=(count+retries)*credit, targetCount=trace.filter(t=>t.onTime).length;
const costPerReply=totalCost/count,costPerTarget=totalCost/targetCount, premium=Math.round(100*(costPerReply/credit-1));
const ms=v=>v+" ms",amount=v=>v+" credits",slot=i=>165+i*173;
const header=(s,o={})=>mid(600,95,s,{size:32,w:730,...o});
function ticket(i,y=183,k='blue'){
 const x=slot(i);
 return B(x-65,y-37,130,74,trace[i].id,{k,size:28,r:12})+
    circ(x-65,y,7,{col:'paper'})+circ(x+65,y,7,{col:'paper'});
}
function idRow(opts={}){
 return trace.map((v,i)=>G(ticket(i),{...opts,d:(opts.d||0)+i*.064})).join('');
}
const coin=(x,y,k)=>circ(x,y,27,{col:k+'-soft'})+circ(x,y,21,{col:k})+
 mid(x,y+8,''+credit,{f:'mono',col:'paper',size:23});
function attempts(includeRetry=true){
 return trace.map((v,i)=>coin(slot(i),285,'blue')+(includeRetry&&v.retry?coin(slot(i),365,'orange'):'')).join('');
}
function charge(n,price,color){
 return B(182,271+n*115,262,89,n?"During rollout":"Before rollout",{k:color,size:24})+
  AR(450,316+n*115,523,316+n*115,{sw:3,col:color,fx:''})+
  B(531,271+n*115,470,89,count+" replies  ·  "+amount(price),{k:color,size:27});
}
const tx=v=>196+5.1*v;
function axis(){
 let s=L(tx(0),434,tx(180),434,{col:'line2',sw:3});
 for(let v=0;v<=180;v+=10){
   s+=L(tx(v),429,tx(v),v%30?441:449,{col:'ink3',sw:1.8});
   if(v%30===0)s+=mid(tx(v),479,ms(v),{size:18,col:'ink2'});
 }
 return s;
}
function traceTag(){
 return G(ticket(focus),{m:0,mx:112-slot(focus),my:93-183,md:.18});
}
const pinned=()=>B(47,56,130,74,sample.id,{k:'blue',size:28,r:12})+
  circ(47,93,7,{col:'paper'})+circ(177,93,7,{col:'paper'});
const segment=(lane,a,b,txt,k,o={})=>B(tx(a)+1,169+lane*141,tx(b)-tx(a)-2,70,txt,{r:8,size:22,k,...o});
function topLane(complete=true){
 return mid(109,212,"New",{size:25})+
 segment(0,0,queueNew,"Queue · "+ms(queueNew),'orange')+
 (complete?segment(0,queueNew,newTime,"Model · "+ms(compute),'blue'):'');
}
const cut=()=>L(tx(timeout),136,tx(timeout),164,{col:'red',sw:3,dash:true})+L(tx(timeout),243,tx(timeout),406,{col:'red',sw:3,dash:true})+circ(tx(timeout),168,6,{col:'red'})+
 mid(tx(timeout),116,"Timeout · "+ms(timeout),{col:'red-ink',size:24});
const bottomLane=()=>mid(108,353,"Retry",{size:25})+
 segment(1,timeout,timeout+queueOld,ms(queueOld),'orange')+
 segment(1,timeout+queueOld,sample.latency,"Model · "+ms(compute),'green');
const bracket=()=>L(tx(timeout),261,tx(newTime),261,{sw:4,col:'red'})+
 L(tx(timeout),252,tx(timeout),271,{sw:4,col:'red'})+L(tx(newTime),252,tx(newTime),271,{sw:4,col:'red'})+
 mid(tx(timeout+overlap/2),293,ms(overlap),{size:22,col:'red-ink'});
function releaseGroup(useNew){
 const x=useNew?621:76,k=useNew?'orange':'blue';
 let html=B(x,137,501,261,'',{k:'panel',r:20})+
 mid(x+250,184,useNew?"New release first":"Old release first",{size:26,col:k+'-ink'});
 trace.filter(r=>r.isNew===useNew).forEach((v,i)=>{
   const left=x+33+i*149;
   html+=B(left,211,136,102,v.id,{size:26,k,sub:ms(v.latency),ss:21,r:13});
 });
 return html+mid(x+250,364,"Queue · "+ms(useNew?queueNew:queueOld),{size:24});
}
function totals(strict=false){
 const n=strict?targetCount:count;
 const cost=strict?costPerTarget:costPerReply;
 let s=mid(600,94,amount(totalCost)+'   ÷   '+n+(strict?" timely replies":" replies"),{size:30});
 trace.forEach((v,i)=>{
  let x=slot(i),good=!strict||v.onTime;
  s+=B(x-74,158,148,98,v.id,{k:good?'green':'panel',size:28,sub:ms(v.latency),ss:20});
  s+=good?CK(x,291,28,'green',{sw:5}):XX(x,291,26,'red',{sw:5});
 });
 return s+B(292,350,616,110,amount(cost),{size:39,k:strict?'orange':'blue',sub:strict?"Per timely reply":"Per reply",ss:24});
}
const notices=()=>header("First attempt · release in the trace")+idRow();
function receipts(after){
 return trace.map((v,i)=>B(slot(i)-65,270,130,66,!after&&v.isNew?"New":"Old",{k:!after&&v.isNew?'orange':'blue',size:23})).join('');
}

scene({
  id: "start", act: 0, title: "Why did each reply cost more when every request succeeded?",
  steps: [
    "Why did each reply cost more when every request succeeded?"
  ],
  svg() {
    return T(78,212,["Why did each reply cost more", "when every request succeeded?"],{f:'disp',size:62,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "bill", act: 0, title: "The same six requests cost more",
  steps: [
    "A service that answers questions about documents is billed in credits. A test window of 6 requests keeps every charge checkable: each gets a reply, and the bill is 6 credits.",
    "During the rollout, the same inputs are replayed at the same times. All 6 succeed again, yet the bill reads 9 credits: 3 more."
  ],
  svg() {
    let s=header("Same arrivals · same inputs",{s:0})+idRow({s:0,fx:'pop',d:.25});
    return s+G(charge(0,count*credit,'blue'),{s:0,d:.85,fx:'rise'})+
     G(charge(1,totalCost,'orange'),{s:1,fx:'rise'})+
     mid(600,533,'+'+amount(totalCost-count*credit),{s:1,d:.58,size:31,col:'orange-ink'});
  }
});

scene({
  cont: true, id: "attempts", act: 0, title: "One request can trigger more than one attempt",
  steps: [
    "In this example each attempt costs 1 credit as soon as it starts. Give each user request a stable ID. Keep it on every retry.",
    "Group the bill by that ID. Requests D, E and F each have a second attempt. Now we can account for all 9 charges."
  ],
  svg() {
    let s=idRow()+header("One charge per attempt",{s:0,fx:'rise'});
    trace.forEach((v,i)=>{
     let x=slot(i);
     s+=G(coin(x,285,'blue'),{s:0,d:.24+i*.08,fx:'pop'});
     if(v.retry)s+=G(L(x,314,x,337,{col:'orange',sw:3})+coin(x,365,'orange'),{s:1,d:(i-focus)*.12,fx:'pop'});
    });
    return s+mid(600,486,count+' + '+retries+' = '+amount(totalCost),{s:1,d:.81,size:34});
  }
});

scene({
  cont: true, id: "trace", act: 1, title: "A trace shows where request D waited",
  steps: [
    "Follow request D into its trace. A trace connects the timed operations for one request. Here the new release waits 80 milliseconds in a queue.",
    "The model then runs for 50 milliseconds. The first attempt finishes at 130 milliseconds. The client has already stopped waiting for it."
  ],
  svg() {
    return traceTag()+G(axis()+topLane(false),{s:0,d:.9,fx:'rise'})+
     header("One request · first attempt",{s:0,d:.98})+
     segment(0,queueNew,newTime,"Model · "+ms(compute),'blue',{s:1,fx:'grow-x'})+
     mid(tx(newTime),280,ms(newTime),{size:26,col:'orange-ink',s:1,d:.55,fx:'rise'})+
     mid(600,523,ms(queueNew)+' + '+ms(compute)+' = '+ms(newTime),{s:1,d:.83,size:28});
  }
});

scene({
  cont: true, id: "deadline", act: 1, title: "A timeout can leave the first attempt running",
  steps: [
    "The client gives that attempt 100 milliseconds. At the deadline it retries on the old release. The original work keeps running here.",
    "The old release queues for 20 milliseconds and computes for 50. The retry returns at 170 milliseconds. The client ignores the late result from the first attempt.",
    "Both attempts ran together for 30 milliseconds. Adding their full durations would double count that overlap."
  ],
  svg() {
    return pinned()+axis()+topLane()+G(cut(),{s:0,d:.27})+
     G(bottomLane(),{s:1,fx:'grow-x'})+
     G(XX(tx(newTime),204,26,'red',{sw:5}),{s:1,d:.64})+
     G(CK(tx(sample.latency)+13,345,26,'green',{sw:5}),{s:1,d:.9})+
     mid(600,534,ms(timeout)+' + '+ms(oldTime)+' = '+ms(sample.latency),{s:1,d:.5,x:2,size:27})+
     G(bracket(),{s:2,d:.22,fx:'rise'})+
     mid(600,535,ms(newTime)+' + '+ms(oldTime)+' − '+ms(overlap)+' = '+ms(sample.latency),{s:2,d:.68,size:27});
  }
});

scene({
  cont: true, id: "split", act: 1, title: "The release tag separates the two queues",
  steps: [
    "Does the same pattern appear elsewhere? Group by the release that received the first attempt. The 3 requests sent to the old release finish in 70 milliseconds each.",
    "The other 3 start on the new release. All need a retry. Model time is the same in both groups, so check the queue change first."
  ],
  svg() {
    return G(pinned()+axis()+topLane()+cut()+bottomLane()+bracket(),{x:0,xd:.48,m:0,my:-36})+
     header("Group by first release",{s:0,d:.64})+
     G(releaseGroup(false),{s:0,d:.89,fx:'rise'})+G(releaseGroup(true),{s:1,fx:'rise'})+
     mid(600,483,"Model time on either release · "+ms(compute),{s:1,d:.65,size:28,col:'blue-ink'});
  }
});

scene({
  cont: true, id: "unit", act: 2, title: "Count one reply per request and charge all attempts",
  steps: [
    "The 9 charges bought 6 replies. Each reply cost 1.5 credits on average, up 50 percent from the original run.",
    "Now require a reply within 150 milliseconds. Only 3 qualify. The same bill works out to 3 credits per timely reply."
  ],
  svg() {
    return G(releaseGroup(false)+releaseGroup(true),{x:0,xd:.34,m:0,my:-17})+
     G(totals(),{s:0,d:.67,fx:'rise',x:1})+
     mid(600,522,'+'+premium+'%',{s:0,d:1,x:1,size:35,col:'orange-ink'})+
     G(totals(true),{s:1,d:.35})+mid(600,521,"Reply deadline · "+ms(limit),{s:1,size:28,col:'orange-ink'});
  }
});

scene({
  cont: true, id: "mitigate", act: 2, title: "Stop new exposure and verify the route",
  steps: [
    "The on-call engineer pauses the rollout and routes new requests to the old release. Check the release recorded on each reply before trusting the switch.",
    "Replay the same 6 inputs at the same arrival times. All 6 now meet the target, with no retries. The bill returns to 6 credits."
  ],
  svg() {
    return G(totals(true),{x:0,xd:.43})+G(notices(),{s:0,d:.69})+
     G(receipts(false),{s:0,d:.74,x:1})+G(receipts(true),{s:1,d:.21})+
     mid(600,418,"Pause rollout · route to old release",{s:0,d:.93,x:1,size:27,col:'orange-ink'})+
     G(trace.map((v,i)=>mid(slot(i),395,ms(oldTime),{size:22,col:'green-ink'})).join(''),{s:1,d:.62,fx:'rise'})+
     mid(600,495,count+' / '+count+" on time · "+amount(count*credit),{s:1,d:1,size:32});
  }
});

scene({
  cont: true, id: "isolate", act: 2, title: "A controlled replay tests the queue change",
  steps: [
    "A rollback changes a whole release. To isolate the cause in a test, keep the new model path and change only its queue delay from 80 to 20 milliseconds.",
    "The first attempt now takes 70 milliseconds and no retry fires. Save the synthetic arrival pattern and test both retry count and cost on future releases."
  ],
  svg() {
    return G(notices()+receipts(true),{x:0,xd:.28,m:0,my:-40})+
     mid(346,99,"Same model · vary the queue",{s:0,d:.57,size:28})+
     G(axis()+topLane()+cut(),{s:0,d:.82})+
     mid(109,353,"Test",{s:0,d:1})+
     segment(1,0,queueOld,ms(queueOld),'orange',{s:0,d:1.18,fx:'grow-x'})+
     segment(1,queueOld,oldTime,"Model · "+ms(compute),'blue',{s:1,fx:'grow-x'})+
     G(CK(tx(oldTime)+25,345,25,'green',{sw:5}),{s:1,d:.75})+
     mid(600,532,ms(oldTime)+' < '+ms(timeout)+'   ·   '+"No retry",{s:1,d:1,size:28,col:'green-ink'});
  }
});

scene({
  id: "answer", act: 3, title: "Successful replies hid paid retries",
  steps: [
    "Line up request IDs, attempt times and release tags in one window, and count every billed attempt against its reply.",
    "So the 9 charges bought 6 replies. Every user got an answer, but each request whose first attempt crossed the timeout was paid for twice."
  ],
  svg() {
    return header("One request ID per reply",{s:0})+idRow({s:0,fx:'rise'})+
     G(attempts(),{s:0,d:.8,fx:'pop'})+
     mid(600,465,totalCost+' ÷ '+count+' = '+amount(costPerReply),{s:1,size:33})+
     mid(600,523,"Request ID  ·  attempt time  ·  release",{s:0,d:1.2,size:24,col:'ink2'});
  }
});

const expected=[[[]],[[count,count*credit],[count,totalCost,totalCost-count*credit]],[[credit],[totalCost]],[[queueNew],[compute,newTime]],[[timeout],[queueOld,compute,sample.latency],[overlap]],[[count-rollout,oldTime],[rollout]],[[totalCost,count,costPerReply,premium],[limit,targetCount,costPerTarget]],[[],[count,count,count*credit]],[[queueNew,queueOld],[oldTime]],[[],[totalCost,count]]];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

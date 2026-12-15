/* ---------- the story ---------- */
const ACTS = ["Example requests", "Two latency targets", "Cost and capacity", "Answer"], RAIL = ["Requests", "Latency", "Cost", "Answer"];
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
// Synthetic service trace. Completion times and costs belong to this example only.
const countR=20, seconds=10, spend=8, waitTime=240, prompt0=100, stride=15, nth=5, fast=40, slow=65, tFirst=500, tLater=50;
const makeTrace=q=>Array.from({length:countR},(_,i)=>({i:i+1,first:q+prompt0+i*stride,later:(i+1)%nth?fast:slow}));
const a=makeTrace(waitTime),z=makeTrace(0);
const pass=(v,k)=>k===0?v.first<=tFirst:k===1?v.later<=tLater:v.first<=tFirst&&v.later<=tLater;
const score=(r,k=2)=>r.filter(v=>pass(v,k)).length;
const hits=score(a),ceilHits=score(z),unit=n=>+(spend/n).toFixed(2);
const limit=4,room=12,small=3,big=2*small,slots=b=>Math.min(limit,Math.floor(room/b));
const ms=t=>t+" ms",tickets=()=>B(69,72,248,64,"Window · "+seconds+" s",{size:24,k:'blue',r:31})+
 B(887,72,246,64,spend+" credits",{size:24,k:'orange',r:31});
const title=v=>mid(600,115,v,{size:28});
function card(i){
 const x=118+98*(i%10),y=191+131*Math.floor(i/10);
 return B(x,y,84,102,'',{k:'card'})+L(x+16,y+64,x+66,y+64,{sw:4,col:'line2'})+L(x+16,y+78,x+48,y+78,{sw:4,col:'line2'})+
   mid(x+42,y+41,'#'+(i+1),{size:24,col:'blue-ink'});
}
const firstBar=(r,o={})=>G(mid(151,208,'#'+r.i,{size:31})+
 B(230,164,waitTime*1.6,72,"Queue · "+ms(waitTime),{k:'orange',size:22})+
 B(230+waitTime*1.6,164,(r.first-waitTime)*1.6,72,ms(r.first-waitTime),{k:'blue',size:23})+
 L(230+tFirst*1.6,149,230+tFirst*1.6,261,{col:'ink',sw:3,dash:true})+
 mid(230+tFirst*1.6,291,ms(tFirst),{size:23})+mid(230+r.first*1.6,274,ms(r.first),{col:'green-ink',size:24}),o);
function stream(r){
  const spacing=2.4*r.later;
  let out=mid(600,335,"Mean per later token ≤ "+ms(tLater),{size:25});
  for(let i=0;i<5;i++)out+=B(170+spacing*i,375,59,53,''+(i+1),{k:i?r.later>tLater?'orange':'green':'blue',size:21})+
   (i?L(137+spacing*i,398,163+spacing*i,398,{sw:4,col:'line2'}):'');
  return out+B(909,372,184,59,ms(r.later),{k:r.later>tLater?'red':'green',size:25})+
    mid(600,505,r.later>tLater?"Slow stream":"Both targets met",{size:28,col:r.later>tLater?'red-ink':'green-ink'});
}
const gridX=i=>224+(i-1)*41.8;
function ids(){return a.map(v=>mid(gridX(v.i),188,''+v.i,{size:18,col:'ink2'})).join('')}
function row(r,k){
 let out='',y=242+89*k;
 out+=mid(114,y+6,["First token","Later tokens","Both"][k],{size:20});
 r.forEach(v=>{
   let yes=pass(v,k),x=gridX(v.i),color=k===2?'green':'blue';
   out+=B(x-18,y-24,36,48,'',{r:7,k:yes?color:'panel'})+(yes?CK(x,y,15,color):XX(x,y,11,'red'));
 });
 return out+mid(1102,y+10,''+score(r,k),{size:31,col:k===2?'green-ink':'ink'});
}
const sumline=(n)=>mid(600,522,n+' / '+countR+" pass",{size:30,col:'green-ink'});
function allocation(b){
  let s='';
  for(let i=0;i<room;i++){
    const id=Math.floor(i/b),x=133+78*i;
    s+=B(x,276,74,77,'#'+(id+1),{k:id%2?'green':'blue',r:7,size:22});
    if(i%b===0)s+=L(x,369,x+78*b-5,369,{col:id%2?'green':'blue',sw:5});
  }
  return s+mid(600,423,room+' ÷ '+b+' = '+slots(b)+" active requests",{size:32});
}

scene({
  id: "start", act: 0, title: "How many requests meet both latency targets on this budget?",
  steps: [
    "How many requests meet both latency targets on this budget?"
  ],
  svg() {
    return T(78,212,["How many requests meet both", "latency targets on this budget?"],{f:'disp',size:62,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "window", act: 0, title: "Start with a fixed bill and a fixed window",
  steps: [
    "A service turns those two waits into targets: a limit on the time to the first token, and on the average gap between later tokens. A reply is good only if it meets both.",
    "Goodput is counted over a window of time and the bill for it. In one simulated window, an assistant completes 20 different requests in 10 seconds, and the window costs 8 credits, idle time and retries included.",
    "Every request returns an answer. At 2 completions a second, how many of them meet both targets?"
  ],
  svg() {
    let s=G(title("Two targets per reply")+
      B(150,225,420,130,"First token",{sub:"Wait from arrival",k:'blue',size:31,ss:22})+
      B(630,225,420,130,"Later tokens",{sub:"Mean gap",k:'blue',size:31,ss:22})+
      mid(600,450,"Good reply  =  both met",{size:32,col:'green-ink'}),{s:0,x:1,fx:'rise'});
    s+=G(tickets(),{s:1})+G(title(countR+" completed"),{s:1,fx:'rise'});
    for(let i=0;i<countR;i++)s+=G(card(i),{s:1,d:.16+.065*i,fx:'pop'});
    return s+mid(600,510,countR+' ÷ '+seconds+' = '+countR/seconds+" requests / s",{s:2,fx:'rise',size:31});
  }
});

scene({
  cont: true, id: "first", act: 1, title: "The queue consumes the first-token budget",
  steps: [
    "Take the first reply. It waits 240 milliseconds in a queue. Processing the prompt and producing the first token takes another 100 milliseconds.",
    "The user waits 340 milliseconds in all. Our first target allows up to 500 milliseconds from arrival to the first token."
  ],
  svg() {
    return tickets()+G(card(0),{m:0,my:-35,mx:-16,x:0,xd:.5})+G(title("Time to first token"),{s:0})+
      G(firstBar(a[0]),{s:0,d:.7,fx:'grow-x'})+mid(600,369,ms(waitTime)+' + '+ms(prompt0)+' = '+ms(a[0].first),{s:1,fx:'rise',size:32})+
      B(397,434,406,65,ms(a[0].first)+' ≤ '+ms(tFirst),{s:1,d:.45,k:'green',size:26,fx:'pop'});
  }
});

scene({
  cont: true, id: "later", act: 1, title: "A quick start can still lead to a slow reply",
  steps: [
    "After that first token, measure the average time per remaining token. Our second target is at most 50 milliseconds. This reply averages 40.",
    "Now look at request 5. Its first token arrives in 400 milliseconds, but later tokens average 65. It misses the second target."
  ],
  svg() {
    return tickets()+G(title("Time to first token"),{x:1})+firstBar(a[0],{x:1})+
     G(stream(a[0]),{s:0,x:1,d:.45,fx:'rise'})+firstBar(a[nth-1],{s:1,fx:'grow-x'})+
     G(stream(a[nth-1]),{s:1,d:.7,fx:'rise'});
  }
});

scene({
  cont: true, id: "intersection", act: 1, title: "Both tests must pass on the same request",
  steps: [
    "Line up all 20 replies. Each successive prompt adds 15 milliseconds before its first token. With the same queue delay, 11 pass the first test.",
    "Every fifth reply streams too slowly. That leaves 16 passing the second test.",
    "Match the two rows by request. Only 9 pass both. The smaller of the two totals would still overcount."
  ],
  svg() {
    return tickets()+G(title("By request ID"),{s:0})+
     G(ids(),{s:0,d:.22})+G(row(a,0),{s:0,d:.5,fx:'grow-x'})+G(row(a,1),{s:1,fx:'grow-x'})+
     G(row(a,2),{s:2,fx:'rise'})+G(sumline(hits),{s:2,d:.7,fx:'pop'});
  }
});

scene({
  cont: true, id: "cost", act: 2, title: "The entire bill is spread over 9 passing requests",
  steps: [
    "Those 9 passing replies over 10 seconds give a goodput of 0.9 requests a second.",
    "Spread all 8 credits across them. Each passing reply costs about 0.89 credits. Dividing by every completion would give just 0.4."
  ],
  svg() {
    return tickets()+G(ids()+row(a,0)+row(a,1),{x:0,xd:.54})+
     G(row(a,2),{m:0,my:-195,md:.53})+mid(600,327,hits+' ÷ '+seconds+' = '+hits/seconds+" passing requests / s",{s:0,d:1.2,size:31,col:'green-ink'})+
     G(B(103,388,450,120,spend+' ÷ '+countR+' = '+unit(countR),{sub:"Per completion",size:31,ss:22})+
     B(646,388,450,120,spend+' ÷ '+hits+' ≈ '+unit(hits),{sub:"Per passing request",k:'green',size:31,ss:22}),{s:1,fx:'rise'});
  }
});

scene({
  cont: true, id: "queue", act: 2, title: "Removing the queue still leaves four slow streams",
  steps: [
    "Keep the same bill and replies. Remove only the queue delay. Even the slowest first token now arrives in 385 milliseconds.",
    "The slow streams remain. At most 16 replies pass, so the cost falls to 0.5 credits per passing request."
  ],
  svg() {
    return tickets()+G(title("Queue · "+ms(waitTime)+' → '+ms(0)),{s:0})+
     G(ids()+row(a,1),{s:0,d:.3})+G(row(a,0),{x:0,xd:.86})+G(row(z,0),{s:0,d:1,fx:'grow-x'})+
     mid(600,499,"Latest first token · "+ms(z[countR-1].first),{s:0,x:1,d:1.5,size:29})+
     G(row(z,2),{s:1,fx:'rise'})+mid(600,516,spend+' ÷ '+ceilHits+' = '+unit(ceilHits)+" credits",{s:1,d:.45,size:31,col:'green-ink'});
  }
});

scene({
  cont: true, id: "cache", act: 2, title: "Longer prompts can leave fewer slots for active requests",
  steps: [
    "Can we keep the queue empty? Imagine a separate capacity check on the same service. The cache has 12 blocks. Each active request reserves 3 to hold its keys and values.",
    "With a batch limit of 4, all 4 fit. Double the reservation for longer prompts and only 2 fit. The others have to wait.",
    "Replay the arrival times to measure that wait. Capacity alone cannot tell us its duration."
  ],
  svg() {
    return tickets()+G(title("KV cache"),{s:0})+
     mid(600,213,room+" blocks · batch limit "+limit,{s:0,fx:'rise',size:25})+
     G(allocation(small),{s:0,x:1,d:.5,fx:'grow-x'})+G(allocation(big),{s:1,d:.85,fx:'grow-x'})+
     mid(600,512,"Replay arrivals to measure the queue",{s:2,fx:'rise',size:28,col:'orange-ink'});
  }
});

scene({
  id: "answer", act: 3, title: "Count the replies that meet both targets",
  steps: [
    "The original budget bought 9 replies that met both targets. A quick first token alone would have counted 11.",
    "Divide the full bill by those 9, not by all 20: about 0.89 credits for each reply that meets both targets."
  ],
  svg() {
    return tickets()+title("Original queue")+G(ids()+row(a,0)+row(a,1),{s:0,fx:'rise'})+
     G(row(a,2),{s:0,d:.65,fx:'rise'})+mid(600,517,spend+' ÷ '+hits+' ≈ '+unit(hits)+" credits per pass",{s:1,fx:'pop',size:29,col:'green-ink'});
  }
});

const expected=[[[]],[[],[countR,seconds,spend],[countR/seconds]],[[waitTime,prompt0],[a[0].first,tFirst]],[[tLater,fast],[nth,a[nth-1].first,slow]],[[countR,stride,score(a,0)],[score(a,1)],[hits]],[[hits,seconds,hits/seconds],[spend,unit(hits),unit(countR)]],[[z[countR-1].first],[ceilHits,unit(ceilHits)]],[[room,small],[limit,slots(small),slots(big)],[]],[[hits,score(a,0)],[hits,countR,unit(hits)]]];
if(SCENES[0].title.includes('预算'))expected[1][1]=[seconds,countR,spend];
if(SCENES[0].title.includes('预算'))expected[7][1]=[limit,slots(big)];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

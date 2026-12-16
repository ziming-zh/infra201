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
const ACTS=["Baseline","Trace","Bottleneck","Replay"], RAIL=ACTS.slice();

// Decimal GB / ms = TB/s. The synthetic operation and CPU work fork after the serial part.
const n=100, pct=95, rank=Math.ceil(n*pct/100), wait=30, rest=50, host=12, slow=20, gap=12;
const ops=360, bytes=36, bandwidth=2, peak=100, half=2, reduced=bytes/half, rate=bytes/slow;
const intensity=ops/bytes, knee=peak/bandwidth, achieved=ops/slow, useBW=Math.round(100*rate/bandwidth);
const quick=reduced/rate, saveK=slow-quick, prefix=wait+rest, hidden=host-quick;
const arrivals=seq(n).map(i=>i<rank-1?wait-20:i===n-1?wait+40:wait);
const samples=(gpu,noise=0)=>arrivals.map(q=>q+noise+rest+Math.max(host,gpu)).sort((a,b)=>a-b);
const p95=(gpu,noise)=>samples(gpu,noise)[rank-1], before=p95(slow),after=p95(quick),gain=before-after;
const pctSaved=Math.round(gain/before*100), repeats=[-1,0,1], pretty=gpu=>repeats.map(j=>p95(gpu,j)).join('    ·    ');
const pLabel='P'+pct+'   ·   TTFT',base=()=>topLine(pLabel+'     '+ms(before));
const dots=(o={})=>seq(n).map(i=>circ(110+40*(i%20),163+51*Math.floor(i/20),11,{col:i===rank-1?'orange':i<rank-1?'blue':'line2',...o,d:o.s!=null?i*.008:0})).join('');
function strip(y,gpu,tag,o={}){
 const u=8.7,x=155,a=x+wait*u,b=a+rest*u,end=b+Math.max(gpu,host)*u;
 return G(txt(87,y+5,tag,{size:23})+tile((x+a)/2,y,wait*u-5,68,"Queue"+'  '+wait,'card')+
   tile((a+b)/2,y,rest*u-5,68,"Other work"+'  '+rest,'blue')+
   B(b,y-37,gpu*u,35,'GPU '+gpu,{k:gpu===quick?'green':'orange',size:18,r:6})+
   B(b,y+3,host*u,35,'CPU '+host,{k:'card',size:18,r:6})+
   L(end+3,y-54,end+3,y+54,{col:'ink',sw:3})+txt(end+68,y+7,ms(prefix+Math.max(gpu,host)),{size:24}),o)
}
const trace=()=>strip(185,slow,"Before");
const focus=()=>tile(600,225,390,86,'GPU    ·    '+ms(slow),'orange',{size:34});
const traffic=()=>txt(600,337,ops+' GFLOP     ÷     '+bytes+' GB     =     '+intensity+' FLOP/B',{size:34});
function race(y,t,o={},parallel=host){
 const scale=31,left=355,finish=left+Math.max(parallel,t)*scale;
 return G(txt(183,y-14,t===quick?"After":"Before",{size:26})+
   txt(183,y+26,'+'+ms(prefix),{size:21,col:'ink2'})+
   B(left,y-53,t*scale,47,'GPU  ·  '+ms(t),{size:23,k:t===quick?'green':'orange',r:8})+
   B(left,y+6,parallel*scale,47,'CPU  ·  '+ms(parallel),{size:23,k:'blue',r:8})+
   L(finish+4,y-62,finish+4,y+62,{sw:3,col:'ink'})+
   txt(finish+88,y+9,ms(prefix+Math.max(parallel,t)),{size:30}),o)
}
const held=slow, tied=prefix+Math.max(held,quick);
const both=()=>race(190,slow)+race(366,quick);


scene({
  id: "start", act: 0, title: "Did a faster GPU kernel get the first token out sooner?",
  steps: [
    "Did a faster GPU kernel get the first token out sooner?"
  ],
  svg() {
    return T(80,204,["Did a faster GPU kernel", "get the first token out sooner?"],{f:'disp',size:60,lh:1.22,w:760,...rise()})+
      T(81,365,"Infra 201 · serving  /  simulated case",{f:'mono',size:21,col:'ink3',s:0,d:.28})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
  }
});

scene({
  id: "baseline", act: 0, title: "Time the first token at the client",
  steps: [
    "The user feels the wait at the client, so that's where to time it. Start a clock when a request is sent and stop it when the first token arrives, so that queueing and prompt processing count too.",
    "To compare fairly, replay the same 100 simulated requests on both versions. Everything else stays the same, from the hardware and model to the prompts, output lengths and arrival times, and both versions are warmed up first.",
    "A faster first token can still leave the rest of the reply slow, so also track the average gap between the later tokens, reply by reply."
  ],
  svg() {
    return topLine("Matched requests"+'    × '+n,rise(1))+
      G(seq(8).map(i=>B(103+i*36,145,29,51,'',{r:6,k:'blue',s:0,d:.065*i,fx:'rise'})).join('')+
      txt(244,249,"Prompt")+arrow(415,172,758,172,0,.6)+tile(855,171,150,60,"First token",'orange',{size:23}),rise())+
      G(L(103,316,855,316,{sw:4,col:'orange'})+txt(479,375,"Time to first token"+'   ·   TTFT'),rise(0,1))+
      G(seq(3).map(i=>tile(977+59*i,171,42,60,'','green',pop(2,i*.26))).join('')+
      L(855,423,1095,423,{sw:4,col:'green'})+txt(976,475,"Mean gap"+'   ·   TPOT',{size:24}),rise(2));
  }
});

scene({
  cont: true, id: "rank", act: 0, title: "The request at rank 95 takes 100 ms",
  steps: [
    "Now sort the 100 first-token delays from shortest to longest, with one dot for each request.",
    "P95 is the request at position 95, and it takes 100 milliseconds. Trace that request by its ID, and check whether the other slow ones show the same pattern."
  ],
  svg() {
    return topLine("Time to first token"+'   ·   TTFT',{s:0,x:1})+dots({s:0,fx:'pop'})+
      G(base()+arrow(670,446,670,386,1,0,'orange')+txt(1001,374,'#'+rank,{size:32,col:'orange-ink'}),rise(1))+
      foot("Fastest to slowest",0);
  }
});

scene({
  cont: true, id: "timeline", act: 1, title: "Two branches must finish before the reply goes out",
  steps: [
    "Follow that request through the service logs. It waits 30 milliseconds in the queue, then spends another 50 on serial work such as prompt processing and transport.",
    "To line the trace up with this request, mark a range around it. Then PyTorch Profiler ties one tensor operation to a GPU kernel that takes 20 milliseconds.",
    "Meanwhile, Nsight Systems shows the CPU preparing the response in parallel, for 12 milliseconds. The reply can't go out until both branches finish, but they overlap, so adding their times would count that overlap twice."
  ],
  svg() {
    return base()+G(B(155,151,256,68,"Queue"+'  '+wait,{size:27})+B(416,151,430,68,"Other work"+'  '+rest,{k:'blue',size:27}),{s:0,x:2})+
      B(851,148,174,35,'GPU '+slow,{s:1,x:2,k:'orange',size:18,fx:'grow-x',r:6})+G(trace(),{s:2})+
      tile(300,340,322,75,"Request log",'card',rise(0))+
      tile(648,340,328,75,'PyTorch Profiler','orange',rise(1))+
      tile(967,340,272,75,'Nsight Systems','blue',rise(2))+
      foot(wait+' + '+rest+' + max('+slow+', '+host+')  =  '+ms(before),2);
  }
});

scene({
  cont: true, id: "profile", act: 1, title: "The GPU finishes last, so inspect that kernel",
  steps: [
    "Since the GPU branch finishes last, that's the one to look into. Open its kernel in Nsight Compute, and measure how much floating-point work it does and how many bytes it moves to and from device memory.",
    "The simulated counters show 360 billion operations on 36 gigabytes of traffic. That's 10 operations per byte, which is the kernel's arithmetic intensity."
  ],
  svg() {
    return G(trace(),{x:0,xd:.4})+topLine('Nsight Compute',rise(0,.4))+G(focus(),rise(0,.5))+
      G(traffic(),rise(1))+foot("Arithmetic intensity",1);
  }
});

scene({
  cont: true, id: "roof", act: 2, title: "This kernel is close to the memory bandwidth limit",
  steps: [
    "Say that at this precision the GPU tops out at 100 trillion operations a second, and its memory moves at most 2 terabytes a second. Those two ceilings meet at 50 operations per byte.",
    "At 10 operations per byte, the kernel sits on the sloping side, where bandwidth is the limit. It reaches 18 trillion operations a second while using 90 percent of peak bandwidth, so cutting its traffic is the change worth testing.",
    "Other kernels need other fixes. One near the flat ceiling would need a faster compute path instead, and one far below both ceilings is held back by something else, so look at its stalls, dependencies and parallelism before you conclude anything."
  ],
  svg() {
    const x=v=>163+v*10,y=v=>436-v*2.63;
    return topLine('Roofline    ·    '+peak+' TFLOP/s    ÷    '+bandwidth+' TB/s    =    '+knee+' FLOP/B')+
      L(163,117,163,436,{sw:3})+L(163,436,1080,436,{sw:3})+txt(101,137,'TFLOP/s',{size:20})+
      txt(1053,474,'FLOP/B',{size:21})+
      P('M163 436L'+x(knee)+' '+y(peak)+'H1080',{col:'blue',sw:6,fx:'draw',s:0,d:.1})+
      txt(x(knee),471,knee)+txt(105,y(peak)+9,peak)+
      G(circ(x(intensity),y(achieved),11,{col:'orange'})+txt(x(intensity),471,intensity)+txt(105,y(achieved)+9,achieved)+
        txt(526,392,rate+' TB/s   ·   '+useBW+'%',{col:'orange-ink',size:32}),pop(1))+
      txt(895,148,"Compute limit",{...rise(2),col:'blue-ink',size:23})+
      G(circ(849,298,10,{col:'ink3'})+txt(849,345,"Check stalls",{size:25,col:'ink2'}),rise(2,.4));
  }
});

scene({
  cont: true, id: "reuse", act: 2, title: "Reusing data halves traffic in this example",
  steps: [
    "So test one change. The kernel keeps a tile of data on chip and reuses it, which here leaves the operations as they were but cuts the traffic from 36 to 18 gigabytes.",
    "After checking that the output still matches the reference, time the kernel with CUDA events on its stream, and wait for the end event before reading the time. Here the kernel drops from 20 to 10 milliseconds."
  ],
  svg() {
    return topLine("Device memory"+'    ·    '+rate+' TB/s')+
      [bytes,reduced].map((b,i)=>G(txt(179,192+i*149,i?"Reuse":"Before")+
      seq(b/3).map(j=>B(295+j*50,146+i*149,41,76,'',{r:7,k:i?'green':'orange',s:0,fx:'rise',d:.04*j+.6*i})).join('')+
      txt(975,194+i*149,b+' GB'),rise(0,i*.57))).join('')+
      foot('CUDA events    ·    '+change(ms(slow),ms(quick)),1,.3,'green-ink');
  }
});

scene({
  cont: true, id: "join", act: 3, title: "Only 8 of the 10 ms reach the client",
  steps: [
    "Now put the kernel back into the request. Before the change, 80 milliseconds of serial work lead up to the fork, and the GPU finishes last, at 100 milliseconds.",
    "The new kernel takes only 10 milliseconds. But the CPU still needs 12, so now the CPU finishes last, at 92 milliseconds.",
    "The last 2 milliseconds the GPU saved are hidden behind the CPU, so the client gains only 8 milliseconds. And a longer CPU branch could hide the whole gain."
  ],
  svg() {
    const a=355+31*quick,b=355+31*host;
    return topLine("Time to first token"+'   ·   TTFT')+
      race(190,slow,rise())+race(366,quick,rise(1))+
      G(P('M'+a+' 305v-14H'+b+'v14',{sw:4,col:'orange'})+
       txt(b+82,298,'+'+ms(hidden),{size:23,col:'orange-ink'}),rise(2))+
      foot('GPU   −'+ms(saveK)+'        ·        TTFT   −'+ms(gain),2,.55,'green-ink');
  }
});

scene({
  cont: true, id: "ceiling", act: 3, title: "A longer CPU branch hides the entire saving",
  steps: [
    "To see that, change only the CPU work, and suppose it takes 20 milliseconds in both versions. Then the old kernel and the CPU finish together.",
    "The new kernel still takes 10 milliseconds, yet both replies arrive after 100. As long as the CPU time stays the same, no faster GPU can move that finish."
  ],
  svg() {
    return topLine('CPU    ·    '+change(ms(host),ms(held)))+
      race(190,slow,rise(0),held)+race(366,quick,rise(1),held)+
      L(355+31*held+4,251,355+31*held+4,304,{col:'orange',sw:4,dash:true,s:1,d:.45})+
      foot('GPU   −'+ms(saveK)+'        ·        TTFT   '+change(ms(tied),ms(tied)),1,.69,'orange-ink');
  }
});

scene({
  cont: true, id: "replay", act: 3, title: "Recompute the percentile from all requests",
  steps: [
    "Back to the original 12 millisecond CPU branch. With profiling turned off, replay all 100 requests on each version, and sort each one on its own, because the change can reorder the requests.",
    "In this replay, the request at rank 95 moves from 100 to 92 milliseconds. One replay could be luck, so repeat it a few times, shifting the queue times slightly, but the same way for both versions."
  ],
  svg() {
    return topLine(pLabel)+G(race(190,slow,{},held)+race(366,quick,{},held),{x:0,xd:.35})+G(dots(),rise(0,.42))+
      G(txt(1001,238,ms(before),{col:'ink2',size:34})+arrow(1000,264,1000,318,1)+txt(1001,376,ms(after),{col:'green-ink',size:36}),rise(1))+
      foot("Sort each run separately",0);
  }
});

scene({
  cont: true, id: "answer", act: 3, title: "First-token P95 fell by 8 percent on this workload",
  steps: [
    "The middle run goes from 100 to 92 milliseconds, and every simulated pair saves the same 8 milliseconds, even as the queueing varies.",
    "Meanwhile, the gap between later tokens stays at 12 milliseconds at the same percentile, and the outputs match the reference within tolerance. So on this workload, there's evidence that the first token now arrives sooner.",
    "The kernel saved 10 milliseconds, but the user got back only 8, because only time cut from the branch that finishes last reaches the user."
  ],
  svg() {
    return topLine(pLabel)+
      tile(321,206,480,142,pretty(slow)+' ms','card',{sub:"Before",size:33,ss:22,...rise()})+
      tile(880,206,480,142,pretty(quick)+' ms','green',{sub:"After",size:33,ss:22,...rise(0,.38)})+
      txt(600,342,'−'+pctSaved+'%',{col:'green-ink',size:53,s:0,d:.8,count:pctSaved,fmt:'−{}%'})+
      G(tile(340,422,412,68,'TPOT     '+change(ms(gap),ms(gap)),'blue')+
        tile(861,422,461,68,"Output within tolerance",'green'),rise(1))+
      foot("Only the last branch to finish counts",2);
  }
});

// Validate every spoken number in both languages against the model.
(()=>{
  const expected={
    "start":[[]],
    "baseline":[[],[n],[]],
    "rank":[[n],[pct,rank,before]],
    "timeline":[[wait,rest],[slow],[host]],
    "profile":[[],[ops,bytes,intensity]],
    "roof":[[peak,bandwidth,knee],[intensity,achieved,useBW],[]],
    "reuse":[[bytes,reduced],[slow,quick]],
    "join":[[prefix,before],[quick,host,after],[hidden,gain]],
    "ceiling":[[held],[quick,tied]],
    "replay":[[host,n],[rank,before,after]],
    "answer":[[before,after,gain],[gap],[saveK,gain]]
  };
  SCENES.forEach(sc=>sc.steps.forEach((line,i)=>{
    const got=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(got)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+got);
  }));
})();

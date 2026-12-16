/* ---------- the story ---------- */
const ACTS = ["Repeated work", "Paying for setup", "Deployment checks"];
const RAIL = ["Lengths", "Break-even", "Checks"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Fictional, serial cost model. All times in milliseconds. One batch per length per round.
// Compile, warm up and capture independently per static shape, then keep the graphs resident.
const lengths=[64,96,128], capacity=Math.max(...lengths), unit=32, computeUnit=1;
const dispatch=4, launch=2, setupParts=[6,9,3], perToken=1, available=192, horizon=15;
const sum=a=>a.reduce((x,y)=>x+y,0), work=len=>len/unit*computeUnit;
const prep=sum(setupParts);
const plan=(load,graphs,submit)=>{
  const items=load.map(n=>work(n)+submit), cold=graphs.length*prep, round=sum(items);
  return {load,graphs,items,cold,round,mem:sum(graphs)*perToken,elapsed:n=>cold+n*round};
};
const eager=plan(lengths,[],dispatch), exact=plan(lengths,lengths,launch);
const padded=plan(lengths.map(()=>capacity),[capacity],launch);
const ties=(a,b)=>(a.cold-b.cold)/(b.round-a.round);
const pTie=ties(padded,eager), eTie=ties(exact,eager), cross=ties(exact,padded);
const ct=(x,y,t,o={})=>T(x,y,t,{a:"middle",w:620,size:25,...o});
const unitMs=n=>n+" ms";
const mib=n=>n+" MiB";
const mod=(x,y,w,t,k,o={})=>B(x-w/2,y-30,w,60,t,{k,size:24,r:14,...o});
const pos=i=>236+i*364;
function row(i,y,pad=false,o={}) {
  let s="";
  const slots=capacity/unit, active=lengths[i]/unit;
  for(let j=0;j<slots;j++){
    const x=pos(i)+(j-slots/2)*66+4;
    if(j<active)s+=B(x,y-24,58,48,unit,{k:"blue",size:20,r:8});
    else if(pad){
      s+=B(x,y-24,58,48,"",{k:"orange",r:8});
      for(let l=0;l<3;l++)s+=L(x+10+13*l,y+13,x+22+13*l,y-13,{col:'orange',sw:2.5});
    }else s+=B(x,y-24,58,48,"",{k:"ghost",r:8,dash:true});
  }
  return G(s,o);
}
function dataRow(i,y,pad=false,o={}) {
  return G(ct(pos(i),y-52,lengths[i]+" tokens",{size:26})+row(i,y,pad),o);
}
function eagerSum(o={}) {
  return G(B(367,433,466,85,"Eager   ·   "+unitMs(eager.round)+" / round",{size:27,k:"panel"}),o);
}
function callBar(o={}) {
  const full=eager.items[0], now=exact.items[0];
  return G(B(305,443,590,79,lengths[0]+" tokens   ·   "+unitMs(full)+"   →   "+unitMs(now),{size:29,k:"blue"}),o);
}
function runCosts(o={}){
  return G(mod(318,450,446,"Exact   ·   "+unitMs(exact.round)+" / round","blue")+
    mod(882,450,446,"Padded   ·   "+unitMs(padded.round)+" / round","orange"),o);
}
const eq=(p)=>p.cold+" + "+p.round+"n";
function formulas(o={}){
  return G(B(94,397,448,119,eq(exact),{size:33,sub:"Exact",ss:22,k:"blue"})+
    B(658,397,448,119,eq(padded),{size:33,sub:"Padded",ss:22,k:"orange"}),o);
}
function baseline(o={}){
  return G(ct(600,82,"Eager   ·   "+eager.round+"n ms",{size:29,col:'ink2'}),o);
}
function sampleTotal(o={}){
  return G(B(179,464,842,74,"",{k:"panel"})+
    ct(301,510,horizon+" rounds",{size:25})+
    ct(555,510,"Exact   ·   "+unitMs(exact.elapsed(horizon)),{size:25,col:'blue-ink'})+
    ct(863,510,"Padded   ·   "+unitMs(padded.elapsed(horizon)),{size:25,col:'orange-ink'}),o);
}
function pick(o={}){
  return G(B(331,450,538,78,"Padded   ·   "+mib(padded.mem)+"   ·   −"+unitMs(eager.elapsed(horizon)-padded.elapsed(horizon)),{k:"green",size:27}),o);
}

scene({
  id: "start", act: 0, title: "When does graph replay pay off for inputs of different lengths?",
  steps: [
    "When does graph replay pay off for inputs of different lengths?"
  ],
  svg() {
    return T(78,214,["When does graph replay pay off","for inputs of different lengths?"],{f:'disp',size:64,w:750,lh:1.17,s:0,fx:'rise'})+
      T(82,386,"Infra 201 · kernels and numerics",{size:19,f:'mono',col:'ink3',ls:1,s:0,d:.3})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        '<path d="M104 474v24l20-12z" class="c-paper"/>',{s:0,d:.5,act:"play",c:"cta"});
  }
});

scene({
  id: "inputs", act: 0, title: "Every round runs the same three batches",
  steps: [
    "A model server tends to see the same few sequence lengths over and over. So that every sum can be checked by hand, take three lengths, 64, 96 and 128 tokens, and run each of them once per round.",
    "Start with eager execution, which launches one kernel at a time. In a made-up timing model that keeps the sums simple, each batch spends 4 milliseconds dispatching work, plus 1 millisecond of computation for every 32 tokens.",
    "So the three batches take 6, 7 and 8 milliseconds, and since nothing overlaps, a round takes 21 milliseconds."
  ],
  svg() {
    let s="";
    lengths.forEach((n,i)=>{
      s+=dataRow(i,177,false,{s:0,d:.27*i,fx:'rise'});
      s+=ct(pos(i),278,dispatch+" + "+work(n)+" ms",{s:1,d:.4+i*.3,size:26,col:'ink2'});
      s+=mod(pos(i),355,219,unitMs(eager.items[i]),"blue",{s:2,d:.2*i,fx:'pop'});
    });
    return s+ct(600,61,"Dispatch + compute",{s:1,size:23,col:'ink2'})+
      eagerSum({s:2,d:.9,fx:'rise'});
  }
});

scene({
  cont: true, id: "replay", act: 0, title: "Replay reuses a captured sequence of GPU operations",
  steps: [
    "Look at the first batch. The CPU sends the GPU a sequence of operations, one launch at a time, and the dispatch cost adds up over all those launches.",
    "If you capture that sequence as a graph, later calls only copy new data into the same input buffer and launch the whole graph at once. But each graph works only for the one shape it was captured with.",
    "Say copying the data in and launching the graph now cost 2 milliseconds together. Then the first batch drops from 6 milliseconds to 4, not yet counting what the graph cost to set up."
  ],
  svg() {
    let s=dataRow(0,177);
    s+=T(110,296,"Eager",{size:26,w:650})+T(110,393,"Replay",{s:1,size:26,w:650});
    const left=345, gap=167;
    for(let i=0;i<dispatch;i++){
      const x=left+i*gap;
      s+=AR(x+56,190,x+56,254,{s:0,d:i*.25,sw:3,col:'ink3'})+
        B(x,265,112,49,String.fromCharCode(65+i),{s:0,d:.4+i*.25,k:"card",size:22});
      if(i<dispatch-1)s+=AR(x+119,290,x+gap-7,290,{s:0,d:.5+i*.25,sw:2.5,col:'ink3'});
    }
    s+=B(479,87,489,64,"CPU   →   GPU",{k:"panel",s:0,size:25,fx:'rise'})+
      G(B(left,349,gap*(dispatch-1)+112,66,"",{k:"blue",r:15})+
        Array.from({length:dispatch},(_,i)=>ct(left+56+i*gap,391,String.fromCharCode(65+i),{col:'blue-ink'})).join(''),{s:1,fx:'grow-x'})+
      G(ARC([971,382,1140,490,1140,272,994,349],{sw:3,col:'blue',fx:""}),{s:1,d:.5})+
      callBar({s:2,fx:'rise'});
    return s;
  }
});

scene({
  cont: true, id: "buckets", act: 0, title: "One padded graph does extra work every round",
  steps: [
    "The other lengths need graphs too. One way is to give each length its own graph. The batches then take 4, 5 and 6 milliseconds, so a round costs 15.",
    "The other way is to pad every batch to 128 tokens and mask the extra positions, so that all of them can share a single graph.",
    "But in a dense computation, masked positions still cost time. Padding adds 3 milliseconds per round, which brings replay up to 18."
  ],
  svg() {
    let s=callBar({m:0,my:-404,md:.25});
    lengths.forEach((n,i)=>{
      s+=row(i,159,false,{s:0,d:.85+i*.2,fx:'rise'})+
        ct(pos(i),230,unitMs(exact.items[i]),{s:0,d:1.2+i*.2,size:28,col:'blue-ink'})+
        row(i,308,true,{s:1,d:i*.25,fx:'rise'})+
        ct(pos(i),376,unitMs(padded.items[i]),{s:2,d:i*.2,size:28,col:'orange-ink'});
    });
    return s+runCosts({s:2,d:.65,fx:'rise'});
  }
});

scene({
  cont: true, id: "setup", act: 1, title: "Every distinct graph takes time to prepare",
  steps: [
    "So padding costs more per round, but it needs fewer graphs, and every graph takes time to prepare. Say each distinct shape takes 6 milliseconds to compile, 9 to warm up and 3 to capture.",
    "The padded plan prepares one graph, in 18 milliseconds, while the separate graphs take 54 milliseconds to prepare.",
    "That assumes the prepared graphs stay in memory. Any new shape that needs another compile or capture would add to this setup time."
  ],
  svg() {
    let s=runCosts({m:0,my:-358,md:.2});
    const stages=["Compile","Warm up","Capture"];
    let x=141;
    setupParts.forEach((t,i)=>{
      const w=918*t/prep;
      s+=B(x,166,w-5,94,stages[i],{sub:unitMs(t),k:"card",s:0,d:.9+.45*i,size:23,ss:21,fx:'grow-x'});
      x+=w;
    });
    [exact,padded].forEach((p,i)=>{
      s+=ct(i?882:318,330,p.graphs.length+" × "+prep+" = "+unitMs(p.cold),{s:1,d:i?0:.55,size:29,col:i?'orange-ink':'blue-ink'});
    });
    return s+formulas({s:2,fx:'rise'})+
      ct(600,379,"n = rounds",{s:2,d:.3,size:21,col:'ink2'});
  }
});

scene({
  cont: true, id: "ties", act: 1, title: "Divide setup time by the saving per round",
  steps: [
    "Each graph plan earns back its setup a little every round, by beating the 21 milliseconds that eager execution takes.",
    "Padding saves 3 milliseconds a round, so it catches up after 6 rounds and comes out ahead from round 7.",
    "Separate graphs save 6 milliseconds a round, but their larger setup takes 9 rounds to win back. So which of the two graph plans wins after that?"
  ],
  svg() {
    let s=formulas({m:0,my:-257,md:.2})+baseline({s:0,d:.8,fx:'rise'});
    [padded,exact].forEach((p,i)=>{
      const x=i?318:882, k=i?"blue":"orange", save=eager.round-p.round, n=ties(p,eager);
      s+=ct(x,333,eager.round+" − "+p.round+"  =  "+unitMs(save)+" / round",{s:i+1,size:25,col:k+'-ink'})+
        AR(x,360,x,411,{s:i+1,sw:3,col:k})+
        mod(x,465,420,p.cold+" ÷ "+save+"  =  "+n+" rounds",k,{s:i+1,d:.6,fx:'rise'});
    });
    return s;
  }
});

scene({
  cont: true, id: "crossover", act: 1, title: "Separate graphs overtake padding after twelve rounds",
  steps: [
    "Plot how much more or less time each plan has taken than eager execution. Padding ties eager at 6 rounds and saves time from the next round on.",
    "Separate graphs catch up with eager at 9 rounds, by which time padding is already ahead.",
    "Against padding, separate graphs cost 36 milliseconds more to prepare but save 3 every round, so the two tie at 12 rounds.",
    "By 15 rounds, separate graphs have taken 279 milliseconds and padding 288. But the faster plan only counts if it fits in memory."
  ],
  svg() {
    // Plot net time vs eager. A negative ordinate means time saved over the whole job.
    const x=n=>125+62*n, y=dt=>287-dt*3.23;
    const delta=(p,n)=>p.elapsed(n)-eager.elapsed(n);
    let s=baseline({m:0,mx:-337,md:.2});
    s+=G(ct(918,82,"Extra time vs eager · ms",{size:23,col:'ink2'})+
      L(x(0),103,x(0),423,{sw:2,col:'ink3'})+L(x(0),y(0),x(horizon)+40,y(0),{sw:3,col:'ink2'}),{s:0,d:.85});
    [exact.cold,padded.cold,0,delta(exact,horizon)].forEach(d=>{
      s+=T(x(0)-15,y(d)+8,(d>0?'+':'')+d,{s:0,d:.8,size:21,a:'end',col:'ink2'});
    });
    [0,pTie,eTie,cross,horizon].forEach(n=>{
      s+=L(x(n),106,x(n),421,{s:0,d:.85,dash:true,col:'line2'})+
        ct(x(n),447,n,{s:0,d:.85,size:21,col:'ink2'});
    });
    s+=T(1123,446,"Rounds",{s:0,d:.85,a:'middle',size:20,col:'ink2'});
    [padded,exact].forEach((p,i)=>{
      const k=i?'blue':'orange', d=i?.2:1, n=ties(p,eager);
      s+=L(x(0),y(p.cold),x(horizon),y(delta(p,horizon)),{s:i,d,sw:5,fx:'draw',dur:1.5,col:k})+
        circ(x(n),y(0),10,{s:i,d:d+.85,fx:'pop',col:k})+
        mod(i?816:491,148,207,i?"Exact":"Padded",k,{s:i,d,fx:'rise',size:23});
    });
    const cy=y(delta(exact,cross));
    s+=G(circ(x(cross),cy,14,{col:'ink'})+circ(x(cross),cy,7,{col:'paper'})+
      L(x(cross),cy-17,x(cross),250,{sw:2,col:'ink2'})+
      ct(x(cross),235,"Total  "+unitMs(exact.elapsed(cross))+" each",{size:23,col:'ink'}),{s:2,fx:'rise'});
    return s+sampleTotal({s:3,fx:'rise'})+circ(x(horizon),y(delta(exact,horizon)),9,{s:3,fx:'pop',col:'blue'})+
      circ(x(horizon),y(delta(padded,horizon)),9,{s:3,fx:'pop',col:'orange'});
  }
});

scene({
  cont: true, id: "memory", act: 2, title: "A memory limit can rule out the faster plan",
  steps: [
    "So say each graph reserves its own extra buffer, 1 mebibyte for every token it can hold.",
    "The separate graphs' buffers add up to 288 mebibytes, but only 192 are free beyond what the model itself needs, so they won't fit.",
    "The padded graph needs only 128 mebibytes, so it fits, and it still finishes 27 milliseconds ahead of eager execution."
  ],
  svg() {
    let s=sampleTotal({m:0,my:-408,md:.25});
    const start=308, scale=2.38, cap=start+scale*available;
    s+=ct(600,182,"Extra buffers · "+mib(perToken)+" / token",{s:0,d:.9,size:26,col:'ink2'});
    [exact,padded].forEach((p,i)=>{
      const level=i+1, y=272+i*113;
      s+=ct(172,y-2,i?"Padded":"Exact",{s:level,size:25})+
        ct(172,y+28,mib(p.mem),{s:level,d:.65,size:21,col:'ink2'});
      let x=start;
      p.graphs.forEach((n,j)=>{
        const w=n*perToken*scale;
        s+=B(x,y-33,w-4,66,mib(n*perToken),{s:level,d:.25*j,k:i?"orange":"blue",size:21,fx:'grow-x'});
        x+=w;
      });
      s+=badge(x+41,y,20,p.mem<=available?"ok":"bad",{s:level,d:.9,fx:'pop'});
    });
    return s+L(cap,210,cap,426,{s:1,d:.85,col:'red',sw:3,dash:true})+
      T(cap+18,223,mib(available)+" limit",{s:1,d:.9,w:670,size:22,col:'red-ink'})+
      pick({s:2,d:1.15,fx:'rise'});
  }
});

scene({
  cont: true, id: "verify", act: 2, title: "Check valid outputs and random state before switching",
  steps: [
    "Fitting isn't enough, though. Run the shortest batch, which carries the most padding, mask that padding, and compare the outputs at the real positions with an eager reference, within a tolerance you choose.",
    "If the graph uses randomness, fix the random state for that comparison. Then check that successive replays move the generator forward as intended."
  ],
  svg() {
    let s=pick({m:0,my:-392,md:.25});
    s+=G(ct(pos(0),185,"Eager")+row(0,235)+
      ct(pos(1),185,"Padded")+row(1,235,true)+
      ct(pos(2),185,"Valid outputs")+mod(pos(2),235,236,"|Δ| ≤ ε","green"),{s:0,d:.9,fx:'rise'});
    s+=AR(386,235,447,235,{s:0,d:1.4,col:'ink3',sw:3})+AR(749,235,810,235,{s:0,d:1.7,col:'ink3',sw:3});
    const marks=['α','β','γ'];
    marks.forEach((m,i)=>{
      s+=G(mod(pos(i),431,255,"RNG   ·   "+m,"blue"),{s:1,d:.4*i,fx:'pop'});
      if(i) s+=AR(pos(i-1)+145,431,pos(i)-145,431,{s:1,d:.4*i-.3,col:'blue',sw:3});
    });
    return s+ct(600,359,"Random state across replays",{s:1,size:25,col:'ink2'});
  }
});

scene({
  id: "answer", act: 2, title: "Replay pays off once enough rounds reuse it",
  steps: [
    "So for this workload, eager execution is fastest on short runs, and padding pulls ahead after 6 rounds.",
    "Separate graphs overtake padding after 12 rounds, but only if there's memory for them.",
    "Before you choose for your own server, run the mix of lengths it sees, and count every new compile, the memory each graph holds and whether the outputs still match."
  ],
  svg() {
    const facts=[
      [pTie+" rounds","Padding ties eager execution","Include the first compile and capture"],
      [cross+" rounds","Separate graphs tie padding","More setup, less repeated work"],
      [mib(available),"Check the memory budget","Validate the outputs and random state"]
    ];
    return facts.map(([n,t,a],i)=>{
      const y=123+166*i,k=["orange","blue","green"][i];
      return G(B(85,y-55,278,110,n,{size:33,k,r:19})+
        T(418,y-4,t,{size:33,w:740,f:'disp'})+T(418,y+39,a,{size:24,col:'ink2'}),{s:i,fx:'rise'});
    }).join("");
  }
});

// Keep the spoken examples tied to the underlying cost model in both languages.
(() => {
  const expected={
    start:[[]], inputs:[lengths,[dispatch,computeUnit,unit],[...eager.items,eager.round]],
    replay:[[],[],[launch,eager.items[0],exact.items[0]]],
    buckets:[[...exact.items,exact.round],[capacity],[padded.round-exact.round,padded.round]],
    setup:[setupParts,[padded.cold,exact.cold],[]],
    ties:[[eager.round],[eager.round-padded.round,pTie,pTie+1],[eager.round-exact.round,eTie]],
    crossover:[[pTie],[eTie],[exact.cold-padded.cold,padded.round-exact.round,cross],[horizon,exact.elapsed(horizon),padded.elapsed(horizon)]],
    memory:[[perToken],[exact.mem,available],[padded.mem,eager.elapsed(horizon)-padded.elapsed(horizon)]],
    verify:[[],[]], answer:[[pTie],[cross],[]]
  };
  const zh=/[\u4e00-\u9fff]/.test(SCENES[0].steps[0]);
  if(zh)expected.inputs[1]=[dispatch,unit,computeUnit];
  if (exact.mem<=available || padded.mem>available || cross>=horizon ||
      padded.elapsed(cross)!==exact.elapsed(cross)||pTie>=eTie||eTie>=cross)throw Error('cost model');
  for(const sc of SCENES)sc.steps.forEach((t,i)=>{
    const nums=(t.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(nums)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+nums);
  });
})();

/* ---------- the story ---------- */
const ACTS = ["Choosing a checkpoint", "Testing the restore", "The answer"];
const RAIL = ["Commit", "Restore", "Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Toy protocol. Shards cover disjoint ranges, with no replicas or parity.
// Publishing the manifest is atomic and ordered after durable data writes.
const pieces = ['A','B','C','D'], nParts = pieces.length, nReaders = 2;
const snapshot = (step, n, sharedOK, published) => ({
  step, n, committed: n === nParts && sharedOK && published
});
const earlier = snapshot(40,nParts,true,true);
const latest = snapshot(earlier.step+1,nParts-1,true,false);
const choice = [latest,earlier].find(row => row.committed);
const rangeMap = Array.from({length:nReaders}, (_,i) =>
  pieces.slice(i*nParts/nReaders,(i+1)*nParts/nReaders));
const w0=10, v0=4, beta=0.5, grad=2, rate=0.25;
function update(v) {
  const velocity = beta*v + grad;
  return { v:velocity, w:w0-rate*velocity };
}
const kept=update(v0), reset=update(0);
const tab = (x,y,a,o={}) => T(x,y,a,{a:"middle",size:26,w:650,...o});
const titleAt = (y,a,o={}) => tab(600,y,a,{f:"disp",size:34,w:730,...o});
const steplabel = a => "Step " + a.step;
const xc = i => 326+166*i, upper=162, lower=361;
const velocityLabel = "Momentum", weightLabel = "Weight";
function fileIcon(i,y,ready=true,o={}) {
  const x=xc(i), color=ready?"blue":"red";
  let r=B(x-68,y-49,136,98,"",{k:ready?"blue":"ghost",r:13})+
    T(x-48,y+12,pieces[i],{size:35,f:"disp",w:740,col:color+"-ink"});
  if(ready) {
    for(let j=0;j<3;j++) {
      r+=L(x-4,y-18+j*18,x+43-(j===2?17:0),y-18+j*18,{sw:6,col:j===1?"orange":"blue"});
    }
  } else r+=XX(x+23,y,37,"red",{sw:5});
  return G(r,o);
}
function row(a,y) {
  return T(62,y+9,steplabel(a),{size:31,w:730,f:"disp"})+
    pieces.map((p,i)=>fileIcon(i,y,i<a.n)).join("");
}
function seal(a,y,o={}) {
  const k=a.committed?"green":"red";
  const text=a.committed?"Committed":"Incomplete";
  return G(B(938,y-44,218,88,text,{k,size:24,sub:a.n+" / "+nParts,ss:22})+
    badge(1147,y-37,17,a.committed?"ok":"bad"),o);
}
const storedSet = () => row(earlier,upper)+seal(earlier,upper);
const damagedSet = () => row(latest,lower)+seal(latest,lower);
function owner(i,o={},loading=false) {
  const x=(xc(i*2)+xc(i*2+1))/2;
  return G(B(x-154,311,308,125,"",{k:"card"})+tab(x,354,"Reader "+(i+1),{size:25})+
    rangeMap[i].map((p,j)=>B(x-129+j*135,371,123,47,p,{k:"blue",size:24,r:9,...(loading?{s:1,d:0.65+i*0.26+j*0.13,fx:"pop"}:{})})).join(""),o);
}
const readers = () => rangeMap.map((_,i)=>owner(i)).join("");
const stateTag = (o={}) => B(411,59,378,65,steplabel(choice)+"  ·  "+"Shared state",{size:27,k:"green",r:32,...o});
function replay(o={}) {
  return G(B(408,353,384,100,"Same gradient",{sub:"g = "+grad,k:"blue",size:27,ss:25}),o);
}
const law = (o={}) => G(B(76,66,1048,112,"",{k:"panel"})+
  tab(330,111,velocityLabel,{col:"orange-ink",size:23})+tab(330,153,"v′ = "+beta+" × v + g",{size:28,f:"mono"})+
  L(590,85,590,159,{sw:2,col:"line2"})+tab(859,111,weightLabel,{col:"blue-ink",size:23})+
  tab(859,153,"w′ = w − "+rate+" × v′",{size:28,f:"mono"}),o);
function lane(i,s=-1) {
  const y=280+i*138, v=i?0:v0, r=i?reset:kept, color=i?"red":"green";
  let str=T(86,y+9,i?"Reset":"Restored",{size:26,w:700,col:color+"-ink",...(s<0?{}:{s,d:0.55})});
  const atN = k => s<0?{}:{s:s+k,fx:"pop",d:0.2};
  str+=B(261,y-40,206,80,"v = "+v,{size:26,k:i?"red":"orange",f:"mono",...(s<0?{}:{s,d:0.65,fx:"pop"})})+
    AR(478,y,557,y,{col:"ink2",sw:3,...(s<0?{fx:""}:{s:s+1})})+
    B(569,y-40,206,80,"v′ = "+r.v,{size:26,k:"orange",f:"mono",...atN(1)})+
    AR(785,y,863,y,{col:"ink2",sw:3,...(s<0?{fx:""}:{s:s+2})})+
    B(873,y-40,230,80,"w′ = "+r.w,{size:27,k:color,f:"mono",...atN(2)});
  return str;
}

scene({
  id: "start", act: 0, title: "Can you restart from three of four checkpoint shards?",
  steps: [
    "Can you restart from three of four checkpoint shards?"
  ],
  svg() {
    return T(78,216,["Can you restart from three","of four checkpoint shards?"],{f:"disp",size:65,w:750,lh:1.15,s:0,fx:"rise"})+
      T(82,383,"Infra 201 · state and recovery  /  simulated case",{f:"mono",size:18,col:"ink3",ls:1,s:0,d:0.35})+
      G(B(80,457,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
        `<path d="M104 474v24l20-12z" class="c-paper"/>`,{s:0,d:0.55,act:"play",c:"cta"});
  }
});
scene({
  id: "split", act: 0, title: "Each writer saves a different range",
  steps: [
    "Say a training run is saved after step 40. The save needs the weights, and also the optimizer state, because that state shapes the next update.",
    "They're split into 4 shards, and each writer saves its own range. No shard keeps a copy of another here, so a lost shard can't be rebuilt from the rest.",
    "The shared state is saved too, such as where the data loader is and the state of the random stream, so that everything describes the same finished step."
  ],
  svg() {
    let v=T(62,upper+9,steplabel(earlier),{size:31,w:730,f:"disp",s:0});
    [weightLabel,velocityLabel].forEach((label,j)=>{
      const y=345+62*j;
      v+=T(62,y+8,label,{size:24,w:650,col:j?"orange-ink":"blue-ink",s:0});
      pieces.forEach((p,i)=>{
        const x=xc(i);
        v+=B(x-68,y-22,136,44,p,{k:j?"orange":"blue",size:22,r:7,s:0,d:0.1*i,fx:"grow-x"});
      });
    });
    pieces.forEach((p,i)=>{
      const x=xc(i);
      v+=AR(x,304,x,224,{col:"blue",sw:3,s:1,d:0.16*i})+
        fileIcon(i,upper,true,{s:1,d:0.55+0.16*i,fx:"pop"});
    });
    return v+B(272,470,611,66,"Data position   +   Random stream",{s:2,k:"panel",size:24,fx:"rise"})+
      seal(earlier,upper,{s:2,d:0.7,fx:"pop"});
  }
});
scene({
  cont: true, id: "interrupt", act: 0, title: "The newest save can be missing a shard",
  steps: [
    "The files for step 40 stay where they are, and after step 41 the writers save a new set in a separate directory.",
    "Then the last writer fails, so only 3 of the new shards finish.",
    "You could borrow the missing shard from step 40, but that would mix two points in training, with some weights one update behind the rest."
  ],
  svg() {
    let v=storedSet()+T(62,lower+9,steplabel(latest),{s:0,size:31,w:730,f:"disp"});
    pieces.forEach((p,i)=>{
      if(i<latest.n) v+=fileIcon(i,lower,true,{s:0,d:0.35+i*0.3,fx:"rise"});
      else v+=B(xc(i)-68,lower-49,136,98,"…",{s:0,x:1,k:"ghost",size:30})+
        fileIcon(i,lower,false,{s:1,fx:"pop"});
    });
    const x=xc(latest.n);
    return v+seal(latest,lower,{s:1,d:0.6})+
      AR(x,221,x,303,{s:2,dash:true,sw:4,col:"red"})+
      badge(x,262,19,"bad",{s:2,d:0.5,fx:"pop"})+
      titleAt(516,"Mixed steps",{s:2,d:0.8,col:"red-ink",fx:"rise"});
  }
});
scene({
  cont: true, id: "commit", act: 0, title: "Publish the manifest only after checking every file",
  steps: [
    "To rule out that mix, a restart only reads a set that has a published manifest, a list of one step's files and their checksums.",
    "The writer publishes that list only after it has checked every shard and the shared state on durable storage. And it publishes in one atomic step, so a reader sees the whole list or nothing.",
    "Step 41 never gets a manifest, so the newest committed set is still step 40, and its files are checked again as they're read back."
  ],
  svg() {
    return storedSet()+damagedSet()+
      B(50,290,1119,142,"",{k:"ring-red",s:0,x:2,r:19,fx:"pop"})+
      titleAt(511,"No manifest",{s:0,x:1,col:"red-ink",fx:"rise"})+
      P('M70 90 H1151 Q1170 90 1170 109 V213 Q1170 232 1151 232 H70 Q51 232 51 213 V109 Q51 90 70 90 Z',{s:1,fx:"draw",sw:3,col:"green"})+
      G(pieces.map((p,i)=>badge(xc(i)+53,upper-34,16,"ok",{s:1,d:i*0.19,fx:"pop"})).join(""))+
      B(224,468,752,69,"Verified files   →   Atomic manifest",{s:1,x:2,k:"green",size:27,d:0.8,fx:"rise"})+
      B(224,468,752,69,"Load  "+steplabel(choice),{s:2,k:"solid-blue",size:28,fx:"rise"})+
      G(AR(31,457,31,245,{sw:4,col:"green",s:2}),{s:2});
  }
});
scene({
  cont: true, id: "reshard", act: 1, title: "Two readers can load all four ranges",
  steps: [
    "That set was written by 4 workers, but suppose the restart only has 2, and the runtime can hand the ranges out again.",
    "Each range is read by where it sits in the model, so the first reader takes A and B and the second takes C and D.",
    "Each weight's optimizer state has to move with it, because a weight that changes owner still needs its training history."
  ],
  svg() {
    let v=storedSet();
    pieces.forEach((p,i)=>{
      const x=xc(i);
      v+=AR(x,224,x,298,{s:1,d:i*0.13,sw:3,col:"blue"});
    });
    rangeMap.forEach((_,i)=>v+=owner(i,{s:0,d:0.25+0.15*i,fx:"rise"},true));
    return v+pieces.map((p,i)=>L(xc(i)-50,447,xc(i)+50,447,{s:2,d:i*0.12,col:"orange",sw:7,fx:"draw"})).join("")+
      titleAt(518,"Weight   +   Momentum",{s:2,d:0.5,fx:"rise"});
  }
});
scene({
  cont: true, id: "batch", act: 1, title: "Replay the same global batch and random draws",
  steps: [
    "The two readers also have to rebuild the next global batch, and the saved data position tells them which samples come next.",
    "Here each random draw is tied to its sample, so every sample gets the same mask after the move. If only each worker's seed were restored, the masks could change, because the samples now sit on different workers.",
    "With the batch and the loss scaling unchanged, say one weight's gradient comes out as 2, the same as in the run that was never interrupted."
  ],
  svg() {
    return G(readers(),{m:0,md:0.35,my:-138,x:2})+stateTag({s:0,d:0.8,fx:"rise"})+
      B(162,373,418,85,"Next batch",{s:0,x:2,d:1.1,k:"blue",size:25})+
      B(620,373,418,85,"Same masks",{s:1,x:2,k:"orange",size:25})+
      G(AR(600,143,600,329,{col:"blue",sw:3,s:2}),{s:2})+replay({s:2,d:0.65,fx:"pop"});
  }
});
scene({
  cont: true, id: "momentum", act: 1, title: "The next update uses saved momentum",
  steps: [
    "That weight is 10, and its saved momentum is 4.",
    "The optimizer keeps 0.5 times the old momentum and adds the gradient of 2, so the new momentum is 4.",
    "Subtracting 0.25 times that momentum from the weight gives 9, exactly what the uninterrupted run got."
  ],
  svg() {
    return replay({m:0,my:80,md:0.25})+law({s:0,d:0.55,fx:"rise"})+
      lane(0,0)+tab(600,386,"w = "+w0,{s:0,f:"mono",size:29,col:"blue-ink",d:0.8});
  }
});
scene({
  cont: true, id: "difference", act: 1, title: "Resetting momentum silently changes the weight",
  steps: [
    "Now run the same update again, but suppose the loader quietly reset the momentum to 0.",
    "Then the new momentum is only the gradient, 2.",
    "So the weight ends up at 9.5 where it should be 9. Both runs loaded the same weight, and they already disagree on the very next update."
  ],
  svg() {
    return law()+lane(0)+lane(1,0)+
      tab(600,533,"Δw = "+(reset.w-kept.w),{s:2,d:0.7,size:31,col:"red-ink",f:"mono",fx:"pop"});
  }
});
scene({
  id: "answer", act: 2, title: "Restart from a complete step and test it",
  steps: [
    "The missing shard held state that no other file has, so the partial checkpoint can't be used. Instead, find the last published manifest and check its files.",
    "Then restore the weights and the optimizer state together, and make sure the new workers see the same next samples and the same random draws.",
    "Compare the next update with a run that never stopped. So three of four shards can't restart the job, and it restarts instead from step 40, the last checkpoint that was complete and committed."
  ],
  svg() {
    let v="";
    ["Last committed step","State and samples","Next update"].forEach((a,i)=>{
      const y=122+159*i;
      let icon="";
      if(!i) icon=pieces.map((p,j)=>B(79+j*69,y-28,60,56,p,{k:"green",r:9,size:25})).join("");
      if(i===1) icon=B(79,y-27,115,54,"w",{k:"blue",size:27})+B(207,y-27,115,54,"v",{k:"orange",size:27});
      if(i===2) icon=tab(208,y+11,kept.w+" ≠ "+reset.w,{col:"red-ink",size:34,f:"mono"});
      v+=G(icon+T(411,y-4,a,{f:"disp",size:34,w:720})+
        T(411,y+39,["Check the manifest and verify the files.","Keep the batch and random draws aligned.","Compare against a continuous run."][i],{size:25,col:"ink2"}),{s:i,fx:"rise"});
    });
    return v;
  }
});
(() => {
  const numbers={
    start:[[latest.n,nParts]],split:[[earlier.step],[nParts],[]],
    interrupt:[[earlier.step,latest.step],[latest.n],[earlier.step]],
    commit:[[],[],[latest.step,choice.step]],reshard:[[nParts,nReaders],[],[]],
    batch:[[],[],[grad]],momentum:[[w0,v0],[beta,grad,kept.v],[rate,kept.w]],
    difference:[[0],[reset.v],[reset.w,kept.w]],answer:[[],[],[latest.n,nParts,choice.step]]
  };
  if (choice!==earlier || rangeMap.flat().join('')!==pieces.join('') || kept.w===reset.w) throw Error('restore');
  for(const sc of SCENES) sc.steps.forEach((s,i)=>{
    const a=s.replace('three of four','3 of 4').replace('四片中的三片','3/4');
    const ns=(a.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(ns)!==JSON.stringify(numbers[sc.id][i])) throw Error(sc.id+' '+i+' '+ns);
  });
})();

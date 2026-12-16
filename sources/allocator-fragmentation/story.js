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
const ACTS=["Readings","Free blocks","Retest"], RAIL=ACTS.slice();
const giB=n=>n+' GiB',live="In use",idle="Free",buf="Prefetch",need="Request";
const hist=[{a:19,r:20,d:22},{a:18,r:22,d:24}],t=hist[1];
const maxA=Math.max(...hist.map(h=>h.a)),maxR=Math.max(...hist.map(h=>h.r));
const gap=t.r-t.a,extra=t.d-t.r,segment=6,ask=3,held=segment-gap,other=t.a-held;
const islands=[[2,0],[held,1],[2,0]],neighbors=[[held,1],[gap,0]],empty=[[segment,0]];
const largest=a=>Math.max(...a.map(([size,busy])=>busy?0:size));
if(largest(islands)>=ask||largest(neighbors)<ask||islands.some(([n])=>!n)||other+segment+extra!==24)throw Error('layout');
const dif=(r,a)=>r+' − '+a+' = '+giB(r-a);
function ledger(steady=false){
 const labels=['allocated','reserved','device used'];
 const subs=[ "Live tensors","Allocator total","Whole GPU · sample"];
 const tone=['blue','orange','green'];
 const keys=['a','r','d'];
 return topLine("One GPU · one measurement window")+
  G(txt(642,157,"Backward",{size:25})+txt(959,157,"Before request",{size:25}),steady?{}:{s:1})+
  arrow(750,148,816,148,steady?0:2,.06,'ink3')+
  labels.map((v,i)=>{
   const y=218+i*104;
   return tile(289,y,400,85,v,'card',{sub:subs[i],ss:21,size:29,f:'mono',...(steady?{}:rise(0,.3+i*.25))})+
    hist.map((h,j)=>tile(642+317*j,y,250,85,giB(h[keys[i]]),i===0&&j===0||i>0&&j===1?tone[i]:'panel',
    {size:32,...(steady?{}:pop(Math.max(i,j)+1,.28+j*.16))})).join('');
  }).join('');
}
function strip(layout,y,opt={},x=105,w=990,height=84){
 let shift=0;
 return G(layout.map(([n,k])=>{
   const from=shift;shift+=n*w/segment;
   return B(x+from+3,y,shift-from-6,height,[idle,buf,need][k]+'  '+giB(n),
    {r:12,k:['green','orange','blue'][k],size:w<860?22:27});
 }).join(''),opt);
}
function matchRow(layout,y,step,showResult=true){
 const m=largest(layout),ok=m>=ask;
 return strip(layout,y,rise(step),76,765,78)+tile(995,y+39,255,78,
    giB(m)+(ok?' ≥ ':' < ')+giB(ask),ok?'green':'red',
    {size:24,sub:showResult?(ok?"Fits":'OOM'):"Largest block",ss:19,...pop(step,.57)});
}
const twoRows=()=>matchRow(islands,152,0)+matchRow(neighbors,324,1);
const native="Native allocator · fixed segments";


scene({
  id: "start", act: 0, title: "Why can a 3 GiB request fail with 4 GiB in the cache?",
  steps: [
    "How can a request for 3 GiB run out of memory while PyTorch's cache still has 4 GiB free?"
  ],
  svg() {
    return T(80,204,["Why can a 3 GiB request fail", "with 4 GiB in the cache?"],{f:'disp',size:61,lh:1.22,w:760,...rise()})+
      T(81,365,"Infra 201 · model training  /  simulated case",{f:'mono',size:21,col:'ink3',s:0,d:.28})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
  }
});

scene({
  id: "ledger", act: 0, title: "Three memory readings from one GPU",
  steps: [
    "PyTorch's allocator takes memory from the driver in large segments and keeps freed blocks for reuse, but every request has to come from one unbroken free block. To find those 4 free gibibytes, follow one simulated GPU.",
    "During backward, live tensors reach 19 gibibytes, the most this process has allocated on this GPU since the counters were reset.",
    "Later only 18 are still live, yet the allocator now holds 22 gibibytes, live tensors included. That's its reserved peak.",
    "Meanwhile the device itself reports 24 gibibytes in use. That's a single reading of the whole GPU, and it counts other processes too."
  ],
  svg() {
    return ledger()+foot("Each request needs one unbroken free block",0,1.1,'ink2',1)+
      foot('max allocated   =   '+giB(maxA)+'      ·      max_memory_allocated()',1,.32,'blue-ink',2)+
      foot('max reserved   =   '+giB(maxR)+'      ·      max_memory_reserved()',2,.32,'orange-ink',3)+
      foot('device used   =   '+giB(t.d)+'      ·      device_memory_used()',3,.32,'green-ink');
  }
});

scene({
  cont: true, id: "compare", act: 0, title: "Only readings from one moment can be subtracted",
  steps: [
    "Subtracting one peak from the other gives 3 gibibytes, but the two peaks happened at different times, so that difference doesn't tell you what's free now.",
    "For that, take readings from the same moment. Of the 22 gibibytes reserved, tensors occupy 18, and in this example the other 4 are all free."
  ],
  svg() {
    return ledger(true)+
     G(L(639,264,964,277,{col:'red',sw:4})+foot("Peak difference"+'    '+dif(maxR,maxA),0,.18,'red-ink'),rise(0,0,1))+
     P('M822 166 H1097 V374 H822 Z',{col:'blue',sw:3,s:1,fx:'draw'})+
     foot("Current difference"+'    '+dif(t.r,t.a),1);
  }
});

scene({
  cont: true, id: "outside", act: 0, title: "Some memory lives outside the allocator",
  steps: [
    "The device, though, shows another 2 gibibytes beyond what this process reserved, and PyTorch's allocator snapshot can't tell you who owns them.",
    "They might belong to another process, to the CUDA context, or to a communication library that allocates directly. So check the other processes first, then take readings before and after the first collective."
  ],
  svg() {
    return topLine("Whole GPU"+'    '+giB(t.d))+
      B(92,150,835,86,"Reserved by this process"+'   '+giB(t.r),{size:28,k:'orange',...rise()})+
      B(937,150,171,86,'+ '+giB(extra),{size:27,k:'green',...pop(0,.3)})+
      txt(600,295,'device used − reserved = '+giB(extra),{size:29,f:'mono',...rise(0,.63)})+
      G([ "Other processes","CUDA context","NCCL buffers"].map((a,i)=>
        tile(264+i*336,391,313,77,a,'card',{size:26,...rise(1,i*.28)})).join(''),{s:1})+
      foot("Sample before and after the first collective",1,1.03);
  }
});

scene({
  cont: true, id: "split", act: 1, title: "A live buffer splits the free space",
  steps: [
    "Tensors elsewhere use 16 gibibytes, and the driver has nothing left to give. That leaves the last 6, a segment that PyTorch's native allocator holds, so zoom in on it.",
    "Inside that segment, a prefetch buffer that's still in use sits between two free blocks of 2 gibibytes each. Every stream that used those free blocks has finished with them."
  ],
  svg() {
    return topLine(native)+
      B(105,138,710,76,live+'    '+giB(other),{k:'blue',size:28,...rise()})+
      B(824,138,271,76,"Segment"+'    '+giB(segment),{k:'orange',size:26,...pop(0,.33)})+
      txt(290,274,"Driver free"+'    0 GiB',{size:28,...rise(0,.58)})+
      P('M824 222 L105 325 M1095 222 L1095 325',{sw:2,dash:true,col:'orange',s:1,d:0,fx:'draw'})+
      strip(islands,333,rise(1,.3))+
      foot("Total free"+'   '+giB(gap)+'     ·     '+"Largest block"+'   '+giB(largest(islands)),1,.82);
  }
});

scene({
  cont: true, id: "fit", act: 1, title: "The largest free block decides the request",
  steps: [
    "The request needs a single block of 3 gibibytes, but the largest free block holds only 2, so it fails.",
    "Now run again with a different allocation order. This time the free blocks sit side by side and merge into 4 gibibytes, so the same request fits.",
    "Both runs had the same amount of free memory. What changed was where the free blocks sat."
  ],
  svg() {
    return topLine(need+'    '+giB(ask)+'      ·      '+"Driver free"+'    0 GiB')+
      twoRows()+txt(455,278,"Run again with a different allocation order",{size:24,...rise(1,.12)})+
      foot("Same free space"+'    '+giB(gap)+'     ·     '+"Largest block"+'    '+change(2,giB(4)),2,.23,'green-ink');
  }
});

scene({
  cont: true, id: "evidence", act: 1, title: "The snapshot shows the failed request",
  steps: [
    "To see this on a real job, record the allocation history. The snapshot at the out of memory error then shows the request size, the free blocks and how much the driver had left.",
    "Both layouts show 4 gibibytes of inactive split memory, even the one where the request fit, so that number alone doesn't prove fragmentation. Track the allocator's retries as well, and read the two together."
  ],
  svg() {
    return topLine("Memory snapshot · OOM event")+
      matchRow(islands,127,0)+
      txt(600,255,"Request"+'   '+giB(ask)+'      ·      '+"Driver free"+'   0 GiB',{size:25,...rise(0,.67)})+
      matchRow(neighbors,295,1)+
      txt(600,437,'inactive_split_bytes.all.current   =   '+giB(gap),{size:27,f:'mono',...rise(1,.54)})+
      foot("Both runs · check the retry count too",1,1.02);
  }
});

scene({
  cont: true, id: "release", act: 2, title: "Freeing the buffer early lets the segment merge",
  steps: [
    "So how do you fix it? Clearing the cache won't help, because as long as the middle block is in use, the segment can't go back to the driver.",
    "Instead, prefetch less, and free the buffer as soon as its last user finishes, before asking for scratch space. Then all 6 gibibytes merge into one block."
  ],
  svg() {
    return topLine('empty_cache()')+strip(islands,127)+
      txt(600,262,"Releasable to driver"+'    0 GiB',{size:26,col:'red-ink',...rise(0,.52)})+
      G(arrow(600,277,600,332,1,.15,'green')+txt(628,314,"Last use completes",{a:'start',size:23}),rise(1))+
      strip(empty,347,pop(1,.63))+
      foot("Largest reusable block"+'   '+change(giB(2),giB(segment)),1,1,'green-ink');
  }
});

scene({
  cont: true, id: "chunk", act: 2, title: "Smaller chunks fit the free blocks",
  steps: [
    "If the buffer has to stay, split the work instead. When the operation can run in chunks, do 2 gibibytes of it first, then reuse the same space for the last 1.",
    "The most scratch space it needs at once drops from 3 to 2 gibibytes. Chunking changes how the work is done, though, so check the output and time the extra passes."
  ],
  svg() {
    return topLine("Process smaller chunks in sequence")+B(108,143,324,84,'',{k:'green',dash:true})+
      B(438,143,324,84,buf+'   '+giB(2),{k:'orange',size:27})+
      B(768,143,324,84,idle+'   '+giB(2),{k:'green',size:27})+
      txt(270,262,"Reuse the same 2 GiB block",{size:23})+
      B(108,288,324,83,need+'   '+giB(2),{k:'blue',size:26,s:0,d:.45,m:0,my:-145,md:1.36,x:1})+
      B(108,288,159,83,giB(1),{k:'blue',size:26,s:1,d:.08,m:1,my:-145,md:.94})+
      tile(805,330,535,82,giB(ask)+' = '+giB(2)+' + '+giB(1),'card',{size:29,...rise(0,.15)})+
      foot("Peak workspace"+'   '+change(giB(ask),giB(2)),1,1.48,'green-ink');
  }
});

scene({
  cont: true, id: "shapes", act: 2, title: "Fewer distinct sizes leave fewer gaps",
  steps: [
    "When every batch asks for a different size, freed blocks often don't fit the next request. Padding similar lengths up to a few bucket sizes lets buffers be reused, at the cost of the padding itself.",
    "Where it's supported, try expandable segments, and test that change on its own. Capping the split size is a last resort, for failures that keep coming back with large inactive splits."
  ],
  svg() {
    return topLine("Bucket by sequence length")+
      [230,252,475,502].map((n,i)=>tile(210+260*i,162,236,65,n+' tokens','card',{size:25,...rise(0,.1*i)})).join('')+
      [256,512].map((n,i)=>tile(340+520*i,268,498,74,n+' tokens',i?'orange':'blue',{...rise(0,.64+i*.22)})).join('')+
      tile(600,401,995,96,'expandable_segments:True','card',{f:'mono',size:26,sub:"Experimental · test one change at a time",ss:21,...rise(1)})+
      foot('max_split_size_mb   ·   '+"native only · last resort",1,1.32,'orange-ink');
  }
});

scene({
  cont: true, id: "retest", act: 2, title: "Replaying the batches confirms the fix",
  steps: [
    "To confirm a fix, replay the same batches in the same order and count failures and allocator retries. Here the largest free block grew from 2 to 4 gibibytes, and the request went through.",
    "So the request failed with 4 gibibytes free because the free space lay in two blocks of 2, and a request for 3 has to fit in one."
  ],
  svg() {
    return topLine("Replay the same batches in order")+
      matchRow(islands,136,0)+matchRow(neighbors,252,0)+
      txt(600,386,"Failed requests"+'   '+change(1,0)+'      ·      Δ num_alloc_retries',{size:28,...rise(0,.8)})+
      foot("Total free"+'   '+giB(gap)+'     ·     '+"Largest block"+'   '+giB(largest(islands))+'  <  '+giB(ask),1,.3);
  }
});

// Validate every spoken number in both languages against the model.
(()=>{
  const expected={
    "start":[[3,4]],
    "ledger":[[gap],[maxA],[t.a,maxR],[t.d]],
    "compare":[[3],[22,18,4]],
    "outside":[[2],[]],
    "split":[[16,6],[2]],
    "fit":[[3,2],[4],[]],
    "evidence":[[],[4]],
    "release":[[],[6]],
    "chunk":[[2,1],[3,2]],
    "shapes":[[],[]],
    "retest":[[largest(islands),largest(neighbors)],[gap,largest(islands),ask]]
  };
  SCENES.forEach(sc=>sc.steps.forEach((line,i)=>{
    const got=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(got)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+got);
  }));
})();

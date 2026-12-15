/* ---------- the story ---------- */
const ACTS=["Storage", "Backend", "Measurement"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const unit=1024,wide=2,narrow=1,small=unit*narrow/wide;
const total=100,att=20,rest=total-att,extra=2,ratio=2,fast=att/ratio;
const storage=rest+att+extra,optimized=rest+fast+extra;
const cut=(total-optimized)/total*100,factor=+(total/optimized).toFixed(2);
const setting=()=>tile(600,100,742,76,'vllm serve MODEL --kv-cache-dtype fp8','blue',28,{f:'mono'});
const cache=()=>tile(600,447,566,76,'FP8 KV   ·   '+small+' MiB','green',33);
const legend=()=>many(3,i=>tile(310+i*295,95,270,61,["Other work","Attention + write","Conversion"][i],['blue','green','orange'][i],24));
function timing(i,a,over){
 const y=203+i*115,x=321,px=6.5,start=x+rest*px;
 return mid(164,y+9,['BF16',"FP8 storage","FP8 attention"][i],26)+
 tile((x+start)/2,y,rest*px-4,68,rest,'blue',27)+
 tile(start+a*px/2,y,a*px-3,68,a,'green',27)+
 (over?tile(start+a*px+over*px/2,y,over*px,68,'','orange')+mid(start+a*px+over*px/2,y-46,'+'+over,21,'orange-ink'):'')+
 mid(1063,y+10,(rest+a+over)+' ms',30,'ink');
}
const compare=()=>tile(600,516,635,65,total+' ms    →    '+optimized+' ms','green',34);
const result=()=>tile(600,438,624,87,factor+'×','green',45);
scene({
  id: "start", act: 0, title: "Does FP8 KV cache make prefill twice as fast?",
  steps: ["Does FP8 KV cache make prefill twice as fast?"],
  svg() {
return T(78,209,["Does FP8 KV cache", "make prefill twice as fast?"],{f:'disp',size:58,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · serving  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "bytes", act: 0, title: "FP8 halves the bytes in the KV values",
  steps: ["What FP8 surely changes is the size of what prefill writes. Suppose one prompt's keys and values fill 1 GiB in BF16, at 2 bytes per number.", "Store each number in a single byte with FP8. The same entries take 512 MiB, before scales and padding."],
  svg() {
function stripe(y,size,i){
 const count=16*size/unit;
 return reveal(i,mid(173,y+10,i?'FP8':'BF16',32)+
 many(count,j=>tile(311+j*41,y,37,91,'',i?'green':'blue',23,{s:i,d:.044*j,fx:'pop'}))+
 mid(1044,y+9,size+' MiB',29,i?'green-ink':'blue-ink'),.05);
}
return mid(600,68,"Same keys and values",33)+stripe(173,unit,0)+stripe(304,small,1)+reveal(1,cache(),.84);
  }
});
scene({
  cont: true, id: "setup", act: 0, title: "Set the cache format and check its scales",
  steps: ["To select that cache format in vLLM, set the KV cache data type to FP8 on a supported setup.", "A scale maps values into the available range. Calibrate with representative prompts, load the calibrated model, then verify that the scales were picked up."],
  svg() {
return cache()+reveal(0,setting())+
 reveal(1,tile(211,275,289,96,"Calibration prompts",'blue',25))+
 arr(368,275,446,275,1,.22)+reveal(1,tile(600,275,282,96,"Estimate scales",'orange',25),.48)+
 arr(758,275,824,275,1,.6)+reveal(1,tile(987,275,295,96,"Check loaded scales",'green',24),.93);
  }
});
scene({
  cont: true, id: "paths", act: 1, title: "Cache storage and attention math can differ",
  steps: ["That flag tells us how to store the cache. One implementation could still compute attention in BF16 and convert only on the way to the cache.", "With the FlashAttention 3 backend in vLLM, FP8 cache can also mean FP8 attention. It quantizes the queries too. Check which kernel actually ran."],
  svg() {
function branch(x,i){
 return reveal(i,tile(x,234,424,66,i?'vLLM · FlashAttention 3':"Storage only · example",i?'green':'blue',26)+
 mid(x,338,i?'Q, K, V   ·   FP8':'Q, K, V   ·   BF16',29,i?'green-ink':'blue-ink'),.16)+
 arr(x,152,x,193,i,.05)+arr(x,355,x<600?435:765,402,i,.53,'green');
}
return setting()+cache()+branch(341,0)+branch(859,1);
  }
});
scene({
  cont: true, id: "base", act: 1, title: "Time the full prompt pass",
  steps: ["How much could that change matter? Prefill processes the prompt before generation. Imagine it takes 100 milliseconds, with no prefix reuse.", "Give attention including cache writes 20 milliseconds. The other 80 go to work such as projections and the feedforward network."],
  svg() {
return G(cache(),{m:0,my:-354,x:1})+
 reveal(0,mid(600,212,"Simulated prefill",31)+tile(600,332,845,87,total+' ms','blue',37),.32,1)+
 reveal(1,legend()+timing(0,att,0))+
 reveal(1,mid(600,370,"Projection + feedforward + other work",28,'blue-ink')+
 mid(600,469,total+' − '+att+' = '+rest+' ms',39,'ink'),.52);
  }
});
scene({
  cont: true, id: "timing", act: 2, title: "The same cache size can give different times",
  steps: ["Keep the other 80 milliseconds fixed. The baseline attention path takes 20, for a total of 100.", "Suppose conversion adds 2 milliseconds with no other saving. Storing FP8 alone now takes the total to 102.", "Now suppose the faster attention kernel takes 10 milliseconds plus those 2 for conversion. The total falls to 92. Both cases use the same FP8 cache."],
  svg() {
return legend()+timing(0,att,0)+reveal(1,timing(1,att,extra),.15)+reveal(2,timing(2,fast,extra),.15)+reveal(2,compare(),.62);
  }
});
scene({
  cont: true, id: "gain", act: 2, title: "Eight milliseconds saved on the whole pass",
  steps: ["Going from 100 to 92 milliseconds cuts latency by 8 percent. The speedup is about 1.09 times in this simulation.", "The answer depends on attention’s share of the original time, its actual speedup and the extra work that remains visible."],
  svg() {
return G(compare(),{m:0,my:-418})+reveal(0,mid(600,221,"Latency reduction"+'     ('+total+' − '+optimized+') / '+total+' = '+cut+'%',32,'blue-ink')+
 mid(600,317,"Speedup"+'     '+total+' / '+optimized+' ≈ '+factor+'×',32),.44)+
 reveal(0,result(),.93,1)+
 reveal(1,tile(600,450,947,84,"Attention share   ·   kernel speed   ·   extra cost",'orange',30));
  }
});
scene({
  cont: true, id: "measure", act: 2, title: "Benchmark the same prompts on both paths",
  steps: ["Replay identical token batches on the same device and software. Warm up both runs, control prefix reuse and check the kernel trace.", "Time prefill apart from queueing and decode, and check peak memory and answer quality. FP8 halves the cache, not the prefill: in this simulation the whole pass is only 8 percent faster."],
  svg() {
return G(tile(600,450,947,84,"Attention share   ·   kernel speed   ·   extra cost",'orange',30),{m:0,my:-364})+
 reveal(0,tile(225,282,269,117,"Same tokens",'blue',28),.34)+
 many(2,i=>arr(371,283,481,219+122*i,0,.68)+reveal(0,tile(650,219+122*i,302,74,i?'FP8':'BF16',i?'green':'blue',30),.88+.15*i))+
 reveal(1,tile(1001,282,271,187,["Prefill p50 / p95","Peak memory","Quality"],'green',26))+
 reveal(1,mid(600,486,"Cache halved, prefill only "+cut+"% faster",30,'green-ink'),.52);
  }
});
const expected=[[[]],[[unit/1024,wide],[narrow,small]],[[],[]],[[],[]],[[total],[att,rest]],[[rest,att,total],[extra,storage],[fast,extra,optimized]],[[total,optimized,cut,factor],[]],[[],[cut]]];
SCENES.forEach((sc,i)=>sc.steps.forEach((s,j)=>{
 const nums=s.replace('single byte','1 byte').replace('百分之八','8 percent').replace('eight percent','8 percent').replace(/FP8|BF16|FlashAttention 3/g,'').match(/\d+(?:\.\d+)?/g)||[];
 if(sc.id==="bytes")nums.sort((a,b)=>a-b);

 if(JSON.stringify(nums.map(Number))!==JSON.stringify(expected[i][j])||cut!==8)throw Error(sc.id+' '+nums);
}));


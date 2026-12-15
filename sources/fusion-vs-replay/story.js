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
const ACTS=["Dispatch","Fusion","Replay","Timing"], RAIL=ACTS.slice();

const input=[-2,-1,0,2],a=input.map(x=>x*2),b=a.map(x=>x+1),resultVec=b.map(x=>Math.max(0,x));
const n=input.length,ops=['× 2','+ 1','ReLU'],k=ops.length,arrays=k*2,fusedIO=2;
const submit=3,each=4,fused=6,eagerTime=k*(submit+each),graphTime=submit+k*each,fusedTime=submit+fused;
const valid=n-1,us=t=>t+' μs';
const formula=()=>topLine('y = relu(x × 2 + 1)',{f:'mono'});
const kernels=(y=256,o={})=>G(ops.map((op,i)=>tile(313+285*i,y,244,84,op,'blue',{size:35})).join(''),o);
const pipe=(y,arr,col,o={})=>G(arr.map((v,i)=>tile(426+i*116,y,94,70,v,col,{size:30})).join(''),o);
const fusedBox=()=>tile(600,362,811,75,'× 2     →     + 1     →     ReLU','green',{size:32});
function rowTime(i,o={}){
 const y=168+i*123,names=['Eager','CUDA Graph',"Fused"];
 let s=txt(151,y+8,names[i],{size:24}),x=278;
 const spans=i===0?[submit,each,submit,each,submit,each]:i===1?[submit,each,each,each]:[submit,fused];
 spans.forEach((v,j)=>{
  const cpu=j===0||(i===0&&j%2===0);
  s+=B(x,y-32,v*34-4,64,v,{size:26,k:cpu?'orange':i===2?'green':'blue',r:8,fx:'grow-x',s:o.s,d:.11*j});
  x+=v*34;
 });
 return G(s+txt(x+63,y+8,us([eagerTime,graphTime,fusedTime][i]),{size:26}),o)
}


scene({
  id: "start", act: 0, title: "What can speed up a short chain of PyTorch operations?",
  steps: [
    "What can speed up a short chain of PyTorch operations?"
  ],
  svg() {
    return T(80,204,["What can speed up a short", "chain of PyTorch operations?"],{f:'disp',size:62,lh:1.22,w:760,...rise()})+
      T(81,365,"Infra 201 · Simulated case",{f:'mono',size:21,col:'ink3',s:0,d:.28})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
        '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
  }
});

scene({
  id: "ops", act: 0, title: "Python dispatches operations on whole tensors",
  steps: [
    "Such chains are common: a normalization's scale and shift, then an activation, each its own small kernel. To follow every value by hand, take a tensor of just 4 values: double each value, add 1, then replace negative results with zero. That last operation is ReLU.",
    "In eager PyTorch, each call dispatches a tensor operation. Here a compiled GPU kernel handles the elements in parallel. Python does not loop over each value."
  ],
  svg() {
    return formula()+pipe(162,input,'card',rise())+
      kernels(279,rise(0,.48))+pipe(415,resultVec,'green',rise(1,.41))+
      foot('Python    →    ATen    →    GPU',1,.89);
  }
});

scene({
  cont: true, id: "eager", act: 0, title: "Small kernels can leave gaps between launches",
  steps: [
    "Look closely at the 3 kernels. The host must submit each one. If the next launch is late, the GPU runs out of work.",
    "Use Nsight Systems to check whether the gaps reach the critical path. Long kernels may already hide the host work."
  ],
  svg() {
    return formula()+kernels(279)+
     ops.map((_,i)=>G(tile(208+i*285,160,145,53,"Launch",'orange',{size:21})+
       arrow(208+i*285,193,290+i*285,231,0,.25+i*.25,'orange'),rise(0,i*.21))).join('')+
     G(seq(2).map(i=>B(439+i*285,237,33,84,'',{k:'orange',r:6,dash:true})).join('')+
      txt(600,408,'Nsight Systems',{size:35}),pop(1))+
     foot("Check exposed gaps",1);
  }
});

scene({
  cont: true, id: "memory", act: 1, title: "Intermediate tensors add reads and writes",
  steps: [
    "There is a second cost. Each kernel reads a full array and writes another one. The next kernel reads that intermediate result back.",
    "That makes 6 array accesses for the chain. These are logical reads and writes. Cache hits can reduce actual traffic to device memory."
  ],
  svg() {
    return formula()+kernels(279)+
      [input,a,b,resultVec].map((v,i)=>G(txt(150+i*300,i%2?390:178,v.join('   '),{size:26,f:'mono'})+
       (i<k?arrow(150+i*300,i%2?353:193,249+i*285,i%2?327:227,0,.21*i):'')+
       (i?arrow(358+(i-1)*285,i%2?332:231,433+(i-1)*300,i%2?358:191,0,.21*i,'orange'):''),rise(0,.21*i))).join('')+
      foot(k+' × ('+"Read + write"+')   =   '+arrays+' × N',1);
  }
});

scene({
  cont: true, id: "fuse", act: 1, title: "One fused kernel can keep intermediates in registers",
  steps: [
    "Try torch.compile. For compatible pointwise operations, TorchInductor can generate one kernel. Each thread can keep its intermediate values in registers.",
    "Now the fused kernel reads the input and writes the output. Logical accesses fall from 6 array lengths to 2. Check the generated code and kernel count to confirm fusion."
  ],
  svg() {
    return formula()+G(kernels(279),{m:0,my:-92,md:.22})+
      seq(k).map(i=>arrow(313+285*i,249,313+285*i,310,0,.69)).join('')+G(fusedBox(),rise(0,1.1))+
      foot('TorchInductor    ·    '+change(arrays+'N',fusedIO+'N'),1);
  }
});

scene({
  cont: true, id: "tvm", act: 1, title: "TVM can target a different processor",
  steps: [
    "What if we want to run this expression on another processor? TVM offers a separate compiler path. It can optimize a graph and decide how to implement its operators for the target.",
    "For example, compare a vectorized CPU loop with GPU threads for the same elements. Tune the schedule on the target and verify the result. PyTorch does not require TVM for the previous fusion."
  ],
  svg() {
    return formula()+G(fusedBox(),{x:0,xd:.5})+
      tile(600,191,440,78,"TVM · graph optimization",'blue',rise())+
      [ "CPU · vector loop","GPU · threads" ].map((v,i)=>{
       const x=322+556*i;
       return arrow(600,243,x,320,1,.15)+tile(x,374,430,74,v,'green',rise(1,.6))
      }).join('')+foot("Tune and verify on the target",1,1);
  }
});

scene({
  cont: true, id: "replay", act: 2, title: "CUDA Graph replay can keep all 3 kernels",
  steps: [
    "Go back to the original GPU version. Suppose its kernels are already efficient but the host keeps submitting them too late. Warm up on a side stream, then capture the fixed sequence.",
    "Replay the CUDA Graph with a single graph launch. The same 3 kernels still run. This change tackles submission overhead and leaves intermediate arrays in place."
  ],
  svg() {
    return formula()+kernels(339,rise())+
      tile(600,185,352,69,"One graph launch",'orange',rise(1))+
      seq(k).map(i=>arrow(600,227,313+285*i,285,1,.2+i*.11,'orange')).join('')+
      foot('CUDA Graph    ·    '+k+' kernels    ·    '+arrays+'N',1);
  }
});

scene({
  cont: true, id: "shape", act: 2, title: "New values can reuse the same addresses",
  steps: [
    "Standard PyTorch graph replay uses the same addresses and shapes. Copy fresh input into a long-lived buffer. Keep the control flow fixed and use only operations safe to capture.",
    "Our buffer fits 4 values. For 3 values, pad the last slot and ignore its output. This works for independent elements. Attention needs a correct mask.",
    "For larger inputs, use another captured size or fall back to eager execution. Include padding, copies, capture time and graph memory in the comparison."
  ],
  svg() {
    return formula()+tile(600,185,352,69,"One graph launch",'orange')+
     G(pipe(298,input,'blue'),{s:0,x:1})+
     G(pipe(298,input.slice(0,valid),'blue')+tile(426+valid*116,298,94,70,'pad','orange')+
     pipe(406,resultVec.slice(0,valid),'green')+tile(426+valid*116,406,94,70,'×','panel'),rise(1))+
     foot("Fixed buffer"+'   ·   '+n,0,.3,'blue-ink',1)+
     foot("Another bucket or eager execution",2);
  }
});

scene({
  cont: true, id: "timing", act: 3, title: "Fewer launches and less traffic save different amounts",
  steps: [
    "Compare two separate changes. Suppose each exposed launch costs 3 microseconds and each original kernel takes 4. Eager execution takes 21 microseconds with no overlap.",
    "With one graph launch and the original kernels, replay takes 15 microseconds in steady state.",
    "Suppose the fused kernel runs in 6 microseconds. With its launch, the total is 9. These are illustrative times. Measure both paths after warmup with the same input already on the device."
  ],
  svg() {
    return topLine("Exposed launch"+'   '+us(submit)+'      ·      '+"GPU work"+'   '+us(each)+' / kernel')+
      rowTime(0,rise())+rowTime(1,rise(1))+rowTime(2,rise(2))+
      foot("Steady state · inputs on device",2,.65);
  }
});

scene({
  cont: true, id: "answer", act: 3, title: "Choose the change that matches the trace",
  steps: [
    "If intermediate traffic dominates, test fusion and check the bytes. If host gaps dominate, test graph replay and check the timeline. You can combine them if capture is safe.",
    "Time enough repetitions to include setup costs. Synchronize around the measured region, check valid outputs, and retest at the original request lengths."
  ],
  svg() {
    return topLine('Eager    ·    '+us(eagerTime))+
      rowTime(1,rise())+rowTime(2,rise(0,.47))+
      txt(600,175,"Launch gaps → replay      ·      Array traffic → fusion",{size:29,...rise()})+
      foot("Setup + repeated runs + output check",1);
  }
});

// Validate every spoken number in both languages against the model.
(()=>{
  const expected={
    "start":[[]],
    "ops":[[n,1],[]],
    "eager":[[k],[]],
    "memory":[[],[arrays]],
    "fuse":[[],[arrays,fusedIO]],
    "tvm":[[],[]],
    "replay":[[],[k]],
    "shape":[[],[n,valid],[]],
    "timing":[[submit,each,eagerTime],[graphTime],[fused,fusedTime]],
    "answer":[[],[]]
  };
  SCENES.forEach(sc=>sc.steps.forEach((line,i)=>{
    const got=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
    if(JSON.stringify(got)!==JSON.stringify(expected[sc.id][i]))throw Error(sc.id+'/'+i+' '+got);
  }));
})();

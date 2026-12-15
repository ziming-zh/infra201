/* ---------- the story ---------- */
const ACTS = ["Where the checkpoint splits", "Protecting the snapshot", "Restoring the same step"], RAIL = ["Shard reads", "Isolation", "Recovery"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:26,w:640,f:'disp',...o});
// A toy model has one scalar on each shard. Each update transfers a unit.
const old=[1,9], delta=1;
const update=p=>[p[0]+delta,p[1]-delta], sum=p=>p[0]+p[1];
const total=sum(old),nextPair=update(old),mixed=[old[0],nextPair[1]],wrong=update(mixed);
const copyTime=4,writeTime=6,ready=3,finish=copyTime+writeTime,crash=7;
const color=['blue','orange'], cellX=(x,i)=>x+(i-.5)*140;
const unit=(x,y,v,k,o={})=>B(x-61,y-43,122,86,String(v),{k,r:13,f:'mono',size:42,...o});
function pair(x,y,p,k,o={}){
 return G(p.map((v,i)=>unit(cellX(x,i),y,v,Array.isArray(k)?k[i]:k)).join(''),o);
}
const names=["Before update","After update"], px=[270,930];
const model=(i,o={})=>G(mid(px[i],92,names[i],{col:color[i]+'-ink'})+
  pair(px[i],173,i?nextPair:old,color[i]),o);
const advance=(o={})=>G(mid(600,136,'+'+delta+'     /     −'+delta,{f:'mono',size:28})+
 AR(429,174,771,174,{col:'ink2',sw:3,fx:'',hs:16}),o);
const sumLabel=(i,o={})=>mid(px[i],281,"Sum  "+total,{f:'mono',size:27,...o});
const saved=(i,o={})=>unit(cellX(600,i),386,mixed[i],color[i],o);
const take=(i,o={})=>ARC([cellX(px[i],i),226,cellX(px[i],i),308,cellX(600,i),246,cellX(600,i),329],{col:color[i],sw:4,...o});
const safeTitle=(o={})=>mid(600,76,"Protect the source",{size:33,...o});
const ms=v=>v+" ms",cx=v=>245+82*v;
const timeAxis=(o={})=>G(T(58,147,"Time",{w:620,size:23})+L(cx(0),142,cx(finish),142,{sw:2})+
 [0,copyTime,finish].map(v=>L(cx(v),137,cx(v),150,{sw:3})+
 mid(cx(v),123,ms(v),{f:'mono',size:21})).join(''),o);
const slice=(from,to,y,k,str,o={})=>B(cx(from),y-31,cx(to)-cx(from),62,str,{k,r:10,size:24,...o});
const copyBar=(o={})=>slice(0,copyTime,205,'blue',"Copy both shards",o);
const writeBar=(o={})=>slice(copyTime,finish,205,'green',"Write and publish",o);
const lane=(o={})=>T(58,213,"Save",{size:25,w:650,...o});
const clock=()=>timeAxis()+lane()+copyBar()+writeBar();
const requestLine=(o={})=>G(L(cx(ready),243,cx(ready),354,{col:'ink2',sw:2,dash:true})+
 mid(cx(ready),379,ms(ready),{size:21,f:'mono'})+T(58,318,"Update",{w:650,size:25}),o);
function held(end,o={}){
 const a=cx(ready),b=cx(end),w=b-a;
 let s=B(a,280,w,60,'',{k:'orange',r:8});
 for(let x=a+10;x<b-20;x+=16)s+=L(x,334,x+13,286,{sw:2,col:'orange'});
 return G(s+badge(b,310,17,'ok')+
 mid(w<170?b+150:(a+b)/2,w<170?319:372,"Wait  "+ms(end-ready),{size:23,col:'orange-ink'}),o);
}
const copyLabel=(o={})=>G(mid(295,426,"Live weights",{size:22})+mid(905,426,"Private copy",{size:22}),o);
const publication=(o={})=>G(B(737,359,336,105,"Published",{k:'green',sub:ms(finish),size:27,ss:23})+badge(1068,362,19,'ok'),o);
const replay=(p,a,y,title,k,o={})=>G(T(75,y+9,title,{size:26,w:680})+
 pair(455,y,p,k)+AR(615,y,736,y,{fx:'',sw:3,col:'ink2'})+
 pair(900,y,a,k==='red'?'red':'green')+badge(1070,y,21,k==='red'?'bad':'ok'),o);
const refRow=(o={})=>replay(old,nextPair,167,"Reference",'blue',o);
const goodRow=(o={})=>replay(old,nextPair,310,"Protected",'blue',o);
const columns=(o={})=>G(mid(455,78,"At save",{size:24})+mid(900,78,"Next step",{size:24}),o);
const slot=(x,label,k,o={})=>B(x-114,126,228,80,label,{k,size:24,r:12,...o});

scene({
  id: "start", act: 0, title: "Can a complete checkpoint contain a state that never existed?",
  steps: [
    "Can a complete checkpoint contain a state that never existed?"
  ],
  svg() {
    return T(78,212,["Can a complete checkpoint contain", "a state that never existed?"],{f:'disp',size:59,w:760,lh:1.18,s:0,fx:'rise'})+
      T(81,384,"Infra 201 · simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "pair", act: 0, title: "Each update moves one unit from right to left",
  steps: [
    "To follow that background copy one value at a time, shrink the model to two weights, one on each shard. At a step boundary the left weight is 1 and the right weight is 9.",
    "Each update adds one to the left and subtracts one from the right. The next committed pair is 2 and 8.",
    "In this example every committed pair adds up to 10. That gives us a quick check on a saved pair."
  ],
  svg() {
    return model(0,{s:0,fx:'rise'})+advance({s:1,fx:'grow-x'})+model(1,{s:1,d:.8,fx:'rise'})+
     sumLabel(0,{s:2})+sumLabel(1,{s:2,d:.3})+
     G(L(px[0],314,px[0],405,{sw:2})+L(px[1],314,px[1],405,{sw:2})+
     L(px[0],405,px[1],405,{sw:2})+B(448,363,304,84,"Same sum",{k:'green',size:27}),{s:2,d:.8,fx:'rise'});
  }
});

scene({
  cont: true, id: "mixed", act: 0, title: "A background copy can straddle an update",
  steps: [
    "Ask a background worker to save the earlier pair. It reads the left shard first and gets 1.",
    "Training keeps going. The update finishes before the worker reaches the right shard.",
    "The worker reads 8 on the right. Both files finish writing, but the saved pair adds up to 9."
  ],
  svg() {
    return model(0)+take(0,{s:0,d:.24})+saved(0,{s:0,d:1.15,fx:'pop'})+
     advance({s:1,fx:'grow-x'})+model(1,{s:1,d:.7,fx:'rise'})+take(1,{s:2})+saved(1,{s:2,d:.92,fx:'pop'})+
     mid(600,302,"Saved",{s:0,d:.85,size:24})+
     mid(600,492,mixed.join(' + ')+' = '+sum(mixed)+' ≠ '+total,{s:2,d:1.6,fx:'rise',size:36,col:'red-ink',f:'mono'});
  }
});

scene({
  cont: true, id: "inspect", act: 0, title: "A file can be intact and come from the wrong step",
  steps: [
    "Both saved values are intact. A checksum computed on each copy can confirm that the bytes on disk match that copy.",
    "The two reads crossed an update. Real models rarely have a simple sum to check. We need to control when training can change the weights."
  ],
  svg() {
    return saved(0)+saved(1)+[0,1].map(i=>badge(cellX(600,i)+47,346,18,'ok',{s:0,d:i*.23,fx:'pop'})).join('')+
     mid(600,492,"File checks passed",{s:0,x:1,d:.6,col:'green-ink'})+
     model(0,{s:0,d:.8})+take(0,{s:0,d:1.1})+model(1,{s:0,d:1.25})+take(1,{s:0,d:1.44})+
     safeTitle({s:1,d:.42,fx:'rise'})+
     B(396,460,408,66,"Read before updating",{k:'blue',size:26,s:1,d:.87,fx:'rise'});
  }
});

scene({
  cont: true, id: "wait", act: 1, title: "Holding the next update through the entire save works",
  steps: [
    "One way to protect the source is to block the next update. Suppose the copy takes 4 milliseconds, including both shards.",
    "Writing and publishing the checkpoint takes another 6 milliseconds. The saved pair is now consistent.",
    "Suppose training wants to update at 3 milliseconds. Waiting for the whole save blocks it for 7 milliseconds."
  ],
  svg() {
    return safeTitle()+timeAxis({s:0})+lane({s:0})+copyBar({s:0,fx:'grow-x',d:.4})+
     writeBar({s:1,fx:'grow-x'})+pair(600,469,old,'blue',{s:1,d:.74,fx:'pop'})+
     requestLine({s:2})+held(finish,{s:2,d:.42,fx:'grow-x'});
  }
});

scene({
  cont: true, id: "stage", act: 1, title: "Release the source once the copy is independent",
  steps: [
    "During that wait, the writer needs the original weights only until the last read finishes. Give it a separate buffer for both values.",
    "At 4 milliseconds the copy is complete. Every later write to storage will read this buffer. Keep the buffer unchanged until those reads finish.",
    "Training can now update its own weights. It waited just 1 millisecond. The saved copy still holds the original pair."
  ],
  svg() {
    return clock()+requestLine()+held(finish,{x:1})+copyLabel({s:0,d:.4})+
     pair(600,469,old,'blue',{m:0,mx:-305,my:17,md:.1,x:2})+
     pair(905,486,old,'blue',{s:0,d:1.15,fx:'pop'})+AR(450,486,735,486,{s:0,x:1,d:.35,col:'blue',sw:3})+
     G(L(cx(copyTime),145,cx(copyTime),270,{col:'blue',sw:3})+badge(1036,448,19,'ok'),{s:1,d:.55,fx:'pop'})+
     held(copyTime,{s:2,fx:'grow-x'})+pair(295,486,nextPair,'orange',{s:2,d:.5,fx:'rise'});
  }
});

scene({
  cont: true, id: "durable", act: 1, title: "A safe copy can still be lost before publication",
  steps: [
    "The copy is safe from training updates. What if the machine fails at 7 milliseconds and takes that buffer with it?",
    "Our recovery code can still use the previous published checkpoint. The new files are incomplete at that instant.",
    "Without the failure, all shards reach durable storage and the manifest is published at 10 milliseconds. Now recovery can select this version."
  ],
  svg() {
    return clock()+G(L(cx(crash),125,cx(crash),166,{col:'red',sw:4})+badge(cx(crash),143,19,'bad')+
     L(cx(crash),238,cx(crash),258,{col:'red',sw:3})+mid(cx(crash),290,"Failure at "+ms(crash),{size:26,col:'red-ink'}),{s:0,x:2,d:.3,fx:'rise'})+
     B(128,359,336,105,"Previous checkpoint",{s:1,fx:'rise',k:'blue',size:25})+
     B(737,359,336,105,"Incomplete",{s:1,x:2,d:.35,fx:'rise',k:'red',size:25})+
     AR(488,410,705,410,{s:2,col:'green',sw:3})+publication({s:2,d:.65,fx:'pop'})+
     L(cx(finish),238,cx(finish),330,{s:2,fx:'draw',sw:3,col:'green'});
  }
});

scene({
  cont: true, id: "verify", act: 2, title: "Replay the very next update from the saved weights",
  steps: [
    "Restore that published pair. Feed the same next input and apply the same update as the uninterrupted run.",
    "The protected copy reaches 2 and 8, exactly matching the reference in this example.",
    "Repeat from the mixed pair. The result is 2 and 7. The error survived the update."
  ],
  svg() {
    return publication({m:0,my:46,mx:-314,ms:.8,x:1})+
     columns({s:0,d:.55})+refRow({s:0,d:.88,fx:'rise'})+goodRow({s:1,d:.27,fx:'rise'})+
     replay(mixed,wrong,453,"Mixed",'red',{s:2,d:.15,fx:'rise'});
  }
});

scene({
  cont: true, id: "scope", act: 2, title: "Protect the rest of the training state at the same boundary",
  steps: [
    "Matching weights are only part of a real restart. The optimizer may need its saved momentum and learning rate schedule.",
    "Bind the sample position and random state to that same step. Otherwise even a correct model can receive a different next batch.",
    "After a test restart, compare the next inputs and the next update against a continuous run. Set numerical tolerances before testing."
  ],
  svg() {
    return goodRow()+columns({x:0})+refRow({x:0})+
     slot(186,"Weights",'blue',{s:0,d:.5,fx:'rise'})+slot(462,"Optimizer",'orange',{s:0,d:.74,fx:'rise'})+
     slot(738,"Sample position",'orange',{s:1,fx:'rise'})+slot(1014,"Random state",'orange',{s:1,d:.24,fx:'rise'})+
     G(L(186,217,1014,217,{sw:3,col:'blue'})+L(600,217,600,245,{sw:3,col:'blue'}),{s:1,d:.8})+
     B(269,441,662,78,"Same inputs · same next update",{s:2,d:.2,fx:'rise',k:'green',size:27});
  }
});

scene({
  id: "answer", act: 2, title: "Both files finished, but the reads crossed an update",
  steps: [
    "The save mixed two steps because training changed the weights between shard reads.",
    "Keep a consistent copy at the chosen boundary. With spare memory for that copy, training can overlap the write to storage.",
    "Let recovery see the new version only after it is durable and published, and verify the next update. Then a complete checkpoint is also one real step."
  ],
  svg() {
    return ["Two reads across an update","One isolated snapshot","Publish, then verify recovery"].map((t,i)=>{
     const y=122+i*156;
     const icon=i===0?pair(250,y,mixed,color):i===1?pair(250,y,old,'blue'):pair(250,y,nextPair,'green');
     return G(icon+badge(414,y,20,i===0?'bad':'ok')+T(471,y+10,t,{f:'disp',size:32,w:670}),{s:i,fx:'rise'});
    }).join('');
  }
});

const expected = {
  start:[[]],
  pair:[[old[0],old[1]], [nextPair[0],nextPair[1]], [total]],
  mixed:[[old[0]], [], [mixed[1],sum(mixed)]],
  inspect:[[], []],
  wait:[[copyTime], [writeTime], [ready,finish-ready]],
  stage:[[], [copyTime], [copyTime-ready]],
  durable:[[crash], [], [finish]],
  verify:[[], [nextPair[0],nextPair[1]], [wrong[0],wrong[1]]],
  scope:[[], [], []],
  answer:[[], [], []]
};
SCENES.forEach(sc=>sc.steps.forEach((line,j)=>{
  const n=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(n)!==JSON.stringify(expected[sc.id][j])) throw Error(sc.id+'-'+j+' '+n+' expected '+expected[sc.id][j]);
}));

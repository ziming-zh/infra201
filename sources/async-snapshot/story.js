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
      T(81,384,"Infra 201 · state and recovery  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "pair", act: 0, title: "Each update moves one unit from right to left",
  steps: [
    "To follow the background copy one value at a time, shrink the model to two weights, one on each shard. Between two steps, the left weight is 1 and the right one is 9.",
    "Each update moves one unit from the right weight to the left, so the next pair to be committed is 2 and 8.",
    "That means every committed pair adds up to 10, which gives a quick way to check any saved pair."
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
    "Now a background worker starts saving the first pair. It reads the left shard first and gets 1.",
    "Training doesn't wait for it, so the update finishes before the worker gets to the right shard.",
    "So on the right it reads 8. Both files are written in full, but the saved pair adds up to 9."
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
    "Each saved value is intact, and a checksum taken on each copy confirms that the bytes on disk match what was copied.",
    "But the two reads fell on either side of an update. A real model has no handy sum that would catch this, so you have to control when training is allowed to change the weights."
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
  cont: true, id: "wait", act: 1, title: "Blocking the update for the whole save works",
  steps: [
    "One way to protect the weights is to hold back the next update until the save is over. Say copying both shards takes 4 milliseconds.",
    "Writing and publishing the checkpoint takes another 6 milliseconds, and the saved pair comes out consistent.",
    "But if training wants to update at 3 milliseconds, it's stuck waiting for 7 milliseconds until the whole save is done."
  ],
  svg() {
    return safeTitle()+timeAxis({s:0})+lane({s:0})+copyBar({s:0,fx:'grow-x',d:.4})+
     writeBar({s:1,fx:'grow-x'})+pair(600,469,old,'blue',{s:1,d:.74,fx:'pop'})+
     requestLine({s:2})+held(finish,{s:2,d:.42,fx:'grow-x'});
  }
});

scene({
  cont: true, id: "stage", act: 1, title: "Let training go once the copy is separate",
  steps: [
    "Most of that wait is unnecessary, because the writer only needs the original weights until its last read. So give it a separate buffer to copy both values into.",
    "At 4 milliseconds the copy is done, and from then on every write to storage reads from the buffer, which has to stay unchanged until those writes finish.",
    "So training can update its own weights right away, after waiting only 1 millisecond, and the saved copy still holds the original pair."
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
    "The copy is now safe from training. But what if the machine fails at 7 milliseconds and takes the buffer with it?",
    "Then recovery falls back on the previous published checkpoint, because at that moment the new files are still incomplete.",
    "Without the failure, every shard reaches durable storage and the manifest is published at 10 milliseconds. Only from then on can recovery choose this version."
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
    "To check the save, restore that published pair and apply the same next update, with the same input, as the run that never stopped.",
    "The protected copy reaches 2 and 8, exactly what the reference run got.",
    "Starting from the mixed pair gives 2 and 7 instead, so the error carries on into training."
  ],
  svg() {
    return publication({m:0,my:46,mx:-314,ms:.8,x:1})+
     columns({s:0,d:.55})+refRow({s:0,d:.88,fx:'rise'})+goodRow({s:1,d:.27,fx:'rise'})+
     replay(mixed,wrong,453,"Mixed",'red',{s:2,d:.15,fx:'rise'});
  }
});

scene({
  cont: true, id: "scope", act: 2, title: "Save the rest of the state from the same step",
  steps: [
    "A real restart needs more than matching weights. The optimizer may need its saved momentum and where it is in the learning rate schedule.",
    "The sample position and the random state have to come from that same step too, or a correct model can still get a different next batch.",
    "So after a practice restart, compare the next inputs and the next update with a run that never stopped. If the numbers can differ slightly, decide how much is acceptable before you test."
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
    "So the save mixed two steps because training changed the weights between the two shard reads.",
    "If you have the spare memory, first copy every shard from the same step into a separate buffer, and then training can go on while that copy is written to storage.",
    "Recovery should only see the new version once it's durable and published, and the next update should be checked against a run that never stopped. Then a complete checkpoint is also a step the model went through."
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

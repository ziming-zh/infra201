/* ---------- the story ---------- */
const ACTS = ["Splitting a batch", "Admitting a replica", "Checking the next update"], RAIL = ["Batch", "Rejoin", "Verify"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:26,w:640,f:'disp',...o});
// Each step has six equally weighted draws. IDs refer to draws in this window.
const n=6, full=3, live=full-1, k=40;
const ids=Array.from({length:n},(_,i)=>i);
const batch=i=>ids.map(j=>n*i+j+1);
const docs=['P','Q','P','R','S','T'];
const split=(i,count)=>Array.from({length:count},(_,r)=>batch(i).slice(r*n/count,(r+1)*n/count));
const pending=[...split(2,live),split(2,full).at(-1)];
const dup=pending.flat().filter((v,i,all)=>all.indexOf(v)!==i);
const contributions=ids.map(i=>i+1);
const sum=contributions.reduce((a,b)=>a+b,0),avg=sum/n;
const who=['A','B','C','D'],colors=['blue','green','orange','orange'];
const xx=i=>355+i*141,yy=i=>211+i*113;
const stepNo=s=>"Step "+s;
const rep=(i,r=i,col=colors[i],o={})=>B(78,yy(r)-35,176,70,"Replica "+who[i],{k:col,size:24,...o});
const tile=(i,y,v,k,o={})=>B(xx(i)-58,y-34,116,68,String(v),{k,size:29,f:'mono',r:12,...o});
const drawRow=(a,o={})=>G(T(81,109,"Draw ID",{size:24,w:650})+
 batch(a).map((v,i)=>tile(i,101,v,'card')).join(''),o);
function row(a,count,r,j=r,o={}){
 const chunk=split(a,count)[r];
 return G(rep(j,r)+chunk.map(v=>tile(batch(a).indexOf(v),yy(r),v,colors[j])).join(''),o);
}
const claimLines=(count,r,opts={})=>G(split(0,count)[r].map(id=>L(xx(id-1),144,xx(id-1),yy(r)-45,
  {col:colors[r],sw:2,dash:true})).join(''),opts);
const version=(i)=>'v'+(i+1);
const committed=(t,o={})=>B(388,489,424,59,stepNo(t)+'   ·   '+version(t-k)+'   ·   '+"Committed",{k:'green',size:24,r:25,...o});
const roster=(t,labels,tag,col='blue',o={})=>B(88,58,1024,88,stepNo(t)+'     ·     '+labels+'     ·     '+tag,{k:col,size:28,r:15,...o});
const install=(o={})=>roster(k+1,version(2)+'     ·     A  B  D',"Proposed",'blue',o);
const stamp=(x,text,k,o={})=>B(x-123,234,246,84,text,{k,r:14,size:24,...o});
const tagD=(o={})=>rep(3,2,'orange',o);
const ver=(i,v,o={})=>mid(276,yy(i)+6,version(v),{size:17,f:'mono',col:'ink2',...o});
const stampD=(o={})=>B(342,402,446,70,"D   ·   State installed",{size:24,k:'green',...o});
const issue=(o={})=>G(rep(3,2,'red')+dup.map(v=>tile(batch(2).indexOf(v),yy(2),v,'red')).join(''),o);
const failed=(o={})=>G(B(344,398,511,80,"D   ·   Installation failed",{size:25,k:'red'})+
 badge(858,397,19,'bad'),o);
const reset=(o={})=>B(671,218,434,118,"Uncertain",{sub:"Restore together",k:'orange',size:27,ss:23,...o});
const keep=(o={})=>B(95,218,434,118,"A + B verified",{sub:"Keep the group",k:'blue',size:27,ss:23,...o});
const ack=(i,o={})=>badge(1144,yy(i),18,'ok',o);
const checks=(o={})=>G(["Input order","Optimizer","Next weights"].map((w,i)=>
 B(114+334*i,450,306,79,w,{k:'green',r:12,size:24})+badge(414+334*i,450,16,'ok')).join(''),o);
function reference(count,y,labels,o={}){
 return G(B(65,y-34,178,68,labels,{k:'card',size:25})+
  contributions.map((v,i)=>B(288+i*90,y-33,78,66,String(v),{k:colors[Math.floor(i/(n/count))],size:26,f:'mono'})).join('')+
  mid(982,y+8,sum+' ÷ '+n+' = '+avg,{size:25,f:'mono'}),o);
}
if(dup.length!==n/full || split(2,full).flat().join()!==split(2,live).flat().join()) throw Error('draws');

scene({
  id: "start", act: 0, title: "Who owns the next batch when a replica rejoins?",
  steps: [
    "Who owns the next batch when a replica rejoins?"
  ],
  svg() {
    return T(78,212,["Who owns the next batch", "when a replica rejoins?"],{f:'disp',size:59,w:760,lh:1.18,s:0,fx:'rise'})+
      T(81,384,"Infra 201 · simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "draws", act: 0, title: "Every draw has its own position",
  steps: [
    "A replica is a group of workers with its own full copy of the model. To track each replica's share by hand, give every update just 6 equally weighted draws, each at its own position in the input sequence.",
    "The same document can appear again. Keep both draws when their positions differ."
  ],
  svg() {
    return drawRow(0,{s:0,fx:'rise'})+T(81,297,"Document",{size:24,w:650,s:1})+
     docs.map((v,i)=>{
     const x=xx(i),same=docs.filter(w=>w===v).length>1;
     return G(L(x,144,x,237,{col:'line2',sw:3,dash:true})+
     tile(i,290,v,same?'orange':'blue')+
     (same?L(x,330,x,371,{col:'orange',sw:3}):''),{s:1,fx:'rise',d:.07*i});
     }).join('')+
     G(L(xx(0),371,xx(2),371,{sw:3,col:'orange'})+
     mid(xx(1),419,"Same source",{col:'orange-ink',size:25}),{s:1,d:.85,fx:'rise'});
  }
});

scene({
  cont: true, id: "split", act: 0, title: "One update spans the whole group",
  steps: [
    "Assign those positions to 3 replicas: A, B and C.",
    "Each replica gets 2 draws. Combine their contributions and commit the update as step 40."
  ],
  svg() {
    return drawRow(0)+[0,1,2].map(i=>rep(i,i,colors[i],{s:0,d:.22*i,fx:'pop'})+
     claimLines(full,i,{s:1,d:i*.24,x:2})+
     G(split(0,full)[i].map(v=>tile(v-1,yy(i),v,colors[i])).join(''),{s:1,d:.36+i*.24,fx:'rise'})).join('')+
     committed(k,{s:1,d:1.38,fx:'pop'});
  }
});

scene({
  cont: true, id: "shrink", act: 0, title: "After a failure the next batch still has the same size",
  steps: [
    "After that commit, replica C fails. Suppose this runtime can safely reform the group from a verified boundary.",
    "The remaining replicas take the next 6 draws. Each handles 3. Keep the same total weight and normalize across the whole batch.",
    "They commit step 41 together. Record which draws were consumed before planning another change."
  ],
  svg() {
    return rep(0)+rep(1)+rep(2,2,'orange',{x:1})+committed(k,{x:1})+
     badge(252,yy(2)-29,18,'bad',{s:0,x:1,fx:'pop'})+
     mid(610,yy(2)+8,"C unavailable",{s:0,x:1,col:'red-ink'})+
     drawRow(1,{s:1})+[0,1].map(i=>claimLines(live,i,{s:1,d:i*.25})+
     G(split(1,live)[i].map(v=>tile(batch(1).indexOf(v),yy(i),v,colors[i])).join(''),{s:1,d:.4+i*.25,fx:'rise'})).join('')+
     committed(k+1,{s:2,fx:'pop'});
  }
});

scene({
  cont: true, id: "prepare", act: 1, title: "The replacement needs state from a specific step",
  steps: [
    "A replacement called D has warmed up. To join at this boundary, it needs a consistent copy of the state from step 41.",
    "Transfer model weights, optimizer history and training progress. Prepare the random streams for the new layout.",
    "D confirms installation. The input workers still have to agree on the assignments for the next batch."
  ],
  svg() {
    return committed(k+1,{m:0,my:-135,md:.12,x:1})+install({s:0,d:.72,fx:'rise'})+
     tagD({s:0,d:.78,fx:'pop'})+
     ["Weights","Optimizer","Step and RNG"].map((t,i)=>stamp(285+315*i,t,'blue',{s:1,fx:'rise',d:.24*i})).join('')+
     AR(278,437,328,437,{s:2,col:'green',sw:3})+stampD({s:2,d:.56,fx:'pop'})+
     B(823,402,278,70,"Routes pending",{s:2,d:.96,k:'orange',size:23,fx:'pop'});
  }
});

scene({
  cont: true, id: "overlap", act: 1, title: "Combining old and new assignments repeats two draws",
  steps: [
    "Look at the proposed batch for step 42. A and B still use the old split of 3 draws each.",
    "D uses the new split. It asks for positions 17 and 18. B already claimed both.",
    "That makes 8 claims for 6 draws. Stop before computation. Even a correct copy of the weights cannot fix these assignments."
  ],
  svg() {
    return tagD({x:1})+drawRow(2,{s:0,fx:'rise'})+
     ver(0,1,{s:0,d:.4})+ver(1,1,{s:0,d:.68})+ver(2,2,{s:1,d:.3})+
     row(2,live,0,0,{s:0,d:.38,fx:'rise'})+row(2,live,1,1,{s:0,d:.65,fx:'rise'})+
     issue({s:1,d:.2,fx:'rise'})+dup.map((v,i)=>{
     const x=xx(batch(2).indexOf(v));
     return G(L(x,yy(1)+37,x,yy(2)-36,{col:'red',sw:4})+badge(x,yy(1)+56,16,'bad'),{s:1,d:.76+.22*i,fx:'pop'});
     }).join('')+B(312,492,576,58,pending.flat().length+" claims for "+n+" draws",{k:'red',r:21,size:25,s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "agree", act: 1, title: "The routes and the training group must switch together",
  steps: [
    "Keep the new assignments pending. Prepare the full split for A, B and D under one membership version.",
    "Check the last committed step, the membership version and the draw ranges on every participant. Wait for the last acknowledgment.",
    "Only then activate the new group and its routes together. Each replica gets 2 draws and every position appears once."
  ],
  svg() {
    return drawRow(2)+[0,1,2].map(i=>ver(i,2,{s:0,d:i*.24})).join('')+
     [0,1,3].map((v,i)=>row(2,full,i,v,{s:0,d:i*.24,fx:'rise'})).join('')+
     B(351,489,498,59,stepNo(k+1)+'    ·    '+"A B D pending",{s:0,x:2,k:'orange',size:23,d:.65,r:25})+
     [0,1,2].map(i=>ack(i,{s:1,d:.24+i*.68,fx:'pop'})).join('')+
     B(351,489,498,59,stepNo(k+2)+'    ·    '+"A B D active",{s:2,k:'green',size:23,r:25,fx:'pop'});
  }
});

scene({
  cont: true, id: "abort", act: 1, title: "A failed installation needs a safe way back",
  steps: [
    "What if D fails during installation, before activation? Cancel the pending change and block work from the canceled version.",
    "If A and B still agree on the committed state and the old group is safe, keep that group. Split the same batch between them.",
    "If the active version is uncertain, stop and recover together from a verified checkpoint. Replay any work lost since then."
  ],
  svg() {
    return drawRow(2)+failed({s:0,fx:'pop'})+keep({s:1,fx:'rise'})+
     L(599,220,599,331,{s:2,fx:'draw',sw:2})+reset({s:2,d:.27,fx:'rise'});
  }
});

scene({
  cont: true, id: "test", act: 2, title: "A different split should preserve the next update",
  steps: [
    "Test both safe paths from the same committed state. Give the next 6 draws these scalar gradient contributions.",
    "Both splits produce a sum of 21 and a mean of 3.5. The model sees the same gradient in this example.",
    "In a real test, compare the ordered input positions, the optimizer state and the updated weights against a continuous run. Agree on numerical tolerances first."
  ],
  svg() {
    return drawRow(2)+
     G(T(80,230,"Gradients",{size:25,w:650})+contributions.map((v,i)=>tile(i,221,v,'blue')).join(''),{s:0,x:1,fx:'rise'})+
     reference(live,229,'A B',{s:1,d:.42,fx:'rise'})+reference(full,350,'A B D',{s:1,d:1.02,fx:'rise'})+
     checks({s:2,fx:'rise'});
  }
});

scene({
  id: "answer", act: 2, title: "Only the confirmed group may consume the next batch",
  steps: [
    "Start from one committed step and verify the replacement has the matching training state.",
    "Assign each draw once. Activate the group and its data routes at the same boundary.",
    "Verify the next update before trusting the change. The next batch goes to one confirmed group with one split, never a mix of old and new."
  ],
  svg() {
    return ["Install the committed state","Confirm the group and routes","Verify the next update"].map((t,i)=>{
     const y=116+i*152;
     const icon=i===0?B(102,y-37,308,74,stepNo(k+1),{k:'blue',size:28}):
     i===1?ids.map(j=>B(81+j*58,y-32,52,64,String(batch(2)[j]),{k:colors[Math.floor(j/(n/full))],size:20,r:8})).join(''):
     B(102,y-37,308,74,sum+' ÷ '+n+' = '+avg,{k:'green',size:26,f:'mono'});
     return G(icon+T(505,y+10,t,{f:'disp',size:32,w:670}),{s:i,fx:'rise'});
    }).join('');
  }
});

const expected = {
  start:[[]],
  draws:[[n], []],
  split:[[full], [n/full,k]],
  shrink:[[], [n,n/live], [k+1]],
  prepare:[[k+1], [], []],
  overlap:[[k+2,n/live], [...dup], [n+dup.length,n]],
  agree:[[], [], [n/full]],
  abort:[[], [], []],
  test:[[n], [sum,avg], []],
  answer:[[], [], []]
};
SCENES.forEach(sc=>sc.steps.forEach((line,j)=>{
  const n=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(n)!==JSON.stringify(expected[sc.id][j])) throw Error(sc.id+'-'+j+' '+n+' expected '+expected[sc.id][j]);
}));

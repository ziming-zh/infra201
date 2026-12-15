/* ---------- the story ---------- */
const ACTS = ["Partial updates", "Two buffers", "Policy age", "Answer"], RAIL = ["Shards", "Buffers", "Age", "Answer"];
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
// A toy additive score detects one bad mixture. Version and content checks
// decide readiness. In this example every generation pins one full policy.
const old=[1,2,3,4],fresh=old.map(n=>2*n),N=old.length,got=N-1;
const mixed=old.map((v,i)=>i<got?fresh[i]:v);
const sum=a=>a.reduce((s,v)=>s+v,0),unit=1,one=unit*N,both=one*2;
const oldID=6,newID=oldID+1,trained=newID+1,maxLag=1;
const jobs=[oldID,newID],age=v=>trained-v,usable=jobs.filter(v=>age(v)<=maxLag).length;
const blue='blue',green='green',red='red',wait='orange';
const oldName="Old", newName="New",X="Request X",Y="Request Y";
const label=(v,o={})=>mid(600,89,v,{size:32,w:750,...o});
const note=(v,o={})=>mid(600,512,v,{size:28,w:690,...o});
const xx=i=>342+i*149;
function tile(i,y,v,k,o={}){
 const x=xx(i);
 return G(B(x-64,y-48,128,96,v===null?'⋯':'+'+v,{size:30,k,r:14,dash:v===null})+
  [0,1,2].map(j=>L(x-17+j*17,y+32,x-17+j*17,y+38,{sw:3,col:k==='card'?'line2':k})).join(''),o);
}
const tag=(name,y,k)=>B(61,y-30,169,60,name,{size:23,k,r:30});
function row(y,v,name,k,partial=false){
 let out=tag(name,y,k);
 v.forEach((n,i)=>{out+=tile(i,y,n,n===null?'card':v===mixed&&i>=got?blue:v===mixed?green:k);});
 return out;
}
const live=()=>row(195,old,oldName,blue);
const full=()=>row(372,fresh,newName,green);
const part=()=>row(372,fresh.map((v,i)=>i<got?v:null),newName,green);
const total=(y,vs,k)=>B(931,y-40,201,80,'= '+sum(vs),{size:32,k});
const flagged=()=>row(195,mixed,"In place",red);
function dual(){
 return live()+full()+CK(1000,372,36,green,{sw:5})+CK(1000,195,36,blue,{sw:5});
}
const access=(y,k,name)=>tag(name,y,k)+L(234,y,264,y,{col:k,sw:4})+circ(262,y,5,{col:k});
function resident(y,v,k,o={}){
 return G(v.map((n,i)=>tile(i,y,n,k)).join('')+B(939,y-29,200,58,k===blue?oldName:newName,{k,r:28,size:23}),o);
}
const roster=()=>resident(195,old,blue)+resident(372,fresh,green);
const cells=(y,k)=>Array.from({length:N},(_,i)=>B(284+i*149,y-36,115,72,''+unit,{k,size:29})).join('');
function meter(n){
 return B(933,229,207,110,''+(n*one),{k:'card',size:36,sub:"Weight units",ss:20});
}
const version=n=>"Version "+n;
const xval=i=>381+277*i,vids=[oldID,newID,trained];
const tick=()=>L(xval(0),155,xval(2),155,{col:'line2',sw:3})+
 vids.map((v,i)=>B(xval(i)-101,121,202,68,version(v),{k:[blue,green,'card'][i],size:24,r:34})).join('');
function job(i,future){
 const y=285+i*119,k=i?green:blue,from=xval(i),to=xval(future?2:1);
 return tag(i?Y:X,y,k)+circ(from,y,10,{col:k})+L(from,y,to,y,{col:k,sw:6})+circ(to,y,10,{col:k})+
 mid((from+to)/2,y-22,"Lag "+(future?age(jobs[i]):newID-oldID),{size:25,col:k+'-ink'})+
 (future&&!i?XX(1074,y,37,red,{sw:5}):CK(1074,y,37,green,{sw:5}));
}

scene({
  id: "start", act: 0, title: "Can rollout continue while one weight shard is missing?",
  steps: [
    "Can rollout continue while one weight shard is missing?"
  ],
  svg() {
    return T(78,212,["Can rollout continue while", "one weight shard is missing?"],{f:'disp',size:62,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "probe", act: 0, title: "Test a complete policy with a simple input",
  steps: [
    "A sampler's answers rarely show which weights made them, so use a toy policy whose numbers do. It has 4 shards, and the sampler needs all of them to produce a token.",
    "For a tiny test, add one contribution from each shard. The old policy scores 10 on this input.",
    "The trainer publishes a new policy. Every contribution doubles, so the same test now gives 20."
  ],
  svg() {
    return label("One input · add the shard scores",{s:0})+
     G(live(),{s:0,d:.46,fx:'rise'})+G(total(195,old,blue),{s:1,fx:'pop'})+
     G(full(),{s:2,fx:'rise'})+G(total(372,fresh,green),{s:2,d:.69,fx:'pop'});
  }
});

scene({
  cont: true, id: "transfer", act: 0, title: "A shard can arrive late",
  steps: [
    "Both scores assume a complete set. Now send the new shards to the sampler. Imagine the first 3 arrive together.",
    "The last shard is still in transit. What happens if each arriving piece directly replaces the live weights?"
  ],
  svg() {
    return live()+G(full()+total(195,old,blue)+total(372,fresh,green),{x:0,xd:.35,m:0,my:-17})+
     label("Sampler · active weights",{s:0,d:.49})+
     G(tag("Arriving",372,green),{s:0,d:.54})+
     fresh.map((n,i)=>i<got?tile(i,372,n,green,{s:0,d:.55+i*.18,m:0,my:-35,md:1+i*.18}):tile(i,337,null,'card',{s:1})).join('')+
     G(AR(xx(got),462,xx(got),396,{sw:3,col:wait,dash:true,fx:''})+note("Waiting for the last shard",{col:'orange-ink'}),{s:1,d:.31});
  }
});

scene({
  cont: true, id: "mixed", act: 1, title: "Overwriting the live copy creates a third result",
  steps: [
    "After those 3 writes, the sampler still has something in every slot. But the last slot holds its old value.",
    "Run the same test now. The mixed set scores 16. Neither policy produced that result.",
    "A real input might hide the difference. Check every shard against a single version manifest before using the set."
  ],
  svg() {
    return G(live(),{x:0,xd:.7})+
     G(fresh.slice(0,got).map((n,i)=>tile(i,337,n,green)).join(''),{m:0,my:-142,x:0,xd:.85})+
     G(flagged(),{s:0,d:.84})+label("All slots full · mixed versions",{s:0,d:.6})+
     G(total(195,mixed,red),{s:1,fx:'pop'})+
     mid(600,349,sum(old)+'   ≠   '+sum(mixed)+'   ≠   '+sum(fresh),{s:1,size:48,f:'mono',d:.37})+
     note("Verify every shard against the same manifest",{s:2,fx:'rise',col:'red-ink'});
  }
});

scene({
  cont: true, id: "separate", act: 1, title: "Keep incoming weights separate from the active set",
  steps: [
    "Undo the overwrite. Keep the complete old policy in the active buffer. An answer already in progress keeps reading it.",
    "Write incoming shards into a second buffer. It has only 3 pieces, so keep its destination closed to readers.",
    "Check the last piece when it arrives. Only a fully verified buffer is ready for the entire sampling group."
  ],
  svg() {
    return G(flagged()+total(195,mixed,red),{x:0,xd:.18,m:0,my:-12})+
     label("Separate the active and incoming copies",{s:0,d:.44})+
     G(live()+CK(1000,195,36,blue,{sw:5}),{s:0,d:.6})+
     G(part(),{s:1,x:2,fx:'rise'})+B(943,343,177,58,"Closed",{s:1,x:2,k:wait,r:29,d:.43})+
     G(full(),{s:2,d:.22})+G(CK(1000,372,36,green,{sw:5}),{s:2,d:.75,fx:'pop'})+
     note("All shards verified",{s:2,d:.95,col:'green-ink'});
  }
});

scene({
  cont: true, id: "handoff", act: 1, title: "Switch new requests together and pin existing ones",
  steps: [
    "Both versions are now complete. Request X began on the old version. Our rule keeps one version for its entire answer.",
    "Change the group's active version for new work. Request Y starts on the new policy while X finishes on the old one.",
    "Release the old buffer only after its last reader finishes. Record the actual policy on each answer."
  ],
  svg() {
    return G(dual(),{x:0,xd:.22})+G(roster(),{s:0,d:.39})+
     G(access(195,blue,X),{s:0,d:.65,x:2,fx:'rise'})+
     G(access(372,green,Y),{s:1,d:.32,fx:'rise'})+
     label("One policy per answer",{s:0,d:.4})+
     note("New work goes to the verified copy",{s:1,x:2,col:'green-ink'})+
     G(B(61,165,169,60,"Finished",{k:'card',size:22,r:30})+CK(245,195,19,green),{s:2})+
     note("Last old reader finished · safe to release",{s:2,d:.46,col:'blue-ink'});
  }
});

scene({
  cont: true, id: "space", act: 2, title: "Two full copies require spare memory",
  steps: [
    "Those two buffers overlap in time. Suppose each shard occupies 1 memory unit. The old set alone uses 4 units.",
    "Keeping both sets takes 8 units just for weights. Reserve space for generation separately.",
    "With room for one set, stop admitting work, finish old answers, and replace all the weights before reopening. A failed transfer keeps the gate closed."
  ],
  svg() {
    return G(roster(),{x:0,xd:.28,m:0,my:-23})+label("Memory reserved for weights",{s:0,d:.45})+
     G(tag(oldName,195,blue)+cells(195,blue),{s:0,d:.61})+G(meter(1),{s:0,d:.79,x:1})+
     G(tag(newName,372,green)+cells(372,green)+meter(2),{s:1,fx:'rise'})+
     note("One buffer? Drain → replace → verify → reopen",{s:2,col:'orange-ink',size:26});
  }
});

scene({
  cont: true, id: "lag", act: 2, title: "An intact policy can still be too old",
  steps: [
    "Enough memory lets an old answer finish. The learner still has to decide if that answer can train the next policy.",
    "Suppose the learner accepts a policy at most 1 update behind. X starts on version 6. When the learner reaches version 7, X still qualifies.",
    "At version 8 the gap is 2. X is now too old, even though its weights were consistent."
  ],
  svg() {
    return G(tag(oldName,195,blue)+cells(195,blue)+tag(newName,372,green)+cells(372,green)+meter(2),{x:0,xd:.27,m:0,my:-21})+
     G(tick(),{s:0,d:.58})+label("Policy version at training time",{s:0,d:.58})+
     note("Allowed lag ≤ "+maxLag,{s:1})+
     G(job(0,false),{s:1,x:2,fx:'rise'})+G(job(0,true),{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "useful", act: 2, title: "Count the answers the learner can use",
  steps: [
    "In that same window, Y used version 7. At learner version 8 it still passes the age check.",
    "We finished 2 answers. Only 1 passes both consistency and age checks. Compare strategies over equal time and memory budgets."
  ],
  svg() {
    return tick()+job(0,true)+G(job(1,true),{s:0,d:.38,fx:'rise'})+
     label("Check the policy at consumption",{s:0})+
     note("Eligible answers · "+usable+' / '+jobs.length,{s:1,size:34,col:'green-ink',fx:'rise'});
  }
});

scene({
  id: "answer", act: 3, title: "Keep generating only on a complete, eligible policy",
  steps: [
    "If a shard is missing, serve from a complete eligible version and keep the partial one hidden.",
    "Switch new readers together. Keep old readers pinned until they finish. If memory is tight, drain before replacing the weights.",
    "Finally, check the policy age where training consumes the answer. Keep only answers made by one complete policy that is still recent enough."
  ],
  svg() {
    return label("Can the sampler keep going?",{s:0})+
     ["Use a complete policy","Switch readers safely","Check age at training"].map((t,i)=>{
       const y=180+i*141;
       const icon=i===0?old.map((n,j)=>B(96+j*55,y-24,44,48,''+n,{k:blue,size:20})).join(''):
        i===1?G(B(89,y-27,82,54,'X',{size:25,k:blue})+AR(177,y,213,y,{fx:'',sw:3,col:'ink2'})+B(221,y-27,82,54,'Y',{size:25,k:green})):
        mid(201,y+9,"Lag ≤ "+maxLag,{f:'mono',size:27,col:'green-ink'});
       return G(icon+T(377,y+8,t,{size:32,f:'disp',w:720})+CK(1085,y,30,green,{sw:5}),{s:i,fx:'rise',d:.22});
     }).join('');
  }
});

const expected=[[[]],[[N],[sum(old)],[sum(fresh)]],[[got],[]],[[got],[sum(mixed)],[]],[[],[got],[]],[[],[],[]],[[unit,one],[both],[]],[[],[maxLag,oldID,newID],[trained,age(oldID)]],[[newID,trained],[jobs.length,usable]],[[],[],[]]];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

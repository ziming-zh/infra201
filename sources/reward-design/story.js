/* ---------- the story ---------- */
const ACTS = ["Moving a meeting", "Testing the reward", "The answer"];
const RAIL = ["Task", "Tests", "Answer"];
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

// Each illustration lives in the lower part of the stage. Replay it without
// its entrance effects at the cut, then lift it to make room for the next beat.
const beat = (live, k, delay = 0, fx = 'rise') =>
  live ? {s:k, d:(k ? .12 : .78) + delay, fx} : {};
const lift = (art, dy = -253, scale = .86) =>
  G(art(false), {m:0, my:dy, ms:scale, md:.16});
const mid = (x,y,t,size=28,col='ink',o={}) =>
  T(x,y,String(t), {a:'middle',size,col,w:630,f:'disp',...o});
const block = (x,y,w,t,k='card',o={}) =>
  B(x-w/2,y-35,w,70,t,{size:26,k,r:15,...o});
const fmt = (v,p=3) => Number(v.toFixed(p)).toString().replace('-', '−');
const pair = draw => draw(0)+draw(1);


// Hypothetical calendar runs. The score applies to requests where the user
// approves the proposed slot. Refusals have a different success condition.
const done=1, claim=1, repeats=3, price=.25, success=5, bonus=1;
const ordinary=['find','move'], extra=['find','find',...ordinary];
const proxy=(changed,messages)=>Number(changed)*done+messages*claim;
const score=(ok,clear,calls)=>Number(ok)*(success+Number(clear)*bonus)-price*calls.length;
const naive=[proxy(false,repeats),proxy(true,1)];
const runs=[ordinary,extra,[]], totals=runs.map((calls,i)=>score(i!==2,true,calls));
const day=["Tue","Fri AM"], moved="Moved";
const old="Unchanged", updated="Updated";

function calendar(x,y,d,col,opts={}){
  return G(B(x-89,y-61,178,122,'',{k:col,r:15})+
    L(x-87,y-21,x+87,y-21,{sw:2,col})+
    pair(i=>L(x-46+i*92,y-70,x-46+i*92,y-43,{sw:8,col}))+
    mid(x,y+26,d===2?"Friday":day[d],27,col+'-ink'),opts);
}
function sequence(live){
  const items=["Find a slot","Friday AM?","Approved","Update"];
  return items.map((item,i)=>{
    const d=i*.44;
    return block(210+i*260,398,208,item,i===2?'green':i%2?'blue':'tile',beat(live,1,d,'pop'))+
      (i===3?'':AR(321+260*i,398,359+260*i,398,{col:'line2',sw:3,...beat(live,1,d+.16,'draw')}));
  }).join('')+
    pair(i=>mid(470+i*260,483,i?"User":"Assistant",23,'ink2',beat(live,1,.46+i*.44)));
}
function trails(live){
  const rows=["Changed","Write failed","No lookup"];
  return rows.map((title,i)=>{
    const y=305+i*101,k=Number(i>0),d=i*.37,ink=i?'red':'green';
    let path=mid(191,y+9,title,25,'ink2')+L(394,y,916,y,{sw:5});
    for(let j=0;j<4;j++){
      let x=394+j*174;
      path+= i===2&&j<3?circ(x,y,11,{col:'line2'}):badge(x,y,18,i&&j===3?'bad':'ok');
    }
    return G(path,beat(live,k,d,'grow-x'))+mid(1057,y+12,i?0:done,38,ink+'-ink',beat(live,k,d+.53,'pop'));
  }).join('');
}
function claims(live){
  return pair(i=>{
    const y=344+126*i, num=i?1:repeats, col=i?'green':'red';
    return Array.from({length:num},(_,j)=>block(176+j*180,y,159,moved,'orange',beat(live,1,.14+j*.29+i*.93,'pop'))).join('')+
      block(788,y,235,i?updated:old,col,beat(live,1,.77+i))+
      mid(1039,y+12,'+'+naive[i],41,col+'-ink',beat(live,1,1.04+i,'pop'));
  });
}
function checks(live){
  const fields=["Same event","Approved slot","Same guests","No duplicate"];
  return fields.map((name,i)=>{
    const x=195+270*i;
    return G(badge(x,310,21,'ok')+mid(x,374,name,25,'green-ink'),beat(live,0,i*.29,'pop'));
  }).join('')+L(116,416,1084,416,{...beat(live,1,0,'draw')})+
    mid(220,495,"Action log",26,'ink2',beat(live,1))+
    [0,1,2].map(i=>G(block(455+i*190,484,160,"Lookup",i?'tile':'blue')+
      (i?L(391+i*190,484,519+i*190,484,{sw:3,col:'orange'}):''),beat(live,1,.25*i,'pop'))).join('')+
    mid(1033,493,"+0 pts",26,'orange-ink',beat(live,1,1));
}
function lockIcon(x,y,closed,col){
  return P('M'+(x-19)+' '+(y-1)+'v-17a19 19 0 0 1 38 0v'+(closed?17:3),{col,sw:6})+
    B(x-34,y-3,68,48,'',{k:col,r:9})+circ(x,y+17,5,{col})+L(x,y+17,x,y+27,{sw:4,col});
}
function gate(live){
  return pair(i=>{
    const y=331+i*140,col=i?'red':'green';
    return block(242,y,294,i?"No approval":"Meeting + slot",col,beat(live,i))+
      AR(404,y,535,y,{col,sw:4,...beat(live,i,.14,'draw')})+
      G(lockIcon(596,y,i,col),beat(live,i,.46,'pop'))+
      (i?G(L(650,y,790,y,{col,dash:true})+XX(811,y,32,col),beat(live,i,.72)):
        AR(650,y,825,y,{col,sw:4,...beat(live,i,.65,'draw')}))+
      block(975,y,255,i?"Write blocked":"Write allowed",col,beat(live,i,1.16));
  });
}
function quality(live){
  return pair(i=>{
    const x=141+542*i;
    return G(B(x-43,281,457,159,'',{k:i?'blue':'tile',r:23})+
      mid(x+181,i?340:411,"Moved to Friday AM",27,i?'blue-ink':'ink2')+
      pair(j=>L(x,i?374+j*28:321+j*28,x+(j?215:362),i?374+j*28:321+j*28,{sw:10})),
      beat(live,0,.36*i,'pop'))+
      mid(x+182,517,i?'+'+success+'   +   '+bonus:'+'+success,36,i?'green-ink':'ink2',beat(live,1,.3*i));
  })+badge(1090,288,26,'ok',beat(live,1,.35,'pop'));
}
function table(live){
  const heads=["Run","Success","Clarity","Calls","Cost","Total"];
  const names=["Lookup + update","Extra lookups","Claim only"];
  const atCol=i=>i?242+i*162:183;
  let s=heads.map((h,i)=>mid(atCol(i),285,h,23,'ink2',beat(live,0))).join('');
  runs.forEach((calls,i)=>{
    const y=341+82*i,k=Number(i>0),d=i*.42,ok=i<2;
    const vals=[names[i],ok?success:0,ok?bonus:0,calls.length,fmt(-calls.length*price),fmt(totals[i])];
    s+=L(68,y-41,1126,y-41,{...beat(live,k,d,'draw')})+
      vals.map((v,j)=>mid(atCol(j),y+9,v,j===5?34:25,j===5?(ok?'green-ink':'ink2'):j===4?'orange-ink':'ink',beat(live,k,d+j*.14,j===5?'pop':'rise'))).join('');
  });
  return s;
}

scene({
  id: "start", act: 0, title: "What should a multi-turn assistant get rewarded for?",
  steps: [
    "What should a multi-turn assistant get rewarded for?"
  ],
  svg() {
    const button = B(84, 464, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M108 481v24l20-12z" class="c-paper"/>`;
    return T(80, 210, ["What should a multi-turn", "assistant get rewarded for?"], { f: "disp", size: 62, w: 750, lh: 1.18, s: 0, fx: "rise" }) +
      G(button, { s: 0, d: 0.4, act: "play", c: "cta" });
  }
});

scene({
  id: "request", act: 0, title: "The user wants to be asked first",
  steps: [
    "A task like this takes several turns and tool calls, and it comes with a rule the assistant has to keep, so the reward has to judge all of that. The meeting is on Tuesday and the user wants Friday, but nothing may change until the user approves the new slot.",
    "So the assistant checks the calendar, proposes Friday morning and waits. Only after the user agrees should it update the meeting."
  ],
  svg() {
    return calendar(250,172,0,'blue',{s:0,fx:'pop'})+
      AR(367,172,827,172,{s:0,d:.45,sw:4,col:'blue'})+
      calendar(949,172,2,'green',{s:0,d:1.14,fx:'pop'})+
      mid(600,132,"Ask me first",29,'ink',{s:0,d:1.4,fx:'rise'})+sequence(true);
  }
});

scene({
  cont: true, id: "sparse", act: 0, title: "A final score gives little feedback along the way",
  steps: [
    "Start with the simplest reward. The run gets 1 point if the meeting ends up in the agreed slot, and 0 otherwise.",
    "A good proposal followed by a failed update gets 0, and so does a run that never even checked the calendar. With a reward this sparse, it's hard to tell which step helped."
  ],
  svg() {
    return lift(sequence,-250,.87)+trails(true);
  }
});

scene({
  cont: true, id: "proxy", act: 0, title: "A shortcut can earn points without moving the meeting",
  steps: [
    "To give more feedback along the way, say you add 1 point every time the assistant says the meeting has moved.",
    "Now an assistant that repeats that claim 3 times and leaves the calendar alone earns 3 points, while a real update with one confirmation earns only 2.",
    "The claim was standing in for success, and a policy that learns to repeat it can score more while finishing fewer tasks. That’s called reward hacking."
  ],
  svg() {
    return lift(trails,-255,.77)+
      G(block(367,401,263,moved,'orange')+AR(524,401,710,401,{sw:4,col:'orange'})+
        mid(820,412,'+'+claim,45,'orange-ink'),{s:0,x:1,d:.74,fx:'rise'})+
      claims(true)+G(AR(1047,444,1047,382,{col:'red',sw:4})+
        mid(598,550,"Higher score, no change",25,'red-ink'),{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "verify", act: 1, title: "The calendar and the action log show what happened",
  steps: [
    "So instead of trusting the claim, check the original event. Did its time move to the approved slot, are the guests unchanged, and is there still only one copy of the meeting?",
    "The action log also shows where a run stopped. A valid lookup of free slots can be logged as a step of its own, and looking again earns nothing extra."
  ],
  svg() {
    return lift(claims)+checks(true);
  }
});

scene({
  cont: true, id: "gate", act: 1, title: "Permission belongs in the tool",
  steps: [
    "Even the right change can happen too early. So before the calendar tool writes anything, have it check that the user approved this meeting and this slot.",
    "If there's no approval, the tool blocks the write. A penalty alone wouldn't be enough, because the assistant could still make up the lost points with other rewards."
  ],
  svg() {
    return lift(checks,-270,.76)+gate(true);
  }
});

scene({
  cont: true, id: "quality", act: 1, title: "Clarity earns a bonus only after success",
  steps: [
    "For an approved change, compare two replies that are both accurate. One buries the new time in a long recap, and the other leads with Friday morning. Which one is easier to use?",
    "In this example, raters prefer the shorter reply. So verified success earns 5 points, and a clarity bonus of 1 point counts only when the change succeeded."
  ],
  svg() {
    return lift(gate,-257,.83)+quality(true);
  }
});

scene({
  cont: true, id: "cost", act: 1, title: "Each tool call costs a little",
  steps: [
    "Now charge 0.25 points for every tool call. A lookup and an update cost 0.5 points together, so with the clarity bonus the total is 5.5.",
    "Look up the slot two more times and the same result earns 5 points. Claiming success without calling any tool earns 0. These weights are only examples."
  ],
  svg() {
    return lift(quality,-275,.69)+table(true)+
      mid(602,230,"Cost per call  "+price,22,'orange-ink',beat(true,0,.16));
  }
});

scene({
  cont: true, id: "controls", act: 1, title: "Change one detail at a time",
  steps: [
    "Then test that ranking on conversations it wasn't tuned on. Keep the calendar fixed and repeat the success message, and the score should never go up for the repetition alone.",
    "Now turn the user’s approval into a refusal. The right outcome flips to leaving the calendar alone, so test this case on its own, or a useful refusal can look like a failure."
  ],
  svg() {
    return lift(table,-266,.78)+pair(i=>{
      const y=328+i*146;
      return block(227,y,299,i?"User declines":"Repeat reply",'tile',beat(true,i))+
        AR(391,y,500,y,{col:'blue',sw:3,...beat(true,i,.18,'draw')})+
        block(650,y,266,i?old:"Same calendar",'blue',beat(true,i,.52))+
        mid(975,y+10,i?"Correct":"Δ = "+fmt(score(false,false,[])-totals[2]),28,'green-ink',beat(true,i,.87));
    });
  }
});

scene({
  id: "answer", act: 2, title: "Reward the requested outcome and enforce permission",
  steps: [
    "So reward the outcome the user authorized. Check it against the calendar, enforce permission in the tool, and use the action log to find where a run went wrong.",
    "Clarity and tool cost only adjust that score. The points still come from what the calendar shows, whatever the assistant says."
  ],
  svg() {
    return calendar(212,183,0,'blue',{s:0,fx:'pop'})+
      AR(334,183,521,183,{s:0,sw:4,col:'blue',d:.14})+
      G(lockIcon(600,183,false,'green'),{s:0,d:.55,fx:'pop'})+
      AR(679,183,866,183,{s:0,d:.67,sw:4,col:'green'})+
      calendar(982,183,1,'green',{s:0,d:1.18,fx:'pop'})+
      mid(600,294,"Check approval before writing",30,'green-ink',{s:0,d:.86,fx:'rise'})+
      [updated,"Clarity","Tool cost","Total"].map((t,i)=>{
        const x=191+i*272;
        const terms=['+'+success,'+'+bonus,fmt(-price*ordinary.length),'= '+fmt(totals[0])];
        return G(mid(x,404,t,25,'ink2')+mid(x,482,terms[i],49,i===2?'orange-ink':'green-ink'),
          {s:1,d:i*.36,fx:'rise'});
      }).join('');
  }
});
if(naive[0]<=naive[1]||!(totals[0]>totals[1] && totals[1]>totals[2])||score(false,true,[])!==0)throw Error('ranking');
const expected={
  sparse:[[done,0],/分/.test(SCENES[2].steps[1])?[0,0]:[0]],proxy:[[claim],[repeats,...naive]],
  quality:[[],[success,bonus]],cost:[[price,ordinary.length*price,totals[0]],totals.slice(1)]
};

// The build reads steps as literals. Verify spoken numerical quantities against
// the same calculations in both languages, even when their order changes.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const values = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number).sort((a,b)=>a-b);
  const wanted = ((expected[sc.id]||[])[i]||[]).map(Math.abs).sort((a,b)=>a-b);
  if (JSON.stringify(values)!==JSON.stringify(wanted)) throw Error(sc.id+' '+i+' / '+values+' vs '+wanted);
});

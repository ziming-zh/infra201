/* ---------- the story ---------- */
const ACTS = ["Step throughput", "Lost updates", "Useful progress", "Answer"], RAIL = ["Rate", "Interruption", "Progress", "Answer"];
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,v,o={})=>T(x,y,v,{a:'middle',size:25,w:650,f:'disp',...o});
// An invented hour. Both paths keep the same tokens per step. Rates are in thousands/minute.
const hour=60, baseRate=100, trialRate=120, fixed=6, saveAt=24, failAt=32, restore=12;
const lost=failAt-saveAt, resume=failAt+restore, tail=hour-resume;
const kept=saveAt+tail, missed=hour-kept, baseMin=hour-fixed, baseline=baseRate*baseMin, actual=trialRate*kept;
const tie=baseline/trialRate, budget=hour-tie, deficit=missed-budget;
const gain=Math.round(100*(trialRate/baseRate-1)), drop=+(100*(1-actual/baseline)).toFixed(1);
const mins=v=>v+" min", total=v=>(v/1000).toFixed(1)+'M', rate=v=>v+"k tokens / min";
const sx=m=>210+15*m;
function speedTags(both=true){
  const tag=(n,v,k)=>B(78,160+182*n,250,96, n?"New loop":"Baseline",{k,size:27,sub:rate(v),ss:21});
  return tag(0,baseRate,'blue')+(both?tag(1,trialRate,'green'):'');
}
function strips(n,v){
  let out='';
  for(let i=0;i<v/20;i++){
    let chip=B(393+119*i,160+n*182,104,96,'',{k:n?'green':'blue'});
    for(let k=0;k<20;k++)chip+=circ(413+119*i+16*(k%5),181+n*182+18*Math.floor(k/5),4.6,{col:n?'green':'blue'});
    out+=G(chip,{s:n,d:.16+i*.12,fx:'pop'});
  }
  return out;
}
const tag=(n)=>B(42,170+169*n,150,72,n?"New loop":"Baseline",{k:n?'green':'blue',size:23});
function ruler(){
  let r=L(sx(0),437,sx(hour),437,{col:'line2'});
  for(let n=0;n<=hour;n+=5)r+=L(sx(n),432,sx(n),n%10?442:448,{col:'ink3'})+(n%10?'':mid(sx(n),477,mins(n),{size:18,col:'ink2'}));
  return r;
}
const interval=(n,a,b,text,k,o={})=>B(sx(a)+1,170+169*n,15*(b-a)-2,72,text,{k,r:8,size:22,...o});
const old=()=>tag(0)+interval(0,0,fixed,mins(fixed),'orange')+interval(0,fixed,hour,mins(baseMin),'blue');
const oldNote=()=>mid(660,118,rate(baseRate)+'  ×  '+mins(baseMin)+'  =  '+total(baseline),{size:29,col:'blue-ink'});
const pin=(m,label,k)=>L(sx(m),303,sx(m),405,{sw:3,col:k})+circ(sx(m),306,7,{col:k})+mid(sx(m),285,label+' '+m,{size:21,col:k+'-ink'});
const leftPart=()=>tag(1)+interval(1,0,saveAt,mins(saveAt),'green')+pin(saveAt,"Save",'green');
const interrupted=()=>leftPart()+interval(1,saveAt,failAt,mins(lost),'red')+pin(failAt,"Fail",'red');
const bill=()=>mid(600,525,mins(kept)+'  ×  '+rate(trialRate)+'  =  '+total(actual),{size:32,col:'green-ink'});
const rightPart=()=>interval(1,failAt,resume,"Restore "+mins(restore),'orange')+interval(1,resume,hour,mins(tail),'green');
function tokens(n,v){
  let bar=tag(n)+B(210,170+169*n,900*v/baseline,72,'',{k:n?'green':'blue',r:8});
  for(let i=1;i<v/300;i++)bar+=L(210+900*i*300/baseline,173+169*n,210+900*i*300/baseline,239+169*n,{sw:3,col:'paper'});
  return bar+mid(149+900*v/baseline,149+169*n,total(v),{size:31,col:n?'green-ink':'blue-ink'});
}
const target=()=>mid(600,91,"Tokens kept in one hour",{size:33});
const lineAt=(m)=>L(sx(m),260,sx(m),417,{col:'ink',sw:3,dash:true})+mid(sx(m),243,mins(m),{size:22});
function quality(){
  return L(210,424,1090,424,{sw:3,col:'ink2'})+AR(210,424,210,117,{col:'ink2',sw:3})+
    mid(210,90,"Quality",{size:24})+mid(660,482,"Elapsed time, including recovery",{size:24})+
    L(206,197,1070,197,{col:'orange',sw:3,dash:true})+mid(372,176,"Target score",{size:20,col:'orange-ink'});
}

scene({
  id: "start", act: 0, title: "Why can faster training steps finish the job later?",
  steps: [
    "Why can faster training steps finish the job later?"
  ],
  svg() {
    return T(78,212,["Why can faster training steps", "finish the job later?"],{f:'disp',size:62,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · state and recovery  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "speed", act: 0, title: "A faster step gets through more tokens a minute",
  steps: [
    "Picture one hour of training on the same GPUs. The original loop gets through 100 thousand tokens a minute. What counts, though, is how many of those tokens are still in the checkpoint when the hour is up.",
    "The new loop trains the same model with the same tokens per step, and gets through 120 thousand a minute, 20% more for as long as it's running. So what happens over the whole hour?"
  ],
  svg() {
    return G(speedTags(false),{s:0,fx:'rise'})+strips(0,baseRate)+G(B(78,342,250,96,"New loop",{k:'green',size:27,sub:rate(trialRate),ss:21}),{s:1,fx:'rise'})+strips(1,trialRate)+mid(600,91,"Same GPUs · same tokens per step",{s:1,size:29})+mid(770,517,'+'+gain+'%',{s:1,d:1,fx:'pop',size:40,col:'green-ink'});
  }
});

scene({
  cont: true, id: "baseline", act: 0, title: "The baseline keeps 54 minutes of progress",
  steps: [
    "Even the original loop doesn't train for the whole hour. Starting up and saving its state take 6 minutes here.",
    "That leaves 54 minutes of training in the final checkpoint, which at the original rate is 5.4 million tokens."
  ],
  svg() {
    return G(speedTags(),{x:0,xd:.34,m:0,ms:.76,mx:-46,my:-28})+G(ruler()+tag(0),{s:0,d:.55})+
      interval(0,0,fixed,mins(fixed),'orange',{s:0,d:.85,fx:'grow-x'})+mid(556,212,"Startup + saving",{s:0,x:1,d:1})+
      interval(0,fixed,hour,mins(baseMin),'blue',{s:1,d:.25,fx:'grow-x',tt:1.2})+G(oldNote(),{s:1,d:1.45,fx:'rise'});
  }
});

scene({
  cont: true, id: "failure", act: 1, title: "An interruption erases unsaved updates",
  steps: [
    "Now give the faster loop the same hour. It saves a checkpoint at minute 24 and trains on.",
    "Then a failure at minute 32 sends it back to that checkpoint, and the 8 minutes of updates since the save are gone."
  ],
  svg() {
    return ruler()+old()+oldNote()+G(leftPart(),{s:0,d:.28,fx:'grow-x'})+
      interval(1,saveAt,failAt,mins(lost),'green',{s:0,d:1,x:1,fx:'grow-x'})+
      interval(1,saveAt,failAt,mins(lost),'red',{s:1,d:.2})+G(pin(failAt,"Fail",'red'),{s:1,fx:'pop'})+
      ARC([sx(failAt),411,sx(failAt)-17,440,sx(saveAt)+20,440,sx(saveAt),411],{s:1,col:'red',sw:3,d:.55})+
      mid(600,532,"Rolled back · "+mins(lost),{s:1,d:.9,size:29,col:'red-ink'});
  }
});

scene({
  cont: true, id: "recovery", act: 1, title: "Time spent restoring adds to the lost work",
  steps: [
    "Those lost updates aren't the whole cost. Replacing the worker and restoring the state takes another 12 minutes. Saving a checkpoint, in this example, takes almost no time.",
    "Training resumes at minute 44, and its first updates redo the lost work, so they only count once in the final state.",
    "So only the first 24 minutes and the last 16 survive, which keeps 40 minutes of training and loses 20."
  ],
  svg() {
    return ruler()+old()+oldNote()+interrupted()+
      interval(1,failAt,resume,"Restore "+mins(restore),'orange',{s:0,d:.35,fx:'grow-x'})+
      interval(1,resume,hour,mins(tail),'green',{s:1,d:.35,fx:'grow-x'})+
      G(pin(resume,"Resume",'green'),{s:1})+
      ARC([sx(saveAt+lost/2),414,sx(saveAt+lost/2),443,sx(resume+lost/2),443,sx(resume+lost/2),414],{s:1,x:2,col:'green',sw:3,d:.85})+
      mid(600,532,"Kept "+mins(kept)+'     ·     '+"Lost "+mins(missed),{s:2,size:31,fx:'rise'});
  }
});

scene({
  cont: true, id: "retained", act: 2, title: "More tokens per minute, fewer per hour",
  steps: [
    "At the new rate, those 40 minutes hold 4.8 million tokens of progress.",
    "The original loop kept 5.4 million, so for all its faster steps, the new loop ends the hour with 11.1% less progress."
  ],
  svg() {
    return G(old()+ruler()+oldNote()+interrupted()+rightPart()+pin(resume,"Resume",'green'),{x:0,xd:.6})+
      G(bill(),{s:0,fx:'rise',x:1})+G(target(),{s:0,d:.93})+
      G(tokens(1,actual),{s:0,d:1,fx:'grow-x'})+G(tokens(0,baseline),{s:1,fx:'grow-x'})+
      L(sx(0)+900*actual/baseline,421,sx(hour),421,{s:1,d:.86,fx:'draw',sw:4,col:'red'})+
      mid(600,519,'−'+drop+'%',{s:1,d:.9,fx:'pop',size:45,col:'red-ink'});
  }
});

scene({
  cont: true, id: "budget", act: 2, title: "The break-even loss is 15 minutes",
  steps: [
    "So how much time can the faster loop afford to lose? Divide the original 5.4 million tokens by its 120 thousand a minute.",
    "It needs 45 minutes of kept training to tie, which leaves 15 minutes for every loss put together.",
    "The failed run lost 20, so getting 5 of those minutes back would only make it tie, and it needs more than that to pull ahead."
  ],
  svg() {
    return G(tokens(0,baseline),{x:0,xd:.65,m:0,my:-35})+G(tokens(1,actual),{x:0,xd:.4})+
      mid(600,122,total(baseline)+'  ÷  '+rate(trialRate),{s:0,d:.95,size:33})+
      G(ruler()+tag(1),{s:0,d:1.1})+interval(1,0,tie,mins(tie),'green',{s:1,fx:'grow-x'})+
      interval(1,tie,hour,"Loss budget · "+mins(budget),'orange',{s:1,d:.63,fx:'grow-x'})+
      G(lineAt(tie),{s:1,d:.53})+L(sx(kept),319,sx(kept),415,{s:2,col:'red',sw:4})+
      AR(sx(kept),302,sx(tie)-4,302,{s:2,sw:4,col:'green',d:.38})+
      mid(600,527,"Time to win back · "+mins(deficit),{s:2,d:.65,size:29,col:'green-ink'});
  }
});

scene({
  cont: true, id: "quality", act: 2, title: "Count time to the same quality target",
  steps: [
    "But that budget assumes every kept token is worth the same progress in both loops. If you aren't sure, score both on the same held-out examples with the same rule.",
    "And if their quality curves differ, compare how long each takes to reach the same score, with restarts and repeated work left on the clock."
  ],
  svg() {
    return G(ruler()+tag(1)+interval(1,0,tie,mins(tie),'green')+interval(1,tie,hour,"Loss budget · "+mins(budget),'orange')+lineAt(tie),{x:0,xd:.42,m:0,my:-45})+
      G(quality(),{s:0,d:.75})+P('M210 410 C380 397 424 290 560 238 S760 184 818 133',{s:0,fx:'draw',d:1,dur:1.5,col:'blue',sw:6})+
      P('M210 410 C390 403 397 317 545 295 L678 295 Q860 288 949 197 L1001 149',{s:1,fx:'draw',dur:1.6,col:'green',sw:6})+
      mid(617,337,"Restart",{s:1,d:.9,size:21,col:'green-ink'})+mid(600,530,"Illustrative curves · same test set",{s:0,d:.95,size:20,col:'ink3'});
  }
});

scene({
  id: "answer", act: 3, title: "Lost time can cancel out faster steps",
  steps: [
    "Over this hour, the faster loop could have lost 15 minutes and still tied, but the failure cost it 20.",
    "So faster steps finish the job later whenever failures erase more progress than the speedup adds. To be sure which loop wins, time both to the same quality target."
  ],
  svg() {
    return target()+G(tokens(0,baseline)+tokens(1,actual),{s:0,fx:'grow-x'})+
      mid(600,464,"Break-even loss · "+mins(budget),{s:0,d:.88,size:28,col:'orange-ink'})+
      mid(600,530,"Compare time to the same score",{s:1,fx:'rise',size:32});
  }
});

const cn=SCENES[0].title.includes('训练'), r=k=>cn?k/10:k, q=k=>cn?k/10:k/1000;
const expected=[ [[]],[[r(baseRate)],[r(trialRate),gain]],[[fixed],[baseMin,q(baseline)]],[[saveAt],[failAt,lost]],[[restore],[resume],[saveAt,tail,kept,missed]],[[kept,q(actual)],[q(baseline),drop]],[[q(baseline),r(trialRate)],[tie,budget],[missed,deficit]],[[],[]],[[budget,missed],[]] ];

SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
  const num=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(num)!==JSON.stringify(expected[i][j])) throw Error(sc.id+'-'+j+' '+num+' expected '+expected[i][j]);
}));

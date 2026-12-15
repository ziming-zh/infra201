/* ---------- the story ---------- */
const ACTS = ["Reward signal", "Policy replay", "Compare"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }
const mid=(x,y,t,size=24,col="ink",o={})=>T(x,y,t,{size,col,a:"middle",w:650,f:"disp",...o});
function startFrame() {
  const btn=B(80,434,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 451v24l20-12z" class="c-paper"/>';
  return T(78,218,["What should we check", "before changing GRPO?"],{size:62,lh:1.12,f:"disp",w:760,s:0,fx:"rise"})+
    G(btn,{s:0,d:.52,act:"play",c:"cta"});
}

// Independent Bernoulli rewards illustrate signal availability, not gradient variance.
const g=4, p=.10, example=Array.from({length:g},(_,i)=>Number(i===g-1));
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const diff=xs=>xs.map(v=>v-mean(xs));
const none=(1-p)**g, perfect=p**g, mixed=1-none-perfect;
const sd=Math.sqrt(p*(1-p)/g);
const sampled=.2, replay=.2, wrong=.4;
const pct=v=>Number((100*v).toFixed(2))+"%";
const query=(o={})=>G(B(264,69,672,68,"Which train arrives first?",{k:"tile",size:27})+
  L(291,142,291,166,{col:"blue",sw:3})+circ(291,167,5,{col:"blue"})+
  mid(604,173,"Timetable"+"   →   "+"Reply",22,"ink2"),o);
const xc=i=>240+240*i;
function attempts(row,y,o={},blank=false) {
  return row.map((v,i)=>G(B(xc(i)-98,y,196,86,blank?"?":(v?"Correct":"Incorrect"),{k:blank?"card":v?"green":"orange",size:22})+
    (blank?"":mid(xc(i),y+123,String(v),27,v?"green-ink":"orange-ink")),{...o,...(o.s==null?{}:{d:(o.d||0)+.09*i})})).join("");
}
function center(row,y,o={}) {
  const vals=diff(row);
  return G(mid(600,y,"Mean"+"  =  "+mean(row),23,"ink2")+
    vals.map((a,i)=>B(xc(i)-98,y+29,196,60,(a>0?"+":"")+a,{k:a>0?"green":a<0?"orange":"tile",size:26})).join(""),o);
}
function groupFrame(){
 return query({s:0,fx:"rise"})+attempts(example,224,{s:0,x:1,d:.3},true)+attempts(example,224,{s:1,fx:"pop"})+center(example,407,{s:2,fx:"rise"});
}
function flatFrame(){
 const fail=example.map(()=>0),pass=example.map(()=>1);
 return query()+attempts(example,224,{x:0})+center(example,407,{x:0})+
  attempts(fail,224,{s:0,x:1})+center(fail,407,{s:0,d:.45,x:1})+
  attempts(pass,224,{s:1,x:2})+center(pass,407,{s:1,d:.45,x:2})+
  attempts(example,224,{s:2})+mid(600,462,"How often do both rewards appear?",31,"blue-ink",{s:2,fx:"rise"});
}
const chance=(o={})=>B(265,61,670,72,"Success per attempt"+"     "+pct(p),{k:"blue",size:29,...o});
function oddsFrame(){
 const w=947,left=127;
 return G(attempts(example,224),{m:0,my:-63})+chance({s:0,fx:"rise"})+
  B(left,334,w,68,"",{k:"tile",r:7,s:1})+
  B(left,334,w*none,68,"All wrong"+"    "+pct(none),{s:1,k:"orange",size:22,r:7,fx:"grow-x"})+
  L(left+w-w*perfect,331,left+w-w*perfect,412,{s:1,col:"blue",sw:2})+
  mid(918,451,"All correct"+"   "+pct(perfect),20,"ink2",{s:1,d:.4})+
  B(left+w*none,334,w*mixed,68,"Mixed"+"   "+pct(mixed),{s:2,k:"green",size:22,r:7,fx:"grow-x"})+
  mid(600,517,"1 − "+(1-p)+"⁴ − "+p+"⁴  =  "+pct(mixed),32,"green-ink",{s:2,d:.28,fx:"rise"});
}
// Exact probability mass for each possible group mean.
function noiseFrame(){
 const prob=Array.from({length:g+1},(_,k)=>{let c=1;for(let i=1;i<=k;i++)c*=(g-i+1)/i;return c*p**k*(1-p)**(g-k);});
 let a=chance()+L(95,402,770,402,{s:0,col:"line2",sw:2})+
  mid(420,477,"Group mean",22,"ink2",{s:0});
 prob.forEach((v,i)=>{const x=168+130*i,h=Math.max(2,307*v);
  a+=B(x-38,402-h,76,h,"",{s:0,d:.10*i,k:i===0||i===g?"orange":"green",fx:"grow-y",r:3})+
   mid(x,436,(i/g).toFixed(2),20,"ink2",{s:0})+mid(x,388-h,pct(v),18,"ink",{s:0,d:.3+i*.1});});
 return a+B(800,211,308,86,"Expected mean",{sub:pct(p),k:"blue",size:22,ss:26,s:1,fx:"rise"})+
  B(800,317,308,86,"Standard deviation",{sub:pct(sd),k:"orange",size:22,ss:26,s:1,d:.3,fx:"rise"})+
  mid(600,537,"Next check"+"    →    "+"Gradients across batches",23,"blue-ink",{s:2,fx:"rise"});
}
function sentence(y,short,o={}) {
 const icon=Array.from({length:short?2:5},(_,i)=>L(513,y+14+i*(short?39:10),557,y+14+i*(short?39:10),{sw:3,col:short?"blue":"orange"})).join("");
 return G(B(125,y,232,74,"Question",{k:"card",size:22})+
  AR(368,y+37,455,y+37,{sw:2,col:"ink3",fx:""})+
  B(469,y,272,74,short?"Summary":"Full table",{k:short?"blue":"orange",a:"start",pad:110,size:22})+
  icon+AR(753,y+37,830,y+37,{sw:2,col:"ink3",fx:""})+
  B(842,y,235,74,"Token T",{k:"green",size:24}),o);
}
function contextFrame(){
 return G(chance(),{x:0})+query({s:0})+
  B(842,234,235,74,"Token T",{k:"green",s:0,x:1,size:24})+
  sentence(234,true,{s:1})+mid(600,214,"Sampling",20,"blue-ink",{s:1})+
  sentence(402,false,{s:2})+mid(600,381,"Reconstructed input",20,"orange-ink",{s:2})+
  mid(600,538,"Same action, different conditions",24,"red-ink",{s:2,d:.4});
}
function compareRatio(b,y,o={}) {
 const good=b===replay;
 return G(B(155,y,268,71,good?"Summary":"Full table",{k:good?"blue":"orange",size:22})+
  mid(610,y+46,b+"   ÷   "+sampled,32)+AR(766,y+36,832,y+36,{col:"ink3",sw:2})+
  B(856,y,174,71,"× "+b/sampled,{k:good?"green":"red",size:30}),o);
}
function ratioFrame(){
 return G(sentence(234,true),{m:0,my:-150})+G(sentence(402,false),{x:0})+
  mid(600,219,"Replay probability   ÷   sampling probability",23,"ink2",{s:0,d:.43})+
  compareRatio(replay,254,{s:0,d:.64,fx:"rise"})+compareRatio(wrong,358,{s:1,fx:"rise"})+
  mid(600,511,"Clipping cannot reconstruct the input",27,"red-ink",{s:2});
}
function testRow(i,name,detail,o={}){
 const y=108+138*i;
 return G(circ(133,y+45,10,{col:i===2?"orange":"blue"})+B(180,y,335,90,name,{size:23,k:i===2?"orange":"blue"})+
  AR(533,y+45,617,y+45,{col:"ink3",sw:2})+B(638,y,450,90,detail,{k:"tile",size:22}),o);
}
const checks=[
 ["Freeze the policy","Input  ·  mask  ·  sampler"],
 ["Replay on both engines","MoE routes  ·  precision"],
 ["Allow updates","Log ratios by policy age"]
];
function lagFrame(){
 return G(compareRatio(replay,254),{m:0,my:-237,x:1})+
  testRow(0,...checks[0],{s:0,d:.6})+L(133,153,133,429,{s:1,col:"line2",sw:2})+
  testRow(1,...checks[1],{s:1,d:.18})+testRow(2,...checks[2],{s:2,d:.18});
}
function compareFrame(){
 return G(testRow(2,...checks[2]),{m:0,my:-150,x:0})+
  testRow(0,"Many ties","Prompt mix  ·  group size",{s:0,fx:"rise"})+
  testRow(1,"Large ratios on old data","Test a tighter age limit",{s:1,fx:"rise"})+
  testRow(2,"Repeat across seeds","Quality  ·  failures  ·  cost",{s:2,fx:"rise"});
}
function answerFrame(){
 return mid(600,115,"Before the next training run",37,"ink",{s:0,fx:"rise"})+
  B(118,186,437,127,"Is there a signal?",{k:"blue",size:26,sub:"Mixed groups"+"  ·  "+pct(mixed),s:0,d:.25})+
  B(643,186,437,127,"Can we replay it?",{k:"orange",size:26,sub:"Same policy  ·  same input",s:0,d:.42})+
  ARC([337,323,337,385,515,350,554,400],{col:"blue",s:1})+ARC([861,323,861,385,686,350,646,400],{col:"orange",s:1})+
  B(208,412,784,91,"Compare at equal cost",{k:"green",sub:"Held-out quality  ·  reliability",s:1,d:.5,size:26,ss:20});
}

scene({
  id: "start", act: 0, title: "What should we check before changing GRPO?",
  steps: [
    "When training gets noisy, what should we check before changing GRPO?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "group", act: 0, title: "One prompt, four attempts",
  steps: [
    "Start with what GRPO learns from: one group of answers to one prompt. An assistant uses a tool to look up a train, then answers, and the same question runs four times.",
    "Give a correct answer one point and a wrong answer zero. Say only the last attempt succeeds.",
    "GRPO compares these attempts with each other. Subtract the group mean of one quarter to see who did better."
  ],
  svg() { return groupFrame(); }
});

scene({
  cont: true, id: "flat", act: 0, title: "A group can give no reward contrast",
  steps: [
    "Now the last attempt fails too. Every score equals the mean, so every centered reward is zero.",
    "Even a perfect group gives zero contrast. A small number in the denominator can prevent division by zero, but cannot create a difference.",
    "How often do we actually get a mixture of successes and failures?"
  ],
  svg() { return flatFrame(); }
});

scene({
  cont: true, id: "odds", act: 0, title: "Only about a third of the groups mix",
  steps: [
    "Take a fixed question with a ten percent chance of success on each independent attempt.",
    "Four failures occur about sixty-six percent of the time. Four successes are rare, but we must subtract those too.",
    "That leaves about thirty-four percent of groups with a contrast. Track that fraction before adjusting a clip threshold."
  ],
  svg() { return oddsFrame(); }
});

scene({
  cont: true, id: "noise", act: 0, title: "Measure noise relative to the signal",
  steps: [
    "With so few successes, the group average can swing a lot relative to its small mean.",
    "Here the standard deviation of that average is fifteen percentage points, against an expected score of ten percent.",
    "That measures reward noise. To assess gradient noise, also compare gradients across repeated batches."
  ],
  svg() { return noiseFrame(); }
});

scene({
  cont: true, id: "context", act: 1, title: "Replay what the assistant actually saw",
  steps: [
    "Take a successful answer from a mixed group. Which text did the assistant actually see before choosing its final token?",
    "Suppose the tool returned a long timetable and we shortened it before the next turn. Save that shorter context and mark the assistant’s own actions.",
    "If training reconstructs the full table instead, the same token now answers a different question about probability."
  ],
  svg() { return contextFrame(); }
});

scene({
  cont: true, id: "ratio", act: 1, title: "A ratio of two can appear without an update",
  steps: [
    "Suppose that token had probability one fifth with the summary. Replaying the same input and policy exactly gives a ratio of one.",
    "With the full table, suppose the probability is two fifths. Dividing by one fifth gives two, even with unchanged weights.",
    "Clipping that number changes its influence. It cannot restore the missing context match."
  ],
  svg() { return ratioFrame(); }
});

scene({
  cont: true, id: "lag", act: 1, title: "Separate replay errors from policy lag",
  steps: [
    "First replay with frozen weights and the same input. Check the token mask and the distribution actually used for sampling.",
    "In a mixture of experts, compare routing decisions and numerical precision if the scores still differ.",
    "Now let asynchronous training advance. Plot log probability differences by policy age to see what changed after those updates."
  ],
  svg() { return lagFrame(); }
});

scene({
  cont: true, id: "compare", act: 2, title: "Change one thing at a time",
  steps: [
    "If the replay matches but most groups tie, test the prompt mix or the sampling budget. Count the extra tokens that costs.",
    "If only older samples show extreme ratios, compare a stricter age limit with the current one on the same workload.",
    "Repeat each setup across random seeds. Compare held-out quality, failed runs and total cost together."
  ],
  svg() { return compareFrame(); }
});

scene({
  id: "answer", act: 2, title: "Choose the update after checking the data",
  steps: [
    "Before changing GRPO, ask whether the reward separates attempts and whether training sees the same actions in the same context.",
    "Only when both checks pass is it worth comparing update rules, at the same budget, on held-out quality and reliability."
  ],
  svg() { return answerFrame(); }
});

const close=(x,y)=>Math.abs(x-y)<1e-9;
if(g!==4 || p!==.1 || mean(example)!==.25 || !close(mixed,.3438) || !close(sd,.15) ||
  Math.round(none*100)!==66 || replay/sampled!==1 || wrong/sampled!==2 ||
  !diff(example.map(()=>1)).every(x=>x===0)) throw Error("signal");
const spokenNumbers = SCENES.flatMap(s=>s.steps.map(t=>(t.match(/\d+/g)||[]).map(Number)));
const expected = [[], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], [], []];
if (JSON.stringify(spokenNumbers)!==JSON.stringify(expected)) throw Error("narration");

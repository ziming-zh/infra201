/* ---------- the story ---------- */
const ACTS = ["Equal shares", "Moving the boundary", "Weighting tokens"];
const RAIL = ACTS;
const PARTS = [], SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }
const mid=(x,y,t,size=24,col="ink",o={})=>T(x,y,t,{size,col,a:"middle",w:650,f:"disp",...o});

function startFrame() {
  const btn=B(80,465,238,58,"Play the story",{k:"solid-blue",r:29,a:"start",pad:58,size:20})+
    '<path d="M104 482v24l20-12z" class="c-paper"/>';
  return T(78,192,["Do two local averages", "give the right gradient?"],{size:62,lh:1.12,f:"disp",w:760,s:0,fx:"rise"})+
    T(82,411,"Infra 201 · Training systems",{size:18,f:"mono",col:"ink3",s:0,d:.3})+
    G(btn,{s:0,d:.52,act:"play",c:"cta"});
}

// A token's contribution stays fixed when its owner changes.
const values = [9,5,4,3,2,1], n = values.length;
const sum = xs => xs.reduce((a,b)=>a+b,0);
const avg = xs => xs.length ? sum(xs)/xs.length : null;
const reference = avg(values);
function divideAt(k) {
  const parts = [values.slice(0,k),values.slice(k)], counts = parts.map(p=>p.length);
  const sums = parts.map(sum), means = parts.map(avg);
  return {k,counts,sums,means,naive:counts.every(Boolean)?avg(means):null,
    weights:counts.map(c=>c*counts.length),result:sum(sums)/sum(counts)};
}
const even = divideAt(n/2), skew = divideAt(1), vacant = divideAt(0);
const dx=156, tx=i=>600+(i-(n-1)/2)*dx, cut=k=>tx(k)-dx/2;
const cols=["blue","orange"];
function chips(y, opts={}, stagger=false) {
  return values.map((v,i)=>B(tx(i)-61,y,122,82,String(v),{k:"tile",r:14,f:"disp",size:39,w:740,...opts,...(stagger?{d:i*.1}:{})})).join("");
}
function boundary(k,y,o={}) {
  return G(L(cut(k),y-18,cut(k),y+106,{col:"red",sw:3})+circ(cut(k),y-20,6,{col:"red"}),o);
}
function under(data,y,opts={}) {
  return data.counts.map((count,j)=>{
    if(!count)return "";
    const left=cut(j?data.k:0)+14,right=cut(j?n:data.k)-14;
    return G(P("M"+left+" "+y+"v12H"+right+"v-12",{col:cols[j],sw:3})+
        mid((left+right)/2,y+46,j?"GPU B":"GPU A",22,cols[j]+"-ink"),opts);
  }).join("");
}
function targetBadge(o={}) {
  return B(852,27,260,58,"Batch mean"+"  =  "+reference,{k:"green",size:23,...o});
}
function combineLine(data,y,opts={}) {
  const [a,b]=data.means;
  return B(360,y,480,69,"("+a+" + "+b+") ÷ "+data.means.length+" = "+data.naive,
       {k:data.naive===reference?"green":"red",size:32,f:"disp",...opts});
}
function local(data,o={}) {
  return data.counts.map((c,i)=>{
    const x=(cut(i?data.k:0)+cut(i?n:data.k))/2;
    return mid(x,405,(c===1?"":data.sums[i]+" ÷ "+c+" = ")+data.means[i],31,cols[i]+"-ink",o);
  }).join("");
}
function tokensFrame() {
  return mid(600,154,"Equal weight per valid token",36,"ink",{s:0,fx:"rise"})+
    values.map((_,i)=>B(tx(i)-61,205,122,48,"1 / "+n,{k:"blue",s:0,d:.3+i*.09,fx:"pop",size:21})).join("")+
    chips(292,{s:1,fx:"pop"},true)+mid(600,441,"One component of the gradient",24,"ink2",{s:1,d:.65});
}
function targetFrame() {
  return G(chips(292),{m:0,my:-131})+
    mid(600,331,values.join("  +  ")+"   =   "+sum(values),38,"ink",{s:0,d:.63,fx:"rise"})+
    mid(600,437,sum(values)+"  ÷  "+n+"  =  "+reference,50,"green-ink",{s:1,fx:"pop"})+
    targetBadge({s:1,d:.72,fx:"rise"});
}
function evenFrame() {
  return targetBadge()+chips(161)+boundary(even.k,161,{s:0,fx:"grow-y"})+
    under(even,275,{s:0,d:.32})+local(even,{s:1,fx:"rise"})+combineLine(even,459,{s:2,fx:"pop"});
}
function shiftFrame() {
  return targetBadge()+chips(161)+boundary(even.k,161,{m:0,mx:cut(skew.k)-cut(even.k)})+
    under(even,275,{x:0})+local(even,{x:0})+combineLine(even,459,{x:0})+
    under(skew,275,{s:0,d:.8})+local(skew,{s:1,fx:"rise"})+combineLine(skew,459,{s:2,fx:"pop"});
}
// The area of each segment is proportional to the weight of that token.
function votes(den,y,part,step) {
  let x=132, out="";
  den.forEach((d,i)=>{
    const w=936/d, j=i<skew.k?0:1;
    if (part===j||part===2) out+=B(x+2,y,w-4,69,values[i]+"    ×    1/"+d,
       {k:part===2?"green":cols[j],size:20,r:7,s:step,fx:"grow-x",d:.08*i});
    x+=w;
  });
  return out;
}
function weightsFrame() {
  const den=values.map((_,i)=>skew.weights[i<skew.k?0:1]);
  return targetBadge()+chips(161)+boundary(skew.k,161)+
    G(combineLine(skew,459),{m:0,my:-397,mx:-225})+
    mid(600,304,"Equal weight per GPU",23,"ink2",{s:0,d:.5})+
    votes(den,320,0,0)+votes(den,320,1,1)+
    mid(600,444,"Equal weight per token",23,"green-ink",{s:2})+votes(values.map(()=>n),460,2,2);
}
function reduction(data,o={}) {
  return G(B(234,405,732,67,"("+data.sums.join(" + ")+")   ÷   ("+data.counts.join(" + ")+")   =   "+data.result,
      {k:"green",size:32,f:"disp"}),o);
}
function quantities(data,y,kind,o={}) {
  const which=kind==="sum" ? data.sums:data.counts;
  return G(mid(180,y+37,kind==="sum"?"Sum":"Count",23,"ink2")+
    which.map((z,i)=>B(300+i*218,y,164,56,String(z),{k:cols[i],size:28})).join("")+
    mid(491,y+39,"+",30)+mid(735,y+39,"=",30)+B(792,y,156,56,String(sum(which)),{k:"green",size:28}),o);
}
function combineFrame() {
  return targetBadge()+G(chips(161)+boundary(skew.k,161),{m:0,my:-66})+
    quantities(skew,227,"sum",{s:0,fx:"rise",d:.5})+quantities(skew,304,"count",{s:1,fx:"rise"})+
    reduction(skew,{s:2,fx:"pop"})+mid(600,528,"Total sum  ÷  total count",24,"green-ink",{s:2,d:.5});
}
function emptyFrame() {
  return targetBadge()+chips(95)+boundary(skew.k,95,{m:0,mx:cut(0)-cut(skew.k)})+
    under(vacant,201,{s:0,d:.7,x:1})+
    quantities(vacant,227,"sum",{s:1})+quantities(vacant,304,"count",{s:1,d:.25})+
    reduction(vacant,{s:1,d:.54})+
    mid(600,533,"Global count = 0   →   no mean",24,"red-ink",{s:2,fx:"rise"});
}
function answerFrame() {
  let out=mid(600,113,"One batch, two ways to split it",38,"ink",{s:0});
  for(const [i,t] of ["Token counts","Mean of means","Sum ÷ count"].entries())
    out+=mid([250,600,950][i],209,t,23,"ink2",{s:i===2?1:0});
  [even,skew].forEach((p,i)=>{
    const y=249+i*107;
    out+=B(121,y,258,75,p.counts.join("    |    "),{k:"tile",size:30,s:0,d:.2*i})+
      B(471,y,258,75,String(p.naive),{k:i?"red":"green",size:32,s:0,d:.3+.2*i})+
      B(821,y,258,75,sum(p.sums)+" ÷ "+sum(p.counts)+" = "+p.result,{k:"green",size:30,s:1,d:.2*i,fx:"pop"});
  });
  return out+mid(600,511,"Weight by the valid count",30,"green-ink",{s:1,d:.5,fx:"rise"});
}

scene({
  id: "start", act: 0, title: "Do two local averages give the right gradient?",
  steps: [
    "If we average the mean gradients from two GPUs, do we get the gradient of the whole batch?"
  ],
  svg() { return startFrame(); }
});

scene({
  id: "tokens", act: 0, title: "One gradient component, six tokens",
  steps: [
    "The right result is the mean over every valid token in the batch, each counting equally. Six tokens are enough to test it.",
    "Follow just one component of the gradient. The six contributions are 9, 5, 4, 3, 2 and 1."
  ],
  svg() { return tokensFrame(); }
});

scene({
  cont: true, id: "target", act: 0, title: "The full batch gives 4",
  steps: [
    "Add the six contributions and the sum is 24.",
    "Divide by 6 to get 4. Keep this value in view as we split the work."
  ],
  svg() { return targetFrame(); }
});

scene({
  cont: true, id: "even", act: 0, title: "Equal counts give the right answer",
  steps: [
    "Can we recover that 4 on two GPUs? Give each one three tokens.",
    "The first three average 6. The last three average 2.",
    "Average those two results and we get 4, just as we hoped."
  ],
  svg() { return evenFrame(); }
});

scene({
  cont: true, id: "shift", act: 1, title: "Move only the boundary",
  steps: [
    "Slide the split past two tokens. Keep every contribution fixed.",
    "One GPU is left with just the 9. The five tokens on the other GPU average 3.",
    "Averaging the two means now gives 6. What changed?"
  ],
  svg() { return shiftFrame(); }
});

scene({
  cont: true, id: "weights", act: 1, title: "Half the weight goes to one token",
  steps: [
    "That 6 gives each GPU half the vote, so the lone token gets a half all to itself.",
    "On the right, five tokens share the other half. Each gets just one tenth.",
    "The target was one sixth for every token, regardless of where it landed."
  ],
  svg() { return weightsFrame(); }
});

scene({
  cont: true, id: "combine", act: 2, title: "Reduce the sums and counts separately",
  steps: [
    "To give each token that same share, add up the contributions on each GPU. The sums are 9 and 15.",
    "Keep their counts too. One plus five gives six valid tokens.",
    "Now divide once. The total of 24 divided by 6 takes us back to 4."
  ],
  svg() { return combineFrame(); }
});

scene({
  cont: true, id: "empty", act: 2, title: "An empty GPU can still participate",
  steps: [
    "The same rule works if all six valid tokens move to the right.",
    "The empty GPU contributes zero to the sum and zero to the count. It never has to divide by zero.",
    "If neither GPU has valid tokens, there is no mean. Handle the empty batch separately."
  ],
  svg() { return emptyFrame(); }
});

scene({
  id: "answer", act: 2, title: "Weight each mean by its valid token count",
  steps: [
    "A plain average of local means can give the wrong gradient when the counts differ.",
    "For equal weight per token, add the local sums and divide by the global count. Both splits now give 4."
  ],
  svg() { return answerFrame(); }
});

for (let k=0;k<=n;k++) {
  if (divideAt(k).result!==reference) throw Error("partition");
}
if (n!==6 || sum(values)!==24 || reference!==4 || even.means.join()!=="6,2" || even.naive!==4 ||
    skew.means.join()!=="9,3" || skew.naive!==6 || skew.weights.join()!=="2,10" ||
    skew.sums.join()!=="9,15" || skew.counts.join()!=="1,5" || vacant.sums[0]!==0 || avg([])!==null) throw Error("arithmetic");
const spokenNumbers = SCENES.flatMap(s=>s.steps.map(t=>(t.match(/\d+/g)||[]).map(Number)));
const expected = [[], [], [9, 5, 4, 3, 2, 1], [24], [6, 4], [4], [6, 2], [4], [], [9, 3], [6], [6], [], [], [9, 15], [], [24, 6, 4], [], [], [], [], [4]];
if (JSON.stringify(spokenNumbers)!==JSON.stringify(expected)) throw Error("narration");

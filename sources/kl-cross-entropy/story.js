/* ---------- the story ---------- */
const ACTS = ["From flips to loss", "Splitting the loss", "The answer"];
const RAIL = ["Likelihood", "KL", "Answer"];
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


// Each row is [heads, tails]. Use observed order for the likelihood, and
// skip zero-weight terms explicitly so that zero model support is meaningful.
const obs=[0,0,1,0], n=obs.length, count=[0,1].map(i=>obs.filter(j=>j===i).length);
const p=count.map(c=>c/n), q=[.5,.5], certain=[1,0], base=2;
const likelihood=a=>obs.reduce((v,i)=>v*a[i],1);
const bits=x=>-Math.log(x)/Math.log(base);
const ce=(a,b)=>a.reduce((v,w,i)=>w===0?v:v+w*bits(b[i]),0);
const kl=(a,b)=>a.reduce((v,w,i)=>w===0?v:v+w*bits(b[i]/w),0);
const H=ce(p,p), C=ce(p,q), total=bits(likelihood(q)), extra=kl(p,q), reverse=kl(q,p);
const pct=(x,d=2)=>fmt(x*100,d)+'%';
const colors=['blue','orange'], face=["H","T"];
function coin(i,x,y,r,o={}){
  const col=colors[i];
  return G(circ(x,y,r,{col:col+'-soft'})+
    P('M'+(x-r+4)+' '+y+'a'+(r-4)+' '+(r-4)+' 0 1 0 '+(r*2-8)+' 0a'+(r-4)+' '+(r-4)+' 0 1 0 '+(8-r*2)+' 0',{col,sw:3})+
    mid(x,y+r*.34,face[i],r,col+'-ink'),o);
}
function flips(live){
  return obs.map((v,i)=>coin(v,294+i*204,308,56,beat(live,0,i*.27+1.6,'pop'))).join('')+
    pair(i=>block(352+i*496,473,447,'p('+face[i]+') = '+count[i]+' / '+n+' = '+pct(p[i]),colors[i],beat(live,1,.35*i)));
}
function dial(x,y,a,o){
  const dot=t=>[x-58*Math.cos(t*Math.PI),y-58*Math.sin(t*Math.PI)];
  return G(P('M'+(x-58)+' '+y+'a58 58 0 0 1 116 0',{sw:10})+
    P('M'+(x-58)+' '+y+'a58 58 0 0 1 116 0',{sw:10,col:'blue',st:'stroke-dasharray:'+(Math.PI*58*a)+' 280;'})+
    L(x,y,...dot(a),{col:'blue',sw:5})+circ(x,y,8,{col:'blue'})+mid(x,y+33,pct(a),24,'blue-ink'),o);
}
function product(live){
  return pair(k=>{
    const a=k?p:q,y=349+146*k;
    return dial(173,y,a[0],beat(live,k,0,'pop'))+
      obs.map((v,i)=>{const x=329+i*145;
        return G(block(x,y-13,104,fmt(a[v]),colors[v])+(i<n-1?mid(x+73,y-5,'×',25,'ink2'):''),
          beat(live,k,.18+i*.21,'pop'));}).join('')+
      mid(974,y-2,k?'≈ '+pct(likelihood(a)):'= 1 / '+1/likelihood(a),33,k?'green-ink':'ink',beat(live,k,1.12));
  });
}
function losses(live){
  return obs.map((v,i)=>{
    const x=270+220*i;
    return G(coin(v,x,307,38)+mid(x,402,'−log₂ '+fmt(q[v]),27,'ink2')+
        mid(x,466,fmt(bits(q[v]))+' bit',32,colors[v]+'-ink'),beat(live,0,i*.24,'rise'));
  }).join('')+pair(i=>mid(458+284*i,530,i?'NLL / '+n+' = '+fmt(total/n)+' bit':'NLL = '+fmt(total)+' bits',28,'green-ink',beat(live,1,i*.36)));
}
function weighted(live){
  return pair(i=>{
    const x=381+i*568,k=colors[i];
    return G(coin(i,x-208,334,44)+L(x-132,334,x+199,334,{sw:22}),beat(live,0))+
      L(x-132,334,x-132+p[i]*331,334,{sw:22,col:k,...beat(live,0,.21,'draw')})+
      mid(x+7,304,'p('+face[i]+') = '+pct(p[i]),24,k+'-ink',beat(live,0,.5))+
      mid(x-16,436,fmt(p[i])+' × (−log₂ q('+face[i]+'))',29,k+'-ink',beat(live,1,.26*i));
  })+mid(600,436,'+',34,'ink2',beat(live,1,.45))+
    mid(600,521,'H(p, q) = −Σ p(x) log₂ q(x)',34,'ink',beat(live,1,.86));
}
function entropy(live){
  return pair(i=>{
    let x=309+i*566;
    return G(coin(i,x-191,350,40)+mid(x+40,359,'−log₂ '+fmt(p[i])+(i?' = ':' ≈ ')+fmt(bits(p[i]))+(i?" bits":' bit'),28,colors[i]+'-ink'),beat(live,0,.48*i));
  })+mid(600,467,'H(p)  ≈  '+p.map(v=>fmt(v)+' × '+fmt(bits(v))).join('  +  ')+'  ≈  '+fmt(H)+' bit',32,'green-ink',beat(live,1));
}
function splitLoss(live){
  const w=838,x=181,d=w*H/C;
  return mid(600,294,'H(p, q) = '+fmt(C)+' bit',28,'ink',beat(live,0))+
    G(L(x,341,x+d,341,{col:'blue',sw:31})+mid(x+d/2,403,'H(p) ≈ '+fmt(H),27,'blue-ink'),beat(live,0,.11,'grow-x'))+
    G(L(x+d,341,x+w,341,{col:'orange',sw:31})+mid((x+d+x+w)/2,403,'+'+fmt(extra),27,'orange-ink'),beat(live,0,.59,'grow-x'))+
    mid(600,481,'Dₖₗ(p ‖ q) = Σ p(x) log₂ [ p(x) / q(x) ]',32,'orange-ink',beat(live,1));
}
function directions(live){
  const a=lift(splitLoss,-226,.78);
  return a+pair(i=>{
    const x=329+542*i;
    return mid(x,293,i?"Model weights":"Data weights",25,'ink2',beat(live,0))+
      block(x,355,481,(i?'Dₖₗ(q ‖ p) ≈ ':'Dₖₗ(p ‖ q) ≈ ')+fmt(i?reverse:extra)+' bit',i?'orange':'blue',beat(live,0,.42*i))+
      block(x,498,481,'q('+face[1]+') = '+certain[1]+'    →    '+(i?fmt(kl(certain,p))+' bit':'∞'),i?'tile':'red',beat(live,1,.5*i));
  });
}

scene({
  id: "start", act: 0, title: "Why does minimizing cross-entropy also minimize KL divergence?",
  steps: [
    "Why does minimizing cross-entropy also minimize KL divergence?"
  ],
  svg() {
    const button = B(84, 464, 236, 58, "Play the story", { k: "solid-blue", r: 29, size: 20, a: "start", pad: 58 }) +
      `<path d="M108 481v24l20-12z" class="c-paper"/>`;
    return T(80, 210, ["Why does minimizing cross-entropy", "also minimize KL divergence?"], { f: "disp", size: 62, w: 750, lh: 1.18, s: 0, fx: "rise" }) +
      G(button, { s: 0, d: 0.4, act: "play", c: "cta" });
  }
});

scene({
  id: "flips", act: 0, title: "The sample fixes the empirical distribution",
  steps: [
    "Fine-tuning scores every token in the data by the probability the model gave it. Shrink the vocabulary to two tokens, heads and tails, and the data can be 4 independent coin flips, heads, heads, tails, heads, kept in this order throughout.",
    "Heads came up 3 times and tails once. Those counts give the empirical distribution, 75% heads and 25% tails, while the coin’s true bias stays unknown."
  ],
  svg() {
    return mid(600,134,"Observed order",35,'ink2',{s:0,d:2.2,fx:'rise'})+flips(true);
  }
});

scene({
  cont: true, id: "likelihood", act: 0, title: "Likelihood multiplies the probabilities of the observed flips",
  steps: [
    "Give the model a dial for its probability of heads. At 50%, the chance of producing our exact sequence is 1 in 16.",
    "Turn the dial to 75%, and the chance of the sequence rises to about 10.55%. The setting that makes what we observed most probable is called the maximum likelihood estimate."
  ],
  svg() {
    return lift(flips,-241)+product(true);
  }
});

scene({
  cont: true, id: "loss", act: 0, title: "Taking logs turns a product into a sum",
  steps: [
    "Maximizing this product is the same as minimizing its negative logarithm, which turns the product into a sum. In base 2 the unit is the bit, and at an even split every flip costs 1 bit.",
    "Added up, the negative log likelihood is 4 bits. Divide by the 4 flips, and the average loss is 1 bit per flip."
  ],
  svg() {
    return lift(product,-264,.75)+losses(true)+[380,600,820].map((x,i)=>mid(x,462,'+',30,'ink3',{s:1,d:.1*i})).join('');
  }
});

scene({
  cont: true, id: "group", act: 0, title: "The average loss is the empirical cross-entropy",
  steps: [
    "Now group the same losses by outcome instead of by flip. Heads gets 75% of the weight and tails 25%, and those weights come from the sample.",
    "Inside the logs sit the model’s probabilities. Averaging those negative logs with the data’s weights gives the cross-entropy."
  ],
  svg() {
    return lift(losses,-266,.77)+weighted(true);
  }
});

scene({
  cont: true, id: "entropy", act: 1, title: "Matching the sample still costs bits",
  steps: [
    "Now set the model to the sample frequencies. A head then costs about 0.415 bits, and a tail costs 2.",
    "Averaged with the same weights, that’s about 0.811 bits per flip. It’s the entropy of this empirical distribution, and even a model that matches the sample exactly still pays it."
  ],
  svg() {
    return lift(weighted,-260,.79)+entropy(true);
  }
});

scene({
  cont: true, id: "gap", act: 1, title: "Forward KL measures the extra loss",
  steps: [
    "Keep that entropy fixed and switch the model back to an even split. The average loss goes back to 1 bit, which is about 0.189 bits more than the entropy.",
    "Subtract the two logs inside the average, and you get the log of the data’s probability divided by the model’s. Averaged under the data, that’s the forward KL divergence.",
    "KL can never be negative, and it’s zero only when the two distributions match. That’s why, for this model, 75% heads gives the highest likelihood."
  ],
  svg() {
    return lift(entropy)+splitLoss(true)+mid(600,543,'q = p     →     KL = '+fmt(kl(p,p))+'     ·     q('+face[0]+') = '+pct(p[0]),25,'green-ink',{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "direction", act: 1, title: "Reversing KL changes the weights",
  steps: [
    "Now swap the two distributions for the even-split model, so the model supplies the weights too. Reverse KL comes out at about 0.208 bits, a different number.",
    "Next, let the model rule out tails completely. The data contains a tail, so forward KL is infinite. Reverse KL stays finite, because the model puts no weight on tails."
  ],
  svg() {
    return directions(true);
  }
});

scene({
  id: "answer", act: 2, title: "Fixed data makes entropy constant",
  steps: [
    "So with the data fixed, cross-entropy is the data’s entropy plus the forward KL. Fitting the model changes only the second term, which is why both losses pick the same best fit.",
    "A KL penalty in reinforcement learning is different, because there the changing policy supplies the weights, so its entropy moves too. With fixed data the entropy stays put, and every bit you cut from cross-entropy is a bit cut from KL."
  ],
  svg() {
    return mid(600,104,'H(p, q) = H(p) + Dₖₗ(p ‖ q)',48,'ink',{s:0,fx:'rise'})+
      G(splitLoss(false),{s:0,d:.35,m:0,my:-135,fx:'rise'})+
      L(114,399,1086,399,{s:1,fx:'draw'})+
      mid(600,461,"Policy weights can change",29,'ink2',{s:1,d:.24,fx:'rise'})+
      mid(600,521,'Dₖₗ(π ‖ π_ref) = H(π, π_ref) − H(π)',32,'orange-ink',{s:1,d:.54,fx:'rise'});
  }
});
if(Math.abs(C-H-extra)>1e-12 || C!==total/n || kl(p,certain)!==Infinity || !Number.isFinite(kl(certain,p)) || kl(p,p)!==0 || likelihood(p)<=likelihood(q)) throw Error('loss identities');
const zhText=/[\u4e00-\u9fa5]/.test(SCENES[0].title);
const rounded = x=>Number(fmt(x)), shares=p.map(w=>w*100);
const expected={
  flips:[[n],[count[0],...(zhText?[count[1]]:[]),...shares]],
  likelihood:[[q[0]*100,1,1/likelihood(q)],[shares[0],Number(fmt(likelihood(p)*100,2))]],
  loss:[[base,bits(q[0])],[total,n,C]],group:[shares],
  entropy:[p.map(w=>rounded(bits(w))),[rounded(H)]],
  gap:[[C,rounded(extra)],[],[shares[0]]],direction:[[rounded(reverse)]]
};

// The build reads steps as literals. Verify spoken numerical quantities against
// the same calculations in both languages, even when their order changes.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const values = (line.match(/\d+(?:\.\d+)?/g)||[]).map(Number).sort((a,b)=>a-b);
  const wanted = ((expected[sc.id]||[])[i]||[]).map(Math.abs).sort((a,b)=>a-b);
  if (JSON.stringify(values)!==JSON.stringify(wanted)) throw Error(sc.id+' '+i+' / '+values+' vs '+wanted);
});

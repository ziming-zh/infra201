/* ---------- the story ---------- */
const ACTS = ["The draw order", "Resuming training", "The answer"];
const RAIL = ["Draws", "Resume", "Answer"];
const PARTS = [];
const SCENES = [];
const scene = o => SCENES.push(o);
function chapter(n) { return ""; }

/* Draw indices in the sampler are zero-based. On the stage they are one-based. */
const order = ['P','Q','P','R'];
const committed = order.indexOf('Q')+1;
const read = committed + 1;
const saved = {order:[...order], cursor:committed};
const pending = saved.order.slice(saved.cursor);
const repeated = pending[0], earlier = order.indexOf(repeated);
const seen = [...new Set(order.slice(0,committed))];
const missed = order.slice(committed,read);
const sx = i => 600+(i-(order.length-1)/2)*242;
const center = (x,y,t,o={}) => T(x,y,t,{a:"middle",size:25,w:600,...o});
const drawName = i => "Draw №".replace('№',String(i+1));
const paired = [earlier,committed];
const orderText = saved.order.join('  ·  ');

// P is a sun over hills, Q a pine grove, R a sailboat. Both occurrences of P share this exact drawing.
function landscape(x,y,id) {
  const c = id==='P'?"blue":id==='Q'?"green":"orange";
  let s=B(x-91,y-67,182,134,"",{k:c,r:16});
  const line = (d,w=4) => P(d,{col:c,sw:w});
  if (id==='P') {
    s+=circ(x+39,y-26,19,{col:"amber"});
    s+=line(`M${x-74} ${y+24}l46 -61 38 49 19 -22 45 48h-148`);
    s+=line(`M${x-42} ${y-18}l14 9 13 -10`,3);
    s+=line(`M${x-63} ${y+50}h81`,3);
  } else if (id==='Q') {
    [-46,0,46].forEach((dx,i)=>{
      const foot=y+35, h=i===1?85:58;
      s+=line(`M${x+dx} ${foot}v-17h-23l23 ${17-h} 23 ${h-17}h-23`);
    });
    s+=line(`M${x-74} ${y+36}h148`);
  } else {
    s+=line(`M${x-54} ${y+13}h108l-17 22h-74z M${x} ${y+13}v-63l-41 49h40 M${x+13} ${y-34}l26 33h-26z`);
    s+=line(`M${x-62} ${y+47}h124`,3);
  }
  return s;
}
function card(i) {
  const x=sx(i);
  return center(x,124,drawName(i),{col:"ink2",size:23})+
    landscape(x,220,order[i])+center(x,338,order[i],{f:"mono",size:39,w:750});
}
const strip = () => order.map((_,i)=>card(i)).join('');
const tag = (i,t,k,o={}) => B(sx(i)-95,369,190,60,t,{k,r:30,size:22,...o});
const used = (i,o={}) => tag(i,"Committed","green",o);
const done = () => order.slice(0,committed).map((_,i)=>used(i)).join('');
function cursor(n,label,col,o={}) {
  const x=sx(n-1)+121;
  return G(L(x,137,x,447,{col,sw:4}) + circ(x,447,8,{col}) +
    B(x-114,465,228,64,label+"  ·  "+n,{k:col,r:16,size:21}),o);
}
const savedCursor = (o={}) => cursor(saved.cursor,"Checkpoint","blue",o);
const worker = (o={}) => cursor(read,"Worker","orange",o);
function bracket(o={}) {
  const [a,b]=paired.map(sx);
  return G(P(`M${a} 363v31H${b}v-31`,{col:"blue",sw:4})+
    center((a+b)/2,448,"Same image",{col:"blue-ink"}),o);
}
const seenIds = (o={}) => B(132,466,414,64,"Seen IDs"+"   ·   "+seen.join('   '),{k:"panel",size:23,...o});
const orderBox = (o={}) => B(125,458,442,83,orderText,{k:"blue",f:"mono",size:27,sub:"Order",ss:19,...o});
const countBox = (o={}) => B(632,458,442,83,String(saved.cursor),{k:"green",size:29,sub:"Training",ss:19,...o});
function cropWindow(x,dx,dy,o={}) {
  return G(B(x+dx,220+dy,93,83,"",{r:4,k:"ring-amber"})+
    P(`M${x+dx-5} ${220+dy+14}v-19h19 M${x+dx+79} ${220+dy+88}h19v-19`,{col:"amber",sw:5}),o);
}

scene({
  id: "start", act: 0, title: "How can a data loader resume without skipping a repeated sample?",
  steps: [
    "How can a data loader resume without skipping a repeated sample?"
  ],
  svg() {
    const title = T(82, 185, ["How can a data loader", "resume without skipping", "a repeated sample?"], {f:"disp", size:61, w:750, lh:1.16, s:0, fx:"rise"});
    const button = B(82, 452, 240, 60, "Play the story", {k:"solid-blue", r:30, size:20, a:"start", pad:58}) +
      `<path d="M108 470v24l20-12z" class="c-paper"/>`;
    return title + G(button, {s:0, d:0.5, act:"play", c:"cta"});
  }
});

scene({
  id: "order", act: 0, title: "The same image can come up twice",
  steps: [
    "Say the sampler hands out images in a fixed order, and each pick is called a draw. Here the order is P, Q, P, R.",
    "Repeats are deliberate here. To balance classes, or to favour better data, a sampler draws some images more than once, so draw 1 and draw 3 are the same image, P."
  ],
  svg() {
    let s="";
    order.forEach((_,i)=>{s+=G(card(i),{s:0,d:0.4*i,fx:"rise"});});
    return s+bracket({s:1,fx:"rise"});
  }
});

scene({
  cont: true, id: "commit", act: 0, title: "The checkpoint covers P and Q",
  steps: [
    "Now follow the draws into training. To keep the example small, each image gets an update of its own, so the trainer finishes P and then Q.",
    "Right after Q, the job saves the model and the optimizer in a checkpoint. The checkpoint holds 2 draws, and that count is the committed position."
  ],
  svg() {
    let s=strip()+bracket({x:0});
    order.slice(0,committed).forEach((_,i)=>{s+=used(i,{s:0,d:0.45+i*0.65,fx:"pop"});});
    return s+savedCursor({s:1,fx:"rise"});
  }
});

scene({
  cont: true, id: "prefetch", act: 0, title: "A worker has already read the next P",
  steps: [
    "But the loader doesn't wait for training. By the time the checkpoint is saved, one of its workers has already read draw 3 into memory, which is called prefetching.",
    "So the worker has read 3 images, but only 2 of them have changed the saved model."
  ],
  svg() {
    const ahead=read-1;
    let s=strip()+done()+savedCursor();
    s+=G(circ(sx(ahead),345,7,{col:"orange"}),{s:0,m:0,my:51,md:0.25,x:1});
    return s+tag(ahead,"Prefetched","orange",{s:0,d:0.7,fx:"pop"})+
      worker({s:1,fx:"rise"});
  }
});

scene({
  cont: true, id: "skip", act: 1, title: "Resuming where the worker stopped skips a draw",
  steps: [
    "Now suppose the job crashes, and the prefetched image is lost with the worker's memory. If the loader picks up after the last image it read, it goes straight to R.",
    "That skips draw 3, which training never saw. You might try to guard against this with a list of the image IDs training has already seen.",
    "But P is already on that list, from the first draw. So a filter that drops every image it has seen would still lose the second P."
  ],
  svg() {
    let s=strip()+done()+tag(read-1,"Prefetched","orange",{x:0})+savedCursor({x:1})+worker({x:1});
    s+=tag(read,"Next","orange",{s:0,d:0.9,fx:"rise"})+
       AR(sx(read-1),80,sx(read),80,{col:"orange",s:0,d:0.2,sw:4,x:1});
    s+=tag(committed,"Skipped","red",{s:1,fx:"pop"})+seenIds({s:1,d:0.55,fx:"rise"});
    return s+ARC([sx(earlier),84,sx(earlier),21,sx(committed),21,sx(committed),84],{s:2,col:"red",sw:4})+
      badge(sx(committed)+80,165,22,"bad",{s:2,d:0.9,fx:"pop"});
  }
});

scene({
  cont: true, id: "restore", act: 1, title: "Save the draw order and the count",
  steps: [
    "To tell the two draws of P apart, the checkpoint has to know the order they came in. So save the draw order with it, and since this one is short, store it whole.",
    "Next to the order, save how many draws training has used. The updates in this checkpoint cover exactly 2."
  ],
  svg() {
    return strip()+done()+seenIds({x:0})+tag(committed,"Skipped","red",{x:0})+tag(read,"Next","orange",{x:0})+
      orderBox({s:0,d:0.55,fx:"rise"})+countBox({s:1,d:0.2,fx:"rise"})+
      L(sx(committed)-121,130,sx(committed)-121,425,{s:1,col:"green",sw:4,fx:"draw"});
  }
});

scene({
  cont: true, id: "resume", act: 1, title: "The next draw is P, then R",
  steps: [
    "When the job restarts, the loader restores that order and that count. The count is 2, so adding 1 gives the next draw, number 3.",
    "That's image P again, and then image R. With the updates already in the checkpoint, training sees the order it would have seen without the crash."
  ],
  svg() {
    let s=strip()+done()+orderBox({x:0})+countBox({x:0})+L(sx(committed)-121,130,sx(committed)-121,425,{col:"green",sw:4});
    s+=B(364,458,472,82,"Next draw"+"    "+saved.cursor+" + "+1+" = "+(saved.cursor+1),{s:0,k:"blue",size:28,d:0.45,fx:"rise",x:1});
    s+=tag(saved.cursor,"Next","blue",{s:0,d:1.1,fx:"pop",x:1});
    s+=G(L(sx(committed)-45,75,sx(committed)+45,75,{col:"blue",sw:7}),{s:0,d:1.1,m:1,mx:sx(committed+1)-sx(committed),md:0.67});
    pending.forEach((_,j)=>{s+=used(saved.cursor+j,{s:1,d:0.45+0.75*j,fx:"pop"});});
    return s+center(600,518,orderText,{f:"mono",size:34,s:1,d:1.65});
  }
});

scene({
  cont: true, id: "crop", act: 1, title: "The same draw can still give a different crop",
  steps: [
    "With the order restored, look closer at that second P. If training cuts a random crop from each image, the worker that prefetched it may have cut this region.",
    "After a restart, the same draw can land on a different region. So if you need the same pixels too, save the random state behind the crop, or compute the crop from a fixed seed and the draw number."
  ],
  svg() {
    const x=sx(committed), left=392, right=808;
    let s=G(order.map((_,i)=>i===committed?'':card(i)).join('')+done()+pending.map((_,i)=>used(committed+i)).join('')+
      center(600,518,orderText,{f:"mono",size:34}),{x:0});
    s+=G(card(committed),{m:0,mx:left-x,md:0.45})+cropWindow(left,-77,-50,{s:0,d:1.25,fx:"pop"});
    s+=center(left,423,"Crop A",{s:0,d:1.45,size:29,col:"amber-ink"});
    s+=G(card(committed),{s:1,m:1,mx:right-x,md:0.1})+cropWindow(right,-13,-47,{s:1,d:0.85,fx:"pop"});
    return s+center(right,423,"Crop B",{s:1,d:1.05,size:29,col:"amber-ink"})+
      center(600,522,"Same draw"+"   ·   "+"Different crops",{s:1,d:1.35,col:"ink2"});
  }
});

scene({
  id: "takeaways", act: 2, title: "Resume from the count the checkpoint saved",
  steps: [
    "So the loader should read P again. The checkpoint's updates end at Q, and in the saved order P comes next.",
    "Workers usually read ahead of training, so their position overstates what the model has used. Restore the draw order, then continue after the last draw the checkpoint counted.",
    "That brings back the order of the samples. A random transform like the crop needs its own saved state, or a choice you can recompute from the draw."
  ],
  svg() {
    let s="";
    const rows=[
      ["Read "+repeated+" again","Use the next draw in the saved order."],
      ["Save the committed position","Store the draw order with the checkpoint."],
      ["Replay random transforms separately","The same image can still get a different crop."]
    ];
    rows.forEach(([title,sub],i)=>{
      const y=119+i*158;
      const icon=i===0?B(114,y-37,122,74,drawName(committed),{k:"blue",size:23}):
        i===1?B(114,y-37,122,74,order.slice(0,committed).join(" · "),{k:"green",size:27}):
        P(`M133 ${y-36}v58h74 M145 ${y-22}h49v58`,{col:"amber",sw:7});
      s+=G(B(78,y-61,1044,130,"",{r:20})+icon+T(288,y-5,title,{f:"disp",size:30,w:750})+
        T(288,y+36,sub,{size:22,col:"ink2"}),{s:i,fx:"rise"});
    });
    return s;
  }
});

(function checkNarration(){
  const next = saved.cursor+1;
  const expected={order:[[],paired.map(i=>i+1)],commit:[[],[committed]],prefetch:[[read],[read,committed]],
    skip:[[],[next],[]],restore:[[],[saved.cursor]],resume:[[committed,1,next],[]]};
  for(const sc of SCENES) sc.steps.forEach((line,k)=>{
    const nums=(line.match(/\d+/g)||[]).map(Number);
    const want=sc.id==='resume' && k===0 && /重启/.test(line)
      ? [committed,1,next] : (expected[sc.id]?.[k]||[]);
    if(String(nums)!==String(want)) throw new Error('number mismatch '+sc.id+k);
  });
  const saidOrder = SCENES.find(sc=>sc.id==='order').steps[0];
  const saidResume = SCENES.find(sc=>sc.id==='resume').steps[1];
  if (![', ','、'].some(sep=>saidOrder.includes(order.join(sep))) ||
      (saidResume.match(/[PQR]/g)||[]).join('')!==pending.join('') ||
      missed.length!==1 || missed[0]!==repeated || !seen.includes(repeated) ||
      order.slice(0,saved.cursor).concat(pending).join('')!==order.join('')) throw new Error('resume mismatch');
})();

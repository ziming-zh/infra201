/* ---------- the story ---------- */
const ACTS=["Layer","Routing","Derivatives","Limits","Overlap"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const txt=(x,y,v,s=0,size=31,col='ink',o={})=>T(x,y,v,{size,s,w:640,a:'middle',col,fx:'rise',...o});
const box=(x,y,w,v,s=0,k='blue',o={})=>B(x-w/2,y-34,w,68,v,{s,k,size:29,fx:'pop',...o});
const line=(x,y,X,Y,s,col='blue',o={})=>AR(x,y,X,Y,{s,col,sw:3,fx:'draw',...o});
const p=[.8,.7,.6,.3],q=[.8,.7,.9,.4],f=p.filter(x=>x>.5).length/p.length,
mean=v=>v.reduce((s,x)=>s+x,0)/v.length,loss=v=>2*(f*mean(v)+(1-f)*(1-mean(v))),
part=v=>2*(v.reduce((s,x)=>s+f*x+(1-f)*(1-x),0))/p.length,
g=[f,1-f].map(x=>2*x/p.length), n=v=>v.toFixed(2);
if(q.filter(x=>x>.5).length!==3||n(loss(p))!=='1.10'||n(loss(q))!=='1.20'||n(part(p.slice(0,2))+part(p.slice(2)))!=='1.10'||g[0]!==.375||g[1]!==.125)throw Error('case');
function intro(){
 return T(78,168,["Why can MoE load balancing","skip a cross-node reduction","in backward?"],{size:54,f:'disp',w:760,lh:1.22,s:0,fx:'rise'})+
 T(81,380,"Infra 201  /  Model training  ·  Simulated case",{size:22,col:'ink2',s:0,d:.2})+
 G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+'<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
}
function machines(v,step=0,show=1){
 let z=txt(600,58,"Top 1   ·   Probability of A",step,28,'ink2');
 for(let i=0;i<2;i++){
 const x=84+i*560;
 z+=box(x+236,113,468,i?"Remote node":"Local node",step,'card');
 for(let j=0;j<2;j++){
 const k=2*i+j,y=207+j*72,r=v[k],w=280;
 z+=txt(x+22,y+9,'t'+(k+1),step,26);
 z+=B(x+62,y-24,w,48,'',{k:'ghost',s:step});
 z+=B(x+62,y-24,r*w,48,'',{k:r>.5?'blue':'orange',s:step,d:.12*k,fx:'grow-x'});
 z+=L(x+202,y-28,x+202,y+28,{col:'ink2',sw:2,dash:'5 4',s:step});
 z+=txt(x+385,y+8,r.toFixed(1),step,27);
 z+=txt(x+452,y+9,r>.5?"A":"B",show,29,r>.5?'blue-ink':'orange-ink',{d:j*.2});
 }}
 return z
}

function counts(){return machines(p)+box(320,365,438,"A × 2      B × 0",1)+box(880,365,438,"A × 1      B × 1",1)+
 line(320,406,423,461,2,'green')+line(880,406,777,461,2,'green')+
 box(600,502,712,"Sum counts"+'     (3, 1)    →    f = (3/4, 1/4)',2,'green',{d:.38});}
function value(){return machines(p,0,0)+txt(600,365,'P = (0.60, 0.40)')+
 txt(600,440,'L = 2 × (¾ × 0.60  +  ¼ × 0.40)',1,38,'blue-ink')+box(600,513,310,'L = 1.10',2,'green')}
function slope(){return txt(600,62,"Hard counts held fixed",0,30,'ink2')+
 txt(600,135,'L = 2 × (¾ × Pᴀ + ¼ × Pʙ)',0,39)+
 txt(116,226,'Pᴀ =',0,36)+box(329,216,300,'(p₁ᴀ + p₂ᴀ',0)+txt(515,226,'+',0,34)+box(706,216,300,'p₃ᴀ + p₄ᴀ)',0,'amber')+
 txt(938,226,'÷ 4',0,36)+txt(329,288,"Local node",0,24,'blue-ink')+txt(706,288,"Remote node",0,24,'amber-ink')+
 line(329,305,329,339,1)+line(706,305,706,339,1,'orange')+
 box(329,381,300,'(1 + 0',1)+box(706,381,300,'0 + 0)',1,'amber')+txt(515,391,'+',1,34)+txt(938,391,'÷ 4',1,36)+txt(100,391,'∂Pᴀ / ∂p₁ᴀ =',1,21)+
 box(600,500,1000,'∂L / ∂p₁ = 2 × (¾, ¼) / 4 = (0.375, 0.125)',2,'green',{size:34})}
function compare(){return machines(q,0,0)+txt(600,362,"Same winners"+'     f = (¾, ¼)',0,29,'green-ink')+
 box(310,430,492,'Pᴀ    0.60  →  0.70',1,'amber')+box(890,430,492,'L    1.10  →  1.20',1,'amber')+
 txt(600,535,'∂L / ∂p₁ = (0.375, 0.125)   ✓',2,37,'green-ink')}
function boundary(){return machines(q,0,0)+txt(600,370,'Pᴀ    0.60  →  0.70',0,32,'amber-ink')+
 box(289,473,346,'J = (Pᴀ)²',0,'card')+line(469,473,521,473,1,'orange')+box(842,473,623,'∂J / ∂p₁ᴀ = 2 Pᴀ / 4     0.30 → 0.35',1,'amber')}
function traffic(){return txt(600,60,"Original batch"+'     f = (¾, ¼)',0,31,'green-ink')+
 txt(600,126,'Lᵣ = 2 × (¾ Σ pᴀ + ¼ Σ pʙ) / 4',0,37)+
 box(300,213,460,"Local node"+'     0.625')+box(900,213,460,"Remote node"+'     0.475')+
 line(300,255,456,310,1)+line(900,255,744,310,1)+box(600,351,610,"Log the sum"+'     L = 1.10',1,'card')+
 line(139,255,139,420,1,'green')+line(1061,255,1061,420,1,'green')+
 box(254,465,407,"Local gradients",1,'green')+box(946,465,407,"Local gradients",1,'green')+
 line(470,453,730,453,2)+line(730,477,470,477,2)+txt(600,543,"Synchronize shared weight gradients",2,26,'blue-ink')}
// Row positions show dependencies. Only the schedule below has a time axis.
function layerMap(mode) {
 const before=mode==='forward', opt=mode==='local-path';
 const main=before?1:0, cnt=before?2:0, prob=before?3:opt?1:0;
 const xs=[124,360,596,832,1068];
 let s='';
 const put=(x,y,w,v,k,step,d=0,o={})=>s+=B(x-w/2,y-32,w,64,v,{k,size:23,s:step,d,fx:'pop',...o});
 const edge=(x,y,u,v,step,color='ink2',d=0)=>s+=line(x,y,u,v,step,color,{d});
 const bend=(p,step,color,d=0)=>s+=ARC(p,{s:step,fx:'draw',col:color,sw:3,d});
 s+=txt(36,41,"FORWARD   →",0,22,'blue-ink',{a:'start'});
 s+=txt(1160,41,"Expert parallelism   ·   Top 1",0,21,'ink2',{a:'end'});
 const fw=[["Gate","Softmax · Top 1"],["Dispatch","All-to-all"],["Experts","FFN"],["Return","All-to-all"],["Combine","Output"]];
 const bw=[["Input gradient","Unpack"],["Return dX","All-to-all"],["Experts","FFN backward"],["Send dY","All-to-all"],["Output gradient","Uncombine"]];
 for(let j=0;j<5;j++){
   const x=xs[j],k=j%2?'amber':'blue',d=before?j*.19:0;
   if(j)edge(x-133,97,x-104,97,main,'blue',d-.08<0?0:d-.08);
   put(x,97,195,fw[j][0],k,j===0?0:main,d,{sub:fw[j][1],ss:18});
 }
 const late=opt?'green':'red';
 bend([151,134,151,215,191,215,226,215],cnt,'green');
 put(388,215,306,"All-reduce counts",'green',cnt,.13);
 bend([89,134,89,305,128,305,226,305],prob,late);
 put(388,305,306,opt?"Local probability sum":"All-reduce probabilities",late,prob,.13,{size:22});
 bend([545,215,580,215,577,244,616,244],cnt,'green',.25);
 bend([545,305,580,305,577,279,616,279],prob,late,.25);
 put(732,260,218,opt?"Local loss":"Auxiliary loss",'card',cnt,.35);
 s+=txt(1010,209,"Hard counts",cnt,23,'green-ink');
 s+=txt(1010,241,"No gradient",cnt,22,'ink2');
 s+=txt(1010,302,opt?"No probability sum":"Differentiable sum",prob,22,late+'-ink');
 s+=txt(1010,332,opt?"across nodes":"One possible baseline",prob,20,'ink2');
 if(before)return s;
 s+=txt(36,547,"←   BACKWARD",0,22,'blue-ink',{a:'start'});
 for(let j=4;j>=0;j--){
   const x=xs[j],d=opt?0:(4-j)*.18;
   if(j<4)edge(x+133,475,x+104,475,0,'blue',Math.max(0,d-.08));
   put(x,475,195,bw[j][0],j%2?'amber':'blue',0,d,{sub:bw[j][1],ss:18});
 }
 bend([730,296,730,365,696,390,641,390],1,late);
 put(460,390,344,opt?"Local probability gradient":"All-reduce gradients",late,1,.16,{size:22});
 edge(283,390,246,390,1,late,.31);
 put(140,390,200,"Gate backward",'blue',1,.42,{size:22});
 s+=txt(1160,547,opt?"Local derivative   ·   2f / 4":"Two branches   ·   dependency view",1,22,'ink2',{a:'end'});
 edge(140,424,140,441,1,'blue');
 if(opt)s+=B(228,174,320,82,'',{k:'ring-amber',r:14,s:2,fx:'pop'});
 else s+=txt(977,397,"Can we skip this sum?",2,25,'red-ink');
 return s;
}
function schedule(){
 const compute=5,short=3,long=7,base=compute+short;
 const X=t=>207+109*t;
 let s=txt(600,53,"After dispatch   ·   Simulated time (ms)",0,30);
 const bar=(t,y,len,label,k,i,o={})=>B(X(t)+2,y,109*len-4,55,label,{s:i,k,size:23,r:8,fx:'grow-x',...o});
 for(let i=0;i<=8;i++){
   s+=txt(X(i),109,String(i),0,22,'ink2');
   s+=L(X(i),125,X(i),438,{sw:1,col:'line2'});
 }
 s+=txt(100,176,"Serial",0,25,'ink',{x:3});
 s+=bar(0,141,short,"Counts  ·  3",'green',0,{x:3})+bar(short,141,compute,"Experts  ·  5",'blue',0,{d:.35,x:3});
 s+=box(600,169,810,"Slower network"+'     7 + 5 = 12 ms',3,'card');
 s+=txt(100,286,"Network",1,24)+txt(100,372,"Compute",1,24);
 s+=bar(0,250,short,"Counts  ·  3",'green',1,{x:3})+bar(0,336,compute,"Experts  ·  5",'blue',1);
 s+=bar(0,250,long,"Counts  ·  7",'green',3)+bar(compute,336,long-compute,"Wait  ·  2",'red',3);
 s+=txt(600,499,"Wait first"+'     '+short+' + '+compute+' = '+base+' ms',0,32,'ink',{x:1});
 s+=txt(600,499,"Two streams   ·   independent work",1,29,'blue-ink',{x:2});
 for(const [k,end,dur] of [[2,compute,short],[3,long,long]]){
   const hide=k===2?3:undefined;
   s+=L(X(end),222,X(end),432,{s:k,x:hide,sw:3,col:'green',dash:'6 5'});
   s+=line(X(dur),308,X(end),329,k,'green',{x:hide});
   s+=txt(X(end),456,"Read counts",k,23,'green-ink',{x:hide});
   s+=txt(600,523,'max('+dur+', '+compute+') = '+Math.max(compute,dur)+' ms',k,34,'ink',{x:hide});
 }
 return s;
}

scene({
  id: "start", act: 0, title: "Why can MoE load balancing skip a cross-node reduction in backward?",
  steps: ["Why can mixture of experts load balancing skip a cross-node reduction in backward?"],
  svg() { return intro(); }
});
scene({
  id: "forward", act: 0, title: "Forward splits at the router",
  steps: ["Follow one layer with experts on different machines. The gate scores each token. Softmax gives probabilities, and the largest score picks the expert.", "An all-to-all sends tokens to their experts. The experts compute in parallel. A second exchange brings the outputs back to combine in token order.", "A separate branch counts how many tokens chose each expert. An all-reduce adds those counts across machines for the balancing loss.", "Some implementations also sum probabilities across machines. What happens when we differentiate that sum?"],
  svg() { return layerMap('forward'); }
});
scene({
  cont: true, id: "reverse", act: 0, title: "Backward follows both paths in reverse",
  steps: ["Read the bottom row from right to left. Output gradients travel back to the experts. After expert backward, an exchange returns input gradients to the original machines.", "Now follow the balancing loss. If the probability sum used a differentiable all-reduce, its backward can sum upstream gradients across machines again.", "The hard counts have no gradient. Can we feed the gate its loss gradient without that extra exchange? Let’s check four tokens."],
  svg() { return layerMap('reverse'); }
});
scene({
  id: "counts", act: 1, title: "Share the counts",
  steps: ["Take four tokens on two machines. Each goes to the expert with the higher probability. The bars show the probability of picking expert A.", "The first machine sends both tokens to A. The second splits its tokens. Each machine knows only its own counts.", "Sum the counts across machines. Both now know that A took three quarters of the tokens and B took one quarter. Call those fractions f."],
  svg() { return counts(); }
});
scene({
  cont: true, id: "value", act: 2, title: "The loss value uses a global mean",
  steps: ["The counts tell us who won. To see how strongly the router favored A, average all four probabilities. That gives point six.", "For this Switch style loss, multiply each expert’s share by its mean probability, add the products, then multiply by two for two experts. We set the loss coefficient to one.", "That gives one point one. To report that number we need information from both machines. What about the slope for one local token?"],
  svg() { return value(); }
});
scene({
  id: "slope", act: 2, title: "One local probability has a fixed coefficient",
  steps: ["Expand the mean. Each token contributes its probability divided by four. During backward we treat the hard counts as constants.", "Differentiate with respect to the first token’s probability for A, holding the other entries fixed. All the remote terms disappear.", "The coefficient is two times three quarters divided by four. For B, use one quarter instead. Both derivatives need just the shared fractions and the batch size."],
  svg() { return slope(); }
});
scene({
  id: "compare", act: 2, title: "Change only the remote probabilities",
  steps: ["Keep our two tokens fixed. The other machine raises its probabilities for A, but neither token switches experts.", "The mean rises from point six to point seven. The global loss rises from one point one to one point two.", "The counts stayed fixed. So the two local derivatives stayed fixed too. The router can now differentiate through softmax using local probabilities."],
  svg() { return compare(); }
});
scene({
  cont: true, id: "boundary", act: 3, title: "When does the remote mean matter?",
  steps: ["Now square the mean probability for A. Keep the same four tokens and the same change on the remote machine.", "The derivative is twice the mean divided by four. It moves from point three to point three five. Here the mean must be available, even with identical counts."],
  svg() { return boundary(); }
});
scene({
  id: "traffic", act: 3, title: "What still crosses the network?",
  steps: ["Back to the original loss. Each machine weights its local probability sums by the shared fractions and divides by the global token count, with the same factor of two.", "Those contributions add up to the reported loss. Their local derivatives are ready before the logging sum finishes.", "Shared router weights still need gradient synchronization. We skipped the extra probability reduction on the backward path."],
  svg() { return traffic(); }
});
scene({
  id: "local-path", act: 4, title: "Only the probability reduction leaves the gradient path",
  steps: ["Return to the layer. We still exchange tokens and their gradients, and we still sum the counts.", "Each node uses shared counts and local probabilities to compute its loss contribution. The gate gets its gradient locally, skipping both probability reductions.", "One wait remains. Can we run the experts while the count reduction is in flight?"],
  svg() { return layerMap('local-path'); }
});
scene({
  id: "overlap", act: 4, title: "Wait only when the counts are read",
  steps: ["Here is a simulated schedule after dispatch. Suppose the counts take three milliseconds to sum, and expert computation takes five. Waiting immediately takes eight in total.", "Launch the count reduction asynchronously. Run the experts on a separate stream. They already have their inputs and do not read the balancing counts.", "Defer the local loss calculation. Make its stream wait just before reading the counts. With perfect overlap this segment takes five milliseconds.", "If the reduction takes seven milliseconds, two remain exposed. Contention can also slow both operations. Measure the full training step separately."],
  svg() { return schedule(); }
});

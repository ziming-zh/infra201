/* ---------- the story ---------- */
const ACTS=["Local pairs", "Merge", "Write"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const data=[0,0,2,2],xs=i=>239+i*240,blocks=[data.slice(0,2),data.slice(2)];
const stats=blocks.map(v=>{let m=Math.max(...v);return [m,v.reduce((s,x)=>s+Math.exp(x-m),0)]});
const M=Math.max(...stats.map(a=>a[0])),scales=stats.map(([m,l])=>l*Math.exp(m-M)),Z=scales[0]+scales[1],prob=data.map(x=>Math.exp(x-M)/Z);
const inputs=()=>many(4,i=>tile(xs(i),104,217,73,data[i],i<2?'blue':'orange',34));
const pair=i=>tile(359+i*480,270,395,85,'(m, ℓ) = ('+stats[i].join(', ')+')',i?'orange':'blue',31);
const both=()=>many(2,pair);
const globalPair=()=>tile(600,478,615,85,'M = '+M+'     ·     L ≈ '+Z.toFixed(4),'green',33);
scene({
  id: "start", act: 0, title: "How do three GPU kernels compute one very long 1D softmax?",
  steps: ["How do three GPU kernels compute one very long 1D softmax?"],
  svg() {
return T(78,209,["How do three GPU kernels compute", "one very long 1D softmax?"],{f:'disp',size:54,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · kernels and numerics  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "row", act: 0, title: "One row means one denominator",
  steps: ["Take a single row, too long for one block to hold. A plain sum over it would end in one number, but softmax has to write a probability for every input, and all of them share one denominator.", "To check it by hand, shrink the row to two tiles, with two zeros in the left one and two twos in the right. If each tile normalizes on its own, every output is a half, and the four of them add up to two instead of one."],
  svg() {
return reveal(0,inputs()+mid(600,202,'x[0 … N − 1]',25,'ink2'))+
 reveal(0,tile(600,335,712,86,"Sum   →   1      /      Softmax   →   N", 'card',30),.3,1)+
 many(4,i=>arr(xs(i),244,xs(i),328,1,.08*i)+reveal(1,tile(xs(i),383,217,76,'½',i<2?'blue':'orange',32),.48+i*.07))+
 reveal(1,mid(600,516,'½ + ½ + ½ + ½  =  2   ✕',36,'red-ink'),.91);
  }
});
scene({
  cont: true, id: "local", act: 0, title: "Kernel one keeps a maximum and a scaled sum",
  steps: ["So the first kernel gives each block a part of the row. The block finds its maximum, m, subtracts m from each value before taking the exponential, so that nothing overflows, and adds up those terms to get ell.", "The left block gives a maximum of zero and a sum of two, and the right block gives two and two. Both sums are two, but they're measured from different reference points.", "Each block writes only this pair. It can even build the pair in one pass, raising the maximum and rescaling the sum so far whenever a larger value arrives."],
  svg() {
return inputs()+reveal(0,mid(600,453,'m = max(xᵢ)       ℓ = Σ exp(xᵢ − m)',37,'ink'))+
 many(4,i=>arr(xs(i),150,359+Math.floor(i/2)*480,217,0,.12*i))+
 many(2,i=>reveal(1,pair(i),.25*i))+
 reveal(2,mid(600,532,"K1   ·   one pair per block",26,'blue-ink'));
  }
});
scene({
  cont: true, id: "merge", act: 1, title: "Kernel two puts both sums on one scale",
  steps: ["The second kernel runs as a single block, whose threads stride across all the pairs. To merge two pairs, it first takes the larger maximum, here two.", "Then it multiplies each old sum by the exponential of its own maximum minus the new one. The left sum shrinks to about zero point two seven, and the right one stays at two.", "Only now can the sums be added, which gives a global denominator of about two point two seven. Adding the original sums as they were would have given four."],
  svg() {
return G(both(),{m:0,my:-167})+reveal(0,mid(600,212,'M = max('+stats.map(a=>a[0]).join(', ')+') = '+M,35,'green-ink'),.45)+
 many(2,i=>reveal(1,tile(359+480*i,313,445,79,stats[i][1]+' × exp('+stats[i][0]+' − '+M+') ≈ '+scales[i].toFixed(4),i?'orange':'blue',26),.31*i))+
 arr(359,362,522,422,2,0,'green')+arr(839,362,678,422,2,0,'green')+reveal(2,globalPair(),.43);
  }
});
scene({
  cont: true, id: "write", act: 2, title: "Kernel three writes all N outputs",
  steps: ["Now every block can read the global pair. The third kernel rereads each input, subtracts the global maximum, takes the exponential and divides by the global sum.", "Each zero gets about six percent and each two about forty-four, so the whole row sums to one, and it still would if every input were shifted by a thousand."],
  svg() {
return G(globalPair(),{m:0,my:-385})+reveal(0,mid(600,208,'yᵢ = exp(xᵢ − M) / L',36,'ink'),.4)+
 G(inputs(),{s:0,m:0,my:201,d:.65})+
 many(4,i=>arr(xs(i),351,xs(i),397,1,i*.07)+reveal(1,tile(xs(i),439,217,68,prob[i].toFixed(4),'green',30),.38+i*.12))+
 reveal(1,mid(600,542,'Σ yᵢ = '+prob.reduce((s,x)=>s+x).toFixed(0)+'      ·      softmax(x + 1000) = softmax(x)',25,'green-ink'),.94);
  }
});
scene({
  id: "passes", act: 2, title: "Two kernels reduce, and the third writes in parallel",
  steps: ["So one long softmax takes three kernels, because every output needs the same scale. In kernel one, each block writes its local maximum and its shifted sum of exponentials.", "Kernel two merges the pairs in one block, or adds another level of reduction if that block becomes a bottleneck. Because all three are launched on the same stream, each one waits for the one before.", "Kernel three rereads the vector and normalizes every element in parallel. But what makes the split correct happens in kernel two, where each partial sum is rescaled to the common maximum before any of them are added."],
  svg() {
const cx=i=>318+186*i;
return reveal(0,mid(118,112,'K1',31,'blue-ink')+many(4,i=>tile(cx(i),102,167,77,'(m, ℓ) '+(i+1),'blue',25))+
 mid(600,49,"Local statistics   ·   many blocks",24,'ink2'))+
 many(4,i=>arr(cx(i),151,470+i*84,222,1,i*.09,'green'))+
 reveal(1,mid(118,277,'K2',31,'green-ink')+tile(600,267,555,75,"1 block   →   (M, L)", 'green',30),.33)+
 many(4,i=>arr(470+i*84,314,cx(i),391,2,.08*i,'orange'))+
 reveal(2,mid(118,444,'K3',31,'orange-ink')+many(4,i=>tile(cx(i),435,167,71,'xᵢ → yᵢ','orange',28))+
 mid(600,532,'yᵢ = exp(xᵢ − M) / L',31,'ink'),.48)+
 reveal(2,mid(1032,277,"rescale to M, then add",24,'green-ink'),2.6);

  }
});

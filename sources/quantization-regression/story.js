/* ---------- the story ---------- */
const ACTS=["Reproduce", "Isolate", "Calibrate", "Retest"], RAIL=ACTS.slice();
const PARTS=[], SCENES=[], scene=o=>SCENES.push(o);
function chapter(){return ''}

// Toy binary classifier. Each example reads a single activation in group S or L.
// For these examples the weights and the cached keys and values are exactly representable.
// The ground truth is independent of the prediction. The reference gets these cases right.
const bins=4, calibrationMax=[3,6], [tight,wide]=calibrationMax.map(x=>x/(bins-1));
const limits=[.8,4], probes=[[0,.9,true],[1,5.6,true]];
const tests=[[[0,.3,false],[0,.85,true],[0,1.1,true],[1,3.7,false]],
             [[0,.4,false],[1,3.6,false],[1,5.15,true],[1,5.75,true]]];
const styles=[[tight,tight],[wide,wide],[tight,wide],[0,0]];
const cost=[[9,8],[9,8],[11,9],[14,11]], target=[12,10]; // invented p95 milliseconds and GiB
const value=([g,x],mode)=>{const d=styles[mode][g];return d?Math.min(bins-1,Math.round(x/d))*d:x};
const answer=(p,mode)=>value(p,mode)>limits[p[0]];
const correct=(p,mode)=>answer(p,mode)===p[2];
const totals=styles.map((_,mode)=>tests.map(a=>a.filter(p=>correct(p,mode)).length));
const [small,large]=probes, q=(p,m)=>answer(p,m)?"Yes":"No";
const hit=(p,m)=>correct(p,m)?'green':'red';
const mid=(x,y,t,size=26,col='ink',o={})=>T(x,y,t,{a:'middle',w:650,size,col,...o});
const line=(y,t,o={})=>mid(600,y,t,30,'blue-ink',o);
const up=(s=0,d=.1)=>({s,d,fx:'rise'});
const box=(x,y,w,t,k='card',o={})=>B(x-w/2,y-31,w,62,t,{size:26,r:12,k,...o});
const link=(x,y,x2,y2,s,d)=>AR(x,y,x2,y2,{s,d,sw:3,col:'ink3',dur:.6});
function promptCard(){
 return box(600,102,602,"Can I return this item?",'blue',{size:30});
}
const cols=[250,515,780];
function settings(){
 return cols.map((x,i)=>mid(x,192,["Weights","Activations","KV cache"][i],24,'ink2')).join('')+mid(1020,192,"Answer",24,'ink2');
}
function replay(y,restore,s,d){
 const mode=restore===1?3:0;
 let a=cols.map((x,i)=>box(x,y,230,i===restore?"Reference":"Quantized",i===restore?'blue':'panel',{size:23})).join('');
 return G(a,s===null?{}:up(s,d))+G(box(1020,y,150,q(large,mode),hit(large,mode)),s===null?{}:{s,d:d+.45,fx:'pop'});
}
const gridX=v=>285+116*v;
function scaleRow(p,m,y){
 const step=styles[m][p[0]];
 let row=mid(142,y+8,p[0]?"Group B":"Group A",26,'ink2')+L(gridX(0),y,gridX(6),y,{col:'line2',sw:3});
 const cutoff=gridX(limits[p[0]]);
 row+=L(cutoff,y-31,cutoff,y+30,{col:'orange',dash:true,sw:3})+mid(cutoff,y+70,'> '+limits[p[0]],23,'orange-ink');
 for(let i=0;i<bins;i++){
  const x=gridX(step*i);
  row+=circ(x,y,10,{col:'blue'})+mid(x,y+35,step*i,21,'ink2');
 }
 return row;
}
function marker(p,m,y,s,d){
 const x=gridX(p[1]),end=gridX(value(p,m)),k=hit(p,m);
 const atStep=s===null?{}:{s,d,fx:'pop'};
 const pin=B(x-49,y-97,98,48,p[1],{size:25,k:'blue'})+P('M'+x+' '+(y-49)+'v25',{col:'blue',sw:3});
 const point=circ(x,y-23,9,{col:'blue'});
 const moved=s===null?circ(end,y,18,{col:k}):G(point,{s,d:d+.22,m:s,mx:end-x,my:23,md:d+.64});
 return G(pin,atStep)+moved+G(circ(end,y,17,{col:k})+mid(end,y+7,value(p,m),20,'paper')+
  box(1096,y,110,q(p,m),k,{size:24}),s===null?{}:{s,d:d+1.2,fx:'pop'});
}
const row=(p,m,y)=>scaleRow(p,m,y)+marker(p,m,y,null,0);
const tag=()=>line(80,"Separate scales");
const labels=["Narrow","Wide","By group","Reference activations"];
function chartTitles(){
 return mid(504,164,"Short prompts",26,'ink2')+mid(887,164,"Long prompts",26,'ink2');
}
function chartRow(m,y,s){
 let z=mid(196,y+9,labels[m],25,m===2?'blue-ink':'ink');
 tests.forEach((a,i)=>{
  const x=349+i*383;
  a.forEach((p,j)=>{
   const ok=correct(p,m),u=x+j*60;
   z+=G(box(u,y,50,'',ok?'green':'red',{r:9})+(ok?CK(u,y,22,'green-ink'):XX(u,y,20,'red-ink')),
      s===null?{}:{s,d:.18+.08*(4*i+j),fx:'pop'});
  });
  z+=mid(x+267,y+8,totals[m][i]+' / '+a.length,26,totals[m][i]===a.length?'green-ink':'red-ink',s===null?{}:up(s,.88));
 });
 return s===null?z:G(z,up(s,0));
}

scene({
  id: "start", act: 0, title: "How do you recover accuracy after quantization?",
  steps: [
    "How do you recover accuracy after quantization?"
  ],
  svg() {
    return T(78,210,["How do you recover accuracy", "after quantization?"],{f:'disp',size:60,w:760,lh:1.17,s:0,fx:'rise'})+
      T(81,380,"Infra 201 · serving",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});

scene({
  id: "pair", act: 0, title: "The same prompt gets a different answer",
  steps: [
    "Quantization stores the model's weights, the intermediate values it computes and its cached keys and values in fewer bits, and rounding moves each of them a little. A simulated model that answers one yes-or-no question is small enough to follow every move. The store's policy allows this return, and the full-precision reference model says yes.",
    "Send the exact same tokens through the quantized model and pick whichever answer scores higher, as before. This time it says no."
  ],
  svg() {
    let z=G(promptCard(),up())+mid(600,505,"Simulated case",22,'ink3',up());
    [3,0].forEach((m,i)=>{
      const x=355+i*490;
      z+=link(600,145,x,241,i,.2)+box(x,292,360,i?"Quantized":"Reference",i?'panel':'blue',up(i,.63))+
        box(x,397,204,q(large,m),hit(large,m),{s:i,d:1.05,fx:'pop',size:31});
    });
    return z;
  }
});

scene({
  cont: true, id: "isolate", act: 1, title: "Only restoring the activations fixes this answer",
  steps: [
    "To find which numbers broke it, restore one kind at a time. With the weights back at full precision, the answer is still no.",
    "Go back to the quantized model and restore only the cached keys and values instead. It still says no.",
    "Now restore only the activations, the intermediate values inside the model, and yes comes back. So for this example, the error starts in the activations."
  ],
  svg() {
    return promptCard()+G(settings(),up())+replay(257,0,0,.3)+replay(351,2,1,.2)+replay(445,1,2,.2);
  }
});

scene({
  cont: true, id: "clip", act: 1, title: "Clipping pushes a value below the decision threshold",
  steps: [
    "Follow one activation, in a group of channels we'll call B. The toy model says yes when this value is above 4, and at full precision it's 5.6.",
    "But the toy quantizer has only 4 levels, and the highest is 3. So 5.6 gets clipped to 3, and the answer flips to no."
  ],
  svg() {
    return G(settings()+replay(445,1,null,0),{x:1})+
     G(box(600,103,690,"Yes above "+limits[1],'blue'),up())+
     G(mid(600,310,large[1]+'  >  '+limits[1],43,'green-ink')+box(892,294,150,q(large,3),'green'),{s:0,x:1,fx:'rise',d:.55})+
     G(scaleRow(large,0,249),up(1))+marker(large,0,249,1,.3)+
     line(465,large[1]+'  →  '+value(large,0)+'  <  '+limits[1],up(1,1.65));
  }
});

scene({
  cont: true, id: "range", act: 2, title: "A wider range can lose small values",
  steps: [
    "Why did the range stop at 3? The scale was set by running only short prompts and taking the largest value they produced. Setting the range from examples like that is called calibration.",
    "Add long prompts like the ones users send, and the maximum rises to 6. Now 5.6 rounds to 6, and this question passes.",
    "But the same 4 levels now sit farther apart. Another question needs a value above 0.8, and its activation of 0.9 rounds down to zero, so that answer goes wrong instead."
  ],
  svg() {
    return G(row(large,0,249),{x:1})+line(80,"Short prompts only",{s:0,x:1,fx:'rise'})+
      G(box(600,458,580,"Calibration maximum"+'   '+calibrationMax[0],'blue'),{s:0,x:1,d:.4,fx:'rise'})+
      line(80,"Short and long prompts",up(1))+
      G(scaleRow(large,1,249),up(1))+marker(large,1,249,1,.2)+
      G(scaleRow(small,1,445),up(2))+marker(small,1,445,2,.2);
  }
});

scene({
  cont: true, id: "split", act: 2, title: "Each group of channels gets its own scale",
  steps: [
    "The two values come from different groups of channels in the same layer, and calibration puts group B's maximum at 6.",
    "Group A only reaches 3, so give each group its own spacing. Then 0.9 rounds to 1, and both answers come out right.",
    "If your kernel supports separate scales, use them. If it doesn't, keep this layer's activations at higher precision. Either way, test the fix on prompts it hasn't seen."
  ],
  svg() {
    return G(tag(),{s:0,x:2,fx:'rise'})+row(large,1,249)+
     G(row(small,1,445),{x:1})+G(scaleRow(small,2,445),up(1))+marker(small,2,445,1,.2)+
     line(80,"Held-out prompts",up(2));
  }
});

scene({
  cont: true, id: "compare", act: 3, title: "Separate scales pass every new prompt",
  steps: [
    "Now freeze the scales and ask 8 new questions that calibration never saw. With the narrow range, only 2 of the 4 long prompts pass.",
    "The wide range fixes the long ones, but it gets one of the short ones wrong.",
    "Separate scales get all 8 right in this simulation. A real evaluation needs far more questions than that, most of all on the tasks where a wrong answer costs the most."
  ],
  svg() {
    return line(80,"Held-out prompts")+
      G(chartTitles(),up())+chartRow(0,240,0)+chartRow(1,349,1)+chartRow(2,458,2);
  }
});

scene({
  cont: true, id: "budget", act: 3, title: "Separate scales also fit the cost limits",
  steps: [
    "Keeping the activations at high precision also gets all 8 right. But under the same load, it goes over the simulated limits for latency and memory.",
    "Separate scales stay within both limits here. So to recover accuracy, trace the wrong answer back to where the error starts, fix the range there, and check quality and cost together on new prompts."
  ],
  svg() {
    const headers=[["P95 latency",665,' ms'],["Peak memory",945,' GiB']];
    let z=G(chartRow(2,458,null),{m:0,my:-290})+
      line(80,"Held-out prompts");
    headers.forEach(([t,x,unit],j)=>{
      z+=mid(x,257,t+' ≤ '+target[j]+unit,23,'ink2',up(0,.65));
    });
    [3,2].forEach((m,i)=>{
      const y=336+112*i;
      z+=G(box(265,y,388,labels[m]+'   ·   '+(totals[m][0]+totals[m][1])+' / '+tests.flat().length,m===2?'blue':'panel',{size:21}),up(i,i?0:.8));
      cost[m].forEach((v,j)=>{
        const x=headers[j][1],pass=v<=target[j],unit=headers[j][2];
        z+=box(x,y,245,v+unit,pass?'green':'red',up(i,(i?0:.8)+.2*(j+1)));
      });
    });
    return z;
  }
});

const expected=[[[]],[[],[]],[[],[],[]],[[limits[1],large[1]],[bins,calibrationMax[0],large[1],value(large,0)]],
 [[calibrationMax[0]],[calibrationMax[1],large[1],value(large,1)],[bins,limits[0],small[1]]],
 [[calibrationMax[1]],[calibrationMax[0],small[1],value(small,2)],[]],
 [[tests.flat().length,totals[0][1],tests[1].length],[],[tests.flat().length]],[[tests.flat().length],[]]];
SCENES.forEach((sc,i)=>sc.steps.forEach((line,j)=>{
 const got=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
 if(JSON.stringify(got)!==JSON.stringify(expected[i][j]))throw Error(sc.id+' '+j+' '+got);
}));
if(totals.map(x=>x.join('')).join()!=='42,34,44,44')throw Error('held-out test');

/* ---------- the story ---------- */
const ACTS = ["Forward pass", "The gradient path", "Checking the freeze"], RAIL = ["Forward", "Backward", "Checks"];
const PARTS = [], SCENES = [];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const mid=(x,y,t,o={})=>T(x,y,String(t),{a:'middle',size:24,w:650,f:'disp',...o});
// A single scalar path from a fixed image feature to a squared error.
const feature=2,initial=1,weight=3,goal=4,rate=.05;
const adapterOut=a=>a*feature, pred=a=>adapterOut(a)*weight, objective=y=>(y-goal)**2/2;
const h=adapterOut(initial),y=pred(initial),cost=objective(y),error=y-goal;
const dy=error,dh=dy*weight,da=dh*feature;
const round=n=>Math.round(n*100)/100;
const updated=round(initial-rate*da),newY=round(pred(updated)),newCost=round(objective(newY));
const loc=[164,450,741,1030],W=214,rowTop=111,cy=rowTop+56;
const names=["Image encoder","Adapter","Language model","Loss"];
const kinds=['blue','green','blue','card'];
const frozen="Frozen",learn="Trainable";
function padlock(x,y) {
 return P('M'+(x-7)+' '+y+'v-5a7 7 0 1 1 14 0v5',{col:'blue-ink',sw:3})+
   B(x-11,y,22,17,'',{k:'solid-blue',r:4})+circ(x,y+7,2,{col:'paper'});
}
function part(i,o={}){
 const x=loc[i],k=kinds[i],locked=k==='blue';
 const arg=["Features",'× a','× '+weight,"Half squared error"][i];
 let s=B(x-W/2,rowTop,W,112,names[i],{k,size:22,sub:arg,ss:20,r:16});
 if(i<3)s+=(locked?padlock(x-58,69):'')+mid(x+(locked?10:0),79,locked?frozen:learn,{size:20,col:k+'-ink'});
 return G(s,o);
}
const wire=(i,o={})=>AR(loc[i]+W/2+10,cy,loc[i+1]-W/2-10,cy,{col:'ink2',sw:3,...o});
const chain=()=>loc.map((_,i)=>part(i)+(i<3?wire(i):'')).join('');
const pane=(i,b=initial)=>[feature,'h = '+feature+' × '+b+' = '+round(adapterOut(b)),'y = '+round(adapterOut(b))+' × '+weight+' = '+round(pred(b)),"Target  "+goal][i];
function row(b=initial,o={}){
 return G(loc.map((x,i)=>mid(x,278,pane(i,b),{size:24,f:'mono',col:i===1?'green-ink':'ink'})).join(''),o);
}
function photo(x,y,o={}){
 let s=B(x-77,y-53,154,106,'',{k:'card',r:10})+
  circ(x+29,y-19,12,{col:'orange'})+
  P('M'+(x-61)+' '+(y+32)+'l40 -53 32 42 20 -22 30 33Z',{col:'blue',sw:4})+
  L(x,y-60,x,y-93,{col:'line2',sw:3});
 return G(s,o);
}
const pill=(x,y,k,t,o={})=>B(x-106,y-28,212,56,t,{size:25,k,r:28,...o});
const note=(t,o={})=>mid(600,507,t,{size:30,w:730,...o});
const forward=()=>chain()+row();
function backwards(stop,step,opts={}){
 const x=loc[stop],v=[da,dh,dy][stop-1];
 if(stop===1)return AR(x,363,x,419,{s:step,col:'green',sw:4,d:.13,...opts})+
  pill(x,459,'green','∂L/∂a = '+v,{s:step,fx:'pop',d:.83,...opts});
 const label=(stop===3?'∂L/∂y = ':'∂L/∂h = ')+v;
 return AR(x,382,loc[stop-1],382,{s:step,col:'orange',sw:4,d:.15,...opts})+
  mid(x-144,352,label,{size:25,col:'orange-ink',s:step,fx:'rise',d:.24,...opts});
}
const seed=(o={})=>L(loc[3],301,loc[3],382,{col:'orange',sw:4,...o})+
  circ(loc[3],382,6,{col:'orange',...o});
const turn=(a,t,o={})=>pill(loc[a],458,'orange','× '+t,o);
function profile(o={}) {
 const px=z=>360+z*80,py=t=>451-t*21;
 const line=Array.from({length:65},(_,i)=>{const v=i/8;return (i?'L':'M')+px(v)+' '+py(objective(v))}).join(' ');
 return G(L(345,451,1020,451,{sw:2,col:'line2'})+P(line,{col:'blue',sw:4})+
  circ(px(goal),451,7,{col:'green'})+mid(px(goal),486,"Target  "+goal,{size:20,col:'green-ink'})+
  L(px(y),451,px(y),py(cost),{col:'orange',dash:true})+circ(px(y),py(cost),8,{col:'orange'})+
  mid(px(y),486,'y = '+y,{size:20,col:'orange-ink'}),o);
}
const gradBox=(o={})=>pill(loc[1],459,'green','∂L/∂a = '+da,o);
const numbers=(o={})=>G(mid(loc[1],321,'h = '+h,{col:'green-ink'})+
 mid(loc[2],321,'y = '+y)+mid(loc[3],321,'L = '+cost),o);

scene({
  id: "start", act: 0, title: "Why backpropagate through a frozen language model?",
  steps: [
    "Why backpropagate through a frozen language model?"
  ],
  svg() {
    return T(77,210,["Why backpropagate through", "a frozen language model?"],{f:'disp',size:59,w:760,lh:1.15,s:0,fx:'rise'})+
      T(80,392,"Infra 201 · simulated case",{f:'mono',size:19,col:'ink3',s:0,d:.35})+
      G(B(80,452,242,62,"Play the story",{k:'solid-blue',r:31,size:21,a:'start',pad:60})+
      '<path d="M105 470v25l20-12.5z" class="c-paper"/>',{s:0,d:.6,act:'play',c:'cta'});
  }
});

scene({
  id: "path", act: 0, title: "Only the adapter learns from this picture",
  steps: [
    "An image encoder turns a picture into features. Freeze its weights and leave the image itself unchanged.",
    "A small adapter learns to turn those features into inputs the language model can use.",
    "Freeze the language model too. Its prediction still determines the loss that trains the adapter."
  ],
  svg() {
    return part(0,{s:0,fx:'rise'})+photo(loc[0],381,{s:0,d:.32})+
     wire(0,{s:1})+part(1,{s:1,d:.5,fx:'pop'})+
     G(B(379,328,142,106,'',{k:'green',r:12})+mid(450,394,'a',{size:47,col:'green-ink'})+
     L(450,321,450,277,{col:'green',sw:3}),{s:1,d:.76,fx:'rise'})+
     wire(1,{s:2})+part(2,{s:2,d:.48})+wire(2,{s:2,d:.82})+part(3,{s:2,d:1.22})+
     ARC([1030,245,1030,528,800,391,537,391],{s:2,col:'orange',sw:4,d:1.6});
  }
});

scene({
  cont: true, id: "forward", act: 0, title: "A frozen weight still shapes the prediction",
  steps: [
    "Follow one feature through a copy of that system with one number per part, so each step is plain arithmetic. The encoder gives 2.",
    "The adapter multiplies it by a trainable weight that starts at 1. Its output is still 2.",
    "Our frozen language model just multiplies by 3. Its prediction is 6."
  ],
  svg() {
    return chain()+photo(loc[0],381,{m:0,my:51,md:.05,x:1})+
     mid(loc[0],278,pane(0),{s:0,d:.33,fx:'pop',f:'mono'})+
     mid(loc[1],278,pane(1),{s:1,fx:'rise',f:'mono',col:'green-ink'})+
     mid(loc[2],278,pane(2),{s:2,fx:'rise',f:'mono'})+
     G(pill(450,411,'green','a = '+initial),{s:1})+
     G(AR(562,411,626,411,{col:'ink2'})+pill(741,411,'blue','y = '+y),{s:2,fx:'rise'});
  }
});

scene({
  cont: true, id: "loss", act: 0, title: "The prediction error gives the first gradient",
  steps: [
    "Compare the prediction of 6 with a target of 4. The error is 2.",
    "Use half the squared error as the loss. Its value here is 2.",
    "The slope of that curve at the prediction equals the error, 2. This slope is the gradient we send back."
  ],
  svg() {
    return chain()+row(initial,{s:0})+
     mid(600,351,"Error  "+y+' − '+goal+' = '+error,{s:0,x:1,size:29,fx:'rise'})+
     G(B(57,346,245,88,'L = ½ × '+error+'² = '+cost,{k:'blue',size:25})+profile(),{s:1,d:.35,fx:'rise'})+
     L(pxSlope(-1),pySlope(-1),pxSlope(1),pySlope(1),{col:'orange',s:2,sw:4,fx:'draw'})+
     mid(1010,367,"Slope  "+dy,{s:2,d:.62,col:'orange-ink'});
    function pxSlope(dx){return 360+80*(y+dx);}
    function pySlope(dx){return 451-21*(cost+dy*dx);}
  }
});

scene({
  cont: true, id: "input", act: 1, title: "The frozen model scales the gradient at its input",
  steps: [
    "Send that gradient of 2 back to the language model. How much does the loss change if its input moves a little?",
    "The model multiplies every change in its input by 3, even with its weight fixed.",
    "Multiply those slopes. The gradient at the model input is 6. That input came from the adapter."
  ],
  svg() {
    return forward()+seed({s:0,fx:'draw'})+backwards(3,0)+
     turn(2,weight,{s:1,fx:'pop'})+backwards(2,2);
  }
});

scene({
  cont: true, id: "chain", act: 1, title: "The adapter receives a gradient through the frozen model",
  steps: [
    "Trace the whole path. The loss sends back 2. Crossing the frozen multiplier gives 6 at the adapter output.",
    "The adapter multiplies its weight by the feature, 2. So the slope with respect to its weight is 2.",
    "The adapter weight gets a gradient of 12. Only this weight needs an update."
  ],
  svg() {
    return forward()+seed()+backwards(3,null)+turn(2,weight)+backwards(2,null)+
     G(L(164,309,164,382,{sw:3,col:'green'})+AR(164,382,436,382,{sw:3,col:'green'})+
     mid(286,352,'× '+feature,{col:'green-ink'}),{s:1,fx:'rise'})+
     mid(600,535,"Input gradient  "+dy+' × '+weight+' = '+dh,{s:0,x:1,d:.25})+
     backwards(1,2)+mid(741,535,"Weight gradient  "+dh+' × '+feature+' = '+da,{s:2,d:.85,col:'green-ink'});
  }
});

scene({
  cont: true, id: "update", act: 1, title: "One small update lowers the loss",
  steps: [
    "Use that gradient of 12 for a single step of gradient descent. Set the learning rate to 0.05.",
    "Subtract the scaled gradient. The adapter weight falls from 1 to 0.4.",
    "Run the same picture again. The prediction moves to 2.4 and the loss falls to 1.28. The frozen weights never moved."
  ],
  svg() {
    return chain()+row()+gradBox({m:0,mx:-283,my:-78,md:.24})+
     mid(648,391,"Learning rate  "+rate,{s:0,x:1,fx:'rise',d:.4})+
     G(B(364,340,716,81,'a′ = '+initial+' − '+rate+' × '+da+' = '+updated,{k:'green',f:'mono',size:30}),{s:1,d:.3,fx:'pop'})+
     note('y′ = '+newY+'     ·     L′ = '+newCost+' < '+cost,{s:2,fx:'rise',col:'green-ink'});
  }
});

scene({
  cont: true, id: "cut", act: 2, title: "Turning off recording can leave the same prediction",
  steps: [
    "Reset the adapter to 1. In PyTorch, try running the entire language model under no grad.",
    "The prediction is still 6 and the loss is still 2. Forward tests pass.",
    "That multiplication left no backward path. The loss here has no gradient function. Calling backward on it fails."
  ],
  svg() {
    return chain()+numbers({s:1,d:.23,fx:'rise'})+
     G(B(loc[2]-112,237,224,42,'no_grad',{k:'red',f:'mono',r:8,size:21})+
     mid(loc[1],263,'a = '+initial,{size:22}),{s:0,fx:'pop'})+
     L(1030,346,1030,418,{s:2,col:'red',sw:4,fx:'draw'})+
     AR(1030,418,858,418,{s:2,d:.35,col:'red',sw:4})+
     XX(831,418,33,'red',{s:2,d:1,fx:'draw'})+L(799,418,450,418,{dash:true,s:2,d:1.15})+
     note("No backward path to the adapter",{s:2,d:1.3,col:'red-ink',fx:'rise'});
  }
});

scene({
  cont: true, id: "edge", act: 2, title: "The encoder can stop recording earlier",
  steps: [
    "Restore recording through the language model. The adapter gradient returns.",
    "Look upstream of the adapter. Neither the image nor the encoder needs gradients, so the encoder can run without recording.",
    "Keep its output available. That feature still enters the adapter weight gradient."
  ],
  svg() {
    return chain()+row()+seed({s:0})+backwards(3,0)+backwards(2,0,{d:.7})+
     G(B(62,344,203,60,'no_grad',{k:'blue',size:21,f:'mono'})+
     L(300,302,300,452,{sw:3,dash:true,col:'blue'}),{s:1,d:.15,fx:'rise'})+
     gradBox({s:0,d:1.3,fx:'rise'})+
     ARC([164,423,164,489,233,459,327,459],{col:'green',sw:3,s:2})+
     mid(600,533,"Keep the feature for the weight gradient",{s:2,d:.7,col:'green-ink'});
  }
});

scene({
  id: "answer", act: 2, title: "Freeze the weights and preserve the path back to the adapter",
  steps: [
    "In a real model, check the adapter gradient and the weight changes after a step: a matching forward result can hide a broken path.",
    "Measure peak memory on the actual batch. Computing input gradients can still require saved activations inside the frozen model.",
    "So backpropagate through it: the adapter needs the language model's input gradient, and freezing the model's weights still lets that gradient flow."
  ],
  svg() {
    return chain()+seed({s:2})+backwards(3,2)+backwards(2,2,{d:.6})+
     G(mid(loc[1],273,'a   '+initial+' → '+updated,{col:'green-ink'})+
     mid(loc[2],273,weight+' → '+weight,{col:'blue-ink'})+
     gradBox(),{s:0,fx:'rise'})+
     G(B(634,431,463,56,"Measure peak activation memory",{k:'orange',size:23,r:28}),{s:1,fx:'pop'});
  }
});

const expected={
 start:[[]],path:[[],[],[]],forward:[[feature],[initial,h],[weight,y]],loss:[[y,goal,error],[cost],[dy]],
 input:[[dy],[weight],[dh]],chain:[[dy,dh],[feature,feature],[da]],
 update:[[da,rate],[initial,updated],[newY,newCost]],cut:[[initial],[y,cost],[]],edge:[[],[],[]],answer:[[],[],[]]
};

SCENES.forEach(sc=>sc.steps.forEach((line,j)=>{
  const said=(line.match(/\d+(?:\.\d+)?/g)||[]).map(Number);
  if(JSON.stringify(said)!==JSON.stringify(expected[sc.id][j])) throw Error(sc.id+'-'+j+' '+said+' vs '+expected[sc.id][j]);
}));

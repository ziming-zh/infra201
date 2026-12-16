/* ---------- the story ---------- */
const PARTS=[], SCENES=[];
const scene = obj => SCENES.push(obj);
function chapter(){return '';}
const entry=(s=0,d=0,fx='rise')=>({s,d,fx});
const tx=(x,y,t,size=28,col='ink',o={})=>T(x,y,t,{a:'middle',w:650,size,col,...o});
const cap=(x,y,t,o={})=>tx(x,y,t,23,'ink2',o);
const tag=(x,y,w,t,k='blue',o={})=>B(x-w/2,y-31,w,62,t,{k,size:25,r:31,...o});
const node=(x,y,w,t,k='card',sub='',o={})=>B(x-w/2,y-50,w,100,t,{k,size:29,r:17,sub,ss:23,...o});
const wire=(x,y,u,v,s=0,d=0,col='blue',o={})=>AR(x,y,u,v,{sw:4,col,s,d,hs:15,dur:.55,...o});
const arc=(p,s,d,col='blue',o={})=>ARC(p,{s,d,col,sw:4,hs:15,dur:.78,...o});
const hint=(text,s,d=.25,col='blue-ink',o={})=>tx(600,515,text,30,col,{...entry(s,d),...o});
const stamp=(x,y,k,s,d)=>badge(x,y,22,k,{...entry(s,d,'pop')});
function cover(lines){
 return T(78,202,lines,{size:58,lh:1.23,w:760,f:'disp',...entry()})+
  T(82,373,"Infra 201 · serving",{f:'mono',size:22,col:'ink3',s:0,d:.31})+
  G(B(80,438,260,72,"Play the story",{k:'solid-blue',r:36,size:23,a:'start',pad:67})+
   '<path d="M110 462v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
}
const losses=[4,8,0,0],maskA=[1,1,0,0],maskB=[1,1,1,0],n=losses.length;
const total=xs=>xs.reduce((a,b)=>a+b,0);
const sum=total(losses),countA=total(maskA),countB=total(maskB);
const average=m=>total(losses.map((x,i)=>x*m[i]))/total(m);
const first=average(maskA),second=average(maskB),wrong=sum/n;
const cellX=i=>394+i*155;
const equation=divisor=>sum+' ÷ '+divisor+' = '+sum/divisor;
function row(vals,y,label,step,mask=false,o={},d0=0){
 return G(cap(208,y+8,label)+vals.map((v,i)=>B(cellX(i)-65,y-43,130,86,String(v),
    {k:mask?(v?'green':'ghost'):'blue',size:37,f:'mono',dash:mask&&!v,r:15,...(step==null?{}:entry(step,d0+i*.12,'pop'))})).join(''),o);
}
function numbers(step=null,d0=0){return row(losses,127,"Loss",step,false,step==null?{}:entry(step,d0),d0)}
function marks(m,s=null,o={}){return row(m,245,"Mask",s,true,o)}
function countPath(m,s,d=0){
 return m.map((v,i)=>v?G(circ(cellX(i),300,8,{col:'green'}),{s,d:d+i*.1,m:s,mx:881+i*46-cellX(i),my:29,md:d+.26+i*.1}):'').join('');
}
const ACTS=["Test result","Agent loop","Frameworks"],RAIL=ACTS.slice();
const report=(o={})=>node(242,393,330,"Test failed",'red',"Got "+wrong+"   ·   Expected "+first,o);
const model=(o={})=>node(600,141,280,"Model",'blue',"Choose a tool",o);
const edit=(o={})=>tag(600,274,345,"Edit the divisor",'blue',o);
const numberCheck={batch:[[losses[0],losses[1]],[first,wrong]],cycle:[[],[n],[]],verify:[[],[sum,countA,first],[]]};
const zhNumbers={batch:[[losses[0],losses[1]],[sum,countA,first,n,wrong]]};

scene({
  id: "start", act: 0, title: "A test failed. How does an agent choose its next tool?",
  steps: [
    "A test failed. How does an agent choose its next tool?"
  ],
  svg() {
    return cover(["A test failed. How does an agent", "choose its next tool?"]);
  }
});

scene({
  id: "batch", act: 0, title: "The test expects a mean of 6",
  steps: [
    "An agent is a model that keeps calling tools until its task is done. To check every call by hand, give it a small bug. A training test checks the mean loss over four positions, where the first two hold 4 and 8 and the last two are only padding.",
    "Only the first two count, so the test expects a mean of 6. But the function divides by all four positions and returns 3."
  ],
  svg() {
    return numbers(0,2.5)+G(marks(maskA,0),entry(0,3.08))+
     G(report(),entry(1,1.15))+node(600,393,305,equation(countA),'green',"Valid only",entry(1,.16))+
     node(958,393,305,equation(n),'orange',"All positions",entry(1,.65))+
     hint("Padding changed the divisor",1,1.55,'orange-ink');
  }
});

scene({
  cont: true, id: "decision", act: 0, title: "The test result decides the next call",
  steps: [
    "The test tool reports that mismatch, and running the same test on the same code would only report it again.",
    "So the model gets the goal, a description of each tool and this result. The function returned half of what the test expected, so it asks to read the code that counts the positions.",
    "Had the function already passed every required check, the model could have stopped here. When you know a rule like that in advance, a fixed workflow can encode either branch."
  ],
  svg() {
    return report()+G(cycle(242,215,54,'red'),{...entry(0,.26),x:1})+
     cap(242,309,"Repeat test",{s:0,x:1})+
     G(wire(383,331,491,201,1,.2,'red')+model(entry(1,.56))+
     tag(242,140,292,"Goal + tools",'card',entry(1))+
     wire(405,140,449,140,1,.15)+wire(756,140,839,140,1,.92)+
     node(980,141,254,"Read code",'blue',"Check divisor",entry(1,1.31)),{s:1})+
     G(node(600,393,285,"All tests pass",'green')+wire(758,393,841,393,2,.25,'green')+
     tag(974,393,234,"Stop",'green',entry(2,.66)),entry(2))+
     hint("A known rule can choose this branch",2,.95);
  }
});

scene({
  cont: true, id: "cycle", act: 1, title: "Each tool result changes the next decision",
  steps: [
    "The model's request to read the code is only a proposal. The runtime checks its arguments, and because the tool is allowed, it runs it.",
    "The tool finds that the code divides by 4. The runtime adds that to the task state, so it becomes part of the model's next input.",
    "Now the model can propose a patch that counts only the valid positions. Deciding, acting and observing the result, again and again, is the agent loop."
  ],
  svg() {
    return model()+AR(756,140,839,140,{sw:4,col:'blue',hs:15})+node(980,141,254,"Read code",'blue',"Check divisor")+
     wire(980,205,980,330,0,.12)+node(980,398,258,"Tool runner",'card',"Allowed",entry(0,.61))+
     wire(840,398,373,398,1,.1,'green')+tag(600,398,295,'count = '+n,'green',entry(1,.29,'pop'))+
     node(220,398,276,"Task state",'green',"Divisor = "+n,entry(1,.72))+
     arc([220,334,220,140,319,141,446,141],1,.93,'green')+
     cap(245,109,"Next input",entry(1,1.26))+
     wire(600,205,600,235,2,.12)+edit(entry(2,.52,'pop'))+
     hint("Decide → act → observe → decide",2,.92);
  }
});

scene({
  cont: true, id: "verify", act: 1, title: "An edit needs a fresh test result",
  steps: [
    "The edit tool confirms that it saved the patch. But a saved patch isn't evidence that the new code works.",
    "So the model calls the test again, and this time 12 divided by 2 gives 6. The required check passes on the new patch, so the agent can report the fix.",
    "If the agent runs out of calls before that retest, the runtime stops the loop and reports what's still unverified."
  ],
  svg() {
    return edit({m:0,my:-140,md:.35})+stamp(774,107,'ok',0,.94)+
     tag(600,281,345,"Run the test",'card',entry(0,1.25))+
     wire(600,177,600,242,0,.83)+wire(418,281,299,281,1,0,'green')+
     node(173,281,225,equation(countA),'green',"Pass",entry(1,.4))+
     wire(173,344,173,405,1,.73,'green')+tag(173,449,224,"Report fix",'green',entry(1,1.08))+
     wire(781,281,900,281,2,0,'orange')+node(1028,281,231,"No calls left",'orange',"Before retest",entry(2,.36))+
     wire(1028,344,1028,405,2,.66,'orange')+tag(1028,449,231,"Unverified",'orange',entry(2,1));
  }
});

scene({
  id: "graph", act: 2, title: "LangChain builds the loop on LangGraph",
  steps: [
    "You don't have to write this loop yourself. In Python, LangChain gives you a ready-made agent loop, so you supply the model and the tools, and the model can choose a different call on every pass.",
    "Underneath, that agent runs on LangGraph, whose graph connects the model to the tool runner and carries the state between them.",
    "If every edit must be followed by a test, wire that route into the graph yourself. The model still picks every other tool the same way, from the result of its last call."
  ],
  svg() {
    return node(600,115,515,'LangChain','blue','create_agent(model, tools)',{...entry(),sf:'mono'})+
     G(B(93,223,1014,317,'',{k:'panel',r:28})+tx(229,273,'LangGraph',28,'blue-ink')+
     node(265,380,226,"Model",'blue')+node(870,380,260,"Tools",'card','',{s:1,x:2})+
     wire(399,380,720,380,1,.32)+cap(553,349,"Call",{...entry(1,.45),x:2})+
     arc([870,441,870,539,265,539,265,441],1,.72,'green')+
     tag(557,502,257,"Updated state",'green',entry(1,1)),entry(1,.05))+
     wire(600,181,600,215,1)+G(tag(553,380,237,"After edit",'blue')+
     node(870,380,257,"Required test",'green')+stamp(997,347,'ok',2,.48),entry(2,.1));
  }
});

// Match the scripted measurements to the same inputs used to draw them.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const rule = (/[一-龥]/.test(line) && zhNumbers[sc.id]) || numberCheck[sc.id];
  const want = rule ? rule[i] : [];
  const actual = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (JSON.stringify(want) !== JSON.stringify(actual)) throw Error(sc.id + '-' + i + ' expected ' + want + ', got ' + actual);
});

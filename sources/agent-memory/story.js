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
function numbers(step=null,d0=0){return row(losses,127,"Loss",step,false,step==null||!d0?{}:entry(step,d0),d0)}
function marks(m,s=null,o={}){return row(m,245,"Mask",s,true,o)}
function countPath(m,s,d=0){
 return m.map((v,i)=>v?G(circ(cellX(i),300,8,{col:'green'}),{s,d:d+i*.1,m:s,mx:881+i*46-cellX(i),my:29,md:d+.26+i*.1}):'').join('');
}
const ACTS=["Scope","Content","Reuse"],RAIL=ACTS.slice();
const numberCheck={old:[[...losses],[first]],compare:[[first],[],[sum,countB,second]]},zhNumbers={};
const oldFact=(o={})=>node(274,413,345,"Previous batch",'blue',equation(countA),o);
const book=(o={})=>node(600,129,293,"Project memory",'blue',"Across threads",o);
const how=(o={})=>node(938,344,316,"Procedure",'green',"Read the mask",o);
const current=(o={})=>node(927,413,344,"Current batch",'green',equation(countB),o);

scene({
  id: "start", act: 0, title: "Which memories should an agent reuse on a new task?",
  steps: [
    "Which memories should an agent reuse on a new task?"
  ],
  svg() {
    return cover(["Which memories should an agent", "reuse on a new task?"]);
  }
});

scene({
  id: "old", act: 0, title: "Last time, every zero was padding",
  steps: [
    "A memory is anything the agent saved that a later task can pull back into its context, like a fact, a past result or a method. Take an earlier task small enough to redo in your head. In a simulated training batch, the losses are 4, 8, 0 and 0, and a mask marks only the first two positions as valid.",
    "The agent drops the zeros and gets 6. That shortcut gives the right answer only because, on this batch, the zeros happen to be exactly the padding the mask leaves out."
  ],
  svg() {
    return numbers(0,2.5)+G(marks(maskA,0),entry(0,3.05))+
     oldFact(entry(1,.49))+G([2,3].map(i=>XX(cellX(i),127,69,'orange',{sw:6})).join(''),entry(1,.03))+
     node(911,413,339,"Drop all zeros",'orange',equation(countA),entry(1,.22))+
     tx(600,430,'=',59,'ink2',entry(1,.78))+
     hint("One batch · same answer",1,.99);
  }
});

scene({
  cont: true, id: "threads", act: 0, title: "Scope decides what a new thread can see",
  steps: [
    "That result can stay in the current thread, along with the messages and tool outputs. That's short-term memory, even if a checkpoint keeps it overnight.",
    "A new thread starts without it, but it can retrieve selected records from a store that lasts longer. So limit that search to the right user and project, or it may bring back records from another user or project."
  ],
  svg() {
    return oldFact()+G(node(274,129,307,"Thread A",'card',"Messages + tools")+
     wire(274,195,274,347,0,.12)+tag(274,271,256,"Short term",'blue',entry(0,.4)),entry())+
     book(entry(1,.18))+
     G(node(926,129,293,"Thread B",'card',"New task")+
     wire(407,348,527,196,1,.3)+wire(690,195,871,347,1,.88,'green')+
     wire(926,347,926,193,1,1.35,'green')+
     node(926,413,321,"Selected records",'green',"User + project",entry(1,1.01)),entry(1))+
     hint("Scope determines what carries over",1,1.53);
  }
});

scene({
  cont: true, id: "kinds", act: 1, title: "Facts, past events and procedures play different roles",
  steps: [
    "What a memory says matters as much as where it's kept. A fact about this dataset, like the mask marking which positions are valid, is semantic memory.",
    "The record that dropping zeros worked on the previous batch describes one event, so it's episodic memory.",
    "And a reusable instruction, like reading the current mask before averaging, is procedural memory. A skill can carry instructions like that."
  ],
  svg() {
    return book()+arc([499,191,499,250,262,223,262,281],0,.11)+
     node(262,344,317,"Fact",'card',"Mask = validity",entry(0,.48))+
     wire(600,190,600,281,1,.07)+
     node(600,344,303,"Event",'orange',"Zeros skipped once",entry(1,.41))+
     arc([702,191,702,250,938,223,938,281],2,.11,'green')+how(entry(2,.52))+
     cap(262,448,"Semantic",entry(0,.65))+cap(600,448,"Episodic",entry(1,.61))+
     cap(938,448,"Procedural",entry(2,.78))+
     hint("A skill can carry a procedure",2,1.02);
  }
});

scene({
  id: "compare", act: 2, title: "The same values can have a different mask",
  steps: [
    "Now a new batch arrives with the same numbers. If the agent treats the old success as a rule and drops every zero, it still gets 6.",
    "But this batch's mask is different. The first zero is a real loss, and only the last position is padding.",
    "So 12 is shared across 3 valid positions, and the mean is 4. The extra zero didn't change the sum, but it changed what you divide by."
  ],
  svg() {
    return numbers(0)+G(row(['?','?','?','?'],245,"Mask",null,false),{s:0,x:1})+
     G(node(274,413,345,"Drop all zeros",'orange',equation(countA)),entry(0,.38))+
     G(marks(maskB),entry(1))+
     G(B(cellX(2)-71,76,142,221,'',{k:'ring-amber',r:19})+
     tag(960,337,216,"Valid zero",'green',{s:1,x:2})+wire(830,337,735,298,1,.4,'green',{x:2}),{s:1})+
     countPath(maskB,2)+current(entry(2,.57))+tx(600,429,'≠',59,'orange-ink',entry(2,.88))+
     hint("Same sum · different divisor",2,1);
  }
});

scene({
  cont: true, id: "save", act: 2, title: "Only the procedure carries over to a new task",
  steps: [
    "The old result is still true about the old batch, so keep it, but store it together with that batch and the version of its mask.",
    "On a new task, retrieve the procedure and check it against today's data. A method that still fits can carry over, but the answer has to be worked out again from the current inputs, because the old one belongs to the batch it came from."
  ],
  svg() {
    return current()+oldFact(entry(0))+
     G(tag(274,130,308,"Earlier mask",'card')+wire(274,176,274,343,0,.29)+
     tag(274,257,249,maskA.join('   '),'blue',{f:'mono',...entry(0,.45)}),entry(0))+
     G(tag(927,130,308,"Current mask",'card')+wire(927,176,927,343,1,.29,'green')+
     tag(927,257,249,maskB.join('   '),'green',{f:'mono',...entry(1,.45)})+
     tag(600,130,275,"Read mask",'green',entry(1,.04)),entry(1))+
     hint("Reuse the method · recompute the result",1,.82);
  }
});

// Match the scripted measurements to the same inputs used to draw them.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const rule = (/[一-龥]/.test(line) && zhNumbers[sc.id]) || numberCheck[sc.id];
  const want = rule ? rule[i] : [];
  const actual = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (JSON.stringify(want) !== JSON.stringify(actual)) throw Error(sc.id + '-' + i + ' expected ' + want + ', got ' + actual);
});

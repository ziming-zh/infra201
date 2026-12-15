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
const ACTS=["Versions","Tool access","Harness"],RAIL=ACTS.slice();
const numberCheck={},zhNumbers={};
const revs=['A','B','C'];
function patch(x,y,r,k='blue',o={}){
 const art=B(x-68,y-76,136,152,'',{k,r:16})+
 tx(x,y-16,r,46,k+'-ink',{f:'mono',w:750})+
 [0,1,2].map(i=>L(x-35,y+12+i*15,x+(i===1?14:35),y+12+i*15,{sw:5,col:k})).join('');
 return G(art,o);
}
const target=(o={})=>patch(230,272,revs[1],'blue',o);
const submit=(o={})=>node(951,272,343,'submit(revision)','blue',"Review service",{f:'mono',size:27,...o});
const evidence=(y,title,r,ok,o={})=>G(
 B(397,y-46,380,92,'',{k:ok?'green':'orange',r:16})+
 T(428,y+9,title,{size:27,w:620})+tx(699,y+10,r,32,ok?'green-ink':'orange-ink',{f:'mono'})+
 badge(766,y-36,20,ok?'ok':'bad'),o);
const checks=(r,ok,o={})=>evidence(194,"Test record",r,ok,o);
const grant=(r,ok,o={})=>evidence(348,"Approval",r,ok,o);
const titleB=()=>cap(230,140,"Target");
const doc=(o={})=>node(582,272,302,'SKILL.md','card',"Review procedure",o);

scene({
  id: "start", act: 0, title: "The tool is available. Can the agent submit the patch?",
  steps: [
    "The tool is available. Can the agent submit the patch?"
  ],
  svg() {
    return cover(["The tool is available. Can the", "agent submit the patch?"]);
  }
});

scene({
  id: "patch", act: 0, title: "The passing result belongs to patch A",
  steps: [
    "Every tool call the model makes goes through its harness, the software around the model that carries the call out. So whether a write is safe depends on what the harness checks first. Here a coding agent is fixing a mean that counted padding. Its patch A passes the test, and the test runner records exactly which revision it checked.",
    "Then the agent edits the code again. The working copy is now B, but the only passing result still says A."
  ],
  svg() {
    return G(patch(230,272,revs[0])+cap(230,140,"Tested patch"),{...entry(0,1.5),x:1})+
     wire(323,272,527,272,0,1.74,'green',{x:1})+
     G(node(758,272,425,"Passed",'green',"Revision A")+badge(966,222,23,'ok'),entry(0,2.14))+
     G(titleB(),{s:1})+target(entry(1,.1,'pop'))+
     G(L(321,272,528,272,{sw:4,col:'orange',dash:true})+XX(426,272,42,'red',{sw:6}),entry(1,.57))+
     hint("Only A has been tested",1,.95,'orange-ink');
  }
});

scene({
  cont: true, id: "protocol", act: 0, title: "MCP lets the client discover and call tools",
  steps: [
    "To submit B for review, the agent needs a tool that lives on a remote server, and the client talks to that server through the Model Context Protocol, or MCP.",
    "First the client asks for the list of tools. The server answers by describing the submit tool and the inputs it takes, one of which is a revision.",
    "MCP also defines how to call that tool. But knowing how to ask doesn't mean you're allowed to, so the server still has to authorize the write."
  ],
  svg() {
    return target()+titleB()+cap(951,140,"MCP server",entry(0,.25))+
     node(951,272,343,"Review service",'card','MCP',{...entry(0,.4),x:1})+
     cap(230,399,"MCP client",entry(0,.6))+
     wire(322,211,756,211,1,.13)+tx(544,182,'tools/list',28,'blue-ink',{f:'mono',...entry(1)})+
     submit(entry(1,.41))+wire(756,295,322,295,1,.78,'green')+
     tx(543,277,'submit(revision)',25,'green-ink',{f:'mono',...entry(1,.83)})+
     wire(322,383,756,383,2,.15,'blue',{dash:true})+tx(544,355,'tools/call',28,'blue-ink',{f:'mono',...entry(2)})+
     tag(951,396,332,"Check access",'orange',entry(2,.4))+
     hint("Tool discovery ≠ permission",2,.79);
  }
});

scene({
  cont: true, id: "skill", act: 1, title: "A skill explains when to use the tool",
  steps: [
    "The tool description says how to submit, but not which revision you should test before asking for review.",
    "That's what a review skill is for. It can bundle a checklist, scripts and examples, and here its instructions say to test the exact patch and get approval before submitting it.",
    "But instructions can be skipped. The model can still propose submitting B with the result for A, so the check has to sit on the path that every submission takes."
  ],
  svg() {
    return submit()+target()+titleB()+
     G(tx(582,295,'?',90,'orange-ink'),{s:0,x:1})+doc(entry(1,.06))+
     G(tag(420,433,251,"Run tests",'card')+wire(564,433,628,433,1,.4)+
     tag(783,433,272,"Get approval",'card',entry(1,.72)),entry(1,.24))+
     G(tag(582,115,305,"Tested A",'orange')+XX(756,271,35,'red',{sw:5}),entry(2,.1))+
     hint("A checklist can be skipped",2,.49,'orange-ink');
  }
});

scene({
  cont: true, id: "gate", act: 2, title: "The harness checks the records before a write",
  steps: [
    "Besides running tools, the harness assembles the model's context and records what happens. Here it also checks trusted test records before it lets a write through.",
    "The call wants to submit B, but the record says A. So the harness holds the call and tells the model why.",
    "The agent runs the test on B, and it passes. But no one has approved this exact change yet, so the call keeps waiting.",
    "Once a reviewer approves B, the harness forwards the request. The service checks access and sends back a receipt for B."
  ],
  svg() {
    return target()+titleB()+G(B(355,78,468,381,'',{k:'panel',r:21})+
     tx(589,125,'Agent Harness',27,'blue-ink')+wire(308,272,345,272,0,.25),entry(0))+
     G(tag(980,272,260,"Submit B",'ghost',{dash:true}),{s:0,x:3})+
     checks(revs[0],false,{...entry(1),x:2})+
     G(L(835,272,854,272,{sw:4,col:'red'})+badge(850,272,23,'bad'),{s:1,x:3})+
     hint("Hold · tested A, requested B",1,.49,'red-ink',{x:2})+
     checks(revs[1],true,entry(2))+grant('?',false,{...entry(2,.37),x:3})+
     hint("Hold · awaiting approval for B",2,.66,'orange-ink',{x:3})+
     grant(revs[1],true,entry(3))+wire(834,272,872,272,3,.42,'green')+
     node(998,272,226,"Submit B",'green',"Authorized",entry(3,.68))+
     stamp(1105,223,'ok',3,1)+hint("Receipt for B",3,1.15,'green-ink');
  }
});

scene({
  cont: true, id: "change", act: 2, title: "A new revision needs new evidence",
  steps: [
    "Now suppose the working copy changes to C while the approval is still pending. A call that says submit the latest copy would send code nobody has tested.",
    "So the agent can submit only when the call, the passing test and the approval all name the same revision, one that can't change. If the target changes, the call stops until the new revision is tested and approved too."
  ],
  svg() {
    return checks(revs[1],true)+grant(revs[1],true,entry(0,1.1))+
     cap(230,140,"Working copy")+
     patch(230,272,revs[2],'orange',entry(0,.7,'pop'))+
     node(989,271,292,'submit(latest)','orange',"Would send C",{f:'mono',size:25,...entry(0,1.5),x:1})+
     hint("Approval still refers to B",0,1.72,'orange-ink',{x:1})+
     G(node(989,271,292,'submit(C)','red',"Blocked",{f:'mono'})+badge(1120,220,23,'bad'),entry(1))+
     hint("Target = test revision = approved revision",1,.38);
  }
});

// Match the scripted measurements to the same inputs used to draw them.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const rule = (/[一-龥]/.test(line) && zhNumbers[sc.id]) || numberCheck[sc.id];
  const want = rule ? rule[i] : [];
  const actual = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (JSON.stringify(want) !== JSON.stringify(actual)) throw Error(sc.id + '-' + i + ' expected ' + want + ', got ' + actual);
});

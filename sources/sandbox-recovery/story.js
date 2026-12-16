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
  T(82,373,"Infra 201 · state and recovery",{f:'mono',size:22,col:'ink3',s:0,d:.31})+
  G(B(80,438,260,72,"Play the story",{k:'solid-blue',r:36,size:23,a:'start',pad:67})+
   '<path d="M110 462v24l20-12z" class="c-paper"/>',{s:0,d:.45,act:'play',c:'cta'});
}
const ACTS=["Disconnect","Workspace","Confirmation"],RAIL=ACTS.slice();
const numberCheck={},zhNumbers={};
const box=(o={})=>G(B(103,117,402,257,'',{r:24,k:'panel'})+
 tx(304,173,"Test sandbox",32,'blue-ink')+tag(304,228,348,'create()','blue',{f:'mono',size:24})+
 tx(304,321,'run(test command)',25,'ink',{f:'mono'}),o);
const vault=(o={})=>G(B(702,117,385,257,'',{r:24,k:'green'})+
 tx(894,174,"External store",30,'green-ink')+
 tx(894,228,"Sandbox ID",24)+tx(894,277,"Patch B",24)+tx(894,326,"Test result",24),o);
const request=(o={})=>tag(599,443,384,"Key K   ·   Patch B",'blue',o);
const receipt=(o={})=>node(941,157,329,"Review service",'card',"Find K",o);
const ack=(o={})=>tag(941,366,315,"Receipt for B",'green',o);

scene({
  id: "start", act: 0, title: "The sandbox went silent. Did the patch go through?",
  steps: [
    "The sandbox went silent. Did the patch go through?"
  ],
  svg() {
    return cover(["The sandbox went silent.", "Did the patch go through?"]);
  }
});

scene({
  id: "run", act: 0, title: "A sandbox can disappear while work survives elsewhere",
  steps: [
    "Say an agent is testing patch B in an isolated workspace called a sandbox. It asks the sandbox service to create one, and then runs a test command inside it.",
    "A sandbox can vanish along with its disk, so the sandbox ID, the exact patch and the test result are saved outside it, where a replacement sandbox can fetch them."
  ],
  svg() {
    return box(entry())+vault(entry(1,.75))+
     [228,277,326].map((y,i)=>wire(521,y,685,y,1,.15+i*.24,'green')).join('')+
     hint("Keep recovery data outside the sandbox",1,1.21);
  }
});

scene({
  cont: true, id: "lost", act: 0, title: "A lost reply leaves the outcome unknown",
  steps: [
    "The test passes. Before B goes out for review, the runtime saves a request key, K, and the exact request outside the sandbox.",
    "Then the sandbox sends the request, and the connection drops before any reply comes back.",
    "Maybe the request was lost on the way out, or maybe the review service saved B and only the reply was lost. From the agent's side, both look like the same timeout."
  ],
  svg() {
    return box()+vault()+request(entry(0,.15))+
     wire(894,386,802,443,0,0,'blue')+
     G(tag(599,85,418,"Review service",'card')+
     wire(599,402,599,124,1,.3,'blue')+
     L(641,121,641,391,{sw:4,col:'orange',dash:true,...entry(1,.74)})+XX(641,268,42,'red',{sw:7,...entry(1,1.12,'pop')}),
     entry(1))+
     G(tag(270,510,388,"Request lost",'orange')+tx(600,519,"or",27,'ink2')+
     tag(928,510,388,"Reply lost",'orange'),entry(2));
  }
});

scene({
  cont: true, id: "workspace", act: 1, title: "Reconnect to the sandbox, or rebuild it",
  steps: [
    "The first job is to find the workspace again. If the sandbox is still running, connect to it by its ID, and if it's paused but can be resumed, connecting wakes it up.",
    "Then look at which processes are running, because a restored disk can't tell you whether a command is still alive. A background command that is alive can be reattached by its process ID.",
    "If the sandbox was destroyed, create a new one and restore the saved patch. Check that it's the right version, then rerun any missing tests that are safe to repeat."
  ],
  svg() {
    return box({m:0,my:24})+
     wire(516,206,617,136,0,.45)+node(880,136,493,'connect(id)','blue',"Running or resumable",{f:'mono',...entry(0,.85)})+
     wire(880,197,880,216,1,.14,'green')+
     node(880,282,493,'list_processes()','green',"Live PID → attach(pid)",{f:'mono',ss:22,...entry(1,.43)})+
     wire(516,351,620,434,2,.1,'orange')+
     node(880,441,493,'create()','orange',"Destroyed · restore patch B",{f:'mono',...entry(2,.47)})+
     cap(288,475,"Workspace ≠ review status",entry(2,.84));
  }
});

scene({
  id: "receipt", act: 2, title: "Only the review service can confirm the write",
  steps: [
    "But a new workspace knows nothing about the old submission. So ask the review service what happened under key K, and check that the answer matches patch B.",
    "If it returns a matching receipt, the review already exists, so save the receipt and stop.",
    "If the outcome is still unknown, a retry is safe only while the service promises to drop duplicates. So within the time it remembers keys, send the identical request under K, from the same account.",
    "If there's no such promise, or it has run out, stop and reconcile first, because a fresh key could create a second review."
  ],
  svg() {
    return node(246,157,326,"Saved request",'blue',"Account · K · B",entry())+receipt(entry(0,.25))+
     wire(423,157,762,157,0,.42)+tx(595,130,"Look up K",26,'blue-ink',entry(0,.66))+
     wire(941,221,941,324,1,.15,'green')+ack(entry(1,.42))+stamp(1090,339,'ok',1,.7)+
     cap(942,463,"Done",entry(1,.89))+
     arc([845,221,845,283,668,222,668,302],2,.09,'orange')+
     node(593,366,320,"Same K and B",'blue',"Deduplication active",entry(2,.52))+
     cap(593,463,"Retry",entry(2,.85))+
     arc([785,209,538,241,246,214,246,303],3,0,'orange')+
     node(246,366,320,"No guarantee",'orange',"Expired or absent",entry(3,.47))+
     cap(246,463,"Reconcile",entry(3,.79))+
     tx(592,301,"Unknown",22,'orange-ink',entry(2,.33));
  }
});

scene({
  id: "atomic", act: 2, title: "A receipt must survive the same failure as the write",
  steps: [
    "That promise depends on how the service stores things. Suppose it saves the review and then crashes before recording K. A retry finds no key and can create a duplicate.",
    "So the simulated service here writes the review and its receipt in one transaction, together with the key K for this account and a fingerprint of the request. If the same key ever comes with a different request, it's rejected.",
    "Because of that, the runtime can find a matching receipt even after the sandbox is gone. The workspace comes back from saved state, and the write is confirmed where it landed."
  ],
  svg() {
    return cap(213,91,"Separate writes",entry())+
     node(213,190,278,"Create B",'green','',entry(0,.15))+
     wire(367,190,814,190,0,.36,'orange',{dash:true})+
     G(XX(600,190,56,'red',{sw:8})+tx(600,143,"Crash",24,'red-ink'),entry(0,.69))+
     node(983,190,305,"No key K",'ghost','',entry(0,1.03))+
     G(B(67,312,1066,133,'',{k:'green',r:23})+cap(210,290,"One transaction")+
     [ ["Review B",198],["Account + K",446],["Fingerprint",691],["Receipt",962] ].map(([t,x],i)=>
     tag(x,378,222,t,'card',entry(1,.14+i*.17))).join(''),entry(1))+
     G(badge(1117,325,23,'ok'),entry(2,.12,'pop'))+
     hint("Restore the workspace · confirm the write",2,.36,'green-ink');
  }
});

scene({
  id: "answer", act: 2, title: "A matching receipt proves the patch went through",
  steps: [
    "So did patch B go through? The sandbox can't say, whether it's silent or restored, because it holds the work and never learns how the request ended.",
    "Only the review service knows that. Look up key K there, and if a receipt matches patch B, the patch went through."
  ],
  svg() {
    return node(300,196,420,"Restored sandbox",'ghost',"Patch B · test result",entry())+
     tx(300,318,"Outcome unknown",28,'orange-ink',entry(0,.45))+
     L(600,140,600,380,{sw:2,col:'line2',...entry(1,0,'')})+
     node(900,196,420,"Review service",'card',"Look up K",entry(1,.15))+
     wire(900,252,900,300,1,.45,'green')+
     tag(900,340,340,"Receipt for B",'green',entry(1,.7))+stamp(1070,340,'ok',1,.95)+
     hint("Matching receipt → patch B went through",1,1.2,'green-ink');
  }
});

// Match the scripted measurements to the same inputs used to draw them.
for (const sc of SCENES) sc.steps.forEach((line, i) => {
  const rule = (/[一-龥]/.test(line) && zhNumbers[sc.id]) || numberCheck[sc.id];
  const want = rule ? rule[i] : [];
  const actual = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (JSON.stringify(want) !== JSON.stringify(actual)) throw Error(sc.id + '-' + i + ' expected ' + want + ', got ' + actual);
});

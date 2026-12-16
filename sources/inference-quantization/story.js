/* ---------- the story ---------- */
const ACTS=["Data flow", "Weight reads", "Timing"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const n=128, width=16, bits=4, scale=2, full=n*width/8, codes=n*bits/8, readBytes=codes+scale;
const oldRead=8,newRead=3,math=2,convert=2,saved=oldRead-newRead;
const rows=["Weights","Activations","KV cache"];
const colors=['blue','orange','green'];
const glyph=(i,x,y)=>{
 const k=colors[i];
 if(i===0)return many(16,j=>tile(x-72+48*(j%4),y-64+43*Math.floor(j/4),43,38,'',k));
 if(i===1)return many(5,j=>tile(x-92+46*j,y,37,136-Math.abs(2-j)*41,'',k));
 return many(10,j=>tile(x-92+46*(j%5),y-32+64*Math.floor(j/5),40,57,j<5?'K':'V',k,20));
};
const cx=i=>228+372*i;
const headAt=i=>tile(cx(i),107,301,70,rows[i],colors[i],30);
const strips=()=>many(3,i=>headAt(i)+glyph(i,cx(i),263));
const groupBytes=()=>tile(600,478,560,73,codes+' B  +  '+scale+' B  =  '+readBytes+' B','green',34);
const chip=()=>tile(600,356,994,212,'','panel')+mid(415,297,"On chip",23,'ink2');
const path=(y,packed,extra=0)=>{
 const parts=packed?[newRead,extra,math]:[oldRead,0,math];
 let x=259;
 return mid(142,y+9,packed?'INT4':'FP16',30,'ink')+parts.map((v,i)=>{
  if(!v)return '';
  const w=v*68;
  let svg=tile(x+w/2,y,w-4,68,v,['blue','orange','green'][i],32);x+=w;return svg;
 }).join('')+mid(1074,y+11,parts.reduce((a,b)=>a+b,0),38,'ink');
};
const legend=()=>many(3,i=>tile(328+272*i,81,242,55,["Read","Unpack","Multiply"][i],colors[i],25));
const base=()=>legend()+path(191,false);
scene({
  id: "start", act: 0, title: "Which part of inference should you quantize?",
  steps: ["Which part of inference should you quantize?"],
  svg() {
return T(78,209,["Which part of inference", "should you quantize?"],{f:'disp',size:58,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · serving  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "flow", act: 0, title: "One layer handles three kinds of data",
  steps: ["Take one decode step. Each linear layer multiplies the current token's activations by its weights, and those weights are the same for every request.", "Attention needs one more thing, the keys and values this sequence has saved so far. That cache keeps growing as the answer gets longer."],
  svg() {
return many(3,i=>reveal(i===2?1:0,headAt(i)+glyph(i,cx(i),263),.1*i))+
 reveal(0,mid(415,456,"Fixed weights × current input",31,'blue-ink'),.34)+
 reveal(1,mid(cx(2),456,"Grows with length",30,'green-ink'),.3);
  }
});
scene({
  cont: true, id: "formats", act: 0, title: "Quantizing each one saves something different",
  steps: ["Store the weights in fewer bits and the model takes less memory. A kernel that reads them still packed also moves fewer bytes on every step.", "Smaller activations make the temporary buffers smaller. And if the weights and the hardware support it, the matrix multiply itself can run at low precision.", "Smaller keys and values let the same memory hold a longer history, so a long decode can read less cache on each step."],
  svg() {
return strips()+many(3,i=>reveal(i,
 many(8,j=>tile(cx(i)-122+35*j,402,28,16,'',j<4?colors[i]:'card',19,{dash:j>=4,s:i,fx:'pop',d:.06*j}))+
 mid(cx(i),488,["Model size & reads","Buffers & math","History & traffic"][i],26,colors[i]+'-ink'),.2));
  }
});
scene({
  cont: true, id: "packed", act: 1, title: "A scale adds bytes to each group",
  steps: ["Say reading the weights is what holds the step back. Take a group of 128 weights. At 16 bits each, that group is 256 bytes.", "Packed into 4 bits each, the same weights take 64 bytes. But the group also needs a 2 byte scale to turn those codes back into values.", "So each group means 66 bytes to read, as long as there's no padding and no zero point to store."],
  svg() {
return G(headAt(0),{m:0,mx:372,my:-25})+
 reveal(0,mid(221,208,n+' × FP16',27)+many(16,i=>tile(385+i*37,199,34,65,'','blue',22,{s:0,d:.03*i,fx:'pop'}))+mid(1060,210,full+' B',30,'blue-ink'),.42)+
 reveal(1,mid(221,335,n+' × INT4',27)+many(4,i=>tile(385+i*37,325,34,65,'','green',22,{s:1,d:.09*i,fx:'pop'}))+
 mid(540,335,'+',30)+tile(649,325,174,65,'scale  '+scale+' B','orange',23)+mid(1060,335,readBytes+' B',30,'green-ink'),.18)+
 reveal(2,groupBytes());
  }
});
scene({
  cont: true, id: "fuse", act: 1, title: "A fused kernel unpacks the weights on chip",
  steps: ["The multiplier can't work on packed codes, so something has to turn them back into numbers first. A separate pass would do that by writing a whole expanded copy of the weights back to device memory.", "A fused kernel unpacks one tile at a time on chip and applies its scale there. The multiply uses the tile right away, so the expanded weights never go back to device memory."],
  svg() {
const io=(x,y,t,k)=>tile(x,y,234,68,t,k,26);
return G(groupBytes(),{m:0,my:-401})+reveal(0,chip(),.4)+
 reveal(0,io(238,187,'INT4','blue')+io(960,187,'FP16 · '+full+' B','orange')+mid(600,195,"Device memory",25,'ink2'),.48,1)+
 reveal(0,io(238,389,"Unpack",'orange')+io(960,389,"Multiply",'green'),.55)+
 G(arr(238,231,238,343,0,.7)+arr(366,367,822,208,0,1,'orange')+arr(960,230,960,343,0,1.44,'orange'),{x:1})+
 reveal(1,io(238,187,'INT4','blue')+mid(600,195,"Device memory",25,'ink2'))+
 arr(238,231,238,343,1,.14)+arr(370,389,827,389,1,.5,'green')+
 reveal(1,mid(600,360,'FP16',27,'green-ink')+mid(600,518,"No expanded copy in device memory",28,'green-ink'),.85);
  }
});
scene({
  cont: true, id: "time", act: 2, title: "Packing shortens the read but adds unpacking",
  steps: ["Now time both paths in a simulation, where each part waits for the one before it. Reading the original weights takes 8 time units, and the multiply adds 2 after that.", "Say the packed weights take 3 units to read and unpacking them adds 2. With the same multiply, the step comes to 7."],
  svg() {
return reveal(0,base())+reveal(1,path(320,true,convert),.1)+
 reveal(0,mid(600,480,"Simulated serial time",26,'ink2'),.3,1)+
 reveal(1,mid(600,480,(oldRead+math)+'  →  '+(newRead+convert+math),40,'green-ink'),.65);
  }
});
scene({
  cont: true, id: "cost", act: 2, title: "Five units of unpacking cancel the saving",
  steps: ["The smaller read saved 5 units. So if unpacking costs exactly 5, the saving is gone, and both paths take 10.", "Push the unpacking to 6, and the smaller weights now finish later than the originals.", "So packing pays off only while the unpacking you can't hide behind other work costs less than the read saves. In a larger batch, every weight you read serves more requests, and that shifts the balance."],
  svg() {
return base()+reveal(0,path(320,true,saved),.12)+reveal(1,path(420,true,saved+1),.12)+
 reveal(0,mid(600,515,"Read time saved"+'   '+oldRead+' − '+newRead+' = '+saved,29,'blue-ink'),.38,2)+
 reveal(2,mid(600,514,"Unpacking must cost less than the read saves",29,'orange-ink'));
  }
});
scene({
  cont: true, id: "choose", act: 2, title: "The bottleneck decides what to quantize",
  steps: ["So start from whatever limits your step. If it's reading the weights, time packed weights with a fused kernel. If it's the matrix math, quantize the weights and activations together, in a format your hardware supports.", "And if long histories are filling GPU memory, start with the KV cache. Whichever part limits you, quantize that one, then run the same requests again to check that the step got faster and the answers held up."],
  svg() {
return G(legend(),{m:0,my:-8,x:1})+many(3,i=>reveal(i===2?1:0,
 tile(289,175+i*119,360,78,rows[i],colors[i],31)+arr(485,175+i*119,571,175+i*119,i===2?1:0,.15)+
 tile(832,175+i*119,490,78,["Fused weight reads","Low precision matrix multiply","Long context capacity"][i],colors[i],26),.21*i))+
 reveal(1,mid(600,527,"Same requests   ·   latency and quality",27,'green-ink'),.6);
  }
});
const expected=[[[]],[[],[]],[[],[],[]],[[n,width,full],[bits,codes,scale],[readBytes]],[[],[]],[[oldRead,math],[newRead,convert,newRead+convert+math]],[[saved,saved,oldRead+math],[saved+1],[]],[[],[]]];
SCENES.forEach((sc,i)=>sc.steps.forEach((s,j)=>{if(JSON.stringify((s.match(/\d+/g)||[]).map(Number))!==JSON.stringify(expected[i][j]))throw Error(sc.id);}));


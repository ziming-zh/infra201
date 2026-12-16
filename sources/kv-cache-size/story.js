/* ---------- the story ---------- */
const ACTS=["Reuse", "KV heads", "Capacity"],RAIL=ACTS.slice(),SCENES=[],PARTS=[];
const scene=o=>SCENES.push(o);
function chapter(){return '';}
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const atStep=(s,d=0,x)=>({s,d,x,fx:'rise'});
const mid=(x,y,t,size=27,col='ink',o={})=>T(x,y,t,{a:'middle',size,w:650,f:'disp',col,...o});
const tile=(x,y,w,h,t,k='blue',size=27,o={})=>B(x-w/2,y-h/2,w,h,t,{k,r:12,size,...o});
const arr=(x,y,u,v,s=0,d=0,col='blue')=>AR(x,y,u,v,{col,sw:3,s,d,fx:'draw'});
const reveal=(s,svg,d=0,x)=>G(svg,atStep(s,d,x));
const q=32,share=4,h=q/share,layers=32,dim=128,width=2, len=8192;
const layer=2*h*dim*width, rate=layer*layers/1024, gib=rate*len/1024**2;
const tx=i=>219+i*250;
const tok=i=>tile(tx(i),118,190,70,'T'+(i+1),i===3?'orange':'blue',32);
const pair=(i,k='blue')=>tile(tx(i)-49,289,92,74,'K'+(i+1),k)+tile(tx(i)+49,289,92,74,'V'+(i+1),k);
const down=i=>AR(tx(i),165,tx(i),241,{col:'ink3',sw:3,fx:undefined});
const past=()=>many(3,i=>tok(i)+down(i)+pair(i));
const batch=()=>past()+tok(3);
function group(i){
 let x=136+i*132;
 return tile(x,331,57,61,'K','green',24)+tile(x+62,331,57,61,'V','green',24);
}
const groups=()=>many(h,group);
const formula=()=>tile(600,466,940,78,'2 × '+h+' × '+dim+' × '+width+' B   =   '+layer.toLocaleString('en-US')+' B','blue',36);
const one=()=>tile(600,461,750,80,layers+' × '+layer/1024+' KiB    =    '+rate+' KiB / token','green',34);
scene({
  id: "start", act: 0, title: "How much KV cache does one request need?",
  steps: ["How much KV cache does one request need?"],
  svg() {
return T(78,209,["How much KV cache", "does one request need?"],{f:'disp',size:58,w:760,lh:1.2,s:0,fx:'rise'})+
      T(81,387,"Infra 201 · serving  /  simulated case",{f:'mono',size:20,col:'ink3',s:0,d:.32})+
      G(B(80,446,244,66,"Play the story",{k:'solid-blue',r:33,size:21,a:'start',pad:62})+
      '<path d="M105 467v24l20-12z" class="c-paper"/>',{s:0,d:.54,act:'play',c:'cta'});
  }
});
scene({
  id: "tokens", act: 0, title: "Each token leaves a key and a value",
  steps: ["Serving keeps this cache so that each new token doesn't have to redo the whole prompt. To see why that works, three tokens in one layer of a causal decoder are enough.", "At each position, the layer produces a key and a value. A later query compares itself against the keys, then uses those scores to mix the values."],
  svg() {
return mid(600,52,"One layer",25,'ink2')+many(3,i=>reveal(0,tok(i),.17*i)+reveal(1,down(i)+pair(i),.23*i))+
 reveal(1,mid(600,449,"K   Key     ·     V   Value",33,'blue-ink'),.88);
  }
});
scene({
  cont: true, id: "reuse", act: 0, title: "A new token cannot change the past",
  steps: ["Now append a fourth token. The first three positions can't look ahead, so their keys and values stay exactly as they were.", "We could run the whole sequence again, but that would rebuild three pairs we already had."],
  svg() {
return past()+reveal(0,tok(3))+
 reveal(0,mid(600,452,"No change at earlier positions",31,'green-ink'),.37,1)+
 reveal(1,down(3)+pair(3,'orange'))+
 many(3,i=>reveal(1,cycle(tx(i),394,25,'orange'),i*.25))+
 reveal(1,mid(600,509,"Recompute the entire prefix",31,'orange-ink'),.84);
  }
});
scene({
  cont: true, id: "append", act: 0, title: "Cache old pairs and compute one new pair",
  steps: ["So keep those three pairs in memory instead. That stored history is the KV cache.", "Then only the new pair needs computing, although with full causal attention, the new query still reads all four positions."],
  svg() {
return batch()+reveal(0,tile(470,414,704,58,'KV cache','green'),.15,1)+
 reveal(1,down(3)+pair(3,'orange'))+
 reveal(1,tile(969,487,156,70,'Q4','orange',30),.25)+
 many(4,i=>arr(950,444,tx(i),336,1,.55+.15*(3-i),i===3?'orange':'green'));
  }
});
scene({
  cont: true, id: "heads", act: 1, title: "Four query heads share one stored pair",
  steps: ["Zoom in on that new pair. In this example, four query heads share one key head and one value head, so there's less to store.", "With 32 query heads, that makes 8 groups. So at this position, each layer stores 8 key vectors and 8 value vectors."],
  svg() {
return G(pair(3,'orange'),{m:0,mx:-369,my:-201})+
 many(share,i=>reveal(0,tile(363+i*158,232,116,62,'Q₄ · '+(i+1),'blue',29),.42+.1*i,1)+G(arr(363+i*158,196,600,134,0,.7+i*.11),{x:1}))+
 reveal(0,mid(600,422,"One shared pair",33),.7,1)+
 many(h,i=>reveal(1,many(share,j=>tile(123+i*132+j*30,215,26,50,'','blue'))+group(i),i*.095))+
 reveal(1,mid(600,476,q+' Q   ÷   '+share+'   =   '+h+' KV',38,'blue-ink'),1);
  }
});
scene({
  cont: true, id: "layer", act: 1, title: "One layer stores 4 KiB per token",
  steps: ["Each of those vectors holds 128 numbers, and in BF16 each number takes 2 bytes.", "Counting the keys and the values of all 8 groups, one layer needs 4,096 bytes per token."],
  svg() {
return groups()+reveal(0,mid(600,76,"One vector   ·   8 values per cell",27,'ink2'))+
 many(16,i=>reveal(0,tile(150+i*60,161,55,60,'','blue'),i*.045))+
 reveal(0,mid(600,249,dim+' × BF16   ·   '+width+' B / '+"value",30,'blue-ink'),.57)+
 reveal(1,formula(),.24);
  }
});
scene({
  cont: true, id: "stack", act: 2, title: "Every layer keeps its own cache",
  steps: ["That was one layer. The model has 32 of them, all the same shape, and each one keeps its own keys and values.", "So across the whole model, each token adds 128 KiB to the cache."],
  svg() {
return G(formula(),{m:0,my:-377})+
 many(layers,i=>reveal(0,tile(160+i%8*126,185+Math.floor(i/8)*57,114,48,'L'+(i+1),'blue',21),i*.032))+
 reveal(1,one(),.1);
  }
});
scene({
  cont: true, id: "capacity", act: 2, title: "8,192 stored positions take 1 GiB",
  steps: ["Now multiply by the tokens a request keeps. At 4,096 cached tokens, the cache reaches half a gibibyte.", "Double the length to 8,192, and one request needs 1 GiB. That's the total for the whole model, before it's split across GPUs.", "So work it out per token. In one layer, that's the KV heads times the head width times the bytes per number, counted once for keys and once for values. Multiply that by the layers, and then by the tokens the request keeps."],
  svg() {
const row=(y,n,s,k)=>reveal(s,mid(202,y+9,n.toLocaleString('en-US')+" tokens",27)+
 tile(339+(n/len)*300,y,(n/len)*600,78,'',k,26,{s,fx:'grow-x',d:.15})+
 mid(1042,y+10,(n/len*gib)+' GiB',31,k+'-ink'),.12);
return G(one(),{m:0,my:-366})+row(232,len/2,0,'blue')+row(358,len,1,'green')+
 reveal(2,tile(600,500,1040,76,"2 × layers × KV heads × head width × bytes × tokens",'green',29));
  }
});
function check(id,step,values){
 const txt=SCENES.find(s=>s.id===id).steps[step].replace(/BF16/g,'').replace(/,/g,'');
 if(JSON.stringify((txt.match(/\d+(?:\.\d+)?/g)||[]).map(Number))!==JSON.stringify(values))throw Error(id+'-'+step);
}
check('heads',1,[q,h,h,h]);check('layer',0,[dim,width]);check('layer',1,[h,layer]);
check('stack',0,[layers]);check('stack',1,[rate]);check('capacity',0,[len/2]);check('capacity',1,[len,gib]);


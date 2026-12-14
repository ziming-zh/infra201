$('intro').textContent='[[Change how many token IDs match at the start of an eight-token prompt. Only complete, resident blocks can be reused here. The model and positions stay fixed. Each dot marks a visible query–key pair for one head in one layer.|这条提示有 8 个 token。拖动滑块，改变开头连续相同的 token 数。本例固定模型和位置，只复用完整且仍在缓存里的 block。每个圆点代表某一层、某个头里的一对可见查询和键。]]';
slider('prefix','[[Matching tokens at the start|连续匹配的 token 数]]',0,7,6);
pick('block','[[Tokens per block|每块的 token 数]]',['1','2','4','8'],1);
check('swap','[[Use a different adapter|更换适配器]]');
check('disable','[[Turn off prefix reuse|关闭前缀复用]]');
check('decode','[[Show the next decode row|显示下一步 decode 的查询行]]',true);
function run(){
 const prefix=read('prefix'), block=2**read('block'), swapped=read('swap'), disabled=read('disable'), decode=read('decode');
 const n=8,h=swapped||disabled?0:Math.floor(prefix/block)*block,tail=n-h;
 const pairs=t=>t*(t+1)/2, left=pairs(n)-pairs(h);
 const old='ABCDEFGH', curr=old.slice(0,prefix)+'PQRSTUXY'.slice(prefix)+'Z';
 const range=n=>Array.from({length:n},(_,i)=>i+1);
 const k=i=>'var(--'+i+')', font='font-size="17" font-weight="650" text-anchor="middle"';
 const text=(x,y,t,c)=>'<text x="'+x+'" y="'+y+'" fill="'+k(c)+'" '+font+'>'+t+'</text>';
 const x=j=>66+34*(j-1), y=i=>93+32*(i-1);
 let svg='<svg style="display:block;margin:8px auto 18px;width:100%;max-width:396px" viewBox="0 0 365 '+(decode?369:336)+'" role="img" aria-label="[[Prompt tokens, cached rows, and visible attention pairs|提示词、跳过的查询行和可见的配对]]">';
 svg+=text(20,20,'[[Old|旧]]','ink-2')+text(20,54,'[[New|新]]','ink')+text(20,81,'Q','ink-2');
 for(const j of range(n)){
  svg+=text(x(j),20,old[j-1],'ink-2')+text(x(j),54,curr[j-1],j<=h?'green-ink':'orange-ink');
  if(j%block===0){
   const l=x(j-block+1)-13,r=x(j)+13;
   svg+='<path d="M'+l+' 60v6H'+r+'v-6" fill="none" stroke="'+k(j<=h?'green':'orange')+'" stroke-width="2.4"/>';
  }
 }
 if(decode)svg+=text(x(n+1),54,curr[n],'blue-ink');
 for(const i of range(n+Number(decode))){
  svg+=text(20,y(i)+6,i,i===n+1?'blue-ink':i<=h?'ink-3':'ink');
  for(const j of range(i)){
   const c=i>n?'blue':i<=h?'':j<=h?'green':'orange';
   svg+='<rect x="'+(x(j)-14)+'" y="'+(y(i)-13)+'" rx="6" width="28" height="26" fill="'+k(c?c+'-soft':'paper')+'" stroke="'+k(c||'line-2')+'" '+(c?'':'stroke-dasharray="4 3"')+'/>';
   svg+=c?'<circle cx="'+x(j)+'" cy="'+y(i)+'" r="4" fill="'+k(c+'-ink')+'"/>':text(x(j),y(i)+5,'−','ink-3');
  }
 }
 const verdict=h+'[[ tokens reused| 个 token 复用]]';
 status(left+' / '+pairs(n),verdict,null);
 const summary=[
  ['[[Skipped query rows|跳过的查询行]]',h+'[[ rows| 行]] · −'+pairs(h),''],
  ['[[Pairs with cached keys|和缓存里的键配对]]',tail+' × '+h+' = '+tail*h,'green'],
  ['[[Pairs with new keys|和新算的键配对]]',pairs(tail),'orange']
 ];
 if(decode)summary.push(['[[Next decode row|下一步 decode]]',n+' + 1 = '+(n+1),'blue']);
 const why=disabled?'[[Reuse is off. Every prompt position makes a query.|已关闭复用。提示里的每个位置都要算查询。]]':
 swapped?'[[A different adapter can change the keys and values. This cache keeps the adapters separate.|适配器变了，键和值就可能变。本例为不同适配器分开缓存。]]':
 h<prefix?'[[A shared block must match through its end. The partial match adds no reusable block.|开头的 token 要连续匹配到块尾才能复用。只匹配了半截的块仍得重算。]]':
 h?'[[The new queries still use every cached key and value. Count the dots under the reused tokens.|新查询仍要用到前缀的所有键和值。数一数已复用的 token 下方还有几个圆点。]]':
 '[[The first token differs. No block shares the same preceding context and IDs.|第一个 token 就不同，没有哪一块同时满足前文和块内编号都相同。]]';
 show(cap('[[Prefill pairs remaining / pairs on a miss|prefill 剩余配对数 / 未命中时的配对数]]')+svg+'</svg>'+steps(summary),
 why+'[[ These counts do not predict elapsed time.| 配对数不能直接换算成耗时。]]');
}

$('intro').textContent='[[Trace a single attention head over eight positions. Ulysses exchanges the head layout of Q, K and V and reverses it after attention. Ring keeps queries local and moves KV. Here we use equal splits and ordinary multi-head attention.|沿着一个头追踪八个位置。Ulysses 交换 Q、K、V 的布局，算完再换回。Ring 保留本地查询，沿环传 KV。这里用普通多头注意力，按相同大小均分。]]';
pick('mode','[[Workload|工作负载]]',['[[DiT · one denoising step|DiT · 一次去噪]]','[[AR · causal prefill|AR · 因果预填充]]','[[AR · one decode step|AR · 一步解码]]']);
pick('devices','[[GPUs|设备数]]',['2','4','8']);
pick('heads','[[Attention heads|注意力头数]]',['2','4','8'],1);
slider('hop','[[Ring hops from the local block|从本地块开始传递的跳数]]',0,1,1);
function run(){
 const n=2**(1+read('devices')),h=2**(1+read('heads')),w=8/n,mode=read('mode'),decode=mode===2;
 $('hop').max=n-1;const hops=read('hop');$('out-hop').textContent=hops+' / '+(n-1);
 const q=decode?1:8,k=decode?9:8,allowed=(i,j)=>mode!==1||j<=i;
 const owner=i=>Math.min(n-1,Math.floor(i/w));
 let cells=[],total=0,seen=0;
 for(let i=0;i<q;i++)for(let j=0;j<k;j++){
  const src=owner(j),dest=decode?n-1:owner(i),ok=allowed(i,j),step=(dest-src+n)%n;
  if(ok)total++;
  if(ok&&step<=hops)seen++;
  cells.push([ok?(step<=hops?(src===dest?'●':'✓'):'·'):'×',ok?(step<=hops?(src===dest?'blue':'green'):''):'']);
 }
 const can=h%n===0;
 status(seen+' / '+total,'[[Visible pairs per head|每头已覆盖的有效配对]]',seen===total);
 const layout=decode?'[[One new query|一个新查询]]':(can?('['+w+', '+h+'] → [8, '+h/n+']'):'[[Uneven head split|头数不能均分]]');
 show(cap('[[Rows are queries. Columns are keys. Blue is local, green has arrived, × is masked.|行是查询，列是键。蓝色表示本地，绿色表示已传到，× 表示被掩码挡住。]]')+
 grid(k,cells)+steps([['Ulysses · [[positions, heads|位置数、头数]]',layout,decode?'':can?'blue':'orange'],['Ring · [[blocks seen per GPU with queries|每张查询卡见过的块数]]',(hops+1)+' / '+n,'green']]),
 (decode?'[[The ninth query and its own KV sit on the last GPU. The previous eight pairs are sharded. This experiment moves history to the query. A real decoder can also reduce partial outputs across cache shards. Measure cache traffic and scheduling.|第九个查询与新 KV 放在最后一张卡，前八个位置的 KV 分片存放。这里让历史向查询移动。实际解码还可以跨缓存分片归约局部输出，要量缓存读写和调度开销。]]':
 (mode?'[[The future is masked. With contiguous shards the last GPU handles more valid pairs.|因果掩码挡住未来。连续切分时，最后一张卡处理的有效配对更多。]]':'[[All eight queries use all eight keys at each full denoising step.|每次全量去噪时，八个查询都要看八个键。]]')+
 (can?' [[Reverse the all-to-all to restore the layout. Count KV heads separately for grouped-query attention.|还要反向交换恢复布局。若用 GQA，另查 KV 头的分片与复制。]]':' [[The simple Ulysses layout needs an even split. A smaller Ulysses group can be combined with Ring.|这里的 Ulysses 需要均分头。可以缩小组，再和 Ring 组合。]]'))+
 ' [[Ring rescales partial sums to a common maximum before combining.|环上合并各块前先按统一的最大值缩放。]]');
}

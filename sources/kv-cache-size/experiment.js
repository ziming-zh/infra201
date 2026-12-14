$('intro').textContent='[[Count all keys and values for a decoder with 32 layers, 32 query heads, and 128 values per head. Change the number of KV heads, then add one token beyond a block boundary. Compare the next full attention step with and without a persistent cache.|固定 32 层、32 个查询头，每个头 128 维。试着改变 KV 头数，再把长度从 8192 调到 8193，观察跨过块边界时的变化。再关掉缓存，看下一步要重算多少个位置。]]';
slider('len','[[Tokens per request|每条请求已存 token 数]]',1,16384,8192);
check('disable','[[Recompute the sequence without a KV cache|关闭 KV cache，重算整条序列]]');
pick('head','[[KV heads|KV 头数]]',['1 · MQA','4 · GQA','8 · GQA','16 · GQA','32 · MHA'],2);
pick('dtype','[[KV data type|KV 存储格式]]',['BF16 · 2 B','FP8 · 1 B']);
pick('block','[[Tokens per block|每块 token 数]]',['1','16','64','256'],1);
function run(){
 const n=read('len'),off=read('disable'),h=[1,4,8,16,32][read('head')],w=2-read('dtype'),p=[1,16,64,256][read('block')];
 const rate=2*32*h*128*w,reserved=Math.ceil(n/p)*p,used=off?0:rate*n,pad=off?0:rate*(reserved-n);
 const display=x=>{let i=Math.max(0,Math.min(3,Math.floor(Math.log2(x||1)/10)));return +(x/1024**i).toFixed(4)+' '+['B','KiB','MiB','GiB'][i]};
 const last=p-reserved+n;
 $('block').disabled=off;$('dtype').disabled=off;
 const next=steps([['[[KV positions computed next step|下一步新算 KV 的位置数]]',off?n+1:1,off?'orange':'green'],['[[Keys visible to the last query|末尾查询可见的键数]]',n+1,'blue']])+'<div class="rule"></div>';
 if(off){
 status('0 B','[[Persistent KV data|常驻 KV 数据]]',null);
 show(next+cap('[[Position work · full sequence|参与投影的位置 · 整条序列]]')+bar('[[Recompute + append|重算与追加]]',n+' + 1',[[n,'','orange'],[1,'','green']]),'[[The model can still generate by rerunning the prefix. This avoids keeping KV between steps. The forward pass itself still needs working memory.|不留缓存也能生成。每步重新跑前缀，省掉的是跨步常驻的 KV，前向计算本身仍然需要临时显存。]]');return;
 }
 status(display(used),'[[KV payload|KV 有效数据]]',null);
 show(next+cap('[[K + V · layers · KV heads · head width · bytes|键和值 · 层数 · KV 头数 · 头维度 · 字节数]]')+
 steps([['2 × 32 × '+h+' × 128 × '+w,display(rate)+' / token','blue'],[n+' × '+display(rate),display(n*rate),''],['[[Allocated blocks|分配的块容量]]',display(used+pad),'green'],['[[Empty slots in final blocks|尾块空位合计]]',display(pad),'orange']])+
 '<div class="rule"></div>'+bar('[[Last block of one request|单条请求的尾块]]',last+' / '+p,[[last,'','green'],[p-last,'','orange']])+
 cap('[[Slots in use|占用]] '+last+'　 ·　[[Unused|空位]] '+(p-last)),
 '[[Each group of |每组 ]]'+(32/h)+'[[ query heads uses one KV pair. One more token | 个查询头共用一组键值。再追加一个 token，单条请求]]'+(reserved===n?'[[requires a new block.|需要申请新块。]]':'[[fits in the current block.|仍能用当前尾块。]]')+
 '[[ This is the whole model. Sharding, replication, scales, metadata and workspaces are excluded.| 这里只算全模型的 KV 数据，不含分片复制、scale、元数据和工作区。]]');
}

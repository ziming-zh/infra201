$('intro').textContent='[[The earlier parser fails on receipt E2. Its replacement fixes E2 but breaks table F2. Both versions pass 11 of 12 mask checks. Starting with the replacement, decide what to rebuild. Sample locations are fixed and no examples move between shards.|旧解析器在收据 E2 上出错。新解析器修好了 E2，却让表格 F2 出错。两版的掩码检查都通过了 12 条中的 11 条。现在从新版出发，决定要重建什么。样本位置固定，分片之间不重新打包。]]';
check('fix','[[Repair the parser for table F|修复表格 F 的解析结果]]',true);
check('erase','[[Remove document D and its samples|删除文档 D 和衍生样本]]',true);
check('stale','[[Test a stale copy of shard 3|故意复用旧的分片 3]]');
function run(){
 const shards=[['A1','A2','B1'],['B2','C1','F1'],['C2','D1','F2'],['D2','E1','E2']];
 const fix=read('fix'),erase=read('erase'),skip=read('stale');
 const want=shards.map(s=>s.some(k=>(fix&&k[0]==='F')||(erase&&k[0]==='D')));
 function build(s,f,d){
   return s.filter(k=>!d||k[0]!=='D').map(k=>({k,version:k[0]==='F'&&f?'patched':'new',mask:k!=='F2'||f}));
 }
 const full=shards.map(s=>build(s,fix,erase));
 const actual=shards.map((s,i)=>i===2&&skip?build(s,false,false):full[i]);
 const same=actual.map((s,i)=>JSON.stringify(s)===JSON.stringify(full[i]));
 const pool=actual.flat(),left=pool.filter(x=>x.mask).length,leak=erase&&pool.some(x=>x.k[0]==='D'),broken=left!==pool.length;
 const n=want.filter(Boolean).length,done=want.filter((v,i)=>v&&(!skip||i!==2)).length;
 const src=['E','F'].map(k=>pool.filter(x=>x.k.startsWith(k)&&x.mask).length);
 const verdict=leak?'[[D still present|仍含 D 的样本]]':!same.every(Boolean)?'[[Stale data|分片过期]]':broken?'[[Mask regression|掩码仍有错]]':'[[Verified|核对通过]]';
 status(n?done+' / '+n+' [[rebuilt|片已重建]]':'[[0 shards to rebuild|0 片需要重建]]',verdict,same.every(Boolean)&&!broken);
 const list=steps(actual.map((s,i)=>['[[Shard |分片 ]]'+(i+1)+' · '+s.map(x=>x.k+(x.mask?'':' ×')).join(' '),!same[i]?'[[Stale|过期]]':want[i]?'[[Rebuilt|重建]]':'[[Reused|复用]]',same[i]?want[i]?'green':'blue':'red']));
 show(cap('[[Valid masks by source · all examples at right|分来源看掩码检查 · 最右为总体]]')+
 grid(3,[['[[Receipts|收据]]<small>'+src[0]+' / 2</small>','green'],['[[Tables|表格]]<small>'+src[1]+' / 2</small>',broken?'red':'green'],['[[All|总计]]<small>'+left+' / '+pool.length+'</small>','blue']])+
 list+'<div class="rule"></div>'+cap('[[Shards matching a clean rebuild|与全量重建一致的分片]] · '+same.filter(Boolean).length+' / 4'),
 (leak?'[[Reject this snapshot. A deleted document still contributes a sample. |拒绝这份快照，已删除文档仍有样本残留。]]':!same.every(Boolean)?'[[The old shard has the wrong table transform. |旧分片没有采用修复后的表格处理逻辑。]]':broken?'[[A clean rebuild can reproduce a bug, so check masks by source as well. |全量重建也可能复现原来的错误，还得按来源检查掩码。]]':'[[The partial rebuild matches the fresh run and all remaining masks pass. |局部重建结果和全量一致，剩余样本的掩码也都通过检查。]]')+
 '[[F affects 2 and 3. D affects 3 and 4. Take the union before rebuilding.|F 影响分片 2 和 3，D 影响分片 3 和 4。重建前先把两个集合取并集。]]');
}

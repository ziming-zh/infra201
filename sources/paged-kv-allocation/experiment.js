$('intro').textContent='[[Replay admission from the same six blocks. Both methods reserve whole blocks of four tokens. Try nine tokens, release B and C, then finish the last GPU read.|从相同的 6 个物理块出发，重新判断能不能接下请求 A。两种方案都按整块分配，每块能放 4 个 token。试试把长度拉到 9，依次释放 B 和 C 的引用，再让 GPU 读完。]]';
slider('length','[[Tokens in request A|请求 A 的长度]]',1,13,7,' tokens');
pick('mode','[[Allocation|分配方式]]',['[[Paged KV blocks|按块分页]]','[[One contiguous range|预留连续显存]]']);
pick('owners','[[Who still holds P4?|谁还在引用 P4？]]',['[[B and C|B 和 C]]','[[Only C|只有 C]]','[[Neither|都已释放]]']);
check('done','[[The last GPU read of P4 has finished|GPU 对 P4 的最后一次读取已完成]]');
function run(){
 const n=read('length'),paged=read('mode')===0,refs=2-read('owners'),done=read('done');
 const safe=refs===0&&done, width=4;
 const available=safe?[2,5,4]:[2,5],need=Math.ceil(n/width);
 let maxRun=0,span=0,first=0;
 for(let p=1;p<=6;p++){
   span=available.includes(p)?span+1:0;
   if(span>maxRun){maxRun=span;first=p-span+1}
 }
 const fitsPaged=need<=available.length,fitsRange=need<=maxRun;
 const ok=paged?fitsPaged:fitsRange;
 const ids=ok?(paged?available.slice(0,need):Array.from({length:need},(_,i)=>first+i)):[];
 const can=ok?'[[Admit A|可以执行 A]]':'[[Queue A|A 继续排队]]';
 status(n+' / '+(paged?available.length:maxRun)*width+' tokens',can,ok);
 const result=(label,limit,pass)=>[label,limit*width+'　'+(pass?'✓':'×'),pass?'green':'orange'];
 const p4=refs===2?'B+C':refs?'C':safe?'':'[[Wait|待回收]]';
 const pool=['D','', 'E',p4,'','F'];
 const cells=pool.map((name,i)=>{
    const rank=ids.indexOf(i+1),used=Math.min(n-rank*width,width);
    let value=name||'[[Free|空闲]]',color=name?(i===3&&!refs?'orange':''):'green';
    if(rank!==-1){
      value=paged?'L'+(rank+1):'A';
      value+='<small>'+(rank*width+1)+(used>1?'–'+(rank*width+used):'')+'</small>';
      color='blue';
    }
    return ['<small>P'+(i+1)+'</small>'+value,color];
 });
 const free=available.filter(id=>!ids.includes(id));
 let fig=cap('[[Before allocation · token capacity|分配前能放下的 token 数]]')+
   steps([result('[[Largest contiguous gap|最大连续空档]]',maxRun,fitsRange),result('[[All free blocks|所有空块合计]]',available.length,fitsPaged)])+
   '<div class="rule"></div>'+cap('[[Physical blocks · L labels belong to A|物理块 · L 表示 A 的逻辑块]]')+grid(6,cells)+
   steps([['[[P4 references|P4 引用数]]',String(refs),refs?'':'blue'],
     ['[[Free list|空闲链表]]','[ '+free.join(', ')+' ]',''],
     [paged?'[[A’s block table|A 的块表]]':'[[A’s reserved range|A 的连续区域]]',ids.length?ids.map(i=>'P'+i).join(' → '):'—',ok?'blue':'']]);
 if(ok)fig+='<div class="rule"></div>'+cap('[[Last block · slots reserved for A|尾块里留给 A 的位置]]')+grid(width,Array.from({length:width},(_,i)=>{
    const t=(need-1)*width+i+1;
    return t<=n?[String(t),'blue']:['[[Spare|空位]]','orange'];
 }));
 let why=ok?(paged?'[[A can use scattered blocks. The table keeps token order even when physical block numbers go backwards. Unused tail slots stay with A.|分页时，物理块编号即使不按大小排列，块表也保留了 token 的顺序。尾块空位留给 A。]]':'[[The longest gap fits A at its current length. A longer reservation may fail even when the pool has enough total space.|当前长度能放进最长的连续空档。如果预留得更长，即使总空间够也可能分配失败。]]'):
    fitsPaged?'[[External fragmentation blocks this reservation. Switch to paging to use the gaps together.|外部碎片让连续分配失败。切换到分页就能把几段空档一起用上。]]':
    refs?'[[P4 is still in use. Releasing just one reference or waiting only for the GPU cannot free it.|P4 还有请求在用。只释放一份引用，或者只等 GPU 读完，都不能回收。]]':
    !done?'[[P4 has no references, but a previous read may still be running. In this allocator, the completion event makes P4 reusable.|P4 的引用已经清零，但旧的读取可能还没结束。本例的分配器等到完成事件后才会归还 P4。]]':
    '[[Even with P4 available, the pool has too few slots. A must wait for another block or use a different scheduling policy.|即使归还 P4，总空间也不够。A 需要等其他块释放，或改用其他调度策略。]]';
 show(fig,why);
}

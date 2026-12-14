$('intro').textContent='[[Save (1, 9) while training prepares to change it to (2, 8). The left shard is read at 2 ms. You choose when the right shard is read and when training wants to update. If two events tie, the read happens first. The writer needs a further interval to store and publish both files.|要保存的是 (1, 9)，训练准备把它更新为 (2, 8)。左片在第 2 毫秒读取，试着移动右片的读取时间和训练请求更新的时间。同一时刻先读后改。两个分片读完后，写盘和发布还要一段时间。]]';
pick('mode','[[When may training update the source?|何时允许改写源数据？]]',['[[Immediately on request|一请求就更新]]','[[Wait for publication|等到发布]]','[[Wait for an isolated copy|独立副本备好就更新]]']);
slider('update','[[Update requested at|请求更新的时刻]]',0,15,3,' ms');
slider('copy','[[Right shard read at|读取右片的时刻]]',3,8,4,' ms');
slider('write','[[Write and publish duration|写盘和发布用时]]',2,10,6,' ms');
check('fail','[[Lose the machine at 7 ms, after any tied events|第 7 毫秒发生故障，同一时刻的操作已完成]]');
function run(){
 const mode=read('mode'),want=read('update'),copy=read('copy'),publish=copy+read('write'),fail=read('fail'),stop=fail?7:Infinity;
 const release=[0,publish,copy][mode],at=Math.max(want,release);
 const before=[1,9],after=[2,8],times=[2,copy];
 const saved=times.map((t,i)=>t>stop?null:t<=at?before[i]:after[i]);
 const pair=a=>'('+a.map(v=>v===null?'?':v).join(', ')+')';
 const matched=saved.every((v,i)=>v===before[i]),visible=publish<=stop,valid=matched&&visible;
 const verdict=!visible?'[[Use previous checkpoint|选上个检查点]]':valid?'[[Matches target|与目标一致]]':saved[0]===after[0]?'[[Wrong step|步号不符]]':'[[Mixed steps|混入不同步骤]]';
 status(visible?pair(saved):'—',verdict,valid);
 const ms=n=>n+' ms',max=Math.max(publish,want,fail?stop:0);
 const row=(name,end,k,txt)=>bar(name,txt,[[Math.min(end,stop),'',k],[max-Math.min(end,stop),'','']]);
 const afterStep=[saved[0]+1,saved[1]-1];
 const storage=mode===2?'[[2 private slots|2 个独立槽位]]':'[[No separate snapshot|无独立快照]]';
 const text=!visible?'[[The new checkpoint did not reach publication. Recover from the previous durable version, even if a local copy was ready.|故障前新版还未发布。即使本地副本已经备好，也只能从先前持久化的版本恢复。]]':!matched?(saved[0]===after[0]?'[[Both reads captured the newer state. Its sum is correct but the target step is wrong. Check the step ID as well.|读到的都是更新后的值。总和没错，却保存成了下一步。记得检查提交步号。]]':'[[The update fell between reads. File checks can pass on the wrong pair. Try waiting just until the right shard has a separate copy.|两次读取之间发生了更新。即使文件校验通过，值也配错了。试试等到右片也有独立副本再更新。]]'):mode===2?'[[The writer keeps its own copy unchanged until publication. Training can update the original while storage is busy.|写入端把独立副本保留到发布。写盘期间，训练可以改原权重。]]':mode===1?'[[Waiting for publication protects the source throughout the save. An independent snapshot can shorten the wait at a memory cost.|等发布能保护整个保存过程中的源数据。另存一份独立快照会多占内存，但可能少等一会儿。]]':'[[These reads happened to finish before the update. Move the update earlier to see why timing alone is unreliable.|这次恰好在更新前读完。把更新时刻往前移，看看只依赖时间安排有何风险。]]';
 show(cap('[[Shard reads · left and right|读取结果 · 左片与右片]]')+
 grid(2,saved.map((v,i)=>[(v===null?'—':v)+'<small>'+ms(times[i])+'</small>',v===null?'':v===before[i]?'blue':'orange']))+
 cap('[[Elapsed from start of save|从保存开始计时]]')+
 row('[[Last read|读完源数据]]',copy,'blue',copy<=stop?ms(copy):'—')+
 row('[[Source update|改写源数据]]',at,'orange',at<=stop?ms(at):'—')+
 row('[[Publish|发布]]',publish,'green',visible?ms(publish):'—')+
 steps([['[[Update blocked|更新等待]]',ms(Math.max(0,Math.min(stop,at)-want)),'orange'],
 ['[[Snapshot memory|独立快照占用]]',storage,'blue'],
 ['[[Replay target|下一步参考值]]',pair(after),'blue'],
 ['[[Replay from new files|从新文件重放一步]]',visible?pair(afterStep):'—',valid?'green':'red']]),text);
}

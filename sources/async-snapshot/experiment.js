$('intro').textContent='[[When can training change the weights without spoiling the save? The save wants the pair (1, 9), and training is about to change it to (2, 8). The left shard is read at 2 ms. Choose when training is allowed to update, when it asks to, and when the right shard is read. If two things happen at the same moment, the read goes first. After both reads, the writer still needs time to store and publish the files, which you can set too, and you can make the machine fail at 7 ms.|要保存的是 (1, 9)，训练准备把它更新为 (2, 8)。左片在第 2 毫秒读取，试着移动右片的读取时间和训练请求更新的时间。同一时刻先读后改。两个分片读完后，写盘和发布还要一段时间。]]';
pick('mode','[[When may training change the weights?|何时允许改写源数据？]]',['[[As soon as it asks|一请求就更新]]','[[After the save is published|等到发布]]','[[After a private copy is made|独立副本备好就更新]]']);
slider('update','[[Training asks to update at|请求更新的时刻]]',0,15,3,' ms');
slider('copy','[[Right shard read at|读取右片的时刻]]',3,8,4,' ms');
slider('write','[[Time to write and publish|写盘和发布用时]]',2,10,6,' ms');
check('fail','[[Machine fails at 7 ms, after anything else at 7 ms|第 7 毫秒发生故障，同一时刻的操作已完成]]');
function run(){
 const mode=read('mode'),want=read('update'),copy=read('copy'),publish=copy+read('write'),fail=read('fail'),stop=fail?7:Infinity;
 const release=[0,publish,copy][mode],at=Math.max(want,release);
 const before=[1,9],after=[2,8],times=[2,copy];
 const saved=times.map((t,i)=>t>stop?null:t<=at?before[i]:after[i]);
 const pair=a=>'('+a.map(v=>v===null?'?':v).join(', ')+')';
 const matched=saved.every((v,i)=>v===before[i]),visible=publish<=stop,valid=matched&&visible;
 const verdict=!visible?'[[Use the previous checkpoint|选上个检查点]]':valid?'[[Matches the saved step|与目标一致]]':saved[0]===after[0]?'[[Wrong step|步号不符]]':'[[Mixed steps|混入不同步骤]]';
 status(visible?pair(saved):'—',verdict,valid);
 const ms=n=>n+' ms',max=Math.max(publish,want,fail?stop:0);
 const row=(name,end,k,txt)=>bar(name,txt,[[Math.min(end,stop),'',k],[max-Math.min(end,stop),'','']]);
 const afterStep=[saved[0]+1,saved[1]-1];
 const storage=mode===2?'[[2 private slots|2 个独立槽位]]':'[[No separate copy|无独立快照]]';
 const text=!visible?'[[The new checkpoint was never published, so recovery uses the previous durable one, even if a local copy was ready.|故障前新版还未发布。即使本地副本已经备好，也只能从先前持久化的版本恢复。]]':!matched?(saved[0]===after[0]?'[[Both reads caught the newer state. The sum checks out, but it’s the wrong step, so check the step number as well.|读到的都是更新后的值。总和没错，却保存成了下一步。记得检查提交步号。]]':'[[The update landed between the two reads, and the file checks still pass on the wrong pair. Try waiting only until the right shard has been copied.|两次读取之间发生了更新。即使文件校验通过，值也配错了。试试等到右片也有独立副本再更新。]]'):mode===2?'[[The writer keeps its own copy untouched until it’s published, so training can update the original while storage is busy.|写入端把独立副本保留到发布。写盘期间，训练可以改原权重。]]':mode===1?'[[Waiting for publication protects the weights for the whole save. A separate copy costs memory, but it can shorten the wait.|等发布能保护整个保存过程中的源数据。另存一份独立快照会多占内存，但可能少等一会儿。]]':'[[These reads happened to finish before the update. Move the update earlier to see why lucky timing isn’t enough.|这次恰好在更新前读完。把更新时刻往前移，看看只依赖时间安排有何风险。]]';
 show(cap('[[Shard reads · left and right|读取结果 · 左片与右片]]')+
 grid(2,saved.map((v,i)=>[(v===null?'—':v)+'<small>'+ms(times[i])+'</small>',v===null?'':v===before[i]?'blue':'orange']))+
 cap('[[Time since the save started|从保存开始计时]]')+
 row('[[Last read|读完源数据]]',copy,'blue',copy<=stop?ms(copy):'—')+
 row('[[Weights updated|改写源数据]]',at,'orange',at<=stop?ms(at):'—')+
 row('[[Publish|发布]]',publish,'green',visible?ms(publish):'—')+
 steps([['[[Update held for|更新等待]]',ms(Math.max(0,Math.min(stop,at)-want)),'orange'],
 ['[[Memory for the copy|独立快照占用]]',storage,'blue'],
 ['[[Next step, as it should be|下一步参考值]]',pair(after),'blue'],
 ['[[Next step from the new files|从新文件重放一步]]',visible?pair(afterStep):'—',valid?'green':'red']]),text);
}

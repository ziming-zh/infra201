$('intro').textContent='[[When is step 41 safe to publish, and does a restart from step 40 give the same next update? Step 40 is already committed. At step 41, each of four writers holds data that no other writer has. Set how many of those shards passed their check and whether the shared state did, then try to publish too early. Below that, two readers restart from step 40 with the same batch and random stream, and the last box decides whether they get the momentum back.|第 40 步已经提交。第 41 步有四个进程各写一份不同的数据。试试提前发布，再让两个进程从第 40 步恢复，用同一批样本和相同随机状态检查下一次更新。]]';
slider('written','[[Step 41 shards that passed their check|第 41 步校验通过的分片数]]',0,4,3);
check('shared','[[Shared state passed its check|公共状态校验完毕]]',true);
check('manifest','[[Try to publish the manifest|尝试原子发布清单]]',true);
check('momentum','[[Restore the momentum from step 40|第 40 步恢复动量]]',true);
function run(){
 const n=read('written'),ready=n===4&&read('shared'),pub=ready&&read('manifest'),m=read('momentum')?4:0,v=.5*m+2,w=10-.25*v;
 status('[[Step |第 ]]'+(pub?41:40)+'[[ visible| 步可见]]',pub?'[[Published|已提交]]':ready?'[[Not published yet|尚未发布]]':'[[Step 40 stays the latest|保留完整旧版]]',pub);
 show(cap('[[STEP 41 · four shards, none a copy of another|第 41 步 · 四份独立分片]]')+grid(4,['A','B','C','D'].map((k,i)=>[k+' '+(i<n?'✓':'×'),i<n?'green':'red']))+
 cap('[[STEP 40 · a practice restart on two workers|第 40 步 · 两个进程做恢复演练]]')+
 grid(2,[['[[Reader 1|进程 1]] · A + B','blue'],['[[Reader 2|进程 2]] · C + D','blue']])+
 steps([['[[Momentum|动量]]','0.5 × '+m+' + 2 = '+v,'blue'],['[[Next weight|下一步权重]]','10 − 0.25 × '+v+' = '+w,w===9?'green':'red']]),
 (w===9?'[[The next weight matches the uninterrupted run. |下一步权重与连续训练一致。]]':'[[The weights loaded, but without the momentum the next update came out different. |权重加载成功，但缺少动量会改变下一次更新。]]')+'[[Publishing step 41 and the practice restart from step 40 are separate checks. If your runs aren’t deterministic, agree on a tolerance before you compare.|第 41 步的发布和第 40 步的恢复演练分别验收。存在非确定性时，事先约定误差容限。]]');
}

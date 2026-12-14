$('intro').textContent='[[Step 40 is committed. Each of the four writers at step 41 holds distinct data. Try publishing too early. Then test the next update from step 40 on two readers, using the same batch and random stream.|第 40 步已经提交。第 41 步有四个进程各写一份不同的数据。试试提前发布，再让两个进程从第 40 步恢复，用同一批样本和相同随机状态检查下一次更新。]]';
slider('written','[[Verified shards at step 41|第 41 步校验通过的分片数]]',0,4,3);
check('shared','[[Shared state verified|公共状态校验完毕]]',true);
check('manifest','[[Attempt atomic publication|尝试原子发布清单]]',true);
check('momentum','[[Restore momentum at step 40|第 40 步恢复动量]]',true);
function run(){
 const n=read('written'),ready=n===4&&read('shared'),pub=ready&&read('manifest'),m=read('momentum')?4:0,v=.5*m+2,w=10-.25*v;
 status('[[Step |第 ]]'+(pub?41:40)+'[[ visible| 步可见]]',pub?'[[Published|已提交]]':ready?'[[Waiting for publication|尚未发布]]':'[[Previous version retained|保留完整旧版]]',pub);
 show(cap('[[STEP 41 · four independent shards|第 41 步 · 四份独立分片]]')+grid(4,['A','B','C','D'].map((k,i)=>[k+' '+(i<n?'✓':'×'),i<n?'green':'red']))+
 cap('[[STEP 40 · rehearse recovery on two workers|第 40 步 · 两个进程做恢复演练]]')+
 grid(2,[['[[Reader 1|进程 1]] · A + B','blue'],['[[Reader 2|进程 2]] · C + D','blue']])+
 steps([['[[Momentum|动量]]','0.5 × '+m+' + 2 = '+v,'blue'],['[[Next weight|下一步权重]]','10 − 0.25 × '+v+' = '+w,w===9?'green':'red']]),
 (w===9?'[[The next weight matches the uninterrupted run. |下一步权重与连续训练一致。]]':'[[The weights loaded, but missing momentum changed the next update. |权重加载成功，但缺少动量会改变下一次更新。]]')+'[[Publishing step 41 and testing step 40 are independent checks. For nondeterministic runs, set a tolerance in advance.|第 41 步的发布和第 40 步的恢复演练分别验收。存在非确定性时，事先约定误差容限。]]');
}

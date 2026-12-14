$('intro').textContent='[[After step 41, A and B can split draws 13 through 18. Replacement D asks to join for step 42. Each tile is a draw position. Its contribution to the gradient is the position minus 12. Test the assignment before any update runs.|第 41 步提交后，A 和 B 可以分配第 13 到第 18 个抽样位置。替补副本 D 想在第 42 步加入。每个格子代表一次抽样，梯度贡献取位置编号减 12。先检查这份分配，再决定能不能开始计算。]]';
pick('action','[[Admission decision|本轮处理]]',['[[Try early activation|试着提前放行]]','[[Require all acknowledgments|等到全部确认]]','[[Cancel the join|取消本次加入]]']);
check('routes','[[A and B confirm the new partition|A 和 B 确认新的分配]]');
check('install','[[D has installed the state from step 41|D 已装好第 41 步的状态]]',true);
check('known','[[The active group and committed state are verified|现有成员和提交状态已经核实]]',true);
function run(){
 const action=read('action'),routes=read('routes'),install=read('install'),known=read('known'),cancel=action===2;
 const blocked=!known||!cancel&&(!install||action===1&&!routes);
 const conflict=!blocked&&!cancel&&!routes;
 const batch=[13,14,15,16,17,18];
 const divide=n=>Array.from({length:n},(_,i)=>batch.slice(i*batch.length/n,(i+1)*batch.length/n));
 const old=divide(2),newGroup=divide(3);
 const claims=blocked?[]:cancel?old:conflict?[...old,newGroup[2]]:newGroup;
 const all=claims.flat(),tot=all.reduce((s,v)=>s+v-12,0),valid=!blocked&&!conflict;
 const verdict=!known?'[[Restore together|整组恢复]]':blocked?!install?'[[Block D|拦住 D]]':'[[Await routes|等待分配确认]]':conflict?'[[Duplicate draws|重复认领]]':cancel?'[[Keep A and B|原组继续]]':'[[Admit D|接纳 D]]';
 status(blocked?'—':all.length+' / '+batch.length,verdict,blocked&&known?null:valid);
 const counts=batch.map(v=>all.filter(x=>v===x).length);
 const rows=claims.map((s,i)=>[['A','B','D'][i],s.join('  ·  '),s.some(v=>counts[batch.indexOf(v)]>1)?'red':'blue']);
 const tested=valid?tot/all.length:'—';
 show(cap('[[Draw ID · claims per position|抽样位置 · 各位置的认领次数]]')+
 grid(6,batch.map((v,i)=>[v+'<small>'+(blocked?'—':'× '+counts[i])+'</small>',blocked?'':counts[i]===1?'green':'red']))+
 cap('[[Candidate assignments for step 42|第 42 步候选分配]]')+steps(rows.length?rows:[['[[No active assignment|本次分配未放行]]','—','orange']])+
 '<div class="rule"></div>'+steps([['[[Reference mean|连续训练参考均值]]','21 ÷ 6 = 3.5','blue'],
 ['[[Proposed gradient sum|候选梯度总和]]',blocked?'—':tot,conflict?'red':'blue'],
 ['[[Approved mean|放行的梯度均值]]',tested,valid?'green':'orange']]),
 !known?'[[Stop all groups. Recover the last trustworthy state, fence off stale work and replay any uncommitted steps.|先让各组停下来。从可信的提交点恢复，拦住旧版本的任务，补算尚未提交的步骤。]]':cancel?'[[Invalidate the proposed version. A and B keep their confirmed assignments, with three draws each.|取消候选版本。A 和 B 沿用确认过的分配，各拿三条样本。]]':!install?'[[D is missing the agreed state. Retry installation or cancel before activating any new routes.|D 还没有装好约定的状态。重新安装或取消本轮加入，再决定用哪份分配。]]':blocked?'[[D is ready, but the data workers have not confirmed the same group. Wait or cancel the proposed change.|D 准备好了，数据端还没确认同一份成员名单。继续等，或者取消这次变更。]]':conflict?'[[B and D both claim 17 and 18. Reject the batch before any update. Confirm the new partition or cancel this join.|B 和 D 都认领了 17 和 18。更新前要拦下这一批。确认新分配，或者取消本轮加入。]]':'[[The new routes and membership agree. Activate them together. Check the ordered inputs and the next update against a continuous run.|新成员和分配已对齐，可以一起启用。再跟连续训练核对输入顺序和下一次更新。]]');
}

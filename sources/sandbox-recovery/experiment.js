$('intro').textContent='[[The reply to request K is missing. Change the state of the workspace and the evidence at the review service independently. This simulation makes no network calls.|请求 K 的回执没到。分别改变沙箱状态和评审服务的记录，看两者各自影响哪个决定。这里仅做模拟，不调用外部服务。]]';
pick('box','[[Workspace|工作区]]',['[[Running, command still live|运行中，后台命令仍在]]','[[Paused, disk restored only|已暂停，仅能恢复磁盘]]','[[Destroyed|已销毁]]'],2);
pick('proof','[[Review service lookup|评审服务查询结果]]',['[[Receipt for K and B|查到 K 对应 B 的回执]]','[[Outcome unknown|结果未定]]','[[K belongs to a different patch|K 对应另一版补丁]]'],1);
check('dedup','[[Service guarantees deduplication for K now|服务端仍保证按 K 去重]]',true);
check('same','[[Original account, key and payload available|保留着原账号、编号和请求内容]]',true);
function run(){
 const b=read('box'),p=read('proof'),dedup=read('dedup'),same=read('same'),retry=p===1&&dedup&&same;
 const box=['[[Reconnect|重连]]','[[Check disk|核对磁盘]]','[[Rebuild|重建]]'][b];
 const decision=p===0?'[[Stop|结束]]':p===2?'[[Conflict|编号冲突]]':retry?'[[Retry K|原样重试 K]]':'[[Reconcile|人工核对]]';
 const why=['[[Connect by ID. After checking the PID, reattach to the running command.|按编号重连，核实进程号后接回正在运行的命令。]]','[[Verify files and restart only repeatable tests that lack a result. A disk cannot restore a live process by itself.|核对文件，只补跑结果缺失且能安全重复的测试。恢复磁盘无法自动找回进程。]]','[[Create a new sandbox and restore the exact saved version from external storage.|新建沙箱，从外部存储恢复原来的版本。]]'][b];
 status(box,decision,p===0?true:retry?null:false);
 show(steps([['[[Workspace|工作区]]',box,'blue'],['[[External evidence|外部证据]]',['K → B','K → ?','K → C'][p],p===0?'green':'orange'],['[[Submission|提交动作]]',decision,p===0?'green':retry?'blue':'orange']]),
 why+' '+(p===0?'[[The matching receipt confirms the write. Save it without resubmitting.|匹配的回执已经证明提交完成，保存即可。]]':
 p===2?'[[The key is bound to another payload. Resolve the conflict before any further write.|该编号已绑定其他内容，先查清冲突原因。]]':
 retry?'[[Retry only the original request, within a bounded retry budget. Confirmation still requires a matching receipt.|在重试额度内原样重发，仍要拿到匹配的回执才能确认完成。]]':
 '[[Do not generate another key. Reconcile against the review records before another write.|先核对评审记录。贸然换新编号可能重复提交。]]'));
}

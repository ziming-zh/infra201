$('intro').textContent='[[The old simulator uses 12 ms of computation and 18 ms of transfer. Refit it with overlapping timings from another machine, then test a new input. Both branches start together.|原模拟器用 12 毫秒计算和 18 毫秒传输。用另一台机器上并发时的计时重新校准，再换输入检验。两条分支同时开始。]]';
slider('compute','[[New compute time|新设备计算用时]]',4,30,15,' ms');
slider('copy','[[New transfer time|新设备传输用时]]',4,30,9,' ms');
slider('volume','[[Test transfer volume|测试传输量]]',1,4,2,'×');
slider('actual','[[Test step time observed|测试整步实测]]',4,125,20,' ms');
function run(){
 const c=read('compute'),t=read('copy'),v=read('volume'),obs=read('actual'),pred=Math.max(c,t*v),err=obs-pred,top=Math.max(c,t*v,obs);
 status((err>0?'+':'')+err+' ms','[[Observed − predicted|实测减预测]]',err===0);
 const line=(name,val,col)=>bar(name,val+' ms',[[val,'',col],[top-val,'','']]);
 show(steps([['[[Old calibration step|原设备校准样本]]','max(12, 18) = 18','blue'],['[[Refit on new device|新设备校准样本]]','max('+c+', '+t+') = '+Math.max(c,t),'green']])+
 cap('[[Test case · same compute, different bytes|测试样本 · 只改传输量]]')+line('[[Compute|计算]]',c,'blue')+line('[[Transfer|传输]] × '+v,t*v,'orange')+line('[[Observed step|实测整步]]',obs,'green'),
 '[[Prediction|预测]] = max('+c+', '+t+' × '+v+') = '+pred+' ms. '+(obs<c?'[[The observed time is shorter than the assumed computation. Recheck the timing window or the compute assumption.|实测比假设的计算时间还短。先核对计时范围和计算耗时假设。]]':err?'[[Check startup time and contention in the trace. Proportional transfer time is a hypothesis.|核对启动开销和并发争用。传输耗时与数据量成正比只是待检验的假设。]]':'[[The prediction fits this input. Check another size before reusing the rule.|这个输入对上了，还要换一个数据量继续检验。]]'));
}

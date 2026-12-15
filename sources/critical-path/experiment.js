$('intro').textContent='[[Can a simulator tuned on one machine predict the step on another? The old one assumes 12 ms of compute and 18 ms of transfer, starting together. Set the two times you measured on the new machine to refit it. Then scale the bytes for a test input and enter the step time you measured, to see whether the prediction holds.|原模拟器用 12 毫秒计算和 18 毫秒传输。用另一台机器上并发时的计时重新校准，再换输入检验。两条分支同时开始。]]';
slider('compute','[[Compute time on the new machine|新设备计算用时]]',4,30,15,' ms');
slider('copy','[[Transfer time on the new machine|新设备传输用时]]',4,30,9,' ms');
slider('volume','[[Bytes sent in the test|测试传输量]]',1,4,2,'×');
slider('actual','[[Step time measured in the test|测试整步实测]]',4,125,20,' ms');
function run(){
 const c=read('compute'),t=read('copy'),v=read('volume'),obs=read('actual'),pred=Math.max(c,t*v),err=obs-pred,top=Math.max(c,t*v,obs);
 status((err>0?'+':'')+err+' ms','[[Measured minus predicted|实测减预测]]',err===0);
 const line=(name,val,col)=>bar(name,val+' ms',[[val,'',col],[top-val,'','']]);
 show(steps([['[[Old machine|原设备校准样本]]','max(12, 18) = 18','blue'],['[[New machine, refitted|新设备校准样本]]','max('+c+', '+t+') = '+Math.max(c,t),'green']])+
 cap('[[Test input · same compute, scaled bytes|测试样本 · 只改传输量]]')+line('[[Compute|计算]]',c,'blue')+line('[[Transfer|传输]] × '+v,t*v,'orange')+line('[[Measured step|实测整步]]',obs,'green'),
 '[[Prediction|预测]] = max('+c+', '+t+' × '+v+') = '+pred+' ms. '+(obs<c?'[[The measured step is shorter than the compute alone, which can’t happen. Check the window you timed and the compute time you entered.|实测比假设的计算时间还短。先核对计时范围和计算耗时假设。]]':err?'[[The idea that transfer time grows with bytes is only a guess, so look in the trace for startup costs and contention before you trust it.|核对启动开销和并发争用。传输耗时与数据量成正比只是待检验的假设。]]':'[[The prediction matches this input. Try another size before you reuse the rule, because one match can be a coincidence.|这个输入对上了，还要换一个数据量继续检验。]]'));
}

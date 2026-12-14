$('intro').textContent='[[The baseline keeps 54 minutes of work at 100k tokens per minute. The faster loop saves at minute 24. Move the failure or change the restore time. Both use the same GPUs and batches.|原方案每分钟处理 10 万个 token，保留 54 分钟的进度。新方案在第 24 分钟保存一次。改变故障时刻和恢复用时，两套方案使用相同的 GPU 和 batch。]]';
slider('delay','[[Failure at minute|故障发生在第几分钟]]',24,40,32);
slider('restore','[[Restore time|恢复用时]]',0,20,12,' min');
slider('speed','[[Active throughput gain|运行时吞吐提升]]',0,50,20,'%');
const M=v=>(v/1000).toFixed(2)+'M';
function run(){
 const f=read('delay'),d=read('restore'),speed=100+read('speed'),roll=f-24,tail=60-f-d;
 const kept=24+tail,baseline=54*100,v=kept*speed,limit=60-baseline/speed;
 status(M(v)+' [[tokens/h|token / 小时]]',v===baseline?'[[Tied|两边持平]]':((v>baseline?'+':'')+((v/baseline-1)*100).toFixed(1)+'%'),v>=baseline);
 const label=n=>n>=4?n:'';
 show(bar('[[Baseline|原方案]]',M(baseline),[[6,6,'orange'],[54,54,'blue']])+
 bar('[[New loop · minutes|新方案 · 分钟]]',M(v),[[24,24,'green'],[roll,label(roll),'red'],[d,label(d),'orange'],[tail,label(tail),'green']])+
 cap('[[Green = kept, red = rolled back, orange = unavailable|绿色保留、红色回滚、橙色不可用]]')+
 steps([['[[Discarded updates|丢失的更新]]',roll+' min','red'],['[[Restart|恢复]]',d+' min','orange'],['[[Retained|有效训练]]',kept+' min × '+speed+'k','green']]),
 '[[Break-even loss per hour|每小时允许损失的时间]] = 60 − 5400 ÷ '+speed+' ≈ '+(+limit.toFixed(2))+' min. [[Actual loss|实际损失]] = '+roll+' + '+d+' = '+(roll+d)+' min. [[Count repeated work once. If quality per token changes, compare time to the same score.|重算的更新只记一次。如果同样多的 token 带来的效果不同，要比较达到同一分数各需多久。]]');
}

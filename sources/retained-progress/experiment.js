$('intro').textContent='[[Does the faster loop still come out ahead once a failure costs it work? The baseline keeps 54 minutes of training at 100 thousand tokens a minute. The faster loop saves a checkpoint at minute 24, and both use the same GPUs and batches. Move the failure, change how long the restore takes, and set how much faster the new loop runs, to see which loop keeps more tokens in the hour.|原方案每分钟处理 10 万个 token，保留 54 分钟的进度。新方案在第 24 分钟保存一次。改变故障时刻和恢复用时，两套方案使用相同的 GPU 和 batch。]]';
slider('delay','[[Failure at minute|故障发生在第几分钟]]',24,40,32);
slider('restore','[[Restore time|恢复用时]]',0,20,12,' min');
slider('speed','[[How much faster the new loop runs|运行时吞吐提升]]',0,50,20,'%');
const M=v=>(v/1000).toFixed(2)+'M';
function run(){
 const f=read('delay'),d=read('restore'),speed=100+read('speed'),roll=f-24,tail=60-f-d;
 const kept=24+tail,baseline=54*100,v=kept*speed,limit=60-baseline/speed;
 status(M(v)+' [[tokens per hour|token / 小时]]',v===baseline?'[[Tied|两边持平]]':((v>baseline?'+':'')+((v/baseline-1)*100).toFixed(1)+'%'),v>=baseline);
 const label=n=>n>=4?n:'';
 show(bar('[[Baseline|原方案]]',M(baseline),[[6,6,'orange'],[54,54,'blue']])+
 bar('[[New loop · minutes|新方案 · 分钟]]',M(v),[[24,24,'green'],[roll,label(roll),'red'],[d,label(d),'orange'],[tail,label(tail),'green']])+
 cap('[[Green is kept, red is rolled back, orange is time spent not training|绿色保留、红色回滚、橙色不可用]]')+
 steps([['[[Updates thrown away|丢失的更新]]',roll+' min','red'],['[[Restore|恢复]]',d+' min','orange'],['[[Kept|有效训练]]',kept+' min × '+speed+'k','green']]),
 '[[Time it can lose in the hour and still tie|每小时允许损失的时间]] = 60 − 5400 ÷ '+speed+' ≈ '+(+limit.toFixed(2))+' min. [[Time lost|实际损失]] = '+roll+' + '+d+' = '+(roll+d)+' min. [[Repeated work only counts once. If the two loops get different quality from the same tokens, compare how long each takes to reach the same score.|重算的更新只记一次。如果同样多的 token 带来的效果不同，要比较达到同一分数各需多久。]]');
}

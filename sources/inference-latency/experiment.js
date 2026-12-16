$('intro').textContent='[[Does the faster kernel get the first token to the user sooner, and when does it stop helping? Here 100 simulated requests are replayed on the old kernel and the new one. The kernel reads device memory at a fixed 1.8 TB/s, so its time follows its traffic, which is 36 GB before the change. Lower the new kernel’s traffic to speed it up, and lengthen the CPU work that runs beside it to see when a faster GPU stops helping. The other controls let the new version queue longer, slow its later tokens or break its output, to show what else a fair comparison has to check.|重放 100 条请求。带宽固定为 1.8 TB/s，先把 36 GB 的显存流量减半，再把并行的 CPU 工作调到 20 毫秒。什么时候 GPU 再快也帮不上忙？]]';
slider('bytes','[[New kernel’s memory traffic|新版显存读写量]]',9,36,18,' GB');
slider('cpu','[[CPU work beside it, in both runs|两版共同的 CPU 分支]]',0,30,12,' ms');
slider('extra','[[Extra queueing in the new run|新版额外排队时间]]',0,15,0,' ms');
slider('tpot','[[New P95 gap between later tokens|新版 P95 吐字间隔]]',8,18,12,' ms');
check('bad','[[New output is outside tolerance|输出误差超出容许范围]]');
function run(){
 const bytes=read('bytes'),cpu=read('cpu'),extra=read('extra'),tpot=read('tpot'),gpu=bytes/1.8;
 const queues=Array.from({length:100},(_,i)=>i===99?70:i<94?10:30);
 const replay=(g,delay)=>queues.map(q=>q+delay+50+Math.max(cpu,g)).sort((a,b)=>a-b);
 const old=replay(20,0),next=replay(gpu,extra),a=old[94],b=next[94],gain=a-b,fmt=v=>+v.toFixed(2),ms=v=>fmt(v)+' ms';
 const ok=gain>0&&tpot<=12&&!read('bad'),lim=Math.max(cpu,20);
 const reason=read('bad')?'[[Output check failed|输出未通过]]':tpot>12?'[[Later tokens got slower|后续 token 变慢]]':gain===0?'[[No change|持平]]':gain>0?'[[First token arrived sooner|首 token 提前]]':'[[First token arrived later|首 token 变慢]]';
 status(ms(a)+' → '+ms(b),reason,ok);
 const line=(name,v,c)=>bar(name,ms(v),[[v,'',c],[lim-v,'','']]);
 const stat=arr=>[arr[49],arr[94],arr[99]].map(fmt).join(' / ');
 show(cap('[[The reply waits for the longer of the two branches|并行分支 · 等较晚结束的一条]]')+
 line('GPU · [[before|优化前]]',20,'orange')+line('GPU · [[after|优化后]]',gpu,'green')+line('CPU',cpu,'blue')+
 cap('[[Client TTFT · P50 / P95 / max (ms)|客户端 TTFT · P50 / P95 / 最大值（毫秒）]]')+
 steps([['[[Before|优化前]]',stat(old),''],['[[After|优化后]]',stat(next),gain>0?'green':'orange'],
 ['[[P95 of each request’s mean token gap|每条请求平均吐字间隔的 P95]]','12 → '+ms(tpot),tpot<=12?'blue':'red']])+
 '<div class="rule"></div>',
 '[[At rank 95, TTFT|第 95 位的 TTFT]] = '+(30+extra)+' + 50 + max('+fmt(gpu)+', '+cpu+') = '+ms(b)+'. '+
 '[[The GPU saves|GPU 节省]] '+ms(20-gpu)+'[[. The CPU branch hides|，并行重叠抵消]] '+ms(20-gpu-(Math.max(20,cpu)-Math.max(gpu,cpu)))+
 '[[. Extra queueing costs|，额外排队占用]] '+ms(extra)+'. '+
 '[[The change passes only if P95 TTFT drops, the P95 gap doesn’t grow and the outputs still match. None of this says anything about throughput, which needs its own load test.|本例要求首 token 的 P95 下降、后续间隔的 P95 不增加，且输出合格。吞吐量另行压测。]]');
}
// The CSV exposes every synthetic row used by the example, with a shared ±1 ms queue offset by round.
const download=document.createElement('button');
download.type='button';
download.style.cssText='margin:12px 0 0 6px';
download.textContent='[[Export simulated CSV|导出模拟 CSV]] ↓';
document.querySelector('form').append(download);
download.addEventListener('click',()=>{
 const rows=['simulated,round,request_id,variant,queue_ms,other_ms,gpu_ms,cpu_ms,dram_GB,ttft_ms,tpot_ms,output_in_tolerance'];
 const cpu=read('cpu');
 for(let j=0;j<3;j++)for(let i=0;i<100;i++)for(let alt of [0,1]){
  const q=(i===99?70:i<94?10:30)+j-1+(alt?read('extra'):0);
  const gb=alt?read('bytes'):36,g=gb/1.8;
  rows.push([1,j+1,i+1,alt?'after':'before',q,50,+g.toFixed(6),cpu,gb,+(q+50+Math.max(g,cpu)).toFixed(6),alt?read('tpot'):12,+(!alt||!read('bad'))].join(','));
 }
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));a.download='simulated-inference-latency.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
const notes=document.createElement('details');
notes.style.cssText='line-height:1.7;border-top:1px solid var(--line-2);margin-top:24px;padding-top:14px';
notes.innerHTML='<summary style="font-weight:670;cursor:pointer">[[How to check these numbers|如何复核这些数字]]</summary><ol>'+
'<li>[[The panel shows the middle of three runs. In it, the first 94 requests queue for 10 ms, the next 5 for 30 ms and the last one for 70 ms. The other two runs shift every queue time 1 ms down or up, the same way for both versions.|面板显示三轮里的第二轮。前 94 条请求、接下来 5 条和最后 1 条分别排队 10、30、70 毫秒。第一轮统一少等 1 毫秒，第三轮统一多等 1 毫秒。]]</li>'+
'<li>[[To find P95 in the exported CSV, group the rows by round and variant, sort ttft_ms within each group and take the 95th value. Do the same for tpot_ms, each request’s mean gap. Don’t add up the percentiles of separate stages, because different requests can be the slow ones at each stage.|导出的 CSV 按 round 和 variant 分组，组内按 ttft_ms 升序排列，取第 95 个值。对每条请求的平均吐字间隔 tpot_ms 再做一遍。各阶段的 P95 不能直接相加。]]</li>'+
'<li>[[In a real replay, hold everything fixed except the kernel, from the hardware, model and precision to the concurrency, arrival times and lengths. Warm up first, alternate which version runs first, and report how much the runs vary, with failures counted on their own. A profiler slows the service down, so compare client times from runs without it, and look at slow requests by ID in a separate traced run.|换成实测时，固定硬件、模型、精度、并发策略、到达时间和输入输出长度。预热后交替安排两版的执行顺序，报告轮次波动和失败数。客户端计时阶段关闭分析器，另采时间线按请求 ID 追踪慢样本。]]</li></ol>';
document.querySelector('main').append(notes);

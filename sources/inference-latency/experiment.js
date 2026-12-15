$('intro').textContent='[[Replay 100 requests. At a fixed 1.8 TB/s, halve the 36 GB of traffic. Then set the parallel CPU work to 20 ms. When does a faster GPU stop helping?|重放 100 条请求。带宽固定为 1.8 TB/s，先把 36 GB 的显存流量减半，再把并行的 CPU 工作调到 20 毫秒。什么时候 GPU 再快也帮不上忙？]]';
slider('bytes','[[New device traffic|新版显存读写量]]',9,36,18,' GB');
slider('cpu','[[CPU branch in both runs|两版共同的 CPU 分支]]',0,30,12,' ms');
slider('extra','[[Extra queueing in new run|新版额外排队时间]]',0,15,0,' ms');
slider('tpot','[[New P95 token gap|新版 P95 吐字间隔]]',8,18,12,' ms');
check('bad','[[Output exceeds tolerance|输出误差超出容许范围]]');
function run(){
 const bytes=read('bytes'),cpu=read('cpu'),extra=read('extra'),tpot=read('tpot'),gpu=bytes/1.8;
 const queues=Array.from({length:100},(_,i)=>i===99?70:i<94?10:30);
 const replay=(g,delay)=>queues.map(q=>q+delay+50+Math.max(cpu,g)).sort((a,b)=>a-b);
 const old=replay(20,0),next=replay(gpu,extra),a=old[94],b=next[94],gain=a-b,fmt=v=>+v.toFixed(2),ms=v=>fmt(v)+' ms';
 const ok=gain>0&&tpot<=12&&!read('bad'),lim=Math.max(cpu,20);
 const reason=read('bad')?'[[Output check failed|输出未通过]]':tpot>12?'[[Later tokens regressed|后续 token 变慢]]':gain===0?'[[No change|持平]]':gain>0?'[[First token arrived sooner|首 token 提前]]':'[[First token arrived later|首 token 变慢]]';
 status(ms(a)+' → '+ms(b),reason,ok);
 const line=(name,v,c)=>bar(name,ms(v),[[v,'',c],[lim-v,'','']]);
 const stat=arr=>[arr[49],arr[94],arr[99]].map(fmt).join(' / ');
 show(cap('[[Parallel branches · wait for the longer one|并行分支 · 等较晚结束的一条]]')+
 line('GPU · [[before|优化前]]',20,'orange')+line('GPU · [[after|优化后]]',gpu,'green')+line('CPU',cpu,'blue')+
 cap('[[Client TTFT · P50 / P95 / max (ms)|客户端 TTFT · P50 / P95 / 最大值（毫秒）]]')+
 steps([['[[Before|优化前]]',stat(old),''],['[[After|优化后]]',stat(next),gain>0?'green':'orange'],
 ['[[P95 per-request token gap|每条请求平均吐字间隔的 P95]]','12 → '+ms(tpot),tpot<=12?'blue':'red']])+
 '<div class="rule"></div>',
 '[[At rank 95, TTFT|第 95 位的 TTFT]] = '+(30+extra)+' + 50 + max('+fmt(gpu)+', '+cpu+') = '+ms(b)+'. '+
 '[[The GPU saves|GPU 节省]] '+ms(20-gpu)+'[[. Overlap hides|，并行重叠抵消]] '+ms(20-gpu-(Math.max(20,cpu)-Math.max(gpu,cpu)))+
 '[[. Extra queueing costs|，额外排队占用]] '+ms(extra)+'. '+
 '[[A pass requires a lower P95 TTFT, no increase in the P95 gap and matching outputs. A throughput claim needs a separate load test.|本例要求首 token 的 P95 下降、后续间隔的 P95 不增加，且输出合格。吞吐量另行压测。]]');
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
notes.innerHTML='<summary style="font-weight:670;cursor:pointer">[[How to verify the numbers|如何复核这些数字]]</summary><ol>'+
'<li>[[The panel shows the middle run of three. Queue times for the first 94 requests, the next 5 and the last one are 10, 30 and 70 ms. The other runs shift queueing by −1 or +1 ms for both versions.|面板显示三轮里的第二轮。前 94 条请求、接下来 5 条和最后 1 条分别排队 10、30、70 毫秒。第一轮统一少等 1 毫秒，第三轮统一多等 1 毫秒。]]</li>'+
'<li>[[In the exported CSV, group by round and variant. Sort ttft_ms within each group. The 95th value is the P95. Do the same for tpot_ms, the mean gap per request. Avoid adding percentiles of different stages.|导出的 CSV 按 round 和 variant 分组，组内按 ttft_ms 升序排列，取第 95 个值。对每条请求的平均吐字间隔 tpot_ms 再做一遍。各阶段的 P95 不能直接相加。]]</li>'+
'<li>[[For a real replay, pin hardware, model, precision, concurrency, arrivals, input and output lengths. Warm up first, alternate the run order, report run-to-run spread and count failures separately. Compare unprofiled client times and inspect slow requests by ID in a separate trace.|换成实测时，固定硬件、模型、精度、并发策略、到达时间和输入输出长度。预热后交替安排两版的执行顺序，报告轮次波动和失败数。客户端计时阶段关闭分析器，另采时间线按请求 ID 追踪慢样本。]]</li></ol>';
document.querySelector('main').append(notes);

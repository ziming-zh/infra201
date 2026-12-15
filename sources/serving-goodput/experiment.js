$('intro').textContent='[[How many good replies did 8 credits buy? In one simulated window, 20 requests finish in 10 seconds for 8 credits. Each one waits out the queue delay, then needs 100 ms more for its first token, plus 15 ms for every request before it, up to 385 ms. Every fifth reply averages 65 ms between later tokens, and the rest average 40. Move the queue delay and the allowed gap to see how many replies meet both targets and what each good one costs. The last two controls are a separate check of how many requests fit in 12 KV blocks at once.|10 秒完成 20 条请求，花费 8 个计费单位。首字时间等于排队加上 100 至 385 毫秒，逐条递增 15 毫秒。每五条中有一条后续平均耗时 65 毫秒，其他为 40 毫秒。]]';
slider('delay','[[Queue delay|排队时间]]',0,460,240,' ms',10);
slider('later','[[Allowed gap between later tokens|后续每个 token 平均上限]]',35,70,50,' ms',5);
pick('length','[[KV blocks per request|每条请求预留的 KV 块]]',['[[Short · 3 blocks|短输入 · 3 块]]','[[Long · 6 blocks|长输入 · 6 块]]']);
slider('limit','[[Batch size limit|组批上限]]',1,8,4);
function run(){
 const q=read('delay'),t=read('later'),b=read('length')?6:3,lim=read('limit'),n=Math.min(lim,Math.floor(12/b));
 const replies=Array.from({length:20},(_,i)=>[100+15*i+q<=500,((i+1)%5===0?65:40)<=t]);
 const ok=replies.filter(([x,y])=>x&&y).length,cost=ok?(8/ok).toFixed(2):'[[nothing passed|无法计算]]';
 status((ok/10).toFixed(1)+' [[good replies/s|条 / 秒]]','[[Cost per good reply|每条达标成本]] · '+cost,ok>0);
 const a=replies.filter(v=>v[0]).length,s=replies.filter(v=>v[1]).length;
 show(cap('[[First ≤ 500 ms|首字 ≤ 500 毫秒]] · '+a+' / 20　 [[Later ≤ |后续 ≤ ]]'+t+' ms · '+s+' / 20')+
 grid(10,replies.map(([x,y],i)=>['#'+(i+1)+'<small>'+(x?'✓':'×')+' '+(y?'✓':'×')+'</small>',x&&y?'green':'orange']))+
 cap('[[The left mark is the first token, the right one the later tokens|左边看首字，右边看后续生成]]')+
 '<div class="rule"></div>'+bar('[[Capacity check · 12 KV blocks|容量推演 · 12 个 KV 块]]',n+' [[active|条并行]]',[...Array.from({length:n},(_,i)=>[b,'#'+(i+1),i%2?'green':'blue']),[12-n*b,'','']]),
 '[[Good replies|达标数]] = '+ok+' / 20. '+(ok?'8 ÷ '+ok+' ≈ '+cost+'. ':'[[No reply meets both targets, so there’s no cost per good reply. |没有达标请求，算不出单位成本。]]')+
 '[[At most |最多同时处理 ]]'+n+' [[requests fit at once. Capacity alone doesn’t tell you how long the rest wait, so replay the arrivals to measure the queue.|条。容量和延迟是两项独立检查，改变容量后需要重放到达流量，才能量出新的排队时间。]]');
}

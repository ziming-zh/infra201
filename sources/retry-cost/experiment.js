$('intro').textContent='[[Is a retry worth what it costs? Six requests arrive together, and every attempt that starts is billed one credit, even one the client gives up on. When a first attempt runs past the timeout, the client retries once on the old release, which queues for 20 ms and computes for 50, while the first attempt keeps running. Move the sliders to see how many requests finish in time, and what you pay for them.|一个窗口内有六条请求。每次尝试一启动就收一个单位。模型计算用时 50 毫秒，旧版排队 20 毫秒。首次尝试超过时限，客户端就向旧版重试一次，丢弃迟到的结果。原来的计算仍会跑完。]]';
slider('fresh','[[Requests that start on the new release|首次走新版的请求数]]',0,6,3);
slider('queue','[[Queue wait on the new release|新版排队]]',0,150,80,' ms',5);
slider('timeout','[[Timeout for the first attempt|首次尝试超时线]]',70,220,100,' ms',5);
slider('deadline','[[How long a user will wait|用户等待上限]]',50,300,150,' ms',5);
check('back','[[Route all new traffic to the old release|把后续流量全部切回旧版]]');
function run(){
 const fresh=read('back')?0:read('fresh'),queue=read('queue'),timeout=read('timeout'),limit=read('deadline');
 const rows=Array.from('ABCDEF',(name,i)=>{
   const test=i>=6-fresh, first=(test?queue:20)+50, retry=first>timeout, time=retry?timeout+70:first;
   return {name,test,first,time,retry,ok:time<=limit};
 });
 const retries=rows.filter(r=>r.retry).length,cost=6+retries,pass=rows.filter(r=>r.ok).length,focus=rows.find(r=>r.test)||rows[0];
 const width=Math.max(220,focus.first,focus.time,limit);
 status(cost+' ÷ 6 = '+(cost/6).toFixed(2),'[[Credits per reply|每条回答成本]]',!retries);
 let view=cap('[[How long the client waits for each request, in ms · ↻ marks a retry|每条请求的等待时间 · 毫秒 · ↻ 重试]]')+grid(6,rows.map(v=>[v.name+(v.retry?' ↻':'')+'<small>'+v.time+'</small>',v.ok?'green':'orange']));
 const q=focus.first-50;
 view+=bar(focus.name+' · '+(focus.test?'[[New release|新版]]':'[[Old release|旧版]]'),focus.first+' ms',[[q,q>=30?q:'','orange'],[50,50,'blue'],[width-focus.first,'','']]);
 if(focus.retry)view+=bar(focus.name+' · [[Retry|重试]]',focus.time+' ms',[[timeout,'+'+timeout,''],[20,'','orange'],[50,50,'green'],[width-focus.time,'','']]);
 view+=cap('[[Orange is time in the queue, blue the first attempt’s compute, green the retry’s compute|橙色为排队，蓝色为首次计算，绿色为重试计算]]')+steps([
   ['[[Attempts billed|收费尝试]]','6 + '+retries+' = '+cost,'blue'],
   ['[[On time|按时回答]]',pass+' / 6',pass===6?'green':'orange'],
   ['[[Cost per timely reply|每条按时回答成本]]',pass?cost+' ÷ '+pass+' ≈ '+(cost/pass).toFixed(2):'[[No timely replies|无定义]]',pass?'blue':'red']
 ]);
 show(view,(focus.retry?'[[Overlap for |重叠时长 · ]]'+focus.name+' = '+Math.min(focus.first-timeout,70)+' ms. ':'[[The request shown doesn’t time out. |选中的这条请求没有触发重试。]]')+'[[A reply counts as timely only if it arrives within the user’s limit. Raising the client’s timeout can make the retries go away, but the queue stays slow.|只有在用户等待上限内返回才算按时。放宽超时线可以减少重试，排队问题却可能依旧存在。]]');
}

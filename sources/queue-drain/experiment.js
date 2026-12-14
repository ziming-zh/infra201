$('intro').textContent='[[Three permanent workers and two temporary workers each handle four identical tasks per second. When the temporary pair leaves, admission stays at 16 per second until the controller reacts. Simulate four more seconds after its reaction. Work outside the gate stays queued upstream unless you explicitly reject it.|三台常驻机器，另借两台临时机器，每台每秒处理四个等长任务。临时机器撤走后，控制器反应过来之前，每秒仍放进 16 个。接着模拟调整后的四秒。没能放行的任务默认留在上游，也可以改成直接拒绝。]]';
slider('lag','[[Feedback delay|反馈延迟]]',0,8,4,' s');
slider('gate','[[Admission limit after correction|调整后每秒最多放行]]',0,20,8,' / s');
slider('extra','[[New permanent workers after correction|调整时补入的常驻机器]]',0,3,0);
check('reject','[[Reject excess arrivals instead of deferring|超出准入量直接拒绝]]');
function run(){
 const lag=read('lag'),limit=read('gate'),added=read('extra'),reject=read('reject');
 const rate=16,initial=12,capacity=initial+4*added,period=4,start=lag*(rate-initial);
 let inside=start,up=0,lost=0,done=0;const values=[start],outside=[0];
 for(let i=0;i<period;i++){
  const incoming=rate+up,admitted=Math.min(limit,incoming),leaving=Math.min(capacity,inside+admitted);
  inside+=admitted-leaving;done+=leaving;
  if(reject){lost+=incoming-admitted;up=0}else up=incoming-admitted;
  values.push(inside);outside.push(up);
 }
 const total=start+rate*period,all=inside+up,spare=capacity-rate;
 const recovery=all===0?'0 s':spare>0?Math.ceil(all/spare)+' s':'[[No spare capacity|没有余量]]';
 const strip=(text,a,color)=>cap(text)+grid(a.length,a.map((v,i)=>[v+'<small>+'+i+' s</small>',v?color:'green']));
 status(inside+' + '+up+' = '+all,'[[Still waiting|仍在等待]]',lost?false:all?null:true);
 show(strip('[[Inside · after the response|入口内 · 从调整时刻计时]]',values,'blue')+strip('[[Upstream|入口外]]',outside,'orange')+
 steps([['[[Available per second|每秒处理能力]]',''+capacity,'blue'],['[[Completed|完成]]',''+done,'green'],['[[Rejected|拒绝]]',''+lost,lost?'red':'blue'],['[[Input + backlog|新增与原积压]]',total+' = '+done+' + '+all+' + '+lost,'blue'],['[[Drain with gate fully open|完全放开后清空所需时间]]',recovery,all&&spare<=0?'orange':'green']]),
 (lost?'[[Rejected tasks left the system without service. |被拒绝的任务离开了系统，没有得到服务。]]':inside===0&&up?'[[The local queue has emptied, but deferred tasks are waiting outside. |本地队列已经清空，推迟的任务还在入口外等待。]]':inside===start&&inside?'[[The queue length has not changed. New work fills every slot that opens up. |本地积压没变。每腾出一个位置就有新任务补进来。]]':'[[Track waiting work on both sides of the gate. |两侧的等待量都要统计。]]')+
 '[[The last estimate assumes unrestricted admission of stored work, no further rejection and 16 new tasks per second.|最后一项假设放开限流，允许积压回流，不再拒绝，每秒持续新增 16 个任务。]]');
}

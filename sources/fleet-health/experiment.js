$('intro').textContent='[[After exchanging workloads, node D is still slow. Replay one reference input on comparable machines. The peer medians are 100, 98 and 102 ms. Test an example rule for draining D and a stricter one for returning it to service.|交换任务后，节点 D 依然偏慢。用相同输入对照同类机器，三台参照机器各自的耗时中位数为 100、98、102 毫秒。试试不同测量结果会怎样影响暂停派活和恢复准入。]]';
pick('runs','[[D · initial samples in ms|D · 初测耗时，毫秒]]',['148 / 150 / 152','148 / 100 / 152','120 / 120 / 120']);
pick('again','[[D · retest times in ms|D · 复测耗时，毫秒]]',['102 / 104 / 103','102 / 112 / 103','110 / 110 / 110']);
check('counter','[[One new throttling event on retest|复测时新增一次降频事件]]');
slider('minutes','[[Minutes fully out of rotation|完全停用时长]]',0,120,45,' min',5);
function run(){
 const peer=[100,98,102].sort((a,b)=>a-b)[1],slow=peer*120/100,good=peer*110/100;
 const samples=[[148,150,152],[148,100,152],[120,120,120]][read('runs')];
 const after=[[102,104,103],[102,112,103],[110,110,110]][read('again')];
 const events=read('counter')?[0,1,0]:[0,0,0],drain=samples.every(x=>x>slow);
 const back=after.every((v,i)=>v<=good&&!events[i]);
 const minutes=drain?read('minutes'):0,lost=minutes*8/60;
 for(const id of ['again','counter','minutes'])$(id).disabled=!drain;
 status((+lost.toFixed(2))+' [[GPU-hours|GPU 小时]]',!drain?'[[Keep observing|继续观测]]':back?'[[Readmit|允许重新加入]]':'[[Keep isolated|继续隔离]]',!drain?null:back);
 const rows=grid(3,samples.map((v,i)=>[v+' ms<small>Δ +'+[2,1,3][i]+'</small>',v>slow?'orange':'blue']));
 const second=drain?cap('[[Return · three runs ≤ 110 ms and no new events|重新准入 · 连续三次 ≤ 110 毫秒且事件增量为零]]')+
 grid(3,after.map((v,i)=>[v+' ms<small>Δ +'+events[i]+'</small>',v<=good&&!events[i]?'green':'red'])):'';
 show(cap('[[Peer median|同类机器中位数]] · '+peer+' ms')+cap('[[Pause assignments · three runs > 120 ms|暂停派活 · 连续三次 > 120 毫秒]]')+rows+second+
 steps([['[[Unavailable capacity|停用容量]]','8 × '+minutes+' ÷ 60','blue']]),
 (drain?'[[Pause new assignments and let active jobs finish. Count only the time fully offline. |暂停新任务，等已有任务结束。容量损失只算完全停用的时段。]]':'[[The sample rule has not fired. Collect more evidence and investigate the counter changes. |尚未满足本例的隔离条件，继续采样并检查计数器变化。]]')+
 '[[Δ is the change in throttling events. These thresholds are illustrative, and the symptom alone cannot identify the cause.|Δ 表示降频事件增量。门槛是教学假设，仅凭变慢不能判断根因。]]');
}

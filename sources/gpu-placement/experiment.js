$('intro').textContent='[[Four workers must start together in one rack. Eight GPUs are idle. Advance the clock through a quota increase, a change in placement and a health check, or change one condition yourself.|四个进程要在同一机架一起启动，集群有八张空闲卡。拨动时间，观察配额、空闲位置和健康检查怎样影响分配，也可以单独改变一个条件。]]';
pick('time','[[Snapshot|调度时刻]]',['[[0 min · submitted|第 0 分钟 · 提交]]','[[2 min · quota|第 2 分钟 · 配额增加]]','[[5 min · slots move|第 5 分钟 · 位置改变]]','[[7 min · retest|第 7 分钟 · 复测]]'],2);
check('quota','[[Grant quota for four immediately|立即给足四张卡的配额]]');
check('layout','[[Keep idle GPUs split 3 / 3 / 2|让空闲卡始终分布为 3 / 3 / 2]]');
check('health','[[Keep one idle GPU in A unavailable|让 A 架的一张空闲卡一直不可用]]');
function run(){
 function snapshot(k){
  const n=k<2||read('layout')?[3,3,2]:[4,2,2],quota=k||read('quota')?4:2,offline=read('health')||k===2,good=n.map((v,i)=>v-(offline&&!i?1:0));
  return {n,quota,offline,good,why:quota<4?'[[Quota|配额不足]]':Math.max(...n)<4?'[[Placement|位置分散]]':Math.max(...good)<4?'[[Health|设备未通过检查]]':''};
 }
 const x=snapshot(read('time')),schedule=[0,1,2,3].map(snapshot),first=schedule.findIndex(o=>!o.why),start=[0,2,5,7][first];
 status(x.why?'[[Waiting|仍需等待]]':'[[Fits in rack A|A 架可放下整组]]',x.why||'[[4 healthy GPUs|4 张健康卡]]',!x.why);
 let g=cap('[[Idle · 8　Quota · |空闲 8 张　配额 ]]'+x.quota+'　 [[Healthy · |健康 ]]'+x.good.reduce((a,b)=>a+b));
 g+=x.n.map((v,i)=>grid(5,[[String.fromCharCode(65+i)+' · '+x.good[i],'blue'],...Array.from({length:4},(_,j)=>j<x.good[i]?['✓','green']:j<v?['×','red']:['—',''])])).join('');
 g+=cap('[[✓ healthy idle　× unavailable　— no free slot|✓ 健康空闲　× 不可用　— 无空位]]');
 show(g,first<0?'[[No snapshot allows placement. Do not assign a start time from the idle count.|这些时刻都凑不齐整组，不能根据空闲卡总数推算启动时刻。]]':
 '[[Earliest placement in this sequence · minute |整条时间线最早分配在第 ]]'+start+'[[. Add 1 minute of startup and 2 of training. First update at minute | 分钟。启动 1 分钟，训练 2 分钟，第一次更新在第 ]]'+(start+3)+'[[. The job holds 4 GPUs for 3 minutes, or 12 GPU-minutes. Fleet idle cost is separate.| 分钟完成。作业占用 4 张卡共 3 分钟，合计 12 个 GPU 分钟。集群空置成本另算。]]');
}

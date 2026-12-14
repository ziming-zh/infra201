$('intro').textContent='[[Filter three fictional tuning candidates by local memory per work-group. Then compare only the configurations that produce the reference output. Measured times here are invented.|给三种候选配置做筛选。先检查每个工作组的局部内存用量，再比较能算对的配置。这里的计时都是虚构的。]]';
slider('cap','[[Local memory limit|局部内存上限]]',40,128,64,' KB',8);
slider('scratch','[[Additional scratch space|额外临时空间]]',0,24,0,' KB',4);
check('valid','[[Half-width tile passes reference check|半宽分块通过数值校验]]',true);
slider('time','[[Half-width timing|半宽分块用时]]',4,14,9,' μs');
function run(){
 const limit=read('cap'),scratch=read('scratch'),items=[[3,32,6,true],[2,32,8,true],[3,16,read('time'),read('valid')]].map(([n,w,t,ok],i)=>({id:'ABC'[i],n,w,t,ok,used:n*w+scratch}));
 const pass=items.filter(a=>a.used<=limit&&a.ok).sort((a,b)=>a.t-b.t),best=pass[0];
 status(best?pass.filter(a=>a.t===best.t).map(a=>a.id).join(' + ')+' · '+best.t+' μs':'—',best?'[[Fastest valid|合格项中最快]]':'[[No valid choice|没有合格项]]',!!best);
 show(steps(items.map(a=>[a.id+'　'+a.n+' × '+a.w+' + '+scratch+' = '+a.used+' KB',a.used>limit?'[[Too large|超限]]':!a.ok?'[[Mismatch|不符]]':a.t+' μs',a.used>limit||!a.ok?'orange':a.t===best.t?'green':'blue']))+
 cap('[[Local memory used and free|已用和剩余局部内存]]')+items.map(a=>bar(a.id,a.used+' / '+limit+' KB',[[Math.min(a.used,limit),'','blue'],[Math.max(0,limit-a.used),'',''],[Math.max(0,a.used-limit),'','red']])).join(''),
 '[[A and B use full tiles. C halves the reduction depth. The memory limit only filters candidates. You still need to check other launch limits and measure on the target shape.|A、B 使用完整分块，C 把归约维度减半。内存检查只是第一关，还要确认其他启动限制，并按实际形状计时。]]');
}

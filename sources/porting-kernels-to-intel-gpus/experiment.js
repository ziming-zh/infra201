$('intro').textContent='[[Which tuning candidate is worth timing on this GPU? Three made-up configurations need different amounts of local memory per work-group, and only one that fits and matches the reference output is worth timing at all. Move the memory limit and the scratch space to see which ones still fit, then flip the reference check or change C’s time to see which valid candidate is fastest. The times are invented.|给三种候选配置做筛选。先检查每个工作组的局部内存用量，再比较能算对的配置。这里的计时都是虚构的。]]';
slider('cap','[[Local memory limit|局部内存上限]]',40,128,64,' KB',8);
slider('scratch','[[Extra scratch space per work-group|额外临时空间]]',0,24,0,' KB',4);
check('valid','[[C’s half-width tiles match the reference|半宽分块通过数值校验]]',true);
slider('time','[[C’s time with half-width tiles|半宽分块用时]]',4,14,9,' μs');
function run(){
 const limit=read('cap'),scratch=read('scratch'),items=[[3,32,6,true],[2,32,8,true],[3,16,read('time'),read('valid')]].map(([n,w,t,ok],i)=>({id:'ABC'[i],n,w,t,ok,used:n*w+scratch}));
 const pass=items.filter(a=>a.used<=limit&&a.ok).sort((a,b)=>a.t-b.t),best=pass[0];
 status(best?pass.filter(a=>a.t===best.t).map(a=>a.id).join(' + ')+' · '+best.t+' μs':'—',best?'[[Fastest that fits and matches|合格项中最快]]':'[[No candidate fits and matches|没有合格项]]',!!best);
 show(steps(items.map(a=>[a.id+'　'+a.n+' × '+a.w+' + '+scratch+' = '+a.used+' KB',a.used>limit?'[[Too large|超限]]':!a.ok?'[[Wrong output|不符]]':a.t+' μs',a.used>limit||!a.ok?'orange':a.t===best.t?'green':'blue']))+
 cap('[[Local memory used and free|已用和剩余局部内存]]')+items.map(a=>bar(a.id,a.used+' / '+limit+' KB',[[Math.min(a.used,limit),'','blue'],[Math.max(0,limit-a.used),'',''],[Math.max(0,a.used-limit),'','red']])).join(''),
 '[[A and B use full tiles, while C halves them along the reduction dimension. Fitting in memory only gets a candidate onto the list, so it still has to pass the other launch limits and be timed on the shape you’ll actually run.|A、B 使用完整分块，C 把归约维度减半。内存检查只是第一关，还要确认其他启动限制，并按实际形状计时。]]');
}

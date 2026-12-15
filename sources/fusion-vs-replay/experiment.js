$('intro').textContent='[[Replay keeps three kernels. Fusion replaces them with one. Vary the host delay and reuse count to find which path recovers its setup cost first.|图重放保留 3 个 kernel，融合将它们合为 1 个。改变下发开销和复用次数，找出两种方案各自何时能收回准备成本。]]';
slider('launch','[[Exposed cost per launch|每次下发的可见开销]]',0,10,3,' μs');
slider('runs','[[Calls at this shape|同一形状调用次数]]',1,100,20);
slider('pad','[[Padding per graph replay|每次图重放的填充开销]]',0,12,0,' μs');
slider('fused','[[Fused GPU time|融合后 GPU 执行时间]]',4,20,6,' μs');
check('cold','[[Include one-time setup costs|计入一次性准备成本]]',true);
function run(){
 const c=read('launch'),r=read('runs'),pad=read('pad'),f=read('fused'),cold=read('cold');
 const per=[3*(4+c),c+12+pad,c+f],setup=cold?[0,60,240]:[0,0,0],times=per.map((t,i)=>t*r+setup[i]);
 const win=Math.min(...times),max=Math.max(...times),names=['Eager','CUDA Graph','[[Fusion|融合]]'];
 const first=i=>per[i]<per[0]?Math.floor(setup[i]/(per[0]-per[i]))+1:'—';
 status(win+' μs',names.filter((_,i)=>times[i]===win).join(' = '),true);
 show(cap('[[Total = setup + calls × steady-state time|总耗时 = 准备时间 + 次数 × 稳态耗时]]')+
 times.map((v,i)=>bar(names[i],setup[i]+' + '+r+' × '+per[i]+' = '+v+' μs',[[setup[i],'','orange'],[v-setup[i],'',win===v?'green':'blue'],[max-v,'','']])).join('')+
 cap('[[First call count beating eager · dash means never|累计耗时首次低于 eager 的次数 · 横线表示无法胜出]]')+
 grid(2,[['CUDA Graph · '+first(1),'blue'],[names[2]+' · '+first(2),'blue']]),
 '[[Each original kernel takes 4 μs. Graph setup costs 60 μs and compilation costs 240 μs here. We compare each method separately. Include extra copies and validate masks for real inputs.|原始 kernel 各用 4 微秒。此处假设建图用 60 微秒，编译用 240 微秒，两种优化分别和原方案比较。实际还要计入额外拷贝，并检查有效位置的掩码。]]');
}

$('intro').textContent='[[Which pays off sooner, replaying the three kernels as a graph or fusing them into one? Both take time to set up, so each wins only once it has run often enough. Move the launch cost and the number of calls to see when each gets ahead of eager execution, and add padding or a slower fused kernel to see how far that pushes the point back.|图重放保留 3 个 kernel，融合将它们合为 1 个。改变下发开销和复用次数，找出两种方案各自何时能收回准备成本。]]';
slider('launch','[[Launch cost the GPU waits for|每次下发的可见开销]]',0,10,3,' μs');
slider('runs','[[Calls at this shape|同一形状调用次数]]',1,100,20);
slider('pad','[[Padding cost per replay|每次图重放的填充开销]]',0,12,0,' μs');
slider('fused','[[Fused kernel’s GPU time|融合后 GPU 执行时间]]',4,20,6,' μs');
check('cold','[[Include one-time setup costs|计入一次性准备成本]]',true);
function run(){
 const c=read('launch'),r=read('runs'),pad=read('pad'),f=read('fused'),cold=read('cold');
 const per=[3*(4+c),c+12+pad,c+f],setup=cold?[0,60,240]:[0,0,0],times=per.map((t,i)=>t*r+setup[i]);
 const win=Math.min(...times),max=Math.max(...times),names=['Eager','CUDA Graph','[[Fusion|融合]]'];
 const first=i=>per[i]<per[0]?Math.floor(setup[i]/(per[0]-per[i]))+1:'—';
 status(win+' μs',names.filter((_,i)=>times[i]===win).join(' = '),true);
 show(cap('[[Total = setup + calls × steady-state time|总耗时 = 准备时间 + 次数 × 稳态耗时]]')+
 times.map((v,i)=>bar(names[i],setup[i]+' + '+r+' × '+per[i]+' = '+v+' μs',[[setup[i],'','orange'],[v-setup[i],'',win===v?'green':'blue'],[max-v,'','']])).join('')+
 cap('[[Calls until it beats eager · a dash means never|累计耗时首次低于 eager 的次数 · 横线表示无法胜出]]')+
 grid(2,[['CUDA Graph · '+first(1),'blue'],[names[2]+' · '+first(2),'blue']]),
 '[[Each original kernel takes 4 μs. Here capturing the graph costs 60 μs and compiling the fused kernel 240 μs, and each is compared with eager on its own. With real inputs, also count the extra copies and check the masks.|原始 kernel 各用 4 微秒。此处假设建图用 60 微秒，编译用 240 微秒，两种优化分别和原方案比较。实际还要计入额外拷贝，并检查有效位置的掩码。]]');
}

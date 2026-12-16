$('intro').textContent='[[Should you run eagerly, capture one padded graph, or capture one graph per length? Each round runs three batches, of 64, 96 and 128 tokens. Run eagerly, a batch costs 4 ms plus 1 ms for every 32 tokens. Replayed, it costs 2 ms plus the same, and the shared graph pads every batch to 128. Change the number of rounds, the memory you can spare and the compile time to see which plan finishes first.|每轮有三批，长度分别是 64、96、128。每批直接执行耗时为 4 加长度除以 32 毫秒，图重放为 2 加长度除以 32 毫秒。共用一张图时全部补齐到 128。]]';
slider('rounds','[[Rounds · 3 batches each|轮数 · 每轮三批]]',1,30,15);
slider('memory','[[Extra memory available|额外显存预算]]',0,384,192,' MiB',16);
slider('setup','[[Compile time per graph|每张图编译时间]]',0,18,6,' ms');
check('valid','[[Outputs, masks and random state check out|数值、掩码与随机性验证通过]]',true);
function run(){
 const n=read('rounds'),mem=read('memory'),setup=read('setup')+9+3,pass=read('valid');
 const options=[['[[Eager|直接执行]]',21*n,0],['[[Padded|统一补齐]]',setup+18*n,128],['[[Per shape|按形状建图]]',3*setup+15*n,288]];
 const valid=options.filter(o=>!o[2]||pass&&o[2]<=mem),best=Math.min(...valid.map(o=>o[1])),winners=valid.filter(o=>o[1]===best);
 const scale=Math.max(...options.map(o=>o[1]));
 status(best+' ms',winners.map(o=>o[0]).join(' = '),true);
 let fig=options.map(o=>{
   const why=valid.includes(o)?o[2]+' MiB':pass?'[[Over the memory budget|显存不足]]':'[[Check failed|验证失败]]';
   return bar(o[0]+' · '+why,o[1]+' ms',[[o[1],'',!valid.includes(o)?'orange':winners.includes(o)?'green':'blue'],[scale-o[1],'','']]);
 }).join('');
 show(fig+cap('[[Setup per graph = compile + 9 ms warm-up + 3 ms capture|每图准备时间 = 编译 + 9 毫秒预热 + 3 毫秒捕获]]'),
 '[[Preparing each graph takes |每张图准备耗时 ]]'+setup+' ms. [[Round in which each plan first beats eager, if it passes the checks|如果验证和显存都通过，首次严格快于直接执行的轮数]] · [[padded |统一补齐 ]]'+(Math.floor(setup/3)+1)+' / [[per shape |按形状建图 ]]'+(Math.floor(3*setup/6)+1)+'. [[A round that only ties saves no time.|耗时相同的那一轮还没有省时间。]]');
}

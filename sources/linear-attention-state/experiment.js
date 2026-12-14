$('intro').textContent='[[Use a scalar unnormalized linear attention head with unit keys and queries. Let Sₜ = g × Sₜ₋₁ + vₜ and oₜ = Sₜ. Change the chunk boundary, then try dropping the state between chunks.|用一维、无归一化的线性注意力头，键和查询均为 1。令 Sₜ = g × Sₜ₋₁ + vₜ，oₜ = Sₜ。移动分块边界，再试试丢掉块间状态。]]';
slider('split','[[Tokens in the first chunk|第一块的 token 数]]',1,3,2);
slider('gate','[[Decay factor g|衰减系数 g]]',0,1,1,'',.25);
check('carry','[[Carry state into chunk two|向第二块传递状态]]',true);
slider('value','[[Next decode value|下一个解码输入值]]',0,10,5);
slider('full','[[Full attention layers out of four|四层中有几层是全注意力]]',0,3,1);
function run(){
 const n=read('split'),g=read('gate'),keep=read('carry'),f=read('full'),v=[1,2,3,4,read('value')];
 const scan=(a,s=0)=>a.map(x=>s=g*s+x),ref=scan(v),a=scan(v.slice(0,n)),b=scan(v.slice(n,4)),c=keep?a[n-1]:0;
 const ys=a.concat(b.map((x,i)=>x+c*g**(i+1)));ys.push(g*ys[3]+v[4]);
 const ok=ys.every((y,i)=>Math.abs(y-ref[i])<1e-9),fmt=x=>String(+x.toFixed(3));
 const row=(name,vals,verify=false)=>cap(name)+grid(vals.length,vals.map((x,i)=>[fmt(x),verify&&x!==ref[i]?'red':i>=4?'green':i<n?'blue':'orange']));
 status('S₅ = '+fmt(ys[4]),ok?'[[Matches streaming|与逐项递推一致]]':'[[Lost history|丢失历史]]',ok);
 show(row('[[Input · two chunks and a decode token|输入 · 两个分块和一个解码 token]]',v)+row('[[Local contributions with zero starting state|各块初态为零时的局部贡献]]',a.concat(b))+
 row('[[Chunked prefill → decode|分块预填充 → 解码]]',ys,true)+row('[[Reference · token by token|参照 · 逐个 token 递推]]',ref)+
 steps([['[[States · one head per linear layer|线性层状态数 · 每层一个头]]',4-f,'green'],['[[KV pairs · one head per full layer|全注意力层 KV 对数 · 每层一个头]]',5*f,'blue']]),
 '[[The j-th result in chunk two adds gʲ × |第二块第 j 项在局部值上加 gʲ × ]]'+fmt(c)+
 '[[, starting at j = 1. With g = 0 the past has no effect. This toy gate illustrates decay. Real state shapes, normalization and gate formulas vary. Profile HBM traffic, reductions, SFU use and launch time at the target batch size.|，j 从 1 开始。g 为 0 时历史不起作用。这里用简化门控展示衰减，真实模型的状态形状、归一化和门控各不相同。按目标 batch 测 HBM 读写、归约、特殊函数单元及启动开销。]]');
}

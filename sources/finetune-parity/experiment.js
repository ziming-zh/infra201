$('intro').textContent='[[If a new fine-tuning loop reports the same loss as the reference, does its update match too? Two sequences, 0 0 → 1 and 1 0 → 1, share one packed batch, each with two prompt tokens and one answer, and in both the labels for the next token are 0 and then 1. The model gives every position two logits, 0 and w. Choose which labels the new loop scores, set the starting bias w and the learning rate, and compare its loss, gradient and next weight with a reference that scores only the answers.|把两条序列 0 0 → 1 和 1 0 → 1 拼进同一批。前两个 token 是提问，最后一个是答案。两条序列各自对齐，下一词标签都是先 0 后 1。各位置共用一组 logits，取值为 0 和 w。]]';
pick('mask','[[Mask in the new implementation|新实现的掩码]]',['[[One token early|提前一个位置]]','[[Answer only|只计答案]]','[[All valid labels|所有有效标签]]']);
slider('bias','[[Initial bias w|初始偏置 w]]',-2,2,0,'',0.1);
slider('rate','[[SGD learning rate|SGD 学习率]]',0.05,1,0.2,'',0.05);
function run(){
 const mode=read('mask'),w=read('bias'),lr=read('rate'),sigmoid=x=>1/(1+Math.exp(-x));
 const p=sigmoid(w),y=[0,1,0,1],ref=[0,1,0,1],m=[[1,0,1,0],ref,[1,1,1,1]][mode];
 const evalMask=mask=>{
  const n=mask.reduce((a,b)=>a+b,0),target=y.reduce((t,v,i)=>t+mask[i]*v,0)/n;
  const loss=Math.log1p(Math.exp(w))-target*w,g=p-target,next=w-lr*g;
  return {loss,g,next,prob:sigmoid(next)};
 };
 const a=evalMask(ref),b=evalMask(m),match=mode===1;
 const fmt=n=>(Math.abs(n)<.00000001?0:n).toFixed(3);
 const stripe=(label,z)=>cap(label)+grid(4,y.map((v,i)=>[(i<2?'A':'B')+' · '+v+'<small>'+(z[i]?'[[score|计入]]':'[[skip|跳过]]')+'</small>',z[i]?'blue':'']));
 status('w′ = '+fmt(b.next),match?'[[Update matches|更新一致]]':'[[Update differs|更新不同]]',match);
 show(stripe('[[Reference · scores the answers|参考实现 · 只计答案]]',ref)+stripe('[[New implementation · scored labels|新实现 · 实际计入的位置]]',m)+
 cap('[[Reference → new implementation|参考实现 → 新实现]]')+
 steps([['[[Mean loss|平均 loss]]',fmt(a.loss)+' → '+fmt(b.loss),Math.abs(a.loss-b.loss)<1e-9?'blue':'orange'],
 ['[[Gradient|梯度]]',fmt(a.g)+' → '+fmt(b.g),match?'green':'orange'],
 ['w′',fmt(a.next)+' → '+fmt(b.next),match?'green':'orange'],
 ['[[P(1) after the step|更新后 P(1)]]',fmt(a.prob)+' → '+fmt(b.prob),match?'green':'orange']]),
 'P(1) = '+fmt(p)+'. [[The gradient is P(1) minus the mean of the scored labels. |梯度等于 P(1) 减去选中标签的均值。]]w′ = '+w+' − '+lr+' × ('+fmt(b.g)+'). '+(match?'[[The two loops agree on this toy batch, so repeat the check on real packed inputs before scaling up.|扩大训练前，再用真实拼接规则复测。]]':'[[A matching loss can't tell you which labels were scored, so compare those labels first.|判断 loss 能否对齐前，先核对实际计入的标签。]]'));
}

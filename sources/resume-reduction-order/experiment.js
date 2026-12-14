$('intro').textContent='[[Both runs start with the same local gradients. Change the large term and inspect each rounded sum. We use single precision and round after every addition.|两次运行用相同的局部梯度。改变大数的量级，逐项看中间值。每次加法后都舍入到单精度。]]';
slider('exp','[[Exponent of M, base two|M 的二进制指数]]',19,28,24);
slider('unit','[[Small contribution|小的梯度分量]]',1,8,1);
slider('rate','[[Learning rate|学习率]]',0.125,1,.25,'',.125);
function run(){
 const e=read('exp'),m=2**e,u=read('unit'),r=read('rate'),add=(a,b)=>Math.fround(a+b);
 const x=add(m,u),a=add(x,-m),b=add(add(m,-m),u),gap=Math.abs(a-b);
 status((5-r*a)+' / '+(5-r*b),gap?'[[Updates differ|更新不同]]':'[[Updates match|更新相同]]',gap===0);
 show(cap('[[Local gradients|局部梯度]]　M = '+m.toLocaleString('en-US'))+
 grid(4,[['M','blue'],['+'+u,'orange'],['−M','blue'],['0','blue']])+
 steps([['M + '+u,x.toLocaleString('en-US'),'orange'],['(M + '+u+') − M','Σ = '+a,'orange'],['(M − M) + '+u,'Σ = '+b,'green']]),
 '[[Weight = 5 − learning rate × sum. The next float above M is |权重 = 5 − 学习率 × 梯度之和。比 M 大的下一个单精度数与它相差 ]]'+(2**(e-23))+'[[ units away. Rounding the partial sum changes the final weight by |。中间结果舍入后，两次更新得到的权重相差 ]]'+(gap*r)+'[[. This is a stress test, not an estimate of training error.|。这个例子有意放大差异，不能用来估算真实训练误差。]]');
}

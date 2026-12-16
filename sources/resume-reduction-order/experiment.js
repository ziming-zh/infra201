$('intro').textContent='[[Do two reduction orders give the same update? Both runs start from the same local gradients, a large number M, a small piece, minus M and zero, and every addition rounds to single precision. Change how large M is, how big the small piece is and the learning rate, and watch whether the two rounded sums and the updated weights still agree.|两次运行用相同的局部梯度。改变大数的量级，逐项看中间值。每次加法后都舍入到单精度。]]';
slider('exp','[[M as a power of two|M 的二进制指数]]',19,28,24);
slider('unit','[[Small piece|小的梯度分量]]',1,8,1);
slider('rate','[[Learning rate|学习率]]',0.125,1,.25,'',.125);
function run(){
 const e=read('exp'),m=2**e,u=read('unit'),r=read('rate'),add=(a,b)=>Math.fround(a+b);
 const x=add(m,u),a=add(x,-m),b=add(add(m,-m),u),gap=Math.abs(a-b);
 status((5-r*a)+' / '+(5-r*b),gap?'[[Updates differ|更新不同]]':'[[Updates match|更新相同]]',gap===0);
 show(cap('[[Local gradients|局部梯度]]　M = '+m.toLocaleString('en-US'))+
 grid(4,[['M','blue'],['+'+u,'orange'],['−M','blue'],['0','blue']])+
 steps([['M + '+u,x.toLocaleString('en-US'),'orange'],['(M + '+u+') − M','Σ = '+a,'orange'],['(M − M) + '+u,'Σ = '+b,'green']]),
 '[[Weight = 5 − learning rate × sum. The next number single precision can hold above M is |权重 = 5 − 学习率 × 梯度之和。比 M 大的下一个单精度数与它相差 ]]'+(2**(e-23))+'[[ away from it. Rounding the partial sum changes the final weight by |。中间结果舍入后，两次更新得到的权重相差 ]]'+(gap*r)+'[[. These numbers are picked to make the difference large, so they don’t estimate the error in real training.|。这个例子有意放大差异，不能用来估算真实训练误差。]]');
}

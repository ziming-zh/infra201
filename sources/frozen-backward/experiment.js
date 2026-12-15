$('intro').textContent='[[What changes when you freeze the language model, and what changes when you stop recording it? A fixed image feature of 2 goes through an adapter with weight a, then through a tiny language model that multiplies by b, which starts at 3. The loss is half the squared error against the target. The sliders set a and the target, and the switches freeze b, stop recording the language model, or run the encoder under no_grad. Watch whether a still gets a gradient.|视觉编码器给出固定特征 2，适配器乘上权重 a，再经过一个只做乘法的语言模型，系数 b 初值为 3。损失取预测误差平方的一半。先试试冻结权重，再关掉同一段的梯度记录。]]';
slider('adapter','[[Adapter weight a|适配器权重 a]]',0,2,1,'',.1);
slider('target','[[Target value|目标值]]',0,12,4);
check('freeze','[[Freeze language model weight b|冻结语言模型权重 b]]',true);
check('record','[[Record the language model operation|记录语言模型的反向路径]]',true);
check('vision','[[Use no_grad on the frozen encoder|视觉编码器使用 no_grad]]',true);
function run(){
 const x=2,a=read('adapter'),b=3,h=x*a,y=b*h,t=read('target'),err=y-t,loss=err**2/2;
 const freeze=read('freeze'),trace=read('record'),dh=b*err,da=x*dh,db=h*err,lr=.05;
 const f=n=>String(+n.toFixed(4)),na=trace?a-lr*da:a,nb=trace&&!freeze?b-lr*db:b;
 const dash='—',gradient=trace?f(da):dash,next=(v,u)=>f(v)+' → '+f(u);
 status('∂L/∂a = '+gradient,!trace?'[[Path cut|路径断开]]':da===0?'[[Zero gradient|梯度为零]]':'[[Gradient reaches a|梯度回到 a]]',!trace?false:da===0?null:true);
 const path=trace?'green':'red',block=trace?'[[Recorded|已记录]]':'no_grad';
 const msg=!trace?'[[The model's output is detached, and this loss has no other path to a trainable weight, so calling backward fails. That's different from a gradient that comes out as zero.|模型输出已脱离计算图。损失没有其他路径通往可训练权重，此时调用 backward 会报错。没有梯度和算出了零梯度是两回事。]]':
 da===0?'[[The prediction already matches the target, so the path is intact but the derivative is zero.|预测已等于目标。反向路径是通的，算出的导数恰好是零。]]':
 freeze?'[[The gradient passes through the frozen multiplier to reach h, so a gets a weight gradient and the frozen b gets none.|梯度穿过了冻结的乘法，传到 h。只有 a 需要权重梯度。]]':'[[Both weights now receive gradients computed from the same forward pass.|这次两份权重都收到梯度，计算时都用更新前的值。]]';
 show(cap('[[Forward pass|前向计算]]')+grid(3,[
  ['x = '+x+'<small>'+(read('vision')?'no_grad':'[[Fixed inputs|输入固定]]')+'</small>','blue'],
  ['h = '+f(h)+'<small> x × a </small>','green'],['y = '+f(y)+'<small>'+block+'</small>',path]])+
  steps([['[[Loss|损失]]','½ × ('+f(y)+' − '+t+')² = '+f(loss),'blue'],
  ['∂L/∂h',trace?f(err)+' × '+b+' = '+f(dh):dash,path],
  ['∂L/∂a',trace?f(dh)+' × '+x+' = '+gradient:dash,path],
  ['∂L/∂b',!trace?dash:freeze?'[[Frozen|已冻结]]':f(err)+' × '+f(h)+' = '+f(db),!trace?'red':freeze?'blue':'green']])+
  (trace?'<div class="rule"></div>'+cap('[[One step · learning rate |一步更新 · 学习率 ]]'+lr)+steps([['a',next(a,na),'green'],['b',next(b,nb),freeze?'blue':'green'],['[[New loss|新损失]]',f((x*na*nb-t)**2/2),'blue']]):''),
  msg+' [[The image and its encoder stay fixed, so turning recording on or off there doesn't change the feature.|图片和编码器都固定，切换前端的记录模式不会改变特征。]]');
}

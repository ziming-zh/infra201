$('intro').textContent='[[Is the layer ready on the new GPU? The weight file stores six weights by column, but the kernel reads rows. Choose how the loader handles that layout to see whether the output still matches the reference, 11 and 14. Then switch the special instruction on or off and change the host time to see whether a representative batch fits its 4 ms budget.|文件按列保存了六个权重。先验证按行读取的算子，再用一个有代表性的批次检查能否满足四毫秒的预算。]]';
pick('mode','[[How the loader reads the file|加载方式]]',['[[Read as rows|直接当作行读取]]','[[Convert columns to rows|列布局转换成行布局]]','[[Unknown layout|布局未知]]']);
check('fast','[[The GPU has the special instruction|设备支持专用指令]]');
slider('host','[[Host work|主机耗时]]',1,4,1,' ms');
function run(){
 const mode=read('mode'),fast=read('fast'),host=read('host'),time=host+(fast?2:4),within=time<=4;
 const data=[1,3,5,2,4,6],index=i=>mode===1?(i%2)*3+Math.floor(i/2):i;
 const file=cap('[[On disk · column order|文件 · 按列存储]]')+grid(6,data.map((x,i)=>[x,i<3?'blue':'orange']));
 if(mode===2){status('—','[[Stopped before running|拒绝加载]]',false);show(file,'[[The layout is unknown, so loading stops before anything runs. Having the special instruction wouldn’t tell you the layout either.|缺少布局信息时停止加载。即使设备支持专用指令，也无法据此推断权重的顺序。]]');return}
 const w=data.map((_,j)=>data[index(j)]),out=[w[0]+2*w[4],w[1]+2*w[5]],match=out[0]===11&&out[1]===14;
 status('['+out.join(', ')+']',!match?'[[Wrong result|数值不符]]':within?'[[Both checks pass|两项都通过]]':'[[Too slow|超时]]',match&&within);
 show(file+cap('[[Matrix seen by the kernel|算子实际读到的矩阵]]')+grid(2,w.map((v,i)=>[v,index(i)<3?'blue':'orange']))+
 steps([['[[Input|输入]]','[1, 0, 2]','blue'],['[[Reference|参考值]]','[11, 14]',match?'green':'red'],[fast?'[[Specialized|专用实现]]':'[[Fallback|备用实现]]',host+' + '+(time-host)+' = '+time+' ms',within?'green':'orange']]),
 '[[The output is row one plus twice row three. A correct result and a time inside the budget are separate checks, and before rollout you still have to check the gradients, the memory and how the job runs across hosts.|第一行加上第三行的两倍。数值是否正确、用时是否达标，要分开判断。上线前还要验证梯度、显存和跨机运行。]]');
}

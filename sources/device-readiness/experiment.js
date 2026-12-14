$('intro').textContent='[[A file stores six weights by column. Test a kernel that reads rows, then check a representative batch against a four-millisecond budget.|文件按列保存了六个权重。先验证按行读取的算子，再用一个有代表性的批次检查能否满足四毫秒的预算。]]';
pick('mode','[[Loading rule|加载方式]]',['[[Read as rows|直接当作行读取]]','[[Convert columns to rows|列布局转换成行布局]]','[[Unknown layout|布局未知]]']);
check('fast','[[Special instruction available|设备支持专用指令]]');
slider('host','[[Host work|主机耗时]]',1,4,1,' ms');
function run(){
 const mode=read('mode'),fast=read('fast'),host=read('host'),time=host+(fast?2:4),within=time<=4;
 const data=[1,3,5,2,4,6],index=i=>mode===1?(i%2)*3+Math.floor(i/2):i;
 const file=cap('[[On disk · column order|文件 · 按列存储]]')+grid(6,data.map((x,i)=>[x,i<3?'blue':'orange']));
 if(mode===2){status('—','[[Blocked|拒绝加载]]',false);show(file,'[[The layout is unknown. Resolve it before dispatch. An available instruction cannot identify the weight layout.|缺少布局信息时停止加载。即使设备支持专用指令，也无法据此推断权重的顺序。]]');return}
 const w=data.map((_,j)=>data[index(j)]),out=[w[0]+2*w[4],w[1]+2*w[5]],match=out[0]===11&&out[1]===14;
 status('['+out.join(', ')+']',!match?'[[Wrong result|数值不符]]':within?'[[Both checks pass|两项都通过]]':'[[Too slow|超时]]',match&&within);
 show(file+cap('[[Matrix seen by the kernel|算子实际读到的矩阵]]')+grid(2,w.map((v,i)=>[v,index(i)<3?'blue':'orange']))+
 steps([['[[Input|输入]]','[1, 0, 2]','blue'],['[[Reference|参考值]]','[11, 14]',match?'green':'red'],[fast?'[[Specialized|专用实现]]':'[[Fallback|备用实现]]',host+' + '+(time-host)+' = '+time+' ms',within?'green':'orange']]),
 '[[Add row one to twice row three. An accurate result and a time within budget are separate checks. Also verify gradients, device memory and multi-host behavior before rollout.|第一行加上第三行的两倍。数值是否正确、用时是否达标，要分开判断。上线前还要验证梯度、显存和跨机运行。]]');
}

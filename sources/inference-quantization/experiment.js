$('intro').textContent='[[Which data should you quantize, and when do packed weights pay off? Pick a format for the weights and choose whether activations and the KV cache are stored in 8 bits, and the memory total changes for a model with fixed tensor shapes. The two sliders time one linear operation instead, setting how long packed weights take to read and how much unpacking adds. Those costs run one after another, in made-up time units.|分别改变权重、临时激活和 KV 的位宽。显存算例固定张量形状。下方的时间轴单独模拟一次线性运算，只累计未被遮住的串行开销，单位为虚构的时间格。]]';
pick('weights','[[Weight storage|权重存储]]',['FP16','INT8','INT4'],2);
check('act','[[Store temporary activations in 8 bits|临时激活存为 8 bit]]');
check('kv','[[Store the KV cache in 8 bits|KV 存为 8 bit]]');
slider('readtime','[[Time to read packed weights|打包权重读取时间]]',1,10,3);
slider('deq','[[Extra unpacking time|额外反量化时间]]',0,9,2);
function run(){
 const mode=read('weights'),bits=[16,8,4][mode],group=128*bits/8+(mode?2:0);
 const sizes=[16*group/256,read('act')?1:2,read('kv')?4:8],sum=sizes.reduce((a,b)=>a+b,0);
 const r=mode?read('readtime'):8,d=mode?read('deq'):0,m=2,t=r+d+m;
 for(const id of ['readtime','deq'])$(id).disabled=!mode;
 const max=Math.max(10,t);
 const timeline=(name,x,y)=>bar(name,x+y+m+'[[ units| 格]]',[[x,x,'blue'],[y,y,'orange'],[m,m,'green'],[max-x-y-m,'','']]);
 status(t+' / 10 [[units|格]]',t===10?'[[Break-even|持平]]':(t<10?'[[Saved |节省 ]]':'[[Added |多用 ]]')+Math.abs(10-t)+'[[ units| 格]]',t===10?null:t<10);
 show(cap('[[Model memory · same tensor shapes|模型 · 张量形状相同]]')+
 steps([['[[Weights · 128 per group|权重 · 每组 128 个]]',sizes[0]+' GiB','blue'],['[[Activations|临时激活]]',sizes[1]+' GiB','orange'],['KV cache',sizes[2]+' GiB','green'],['[[Total|合计]]',sum+' / 26 GiB','']])+
 '<div class="rule"></div>'+cap('[[One operation · read, unpack, multiply|单次运算 · 读取 / 转换 / 乘法]]')+timeline('FP16',8,0)+timeline(['FP16','INT8','INT4'][mode],r,d),
 '[[One group takes |这组权重占 ]]'+group+'[[ bytes. A packed group also carries a 2 byte scale, but other scales and padding aren’t counted. At this read time, the most unpacking can add before the packed path falls behind is | 字节，低比特权重每组含 2 字节的 scale，其他 scale 和对齐开销未计。当前读取耗时下，反量化的持平点为 ]]'+(8-r<0?'[[less than zero, because the read alone is already slower|负值，仅读取就已更慢]]':(8-r)+'[[ units| 格]]')+'[[. Storing activations or the KV cache in 8 bits doesn’t change this multiply on its own.|。仅修改激活和 KV 的存储位宽，不改变这里的乘法路径。]]');
}

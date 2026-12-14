$('intro').textContent='[[Four GPUs each read data for 1 ms and compute for 1 ms. GPU D may then block on a log write. In this simplified model the exchange begins only after every GPU arrives. Compare two runs with identical step times by changing the write and exchange independently.|四张卡各用 1 毫秒读数据，1 毫秒做计算。D 卡随后可能要等日志写完。算例假定四张卡到齐了才开始交换。分别调整写日志和交换耗时，试着做出两条同时结束、原因却不同的时间线。]]';
slider('delay','[[Blocking log write on D|D 卡写日志的阻塞时间]]',0,12,8,' ms');
slider('exchange','[[Exchange after all arrive|到齐后的交换耗时]]',1,12,2,' ms');
check('clear','[[Move the write off the critical path|让写日志不再阻塞 D 卡]]');
check('mask','[[Show A’s combined interval only|只看 A 卡的合并耗时]]');
function run(){
 const work=1+1,delay=read('clear')?0:read('delay'),exchange=read('exchange'),masked=read('mask');
 const finish=work+delay+exchange,inside=finish-work,span=Math.max(12,finish),ms=v=>v+' ms';
 $('delay').disabled=read('clear');
 status(ms(finish),masked?'[[Cause hidden|原因未展开]]':delay?'[[D arrives last|D 最后到达]]':'[[Arrivals aligned|同时到达]]',null);
 let figure=cap(masked?'[[Blue · prior work. Orange · time inside all-reduce.|蓝色为前序工作，橙色为操作内总耗时。]]':'[[Blue · read and compute. Red · log. Orange · wait. Green · exchange.|蓝色为读取与计算，红色为日志，橙色为等待，绿色为交换。]]');
 for(let i=0;i<(masked?1:4);i++){
  const d=i===3?delay:0,w=delay-d;const band=(v,k)=>[v,v/span>.14?v:'',k];
  const bars=masked?[band(work,'blue'),band(inside,'orange')]:[band(work,'blue'),band(d,'red'),band(w,'orange'),band(exchange,'green')];
  figure+=bar('GPU '+'ABCD'[i]+' · [[inside|操作内]]',ms(w+exchange),bars.concat([[span-finish,'','']]));
 }
 figure+=cap('[[Shared time axis|统一时间轴]] · 0 → '+ms(span));
 if(!masked)figure+=steps([
  ['[[A enters|A 进入]]',ms(work),'blue'],
  ['[[D enters|D 进入]]',ms(work+delay),delay?'red':'blue'],
  ['[[A waits + exchanges|A 等待和交换]]',delay+' + '+exchange+' = '+ms(inside),delay?'orange':'green'],
  ['[[Time saved if D arrives with A|D 和 A 同时到达可节省]]',ms(delay),'blue']
 ]);
 show(figure,masked?'[[The total on A combines waiting and exchange. Unhide the other arrivals before choosing what to change.|A 卡的总耗时里包括等待和交换。展开其他卡的到达时间，再判断该改哪里。]]':delay?'[[D is inside the collective for less time than A. Try moving its log write, then measure the whole step again.|D 在操作内的时间比 A 短。试试让写日志不再阻塞 D，再看整步耗时。]]':'[[There is no arrival skew. Test the exchange at the same message size and placement. Real communication may overlap earlier work.|各张卡同时到达。固定消息大小和设备布局，单独测试交换。真实通信可能和前序工作重叠。]]');
}

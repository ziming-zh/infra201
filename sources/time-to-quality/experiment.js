$('intro').textContent='[[Score two runs on one validation set. A passing score is at least 80. Assume the score stays above the threshold once reached. The baseline crosses at step 100 and takes 1 second per step. The new run takes 0.8 seconds per step. Only scheduled checks can confirm a pass. Evaluation time is ignored here.|两次训练用同一份验证集，80 分就算通过。假设分数达到门槛后不再跌破它。原方案每步 1 秒，第 100 步达到门槛。新方案每步 0.8 秒。只有安排了评测的步骤才能确认达标，暂不计评测耗时。]]';
slider('cross','[[New run · first step at the target|新方案首次达到门槛的步数]]',80,160,130,'',5);
slider('cutoff','[[Last observed step|观测截止步]]',50,220,180,'',10);
pick('interval','[[Evaluate every|评测间隔]]',['[[10 steps|10 步]]','[[20 steps|20 步]]','[[25 steps|25 步]]','[[5 steps|5 步]]']);
check('streak','[[Require two consecutive passes|要求连续两次达标]]');
slider('spread','[[New run · spread across repeats|新方案重复试验的偏移量]]',0,20,10,'[[ steps| 步]]',5);
function run(){
 const x=read('cross'),stop=read('cutoff'),freq=[10,20,25,5][read('interval')],extra=read('streak')?1:0,spread=read('spread');
 function clock(hit,dt){
  const observed=(Math.ceil(hit/freq)+extra)*freq;
  const complete=observed<=stop;
  const seconds=(complete?observed:stop)*dt;
  return {hit,observed,complete,time:Math.round(seconds*100)/100};
 }
 const left=clock(100,1),right=clock(x,.8),trials=[x-spread,x,x+spread].map(h=>clock(h,.8));
 const unit='[[ s| 秒]]',dash='—',when=z=>z.complete?z.time+unit:dash;
 const judged=left.complete&&right.complete,delta=right.time-left.time;
 const name=z=>z===left?'[[Baseline|原方案]]':'[[New run|新方案]]';
 const tag=!judged?'[[Unresolved|证据不足]]':delta<0?'[[New run earlier|新方案更早]]':delta>0?'[[Baseline earlier|原方案更早]]':'[[Same time|同时达标]]';
 status('[[New run · |新方案 · ]]'+when(right),tag,!judged||delta===0?null:delta<0);
 const bound=Math.max(left.time,right.time);
 const lane=(z,c)=>bar(name(z),z.complete?z.observed+'[[ steps| 步]] · '+when(z):'[[Unconfirmed|未确认]]',[[z.time,z.time+unit,c],[bound-z.time,'','']]);
 const repeat=grid(3,trials.map(z=>[when(z)+'<small>[[Crossing |跨线步数 ]]'+z.hit+'</small>',z.complete&&left.complete?z.time<left.time?'green':z.time>left.time?'orange':'blue':'']));
 const msg=!judged?'[[At least one finish is unknown. Extend the observation window before comparing the two times.|至少有一边还没确认达标。请延长观测窗口，再比较完整的达标用时。]]':
  '[[The new run has |按原方案耗时折算，新方案有 ]]'+(left.time/.8)+'[[ steps to tie. Check whether its confirmation lands within that budget.| 步的时间预算。看看确认达标的那一步能否落在预算内。]]';
 show(cap('[[Training time to confirmation or cutoff|训练用时 · 截至确认达标或观测结束]]')+
  lane(left,'blue')+lane(right,'orange')+
  steps([['[[First scheduled pass · new|新方案首次观测到达标]]',Math.ceil(x/freq)*freq<=stop?String(Math.ceil(x/freq)*freq):dash,'blue'],
  ['[[New minus baseline|新方案减原方案]]',judged?(delta>0?'+':'')+delta+unit:dash,judged&&delta!==0?delta>0?'orange':'green':'blue']])+
  '<div class="rule"></div>'+cap('[[Three illustrative repeats · new run|三次模拟试验 · 新方案]]')+repeat,
  msg+' [[In the repeats, shift the new crossing step in either direction and keep the baseline fixed. A dash means the required checks did not finish by the cutoff.|三次试验只移动新方案的跨线时刻，原方案固定。横线表示截止时还没完成规定的评测。]]');
}

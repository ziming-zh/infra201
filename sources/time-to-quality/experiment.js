$('intro').textContent='[[Does the new run reach the target sooner, and can your checks even tell? Both runs are scored on one validation set, and 80 counts as a pass. Once a score reaches 80 it stays there. The baseline takes 1 second per step and crosses at step 100, while the new run takes 0.8 seconds per step. A pass only counts once a scheduled check sees it, and checking takes no time here. The first two sliders set when the new run crosses the target and how long you watch. The other controls set how often you check, whether a pass has to show up twice in a row, and how much repeated runs vary.|两次训练用同一份验证集，80 分就算通过。假设分数达到门槛后不再跌破它。原方案每步 1 秒，第 100 步达到门槛。新方案每步 0.8 秒。只有安排了评测的步骤才能确认达标，暂不计评测耗时。]]';
slider('cross','[[Step where the new run reaches the target|新方案首次达到门槛的步数]]',80,160,130,'',5);
slider('cutoff','[[Last step you watch|观测截止步]]',50,220,180,'',10);
pick('interval','[[Evaluate every|评测间隔]]',['[[10 steps|10 步]]','[[20 steps|20 步]]','[[25 steps|25 步]]','[[5 steps|5 步]]']);
check('streak','[[Need two passes in a row|要求连续两次达标]]');
slider('spread','[[How far repeats of the new run vary|新方案重复试验的偏移量]]',0,20,10,'[[ steps| 步]]',5);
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
 const tag=!judged?'[[Can’t tell yet|证据不足]]':delta<0?'[[New run earlier|新方案更早]]':delta>0?'[[Baseline earlier|原方案更早]]':'[[Same time|同时达标]]';
 status('[[New run · |新方案 · ]]'+when(right),tag,!judged||delta===0?null:delta<0);
 const bound=Math.max(left.time,right.time);
 const lane=(z,c)=>bar(name(z),z.complete?z.observed+'[[ steps| 步]] · '+when(z):'[[Not confirmed|未确认]]',[[z.time,z.time+unit,c],[bound-z.time,'','']]);
 const repeat=grid(3,trials.map(z=>[when(z)+'<small>[[Crosses at |跨线步数 ]]'+z.hit+'</small>',z.complete&&left.complete?z.time<left.time?'green':z.time>left.time?'orange':'blue':'']));
 const msg=!judged?'[[At least one run has no confirmed finish yet, so watch for longer before you compare the two times.|至少有一边还没确认达标。请延长观测窗口，再比较完整的达标用时。]]':
  '[[In the baseline’s time, the new run gets |按原方案耗时折算，新方案有 ]]'+(left.time/.8)+'[[ steps. It only ties or wins if a check confirms its pass within them.| 步的时间预算。看看确认达标的那一步能否落在预算内。]]';
 show(cap('[[Training time until a confirmed pass or the cutoff|训练用时 · 截至确认达标或观测结束]]')+
  lane(left,'blue')+lane(right,'orange')+
  steps([['[[First check that sees the new run pass|新方案首次观测到达标]]',Math.ceil(x/freq)*freq<=stop?String(Math.ceil(x/freq)*freq):dash,'blue'],
  ['[[New minus baseline|新方案减原方案]]',judged?(delta>0?'+':'')+delta+unit:dash,judged&&delta!==0?delta>0?'orange':'green':'blue']])+
  '<div class="rule"></div>'+cap('[[Three simulated repeats of the new run|三次模拟试验 · 新方案]]')+repeat,
  msg+' [[The repeats move the new run’s crossing step earlier and later, with the baseline fixed. A dash means the checks a run needed hadn’t happened by the cutoff.|三次试验只移动新方案的跨线时刻，原方案固定。横线表示截止时还没完成规定的评测。]]');
}

$('intro').textContent='[[Which of these rollouts can you train on? In ten seconds, four rollouts make six tool calls. A times out and retries the same booking, B books on the first try, C retries under the same key but asks for a different seat, and D has a valid receipt from an older policy. Move the learner’s version and the lag limit to see which rollouts are still recent enough, and clear the checkbox to see what happens when A’s retry can’t recover its receipt.|10 秒内，四条轨迹发出六次工具请求。A 重试同一笔订座，B 一次成功，C 沿用旧编号却改了请求内容，D 有回执但采样版本较早。]]';
slider('version','[[Learner version|训练端版本]]',10,13,10);
slider('lag','[[Maximum allowed lag|允许的最大版本差]]',0,6,2);
check('receipt','[[A recovers its original receipt|A 找回原始回执]]',true);
function run(){
 const learner=read('version'),limit=read('lag'),ids=['A','B','C','D'],versions=[8,9,8,7],receipts=[read('receipt'),true,false,true],calls=[2,1,2,1];
 let ok=0;
 const rows=versions.map((v,i)=>{
   const gap=learner-v,valid=receipts[i]&&gap<=limit;
   if(valid)ok++;
   return [ids[i]+' · v'+v+' → v'+learner+'　 Δ '+gap,valid?'[[Use|接收]]':i===2?'[[Conflict|内容冲突]]':!receipts[i]?'[[Unverified|未核实]]':'[[Too old|过期]]',valid?'green':!receipts[i]?'red':'orange'];
 });
 status((ok/10).toFixed(1)+' [[rollouts/s|条 / 秒]]',ok+' / 4 [[usable|可训练]]',ok>0);
 show(cap('[[TOOL CALLS · a repeated letter is a retry|调用记录 · 同一字母代表重试]]')+
 grid(6,ids.flatMap((v,i)=>Array.from({length:calls[i]},(_,k)=>[v+(k?' ↻':''),i===2?'red':'blue'])))+
 steps(rows),'[[Each action earns at most one reward, and a rollout counts once, only if its outcome is verified and it’s within the lag limit. A keeps version 8 even though it retried, because the retry sampled nothing new. C stays out whatever the lag limit is, since its retry changed the request.|同一动作最多记一次奖励。结果能核实、版本差也在允许范围内，才计入可用轨迹。A 重试后仍按采样版本 8 算。C 的请求内容冲突，放宽版本限制也不能接收。]]');
}

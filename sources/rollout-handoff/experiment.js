$('intro').textContent='[[How should a sampler switch to new weights while it keeps serving? Request X started on version 6, and Y arrives while version 7 is still coming in, shard by shard. Pick how the update is applied, and set how many new shards have arrived and how much memory the weights may use. The last two sliders set the learner’s version when it takes the answers, and how much lag it accepts. Every answer has to come from one policy from start to finish, each shard takes one unit of memory, and a set counts as verified as soon as its last shard arrives. The probe score adds up each shard’s contribution on one fixed input, so a mixed set shows up as a wrong total.|每条回答始终使用一版策略。甲已经用第 6 版生成了第一个词。采样端正在接收第 7 版，这时乙来了。每片权重占一格显存，假设最后一片到达后就能通过全部核验。测试得分是固定输入下各片分数之和。]]';
pick('mode','[[Update method|更新方式]]',['[[Separate buffers|双缓冲切换]]','[[Drain, then replace|排空再替换]]','[[Overwrite in place · shows the failure|原地覆盖 · 故障演示]]']);
slider('arrived','[[Verified new shards|已通过核验的新分片]]',0,4,3);
slider('space','[[Memory for weights|留给权重的显存格数]]',4,8,8);
slider('learner','[[Learner version when it takes the answers|训练取用时的版本]]',7,10,7);
slider('lag','[[Maximum allowed lag|允许的最大版本差距]]',0,4,1);
function run(){
 const mode=read('mode'),n=read('arrived'),capacity=read('space'),latest=read('learner'),maxLag=read('lag');
 const old=[1,2,3,4],next=old.map(v=>v*2),count=old.length;
 const blocked=mode===0&&capacity<2*count,swap=n===count,inplace=mode===2,unsafe=inplace&&n>0;
 const hold=blocked||(mode===1&&!swap);
 const ids=old.map((_,i)=>mode===0?(swap&&!blocked?7:6):i<n?7:mode===1?null:6);
 const mix=ids.includes(7)&&ids.includes(6),ver=hold||mix?null:ids[0];
 const score=ids.includes(null)?'—':ids.reduce((a,v,i)=>a+(v===6?old[i]:next[i]),0);
 const okX=!unsafe&&latest-6<=maxLag,okY=ver!==null&&latest-ver<=maxLag;
 const countOK=+okX + +okY;
 const testAge=v=>'v'+v+' · Δ '+(latest-v);
 const x=unsafe?'[[Mixed versions|跨版本]]':testAge(6);
 const y=hold?'[[Waiting|等待]]':mix?'[[Mixed|混用]]':testAge(ver);
 const required=mode===0?2*count:count;
 status(countOK+' / 2', '[[Usable answers|可用回答]]',countOK===2?true:countOK===0?false:null);
 show(cap('[[Shards Y would read · one fixed input|乙的采样槽位 · 固定输入测试]]')+
 grid(count,ids.map((v,i)=>[v===null?'—':('v'+v+'<small>+'+(v===6?old[i]:next[i])+'</small>'),v===6?'blue':v===7?'green':'']))+
 steps([['[[Probe score|测试得分]]',''+score,mix?'red':'blue'],['[[Memory needed / available|所需显存 / 预算]]',required+' / '+capacity,blocked?'red':'blue'],['[[X · already running|甲 · 在途]]',x,okX?'green':'red'],['[[Y · just arrived|乙 · 新到]]',y,okY?'green':hold?'orange':'red']]),
 (blocked?'[[There isn’t room for two full copies. Keep X on the old weights, make Y wait, and pick another method. |空间不够。保留甲使用的旧版，让乙等待，换一种更新方式。]]':unsafe?'[[X has already read the old weights, so overwriting them breaks its one-policy rule, even once every shard is in. |甲已经用过旧版，即使整套覆盖完成也破坏了甲的版本一致性。]]':mode===1?'[[X finishes before anything is replaced, and Y gets in only after every new shard checks out. |等甲结束才开始替换。全部核验通过才接收乙。]]':swap?'[[X finishes on the old buffer while Y starts on the new one. |甲继续读旧版，乙使用新版。]]':'[[The new set is incomplete, so keep it hidden. Both requests can run on the complete old copy. |新版没收齐，两个请求都能用完整旧版。]]')+
 '[[Δ is how many versions behind the learner an answer is when the learner takes it. An answer counts only if one complete policy produced it and it’s recent enough, and a request that’s still waiting doesn’t count.|Δ 是训练取用回答时的版本差距。只计入版本完整、一致且未过期的回答，等待中的请求不计入。]]');
}

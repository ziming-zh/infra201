"use strict";
(() => {
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const {nodes,work,zh,shifts}=JSON.parse($('#content').textContent);
// Directory URLs need an explicit index when a reader opens the files offline.
const localIndex=location.protocol==='file:'?'index.html':'';
if(localIndex){
 for(const a of all('a[href$="/"]'))a.href+=localIndex;
 for(const row of work)for(const link of row.links)link[0]=link[0].replace('/#','/index.html#');
}
const t=(e,c)=>zh?c:e, num=n=>String(n).padStart(2,'0');
const safe=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const source=node=>'<a class="source" target="_blank" rel="noopener noreferrer" href="'+node.source[0]+'">'+safe(node.source[1])+' ↗</a>';
const tour=nodes.flatMap((m,i)=>m.say.map((s,k)=>({i,k,s,file:'voice/'+m.id+'-'+k+'.m4a'})));
const audio=new Audio(),bg=new Audio(zh?'../music.m4a':'music.m4a');
bg.loop=true;bg.volume=.09;audio.preload="auto";
let current=0,running=false,ended=false,muted=false,speed=1,tag=0,transition=0,fallback=false,filter=0;
const jump=()=>location.hash.slice(1);
const byNode=key=>nodes.findIndex(n=>n.id===key);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function refresh(){
 const label=running?t('Pause','暂停'):ended?t('Replay','重播'):t('Play guided tour','播放导览');
 $('#playLabel').textContent=label;$('#playIcon').textContent=$('#toggle').textContent=running?'Ⅱ':'▶';
 $('#prev').disabled=current===0;$('#next').disabled=current===tour.length-1;
 $('#sound').textContent=muted?t('Audio off','声音关'):t('Audio on','声音开');
 $('#sound').setAttribute('aria-pressed',String(!muted));
 $('.console').classList.toggle('running',running);
}
function progress(p=0){
 const {i,k}=tour[current];
 all('#rail button').forEach((b,j)=>{
   b.classList.toggle('past',j<i);b.classList.toggle('current',j===i);
   b.style.setProperty('--p',100*(k+p)/nodes[i].say.length+'%');
   b.setAttribute('aria-current',i===j?'step':'false');
 });
}
function paint(write=true){
 const {i,k,s,file}=tour[current],m=nodes[i],a=work.filter(x=>x.node===m.id);
 all('.node').forEach(el=>{const on=el.dataset.node===m.id;el.classList.toggle('active',on);el.setAttribute('aria-pressed',String(on))});
 all('.track').forEach((el,j)=>el.classList.toggle('active',i===j));
 $('#station').dataset.part=k;
 $('#station').innerHTML='<p class="eyebrow">'+num(i+1)+' / '+nodes.length+'　·　'+safe(m.name)+'</p><h3>'+safe(m.question)+'</h3><p class="team">'+safe(m.team)+'</p><p class="desc">'+safe(m.problem)+'</p><p class="test"><strong>'+t('Try this. ','排查方法　')+'</strong>'+safe(m.test)+'</p><p class="signal">'+safe(m.metric)+'</p><div class="asidefoot"><a href="#area-'+a[0].id+'" id="more">'+t('More on this','看分工与课程')+' ↓</a>'+source(m)+'</div>';
 $('#more').onclick=ev=>{ev.preventDefault();openGroup(m.id)};
 $('#index').textContent=num(current+1)+' / '+tour.length;$('#caption').textContent=s;
 $('#notice').textContent='';progress();refresh();
 if(write) history.replaceState(null,'','#'+m.id);
 $('#switch').hash=m.id;
 audio.src=file;audio.playbackRate=speed;audio.muted=muted;fallback=false;
}
function finish(){
 if(!running)return;
 if(current===tour.length-1){stop();ended=true;progress(1);refresh();return}
 select(current+1);
}
function stop(){
 ++tag;running=false;clearTimeout(transition);audio.pause();bg.pause();refresh()
}
function start(){
 if(ended){ended=false;current=0;paint()}
 running=true;refresh();const id=++tag;clearTimeout(transition);
 if(!muted)bg.play().catch(()=>{});
 audio.playbackRate=speed;
 audio.play().catch(()=>{
  if(id!==tag||!running)return;
  fallback=true;$('#notice').textContent=t('Audio unavailable. Continuing with captions.','语音暂时不可用，继续播放字幕。');
  transition=setTimeout(finish,Math.max(3800,tour[current].s.length*(zh?210:66))/speed);
 });
}
function select(n){
 if(n<0||n>=tour.length)return;
 const resume=running;tag++;clearTimeout(transition);audio.pause();
 current=n;ended=false;paint();if(resume)start();
}
function toggle(){running?stop():start()}
function focusNode(i){
 select(i*2);
 if(innerWidth<1021&&!running)$('#map').scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'});
}
nodes.forEach((n,i)=>{
 const el=$('[data-node="'+n.id+'"]');el.onclick=()=>focusNode(i);
 el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();focusNode(i)}};
 const b=document.createElement('button');b.title=n.name;b.setAttribute('aria-label',n.name);b.innerHTML='<i></i>';b.onclick=()=>select(2*i);$('#rail').append(b)
});
$('#play').onclick=()=>{toggle();if(running&&$('#map').getBoundingClientRect().bottom>innerHeight)$('#map').scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'})};
$('#toggle').onclick=toggle;
$('#prev').onclick=()=>select(current-1);$('#next').onclick=()=>select(current+1);
$('#rate').onclick=()=>{speed=({1:1.25,1.25:1.5,1.5:.85,.85:1})[speed];$('#rate').textContent=speed+'×';audio.playbackRate=speed;if(fallback&&running)start()};
$('#sound').onclick=()=>{muted=!muted;audio.muted=muted;if(muted)bg.pause();else if(running)bg.play().catch(()=>{});refresh()};
audio.onended=()=>{if(running){progress(1);transition=setTimeout(finish,330)}};
audio.ontimeupdate=()=>{if(Number.isFinite(audio.duration))progress(audio.currentTime/audio.duration)};
document.addEventListener('keydown',e=>{
 if(e.target.closest('input,button,summary,a,select,[role="button"]')||e.altKey||e.ctrlKey||e.metaKey||$('#map').getBoundingClientRect().bottom<0)return;
 if(['ArrowLeft','ArrowRight',' '].includes(e.key)){e.preventDefault();e.key===' '?toggle():select(current+(e.key==='ArrowLeft'?-1:1))}
});
addEventListener('pagehide',stop);
const classify=a=>a.links.length>=3?1:a.links.length===2?2:a.links.length?3:4;
const hasGaps=work.some(a=>!a.links.length);
function showRows(f=0){
 filter=f;
 const items=[t('All areas','全部方向'),t('3+ episodes','三讲及以上'),t('2 episodes','两讲'),t('1 episode','仅一讲')];
 if(hasGaps)items.push(t('No dedicated episode','暂无专讲'));
 $('#filters').innerHTML=items.map((n,i)=>'<button aria-pressed="'+(i===filter)+'" data-filter="'+i+'">'+n+' · '+work.filter(a=>!i||classify(a)===i).length+'</button>').join('');
 all('[data-filter]').forEach(b=>b.onclick=()=>{stop();showRows(+b.dataset.filter);bookmark(filters[filter]);$('[data-filter="'+filter+'"]').focus({preventScroll:true})});
 $('#listing').innerHTML=work.map((a,i)=>{
  const c=classify(a),m=nodes[byNode(a.node)];
  if(filter&&filter!==c)return '';
  const links=a.links.map(([url,name])=>'<a href="'+url+'">'+safe(name)+' ↗</a>').join('');
  return '<details id="area-'+a.id+'"><summary><span class="index">'+num(i+1)+'</span><span class="topic">'+safe(a.name)+'</span><span class="challenge">'+safe(a.q)+'</span><span class="badge '+['','many','some','single','gap'][c]+'">'+(c===4?t('No episode yet','暂无专讲'):a.links.length+t(a.links.length===1?' episode':' episodes',' 讲'))+'</span></summary><div class="detail"><div class="team">'+safe(m.team)+'</div><p class="check">'+safe(a.check)+'</p>'+links+source(a)+'</div></details>';
 }).join('');
}
function openGroup(id){
 stop();showRows(0);
 const rows=work.filter(a=>a.node===id).map(a=>$('#area-'+a.id));
 rows.forEach(d=>d.open=true);bookmark(rows[0].id);rows[0].scrollIntoView({block:'start'});
}
const examples=['progress','latency','quality'];
const filters=['guide','depth','pairs','single','gaps'];
function bookmark(h){history.replaceState(null,'','#'+h);$('#switch').hash=h}
const trials=[
 {name:t('Each step got 20% faster. Did training?','单步快了，训练也快了吗？'),
  intro:t('Same GPUs, same training goal. The old setup processes 100k tokens a minute and loses 6 minutes an hour to pauses and restarts. The new setup is 20% faster, but may lose more time to pauses, recovery and redone work. Drag the slider to set how much.','卡数和训练目标相同。原方案每分钟处理 10 万个 token，一小时留下 54 分钟有效进度。新方案提速 20%，但暂停、恢复和重复计算都要扣掉。'),
  knob:t('Minutes lost per hour','每小时损失的分钟数'),min:0,max:35,start:20,unit:t(' min',' 分钟'),ref:'retained-progress#budget',
  calc(x){
   const old=54*100,rate=100*1.2,now=(60-x)*rate,breakEven=60-old/rate;
   const fmt=n=>(n/1000).toFixed(2)+'M';
   return [fmt(now)+t(' tokens/h',' token/小时'),now-old,now===old?t('Tied','持平'):delta((now/old-1)*100)+'%',[[t('Old setup','原方案'),old,fmt(old),60*rate],[t('New setup','新方案'),now,fmt(now),60*rate,old]],
    t('Kept progress = '+(60-x)+' min × 120k tokens/min. The two setups break even at '+breakEven+' lost minutes. Past that, cut restart and replay losses before tuning another kernel.','有效进度为 '+(60-x)+' 分钟 × 每分钟 12 万个 token。损失 '+breakEven+' 分钟时两边持平。超过这个数，先减少恢复和重跑损失。')]}
 },
 {name:t('Does a faster first token fix the service?','首字够快，用户就不用等了吗？'),
  intro:t('Replay 20 requests over ten seconds. A request passes only if its first token arrives within 500 ms and its later tokens average under 50 ms each. The ten seconds cost 8 credits either way. Drag the slider to change how long each request waits in the queue.','在固定的 10 秒窗口内重放 20 个成功请求。每条都要同时过两关，首 token 不超过 500 毫秒，之后平均每个 token 不超过 50 毫秒。整个窗口固定花费 8 个计费单位，只改变排队时间。'),
  knob:t('Queue wait per request','每条请求的排队耗时'),min:0,max:460,step:10,start:240,unit:' ms',ref:'serving-goodput#cost',
  calc(x){
   const q=Array.from({length:20},(_,i)=>({first:100+15*i+x,per:(i+1)%5===0?65:40}));
   const first=q.filter(v=>v.first<=500),per=q.filter(v=>v.per<=50),ok=first.filter(v=>v.per<=50),count=ok.length;
   const cost=count?t(' At 8 ÷ '+count+', each passing request costs '+(8/count).toFixed(2)+' credits.','每条达标请求成本为 8 ÷ '+count+' ≈ '+(8/count).toFixed(2)+' 个计费单位。'):t(' No request passes, so there is no cost per passing request.','没有达标请求，无法计算单位成本。');
   return [(count/10).toFixed(1)+t(' req/s',' 条/秒'),count===per.length?1:-1,count+' / '+q.length+t(' pass',' 达标'),[[t('First token ≤ 500 ms','首字达标'),first.length,first.length,20],[t('Later tokens ≤ 50 ms on average','后续吐字达标'),per.length,per.length,20],[t('Both on the same request','同条请求两项都达标'),count,count,20]],
   t('First-token time is the queue wait plus 100 to 385 ms, 15 ms more for each request. Every fifth request takes 65 ms per later token; the rest take 40 ms. So even with no queue, at most '+per.length+' can pass.','首字耗时为排队加 100 到 385 毫秒，逐条递增 15 毫秒。每五条中有一条后续平均耗时 65 毫秒，其他为 40 毫秒。即使排队归零，也只有 '+per.length+' 条能达标。')+cost]}
 },
 {name:t('The average went up. Why hold the release?','总分提高了，为什么还要暂停发布？'),
  intro:t('90% of the test set is short documents. The old model passes 90% of the short ones and 80% of the long ones; the new model passes 94% of the short ones. Here a release must not lower the overall score, and must not drop long documents by more than two points. Drag the slider to set the new model’s score on long documents.','同一批评测里，短文档占 90%。旧版短文档通过率 90%，长文档 80%。新版短文档提高到 94%。假设放行条件是整体不退步，且长文档最多下降 2 个百分点。'),
  knob:t('New model’s score on long documents','新版长文档通过率'),min:50,max:100,start:60,unit:'%',ref:'canary-quality#gate',
  calc(x){
   const base=(90*9+80)/10,now=(94*9+x)/10,change=now-base,ok=change>=0&&x>=78;
   return [now.toFixed(1)+'%',ok?1:-1,ok?t('Ship it','通过门槛'):t('Hold release','暂停发布'),[[t('Overall','整体通过率'),now,delta(change)+t(' pp',' 个百分点'),100,base],[t('Short documents','短文档'),94,'+4'+t(' pp',' 个百分点'),100,90],[t('Long documents','长文档'),x,delta(x-80)+t(' pp',' 个百分点'),100,80]],
    t('Ticks mark the old model. Short documents count nine times as much in the average, so long documents need at least 78% to pass. On a real test, check the sample sizes and the uncertainty first.','竖线代表旧版。短文档在总分中的权重是长文档的九倍，长文档至少要到 78% 才能过关。实际发布还需看分组样本量和统计不确定性。')]}
 }
];
const delta=x=>(x>0?'+':'')+(+x.toFixed(1));
function experiment(i){
 const a=trials[i], [slug,where]=a.ref.split('#');
 all('[data-case]').forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
 $('#trial').innerHTML='<div class="assumption"><h3>'+a.name+'</h3><p>'+a.intro+'</p><div class="row"><label for="knob">'+a.knob+'</label><output for="knob" id="value"></output></div><input id="knob" type="range" min="'+a.min+'" max="'+a.max+'" step="'+(a.step||1)+'" value="'+a.start+'"><br><button id="reset">'+t('Reset example','恢复初始值')+'</button></div><div class="chart"><div class="charthead" aria-live="polite"><strong class="big"></strong><span class="mark"></span></div><div id="bars"></div><p id="explain"></p><a href="'+(zh?'../../':'../')+'episodes/'+slug+'/'+(zh?'zh/':'')+localIndex+'#'+where+'">'+[t('Watch the break-even calculation','看动画 · 进度持平点'),t('Watch the cost calculation','看动画 · 达标成本'),t('Watch the release decision','看动画 · 发布门槛')][i]+' ↗</a><a class="next-check" href="#area-'+['checkpoint','inference','eval'][i]+'">'+[t('What to check in recovery','检查恢复完整性'),t('What to check in serving','排查在线推理'),t('What to check before release','复核评测结果')][i]+' ↓</a></div>';
 const input=$('#knob');
 function update(){
  $('#value').textContent=input.value+a.unit;
  const [v,score,verdict,bars,summary]=a.calc(+input.value);
  $('.big').textContent=v;$('.mark').textContent=verdict;$('.mark').className='mark '+(score>=0?'pass':'warn');
  if(!$('#bars').childElementCount)$('#bars').innerHTML=bars.map(b=>'<div class="bar"><div class="row">'+b[0]+'<span class="mono"></span></div><div class="gauge"><i></i>'+(b[4]?'<b style="left:'+b[4]*100/b[3]+'%"></b>':'')+'</div></div>').join('');
  all('#bars .bar').forEach((el,k)=>{el.querySelector('span').textContent=bars[k][2];const g=el.querySelector('i');g.style.width=100*bars[k][1]/bars[k][3]+'%';g.style.background=k===bars.length-1?(score>=0?'var(--green)':'var(--orange)'):'var(--blue)'});
  $('#explain').textContent=summary
 }
 input.oninput=update;$('#reset').onclick=()=>{input.value=a.start;update()};update()
}
all('[data-case]').forEach((b,i)=>b.onclick=()=>{stop();experiment(i);bookmark(examples[i])});
$('#moves').innerHTML=shifts.map((a,i)=>'<button data-move="'+i+'">'+a.name+'</button>').join('');
function migration(i){
 const f=shifts[i], [before,after,why,test]=f.lines;
 all('#moves button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
 $('#migration').innerHTML='<div class="moveflow"><div><small>'+t('FROM','原做法')+'</small><strong>'+before+'</strong></div><span aria-hidden="true">→</span><div><small>'+t('TO','改造方向')+'</small><strong>'+after+'</strong></div></div><div class="movebody"><p>'+why+'</p><p>'+test+'</p></div><a href="#area-'+f.key+'">'+t('See the related areas','查看对应分工和课程')+' ↓</a>';
}
all('#moves button').forEach((b,i)=>b.onclick=()=>{stop();migration(i);bookmark('shift-'+shifts[i].key)});migration(0);
function showCases(recent){
 all('[data-list]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.list==='latest')===recent)));
 for(const card of all('.course')){
  const rows=Array.from(card.querySelectorAll('li'));
  for(const row of rows)row.hidden=recent&&!row.hasAttribute('data-recent');
  const first=rows.find(row=>!row.hidden);
  card.hidden=!first;
  const listen=card.querySelector('.listen');
  listen.hash=recent&&first?first.dataset.recent:'';
  listen.querySelector('span').textContent=(recent?t('Play from the new question','从新问题开始播放'):t('Play chapter overview','播放章节速览'))+' ▶';
 }
}
all('[data-list]').forEach(b=>b.onclick=()=>{stop();showCases(b.dataset.list==='latest');bookmark(b.dataset.list)});
function route(){
 const h=jump(),n=byNode(h);
 if(h&&n<0){stop();$('#switch').hash=h}
 if(h==='latest'||h==='cases'||!h||all('.course').some(c=>c.id===h))showCases(h==='latest');
 if(h==='latest')$('#cases').scrollIntoView();
 const k=filters.indexOf(h==='partial'||(h==='gaps'&&!hasGaps)?'guide':h),e=examples.indexOf(h),m=shifts.findIndex(a=>'shift-'+a.key===h);
 if(k>=0){showRows(k);$('#guide').scrollIntoView()}
 if(e>=0){experiment(e);$('#lab').scrollIntoView()}
 if(m>=0){migration(m);$('#changes').scrollIntoView()}
 if(n>=0)select(n*2);
 if(h.startsWith('area-')&&work.some(x=>'area-'+x.id===h)){showRows();const row=document.getElementById(h);row.open=true;row.scrollIntoView()}
}
addEventListener('hashchange',route);
showRows();experiment(0);paint(false);route();
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#area-"]');
 if(a&&!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey){e.preventDefault();history.replaceState(null,'',a.hash);route()}
});
})();

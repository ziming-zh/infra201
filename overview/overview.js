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
const filters=['guide','depth','pairs','single','gaps'];
function bookmark(h){history.replaceState(null,'','#'+h);$('#switch').hash=h}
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
 const k=filters.indexOf(h==='partial'||(h==='gaps'&&!hasGaps)?'guide':h),m=shifts.findIndex(a=>'shift-'+a.key===h);
 if(k>=0){showRows(k);$('#guide').scrollIntoView()}
 if(m>=0){migration(m);$('#changes').scrollIntoView()}
 if(n>=0)select(n*2);
 if(h.startsWith('area-')&&work.some(x=>'area-'+x.id===h)){showRows();const row=document.getElementById(h);row.open=true;row.scrollIntoView()}
}
addEventListener('hashchange',route);
showRows();paint(false);route();
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#area-"]');
 if(a&&!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey){e.preventDefault();history.replaceState(null,'',a.hash);route()}
});
})();

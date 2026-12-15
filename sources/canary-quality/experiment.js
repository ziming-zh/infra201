$('intro').textContent='[[Does B pass the release gate, and if it doesn’t, is all the traffic back on A? Both versions answer the same test of short and long documents. A passes 90% of the short ones and 80% of the long ones, and B passes 94% of the short ones. B may not drop overall, and it may lose at most 2 percentage points on long documents. The first two sliders set how many long documents the test holds and how well B does on them. The rest send live traffic to B, route it back to A, and confirm with probes which version is serving.|两版评测用同一批长短文档。A 版短文档通过率 90%，长文档 80%。B 版短文档 94%。放行条件是整体不退步，长文档最多下降 2 个百分点。]]';
slider('n','[[Long documents out of 1,000|一千份中长文档数量]]',100,900,100,'',100);
slider('rate','[[B’s pass rate on long documents|B 版长文档通过率]]',40,100,60,'%');
slider('traffic','[[Traffic sent to B|B 版灰度流量]]',0,100,5,'%');
check('rollback','[[Route traffic back to A|把流量全部切回 A 版]]');
check('verify','[[Probes of live traffic see only A|线上探针已确认只命中 A 版]]');
function run(){
 const n=read('n'),s=1000-n,x=read('rate'),a=(90*s+80*n)/1000,b=(94*s+x*n)/1000,ok=b>=a&&x>=78,share=read('rollback')?0:read('traffic'),verified=share===0&&read('verify');
 $('verify').disabled=share!==0;
 status(b.toFixed(1)+'%',ok?'[[Both rules pass|两项门槛通过]]':'[[Stop the rollout|暂停放量]]',ok);
 function pct(title,v,color){return bar(title,v.toFixed(1)+'%',[[v,'',color],[100-v,'','']])}
 show(pct('[[A · overall|A 版整体]]',a,'blue')+pct('[[B · overall|B 版整体]]',b,b>=a?'green':'red')+
 steps([['[[B · short documents|B 版短文档]]',s*94/100+' / '+s,'blue'],['[[B · long documents|B 版长文档]]',n*x/100+' / '+n,x>=78?'green':'red'],['[[Traffic · A / B|线上流量 · A / B]]',(100-share)+'% / '+share+'%',share&&!ok?'orange':'blue']])+
 '<div class="rule"></div>'+cap(share?'[[B still serves live traffic|线上仍有 B 版流量]]':verified?'[[Live probes reach only A|抽查请求只命中 A 版]]':'[[Check which version served recent requests|还要核对最近请求实际命中的版本]]'),
 '[[B has to pass at least 78% of the long documents. In this test, long documents make up |长文档至少要到 78%。它们在评测集中的占比是 ]]'+(n/10)+'%. [[The canary share decides how many users see B, but the test mix decides the average. So before you release, look at the questions that changed and at how much the result could vary.|灰度流量决定影响面，评测集构成决定总分。发布前还要复核样本配对变化和统计不确定性。]]');
}

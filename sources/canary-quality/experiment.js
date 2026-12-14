$('intro').textContent='[[Evaluate both versions on the same short and long documents. A scores 90% and 80%. B scores 94% on short documents. The release rule allows no drop overall and at most 2 percentage points of loss on long documents.|两版评测用同一批长短文档。A 版短文档通过率 90%，长文档 80%。B 版短文档 94%。放行条件是整体不退步，长文档最多下降 2 个百分点。]]';
slider('n','[[Long documents out of 1,000|一千份中长文档数量]]',100,900,100,'',100);
slider('rate','[[B · long document pass rate|B 版长文档通过率]]',40,100,60,'%');
slider('traffic','[[Traffic sent to B|B 版灰度流量]]',0,100,5,'%');
check('rollback','[[Route traffic back to A|把流量全部切回 A 版]]');
check('verify','[[Live probes confirm only A|线上探针已确认只命中 A 版]]');
function run(){
 const n=read('n'),s=1000-n,x=read('rate'),a=(90*s+80*n)/1000,b=(94*s+x*n)/1000,ok=b>=a&&x>=78,share=read('rollback')?0:read('traffic'),verified=share===0&&read('verify');
 $('verify').disabled=share!==0;
 status(b.toFixed(1)+'%',ok?'[[Both gates pass|两项门槛通过]]':'[[Stop rollout|暂停放量]]',ok);
 function pct(title,v,color){return bar(title,v.toFixed(1)+'%',[[v,'',color],[100-v,'','']])}
 show(pct('[[A · overall|A 版整体]]',a,'blue')+pct('[[B · overall|B 版整体]]',b,b>=a?'green':'red')+
 steps([['[[B · short documents|B 版短文档]]',s*94/100+' / '+s,'blue'],['[[B · long documents|B 版长文档]]',n*x/100+' / '+n,x>=78?'green':'red'],['[[Traffic · A / B|线上流量 · A / B]]',(100-share)+'% / '+share+'%',share&&!ok?'orange':'blue']])+
 '<div class="rule"></div>'+cap(share?'[[B still serves live traffic|线上仍有 B 版流量]]':verified?'[[Only A observed in live probes|抽查请求只命中 A 版]]':'[[Check which version actually served recent requests|还要核对最近请求实际命中的版本]]'),
 '[[Long documents must reach 78%. Their share of the test set is |长文档至少要到 78%。它们在评测集中的占比是 ]]'+(n/10)+'%. [[Canary traffic changes exposure, while the evaluation mix determines the average. Inspect paired changes and uncertainty before release.|灰度流量决定影响面，评测集构成决定总分。发布前还要复核样本配对变化和统计不确定性。]]');
}

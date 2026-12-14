$('intro').textContent='[[A tiny classifier predicts a sound. The two releases swap the row IDs for cat and dog. A positive score means meow. A nonpositive score means woof. Request X started on B before the switch. Y arrives after it.|用一个小分类器判断动物叫声。两个版本对调了猫和狗的行号。得分为正输出喵，否则输出汪。请求 X 在切换前已经进入 B 版，请求 Y 在切换后到达。]]';
pick('word','[[Probe input|探针输入]]',['[[Cat|猫]]','[[Dog|狗]]']);
pick('mode','[[Routing change|切换方案]]',['[[Weights only · unsafe simulation|只换权重 · 错误示范]]','[[Complete A bundle|切回完整 A 版]]','[[Keep B|继续使用 B 版]]']);
check('valid','[[All A files verified against the manifest|A 版所有文件均通过清单核验]]',true);
check('pin','[[Keep X pinned to B|让请求 X 继续绑定 B 版]]',true);
function run(){
 const w=read('word'),m=read('mode'),pin=read('pin'),ready=read('valid'),block=m===1&&!ready;
 const v=block||m===2?1:0, tok=m===0?1:v;
 const classify=(t,v)=>{
  const row=t===1?1-w:w,score=[[2,-2],[-3,3]][v][row];
  return {row,score,sound:score>0?'[[Meow|喵]]':'[[Woof|汪]]',ok:(score>0)===(w===0)};
 };
 const y=classify(tok,v),x=classify(1,pin?1:v),version=i=>i?'B':'A';
 const result=r=>'#'+r.row+' → '+(r.score>0?'+':'')+r.score+' → '+r.sound;
 const ok=x.ok&&y.ok&&!block;
 status('Y → '+y.sound,block?'[[A not ready · still B|A 未就绪 · 留在 B]]':!y.ok?'[[Mixed bundle|制品混用]]':!x.ok?'[[X lost its version|X 跨了版本]]':m===2?'[[B remains active|仍在 B 版]]':'[[A verified|A 版验证通过]]',ok);
 show(cap('[[Components used by Y|请求 Y 使用的组件]]')+
 grid(4,['[[Tokenizer|分词器]]','[[Weights|权重]]','[[Runtime|运行时]]','[[Config|配置]]'].map((label,i)=>[version(i===1?v:tok)+'<small>'+label+'</small>',v!==tok&&i===1?'red':(i===1?v:tok)?'blue':'green']))+
 steps([['[[A · rows 0 and 1|A · 第 0、1 行]]','+2　−2','green'],['[[B · rows 0 and 1|B · 第 0、1 行]]','−3　+3','blue']])+'<div class="rule"></div>'+
 steps([['X · B / '+version(pin?1:v),result(x),x.ok?'green':'red'],['Y · '+version(tok)+' / '+version(v),result(y),y.ok?'green':'red']]),
 (block?'[[A failed validation. Keep new requests on the last complete release. |A 未通过核验，新请求继续走原来的完整版本。]]':m===0?'[[An unguarded weight swap bypasses the manifest. The tokenizer still uses B row IDs. |只换权重会绕过清单，分词器仍在用 B 的行号。]]':'[[X already encoded its input on B. Keep that bundle available until X finishes. |X 已经用 B 完成编码，要把 B 的整套文件保留到 X 结束。]]')+'[[Read tokenizer and weight versions from the trace. A correct sound alone cannot identify the version.|从记录中读回分词器和权重版本。只看叫声对不对，无法判断命中了哪一版。]]');
}

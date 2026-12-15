$('intro').textContent='[[Which way of rolling back from B to A keeps every answer right, and how can you tell which release gave it? A tiny classifier names an animal’s sound, and the two releases swap the row IDs for cat and dog. A positive score means meow and anything else means woof. Request X started on B before the switch, and request Y arrives after it. Choose the animal to send and how to roll back, then say whether A’s files passed their check and whether X stays on B.|用一个小分类器判断动物叫声。两个版本对调了猫和狗的行号。得分为正输出喵，否则输出汪。请求 X 在切换前已经进入 B 版，请求 Y 在切换后到达。]]';
pick('word','[[Probe input|探针输入]]',['[[Cat|猫]]','[[Dog|狗]]']);
pick('mode','[[How to roll back|切换方案]]',['[[Weights only · unsafe|只换权重 · 错误示范]]','[[All of release A|切回完整 A 版]]','[[Keep B|继续使用 B 版]]']);
check('valid','[[Every file of A matches its manifest|A 版所有文件均通过清单核验]]',true);
check('pin','[[Keep X on B until it finishes|让请求 X 继续绑定 B 版]]',true);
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
 status('Y → '+y.sound,block?'[[A isn’t ready, so B stays|A 未就绪 · 留在 B]]':!y.ok?'[[Mixed releases|制品混用]]':!x.ok?'[[X changed release midway|X 跨了版本]]':m===2?'[[B still serving|仍在 B 版]]':'[[A verified|A 版验证通过]]',ok);
 show(cap('[[What request Y runs on|请求 Y 使用的组件]]')+
 grid(4,['[[Tokenizer|分词器]]','[[Weights|权重]]','[[Runtime|运行时]]','[[Config|配置]]'].map((label,i)=>[version(i===1?v:tok)+'<small>'+label+'</small>',v!==tok&&i===1?'red':(i===1?v:tok)?'blue':'green']))+
 steps([['[[A · rows 0 and 1|A · 第 0、1 行]]','+2　−2','green'],['[[B · rows 0 and 1|B · 第 0、1 行]]','−3　+3','blue']])+'<div class="rule"></div>'+
 steps([['X · B / '+version(pin?1:v),result(x),x.ok?'green':'red'],['Y · '+version(tok)+' / '+version(v),result(y),y.ok?'green':'red']]),
 (block?'[[A’s files don’t match its manifest, so new requests stay on the last complete release. |A 未通过核验，新请求继续走原来的完整版本。]]':m===0?'[[Swapping only the weights skips the manifest check, and the tokenizer still uses B’s row IDs. |只换权重会绕过清单，分词器仍在用 B 的行号。]]':'[[X already turned its input into B’s IDs, so all of B has to stay loaded until X finishes. |X 已经用 B 完成编码，要把 B 的整套文件保留到 X 结束。]]')+'[[A correct sound can’t tell you which release answered, so read the tokenizer and weight versions from the trace.|从记录中读回分词器和权重版本。只看叫声对不对，无法判断命中了哪一版。]]');
}

$('intro').textContent='[[How should an agent spend its last few tool calls after a test fails? Choose the code under test, what the agent does after the failure, and how many calls it has left. The rows show each call it makes, and whether the fix ends up verified or only saved.|第一次测试已经跑完。把剩下的工具调用分给读代码、编辑和复测，看看为什么保存成功，结果却可能还没验证。]]';
pick('input','[[Code under test|被测实现]]',['[[Divide by all positions|按全部位置求平均]]','[[Already using the mask|已经按掩码求平均]]']);
pick('plan','[[What the agent does after a failure|失败后的动作]]',['[[Read, edit, retest|读代码、修改、复测]]','[[Rerun the same test|反复跑原测试]]']);
slider('budget','[[Calls left|剩余调用额度]]',0,5,2);
function run(){
 const x=[4,8,0,0],m=[1,1,0,0],sum=a=>a.reduce((u,v)=>u+v,0),target=sum(x)/sum(m),bad=sum(x)/x.length,limit=read('budget'),repeat=read('plan');
 let fixed=!!read('input'),verified=fixed,used=0;
 const rows=[['[[Initial test|首次测试]]',(fixed?target:bad)+' / '+target,fixed?'green':'orange']];
 while(!verified&&used<limit){
   used++;
   if(!repeat&&used===1)rows.push(['[[Read the divisor|读取分母]]','n = '+x.length,'blue']);
   else if(!repeat&&used===2){fixed=true;rows.push(['[[Save the patch|保存补丁]]','n = '+sum(m),'blue'])}
   else{verified=fixed;rows.push(['[[Retest|复测]]',(fixed?target:bad)+' / '+target,verified?'green':'orange'])}
 }
 const outcome=verified?'[[Verified|已验证]]':fixed?'[[Unverified|尚未验证]]':'[[Still failing|仍未通过]]';
 status(used+' / '+limit,outcome,verified);
 show(cap('[[Above, calls used out of calls allowed. Test rows show the result, then the expected value.|上方为已用次数和额度。测试行依次显示实际值、期望值。]]')+steps(rows),
 verified?(used?'[[The retest verifies the saved patch, so the agent can stop, even with calls left over.|复测通过，修复得到验证。即使还有额度，也可以结束。]]':'[[The first test already passed, so there’s nothing to edit and no reason to spend more calls.|初测已通过，无需修改或额外调用。]]'):
 fixed?'[[One more call would verify the new file. The save receipt only shows that the edit was written.|再给一次额度就能复测。保存回执只能证明文件被改过。]]':
 repeat&&used?'[[The code and its inputs don’t change, so rerunning the test only repeats the failure. Try reading the divisor instead.|本例代码和输入固定，重跑只会重复失败。试试先查分母。]]':'[[The calls ran out before any edit, so the agent should report that the check failed.|尚未修改就已用完额度，应如实报告检查失败。]]');
}

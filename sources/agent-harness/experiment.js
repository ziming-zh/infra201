$('intro').textContent='[[Which check stops a write that shouldn’t go through? The submit tool is already listed over MCP, and the review skill asks for a passing test and an approval on the exact patch being sent. Set the revision the agent wants to submit and the revisions that the test record and the approval name, and choose whether the service allows the write. Change one at a time to see which check holds the call.|MCP 已列出提交工具，Skill 要求同一版补丁通过测试并获得确认。每次只改一项，找出是谁拦下了提交。]]';
pick('rev','[[Revision to submit|要提交的版本]]',['A','B','C'],1);
pick('passed','[[Revision that passed the test|通过测试的版本]]',['A','B','C','[[None|无记录]]']);
pick('approved','[[Approved revision|人工确认的版本]]',['A','B','C','[[None|未确认]]'],3);
check('access','[[The service allows this write|服务端允许当前账号写入]]',true);
function run(){
 const rev=read('rev'),tested=read('passed'),approved=read('approved'),allow=read('access'),version=k=>['A','B','C','—'][k];
 const test=tested===rev,sign=approved===rev,sent=test&&sign,ok=sent&&allow;
 status('submit('+version(rev)+')',ok?'[[Accepted|已受理]]':sent?'[[Denied|权限不足]]':'[[Blocked|已拦截]]',ok);
 show(steps([['[[MCP · tool available|MCP · 已发现工具]]','submit','blue'],
 ['[[Harness · tested|Harness · 测试版本]]',version(tested),test?'green':'orange'],
 ['[[Harness · approved|Harness · 确认版本]]',version(approved),sign?'green':'orange'],
 ['[[Service · access|服务端 · 权限]]',!sent?'[[Not called|未调用]]':allow?'[[Allowed|通过]]':'[[Denied|拒绝]]',!sent?'':allow?'green':'red'],
 ['[[Receipts|回执数]]',Number(ok),ok?'green':'']]),
 !test?'[[No passing test covers this patch, so run the test on the revision you want to submit.|没有对应本版的通过记录。先测准备提交的版本。]]':
 !sign?'[[The test matches, but this exact revision still needs approval before it’s sent.|测试记录相符。发送前还得确认当前版本。]]':
 !allow?'[[Both of the harness’s checks passed, but the service still refused the write, because a skill can’t grant access.|本地两项都通过了，但服务端拒绝写入。Skill 无法给账号授权。]]':
 '[[The request names the exact revision that both records cover. Change the target to see which checks have to run again.|请求明确指定了通过测试且已确认的版本。试试切换目标，看看哪些检查需要重做。]]');
}

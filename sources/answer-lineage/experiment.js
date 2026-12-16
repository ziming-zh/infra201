$('intro').textContent='[[Which step turned 18 boxes into a wrong answer? The scanned sheet says 18 boxes of paper, and the assistant answers from whatever text the search returns. The question and the model stay the same. Pick the parser that reads the scan and the index the assistant searches, either a saved snapshot or one rebuilt with your parser, and switch off staff access to see what the access filter does.|扫描件上明明写着 18 箱纸。助手根据检索到的文字作答。固定问题、模型和访问规则，切换解析器，再选择索引实际读到的内容。]]';
pick('parser','[[Parser for this replay|重放解析器]]',['[[A · earlier|A · 旧版]]','[[B · candidate|B · 新版]]'],1);
pick('index','[[Index the assistant searches|助手读取的索引]]',['[[J · saved from parser B|J · 之前保留的 B 版结果]]','[[I · saved from parser A|I · 之前保留的 A 版结果]]','[[Rebuilt with the chosen parser|用当前解析结果重建]]']);
check('allowed','[[Staff may read this document|员工有权读取该文档]]',true);
function run(){
 const ok=read('allowed'),p=read('parser'),mode=read('index'),raw=18,extract=p?13:18,index=[13,18,extract][mode],answer=ok?index:null;
 const pass=answer===raw&&extract===raw,live=mode===2;
 const tag=!ok?'[[Access filtered|权限过滤]]':answer!==raw?'[[Wrong answer|回答错误]]':extract!==raw?'[[Parser still wrong|解析仍有误]]':live?'[[Replay passes|重放通过]]':'[[Rebuild to check|重建后再验]]';
 status(ok?answer+' [[boxes|箱]]':'[[No evidence|无可用证据]]',tag,!ok?null:pass);
 const val=(v)=>ok?String(v):'—';
 show(steps([
  ['[[01　Authorized test scan|01　授权测试扫描件]]',val(raw),'blue'],
  ['[[02　Extracted text|02　提取结果]] · '+(p?'B':'A'),val(extract),ok&&extract!==raw?'red':'blue'],
  ['[[03　Retrieved text|03　检索片段]] · '+['J','I','[[new|重建]]'][mode],val(index),!ok?'':index!==raw?'red':'green'],
  ['[[04　Model M|04　模型 M]]',val(answer),!ok?'':answer===raw?'green':'orange']]),
 !ok?'[[Without permission, the search has to leave this page out. For the test, give back the original access instead of getting around the filter.|无权限时应排除该页。请在受控实验中恢复原有权限，不能绕过过滤器。]]':
 !live?'[[This index is a saved snapshot, so switching the parser doesn’t change the text stored in it. Choose the rebuild to test the whole path.|索引仍是旧快照。只换解析器不会改变已入库的内容。选择重建，才能检验整条路径。]]':
 pass?'[[With parser A, the extracted text and the answer both say 18 again. Keep a scrubbed test scan you’re allowed to use, and check both places with it.|A 版让提取结果和最终答案都回到 18。用授权且脱敏的样本同时检查这两个位置。]]':
 '[[The number first goes wrong when the text is extracted. Rebuild the same way, switch only the parser to A, and compare again.|最早的偏差发生在解析阶段。保持重建方式不变，只把解析器换回 A，再比较一次。]]');
}

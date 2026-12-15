$('intro').textContent='[[Did the data or the code cause the spike? Two GPUs replay two batches from the same weights, under the original code and under the new code. The spike batch ends with question X, which asks for the color of a blue square, and the control batch swaps X for an ordinary question. Pick what went wrong with X, then try fixing the label, or dividing by the wrong count, and watch the four means. The original run recorded 3.8.|两张卡从同一份权重出发，每道题只给答案计分。把对照批次的最后一题换成 X，问的是蓝色方块的颜色。用两套实现分别重放两批数据。最初记录到的尖峰均值是 3.8。]]';
pick('cause','[[Why does X score so badly?|X 题发生了什么变化？]]',['[[Its label is wrong in both runs|两套实现都用了错误标注]]','[[The new code scores a prompt token instead|仅新实现误把提问位置计入损失]]','[[It’s a hard question with a correct label|题目很难，标注正确]]']);
check('repair','[[Check the source and fix the label if it’s wrong|核对原题，纠正错误标注]]');
check('skew','[[Divide by all 8 positions by mistake|误用全部 8 个位置作分母]]');
function run(){
 const cause=read('cause'),repair=read('repair'),skew=read('skew'),fixed=cause===0&&repair;
 const ordinary=12,high=116,div=skew?8:4;
 const last=(row,col)=>row===0||fixed||(cause===1&&col===0)?ordinary:high;
 const series=(r,c)=>[ordinary,ordinary,ordinary,last(r,c)];
 const avg=(r,c)=>series(r,c).reduce((a,v)=>a+v,0)/(10*div);
 const fmt=n=>n.toFixed(skew?2:1);
 const num=avg(1,1);
 const row=r=>grid(3,[[r?'[[With X|含 X]]':'[[Control|对照]]',''],...[0,1].map(c=>[fmt(avg(r,c)),skew?'red':last(r,c)===high?'orange':'blue'])]);
 const labels=['P','Q','R','X'];
 const changed=cause===1;
 status(fmt(num),skew?'[[Wrong denominator|分母错误]]':fixed?'[[Label fixed|已修正标注]]':changed?'[[Needs the code and the input|输入和实现共同影响]]':'[[Follows the batch|随批次变化]]',skew?false:fixed?true:null);
 const result=skew?'[[Only four positions are scored, so divide by four, and fix that before you compare the two runs.|只有四个答案计分，先把分母改回四，再比较两次结果。]]':fixed?'[[The source says blue, so correcting the target brings both means down. Keep the wrong and the corrected example as a regression test.|核对原图后，答案应该是蓝色。修正后两版均值都降下来了。保留修正前后的样本作回归测试。]]':changed?'[[The label is already correct. Compare the masks, and you’ll see the new code scores a prompt token for X instead of the answer.|标注正确。比较掩码就能发现，新实现在 X 题上把计分位置移到了提问里。]]':cause===2?'[[The label matches the source. A hard example can give exactly the same table as a wrong label, which is why you read the source before changing anything.|标注符合原图。难题和错标样本可以产生完全相同的对照表。]]':'[[Both versions of the code spike on X. Check the label against the source before you change it.|两套实现碰到 X 都出现尖峰。先核对原图和标注，确认是否要改。]]';
 const wrong=cause===0&&!fixed;
 show(grid(3,[['[[Batch|批次]]',''],['[[Original|原实现]]',''],['[[New|新实现]]','']])+row(0)+row(1)+'<div class="rule"></div>'+
 cap('[[New code, loss at each scored position|新实现 · 每个计分位置的损失]]')+
 grid(4,series(1,1).map((v,i)=>[labels[i]+' · '+(v/10).toFixed(1)+'<small>'+(i===3&&changed?'[[prompt|提问]]':'[[answer|答案]]')+'</small>',v===high?'orange':'blue']))+
 steps([['[[Recorded target for X|X 的目标答案]]',wrong?'[[red|红色]]':'[[blue|蓝色]]',wrong?'orange':'blue'],['[[Loss sum ÷ denominator|损失之和 ÷ 分母]]',(num*div).toFixed(1)+' ÷ '+div+' = '+fmt(num),skew?'red':'blue']]),result);
}

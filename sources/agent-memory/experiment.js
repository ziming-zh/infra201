$('intro').textContent='[[Can a remembered shortcut get the right mean for the wrong reason? The four losses stay the same. The slider moves the line between real losses and padding, and the menu picks which memory the agent reuses, so you can see when each one gets the mean right.|固定四个损失值，移动有效位置和补位之间的分界。上次的答案对了，做法就一定可靠吗？]]';
slider('valid','[[Valid positions from the left|从左起几个位置有效]]',2,4,3);
pick('method','[[Which memory carries over?|沿用哪条记忆？]]',['[[Drop every zero|删去所有的零]]','[[Read the current mask|先读本批掩码]]','[[Reuse the previous mask|直接用上批掩码]]']);
function run(){
 const x=[4,8,0,0],k=read('valid'),how=read('method'),mask=x.map((_,i)=>i<k),keep=x.map((v,i)=>how===0?v!==0:how===1?mask[i]:i<2);
 const calc=m=>{const a=x.filter((_,i)=>m[i]),n=a.length,s=a.reduce((a,b)=>a+b,0);return {value:s/n,exp:s+' ÷ '+n+' = '+s/n}};
 const actual=calc(keep),correct=calc(mask),ok=actual.value===correct.value;
 status(String(actual.value),!ok?'[[Wrong mean|均值错误]]':how===1?'[[Mask checked|已核对掩码]]':'[[Right by chance|碰巧算对]]',ok&&how===1?true:ok?null:false);
 show(cap('[[Loss|损失值]]')+grid(4,x.map(v=>[v,'blue']))+
 cap('[[Current mask|本批掩码]]')+grid(4,mask.map(v=>[+v,v?'green':'']))+
 cap('[[Positions the chosen rule counts|选定做法实际计入的位置]]')+grid(4,keep.map((v,i)=>[+v,mask[i]!==v?'red':v?'green':'']))+
 steps([['[[Chosen rule|选定做法]]',actual.exp,ok?'green':'orange'],['[[By the current mask|按本批掩码]]',correct.exp,'green']]),
 how===1?'[[Reading the current mask keeps every valid zero, wherever the boundary moves.|移动分界线，按本批掩码求平均，始终能保留有效的零。]]':ok?
 '[[For now both zeros are padding, so the answer happens to come out right. Move the boundary one place to the right.|目前两个零都是补位。把分界向右移一格试试。]]':'[[A valid zero changes what you divide by. Reuse the procedure, but read this batch’s mask.|有效的零也要计入分母。可以沿用计算步骤，掩码得读这一次的。]]');
}

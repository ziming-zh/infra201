$('intro').textContent='[[Replay a return decision with four quantization levels. The model answers yes above 0.8 for channel group A and above 4 for group B. Try repairing B without losing a correct answer in A.|用四档量化重放退货判断。A 组通道的激活值超过 0.8 就能退，B 组要超过 4。试着修复 B 组，看看能不能保住 A 组原本答对的题。]]';
pick('mode','[[Activation precision|激活精度]]',[
  '[[Shared range, 0 to 3|统一窄范围，0 到 3]]',
  '[[Shared range, 0 to 6|统一宽范围，0 到 6]]',
  '[[Separate scales by group|按通道组分别设 scale]]',
  '[[Keep high precision in this layer|这一层保留高精度激活]]'
]);
slider('limit','[[P95 latency limit|P95 延迟上限]]',8,16,12,' ms');
slider('memory','[[Peak memory limit|峰值显存上限]]',7,13,10,' GiB');
pick('detail','[[Inspect a held-out example|展开查看一道测试题]]',
 ['[[Short|短题]]','[[Long|长题]]'].flatMap(t=>[1,2,3,4].map(i=>t+' '+i)),6);
const cases=[[[0,.3,false],[0,.85,true],[0,1.1,true],[1,3.7,false]],
             [[0,.4,false],[1,3.6,false],[1,5.15,true],[1,5.75,true]]];
function run(){
 const mode=read('mode'),i=read('detail'),t=[.8,4],names=['A','B'];
 const [lat,mem]=[[9,8],[9,8],[11,9],[14,11]][mode];
 const [ta,ma]=[read('limit'),read('memory')];
 const spacing=[[1,1],[2,2],[1,2],[0,0]][mode];
 const assess=([g,x,key])=>{
  const d=spacing[g],v=d?Math.min(3,Math.round(x/d))*d:x,yes=v>t[g];
  return {g,x,key,v,yes,pass:yes===key};
 };
 const rows=cases.map(a=>a.map(assess)),total=rows.flat().filter(a=>a.pass).length;
 const row=rows.flat()[i],ok=total===8&&lat<=ta&&mem<=ma;
 const yesNo=b=>b?'[[Yes|能退]]':'[[No|不能退]]';
 const labels=['[[Short prompts|短提示词]]','[[Long prompts|长提示词]]'];
 status(total+' / 8',total<8?'[[Accuracy loss|仍有错题]]':ok?'[[All targets met|三项达标]]':'[[Over budget|开销超标]]',ok);
 let fig=cap('[[Available levels per group|各组可表示的数值]]')+
    grid(2,spacing.map((d,j)=>[names[j]+'<small>'+(d?[0,d,2*d,3*d].join(' · '):'[[High precision|高精度]]')+'</small>','blue']));
 rows.forEach((r,k)=>{
  fig+=cap(labels[k]+'　'+r.filter(x=>x.pass).length+' / '+r.length)+
    grid(4,r.map(({x,g,v,pass},j)=>[(pass?'✓ ':'✕ ')+names[g]+(i===4*k+j?' ↓':'')+'<small>'+x+' → '+v+'</small>',pass?'green':'red']));
 });
 const title=labels[Math.floor(i/4)]+' '+(i%4+1)+'　·　'+names[row.g]+'　'+row.v+(row.yes?' > ':' ≤ ')+t[row.g];
 fig+=steps([[title,yesNo(row.yes)+' / '+yesNo(row.key),row.pass?'green':'red'],
   ['[[P95 latency|P95 延迟]]',lat+' / '+ta+' ms',lat<=ta?'green':'red'],
   ['[[Peak memory|峰值显存]]',mem+' / '+ma+' GiB',mem<=ma?'green':'red']]);
 const detail='[[The selected row shows prediction / expected answer. |箭头所指题目的结果按“预测 / 标准答案”排列。]]';
 const note=[
  '[[The upper limit of 3 clips the large values. The model can never say yes for B. Try raising the limit to 6.|上限是 3，较大的激活值都被截断了。B 组不可能答出能退。把上限调到 6 再看。]]',
  '[[Doubling the spacing sends 0.85 to zero. Compare separate scales for A and B.|量化间距翻倍，0.85 被舍入到零。试试给 A 组和 B 组分别设 scale。]]',
  '[[A uses spacing 1 and B uses 2. The kernel in this simulation supports both scales. Check that the extra work fits your budget.|A 组的间距是 1，B 组是 2。模拟的 kernel 支持这两组 scale，还要看新增的开销能否接受。]]',
  '[[Higher precision preserves the activations. Compare the simulated latency and memory cost with separate scales.|高精度保留了原来的激活值。和分组设置 scale 的方案比一比，看看模拟延迟和显存开销相差多少。]]'
 ][mode];
 show(fig,detail+note+'[[ These eight checks illustrate a held-out test. Choose scales on separate calibration data.|这里的八道题只演示验收过程。选 scale 时要另外准备校准样本。]]');
}

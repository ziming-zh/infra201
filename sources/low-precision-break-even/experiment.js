$('intro').textContent='[[Hold shape and accuracy fixed. The original layer takes ten time units. Compare serial costs and check whether a layout change simply moves work upstream.|输入形状和精度标准固定，原层用十格时间。比较各段串行耗时，检查改布局后是否把开销转给了上游。]]';
slider('mult','[[Multiply|乘法]]',3,10,6);
slider('scale','[[Scaling|缩放]]',0,7,4);
slider('pack','[[Packing|重排]]',0,5,2);
check('write','[[Write the layout directly|上游直接写出所需布局]]');
slider('extra','[[Extra upstream work|上游增加的时间]]',0,5,0);
function run(){
 const mult=read('mult'),s=read('scale'),write=read('write'),p=write?0:read('pack'),u=write?read('extra'):0,total=mult+s+p+u,limit=10-mult;
 $('extra').closest('.field').hidden=!write;$('pack').closest('.field').hidden=write;
 const max=Math.max(total,10);
 status(total+' / 10',total<10?'[[Faster|提速]]':total>10?'[[Slower|变慢]]':'[[Tied|持平]]',total<=10);
 show(bar('[[Baseline|基线]]','10',[[10,10,'blue'],[max-10,'','']])+bar('[[Candidate|新方案]]',''+total,[[u,u,'red'],[s,s,'orange'],[p,p,'green'],[mult,mult,'blue'],[max-total,'','']])+
 steps([['[[Multiply|乘法]]',mult,'blue'],['[[Scaling|缩放]]',s,'orange'],[write?'[[Upstream|上游]]':'[[Packing|重排]]',p+u,write?'red':'green']]),
 '[[Break-even overhead|持平开销]] = 10 − '+mult+' = '+limit+'[[. Actual overhead|。实际开销]] = '+(s+p+u)+'[[. Count extra time in the preceding operator if you change its output layout.|。改上游输出布局时，记得把上游多花的时间算回来。]]');
}

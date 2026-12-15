$('intro').textContent='[[How many bytes does one token send, and how much time can overlap save? The token picks experts A and B. Choose where B sits, and whether the dispatch sends once per destination GPU, to see the copies. Then set the dispatch and compute times to see what overlapping two chunks saves. Only the activations going out are counted, not the routing metadata or the return path.|一个 token 选中 A 和 B。试着把 B 移到另一张卡，再让两个等大的分块交叠执行。只统计发出的激活载荷，路由元数据和回传另计。]]';
pick('place','[[Expert placement|专家放置]]',['[[Both on GPU 1|都在 GPU 1]]','[[A on GPU 1, B on GPU 2|A 在 GPU 1，B 在 GPU 2]]']);
check('dedup','[[Send once per destination GPU|同一目的卡只发一份激活]]',true);
slider('weight','[[Router weight for A|专家 A 的路由权重]]',0,100,25,'%',5);
slider('send','[[Dispatch time per chunk|每块分发耗时]]',1,8,2,' ms');
slider('compute','[[Expert compute time per chunk|每块专家计算耗时]]',1,8,3,' ms');
check('overlap','[[Overlap independent chunks|重叠执行两个独立分块]]',true);
function run(){
 const many=read('place'),copies=read('dedup')&&!many?1:2,a=read('weight')/100,b=1-a;
 const d=read('send'),c=read('compute'),ov=read('overlap'),full=2*(d+c),save=ov?Math.min(d,c):0;
 const end=full-save,second=ov?d:d+c,last=end-c;
 status(copies*8+' KiB','[[Expert calls|专家计算]] × 2',null);
 const blank=n=>[n,'',''];
 show(cap('[[One 4096-wide BF16 vector = 8 KiB|一个 4096 维 BF16 向量占 8 KiB]]')+
 grid(2,[['A · GPU 1<br><small>'+a.toFixed(2)+' × 8</small>','blue'],['B · GPU '+(1+many)+'<br><small>'+b.toFixed(2)+' × 4</small>','green']])+
 steps([['[[Weighted sum|加权合并]]', (8*a+4*b).toFixed(2),'green']])+'<div class="rule"></div>'+
 bar('[[Dispatch|分发]]',end+' ms / '+full+' ms',[[d,'D₁','blue'],blank(second-d),[d,'D₂','blue'],blank(full-second-d)])+
 bar('[[Compute|计算]]','[[Saved|节省]] '+save+' ms',[blank(d),[c,'C₁','green'],blank(last-d-c),[c,'C₂','green'],blank(save)]),
 (many?'[[With direct dispatch, each different destination GPU needs its own copy.|直接分发到两张不同的卡，各要一份。]]':copies===1?'[[The receiving GPU hands its one copy to both experts.|接收卡按两条路由在本地展开。]]':'[[Both copies go to the same GPU, so one of them is wasted.|两份相同激活都发到了同一张卡。]]')+
 ' [[The time sliders don’t follow the byte count. The overlap assumes separate buffers and no contention, and even then the first dispatch and the last computation can’t be hidden.|时间滑块独立于字节数。理想重叠假设缓冲区独立且无资源争用。首块分发和末块计算仍要花时间。]]');
}

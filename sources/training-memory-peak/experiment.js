$('intro').textContent='[[Keep 16 GiB of model state on one GPU. Compare four saved tensors per layer with one. Adjust the optimizer workspace until recomputation no longer lowers the peak.|单卡模型状态常驻 16 GiB。对照每层保存 4 个张量和只保留 1 个张量两种方案。调大优化器工作区，看看重算什么时候无法再降低峰值。]]';
slider('batch','[[Local microbatch|单卡微批大小]]',1,8,2);
slider('length','[[Tokens per sequence|序列长度]]',512,8192,2048,'',512);
slider('workspace','[[Update workspace|更新时的临时空间]]',0,8,2.5,' GiB',.25);
slider('scratch','[[Extra scratch for recompute|重算额外临时空间]]',0,3,0,' GiB',.25);
function run(){
 const b=read('batch'),s=read('length'),u=read('workspace'),r=read('scratch'),tensor=b*s*2048*2/1024**2,layerSet=tensor*32/1024;
 const a=[16+4*layerSet,16+4*layerSet+1,16+u],z=[16+layerSet,16+layerSet+1+r,16+u];
 const peak=v=>Math.max(...v),delta=peak(a)-peak(z),gib=x=>x+' GiB',tag=delta<0?'[[Peak rose|峰值上升]]':delta===0?'[[Peak unchanged|峰值持平]]':'[[Peak fell|峰值下降]]';
 status(peak(a)+' → '+gib(peak(z)),tag,delta>0);
 const phases=['[[Forward|前向]]','[[Backward|反向]]','[[Update|更新]]'];
 show(cap('[[One tensor|一个张量]] · '+b+' × '+s+' × 2048 × 2 B = '+tensor+' MiB')+
 steps(phases.map((name,i)=>[name,a[i]+' → '+gib(z[i]),z[i]===peak(z)?'orange':'']))+
 '<div class="rule"></div>'+cap('[[Orange marks the highest new total|橙色标记重算后的峰值阶段]]')+
 steps([['[[Fewer saved activations|少存激活值]]',gib(3*layerSet),'blue'],['[[Peak reduction|整步峰值降幅]]',gib(delta),delta>0?'green':'orange']]),
 '[[Each of 32 layers saves distinct tensors. Backward uses 1 GiB of scratch on both paths before extra recomputation space. The update runs after the activations are released. Time the step as well.|32 层各自保存独立张量。反向基础临时空间均为 1 GiB，重算的额外开销另加。更新前激活值已经释放。还需复测单步时间。]]');
}

const nextLesson=document.documentElement.lang.startsWith('zh')?'../../allocator-fragmentation/zh/index.html#ledger':'../allocator-fragmentation/index.html#ledger';
document.querySelector('main').insertAdjacentHTML('beforeend','<p style="margin-top:22px;padding-top:18px;border-top:1px solid var(--line-2)">[[This model adds up live tensors. How much memory does the allocator keep? How much does the whole GPU use?|这里相加的是存活张量。分配器还保留了多少显存？整张卡又用了多少？]]　<a style="font-weight:650" href="'+nextLesson+'">[[Compare max allocated, max reserved and device used|对照 max allocated、max reserved 和 device used]] →</a></p>');

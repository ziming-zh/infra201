$('intro').textContent='[[Keep the request at 3 GiB. Try clearing the cache, then change the order of allocations in a fresh run. Which readings explain why the second run succeeds?|先保留 3 GiB 的申请，试一次清缓存。再换个顺序分配预取缓冲区，重跑一遍。哪些读数能解释第二次为什么成功？]]';
pick('policy','[[Change one thing|一次只改一项]]',[
 '[[Baseline · prefetch in the middle|原始布局 · 预取在中间]]',
 '[[Call empty_cache() only|仅调用 empty_cache()]]',
 '[[Allocate prefetch first at one end|预取先分配在一端]]',
 '[[Release prefetch after last use|用完就释放预取缓冲区]]',
 '[[Reuse scratch in 2 GiB chunks|按 2 GiB 分块复用]]'
]);
slider('ask','[[Requested workspace|所需临时空间]]',1,7,3,' GiB');
slider('external','[[Outside this allocator|分配器之外的占用]]',0,2,2,' GiB',.5);
$('controls').insertAdjacentHTML('beforeend','<p class="hint">[[One 24 GiB GPU. The native allocator holds 16 GiB of live data plus one 6 GiB segment. All frees have completed. The model ignores rounding and private pools.|单卡 24 GiB。原生分配器里有 16 GiB 常驻数据，另有一个 6 GiB 的段。释放操作均已完成。示例忽略取整和私有内存池。]]</p><div class="rule"></div>');
const unit=n=>n+' GiB',diff=(a,b)=>a+' − '+b+' = '+unit(a-b);
const gap=n=>[n,'[[Free|空闲]] '+n,'green'],prefetch=[2,'[[Prefetch|预取]] 2','orange'];
const choice=[
 '[[A live buffer separates the free blocks. They cannot be combined for a single allocation.|预取缓冲区仍在使用，两侧的空闲块无法拼成一块。]]',
 '[[The live buffer pins the segment. Clearing the cache releases 0 GiB here. It can return fully idle segments to the driver.|预取缓冲区还在用，这段显存交不回驱动。此时清缓存只能归还 0 GiB。整段空闲时才有机会归还。]]',
 '[[Rerunning with a different allocation order leaves adjacent blocks that coalesce. No live tensor moves at runtime.|重新运行时先分配预取缓冲区，空闲块相邻，能合并成一块。运行中没有搬动存活的张量。]]',
 '[[Wait for the final consumer on every stream. Dropping the last reference then makes the full segment reusable. Check whether reduced prefetch slows the step.|确认所有流上的最后一次使用都结束后，释放最后一个引用，整段就能复用。复测减少预取对单步时间的影响。]]',
 '[[Only use this for a separable operation. Reuse a single workspace and check both results and step time.|只适用于能分块的算子。串行复用工作区，检查结果和单步时间。]]'
];
function run(){
 const mode=read('policy'),request=read('ask'),out=read('external'),released=mode===3,chunk=mode===4;
 const blocks=released?[gap(6)]:mode===2?[prefetch,gap(4)]:[gap(2),prefetch,gap(2)];
 const free=blocks.filter(b=>b[2]==='green').map(b=>b[0]),total=free.reduce((a,v)=>a+v,0);
 const largest=Math.max(...free),reserved=22,allocated=reserved-total,device=reserved+out,driver=24-device;
 const demand=chunk?Math.min(2,request):request,reuse=largest>=demand;
 const reclaim=!reuse && released && driver+total>=demand,ok=reuse||reclaim;
 const pieces=chunk?Array.from({length:Math.ceil(request/2)},(_,i)=>Math.min(2,request-i*2)):[request];
 const reason=reclaim?'[[Return segment and retry|归还整段后重试]]':ok?'[[Fits in one block|单块可容纳]]':demand>total+driver?'[[Insufficient capacity|总容量不足]]':'[[No single block fits|没有足够大的单块]]';
 status(ok?'[[Success|申请成功]]':'OOM',reason,ok);
 const limit=reuse?' ≥ ':' < ';
 const content=bar('[[Before allocation · one segment|申请前 · 一个显存段]]','6 GiB',blocks)+
 steps([['[[Largest block vs. demand|最大块与本次需求]]',unit(largest)+limit+unit(demand),reuse?'green':reclaim?'orange':'red'],
 ['[[Idle / inactive split|空闲总量 / 空闲分块]]',unit(total)+' / '+unit(released?0:total),''],
 ['[[Driver free|驱动剩余]]',unit(driver),'']])+
 (chunk?'<div class="rule"></div>'+cap('[[Serial chunks|串行分块]]　'+pieces.join(' + ')+' = '+unit(request)):'')+
 '<div class="rule"></div>'+cap('[[Before request · peaks since reset, plus one device sample|申请前 · 重置以来的两个峰值和一次整卡采样]]')+
 grid(3,[['max<br>allocated<small>19 GiB</small>','blue'],['max<br>reserved<small>22 GiB</small>','orange'],['device<br>used<small>'+unit(device)+'</small>','green']])+
 '<div class="rule"></div>'+cap('[[Same instant · current readings|同一时刻 · 当前读数]]')+
 steps([['reserved − allocated',diff(reserved,allocated),''],['device used − reserved',diff(device,reserved),'']]);
 const note=reclaim?'[[The idle segment can return to the driver. With the remaining free memory this is enough for a fresh allocation in the simplified model.|整段空闲后可以归还给驱动。和驱动原有的剩余空间合计，本算例里足以重新申请一整段。]]':(!ok&&demand>total+driver)?'[[Even all available bytes together would fall short. Reduce live memory or the size of the request.|所有可用空间加起来也不够。需要减少同时存活的数据或降低申请量。]]':choice[mode];
 show(content,note);
}
const guide=`
<style>
.memory-notes{margin-top:24px;max-width:100%;overflow-wrap:anywhere}
.memory-notes details{border-top:1px solid var(--line-2);padding:15px 0}
.memory-notes summary{font-weight:680;cursor:pointer}
.memory-notes p{margin:12px 0;line-height:1.75;max-width:91ch}
.memory-notes pre{white-space:pre;overflow:auto;max-width:100%;background:var(--panel);padding:20px;border-radius:12px;font:14px/1.65 ui-monospace,monospace}
.memory-notes code{font-size:.94em}
#figure .step{overflow-wrap:anywhere}
#figure .tile{display:block;line-height:1.32}
#figure .tile small{display:block;font-size:1.05em;font-weight:750;margin-top:6px}
@media(max-width:540px){#figure .step{grid-template-columns:minmax(0,1fr);gap:2px}#figure .step span:last-child{font-size:18px}#figure .tile{font-size:clamp(11px,3vw,14px)}}
</style>
<div class="memory-notes">
<details open><summary>[[Which readings can I subtract?|哪些数可以相减？]]</summary>
<p><a href="https://docs.pytorch.org/docs/main/generated/torch.cuda.memory.max_memory_allocated.html">max allocated</a> [[is peak live tensor memory in this process on the selected GPU since the last reset.|是上次重置以来，本进程在这张卡上存活张量的显存峰值。]]
<a href="https://docs.pytorch.org/docs/main/generated/torch.cuda.memory.max_memory_reserved.html">max reserved</a> [[is the peak amount held by the caching allocator in the same window. It includes in-use memory. These peaks can occur at different times. Here 22 − 19 = 3 GiB tells us little about the current layout.|是同一窗口内缓存分配器持有显存的峰值，已经包含使用中的显存。两个峰值可以错峰，22 − 19 = 3 GiB 无法说明现在的空闲块布局。]]</p>
<p>[[At one instant, reserved minus allocated includes reusable cache and may include blocks awaiting work on other streams. Inspect the snapshot for block states.|同一时刻的 reserved 减 allocated 包括可复用缓存，还可能包含等待其他流完成才能释放的块。要从快照查看各块的状态。]]</p>
<p><a href="https://docs.pytorch.org/docs/main/generated/torch.cuda.device_memory_used.html">device used</a> [[samples the entire device right now. Compare it with current reserved on the same GPU. Check other processes, CUDA contexts and direct allocations such as NCCL buffers. To estimate device peak, sample throughout the step. Short spikes may be missed.|采样的是整卡当前用量。与同卡当前的 reserved 对照，排查其他进程、CUDA 上下文和 NCCL 等库直接分配的显存。要估整卡峰值，需要覆盖全步的连续采样，短暂尖峰仍可能漏掉。]]</p>
</details>
<details><summary>[[Measure one training step with PyTorch|用 PyTorch 量一个训练步]]</summary>
<p>[[Warm up the optimizer first. Replace train_step with your full step on the same input. Read the counters close together on a quiet device. The reads are sequential. Resetting peaks does not free memory or clear accumulated retry counters.|先预热到优化器状态已经建立。把 train_step 换成自己的完整训练步，固定输入。尽量在设备静止时连续读取，几次调用仍有时间差。重置峰值不会释放显存，也不会清空重试计数。]]</p>
<pre><code>import torch
c = torch.cuda
d = c.current_device()
GiB = 1024 ** 3

def sample():
    return dict(allocated=c.memory_allocated(d) / GiB,
                reserved=c.memory_reserved(d) / GiB,
                device_used=c.device_memory_used(d) / GiB)

c.synchronize(d)
before = c.memory_stats(d)
c.reset_peak_memory_stats(d)
print("start GiB", sample())
train_step()
c.synchronize(d)
print("end GiB", sample())
print("max allocated GiB", c.max_memory_allocated(d) / GiB)
print("max reserved GiB", c.max_memory_reserved(d) / GiB)
after = c.memory_stats(d)
if c.memory.get_allocator_backend() == "native":
    print("inactive split GiB",
          after["inactive_split_bytes.all.current"] / GiB)
    for key in ("num_alloc_retries", "num_ooms"):
        print(key, after[key] - before[key])</code></pre>
<p>[[These two device samples only cover the endpoints. Some |这里只采样了整卡的起点和终点。部分 ]]<a href="https://docs.pytorch.org/docs/main/generated/torch.cuda.memory.memory_stats.html">memory_stats</a>[[ counters are meaningful only for the native allocator. Time clean runs separately.| 计数只适用于原生分配器。关闭诊断后再单独计时。]]</p>
</details>
<details><summary>[[How to investigate an OOM and test a fix|发生 OOM 时如何取证、验证改动]]</summary>
<p>[[Enable history before reproducing the failure. Inspect the OOM event in the snapshot’s allocator history. Match the request against usable blocks on the right stream and pool, driver free memory and releasable segments. Look for live allocations that keep free pieces apart.|复现前打开历史记录。在快照的分配器历史中找到 OOM 事件。核对申请大小、对应流和内存池里能用的块、驱动剩余空间及可归还的段。找出隔开空闲块的存活对象。]]</p>
<pre><code>import torch
mem = torch.cuda.memory
mem._record_memory_history(max_entries=100000)
try:
    train_step()
finally:
    mem._dump_snapshot("step.pickle")
    mem._record_memory_history(enabled=None)</code></pre>
<p>[[These diagnostic APIs may vary by version. Review the |诊断接口可能随版本变化。请参阅 ]]<a href="https://docs.pytorch.org/docs/main/torch_cuda_memory.html">[[snapshot guide|快照指南]]</a>[[. The snapshot only covers allocations tracked by PyTorch. A high inactive split value and increasing allocation retries are clues. Compare the largest suitable block and the triggering request in the trace.|。快照只覆盖 PyTorch 分配器跟踪的分配。空闲分块较多、重试增加都是线索，仍需对照失败申请和当时最大的可用块。]]</p>
<p>[[If sizes vary, bucket lengths and reuse workspace. Check padding cost. On supported builds, try |尺寸波动时，先按长度分桶、复用工作区，检查填充成本。环境支持时可在进程启动前单独试验 ]]<code>PYTORCH_ALLOC_CONF=expandable_segments:True</code>[[ before startup. This option is experimental. Only consider |，该选项仍为实验性功能。只有在原生分配器持续出现 OOM 且有大量空闲分块时，再评估 ]]<code>max_split_size_mb</code>[[ as a last resort for persistent OOMs with large inactive splits on native. The async backend ignores that split limit. See |。cudaMallocAsync 后端忽略这项切分限制。参阅 ]]<a href="https://docs.pytorch.org/docs/main/notes/cuda.html#memory-management">[[allocator options|分配器配置]]</a>[[ and |与 ]]<a href="https://docs.pytorch.org/docs/main/generated/torch.cuda.memory.empty_cache.html">empty_cache()</a>[[. Replay the same order. Compare failures, retry deltas, outputs and timing on completed steps.|。按相同顺序复测，比较失败次数、重试增量，并对照跑完步骤的输出和时间。]]</p>
</details>
</div>`;
document.querySelector('main').insertAdjacentHTML('beforeend',guide);

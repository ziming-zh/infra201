$('intro').textContent='[[How much faster does prefill get when the KV cache moves to FP8? In a prefill that takes 100 ms, set how long attention and the cache writes take, how much faster FP8 attention runs, and how much the conversion adds. Tick the box to store FP8 without changing the attention math. Both paths store the same KV bytes, and the times are simulated. For a real test, run the same tokens on the same device, with the same prefix reuse and warm-up.|基线 prefill 用时 100 毫秒。对照只换 KV 存储和同时改变注意力计算的两条路径。两者存下的 KV 字节数相同。实测时固定设备、batch、token 编号、前缀命中和预热条件。]]';
slider('attention','[[Attention and cache writes in BF16|原注意力与缓存写入]]',5,90,20,' ms');
slider('factor','[[Attention speedup, not counting conversion|该段加速比，未计转换]]',0.5,4,2,'×',0.25);
slider('over','[[Extra conversion time|额外转换时间]]',0,25,2,' ms');
check('storage','[[Change only the storage format|只改存储格式]]');
function run(){
 const a=read('attention'),b=100-a,k=read('storage')?1:read('factor'),d=read('over'),t=b+a/k+d;
 $('factor').disabled=read('storage');
 const fmt=x=>+x.toFixed(2),mx=Math.max(100,t,100+d);
 const lane=(name,x,z)=>bar(name,fmt(b+x+z)+' ms',[[b,'','blue'],[x,'','green'],[z,'','orange'],[mx-b-x-z,'','']]);
 status(fmt(t)+' ms',fmt(100/t)+'×  ·  '+(t>100?'+':'')+fmt(t-100)+'%',t==100?null:t<100);
 show(cap('[[Other work · attention and cache writes · conversion|其余工作 · 注意力与写入 · 额外转换]]')+
 lane('BF16',a,0)+lane('[[FP8 storage only|仅 FP8 存储]]',a,d)+lane('[[Selected path|选中路径]]',a/k,d)+
 steps([['[[Other work|其余工作]]',b+' ms','blue'],[a+' ÷ '+k,fmt(a/k)+' ms','green'],['[[Conversion|转换]]','+'+d+' ms','orange'],['[[KV cache size|键值数据量]]','1 GiB → 512 MiB','']]),
 '[[Prefill time = |prefill 耗时 = ]]'+b+' + '+a+' ÷ '+k+' + '+d+' ms. '+(a-a/k<0?'[[The attention path is slower even before conversion.|还没算转换成本，注意力就已经变慢了。]]':'[[Conversion must cost less than |转换时间低于 ]]'+fmt(a-a/k)+'[[ ms to beat the baseline.| 毫秒才能快过基线。]]')+'[[ When you measure, report the median and 95th percentile of prefill on their own, apart from time to first token and decode.| 时间均为模拟值。实测 prefill 的中位数和 P95，另列首 token 延迟和 decode 耗时。]]');
}
$('intro').insertAdjacentHTML('afterend','<p class="fine" style="margin:0 0 24px"><b>vLLM</b>　<code style="overflow-wrap:anywhere">vllm serve MODEL --kv-cache-dtype fp8</code><br>[[This needs a model and backend that support it. Replace MODEL with your calibrated checkpoint, then check which scales were loaded and which kernels ran. |用支持该格式的模型与后端，把 MODEL 换成校准后的检查点，核对实际加载的 scale 与执行的算子。]]<a href="https://docs.vllm.ai/en/stable/features/quantization/quantized_kvcache/" target="_blank" rel="noopener">[[Configuration and calibration ↗|配置与校准文档 ↗]]</a></p>');

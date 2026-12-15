$('intro').textContent='[[Does the merge give a softmax that sums to one? Start from the four-value row in the story, then move the split between the two tiles, change the values in the right half, or shift every input by a thousand. The merge rule is the choice that decides it, so try the wrong ones too. The CUDA code further down uses larger tiles and caps the grid for very long rows.|先看四个数，再改分块和合并方式。输入都是有限值。图中用两个小块，CUDA 代码用更大的块，并为超长向量限制网格大小。]]';
slider('gap','[[Logit in the right half|右半段的输入值]]',-8,8,2);
slider('boundary','[[Elements in the first tile|第一块元素数]]',1,3,2);
check('offset','[[Add 1000 to every logit|每个输入加上 1000]]');
pick('how','[[Merge rule|合并方式]]',['[[Rescale to the global maximum|按全局最大值重新缩放]]','[[Add local sums directly|直接相加局部指数和]]','[[Normalize each tile separately|每块单独归一化]]']);
function run(){
 const g=read('gap'),k=read('boundary'),how=read('how'),x=[0,0,g,g].map(v=>v+(read('offset')?1000:0)),sum=a=>a.reduce((z,v)=>z+v,0),fmt=z=>+z.toFixed(5);
 const p=[x.slice(0,k),x.slice(k)].map(a=>{const m=Math.max(...a);return {m,l:sum(a.map(v=>Math.exp(v-m)))}});
 const M=Math.max(...p.map(t=>t.m)),parts=p.map(t=>t.l*Math.exp(t.m-M)),L=how===1?sum(p.map(t=>t.l)):sum(parts);
 const y=x.map((v,i)=>{const a=p[+(i>=k)];return how===2?Math.exp(v-a.m)/a.l:Math.exp(v-M)/L});
 const ok=Math.abs(sum(y)-1)<1e-9;
 status('Σ y = '+fmt(sum(y)),ok?'[[Matches the reference|与参考值一致]]':'[[Wrong normalization|归一化错误]]',ok);
 show(cap('[[K1 · Each tile and its pair|K1 · 分块读入，输出局部统计量]]')+grid(4,x.map((v,i)=>[v,i<k?'blue':'orange']))+
 grid(2,p.map((t,i)=>['('+t.m+', '+fmt(t.l)+')<br><small>m, ℓ</small>',i?'orange':'blue']))+
 cap('[[K2 · One block reduces all pairs|K2 · 一个 block 归约全部统计对]]')+
 (how===2?steps([['[[Global merge skipped|跳过全局合并]]','×','red']]):steps([['M',M,'blue'],[ (how===1?p.map(t=>t.l):parts).map(fmt).join(' + '),'L ≈ '+fmt(L),ok?'green':'red']]))+
 '<div class="rule"></div>'+cap('[[K3 · One output per input|K3 · 每个输入写一个概率]]')+
 grid(4,y.map(v=>[v.toFixed(4),ok?'green':'red'])),
 (how===2?'[[Each tile sums to one on its own, so together they sum to two.|各块的概率和都是 1，拼在一起变成 2。]]':how===1?(ok?'[[Here the two maxima happen to be equal, so the direct sum works by luck. Move the split or change a logit to see it fail.|这次两块的最大值恰好相同。试着移动边界或改变右侧输入。]]':'[[The two sums were measured from different maxima, so adding them directly makes the denominator too large.|两个最大值不同，直接相加会使分母偏大。]]'):'[[Shifting every input changes nothing, because both maxima move with it.|所有元素平移时，最大值也跟着平移，因此概率不变。]]')+
 ' [[The right merge takes|正确的合并式为]] M = max(m₁, m₂), L = ℓ₁ exp(m₁ − M) + ℓ₂ exp(m₂ − M). [[Then each output is|写回时用]] yᵢ = exp(xᵢ − M) / L.');
}
const task=document.createElement('details');
task.style='margin:24px 0 0;border:1px solid var(--line-2);padding:18px;border-radius:14px;background:var(--paper)';
task.innerHTML='<summary style="font-weight:700;cursor:pointer">[[Coding exercise · reveal the three CUDA launches|手撕题 · 查看 CUDA 实现]]</summary>'+
 '<p style="margin:16px 0">[[Each thread builds its pair in one pass, and the block combines its threads’ pairs with a tree in shared memory. A thread with no input holds a zero sum, so the merge skips it before taking any exponential, which would otherwise subtract minus infinity from minus infinity. Indexes are 64-bit, all three kernels go on the same stream, and K2 strides across the pairs, so it still works when there are more pairs than threads.|块内用在线更新和共享内存树归约。空线程的和为零，合并时先跳过，避免两个负无穷相减。下标用 64 位。K2 用步长循环处理比线程数更多的统计对。三个阶段在同一流中顺序启动。]]</p>'+
 '<pre style="overflow:auto;padding:16px;background:var(--fill);border-radius:8px;font:14px/1.65 ui-monospace,monospace"><code id="snippet"></code></pre>'+
 '<a download="softmax.cu" href="[[softmax.cu|../softmax.cu]]">↓ [[Download CUDA code and test cases|下载 CUDA 源码和测试用例]]</a>'+
 '<p class="fine">[[The reference values were checked in CPU mode. Compiling and timing on a GPU needs a CUDA system.|参考数值已通过 CPU 模式检查。CUDA 分支还需在 GPU 环境中编译和计时。]]</p>';
document.querySelector('main').append(task);
$('snippet').textContent=`local_pairs<<<b, T, 0, stream>>>(x, n, tmp);
global_pair<<<1, T, 0, stream>>>(tmp, b);
normalize<<<b, T, 0, stream>>>(x, n, tmp + b, y);

// [[Device scratch|设备临时空间]]   (b + 1) * sizeof(Pair)
// [[CUDA build|编译运行]]
nvcc -O3 -std=c++17 softmax.cu -o softmax && ./softmax`;

const more=document.createElement('details');
more.innerHTML='<summary style="cursor:pointer;margin-top:14px;font-weight:650">[[Read the three kernels here|在本页查看归约和三个 kernel]]</summary><pre style="overflow:auto;font:14px/1.6 ui-monospace,monospace"><code></code></pre>';
task.append(more);
more.querySelector('code').textContent="struct Pair { float m, l; };\nconstexpr unsigned T = 256;              // power of two\nconstexpr size_t tile = T * 8;\nconstexpr size_t block_cap = 4096;       // tune for the target GPU\nHD inline Pair empty_pair() { return {-INFINITY, 0.f}; }\nHD inline Pair merge_pair(Pair a, Pair b) {\n    // Empty lanes must never evaluate exp(-inf - -inf).\n    if (a.l == 0.f) return b;\n    if (b.l == 0.f) return a;\n    if (a.m < b.m) return {b.m, b.l + a.l * expf(a.m - b.m)};\n    return {a.m, a.l + b.l * expf(b.m - a.m)};\n}\ninline unsigned blocks_for(size_t n) {\n    return n ? static_cast<unsigned>(std::min(block_cap, 1 + (n - 1) / tile)) : 0;\n}\n\n__device__ Pair reduce_block(Pair acc) {\n    __shared__ Pair buf[T];\n    const unsigned t = threadIdx.x;\n    buf[t] = acc;\n    __syncthreads();\n    for (unsigned stride = T / 2; stride; stride >>= 1) {\n        if (t < stride) buf[t] = merge_pair(buf[t], buf[t + stride]);\n        __syncthreads();\n    }\n    return buf[0];\n}\n// K1. Each block visits contiguous tiles in a grid-stride loop.\n// The last tile can be partial. All threads join the reduction.\n__global__ void local_pairs(const float* x, size_t n, Pair* tmp) {\n    Pair a = empty_pair();\n    for (size_t base = size_t(blockIdx.x) * tile; base < n;\n         base += size_t(gridDim.x) * tile) {\n        for (size_t j = threadIdx.x; j < tile && base + j < n; j += T)\n            a = merge_pair(a, {x[base + j], 1.f});\n    }\n    a = reduce_block(a);\n    if (threadIdx.x == 0) tmp[blockIdx.x] = a;\n}\n// K2. Exactly one block, even when there are more than T pairs.\n__global__ void global_pair(Pair* tmp, unsigned blocks) {\n    Pair a = empty_pair();\n    for (unsigned i = threadIdx.x; i < blocks; i += T)\n        a = merge_pair(a, tmp[i]);\n    a = reduce_block(a);\n    if (threadIdx.x == 0) tmp[blocks] = a;\n}\n// K3. Revisit the input and write probabilities in parallel.\n__global__ void normalize(const float* x, size_t n, const Pair* full, float* y) {\n    const Pair g = *full;\n    for (size_t i = size_t(blockIdx.x) * T + threadIdx.x; i < n;\n         i += size_t(gridDim.x) * T)\n        y[i] = expf(x[i] - g.m) / g.l;\n}\n// Provide blocks_for(n)+1 pairs of scratch and n floats of output on device.\n// Keep these allocations alive until the stream finishes. No host round trip.\ncudaError_t softmax(const float* x, size_t n, float* y, Pair* tmp,\n                    cudaStream_t stream = nullptr) {\n    if (n == 0) return cudaSuccess;\n    const unsigned b = blocks_for(n);\n    local_pairs<<<b,T,0,stream>>>(x,n,tmp);\n    cudaError_t err = cudaGetLastError();\n    if (err != cudaSuccess) return err;\n    global_pair<<<1,T,0,stream>>>(tmp,b);\n    err = cudaGetLastError();\n    if (err != cudaSuccess) return err;\n    normalize<<<b,T,0,stream>>>(x,n,tmp+b,y);\n    return cudaGetLastError();\n}";

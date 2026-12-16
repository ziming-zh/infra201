# 速览：给案例里的“怪设定”补上原因

起因：data-pipeline 第 1 题只说“P 出现两次”，没说为什么，读起来像在讲常识。
规则：案例里答案所依赖的那个特别之处，第一次出现时就说清它在真实系统里为什么会这样；工程师的第一直觉如果是错的，先用一句话说它为什么错，再给正确做法。

下面是这次改的 30 题，只列改了的句子。data-pipeline 第 1 题（sampler-resume）之前已经单独改好，不在表里。为了守住每题 140 词的上限，有些相邻句子顺手压短了。
标 ★ 的是开头那两句，这几集正片的开头也一起换了。

## 数据管道 data-pipeline

### 解析器改了，哪些训练分片要重建？（`dataset-rebuild`）

缺的是：E 和 F 都走新解析器，为什么只修 F

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here six documents yield two examples each, twelve in all.<br>这里六份文档各出两条样本，一共十二条。 | Six documents yield two examples each, twelve in all.<br>这里六份文档各出两条样本，一共十二条。 |
| 设定 2 | Only the receipt E and the table F go through the parser being changed.<br>只有收据 E 和表格 F 经过这次要改的解析器。 | Only receipt E and table F go through the changed parser.<br>只有收据 E 和表格 F 经过这次要改的解析器。 |
| 答案 1 | The new parser broke a table row, so F is repaired. Its examples sit in shards 2 and 3.<br>新解析器弄坏了表格里的一行，所以要修文档 F，它的样本在分片 2 和 3。 | The new parser fixed a receipt but broke a table row, so tables go back to the old parser. F sits in shards 2 and 3.<br>新解析器修好了收据，却弄坏了表格里的一行，所以表格换回旧解析器。F 的样本在分片 2 和 3。 |
| 答案 3 | Shard 1 depends on neither, so reuse it, then compare with a clean build from the allowed sources.<br>分片 1 两边都不沾，可以复用。最后和只用允许来源全量重建的结果核对。 | Shard 1 depends on neither, so reuse it, then compare with a clean build.<br>分片 1 两边都不沾，可以复用。最后和只用允许来源全量重建的结果核对。 |

### 只剩两张卡，能查出那次 loss 尖峰的原因吗？（`loss-replay`）

缺的是：为什么不直接和前后几步比

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | The log records the batch that step used and the weights from right before its update.<br>日志里记着这一步用的 batch，和更新前的权重。 | The log records that step's batch and the weights from just before its update.<br>日志里记着这一步用的 batch，和更新前的权重。 |
| 设定 2 | Every test starts from those weights, so only the inputs and the code can change.<br>之后每次测试都用这份权重，这样变的只有输入和代码。 | Neighboring steps have different weights too, so every test starts from these, and only the inputs and the code change.<br>前后几步的权重也不一样，所以每次测试都从这份权重开始，变的只有输入和代码。 |
| 答案 2 | The original code gives the same numbers, so the spike follows the batch, whichever code runs it.<br>原代码也是这两个数。尖峰跟着批次走，不跟着代码走。 | The original code gives the same, so the spike follows the batch, whichever code runs it.<br>原代码也是这两个数。尖峰跟着批次走，不跟着代码走。 |

## 验证与发布 evaluation-release

### 只回滚权重，为什么模型答错了？（`artifact-bundle`）

缺的是：为什么分词器和权重会错配：它们是两个文件

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here a tiny model names an animal's sound. Release A's tokenizer gives cat ID 0 and dog ID 1.<br>这里有个小模型，回答动物怎么叫。A 版分词器把猫编成 0 号，狗编成 1 号。 | A tiny model names an animal's sound. Its tokenizer and weights ship as separate files.<br>一个小模型回答动物怎么叫。它的分词器和权重是分开的两个文件。 |
| 设定 2 | Each ID picks a row of weights, 2 for cat and minus 2 for dog. Positive means meow.<br>编号决定读权重的哪一行：猫那行是 2，狗那行是负 2。分数为正就回答喵。 | Release A gives cat ID 0 and dog ID 1, whose weight rows hold 2 and minus 2. Positive means meow, otherwise woof.<br>A 版里猫是 0 号、狗是 1 号，对应那两行权重是 2 和负 2。分数为正回答喵，否则回答汪。 |
| 答案 2 | Now roll back only the weights. B's tokenizer still sends cat to row 1, which in A's weights is dog's, minus 2.<br>现在只把权重换回 A 版。B 版分词器还是把猫送到 1 号那行，可在 A 版权重里，这一行属于狗，分数是负 2。 | Roll back only the weights. B's tokenizer still sends cat to row 1, which in A's weights is dog's, minus 2.<br>现在只把权重换回 A 版。B 版分词器还是把猫送到 1 号那行，可在 A 版权重里，这一行属于狗，分数是负 2。 |

## 集群调度 gpu-fleet

### 临时机器撤了，队列为什么一直清不空？（`queue-drain`）

缺的是：为什么控制器还在多放任务：它 4 秒后才发现

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | After the borrowed workers leave, the rest finish 12 tasks a second, but for 4 seconds the controller still admits 16.<br>临时机器撤走后，剩下的机器每秒做完 12 个任务。控制器却过了 4 秒才反应，这期间每秒仍放进 16 个。 | After the borrowed workers leave, the rest finish 12 tasks a second. Until the controller notices, 4 seconds later, it still admits 16.<br>临时机器撤走后，剩下的机器每秒做完 12 个任务。控制器却过了 4 秒才反应，这期间每秒仍放进 16 个。 |
| 设定 2 | So each second adds 4, and after 4 seconds, 16 tasks are waiting.<br>每秒多积 4 个，4 秒后队列里有 16 个任务在等。 | So each second adds 4, and after 4 seconds 16 are waiting.<br>每秒多积 4 个，4 秒后队列里有 16 个任务在等。 |

## 算子与数值 kernels-numerics

### 双缓冲什么时候能藏住访存延迟，什么时候不能？（`double-buffering`）

缺的是：“多一个 buffer 就能藏住等待”这个直觉什么时候不成立

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Say a load takes 4 units of time and a compute takes 3. Taking turns, each tile costs 7.<br>这里加载一次要 4 个时间单位，计算要 3 个。轮流做，每个 tile 花 7。 | Say a load takes 4 units and a compute 3. Taking turns, each tile costs 7.<br>这里加载一次要 4 个时间单位，计算要 3 个。轮流做，每个 tile 花 7。 |
| 答案 3 | So eight tiles take 35 units instead of 56, but only if the next load can start a tile early.<br>8 个 tile 从 56 降到 35。藏住的只是较短的那一步，而且前提是下一次加载能提前发出。 | So eight tiles take 35 units, not 56. But if a tile's result gives the next address, the load can't start early: it's 56 again.<br>所以 8 个 tile 从 56 降到 35。可要是得算完当前 tile 才知道下一个 tile 的地址，加载就没法提前，还是 56。 |

### 每种稀疏矩阵格式，各自在权衡什么？（`sparse-matrix-formats`）

缺的是：第 2 行为什么特别长，不是刻意造的

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here a six by eight matrix holds fourteen non-zeros, one or two in most rows but seven in row 2.<br>这里是一个 6 行 8 列的矩阵，有 14 个非零值。大多数行只有一两个，第 2 行却有 7 个。 | Graph and simulation matrices often have a few very long rows. Here a six by eight matrix holds fourteen non-zeros, seven in row 2.<br>图和仿真里的稀疏矩阵，常有少数几行特别长。这里 6 行 8 列的矩阵有 14 个非零值，其中 7 个在第 2 行。 |
| 答案 1 | Side by side, CSR stores the fewest bytes, ten per non-zero, and ELL the most, padding every row to seven.<br>并排比较：CSR 存的字节最少，每个非零值 10 字节；ELL 最多，因为每行都要填充到 7 个。 | CSR stores the fewest bytes, ten per non-zero, and ELL the most, padding every row to seven.<br>并排比较：CSR 存的字节最少，每个非零值 10 字节；ELL 最多，因为每行都要填充到 7 个。 |
| 答案 3 | And row 2, three times the mean, costs every format something, from atomics in COO to padding in ELL.<br>第 2 行是平均长度的 3 倍，在每种格式里都有代价：原子操作、空等的线程、填充，或多出一个列表。 | Row 2, three times the mean, costs every format something, from atomics in COO to padding in ELL.<br>第 2 行是平均长度的 3 倍，在每种格式里都有代价：原子操作、空等的线程、填充，或多出一个列表。 |

### GPU 上做并行求和，怎样减少同步和访存？（`parallel-reduction`）

缺的是：为什么正好 1,024 个 block；为什么 atomicAdd 结果会变

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here a naive kernel sums 16.8 million floats in 65,536 blocks, each adding in a tree, with a barrier per round.<br>这里朴素 kernel 用 65,536 个 block 求 1,680 万个 float 的和，每个 block 按树形相加，每轮一个 barrier。 | A naive kernel sums 16.8 million floats in 65,536 blocks, each a tree with a barrier per round.<br>朴素 kernel 用 65,536 个 block 求 1,680 万个 float 的和，每个 block 树形相加，每轮一次 barrier。 |
| 设定 2 | Adding up their partial sums then takes two more launches.<br>部分和还要再 launch 两次才加完。 | Their partial sums take two more launches.<br>部分和还要再 launch 两次才加完。 |
| 答案 1 | Instead, run 1,024 blocks. Each thread sums 64 floats in a register, warps add by shuffles, and each block adds its sum atomically.<br>改成只跑 1,024 个 block。每个线程先在寄存器里加 64 个 float，warp 再用 shuffle 相加，每个 block 用一次 atomicAdd 把自己的和加进总数。 | Run just 1,024 blocks, enough to fill the GPU. Each thread sums 64 floats in a register, warps shuffle, and blocks add atomically.<br>只跑 1,024 个 block，刚好占满 GPU。每个线程在寄存器里加 64 个 float，warp 用 shuffle 相加，每个 block 再 atomicAdd 一次。 |
| 答案 2 | For the same bits on every run, blocks write their sums and a second pass adds them in a fixed order.<br>要每次 bit 都一样，就让各 block 写出自己的和，第二趟按固定顺序相加。 | Atomic adds land in a new order each run, so rounding can vary. For repeatable bits, add the block sums in a fixed second pass.<br>atomicAdd 的顺序每次不同，舍入也会变。要 bit 每次一致，就在第二趟按固定顺序加各 block 的和。 |
| 答案 3 | Barriers fall from 592,137 to 1,025, and partial writes from 65,793 to 1,025.<br>barrier 从 592,137 次降到 1,025 次，部分和写入从 65,793 次降到 1,025 次。 | Barriers fall from 592,137 to 1,025, partial writes from 65,793 to 1,025.<br>barrier 从 592,137 次降到 1,025 次，部分和写入从 65,793 次降到 1,025 次。 |

### batch 会改变 NVFP4 对一个请求的量化吗？（`nvfp4-global-scale`）

缺的是：300 为什么要紧（它定了最大值），block scale 为什么会跟着变

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here request A's largest activation is 5.<br>这里请求 A 的激活最大是 5。 | Request A's largest activation is 5.<br>这里请求 A 的激活最大是 5。 |
| 设定 2 | Batch it with request B, which holds a 300, and now both share one tensor.<br>把它和请求 B 放进同一个 batch，B 里有一个 300，两者共用一个张量。 | Batch it with request B, whose 300 now sets the shared tensor's maximum.<br>把它和请求 B 放进同一个 batch，B 里的 300 就成了整个张量的最大值。 |
| 答案 1 | A's block scales are stored relative to g, so they shift too. Alone, A's value 2.0875 divides to 2.505, stored as 3.<br>block scale 存的是相对 g 的值，所以 A 的 block scale 也跟着变了。单独跑时，A 的值 2.0875 除下来是 2.505，存成 3。 | A's block scales are stored relative to g and rounded to FP8, so they shift too. Alone, 2.0875 divides to 2.505, just past the midpoint, and is stored as 3.<br>block scale 存的是相对 g 的值，还要舍入到 FP8，所以 A 的 block scale 也跟着变了。单独跑时，A 的值 2.0875 除下来是 2.505，刚过中点，存成 3。 |

### 输入长度总在变，图重放还划算吗？（`graph-break-even`）

缺的是：跑到 15 轮最快的方案其实显存装不下，原文只说“如果装得下”

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here each round runs three lengths. A graph per length takes 15 milliseconds a round, one padded graph 18.<br>这里每轮有三种输入长度。分开建图，每种长度一张，每轮 15 毫秒；统一补齐共用一张图，每轮 18 毫秒。 | Each round runs three lengths: 15 milliseconds with a graph per length, 18 with one padded graph.<br>这里每轮有三种输入长度。每种一张图，每轮 15 毫秒；补齐后共用一张，每轮 18 毫秒。 |
| 设定 2 | Each graph takes 18 milliseconds to prepare, so 54 for three and 18 for one.<br>每张图准备要 18 毫秒：三张图是 54，补齐的一张只要 18。 | Each graph takes 18 milliseconds to prepare: 54 for three, 18 for one.<br>每张图准备要 18 毫秒：三张图是 54，补齐的一张只要 18。 |
| 答案 1 | Eager takes 21 a round, so padding saves 3 and ties after 6 rounds.<br>直接执行每轮 21 毫秒。补齐每轮省 3 毫秒，6 轮持平。 | Eager takes 21 a round, so padding saves 3, tying after 6 rounds.<br>直接执行每轮 21 毫秒。补齐每轮省 3 毫秒，6 轮持平。 |
| 答案 3 | Against padding, they cost 36 more to prepare but save 3 a round, so they tie at 12.<br>和补齐比，它多花 36 毫秒准备，每轮多省 3 毫秒：12 轮打平。 | Against padding, they cost 36 more up front and save 3 a round, tying at 12.<br>和补齐比，它多花 36 毫秒准备，每轮多省 3 毫秒：12 轮打平。 |
| 答案 4 | At 15 rounds they win, if their memory fits.<br>跑到 15 轮，分开建图更快，前提是显存装得下。 | At 15 rounds they'd win, but don't fit in free memory, so use the padded graph.<br>跑到 15 轮，分开建图本该更快，可显存放不下，只能用补齐的那张图。 |

## 模型训练 model-training

### 两张卡的图块总数相同，为什么还有一张卡要等？（`patch-count-imbalance`）

缺的是：7 块和 1 块从哪来：图有大有小

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here GPUs A and B each get 8 patches.<br>这里 A 卡和 B 卡各分到 8 个图块。 | GPUs A and B each get 8 patches.<br>这里 A 卡和 B 卡各分到 8 个图块。 |
| 设定 2 | On A, 7 come from one image and 1 from another.<br>A 卡上，7 块来自同一张图，另一张图只有 1 块。 | On A, a large image gives 7 and a small one 1.<br>A 卡上，大图切成 7 块，小图只有 1 块。 |

## 并行与通信 parallelism-communication

### PCIe、NVLink、RDMA：各自连接什么，哪一个是瓶颈？（`interconnects-pcie-nvlink-rdma`）

缺的是：PCIe 要 55 毫秒，为什么瓶颈却是 35 毫秒的网络

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here 8 GPUs in two nodes sum 2 gigabytes each around a ring, in 7.8 milliseconds if every hop were NVLink.<br>这里两个节点、8 块 GPU，沿着一个环把各自 2 GB 的梯度加总：要是每一跳都走 NVLink，需要 7.8 毫秒。 | 8 GPUs in two nodes sum 2 gigabytes each around a ring, in 7.8 milliseconds if every hop were NVLink.<br>两个节点、8 块 GPU 沿着环把各自 2 GB 的梯度加总：要是每一跳都走 NVLink，需要 7.8 毫秒。 |
| 答案 1 | NVLink joins GPUs within a node, PCIe joins them to network cards, and RDMA joins the nodes. The ring makes 6 NVLink hops and 2 network crossings.<br>NVLink 连起节点内的 GPU，PCIe 把 GPU 连到网卡，RDMA 网络连起两个节点。这个环有 6 跳走 NVLink，2 跳跨网络。 | NVLink joins GPUs in a node, PCIe joins them to network cards, RDMA joins nodes. The ring makes 6 NVLink hops and 2 network crossings.<br>NVLink 连起节点内的 GPU，PCIe 把 GPU 连到网卡，RDMA 网络连起两个节点。这个环有 6 跳走 NVLink，2 跳跨网络。 |
| 答案 2 | A ring moves at its slowest hop, so one card holds it to 70 milliseconds.<br>环的速度取决于最慢的一跳：只靠一块网卡要 70 毫秒，NVLink 那几跳只要 7.8 毫秒。 | A ring moves at its slowest hop, so one card holds it to 70.<br>环的速度取决于最慢的一跳：只靠一块网卡，要 70 毫秒。 |
| 答案 3 | Even with both cards sharing the load, it takes 35. The network is the bottleneck.<br>就算两块网卡一起分担，也要 35 毫秒。瓶颈是网络。 | Two cards halve it to 35. PCIe feeds each card faster than it sends, so the network stays the bottleneck.<br>两块网卡一起分担，降到 35 毫秒。PCIe 喂网卡比网卡发得快，瓶颈还是网络。 |

### 一个 step 变慢、一块 GPU 落后：是张量并行还是专家并行？（`tp-vs-ep-imbalance`）

缺的是：“总是同一块卡慢 = 卡坏了”这个直觉为什么不够

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | For four steps, record each GPU's compute time, wait and tokens, under tensor and under expert parallelism.<br>连着记四个 step，每块 GPU 记下计算时间、等待时间和 token 数，张量并行和专家并行各记一组。 | For four steps, record each GPU's compute time, wait and tokens, under each kind of parallelism.<br>连着记四个 step，每块 GPU 记下计算时间、等待时间和 token 数，张量并行和专家并行各记一组。 |
| 答案 1 | Which GPU is late doesn't settle it, so plot each GPU's compute time against its tokens.<br>光看哪块 GPU 落后还定不了。把每块 GPU 的计算时间和它的 token 数画在一起。 | Which GPU is late doesn't settle it: a hot expert can keep a healthy GPU late every step. Plot compute time against tokens.<br>光看哪块 GPU 落后还定不了：某个专家一直热门，正常的 GPU 也会每步都落后。把计算时间和 token 数画在一起看。 |
| 答案 2 | Under expert parallelism every point lies on one line, 10 milliseconds per 1000 tokens, so the late GPU only got more tokens.<br>专家并行这组，所有点都在一条直线上，每 1000 个 token 10 毫秒：只是 router 给落后的 GPU 多发了 token。 | Under expert parallelism the points lie on one line, 10 milliseconds per 1000 tokens: the late GPU just got more tokens.<br>专家并行这组，所有点都在一条直线上，每 1000 个 token 10 毫秒：只是 router 给落后的 GPU 多发了 token。 |
| 答案 3 | Under tensor parallelism every GPU gets the same tokens, yet GPU 2 takes 25 percent longer, so the GPU itself is slow.<br>张量并行这组，每块 GPU 的 token 一样多，GPU 2 却多花 25% 的时间：这是一块慢 GPU。 | Under tensor parallelism the tokens are equal, yet GPU 2 takes 25 percent longer: that GPU is slow.<br>张量并行这组，每块 GPU 的 token 一样多，GPU 2 却多花 25% 的时间：这是一块慢 GPU。 |

### FSDP 本来就把每个权重均匀切开了，为什么还要一个不均匀的？（`ragged-sharding`）

缺的是：为什么要接成一块 buffer；切开 block 后到底难在哪

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here a layer's weights fill a buffer of 28 rows, cut equally among 4 GPUs, and each GPU quantizes its piece.<br>这里一层的权重接成一块 28 行的 buffer，平均切给 4 块 GPU，每块 GPU 先量化自己那一段。 | To avoid copying pieces together later, a layer's weights sit in one 28-row buffer, cut equally among 4 GPUs, each quantizing its piece.<br>为了省掉事后拼接的拷贝，一层的权重放在一块 28 行的 buffer 里，平均切给 4 块 GPU，各自量化。 |
| 答案 1 | But the equal cuts, at rows 7, 14 and 21, split 3 of the 7 blocks, and neither side can compute those scales.<br>可平均切的刀落在第 7、14、21 行，切开了 7 个 block 里的 3 个，两边谁都算不出这些 block 的 scale。 | But the equal cuts, at rows 7, 14 and 21, split 3 of 7 blocks, each then needing an extra collective to agree on its scale.<br>可平均切的刀落在第 7、14、21 行，切开了 7 个 block 里的 3 个。被切开的 block，两张卡得多做一次集合通信，才能定下 scale。 |
| 答案 2 | Cut at rows 8, 16 and 24 instead, giving the GPUs 2, 2, 2 and 1 blocks, each still contiguous.<br>那就改在第 8、16、24 行下刀：分到 2、2、2、1 个 block，每一份仍是连续的一段。 | Cut at rows 8, 16 and 24 instead: 2, 2, 2 and 1 whole blocks per GPU.<br>那就改在第 8、16、24 行下刀：分到 2、2、2、1 个 block，每一份仍是连续的一段。 |
| 答案 3 | That's RaggedShard, which shards in whole blocks.<br>这就是 RaggedShard：按完整的 block 来切。 | That's RaggedShard.<br>这就是 RaggedShard：按完整的 block 来切。 |

### 每片都压小了，all-gather 为什么一字节也没省？（`padded-all-gather`）

缺的是：为什么每片都要补到最长那片

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here three shards of 256 bytes compress to 80, 112 and 224. This all-gather pads each to one slot, a multiple of 32 bytes, which is 224.<br>这里三片各 256 字节，压缩后是 80、112 和 224 字节。这个 all-gather 要把每片补成等长的槽位，长度取 32 字节的倍数：224。 | Three 256-byte shards compress to 80, 112 and 224. This all-gather needs equal sizes, so all pad to the widest, rounded up to a multiple of 32: 224.<br>三片各 256 字节，压缩后是 80、112 和 224 字节。这个 all-gather 要求每张卡发一样长，所以都补到最长那片，再取 32 字节的倍数：224。 |

### 每张卡只有半段序列，注意力怎么读到全文？（`sequence-to-heads`）

缺的是：为什么不把整段序列都收齐到一张卡

| 句子 | 原来 | 现在 |
|---|---|---|
| ★开头 2 | Split a long sequence by position, and each GPU holds half. How can it attend to all of it?<br>序列太长，就按位置切开，每张卡只有半段。它的注意力怎么读到全文？ | A long sequence's activations don't fit on one GPU, so each GPU holds half the positions. How can it attend to all of them?<br>序列一长，激活一张卡装不下，就按位置切开，每张卡只有半段。它的注意力怎么读到全文？ |
| 设定 1 | Here 6 rows are positions and 4 columns are heads. GPU A holds positions 1 to 3, and B holds 4 to 6.<br>这里 6 行是 6 个位置，4 列是 4 个头。A 卡有位置 1 到 3，B 卡有位置 4 到 6。 | Rows are 6 positions, columns 4 heads. GPU A holds positions 1 to 3, B holds 4 to 6.<br>这里 6 行是 6 个位置，4 列是 4 个头。A 卡有位置 1 到 3，B 卡有位置 4 到 6。 |
| 答案 3 | Each GPU now holds all 6 positions for 2 heads, and a reverse exchange returns the outputs.<br>现在每张卡拿着 2 个头的全部 6 个位置。算完注意力，再反向交换，把输出送回去。 | Each GPU now holds all 6 positions for 2 heads; a reverse exchange returns the outputs.<br>现在每张卡拿着 2 个头的全部 6 个位置。算完注意力，再反向交换，把输出送回去。 |

## 后训练 post-training

### 为什么交叉熵最小时，KL 散度也最小？（`kl-cross-entropy`）

缺的是：原问题暗示压低微调的交叉熵会压低 RL 里对参考策略的 KL，这不对

| 句子 | 原来 | 现在 |
|---|---|---|
| ★开头 2 | Fine-tuning lowers cross-entropy, while the penalty measures KL divergence. So why does lowering one lower the other?<br>微调压低的是交叉熵，惩罚项算的是 KL 散度。为什么一个降，另一个也跟着降？ | Fine-tuning lowers cross-entropy on the data. Why does that also lower KL divergence from the data to the model?<br>微调压低的是对数据的交叉熵。为什么从数据到模型的 KL 散度也跟着降？ |
| 设定 2 | Averaged over the flips, that's about 0.811 bits, the data's own entropy, the least any model pays.<br>按这组数据平均，交叉熵约 0.811 bit。这就是数据本身的熵，哪个模型都没法更低。 | Averaged, that's about 0.811 bits, the data's own entropy, the least any model pays.<br>按这组数据平均，交叉熵约 0.811 bit。这就是数据本身的熵，哪个模型都没法更低。 |

### 训练和推理时的探索有什么不同？（`train-test-exploration`）

缺的是：68% 用的是原来冻结的模型、独立抽样

| 句子 | 原来 | 现在 |
|---|---|---|
| 答案 2 | At test time the weights stay fixed. Four tries include C about 68 percent of the time, but a random pick still succeeds only 25 percent.<br>推理时权重不动。试四次，约 68% 的机会里有 C；可随机挑一条交上去，成功率还是 25%。 | At test time the original weights stay frozen. Four independent tries include C about 68 percent of the time, but a random pick still succeeds only 25 percent.<br>推理时用原来的权重，不再更新。独立试四次，约 68% 的机会里有 C；可随机挑一条交上去，成功率还是 25%。 |

### 换掉 GRPO 之前，先查什么？（`rl-stability-check`）

缺的是：66% 需要各次尝试互相独立

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here an assistant answers one train question four times, using a timetable tool.<br>助手先用工具查列车时刻，再作答。同一个问题跑四次。 | An assistant answers one train question four times, using a timetable tool.<br>助手先用工具查列车时刻，再作答。同一个问题跑四次。 |
| 答案 1 | A group only teaches something if its scores differ. Say each try succeeds 10 percent of the time.<br>一组分数有高有低，才有东西可学。假设每次答对的概率是 10%。 | A group only teaches something if its scores differ. Say each try independently succeeds 10 percent of the time.<br>一组分数有高有低，才有东西可学。假设每次尝试互不影响，答对的概率都是 10%。 |

### PPO 做裁剪时，什么时候会让一个 token 的梯度归零？（`ppo-clip-cispo`）

缺的是：策略为什么会偏离采样时的版本；超出范围不等于梯度一定归零

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here the sampler's old policy gave a token probability 0.2, and at the same prefix the current one gives 0.3.<br>采样用的旧策略给某个 token 的概率是 0.2。前缀不变，现在的策略给它 0.3。 | Reusing one batch for several updates moves the policy, so at one prefix a token's probability goes from the sampler's 0.2 to 0.3.<br>同一个 batch 要做好几次更新，策略就变了：同一个前缀下，一个 token 的概率从采样时的 0.2 变成了 0.3。 |
| 答案 1 | PPO clips the ratio to between 0.8 and 1.2. With a positive advantage, 1.5 is past the top, so the gradient is zero.<br>PPO 把比率限制在 0.8 到 1.2 之间。优势为正时，1.5 已经越过上界，梯度归零。 | PPO clips the ratio to 0.8 through 1.2. At 1.5, a positive advantage gets no gradient, but a negative one still pushes back.<br>PPO 把比率限制在 0.8 到 1.2 之间。比率 1.5、优势为正时，梯度归零；优势为负时，仍会把概率往回推。 |
| 答案 2 | With a negative advantage, a ratio of 0.5 is past the bottom and silenced too. CISPO caps the weight instead, keeping a gradient at some bias.<br>优势为负时，比率 0.5 越过下界，同样归零。CISPO 改为给权重设上限，梯度保留下来，代价是可能有偏差。 | A negative advantage at a ratio of 0.5 is silenced too. CISPO caps the weight instead, keeping a gradient at some bias.<br>优势为负时，比率 0.5 越过下界，同样归零。CISPO 改为给权重设上限，梯度保留下来，代价是可能有偏差。 |

### GRPO 已经有旧策略，为什么还要参考策略？（`grpo-reference-kl`）

缺的是：旧策略为什么会“跟上来”：采样端同步了权重

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Say only tokens A and B can follow a prefix. The old policy that sampled this batch gives A 0.6.<br>假设某个前缀后面只能接 A 或 B。采出这批数据的旧策略给 A 0.6。 | Say only A or B can follow a prefix. The old policy, which sampled this batch, gives A 0.6.<br>假设某个前缀后面只能接 A 或 B。采出这批数据的旧策略给 A 0.6。 |
| 设定 2 | A reference, fixed during these updates, gives A 0.5, the behavior worth staying near.<br>参考策略在这几次更新里不动，它给 A 0.5，这是我们可能想守住的行为。 | A fixed reference gives A 0.5, the behavior worth staying near.<br>参考策略在这几次更新里不动，它给 A 0.5，这是我们可能想守住的行为。 |
| 答案 1 | Training pushes A to 0.8. After a fresh batch the old policy catches up, the ratio is back to 1, and clipping sees nothing.<br>训练把 A 推到 0.8。重新采一批，旧策略跟上来，比率回到 1，裁剪什么也看不出。 | Training pushes A to 0.8. The sampler then syncs, so the next batch's old policy gives 0.8 too: the ratio is back to 1, and clipping sees nothing.<br>训练把 A 推到 0.8。采样端随后同步这份权重，下一批的旧策略也给 0.8，比率回到 1，裁剪什么也看不出。 |
| 答案 2 | The reference still gives A 0.5. Its KL, about 0.19 nats, keeps that drift in view, and a penalty can hold it back.<br>参考策略给 A 的还是 0.5。到它的 KL 约 0.19 nats，偏离一直看得见，加上惩罚就能拉住它。 | The reference still gives 0.5, so its KL, about 0.19 nats, keeps the drift in view, and a penalty can hold it back.<br>参考策略给 A 的还是 0.5。到它的 KL 约 0.19 nats，偏离一直看得见，加上惩罚就能拉住它。 |

### 新权重还差一片，采样能继续吗？（`rollout-handoff`）

缺的是：为什么假设新版翻倍：为了分清版本；混用会得到哪版都给不出的 16

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here the policy has 4 shards, all needed for every token. On one test input, the old shards add up to 10.<br>这里一版策略拆成 4 片，生成每个 token 都要用到全部 4 片。拿一个测试输入，旧版 4 片加起来是 10。 | The policy has 4 shards, all needed for every token. On one test input, the old shards add up to 10.<br>这里一版策略拆成 4 片，生成每个 token 都要用到全部 4 片。拿一个测试输入，旧版 4 片加起来是 10。 |
| 设定 2 | The new policy doubles every piece, so the same test should give 20.<br>新版每片都翻倍，同一个测试应该得 20。 | To tell the versions apart, the new policy doubles every piece, so the test should give 20.<br>为了分清两个版本，新版把每片都翻倍，同一个测试应该得 20。 |
| 答案 1 | Keep the old set whole and serving, because overwriting it shard by shard would mix versions into a policy nobody trained.<br>让完整的旧版继续服务。要是新分片一片片盖上去，就会拼出一个谁也没训练过的策略。 | Overwriting shard by shard would score 16, which neither version gives. So keep the old set whole and serving.<br>要是新分片一片片盖上去，测出来是 16，哪一版都给不出这个分数。所以让完整的旧版继续服务。 |
| 答案 3 | When the last arrives and every shard checks out, all samplers switch together.<br>最后一片到了、每片都核对无误，所有采样端一起切换。 | When the last arrives and all check out, the samplers switch together.<br>最后一片到了、每片都核对无误，所有采样端一起切换。 |

## 在线推理 serving

### LLM 推理中，组批和调度分别在优化什么？（`batch-token-budget`）

缺的是：为什么每轮多放 token 会拖慢 A：一轮的耗时随 token 数增加

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here A is decoding when B arrives with a six-token prompt. Each round runs four tokens, A's next one plus three of B's.<br>这里 A 正在 decode，B 带着六个 token 的 prompt 到了。每轮跑四个 token：A 的下一个，加上 B 的三个输入 token。 | A is decoding when B's six-token prompt arrives. Each round costs 2 milliseconds plus 1 per token, and runs four: A's next plus three of B's.<br>A 正在 decode，B 带着六个 token 的 prompt 到了。每轮耗时 2 毫秒，每个 token 再加 1 毫秒；每轮跑四个 token：A 的下一个，加上 B 的三个。 |
| 设定 2 | So B's prompt takes two rounds, and A keeps writing in both.<br>所以 B 的 prompt 分两轮跑完，这两轮里 A 都在继续生成。 | So B's prompt takes two rounds, and A writes in both.<br>所以 B 的 prompt 分两轮跑完，这两轮里 A 都在继续生成。 |
| 答案 1 | Say a first token must come within 12 milliseconds and later gaps average at most 6. With four tokens per round, both requests pass.<br>目标是：首个 token 在 12 毫秒内，之后的间隔平均不超过 6 毫秒。每轮四个 token 时，两条请求都达标。 | Say first tokens must arrive within 12 milliseconds, later gaps averaging at most 6. With four per round, both pass.<br>目标是：首个 token 在 12 毫秒内，之后的间隔平均不超过 6 毫秒。每轮四个 token 时，两条请求都达标。 |
| 答案 2 | With seven, B's prompt runs at once, but A's gaps average 6.5, so A fails, and good requests drop from about 91 a second to 50.<br>调到每轮七个，B 的 prompt 一轮跑完，可 A 的平均间隔变成 6.5 毫秒，没达标。每秒达标的请求从约 91 条降到 50 条。 | With seven, B's prompt runs at once, but that 9-millisecond round pushes A's average gap to 6.5: A fails. Good requests drop from about 91 a second to 50.<br>调到每轮七个，B 的 prompt 一轮跑完，可这一轮要 9 毫秒，A 的平均间隔变成 6.5 毫秒，没达标。每秒达标的请求从约 91 条降到 50 条。 |

### 一条请求的 KV cache 要占多少显存？（`kv-cache-size`）

缺的是：为什么是 8 个 key 而不是 32 个：4 个 query 头共用一组

| 句子 | 原来 | 现在 |
|---|---|---|
| ★开头 1 | Prefill leaves a key and a value for every token at every layer, which together make the KV cache. Decode reads all of it for each new token.<br>prefill 在每一层给每个 token 留下一个 key 和一个 value，这就是 KV cache。decode 每生成一个新 token，都要把它全读一遍。 | Prefill leaves keys and values for every token at every layer: the KV cache. Decode reads all of it for each new token.<br>prefill 在每一层给每个 token 留下 key 和 value，这就是 KV cache。decode 每生成一个新 token，都要把它全读一遍。 |
| 设定 1 | Here each token stores 8 keys and 8 values at every layer, each 128 numbers of 2 bytes.<br>这里每个 token 在每一层存 8 个 key 和 8 个 value，每个向量 128 个数，每个数 2 字节。 | 32 query heads share keys and values in groups of four, so each token stores 8 keys and 8 values per layer, each 128 numbers of 2 bytes.<br>32 个 query 头每 4 个共用一组 key 和 value，所以每个 token 在每一层存 8 个 key 和 8 个 value，每个向量 128 个数，每个数 2 字节。 |
| 答案 1 | The model has 32 layers, so each token takes 128 kibibytes, and 4,096 cached tokens take half a gibibyte.<br>模型有 32 层，每个 token 合计 128 KiB。存 4096 个 token，就是半个 GiB。 | Over 32 layers, each token takes 128 kibibytes, and 4,096 tokens take half a gibibyte.<br>模型有 32 层，每个 token 合计 128 KiB。存 4096 个 token，就是半个 GiB。 |
| 答案 3 | So work out the size per token, then multiply by the tokens kept.<br>所以先按 token 算，再乘上要留的 token 数。 | So size it per token, then multiply by tokens kept.<br>所以先按 token 算，再乘上要留的 token 数。 |

### KV cache 换成 FP8，prefill 能快一倍吗？（`fp8-kv-prefill`）

缺的是：100 毫秒是 BF16 下测的

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here FP8 halves one prompt's cache to 512 mebibytes, and the whole prefill takes 100 milliseconds.<br>这里 FP8 把一条 prompt 的 cache 减半，降到 512 MiB。整次 prefill 用 100 毫秒。 | Here FP8 halves one prompt's cache to 512 mebibytes. In BF16, the whole prefill takes 100 milliseconds.<br>这里 FP8 把一条 prompt 的 cache 减半，降到 512 MiB。用 BF16 时，整次 prefill 要 100 毫秒。 |

### 量化后掉分，怎么找出原因、恢复精度？（`quantization-regression`）

缺的是：为什么上限只到 3：校准只用了短 prompt

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Restoring only the activations fixes it. Here yes needs an activation in group B above 4, and it's 5.6.<br>只把激活恢复到高精度，答案就对了。这里 B 组有个激活值要大于 4 才答能退，它是 5.6。 | Restoring only the activations fixes it. Yes needs group B's activation above 4, and it's 5.6.<br>只把激活恢复到高精度，答案就对了。这里 B 组有个激活值要大于 4 才答能退，它是 5.6。 |
| 设定 2 | But the quantizer's four levels stop at 3, so 5.6 is clipped to 3, and the answer flips to no.<br>可量化只有四档，最高到 3。5.6 被截成 3，答案就翻成了不能退。 | But calibration saw only short prompts, so the levels stop at 3: 5.6 is clipped, and the answer flips to no.<br>可校准只用了短 prompt，量化最高只到 3。5.6 被截成 3，答案就翻成了不能退。 |
| 答案 1 | Widening the range to 6 brings yes back, but another question's 0.9, in group A, now rounds to zero.<br>把范围放宽到 6，这道题答对了。可另一道又错了：它在 A 组的激活值 0.9，被舍入成 0。 | Calibrating on long prompts too widens the range to 6, and yes returns. But another question's 0.9, in group A, now rounds to zero.<br>把长 prompt 也加进校准，范围放宽到 6，这道题答对了。可另一道题在 A 组的 0.9，现在被舍入成了 0。 |
| 答案 2 | Group A only reaches 3, so give each group its own scale. Then 0.9 rounds to 1, and both answers are right.<br>A 组最大只到 3，那就给两组各设一个 scale。0.9 取成 1，两道题都答对了。 | Group A only reaches 3, so give each group its own scale: 0.9 rounds to 1, and both are right.<br>A 组最大只到 3，那就给两组各设一个 scale。0.9 取成 1，两道题都答对了。 |

### 测试失败后，Agent 怎么选下一步？（`agent-loop`）

缺的是：掩码为什么只算前两个：后两个是补齐

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here a function averages losses 4, 8, 0 and 0, but a mask counts only the first two.<br>这里有个函数要对 4、8、0、0 四个损失求平均，可掩码只算前两个。 | A function averages losses 4, 8, 0 and 0. The last two are padding, which a mask skips.<br>函数要对 4、8、0、0 四个损失求平均。后两个 0 是补齐用的，掩码会跳过它们。 |

### 换个任务，Agent 该带上哪些记忆？（`agent-memory`）

缺的是：上次去掉零为什么碰巧对：两个零都是补齐

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here an earlier batch had losses 4, 8, 0 and 0, with a mask counting only the first two.<br>这里上一批数据的损失是 4、8、0、0，掩码只算前两个。 | An earlier batch had losses 4, 8, 0 and 0. Both zeros were padding, which a mask skipped.<br>上一批数据的损失是 4、8、0、0。两个 0 都是补齐用的，掩码跳过了它们。 |

## 状态与恢复 state-recovery

### 单步跑得更快，为什么训练反而更晚完成？（`retained-progress`）

缺的是：540 万怎么来的

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | In this hour the original loop keeps 5.4 million tokens. The faster loop saves at minute 24, fails at 32, and restores for 12.<br>这一小时里，原方案留下了 540 万个 token 的进度。新方案第 24 分钟存检查点，第 32 分钟出故障，又花 12 分钟恢复。 | After startup and saves, the original loop trains 54 minutes at 100 thousand tokens a minute: 5.4 million. The faster loop saves at minute 24, fails at 32, restores for 12.<br>原方案扣掉启动和保存，训练 54 分钟，每分钟 10 万个 token，共 540 万。新方案第 24 分钟存检查点，第 32 分钟出故障，又花 12 分钟恢复。 |
| 答案 2 | The original kept 5.4 million, so for all its faster steps, the new loop ends the hour 11.1 percent behind.<br>原方案留下的是 540 万。单步虽然更快，新方案这一小时的进度反而少了 11.1%。 | So despite faster steps, the new loop ends the hour 11.1 percent behind.<br>原方案留下的是 540 万。单步虽然更快，新方案这一小时的进度反而少了 11.1%。 |

### 同一份检查点，换台机器怎么就算出了不同的更新？（`resume-reduction-order`）

缺的是：为什么新机器换了归约树；为什么取 M、1、负 M、0

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | In both runs, four workers give the same gradient pieces, a large M, one, minus M and zero. The old machines add M and one first.<br>这里两次运行里，四张卡算出的梯度完全相同：大数 M、1、负 M 和 0。原来的机器先把 M 和 1 相加。 | In both runs, four workers give the same pieces, chosen to show rounding: M, one, minus M and zero. Old machines add M and one first.<br>两次运行里，四张卡算出的梯度完全相同，取值是为了看清舍入：大数 M、1、负 M 和 0。原来的机器先把 M 和 1 相加。 |
| 设定 2 | The new machines use another tree, where M meets minus M first. Every addition rounds to single precision.<br>新机器换了一棵归约树，先让 M 和负 M 相加。每做一次加法，都舍入到单精度。 | New machines are linked differently, so the library picks a tree where M meets minus M first. Each addition rounds to single precision.<br>新机器的连接方式不同，通信库换了一棵归约树，先让 M 和负 M 相加。每做一次加法，都舍入到单精度。 |
| 答案 1 | M is 2 to the power of 24. Single precision can't hold M plus one, so it rounds to M, then cancels to zero.<br>M 是 2 的 24 次方，单精度存不下 M 加 1，舍入后还是 M，再和负 M 抵消，结果是 0。 | M is 2 to the 24th, where single precision counts by 2. M plus one rounds to M, then cancels to zero.<br>M 是 2 的 24 次方，到这里单精度只能每次加 2。M 加 1 正好落在中间，舍入回 M，再和负 M 抵消，结果是 0。 |
| 答案 2 | In the new tree the large numbers cancel first, so the one survives and the sum is 1.<br>新的树先让两个大数抵消，1 就留了下来，结果是 1。同一份检查点，更新却不一样。 | In the new tree the large numbers cancel first, so the one survives: the sum is 1.<br>新的树先让两个大数抵消，1 就留了下来，结果是 1。同一份检查点，更新却不一样。 |

### 训练副本掉线又补回来，下一批数据归谁？（`replica-rejoin`）

缺的是：第 17、18 条为什么归 B

| 句子 | 原来 | 现在 |
|---|---|---|
| 设定 1 | Here the two replicas left, A and B, split each batch of six draws, three apiece.<br>这里剩下的两个副本 A 和 B，把每批 6 条样本一人分 3 条。 | The two replicas left, A and B, split each batch of six. For step 42, A takes draws 13 to 15, B 16 to 18.<br>剩下的两个副本 A 和 B，每批 6 条一人分 3 条。准备第 42 步时，A 领第 13 到 15 条，B 领第 16 到 18 条。 |
| 设定 2 | Replacement D joins with a split for three replicas and asks for draws 17 and 18, which B already holds.<br>替补 D 加入，按三个副本的新分法要第 17 和第 18 条，可这两条已经归了 B。 | Replacement D, splitting for three, asks for draws 17 and 18, which B holds.<br>替补 D 加入，按三个副本的新分法要第 17 和第 18 条，可这两条已经归了 B。 |
| 答案 1 | Two draws would count twice, so D's split waits while the batch is planned for A, B and D together.<br>这两条会被算两遍。所以先别启用 D 的分法，给 A、B、D 一起重分整个 batch。 | Two draws would count twice, so D's split waits while the batch is planned for all three.<br>这两条会被算两遍。所以先别启用 D 的分法，给 A、B、D 一起重分整个 batch。 |
| 答案 3 | Only then do the group and its split switch together at step 42, two draws each, every draw used once.<br>都确认了，新成员组和新分法才在第 42 步一起生效：每个副本 2 条，每条只出现一次。 | Only then do the group and its split switch, at step 42: two draws each, every draw used once.<br>都确认了，新成员组和新分法才在第 42 步一起生效：每个副本 2 条，每条只出现一次。 |

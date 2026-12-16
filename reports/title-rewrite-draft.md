# 标题改写草稿（待确认）

原则：标题写出**具体场景 + 看到的现象**（哪个组件、改了什么、数字），不用压缩成一句"反转"。宁可点出关键设置，也不要读者猜。
标"保留"的是本来就具体、或本身是概念题的，不改。

## 数据管线 data-pipeline
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| sampler-resume | 恢复训练时，同一张图片应该再读一次吗？ | loader 预取的样本还没训练就存了 checkpoint，恢复后该从哪一条接着读？ | Where should the loader resume when it had read past the checkpoint? |
| bounded-queue-memory | 为什么队列只放一项，内存还是会爆？ | 转换任务的队列只放一个文件名，为什么 worker 还是把内存撑爆了？ | Why do the conversion workers run out of memory when the queue holds only one file name? |
| dataset-rebuild | 解析器改了，哪些训练分片要重建？ | 解析器修了一处、还要删一份文档，哪些训练分片得重建？ | After a parser fix and a deletion request, which training shards need a rebuild? |
| loss-replay | 只剩两张卡，能查出那次 loss 尖峰的原因吗？ | loss 某一步从 1.2 跳到 3.8，怎么分清是这批数据还是新代码的问题？ | When loss jumps from 1.2 to 3.8 in one step, how do you tell whether the batch or the code caused it? |

## 验证与发布 evaluation-release
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| canary-quality | 平均分更高，为什么还要回滚？ | 灰度时新模型的总通过率更高，为什么发布门槛还是叫停了它？ | Why does the release gate stop a canary model whose overall pass rate went up? |
| artifact-bundle | 只回滚权重，为什么模型答错了？ | 只把权重回滚到旧版、分词器还是新版，为什么模型答错了？ | Why does the model answer wrong when you roll back the weights but keep the new tokenizer? |
| time-to-quality | 单步耗时降了 20%，为什么更晚达到相同质量？ | 换了数值格式，每步从 1 秒降到 0.8 秒，为什么评测达到 80 分反而更晚？ | A new number format cuts each step from 1 s to 0.8 s. Why does the model reach its target score later? |

## GPU 集群 gpu-fleet
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| gpu-placement | 八张 GPU 都空着，作业为什么还在等？ | 集群空着 8 张 GPU，为什么一个只要 4 张卡的作业还在排队？ | Why is a 4-GPU job still queued when 8 GPUs sit idle? |
| fleet-health | 一台机器总是慢，什么时候该暂停派活？ | 一台机器每步都最后算完，什么时候该停止给它派新任务？ | When should you stop sending new work to a node that finishes every step last? |
| queue-drain | 临时机器撤了，队列为什么一直清不空？ | 临时机器撤走、准入速率也降到和处理能力一样，为什么排队任务一个也没少？ | Why does the queue stay full after the borrowed machines leave and admission slows to match? |

## Kernel 与数值 kernels-numerics
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| mxfp4-vs-nvfp4 | 同样 4 个 bit：为什么 NVFP4 比 MXFP4 更精确？ | 保留 | 保留 |
| nvfp4-global-scale | batch 会改变 NVFP4 对一个请求的量化吗？ | 同一个请求，和别的请求拼进一个 batch，NVFP4 量化出的 bit 为什么变了？ | Why does NVFP4 store different bits for your request depending on what else is in the batch? |
| sparse-matrix-formats | 每种稀疏矩阵格式，各自在权衡什么？ | 保留 | 保留 |
| parallel-reduction | GPU 上做并行求和，怎样减少同步和访存？ | GPU 上对 1680 万个 float 求和，怎样减少 barrier 和部分和的写回？ | How do you cut the barriers and partial-sum writes when a GPU sums 16.8 million floats? |
| double-buffering | 双缓冲什么时候能藏住访存延迟，什么时候不能？ | 保留 | 保留 |
| cache-hit-rate | 这个 kernel 的 cache hit rate 还能再高吗？ | profiler 显示矩阵乘的 L2 命中率是 66%，最多还能提到多少？ | A matmul's profiler shows a 66% L2 hit rate. How much higher can it go? |
| effective-bandwidth | 一个 kernel 在 500 GB/s 的 GPU 上用 2 ms 搬了 400 MB，这算好吗？ | 保留 | 保留 |
| porting-kernels-to-intel-gpus | 把 CUDA kernel 搬到 Intel GPU 上，先查什么？ | 保留 | 保留 |
| fusion-vs-replay | 一小段 PyTorch 运算，时间能省在哪里？ | 乘 2、加 1、ReLU 三个小运算，CUDA Graph 重放和算子融合各能省多少时间？ | For three tiny PyTorch ops, how much time do CUDA Graph replay and kernel fusion each save? |
| graph-break-even | 输入长度总在变，图重放还划算吗？ | 输入有三种长度，每种长度建一张 CUDA Graph，还是补齐后共用一张？ | With three input lengths, should you capture one CUDA graph per length or pad them to share one? |
| device-readiness | 新 GPU 上代码跑通了，就能交付了吗？ | 新 GPU 缺一条指令，框架改跑备用 kernel，数值也对了，这样能交付吗？ | On a new GPU the framework falls back to a slower kernel that still gives correct results. Is the job ready? |
| low-precision-break-even | 同样降精度，为什么一张卡变快，另一张反而变慢？ | 低精度乘法在两张卡上都变快了，为什么整层在其中一张上反而变慢？ | Why does a faster low-precision matmul make the whole layer slower on one of two GPUs? |
| softmax-three-kernels | 超长一维 Softmax，三个 kernel 怎么写？ | 保留 | 保留 |

## 模型训练 model-training
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| patch-count-imbalance | 两张卡的图块总数相同，为什么还有一张卡要等？ | 两张卡各分到 8 个图块，为什么算注意力时一张卡总在等另一张？ | Two GPUs get 8 image patches each. Why does one wait for the other during attention? |
| token-weighted-gradients | 每张卡先求平均，合起来还是整个 batch 的梯度吗？ | 两张卡的 token 数不同，各自先求平均再 all-reduce，梯度还对吗？ | When two GPUs hold different numbers of tokens, does averaging their local means give the right gradient? |
| frozen-backward | 大模型都冻住了，为什么还要穿过它反向传播？ | 多模态模型只训练视觉适配器，为什么梯度还要穿过冻结的语言模型？ | Why must the gradient pass through a frozen language model to train the vision adapter? |
| training-memory-peak | 反向传播少存了激活，为什么显存峰值只降了一点？ | 改成重算激活、少存 1.5 GiB，为什么显存峰值只降了 0.5 GiB？ | Why does recomputing activations save 1.5 GiB but lower peak memory by only 0.5 GiB? |
| allocator-fragmentation | 缓存里还有 4 GiB，为什么申请 3 GiB 会失败？ | PyTorch 缓存里空着 4 GiB，为什么申请 3 GiB 还是失败？ | Why does a 3 GiB allocation fail when PyTorch's cache has 4 GiB free? |

## 运维 operations
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| retry-cost | 请求都成功了，为什么每条回答更贵了？ | 新版上线后 6 条请求都成功了，为什么账单从 6 个单位涨到 9 个？ | Why did the bill rise from 6 to 9 units when all six requests still succeeded? |
| collective-wait | 哪张卡拖慢了这次 All-Reduce？ | A 卡在一次 All-Reduce 里待了 10 毫秒，是哪张卡拖住了它？ | GPU A spent 10 ms inside an all-reduce. Which GPU held it up? |

## 并行与通信 parallelism-communication
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| critical-path | 一个 kernel 快了一倍，为什么整步用时没变？ | 反向传播里一个 kernel 快了一倍，为什么整步用时一点没变？ | Why is the training step no faster when a backward kernel runs twice as fast? |
| interconnects-pcie-nvlink-rdma | PCIe、NVLink、RDMA：各自连接什么，哪一个是瓶颈？ | 保留 | 保留 |
| tp-vs-ep-imbalance | 一个 step 变慢、一块 GPU 落后：是张量并行还是专家并行？ | 一块 GPU 总是最后算完，怎么分清是它分到的 token 多，还是这块卡本身慢？ | One GPU always finishes last. Did it get more tokens, or is the GPU itself slow? |
| ragged-sharding | FSDP 本来就把每个权重均匀切开了，为什么还要一个不均匀的？ | FSDP 把权重均匀切给 4 张卡再各自量化，为什么有的量化 block 算不出 scale？ | Why can't the GPUs compute some quantization scales after FSDP splits a weight evenly? |
| padded-all-gather | 每片都压小了，all-gather 为什么一字节也没省？ | 各卡先压缩分片再 all-gather，最长一片多了 1 字节，为什么就一字节也没省？ | Each GPU compresses its shard before the all-gather. Why does one extra byte erase all the savings? |
| sequence-to-heads | 每张卡只有半段序列，注意力怎么读到全文？ | 长序列按位置切到两张卡上，注意力要的 key 在另一张卡，怎么拿到？ | When a sequence is split by position across two GPUs, how does attention get the keys held on the other one? |
| sharded-initialization | 种子相同，为什么换个分片权重就变了？ | 随机种子没变，只是把一层切到两张卡上初始化，为什么初始权重变了？ | Why do the initial weights change when you shard a layer across two GPUs with the same seed? |
| moe-dispatch | 一个 token 选了两位专家，要传几份？ | MoE 里一个 token 选了两位专家，它的激活要跨卡传几份？ | In an MoE layer, how many copies of a token cross the link when it picks two experts? |
| dit-ar-sequence | DiT 和 AR 处理长序列时，Ulysses 和 Ring 各搬什么？ | 保留 | 保留 |

## 后训练 post-training
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| policy-gradient-no-env-backprop | 奖励只在最后才给，梯度要穿过环境传回去吗？ | coding agent 跑完测试才拿到奖励，梯度要穿过 shell 和测试传回来吗？ | A coding agent is rewarded only after the tests run. Must the gradient pass back through the shell and tests? |
| rollout-version-lag | 用同一版策略采样，为什么两条 rollout 落后的版本数不同？ | 两条 rollout 都用第 7 版策略采样，为什么一条落后 1 版、另一条落后 2 版？ | Two rollouts were sampled from policy version 7. Why does one lag by one version and the other by two? |
| actor-critic | 有了 critic，为什么还要训练 actor？ | 保留 | 保留 |
| kl-cross-entropy | 为什么交叉熵最小时，KL 散度也最小？ | 保留 | 保留 |
| reward-design | 跟用户来回聊好几轮，助手做对什么才该得分？ | 用户让助手先问过他、再把会改到周五，这条 rollout 的奖励该怎么给？ | How should you reward an assistant asked to move a meeting to Friday after checking with the user? |
| importance-vs-rejection | 重要性采样和拒绝采样有什么区别？ | 保留 | 保留 |
| train-test-exploration | 训练和推理时的探索有什么不同？ | 用 RL 训练模型探索，和推理时让它多试几次，效果有什么不同？ | How does exploring during RL training differ from letting the model try several answers at test time? |
| rl-stability-check | 换掉 GRPO 之前，先查什么？ | GRPO 训练曲线忽上忽下，换算法之前该先查什么？ | GRPO training keeps swinging up and down. What should you check before replacing it? |
| ppo-grpo-advantage | PPO 和 GRPO 分别怎么算优势？ | 保留 | 保留 |
| ppo-clip-cispo | PPO 做裁剪时，什么时候会让一个 token 的梯度归零？ | 保留 | 保留 |
| grpo-reference-kl | GRPO 已经有旧策略，为什么还要参考策略？ | 保留 | 保留 |
| dpo-reward | DPO 的奖励从哪儿来？ | DPO 只有"标注员更喜欢哪个回答"，没有分数，它的奖励从哪儿来？ | DPO trains on pairs with no scores, only which answer a rater preferred. Where does its reward come from? |
| tool-retry-rollout | 工具超时后，这条轨迹还能训练吗？ | 订座工具订好了座、回执却在超时中丢了，这条 rollout 还能用来训练吗？ | A booking tool timed out after it may have booked the seat. Can you still train on that rollout? |
| rollout-handoff | 新权重还差一片，采样能继续吗？ | 训练端推送的新权重还差一片没到，采样端该用哪套权重继续生成？ | One shard of the new weights hasn't reached the samplers yet. Which weights should they keep generating with? |

## 推理服务 serving
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| pd-disaggregation-parallelism | prefill 和 decode 分开部署：张量、数据、专家并行各该开多大？ | 保留 | 保留 |
| serving-goodput | 同样的预算，能交付多少条达标请求？ | 20 条请求都完成了，有几条同时满足首 token 和生成速度的要求？ | All 20 requests finished. How many met both the first-token and per-token latency targets? |
| inference-latency | GPU 上的 kernel 快了，首个 token 能早到多久？ | prefill 里一个 GPU kernel 省了 10 毫秒，首个 token 能早到多少？ | If a prefill kernel gets 10 ms faster, how much sooner does the first token arrive? |
| batch-token-budget | LLM 推理中，组批和调度分别在优化什么？ | 把每轮的 token 预算从 4 调到 7，为什么每秒达标的请求反而少了？ | Why do fewer requests meet their latency targets when you raise the per-step token budget from 4 to 7? |
| kv-cache-size | 一条请求的 KV cache 要占多少显存？ | 一条 8192 token 的请求，KV cache 要占多少显存？ | How much memory does the KV cache take for one 8,192-token request? |
| paged-kv-allocation | KV cache 的空块不相邻，还能接新请求吗？ | 保留 | 保留 |
| prefix-cache-attention | 前缀缓存命中后，attention 还要算什么？ | 保留 | 保留 |
| linear-attention-state | 线性注意力从预填充到解码，要留下什么？ | 保留 | 保留 |
| inference-quantization | 推理时，量化哪部分最划算？ | decode 卡在读权重上，把权重量化到 4 bit、再花时间解包，什么时候才划算？ | When does 4-bit weight quantization speed up decode once you count the unpacking? |
| fp8-kv-prefill | KV cache 换成 FP8，prefill 能快一倍吗？ | 保留 | 保留 |
| quantization-regression | 量化后掉分，怎么找出原因、恢复精度？ | 量化后模型把"能退"答成了"不能退"，怎么找到出错的激活、修好它？ | A quantized model flips "refundable" to "not refundable". How do you find the activation that broke and fix it? |
| answer-lineage | 助手答错了，怎么查到是哪次变更？ | 扫描件写着 18 箱，检索问答却答 13 箱，怎么查出是哪次变更造成的？ | The scan says 18 boxes but the assistant says 13. How do you find which change caused it? |
| agent-loop | 测试失败后，Agent 怎么选下一步？ | 测试期望 6 却得到 3，没有写死的流程，Agent 怎么决定下一步调用哪个工具？ | A test expects 6 and gets 3. With no fixed script, how does the agent choose its next tool call? |
| agent-harness | 能调工具，Agent 就能提交补丁吗？ | 测试通过的是补丁 A，Agent 却要提交补丁 B，谁来拦住它？ | The tests passed patch A, but the agent is about to submit patch B. What stops it? |
| agent-memory | 换个任务，Agent 该带上哪些记忆？ | Agent 照搬上次"去掉所有零"的做法，为什么这批数据的平均值算错了？ | Why does the agent get the wrong mean when it reuses last time's "drop the zeros" fix? |

## 状态与恢复 state-recovery
| slug | 原标题 | 新中文标题 | New English title |
|---|---|---|---|
| retained-progress | 单步跑得更快，为什么训练反而更晚完成？ | 新方案每步快 20%，一小时里出了一次故障，为什么留下的训练进度反而更少？ | Steps run 20% faster, but one failure hits in the hour. Why does the job keep less progress? |
| checkpoint-commit | 检查点只写完四片中的三片，能恢复吗？ | 保存时一个写入进程挂了，第 41 步的检查点只写完三片，能从它恢复吗？ | A writer failed while saving step 41, leaving three of four shards. Can you restart from it? |
| resume-reduction-order | 同一份检查点，换台机器怎么就算出了不同的更新？ | 保留 | 保留 |
| async-snapshot | 检查点每片都写完了，为什么拼不出任何一步的模型？ | 后台异步保存检查点，每片都完整，为什么拼出的权重不属于任何一步？ | A background save wrote every shard intact. Why do the weights match no step the model ever took? |
| replica-rejoin | 训练副本掉线又补回来，下一批数据归谁？ | 保留 | 保留 |
| sandbox-recovery | 沙箱断线了，补丁到底交上去没有？ | 沙箱刚把补丁发出去评审就断了线，怎么确认评审建没建、要不要重发？ | The sandbox dropped right after sending the patch for review. How do you tell whether to resend it? |

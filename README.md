# Infra 201

Short animated explainers for problems that come up in AI infrastructure work: quantization and number formats, precision, storage, communication, kernels, and training and inference systems. Each episode is a narrated animation in English, with a Chinese version.

用带配音的小动画讲清楚 AI infra 里常碰到的问题，每一集有英文版和中文版。

Site: https://aisys.me/infra201/ (English) · https://aisys.me/infra201/zh/ (中文)

Each chapter opens with an **overview**: one page per question, about 30 seconds each, that gives the answer on the episode's own picture. Zoom in to jump to that place in the full episode.

## Episodes

<!-- catalog:start -->
🟢 easy · 🟡 medium · 🔴 hard

### Data pipeline · 数据管道

Overview: [English](topics/data-pipeline/) · [中文](topics/data-pipeline/zh/)

- 🟡 [Which training shards need a rebuild after a parser change?](episodes/dataset-rebuild/) · [中文](episodes/dataset-rebuild/zh/) — A parser change and a deletion touch twelve examples. Find the shards to rebuild and compare a partial rebuild with a clean run.
- 🟡 [Can two GPUs help isolate a loss spike?](episodes/loss-replay/) · [中文](episodes/loss-replay/zh/) — Replay two batches through two implementations to isolate a loss spike before blaming the data.
- 🟡 [How can a data loader resume without skipping a repeated sample?](episodes/sampler-resume/) · [中文](episodes/sampler-resume/zh/) — In the draw order P, Q, P, R, a checkpoint after Q must preserve the next occurrence of P even if a worker has already fetched it.
- 🟢 [Why can a queue of one still run out of memory?](episodes/bounded-queue-memory/) · [中文](episodes/bounded-queue-memory/zh/) — Even with an empty queue, workers can hold buffers for unfinished writes. A fixed pool caps their total size.

### Model training · 模型训练

Overview: [English](topics/model-training/) · [中文](topics/model-training/zh/)

- 🟡 [Can the same loss hide opposite fine-tuning updates?](episodes/finetune-parity/) · [中文](episodes/finetune-parity/zh/) — Shift the answer mask by one position and see identical losses move a model parameter in opposite directions.
- 🟡 [Why backpropagate through a frozen language model?](episodes/frozen-backward/) · [中文](episodes/frozen-backward/zh/) — Follow the gradient through a frozen language model to see which operations still train a visual adapter.
- 🟡 [Why did saving less for backward barely lower peak memory?](episodes/training-memory-peak/) · [中文](episodes/training-memory-peak/zh/) — Drop 1.5 GiB of saved activations and see why the full training step saves only 0.5 GiB at its peak.
- 🟡 [Why can a 3 GiB request fail with 4 GiB in the cache?](episodes/allocator-fragmentation/) · [中文](episodes/allocator-fragmentation/zh/) — Compare peak allocated, peak reserved and current device usage. Replay a failed allocation with the same free bytes in a different layout.
- 🟢 [Can equal patch counts still leave one GPU waiting?](episodes/patch-count-imbalance/) · [中文](episodes/patch-count-imbalance/zh/) — With independent dense attention, 8 patches per GPU can mean 50 query–key pairs on one GPU and 32 on the other, per head.
- 🟢 [Do two local averages give the right gradient?](episodes/token-weighted-gradients/) · [中文](episodes/token-weighted-gradients/zh/) — Move the split between two GPUs and see why six fixed gradients can give two different averages.
- 🟡 [Does reducing the loss twice change the gradient?](episodes/loss-all-reduce/) · [中文](episodes/loss-all-reduce/zh/) — Two local losses go through logging and backward: see when a second reduction changes a metric, a gradient or the step time.

### Post-training · 后训练

Overview: [English](topics/post-training/) · [中文](topics/post-training/zh/)

- 🟡 [Can rollout continue while one weight shard is missing?](episodes/rollout-handoff/) · [中文](episodes/rollout-handoff/zh/) — Delay one weight shard and decide when a sampler can switch policies without mixing versions.
- 🟡 [How can two rollouts from the same policy have different version lags?](episodes/rollout-version-lag/) · [中文](episodes/rollout-version-lag/zh/) — A tool call keeps one rollout waiting while the trainer advances, so the same sampling version yields different lags at selection.
- 🟡 [Why train an actor when we have a critic?](episodes/actor-critic/) · [中文](episodes/actor-critic/zh/) — A two-token policy shows what a value estimate leaves out and how subtracting it can steady a policy gradient.
- 🟡 [Why does minimizing cross-entropy also minimize KL divergence?](episodes/kl-cross-entropy/) · [中文](episodes/kl-cross-entropy/zh/) — Four coin flips turn maximum likelihood into cross-entropy and show why the order of the distributions matters.
- 🟢 [What should a multi-turn assistant get rewarded for?](episodes/reward-design/) · [中文](episodes/reward-design/zh/) — A calendar assistant learns the difference between saying a meeting moved and actually moving it with permission.
- 🟡 [How do importance sampling and rejection sampling differ?](episodes/importance-vs-rejection/) · [中文](episodes/importance-vs-rejection/zh/) — One biased draw can contribute to a weighted average or pass a random test to become a sample from the target distribution.
- 🟡 [What changes when a model explores at test time?](episodes/train-test-exploration/) · [中文](episodes/train-test-exploration/zh/) — A maze separates the chance of finding a good route from the chance of choosing it, and shows what a policy update changes.
- 🔴 [What should we check before changing GRPO?](episodes/rl-stability-check/) · [中文](episodes/rl-stability-check/zh/) — Use four attempts at the same question to separate sparse rewards from mismatched contexts, policy lag and expert routing.
- 🟡 [How do PPO and GRPO estimate advantage?](episodes/ppo-grpo-advantage/) · [中文](episodes/ppo-grpo-advantage/zh/) — Compare a critic’s predictions along a correct answer with the scores of other answers to the same prompt.
- 🔴 [When does PPO clipping silence a token’s gradient?](episodes/ppo-clip-cispo/) · [中文](episodes/ppo-clip-cispo/zh/) — Push one token past both clipping thresholds and compare the gradient that survives under CISPO.
- 🔴 [Why does GRPO use a reference policy as well as an old policy?](episodes/grpo-reference-kl/) · [中文](episodes/grpo-reference-kl/zh/) — At one prefix, the old policy can match the current policy exactly while the reference KL remains positive.
- 🔴 [Where does DPO get its reward?](episodes/dpo-reward/) · [中文](episodes/dpo-reward/zh/) — Compare two answers against a frozen reference to recover DPO’s implicit reward, then swap their lengths to test what the policy learned.
- 🟡 [Can a rollout survive a tool timeout?](episodes/tool-retry-rollout/) · [中文](episodes/tool-retry-rollout/zh/) — A tool receipt is lost across a policy update. Decide which actions count and which samples to train on.
- 🟡 [If the reward comes only at the end, must the gradient flow back through the environment?](episodes/policy-gradient-no-env-backprop/) · [中文](episodes/policy-gradient-no-env-backprop/zh/) — An agent is rewarded only when its task is done, yet policy-gradient training never differentiates the shell or the tests: it weights each saved action's log-probability by the reward.

### Evaluation and release · 验证与发布

Overview: [English](topics/evaluation-release/) · [中文](topics/evaluation-release/zh/)

- 🟡 [Why can rolling back only the weights change the answer?](episodes/artifact-bundle/) · [中文](episodes/artifact-bundle/zh/) — A changed token ID selects the wrong weight. Roll back the whole bundle and check the versions used by new and in-flight requests.
- 🟢 [Why can 20% less time per step mean a longer wait for quality?](episodes/time-to-quality/) · [中文](episodes/time-to-quality/zh/) — Reveal the later part of two training curves and compare time to a shared quality target.
- 🟢 [Why roll back a model with a higher average score?](episodes/canary-quality/) · [中文](episodes/canary-quality/zh/) — A paired test on short and long documents exposes a regression hidden by a better average.

### Serving · 在线推理

Overview: [English](topics/serving/) · [中文](topics/serving/zh/)

- 🟢 [A test failed. How does an agent choose its next tool?](episodes/agent-loop/) · [中文](episodes/agent-loop/zh/) — A mean comes back as 3 instead of 6. Follow the test result through the model, the tool runner and a second check.
- 🟡 [The tool is available. Can the agent submit the patch?](episodes/agent-harness/) · [中文](episodes/agent-harness/zh/) — A test passed on patch A. Watch what MCP, a skill and the harness each do when the agent tries to submit B.
- 🟡 [Which memories should an agent reuse on a new task?](episodes/agent-memory/) · [中文](episodes/agent-memory/zh/) — Two batches look identical. A remembered shortcut drops a valid zero, while the current mask keeps it.
- 🔴 [What does linear attention keep between prefill and decode?](episodes/linear-attention-state/) · [中文](episodes/linear-attention-state/zh/) — Split four tokens into two chunks, carry one state across the boundary and compare it with the KV cache in a hybrid model.
- 🟡 [What do batching and scheduling each optimize in LLM serving?](episodes/batch-token-budget/) · [中文](episodes/batch-token-budget/zh/) — Replay two requests with budgets of four and seven tokens. Faster completion can still mean fewer requests meet both latency targets per second.
- 🟢 [How much KV cache does one request need?](episodes/kv-cache-size/) · [中文](episodes/kv-cache-size/zh/) — Follow one token through 32 layers to see why 8 KV heads and 8,192 cached tokens need 1 GiB in BF16.
- 🟡 [Can scattered KV blocks fit one request?](episodes/paged-kv-allocation/) · [中文](episodes/paged-kv-allocation/zh/) — Map seven tokens to two scattered blocks, then watch a ninth token wait for a shared block to become safe to reuse.
- 🟡 [What does attention still compute after a prefix cache hit?](episodes/prefix-cache-attention/) · [中文](episodes/prefix-cache-attention/zh/) — Reusing the first 6 of 8 tokens leaves 15 visible query–key pairs per head. Of those, 12 still use cached keys.
- 🟡 [Which part of inference should you quantize?](episodes/inference-quantization/) · [中文](episodes/inference-quantization/zh/) — Trace weights, activations and KV data through one layer, then find when unpacking weights costs more than it saves.
- 🟡 [Does FP8 KV cache make prefill twice as fast?](episodes/fp8-kv-prefill/) · [中文](episodes/fp8-kv-prefill/zh/) — Compare two simulated attention paths with the same FP8 cache and separate storage savings from prefill time.
- 🟡 [How do you recover accuracy after quantization?](episodes/quantization-regression/) · [中文](episodes/quantization-regression/zh/) — Replay the same yes-or-no question, isolate a clipped activation and test whether changing its scale breaks other answers.
- 🟡 [Did a faster GPU kernel get the first token out sooner?](episodes/inference-latency/) · [中文](episodes/inference-latency/zh/) — Follow a request from the client to a GPU kernel and back to see why saving 10 ms on the GPU saves 8 ms at the client.
- 🟢 [How many requests meet both latency targets on this budget?](episodes/serving-goodput/) · [中文](episodes/serving-goodput/zh/) — Replay twenty requests and count those that meet both latency targets before dividing the bill.
- 🟢 [Which change made the assistant give a wrong answer?](episodes/answer-lineage/) · [中文](episodes/answer-lineage/zh/) — A stock count comes out wrong. Check the index and the scanned page, changing one thing at a time to isolate the error.
- 🔴 [Prefill and decode on separate GPUs: how do you choose tensor, data and expert parallel sizes for each?](episodes/pd-disaggregation-parallelism/) · [中文](episodes/pd-disaggregation-parallelism/zh/) — Make the model fit first, then size each pool from its own bottleneck: prefill takes the smallest TP that meets the first-token target, decode a TP that leaves room for a large KV batch and, for MoE, a wide expert-parallel group; data-parallel copies and pool sizes follow the traffic.

### Operations · 线上反馈

Overview: [English](topics/operations/) · [中文](topics/operations/zh/)

- 🟢 [Why did each reply cost more when every request succeeded?](episodes/retry-cost/) · [中文](episodes/retry-cost/zh/) — A late reply took two attempts. Recover the cost per timely response and test a rollback on the same requests.
- 🟡 [Which GPU held up the collective?](episodes/collective-wait/) · [中文](episodes/collective-wait/zh/) — Align four GPU timelines and change one delay to distinguish a late arrival from a slow exchange.

### GPU fleet · 集群调度

Overview: [English](topics/gpu-fleet/) · [中文](topics/gpu-fleet/zh/)

- 🟡 [When should a slow node stop taking new work?](episodes/fleet-health/) · [中文](episodes/fleet-health/zh/) — Swap workloads and compare reference timings and counter changes before draining a node or returning it to service.
- 🟡 [Why is the queue still full after the extra workers leave?](episodes/queue-drain/) · [中文](episodes/queue-drain/zh/) — Remove two temporary workers, adjust admission and account for the backlog on both sides of the gate.
- 🟢 [Why can a job wait with eight GPUs idle?](episodes/gpu-placement/) · [中文](episodes/gpu-placement/zh/) — Place four workers in one rack and time the wait for quota, healthy devices, startup and the first update.

### Parallelism and communication · 并行与通信

Overview: [English](topics/parallelism-communication/) · [中文](topics/parallelism-communication/zh/)

- 🟡 [Same seed, different shards. Why did the weights change?](episodes/sharded-initialization/) · [中文](episodes/sharded-initialization/zh/) — Move the boundaries of an eight-weight tensor and trace each draw back to its position in the reference sequence.
- 🟡 [One token picks two experts. How many copies cross the link?](episodes/moe-dispatch/) · [中文](episodes/moe-dispatch/zh/) — Move one expert to another GPU. Count activation copies, check the weighted result and see how much communication overlaps compute.
- 🔴 [DiT and AR with long sequences. What do Ulysses and Ring move?](episodes/dit-ar-sequence/) · [中文](episodes/dit-ar-sequence/zh/) — Follow eight positions across two GPUs. Compare swapping heads with passing KV blocks, then change from denoising to single-token decode.
- 🟢 [When does a faster kernel leave the step time unchanged?](episodes/critical-path/) · [中文](episodes/critical-path/zh/) — Halving a kernel leaves the step at 18 ms if an independent transfer still takes 18 ms and both must finish.
- 🟢 [Why can smaller shards save zero bytes in an all-gather?](episodes/padded-all-gather/) · [中文](episodes/padded-all-gather/zh/) — One extra byte changes the aligned slot size on three GPUs.
- 🔴 [How can a GPU that owns half a sequence attend to all of it?](episodes/sequence-to-heads/) · [中文](episodes/sequence-to-heads/zh/) — An all-to-all trades a slice of positions for full sequences on fewer heads, then the inverse exchange returns the outputs by position.
- 🔴 [FSDP already shards every weight evenly. Why ask for an uneven one?](episodes/ragged-sharding/) · [中文](episodes/ragged-sharding/zh/) — Batching a module's weights into one all-gather returns them ordered by rank, not by weight, so FSDP copies them twice; letting the ranks hold unequal contiguous spans removes the copies and keeps a quantization block inside one rank.
- 🟢 [PCIe, NVLink, RDMA: what does each connect, and which one is the bottleneck?](episodes/interconnects-pcie-nvlink-rdma/) · [中文](episodes/interconnects-pcie-nvlink-rdma/zh/) — One gradient all-reduce crosses two GPU nodes: PCIe joins the CPU to the GPUs and network cards, NVLink joins GPUs, RDMA joins nodes, and the bottleneck is the slowest link for the bytes it carries.
- 🔴 [A step is slow and one GPU is behind: is it tensor or expert parallelism?](episodes/tp-vs-ep-imbalance/) · [中文](episodes/tp-vs-ep-imbalance/zh/) — A tensor-parallel straggler is slow at equal work, while expert-parallel imbalance follows the tokens the router sends, so comparing each GPU's compute time with its token count, step by step, tells them apart.

### Kernels and numerics · 算子与数值

Overview: [English](topics/kernels-numerics/) · [中文](topics/kernels-numerics/zh/)

- 🟢 [The code runs on a new GPU. Is the job ready?](episodes/device-readiness/) · [中文](episodes/device-readiness/zh/) — Follow a layer through host preprocessing, weight loading and a GPU fallback, then test correctness and capacity separately.
- 🟡 [Why does lower precision help on one GPU and hurt on another?](episodes/low-precision-break-even/) · [中文](episodes/low-precision-break-even/zh/) — Time the multiply, scaling and packing separately to find when a faster multiply makes a layer slower.
- 🔴 [How do three GPU kernels compute one very long 1D softmax?](episodes/softmax-three-kernels/) · [中文](episodes/softmax-three-kernels/zh/) — Reduce local maxima and scaled sums, merge them in one block, then reread the input to write every probability. Test a wrong merge and inspect CUDA code.
- 🟡 [What can speed up a short chain of PyTorch operations?](episodes/fusion-vs-replay/) · [中文](episodes/fusion-vs-replay/zh/) — Trace a tensor through Python dispatch, GPU kernels and graph replay to distinguish fewer memory accesses from fewer launches.
- 🟡 [When does graph replay pay for changing input lengths?](episodes/graph-break-even/) · [中文](episodes/graph-break-even/zh/) — Vary sequence lengths and reuse counts to see when graph replay pays for setup, padding and extra memory.
- 🟡 [What does each sparse matrix format trade off?](episodes/sparse-matrix-formats/) · [中文](episodes/sparse-matrix-formats/zh/) — One 6 × 8 matrix with one long row, stored as COO, CSR, ELL, HYB and BSR: each format pays for that row somewhere, in bytes, padding, idle threads or atomics.
- 🔴 [How do you cut the syncs and memory traffic of a parallel sum on a GPU?](episodes/parallel-reduction/) · [中文](episodes/parallel-reduction/zh/) — Summing 16.8 million floats: from a naive tree with 592,137 barriers and three launches to a kernel that reads the input once, adds in registers, and syncs and writes once per block.
- 🟡 [When does double buffering hide memory latency, and when doesn't it?](episodes/double-buffering/) · [中文](episodes/double-buffering/zh/) — Two buffers turn L + C per tile into max(L, C) when the next load can be issued early; the L:C ratio, the tile count and the occupancy decide whether that is a gain.
- 🟡 [Can this kernel's cache hit rate still go up?](episodes/cache-hit-rate/) · [中文](episodes/cache-hit-rate/zh/) — Only as far as measured DRAM traffic is above the compulsory floor: compute the floor, measure, find what makes the gap, and check the kernel is memory-bound.
- 🟢 [A kernel moves 400 MB in 2 ms on a 500 GB/s GPU. Is that good?](episodes/effective-bandwidth/) · [中文](episodes/effective-bandwidth/zh/) — 200 GB/s is 40% of the rated 500 and 44% of what a copy reaches; for a memory-bound kernel the gap points to wasted bytes, fixed costs or too few bytes in flight.
- 🔴 [Moving a CUDA kernel to an Intel GPU: what do you check first?](episodes/porting-kernels-to-intel-gpus/) · [中文](episodes/porting-kernels-to-intel-gpus/zh/) — Move one CUDA matmul kernel to an Intel GPU: list the hardware facts it assumes (warp size, shared memory, async copy, Tensor Core tiles, occupancy, atomics), match a reference, then retune.
- 🟡 [Same four bits: why is NVFP4 more precise than MXFP4?](episodes/mxfp4-vs-nvfp4/) · [中文](episodes/mxfp4-vs-nvfp4/zh/) — Both store E2M1 values; NVFP4's FP8 block scale lands each block's largest value near 6, where MXFP4's power-of-two scale clips it or leaves the top of the grid unused, and its blocks of 16 keep an outlier's damage local.
- 🔴 [Can the batch change how NVFP4 quantizes a request?](episodes/nvfp4-global-scale/) · [中文](episodes/nvfp4-global-scale/zh/) — Built up from the four bits of an FP4 value: when the activation scale is computed from the whole batch, a request's quantized bits depend on its neighbours.

### State and recovery · 状态与恢复

Overview: [English](topics/state-recovery/) · [中文](topics/state-recovery/zh/)

- 🟡 [Why can the same checkpoint give a different first update?](episodes/resume-reduction-order/) · [中文](episodes/resume-reduction-order/zh/) — Trace the first update after a restart and see how a different reduction order can change a rounded sum.
- 🟡 [Can a complete checkpoint contain a state that never existed?](episodes/async-snapshot/) · [中文](episodes/async-snapshot/zh/) — Move a parameter update between two copies and catch a checkpoint assembled from different steps.
- 🟡 [Who owns the next batch when a replica rejoins?](episodes/replica-rejoin/) · [中文](episodes/replica-rejoin/zh/) — Remove a replica and bring it back while keeping six draws and the next update aligned.
- 🟡 [The sandbox went silent. Did the patch go through?](episodes/sandbox-recovery/) · [中文](episodes/sandbox-recovery/zh/) — Separate a test sandbox from a review service. Recover a test run and a missing submission receipt independently.
- 🟢 [Why can faster training steps finish the job later?](episodes/retained-progress/) · [中文](episodes/retained-progress/zh/) — Over one hour, separate rollback and restart time to see how much the faster training loop can afford to lose.
- 🟡 [Can you restart from three of four checkpoint shards?](episodes/checkpoint-commit/) · [中文](episodes/checkpoint-commit/zh/) — A failed write leaves three shards. Load the last committed set on two workers and test the next update against a continuous run.

<!-- catalog:end -->

## What an episode is

Each episode is a narrated, animated talk made with [animated-talk](https://github.com/ziming-zh/animated-talk-skills): an SVG scene player with voice, subtitles and music. The English version is `episodes/<slug>/index.html` and the Chinese version is `episodes/<slug>/zh/index.html`. Some episodes also have an `interactive.html` to play with. The episodes that are still interactive pages only are being converted.

## Layout

```text
episodes.json              catalog: topics and episodes (the source of truth)
index.html, zh/index.html  home pages, one per language (generated by scripts/catalog.py)
episodes/<slug>/           one folder per episode: index.html (English), zh/, voice/, music.m4a
topics/<topic>/            a chapter's overview: index.html, zh/, voice/, music.m4a, poster.png (generated by scripts/topic.py)
sources/<slug>/            story and Chinese sources of a talk
sources/topics/<topic>.json  a chapter's overview spec: one page per question, the scene and what is said over each step
assets/theme.css           the site palette (warm paper by day, a chalkboard by night), inlined into every page by scripts/theme.py
assets/music/               the study loops; each visit plays one at random
assets/home.css            styles for the home pages
assets/infra201.css        styles for the interactive pages
scripts/catalog.py         add an episode, rebuild both home pages and the list above, check the folders
scripts/topic.py           build a chapter's overview and its poster
plugin/                    the Claude Code plugin that adds and publishes episodes
```

## Adding an episode with Claude Code

In the Claude desktop app (or any Claude Code without the `claude` command), link the skill into your skills folder:

```bash
ln -sfn ~/Desktop/infra201/plugin/skills/infra201 ~/.claude/skills/infra201
```

With the Claude Code CLI, install it as a plugin instead:

```bash
claude plugin marketplace add ziming-zh/infra201
claude plugin install infra201@infra201
```

Then, in a new session, ask for a new Infra 201 episode or type `/infra201 <topic>`. The skill writes the talk in English and Chinese with voice and music, registers it in `episodes.json`, rebuilds the catalog, checks the pages and pushes.

By hand:

```bash
python3 scripts/catalog.py add --slug <slug> --kind talk --topic <topic> --music <style> \
    --title "<English title>" --title-zh "<中文标题>" --summary "<one sentence>" --summary-zh "<一句话>"
python3 scripts/catalog.py check
```

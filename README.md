# Infra 201

Short narrated animations about the problems you run into when you train and serve AI models, from number formats and kernels to communication, storage, training and inference. Each episode is in English, with a Chinese version written separately.

用带配音的小动画讲清楚 AI infra 里常碰到的问题，每一集有英文版和中文版。

Site: https://aisys.me/infra201/ (English) · https://aisys.me/infra201/zh/ (中文)

Each chapter starts with an **overview** that answers its questions in about a minute apiece, on the episodes' own pictures. From any answer you can jump into the full episode.

## Episodes

<!-- catalog:start -->
🟢 easy · 🟡 medium · 🔴 hard

### Data pipeline · 数据管道

Overview: [English](topics/data-pipeline/) · [中文](topics/data-pipeline/zh/)

- 🟡 [Which training shards need a rebuild after a parser change?](episodes/dataset-rebuild/) · [中文](episodes/dataset-rebuild/zh/) — When a parser fix and a deletion land together, rebuild each shard that depends on either one, and check the result against a clean build, since equal counts can hide a stale row.
- 🟡 [Can two GPUs help isolate a loss spike?](episodes/loss-replay/) · [中文](episodes/loss-replay/zh/) — Replaying the spike batch and a control batch on both versions of the code, from the same weights, shows whether the spike follows the data or the code.
- 🟡 [How can a data loader resume without skipping a repeated sample?](episodes/sampler-resume/) · [中文](episodes/sampler-resume/zh/) — When a worker has read ahead of training, a restart has to resume from the draws the checkpoint counted, or a repeated image gets skipped.
- 🟢 [Why can a queue of one still run out of memory?](episodes/bounded-queue-memory/) · [中文](episodes/bounded-queue-memory/zh/) — A queue of one name can still run out of memory, because workers hold their buffers until each write finishes, so the cap has to go on the buffers.

### Model training · 模型训练

Overview: [English](topics/model-training/) · [中文](topics/model-training/zh/)

- 🟡 [Why does the same 3B model reach 50% MFU on B300 and 30% on MI355X?](episodes/mfu-across-gpus/) · [中文](episodes/mfu-across-gpus/zh/) — Change the BF16 peak at fixed throughput, then trace the extra milliseconds in a simulated training step.
- 🟡 [Why can MoE load balancing skip a cross-node reduction in backward?](episodes/moe-balance-backward/) · [中文](episodes/moe-balance-backward/zh/) — Once expert counts are shared, each node can differentiate its own routing probabilities. Change the remote probabilities and see which gradients move.
- 🟡 [Why backpropagate through a frozen language model?](episodes/frozen-backward/) · [中文](episodes/frozen-backward/zh/) — Follow the gradient from the loss through a frozen language model back to the adapter, and see what breaks when recording is switched off instead.
- 🟡 [Why did saving less for backward barely lower peak memory?](episodes/training-memory-peak/) · [中文](episodes/training-memory-peak/zh/) — Recomputing activations saves 1.5 GiB in backward, but the Adam update still needs 18.5, so the step's peak drops by only 0.5.
- 🟡 [Why can a 3 GiB request fail with 4 GiB in the cache?](episodes/allocator-fragmentation/) · [中文](episodes/allocator-fragmentation/zh/) — A 3 GiB request fails with 4 GiB free because a live buffer splits the free space into two blocks of 2.
- 🟢 [Can equal patch counts still leave one GPU waiting?](episodes/patch-count-imbalance/) · [中文](episodes/patch-count-imbalance/zh/) — Two GPUs hold 8 image patches each, yet one has 50 attention pairs to score and the other 32, so the second sits waiting at the barrier.
- 🟢 [Do two local averages give the right gradient?](episodes/token-weighted-gradients/) · [中文](episodes/token-weighted-gradients/zh/) — Move the split between two GPUs and the mean of their local means drifts from 4 to 6, until you add the sums and counts and divide once.

### Post-training · 后训练

Overview: [English](topics/post-training/) · [中文](topics/post-training/zh/)

- 🟡 [Can rollout continue while one weight shard is missing?](episodes/rollout-handoff/) · [中文](episodes/rollout-handoff/zh/) — While one weight shard is still in transit, keep sampling on the complete old policy, and switch every sampler only once the new set checks out.
- 🟡 [How can two rollouts from the same policy have different version lags?](episodes/rollout-version-lag/) · [中文](episodes/rollout-version-lag/zh/) — One rollout waits for a tool while the trainer keeps updating, so two rollouts sampled with the same policy end up lagging by different amounts when the trainer picks them.
- 🟡 [Why train an actor if you already have a critic?](episodes/actor-critic/) · [中文](episodes/actor-critic/zh/) — A critic that predicts one value per prompt can't pick a token, but subtracting its prediction from each return makes the actor's update less noisy.
- 🟡 [Why does minimizing cross-entropy also minimize KL divergence?](episodes/kl-cross-entropy/) · [中文](episodes/kl-cross-entropy/zh/) — With four coin flips you can watch cross-entropy split into the data's fixed entropy plus KL, which is why lowering one lowers the other.
- 🟢 [What should a multi-turn assistant get rewarded for?](episodes/reward-design/) · [中文](episodes/reward-design/zh/) — A calendar assistant can earn points by saying a meeting moved, so the reward has to check the calendar itself, and the tool has to check for the user's permission.
- 🟡 [How do importance sampling and rejection sampling differ?](episodes/importance-vs-rejection/) · [中文](episodes/importance-vs-rejection/zh/) — When rollouts come from an older policy, weighting them fixes an average, while rejecting some of them gives you samples from the target itself.
- 🟡 [What changes when a model explores at test time?](episodes/train-test-exploration/) · [中文](episodes/train-test-exploration/zh/) — Exploring during training changes the weights for every later request, while trying many times at test time helps only this request, and only if you can pick the route that works.
- 🔴 [What should you check before replacing GRPO?](episodes/rl-stability-check/) · [中文](episodes/rl-stability-check/zh/) — Before you replace GRPO, check how often your reward tells four attempts apart, and whether training replays exactly what the sampler saw.
- 🟡 [How do PPO and GRPO estimate advantage?](episodes/ppo-grpo-advantage/) · [中文](episodes/ppo-grpo-advantage/zh/) — Work out by hand how a critic with GAE and a group of four answers each hand out credit to the same two tokens.
- 🔴 [When does PPO clipping silence a token’s gradient?](episodes/ppo-clip-cispo/) · [中文](episodes/ppo-clip-cispo/zh/) — Follow one token past both clipping bounds to see when PPO stops its gradient and how CISPO keeps it.
- 🔴 [Why does GRPO use a reference policy as well as an old policy?](episodes/grpo-reference-kl/) · [中文](episodes/grpo-reference-kl/zh/) — A fresh batch resets PPO's ratio to one, so only a fixed reference shows how far the policy has drifted.
- 🔴 [Where does DPO get its reward?](episodes/dpo-reward/) · [中文](episodes/dpo-reward/zh/) — DPO's reward is the policy's shift from a frozen reference, so it learns whatever the preference labels favor, length included.
- 🟡 [Can a rollout survive a tool timeout?](episodes/tool-retry-rollout/) · [中文](episodes/tool-retry-rollout/zh/) — When a tool call times out, a keyed retry recovers the receipt, and the rollout trains only if its outcome is verified and recent enough.
- 🟡 [If the reward comes only at the end, must the gradient flow back through the environment?](episodes/policy-gradient-no-env-backprop/) · [中文](episodes/policy-gradient-no-env-backprop/zh/) — An agent is rewarded only once its task is done, yet policy-gradient training never needs a derivative of the shell or the tests, because it weights each saved action's log-probability by the reward.

### Evaluation and release · 验证与发布

Overview: [English](topics/evaluation-release/) · [中文](topics/evaluation-release/zh/)

- 🟡 [Why can rolling back only the weights change the answer?](episodes/artifact-bundle/) · [中文](episodes/artifact-bundle/zh/) — Rolling back only the weights sends a word to another word's row, so roll back the whole release that was tested together and check which one each request reached.
- 🟢 [Why can 20% less time per step mean a longer wait for quality?](episodes/time-to-quality/) · [中文](episodes/time-to-quality/zh/) — A number format that makes every step 20 percent faster still reaches the quality target later, because the run needs 30 more steps.
- 🟢 [Why roll back a model with a higher average score?](episodes/canary-quality/) · [中文](episodes/canary-quality/zh/) — A new model scores higher on average and still fails its release gate, because long documents got much worse while the far more numerous short ones got a little better.

### Serving · 在线推理

Overview: [English](topics/serving/) · [中文](topics/serving/zh/)

- 🟢 [A test failed. How does an agent choose its next tool?](episodes/agent-loop/) · [中文](episodes/agent-loop/zh/) — A coding agent picks each tool from the result of its last call, and a saved edit still needs a test before the fix counts.
- 🟡 [The tool is available. Can the agent submit the patch?](episodes/agent-harness/) · [中文](episodes/agent-harness/zh/) — A working submit tool isn't permission, so the harness lets a write through only when the test and the approval name the same revision.
- 🟡 [Which memories should an agent reuse on a new task?](episodes/agent-memory/) · [中文](episodes/agent-memory/zh/) — A shortcut that got the right mean last time breaks on a batch that only looks the same, so reuse the procedure and recompute the answer.
- 🔴 [What does linear attention keep between prefill and decode?](episodes/linear-attention-state/) · [中文](episodes/linear-attention-state/zh/) — A linear attention layer hands decode one state whose size never changes, while the full attention layers beside it hand over a cache that grows with the prompt.
- 🟡 [What do batching and scheduling each optimize in LLM serving?](episodes/batch-token-budget/) · [中文](episodes/batch-token-budget/zh/) — A bigger token budget starts a new prompt sooner but stretches the gaps in a reply that's already running, so judge the scheduler by how many requests meet both latency targets.
- 🟢 [How much KV cache does one request need?](episodes/kv-cache-size/) · [中文](episodes/kv-cache-size/zh/) — Count the keys and values one token leaves in each layer, multiply by the layers and the tokens kept, and one request of 8,192 tokens comes to 1 GiB.
- 🟡 [Can a new request start when the free KV blocks are scattered?](episodes/paged-kv-allocation/) · [中文](episodes/paged-kv-allocation/zh/) — A table of fixed-size blocks lets a request use free KV memory wherever it sits, and a block shared with other requests is reused only once nobody can still be reading it.
- 🟡 [What does attention still compute after a prefix cache hit?](episodes/prefix-cache-attention/) · [中文](episodes/prefix-cache-attention/zh/) — A prefix hit skips the cached tokens' own queries, but each new token still attends to the whole prefix, so 15 of 36 attention pairs remain and 12 of them use cached keys.
- 🟡 [Which part of inference should you quantize?](episodes/inference-quantization/) · [中文](episodes/inference-quantization/zh/) — Follow weights, activations and the KV cache through one decode step, and see when unpacking packed weights costs more time than it saves.
- 🟡 [Does FP8 KV cache make prefill twice as fast?](episodes/fp8-kv-prefill/) · [中文](episodes/fp8-kv-prefill/zh/) — An FP8 KV cache halves what prefill writes, but prefill only gets as much faster as attention does, here 8 percent.
- 🟡 [How do you recover accuracy after quantization?](episodes/quantization-regression/) · [中文](episodes/quantization-regression/zh/) — When a quantized model flips an answer, restore one kind of number at a time to find where the error starts, then fix the range there.
- 🟡 [Did a faster GPU kernel get the first token out sooner?](episodes/inference-latency/) · [中文](episodes/inference-latency/zh/) — A GPU kernel gets 10 ms faster, but the user gains only 8, because the CPU work running beside it becomes the branch that finishes last.
- 🟢 [How many requests meet both latency targets on this budget?](episodes/serving-goodput/) · [中文](episodes/serving-goodput/zh/) — Twenty requests finish in ten seconds, but only nine meet both latency targets, so divide the bill by those nine.
- 🟢 [Which change made the assistant give a wrong answer?](episodes/answer-lineage/) · [中文](episodes/answer-lineage/zh/) — Trace a wrong stock count back through the request's trace to the parser that misread the scan, then confirm it with a replay that changes nothing else.
- 🔴 [Prefill and decode on separate GPUs: how do you choose tensor, data and expert parallel sizes for each?](episodes/pd-disaggregation-parallelism/) · [中文](episodes/pd-disaggregation-parallelism/zh/) — Make the model fit first, then size each pool by what it waits on. Prefill gets the smallest tensor-parallel size that meets the first-token target, decode gets room for a big batch, and traffic sets how many copies of each you need.

### Operations · 线上反馈

Overview: [English](topics/operations/) · [中文](topics/operations/zh/)

- 🟢 [Why did each reply cost more when every request succeeded?](episodes/retry-cost/) · [中文](episodes/retry-cost/zh/) — Every request succeeded, but three timed out and were retried while their first attempt kept running, so each of those replies was paid for twice.
- 🟡 [Which GPU held up the collective?](episodes/collective-wait/) · [中文](episodes/collective-wait/zh/) — GPU A spends 10 milliseconds in an all-reduce, but most of that is waiting for GPU D, so look at the work D did before it arrived.

### GPU fleet · 集群调度

Overview: [English](topics/gpu-fleet/) · [中文](topics/gpu-fleet/zh/)

- 🟡 [When should a slow node stop taking new work?](episodes/fleet-health/) · [中文](episodes/fleet-health/zh/) — Swap the batches, time a reference run against matched peers, and pause the node only when the same work stays slow on it past a limit set in advance.
- 🟡 [Why is the queue still full after the extra workers leave?](episodes/queue-drain/) · [中文](episodes/queue-drain/zh/) — When borrowed workers leave and admission only drops to what the rest can finish, the backlog stays the same size, so it drains only while fewer tasks come in than go out.
- 🟢 [Why can a job wait with eight GPUs idle?](episodes/gpu-placement/) · [中文](episodes/gpu-placement/zh/) — Eight GPUs are idle, but no rack has four healthy ones the job may use, so it waits, and its first update comes ten minutes after it was submitted.

### Parallelism and communication · 并行与通信

Overview: [English](topics/parallelism-communication/) · [中文](topics/parallelism-communication/zh/)

- 🟡 [Same seed, different shards. Why did the weights change?](episodes/sharded-initialization/) · [中文](episodes/sharded-initialization/zh/) — If each GPU restarts its generator at the seed, a new split changes the model, so each draw has to follow the weight's position in the full tensor.
- 🟡 [One token picks two experts. How many copies cross the link?](episodes/moe-dispatch/) · [中文](episodes/moe-dispatch/zh/) — A token that picks two experts sends one copy to each GPU that holds them, so two experts on one GPU cost a single copy.
- 🔴 [For long DiT and AR sequences, what do Ulysses and Ring move?](episodes/dit-ar-sequence/) · [中文](episodes/dit-ar-sequence/zh/) — For long sequences in diffusion and language models, Ulysses swaps heads between GPUs and Ring passes keys and values around, and decoding changes which fits.
- 🟢 [When does a faster kernel leave the step time unchanged?](episodes/critical-path/) · [中文](episodes/critical-path/zh/) — A faster kernel shortens the step only when it sits on the chain of work the step's end waits for, so a kernel running beside a longer transfer only gains slack.
- 🟢 [Why can smaller shards save zero bytes in an all-gather?](episodes/padded-all-gather/) · [中文](episodes/padded-all-gather/zh/) — When an all-gather pads every shard to one slot, the widest shard sets the slot, so one extra byte can wipe out what compression saved.
- 🔴 [How can a GPU that owns half a sequence attend to all of it?](episodes/sequence-to-heads/) · [中文](episodes/sequence-to-heads/zh/) — A GPU holding half a sequence can attend to all of it by trading its positions for whole heads in an all-to-all, then trading back.
- 🔴 [FSDP already shards every weight evenly. Why ask for an uneven one?](episodes/ragged-sharding/) · [中文](episodes/ragged-sharding/zh/) — Even shards force copies around FSDP's all-gather and cut quantization blocks in half, and uneven pieces cut on block boundaries avoid both.
- 🟢 [What do PCIe, NVLink and RDMA each connect, and which is the bottleneck?](episodes/interconnects-pcie-nvlink-rdma/) · [中文](episodes/interconnects-pcie-nvlink-rdma/zh/) — PCIe, NVLink and the RDMA network each join a different pair of parts, and an all-reduce runs as fast as the slowest link its bytes cross, here the network.
- 🔴 [One GPU is behind. Is it tensor or expert parallelism?](episodes/tp-vs-ep-imbalance/) · [中文](episodes/tp-vs-ep-imbalance/zh/) — When one GPU keeps finishing late, its time per token tells you whether the router gave it more tokens or the GPU itself is slow.

### Kernels and numerics · 算子与数值

Overview: [English](topics/kernels-numerics/) · [中文](topics/kernels-numerics/zh/)

- 🟢 [The code runs on a new GPU. Is the job ready?](episodes/device-readiness/) · [中文](episodes/device-readiness/zh/) — Code that runs on a new GPU may be running a fallback kernel, which can match the reference and still miss its time budget.
- 🟡 [Why does lower precision help on one GPU and hurt on another?](episodes/low-precision-break-even/) · [中文](episodes/low-precision-break-even/zh/) — A faster low-precision multiply can make a layer slower when scaling and packing the data takes longer than the time it saves.
- 🔴 [How do three GPU kernels compute one very long 1D softmax?](episodes/softmax-three-kernels/) · [中文](episodes/softmax-three-kernels/zh/) — Three kernels split a long softmax, and the middle one has to rescale each block's sum to a shared maximum before adding them.
- 🟡 [What can speed up a short chain of PyTorch operations?](episodes/fusion-vs-replay/) · [中文](episodes/fusion-vs-replay/zh/) — Graph replay saves the launch gaps between small kernels and fusion also saves their memory traffic, so the trace tells you which one to try.
- 🟡 [When does graph replay pay off for inputs of different lengths?](episodes/graph-break-even/) · [中文](episodes/graph-break-even/zh/) — A captured graph pays off only after enough rounds cover its setup, and one graph per input length needs memory that padding doesn't.
- 🟡 [What does each sparse matrix format trade off?](episodes/sparse-matrix-formats/) · [中文](episodes/sparse-matrix-formats/zh/) — Stored five ways, one small matrix with one long row shows that every sparse format pays for that row somewhere, so choose by your matrix's row lengths and the operation you run.
- 🔴 [How do you cut the syncs and memory traffic of a parallel sum on a GPU?](episodes/parallel-reduction/) · [中文](episodes/parallel-reduction/zh/) — To sum 16.8 million floats fast, read them once, add in registers and warp shuffles, and sync and write once per block, with a fixed-order second pass when every run must give the same bits.
- 🟡 [When does double buffering hide memory latency, and when doesn't it?](episodes/double-buffering/) · [中文](episodes/double-buffering/zh/) — A second buffer hides the shorter of load and compute, but only when the next load can start early, the loop has enough tiles, and other blocks on the SM aren't already hiding the wait.
- 🟡 [Can this kernel's cache hit rate still go up?](episodes/cache-hit-rate/) · [中文](episodes/cache-hit-rate/zh/) — A hit rate can only climb as far as the kernel's DRAM traffic sits above one pass over its data, so compute that floor, measure the bytes, and find out why the gap is there.
- 🟢 [A kernel moves 400 MB in 2 ms on a 500 GB/s GPU. Is that good?](episodes/effective-bandwidth/) · [中文](episodes/effective-bandwidth/zh/) — A kernel's bandwidth means little against the spec sheet. Compare it with a copy measured on the same GPU, and if it falls short, look at the bytes it moves, its fixed costs and the loads it keeps in flight.
- 🔴 [What do you check first when a CUDA kernel moves to an Intel GPU?](episodes/porting-kernels-to-intel-gpus/) · [中文](episodes/porting-kernels-to-intel-gpus/zh/) — Before you tune a CUDA kernel on an Intel GPU, check every hardware fact it takes for granted, then match a reference, and only then retune.
- 🟡 [Same four bits: why is NVFP4 more precise than MXFP4?](episodes/mxfp4-vs-nvfp4/) · [中文](episodes/mxfp4-vs-nvfp4/zh/) — Both store the same four-bit values, but NVFP4's finer FP8 scale puts each block's largest value near 6 instead of clipping it or wasting the top of the grid, and its blocks of 16 keep an outlier's damage local.
- 🔴 [Can the batch change how NVFP4 quantizes a request?](episodes/nvfp4-global-scale/) · [中文](episodes/nvfp4-global-scale/zh/) — If an activation's FP32 tensor scale is computed from the whole batch, a neighbour's large value can move a request's block scales and flip its four-bit codes, so keep activation scales calibrated or per token.

### State and recovery · 状态与恢复

Overview: [English](topics/state-recovery/) · [中文](topics/state-recovery/zh/)

- 🟡 [Why can the same checkpoint give a different first update?](episodes/resume-reduction-order/) · [中文](episodes/resume-reduction-order/zh/) — The same checkpoint gives a different first update on new machines, because they add the same gradients in another order and round after every addition.
- 🟡 [Can a complete checkpoint contain a state that never existed?](episodes/async-snapshot/) · [中文](episodes/async-snapshot/zh/) — A background save can read one shard before an update and the other after it, so copy every shard from the same step before training moves on.
- 🟡 [Who owns the next batch when a replica rejoins?](episodes/replica-rejoin/) · [中文](episodes/replica-rejoin/zh/) — When a replica rejoins, two draws get trained on twice unless the group and its data split switch together at one committed step.
- 🟡 [The sandbox went silent. Did the patch go through?](episodes/sandbox-recovery/) · [中文](episodes/sandbox-recovery/zh/) — When a sandbox goes silent after sending a patch, only the review service can say whether it arrived, so look up the request key there before retrying.
- 🟢 [Why can faster training steps finish the job later?](episodes/retained-progress/) · [中文](episodes/retained-progress/zh/) — A loop that runs 20 percent faster ends the hour behind, because one failure costs it more training than the speedup gains.
- 🟡 [Can you restart from three of four checkpoint shards?](episodes/checkpoint-commit/) · [中文](episodes/checkpoint-commit/zh/) — When one writer fails mid-save, the job restarts from the last step whose manifest was published, and checks that the next update matches.

<!-- catalog:end -->

## What an episode is

Each episode is a narrated, animated talk made with [animated-talk](https://github.com/ziming-zh/animated-talk-skills): an SVG scene player with voice, subtitles and music. The English version is `episodes/<slug>/index.html` and the Chinese version is `episodes/<slug>/zh/index.html`. A few episodes also have an `interactive.html`: one question the talk leaves open, where the reader guesses first, then drags one slider to see where the talk's result stops holding.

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
scripts/catalog.py         add an episode, rebuild both home pages and the list above, check the folders
scripts/topic.py           build a chapter's overview and its poster
scripts/lab.py             build an episode's interactive page from sources/<slug>/insight.js (templates/insight.html, insight-kit.js)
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

# Infra 201

Short animated explainers for problems that come up in AI infrastructure work: quantization and number formats, precision, storage, communication, kernels, and training and inference systems. Each episode is a narrated animation in English, with a Chinese version.

用带配音的小动画讲清楚 AI infra 里常碰到的问题，每一集有英文版和中文版。

Site: https://aisys.me/infra201/ (English) · https://aisys.me/infra201/zh/ (中文)

Each chapter opens with an **overview**: one page per question, about 30 seconds each, that gives the answer on the episode's own picture. Zoom in to jump to that place in the full episode.

## Episodes

<!-- catalog:start -->
### Quantization and number formats · 量化与数值格式

Overview: [English](topics/quantization/) · [中文](topics/quantization/zh/)

- [Same four bits: why is NVFP4 more precise than MXFP4?](episodes/mxfp4-vs-nvfp4/) · [中文](episodes/mxfp4-vs-nvfp4/zh/) — Both store E2M1 values; NVFP4's FP8 block scale lands each block's largest value near 6, where MXFP4's power-of-two scale clips it or leaves the top of the grid unused, and its blocks of 16 keep an outlier's damage local.
- [Can the batch change how NVFP4 quantizes a request?](episodes/nvfp4-global-scale/) · [中文](episodes/nvfp4-global-scale/zh/) — Built up from the four bits of an FP4 value: when the activation scale is computed from the whole batch, a request's quantized bits depend on its neighbours.

### RL training systems · RL 训练系统

Overview: [English](topics/rl-systems/) · [中文](topics/rl-systems/zh/)

- [How can two rollouts from the same policy have different version lags?](episodes/rollout-version-lag/) · [中文](episodes/rollout-version-lag/zh/) — A tool call keeps one rollout waiting while the trainer advances, so the same sampling version yields different lags at selection.
- [If the reward comes only at the end, must the gradient flow back through the environment?](episodes/policy-gradient-no-env-backprop/) · [中文](episodes/policy-gradient-no-env-backprop/zh/) — An agent is rewarded only when its task is done, yet policy-gradient training never differentiates the shell or the tests: it weights each saved action's log-probability by the reward.

### GPU kernels and memory · GPU kernel 与访存

Overview: [English](topics/kernels-memory/) · [中文](topics/kernels-memory/zh/)

- [What does each sparse matrix format trade off?](episodes/sparse-matrix-formats/) · [中文](episodes/sparse-matrix-formats/zh/) — One 6 × 8 matrix with one long row, stored as COO, CSR, ELL, HYB and BSR: each format pays for that row somewhere, in bytes, padding, idle threads or atomics.
- [How do you cut the syncs and memory traffic of a parallel sum on a GPU?](episodes/parallel-reduction/) · [中文](episodes/parallel-reduction/zh/) — Summing 16.8 million floats: from a naive tree with 592,137 barriers and three launches to a kernel that reads the input once, adds in registers, and syncs and writes once per block.
- [When does double buffering hide memory latency, and when doesn't it?](episodes/double-buffering/) · [中文](episodes/double-buffering/zh/) — Two buffers turn L + C per tile into max(L, C) when the next load can be issued early; the L:C ratio, the tile count and the occupancy decide whether that is a gain.
- [Can this kernel's cache hit rate still go up?](episodes/cache-hit-rate/) · [中文](episodes/cache-hit-rate/zh/) — Only as far as measured DRAM traffic is above the compulsory floor: compute the floor, measure, find what makes the gap, and check the kernel is memory-bound.
- [A kernel moves 400 MB in 2 ms on a 500 GB/s GPU. Is that good?](episodes/effective-bandwidth/) · [中文](episodes/effective-bandwidth/zh/) — 200 GB/s is 40% of the rated 500 and 44% of what a copy reaches; for a memory-bound kernel the gap points to wasted bytes, fixed costs or too few bytes in flight.

### Parallelism and communication · 并行与通信

Overview: [English](topics/parallelism-communication/) · [中文](topics/parallelism-communication/zh/)

- [Why can smaller shards save zero bytes in an all-gather?](episodes/padded-all-gather/) · [中文](episodes/padded-all-gather/zh/) — Follow one extra byte as it changes the aligned slot size on three GPUs.
- [How can a GPU that owns half a sequence attend to all of it?](episodes/sequence-to-heads/) · [中文](episodes/sequence-to-heads/zh/) — An all-to-all trades a slice of positions for full sequences on fewer heads, then the inverse exchange returns the outputs by position.
- [FSDP already shards every weight evenly. Why ask for an uneven one?](episodes/ragged-sharding/) · [中文](episodes/ragged-sharding/zh/) — Batching a module's weights into one all-gather returns them ordered by rank, not by weight, so FSDP copies them twice; letting the ranks hold unequal contiguous spans removes the copies and keeps a quantization block inside one rank.
- [PCIe, NVLink, RDMA: what does each connect, and which one is the bottleneck?](episodes/interconnects-pcie-nvlink-rdma/) · [中文](episodes/interconnects-pcie-nvlink-rdma/zh/) — Follow one gradient all-reduce across two GPU nodes: PCIe joins the CPU to the GPUs and network cards, NVLink joins GPUs, RDMA joins nodes, and the bottleneck is the slowest link for the bytes it carries.
- [A step is slow and one GPU is behind: is it tensor or expert parallelism?](episodes/tp-vs-ep-imbalance/) · [中文](episodes/tp-vs-ep-imbalance/zh/) — A tensor-parallel straggler is slow at equal work, while expert-parallel imbalance follows the tokens the router sends, so comparing each GPU's compute time with its token count, step by step, tells them apart.
- [Prefill and decode on separate GPUs: how do you choose tensor, data and expert parallel sizes for each?](episodes/pd-disaggregation-parallelism/) · [中文](episodes/pd-disaggregation-parallelism/zh/) — Make the model fit first, then size each pool from its own bottleneck: prefill takes the smallest TP that meets the first-token target, decode a TP that leaves room for a large KV batch and, for MoE, a wide expert-parallel group; data-parallel copies and pool sizes follow the traffic.

### Hardware portability · 硬件可移植性

Overview: [English](topics/hardware-portability/) · [中文](topics/hardware-portability/zh/)

- [Moving a CUDA kernel to an Intel GPU: what do you check first?](episodes/porting-kernels-to-intel-gpus/) · [中文](episodes/porting-kernels-to-intel-gpus/zh/) — Follow one CUDA matmul kernel to an Intel GPU: list the hardware facts it assumes (warp size, shared memory, async copy, Tensor Core tiles, occupancy, atomics), match a reference, then retune.

### Training systems · 训练系统

Overview: [English](topics/training-systems/) · [中文](topics/training-systems/zh/)

- [How can a data loader resume without skipping a repeated sample?](episodes/sampler-resume/) · [中文](episodes/sampler-resume/zh/) — In the draw order P, Q, P, R, a checkpoint after Q must preserve the next occurrence of P even if a worker has already fetched it.
- [Why can a queue of one still run out of memory?](episodes/bounded-queue-memory/) · [中文](episodes/bounded-queue-memory/zh/) — Even with an empty queue, workers can hold buffers for unfinished writes. A fixed pool caps their total size.
- [Can equal patch counts still leave one GPU waiting?](episodes/patch-count-imbalance/) · [中文](episodes/patch-count-imbalance/zh/) — With independent dense attention, 8 patches per GPU can mean 50 query–key pairs on one GPU and 32 on the other, per head.
- [When does a faster kernel leave the step time unchanged?](episodes/critical-path/) · [中文](episodes/critical-path/zh/) — Halving a kernel leaves the step at 18 ms if an independent transfer still takes 18 ms and both must finish.
- [Do two local averages give the right gradient?](episodes/token-weighted-gradients/) · [中文](episodes/token-weighted-gradients/zh/) — Move the split between two GPUs and see why six fixed gradients can give two different averages.

### RL signals and sampling · RL 信号与采样

Overview: [English](topics/rl-signals/) · [中文](topics/rl-signals/zh/)

- [Why train an actor when we have a critic?](episodes/actor-critic/) · [中文](episodes/actor-critic/zh/) — A two-token policy shows what a value estimate leaves out and how subtracting it can steady a policy gradient.
- [Why does minimizing cross-entropy also minimize KL divergence?](episodes/kl-cross-entropy/) · [中文](episodes/kl-cross-entropy/zh/) — Four coin flips turn maximum likelihood into cross-entropy and show why the order of the distributions matters.
- [What should a multi-turn assistant get rewarded for?](episodes/reward-design/) · [中文](episodes/reward-design/zh/) — A calendar assistant learns the difference between saying a meeting moved and actually moving it with permission.
- [How do importance sampling and rejection sampling differ?](episodes/importance-vs-rejection/) · [中文](episodes/importance-vs-rejection/zh/) — One biased draw can contribute to a weighted average or pass a random test to become a sample from the target distribution.
- [What changes when a model explores at test time?](episodes/train-test-exploration/) · [中文](episodes/train-test-exploration/zh/) — A maze separates the chance of finding a good route from the chance of choosing it, and shows what a policy update changes.

### RL update stability · RL 更新与稳定性

Overview: [English](topics/rl-stability/) · [中文](topics/rl-stability/zh/)

- [What should we check before changing GRPO?](episodes/rl-stability-check/) · [中文](episodes/rl-stability-check/zh/) — Use four attempts at the same question to separate sparse rewards from mismatched contexts, policy lag and expert routing.
- [How do PPO and GRPO estimate advantage?](episodes/ppo-grpo-advantage/) · [中文](episodes/ppo-grpo-advantage/zh/) — Compare a critic’s predictions along a correct answer with the scores of other answers to the same prompt.
- [When does PPO clipping silence a token’s gradient?](episodes/ppo-clip-cispo/) · [中文](episodes/ppo-clip-cispo/zh/) — Follow one token past both clipping thresholds and compare the gradient that survives under CISPO.
- [Why does GRPO use a reference policy as well as an old policy?](episodes/grpo-reference-kl/) · [中文](episodes/grpo-reference-kl/zh/) — At one prefix, the old policy can match the current policy exactly while the reference KL remains positive.
- [Does reducing the loss twice change the gradient?](episodes/loss-all-reduce/) · [中文](episodes/loss-all-reduce/zh/) — Trace two local losses through logging and backward to see when a second reduction changes a metric, a gradient or the step time.
- [Where does DPO get its reward?](episodes/dpo-reward/) · [中文](episodes/dpo-reward/zh/) — Compare two answers against a frozen reference to recover DPO’s implicit reward, then swap their lengths to test what the policy learned.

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

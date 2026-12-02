# Infra 201

用小动画讲清楚 AI infra 里常碰到的问题：量化与数值格式、精度、存储、通信、kernel，以及训练和推理系统。每一集讲一件事，可以单独看。

Short animated explainers for problems that come up in AI infrastructure work: quantization and number formats, precision, storage, communication, kernels, and training and inference systems.

Site: https://ziming-zh.github.io/infra201/

## Episodes

<!-- catalog:start -->
### 量化与数值格式 · Quantization and number formats

- [MXFP4 与 NVFP4：同样 4 bit，精度差在哪](episodes/mxfp4-vs-nvfp4/) — 元素都是 E2M1，差别在缩放：2 的幂还是 FP8，32 个还是 16 个共用一个。可以拖动 amax 和离群值。
- [NVFP4 的全局缩放为什么会破坏 batch 不变性](episodes/nvfp4-global-scale/) — 激活的 FP32 全局缩放如果按整个 batch 现算，同一个请求换了邻居，量化出的 bit 就不同。

### RL 训练系统 · RL training systems

- [奖励在最后，梯度不穿过环境](episodes/policy-gradient-no-env-backprop/) — 多步 agent 的奖励在最后才出现，策略梯度对每一步动作的概率求导，用回报加权后相加。

<!-- catalog:end -->

## Two kinds of episode

- **交互图（interactive）**：一个页面，一张可以拖动或逐帧播放的图，下面是文字说明。样式来自 `assets/infra201.css`。
- **动画讲解（talk）**：用 [animated-talk](https://github.com/ziming-zh/animated-talk-skills) 做的带配音、字幕和音乐的讲解，整个文件夹放在 `episodes/<slug>/`。

## Layout

```text
episodes.json              catalog: topics and episodes (the source of truth)
episodes/<slug>/index.html one folder per episode
assets/infra201.css        page styles and the host styles interactive episodes use
scripts/catalog.py         add an episode, rebuild index.html and the list above, check the folders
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

Then, in a new session, ask for a new Infra 201 episode or type `/infra201 <topic>`. The skill writes the episode, registers it in `episodes.json`, rebuilds the catalog, checks the page and pushes.

By hand:

```bash
python3 scripts/catalog.py add --slug <slug> --title "<标题>" --summary "<一句话>" --topic <topic> --kind interactive
python3 scripts/catalog.py check
```

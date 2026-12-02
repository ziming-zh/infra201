# Infra 201

Short animated explainers for problems that come up in AI infrastructure work: quantization and number formats, precision, storage, communication, kernels, and training and inference systems. Each episode is a narrated animation in English, with a Chinese version.

用带配音的小动画讲清楚 AI infra 里常碰到的问题，每一集有英文版和中文版。

Site: https://aisys.me/infra201/

## Episodes

<!-- catalog:start -->
### Quantization and number formats · 量化与数值格式

- [MXFP4 vs NVFP4: same 4 bits, different precision](episodes/mxfp4-vs-nvfp4/) — Both store E2M1 elements; the difference is the scale: a power of two or FP8, shared by 32 values or by 16. Drag the block maximum and an outlier.
- [Same request, different bits: NVFP4's tensor scale and batch invariance](episodes/nvfp4-global-scale/) · [中文](episodes/nvfp4-global-scale/zh/) — If the FP32 activation scale is computed from the whole batch, the same request quantizes to different bits next to different neighbours.

### RL training systems · RL 训练系统

- [The reward comes last, but gradients don't flow through the environment](episodes/policy-gradient-no-env-backprop/) — A multi-step agent is rewarded at the end; policy gradients differentiate each action's probability and weight it by the return.

<!-- catalog:end -->

## What an episode is

Each episode is a narrated, animated talk made with [animated-talk](https://github.com/ziming-zh/animated-talk-skills): an SVG scene player with voice, subtitles and music, and an article under it. The English version is `episodes/<slug>/index.html` and the Chinese version is `episodes/<slug>/zh/index.html`. Some episodes also have an `interactive.html` to play with. The episodes that are still interactive pages only are being converted.

## Layout

```text
episodes.json              catalog: topics and episodes (the source of truth)
episodes/<slug>/           one folder per episode: index.html (English), zh/, voice/, music.m4a
sources/<slug>/            article and Chinese sources of a talk
assets/infra201.css        styles for the catalog and the interactive pages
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

Then, in a new session, ask for a new Infra 201 episode or type `/infra201 <topic>`. The skill writes the talk in English and Chinese with voice and music, registers it in `episodes.json`, rebuilds the catalog, checks the pages and pushes.

By hand:

```bash
python3 scripts/catalog.py add --slug <slug> --kind talk --topic <topic> --music <style> \
    --title "<English title>" --title-zh "<中文标题>" --summary "<one sentence>" --summary-zh "<一句话>"
python3 scripts/catalog.py check
```

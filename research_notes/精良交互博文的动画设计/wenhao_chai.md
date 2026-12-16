# Wenhao Chai's blog (wenhaochai.com/blogs): how its animated and interactive posts are designed and built

Method note: I downloaded and read the HTML source of every post and experiment page that is linked or hidden on the blog index, plus the shared scripts and stylesheet (`assets/article-charts.js`, `site.js`, `site.css`, and the per-post "director"/"film" scripts), on 2026-12-15. I did not take screenshots of rendered pages, so statements about how things look come from the code: colors, fonts, timings, and the code comments. X/Twitter pages returned HTTP 402 to the fetcher, so reader numbers come from the X cards and the "X Scholar" page that the author hosts on his own site. All post dates are the posts' own `datePublished` metadata.

## 1. Which blog is it, and how was it confirmed?

### Takeaway
The blog is **https://wenhaochai.com/blogs.html**, and its RSS feed is https://wenhaochai.com/feed.xml. It belongs to Wenhao Chai, a second-year CS Ph.D. student at Princeton advised by Karthik Narasimhan and a recent student researcher at Google DeepMind, who posts on X as @wenhaocha1. It matches the brief: animated, bilingual (EN/中文) technical posts on video models, scaling, compression, tokenizers, agents and evaluation. Another Wenhao Chai, a chemical-engineering Ph.D. student at MIT, has no such blog.

### Cited Findings
- The homepage metadata describes him as a "CS Ph.D. student at Princeton University, working on Recursive Self-Improvement (RSI)". Its schema.org data lists affiliation Princeton, worksFor Google DeepMind, alumniOf University of Washington and Zhejiang University, and the email wenhao.chai@princeton.edu. It also links X (x.com/wenhaocha1), GitHub (github.com/wenhaochai), Zhihu (zhihu.com/people/chai-wen-hao-9) and Xiaohongshu. — [wenhaochai.com](https://wenhaochai.com/)
- Homepage bio: second-year Ph.D. student advised by Karthik Narasimhan. Master's from UW, bachelor's from ZJU. Student researcher at Google DeepMind (joined May 2026). Interned at Pika Labs (with Christopher Manning) and Microsoft Research Asia. Leads MovieChat (hour-long video understanding) and co-leads LiveCodeBench Pro. Named to AI25 by Sequoia China and MIT Technology Review China (Jul 2026). — [wenhaochai.com](https://wenhaochai.com/)
- His earlier homepage, rese1f.github.io, described him as a UW graduate student in the Information Processing Lab advised by Jenq-Neng Hwang. The same person kept the handle "rese1f", which his current site still uses for Instagram. — [rese1f.github.io (search snippet)](https://rese1f.github.io); [wenhaochai.com](https://wenhaochai.com/)
- A different Wenhao Chai is a chemical-engineering Ph.D. student at MIT working on AI and robotic lab automation. — [fab.cba.mit.edu (search snippet)](https://fab.cba.mit.edu/classes/863.22/CBA/people/Wenhao/about.html)
- The blog index is headed "Blog: Notes and slides on topics I find interesting". Every 2026 post page has an `x-rail` aside that embeds the matching @wenhaocha1 post on X, with its video. — [blogs.html](https://wenhaochai.com/blogs.html); e.g. [agentic-ppl.html](https://wenhaochai.com/blogs/agentic-ppl.html)
- MIT Technology Review China profiled him (as 柴文浩) for long-video models and LiveCodeBench Pro. — [mittrchina.com (search snippet)](https://mittrchina.com/news/detail/15114)

### Inferences
- The identification is secure. The domain, the Princeton/DeepMind schema data, the X handle embedded in every post, and the GitHub repos that host the posts' code (e.g. `wenhaochai/swe-pretrain`, `wenhaochai/rtx-h100`) all point to the same person.

### Gaps
- The site's own source repository is not public. `gh api repos/wenhaochai/wenhaochai.github.io` returns 404. So the build tools that the code comments mention (`tools/exp-art/style.js`, `tools/exp-art/render_film.py`, `docs/project/agentic-video-eval-video/build-site.sh`) could not be read.

## 2. Which posts exist (to Dec 2026), and which have animations or interactive figures?

### Takeaway
The index lists 10 posts dated **19 Sep to 6 Dec 2026**. Five earlier posts (Oct 2024 to Sep 2025) are hidden in HTML comments but still reachable by URL. The earlier posts are static: PNG/JPG figures and KaTeX math, with no animation. **Every 2026 post** has moving or interactive figures. The richest are: Predictable Swarm Scaling, Larger Tokenizers (vocab-multi-epoch), Vision Generators Are Super Compressors (DDCM), The Agentic Era of Video Understanding, SWE-PreTrain, Penalty Bench, and the Text-to-image Scaling Handbook.

### Cited Findings

**Full list (date, title, URL, kind of figures):**

| Date | Post | Figures |
|---|---|---|
| 2024-10-30 | Bridging the Parallel Decoding of LLMs with the Diffusion Process ([page](https://wenhaochai.com/blogs/bridging-parallel-decoding-with-diffusion.html); original in the ICLR 2025 blogpost track; Chinese version on Notion) | 6 static images, KaTeX, ~2,000 words |
| 2025-01-15 | What is the Intrinsic Dimension of Your Data? ([page](https://wenhaochai.com/blogs/intrinsic-dimension-of-your-data.html)) | 4 static PNGs, KaTeX, slides |
| 2025-05-20 (to Jul 17) | View Transformer Layers from Online Optimization Perspective ([page](https://wenhaochai.com/blogs/transformer-layers-from-online-optimization.html)) | 3 static PNGs, KaTeX, PDF |
| 2025-07-26 | ODE Perspective on Neural Networks ([page](https://wenhaochai.com/blogs/ode-perspective-on-neural-networks.html)) | text and KaTeX, PDF |
| 2025-09-13 | Introduction to Claude Code and Codex ([page](https://wenhaochai.com/blogs/intro-to-claude-code-and-codex.html)) | 3 static PNGs, slides; hidden from the index since 2026-11-03 |
| 2026-09-19 | What Happened to AutomationBench? ([page](https://wenhaochai.com/blogs/automationbench-rubric.html)) | 8 coded figures, including a walkthrough that plays once and a bump chart |
| 2026-09-27 | Predictable Swarm Scaling ([page](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)) | a live canvas overview film; 11 simulation figures with sliders, pause and replay |
| 2026-10-17 | The Agentic Era of Video Understanding ([page](https://wenhaochai.com/blogs/agentic-video-evaluation.html)) | a live canvas "screen recording" of agent traces; a tile mosaic you hover and click; a leaderboard with a version switch |
| 2026-11-03 | Larger Tokenizers Suffer More Multi-Epoch Regret ([page](https://wenhaochai.com/blogs/vocab-multi-epoch.html)) | a live SVG opening film with scene bar and sound; 21 figures, including step-by-step BPE and H-Net schematics |
| 2026-11-11 | Penalty Bench: Can an AI Agent Referee? ([page](https://wenhaochai.com/blogs/penalty-bench.html)) | a "You are the VAR" game; a canvas-drawn football |
| 2026-11-13 | How to Scale Text-to-image Models: a Handbook ([page](https://wenhaochai.com/blogs/scaling-generative-models-101.html)) | a looping MP4 of the scaling-law surface; a scaling-law widget with a slider; 27 SVG figures with hover readouts |
| 2026-11-19 | You Don't Need a Graphics Card to Render ([page](https://wenhaochai.com/blogs/rtx-h100.html)) | short (~450 words); 1 chart and the X video |
| 2026-11-25 | AgenticPPL: Perplexity (on what?) is intelligence ([page](https://wenhaochai.com/blogs/agentic-ppl.html)) | 3 looping MP4 animations (a 3D token-perplexity field, how a rule scores a command, RL-checkpoint paths); coded charts |
| 2026-12-03 | Vision Generators Are Super Compressors ([page](https://wenhaochai.com/blogs/ddcm-video.html)) | an 18 s comparison video; 3 live SVG toy simulations of DDPM, DDCM and Turbo-DDCM |
| 2026-12-06 | SWE-PreTrain: Solving SWE-bench Tasks with a 22.8M Model ([page](https://wenhaochai.com/blogs/swe-pretrain.html)) | a live canvas "ladder" loop (16.25 s, beat-timed); 8 inline-SVG figures |

- Comments in the blog index record why posts are hidden: "hidden since 2026-09-10 (owner decision ... files stay reachable by URL)" for the 2024–2025 posts, and "hidden since 2026-11-03 (owner: 「先把Introduction to Claude Code and Codex这篇隐藏了」)". — [blogs.html source](https://wenhaochai.com/blogs.html)
- Separate "Experiment" pages under `/exps/` accompany several posts. They list runs, GPUs, hours and W&B links, organized "question-first". Examples: [exps/ddcm-codec.html](https://wenhaochai.com/exps/ddcm-codec.html), [exps/gpic-speed.html](https://wenhaochai.com/exps/gpic-speed.html), [exps/vocab-overfitting.html](https://wenhaochai.com/exps/vocab-overfitting.html), [exps/swe-pretrain.html](https://wenhaochai.com/exps/swe-pretrain.html), and [exps/loopdit.html](https://wenhaochai.com/exps/loopdit.html), which is in the RSS feed dated 2026-09-10. Two former blog URLs (`sampled-softmax-ov`, `multi-agent-reward`) now redirect to `/exps/`. — [feed.xml](https://wenhaochai.com/feed.xml); [exp-org.js](https://wenhaochai.com/assets/exp-org.js); [blogs/sampled-softmax-ov.html redirect](https://wenhaochai.com/blogs/sampled-softmax-ov.html)

**The idea each moving or interactive figure carries:**
- **Predictable Swarm Scaling.** The opening film is a 72 s, 60 fps canvas piece. It "opens on standard swarm@16 lighting up a DAG, with no title", then: folds it into a small DAG and grows it; shows one agent picking its next step; runs one agent and then swarm@16 with their coverage curves; "prices the coordination costs"; lights the DAG with a three-layer recursive swarm; shows pass@k; and races an adaptive swarm against the best fixed structure, ending "on the DAG above the takeaway". The interactive figures follow: "Play with swarm scaling" (coverage and best score on a random DAG), how a scored DAG grows, how one agent picks its next step, scheduling and communication cost, standard swarms of 1–64 agents, recursive swarms, a "swarm arena" where structures race two at a time, and adaptive swarms. The post's idea is that simulation can estimate the best swarm structure and its scaling law. — [swarm-video.js](https://wenhaochai.com/assets/swarm-video.js); [post](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)
- **Larger Tokenizers.** The opening film has six scenes: title, train, tok, board, why, fix. It shows one sentence becoming 6 tokens with 128K, 8 with 8K and 33 with 256 bytes. Then two 128K runs (1 epoch vs 8 epochs on one eighth) end at 1.3854 vs 1.4667 bits per byte, a regret of 0.081; a "board" of regret across vocabularies; the finding that tokens seen fewer than 1,000 times are 9.5% of the text but 45% of the regret; and three changes that remove 45% of it. — [post, aria-label of #overview](https://wenhaochai.com/blogs/vocab-multi-epoch.html); [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js)
- **Vision Generators Are Super Compressors.** Three toy animations build the method one step at a time:
  - "Diffusion on a toy spiral", with the dek "The same start with different noise ends on different points of the data".
  - "DDCM on the toy spiral": "Picking each step's noise toward x₀ writes a code that the decoder replays exactly". There are K = 8 candidate vectors per step, grey dots show where each would move the walk, and the orange residual marks the choice.
  - "Turbo-DDCM": "Three signed vectors per step sum to a closer match, so the walk reaches x₀ in 4 steps instead of 10". The caption explains the 13 bits per step: the rank among C(16,3) = 560 sets, plus 3 signs.

  — [post](https://wenhaochai.com/blogs/ddcm-video.html)
- **Agentic Era of Video Understanding.** The overview is drawn as a screen recording of two Gemini 4 Argon traces. A terminal card types the agent's commands, and the artifacts those commands produce "spring out" of it: contact sheets, transcripts, a lens on a frame, and cards that land in a tally. The point is that agentic video understanding means the model chooses which frames to inspect. A Video-Index figure shows a mosaic of 115 audited benchmarks; hovering a tile names the benchmark, and clicking it plays an example clip with its question. — [agentic-trace.js](https://wenhaochai.com/assets/agentic-trace.js); [post](https://wenhaochai.com/blogs/agentic-video-evaluation.html)
- **SWE-PreTrain.** One board holds the 91 SWE-bench Verified subset tasks, and four model sizes (22.8M, 103M, 341M, 905M) fill in the tasks they solve: 3, 8, 23 and 34. — [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js)
- **AgenticPPL.**
  - The overview shows "each line is one token, with its height showing a model's perplexity on it. The orange planes pick commands written after reading the output".
  - A second video shows "how a rule scores one command": perplexity drops on specific tokens once the output is seen, and the rule picks, caps and averages those positions.
  - A third traces RL checkpoints moving in the score-vs-AgenticPPL plane.

  — [post](https://wenhaochai.com/blogs/agentic-ppl.html)
- **Text-to-image Handbook.** A looping video shows held-out loss over model size and compute, "an iso-FLOP section sweeps from 3.4e18 to 1e21 FLOPs while the measured runs drop onto the surface". The "law widget" lets the reader move compute and read the optimal N*, D*, TPP, loss and the matching learning rates and weight decay. — [post](https://wenhaochai.com/blogs/scaling-generative-models-101.html)
- **AutomationBench.** The run of Qwen3.6-27B on task 501 is a numbered walkthrough that "plays once when scrolled into view". A bump chart shows how the top 20 models move under three scoring rules. — [post](https://wenhaochai.com/blogs/automationbench-rubric.html)
- **Penalty Bench.** "You are the VAR": the reader watches a clip cut before the referee's call, makes the call, then sees the verdict, the expert basis and each AI agent's call. — [post](https://wenhaochai.com/blogs/penalty-bench.html)

### Inferences
- There is a clear style break in September 2026. Every post from then on is built around coded, data-driven animation and interaction. Before that the blog was a static notes-and-slides site.
- The animations nearly always carry the post's main claim in under about a minute: a film or "director" piece at the top, followed by interactive figures that take the claim apart one step at a time.

### Gaps
- I could not view the MP4s frame by frame (AgenticPPL, Handbook, DDCM). Their content is described from their `aria-label`s and captions.

## 3. How is each animation built? (page source and GitHub)

### Takeaway
Almost nothing is a GIF, Manim render or chart library. Each piece is **hand-written vanilla JavaScript drawing SVG or Canvas 2D as a pure function of time, `frame(t)` or `draw(ctx, t)`**, fed by the post's own data or by a small exact simulation. The same `frame(t)` code serves three purposes: live playback on the page (requestAnimationFrame, gated by IntersectionObserver), still frames for review, and frame-by-frame MP4 export through headless Chromium (Playwright) piped to ffmpeg, with sound synthesized from a cue sheet. Charts come from a ~64 KB in-house library, `article-charts.js`. No D3, React or Plotly appears in any page.

### Cited Findings

**Shared runtime**
- `article-charts.js`: "Page code registers charts with ArticleCharts.define(fn); fn receives (C, t) where C has bar / line / dots and t(en, zh) picks the current language. The runtime renders every `<figure class="viz">` once fonts are ready, adds the source row + 'Figure N.' caption, turns footnotes into hover popovers plus a Notes section before Citation, runs the Contents scrollspy, and re-renders on the EN / 中文 toggle." — [article-charts.js](https://wenhaochai.com/assets/article-charts.js)
- Figures are declared in HTML with data attributes: `data-title-en/zh` (headline), `data-dek-en/zh` (the finding, a grey line under the title), `data-cap-en/zh` (how to read the figure) and `data-src` (data source). A code comment records the rule for the dek: "owner, 2026-10-31: '大标题是现在的，然后副标题灰色字说结论'". Every chart header also gets a **"Table / 表格" toggle button** that swaps the chart for its data. — [article-charts.js](https://wenhaochai.com/assets/article-charts.js); [ddcm-video.html](https://wenhaochai.com/blogs/ddcm-video.html)
- Review marks: "text between ⟦ and ⟧ in a subtitle or caption draws as span.chk, like the red-marked sentences of the prose" (owner, 2026-11-01). This is a built-in way to flag sentences for checking in a draft. — [article-charts.js](https://wenhaochai.com/assets/article-charts.js)
- `site.js` handles autoplay for every overview video: "Overview videos (video[data-autoplay], muted, looping, no controls) play while at least half of one is on screen and pause when it scrolls away, resuming where they stopped. A click, Enter or Space pauses and resumes; a video paused that way stays paused. Under reduced motion, or with data-held ... they wait for a click." Videos also pause when the tab is hidden (`visibilitychange`). — [site.js](https://wenhaochai.com/assets/site.js)

**Per-post builds**
- **Vocab film (SVG, live, with sound)**:
  - Rendering: "drawn live in the page (owner 2026-11-01: '其实可以非常小对吧，可以让网页从代码实时渲染？', '不需要保存whole video在网页上'): each animation frame redraws the SVG of time t, and the sound effects are synthesised with Web Audio only after the reader turns sound on." `VMEFilm.frame(t)` returns SVG markup, and the page redraws only when the time, quantized to 1/30 s, changes. `tools/exp-art/render_film.py` renders frames of the same film for checks.
  - Timeline: `ORDER = ['title','train','tok','board','why','fix']`, with durations 3.0, 10.0, 5.6, 6.0, 7.2 and 8.0 s (39.8 s in total). "Every time below is relative to its scene's start, so the pace is set here alone."
  - Easing: cubic ease-out (`1-(1-x)^3`) and cubic ease-in-out. Text widths are measured with a canvas `measureText` cache so that words can be placed one by one.
  - Player: a play/pause button; a progress bar split into one labelled segment per scene (clicking a segment's bar seeks within that scene, clicking its name jumps to the scene's start, arrow keys move 5 s); and a sound button that is off by default. Playback starts when 35% of the film is visible. Readers who prefer reduced motion get a paused poster frame.
  - Sound: SFX events `{t, kind, gain}` of nine kinds (tick, tick2, pop, whoosh, chime, chimelow, rise, fall, slide) are synthesized from sines and filtered noise.

  — [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js)
- **DDCM toy figures (SVG, live simulation)**:
  - The model: "The data are 120 points on a spiral and the denoiser is the exact posterior mean of that point set under a variance-preserving cosine schedule, so each walk is a real DDPM, DDCM or Turbo-DDCM run in two dimensions." The code includes a seeded RNG (a mulberry-style hash), a Box–Muller Gaussian, the DDPM posterior step, per-step codebooks, and signed top-M selection for Turbo-DDCM.
  - Style and playback: "Drawn in the site's illustration style (tools/exp-art/style.js): white ground, grey 700 outlines, Google blue for what moves, near-black for the target. Each figure loops while in view; with reduced motion it shows its last frame." The loop runs only while 25% or more of the figure is visible and the tab is not hidden. Each SVG exposes `svg.__seek(t)` "for the page checks".
  - Lengths: figure A loops in about 22 s (4.0 + 0.8 + 0.8 + 3×4.8 + 2.0). Figures B and C are encode steps followed by decode steps plus pauses.

  — [ddcm-video.html inline script](https://wenhaochai.com/blogs/ddcm-video.html)
- **Swarm "director" (Canvas 2D, live, exportable)**:
  - "Director: one continuous motion piece ... rendered inside the post's local preview from the post's own simulator ... window.__video8.run(a, b) renders frames a..b-1 at 60 fps and posts them to the frame sink." W×H is 1920×1080, DUR = 72 s, and `window.__videoScale` can render at 1440p.
  - Look: "a softly tinted canvas, Hanken Grotesk and Google Sans Code, GM2 colors". Paper is #F4F6FA, accent #1967D2, and red #D93025 marks the best step. There are 16 agent colors, "all but red".
  - Figures: the post's interactive figures run their heavy simulations in "up to four Web Workers". "A job is a pure function of the task family and its arguments, so a worker returns exactly the numbers the page would compute." Controls are built in JS: range sliders, Pause/Replay buttons, and a "hover popover" that "names the nearest curve under the pointer and reads its value". One slider "plays ... once from its smallest to its largest size while the figure is in view, then rests at 16". "Every playhead moves along [the time axis] at one steady speed." Readers can open `<details>` folds such as "How the generator works" and "The step rule in detail".

  — [swarm-video.js](https://wenhaochai.com/assets/swarm-video.js); [swarm-worker.js](https://wenhaochai.com/assets/swarm-worker.js); [post](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)
- **Agentic trace (Canvas 2D, generated)**:
  - "Generated by docs/project/agentic-video-eval-video/build-site.sh from trace-engine.js, the trace scripts and their frame maps (build-frames.py) and site-player.js." `TRACE.make(script)` returns `{draw(ctx, t, scale), DUR, ready()}`, and a script "lists the lines and the stage events".
  - Easing: cubic in-out, cubic out, and a "back" overshoot for things that spring out.
  - Palette: ink #202124, blue #1A73E8, green #188038, red #D93025.

  — [agentic-trace.js](https://wenhaochai.com/assets/agentic-trace.js)
- **SWE-PreTrain ladder (Canvas 2D, beat-timed)**:
  - "Each canvas[data-director="swe-pretrain-ladder"] draws it live in 1920x1080 units and loops (16.25 s). Click or Enter/Space pauses and resumes; with prefers-reduced-motion it shows the frame with all four counts and does not move. No network calls."
  - "Generated from the video's data; do not edit by hand", with the source JSON files named.
  - Timing and look: "timeline (120 BPM): the last block of each size lands on a beat". It uses an oblique 3D projection, orange #FF631F, Instrument Sans and JetBrains Mono, and smoothstep, "bump" and back easings.

  — [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js)
- **MP4 export pipeline (public repo of the same toolchain)**: the `pumpkin-promo-videos` repo says each video is "drawn as SVG in a browser, frame by frame, with a score synthesized from the picture's own cue sheet".
  - `render.py` "opens the page in Chromium (Playwright), calls `render(t)` for each frame, pipes the screenshots to ffmpeg, and writes the page's cues".
  - `tools/score.py` "synthesizes the score with numpy: a 120 BPM beat, and a sound on each cue. It uses no samples".
  - `make.sh` "muxes an H.264 + AAC MP4 for X".
  - `still.py` and `tools/sheet.py` write single frames and tile them "to check a scene without a render".
  - The drawing kit `lib.js` holds "the oblique projection of the line-art 3D register, boxes, labels, easing, the beat grid ... the cue sheet". In `stage.js`, "each scene is a station on one long floor; the camera whips from one to the next in a beat".

  — [github.com/wenhaochai/pumpkin-promo-videos](https://github.com/wenhaochai/pumpkin-promo-videos)
- **Handbook**:
  - The overview is a pre-rendered MP4 offered as AV1 with an H.264 fallback (`<source ... codecs="av01...">`), autoplaying through `data-autoplay`.
  - The law widget is a small inline script: "The law, interactive (owner 2026-11-13). Constants: ... one_formula_w_1115.json (38 main-ladder runs ...)". It computes the closed-form optimum N* = G(C/6)^(b/(a+b)) and draws the iso-FLOP curve at C for N from N*/5 to 5N*.
  - The other 27 figures are "static SVG rendered once from the Chinese widgets", with per-point hover labels; legend placement is recomputed for English.

  — [post](https://wenhaochai.com/blogs/scaling-generative-models-101.html)
- **AutomationBench walkthrough**: `C.custom('f-walk', ...)` holds an array of steps. On first intersection it reveals step i at `400 + i*700` ms; under reduced motion it shows all steps at once. The bump chart is a custom SVG: 640 px wide, 19 px rows, three rank columns, and highlighted models in brand colors. — [post](https://wenhaochai.com/blogs/automationbench-rubric.html)
- **Penalty Bench**:
  - One 369 KB inline script holds a bilingual strings table ("every string the script draws, in both languages; model names, the agents' reasons and commands stay in English").
  - The ball is "a football (truncated icosahedron, 12 black pentagons and 20 white hexagons) drawn in Canvas 2D".
  - Each VAR clip is a muted, looping, autoplaying `<video>`. Two call buttons follow. The verdict appears in large type with a 0.4 s fade-in, then an expert quote with a citation, then the list of agent calls (filled dot = matched the expert, hollow = missed), a running score and a "Next" button.
  - The page uses its own `--pb-*` palette.

  — [post](https://wenhaochai.com/blogs/penalty-bench.html)
- **Video-Index mosaic**: "Video-Index Figure 1, interactive: ported from the Video-Index blog (enxinsong.com/blog/video-index ...). Hover a tile for its benchmark, click a tile to play an example clip with its question." The tiles are jigsaw-shaped, "so the highlight follows its knobs and notches". The leaderboard is "redrawn from the Video-Index card ... with a v1.1 / v1 switch", with "the score ... in the middle of its bar, white on the color". — [post inline script](https://wenhaochai.com/blogs/agentic-video-evaluation.html)
- **Experiment pages**: `exp-org.js` builds a "question-first experiment page (owner 2026-10-28)". It puts a map after Setup listing every question with its answer, and adds per-question run records (GPUs, hours, W&B, code, state) in folds. — [exp-org.js](https://wenhaochai.com/assets/exp-org.js)

### Inferences
- **How the work gets made (inferred, not stated by the author).** The code is full of dated "owner" decisions quoted in Chinese ("owner 2026-11-01: '视频节奏有点太慢了，你需要一张一弛，该快快该慢慢'"). Several files are marked "Generated ... do not edit by hand", and a page comment records "owner: 「先把…隐藏了」". This strongly suggests a coding agent writes and maintains the site and its animations under the author's direction, logging each instruction next to the code it changed. Two things are consistent with this: he published "Introduction to Claude Code and Codex" (2025), and his X Scholar page lists his post "Opus 5.5 is not train on video/audio data but could generate impressive video/audio with coding". — [blogs.html](https://wenhaochai.com/blogs.html); [x-scholar.html](https://wenhaochai.com/pages/x-scholar.html)
- **The key architectural trick** is that every animation is a pure function of t plus data. This gives four things at once:
  - looping on the page at near-zero bandwidth (the vocab film replaced a stored video on purpose);
  - seeking and a scene bar;
  - a reduced-motion final frame;
  - a deterministic MP4 for X built from the same source.
- **Simulations are real, not cartoon.** The DDCM toy runs the actual DDPM posterior on a 120-point dataset, and the swarm figures run the post's own simulator in Web Workers. What the reader sees is therefore a faithful run of the algorithm.

### Gaps
- `tools/exp-art/style.js`, `render_film.py` and the `docs/project/...` build scripts are private. Exact stroke widths and illustration rules beyond the comments are unknown.
- There is a discrepancy in the agentic-trace overview. The figure caption says "The frames come from the two videos at the moments Argon inspected", while the JS header says "Pictures are seeded stand-ins, not frames of the video". The header comment may predate a change. — [post](https://wenhaochai.com/blogs/agentic-video-evaluation.html); [agentic-trace.js](https://wenhaochai.com/assets/agentic-trace.js)
- I found no talk or write-up in which the author explains the animation process himself.

## 4. What makes the posts look well made?

### Takeaway
The quality comes from **strict rules applied the same way everywhere**:
- one sans typeface plus one mono, a Google-Material palette, and one accent color that means one thing (orange = cost, red = best, blue = what moves);
- every figure has a headline, a one-line grey "dek" stating the finding, and a caption that explains how to read it;
- animations are built from real data or simulation, play only when visible, loop, are pausable and fall back to a final frame under reduced motion;
- pacing is deliberately uneven: fast builds (0.2–0.5 s), then a hold on the number;
- everything is bilingual, with a one-click EN/中文 toggle.

### Cited Findings
- **Typography and palette.**
  - Fonts: Hanken Grotesk (sans) and Google Sans Code (mono), self-hosted.
  - Colors: paper #FFFFFF, ink #202124 / #3C4043 / #5F6368, rules #DADCE0, accent #1A73E8, chart series #4285F4, reference grey #80868B, plus soft series #8AB4F8 / #81C995 / #F28B82 / #C58AF9.
  - Body text is 17 px with 1.65 line height. A sticky horizontal "Contents" bar underlines the active section in the accent color.

  — [site.css](https://wenhaochai.com/assets/site.css)
- **Each post keeps one look, chosen per post.** The vocab film uses "the Hermès palette ... (128K #f27021, 8K #a85629, bytes #523525, ink #33241B), one face (Hanken Grotesk ...; owner 2026-11-01: no monospace, '不要搞得太像抄袭了，色系还是用我们的blog里选的色系') ... Orange marks the cost." The swarm film reuses "the agentic-video post's look since 2026-10-15 (owner): a softly tinted canvas ... GM2 colors" with "agent colors, all but red, which marks the best step". — [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js); [swarm-video.js](https://wenhaochai.com/assets/swarm-video.js)
- **Pacing.**
  - From the vocab film: "owner 2026-11-01: '视频节奏有点太慢了，你需要一张一弛，该快快该慢慢': builds take 0.2–0.5 s, and each scene then holds on its number (the 0.081 subtraction, the bars, +0.444, −45%, the advice)". Also "no ending ('结尾就不要了')" and "不需要配乐，只需要一些恰到好处的音效".
  - The title animates word by word, 0.13 s apart, each word rising 18 px while fading in, with a "tick" sound per word.

  — [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js)
- **Beat-locked motion (the SWE-PreTrain and Pumpkin look).** "Every event is on a beat, joins are fast (a 0.5 s pan, about 4 s a scene), and each landing has a sound". It is "line art on white: ink outlines, a blue hatch for what is trained or measured, orange for [the project's] own parts. Names on boxes are large (50 px on a 300 px box). Nothing that holds text is slanted but a box's own face." — [pumpkin-promo-videos README](https://github.com/wenhaochai/pumpkin-promo-videos); [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js)
- **Text and figures alternate in a fixed rhythm**: an overview animation first, then one figure per claim section. The h2 headings are full-sentence claims, e.g. "Plain perplexity on agent trajectories ranks models backwards", "Turbo-DDCM sends many noises per step", "Decoding takes minutes on an H100". Mechanism details go into `<details>` folds ("The step rule in detail"). Every post ends with "Takeaways", "Open questions", "Acknowledgements" and "Citation" (BibTeX). — [agentic-ppl.html](https://wenhaochai.com/blogs/agentic-ppl.html); [ddcm-video.html](https://wenhaochai.com/blogs/ddcm-video.html); [predictable-swarm-scaling.html](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)
- **Density by post (my counts from page source; prose words / `<figure>` elements):**

  | Post | Prose words | Figures |
  |---|---|---|
  | Handbook | ~5,440 | 33 |
  | Vocab | ~5,630 | 21 |
  | SWE-PreTrain | ~4,880 | 10 |
  | AgenticPPL | ~2,350 | 7 |
  | Swarm | ~2,280 | 11 |
  | DDCM | ~1,800 | 6 |
  | Agentic video | ~1,580 | 12 |
  | AutomationBench | ~1,200 | 8 |
  | rtx-h100 | ~450 | 1 |
  | Penalty Bench | ~320 | an interactive benchmark page |

  — the post URLs above
- **Toy before real.** The DDCM post explains diffusion, then DDCM, then Turbo-DDCM on one 2-D spiral world before showing rate–distortion curves on real clips. Each toy figure adds one idea; the captions say what grey dots, orange arrows and the code line mean. — [ddcm-video.html](https://wenhaochai.com/blogs/ddcm-video.html)
- **Restraint and accessibility.**
  - Every animated element honors `prefers-reduced-motion` with a meaningful still: the last frame, the poster frame, or "the frame with all four counts".
  - Animations pause off-screen and in hidden tabs.
  - Overview canvases carry full-sentence `aria-label`s that state the numbers.
  - Sound is off until the reader turns it on.

  — [site.js](https://wenhaochai.com/assets/site.js); [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js); [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js)
- **Numbers trace back to data.** The vocab film says "Every number comes from tmp_plots/vocab/blog/facts.json or the blog's figure data". The ladder video says "Generated from the video's data", and names the JSON. — [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js); [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js)

### Inferences
- The "narration-like captions" are the **dek plus caption pair**. The dek says what to conclude; the caption says how to read the marks. A reader who only scans titles and deks still gets the argument. The films themselves carry no voice-over, only short on-screen labels and optional synthesized sound effects.
- The **segmented scene bar** (one labelled segment per scene) turns a film into a chaptered explainer that can be skimmed. It suits short narrated animations well.

### Gaps
- No visual audit was done in a browser, so legibility on mobile and actual frame quality are unverified.

## 5. What do readers say?

### Takeaway
Engagement is moderate to strong for an individual researcher: roughly 100 to 2,850 likes per launch post on X, by the author's own snapshots. The two largest are SWE-PreTrain and the DDCM compression post. I found **no third-party comment specifically about the animations**, and no Zhihu, Xiaohongshu or WeChat discussion of the blog. Aggregators repeat the research claims, not the visuals.

### Cited Findings
- **Like counts in the X cards embedded in each post** (snapshot at build time):

  | X post | Likes |
  |---|---|
  | SWE-PreTrain (Dec 7) | 1,404 |
  | DDCM (Dec 3) | 1,098 |
  | Gemini 4 Carbon / vision thread (Nov 10, embedded in the agentic-video post) | 640 |
  | Scaling handbook (Nov 16) | 574 |
  | Swarm (Sep 27) | 561 |
  | AgenticPPL (Nov 25) | 547 |
  | Vocab (Nov 3) | 314 |
  | Handbook episode 2, MoE (Nov 24) | 297 |
  | rtx-h100 (Nov 20) | 269 |
  | Handbook episode 3, hero run | 198 |
  | Penalty Bench (Nov 13) | 158 |
  | RL-checkpoint follow-up (Nov 26) | 137 |
  | Agentic video (Oct 17) | 123 |
  | AutomationBench (Sep 20) | 90 |

  — the x-rail cards in each post, e.g. [swe-pretrain.html](https://wenhaochai.com/blogs/swe-pretrain.html), [ddcm-video.html](https://wenhaochai.com/blogs/ddcm-video.html)
- His self-hosted "X Scholar" page, a later snapshot styled like Google Scholar, shows higher "liked by" counts: SWE-PreTrain 2,850, the scaling handbook post 1,629, DDCM 1,204, AgenticPPL 781, swarm 621, vocab 481. These **conflict** with the embedded-card numbers, presumably because they were taken at different times. — [x-scholar.html](https://wenhaochai.com/pages/x-scholar.html)
- The launch posts on X lead with a short video, the same overview animation. Examples: the AgenticPPL post (2560×1440 video), the swarm post, and the SWE-PreTrain post. — [agentic-ppl.html x-card](https://wenhaochai.com/blogs/agentic-ppl.html); [predictable-swarm-scaling.html x-card](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)
- The AGI Hunt aggregator (Chinese summary) reports Josh Purtell's repost: the capabilities of 200M–800M models on long-horizon agentic tasks are surprising, and light RL plus curated pretraining could shrink models further. It says nothing about the figures. — [agihunt.info](https://agihunt.info/p/1a24eb4beef03723e37f6ce133e)
- mindpattern.ai ran a summary of SWE-PreTrain ("a 905M-parameter version solves 34 of 91 SWE-bench Verified tasks"). I saw only the search title. — [mindpattern.ai](https://mindpattern.ai/s/2026-12-08-swe-pretrain-trains-models-only-on-coding-agent-traces-and-a-905m-parameter-version-s)
- Posts are revised after launch. A search snippet of Penalty Bench described "Sixteen agents ... Gemini 4 Neon (63.6%) and GPT-6.2 Sol ... tie the referee with VAR (62.3%)". The live page now says "Seventeen AI agents ... GPT-6.3 Astra (67.0% at max effort ...) scores above the referee with VAR (62.3%)". — [penalty-bench.html](https://wenhaochai.com/blogs/penalty-bench.html)

### Inferences
- The overview animation doubles as the X launch video, so the format that drives reach is the short silent animation embedded in a tweet thread. The blog then serves as the deep dive.

### Gaps
- X returned HTTP 402 to the fetcher, so I could not read replies or quote-posts. Searches of Zhihu, Xiaohongshu and WeChat found his profiles but no discussion of these posts. Hacker News: no results surfaced.

## 6. Which techniques suit which Infra 201 topics?

### Takeaway
The most transferable pieces are:
- the **`frame(t)` pure-function film**: SVG or canvas, a scene table with durations, IntersectionObserver play/pause, a segmented scene bar, a reduced-motion final frame, and optional synthesized SFX, with the same code exported to MP4;
- **exact small simulations** as lab figures, running the real algorithm on a toy world;
- the **title / grey dek / caption** figure contract;
- **reader-as-judge** interactions.

### Cited Findings (sources for the techniques mapped below)
- Film player, scene bar and sound: [vocab-multi-epoch-film.js](https://wenhaochai.com/assets/vocab-multi-epoch-film.js)
- Toy-world exact simulation, looping in view: [ddcm-video.html](https://wenhaochai.com/blogs/ddcm-video.html)
- Simulation in Web Workers, sliders, replay, hover readout: [swarm-worker.js](https://wenhaochai.com/assets/swarm-worker.js), [predictable-swarm-scaling.html](https://wenhaochai.com/blogs/predictable-swarm-scaling.html)
- Trace "screen recording" engine: [agentic-trace.js](https://wenhaochai.com/assets/agentic-trace.js)
- Beat-timed line-art 3D and the MP4 pipeline: [ladder-video.js](https://wenhaochai.com/assets/swe-pretrain/ladder-video.js), [pumpkin-promo-videos](https://github.com/wenhaochai/pumpkin-promo-videos)
- Formula widget with a slider: [scaling-generative-models-101.html](https://wenhaochai.com/blogs/scaling-generative-models-101.html)
- Play-once walkthrough and bump chart: [automationbench-rubric.html](https://wenhaochai.com/blogs/automationbench-rubric.html)
- Reader-as-judge game: [penalty-bench.html](https://wenhaochai.com/blogs/penalty-bench.html)
- Chart runtime (dek, Table toggle, footnote popovers, EN/ZH): [article-charts.js](https://wenhaochai.com/assets/article-charts.js)

### Inferences (my mapping)
- **Serving and latency (batching, speculative decoding, scheduling).** Use a swarm-style live canvas: requests are colored agents, one steady playhead runs over a linear time axis, and a slider for batch size or request count self-plays once from small to large and then rests at a default. A hover readout names the nearest curve. (He posted an X thread, not a blog post, saying "why is speculative decoding slow? ... speedup falls from 3.40× to 1.89× at 24 requests", a ready-made serving topic; [X post, search title only](https://x.com/wenhaocha1/status/2117772738500952216).)
- **KV cache.** Use a DDCM-style exact toy: a small sequence whose cache blocks fill, page and get evicted, looping while in view, with grey dots for the candidate blocks and one accent color for the chosen one. The vocab film's "board" bars suit memory-per-token comparisons.
- **Quantization and number formats.** Adapt the BPE-merge schematic (`vr-bpe`: one word repeatedly re-segmented, with merge ids and a cutoff line) into bit-field schematics: one value re-encoded in FP16, BF16, FP8 and INT4, with the lost bits in the cost color. The DDCM picture of "grey dots = candidate moves, pick the closest" also maps directly onto rounding to a quantization grid.
- **Training memory.** Use a scaling-law-style formula widget: a slider for model size, batch or sequence length drives a closed-form memory breakdown (weights, grads, optimizer, activations) and a readout of the optimum. A stacked-bar "board" morphing between scenes, as in the vocab film, fits too.
- **Parallelism and communication.** Use the swarm director's DAG and coordination-cost scene ("prices the coordination costs"), and the recursive/hierarchical swarm figure, for pipeline bubbles, all-reduce trees and hierarchical collectives. Run the simulation in Web Workers so that sliders stay responsive.
- **Checkpoints and recovery.** Use the AutomationBench walkthrough: numbered steps revealed at 400 + 700·i ms, played once on scroll, all shown under reduced motion. It fits a failure → detect → restore → replay sequence. The agentic-trace "terminal card types; artifacts spring out" layout fits a recovery runbook.
- **GPU fleet operations.** Use the SWE-PreTrain ladder board (oblique 3D blocks landing on a beat) for jobs packed onto nodes. Use the bump chart (rank of 20 items under three rules) for how fleet policies reorder jobs or nodes.
- **Data pipelines.** Use the vocab film's scene order (sentence → tokens → training → board → why → fix) as a template: one concrete datum followed through the pipeline, then the aggregate, then the cause, then the remedy.
- **Evaluation and release.** Use the Penalty Bench "You are the VAR" game (the reader makes the call, then sees the expert and each model), the AutomationBench "same rollouts, three scoring rules" bump chart, the Video-Index hover/click tile mosaic, and a leaderboard with a version switch. Give every chart a "Table" toggle.
- **Agents.** Use the agentic-trace engine directly (`TRACE.make(script)`, where the script lists terminal lines and stage events) and the swarm DAG figures.
- **Across all topics:**
  - the figure contract: headline + grey dek with the conclusion + caption explaining the encoding;
  - claim-sentence h2s, with mechanisms in `<details>` folds;
  - EN/ZH spans with a toggle;
  - fast builds (0.2–0.5 s) then holds;
  - sound off by default;
  - everything derived from a facts JSON, with a `__seek(t)` or `frame(t)` hook for automated still-frame checks and contact sheets (`still.py` + `sheet.py`).

### Gaps
- I did not test any of these techniques in the Infra 201 codebase. The mapping is a judgment from the observed code, not a verified fit.

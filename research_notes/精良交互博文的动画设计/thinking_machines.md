# How Thinking Machines Lab designs figures, animations and interactive elements in its "Connectionism" posts (as of 15 Dec 2026)

Method note: almost everything below comes from first-hand inspection on 2026-12-15. I downloaded each post's HTML, the per-post figure JS and CSS, and the static SVGs. I rendered several SVGs to PNG to look at them. I also opened "End-to-End 4-Bit Training" and "Interaction Models" in a browser and took screenshots, with the pane about 800 px wide, which is a narrower layout than a desktop reader sees. Where I describe a behaviour from code rather than from watching it, I say so. To respect quoting limits, captions are paraphrased, with one short direct quote in total. Interface labels such as "click & drag", "skip", "play again" and "1×16 scale factors" appear verbatim because they are control names.

## Which posts exist, and which use animation or interactive figures rather than static charts?

### Takeaway
The Connectionism index (thinkingmachines.ai/blog) lists 8 posts as of 15 Dec 2026. The 2025 posts are mostly static SVG diagrams and matplotlib charts, each with one or two small hand-built widgets. The 2026 technical posts, "Interaction Models" and above all "End-to-End 4-Bit Training", are built almost entirely from animated or interactive components. The two 2026 essays have no figures, apart from one interactive cover-art piece.

### Cited Findings
- The index page is titled "Connectionism" with the tagline "Shared science from the team". It lists the following posts, newest first:
  - End-to-End 4-Bit Training: Jack Cook with others, Nov 13, 2026.
  - A Safe Path to Open Weights: Thinking Machines, Jul 31, 2026.
  - The Future Worth Building Is Human: Thinking Machines, Jul 10, 2026.
  - Interaction Models: A Scalable Approach to Human-AI Collaboration: Thinking Machines, May 11, 2026.
  - On-Policy Distillation: Kevin Lu with others, Oct 27, 2025.
  - LoRA Without Regret: John Schulman with others, Sep 29, 2025.
  - Modular Manifolds: Jeremy Bernstein, Sep 26, 2025.
  - Defeating Nondeterminism in LLM Inference: Horace He with others, Sep 10, 2025.

  [Connectionism index](https://thinkingmachines.ai/blog/)
- The two Tinker announcements once had /blog/ URLs but now 301-redirect to /news/, so they are no longer Connectionism posts: [/blog/announcing-tinker/ → /news/announcing-tinker/](https://thinkingmachines.ai/blog/announcing-tinker/), and the same for /blog/tinker-general-availability/.
- Figure inventory for each post, counted from `<figure>` elements and their contents:
  - **Defeating Nondeterminism**: 16 figures.
    - 1 editable widget: a floating-point addition calculator.
    - 1 auto-looping SVG animation: atomic adds from 6 cores into one result.
    - 2 hoverable line charts: a custom SVG chart with crosshair and tooltip.
    - 12 static SVG diagrams.
    - Static SVG cover.
    - 11 sidenotes, 1 margin note, 9 KaTeX expressions, 7 code blocks.

    [post](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
  - **Modular Manifolds**: 7 figures.
    - 4 drag-interactive canvases: three are three.js WebGL 3D scenes and one is a 2D canvas.
    - 3 static SVGs.
    - Static SVG cover.

    [post](https://thinkingmachines.ai/blog/modular-manifolds/); [tangent.js](https://thinkingmachines.ai/blog/modular-manifolds/js/tangent.js)
  - **LoRA Without Regret**: 9 figures, all static matplotlib-exported SVG charts, plus a static SVG cover.
    - 28 sidenotes and 148 KaTeX expressions.
    - The page loads three.js r128 from cdnjs, but no script on the page refers to `THREE`. It looks like a leftover from the template (my inference).

    [post](https://thinkingmachines.ai/blog/lora/); [fig2.svg contains matplotlib axis ids](https://thinkingmachines.ai/blog/lora/svg/fig2.svg)
  - **On-Policy Distillation**: 16 figures, all static.
    - Hand-drawn SVG concept diagrams, one chess.com screenshot, matplotlib charts and 2 HTML tables.
    - 46 sidenotes, the most of any post.

    [post](https://thinkingmachines.ai/blog/on-policy-distillation/)
  - **Interaction Models**: 7 figures, nearly all animated or interactive, plus a cover video that loads YouTube only when clicked.
    - Animated timelines with skip and replay.
    - A diagram animated with SVG SMIL.
    - An architecture diagram that highlights on hover.
    - Scatter plots with hover tooltips.
    - Bar charts with numbers that roll like an odometer.
    - A tabbed audio and video comparison player.

    [post](https://thinkingmachines.ai/blog/interaction-models/)
  - **The Future Worth Building Is Human**: an essay with no figures and 9 sidenotes. [post](https://thinkingmachines.ai/blog/the-future-worth-building-is-human/)
  - **A Safe Path to Open Weights**: an essay with no in-text figures and 8 sidenotes. The cover is an interactive art piece titled "Spatial matrix", loaded in a sandboxed iframe with a PNG fallback. Its caption describes three tensor slices that shift with the pointer for a parallax effect. [post](https://thinkingmachines.ai/blog/a-safe-path-to-open-weights/)
  - **End-to-End 4-Bit Training**: 6 figures, all interactive or animated.
    - A bit-level NVFP4 editor.
    - Two isometric 16×16 tile demos with segmented toggles.
    - A horizontally scrollable dataflow diagram.
    - A timeline of expert-parallel communication with a precision toggle.
    - A random-Hadamard-transform animation with play and replay.
    - The cover is a Monet painting quantized to 16 colours, with a shimmer script.
    - 16 sidenotes.

    [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); [CoverShimmer script](https://thinkingmachines.ai/_astro/CoverShimmer.astro_astro_type_script_index_0_lang.DQAiBECo.js)

### Inferences
- The ratio of interactive to static content has risen clearly over time. The 2025 posts used one or two bespoke widgets each, at most, and leaned on static SVGs. The two technical posts of 2026 are designed component by component.
- Posts by the theory and RL authors (LoRA, On-Policy Distillation) rely on static, data-heavy charts. Posts about systems and numerics (Nondeterminism, 4-Bit) get the hand-built widgets. Infra 201 topics map onto the second group.

### Gaps
- I could not tell whether pages looked different at first publication. The site is now served by an Astro build, and 2025 posts carry Astro components, so earlier versions may have been rebuilt.
- I did not check the /news/ section, which holds Tinker, Inkling and guest posts. Only /blog/ ("Connectionism") is covered.

## What each notable figure shows, and what the reader does with it

### Takeaway
Each widget carries one idea, and the reader does one thing with it: type a number, drag an arrow, flip a two-way toggle, or press play or replay. Many figures are not interactive at all. Some animations play once when the figure scrolls into view. The atomic-add loop and the SMIL diagram in "Interaction Models" repeat on their own. Explanatory text lives in long captions and sidenotes, not inside the figure.

### Cited Findings
**Defeating Nondeterminism in LLM Inference (Sep 10, 2025)**
- **Cover.** A static SVG "token tree" for DeepSeek V3.1 at temperature 0. The completion branches: "story" 72% versus "genesis" 28%, "garage" 85% versus three alternatives, and so on. Probabilities sit in small monospace tags, and each branch has its own hue (red, orange, blue). The cover is itself the phenomenon the post explains. [cover.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/cover.svg)
- **Fig. 1: floating-point calculator (editable).**
  - Two number inputs, defaulting to 1230 and 23.4, are summed in a toy decimal float format: 3-digit mantissa, 1-digit exponent, truncation.
  - Each operand shows in scientific notation. The result shows the digits that were lost in a separate span, red according to the code comment, plus an "exact:" readout.
  - Updates fire on every `input` event.
  - The caption explains that adding the two numbers silently rounds 23.4 to 20.

  [floating-point-visualization.js](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/js/floating-point-visualization.js); [post](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
  - Minor flaw: before JS runs, the server-rendered HTML shows stale values that do not match the default inputs (3.45 × 10¹ and "Exact: 1575"). [post HTML](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **Fig. 2: atomic add (autoplay loop, no controls).**
  - Six coloured squares stand for cores, using the palette #003856, #0080DB, #07ADF9, #169E78, #74B2D8 and #99C44A.
  - In shuffled random order, a curved arrow labelled "add" grows from one core to a result square, which stacks a thin coloured layer from that core. Used cores fade to 20% opacity over a 220 ms CSS transition.
  - When all six have landed, the result turns grey (#94a3b8). After about 120 frames the animation restarts with a new random order.
  - The code says it was moved from canvas to JS-generated SVG for crisp rendering; the canvas is kept but hidden.

  The caption's point: the result reflects every core, in an order that is not deterministic. [atomic-add-viz-v2.js](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/js/atomic-add-viz-v2.js)
- **Figs. 3–4: "deterministic" versus "nondeterministic" (static pair).**
  - Two near-identical box-and-arrow diagrams in a serif face.
  - The second adds a pale yellow halo labelled "Nondeterministic". The halo encloses both "Other user requests" and a nested green halo labelled "Deterministic" around "Model".
  - The reader sees the system boundary move once concurrent users are counted.

  [nondeterministic.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/nondeterministic.svg)
- **Figs. 5–15: kernel-strategy diagrams and chart (static, except Fig. 11).** A run of half-width figures: images at 70% of column width, 90% for matmul. Each caption opens with a bold strategy name, then a paragraph.
  - RMSNorm: Data Parallel, Data Parallel for larger batches, Split-Reduction.
  - Matmul: Data Parallel, Split-K, Padded Tensor-Core Instructions.
  - Fig. 11: batch-invariant matmul versus cuBLAS line chart (described under the next question).
  - Attention: FlashAttention2, FlashAttention with a KV Cache, Fixed # Split-KV (FlashDecode), Fixed Size Split-KV.

  [post](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/); [layout CSS](https://thinkingmachines.ai/assets/css/blog-post.min.3227244dac8814f98465945c6b0b4e89b741563d913a555aefe06da6ded6210c.css)
- **Line charts (hover).** These use a site-wide custom SVG chart component (`chart-line`), configured entirely through `data-*` attributes: data file, series names and colours, tick values, smoothing window, label anchors. It loads data from /data/*.txt or *.csv.
  - Fig. 11 plots TFLOPs against batch size for cuBLAS (site blue) and Batch-Invariant (amber #f59e0b). The series names sit at the ends of the lines instead of in a legend.
  - Hover shows a faint crosshair with a 0.22 s fade, plus a tooltip.
  - A two-pane variant shows RL reward and KL side by side, so the reward spike and the KL spike line up.

  [post HTML data attributes](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/); [chart-line.js](https://thinkingmachines.ai/assets/js/chart-line.min.0c7f8fab0593f3257c8ad2c62a1cda587526d5b7632f7b908825d991280cefc9.js)

**Modular Manifolds (Sep 26, 2025)**
- **Fig. 1: tangent space.** A three.js WebGL sphere with a red tangent plane. Click and drag rotates the group (`mousedown`/`mousemove` → `rotation.x/y +=`). A "click & drag" hint fades in on hover and stops appearing after the first interaction (`hasInteracted`). [tangent.js](https://thinkingmachines.ai/blog/modular-manifolds/js/tangent.js)
- **Fig. 2: inscribed norm balls.** Drag-rotatable 3D scene with the Euclidean unit ball as a circle and the Manhattan ball as a diamond, in gold #ffd700, on the tangent plane. [inscribed-norm-ball.js](https://thinkingmachines.ai/blog/modular-manifolds/js/inscribed-norm-ball.js)
- **Fig. 3: tangent space with gradient.** The on-canvas hint reads "drag the pink arrow". The reader drags the raw gradient, and a green arrow shows the steepest unit step under the yellow ℓ1 diamond. The caption points out that green is not parallel to pink, which is the idea: geometry changes the best step. [tangent-with-gradient.js](https://thinkingmachines.ai/blog/modular-manifolds/js/tangent-with-gradient.js); [post](https://thinkingmachines.ai/blog/modular-manifolds/)
- **Fig. 4: retraction map (2D canvas).**
  - The reader drags the green tangent-space update. A purple arrow projects it back onto the circle.
  - Colours are hard-coded: sphere royal blue #4169e1, tangent crimson, tangent arrow green #0dcd08, retraction purple #a259e6, grid #e0e0e0.
  - The canvas is rendered at devicePixelRatio for sharpness.

  [retraction-map-2d.js](https://thinkingmachines.ai/blog/modular-manifolds/js/retraction-map-2d.js)
- **Static figures.**
  - An SVD schematic with each factor in its own colour: U red with a vertical stroke, Σ blue with a diagonal, Vᵀ green with a horizontal stroke, and dimension labels in italic serif. [svd.svg](https://thinkingmachines.ai/blog/modular-manifolds/svgs/svd.svg)
  - A matplotlib CIFAR-10 chart.
  - A minimal "line × disk = cylinder" product-manifold sketch.
- Figure numbers and in-text references are assigned at runtime by a small script. A code comment says the script was moved out of `index.md` "so the post can be MDX". [figure-numbering.js](https://thinkingmachines.ai/blog/modular-manifolds/js/figure-numbering.js)

**LoRA Without Regret (Sep 29, 2025)**
- **Nine static charts.** Rank sweeps, LR sweeps, batch-size effects, layer choice, RL reward and others, exported from matplotlib as SVG.
  - Ranks use the viridis sequential colormap (#440154 → #bddf26). FullFT is a contrasting orange, so the baseline stands out from the ordered family. [fig1.svg](https://thinkingmachines.ai/blog/lora/svg/fig1.svg)
  - Line style carries meaning as well: LoRA is dashed, FullFT is solid (Fig. 3 caption). [post](https://thinkingmachines.ai/blog/lora/)
- Interaction is limited to the site-wide click-to-zoom on images and 28 sidenotes. [post](https://thinkingmachines.ai/blog/lora/)

**On-Policy Distillation (Oct 27, 2025)**
- **Matched family of concept diagrams.** One SVG each for the prompt, RL, off-policy distillation and on-policy distillation. All are drawn with the same token-strip template: a row of rounded token chips, each tinted red in proportion to how unlikely the grader finds it, with a percentage under each chip.
  - Off-policy: a *teacher* trajectory graded by the *student's* per-token probability.
  - On-policy: a *student* trajectory graded by the *teacher*.
  - The reader compares the panels by noticing which label swapped.

  [off-policy-distillation.svg](https://thinkingmachines.ai/blog/on-policy-distillation/svgs/off-policy-distillation.svg); [on-policy-distillation.svg](https://thinkingmachines.ai/blog/on-policy-distillation/svgs/on-policy-distillation.svg)
- **Example trajectory heatmap.** A real model response with every token shaded by reverse KL; darker red means higher. The caption explains the shading. [example-kl-illustration.svg](https://thinkingmachines.ai/blog/on-policy-distillation/svgs/example-kl-illustration.svg); [post](https://thinkingmachines.ai/blog/on-policy-distillation/)
- **Chess.com analogy.** A screenshot of chess.com's move grading (blunder red, mistake orange, inaccuracy yellow, brilliant blue) introduces "dense per-step feedback". [post](https://thinkingmachines.ai/blog/on-policy-distillation/)
- **Experiment charts.** matplotlib SVGs in a small palette: green #169e78, blue #009de4, dark blue #0066c0. [experiment-self-distillation.svg](https://thinkingmachines.ai/blog/on-policy-distillation/svgs/experiment-self-distillation.svg)

**Interaction Models (May 11, 2026)**
- **Fig. 1: turn-based versus time-aligned micro-turns ("grounded reality").** Two stacked panels.
  - Top, "Turn based": alternating blue input and green output blocks joined by curved arrows.
  - Bottom, "Time-aligned micro-turn based": a strip of video frames (a horse-and-rider sequence), a blue audio waveform track and a green model waveform track, all on one time axis.
  - Hoverable markers under the tracks carry tooltips naming events. Examples: the model interrupts and replies at once; both stay silent; the model backchannels while the user talks; it reacts to a visual cue.
  - Bars reveal in a stagger: 400 ms each, 120 ms apart. The controls are "skip" and "play again".

  [figure-grounded-reality.js](https://thinkingmachines.ai/_astro/figure-grounded-reality.B4CfWGgA.js); [post](https://thinkingmachines.ai/blog/interaction-models/)
- **Fig. 2: interaction model and background model.** A diagram linking the user, the real-time interaction model, and a background model that handles tool calls and browsing, with shared context.
  - Animated with SVG SMIL.
  - The script calls `svg.pauseAnimations()` when the figure leaves view and restarts when it is 25% visible.

  [interaction-model-figure.js](https://thinkingmachines.ai/_astro/interaction-model-figure.BQozISWt.js)
- **Fig. 3: token timeline.**
  - Upper panel, "Human perception": separate input and output tracks on a 200 ms grid, inputs blue and outputs green.
  - Lower panel, "Model token sequence": the same chips interleaved in one row that scrolls sideways, with an edge fade.
  - Plays once when 25% visible, with skip and play-again controls. Token hover is enabled only after the animation finishes.

  [figure-3-timeline.js](https://thinkingmachines.ai/_astro/figure-3-timeline.DlbzydOw.js); screenshot observation.
- **Fig. 4: architecture for one 200 ms micro-turn.**
  - Inputs Text, Frame and Audio pass through Tokens, 40x40 Patch and dMel, then Embedding, hMLP and Bag of embeddings, into a wide yellow Transformer bar. Outputs leave through Unembedding and Flow as Text and Mel.
  - Dotted token squares run between the stages.
  - Hovering or focusing a modality highlights its route.
  - Motion starts on view and follows prefers-reduced-motion.

  [figure-interfacer-architecture.js](https://thinkingmachines.ai/_astro/figure-interfacer-architecture.BySy3IA-.js); screenshot observation.
- **Fig. 5: "Intelligence and Interactivity Frontier".** Two scatter panels with hover tooltips.
  - Panel B reverses the x-axis (latency), so faster models sit further right and "better" points the same way in both panels. The aria-label states this.
  - Axis titles end in arrows, for example "Interaction Quality →".

  [post HTML](https://thinkingmachines.ai/blog/interaction-models/); [figure-intelligence-interactivity.js](https://thinkingmachines.ai/blog/interaction-models/js/figure-intelligence-interactivity.js)
- **Benchmark bars.** Paired horizontal bars, TML model against GPT-realtime-2.0, across five benchmarks.
  - Each value label rolls through a short digit strip, odometer style, as it enters view.
  - Turned off under prefers-reduced-motion.
  - A footnote asterisk marks a no-response baseline.

  [post inline script](https://thinkingmachines.ai/blog/interaction-models/)
- **Audio comparison.** Five example tabs. Each shows the input video and waveforms for TML and four competitor models. Per-model play buttons play the input together with that model's audio, and hovering over the frames and timeline highlights the matching time position. [figure-audio-comparison.js](https://thinkingmachines.ai/_astro/figure-audio-comparison.BOBUAlUk.js)

**End-to-End 4-Bit Training (Nov 13, 2026)**
- **Cover.** Claude Monet's painting of the Seine at Vétheuil, "quantized" to 16 colours: a visual pun on the topic. A CoverShimmer script carries a 16-entry Display-P3 palette and encoded pixel indices. [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); [CoverShimmer](https://thinkingmachines.ai/_astro/CoverShimmer.astro_astro_type_script_index_0_lang.DQAiBECo.js)
- **Fig. 1: NVFP4 quantizer (editable, credited as inspired by float.exposed).**
  - A large monospace input ("593.7") resolves into "96 × 6 = 576" with a "Quantization error" readout.
  - Below it sit two panels, one for the E4M3 scale factor and one for the E2M1 value. Every bit is a clickable button, black when it is 1 and white when it is 0.
  - Fields are grouped and underlined by colour: sign red, exponent blue, mantissa light blue. The decoded formula updates live.
  - Every bit has an aria-label with its weight.
  - A noscript note explains that the example is precomputed and will not edit.

  [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); screenshot observation.
- **Figs. 2–3: isometric 16×16 tile demos (segmented toggle).**
  - A 16×16 tile drawn as an isometric "city" of grey bars on a log height scale. Large values are green. Values rounded to zero become flat red-outlined cells, and red floor lines mark scale-factor groups that lost values.
  - A segmented control switches the grouping: "1×16 scale factors" versus "16×16" in Fig. 2, "1×16" versus "16×1" in the large-row variant.
  - A readout sentence under the plot changes with the mode. In one mode it reports that all 256 values survive; in the other, that only the outlier survives.
  - On scroll into view (35%), the bars grow from zero with a diagonal stagger of (row + col) × 10 ms over 640 ms, ease-out cubic. Mode changes tween the heights over 480 ms.
  - The bar faces are computed in a few lines of isometric projection, `x=(col−row)*6, y=(row+col)*3`.

  [post inline scripts](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); screenshot observation.
- **Fig. 4: quantized linear-layer dataflow (scrollable).** A wide computation graph covering FPROP, DGRAD, WGRAD, the optimizer, and the quantize, dequantize and transpose steps.
  - Precision is double-coded by line colour and dash pattern: FP32 dashed blue, BF16 solid green, MXFP8 dash-dot red, NVFP4 dotted blue.
  - Box tints match the edge colour.
  - At narrow widths it becomes a horizontal scroller with arrow buttons.

  [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); screenshot observation.
- **Fig. 5: expert-parallel overlap timeline (toggle).** A three-lane timeline (Dispatch, Computation, Combine) of three expert waves: w13 GEMM, Q, w2 GEMM, and combine all-to-all.
  - The "16-bit combine" / "8-bit combine" toggle shrinks the combine bars to half width and recentres their labels.
  - The aria-label is replaced to describe each state.

  [post inline script](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)
- **Fig. 6: random Hadamard transform (play / replay).** Two dot-strip plots on the same −500…500 axis: "High-precision data" and "After the RHT". Values are blue and former outliers red.
  - Pressing Play duplicates each dot and slides it to its transformed position, in about 1.6 s of CSS-class-driven animation. The button then becomes "Replay".
  - It autoplays once when 60% of the figure is visible.
  - Under reduced motion it jumps to the end state.
  - The aria-label gives the numbers: peak magnitude falls from 310 to 227 while Σx² = 319,030 stays the same.

  Caption: "A random Hadamard transform spreads values more evenly while preserving total energy". [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)

### Inferences
- Interaction is kept minimal: one input type per figure, and toggles are always binary (A/B). There are no multi-parameter dashboards anywhere.
- A good figure pairs the visual with a sentence that changes with the state, such as the "values survive" readout or the "exact:" line. The reader never has to infer the result from pixels alone.

### Gaps
- I did not operate every control by hand. The token-hover effect in Fig. 3 and the hover in the audio comparison are described from code. The colour of the lost digits in the FP calculator comes from a code comment.
- I could not tell from the minified code what visible effect the 4-Bit cover shimmer produces.

## How they visualize systems-level ideas, especially in "Defeating Nondeterminism"

### Takeaway
The Nondeterminism post uses a small, consistent visual language. Colour means "which core does this work". Tints of that colour mean "position along the reduction". An italic "Reduction" arrow marks the axis being summed. Partial results from several cores are drawn as an output cell cut diagonally into triangles. With this language, eleven diagrams show one sequence: invariant, then not invariant, then made invariant again, for RMSNorm, matmul and attention. Two small widgets come first and set up the root causes: floating-point rounding and order-dependent atomics. The 4-Bit post extends the same approach to numerics and communication: a bit editor, isometric tiles, line styles that encode precision, and a timeline with a precision toggle.

### Cited Findings
- **Root cause first, as concrete widgets.** Before any kernel appears, the reader types numbers into the decimal-float calculator and watches digits disappear. Then they watch the atomic-add loop produce a different stacking order on every cycle. [floating-point-visualization.js](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/js/floating-point-visualization.js); [atomic-add-viz-v2.js](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/js/atomic-add-viz-v2.js)
- **Reframing the question with a "moving boundary".** The deterministic/nondeterministic pair redraws one diagram with a larger halo, showing that "other users' requests" are part of the system from one user's point of view. [nondeterministic.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/nondeterministic.svg)
- **Split-Reduction RMSNorm** (rmsnorm-03). Two batch rows of six feature cells under a "Features" bracket, with a "Batch" bracket and a "Reduction →" arrow.
  - Each row is split between two cores: red and plum in row 1, blue and orange in row 2. Each core's cells fade from saturated to pale along the reduction.
  - The picture makes plain that one row's sum is now assembled by two cores.

  [rmsnorm-03.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/rmsnorm-03.svg)
- **Split-K Matmul** (matmul-03). A 4×4 output grid under an "N" bracket, in four hues from indigo to red. Each hue has two tints, for the two cores that share a column.
  - Each output cell is cut diagonally into two triangles numbered 1/2, 3/4, 5/6, 7/8, showing two partial sums combined.
  - Next to "Batch (M)", grey blocks spell out the reduction order in monospace digits, "1357" and "2468".

  [matmul-03.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/matmul-03.svg)
- **Fixed Size Split-KV** (attention-04). The K row is cut into chunks labelled 256, 256, 256 and 232, coloured red, orange, pink and plum, matching the V column. The output cell is divided into four coloured triangles, one per chunk.
  - Its caption explains that fixed-size splits, rather than a fixed number of splits, keep the reduction order the same whatever the batch.

  [attention-04.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/attention-04.svg); [post](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **What goes into the diagrams and what does not.** The kernel SVGs contain no `<text>` elements; their few labels are outlined paths. Labels are limited to axis words (Batch, Features, N, K, V, Q, Reduction) and a few numbers, and all explanation sits in the caption: a bold title followed by a paragraph.
  - All eleven diagrams share one canvas size and a #f5f5f5 artboard.
  - Each palette is a handful of hues: for example #f7a224, #ef402c, #6d274c and #009de4 for RMSNorm.

  [rmsnorm-01.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/rmsnorm-01.svg); [post HTML](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **Cost of invariance, as a chart.** The hoverable TFLOPs-versus-batch chart shows the batch-invariant kernel losing about 20% against cuBLAS, according to the caption. The two-pane reward/KL chart ties the numerical mismatch to a loss spike during RL training. [post](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **How 4-Bit treats systems topics.**
  - Number formats: bit-level editing, in the float.exposed lineage.
  - Block scaling: the isometric tile with a two-state grouping toggle and a readout of surviving values.
  - Precision across the training step: a dataflow graph with precision double-coded by colour and dash.
  - Communication: a three-lane timeline whose combine bars shrink when precision drops.
  - Outlier smoothing: a before/after dot strip that tracks the outliers in red.

  [post](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)

### Inferences
- The kernel diagrams work because they use the same encoding every time: one hue per core, tints for order, diagonal splits for partial sums. Once readers learn it on RMSNorm, they can read matmul and attention without a legend. Infra 201 could adopt this as its standard look for reduction and collective diagrams.
- Static diagrams carry the main argument; motion is kept for the concept that is about time or order, namely atomics. That matches the principle of animating only what is temporal.
- The 4-Bit post's toggles each isolate one design decision: scale granularity, or the precision of the combine. Each is shown as a before/after of the same picture, which is more effective than a slider over a continuous parameter.

### Gaps
- I found no talk or write-up by Horace He about how the diagrams were made. The tool is unknown (Figma or Illustrator are plausible), but the outlined text suggests a design-tool export rather than code.

## What readers, designers and commentators say about the presentation

### Takeaway
I found little public commentary about the visual design. On Hacker News there is one clear piece of praise (Modular Manifolds), plus complaints about scripts that made scrolling choppy and about hijacked browser navigation keys. One commenter compared the diagrams to Keenan Crane's, and another sneered at the site's look. I could not find any discussion of the visuals on X/Twitter, or any write-up by the authors about how the blog is produced.

### Cited Findings
- HN traction (points / comments):
  - Defeating Nondeterminism: 345 / 130 ([HN](https://news.ycombinator.com/item?id=45200925))
  - Interaction Models: 334 / 53 ([HN](https://news.ycombinator.com/item?id=48100524))
  - LoRA Without Regret: 184 / 58 ([HN](https://news.ycombinator.com/item?id=45416706))
  - Modular Manifolds: 161 / 54 ([HN](https://news.ycombinator.com/item?id=45388728))
  - The Future Worth Building Is Human: 116 / 64 ([HN](https://news.ycombinator.com/item?id=48904905))
  - End-to-End 4-Bit Training: 24 / 1 ([HN](https://news.ycombinator.com/item?id=50490618))
  - On-Policy Distillation: single-digit-point submissions only ([HN](https://news.ycombinator.com/item?id=45723706))
- **Praise.** On the Modular Manifolds thread, a commenter singled out the design, paraphrased: lovely layout, very readable type, clear graphics, a welcoming UX, and footnotes in the margin. They asked how it was built, noting three.js and KaTeX. [HN comment 45389763](https://news.ycombinator.com/item?id=45389763)
- **Lineage guess.** A reply suggested the diagrams resemble those in Keenan Crane's geometry papers, possibly drawn with a tool from his group. [HN comment 45390867](https://news.ycombinator.com/item?id=45390867)
- **Criticism: navigation.** Another reply objected that the site hijacked keyboard shortcuts for browser back and forward. [HN comment 45389785](https://news.ycombinator.com/item?id=45389785) In the current site scripts I found no `keydown` or arrow-key handlers, so this may have been fixed. [script.min.js](https://thinkingmachines.ai/assets/js/script.min.1712ae43e742485679939cffbdffac5f6725f5aa14b42cae3e3cb21e6579db58.js)
- **Criticism: performance.** A third reply said page scripts made scrolling choppy, enough that they disabled JS. [HN comment 45390948](https://news.ycombinator.com/item?id=45390948)
- **Criticism: aesthetics.** On the Nondeterminism thread, one commenter dismissed the site as a WeWork-style look. [HN comment 45202024](https://news.ycombinator.com/item?id=45202024)
- **Demos.** On the Interaction Models thread, a commenter liked the demos' human, informal feel compared with other labs' launch videos. [HN comment 48108403](https://news.ycombinator.com/item?id=48108403)
- Searches for commentary on the posts' visuals from X, blogs and design press returned only summaries of the content. I found none on figure design. [web search: Defeating Nondeterminism coverage, e.g. Simon Willison link post](https://simonwillison.net/2025/Sep/11/defeating-nondeterminism)

### Inferences
- The choppy-scroll complaint landed on the post with three live WebGL canvases. The 2026 posts lazy-load each figure's script, play animations only when the figure is in view, pause SMIL off-screen and respect reduced motion (see the next section). That looks like a response to this kind of feedback, though this is my inference.

### Gaps
- I could not retrieve X/Twitter threads, which is where most of the authors' promotion likely happened (Horace He's X account is linked from his byline).
- I found no first-party "how we build Connectionism" post, design credit, or talk.

## Recurring design rules, how the pages are built, and how this maps to Infra 201

### Takeaway
The house style is a calm, single-column, Tufte-like reading page: a 660 px serif column, sidenotes in the right margin, a sticky table of contents on the left, and small sans-serif captions. Figures are restrained, and each sits in its own light card or on white. Each figure carries one idea with a few hues and labels only on its axes; the explanation lives in the caption. The newer interactive work is built as hand-written vanilla JS/SVG components inside an Astro/MDX site. It follows strict progressive enhancement: noscript states, aria-labels that narrate the data, reduced-motion support, and lazy loading.

### Cited Findings
**Typography and layout**
- **Fonts.**
  - Body: "Iowan Old Style BT", a serif, preloaded as woff2.
  - Captions and UI: "GT America", a sans serif.
  - Code and number widgets: "GT America Mono".
  - Chakra Petch is also preloaded.

  [Connectionism index head](https://thinkingmachines.ai/blog/); [post CSS variables](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **Grid.** The page is a three-column grid, `minmax(0,1fr) minmax(0,660px) minmax(0,1fr)`. The article is limited to 660 px, and the post container is 950 to 970 px wide.
  - The left column holds a sticky TOC with scroll-spy.
  - Sidenotes and margin notes float into the right margin: 240 px wide at ≥1200 px, in serif at 0.9 rem.
  - The class names (`margin-toggle`, `sidenote-number`) are those of Tufte CSS.

  [blog-post CSS](https://thinkingmachines.ai/assets/css/blog-post.min.3227244dac8814f98465945c6b0b4e89b741563d913a555aefe06da6ded6210c.css)
- **Captions, figures and tables.**
  - Captions: 13 px sans, left-aligned, 13 px gap below the figure.
  - Widget frames (`.figure-box`): a 1 px border at 20% of the text colour, 0.2 rem radius, 0.75 rem padding.
  - Half-width figures shrink images to 70% of the column.
  - Wide tables can break out 220 px beyond the column.
  - Images open in a zoom on a white overlay (medium-zoom).

  [blog-post CSS](https://thinkingmachines.ai/assets/css/blog-post.min.3227244dac8814f98465945c6b0b4e89b741563d913a555aefe06da6ded6210c.css)
- **Wide tables** fade at their edges with a scroll-driven CSS animation (`animation-timeline: scroll(self inline)`). [4-Bit post inline CSS](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)

**Colour**
- **Site palette.** CSS variables use Gruvbox-like names and values (fg #282828, fg1 #3c3836, bg1 #ebdbb2, and so on), with accents blue #0E9EE4, green #9CC355 and red #AD2111. [post CSS variables](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/)
- **Colour has meaning in each figure.**
  - Nondeterminism: hue means core, tint means order.
  - LoRA: sequential viridis for rank, with an off-palette orange for the baseline.
  - On-Policy Distillation: red intensity means low probability or high KL.
  - Interaction Models: blue is input or human, green is output or model.
  - 4-Bit: green is large values, red is rounded to zero, and colour plus dash pattern means precision.

  [matmul-03.svg](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/svgs/matmul-03.svg); [LoRA fig1](https://thinkingmachines.ai/blog/lora/svg/fig1.svg); [OPD on-policy svg](https://thinkingmachines.ai/blog/on-policy-distillation/svgs/on-policy-distillation.svg); [Interaction Models](https://thinkingmachines.ai/blog/interaction-models/); [4-Bit](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)

**Motion and interaction mechanics** (all from source)
- **Autoplay once, then replay.** Interaction Models timelines start when 25% visible, with "skip" and "play again". The 4-Bit RHT plays at 60% visibility, and its button then becomes "Replay". The 4-Bit tile intro runs at 35% visibility. [figure-3-timeline.js](https://thinkingmachines.ai/_astro/figure-3-timeline.DlbzydOw.js); [4-Bit](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)
- **Easing and staggers.** Ease-out cubic, 480 to 640 ms tweens, diagonal or sequential staggers of 10 to 120 ms. Playback buttons use cubic-bezier(.22,1,.36,1). [4-Bit](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); [figure-grounded-reality.js](https://thinkingmachines.ai/_astro/figure-grounded-reality.B4CfWGgA.js)
- **Hints that disappear.** The "click & drag" and "drag the pink arrow" cues fade in on hover and stop showing after the first drag. [tangent.js](https://thinkingmachines.ai/blog/modular-manifolds/js/tangent.js); [tangent-with-gradient.js](https://thinkingmachines.ai/blog/modular-manifolds/js/tangent-with-gradient.js)
- **Accessibility and robustness.**
  - prefers-reduced-motion jumps straight to the end state (4-Bit, Interaction Models).
  - Noscript text explains which precomputed state is shown (4-Bit).
  - aria-labels describe the data, not just "chart" (4-Bit, Interaction Models).
  - Off-screen SMIL is paused.

  [4-Bit](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/); [interaction-model-figure.js](https://thinkingmachines.ai/_astro/interaction-model-figure.BQozISWt.js)

**How the pages are built**
- **Site and authoring.** An Astro site (`/_astro/*.astro_astro_type_script…` bundles and `data-astro-cid` attributes). Posts are written in MDX, per the figure-numbering.js comment. Math is pre-rendered with KaTeX, and code is highlighted with Shiki ("astro-code" class).
  - Figure assets sit next to each post in `js/`, `css/`, `svgs/` and `data/`.
  - Later posts use Astro components (e.g. `NVFP4Quantizer.astro`) and small custom elements (`ui-segmented-control`, `horizontal-scroll`).

  [figure-numbering.js](https://thinkingmachines.ai/blog/modular-manifolds/js/figure-numbering.js); [4-Bit](https://thinkingmachines.ai/blog/end-to-end-4-bit-training/)
- **Rendering by figure.**
  - Nondeterminism: hand-built JS creating SVG, plus a custom data-attribute-driven SVG line-chart component.
  - Modular Manifolds: three.js r128 WebGL and Canvas 2D.
  - LoRA and On-Policy Distillation charts: matplotlib SVG exports.
  - Diagrams: static SVGs, some with outlined text and some with live Iowan Old Style and SF Mono text.
  - 4-Bit: precomputed SVG geometry inlined in the HTML (page about 954 KB), animated by small inline scripts.
  - Interaction Models: per-figure bundles lazy-loaded via IntersectionObserver with a 900 to 1200 px rootMargin, or on first pointerenter or focus.

  No D3 or React showed up in the figure scripts I inspected. [chart-line.js](https://thinkingmachines.ai/assets/js/chart-line.min.0c7f8fab0593f3257c8ad2c62a1cda587526d5b7632f7b908825d991280cefc9.js); [Interaction Models lazy loaders](https://thinkingmachines.ai/blog/interaction-models/)
- **Video.** Interaction Models' cover shows a poster that turns into a youtube-nocookie iframe only on click. The audio comparison uses a self-hosted mp4. [Interaction Models](https://thinkingmachines.ai/blog/interaction-models/)

### Inferences
**Design rules inferred from the evidence**
1. **One idea per figure, one action per widget.** Each control answers a single question: what rounding loses, what grouping saves, what precision does to communication time.
2. **Binary comparisons beat sliders.** Every 4-Bit toggle is an A/B choice showing the same picture in two states, and Nondeterminism uses before/after diagram pairs. I saw no sliders anywhere.
3. **One colour code, reused across a series.** Hue for owner (core or expert), tint for order, red for loss or error, green for kept, blue/green for input/output. A legend is learned once.
4. **Labels go on the axes; explanation goes in the caption.** Diagrams carry almost no prose. A bold caption title names the strategy, and the caption paragraph reasons about it.
5. **Show the result as a sentence.** Live readouts ("exact:", "values survive", "Quantization error") turn the state of the picture into words.
6. **Animate only what is about time or order** (atomics, micro-turns, transforms). Play it once on view, give a replay, honour reduced motion, and pause it off-screen.
7. **Fit the column, then break out.** Most figures sit in the 660 px column. Wide diagrams scroll sideways on narrow screens rather than shrinking illegibly.
8. **Make the cover the thesis.** The temperature-0 token tree, the Monet quantized to 16 colours and the tensor-slice parallax each act as the post's argument in one image.

**Technique-to-topic map for Infra 201** (my recommendations, based on the techniques observed)
- **Serving / inference.**
  - The nested-halo "deterministic for the server, nondeterministic for each user" redraw, for batching across users.
  - A token-tree cover showing branches with probabilities, for sampling and temperature.
  - A hoverable throughput-versus-batch line chart with labels at the line ends.
  - The interaction-model / background-model SMIL loop, for a fast front model plus slow asynchronous work.
- **KV cache.**
  - The split-KV diagrams: chunks labelled 256 / 256 / 256 / 232, output cells cut into one triangle per chunk. Use them for paged or chunked KV, FlashDecode and prefix boundaries.
  - The human-perception versus interleaved-sequence token timeline, for prefill/decode interleaving and continuous batching.
- **Quantization and number formats.**
  - A float.exposed-style bit editor (NVFP4/E4M3/E2M1).
  - The decimal toy-float calculator with lost digits shown in red.
  - The isometric tile with a two-way scale-granularity toggle and a readout of surviving values.
  - The RHT before/after dot strip with play and replay, tracking outliers.
  - A cover image quantized to N colours.
- **Training memory peak and precision.**
  - The dataflow graph with precision double-coded by colour and dash, extendable to memory lifetimes.
  - Saved-activation re-quantization steps shown as explicit boxes.
- **Parallelism and communication.**
  - Hue-per-core tile diagrams for split-K and reduce-scatter.
  - The atomic-add loop, for reduction order in all-reduce and nondeterministic collectives.
  - The three-lane dispatch/compute/combine timeline with a 16-bit/8-bit toggle, for overlap and compression of communication.
- **Checkpoints and recovery.**
  - The two-pane linked chart (reward and KL spike at the same step), for "where did the run diverge".
  - A timeline with play and replay, for checkpoint and restart sequences.
  - Before/after diagram pairs, for state before and after recovery.
- **GPU fleet operations.**
  - Swimlane timelines (as in the EP figure) for jobs or nodes over time.
  - Direct-labelled hover charts.
  - A random-order loop to show that scheduling order changes the result.
- **Data pipelines.**
  - The micro-turn timeline with a frame strip, waveform tracks and event markers with tooltips: suitable for streaming ingestion and windowing.
  - The interleaved token row, for packing and sequence construction.
- **Evaluation and release.**
  - The per-token heat strip (red intensity = disagreement), for evaluation and graders.
  - Scatter plots with axes oriented so "better" points the same way, and arrows in the axis titles.
  - Odometer-rolled benchmark values: use sparingly.
  - Tabbed side-by-side example players.
  - The "same input, 1,000 completions" determinism framing, for reproducible evaluation.
- **Agents.**
  - The diagram of an interaction model and a background tool-calling model sharing context.
  - Micro-turn timelines that show interruption and silence.
  - Hover-highlighted routes through an architecture, applied to an agent loop.
- **Practices for any lab page.**
  - A hover cue that fades after the first interaction.
  - Lazy-load each widget's script and pause it off-screen.
  - Noscript fallback and an aria-label that narrates the data.
  - A reduced-motion end state.
  - Caption with a bold title plus a reasoning paragraph.
  - Margin sidenotes for asides.

### Gaps
- I did not measure performance (frame rate or scroll jank) on the current pages, so I cannot tell whether the 2025 WebGL figures still cause the choppy scrolling reported on HN.
- I could not determine what Chakra Petch is used for, or what tool produced the static diagrams.
- The site serves only a light theme as far as I saw. Its variables look Gruvbox-based, but I did not check whether a dark mode exists.

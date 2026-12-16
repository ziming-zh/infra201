# Interactive and animated explainers about ML systems and LLM internals: how they are designed

Scope: the Hugging Face Ultra-Scale Playbook, the JAX "How to Scale Your Model" scaling book, Brendan Bycroft's LLM Visualization, Polo Club's Transformer Explainer and CNN Explainer, Basil Hosmer's mm ("Inside the Matrix"), Modal's GPU Glossary, Horace He's "Brrr" essay, the PyTorch memory snapshot viewer, vLLM PagedAttention, SGLang RadixAttention, Aleksa Gordić's matmul and vLLM deep dives, Maarten Grootendorst's visual guides, Lilian Weng and Sebastian Raschka.

Method: the pages were read with a fetch tool. Their HTML, JS bundles and GitHub repositories were also downloaded and inspected (script tags, form inputs, figure file names, package.json, source files). "Observed" means I saw it in the page text or its source code. "Inferred" means my own reading of that evidence. Checked as of 2026-12-15.

---

## Q1. For each explainer: what the main picture shows, what the reader can change, and how the picture responds

### Takeaway
The explainers fall into four kinds:
- **Live-model and live-computation tools.** Transformer Explainer, mm and LLM Visualization recompute or replay real numbers as the reader acts.
- **Long-form "books".** The Ultra-Scale Playbook and the scaling book are mostly static SVG/PNG figures and looping GIFs, with a few targeted calculators or slider plots placed where the reader needs to explore a formula.
- **Reference sites.** The GPU Glossary is cross-linked text plus consistently colored hardware diagrams.
- **Static visual essays.** Horace He, Grootendorst, Gordić, Weng and Raschka rely on many custom or reproduced still figures.

Only three use guided steps with camera or scroll control (LLM Visualization, and Transformer Explainer's expand/collapse). Only the books pair figures with worked problems.

### Cited Findings

**Hugging Face, "The Ultra-Scale Playbook" (nanotron)**
- **Hosting and build.** It is a static Hugging Face Space (created 2024-06-18, last modified 2025-08-21). The repository ships a PDF version, five NotebookLM-style audio files (e.g. "Data Parallelism and ZeRO_ Scaling Model Training.wav"), and a folder of Plotly HTML benchmark plots. — [HF Space API](https://huggingface.co/api/spaces/nanotron/ultrascale-playbook); [Space](https://huggingface.co/spaces/nanotron/ultrascale-playbook)
- **Audio.** The page invites readers to "listen to the NotebookLM hosts discussing the first sections of this book as you're reading along". There are 5 `<audio>` elements. — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Main interactive widget: the memory calculator.**
  - Observed inputs (sliders paired with number boxes): attention heads *a*, micro-batch size *b*, hidden dimension *h*, feedforward dimension *h_ff*, number of layers *L*, sequence length *s* (up to 128,000), vocabulary size *v*, tensor parallelism *t*, optimizer parameters *k*, and data parallelism *d*.
  - Observed toggles: checkboxes for mixed precision and sequence parallelism; selects for recomputation, ZeRO stage and FF activation.
  - Presets: "Llama 3 Tiny / 8B / 70B / 405B".
  - Caption: "Don't worry if you have no idea what's happening in this widget. That's why we're here!" — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **How the calculator responds.** On every change, the bundle recomputes `activationMemory(a, b, h, h_ff, L, s, v, tp, mixed, recomputation, ff_activation, seq_parallel)` and `paramGradsOpt(h, L, s, v, k, dp, zero, mixed)`. It then redraws a d3 treemap (squarified, `paddingTop(19)`, a 600×600 SVG plus legend) with root "Total", children "Activation Memory" and the parameter/gradient/optimizer part. So memory is shown as nested area, not as a bar. — [main.bundle.js](https://nanotron-ultrascale-playbook.static.hf.space/main.bundle.js) (inspected)
- **Link to a prediction tool.** Next to the theoretical widget, the authors link a separate tool "that can be used to predict the memory usage during a training run" (figure `predict_memory_tool.png`). — [page](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Hoverable memory profile.** A PyTorch-profiler memory timeline SVG is post-processed by `first_steps_memory_profile.js`. The script injects CSS hover effects per element type (`memory-block`, `memory-block-updated`, `stack`, `read` arrows). The text walks through the anatomy of a step: activations rise in forward, gradients build up in backward while activations are freed, then the optimizer step. A similar script exists for activation recomputation. — [first_steps_memory_profile.js](https://nanotron-ultrascale-playbook.static.hf.space/assets/images/first_steps_memory_profile.js); [page](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Plotly iframes (interactive: hover, zoom, legend toggles).** One per technique for memory use: `dp_ourjourney_memoryusage`, `zero3_memoryusage`, `tp_memoryusage`, `tp_sp_memoryusage`, `cp_8Bmemoryusage`, `pp_memoryusage`. Others cover scaling (`tp_scaling`, `tp_sp_scaling`), `pp_comm_bandwidth`, `pp_bubblesize`, a `benchmarks_interactive` overview and FP8 loss curves. — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Scale of the benchmarks.** The overview reports "over 4,100 distributed experiments (over 16k including test runs) with up to 512 GPUs". — [page](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Animated GIFs for collectives and ZeRO.**
  - `a0_reduce_scatter.gif` and `a0_all_gather.gif` use "5 GPUs, each with a tensor of length 5". The reduced chunk is shown as "the orange rectangle".
  - Also `dp_zero1.gif`, `dp_zero2.gif` and `ring-attention.gif`.
  - The other ~90 figures are static SVG/PNG.
  — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Code beside the figures.** Picotron code is embedded inline via emgithub as collapsible blocks ("👉 Bucket DP implementation in Picotron (click to expand)"). — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Summary graphics.** A cheatsheet SVG (`ultra-cheatsheet.svg`). A final heatmap of best configurations per model size × node count, where "color intensity indicates the model FLOPs utilization (MFU)". — [page](https://nanotron-ultrascale-playbook.static.hf.space/index.html)

**JAX / Google DeepMind, "How to Scale Your Model" (scaling book)**
- **Roofline plot.** A log-log roofline plots peak achievable FLOPs/s against arithmetic intensity, with two bandwidths (BW1, BW2) and colored regions:
  - red: bandwidth-bound at both bandwidths;
  - yellow: bandwidth-bound only at BW1;
  - green: compute-bound.
  A later question plots peak bf16 FLOPs/s on TPU v5e against batch size for two model widths. The matplotlib code that generates it is printed inline. — [Roofline chapter](https://jax-ml.github.io/scaling-book/roofline/)
- **Worked problems.** They are styled "Question N [title]" (e.g. "Question 1 [int8 matmul]"), each with a "Click here for the answer" fold-out. Counts in the markdown source: GPUs chapter ~24 fold-outs, sharding 14, applied inference 13, inference 8. — [roofline](https://jax-ml.github.io/scaling-book/roofline/); [repo source](https://github.com/jax-ml/scaling-book)
- **Newer slider plots (Plotly iframes).**
  - Applied inference, Pareto frontier: "throughput per chip against per-token latency for LLaMA 3-70B (int8 weights…)… Drag the slider to change the context length; each curve stops at the largest batch whose KV cache fit[s]".
  - Applied inference, decode-time breakdown: "time per decode step… split into parameter loading, KV cache loading, and FLOPs… Drag the slider to change the c[ontext length]".
  - Training: "forward-pass MLP compute and communication time… Drag the slider to change the FSDP/TP split".
  — [applied-inference.md / training.md in repo](https://github.com/jax-ml/scaling-book); [Applied inference chapter](https://jax-ml.github.io/scaling-book/applied-inference/); [Training chapter](https://jax-ml.github.io/scaling-book/training/)
- **GIF animations (11 in the repo).** `all-gather`, `reduce-scatter`, `all-to-all`, `ag_matmul`, `continuous-batching`, `matmul-flops`, `pointwise-product`, three `systolic-array` GIFs, and a GPU ring all-gather. Example captions:
  - "An animation showing how to perform an AllGather around a set of 8 TPU or GPU devices. Each device starts with 1 / 8th of the array and ends up with a full copy."
  - "how a single sharded matrix-vector product can be overlapped with the resulting AllReduce".
  — [repo tree](https://github.com/jax-ml/scaling-book); [Sharding chapter](https://jax-ml.github.io/scaling-book/sharding/)

**Brendan Bycroft, "LLM Visualization" (bbycroft.net/llm)**
- **What is drawn.** A 3D model of a GPT-style network running inference. The model with working weights is Karpathy's minGPT demo that sorts the letters A, B, C. GPT-2 and GPT-3 sizes are "render-only" for scale comparison. — [llm-viz README](https://github.com/bbycroft/llm-viz)
- **Controls and colors (author's words).** "Left-click drag, right-click rotate, scroll to zoom. And hover over the tensor cells. Blue cells are weights/parameters, green cells are intermediate values. Each cell is a single number!" — [author thread text in repo](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt)
- **Guided walkthrough.**
  - Chapters: Intro, Preliminaries, Embedding, Layer Norm, Self Attention, Softmax, Projection, MLP, Transformer, Output.
  - Each step is a block of commentary text, then a pause (`breakAfter()`), then timed animations (`afterTime(...)`) and camera moves (`moveCameraTo`, `setInitialCamera`).
  - Inline references in the text (`c_blockRef`, `c_dimRef`) link words to highlighted 3D blocks and to dimension colors.
  - The design note in the source says "Much better to do a chunk of text, then [Spacebar], then action."
  - Phase, time and camera are saved to state.
  — [Walkthrough.ts](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough.ts); [Walkthrough02_Embedding.tsx](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough02_Embedding.tsx)
- **Author's stated purpose.** "There's a real advantage to unpacking a set of abstractions, flattening them out… you can see the whole thing at once… where the computation takes place, its complexity, and relative sizes of the tensors & weights". He admits it won't explain "what each layer does". — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt)

**Polo Club, "Transformer Explainer" (Georgia Tech; CHI 2026 paper)**
- **What runs and what the reader changes.** A live GPT-2 Small runs in the browser. Readers type their own text, click Generate to append predicted tokens, or pick from five precomputed example prompts. They can adjust a temperature slider and choose top-k or top-p, each with its own slider. — [paper (arXiv HTML)](https://arxiv.org/html/2408.04619); [repo](https://github.com/poloclub/transformer-explainer)
- **Overview.** A Sankey-style, "single, input token centered flow". Vectors appear as bars scaled to their dimensionality, with a 1D heatmap on hover. — [paper](https://arxiv.org/html/2408.04619)
- **Detail views.** A magnifying-glass icon expands a component (embedding; attention dot product → scale/mask → softmax/dropout; logits → temperature → top-k/p → softmax). Surrounding areas fade out but stay visible. Only one block and one attention head are shown at a time, with pagination, and heads cycle "as a stack of cards". — [paper](https://arxiv.org/html/2408.04619)
- **Linked hover.** Hovering a matrix output highlights the inputs that contribute to it. Hovering probabilities reveals formula cards. A residual connection shows an animated dashed line on hover. A help cursor opens the guide page for the element clicked. — [paper](https://arxiv.org/html/2408.04619)

**Polo Club, "CNN Explainer" (precursor)**
- It is an IEEE TVCG 2020 paper with an open-source live demo. It runs a small "Tiny VGG" trained by the authors (training code in `./tiny-vgg/`). — [cnn-explainer repo](https://github.com/poloclub/cnn-explainer); [arXiv 2004.15004](https://arxiv.org/abs/2004.15004)

**Basil Hosmer, mm ("Inside the Matrix", PyTorch blog)**
- **Core picture.** "Matrix multiplication is fundamentally a three-dimensional operation." The left argument, right argument and result sit on faces of a cube, and products along the shared *k* axis sum into each result cell. Compositions nest as child cubes whose result face is the parent's argument face. Convex and concave cubes alternate to reduce occlusion. — [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/)
- **What the reader changes.**
  - The expression itself, e.g. `L @ R`, `A @ B @ C`, or a full attention head.
  - Matrix sizes and fill expressions, or values loaded from CSV (GPT-2 weights).
  - The animation algorithm: `dotprod (row major)`, `mvprod`, `vmprod`, `vvprod`.
  - Speed and fusion.
  - Block partition counts along i/j/k, used to show parallelism.
  - Spotlight/lens, guides, legends, and the camera.
  — [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/); [mm reference](https://bhosmer.github.io/mm/ref.html)
- **How it responds.** It "keeps its complete state in the URL, so links are shareable sessions". "Long-clicking or control-clicking will reveal the actual numeric values". The GPT-2 attention head is drawn as a "windmill": four projection matmuls form the blades and the attention double-matmul is the hub. — [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/)
- **Parallelism view.** Data parallelism partitions along *i*. In binary expressions the left side is split along *j*, the right along *i*, and the parent along *k*. — [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/)

**Modal, GPU Glossary**
- **Structure.** Four sections: Device Hardware, Device Software, Host Software, and Performance (Roofline Model, Compute-bound, Memory-bound, Arithmetic Intensity, Overhead, Little's Law, Latency Hiding, Occupancy, Warp Divergence, etc.). Every entry is cross-linked to the other terms it mentions. — [GPU Glossary](https://modal.com/gpu-glossary); [SM entry](https://modal.com/gpu-glossary/device-hardware/streaming-multiprocessor)
- **Interactions.** There is no simulation. The reader navigates the table of contents, follows links, and switches the theme ("Terminal", "green", "Light"). The README opens with ASCII-art block letters. — [SM entry page](https://modal.com/gpu-glossary/device-hardware/streaming-multiprocessor); [repo](https://github.com/modal-labs/gpu-glossary)

**Horace He, "Making Deep Learning Go Brrrr From First Principles"**
- **Main metaphor.** A factory: compute is the factory, memory bandwidth is the trucks between the warehouse (DRAM) and the factory floor (SRAM), and overhead is the instructions. Figures: "factory", "factory_doubled", "factory_bandwidth", "multi_operators" (pointwise ops round-tripping to global memory), "operator_fusion", a FLOPs-vs-bandwidth trend chart, a BERT FLOP table, a log-log microbenchmark (runtime / TFLOPS / bandwidth vs. a `repeat` compute-intensity knob), and a PyTorch flamegraph where the real compute is one small box. — [brrr_intro](https://horace.io/brrr_intro.html)
- **Interactivity.** None. All figures are static images. One inline SVG's metadata says it was "Exported with Concepts: Smarter Sketching… on iOS", so the drawings are hand-sketched on a tablet. — [page source](https://horace.io/brrr_intro.html)

**Other GPU, kernel and inference explainers with strong visuals**
- **PyTorch Memory Snapshot (pytorch.org/memory_viz).**
  - "Each tensor's memory allocation is color coded separately. The x axis is over time, and the y axis is the amount of GPU memory in MB."
  - Mousing over an allocation shows its stack trace.
  - Readers drag and drop their own snapshot file (not saved by the tool).
  - The companion Memory Profiler timeline colors memory by category: gradients blue, optimizer state yellow.
  - Example in the post: a bug where gradients stay alive across iterations appears as a staircase.
  — [PyTorch blog, Understanding GPU Memory 1](https://pytorch.org/blog/understanding-gpu-memory-1/)
- **vLLM PagedAttention blog (2023).** Four animations:
  - "KV Cache are partitioned into blocks. Blocks do not need to be contiguous in memory space."
  - "Example generation process for a request with PagedAttention" (logical blocks mapped through a block table to physical blocks).
  - "Example of parallel sampling".
  - Copy-on-write with multiple samples.
  Headline numbers: existing systems waste 60–80% of memory; PagedAttention wastes under 4%; sharing cuts memory by up to 55%, for up to 2.2× throughput. — [vLLM blog](https://vllm.ai/blog/2023-06-20-vllm)
- **SGLang RadixAttention (LMSYS, Jan 2024).**
  - Figure 4 shows the radix tree across "nine steps" as small multiples. Green marks new nodes, blue marks cached nodes accessed at that step, and red marks evicted nodes. Edges are labeled with token strings.
  - Figure 3 shows four KV-reuse patterns (few-shot, self-consistency, multi-turn, tree-of-thought): blue for shareable prompt parts, green for non-shareable, yellow for outputs.
  — [LMSYS blog](https://lmsys.org/blog/2024-01-17-sglang/)
- **Aleksa Gordić, "Inside NVIDIA GPUs: Anatomy of high performance matmul kernels" (2025-09-29).**
  - 47 numbered static PNG figures, all static.
  - Content: H100 block and memory-hierarchy diagrams, a DRAM cell, SMEM banks, good/bad access patterns, tiling, swizzling (XOR), a producer warp-group feeding a circular buffer that consumer warp-groups drain into tensor cores, persistent kernels, Hilbert-curve tile schedules, a roofline, and Nsight Compute / SASS screenshots.
  - Figure 1 uses blue for memory/data movement and red for compute.
  — [aleksagordic.com/blog/matmul](https://www.aleksagordic.com/blog/matmul)
- **Aleksa Gordić, "Inside vLLM" (2025-08-29).** About 18 static figures:
  - a list of KV-cache blocks;
  - "Forward pass: continuous batching and paged attention";
  - three-part prefix-caching (hashing) figures;
  - chunked prefill;
  - speculative decoding (draft, verify);
  - disaggregated prefill/decode;
  - TP=8 executor, multi-node and DP replicas.
  — [aleksagordic.com/blog/vllm](https://www.aleksagordic.com/blog/vllm)
- **Maarten Grootendorst, "A Visual Guide to Quantization".** "More than 50 custom visuals", all static images. — [newsletter](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization)
- **Maarten Grootendorst, "A Visual Guide to Mixture of Experts" (2024-10-07).**
  - "More than 50 visualizations", all static.
  - Covers router diagrams, tokens taking different expert "paths", top-k routing, KeepTopK with noise, and capacity overflow (tokens moved to the next expert, or skipped to the next layer).
  - Expert parallelism across devices is not drawn.
  - A separate YouTube version "with lots of animations" exists.
  — [newsletter](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-mixture-of-experts)
- **Lilian Weng, "Large Transformer Model Inference Optimization".** 18 images, 15 of them captioned "Image source: …" (reproduced from papers, ~83%). Static. — [lilianweng.github.io](https://lilianweng.github.io/posts/2023-01-10-inference-optimization/)
- **Sebastian Raschka, "The Big LLM Architecture Comparison" (2025-07-19, updated 2026-04-02).** ~50+ static figures. Side-by-side architecture pairs (e.g. Llama 3 vs. OLMo 2, gpt-oss vs. Qwen3, Qwen3 vs. MiniMax-M2), with differences called out in captions. — [Ahead of AI](https://magazine.sebastianraschka.com/p/the-big-llm-architecture-comparison)

### Inferences
- **Calculators.** The highest-leverage interactive pattern for systems topics is a small calculator tied to a formula the text has just derived. Examples: the Playbook's treemap with Llama presets, and the scaling book's context-length and FSDP/TP sliders. Readers can set real model sizes and see which term dominates. Neither book tries to simulate the whole system.
- **Live models.** Full live-model simulation (Transformer Explainer, LLM Visualization) is used for *model structure*, not for *systems behavior*. No explainer I found simulates a serving engine or a training cluster interactively. Animations of those exist only as GIFs (vLLM, scaling book, Playbook).
- **Guided steps.** bbycroft's "text chunk → [Spacebar] → action" rule is the closest analogue to a narrated animation with chapters. Its commentary strings with inline links to highlighted scene objects can be copied almost directly.

### Gaps
- I could not open the LLM Visualization page itself in a browser here; the server returns only a Next.js shell. Its behavior is described from its source code, the author's own text in the repo, and Hacker News comments.
- I did not open each Plotly iframe in the Playbook or the scaling book. I confirmed they are Plotly with sliders from captions and source, not by using them.
- "Visualizing 6D Mesh Parallelism" (main-horse.github.io) came up in search as a walk-through of collectives on a 2⁶ mesh, but the URL now returns 404. I could not verify its design ([search hit](https://main-horse.github.io/posts/visualizing-6d)).
- I found no widely cited *animated* FlashAttention explainer. Write-ups mostly reuse the paper's Figure 1. A Plotly-based Hugging Face Space ("flash-attention-explorer") claims to animate tiling and online softmax, but it was sleeping and unverified ([HF Space source](https://huggingface.co/spaces/atharv6f/flash-attention-explorer/blob/main/src/visualizer.py)).

---

## Q2. How they keep a dense system legible: scale, layout, linked views, progressive disclosure, consistent color, small multiples

### Takeaway
The recurring tools:
1. **One fixed color per kind of data across the whole work.** Weights vs. activations; Q/K/attention; compute/memory/scheduling units; new/hit/evicted cache nodes.
2. **Show one unit at a time, keep the context dimmed.** One block or head (Transformer Explainer), one walkthrough phase with the camera moved to it (LLM Visualization).
3. **Draw scale honestly.** Real tensor sizes in 3D (bbycroft), treemap area for memory (Playbook), bars scaled by dimensionality (Transformer Explainer).
4. **Small multiples for state changing over time.** SGLang's nine-step tree; the scaling book's and Playbook's per-strategy memory plots.
5. **Compact notation or analogy in place of pixels.** The scaling book's `A[I_X, J_Y]`; Horace He's factory.

### Cited Findings
- **Consistent color, LLM Visualization.** "Blue cells are weights/parameters, green cells are intermediate values". The walkthrough also defines a `DimStyle` color per dimension (T, C, token index) used both in the commentary text and in the 3D scene. — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt); [Walkthrough02_Embedding.tsx](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough02_Embedding.tsx)
- **Consistent color, Transformer Explainer.** Token embeddings are grayscale ("untransformed"). "Q is blue and K is red", and attention scores are purple, the mix of the two. The MLP uses one blue gradient rather than a new semantic color. Auxiliary ops (layer norm, dropout, activations) are dots; residuals are lines. — [paper](https://arxiv.org/html/2408.04619)
- **Consistent color, GPU Glossary hardware.** The SM diagram caption reads: "GPU cores appear in green, other compute units in pink, scheduling units in orange, and memory in blue. Modified from NVIDIA's H100 white paper". Diagrams are embedded as `themed-image://…svg`, which I infer swaps per theme. — [gpu-glossary source, streaming-multiprocessor.md](https://github.com/modal-labs/gpu-glossary)
- **Consistent color, cache state.** SGLang's radix tree uses green = new, blue = accessed and cached, red = evicted, over nine snapshots. — [LMSYS blog](https://lmsys.org/blog/2024-01-17-sglang/)
- **Consistent color, Gordić.** Blue = memory/data movement, red = compute. — [Gordić matmul](https://www.aleksagordic.com/blog/matmul)
- **Consistent color, PyTorch Memory Profiler.** Gradients blue, optimizer state yellow, across all its timelines. — [PyTorch blog](https://pytorch.org/blog/understanding-gpu-memory-1/)
- **Progressive disclosure, Transformer Explainer.** A magnifying glass expands a component while "surrounding areas fade out", keeping the high-level flow visible. Only one block and one head are shown at a time; block transitions "fold the current block and unfold the next". — [paper](https://arxiv.org/html/2408.04619)
- **Progressive disclosure, LLM Visualization.** Each phase sets `dimHighlightBlocks` (only the blocks under discussion stay at full strength) and a starting camera. Text arrives in chunks gated by Spacebar. — [Walkthrough02_Embedding.tsx](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough02_Embedding.tsx); [Walkthrough.ts](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough.ts)
- **Linked views.**
  - Transformer Explainer: hovering an output highlights its contributing inputs.
  - mm: guides, spotlight and lens; a result face shared between parent and child cube.
  - LLM Visualization: commentary words are links that highlight 3D blocks.
  — [TE paper](https://arxiv.org/html/2408.04619); [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/); [Walkthrough02_Embedding.tsx](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough02_Embedding.tsx)
- **Scale as content.** bbycroft added GPT-2 and GPT-3 "render-only" so that "the sheer scale of these things becomes apparent". On Hacker News, a reader (abrookewood) remarked "GPT-3 is a monster compared to nano-gpt". — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt); [HN Dec 2023](https://news.ycombinator.com/item?id=38505211)
- **Reader criticism of scale without context.** The most common complaint on HN was unexplained numbers ("why 48 embedding elements"). Another reader (physPop) preferred code to "an inscrutable 3d rendering". The author admitted the navigation was "really broken". — [HN Dec 2023](https://news.ycombinator.com/item?id=38505211)
- **Notation as a legibility device.** The scaling book's named-axis sharding:
  - `A[I_X, J_Y]` shards I along mesh axis X and J along Y;
  - `A[I_XY, J]` flattens two mesh axes;
  - `A[I_X, J_X]` is "nonsensical, forbidden", because a mesh axis once used is "spent";
  - contraction is written `A ·_D B`, and shapes as `bf16[B, D]`.
  — [Sharding chapter](https://jax-ml.github.io/scaling-book/sharding/); [Roofline chapter](https://jax-ml.github.io/scaling-book/roofline/)
- **Region coloring.** The scaling book colors roofline regions red / yellow / green by which bandwidth limits them, so the "is this memory-bound?" judgment is read off the color. — [Roofline chapter](https://jax-ml.github.io/scaling-book/roofline/)
- **Analogy as a legibility device.**
  - Horace He's factory/warehouse/trucks maps compute, bandwidth and overhead onto three bottleneck regimes, with fusion as the remedy for the memory-bound one. — [brrr_intro](https://horace.io/brrr_intro.html)
  - The Playbook's bucketing analogy: "packing items into boxes before shipping them". — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Small multiples and side-by-side comparisons.**
  - Playbook: one memory-usage plot per parallelism strategy (DP, ZeRO-3, TP, TP+SP, CP, PP) and per-strategy "5D in a nutshell" SVGs (`5d_nutshell_tp_sp`, `5d_nutshell_cp`, `5d_nutshell_ep`). — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
  - Raschka: side-by-side architecture pairs. — [Raschka](https://magazine.sebastianraschka.com/p/the-big-llm-architecture-comparison)
- **Dense reference with hyperlinks.** The GPU Glossary authors say "the documentation is fragmented, making it difficult to connect concepts at different levels of the stack". Every term links to its neighbors (SM → threads → SASS → nvcc). — [gpu-glossary README](https://github.com/modal-labs/gpu-glossary)

### Inferences
- **One semantic color per data class.** The strongest legibility habit shared by the best tools is a single color per class (weights vs. activations; KV blocks per request; compute vs. comm), applied in both the picture and the prose. bbycroft and Transformer Explainer color words in the text the same as objects in the scene.
- **Scale needs a numeric anchor.** bbycroft's HN feedback suggests that showing true scale without labeling *why* a dimension has its size confuses readers. Every big block needs a dimension label and a one-line reason.
- **Notation scales better than pictures.** The scaling book's sharding notation lets a short explainer handle many mesh layouts without drawing each one. An explainer could show the picture once, then switch to the notation.

### Gaps
- None of the sources state an explicit design guideline or style guide (e.g. a documented palette) except the Transformer Explainer paper.

---

## Q3. How they show time (timelines, profiler-like traces, animation) and memory (stacked bars, address maps)

### Takeaway
- **Time.** Shown mainly as Gantt-like lanes in static SVGs: compute lane vs. communication lane for DP/ZeRO/TP/CP overlap, and GPUs × micro-batches for pipeline schedules (Playbook). Real profiler screenshots or interactive traces sit beside them (Playbook trace screenshots; PyTorch memory timeline). Collectives and batching are shown as looping GIFs (scaling book, Playbook, vLLM). Scrubbable time appears only in LLM Visualization's walkthrough.
- **Memory.** Shown as area or stacked quantities: the Playbook's treemap and per-strategy Plotly bars, and the scaling book's decode-time breakdown. Memory over time is a stacked allocation timeline (PyTorch snapshot, Playbook memory profile). Address-level layout appears only as block diagrams (vLLM's non-contiguous KV blocks), not as a true address map.

### Cited Findings
- **Playbook overlap timelines.** The DP overlap SVGs (`dp_overlap1/2/3`), ZeRO overlap (`dp_zero1/2/3_overlap`, plus `dp_zero3_fwd`/`bwd`), TP (`tp_overlap`, `tp_sp_overlap`) and CP (`cp_overlap_allgather`, `cp_overlap_all2all`) contrast sequential compute→communication with overlapped schedules. The text: "such sequential steps of computation followed by communication are A BIG NO-NO because we don't want our GPUs to stay idle". On TP: "In the forward pass of each decoder layer, we hit a synchronization point with the all-reduce operation that cannot be overlapped". — [Playbook source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Playbook pipeline schedules.** Static SVG/PNG Gantt charts: `pp_afab`, `pp_1f1b`, `pp_1f1b_interleaved`, `pp_zerobubble_ppschedule`, `pp_zerobubble_dualpipe`, `pp_llama3.1_schedule`. There is also an interactive `pp_bubblesize` Plotly chart for p=8 across m and v, where "m=1, v=1 corresponds to naive pipeline parallelism". The text points out that 1F1B keeps the bubble size but stores activations for only *p* micro-batches instead of *m*. — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Playbook real traces.** An annotated PyTorch profiler trace (`profile_trace_annotated.png`) shows "CPU threads launching kernels asynchronously on the GPU" and "Multiple CUDA streams handling compute and communication in parallel". The appendix has `a1_profile_trace.png` and an Nsight Compute screenshot (`a1_ncu.png`). — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Communication-cost arithmetic next to the pictures.** For example, ZeRO-3 needs "2·num_layers − 1 additional all-gathers" for a total of 3Ψ communication vs. 2Ψ for ZeRO-2. Ring all-reduce moves 2(N−1)·K/N per GPU. — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Scaling book animation of overlap.** `ag_matmul.gif`: "how a single sharded matrix-vector product can be overlapped with the resulting AllReduce". A GPU-chapter GIF caption: "bandwidth-optimal 1D ring AllGather algorithm. For B bytes, this sends B / X bytes over the top-level switches X - 1 times." — [scaling-book repo](https://github.com/jax-ml/scaling-book)
- **Scaling book time decomposition.** A Plotly chart of decode step time vs. batch size, "split into parameter loading, KV cache loading, and FLOPs. The total is the KV loading time plus whichever of parameter loading or FLOPs is larger", with a context-length slider. — [applied-inference.md](https://github.com/jax-ml/scaling-book)
- **Memory over time, PyTorch Memory Snapshot.** Stacked per-allocation bands over time (y = MB). The forward pass shows as a rise and the backward pass as a fall. "Tiny spikes" are revealed on hover to be conv workspace buffers. A leak (gradients not freed) appears as a second iteration using far more memory. Readers inspect the stack trace on hover. — [PyTorch blog](https://pytorch.org/blog/understanding-gpu-memory-1/)
- **Memory over time, Playbook.** A hoverable memory-profile SVG built from a PyTorch-profiler trace, with an explanation of why "the first step looks very different from the subsequent ones" (optimizer state allocated lazily). — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Memory as composition.**
  - Playbook calculator: d3 treemap (area = bytes) of activation memory vs. params/grads/optimizer. — [main.bundle.js](https://nanotron-ultrascale-playbook.static.hf.space/main.bundle.js)
  - Playbook ZeRO: a static figure of the 2Ψ + 2Ψ + 12Ψ (bf16 params, grads, fp32 Adam states) split, sharded by N_d per ZeRO stage. — [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Memory as blocks (paging).** vLLM animations show KV blocks that "do not need to be contiguous in memory space", a block table mapping logical to physical blocks, and copy-on-write sharing for parallel samples. — [vLLM blog](https://vllm.ai/blog/2023-06-20-vllm)
- **Cache state over time as small multiples.** SGLang draws nine tree snapshots with LRU eviction in red. — [LMSYS blog](https://lmsys.org/blog/2024-01-17-sglang/)
- **Scrubbable time in a 3D model.** LLM Visualization keeps a phase plus time per walkthrough step (`wt.time`, `speed`). Animations are scheduled with `afterTime` offsets, so the "time" is the step of a computation, not wall-clock. The source tree also has a `PhaseTimeline.tsx` component. — [Walkthrough.ts](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough.ts); [src/llm folder](https://github.com/bbycroft/llm-viz/tree/main/src/llm)
- **Time inside a matmul.** mm animates the order of the inner loop (row-major dot products, mat-vec, vec-mat, outer-product sums) as a plane or vector sweeping through the cube. Summed outer products show "rank accumulate in the result". — [PyTorch blog](https://pytorch.org/blog/inside-the-matrix/)
- **Kernel pipelines without a time axis.** Gordić draws producer/consumer warp-groups and circular buffers as block diagrams. His post "does not include a time-axis timeline" (per the fetch). — [Gordić matmul](https://www.aleksagordic.com/blog/matmul)

### Inferences
- **Lanes are the convention.** The Playbook's two-lane (compute stream / comm stream) SVGs are the common form for critical-path and overlap explanations. Animating them (a playhead moving along the lanes, with the exposed communication highlighted) is an obvious step none of the sources take.
- **No true address map.** For allocator fragmentation, the PyTorch snapshot's "stacked bands over time" is the reference visual, but none of the explainers draws a 1D address axis with holes. That would have to be designed fresh, perhaps combining vLLM's block grid with the snapshot's time axis.

### Gaps
- I did not verify whether pytorch.org/memory_viz offers an allocator-segment/address view in addition to the timeline; the blog shows only the timeline. Its implementation stack is not stated in the blog.
- I could not see the exact colors used in the Playbook's overlap SVGs without rendering them.

---

## Q4. Which explainers show quantization (weights, activations, KV cache) and how

### Takeaway
- **Grootendorst** is the main visual treatment of quantization: static diagrams of bit layouts, range mapping, clipping, calibration, GPTQ, GGUF super/sub-blocks and BitNet. It separates static weights from per-input activations but does not cover KV-cache quantization.
- **The scaling book** treats quantization numerically, in worked problems and a slider plot: int8 weights halve the critical batch size, and int8 KV bytes per token are computed.
- **The Playbook** covers *training* precision (mixed precision, FP8).
- None of the explainers I found draws a single model diagram marking which tensors (weights / activations / KV) are in which format. That is an open space.

### Cited Findings
- **Grootendorst's figures.**
  - IEEE-754 sign/exponent/fraction bit-width diagrams;
  - symmetric vs. asymmetric range mapping (example range about [−7.59, 10.8]);
  - an outlier vector and clipping to [−5, 5];
  - separate figures for static weights/biases vs. activations that change per input;
  - dynamic vs. static activation quantization;
  - fake quantization in QAT and wide vs. narrow minima;
  - GPTQ inverse-Hessian error redistribution;
  - GGUF super and sub-blocks with scales;
  - BitNet absmean ternary weights.
  The KV cache is not mentioned. — [Visual Guide to Quantization](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization)
- **Scaling book, effect on the roofline.** "If we quantize our weights to int8 or fp8, B_crit decreases by 2x"; if int8 parameters are computed in bf16, the critical batch size changes differently. — [Inference chapter source](https://github.com/jax-ml/scaling-book) ([chapter](https://jax-ml.github.io/scaling-book/inference/))
- **Scaling book, quantization as a lever.** "By quantizing the parameters and KV cache (e.g. to int8, int4, fp8 etc.), we can save on memory bandwidth on both". — [Inference chapter](https://jax-ml.github.io/scaling-book/inference/)
- **Scaling book, worked problems.** "KV caches are 2·L·K·H per token in int8, which is 2 * 64 * 8 * 256 = 262kB per token". For 128k sequences that is "33.5GB per batch entry". A "Pop Quiz" asks for step time with int8 weights, bf16 FLOPs and 100 kB/token KV. — [Inference chapter](https://jax-ml.github.io/scaling-book/inference/)
- **Scaling book, slider plot.** The Pareto plot uses "int8 weights, 16-way tensor parallelism" with a context-length slider; curves stop where the KV cache no longer fits. — [applied-inference source](https://github.com/jax-ml/scaling-book)
- **Ultra-Scale Playbook.** Figures `mixedprecision.png`, `mixedprecision_2.png`, `sign-mantissa-exponent.svg`, `fp8_diagram.png`, and an interactive Plotly `fp8_training_loss_curves.html`. The memory calculator has a "Mixed Precision" checkbox. — [Playbook source](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
- **Lilian Weng.** Quantization figures (OPT outliers, LLM.int8 mixed-precision decomposition, granularity, SmoothQuant moving difficulty from activations to weights) are mostly reproduced from papers. The KV cache appears only in text. — [Weng](https://lilianweng.github.io/posts/2023-01-10-inference-optimization/)
- **Hugging Face, "KV Cache Quantization" (2024-05-16).** No diagram of per-channel vs. per-token or of the residual full-precision window. Only static plots: perplexity of fp16 vs. int4/int2, memory vs. max new tokens, memory vs. batch size, latency vs. batch size. — [HF blog](https://huggingface.co/blog/kv-cache-quantization)
- **LLM Visualization's two-class coloring.** Blue for weights and green for intermediate values is a ready-made base for "which parts are quantized", but bbycroft does not show precision. — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt)

### Inferences
- **A single "dtype map" diagram is missing.** A transformer block with weights, activations and KV cache colored by storage format, with a toggle per scheme (W8A16, W8A8, FP8 KV, etc.) and live bytes/bandwidth totals, appears not to exist among the well-known explainers. It would combine Grootendorst's bit/range diagrams with the scaling book's B_crit and KV-bytes arithmetic.
- **Quantization is mostly explained as a range-mapping picture.** Systems effects (bandwidth, critical batch, KV capacity) are explained numerically in prose rather than drawn.

### Gaps
- I did not find an explainer with an interactive bit-layout or format comparator for FP8 E4M3/E5M2, MXFP4 or NVFP4. One may exist outside the sources searched.
- Transformer Explainer and LLM Visualization do not appear to show numeric precision, but I did not exhaustively check their UI.

---

## Q5. What each explainer is built with, and whether the source is available

### Takeaway
- **Custom web apps.** The interactive model explainers are custom: Svelte + D3 + ONNX Runtime Web (Transformer Explainer); Next.js/React + raw WebGL2 + Odin→WASM (LLM Visualization); vanilla JS + three.js + lil-gui (mm).
- **Long-form books.** These use publishing templates (the Distill template on a static HF Space; al-folio Jekyll with the Distill template on GitHub Pages) with Plotly iframes, a few d3 widgets and GIFs.
- **Reference site.** The GPU Glossary is markdown in a public repo, rendered by SvelteKit.
- **Licenses.** Most sources are MIT-licensed on GitHub.

### Cited Findings
- **Ultra-Scale Playbook.**
  - Stack: Distill template (`distill.bundle.js`), a webpack `main.bundle.js` with d3-hierarchy/treemap for the memory widget, Plotly 3.0.0 (Plotly 2.32.0 inside some iframes), KaTeX, and emgithub code embeds.
  - Hosting: a static HF Space. Source files are in the Space repo, plus a PDF and audio.
  - The `banner.html` asset also references d3.
  — [page source](https://nanotron-ultrascale-playbook.static.hf.space/index.html); [Space files API](https://huggingface.co/api/spaces/nanotron/ultrascale-playbook)
- **Scaling book.**
  - "Powered by Jekyll with al-folio theme… Hosted by GitHub Pages". The repo also vendors the distillpub template JS (`assets/js/distillpub/template.v2.js`).
  - Interactive plots are Plotly HTML in `assets/plotly/`; matplotlib code for figures is printed inline.
  - Repo `jax-ml/scaling-book`: MIT, ~1.56k stars, last push 2026-12-14 (actively edited).
  — [Roofline page](https://jax-ml.github.io/scaling-book/roofline/); [repo](https://github.com/jax-ml/scaling-book)
- **LLM Visualization.**
  - "took me about 200 hours * written in Typescript with next.js, react for anything DOM related * all the 3D stuff is written directly against WEBGL2 * GPT algo itself run in WASM, written in Odin".
  - Logic runs in a requestAnimationFrame loop (~5 ms of JS per frame); ~50 block definitions are regenerated every frame.
  - Repo `bbycroft/llm-viz`: MIT, ~5.6k stars; languages are TypeScript and Odin. Dependencies are only next, react, d3-color, clsx and fontawesome.
  — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt); [repo](https://github.com/bbycroft/llm-viz)
- **Transformer Explainer.**
  - Dependencies: `@xenova/transformers`, `onnxruntime-web`, `gsap`, `katex`. Dev dependencies: SvelteKit (static adapter), `d3`, `d3-sankey`, Tailwind, flowbite-svelte.
  - The paper states Svelte + D3 frontend. GPT-2 is converted from PyTorch to ONNX and run with ONNX Runtime Web; model files are chunked for parallel download and cached in IndexedDB.
  - MIT, ~9.3k stars.
  - Reach: more than 490,000 users in 200+ countries. In a preliminary study, 74% of 145 participants preferred it over a static blog; a 90-participant between-subjects study followed.
  — [repo](https://github.com/poloclub/transformer-explainer); [paper](https://arxiv.org/html/2408.04619)
- **CNN Explainer.** Repo languages are JavaScript and Svelte (plus Python for model training). MIT, ~9.2k stars. — [repo](https://github.com/poloclub/cnn-explainer)
- **mm.** Plain JavaScript with `lib/three.module.js`, `lil-gui.js` and `es-module-shims.js`, served from GitHub Pages. Repo `bhosmer/mm`: MIT. — [repo](https://github.com/bhosmer/mm); [tool](https://bhosmer.github.io/mm/)
- **GPU Glossary.**
  - The site is built with SvelteKit (`/_app/immutable/` asset paths); this is inferred from the asset paths.
  - Content is markdown in `modal-labs/gpu-glossary`: text under CC BY 4.0, code under MIT. A community Simplified-Chinese translation exists.
  — [GPU Glossary](https://modal.com/gpu-glossary); [repo](https://github.com/modal-labs/gpu-glossary)
- **Horace He.** A static HTML essay with PNG/WebP images. One inline SVG was drawn in the Concepts iOS sketching app. — [brrr_intro source](https://horace.io/brrr_intro.html)
- **PyTorch memory viz.** A hosted web tool (drag and drop, client-side). It can also render a standalone HTML via `python torch/cuda/_memory_viz.py trace_plot snapshot.pickle -o snapshot.html`. — [PyTorch blog](https://pytorch.org/blog/understanding-gpu-memory-1/)
- **Static essays.** vLLM, SGLang, Gordić, Grootendorst, Weng and Raschka use static images or GIFs. Grootendorst does not name his figure tool; Gordić does not name his either. — [Grootendorst](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization); [Gordić](https://www.aleksagordic.com/blog/matmul)
- **Reception of LLM Visualization.**
  - Author: "200k site visits, 1M X views, #1 on HN for a day or so". — [twitter_thread.txt](https://github.com/bbycroft/llm-viz/blob/main/src/llm/twitter_thread.txt)
  - HN threads in Dec 2023 (reported at 1,592 points) and Sept 2025 (reported at 640 points). The point counts come from search-result snippets and were not seen on the pages. — [HN 2023](https://news.ycombinator.com/item?id=38505211); [HN 2025](https://news.ycombinator.com/item?id=45130260)
  - Reader quote: "the 3D model is a spectacular pedagogic device" (gryfft). Complaints: WebGL2 errors and "Wish it were mobile friendly". — [HN 2023](https://news.ycombinator.com/item?id=38505211)

### Inferences
- **Two-layer build.** The common pattern for long-form systems explainers is a static article template plus embedded self-contained HTML figures (Plotly iframes), plus one or two hand-coded D3 widgets. This is cheap to author and suits a site of short episodes plus "lab" pages.
- **When to go custom.** Raw WebGL (bbycroft) or three.js (mm) pays off only for genuinely 3D structure (matmul cubes, whole-model scale). bbycroft reports about 200 hours and mobile/WebGL2 problems.
- **Live models in the browser.** ONNX Runtime Web with chunked, IndexedDB-cached weights (Transformer Explainer) is a proven way to run a real small model client-side. A systems "lab" could do the same with a tiny model to measure real KV sizes or quantization error.

### Gaps
- CNN Explainer's in-browser inference library is not confirmed from what I read; the README lines I checked did not name it.
- Modal's figure-authoring tool for the glossary SVGs is not stated.

---

## Which techniques suit which Infra 201 topics

### Takeaway
Borrow these:
- **Formula-backed calculators with presets and a treemap or stacked output** (Playbook, scaling book) for every sizing question.
- **Compute-lane / comm-lane timelines** (Playbook) for critical path and overlap.
- **Looping collective GIFs on a small device ring** (scaling book, Playbook) for communication.
- **Block grids with a block table** (vLLM) and **small-multiple state snapshots with new/hit/evicted colors** (SGLang) for cache management.
- **Allocation-over-time timelines with hover detail** (PyTorch memory snapshot) for memory peak and fragmentation.
- **Roofline with colored regions and two bandwidth lines** (scaling book) for kernel and precision break-even.
- **bbycroft-style "text chunk → pause → camera/animation"** sequencing, plus **Transformer Explainer-style expand-in-place with context dimmed**, for narrated episodes.

### Cited Findings
- Technique sources, all cited above:
  - treemap memory calculator: [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
  - slider plots for context length, FSDP/TP split and decode-time breakdown: [scaling book](https://github.com/jax-ml/scaling-book)
  - overlap timelines and pipeline schedules: [Playbook](https://nanotron-ultrascale-playbook.static.hf.space/index.html)
  - PagedAttention block-table animations: [vLLM](https://vllm.ai/blog/2023-06-20-vllm)
  - radix-tree small multiples: [SGLang](https://lmsys.org/blog/2024-01-17-sglang/)
  - memory snapshot timeline: [PyTorch](https://pytorch.org/blog/understanding-gpu-memory-1/)
  - roofline regions: [scaling book](https://jax-ml.github.io/scaling-book/roofline/)
  - factory analogy, fusion figure and overhead flamegraph: [Horace He](https://horace.io/brrr_intro.html)
  - 3D matmul with block partitioning: [mm](https://pytorch.org/blog/inside-the-matrix/)
  - consistent hardware colors: [GPU Glossary](https://github.com/modal-labs/gpu-glossary)
  - walkthrough sequencing: [llm-viz](https://github.com/bbycroft/llm-viz/blob/main/src/llm/walkthrough/Walkthrough02_Embedding.tsx)
  - expand-in-place: [Transformer Explainer](https://arxiv.org/html/2408.04619)
  - quantization range and bit diagrams: [Grootendorst](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-quantization)
  - MoE routing and capacity figures: [Grootendorst MoE](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-mixture-of-experts)

### Inferences (topic → techniques)

**Serving**
- **KV cache size.**
  - A Playbook-style calculator: sliders for layers, KV heads, head dim, dtype, context and batch, plus Llama/Qwen presets.
  - A treemap or stacked bar of weights vs. KV.
  - A scaling-book worked problem (2·L·K·H bytes per token; "does batch B at 128k fit?") with a fold-out answer.
  - Color KV one fixed hue site-wide.
- **Paged KV allocation.**
  - vLLM-style animation: logical blocks of each request on the left, a block table in the middle, a physical block pool on the right, one color per request.
  - Show the waste only in each request's last block, and contrast it with a contiguous-reservation version (60–80% waste vs. under 4%).
  - In the lab, let the reader add/finish requests and watch the pool.
- **Prefix caching.**
  - SGLang-style small multiples of a radix tree or block-hash table across N requests, using the green new / blue hit / red evicted convention.
  - A lab with a cache-size slider showing the hit rate.
- **Batching and token budgets.**
  - The scaling book's continuous-batching GIF idea, plus Gordić's flattened "super-sequence" forward pass.
  - A Gantt-like lane per sequence (prefill chunks vs. decode tokens in different colors) under a fixed token budget per step.
- **Inference latency.**
  - The scaling book's decode-step breakdown (parameter load, KV load, FLOPs) as a stacked chart vs. batch size, with a context slider.
  - A roofline marker that moves from memory-bound to compute-bound as batch grows.
- **Quantization: which parts to quantize.**
  - A transformer-block "dtype map" (weights / activations / KV colored by format), toggled per scheme, with live bytes and bandwidth totals. This fills the gap noted in Q4.
  - Grootendorst-style range-mapping and outlier/clipping panels for the numeric side.
- **FP8 KV for prefill.**
  - A roofline with two operating points (bf16 vs. FP8 KV) and the attention arithmetic intensity, plus the "B_crit halves" style argument.
  - A side-by-side small multiple of prefill vs. decode.
- **Linear attention state.**
  - A bbycroft-style scale comparison: a growing KV block per token vs. a fixed-size recurrent state block, drawn to true relative size as context grows (scrub context length).

**Training**
- **Memory peak.**
  - A PyTorch-snapshot-style stacked allocation timeline over one or two iterations (forward rise, backward fall, optimizer state appearing after step 1), with hover labels.
  - A Playbook-style calculator for the theoretical peak.
- **Allocator fragmentation.**
  - A 1D address-axis map (no direct precedent found) animated over time, with free holes highlighted, next to the snapshot-style timeline. Borrow vLLM's block grid for the "pages vs. contiguous" contrast.
- **Frozen backward.**
  - Two small multiples of the same memory timeline (full backward vs. frozen layers): missing gradient and optimizer bands, activations freed earlier.
  - bbycroft-style blue (weights) / green (activations) cells with frozen weights greyed.
- **Finetune parity.**
  - Side-by-side small multiples of two runs (loss curves and per-tensor difference heatmaps), with mm's blue/red diverging value coloring for differences.

**Parallelism and communication**
- **Critical path.**
  - Playbook-style compute-lane vs. comm-lane SVG timelines, animated with a playhead, with the exposed (non-overlapped) segment highlighted as the critical path.
  - A slider for bucket size, or a TP/FSDP split as in the scaling book's training plot.
- **Sharded initialization.**
  - The scaling book's `A[I_X, J_Y]` notation, plus a small device grid where each device's shard lights up during materialization.
  - An all-gather GIF only if a gather is involved.
- **MoE dispatch.**
  - Grootendorst-style token → router → expert paths with capacity overflow.
  - Extend to an all-to-all GIF across devices (the scaling book has `all-to-all.gif`), since Grootendorst does not draw expert parallelism.
- **Ulysses vs. Ring sequence parallelism.**
  - Paired small multiples: Ulysses as an all-to-all head↔sequence reshard; Ring as the Playbook's ring-attention GIF of K/V chunks rotating around a ring of GPUs.
  - Follow with the Playbook's all-gather vs. all-to-all (ring) memory/communication trade-off text and a comm-lane timeline for each.

**Kernels and numerics**
- **Softmax kernels.**
  - A tile-by-tile animation of online softmax (running max/sum rescale), following the FlashAttention tiling idea (no strong existing animation found).
  - Horace He's "round trips to global memory" figure for naive vs. fused.
- **Fusion vs. CUDA graph replay.**
  - Horace He's three-regime framing (compute / bandwidth / overhead) and the flamegraph-with-one-tiny-compute-box image for launch overhead.
  - A timeline lane comparing many kernel launches vs. one graph replay.
- **Low-precision break-even.**
  - The scaling book's roofline with red/yellow/green regions and multiple peak-FLOPs ceilings (bf16 vs. fp8/int8), plus a batch or intensity slider showing where the faster format starts to pay off.
- **Porting kernels.**
  - GPU-Glossary-style consistent hardware coloring (cores green, scheduling orange, memory blue).
  - Gordić-style producer/consumer pipeline block diagrams. Add a time axis, which he lacks.
  - mm-style 3D block partitioning to show the tile shape.

**Checkpoints and recovery**
- No direct precedent found among these explainers.
- Suggested: a timeline of training steps with checkpoint markers and a failure point, showing lost work vs. checkpoint interval (a calculator slider), plus a sharded-save small multiple reusing the sharding notation.

**Across episodes**
- Fix one site-wide palette per data class (weights, activations, gradients, optimizer state, KV, communication, idle), following the Transformer Explainer and GPU Glossary.
- Use bbycroft's "paragraph → pause → action" rhythm and expand-in-place with context dimmed for narration.
- Keep labs as small formula-backed calculators with model presets and shareable URL state (mm).
- Attach worked problems with fold-out answers (scaling book).

### Gaps
- None of the explainers I found visualizes checkpointing/recovery, allocator fragmentation as an address map, CUDA-graph replay, or an explicit per-tensor quantization map. Those episodes would need original designs.
- I did not find authors' talks or write-ups about how the Ultra-Scale Playbook or scaling book figures were drawn (tooling for the SVG timelines is not stated).

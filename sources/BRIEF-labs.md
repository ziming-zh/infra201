# Brief: turn an episode's experiment into a live simulation

Every episode with an experiment used to ship a small calculator (`sources/<slug>/experiment.js`, built by
`scripts/production_labs.py`). The author's verdict was that they're useless and oversimplified: a reader who
hasn't watched the episode doesn't know what to do with them, and the answer is one formula away. They're being
replaced by live simulations like `episodes/kv-cache-size/interactive.html` (source: `sources/kv-cache-size/lab.js`),
which the author approved as "exactly the direction". What makes it work:

- **The whole job, moving.** The top canvas is the chapter's map (the same stages as the episode's opening), with
  the work items (requests, batches, steps, shards, checkpoints, jobs) flowing through it as dots. Every stage shows
  something: a count, a gauge, a short live number. The episode's own stage is lit, and the stage that is the
  bottleneck right now turns red.
- **A close-up of the episode's stage, drawn live**: a memory grid, a timeline of streams, a tile grid, a queue.
  It shows the mechanism the episode explains, at a scale where you can see it work.
- **A record over time.** One curve says whether the system keeps up (tokens per second, step time, goodput,
  recovery progress), against a dashed target or demand line, with a second series on the right axis when it
  helps. Every change the reader makes is marked on the curve, and so is every change of state.
- **Changes continue the run.** Nothing restarts when the reader moves a control: the new setting applies from that
  moment, and if it means a redeploy or a restart in real life, the simulation shows the downtime and the recovery.
- **Real mechanisms and real numbers.** It models the process an engineer would reason about, with randomness where
  the real thing has it (arrivals, lengths, stragglers, failures), and costs from public specs (GPU datasheets,
  model configs, link bandwidths). Every assumption is stated in the fine print.
- **Questions with something to do.** 2–3 questions, each one an engineer would ask. Each starts from a preset
  that shows the problem, tells the reader what to change mid-run and what to watch on the curve, and has an answer
  that explains the mechanism with the numbers on screen and ends on what to apply.

**First, check that a live simulation is the right format.** It fits a question about capacity, throughput,
latency, cost or recovery, where the reader learns by watching a system run and changing it. A question about
finding what went wrong (a loss spike, an out-of-memory error with memory free, a wrong answer, a mismatch between
two runs) is a debugging question, and it gets the dashboards format instead (`sources/BRIEF-dash.md`). The
author judged a live dashboard on a debugging question "busy, and not how people debug".

Read `sources/kv-cache-size/lab.js` in full before you start. It's the reference for everything below.

## What you may touch

- Write only `sources/<slug>/lab.js` for the slugs you were given. Build with `python3 scripts/lab.py <slug>`, which
  writes `episodes/<slug>/interactive.html` and `zh/interactive.html`.
- Don't edit `templates/*`, `scripts/*`, `episodes.json`, `sources/topics/*`, the episode's `story.js`, other slugs,
  or anything in git. Don't delete `experiment.js` (that's done at the end). Don't use the browser: the pane is
  shared, and the author's session reviews every page visually.
- If you need something the page runtime (`templates/lab-kit.js`) doesn't offer, don't work around it with DOM
  code: say what you needed in your report.

## Read first, for each slug

1. `sources/<slug>/story.js`: the question the episode answers, its answer, and the numbers it uses. The
   simulation must let the reader see that answer happen.
2. `sources/<slug>/experiment.js`: what the old calculator let readers try. Its English may already follow the new
   style; reuse wording that fits.
3. `sources/topics/<topic>.json` (the topic is in `episodes.json`): `map.nodes` (ids and labels of the stages your
   flow draws), and this episode's chapter entry: `where.nodes` (the lit stages), `where.steps`, `takeaway`.
4. `templates/lab-kit.js` (what the page does with `LAB`) and `templates/lab-pure.js` (the helpers you can use).
5. `plugin/skills/infra201/references/english.md`: how the English is written.

## The contract

`lab.js` is plain JavaScript with no DOM. It runs after `templates/lab-pure.js`, which gives you `ZH`,
`L(en, zh)`, `GB` `GiB` `MiB` `KiB`, `makeRng(seed)` (a seeded `() => [0,1)`), `expo(R, rate)`, `clamp`,
`pct(array, q)`, `fmtB` (bytes), `fmtT` (seconds → µs…h), `fmtN` (1.2k, 3.4M), `fmtClock`. `MAP` (the chapter's
nodes, `[{id, label}]`) and `HERE` (the lit node ids) are globals too. It must define `const LAB = {…}` with:

| field | what it is |
|---|---|
| `makeSim(p)` | returns `{ get t(), advance(sec), set(p, id), view() }`. `p` holds every control's value plus `seed` and `speed`. All randomness comes from `makeRng(p.seed)`. |
| `advance(sec)` | moves simulated time forward by `sec`. Keep a goal clock (`S.goal += sec`, then step until `S.t >= S.goal`) so that an event that overshoots one frame is paid back in the next and simulated time follows the wall clock. Cap the events per call. At the fastest speed one frame must cost under 8 ms (`lab_check.py` measures it). |
| `set(p, id)` | the reader changed control `id`; `p` is the new full set. Apply it from now on, without restarting. Decide per control what it means in real life: a new arrival rate only affects new arrivals; a new model or GPU means a redeploy with downtime. |
| `view()` | an object with whatever the functions below read. Compute windowed rates here (throughput over the last few seconds, a queue trend over the last minute). |
| `lede` | 2–4 sentences: what the reader is deciding, what runs on the page, that every change is marked on the curve. |
| `start` | the line shown before a question is picked: `<b>…</b>` and what to do. |
| `flowTitle` | upper-case caption of the top canvas, e.g. `THE WHOLE JOB · ONE INFERENCE SERVER`. |
| `enter` | the map node id where new dots appear. |
| `speed`, `speeds` | default speed and the choices (default `[1, 4, 16]`); a question can set its own `speed`. Pick them so that the interesting change happens within 10–30 seconds of wall time. |
| `settle` | seconds (or `p => seconds`) a new verdict must hold before it's marked on the curve. Long enough that noise doesn't flap. |
| `controls` | `[{ id, type: "select" \| "seg" \| "range" \| "check", label, short, value, options: [[value, label]] \| steps: [...], fmt, hint(p), heavy }]`. `short` is the noun phrase in "You set *the model* to …". `hint(p)` is the line under the control (specs, what a change triggers). `heavy` is the value to use for the timing check if the last step isn't the heaviest. 4–7 controls. |
| `questions` | 2–3 of `{ k, q, set, speed, try, ans(p, v), checks }`. `k` is a short upper-case kicker. `try` says what to change mid-run and what to watch. `ans` computes its numbers from `p`. `checks` is a chain: `[{ run, expect(v, p), says, then: { set, run, expect, says, then… } }]`. The first link runs the preset for `run` simulated seconds; each `then` changes the controls in `set` (one `set(p, id)` call each, like a reader would) and runs on. Every claim in `try` and `ans` that the curve or the numbers should show has a link. At least one `then` per question. |
| `probe(v, p)` | a small object `lab_check.py` prints beside each check, to show you why it passed or failed. |
| `flow(v, p)` | `{ nodeId: { text, count, gauge, gaugeLabel, dots } }` for any of the chapter's map node ids. `text` is centred and may have `\n`; `count` is a big number at the bottom right; `gauge` is 0..1 with an optional `gaugeLabel`; `dots` is `[[stableId, colorIndex]]`, at most 40 shown (18 on a phone), drawn from the top of the box. Give each stage one kind of content (dots, or text, or a gauge, which may carry a count: its label then sits on the left above it and the count on the right) so they don't overlap. Text that starts with two blank lines (`"\n\n…"`) lands below one row of dots. Use stable ids so a dot glides from one stage to the next; a third element, `[id, color, fromNodeId]`, makes a new dot start at that stage instead of `enter`. Give every stage of the map something. |
| `verdict(v, p)` | `{ head, text, cls: "good" \| "warn" \| "bad", hot }`. A handful of named states, `head` at most six words, `text` one sentence on why, `hot` the map node id where the bottleneck is; it turns red only while `cls` is warn or bad. Every change of `head` becomes a marker on the curve, so heads must be stable states, not numbers. |
| `metrics(v, p)` | exactly 4 `[label, value, sub]`. |
| `formula(p, v)` | the back-of-envelope that predicts what the simulation shows, lines separated by `\n`, numbers from `p`. |
| `chart` | `{ title, series: [{ key, label, color, dash, axis: "right" }], sample(v, p), span, every, min, base }`. `base` (a number or `p => number`) starts the left axis above 0, for a quantity that only moves near its top, like memory above the model state. `max` and `rightMax` (a number or `p => number`) pin an axis's top, e.g. 100 for a percentage; values outside the plot are clipped. `ticks(v, p)` returns `[[t, paletteName]]` for one-off events (a failure, a retry), drawn as small marks on the time axis without becoming states; `tickLabel` names them in the legend, or `tickLegend: [[paletteName, label], …]` gives one swatch per kind. Keep that list bounded (the last few hundred). `color` is a palette name: `blue`, `orange`, `green`, `red`, `amber`, `ink-3`. The first series is the one rate that matters; a dashed series is the target or demand; a right-axis series is the backlog or the second quantity. |
| `zoom` | `{ height, caption(p, v), note(p, v), legend: [[paletteName, label, kind]], draw(g, w, h, C, v, p, K) }`. `g` is a 2D context already scaled; `w` is 330–760 px. `C` holds the theme colors in camelCase (`C.ink`, `C.ink3`, `C.line2`, `C.fill`, `C.paper`, `C.blue`, `C.blueSoft`, `C.red`…, `C.req` = five item colors). `K` has `round(g,x,y,w,h,r)`, `clip(g,s,w)`, `lines(g,s,w)`, `col(name)`. Draw with `fillRect` and paths; it redraws every frame, so keep it under a few thousand calls. |
| `how` | 4–6 `[title, text]`: one item's path from start to finish through the stages, as the simulation runs it. The last one is "Reading the curve". |
| `fine` | the assumptions and the sources, in plain sentences, and what real systems do differently. |

## Making it right

- **Model the mechanism the episode explains, at the level an engineer would reason about it.** Discrete items
  and events, not one formula evaluated per frame. Where the real system has queues, batching, retries, eviction,
  stragglers or contention, the simulation has them too.
- **Numbers.** Hardware and model numbers come from public specs and are named in `fine` (e.g. "H100 SXM: 80 GB,
  3.35 TB/s, from NVIDIA's datasheet"). Efficiencies (fraction of peak bandwidth or compute) are stated as
  assumptions. A framework's behavior is named as that framework's choice, or kept generic. Never invent a product
  feature. If you're not sure of a spec, leave the model generic ("a 7B model in BF16") rather than guess.
- **The answer has to happen on screen.** If the episode says "X fixes Y", the preset shows Y, `try` asks the
  reader to apply X mid-run, the curve shows the change, and the check chain asserts it for three seeds.
- **Verdict states that don't flap.** Base them on trends over a window (a queue growing over the last minute,
  throughput below demand), not on one instant, and set `settle` so a marker means something.
- **Edge cases.** Every combination of controls must run without exceptions or NaN: zero throughput, an empty
  queue, a setting that can't work at all (say so in the verdict and draw it in the close-up).

## Lessons from the pilots

- **A restart or a redeploy must show as a gap on the curve.** Measure rates over a short window (the last 5–10
  simulated seconds, or the last few steps), not a long average that turns the downtime into a slow slope.
- **Plot the same quantity, in the same unit, that the metrics and the close-up show.** If it only moves near its
  top (memory above the model state, say), use `chart.base` instead of plotting a difference.
- **Flow text must fit its box.** At a desktop width a box is about 100 px, roughly 13 monospace characters a line,
  and it is clipped beyond that. Two short lines beat one long one.
- **Lines drawn later sit on top.** Series are drawn in order, so when two of them often coincide, decide which one
  the reader should see.

## Language

- Every string the reader sees is `L("English", "中文")`.
- English follows `references/english.md`: spoken, reasons before instructions, joined with so / but / because, no
  colons or semicolons in sentences, contractions, plain questions as titles. Interactive text says first what the
  reader is deciding and what each control changes.
- Chinese is written as Chinese, not translated, and keeps the English terms engineers use (batch, token, kernel,
  GEMM, prefill, decode, all-reduce, checkpoint, step, shard…). Put a space between Chinese and a Latin word.
- In a single-quoted JS string use ’ for an apostrophe; double-quoted strings avoid the problem.
- A neutral explainer voice: no "I", no names of people, hosts or internal projects.

## Done means

1. `python3 scripts/lab.py <slug>` builds both pages.
2. `python3 scripts/lab_check.py <slug>` ends with `all checks passed`. It runs every question's check chain with
   three seeds in both languages, 40 random settings with a mid-run change each (looking for exceptions, NaN,
   "undefined", flow stages not on the map, and errors in `zoom.draw` at 330 and 700 px), and the frame cost.
3. Your report, per slug: the questions and the probe line of each check, the controls and which ones redeploy,
   the assumptions and sources, anything you're unsure of, and anything you needed from the page runtime.

# Brief: an interactive page in one of the tool-shaped formats

Give a worker this file, plus the slug, the format and the design study's row for the page (`reports/精良交互博文的动画设计.md`, the table of 46 pages). The worker writes only `sources/<slug>/<format>.js`, builds with `python3 scripts/lab.py <slug>`, and runs the format's checker until it passes. The runtimes (`templates/<format>-kit.js`) and checkers are shared: a worker never edits them, and reports what it wishes they did instead.

## Context

- Repo: /Users/ziming/Desktop/infra201 (branch main, many uncommitted changes from other work: leave them alone).
  Infra 201 is a series of short narrated animations on AI-infrastructure problems, English + Chinese, each
  episode at `episodes/<slug>/index.html` with an optional companion page `episodes/<slug>/interactive.html`.
- How companion pages are built: `scripts/lab.py <slug>` reads `KINDS` (do not edit lab.py). The first source file
  present in `sources/<slug>/` picks the format. lab.py fills `{{placeholders}}` in the shell (lang, zh, slug,
  title, description, chapter, home, other, map, scene, takeaway, mapjson, here, logempty, notesempty) and then
  inlines `{{pure}}` (templates/lab-pure.js), `{{<kind>}}` (the episode's source) and `{{kit}}`, in that order,
  inside one `<script>`. `[[English|中文]]` in the shell picks a language. It then runs `scripts/theme.py`'s
  `apply()`, which inlines the site theme (CSS variables, dark/light). MAP (the chapter's stages) and HERE (the
  stages this episode lights) are globals in the page; show them as a small "where this sits" strip, as
  `templates/console.html` does with `.where`.
- Read these first:
  1. `templates/console.html` and `templates/console-kit.js`: the newest format (an on-call console), written to
     the rules below. Copy their page chrome (nav, kicker, h1, lede, where-strip, question cards with a
     prediction before the run, toolbar with pause/step/restart and Space to pause, footer, CSS variables,
     `colors()`, `fit()` with a fixed canvas height, IntersectionObserver pause, reduced motion, phone layout,
     the contract comment at the top of the kit). Also look at `templates/lab.html` / `templates/lab-kit.js`.
     The new format must look like it belongs to the same site.
  2. `templates/lab-pure.js`: helpers you may use (`L(en, zh)`, `GB`, `GiB`, `fmtB`, `fmtT`, `fmtN`, `clamp`,
     `makeRng`, `niceStep`, `pct`, `fmtClock`).
  3. `/Users/ziming/Desktop/infra201/reports/精良交互博文的动画设计.md`: the design study. Read the format's section
     and the rows for your slugs in the table "46 个实验页和 3 个手工页，各归一种格式".
  4. `/Users/ziming/.claude/skills/animated-talk/references/visuals.md` (rules for any figure) and
     `/Users/ziming/.claude/skills/animated-talk/references/interactive.md` (the format recipes and §5 "Pitfalls
     we hit"). These are binding: one thing moves at a time; a live result sentence with numbers recomputed only
     on change; two-state toggles for design choices, with both states drawn side by side when the point is the
     difference; a prediction before the reveal; a fixed seed; reduced motion jumps to the final state; nothing
     runs off screen; axes grow in steps and never shrink during a run; real numbers with sources.
  5. The episode's `sources/<slug>/story.js` (its question, answer and numbers: the page must let the reader see
     that answer happen), its current `sources/<slug>/lab.js` (the live simulation it replaces: reuse its model
     and numbers where they hold), and its chapter entry in `sources/topics/<topic>.json` (topic is in
     `episodes.json`).
  6. `plugin/skills/infra201/references/english.md`: how English on the site is written (spoken, plain, no
     "X, not Y" maxims, no colon pivots, reason before instruction). Chinese is written as Chinese and keeps the
     English terms engineers use (kernel, stream, all-reduce, overlap, batch, token, GEMM, prefill, decode, tool
     call, sandbox). Every string in a source file is `L("English", "中文")`.
- Site data palette: weights blue, activations green, KV cache orange, gradients amber, communication orange-ink
  dashed or orange outline, waiting/idle grey (ink-3 / fill), error red only. Version or release A/B: blue / orange.

## Format: on-call console (值班台), source file `sources/<slug>/console.js`

The reader is the engineer on call. They see what the real tool shows: a service map with live per-edge rates,
alerts that go pending → firing after their `for` windows (Prometheus semantics, `alertStep` in lab-pure.js),
dashboard panels with one point per window over the last 90 windows, grouped logs (one row per message with ×N,
never a scrolling firehose), and three sampled traces per window. Time runs in windows of 1 simulated second;
the reader can pause, step one window, follow one request in slow motion, and the run auto-pauses at the
moments a question cares about. Changes the reader makes are marked on every panel.

- Approved pilot, read it whole first: `sources/retry-cost/console.js`. Shell `templates/console.html`, runtime
  `templates/console-kit.js` (the CONSOLE contract is at its top, including the optional `extra` figure hook).
- Check: `python3 scripts/console_check.py <slug>`. It runs each question's chain of settings with 3 seeds and
  requires every `expect` to hold, every pause to fire, a random-settings smoke test to pass, and one window to
  simulate in under 25 ms. Make the checks meaningful: each step of a chain asserts the number the pause text
  and the answer quote.
- Typical shape: 3 questions, each with a 3-option prediction, a starting `set`, 2–4 pauses that say what just
  happened in numbers, and a check chain whose last step is the fix the episode teaches.

## Format: profiler view (性能剖析), source file `sources/<slug>/profile.js`

The reader looks at what Nsight Systems / the PyTorch profiler / Nsight Compute would show: lanes (streams,
ranks, requests or workers) on a shared time axis with a playhead that sweeps once and stops, the critical path
underlined, idle and exposed time drawn as their own blocks; or a roofline with the operating points. Design
choices are two-state toggles, and the page draws the two states one above the other on the same axis so the
difference is visible without toggling back and forth. A prediction comes before the reveal. Clicking a block
explains it.

- Approved pilots, read both whole first: `sources/critical-path/profile.js` (lanes) and
  `sources/low-precision-break-even/profile.js` (roofline). Shell `templates/profile.html`, runtime
  `templates/profile-kit.js` (the PROFILE contract is at its top, including the optional `extra` figure hook).
- Check: `python3 scripts/profile_check.py <slug>`. It checks every toggle combination, intervals (no overlap
  on a lane, no reversed spans, no NaN/undefined), and every question's `check(model)` and `says`.

## Format: anatomy bench (拆开看), source file `sources/<slug>/bench.js`

The reader takes the system apart like an exploded diagram: every part drawn at its true relative size, in
reading order, each labelled with its dimensions and one sentence of why. The reader can see at a glance which
parts they can change, click a part (or a group of parts) to change its format or setting, and the budget below
(bytes, time, copies, cost...) updates for the operating points that matter, side by side. Recipes apply a
whole combination at once. A prediction comes before the reveal.

- Approved pilot, read it whole first: `sources/inference-quantization/bench.js`. Shell `templates/bench.html`,
  runtime `templates/bench-kit.js` (the BENCH contract is at its top, including the optional `extra` figure hook).
- Check: `python3 scripts/bench_check.py <slug>`. It runs every recipe/configuration at every operating point and
  each preset's `check(model)`. Make each preset's check assert the numbers its answer quotes.
- If the episode's "parts" are not tensors (shards, files of a release, layers, experts...), keep the same idea:
  parts at true size, what can be changed is visibly changeable, the budget updates.

## Format: trajectory viewer (逐步回放), source file `sources/<slug>/trajectory.js`

The reader replays an agent's (or a worker's) run turn by turn, as a trajectory viewer or a terminal log would
show it: each turn is a card with the model's output, the commands typed out line by line, the artifact or tool
result that came back, and a waterfall of the turn's spans (model, tool call, wait, retry). Policies are
two-state toggles and the two policies run side by side, turn for turn. Before a key turn is revealed the reader
judges it (what will come back, is this done). Steps advance with Continue; nothing scrolls by itself faster
than the reader can read.

- Approved pilot, read it whole first: `sources/agent-loop/trajectory.js`. Shell `templates/trajectory.html`,
  runtime `templates/trajectory-kit.js` (the TRAJECTORY contract is at its top, including the optional `extra`
  figure hook).
- Check: `python3 scripts/trajectory_check.py <slug>`. It runs every policy combination and preset in both
  languages and rejects bad spans, NaN/undefined, wrong judgments and preset claims that don't hold.

## Format: live simulation (实时模拟), source file `sources/<slug>/lab.js` (edit the existing file in place)

This format stays; the author approved it on `sources/kv-cache-size/lab.js` ("方向特别对"). Your job is to bring
this page up to that standard and to the binding rules, not to replace it. Read `sources/kv-cache-size/lab.js`
whole first, then this page's current `lab.js`, then `templates/lab.html` and `templates/lab-kit.js` (the LAB
contract is at its top; `zoom.draw` is the page-owned figure).

What to fix, in order of importance:
1. The page must let the reader watch the episode's answer happen. If the current zoom figure or chart doesn't
   show the mechanism the episode teaches, redesign that figure (the design study's row for this slug says how).
2. One thing moves at a time: no busy decoration, no flicker; text and verdicts change only when the state
   changes, never every frame. Axes grow in steps and never shrink during a run. Labels never collide.
3. Questions: each has a prediction before the run, a starting setting, pauses that say what happened in
   numbers, and checks that assert those numbers.
4. Real magnitudes with sources in the fine print; the simulated case is labelled as such.
- Check: `python3 scripts/lab_check.py <slug>` (it runs the questions headlessly, rejects NaN/undefined, flow
  stages not on the chapter's map, and slow frames).

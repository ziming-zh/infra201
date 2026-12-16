# Brief: turn a debugging episode's companion page into "read the dashboards" (看板排查)

Some episodes answer a debugging question: a loss spike, an out-of-memory error with memory free, a wrong answer,
two runs that disagree, a job that is slower than it should be. Their companion page puts the reader where an
engineer starts: an alert has fired, and the dashboards are in front of them. The reader reasons from what the
panels show to the cause.

Two earlier formats for these questions were rejected by the author, and the reasons are the rules:
- a live simulation was "busy, and not how people debug": the reader watched numbers move instead of reasoning;
- an investigation board (a step-by-step checklist) was "boring, not focused, not interactive enough".

The author's words for what they want: the reader looks at a series of dashboards and reasons from what the
dashboards show to the possible problem.

## The two approved references: read both whole before you start

- `sources/loss-replay/dash.js` → `episodes/loss-replay/interactive.html` (a loss spike; four incidents)
- `sources/allocator-fragmentation/dash.js` → `episodes/allocator-fragmentation/interactive.html` (CUDA out of
  memory; four incidents; shows the optional fields: `status`, `alertView`, `inspectCap`, `inspectHint`, a `wide`
  main panel with its own height, dashed and dot series, periodic marks, integer ticks)

The runtime is `templates/dash-kit.js` and the page shell is `templates/dash.html`. Read both to see what each
field does. Helpers you may use come from `templates/lab-pure.js`: `L(en, zh)`, `makeRng(seed)`, `clamp`, `pct`,
`niceStep`, `fmtB`, `fmtT`, `fmtN`, `GiB`, `MiB`.

## What the page does

- **One alert, several incidents.** 3–4 incidents fire the same alert (the same error, the same paging rule). The
  tabs say only "Incident 1, 2, 3…": nothing gives the cause away.
- **Each incident is a frozen dashboard**: 6–8 panels on one shared x axis (steps, minutes, a size sweep, layer
  index: whatever the real tool plots), with marks for what changed (deploys, restarts, config changes, periodic
  events). The reader hovers (one crosshair on every panel), drags to zoom, splits a panel (by source, by rank,
  by version), and clicks a point to open the tool's own detail view for it.
- **Suspects with predictions.** A list of 5–6 suspects, written as an engineer's first guesses. Opening one lists
  what the boards would show if it were the cause, 2–3 checks. "Check" reveals ✓ or ✗ with the reading in numbers,
  highlights the region on the panel and zooms there. One ✗ rules a suspect out. When every check of the true
  cause passes, the incident is solved: what happened, with numbers, the fix, and what the boards should show
  after the fix; then "Next incident".

## Design rules

1. **The alert is the real one.** Write what an engineer would actually be paged with or see in a log for this
   system: the real error text (PyTorch, NCCL, a test harness, an eval job), or a Prometheus-style rule with its
   threshold. Compute every number in it from the data.
2. **The panels are the real ones.** Ask what an engineer working on this problem keeps on their dashboard, and
   name each panel as the tool names it (metric names, PyTorch stat names, profiler terms), with units in the
   title. One central board can be `wide: true` with a taller `h`. Keep titles short enough for half the width
   (about 40 Latin characters); a two-line title misaligns the row.
3. **Each incident is decided by a different panel.** Someone who reads only the alert can't tell the incidents
   apart; someone who reads the boards can. Make at least two incidents look alike on the obvious panel and
   differ on a less obvious one. Panels that stay flat matter too: they rule causes out.
4. **Suspects are an engineer's first guesses, including 1–2 that no incident has** (the classic wrong first guess
   for this problem). Every check must be readable off one named panel (`panel`, and `split` if it needs one).
   `scripts/dash_check.py` requires, for every incident: the true cause passes all its checks, and every other
   suspect fails at least one. Prefer checks that teach a rule of thumb ("allocated at step end should come back
   to the same level every step") over checks that restate the answer.
5. **One model behind every number.** Write a small, seeded model of the mechanism (`makeRng(seed)`, one seed per
   incident) and compute every series, the alert text, every reading, the drill-down and the solved text from the
   same data `D`. Never type a number into a sentence; build it from `D`. The numbers are made up but must be
   plausible for real hardware and real libraries.
6. **The drill-down is the tool's own detail view**, not a restatement of a panel: the batch with sample rows,
   the memory at one request with who allocated each block, the trace of one request with its spans, the
   per-tensor diff table at one step, the kernel table of one step. Use inline styles with the site's CSS
   variables (`var(--blue)`, `var(--green-soft)`, `var(--ink-2)`, `var(--line)`…) so it works in light and dark;
   `<table>`, `<i class="sw" style="background:…">`, `.lg` legends and `tr class="hl"` (a highlighted row) are
   already styled.
7. **The solved text** says what happened with numbers from `D`, the fix, and what the boards show once it is
   fixed. **`how`** has 5–6 `[title, text]` pairs on how to read these boards in general (rules a reader can apply
   to their own system), never the answers. **`fine`** starts "Simulated case." / "模拟案例。" and says what the
   model assumes and leaves out.
8. **Colours** are palette names in series (`blue`, `orange`, `green`, `red`, `amber`, `ink2`, `ink3`, `line2`) and
   CSS variables in HTML. Never a hex colour. Site convention: weights blue, activations green, KV cache orange,
   gradients amber, communication orange, idle grey, errors and limits red; version A/B is blue/orange.
9. **Language.** Every visible string is `L("English", "中文")`. English is plain and spoken (read
   `plugin/skills/infra201/references/english.md`). Chinese is written as Chinese, not translated, and keeps the
   English terms engineers use (loss, batch, token, kernel, all-reduce, checkpoint, allocated, reserved, prefill,
   decode, rank, shard, seed, dtype). A neutral explainer voice: no "I/we", no names of people, companies or
   internal projects. Code locations in drill-downs are made-up but plausible (`train.py:41`).
10. **Check the reader's path yourself**: for every incident, read the boards as a newcomer would. The decisive
    panel must show the difference clearly at the default zoom or after "Zoom to the alert"; a difference only
    visible in the third decimal of a legend is too subtle.

## The DASH contract (see the two references for working examples)

```
const DASH = {
  lede, x: { from, to, name, span? },          // integer x; name is the unit shown at the crosshair ("step", "步");
                                               // span(a, b) → the zoom label when x isn't steps ("64–96 columns")
  incidents: [{ k, name }], data(k) → D,       // D: whatever your panels need, plus onset, firing [[a, b]], marks [{ x, kind, label }]
  cause: { incidentK: suspectK },
  alert(D) → html,                             // the alert row's text
  status?: [label, zoomButtonLabel],            // default "FIRING" / "Zoom to the alert"
  alertView?(D) → [x0, x1],                     // what "Zoom to the alert" shows; default onset ± 60
  marks: { kind: [colour, label, everyLabel?] },// everyLabel: a repeating mark, one chip, thin dotted lines
  panels: [{ k, title, fmt(v) → string, series(D, split) → [{ label, colour, ys, xs?, dots?, dash?, w? }],
             y?: { min?, max?, int? }, wide?, h?, alert?, stack?, bars?, split?: [[value, label]], lines?(D) → [{ y, label }] }],
  inspect(D, x) → { title, html }, inspectCap?, inspectHint?,
  hypotheses: [{ k, name, checks: [{ text, panel, split?, at(D) → [x0, x1], read(D) → { ok, text } }] }],
  solved(D) → html-safe text, how: [[title, text]], fine,
};
```

A series without `xs` gives one value per x from `x.from`; it may stop early (a job that crashed). `xs` series
(sparse points such as an eval every 50 steps) can use `dots: true`.

## Build and check

```bash
python3 scripts/lab.py <slug>             # dash.js takes precedence over any other source file in sources/<slug>/
python3 scripts/dash_check.py <slug>      # must end with "all checks passed"
```

`dash_check.py` runs headless in both languages with macOS `osascript`. It prints one line per incident and
suspect with the ✓/✗ pattern and the readings: read them as the reader would.

## Constraints

- Write only `sources/<slug>/dash.js`. The build writes `episodes/<slug>/interactive.html` and
  `episodes/<slug>/zh/interactive.html`; nothing else may change.
- Do not edit `templates/`, `scripts/`, other episodes, the narration or the episode pages. Leave the episode's
  `lab.js`, `experiment.js` and `case.js` in place. If the kit lacks something you need, say what in your report
  instead of changing it.
- Do not commit, push or delete anything.

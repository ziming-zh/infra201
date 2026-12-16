> Superseded by `sources/BRIEF-dash.md`: the author found the investigation board "boring, not focused, not interactive
> enough" and asked for dashboards the reader reasons from. Kept for the history of the decision.

# Brief: turn a debugging episode's experiment into an investigation board

Some episodes answer a debugging question: a loss spike, an out-of-memory error with memory free, a wrong answer,
two runs that disagree. A live simulation (`sources/BRIEF-labs.md`) on such a question read to the author as busy
and not how people debug: the reader watches a dashboard instead of doing what an engineer would do. Those episodes
get an investigation board instead. The two references, both approved, are:

- `sources/loss-replay/case.js` → `episodes/loss-replay/interactive.html`
- `sources/allocator-fragmentation/case.js` → `episodes/allocator-fragmentation/interactive.html`

Read both in full before you start. What makes them work:

- **The reader does the investigation, in order.** A checklist of 3–7 steps, the order an experienced engineer
  would follow: reproduce or read the right numbers first, look at the evidence, change one thing at a time,
  find the cause, fix it, confirm it and keep something that catches it next time. Each step opens only once the
  one before it passes, and a finished step can be reopened and run again.
- **Every step is a decision with wrong turns.** The picks are the choices an engineer actually faces (which
  weights to replay from, which numbers to subtract, which fix to try), including the tempting wrong ones (start
  from the last checkpoint, call `empty_cache()`, do what the error message suggests before looking). A wrong
  pick is never blocked: it runs and shows its real consequence, honestly, and the note says why it misleads.
- **The evidence is what an engineer would look at.** The canvas draws the picture used in real work on this
  problem: the loss curve with every replay on the same scale, an allocation snapshot with segments and blocks,
  a trace, a diff. It changes as the steps go on (before the snapshot, the layout is unknown), and every run is
  numbered on it and in the notes.
- **Same symptom, different causes.** 2–3 cases share the symptom exactly, and the case names never give the
  cause away. The same steps lead to different answers, so the reader learns the method, not one answer.
- **One model behind every number.** Write a small model of the mechanism (a replay function, an allocator) and
  compute every value on screen from it, so the steps, the picture and the panels can't disagree. State its
  assumptions in the fine print.
- **Calm.** One picture, a few panels that appear when their step needs them, the notes. No live counters, no
  animation that runs by itself (a newly added result may move in, and a time slider may play on request).

## The contract (`sources/<slug>/case.js` defines `const CASE`)

| Field | What it is |
|---|---|
| `lede` | 2–3 sentences: what the reader is doing here and how the checklist works. |
| `symptom` | HTML, the incident as an engineer first sees it, labelled as a simulated case. The same for every case. |
| `cases` | `[{k, name, found}]`: 2–4 hidden causes. `name` never gives the cause away ("Case 1"); `found` is shown once solved. |
| `start(k)` | Fresh state `S` for case `k`. Keep everything the page draws in `S`. |
| `steps` | `[{k, short, title, why, picks, act, run, preview?}]`. `title` is a plain question; `why` says why this step comes now; `picks` are `[{id, label, value, hint?, opts: [[value, label], …]}]`; `act` labels the button; `run(S, picks)` records evidence in `S` and returns `{cls: "good"/"info"/"warn"/"bad", head, text, pass, what?}`; `pass` opens the next step; `preview(S, picks)` may update the picture as the reader picks. `S.n` is the number of the note being written, so the picture can label the run. |
| `solved(S)` | One or two sentences on what the cause was and what fixed it, shown with the chapter's takeaway. |
| `evidence` | `{height (number or w => number), title(S), note(S)?, legend: [[palette, label, "line"/"dash"/"dot"?]], draw(g, w, h, C, S, K, e), scrub?}`. `e` goes 0→1 for 0.7 s after each run, to bring the newest result in. `scrub = {on(S), n(S), label(S, i), ms}` adds a time slider that sets `S.cursor`. |
| `panels` | `[{show(S, open, reached), title(S), html(S)}]`: HTML under the picture, shown while `show` is true. Use the classes `hl` (red), `ok` (green), `mid` (amber), `dim`, `mono` and `<code>`. |
| `how`, `fine` | 4–7 `[title, text]` pairs, from start to finish, and the fine print with every assumption. |
| `walks` | `[{case, path: [[stepK, picks, shouldPass], …]}]`, which `scripts/case_check.py` replays: every case needs a walk that solves it, and every step with picks needs at least one wrong turn somewhere. |

Every string is `L("English", "中文")`. The page shell is `templates/case.html`, the runtime `templates/case-kit.js`;
the chapter's map shows as one thin row with the episode's stage lit, and the chapter's takeaway closes a solved case.

## Language

As in `sources/BRIEF-labs.md`: English follows `plugin/skills/infra201/references/english.md` (spoken, reasons before
instructions, no colons or semicolons in prose, plain questions as titles), and the Chinese is written as Chinese, not
translated, keeping the English terms engineers use. Data stays as data in both languages (`blue`, file names, API calls).

## Done means

- `python3 scripts/lab.py <slug>` builds both languages, and `python3 scripts/case_check.py <slug>` ends with
  "all checks passed".
- Remove `sources/<slug>/lab.js` if there was one: a slug has either a `lab.js` or a `case.js`.
- In the browser, every case can be solved by clicking, with no console errors, at desktop and phone widths, in
  light and dark.

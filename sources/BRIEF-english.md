# Brief: rewrite the English of a set of episodes (for parallel workers)

The author finds the site's English tiring and "AI-flavored": it was drafted next to the Chinese and kept the Chinese shape. Your job is to rewrite every English text of the episodes (and, if your task says so, the chapter spec and notes) in your task so it reads as English explained to a person, without changing what any step shows or claims. The Chinese stays as it is.

Several workers do this at once in the same checkout, `~/Desktop/infra201`, each on different episodes. The lead reviews what you return, voices it and commits.

## Read first

1. `plugin/skills/infra201/references/english.md`: the rules, the before/after examples and what may not change. This is the standard; read it twice.
2. `plugin/skills/infra201/SKILL.md` §4 (rules learned so far) and §5 (content rules): they still hold (no talk about the talk, no first person, symbols that read as what they are, simulated cases labelled as such).
3. For each episode in your task: `sources/<slug>/story.js` (narration `steps`, scene `title`s, on-stage text drawn by the scene functions), `sources/<slug>/build.py` (page title and description), `sources/<slug>/zh/strings.json`, and the chapter's entry in `sources/topics/<topic>.json` (its `where` and `takeaway` lines are spoken right after the opening and at the end of the episode, so the episode's first and last own lines must connect to them).

## What to rewrite, per episode

- **Narration** (`steps` in `story.js`): every line. Read a scene's lines together and rewrite them as one piece of spoken explanation: reasons before instructions, connectives between sentences, varied sentence length, lists of three at most, verbs over nouns, no colons or semicolons, "X, not Y" only to correct a misconception. Keep each line on its step: a step's line talks about what appears at that step (read the scene function: elements carry `s:` = the step at which they appear).
- **Scene titles**: the scene's claim, plain, under about eight words, sentence case, no colon.
- **The episode title** (the `start` scene's `title` and its spoken line, `TITLE` and the descriptions in `build.py`): change it only if it is a riddle or unnatural English; then change it in all those places, and report it.
- **On-stage English text** (labels, captions, sentences drawn in the SVG): rewrite sentences and captions to the same standard; leave short labels alone unless they are noun stacks or unclear. When you change an English string that appears on stage, rename its key in `sources/<slug>/zh/strings.json` (keep the Chinese value), or the Chinese page keeps the English (make_zh reports "not found").
- **The interactive companion**: only a hand-written page with no source (`episodes/<slug>/interactive.html`, English file only) or the notes in `sources/rl-notes.json` when your task names them. Experiments (`sources/<slug>/experiment.js`, `lab.html`, `templates/`, their generated `interactive.html`) are being rebuilt as live simulations by `scripts/lab.py`, which writes its English to english.md itself: don't touch them.
- **Pronunciation**: if a new word is misread by the voice, add a `[regex, replacement]` pair to `sources/<slug>/say.json`.

## If your task includes a chapter spec (`sources/topics/<topic>.json`)

Rewrite the English (not the `_zh`) of `lede`, the map `caption` and node `label`s (only if unclear), and per chapter `label`, `where.steps`, `setup.steps`, the answer `steps` and `takeaway`, to the same standard. Keep `scene`, `at`, `nodes` and the number of lines. Limits, checked by `topic.py`: where has exactly 2 lines; setup 1–3; answer ≤ 4 lines and ≤ 75 words; one question's lines in all ≤ 140 words. Takeaways: one sentence of advice as you would say it to a colleague, with its reason where it fits; vary their shape across the chapter (most of them are "X, not Y" today). The answer lines play over the episode's answer scene, so they must agree with your rewritten episode. Keep the file's JSON formatting (2-space indent, `ensure_ascii=False`, key order). Count words with a script before you finish.

## If your task includes `sources/rl-notes.json`

Rewrite the English element of every `[English, 中文]` pair (headings, paragraphs, answers) to the same standard. Keep formulas, the structure and the Chinese. Do not run `scripts/rl_notes.py` (it also rebuilds the home pages); the lead runs it.

## Hard limits

- Same scenes, same ids, same number of steps per scene, same `cont`/carried elements. The chapter overviews play episode scenes by step.
- Every number stays true. A digit said in the narration must match the computed value; the narration-number check at the end of `story.js` (`spokenNumbers` / `expected`) must still pass, so update `expected` if you change which digits a line says, and keep numbers spelled out where the episode spells them.
- Narration `steps` stay plain string literals (the build scripts read them as JSON).
- Don't change the Chinese (`zh/narration.json`, Chinese values in `strings.json`, `_zh` fields), unless a step's meaning changed, which it should not.
- Facts: don't add claims. If a line is wrong or unclear about a fact, fix it and say so in the report.

## Commands (from `~/Desktop/infra201`; `AT=~/.claude/skills/animated-talk`), after each episode

```bash
python3 sources/<slug>/build.py
python3 $AT/scripts/make_zh.py --src episodes/<slug>/index.html --narr sources/<slug>/zh/narration.json --strings sources/<slug>/zh/strings.json
python3 scripts/where.py <slug>
python3 $AT/scripts/check_scenes.py episodes/<slug>/index.html episodes/<slug>/zh/index.html
```

Run all four, in this order. make_zh warns "no Chinese narration for scene where/take" (expected), and may warn about the article summary and the chapter-card literal (expected). Any other "not found" means a strings.json key is stale: fix it. `check_scenes.py` must say ok for both pages. If you changed stage text, look at the changed scenes: `python3 $AT/scripts/render_steps.py episodes/<slug>/index.html <your scratch dir>/<slug>` (text must fit its box and stay above y = 560).

## Do not

- Run `make_voice.py`, `topic.py`, `production_labs.py`, `rl_notes.py`, `catalog.py`, `overview.py`, git commands that change the repository, a browser or a server. The lead does these.
- Edit `episodes.json`, `README.md`, `index.html`, `scripts/`, `assets/`, `templates/`, `plugin/`, another worker's episodes or chapter spec, or any skill.
- Keep temporary files outside your own scratch folder.

## Report (your final message)

1. Per episode: title before → after (or "unchanged"); a proposed one-sentence English summary for the home page, to the same standard; how many narration lines and stage strings you changed; three representative lines before → after; the check_scenes output; any make_zh warning beyond the expected ones.
2. The chapter spec, if yours: the takeaways before → after, and the word counts per question.
3. Facts you corrected, and anything you were unsure of.
4. Any rule in `english.md` that was hard to apply, or that a rewrite kept breaking: the lead will fix the guide.

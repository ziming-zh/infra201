# Brief: open each episode's case from the big picture

Infra 201 episodes now start and end on the whole job. Right after the opening question, `scripts/where.py` inserts a `where` scene: the chapter's map (the job as a few stages), the question's stage lit, the camera pushing in, with two lines (what the stage does; what goes wrong there). After the last scene it adds a `take` scene: the map again, with one takeaway sentence. Both come from the episode's chapter in `sources/topics/<topic>.json` (`where`, `takeaway`).

The author's complaint, on many episodes: the talk zooms into an example too fast. The viewer doesn't know which part of the job a picture is, a toy model appears with no word on why, and the episode ends on a number instead of something to keep. The `where` and `take` scenes fix the outside. Your job is the inside of the episodes listed in your task: the scene that comes right after `where`, and the end.

## What to change

1. **The first scene after `where`** (the episode's first own scene after `start`) must introduce the case as a case, before any number or symbol:
   - one sentence that links from the `where` lines (read them in the chapter spec), saying what is about to be shown and what it stands for;
   - if the case is a toy (one weight, two workers, six draws, a 19 GiB ledger), say why it is small or what it simplifies: "To check every number by hand, shrink the model to a single weight, w." Never open a scene on a number, a symbol or a toy model;
   - a concept the case needs (what an allocator does, what a replica is, what a snapshot copies) is said in plain words before it is used;
   - don't repeat the `where` lines. The viewer has just heard them.
   - don't announce the case with a formula: no "The case stands for…", "This example represents…", "Here is a small case", "这个例子代表…", "这里看…". Say the real thing, then the small instance: "Norms and activations do almost no math per byte, so memory alone sets their speed. Take the core of a norm: …" Vary how a reason for smallness is given; the same frame in every episode reads as a template.
2. **The end.** The `take` scene now carries the takeaway. If the last own scene ends on a side detail (a tolerance, a measuring procedure), move or cut that line so the last own line answers the question; `take` follows it.
3. **Symbols that read as something else.** In the mono font θ looks like 0. If a label or a line uses one, use a word or a plain letter, with names that match the labels on screen.

Keep each change small: usually one new or rewritten first line, sometimes one extra step. Rewrite the Chinese narration to match (`sources/<slug>/zh/narration.json`; Chinese keeps English terms like loss, batch, checkpoint where the episode already does; follow the episode's existing wording). If stage text changes, add it to `zh/strings.json`.

## Writing rules

- Neutral explainer voice. No talk about the talk ("in this episode", "let's look"). No numbered questions. No personal names.
- Every number on the stage is computed in `story.js` from its inputs. Narration `steps` stay plain string literals (the build scripts read them as JSON, `engine.md` §3b): a number you add to a line must match the computed value, and the story's narration-number check must cover it.
- Read numbers the way the voice reads them: spell small numbers out in a line if the episode already does.

## Limits

- **Step counts.** The chapter overview plays some scenes of the episode (`setup.scene`, `scene` and `at` in its chapter entry). Don't change the number of steps of those scenes. If one of them needs another step, don't do it: report it.
- Only edit `sources/<slug>/story.js`, `sources/<slug>/zh/narration.json` and `sources/<slug>/zh/strings.json` of the episodes in your task.
- Don't edit `sources/topics/*.json`, `scripts/`, any skill, or any other episode. Don't run `make_voice.py`, git, a browser or a server. The lead voices and reviews the pages.

## Commands (from `~/Desktop/infra201`; `AT=~/.claude/skills/animated-talk`)

```bash
python3 sources/<slug>/build.py
python3 $AT/scripts/make_zh.py --src episodes/<slug>/index.html --narr sources/<slug>/zh/narration.json --strings sources/<slug>/zh/strings.json
python3 scripts/where.py <slug>
python3 $AT/scripts/check_scenes.py episodes/<slug>/index.html episodes/<slug>/zh/index.html
python3 $AT/scripts/render_steps.py episodes/<slug>/index.html <your-scratch>/<slug>   # look at the changed scenes
```

Always run all four after an edit, in this order (`where.py` must run after `make_zh`). make_zh warns "no Chinese narration for scene where/take": expected. Look at the rendered steps you changed.

## Report (your final message)

Per episode: the scene and step, before → after (English, and the Chinese line), and the command output of check_scenes. Then anything you left alone and why, and any episode in your chapter not on your list that has the same problem.

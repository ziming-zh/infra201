# Brief: a chapter's overview (for parallel workers)

Each topic (chapter) of Infra 201 opens with an overview. Every question in it goes **from the whole job down to the example and back up**, so a reader always knows where in the system they are:

1. **where** (`q<n>`): the chapter's job drawn as a row of stages (the "map"), with this question's stage lit. Step 0 says what that stage does in the job, in plain words. Step 1 pushes the camera into the lit stage and says what goes wrong there: the question, as a situation.
2. **setup** (`q<n>-setup`): an earlier scene of the episode that sets up the case (what is on screen, what the numbers are), before any conclusion.
3. **answer** (`q<n>-answer`): the episode scene that carries the answer, narrated so that it follows from the setup.
4. **takeaway** (`q<n>-take`): the whole map again, with one sentence to keep under it.

`scripts/where.py` also puts the same **where** and **takeaway** at the start and end of the episode itself (right after its opening question, and after its last scene), so write them to work in both places.

`scripts/topic.py` adds the opening scene (the chapter's questions, read aloud), so don't write it.

## Read first

- `~/Desktop/infra201/sources/topics/data-pipeline.json`, the finished example. Its pages are `topics/data-pipeline/index.html` and `zh/index.html`.
- `~/Desktop/infra201/scripts/topic.py`: the spec format is in its docstring.
- For each episode of your topic: `sources/<slug>/story.js` (scene ids, steps, what each step shows), the narration (`steps` in `episodes/<slug>/index.html`; Chinese in `sources/<slug>/zh/narration.json`), and its title in `episodes.json`.

## What to write: `sources/topics/<topic>.json`

Keep `title`, `title_zh`, `lede`, `lede_zh`, `poster` and the chapters' order, `slug`, `label`, `label_zh`. Add or rewrite:

- **`map`**: the job this chapter's questions live in, as 4–7 stages in the order work flows through them, each a short noun phrase (`label` ≤ 20 characters, `label_zh` ≤ 8 characters): `{"caption": "ONE TRAINING JOB", "caption_zh": "一次训练任务", "nodes": [{"id", "label", "label_zh"}...], "back": [[from_id, to_id, "label", "label_zh"]]}`. `back` is an optional loop drawn under the row (a restart, a weight sync). The map is the reader's big picture: an engineer should recognise it as the system they run (a training job, an RL loop, a serving stack, a GPU cluster, a kernel inside a step). Every question of the chapter must sit on one or two of its stages.
- **`where`** per chapter: `{"nodes": [ids], "steps": [line0, line1], "steps_zh": [...]}`. line0: what the lit stage does in the job, so a newcomer can place it ("Each training step runs a batch through the model on the GPUs, computes the loss, and updates the weights."). line1: the trouble in that stage, concrete and in plain words; it may end on the question ("Now one step's loss jumps from about 1.2 to 3.8. Is the cause the data or the code?"). No numbers or names the reader hasn't met.
- **`setup`** per chapter: `{"scene", "steps", "steps_zh", "at"?}`, 1–3 lines on an earlier scene of the episode that introduces the case. Name every symbol and number before it is used ("Here the sampler draws images in the order P, Q, P, R"). `at` picks which of the scene's steps the lines play on (one rising step index per line, e.g. `[1, 2]` to skip a scene's empty first step); leave it out to use every step in order.
- **`scene`, `steps`, `steps_zh`** (the answer, up to 4 lines, `at` allowed): rewrite the existing lines so they follow from the setup and use only what it introduced. State the conclusion with the episode's real numbers.
- **`takeaway`, `takeaway_zh`**: one sentence the reader keeps, a rule they can apply elsewhere, not a recap of the numbers ("Resume from what the checkpoint counted, not from what the loader had read.").

Limits, checked by `topic.py`: where has exactly 2 lines; setup 1–3; answer ≤ 4 lines and ≤ 75 words; a question's lines in all ≤ 140 English words (about a minute).

Writing rules:
- Big picture first, then zoom in: never open a question on numbers, symbols or a toy model. Say what part of the job it is, then the trouble, then "here is a small case of it".
- Every sentence says something about the problem. No talk about the talk ("this episode", "in this chapter", "the next question", "zoom in to watch").
- Write to be heard: no parentheses, symbols spelled as said, sentences under about 25 words.
- Chinese is written as Chinese, not translated, and keeps the English terms engineers use (batch, token, kernel, GPU, all-reduce, checkpoint, buffer, cache, prefill, decode, scale…).
- Each question's where line0 should also connect it to the chapter: a reader moving from question 2 to question 3 should see why they are neighbours (a later stage of the same job, the same stage under a different failure).

## Build and check

```bash
cd ~/Desktop/infra201
python3 scripts/topic.py build --no-poster <topic>
python3 ~/.claude/skills/animated-talk/scripts/check_scenes.py topics/<topic>/index.html topics/<topic>/zh/index.html
```

Render the pages and look at the setup and answer scenes you picked (`python3 ~/.claude/skills/animated-talk/scripts/render_steps.py topics/<topic>/index.html <scratch dir>`): the setup's picture must show what its lines name, and must not already show the answer.

## Do not

- Edit episodes, their sources, `scripts/`, `assets/`, `plugin/`, skills, or another topic's spec.
- Run `where.py`, `make_voice.py` or git commands that change the repository; use the browser pane or start a server.

## Report

The topic, its map, and per chapter the setup scene and answer scene chosen. Then list the episodes whose own scenes still jump into an example before saying what it models (the first scene after the question opens on numbers or symbols), or end without a sentence the reader could keep, with the scene id and one line on what is missing.

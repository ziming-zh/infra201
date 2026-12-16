# Brief: a chapter's overview (for parallel workers)

Each topic (chapter) of Infra 201 opens with an overview. Every question in it goes **from the whole job down to the example and back up**, so a reader always knows where in the system they are:

0. **ask** (`q<n>-ask`): the question's own card: which question this is, and the question in full, read aloud. It comes before anything else, so the viewer knows what is being asked and the last question's takeaway doesn't run on into this one.
1. **where** (`q<n>`): the chapter's job drawn as a row of stages (the "map"), with this question's stage lit. Step 0 says what that stage does in the job, in plain words. Step 1 pushes the camera into the lit stage and says what goes wrong there: the question, as a situation.
2. **setup** (`q<n>-setup`): an earlier scene of the episode that sets up the case (what is on screen, what the numbers are), before any conclusion.
3. **answer** (`q<n>-answer`): the episode scene that carries the answer, narrated so that it follows from the setup.
4. **takeaway** (`q<n>-take`): the whole map again, with one sentence to keep under it.

`scripts/where.py` also puts the same **where** and **takeaway** at the start and end of the episode itself (right after its opening question, and after its last scene), so write them to work in both places.

## The opening: what the job does, why it matters, where each question happens

Before the first question, the overview does not list the questions. It opens on the job itself, in three scenes built from the spec:

1. **start**: the title card, with the map's stages in a column beside it. Narrates `intro.open`: one sentence saying what this part of AI infrastructure is, for someone who has never run it ("Serving is everything between a user's prompt and the reply: …").
2. **job**: a demo. The map as a row; each `intro.flow` step lights the stages the work is in at that moment and says what happens there, in work order (2–5 steps; together they cover every stage). `show` is a few words drawn above the lit stages (≤ 30 English characters, ≤ 13 Chinese characters). Then `intro.why` (1–2 lines) says why this job matters: what it costs, what breaks when it goes wrong, who notices.
3. **stops**: the map again; one step per stage that holds questions, in work order. The stage lights and its questions hang under it as numbered cards. Each such stage's `say` / `say_zh` (on its map node) names what goes wrong there, which is to say its questions, in plain words and in the order of their card numbers. A question hangs under `where.nodes[0]`, or under `stage` if the chapter sets it.

Every opening line ≤ 40 English words. `topic.py` refuses a spec without `intro`, or with a stage holding questions but no `say`. Finished example: `sources/topics/serving.json`.

## Read first

- `~/Desktop/infra201/sources/topics/serving.json`, the finished example (opening and questions). Its pages are `topics/serving/index.html` and `zh/index.html`.
- `~/Desktop/infra201/scripts/topic.py`: the spec format is in its docstring.
- For each episode of your topic: `sources/<slug>/story.js` (scene ids, steps, what each step shows), the narration (`steps` in `episodes/<slug>/index.html`; Chinese in `sources/<slug>/zh/narration.json`), and its title in `episodes.json`.

## What to write: `sources/topics/<topic>.json`

Keep `title`, `title_zh`, `lede`, `lede_zh`, `poster` and the chapters' order, `slug`, `label`, `label_zh`. Add or rewrite:

- **`intro`**, and **`say` / `say_zh`** on each map node that holds a question: the opening above.

- **`map`**: the job this chapter's questions live in, as 4–7 stages in the order work flows through them, each a short noun phrase (`label` ≤ 20 characters, `label_zh` ≤ 8 characters): `{"caption": "ONE TRAINING JOB", "caption_zh": "一次训练任务", "nodes": [{"id", "label", "label_zh"}...], "back": [[from_id, to_id, "label", "label_zh"]]}`. `back` is an optional loop drawn under the row (a restart, a weight sync). The map is the reader's big picture: an engineer should recognise it as the system they run (a training job, an RL loop, a serving stack, a GPU cluster, a kernel inside a step). Every question of the chapter must sit on one or two of its stages.
- **`ask`, `ask_zh`** per chapter: the question as a newcomer needs it, at most 30 words: the situation in plain words and what is asked, naming the risk where there is one ("When a replacement replica joins mid-run, how should the next batch be split so that no sample is trained on twice?"). Clearer than the episode's title, which is short; not a copy of the where lines, which come next and give the stage's context. One question, no answer, no numbers the viewer hasn't met.
- **`where`** per chapter: `{"nodes": [ids], "steps": [line0, line1], "steps_zh": [...]}`. line0: what the lit stage does in the job, so a newcomer can place it ("Each training step runs a batch through the model on the GPUs, computes the loss, and updates the weights."). line1: the trouble in that stage, concrete and in plain words; it may end on the question ("Now one step's loss jumps from about 1.2 to 3.8. Is the cause the data or the code?"). No numbers or names the reader hasn't met.
- **`setup`** per chapter: `{"scene", "steps", "steps_zh", "at"?}`, 1–3 lines on an earlier scene of the episode that introduces the case. Name every symbol and number before it is used, and give the case's twist its reason in the same line: why a real system would have it ("Take a sampler that draws P, Q, P, R, P twice on purpose to balance classes"). A setup that said only "P comes up twice" left the author asking why a sampler would repeat an image, and reading the question as one common sense answers ("skip what was already read"). `at` picks which of the scene's steps the lines play on (one rising step index per line, e.g. `[1, 2]` to skip a scene's empty first step); leave it out to use every step in order.
- **`scene`, `steps`, `steps_zh`** (the answer, up to 4 lines, `at` allowed): rewrite the existing lines so they follow from the setup and use only what it introduced. When an engineer's obvious answer is wrong, and the episode shows why in a scene the overview skips, say why in a clause before the fix ("Resuming there skips that P, and so does skipping every image training has seen, since P was draw 1"): otherwise the question reads as trivial. State the conclusion with the episode's real numbers. When the answer turns on a check (a confirmation, a vote, a verified write), narrate the check itself: who asks, what each side answers, what is compared, and what happens when one answer is wrong. Never "once all confirm, X happens", as if the confirmation came by itself.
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

# Brief: a chapter's overview (for parallel workers)

Each topic (chapter) of Infra 201 opens with an overview: **one page per question**, about 30 seconds each. A page is one real scene of the episode, a scene with a picture, played step by step, and what you write is spoken over each step (and shown as subtitles). The page's title is the episode's question (its title in `episodes.json`); the reader can zoom in to jump to that scene in the full episode. `scripts/topic.py` adds the opening scene, which reads the questions aloud, so don't write it.

## Read first

- `~/Desktop/infra201/sources/topics/quantization.json`, the finished example, and its pages `topics/quantization/index.html` and `zh/index.html`.
- `~/Desktop/infra201/scripts/topic.py`: the spec format is in its docstring.
- For each episode of your topic: `sources/<slug>/story.js` (scene ids, steps, what each step shows) and the narration (`steps` in `episodes/<slug>/index.html`; Chinese in `sources/<slug>/zh/narration.json`).

## What to write: `sources/topics/<topic>.json`

- One chapter per episode, in the order a reader should meet them (the simpler idea first).
- Pick the scene that best holds the answer on one screen, a scene with a picture, not a text slide, that carries the answer in 2–4 steps; the narration states the conclusion over it.
- `steps`: one spoken line per step of that scene (`steps_zh` the same in Chinese), at most 4 steps and about 60 words in all, so the page lasts about 30 seconds. Each line says what that step puts on screen and the answer it gives, with the episode's real numbers. The first line answers the question; don't repeat the question or describe the talk ("this episode asks…", "to answer it, we…", "the next chapter…"). Write it to be heard: no parentheses, symbols spelled as they are said.
- Write the Chinese lines as Chinese (`steps_zh`, `label_zh`), not translations; keep the English terms engineers use (batch, kernel, scale, warp, cache, bandwidth, all-reduce…), as the episodes do.
- `label` is the short chapter name on its tab (2–5 words).
- `lede`: one sentence, what the chapter's questions cover. It appears on the home page under the poster.
- `poster`: a chapter number (0-based) whose page has the clearest picture; it is drawn at its last step beside the questions on the home page.

## Build and check

```bash
cd ~/Desktop/infra201
python3 scripts/topic.py build <topic>
python3 scripts/catalog.py build && python3 scripts/catalog.py check
```

`topic.py` stops with an error when a page names a scene that doesn't exist, when its lines don't match the scene's step count, or past 4 steps or 75 words. The lead voices the overview, reviews it in the browser and commits.

## Do not

- Edit episodes, their sources, `scripts/`, `assets/`, `plugin/`, skills, or another topic's spec.
- Run git commands that change the repository, use the browser pane, or start a server.

## Report

The topic, the scene chosen per chapter, and anything in an episode that looked wrong while you read it.

# Brief: a chapter's overview (for parallel workers)

Each topic (chapter) of Infra 201 opens with an overview: one narrated animation that answers every question of the chapter in order, a few frames per episode, with the episodes' own pictures. A frame is a real scene of an episode drawn up to one step, and what you write for it is spoken over it (and shown as subtitles). The reader can zoom in on any frame to jump to that scene in the full episode. `scripts/topic.py` adds the opening scene and a card that asks each episode's question (its title in `episodes.json`), so don't write those.

## Read first

- `~/Desktop/infra201/sources/topics/quantization.json`, the finished example, and its pages `topics/quantization/index.html` and `zh/index.html`.
- `~/Desktop/infra201/scripts/topic.py`: the spec format is in its docstring.
- For each episode of your topic: `sources/<slug>/story.js` (scene ids, steps, what each step shows) and the narration (`steps` in `episodes/<slug>/index.html`; Chinese in `sources/<slug>/zh/narration.json`).

## What to write: `sources/topics/<topic>.json`

- One chapter per episode, in the order a reader should meet them (the simpler idea first).
- 4–7 frames per chapter. Pick the scene and step where each key idea is fully on screen; usually the last step of a scene. Skip the opening question scene. Keep the episode's own order. The chapter's last frame is the episode's answer (its last scene, at its last step), so every chapter closes its question.
- A frame's title states its claim, like a scene title. Its `say` is one or two short spoken sentences that say what the picture shows and why it matters, with the episode's real numbers. Write it to be heard: no parentheses, symbols spelled as they are said.
- The frames read as one line: within a chapter each caption follows from the last, the first frame of a chapter picks up from where the previous chapter ended, and the last frame of a chapter leads to the next when it can.
- Write the Chinese captions as Chinese (`title_zh`, `say_zh`, `label_zh`), not translations; keep the English terms engineers use (batch, kernel, scale, warp, cache, bandwidth, all-reduce…), as the episodes do.
- `label` is the short chapter name on its tab (2–5 words).
- `lede`: one sentence, what the chapter's questions cover. It appears on the home page under the poster.
- `poster`: `[chapter, frame]` (0-based), a frame with a clear picture (not a text slide), drawn beside the questions on the home page.

## Build and check

```bash
cd ~/Desktop/infra201
python3 scripts/topic.py build <topic>
python3 scripts/catalog.py build && python3 scripts/catalog.py check
```

`topic.py` stops with an error when a frame names a scene that doesn't exist. Check each step number against the scene's step count. The lead voices the overview, reviews it in the browser and commits.

## Do not

- Edit episodes, their sources, `scripts/`, `assets/`, `plugin/`, skills, or another topic's spec.
- Run git commands that change the repository, use the browser pane, or start a server.

## Report

The topic, the frames per chapter (scene and step), and anything in an episode that looked wrong while you read it.

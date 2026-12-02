# Brief: a chapter's quick version (for parallel workers)

Each topic (chapter) of Infra 201 has a quick version: one page that strings its episodes together in order, a few frames each, with a short caption under each frame. It has no voice. A frame is a real scene of an episode drawn at one step, so the pictures are the episode's own.

## Read first

- `~/Desktop/infra201/sources/topics/quantization.json`, the finished example, and its pages `topics/quantization/index.html` and `zh/index.html`.
- `~/Desktop/infra201/scripts/topic.py`: the spec format is in its docstring.
- For each episode of your topic: `sources/<slug>/story.js` (scene ids, steps, what each step shows) and the narration (`steps` in `episodes/<slug>/index.html`; Chinese in `sources/<slug>/zh/narration.json`).

## What to write: `sources/topics/<topic>.json`

- One chapter per episode, in the order a reader should meet them (the simpler idea first).
- 4–7 frames per chapter. Pick the scene and step where each key idea is fully on screen; usually the last step of a scene. Skip the opening question scene. Keep the episode's own order. The chapter's last frame is the episode's answer (its last scene, at its last step), so every chapter closes its question.
- A frame's title states its claim, like a scene title. Its caption is one or two short sentences that say what the picture shows and why it matters, with the episode's real numbers.
- The frames read as one line: within a chapter each caption follows from the last, the first frame of a chapter picks up from where the previous chapter ended, and the last frame of a chapter leads to the next when it can.
- Write the Chinese captions as Chinese (`title_zh`, `say_zh`, `label_zh`), not translations; keep the English terms engineers use (batch, kernel, scale, warp, cache, bandwidth, all-reduce…), as the episodes do.
- `label` is the short chapter name on its tab (2–5 words).
- `lede`: two sentences, what the chapter covers and that each part links to the full narrated episode.

## Build and check

```bash
cd ~/Desktop/infra201
python3 scripts/topic.py build <topic>
python3 scripts/catalog.py build && python3 scripts/catalog.py check
```

`topic.py` stops with an error when a frame names a scene that doesn't exist. Check each step number against the scene's step count. The lead reviews the pages in the browser.

## Do not

- Edit episodes, their sources, `scripts/`, `assets/`, `plugin/`, skills, or another topic's spec.
- Run git commands that change the repository, use the browser pane, or start a server.

## Report

The topic, the frames per chapter (scene and step), and anything in an episode that looked wrong while you read it.

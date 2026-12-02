---
name: infra201
description: Make, update or publish an Infra 201 episode, a short animated explainer of one AI-infrastructure problem (quantization and number formats, precision, storage, communication, kernels, training and inference systems), stored in the infra201 repository and published to its site. Use whenever the user wants to add something to Infra 201, turn an explanation, a chat animation or a topic into an Infra 201 episode, fix an existing episode, or publish the collection.
---

# Infra 201 episodes

Infra 201 is a collection of short animated explainers. Each episode explains one problem that comes up in AI infrastructure work, for an engineer who knows the basics (what a float's exponent and mantissa are, what a GPU kernel is) but not the details of this problem. The site is https://ziming-zh.github.io/infra201/ and the source is https://github.com/ziming-zh/infra201.

## 1. Find the repository

- Use `$INFRA201_DIR` if it is set, otherwise `~/Desktop/infra201`.
- If the folder does not exist, clone it there: `git clone https://github.com/ziming-zh/infra201 <dir>`.
- Run `git pull --ff-only` before changing anything. If the tree has uncommitted changes you did not make, stop and tell the user what they are.

Read `README.md` and `episodes.json` to see the topics and the episodes that exist. Do not make a second episode on a topic that already has one: extend it, or link the new one to it.

## 2. Settle the episode

Before writing, decide and state in one or two lines:

- **The one question** the episode answers, as a reader would ask it ("Why does NVFP4 break batch invariance?").
- **The reader**: what they already know, and what they don't.
- **The slug**: lowercase, hyphenated, naming the topic (`nvfp4-global-scale`), not a catchy phrase.
- **The topic**: one of the keys in `episodes.json`. A new topic needs a Chinese and an English name.
- **The kind**:
  - `interactive`: one page with a stepper or a slider, and an article under it. Use this by default, and whenever the user brings an animation made in chat.
  - `talk`: a narrated talk with voice, subtitles and music, made with the `animated-talk` skill. Use it when the user asks for a talk, a video or narration.

## 3. Make it

### Interactive

- Copy `templates/interactive.html` to `episodes/<slug>/index.html`, and replace every `{{...}}` placeholder.
- When the user brings a widget made in chat, keep its code and move it into the page. The page loads `assets/infra201.css`, which provides the same color tokens, the SVG text classes (`t`, `ts`, `th`), the `c-<ramp>` node colors, buttons and range inputs.
- One frame holds one idea. Its title states a claim, not a topic. Its caption is what you would say aloud.
- Build up from what the reader knows. A concept the episode depends on gets its own frame before it is used.
- Compute every number in the page's script from the inputs (for example, a scale from an amax), rather than typing results by hand.
- The article under the widget is written for reading. Do not paste the frame captions into it. Each section opens with its point, and one key sentence can go in a `<blockquote>`.
- Link related episodes at the end of the article ("previous / next").

### Talk

- Follow the `animated-talk` skill. If it is not installed, tell the user to run `git clone https://github.com/ziming-zh/animated-talk-skills.git ~/.claude/skills/animated-talk` and stop.
- The published folder is `episodes/<slug>/`: `index.html`, `voice/`, `music.m4a` and, if made, `zh/`. Keep the talk's sources (article JSON, Chinese narration) in `sources/<slug>/`.
- Add a link back to the catalog (`../../`) at the top of the page.

## 4. Content rules

- **Say exactly what is true.** A number that depends on hardware, a library version or a configuration either cites its source or says it is approximate and what it depends on. A behaviour of one framework is named as that framework's choice, not as the format's rule.
- **Write Chinese as Chinese, and keep the English terms engineers use**: bit, batch, token, kernel, GEMM, scale, block, E2M1, prefill, decode, all-reduce. Do not coin translations for them.
- **A neutral explainer voice.** Explain to the reader, not as someone answering: no first-person answers ("I would check…"), no numbered questions, no personal pitch. No names of people, hosts or internal projects, no local paths, no email addresses. Replace them with a plain description, or drop them.
- **One episode, one problem.** Cut history, side topics and a second example.

## 5. Register and check

```bash
python3 scripts/catalog.py add --slug <slug> --title "<标题>" --title-en "<English title>" \
    --summary "<one sentence>" --topic <topic> --kind interactive|talk --tags "<a,b>" \
    [--topic-name "<中文主题>" --topic-name-en "<English topic>"]
python3 scripts/catalog.py check
```

`add` updates `episodes.json` and rebuilds `index.html` and the list in `README.md`; running it again with the same slug updates the entry. Never edit `index.html` or the README list by hand.

Then look at the page:

- Serve the repository (`python3 -m http.server` in the repo root, or the browser pane's preview) and open both the catalog and the episode.
- Step through every frame, or move every slider to both ends. Check the console for errors.
- Check light and dark mode, and a phone-width viewport (375 px): no text overlaps, no horizontal page scroll.

## 6. Publish

- Commit only this episode's folder (plus `sources/<slug>/` for a talk), `episodes.json`, `index.html` and `README.md`. Message: `Add episode: <title>` or `Update episode: <title>`.
- Push to `main` when the user asked to publish or upload (invoking this skill to add an episode counts). If they only asked for a draft, show the local page and ask before pushing.
- The GitHub Actions workflow deploys the site. Check the run, then give the user the episode's URL: `https://ziming-zh.github.io/infra201/episodes/<slug>/`.
- If the deploy fails because Pages is not enabled, tell the user to set Settings → Pages → Source to "GitHub Actions" once.

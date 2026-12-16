---
name: infra201
description: Make, update or publish an Infra 201 episode, a short narrated animation that explains one AI-infrastructure problem (quantization and number formats, precision, storage, communication, kernels, training and inference systems), in English with a Chinese version, stored in the infra201 repository and published to its site. Use whenever the user wants to add something to Infra 201, turn an explanation, a chat animation or a topic into an Infra 201 episode, fix an existing episode, or publish the collection.
---

# Infra 201 episodes

Infra 201 is a collection of short narrated animations. Each episode explains one problem that comes up in AI infrastructure work, for an engineer who knows the basics (what a float's exponent and mantissa are, what a GPU kernel is) but not the details of this problem. The site is https://aisys.me/infra201/ and the source is https://github.com/ziming-zh/infra201.

**Every episode is, by default:**
- a **narrated, animated talk** made with the `animated-talk` skill: an SVG scene player with voice, subtitles and music, **without an article** under it;
- in **English first** (`episodes/<slug>/index.html`), with a **Chinese version** (`episodes/<slug>/zh/index.html`) rewritten, not translated.

An interactive page is a rare companion, saved as `episodes/<slug>/interactive.html` and linked from the footer, only for a question the talk leaves open (§4, the insight test). It never replaces the talk.

## 1. Find the repository

- Use `$INFRA201_DIR` if it is set, otherwise `~/Desktop/infra201`.
- If the folder does not exist, clone it: `git clone git@github.com:ziming-zh/infra201.git <dir>`.
- Run `git pull --ff-only` before changing anything. If the tree has uncommitted changes you did not make, stop and tell the user what they are.

Read `README.md` and `episodes.json` to see the topics and the episodes that exist. Do not make a second episode on a topic that already has one: extend it, or link the new one to it.

## 2. Settle the episode

Before drawing, state in a few lines and show the user:
- **The one question** the episode answers, as a reader would ask it ("Why can NVFP4 give the same request different bits?").
  - **It is a representative phenomenon of one stage, not one particular bug.** A reader should come away understanding that stage of the job better (how a gradient is averaged, why a rollback must move the whole bundle), something they will meet again in other forms. Turn down a question that only exists because one piece of code got one detail wrong (a loss mask shifted by one token, a constant typed twice): the reader learns the bug and is confused by the details, not by the system. If a bug is the only way in, teach the mechanism it breaks, and let the bug be at most one case.
  - **The title is concrete.** It names the setup and what was observed (which component, what changed, the number that moved: "Why did the bill rise from 6 to 9 units when all six requests succeeded?"), not a compressed twist the reader has to decode ("Same loss, opposite update?"). The same goes for the Chinese title and the home-page summary.
- **The reader**: what they already know, and what they don't.
- **The slug**: lowercase, hyphenated, naming the topic (`nvfp4-global-scale`).
- **The topic (chapter)**: one of the ten work stages, the keys in `episodes.json`: `data-pipeline`, `model-training`, `post-training`, `evaluation-release`, `serving`, `operations` (the path a model takes from its data to users), then `gpu-fleet`, `parallelism-communication`, `kernels-numerics`, `state-recovery` (the shared ground under it). Pick the stage whose work the question belongs to. Never add a chapter: the stages are the only grouping, and they are the stations of the field guide (`sources/overview/work.txt`), where the episode also goes under one work area.
- **The spine**: 6–12 sentences, one claim each, each following from the last, as `animated-talk` describes. Build up from what the reader knows: a concept the episode depends on gets its own scene before it is used. Say the mechanism the answer turns on, and what follows from it, before any worked case; the cases check that claim. The last scene answers the opening question as a summary of what the cases checked, not as a reveal.
- **Where it sits and what to keep**: which stage of the chapter's map the question lives in, the two lines that place it (what the stage does, what goes wrong there), and the one-sentence takeaway. They go in the chapter's spec (§6), and `where.py` puts them at the start and end of the episode. The episode's first scene after them draws the mechanism the answer turns on and says, in one sentence, what follows from it (for gradients averaged across GPUs: each GPU's mean is taken over its own token count, so only summed gradients and summed counts combine into the batch mean). The scene after that introduces the case: it says which claim the case checks, what it stands for and why it is small, before any number.
- **The music style** (step 3.6).
- **The difficulty**, always one of three: `easy` (green: one idea, little arithmetic, only what the reader already knows), `medium` (yellow: several moving parts, or one prerequisite built up inside the episode), `hard` (red: a derivation, or several mechanisms the reader must hold at once). Judge it from the spine, and check it against the episodes already rated in the same chapter. It is shown as a badge wherever the episode is listed.

Keep going while the user reads the spine, and fold their answer in.

## 3. Make the talk

Follow the `animated-talk` skill for the story, the scenes, the narration and the review. If it is not installed, tell the user to run `git clone https://github.com/ziming-zh/animated-talk-skills.git ~/.claude/skills/animated-talk` and stop. Below, `$AT` is `~/.claude/skills/animated-talk`. Infra 201 makes these choices on top of it:

1. **Page.** Copy `$AT/assets/template/index.html` to `episodes/<slug>/index.html`. Set:
   - the `<title>` (`<Talk title> · Infra 201`), the description and og meta;
   - the header link `<a href="../../">← Infra 201</a>` and the date;
   - the footer links: `https://github.com/ziming-zh/infra201` ("Infra 201 · GitHub"), `../../` ("Infra 201"), and `interactive.html` ("Interactive version") if there is one;
   - **no article**: delete the `<details class="transcript">` block.
2. **The opening asks the question and nothing else.** The first scene's title is the question the episode answers, with at most one small line under it and the Play button. No hook, no teaser of the answer, no picture of the result.
3. **Scenes.** Write the story section (`ACTS`, `RAIL`, shared drawing functions, scenes) in `sources/<slug>/story.js`, and build the page with `sources/<slug>/build.py`, copied from `sources/nvfp4-global-scale/` (it sets the title, header, footer, and removes the article). Draw an element that carries across scenes with one function at one place. Compute every number shown or said from its inputs in the script, so the picture and the narration cannot disagree.
   - **Each scene grows out of the last one**, unless it starts a new topic: it opens on the previous scene's key element, drawn by the same function at the same place, is marked `cont: true`, and moves that element aside (`m`) before the new content enters. Its first narration sentence says what it takes from the last scene. See `$AT/references/scenes.md` §5.
4. **Chinese.** Keep the Chinese sources in `sources/<slug>/zh/`: `narration.json` and `strings.json`. Run `python3 $AT/scripts/make_zh.py --src episodes/<slug>/index.html --narr sources/<slug>/zh/narration.json --strings sources/<slug>/zh/strings.json`. In `strings.json`, map the header and footer links to `../../../zh/` (the Chinese home, one level deeper), `interactive.html` to `../interactive.html`, and the date. Read every warning: a "not found" means a stage string or link stayed in English. Two warnings are expected: the article's summary text and the chapter-card template literal, when the talk has no chapters.
   Then run `python3 scripts/where.py <slug>`: it adds the episode's opening on the whole job (`where`, right after the question) and its closing takeaway (`take`, after the last scene), in both languages, from the episode's chapter in `sources/topics/<topic>.json` (§6). make_zh warns "no Chinese narration for scene where/take" when the English page already has them; that is expected.
5. **Voice**, as `animated-talk` specifies: English with edge-tts `en-US-AndrewMultilingualNeural` at rate 0, Chinese with edge-tts `zh-CN-YunjianNeural` at −4% (both are `make_voice.py`'s defaults).
   ```bash
   python3 $AT/scripts/make_voice.py --page episodes/<slug>/index.html --engine edge --voice en-US-AndrewMultilingualNeural --rate 0 [--say sources/<slug>/say.json]
   python3 $AT/scripts/make_voice.py --page episodes/<slug>/index.html --lang zh [--say sources/<slug>/zh/say.json]
   ```
   When a voice mispronounces a term, add `[regex, replacement]` pairs to `sources/<slug>/say.json` (English) or `sources/<slug>/zh/say.json` (Chinese), and pass that file with `--say` on every run in that language (the clip cache keys on the spoken text, so one run without it remakes those clips wrong). Spell Greek letters, symbols and code identifiers as words (`["λ", "lambda"]`, `["__syncthreads", "sync threads"]`). The service drops requests now and then: `make_voice.py` retries, keeps every clip it made, and lists the clips that still got no audio. Run it again until none are listed; a sentence that fails on every run needs rewording (then change the Chinese narration and the story's number check to match). Re-run both languages after every narration change. edge-tts uses Microsoft's read-aloud service, which is not an officially licensed API; it suits public narration only.
6. **Music.** Each visit plays one of the study loops in `assets/music/` (study, library, notebook, evening), picked at random by the player; `scripts/theme.py` wires this into every page, and the page's own `music.m4a` is only the fallback. Make that fallback with the `study` style:
   ```bash
   python3 $AT/scripts/make_music.py --style study --out episodes/<slug>/music.m4a
   python3 $AT/scripts/levels.py episodes/<slug>/music.m4a episodes/<slug>/voice/start-0.m4a
   ```
   The music should sit about 15 dB(A) under the voice while it speaks and about 9 between clips. Record the style with `--music` when registering.

## 4. When the author corrects something

Every correction is a rule for the whole series, not a fix for one page. When the author points out a problem in one episode:
1. Find its cause, and fix it in that episode in both languages (stage, narration, voice).
2. Look for the same problem in every other episode, and fix those too.
   A general comment (pacing, missing context, no takeaway, how a term is read aloud, how a scene is entered) is about the whole series even when it is shown on one page: the flagged page is one instance. Re-review every sample, not only the pages that obviously share the flaw: all episodes, all chapter overviews, the field guide and the home pages. Change each one that would read better under the new rule. With many pages, give the chapters to parallel workers with a brief (`sources/BRIEF-topics.md`, `sources/BRIEF-episodes.md`) and review what they return.
3. Write the rule into this skill, and into `animated-talk` when it is about talks in general (its principles, the reference it belongs to, or the template when it is mechanical).
4. Tell the author which episodes and which skills you changed.

Rules learned so far:
- The opening scene asks the question and nothing else; the last scene answers it.
- Scenes in one topic grow out of each other (carried element, `cont: true`, a linking first sentence); only a new topic cuts.
- No article under the talk.
- English is the default page; Chinese is a rewritten version, not a translation.
- Every episode is a narrated talk with voice and music; an interactive page is only a companion.
- An interactive page exists only if it passes the insight test: by acting, the reader finds out something the talk didn't let them predict. The author found the companion pages pointless ("too many toggles", "just fiddling with toggles, no insight"): of 45 tool pages built as live simulations, dashboards, consoles, profiler views, benches and trajectory viewers, each with a walkthrough, 7 passed, and the rest were deleted with every link to them (the talk's footer link and its Chinese string, the field guide, the home pages, the README, the sources). A page that passes is one question and one action, `sources/<slug>/insight.js` built by `scripts/lab.py` with `templates/insight.html` and `insight-kit.js`. The question builds on the talk's result and moves one input; the reader picks one of 2–4 predictions before the figure shows; the reveal gives the result and why with computed numbers; one slider shows where the talk's result stops holding (a crossover, a narrow window, a regime that flips, a ranking that reverses). No other controls, quizzes, cards or walkthrough. Keep the talk's own model and numbers, and don't add a mechanism the talk set aside: the reader must be able to reason to the answer from the talk and the setup line. `sources/BRIEF-insight.md` is the brief for a worker; `scripts/insight_check.py` checks the shape, the text budget and every value in both languages. The field guide lists the questions themselves, not "Try" buttons (`scripts/overview.py`). The RL illustrated notes (`scripts/rl_notes.py`) are reading pages: a figure whose control teaches something gets one prediction in front of it (`predict` in `assets/rl-notes.js`); the others are still figures, without controls. The earlier formats and the walkthrough are recorded in `animated-talk`'s `references/interactive.md`.
- English is voiced by edge `en-US-AndrewMultilingualNeural`; Kokoro `af_bella` sounded flat and sleepy, and every episode was re-voiced.
- Every chapter (topic) opens with an overview that takes each question from the whole job down to the example and back: the chapter's map with the question's stage lit and the camera pushing in, the case on an earlier scene of the episode, the answer on the scene that carries it, and a takeaway on the map, about a minute per question; the reader zooms in to watch any of these places in the episode (`sources/topics/<topic>.json` → `topics/<topic>/`).
- In an overview, each question opens on its own card that states the question in full (`ask`), before the map or the case. Without it the questions run together, and the viewer hears the context without knowing what is asked.
- An outcome that depends on a check is shown being checked: who asks, what each side answers, what is compared, and what happens when one answer is wrong ("each replica reports its committed step and version; one stale answer, and nobody switches"). "All confirmed, so the group switches" reads as automatic, and leaves the viewer asking how they all confirmed. Draw the check too (a tally that fills, a reply per party).
- Big picture first, then zoom in, then back out, in the overview and in every episode: the reader must always know which part of the training or serving job a picture belongs to. Never open on numbers, symbols or a toy model; a toy model says what it stands for and why it is small ("to check every number by hand, shrink the model to one weight"). Every question ends on a takeaway the reader can apply to their own system, not a recap of the numbers.
- English is written as spoken English, told from the story, not in the shape of the Chinese: the Chinese reads smoothly, the same structure in English reads as AI-flavored (strings of short declaratives, an instruction before its reason, four-item lists, noun stacks, colon pivots, "X, not Y" maxims, riddle titles). `references/english.md` gives the rules, before/after examples from this site, what a rewrite may not change, and a checklist; every English text on the site follows it. An interactive page says in its first lines what the reader is deciding and what each control changes.
- Symbols must read as what they are: in the mono font θ looks like 0 ("L = θ" read as "L = 0"). Use a word or a plain letter ("Weight w = 2", "loss = 3w"), with names that match the labels on screen.
- "GPUs" is voiced as "G P U's"; "G P Us" made the voice say the word "us" (`make_voice.py`'s default rules).
- No filler about the talk itself: no "this episode asks one question", "in this chapter", "N questions in all", "zoom in to watch the full episode", "to answer it, we…", "the next episode…". An overview opens by reading its questions. The opening states the question; every sentence after it says something about the problem.
- The site's colors are its own, warm paper by day and a chalkboard by night (`assets/theme.css`, inlined into every page by `scripts/theme.py` from each `build.py`); never pure black and white. Pages follow the system setting until the reader presses the ☾/☀ button in the top bar, which pins light or dark for the whole site (`assets/theme.js`: `theme.py` inlines it with the palette; the home pages, the field guide and the notes pages load it from `assets/`). A picture with a dark variant uses `<picture><source media="(prefers-color-scheme: dark)">`, which the switch follows; a color rule for dark mode needs both `:root:not([data-theme="light"])` inside the media query and `:root[data-theme="dark"]`.
- Music is for studying, and varies: every visit picks one of the study loops in `assets/music/` at random. To add a loop, add a style to `$AT/scripts/make_music.py`, render it to `assets/music/<style>.m4a`, check it with `levels.py`, and re-run `python3 scripts/theme.py` over every page.
- English and Chinese are separate sites: `index.html` and `zh/index.html`, and a Chinese page links only to Chinese pages.
- One grouping only: the ten work stages are the home page's chapters and the field guide's stations. A batch of new episodes, or episodes with an experiment (the simulated cases), is never a chapter of its own; an experiment is a feature of an episode, listed under its stage.
- A chapter's poster on the home page has a fixed shape: title, one sentence, the button and one picture. Its questions are listed under it, folded after three when there are more than four.
- Every episode has a difficulty (easy green, medium yellow, hard red), chosen when the episode is settled and shown wherever it is listed.
- **Mechanism and answer first, then the case.** Right after `where`, one scene draws the mechanism the answer turns on and says what follows from it; the toy case comes next and checks that claim. When the case runs through several variants, sort them by what each one checks (a wrong log, a changed gradient, a slower step), open each group with that question in its first sentence and its title, and start a new scene, not `cont: true`, when the episode moves to a different sub-question. An episode on a loss reduced twice (since deleted) went question → toy model → seven scenes of arithmetic → the rule in the last scene, and the author could not tell what the numbers were meant to show. Four causes, each now closed: "the last scene answers the question" was read as "hold the rule back until the end"; "the first scene after `where` introduces the case" skipped the mechanism; the opening question did not name the distinction the answer depends on (which loss: the one behind backward or the logged copy); and `cont: true` on every scene hid the switch from one sub-question to the next. Check a spine by reading its first three sentences after the question: if they hold only numbers, the claim is missing.
- **The case's twist gets its reason, and the obvious answer its refutation.** When a case has one odd feature the answer turns on (an image the sampler draws twice), the line that introduces it says why a real system has it (on purpose, to balance classes). When an engineer's first guess is wrong (skip what was already read), the episode, and the overview's answer, say why it fails before giving the fix. The data-pipeline overview stated "P comes up twice" and skipped the scene where the guess fails; the author read the question as common sense and asked why it was being made at all. `sources/BRIEF-topics.md` has the rule for overview lines.
- Cases with numbers are made up for the episode and labelled "simulated case" / "模拟案例". No story that tracks one made-up document through the system ("沿着一份报告"). Name a specific product only when the point needs it.

When a fix lands in the `animated-talk` template or scripts, rebuild every talk episode so they all get it: for each slug, `python3 sources/<slug>/build.py`, then `make_zh.py`, then `scripts/where.py`, then `check_scenes.py`. The narration is unchanged, so the voice clips stay as they are.

To build several episodes at once, give each worker `sources/BRIEF-episodes.md` plus its slug, topic, music style and an outline of the answer; the workers don't touch the catalog or git, and you review, register and commit each episode as it comes back.

## 5. Content rules

- **Say exactly what is true.** A number that depends on hardware, a library version or a configuration either cites its source or says it is approximate and what it depends on. A behaviour of one framework is named as that framework's choice, not as the format's rule.
- **English is written as English** (`references/english.md`): from the story, to a person, with reasons before instructions, connectives between sentences, short lists, verbs over nouns, plain titles. Write it first and check it against that page; never derive it from the Chinese line. For a pass over many pages, give workers `sources/BRIEF-english.md`.
- **Chinese is written as Chinese, and keeps the English terms engineers use**: bit, batch, token, kernel, GEMM, scale, block, E2M1, prefill, decode, all-reduce. Do not coin translations for them.
- **A neutral explainer voice.** Explain to the reader, not as someone answering: no first-person answers ("I would check…"), no numbered questions, no personal pitch. No names of people, hosts or internal projects, no local paths, no email addresses.
- **One episode, one problem.** Cut history, side topics and a second example.

## 6. The chapter's overview

Each topic (chapter) opens with an overview at `topics/<topic>/` (and `zh/`). It does not open on a list of the questions. Its opening first demos the job: the title with the job's stages (`start`), the work moving through those stages and why the job matters (`job`), then the stages one by one with each question hung under the stage where it happens (`stops`). After that, each question, in reading order, goes from the whole job down to the example and back up, in four scenes whose title is the question:
- `q<n>-ask`, **the question**: its own card, with which question this is and the question in full, read aloud (the spec's `ask`: the situation and what is asked, at most 30 words, clearer than the title). Without it the viewer hears the map and the case before knowing what is asked, and one question runs on into the next.
- `q<n>`, **where**: the chapter's **map** (the job as 4–7 stages, drawn by `scripts/jobmap.js`) with this question's stages lit; step 0 says what the stage does, step 1 pushes the camera into it and says what goes wrong there.
- `q<n>-setup`: the case, on an earlier scene of the episode (`at` picks which of its steps to play).
- `q<n>-answer`: the answer, on the episode scene that carries it, narrated so that it follows from the setup.
- `q<n>-take`: the whole map again, with the takeaway under it.

About a minute per question. Zoom in jumps to that place in the full episode (`episodes/<slug>/#<scene>`, `#where`, `#take`). It uses the same player as an episode: voice, subtitles, music. The episode itself opens and closes on the same where and take scenes (`scripts/where.py`), so the chapter and its episodes say the same thing.

- Its source is `sources/topics/<topic>.json`; `sources/BRIEF-topics.md` says how to write it, and `scripts/topic.py`'s docstring gives the format: the `map`, and per episode its `where` (stages and two lines), `setup` (scene, 1–3 lines), answer (`scene`, up to 4 lines and 75 words) and `takeaway`, at most 140 words in all (`topic.py` checks these and the step counts). The opening comes from the spec's `intro` (`open`, `flow`, `why`) and a `say` line on each map stage that holds questions; `topic.py` refuses a spec without them.
- `poster` in the spec names the chapter whose page is drawn, at its last step, beside the questions on the home page: pick one with a clear picture.
- Build, voice and score it like an episode:
  ```bash
  python3 scripts/topic.py build <topic>          # both languages, the posters, and sources/topics/say/<topic>.{en,zh}.json
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --engine edge --voice en-US-AndrewMultilingualNeural --rate 0 --say sources/topics/say/<topic>.en.json
  python3 $AT/scripts/make_voice.py --page topics/<topic>/index.html --lang zh --say sources/topics/say/<topic>.zh.json
  python3 $AT/scripts/make_music.py --style study --out topics/<topic>/music.m4a   # once per topic
  python3 $AT/scripts/check_scenes.py topics/<topic>/index.html topics/<topic>/zh/index.html
  ```
  The say files are the union of the episodes' own `say.json`: fix a pronunciation in the episode, then rebuild the topic.
- The field guide (`overview/`, built by `scripts/overview.py` from `sources/overview/`) narrates its map from `sources/overview/tour.txt`; after changing that file run `python3 scripts/overview_voice.py`.
- When you add an episode, add it to `sources/overview/work.txt` under its work area, add its chapter to the stage's spec where it reads best, rebuild the topic and the guide (`python3 scripts/overview.py`), and re-voice the topic (unchanged sentences keep their clips).
- When an episode's scenes or stage text change, rebuild its topic (`topic.py` stops if a page names a scene that no longer exists or whose step count changed). When a chapter's map, where lines or takeaways change, run `scripts/where.py` on its episodes and re-voice them too.
- `catalog.py check` fails when an overview is missing an episode, isn't built, or lacks music or a clip for any scene.

## 7. Home pages

`catalog.py build` writes two home pages, `index.html` (English only) and `zh/index.html` (Chinese only), from `scripts/index.template.html` and `assets/home.css`. English and Chinese never share a page: every link on a Chinese page goes to Chinese pages (episodes' `zh/`, overviews' `zh/`, `../../../zh/` from an episode), and the only crossing is the EN / 中文 switch. Each chapter is a poster that plays its overview: the chapter's questions in large type beside one picture, so the questions read at a glance; under it, one row per episode (short label, one-sentence summary) that zooms into that episode.

## 8. Register and check

```bash
python3 scripts/catalog.py add --slug <slug> --kind talk --topic <topic> --difficulty <easy|medium|hard> --music <style> \
    --title "<English title>" --title-zh "<中文标题>" \
    --summary "<one English sentence>" --summary-zh "<一句中文>" --tags "<a,b>"
python3 scripts/catalog.py check
```

`add` updates `episodes.json` and rebuilds both home pages and the list in `README.md`; running it again with the same slug updates the entry. `add` refuses a new episode without `--difficulty`. `check` fails if a talk lacks its Chinese page, its music or its voice clips, or if any episode has no difficulty. The difficulty badges (Easy / Medium / Hard, 简单 / 中等 / 困难) on the home pages and the topic overviews come from `episodes.json`: after changing one, run `catalog.py build` and `topic.py build <topic>`. Never edit the home pages or the README list by hand.

Run `python3 $AT/scripts/check_scenes.py episodes/<slug>/index.html episodes/<slug>/zh/index.html` (script errors, unparsable scenes, elements under the subtitles, and the story's own check that the narration's numbers match). Render `render_cuts.py` (every continuous cut, end beside opening: nothing may jump) and `render_steps.py` (every step) and look at them. Then review it as `animated-talk` asks: serve the repository root (`python3 -m http.server <port> --bind 127.0.0.1`), step through every scene in English and in Chinese, watch each transition (a carried element must not jump), play some clips, check the console, and check a phone-width viewport.

## 9. Publish

- Commit only this episode's folder, `sources/<slug>/`, the topic's overview (`sources/topics/<topic>.json`, `sources/topics/say/<topic>.*.json`, `topics/<topic>/`), `episodes.json`, `index.html`, `zh/index.html` and `README.md`. Message: `Add episode: <title>` or `Update episode: <title>`.
- Push to `main` when the user asked to publish or upload. If they only asked for a draft, show the local page and ask before pushing.
- The GitHub Actions workflow deploys the site. Check the run, then `curl` the English page, the `zh/` page and one clip, and give the user the episode's URL: `https://aisys.me/infra201/episodes/<slug>/`.

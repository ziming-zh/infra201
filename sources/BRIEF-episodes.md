# Brief: building Infra 201 episodes (for parallel workers)

You are one of several workers, each building one or two Infra 201 episodes at the same time in the same checkout, `~/Desktop/infra201`. The lead session reviews every episode visually afterwards, registers it in the catalog and commits. Your job is to deliver finished episode folders and a short report.

## Read first

1. `~/Desktop/infra201/plugin/skills/infra201/SKILL.md`: what an Infra 201 episode is, and the rules learned so far (§4). Follow it, except for §6 (the overview), §7 (home pages), §8 (register) and §9 (publish), which the lead does.
2. `~/.claude/skills/animated-talk/SKILL.md`, then its references `story.md`, `scenes.md` (§5 Transitions), `narration.md`, `chinese.md`, `engine.md`.
3. The finished reference episode: `episodes/nvfp4-global-scale/` (English `index.html`, `zh/`, `voice/`, `zh/voice/`, `music.m4a`) and its sources `sources/nvfp4-global-scale/`:
   - `story.js`: the story section (ACTS, RAIL, shared drawing functions, scenes). Note how a carried element is drawn by one function at one place, and how `cont: true` scenes open on it and move it aside with `m`.
   - `build.py`: assembles the page from the template and `story.js`. Copy it into your `sources/<slug>/` and change the title, descriptions and footer.
   - `zh/narration.json`, `zh/strings.json`: the Chinese version.

## What each episode must be

- A narrated animated talk in English (`episodes/<slug>/index.html`) with a Chinese version (`episodes/<slug>/zh/index.html`), voice in both, and music. No article.
- The opening scene asks the episode's question and nothing else. The last scene answers it.
- Big picture first, then zoom in, then back out. Right after the question, `scripts/where.py` adds a scene that shows the whole job with this question's stage lit and pushes the camera into it; after the last scene, it adds the takeaway on the whole job. Propose their lines in your report: which stage of the chapter's map (`map` in `sources/topics/<topic>.json`), what that stage does, what goes wrong there, and one takeaway sentence the reader can apply elsewhere. Your first scene after them introduces the case: what it stands for and why it is small, before any number or symbol ("To check every number by hand, shrink the model to a single weight").
- Symbols must read as what they are: in the mono font θ looks like 0. Use a word or a plain letter, with names that match the labels on screen.
- One running example, carried through the whole talk. Build up from what an engineer who knows the basics already knows; a concept the episode needs gets its own scene before it is used.
- Scenes grow out of each other (`cont: true`, a carried element, a first narration sentence that links back). Only the opening and the answer may cut.
- Every number on the stage or in the narration is computed in `story.js` from its inputs.
- 8–12 scenes, 2–4 steps each. Stage 1200 × 675; keep content above y = 560.
- A neutral explainer voice: no first-person answers, no numbered questions, no personal names, no paths from this machine.

## Correctness

Think each answer through before drawing. The outline you are given is a starting point from the lead, not the truth: improve it, and correct it where it is wrong.
- Check specifics you are not sure of against primary sources (vendor documentation, the paper that introduced a method). WebSearch and WebFetch are available as deferred tools.
- A number that depends on a GPU generation, a library or a configuration is stated with what it depends on, or as approximate ("on the order of"), and the narration says so.
- Say what is generally true; name a specific product only when the point needs it.

## Commands (from `~/Desktop/infra201`; `AT=~/.claude/skills/animated-talk`)

```bash
python3 sources/<slug>/build.py
python3 $AT/scripts/make_zh.py --src episodes/<slug>/index.html --narr sources/<slug>/zh/narration.json --strings sources/<slug>/zh/strings.json
python3 scripts/where.py <slug>    # the lead adds the chapter's where/takeaway lines first; until then it changes nothing
python3 $AT/scripts/check_scenes.py episodes/<slug>/index.html episodes/<slug>/zh/index.html
python3 $AT/scripts/make_voice.py --page episodes/<slug>/index.html [--say sources/<slug>/say.json]
python3 $AT/scripts/make_voice.py --page episodes/<slug>/index.html --lang zh [--say sources/<slug>/zh/say.json]
python3 $AT/scripts/render_steps.py episodes/<slug>/index.html <your-scratch>/steps   # layout, every step
python3 $AT/scripts/render_cuts.py episodes/<slug>/index.html <your-scratch>/cuts.png  # no jumps at cont cuts
python3 $AT/scripts/make_music.py --style <style> --out episodes/<slug>/music.m4a
python3 $AT/scripts/levels.py episodes/<slug>/music.m4a episodes/<slug>/voice/start-0.m4a
```

- Read every `make_zh.py` warning. Two are expected: the article summary and the chapter-card literal.
- `check_scenes.py` must report ok for both pages. It cannot see overlaps: look at `render_steps.py` output for layout and `render_cuts.py` output for jumps at continuous cuts.
- End `story.js` with a check that every number said in the narration matches the computed value (see `engine.md` §3b).
- Run `make_voice.py` only once the narration is final; it is slow. Re-run it after any narration change.

## Working files

- Keep temporary files in your own folder (for example `<scratchpad>/<slug>/`): other workers share the scratchpad.
- Keep pronunciations in `sources/<slug>/say.json` and pass `--say` on every English voice run.

## Do not

- Edit `episodes.json`, the root `index.html`, `README.md`, `scripts/`, `assets/`, `plugin/`, another worker's episode, or any skill. If a skill or the template has a problem, say so in your report.
- Run any git command that changes the repository (add, commit, mv, rm, checkout, stash). Use plain `mv` for files.
- Use the browser pane or start a web server: the lead reviews in the browser.

## Report (your final message)

For each episode, in this order:
1. slug, English title (the question), Chinese title, one-sentence English summary, one-sentence Chinese summary, topic key, tags, music style, and a proposed difficulty (`easy`, `medium` or `hard`, as the `infra201` skill defines them) with one line of reason;
2. the spine: one line per scene, with what each scene carries over from the last;
3. facts you checked, with the source, and anything you are still unsure of;
4. the output of `check_scenes.py` and of `levels.py`, and any `make_zh.py` warnings beyond the two expected;
5. problems you found in the skills or the template.

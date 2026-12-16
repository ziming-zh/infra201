# Brief: rebuild an interactive page as one question and one action

Infra 201 (this repository) makes short narrated animations about AI infrastructure, in English and Chinese. An episode can have an interactive companion page, `episodes/<slug>/interactive.html` and `zh/interactive.html`.

## Why

The author opened the companion pages and found nothing to learn from them. One page had three toggles giving eight combinations, a quiz, three question cards and two replays, and its "experiment" was picking the obviously wrong option and watching it fail. The author's words: "I'm the reader and I don't get what there is to learn here; it's just fiddling with toggles; there's no insight."

So a page now exists only if it passes one test:

> **By acting, does the reader find out something they could not have predicted from the talk?**

Usually the reader predicts, and the result goes against intuition. Of 60 pages, about 10 passed. Most of the ones that pass share a shape: the talk states one point, and the page's one control shows where that point stops holding, which the talk never says. That place can be a crossover, an optimum, or a regime that flips with load.

## The format

`scripts/lab.py` builds `sources/<slug>/insight.js` with `templates/insight.html` and `templates/insight-kit.js`. Read the kit's header comment: it documents `INSIGHT`.

The page has:
1. **The question** as the heading, and one sentence of situation.
2. **2–4 predictions**. The figure stays hidden until the reader picks one.
3. **The reveal**: "Right." or "Not quite.", then the result at the question's point and the reason, with every number computed.
4. **One control**, a slider over `x.steps`, and one figure: up to 3 lines across the slider's range, the current value marked, and an optional horizontal limit. Under it, a caption computed at the current value.
5. **One line** saying what to drag and what to look for.
6. **The assumptions**, folded.

There are no other controls, no question cards, no stage chips, no walkthrough and no log.

The finished example is `sources/training-memory-peak/insight.js`. Read it whole before writing. Its question builds on the talk's result ("Checkpointing lowered the peak by only 0.5 GiB at 2,048 tokens. What does it save at 1,024?"). Its answer goes against intuition ("Nothing at all"). Its control shows where the talk's point stops holding: from about 1,700 tokens checkpointing starts to help, and from about 3,400 it saves all it frees.

## How to write it

- **Start from the episode's own model.** The talk's `sources/<slug>/story.js` computes every number it shows; port the arithmetic you need into pure functions in `insight.js`. (Some episodes had an older interactive page whose model is still in git history, at commit b9590af, under `sources/<slug>/`.)
  - Keep the episode's numbers. The point the talk makes must come out exactly as the talk says it, checked against `sources/<slug>/story.js`.
  - A process with random arrivals becomes a deterministic formula, its back-of-envelope. Don't run a simulation per slider value.
- **Ask a question the talk didn't answer.** Read the story to see what it already says. Then use the model to find the value where the answer changes: a crossover, an optimum, or a range where the talk's result stops holding.
  - The question names the talk's result and moves one input.
  - The right answer must be one most readers would get wrong. Pick the distractors from the intuitive answers.
  - If the model has no such point, say so in your report instead of inventing one.
- **Make the control the input that moves the answer.** Choose steps that cover both sides of the change, and use a log scale for sizes that span decades.
  - The lines are the quantities the question compares, at most 3.
  - The caption says, with numbers, what holds at the current value, and why.
- **Compute every number.** Nothing a model computes is typed into the text.

## Language

- **English** is spoken English, told from the story. Read `sources/BRIEF-english.md` and follow it.
- **Chinese** is written as Chinese, not translated. It keeps the English terms engineers use (batch, token, kernel, KV cache, prefill, decode, FP8, GiB).
- The voice is neutral: no "I", no "we", no "you'll see".

## Check

```bash
python3 scripts/lab.py <slug>              # builds both languages; insight.js wins over the older sources
python3 scripts/insight_check.py <slug>    # shape, budgets, finite numbers at every value, both languages
```

Then open the built page, in both languages, and check:
- the right choice is the one the model computes;
- the reveal's numbers match the figure at `x.value`;
- the caption reads correctly at both ends of the slider.

Use `?reveal=1` to skip the prediction. The page can't be served from the sandbox, so do this check by evaluating the same functions with `osascript -l JavaScript`, as insight_check.py does.

## Constraints

- Write only `sources/<slug>/insight.js`, and build the two pages with lab.py.
- Don't edit the kit, the shell, lab.py, the checkers or any other page.
- Don't commit or push.

## Report

End with:
- the question;
- the choices, and which is right and why, in one line;
- what the control shows that the talk didn't say;
- the check output;
- anything in the model you had to simplify.

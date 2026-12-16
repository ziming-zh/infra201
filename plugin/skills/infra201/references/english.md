# Writing the English

Everything a reader sees or hears in English follows this page: the narration, scene titles and stage text of every episode, the chapter overviews (`sources/topics/*.json`), the field guide (`sources/overview/`, `overview/overview.js`), the interactive pages (`sources/<slug>/experiment.js`, `lab.html`, `sources/rl-notes.json`, `templates/`), the home page and the README.

## Why the English read as "AI-flavored"

The English was drafted next to the Chinese and kept its shape. Chinese explains by topic and comment, lists what to check, and closes on a balanced maxim; that reads smoothly in Chinese. The same shape in English reads like a checklist written by a machine:

- strings of short declaratives with nothing joining them ("The model needs 50 ms. The old release queues for 20 ms. The first attempt still runs.");
- an instruction before its reason ("Line up every worker on one timeline before changing how the batch is split.");
- lists of four or five nouns ("Join the sampled policy version, action mask, tool result and reward by trajectory.");
- nouns where English uses verbs ("GPU time lost to input stalls", "Retained tokens/h");
- colon pivots and balanced aphorisms ("Those are gradients, not losses: keep the two pairs apart."; "Replay removes launch gaps; fusion removes memory traffic.");
- "X, not Y" as the default way to end a thought, in every takeaway;
- a hedge stuck on the end ("…, though an adaptive optimizer may respond differently.");
- titles written as riddles ("Who can replay yesterday's batch?").

A first count over the episodes and chapter overviews (1,760 spoken lines) found 465 sentences under six words, 279 colon pivots, 51 semicolons, 39 "X, not Y" and 77 lines that open on Compare / Check / Count / Keep / Track / Measure, with about 10 *so / but / because / since* per 100 sentences. After the rewrite to these rules: 125 short sentences, no colons or semicolons in narration, 4 "X, not Y", 14 such openers, 37 connectives per 100 sentences, and an average sentence of 16 words instead of 11.

## Write from the story, not from the Chinese line

Read the scene's picture and its point, then say it the way you would explain it to a colleague at a whiteboard. Don't translate the Chinese, and don't keep its sentence order: English explains by **cause and consequence told to a person**. The English and the Chinese only have to agree on what each step shows and what it claims.

## The rules

**A person in a situation.** Open on the reader's job, then the trouble, then the small case. Address the engineer as *you* when it is about their system ("If you change how the batch is split…"). Use *we* only while working a calculation together ("we get eight"), and never *I*. A title never says *we*: "Why train an actor if you already have a critic?", not "…when we have a critic?". Name who does what: "the loader reads ahead of training", not "prefetch runs ahead".

**Reasons before instructions.** Say why before what to do. Before: "Line up every worker on one timeline before changing how the batch is split." After: "If one GPU is still busy while the others wait, a new split might just move the wait around. So first put every GPU on one timeline and see who is waiting for whom."

**Connectives carry the logic.** Use *so, but, because, which means, that's why, until, unless, then*. Two plain declaratives side by side with no link is the commonest tell: join them, or make the second follow visibly from the first.

**Vary the sentence length.** A short sentence is a beat. Use one when something lands ("The gradient is still two."), not three in a row. Most spoken sentences run 10 to 22 words.

**Lists of three at most,** and only when every item matters at that moment. Otherwise name the item that matters and gather the rest ("the weights, the optimizer and the rest of the training state"). When the point is the whole set (the four parts of a release, the eight values of a grid), let the picture carry the list and say what the set is for, or split it into pairs across sentences.

**Verbs over nouns.** "how long the GPUs sat waiting for data", not "input stall time"; "the tokens you kept per hour", not "retained token throughput". Metric names on screen may stay short, but as plain words ("Kept tokens per hour").

**No colons or semicolons in narration.** They don't survive being read aloud. A colon pivot becomes *so* or *because*; a semicolon becomes two sentences or *but*. Stage labels that are formulas or name–value pairs ("a₁ = A: fixed") may keep theirs.

**Ration "X, not Y"** (and "X rather than Y", the same shape). It is a fine way to correct a misconception, once. Not as the default shape of a takeaway, a title or a check. In a chapter, most takeaways should say what to do and why ("When a job resumes, start from the samples the checkpoint counted, because the loader has usually read past them."). Vary that shape too, or a chapter of takeaways all reads "do X, because Y": lead with the condition ("When a GPU lags, …"), give the reason as *since* or *so*, or state the fact the reader should act on ("A queue only counts names, so cap the buffers.").

**A caveat earns its own sentence or goes.** If it changes what the viewer should do, say so and why ("An adaptive optimizer like Adam rescales the step, so check the update, not just the gradient."). If not, cut it.

**Spoken English.** Contractions where a person would use them (it's, doesn't, won't, that's, here's). Numbers the way the voice reads them. No parentheses, no symbols the voice can't say.

**Plain titles.** An episode title is the question as a reader would ask it, in plain words ("Can you rebuild yesterday's batch exactly?"). A scene title is the scene's claim in under about eight words, sentence case, no colon ("A second sum counts the replicas again").

**Words to avoid** unless they are the technical term: ensure, leverage, robust, crucial, key (as an adjective), notably, essentially, simply, just, actually, really, in practice, under the hood, it turns out, the catch, the trap, here's the thing, seamless, landscape. *Just* for a position or a time ("just above the midpoint") is fine; prefer *right before* to *just before*. One metaphor family per episode at most (bills, budgets, paying for something), and only if it helps.

**Interactive pages say what the reader is deciding.** The first lines say what question the page answers and what each control changes, before any number. Before: "Six questions arrive in one window. A started attempt costs one credit. The model needs 50 ms…" After: "Is a retry worth what it costs? Six requests arrive together, and every attempt that starts is billed, even one the client gives up on. When a first attempt runs past the timeout, the client retries once on the old release, while the first attempt keeps running. Move the sliders to see how many requests finish in time, and what you pay for them."

## Examples from this site

| Before | After |
| --- | --- |
| Data comes first. Record each sample's source version, how it was split and which part went into training, so the same example can be rebuilt tomorrow. | It starts with the data. If you can't rebuild a sample exactly, you can't tell later whether a bad step came from the data or the code. So keep track of where each sample came from and how it was cut up. |
| Their derivatives with respect to w are one and three. Those are gradients, not losses: keep the two pairs apart. | Their gradients with respect to w are one and three. Keep those apart from the losses, two and six, because from here on the losses and the gradients take different paths. |
| To measure who falls behind, follow one simulated hour and count only the tokens whose updates reach the final checkpoint. The original loop processes 100 thousand tokens a minute. | Picture one hour of training on the same GPUs. The original loop gets through 100 thousand tokens a minute. What counts, though, is how many of those tokens are still in the checkpoint when the hour is up. |
| Who can replay yesterday's batch? | Can you rebuild yesterday's batch exactly? |
| Replay mismatches · Input wait | Replay mismatches · Time waiting for input |

## Where the rules pull against each other

- **Read across the seams.** An episode's spoken opening question, the chapter's `where` lines and the episode's first own line are heard back to back but written in different files. `where` line 1 describes the trouble as a situation; it should not ask the opening question again in other words. The episode's first own line zooms into the picture rather than restating the `where` lines, and doesn't start with the same word as the line before it (*So*, *Now*).
- **A step that only shows an action.** If the picture at a step is just the next move ("raise the limit to 2"), give the reason on the step before or after; the scene as a whole still goes reason → action.
- **A scene's last line may be plain advice** when the scene has already given the reason.
- **Word limits.** A chapter question has about a minute (≤ 140 words). Connectives cost words, so cut in this order: a number the picture already shows (setup lines can be the shortest, since the scene carries the numbers), then a clause that repeats the `where` lines, and only last a *because*. A bare beat ("Same value, different bits.") is fine once, when the picture makes the contrast.
- **Numbers fixed by the check.** The narration-number check fixes which digits a line says and in what order, and the Chinese page shares it. Rebuild the sentence around the digits; say a number a second time in words ("that much", "the same two") rather than adding a digit.
- **Apostrophes in code strings.** Inside a single-quoted JavaScript string, write ’ rather than '.

## What may not change

The animation fixes the structure, so a rewrite keeps:
- the scenes and the number of steps in each (the chapter overviews play episode scenes by step);
- what each step's picture shows: the line for a step talks about what appears at that step;
- every number: a digit said in the narration must match the computed value and the story's narration-number check (`spokenNumbers` / `expected` at the end of `story.js`);
- the stage text's meaning. When an English string on the stage changes, rename its key in `sources/<slug>/zh/strings.json` (the Chinese value stays), or the Chinese page keeps the English string (make_zh reports "not found").
- the Chinese. It is written separately and stays as it is unless the meaning of a step changes.

## Checking a pass

Read each scene aloud at speaking pace, then ask:
1. Does each sentence follow from the one before, with a reason or a *so / but / because* you could say out loud?
2. Would a listener who looked away from the picture still follow?
3. Any run of short sentences, any list of four, any colon or semicolon, any "X, not Y" that isn't correcting something?
4. Is there a sentence that only exists because the Chinese has one there?
5. Does the last line of the episode answer the title's question in words the reader could repeat to a colleague?

# Craft of explorable explanations and interactive essays: how the best authors design figures, animation and pacing

Method note: I read the essays and write-ups through a text-extraction fetcher, so I saw page text, captions, control labels and the author's instructions to the reader, but not the rendered pixels. Where these notes describe colors, layout or motion that the text does not state, they are marked as inferred. I extracted the full text of two research papers (Tversky et al. 2002; Heer & Robertson 2007) and read them directly. Robertson et al. 2008, Hasler et al. 2007, Höffler & Leutner 2007 and the Mayer tallies come from abstracts and search summaries only, and are flagged where they appear. Quotations are kept to a minimum; almost everything below is paraphrase.

## Q1. How do the named masters design their figures and animations?

### Takeaway
They share one approach. Each figure carries one idea. The reader begins with a concrete, physical instance and is given direct control of time or of one input. Text and figure are tied together by matching colors and explicit "notice this" prompts. Complexity grows by adding one part per section, reusing the visual vocabulary already introduced. Ciechanowski is the purest example; Red Blob Games, Distill, Josh Comeau and Setosa apply the same approach at smaller scale.

### Cited Findings

**Bartosz Ciechanowski (ciechanow.ski)**
- *Mechanical Watch* opens with the whole movement: the reader can drag to rotate the viewing angle and use a slider to see inside. It then adds one subsystem per section in a fixed order: power (coil spring, then torsion spring, then the mainspring in its barrel), gears (a two-gear demo with dots marking rotation, then ratio, then a train), escapement, balance, mainplate assembly, click, motion works, date, keyless works, automatic winding. It closes with a scale demo, where a slider changes magnification next to a credit-card outline. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/)
- Isolation by removal: in the watch article, parts are hidden or removed to cut clutter. The mainplate is assembled one part at a time (screws, bridges and jewels revealed in turn), and in the automatic-winding section non-functional parts are removed so that only the one-way gear behavior is visible. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/)
- Time control in the watch article: a slider slows the balance wheel; a frame-by-frame scrubber lets the reader move back and forth through the escapement–balance interaction; another slider sets the speed of flowing time in the motion works. All animations run by default, and a global pause lets the reader stop them to save power or reduce distraction. Part names in the prose are color-coded to match the figures. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/)
- *Airfoil* starts from everyday intuition (wind on grass, leaves). It introduces three visual encodings of flow one at a time: fixed arrows for local velocity, with lengths scaled to avoid overlap while keeping relative length; markers that follow the air and leave ghost trails; and color for speed, later red/blue for pressure relative to static pressure, with contour lines. Each later section reuses these encodings. The first flow demo changes a single property, viscosity, with one slider. — [Airfoil](https://ciechanow.ski/airfoil/)
- Airfoil controls: sliders for speed of time, wind speed, angle of attack, thickness, viscosity and averaging-box size; drag to rotate the view; tap anywhere in the flow to drop a marker. A small hand icon in the corner tells the reader which demos accept taps. Some views start paused. — [Airfoil](https://ciechanow.ski/airfoil/)
- Airfoil directs attention in the prose: "notice", "pay close attention", "observe what happens". It warns when a visual could mislead (for example, frozen arrows while wind is still blowing), and states the takeaway after each demo. — [Airfoil](https://ciechanow.ski/airfoil/)
- *GPS* opens with a draggable view of the satellite constellation. It then drops to a toy problem: a figurine on a flat landscape with colored landmarks. One distance gives a circle, two circles give two candidate points, a third resolves the ambiguity. Time of flight comes next as a stand-in for distance, then clock bias, which is solved with an extra emitter. Only then does the problem go 3D: spheres, and a fourth emitter. Each demo adds one variable. Controls are sliders (time, altitude, clock offset, signal uncertainty), dragging (the figurine, a point on the globe), inline links that set a state, and per-figure play/pause buttons. — [GPS](https://ciechanow.ski/gps/)
- *Sound* shows a small cube of air with molecules drawn as plain spheres, motion slowed considerably, and drag-to-rotate. Molecules flash red and grow briefly after a collision, and walls glow blue when hit. A slider switches between the small cube and a cube 20 times larger. It builds step by step: molecules, then pressure in a box, then a plate pushing air in a tube, then a speaker, a pulsing sphere, a sinusoidal source, and finally an omnidirectional source with a movable ear icon (delay, falloff, interference, echo). Bold color-coded words in the text match on-screen elements (red marker, blue speaker icon, yellow ear icon). — [Sound](https://ciechanow.ski/sound/)
- Rendering: the 3D, freely rotatable views in the watch, sound and GPS articles must be rendered in real time in the browser. A search summary reports a Hacker News user noting that the WebGL code behind the watch article is human-readable and public. A secondary encyclopedia entry describes the interactive elements as custom-coded without external frameworks. A YouTube video description counts seventeen essays. A review says each post takes months. All of these are secondary. — [search summary incl. YouTube video "drag it, turn it, slide it"](https://www.youtube.com/watch?v=3jP4t9o_OSU); [Grokipedia (low reliability)](https://grokipedia.com/page/Bartosz_Ciechanowski)

**Distill**
- *Why Momentum Really Works* (Gabriel Goh, 2017) opens with a hero figure that has two live-valued sliders, step size α and momentum β, over a 2D loss landscape (contour plot). Later figures split the error into eigenvector components (three components, λ = 0.01, 0.1, 1), each contribution shown separately. Other figures include a step-size control with an optimal-step-size option for comparison, a velocity-vs-position phase diagram annotated with the spring analogy, a 2D convergence-rate map over step size and momentum with labeled regions, and a stochastic-gradient panel where small black dots show a single run. — [Why Momentum Really Works](https://distill.pub/2017/momentum/)
- Hohman et al. classify *Why Momentum Really Works* under "reducing cognitive load → mathematical notation", alongside Colorized Math Equations and Setosa's Image Kernels. — [Communicating with Interactive Articles](https://distill.pub/2020/communicating-with-interactive-articles/)
- *Attention and Augmented Recurrent Neural Networks* (Olah & Carter, 2016) uses mostly static SVG diagrams built in stages, with the prose narrating each step. For example, the Neural Turing Machine controller figure adds labeled blocks in turn: query vector, similarity, interpolation, shift filter, new attention distribution. Reads are drawn as a weighted sum over memory positions; writes are drawn as old memory moving toward a write value in proportion to the attention weight. The one documented color mapping is blue for high similarity and pink for high dissimilarity. Four preview cards at the top serve as a visual table of contents. — [Attention and Augmented RNNs](https://distill.pub/2016/augmented-rnns/)

**Red Blob Games (Amit Patel)**
- His core interaction rule: the reader changes the algorithm's inputs, for example by dragging a line's endpoints, and the diagram shows the outputs. Handles are circles with a move cursor. Parameters such as t or N are draggable numbers inspired by Bret Victor's Tangle. He builds each page by starting from a blank SVG, adding a grid, then the visualization, then interaction, and hard-codes values until they need to be parameters. — [Making of: Line drawing](https://www.redblobgames.com/making-of/line-drawing/) (created 2017, modified 2026-09-29)
- His talk notes say he treats explorables as enhancements to a text explanation rather than as the explanation itself. He alternates prose and explorables, prefers learner-controlled sliders over autoplaying animation (citing research), and wants to guide the reader through the main concepts rather than drop them into an open-ended simulation. — [Amit Patel, EDUC 432 talk notes, 2023](https://www.redblobgames.com/x/2306-educ432/)
- He names three kinds of comparison: over time (slider), across algorithms (side by side) and across inputs (one path vs. all paths). When a state space has more than two dimensions, he splits it into smaller constrained spaces and highlights the points or regions he wants readers to see. — [EDUC 432 notes](https://www.redblobgames.com/x/2306-educ432/)
- His page structure: start concrete with a simplified version of the problem, so readers can check it matches their own; assume no prerequisites; expect readers to leave via the back button at any point, so the opening section must be useful alone; make long pages that scan easily, not videos. — [EDUC 432 notes](https://www.redblobgames.com/x/2306-educ432/)
- Small craft details: one color per concept, used the same way in diagram, code and prose; inline SVG legend icons inside the text; saturated colors only for important things and only in small areas; negative space instead of borders; showing variants side by side instead of making the reader toggle; native browser controls; sliders placed below the diagram so a finger does not cover it; animated transitions for discrete jumps the slider does not pass through; deterministic algorithms so small input changes do not cause flicker. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/) (2019, modified 2026-09-29)

**Bret Victor**
- *Explorable Explanations* (2011; postscript 2024) describes three forms. Reactive documents let the reader drag numbers in the text, such as a vehicle fee in a Prop 21 analysis, and watch conclusions update. Explorable examples, such as a digital filter whose response updates as parameters change, let readers find behavior the author did not mention. Contextual information lets the reader look things up in place. Blue text quietly signals that a number can be manipulated. The 2024 postscript narrows the term to a written argument backed by visible, editable models, not just any article with interactive pictures. — [Explorable Explanations](http://worrydream.com/ExplorableExplanations/)
- *Up and Down the Ladder of Abstraction* (2011) treats a system as time, rules and data, and defines three moves: control a parameter, step up (abstract over a variable so the whole range is visible at once), and step down (pick one concrete value back out). Worked example: a car steering on a road. Time is scrubbed; the trajectory becomes one static line when abstracted over time; trajectories for many turning rates are overlaid; a metric plot shows completion time against turning rate; a heat map over turning rate × bend angle can be touched to step down into a single run. The essay argues that insight comes from moving between the levels. One line from it: "We must not be slaves to real time." — [Up and Down the Ladder of Abstraction](http://worrydream.com/LadderOfAbstraction/)
- *Kill Math* (2011; postscript 2024) argues that symbolic manipulation is a poor interface, comparable to a command line. It proposes concrete numbers, dynamic pictures and phase-space exploration instead (Scrubbing Calculator; a dynamical system with a plot for every variable and a knob for every parameter). — [Kill Math](http://worrydream.com/KillMath/)

**Nicky Case**
- *How I Make Explorable Explanations* (2017) gives a three-step recipe: start with a question the reader cares about, climb the ladder of abstraction from a concrete interactive experience such as dragging shapes, and end with an open question, often as a sandbox. Steps up should be small. The structure should be a chain of "therefore"s and "but"s rather than a list, with a new counterintuitive idea every few minutes. Case cautions against dumbing ideas down; the aim is to raise the reader's understanding. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/)

**3Blue1Brown / Manim**
- Grant Sanderson's SoME1 review (2021) praises entries with a non-obvious visual intuition at their center, clarity, strong motivation and surprise. It warns against judging work by surface visual polish, and explicitly accepts interactive pages and blogs, not only videos. — [SoME1 results](https://www.3blue1brown.com/blog/some1-results)
- Manim is his own programmatic Python animation library, open-sourced after viewers asked how he made the videos. A community fork is the recommended starting point for newcomers. — [search summary of 3b1b Manim demo page and Wikipedia](https://www.3blue1brown.com/lessons/manim-demo/)
- Hohman et al. cite 3Blue1Brown and Primer as examples of Mayer's multimedia and redundancy principles in practice: narration paired with graphics, without duplicating the same words on screen. — [Communicating with Interactive Articles](https://distill.pub/2020/communicating-with-interactive-articles/)

**Others**
- Josh W. Comeau's *Interactive Guide to Flexbox*: most widgets have one to three controls, usually for a single CSS property (direction, justify-content, align-items, flex-wrap, flex-basis, flex-grow with increment/decrement buttons). Some widgets let the reader drag items or resize the container. Before a reveal, the reader is asked to predict ("take a moment to consider" what will happen). Editable code playgrounds come later. The order runs from axes, to alignment, to sizing, to growing and shrinking, to wrapping. — [Interactive Guide to Flexbox](https://www.joshwcomeau.com/css/interactive-guide-to-flexbox/). He writes in MDX so he can embed custom React components in posts, and calls this crucial to his content. — [How I built my blog v2](https://joshwcomeau.com/blog/how-i-built-my-blog-v2)
- Setosa *Explained Visually*, Image Kernels (Victor Powell): hovering over a pixel in either the input or the output image shows how its value is computed. The text walks from one pixel's 3×3 multiply-and-sum to the whole image. Readers can choose preset kernels (blur, sharpen, sobel, outline…) or edit a custom kernel, and can upload their own image or use live video. — [Image Kernels](https://setosa.io/ev/image-kernels/)
- Seeing Theory (Daniel Kunin and team, Brown) has six chapters from basic probability to regression, three sections each, built with D3. It is now archived. — [Seeing Theory](https://seeing-theory.brown.edu/)
- The Pudding (Russell Samora, 2017) prefers native scrolling to steppers and swipe/tap navigation. Scroll-driven transitions are kept only where they carry meaning, such as change over time or movement in space; otherwise the graphics are stacked as standalone charts. On mobile, hover is replaced with fixed annotations. — [Responsive scrollytelling best practices](https://pudding.cool/process/responsive-scrollytelling/)
- Maggie Appleton: per secondary summaries, her process for drawing abstract programming ideas is metaphor first, then composition using gestalt principles, then lighting and color. She notes that a metaphor highlights what source and target share and hides what they do not. — [search summary of "How to Draw Invisible Programming Concepts"](https://maggieappleton.com/drawinginvisibles1/); [egghead case study](https://egghead.io/case-studies/maggie-appleton)

### Inferences
- Ciechanowski's figure ordering is the same in all four articles I read: the whole artifact as a hook, then a drop to the simplest toy (two gears, one landmark, one molecule, one arrow), then one added variable per figure, with the real system reassembled at the end. This resembles Nicky Case's recipe and Victor's ladder, although Ciechanowski does not, as far as I found, write about method.
- What makes these figures feel calm is largely subtraction. Parts are hidden, molecules become plain spheres, a few markers are shown instead of a full field, and time is slowed. The polish of the rendering matters less than what is left out.
- Comeau and Red Blob Games both cap controls at about one to three per widget, each tied to one concept. Distill's momentum article goes up to two sliders plus linked panels, but on the same model throughout.

### Gaps
- I found no first-person interview or method write-up by Ciechanowski. Claims about hand-written WebGL and no frameworks come from secondary sources and could not be verified against his own statement. I did not open his page source.
- The fetcher could not confirm several visual details I expected from memory. These include hover-linked eigen-components and colorized math in *Momentum*, and attention weights drawn as lines whose opacity encodes weight in *Augmented RNNs*; that page described attention as grids. They are omitted as unverified.
- No primary source by Grant Sanderson on a "concrete before abstract" rule was found in this session. Maggie Appleton's method came only from search summaries, and nothing citable on Setosa's or Seeing Theory's design reasoning turned up.
- I did not check whether Ciechanowski published new articles in 2025–2026.

## Q2. What principles recur across these authors?

### Takeaway
Nine principles recur, and each has at least two independent sources:
1. One idea per figure.
2. Concrete before abstract.
3. Direct manipulation of inputs, with outputs shown.
4. The ladder of abstraction: move between one instance and the aggregate.
5. Linked representations.
6. Progressive disclosure: one part per section.
7. A consistent visual vocabulary, especially color that matches between text and figure.
8. Restraint in color and motion.
9. Prediction before reveal.

Only the last is mainly supported by research rather than by practitioners.

### Cited Findings
- **One idea per figure / isolate one variable.** Ciechanowski's GPS demos each change one variable, and his watch article removes non-functional parts so the new mechanism stands alone. — [GPS](https://ciechanow.ski/gps/); [Mechanical Watch](https://ciechanow.ski/mechanical-watch/). Patel admits he once used too many colors and says splitting the explanation into steps, each highlighting one concept, works better. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/). Most of Comeau's widgets isolate one CSS property. — [Flexbox guide](https://www.joshwcomeau.com/css/interactive-guide-to-flexbox/)
- **Concrete before abstract.** Case says to start with a concrete, interactive experience and not to speak in abstractions before the reader has that ground. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/). Patel starts with a simplified concrete version of the problem. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/). Ciechanowski starts from grass and leaves before streamlines. — [Airfoil](https://ciechanow.ski/airfoil/). Victor argues people should not have to imagine what abstract symbols mean. — [Kill Math](http://worrydream.com/KillMath/)
- **Direct manipulation of inputs.** Patel: the reader changes inputs and the diagram shows outputs. — [Line drawing](https://www.redblobgames.com/making-of/line-drawing/). Victor's reactive documents let readers drag numbers inside the text. — [Explorable Explanations](http://worrydream.com/ExplorableExplanations/). Ciechanowski has drag-to-rotate, drag-the-figurine and tap-to-drop-marker interactions. — [GPS](https://ciechanow.ski/gps/); [Airfoil](https://ciechanow.ski/airfoil/)
- **Ladder of abstraction.** Victor's three moves: control, step up, step down. — [Ladder](http://worrydream.com/LadderOfAbstraction/). Case's recipe climbs it explicitly. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/). Patel asks which level of abstraction each diagram should sit at. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/)
- **Linked representations.** Victor's filter example shows one system as linked graphs, equations and pole plots. — [Explorable Explanations](http://worrydream.com/ExplorableExplanations/). Ciechanowski's Sound puts a collision-rate plot under the particle box and waveform plots beside each source. — [Sound](https://ciechanow.ski/sound/). Hohman et al. list "multiple representations" as a technique, citing election coverage broken down by demographics, geography and history. — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/)
- **Progressive disclosure / details on demand.** Hohman et al. devote a full category, "reducing cognitive load", to this: Shneiderman's overview-first mantra, tooltips, StretchText, preview cards, and hover-explained math such as Image Kernels and Momentum. They also cite segmenting (Mayer). — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/)
- **Consistent visual vocabulary.** Ciechanowski's Airfoil reuses its three encodings (arrows, markers, color) in every later section, and Sound uses bold color-coded words that match on-screen objects. — [Airfoil](https://ciechanow.ski/airfoil/); [Sound](https://ciechanow.ski/sound/). Patel uses the same color in diagram, code and prose, and puts inline icon legends in the text. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/). Heer & Robertson's guideline: similar operations should get similar transitions across chart types (consistent semantic-syntactic mappings). — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- **Restraint in color and motion.** Patel: bright, saturated colors only for important things and only in small areas. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/). Tversky et al.: animations should lean schematic rather than realistic, and they note that programmers tend to love graphic richness. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf). Heer & Robertson report that Zongker & Salesin recommend making all movement meaningful, dropping cartoon effects such as squash-and-stretch and exaggeration, and staging so that only one action happens at a time. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- **Predict before reveal.** Hohman et al. cite Kim, Reinecke & Hullman (2017): having readers visualize their own prediction before seeing the data improves recall and comprehension (NYT "You Draw It"). — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/). Comeau asks readers to consider what will happen before changing a property. — [Flexbox guide](https://www.joshwcomeau.com/css/interactive-guide-to-flexbox/)
- **Start with a question / end with one.** Case begins and ends with a question. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/). Patel picks topics from questions people actually ask on forums. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/)
- **The text carries the argument; the figure supports it.** Patel treats explorables as enhancing a text explanation. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/). Victor says the author must hold up their end of the conversation, and readers should not be forced to interact in order to learn. — [Explorable Explanations](http://worrydream.com/ExplorableExplanations/)

### Inferences
- "Prediction before reveal" is better supported by research (Kim et al. 2017; self-explanation, Chi et al.) than by practice: of the practitioners above, only Comeau did it visibly. Short technical explainers could adopt it cheaply.
- "Signaling" (Mayer) appears in practice as explicit "notice X" sentences plus color-matched words, as in Ciechanowski. This costs nothing and may be the single cheapest fix for busy figures.

### Gaps
- No controlled study was found that compares, for example, one-idea-per-figure against combined figures in explorable essays specifically. The support is practitioner consensus plus Mayer's coherence and segmenting results from multimedia lessons.

## Q3. How do they control pacing so the reader is never overwhelmed?

### Takeaway
The masters let the reader own time. Continuous motion gets a speed-of-time slider or scrubber and a pause, and discrete processes get steps. Text paces the figures, with one new idea per figure. Research supports learner-paced segments over continuous system-paced animation, and animated transitions of roughly one second, staged when complex. Evidence is mixed on scrolling versus stepping.

### Cited Findings
- Ciechanowski provides a speed-of-time slider in many demos, a frame scrubber for the escapement, sliders to go back and forth in time for the date mechanism, and a global pause for all animations. Some airfoil views start paused; GPS figures have play/pause buttons. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/); [Airfoil](https://ciechanow.ski/airfoil/); [GPS](https://ciechanow.ski/gps/)
- In Sound, molecular motion is shown greatly slowed so particles are visible, and the speed of time is adjustable. — [Sound](https://ciechanow.ski/sound/)
- Victor treats time as just another variable to scrub, skip, pause or jump through to events of interest, and argues one should not be bound to real time. — [Ladder](http://worrydream.com/LadderOfAbstraction/)
- Patel prefers learner control via sliders to autoplaying animation, citing research that learner-controlled animation beat system-controlled. He also adds a short animated transition when a control jumps between discrete states, so the change can be seen. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/); [Little Design Things](https://www.redblobgames.com/making-of/little-things/)
- Heer & Robertson's guidelines: use staging for complex transitions, for example separating axis rescaling from value changes; make transitions as long as needed, but no longer. Stages and the pauses between them must be long enough for accurate tracking, but transitions that are too slow lengthen task times and lower engagement. Robertson et al.'s results suggest about 1 second, and less for small movements. Their experiments used 1.25 s transitions in Experiment 1 and 2 s for multi-stage transitions in Experiment 2. They recommend slow-in/slow-out timing to improve predictability. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Hasler, Kersten & Sweller (2007), day/night animation: learner-paced groups (discrete segments, or stop/play buttons) scored higher on tests with lower cognitive load than system-paced continuous animation, even though learners hardly used the controls. (Abstract and secondary summaries only.) — [UNSWorks record](https://unsworks.unsw.edu.au/entities/publication/2b7304fd-6ef5-43a4-b013-132543c4fe59/full); [Springer review citing it](https://link.springer.com/article/10.1007/s11251-009-9119-4)
- Mayer's segmenting principle: a narrated animation works better in learner-paced segments than as one continuous presentation. — [Mayer chapter (UNH-hosted)](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)
- Scrolling vs. stepping: McKenna et al. (2017) found readers preferred step- or scroll-driven layouts to static ones, with no significant engagement difference; Zhi et al. (2019) found comprehension better with slideshow layouts than vertical scroll on desktop. — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/). The Pudding prefers native scroll to steppers, keeps scroll-linked transitions only when meaningful, and keeps steps short. — [Pudding](https://pudding.cool/process/responsive-scrollytelling/)
- Nicky Case paces by narrative: small steps up the ladder, a chain of "therefore"/"but", and a new counterintuitive idea every few minutes. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/)
- Patel reports Glen Chiacchieri's finding that readers mostly read the text and let an embedded video play out of sync. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/)
- Tversky et al.: animations must be slow and clear enough for viewers to perceive movements, changes and their timing. Many continuous events are understood as a sequence of discrete steps, so step-wise depiction may suit them better. Interactivity (stop, start, replay, zoom, reorient) may be the key to overcoming animation's drawbacks. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)

### Inferences
- A workable pacing default for a short technical explainer, synthesized from the above:
  - Narrated animation for the story, cut at segment boundaries the learner controls.
  - Lab pages with motion paused or slowed by default, a visible speed control, and a step button for discrete events (requests, kernel launches, iterations).
  - Animated transitions of roughly 0.5–1.25 s, with slow-in/slow-out, staged when more than one thing changes.
- Hasler et al.'s "rarely used the controls but still learned more" suggests the presence of a pause or step control may matter even when readers seldom touch it. This is a speculative reading of an abstract.

### Gaps
- I found no study measuring how many rows per second a reader can follow in a scrolling event log. Guidance there is extrapolated from the animation and transition research.
- I did not find Ciechanowski's default time-scale values or Distill's transition durations.

## Q4. How do they handle many items moving at once?

### Takeaway
They never ask the eye to track a crowd. They use five techniques: follow or highlight a single instance; show a small sample (a few markers) instead of the full population; slow or freeze time; replace the crowd with an aggregate (average box, color field, histogram, heat map) placed beside or over the instance view; and, for comparisons, show small multiples or overlaid traces rather than simultaneous motion. Research on trend animation supports the last point.

### Cited Findings
- Airfoil: an adjustable red averaging box shows that chaotic particle motion produces a steady mean flow. Markers are released in a line or dropped one at a time on click, giving a representative sample. Time can be slowed or frozen, and a few particles are highlighted while the rest fade. — [Airfoil](https://ciechanow.ski/airfoil/)
- Sound: instead of drawing roughly 26 million particles in the larger volume, the article follows a single enlarged molecule. Pressure is then summarized as a collision-rate plot and later as red/blue colored slices instead of individual molecules. The author also stops drawing the thin section-dividing lines once they would add clutter. — [Sound](https://ciechanow.ski/sound/)
- GPS: one orbit with a single red satellite first; then six orbital planes, where the reader can select each plane or show all; then an aggregate coverage map shaded by how many satellites are visible. — [GPS](https://ciechanow.ski/gps/)
- Victor's ladder replaces many animated runs with one static image: each run collapses to a trajectory (abstract over time), trajectories for many parameter values are overlaid, a heat map summarizes outcomes over two parameters, and touching any point drops back to one concrete animated run. — [Ladder](http://worrydream.com/LadderOfAbstraction/)
- Momentum: the error is split into eigencomponents shown individually, and the stochastic panel shows a single run as dots instead of many runs. — [Momentum](https://distill.pub/2017/momentum/)
- Patel splits large state spaces into smaller constrained ones and highlights the regions that matter. For comparison across inputs he contrasts one path with all paths, and he prefers side-by-side variants to toggles. — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/); [Little Design Things](https://www.redblobgames.com/making-of/little-things/)
- Heer & Robertson: group similar transitions (Gestalt common fate, so items doing the same thing are seen as a group); minimize occlusion; stagger movement onset with small delays when items overlap. In their experiments, tracking error grew with the number of elements in most conditions. Staged animation beat direct animation in most conditions, except a timestep scatter plot where two stages were squeezed into a short time. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Robertson et al. (2008), Gapminder-style trend animation: both static alternatives (overlaid traces and small multiples) were significantly faster than animation for analysis, and small multiples were the most accurate. Animation was enjoyed and was fastest in a presentation setting. (Abstract and summaries only.) — [Robertson et al. 2008 (Stasko PDF)](https://faculty.cc.gatech.edu/~stasko/papers/infovis08-anim.pdf). Brehmer et al. (2019) replicated on phones: small multiples were faster and more accurate for trend comparison, although users felt slightly less confident than with animation. — [Brehmer et al. 2019](https://arxiv.org/pdf/1907.03919)
- Lowe (1999), as reported by Tversky et al.: learners watching a complex animation attended to perceptually salient changes rather than thematically important ones, such as causal relations. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)

### Inferences
- The common pattern is instance next to aggregate: one highlighted entity in motion, slowed, with a static or slowly updating summary of all entities next to it, such as a counter, histogram, heat strip or queue-length plot. Ciechanowski (molecule plus pressure plot), Victor (one run plus heat map) and GPS (one satellite plus coverage map) all do this.
- If everything moves at the same time, the salient motion wins attention whether or not it is the point (Lowe). So the one thing that should move is the thing the text is talking about; everything else should be static, faded, or aggregated.

### Gaps
- No source gave a numeric limit on how many moving objects readers can track in an explanatory figure. Heer & Robertson tested up to 16–32 elements and found error rising with count, but gave no threshold.

## Q5. What mistakes do these authors and researchers warn against?

### Takeaway
They warn against nine recurring mistakes:
- Sandboxes with no question to answer.
- Interaction the reader is forced to do in order to learn.
- Too many controls, colors or simultaneous changes.
- Realistic or decorative motion instead of schematic, meaningful motion.
- Motion too fast to perceive.
- Remote side-effects between figures.
- Labels that force the eye back and forth between text and figure.
- Assuming readers interact at all.
- Abstraction before grounding.

### Cited Findings
- Victor: most interactive widgets drop the user into a sandbox to figure things out, and those are not explanations. Readers should not be forced to interact in order to learn. — [Explorable Explanations](http://worrydream.com/ExplorableExplanations/)
- Patel:
  - Readers can play with a sandbox without learning anything.
  - Labels are harder in interactive diagrams, so readers must read text to learn what blue means and then hunt for blue, splitting attention.
  - Immediate feedback is not always best.
  - Not everything benefits from interactivity.
  - He reports critics' view (Vi Hart and others) that explorables mostly serve people who already understand the topic.
  
  — [EDUC 432](https://www.redblobgames.com/x/2306-educ432/)
- Patel: too many colors; changes in one figure affecting another ("spooky action at a distance"), so each interactive section should be independent; flicker when tiny input changes flip outputs. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/)
- Tversky et al.: animations are often too complex or too fast to be perceived accurately. Even experts misperceive fast motion; galloping horses were painted wrongly before stop-motion photography. Many studies that showed animation superior were confounded, because the animated version carried more information or added interactivity or prediction. They also warn that programmers drift toward realism and graphic richness when schematic is what helps. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- Heer & Robertson: complicated transforms with unpredictable paths or several simultaneous changes raise cognitive load. Translation and expand/contract are easier to follow than rotation. Avoid ambiguous transitions, where the same animation means different things. Do not reuse a mark for a different data item across a transition. Transitions that are too slow hurt engagement. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Hohman et al.:
  - NYT internal data showed only a fraction of readers interact with non-static content (Archie Tse, 2016); Patel cites 10–15%.
  - Interactivity can distract or go unused, wasting author time.
  - Interactive articles are closer to building a website than writing a post.
  - Archival breakage and accessibility are open problems.
  
  — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/); [EDUC 432](https://www.redblobgames.com/x/2306-educ432/)
- Nicky Case: lecturing in abstractions while the reader is still on concrete ground; dumbing down; a flat list of facts with no therefore/but logic; ending on a closed conclusion. — [Nicky Case](https://blog.ncase.me/how-i-make-an-explorable-explanation/)
- The Pudding: scroll-jacking (overriding native scroll with swipe or tap); hover interactions that fire accidentally while scrolling on touch screens; scroll-driven transitions with no meaning. — [Pudding](https://pudding.cool/process/responsive-scrollytelling/)
- Sanderson: do not judge explanatory work by superficial visual pizzazz. — [SoME1 results](https://www.3blue1brown.com/blog/some1-results)
- Mayer coherence principle: extra words, pictures and sounds hurt learning. — [Mayer chapter](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)

### Inferences
- These warnings converge on one test for every moving or interactive element: which question does it help the reader answer, and is that the question the adjacent text is asking? If neither the narration nor the text points at it, it is decoration and adds load (coherence principle).

### Gaps
- I did not find Ciechanowski or Sanderson writing explicitly about mistakes they made; their warnings above are inferred from practice or are general.

## Q6. What empirical evidence exists on what makes interactive explanations effective?

### Takeaway
The evidence supports specific mechanisms more than "interactivity" or "animation" in general. Animation's average benefit over static pictures is small to moderate and shrinks in larger meta-analyses. Benefits come from learner control of pace, segmentation, signaling, removing extraneous material, staged animated transitions between related views, and prediction or self-explanation. For analytic comparison, small multiples beat animation.

### Cited Findings
- Tversky, Morrison & Bétrancourt (2002), *Animation: can it facilitate?*, IJHCS 57:
  - In studies where animation seemed superior, closer scrutiny showed the conditions were not equivalent: more information, interactivity or prediction came with the animation.
  - The authors propose two principles. Congruence: the structure and content of the external representation should match the desired internal representation. Apprehension: it should be readily and accurately perceived and understood.
  - Possible benefits are mainly for continuous change: the manner of motion and the fine timing of parts. Even there, well-schematized static diagrams with arrows may be just as effective.
  
  — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- Heer & Robertson (2007): in two controlled experiments, animated transitions between statistical charts significantly improved graphical perception compared with static cuts. Staged animation generally beat direct interpolation and was the most preferred, with exceptions when stages were crammed into a short time. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Robertson et al. (2008) and Brehmer et al. (2019): for trend analysis, static small multiples were faster and more accurate than animation. — [Robertson et al.](https://faculty.cc.gatech.edu/~stasko/papers/infovis08-anim.pdf); [Brehmer et al.](https://arxiv.org/pdf/1907.03919)
- Höffler & Leutner (2007) meta-analysis: 26 studies, 76 comparisons, weighted mean d = 0.37 in favor of animation. Effects were larger for representational than decorational animation, and larger for realistic, video-based animation. Later meta-analyses found smaller effects: Berney & Bétrancourt (2016), g ≈ 0.23 over 140 comparisons; Castro-Alonso et al. (2019), g ≈ 0.23. (From abstract and search summaries; the moderator values were not checked against the full text.) — [Leibniz-IPN record](https://www.leibniz-ipn.de/en/research/publications/instructional-animation-versus-static-pictures-a-meta-analysis); [Springer 2021 article summarizing later meta-analyses](https://link.springer.com/article/10.1007/s11251-021-09541-w)
- Hasler et al. (2007): learner-paced animation (segments, or pause/play) beat system-paced animation on test performance with lower cognitive load (abstract-level). — [UNSWorks](https://unsworks.unsw.edu.au/entities/publication/2b7304fd-6ef5-43a4-b013-132543c4fe59/full). A review notes that across earlier work, learner control was at best as effective as system control in most studies, so this result is not universal. — [search summary of Springer review](https://link.springer.com/article/10.1007/s10648-010-9135-6)
- Mayer's own tally of experimental support: coherence 18 of 19 tests, signaling 26 of 28, temporal contiguity 8 of 8, redundancy 8 of 12 (weaker). The principles also include segmenting (learner-paced segments) and pre-training (teach the names and characteristics of components first). — [Mayer chapter](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)
- Evidence summarized by Hohman et al.:
  - Prediction ("You Draw It"; Kim, Reinecke & Hullman 2017) improves recall and comprehension; social comparison did not.
  - Self-explanation (Chi et al.) and the testing effect (Roediger & Karpicke) improve learning.
  - Segmenting improves learning (Mayer).
  - Readers preferred scroll or step layouts over static ones, with no engagement difference (McKenna 2017); slideshows comprehended better than vertical scroll on desktop (Zhi 2019).
  - Animation and pictographs affect engagement (Amini 2018).
  - Personalization increases engagement (Cordova & Lepper).
  - The authors stress that publishers rarely share metrics and that lab studies may not generalize.
  
  — [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/)

### Inferences
- For a team of explainer authors, the defensible evidence-based claims are these. Animate transitions and processes that are truly continuous, staged and at about a second. Give the learner pause and step control. Cut everything not essential. Signal what to watch. Teach component names before the process. Use side-by-side static panels when the task is comparison. The claim "interactive is better" on its own is not supported.

### Gaps
- Most studies use lab tasks with short animations (physics, biology, charts), not long-form web essays. No controlled study of a Ciechanowski-style essay was found.
- Full texts of Robertson 2008, Hasler 2007 and Höffler & Leutner 2007 were not read; their numbers come from abstracts and summaries.

## Q7. Which principles address Infra 201's reader complaints?

### Takeaway
All three complaints map onto well-supported principles:
- **Busy lab pages:** apply apprehension, coherence and staging. Move one thing at a time and aggregate the rest.
- **The log that scrolls too fast:** give the reader control of time and use the ladder of abstraction. Pause, step and slow the log, and replace the raw stream with one highlighted instance plus an aggregate.
- **The quantization page that hides what can be quantized:** apply pre-training and congruence. Show the model's anatomy first, colored by quantizability, and let readers step down from the whole model to a layer to a tensor.

(Context only; I did not research Infra 201 itself.)

### Cited Findings
**Complaint 1: lab pages look busy, with several things moving at once**
- Apprehension principle: the representation must be readily and accurately perceived; animations fail when too complex or too fast. Lean schematic, and use arrows or highlights to direct attention to the critical change. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- Staging: break a complex change into sub-transitions so only one change happens at a time; group items that do the same thing; minimize occlusion; stagger onset. Tracking error rises with element count. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Coherence and signaling: remove extraneous material and cue what matters (18/19 and 26/28 supporting tests). — [Mayer chapter](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)
- Isolation by removal and global pause: Ciechanowski hides non-functional parts, starts some demos paused and offers a page-wide pause. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/); [Airfoil](https://ciechanow.ski/airfoil/)
- One highlighted concept per step, few saturated colors, no remote side-effects between figures, side-by-side variants instead of simultaneous change. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/)
- Salient motion captures attention whether or not it is the point (Lowe 1999). — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- For comparisons, small multiples beat animation. — [Robertson et al. 2008](https://faculty.cc.gatech.edu/~stasko/papers/infovis08-anim.pdf)

**Complaint 2: a log of requests scrolls by too fast to read**
- Learner control of time: Victor scrubs time and argues against being bound to real time; Ciechanowski has speed-of-time sliders, frame scrubbers and paused-by-default views. — [Ladder](http://worrydream.com/LadderOfAbstraction/); [Mechanical Watch](https://ciechanow.ski/mechanical-watch/); [Airfoil](https://ciechanow.ski/airfoil/)
- Learner-paced segments or pause/play beat continuous system-paced animation. — [Hasler et al. 2007](https://unsworks.unsw.edu.au/entities/publication/2b7304fd-6ef5-43a4-b013-132543c4fe59/full); [Mayer segmenting](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)
- Discrete events are conceived as discrete steps, so present them step-wise rather than as a continuous stream. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- Make transitions as long as needed but no longer, at roughly 1 s per change. — [Heer & Robertson 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf)
- Instance plus aggregate: follow one entity (Sound's single molecule; GPS's single satellite) while a summary plot carries the population (collision-rate plot; coverage map). Victor's step-up turns a stream over time into one static picture. — [Sound](https://ciechanow.ski/sound/); [GPS](https://ciechanow.ski/gps/); [Ladder](http://worrydream.com/LadderOfAbstraction/)

**Complaint 3: the quantization page doesn't show which parts of the model can be quantized**
- Pre-training principle: learners do better when they already know the names and characteristics of the essential components before the process is shown. — [Mayer chapter](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf)
- Congruence principle: the structure of the graphic should match the structure of the concept. Routes are thought of as turns, so draw turns. "Which parts can be quantized" is a part-by-part question about the model's anatomy. — [Tversky et al. 2002](https://www.uky.edu/~gmswan3/575/Tversky_2002.pdf)
- Ciechanowski's watch and GPS openings show the whole device or system first, then take it apart one subsystem at a time; part names are color-coded in the prose. — [Mechanical Watch](https://ciechanow.ski/mechanical-watch/); [GPS](https://ciechanow.ski/gps/)
- Ladder of abstraction and details on demand: step up to the whole model, step down to one layer or tensor. Hover explanations work like Setosa's Image Kernels (hover a pixel to see how it is computed). — [Ladder](http://worrydream.com/LadderOfAbstraction/); [Image Kernels](https://setosa.io/ev/image-kernels/); [Hohman et al.](https://distill.pub/2020/communicating-with-interactive-articles/)
- Consistent color between text and diagram, plus inline legend icons, so a category such as "quantizable" means the same color everywhere. — [Little Design Things](https://www.redblobgames.com/making-of/little-things/)

### Inferences
These are suggested fixes, synthesized by me and not tested.
- **Busy labs:**
  - One moving thing per view.
  - Everything else static or faded to gray.
  - A step button rather than free-running loops.
  - A page-level pause, with views paused until the reader presses play or reaches them.
  - When two mechanisms must be compared, two side-by-side panels driven by one shared control, rather than two live animations competing.
- **Request log:**
  - Cap the append rate to what can be read (roughly one entry per second or slower, by analogy with the ~1 s transition guidance).
  - Add pause/step and a speed slider.
  - Highlight the one request the narration is about.
  - Show the stream as an aggregate next to it (a queue-depth or throughput strip, or counters).
  - Let the reader click a point in the aggregate to step down to that request.
- **Quantization page:**
  - Open with a static anatomy figure of the model: embeddings, attention projections (Q/K/V/O), MLP weights, norms, KV cache, activations, output head.
  - Color each part by whether it is typically quantized, and use that same color in the prose.
  - Then step into one block, and then one tensor, to show the number format.
  - Optionally ask the reader to predict which parts are safe to quantize before revealing the coloring (Kim et al. 2017 prediction effect, via Hohman et al.).

### Gaps
- None of the sources address AI-infrastructure explainers specifically. The mapping above is my synthesis, and the specific rates and the list of model components are illustrative rather than drawn from the cited research.

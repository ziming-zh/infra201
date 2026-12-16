# How interactive explainers show live distributed systems and production operations

Research notes, observed 2026-12-15. "Observed" means I read the page text or its page source (HTML attributes, JS constants) directly. "Inferred" is marked. Several key explainers are old (The Secret Lives of Data and RaftScope date from about 2013 to 2014). They are still live and still widely cited, but their technology is dated.

Named examples covered: Sam Rose (samwho) on load balancing, queueing, retries, reservoir sampling and Kubernetes probes; The Secret Lives of Data (Raft); RaftScope; the AWS Builders' Library; Marc Brooker's simulation posts; the Google SRE book and workbook; Jepsen reports; smudge.ai on rate limiting; Grafana, Prometheus, Honeycomb, OpenTelemetry and Jaeger HotROD; Argo Rollouts; Brendan Gregg's latency heat maps; and on-call games (Wheel of Misfortune, the Skyscanner/OpenTelemetry game day, a browser on-call game on DEV, SadServers).

---

## Q1. How do the best examples show many concurrent requests without overwhelming the reader?

### Takeaway
The best explainers never show a fast stream. They do three things together:
- **Run the animated part at a tiny rate.** Usually 1 to 8 requests per second, often with the reader sending each request by hand.
- **Slow simulated time.** By 50x in The Secret Lives of Data, and 100x by default in RaftScope, with a speed control.
- **Move "many requests" into a separate aggregate view.** Percentile bars, histograms, dropped-request counts, rate lines against a threshold, or heat maps.

Production tools do the same thing at larger scale: metrics at a fixed scrape step, heat maps instead of scatter plots, and a few sampled traces chosen by rule (errors and slowest) instead of every request.

### Cited Findings

**samwho, "Load Balancing": tiny rates, one parameter set per demo**
- Every demo is one `<s-simulation>` element configured by attributes. Example: `num-servers="1" server-power="2" rps="1" queue-max-length="0"`, with a one-line `description` such as "One server processing one request per second with no queue." Across the post, rates stay between 1 and 8 rps (`rps="1"`, `"3"`, `"5"`, `"8"`), and server counts between 1 and 6. Observed in page source. — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- The opening setup is "1 request per second (rps), and each request takes the server half a second to process." The reader must "press play", and can "Drag the slider to make the demo go faster or slower." — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- Each demo adds exactly one complication over the previous one:
  1. One server.
  2. 3 rps, so requests drop.
  3. Two servers with round robin.
  4. Variable request cost (`request-cost="30:200"`).
  5. Queues (`queue-max-length="3"`).
  6. Unequal servers (`server-power="1,3,5,6,8"`).
  7. Weighted round robin, then dynamic weighted, then least connections, then PEWMA.
  8. A playground.

  Observed in page source. — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- Encoding:
  - Server power is greyscale: "Darker greys are more powerful, and process requests faster."
  - Request cost is duration: "some requests taking longer to disappear than others."

  — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- The comparison charts come from runs separate from the live animation: "I ran 3 simulations with identical parameters for 60 seconds and took a variety of measurements every second. Each simulation varied only by the load balancing algorithm used." These feed separate chart components: `s-median-latency-chart`, `s-tail-latency-chart`, `s-latency-histogram-chart`, `s-dropped-requests-chart`. — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- He teaches percentiles by showing a misleading median first: "round robin has the best median latency. If we weren't looking at any other data points, we'd miss the full story." He then moves to the 95th and 99th percentiles. — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- For PEWMA, a single number under each server carries per-server state: "I've set the numbers below each server to be the weighted average latency." A later demo adds "a coloured EWMA latency line for each server." — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)

**samwho, "Queueing" (Encore): the reader is the traffic**
- "You're going to play a central role in this post by being the user that sends requests."
- Each demo has a "Goals" checklist, for example: "Click the button rapidly to see a request get dropped."
- Queues hold only 3 or 5 slots (`<s-horizontal-queue length="3">`).

— [encore.dev/blog/queueing](https://encore.dev/blog/queueing)
- Request encoding:
  - Processing progress: "The request shrinks in a clock-like fashion until it has disappeared."
  - Timeouts: "if a user has to wait more than 5 seconds, they will give up. We'll represent this by making the request hollow."
  - Arrivals: "New requests will be temporarily highlighted."
  - Priority: shown by colour plus stripes.

  — [encore.dev/blog/queueing](https://encore.dev/blog/queueing)
- The comparison runs four queues side by side (FIFO, LIFO, Priority, Priority+RED). The reader fills them: "Add 15 requests to each queue. Add 10 priority requests to each queue…" Then "All of the data below is taken from the requests you just sent above."
- Charts are separate elements bound to the simulation: `s-wait-time-bar-graph`, `s-latency-percentile-toggle` (options 50/75/90/95/99), `s-dropped-bar-graph`, `s-timeouts-served-graph`. Observed in page source.

— [encore.dev/blog/queueing](https://encore.dev/blog/queueing)
- A global speed control, `s-animation-speed-control`, offers `0.5 0.75 1 1.25 1.5`. Observed in page source. — [encore.dev/blog/queueing](https://encore.dev/blog/queueing)

**samwho, "Retries" (Encore): two visual states for a request, a timer for the client**
- "Failed requests have spiked edges, successful requests stay smooth."
- "While the client is waiting to send its next request, it shows as a circular timer."
- The first demo has one client and one server, with `min-wait-between-requests="2000"`. Page source shows `traffic-simulation servers="1" clients="1"`.

— [encore.dev/blog/retries](https://encore.dev/blog/retries)
- The post has no line charts. The overload story is told entirely through the animation: traffic "ramp[s] up", and servers "explode" and restart. — [encore.dev/blog/retries](https://encore.dev/blog/retries) (the same post is mirrored at [samwho.dev/_retrying](https://samwho.dev/_retrying))

**samwho, "Reservoir Sampling": the closest thing to a log stream that is too fast**
- The log-collection demo plots two lines: sent logs, and total logs in grey. A horizontal threshold line marks "5 logs per second", and a "logs/s" readout sits alongside.
- Logs that are not sent are greyed out. A speed slider lets the reader "slow down or speed up the simulation."
- Fixed 10% sampling is shown to waste capacity in quiet periods. Reservoir sampling with k=5 per one-second window sends logs in a "lumpy" pattern.

— [samwho.dev/reservoir-sampling](https://samwho.dev/reservoir-sampling/)

**The Secret Lives of Data and RaftScope: slow time down, never speed it up**
- The Secret Lives of Data sets `Model.SIMULATION_RATE = (1/50)`, documented as "The ratio of simulation time to wall clock time." The defaults are a 20 ms network latency, a 50 ms heartbeat timeout and a 150 ms election timeout, each divided by that rate. My arithmetic: on screen these play out at about 1 s, 2.5 s and 7.5 s. — [model.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/model/model.js)
- The narration still quotes the real numbers: "The election timeout is randomized to be between 150ms and 300ms." — [election.js frames](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/election.js)
- RaftScope models time in microseconds: `MIN_RPC_LATENCY = 10000`, `MAX_RPC_LATENCY = 15000`, `ELECTION_TIMEOUT = 100000`, `RPC_TIMEOUT = 50000`.
- Its speed slider "Transforms the simulation speed from a linear slider to a logarithmically scaling time factor". The slider runs from 0 to 3, defaults to 2 (10² = 100), and is labelled `'1/' + speed + 'x'`, so it shows 1/100x by default.
- The update loop is `modelMicrosElapsed = wallMicrosElapsed / speed`.

— [raftscope script.js](https://github.com/ongardie/raftscope/blob/master/script.js), [raft.js](https://github.com/ongardie/raftscope/blob/master/raft.js), [index.html](https://github.com/ongardie/raftscope/blob/master/index.html)
- RaftScope draws each server's election timer as an arc around the server, proportional to the time remaining (`(server.electionAlarm - state.current.time) / (ELECTION_TIMEOUT * 2)`). It fills each server with a colour per term (`termColors[server.term % termColors.length]`), grey when stopped, and draws vote dots inside candidates. Observed in source. — [raftscope script.js](https://github.com/ongardie/raftscope/blob/master/script.js)

**Production: aggregate first, sample a few requests for detail**
- Latency heat maps:
  - Each column is a per-second histogram, and colour encodes the count in each latency bucket.
  - Gregg's example: average latency "swung between 3 and 9 ms" while most I/O completed in under 2 ms, so the average line was misleading.
  - Heat maps reveal bimodal "fast path"/"slow path" modes and outliers.
  - Unlike a scatter plot, they use fixed buckets, so cost stays constant even at millions of points.

  — [Brendan Gregg, Latency Heat Maps](https://www.brendangregg.com/HeatMaps/latency.html)
- Honeycomb's trace view is a waterfall that "shows how the order of operations cascades across the total execution time":
  - Spans with errors are red, and a "Highlight errors" toggle jumps between them.
  - Rows are coloured by `service.name`.
  - From a heat map or line graph, "View trace" opens the slowest qualifying trace at or below the selected point.
  - The Traces tab lists up to 10 of the slowest matching traces.

  — [Honeycomb docs, Explore Traces](https://docs.honeycomb.io/investigate/analyze/explore-traces/)
- OpenTelemetry tail sampling decides after seeing the whole trace. Example policies: "Always sampling traces that contain an error" and "Sampling traces based on overall latency." — [OpenTelemetry, Sampling](https://opentelemetry.io/docs/concepts/sampling/)
- Grafana's `$__rate_interval` is `max($__interval + scrape_interval, 4 * scrape_interval)`. The Prometheus data source scrape interval defaults to 15 s, which means a dashboard point is a window of samples, not one event. — [Grafana, Prometheus template variables](https://grafana.com/docs/grafana/latest/datasources/prometheus/template-variables/)
- Jepsen shows fault effects on a single latency time-series plot. Its alt text reads: "A time-series plot of latencies. A red bar shows the period where n3 was dead. Latencies jump dramatically." In the text, killing one node raised minimum latencies "from less than one millisecond to ten seconds". Under higher load, latencies went from 1–50 ms to "roughly a hundred seconds per request." — [Jepsen, TigerBeetle 0.16.11 (2025-06-06)](https://jepsen.io/analyses/tigerbeetle-0.16.11)

### Inferences
- No example I found tries to show every request of a realistic load as a moving object. Readable explainers decouple two layers: an animated lane at a human rate (1 to 8 per second, or one per click), and a chart layer summarising the full population as rates, percentiles, counts, or heat-map buckets. samwho even computes his charts from separate 60-second runs rather than from the animation the reader is watching.
- The encodings that carry most of the meaning are state changes on one glyph, not more glyphs:
  - shrinking clock: progress
  - hollow: the client gave up
  - spiked: failed
  - striped: priority
  - circular timer on the client: waiting before retry
  - arc around a node: timer
  - fill colour: term
- Slowing time pairs with quoting the real-time numbers in the text (The Secret Lives of Data's "150ms"). The reader gets readable motion and realistic magnitudes at once.
- The production analogue of "a few requests in detail" is a rule-based sample: errors plus slowest (Honeycomb, OpenTelemetry tail sampling). An explainer can say why these particular requests are on screen.

### Gaps
- I could not confirm how samwho draws a dropped request in Load Balancing; the page text does not describe it. Queueing has an `s-graveyard` element (observed in source) that may be where dropped requests go. That is inferred from the name only.
- The AWS Architecture Blog post "Exponential Backoff and Jitter" (Brooker, 2015) renders client-side and its body did not load, so I could not observe its charts. Its simulator is published as [aws-samples/aws-arch-backoff-simulator](https://github.com/aws-samples/aws-arch-backoff-simulator), whose page only says "Simulator for AWS architecture blog about jitter and backoff."

---

## Q2. How do they show cause and effect when the reader changes something mid-run?

### Takeaway
The strongest techniques:
- **Change one variable while the simulation keeps running**, and watch per-node numbers or lines adapt (samwho's shuffle, failure-rate buttons, server-count toggles).
- **Script the sim so the narrated effect actually happens**, and pause the narration until the simulation reaches that state (The Secret Lives of Data's `.at(model, "stateChange")` and its `ensure…()` helpers).
- **Make time scrubbable** so cause and effect can be replayed (RaftScope's time slider and "fork playback").
- **Show the delayed or persisting effect explicitly.** samwho's server keeps exploding after the failure rate goes back to 0%. Brooker's "Up, but down."

Production tools show cause and effect with vertical annotations on time series, shaded fault intervals, per-version splits, and alerts that must hold for a period before firing.

### Cited Findings

**Live mid-run changes in samwho's posts**
- Load Balancing: "You can change the power of all of the servers, even when the simulation is playing, by pressing shuffle." The PEWMA demo description says: "Shuffle server powers to watch the estimates adapt."
- The final playground "lets you tweak most of the parameters in real time" (`rps-range="2:6"`, `request-cost-max="300"` in source).
- The author admits rigging one demo: "I set the parameters for this simulation very carefully in order to show you something."

— [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- Retries:
  - Failure-rate buttons start as 0%/100% (`<failure-rate-control options="0 1">`). A servers control offers 3 to 8 servers (`<servers-control options="3 4 5 6 7 8">`), so the reader can add servers to an overloaded system.
  - The delayed effect is stated directly: "Even after you set the failure rate back to 0% and the server has recovered, there's a chance it will keep exploding." The explosion stands for "a server overloading and crashing. Then it restarts a few seconds later."

  — [encore.dev/blog/retries](https://encore.dev/blog/retries)
- Retries also turns probabilities into concrete numbers: "if the failure rate was 5% then the odds of 2 requests failing back to back is 1 in 400. 3 requests in a row is 1 in 8000." Backoff follows Google's Java HTTP client: start at 0.5 s, multiplier 1.5, ±50% jitter, giving "0.5 seconds, ± 0.25 seconds; 0.75 seconds, ± 0.375 seconds…" — [encore.dev/blog/retries](https://encore.dev/blog/retries)
- Kubernetes Probes (ngrok) runs "a simulated cluster right here in your browser" on "webernetes", the author's partial TypeScript port of Kubernetes. Mid-run controls:
  - Restart container and Delete pod buttons.
  - Dropdowns that set `/startup`, `/ready` and `/live` to return 200 or 503.
  - `failureThreshold`/`successThreshold` fields.
  - A Database Up/Down toggle that shows a liveness cascade.
  - Requests-per-second and max-retries controls.
  - A Deploy button with an elapsed timer.
  - Play, pause and reset.

  A NotReady pod drops out of Service load balancing and rejoins after passing `successThreshold`. — [ngrok.com/blog/probes](https://ngrok.com/blog/probes)

**Narration that waits for the simulation (The Secret Lives of Data)**
- Frames are chained timers and event waits. For example, `.after(ms, fn)` and `.at(model(), "stateChange", function(event){ return event.target.state() === "leader"; })`, followed by a subtitle: "Node ' + leader.id + ' is now leader of term ' + term." — [election.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/election.js)
- The reader triggers failures through narration: "Let's stop the leader and watch a re-election happen," then `leader().state("stopped")`.
- For a partition: "Let's add a partition to separate A & B from C, D & E." Then "Because of our partition we now have two leaders in different terms." Then "Now let's heal the network partition."

— [election.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/election.js), [replication.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/replication.js)
- Randomness is rigged so the narrated outcome happens: `ensureSingleCandidate()`, `ensureSplitVote()`, `ensureExactCandidate("C")`, and latency overrides commented "Increase latency to some nodes to ensure obvious split." — [election.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/election.js), [replication.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/replication.js)
- The reader advances with a "Continue" button ("Continue to next frame") and can rewind with a rollback button ("Replay previous frame"). — [controls.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/model/controls.js)
- The commit step is narrated as two beats: "The change is appended to the leader's log..." then "An entry is committed once a majority of followers acknowledge it..." — [replication.js](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/scripts/frames/replication.js)

**Scrubbable time and fault injection (RaftScope)**
- The timeline slider is labelled "Timeline; click to pause/play". Dragging it pauses playback and calls `state.seek(...)`, so any past moment can be replayed. — [raftscope index.html](https://github.com/ongardie/raftscope/blob/master/index.html), [script.js](https://github.com/ongardie/raftscope/blob/master/script.js)
- Right-click menus on a server offer `stop`, `resume`, `restart`, `time out`, `request`. On a message there is `drop`. — [script.js](https://github.com/ongardie/raftscope/blob/master/script.js)
- Keyboard shortcuts set up scenarios:
  - space: pause/unpause
  - C: submit a client request to the leader
  - R: restart the leader
  - T: "Adjust election timers to avoid a split vote"
  - A: "Align election timers to encourage a split vote"
  - L: "Set up log replication start scenario"
  - B: "Resume all servers"
  - F: "Fork playback, discarding future"

  — [raftscope index.html](https://github.com/ongardie/raftscope/blob/master/index.html)
- raft.github.io describes RaftScope as "a Raft cluster running in your browser" that is "still pretty rough around the edges." — [raft.github.io](https://raft.github.io/)

**Delayed and persisting effects (retries, overload, metastability)**
- Brooker on metastable failure: a trigger "causes the system to enter a bad state that persists even when the trigger is removed." In the queue example, clients time out but keep sending, and the system completes work nobody waits for, so goodput falls to zero. His summary: "Up, but down. Working, but broken." — [Brooker, Metastability and Distributed Systems](https://brooker.co.za/blog/2021/05/24/metastable.html)
- Google SRE book, retry amplification:
  - A backend limited to 10,000 QPS receives 10,100 QPS. The 100 failures are retried, so it sees 10,200, then retries grow by about 100 QPS each second.
  - Dropping offered load to 9,000 QPS "may not" stop the failure.
  - Three retries at each of three layers gives 4³ = 64 attempts on the database.

  — [SRE book, Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- SRE book, a deadline far above mean latency: 5% of requests hanging until a 100-second deadline exhausts 1,000 frontend threads, so the error rate becomes about 80.4%, not 5%. — [SRE book, Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- Brooker, "What is Backoff For?": "Backoff helps in the short term." With many independent clients, per-request backoff has "nearly no effect on traffic amplification." Deferred retries can delay recovery because they form an implicit queue. Conclusion: "A good approach to retries combines backoff, jitter, and a good retry policy." — [brooker.co.za/blog/2022/08/11/backoff.html](https://brooker.co.za/blog/2022/08/11/backoff.html)
- Brooker's retry-strategy simulation:
  - 100 clients with Poisson arrivals, a service failing at a set rate.
  - It compares no retries, N retries, an adaptive token bucket, and a retry circuit breaker.
  - The breaker trips at roughly half the expected rate because each client decides on local samples.
  - He presents results as observations from simulation, not proofs.

  — [brooker.co.za/blog/2022/02/28/retries.html](https://brooker.co.za/blog/2022/02/28/retries.html)
- Brooker argues for small readable simulations (his example is "about 170 lines, with loads of comments"), and says "at least some validation is always warranted." — [Brooker, Simple Simulations for System Builders](https://brooker.co.za/blog/2022/04/11/simulation/)

**How production tools show cause and effect**
- Grafana annotations "provide a way to mark points on a visualization with rich events." They appear as "vertical lines and icons on all graph panels", and hovering shows the description and tags. Annotation queries can pull events from any data source. Built-in annotations include "alert state history annotations." — [Grafana docs, Annotations](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/annotate-visualizations/)
- Prometheus alert hold period:
  - The `for` clause makes Prometheus wait before firing. "Elements that are active, but not firing yet, are in the pending state."
  - `keep_firing_for` keeps the alert firing after the condition clears.
  - The documented example is `HighRequestLatency`: `expr: job:request_latency_seconds:mean5m{job="myjob"} > 0.5`, `for: 10m`, `keep_firing_for: 5m`, `severity: page`.

  — [Prometheus, Alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/)
- SRE workbook on canaries:
  - A 20%-error release on a 5% canary gives about 1% overall errors, so errors are "barely visible" in the aggregate (Figure 16-3).
  - A per-version breakdown on a log scale makes the bad version obvious (Figure 16-4).
  - Before/after comparison is called risky because time itself changes metrics.
  - Metric intervals should be no longer than the canary.

  — [SRE workbook, Canarying Releases](https://sre.google/workbook/canarying-releases/)
- Jepsen marks the fault window directly on the latency plot ("A red bar shows the period where n3 was dead"). — [Jepsen, TigerBeetle 0.16.11](https://jepsen.io/analyses/tigerbeetle-0.16.11)

### Inferences
- Explainers use three kinds of cause and effect:
  1. **Immediate, local.** Shuffle server power, then the per-server EWMA number changes.
  2. **Scripted.** Stop the leader, the narration waits for `stateChange`, then explains.
  3. **Delayed or persisting.** Set failure back to 0%, and the server still explodes; retries form an implicit queue.

  The third kind is the one AI-infra pages most need (rollouts, retries, drains). The best sources name it in words ("Up, but down") and keep showing it after the trigger is removed.
- Rigging randomness (`ensureSplitVote`, carefully chosen parameters) is normal and honest practice in the best explainers. A narrated claim should not depend on luck.
- Production cause and effect is read as a vertical line (deploy or stage annotation) on a time axis, followed by a lagged change in a series, split by version. A pending→firing alert makes the lag explicit. Explainers that imitate production can reuse exactly this grammar.

### Gaps
- I found no samwho-style explainer that puts a deploy annotation on a live chart. The production grammar (annotations, alert hold) and the explainer grammar (animated requests) appear to live in different places. That is inferred from absence in the sources I read.
- The Yandex essay "Good Retry, Bad Retry: An Incident Story" (Aug 2024) reportedly uses open-loop vs closed-loop simulations and ends with a 10% retry budget. Medium returned 403, so I know it only from search snippets: [Medium](https://medium.com/yandex/good-retry-bad-retry-an-incident-story-648072d3cee6).

---

## Q3. How do they make the scenario feel like real production while staying simple?

### Takeaway
Realism comes from:
- **Real numbers and real defaults** quoted in the text: Google's HTTP client backoff, p99.9 timeouts, 10% retry budgets, 3 attempts, 15 s scrape intervals.
- **Real control surfaces**: Kubernetes probe fields, canary `setWeight`/`pause` steps, alert rules with `for:`.
- **Production-shaped feedback**: percentiles not averages, per-version splits, fault bands, sampled traces.
- **Incidents built from real postmortems.**

Simplicity comes from small topologies (1 to 8 servers, 3 to 5 queue slots), one change per demo, and a playground only at the end.

### Cited Findings

**Realistic numbers to borrow (with sources)**
- Timeouts. Pick an acceptable false-timeout rate (for example 0.1%) and use the dependency's latency at that percentile (p99.9). Add padding where p99.9 is close to p50.
- A rollout-relevant failure: a 20 ms timeout failed after deployments because connection setup (DNS/TLS) was counted. The fix was to establish connections at startup.

— [AWS Builders' Library, Timeouts, retries and backoff with jitter](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter)
- Retry amplification: 5 layers × 3 retries gives 3⁵ = 243x load on the failing database. Retry at one layer only.
- A token-bucket retry limit was added to the AWS SDK in 2016, and is preferred over circuit breakers, which are "harder to test."
- Jitter applies to all timers. For scheduled work, use a consistent per-host offset so overload is reproducible.

— [AWS Builders' Library, Timeouts…](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter)
- Client policy:
  - Up to 3 attempts per request.
  - Retries allowed only while the per-client retry ratio is below 10%, which cuts worst-case growth from about 3x to about 1.1x.
  - The attempt count travels in request metadata, and backends keep histograms of it.
  - Overloaded backends can return "overloaded; don't retry."
  - Adaptive client throttling starts rejecting locally when `requests` reaches K × `accepts` over 2 minutes, with K = 2 by default.

  — [SRE book, Handling Overload](https://sre.google/sre-book/handling-overload/)
- Overload and recovery:
  - A server-wide budget of "only allow 60 retries per minute in a process."
  - Queues "small… relative to the thread pool size (e.g., 50% or less)." A queue 10× the thread count with 100 ms handling adds about 1 s of waiting.
  - In recovery, "only allow, say, 1% of the traffic through," then ramp up.
  - New tasks have cold caches, so increase load "slowly".

  — [SRE book, Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- Queue backlogs:
  - Alarm on the age of queued messages, and especially on "first-attempt age" ("now minus message enqueue time"). Alarm "if there are any messages" in the dead-letter queue.
  - After a one-hour outage, recovery needs "double the system's capacity for another hour."
  - Queues are bimodal: once arrivals exceed processing, "it quickly flips into a more sinister operating mode."

  — [AWS Builders' Library, Avoiding insurmountable queue backlogs](https://builder.aws.com/content/3EuRcgkTP1MI0c7zM8W6HL3WIqA/avoiding-insurmountable-queue-backlogs)
- Neither AWS Builders' Library article contains charts or simulation figures; both are text only (observed). — [Timeouts…](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter), [Queue backlogs](https://builder.aws.com/content/3EuRcgkTP1MI0c7zM8W6HL3WIqA/avoiding-insurmountable-queue-backlogs)
- Utilization vs latency for an M/M/1 queue: about 2× service time at 50% utilization, 10× at 90%, 100× at 99%. These figures come from a search snippet of an interactive simulator page; I did not open it. — [API Design Simulator 06](https://api-design.pages.dev/lessons/sim-06-capacity-autoscale)

**Real control surfaces and stages**
- Argo Rollouts canary example: `setWeight: 10`, `pause: 1h`, `setWeight: 20`, then `pause: {}`, which waits indefinitely until `kubectl argo rollouts promote`. "If the analysis is unsuccessful the rollout will be aborted." Without a traffic router, 10% of 10 replicas means 1 canary pod. — [Argo Rollouts, Canary](https://argo-rollouts.readthedocs.io/en/stable/features/canary/)
- Canary evaluation should use user-visible SLIs (request failures, latency) and "perhaps no more than a dozen" metrics. Use the clearest signals (crashes, failures) in early small stages. — [SRE workbook, Canarying Releases](https://sre.google/workbook/canarying-releases/)
- Kubernetes probes demo exposes the real fields (`failureThreshold`, `successThreshold`, `periodSeconds`). Deploy duration visibly changes with `periodSeconds` (about 11 s vs about 20 s). — [ngrok.com/blog/probes](https://ngrok.com/blog/probes)
- samwho's Retries quotes a real library default (Google Java HTTP client: 0.5 s, ×1.5, 50% jitter). Its Go code sample uses `cenkalti/backoff/v4`. — [encore.dev/blog/retries](https://encore.dev/blog/retries)
- smudge.ai's rate-limit post:
  - Captions use realistic product-style limits ("Allow 6 requests per day (24-hour windows)") and a Twitch-chat token bucket (size 3, refill every 4 s).
  - A "Hit" button injects manual requests and pauses the automatic stream.
  - The post says it was inspired by samwho's load-balancing visualisations.

  — [smudge.ai, Rate limiting algorithms](https://smudge.ai/blog/ratelimit-algorithms)

**Demo apps and incident games that imitate production feedback**
- Jaeger HotROD is "a demo application that consists of several microservices." It is meant for discovering architecture through a dependency diagram, "viewing request timelines and errors", "finding sources of latency and lack of concurrency", using baggage to "diagnose inter-request queueing", and "viewing highly contextualized logs." It exposes metrics in expvar or Prometheus format. — [Jaeger HotROD README](https://github.com/jaegertracing/jaeger/tree/main/examples/hotrod)
- Wheel of Misfortune:
  - A role-play game "inspired by the Site Reliability Engineering" book's Disaster Role Playing.
  - A Game Master and a volunteer on-call engineer; the volunteer explains the dashboard checks they would run.
  - Scenarios are JSON entries pointing at Ink interactive stories, and can include monitoring and playbook URLs.

  — [dastergon/wheel-of-misfortune](https://github.com/dastergon/wheel-of-misfortune)
- Skyscanner's Observability Game Day:
  - Built on Wheel of Misfortune, using the OpenTelemetry Demo (Astronomy Shop), which "contains regressions that can be injected."
  - Teams race to find and fix the problem. "Winning teams" relied mainly on tracing.
  - The GM can introduce a new tool or view when a team stalls.
  - Feedback asked for more client-side scenarios.

  — [OpenTelemetry blog, 2024](https://opentelemetry.io/blog/2024/demo-skyscanner/)
- A browser on-call game (DEV, by cdnsteve):
  - A "Situation Room" with a "live architecture map" of traffic and dependencies, an alert feed, "live metrics", "streaming logs" and a terminal.
  - Time-limit warnings at 30% and 10% remaining, cascading alerts, and countdown music at 45 s.
  - Scoring by time vs par, correct first diagnosis, and command count.
  - Scenarios are built from real postmortems (disk full from debug logs, connection-pool exhaustion, CrashLoopBackOff, DNS failure).

  — [DEV, "How I turned my worst on-call nightmare into a browser game"](https://dev.to/cdnsteve/how-i-turned-my-worst-on-call-nightmare-into-a-browser-game-36fa)
- SadServers is "LeetCode for Linux": capture-the-flag troubleshooting on real broken servers (Linux, Docker, Kubernetes, databases). — [It's FOSS](https://itsfoss.com/news/sadservers/), [sadservers.com](https://sadservers.com/)

**Other topic explainers (lower confidence; from search snippets only, not opened)**
- Rate limiting: Sagyam Thapa's "Interactive Guide to Rate Limiting" has four interactive apps; it was discussed on Hacker News in June 2025 (162 points). — [DEV](https://dev.to/sagyam/interactive-guide-to-rate-limiting-58p3), [HN](https://news.ycombinator.com/item?id=44201583)
- Consistent hashing:
  - Selfboot's ring has an "Add Node" button and virtual nodes as coloured dots.
  - dchowitz uses React + SVG demos.

  — [Selfboot hash ring](https://gallery.selfboot.cn/en/algorithms/hashring), [dchowitz on DEV](https://dev.to/dchowitz/consistent-hashing-explained-ol0)
- TCP congestion: teaching simulators that plot cwnd over time, with Reno/CUBIC/Vegas and CoDel, loss events and ssthresh. — [Emergent Mind](https://www.emergentmind.com/visualizations/tcp-congestion), [Nandika-A simulator](https://github.com/Nandika-A/Congestion-Control-Simulator)
- Circuit breakers: step-through state machines (closed → open → half-open probe → recover or re-open). — [neelmishra.github.io](https://neelmishra.github.io/blog/hld/distributed-systems/circuit-breaker.html)
- Bartosz Ciechanowski's archive (Moon, Airfoil, Bicycle, Sound, Mechanical Watch, GPS, and others) contains no networking or distributed-systems post. — [ciechanow.ski/archives](https://ciechanow.ski/archives/)

### Inferences
- The most convincing realism is cheap: quote a real default or a rule from a named source, and render the feedback in the shape engineers already read. That shape is a time series with a stage annotation, p50/p99 lines with the timeout drawn as a threshold, a pending→firing alert, and one sampled trace waterfall. A 3D war room is not needed.
- Production feedback is coarse in time (one point per scrape, alert after a hold period). Imitating that coarseness is what stops a page from feeling like a fast log. It also teaches a real operational fact: the engineer sees the problem minutes late.
- Simplicity is kept by limiting topology, not by hiding realism. samwho never goes beyond 8 servers and 8 rps. Raft demos use 3 to 5 nodes. Canary examples use 10 replicas.
- Games add pressure (timers, scoring) but that may work against a reading-paced explainer. The transferable ideas are the panel layout (map, alert feed, metrics, logs) and building scenarios from real postmortems.

### Gaps
- I found no high-quality Ciechanowski-level interactive post on TCP congestion, consistent hashing or circuit breakers. Those listed are lesser-known and unverified, from search snippets only.
- I could not view Jepsen's full plotting conventions (point colours for ok, info and fail) beyond the one figure alt text quoted. The Jepsen etcd 3.4.3 page text contained no figures.
- The DEV on-call game's name and URL were not given in the summary I obtained. "DevOps Dash" (a mobile on-call sim) and "Incident Challenge" appeared only in search results and are unverified.

---

## Q4. What is each built with?

### Takeaway
Modern samwho posts use hand-written web components: Lit plus SVG, after earlier PixiJS. Each simulation and each chart is a separate custom element configured by HTML attributes. The classic Raft explainers are D3 v3 or SVG plus jQuery and Bootstrap, with a deterministic simulation model kept apart from the narration or controls. Production-imitating demos use real stacks (OpenTelemetry Demo, Jaeger HotROD), or app frameworks for games.

### Cited Findings
- **samwho, Load Balancing.** "The original version used PixiJS. The current version uses a Lit component with SVG for the live simulations and charts." The bundle (`/js/build/load-balancing/index.js`) contains `LitElement` and `requestAnimationFrame`. Custom elements: `s-simulation`, `s-median-latency-chart`, `s-tail-latency-chart`, `s-latency-histogram-chart`, `s-dropped-requests-chart`, `s-exponential-decay`, `s-pewma-*`. Observed. — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- **samwho, Queueing and Retries on Encore.** Hosted in a Next.js page (`/_next/static/...` chunks, Turbopack). Custom elements: `s-horizontal-queue`, `s-multi-queues`, `s-wait-time-bar-graph`, `s-dropped-bar-graph`, `s-timeouts-served-graph`, `s-animation-speed-control`; for Retries, `traffic-simulation`, `failure-rate-control`, `servers-control`, `animation-speed-control`. Charts point at a simulation by `target="mvq1"`. Observed. The rendering library inside these elements is not named on the page. — [encore.dev/blog/queueing](https://encore.dev/blog/queueing), [encore.dev/blog/retries](https://encore.dev/blog/retries)
- **samwho, Kubernetes Probes.** Built on "webernetes", a partial TypeScript port of Kubernetes running in the browser. — [ngrok.com/blog/probes](https://ngrok.com/blog/probes)
- **samwho's systems posts.** Load Balancing, Bloom Filters, Hashing, Reservoir Sampling and Memory Allocation are on samwho.dev. Queueing and Retries are on Encore. Prompt Caching, Quantization and Kubernetes Probes are on ngrok. — [samwho.dev](https://samwho.dev/)
- **The Secret Lives of Data.** Page scripts: jQuery 2.0.3, Bootstrap 3.0.2, D3 3.3.9, `playback.js` (a playback/frame library), `tsld.js`, RequireJS 2.1.9. The model (`model/`: node, message, partition, log_entry, client, controls) is kept separate from `frames/` (title, intro, overview, election, replication, conclusion, playground). Observed. — [raft/index.html](https://github.com/benbjohnson/thesecretlivesofdata/blob/gh-pages/raft/index.html), [repo](https://github.com/benbjohnson/thesecretlivesofdata)
- **RaftScope.** jQuery, Bootstrap 3.1.1, bootstrap-slider, bootstrap-contextmenu. The README says it "continuously re-parses and re-renders svg". Raft logic is in `raft.js`, history and seek in `state.js`, UI in `script.js`. — [ongardie/raftscope](https://github.com/ongardie/raftscope)
- **Runway (Diego Ongaro, Salesforce).** A browser interface that "embeds runway-compiler to parse and execute model files". Views were written in D3 (React/JSX deprecated) on SVG, bundled with webpack. Example models: Too Many Bananas, Elevators, Raft. The repository was archived on 2022-02-12. — [salesforce/runway-browser](https://github.com/salesforce/runway-browser)
- **smudge.ai rate limiting.** Canvas visualisations; asset paths under `/_astro/` suggest Astro (inferred). — [smudge.ai](https://smudge.ai/blog/ratelimit-algorithms)
- **Brooker's simulations.** Small standalone simulators, "about 170 lines" in his example, with static chart images in posts. The retries post links no code. The 2015 jitter post has a published simulator repo. — [Simple Simulations](https://brooker.co.za/blog/2022/04/11/simulation/), [retries post](https://brooker.co.za/blog/2022/02/28/retries.html), [aws-arch-backoff-simulator](https://github.com/aws-samples/aws-arch-backoff-simulator)
- **DEV on-call game.** Next.js 16, Turso with Drizzle, Supabase Auth, Tailwind v4, Zustand, Anime.js v4, TypeScript scenario definitions and an `IncidentEngine` class. — [DEV](https://dev.to/cdnsteve/how-i-turned-my-worst-on-call-nightmare-into-a-browser-game-36fa)
- **Wheel of Misfortune.** A locally served web app; scenarios in JSON (Jsonnet sample provided), stories in Ink. — [dastergon/wheel-of-misfortune](https://github.com/dastergon/wheel-of-misfortune)
- **Skyscanner game day.** OpenTelemetry Demo, through the OpenTelemetry Collector, to New Relic. — [OpenTelemetry blog](https://opentelemetry.io/blog/2024/demo-skyscanner/)

### Inferences
- The shared architecture is: a deterministic, seedable simulation model; a renderer (SVG via Lit or D3) driven by `requestAnimationFrame` with a time-scale factor; and charts as separate components that subscribe to the model by id. That separation is what makes pause, step, speed, scrub, rig-for-narration and precomputed comparison runs possible.
- None of the strong examples uses a heavy charting library for the live part. Charts are custom SVG so they share colours and glyphs with the animation.

### Gaps
- I did not inspect the minified Encore bundles to identify the rendering library inside `traffic-simulation`. It is likely the same Lit/SVG approach as samwho.dev, but that is unconfirmed.
- I did not verify which charting tool Brooker uses for his static chart images.

---

## Q5. Which techniques suit which Infra 201 pages?

Context, noted but not researched: the Infra 201 lab pages named in the brief.

### Takeaway
For the retry-cost lab page, replace the per-attempt scrolling log with a production-style panel:
- time series at a fixed "scrape" step;
- one vertical annotation per rollout stage;
- p50 and p99 against the client-timeout line;
- attempts split into first tries and retries, and stable vs new version;
- an alert with a hold period;
- grouped log lines with counts;
- two or three sampled trace waterfalls;
- a small animated lane above, at a human rate, using samwho's encodings, where hollow means the client gave up but the server is still working (and still paid).

The other pages each map onto one or two of the techniques above.

### Cited Findings
These are the sources for the techniques mapped below. Each is detailed in Q1 to Q4.
- Hollow glyph for a request whose client gave up while it is still queued or served — [encore.dev/blog/queueing](https://encore.dev/blog/queueing)
- Spiked vs smooth for failed vs successful; circular timer on a waiting client; server-count control — [encore.dev/blog/retries](https://encore.dev/blog/retries)
- Per-server EWMA number and coloured line; shuffle mid-run; greyscale server power — [samwho.dev/load-balancing](https://samwho.dev/load-balancing/)
- Rate line against a threshold, grey total vs sent, greyed-out dropped items — [samwho.dev/reservoir-sampling](https://samwho.dev/reservoir-sampling/)
- Narration gated on simulation state; rigged randomness; Continue and Replay buttons; 50x slow time — [The Secret Lives of Data source](https://github.com/benbjohnson/thesecretlivesofdata)
- Log-scale speed (1/100x default), scrubbable timeline, fork playback, right-click fault injection, timer arcs — [RaftScope](https://github.com/ongardie/raftscope)
- Readiness removal and rejoin after `successThreshold`; ready counter "0/2"; Deploy timer — [ngrok.com/blog/probes](https://ngrok.com/blog/probes)
- Deploy and stage annotations as vertical lines — [Grafana docs](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/annotate-visualizations/)
- Pending→firing with `for:` — [Prometheus docs](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/)
- Canary steps — [Argo Rollouts](https://argo-rollouts.readthedocs.io/en/stable/features/canary/)
- Per-version split, since aggregates hide a canary — [SRE workbook](https://sre.google/workbook/canarying-releases/)
- Waterfall with red error spans; "View trace" picks the slowest trace at a heat-map point — [Honeycomb docs](https://docs.honeycomb.io/investigate/analyze/explore-traces/)
- Tail sampling of errors and slow traces — [OpenTelemetry](https://opentelemetry.io/docs/concepts/sampling/)
- Latency heat maps — [Brendan Gregg](https://www.brendangregg.com/HeatMaps/latency.html)
- Fault band on a latency plot — [Jepsen TigerBeetle](https://jepsen.io/analyses/tigerbeetle-0.16.11)
- Age-of-oldest and first-attempt-age metrics; drain needs spare capacity — [AWS queue backlogs](https://builder.aws.com/content/3EuRcgkTP1MI0c7zM8W6HL3WIqA/avoiding-insurmountable-queue-backlogs)
- p99.9 timeouts; 243x layered retries; connection setup after deploy breaking a 20 ms timeout — [AWS timeouts](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter)
- 3 attempts, 10% retry budget, attempt-count histogram — [SRE Handling Overload](https://sre.google/sre-book/handling-overload/)
- Cold caches ramp slowly; recover at 1% then ramp up — [SRE Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- "Up, but down" persisting state — [Brooker, metastability](https://brooker.co.za/blog/2021/05/24/metastable.html)
- Backoff only helps short-term with many independent clients — [Brooker, backoff](https://brooker.co.za/blog/2022/08/11/backoff.html)

### Inferences (technique-to-page mapping; all of this is my recommendation, not observed)

**1. Retry-cost page (every request succeeds but each reply costs more; client timeouts trigger paid retries during a rollout of a release with a longer queue)**
- **Panel, not stream.** Put a Grafana-like panel on a fixed sim "scrape" step (for example one point per 15 s of simulated time, shown as about 1 s of wall time). Series:
  - user requests/s, flat;
  - attempts/s, stacked into first tries and retries;
  - successful replies/s, flat;
  - **cost per successful reply**, the headline series;
  - p50 and p99 latency, with the client timeout as a horizontal dashed threshold (state it was chosen from p99.9, per AWS).
- **Rollout annotations.** Draw each stage as a vertical annotation labelled like Argo steps ("setWeight 10%", "pause", "setWeight 50%"…). Split latency and retries by version (stable vs new) as in SRE workbook Fig 16-4, and show the aggregate hiding the problem at small canary weight (the 5% × 20% ≈ 1% example).
- **Alert with a hold period.** Add one alert row, for example `RetryRatioHigh: retries/attempts > 10% for 5m` (the 10% echoes the SRE retry budget). It goes inactive → pending (amber) → firing (red), so the delay between cause and page is visible.
- **Grouped logs.** Replace the scrolling attempts with lines like `client timeout after 2.0s → retry (n=143 in last 15s, v2: 139, v1: 4)`, updating in place each scrape. Optionally use a "sampled 5 of 143" link to traces, in the style of samwho's reservoir sampling.
- **Sampled traces.** Show two or three trace waterfalls chosen by a stated tail-sampling rule (slowest plus one retried). The key trace is one user request with two server spans: attempt 1 is still running (hollow, "nobody waiting", still billed) after the client's timeout marker, while attempt 2 succeeds. This makes "every request succeeds yet costs more" visible in one picture.
- **Animated lane.** Above the panel, a small samwho-style lane at a human rate (a few requests/s, with speed control 0.5× to 1.5× plus pause/step). Encoding: hollow = client gave up but GPU still computing; spiked = failed; circular timer on the client = waiting before retry.
- **Narrated checkpoints.** Use The Secret Lives of Data's event gating: pause narration when p99 first crosses the timeout line, and again when the alert fires. Rig the seed so the crossing happens at the narrated stage.
- **Persistence.** Optionally, after rollback, keep the retry queue draining for a while (Brooker's "deferred retries form an implicit queue"), so the reader sees the effect outlive the cause.

**2. GPU job placement**
- samwho Load Balancing grammar: nodes shaded by capacity (greyscale = speed), jobs sized by cost, 3 queue slots per node, algorithms switched one per demo (round robin → least-loaded → latency-aware/PEWMA).
- Comparison bars of queue-wait p50/p95/p99 and dropped/rejected jobs, computed from fixed-seed runs like samwho's "3 simulations… 60 seconds."
- A Shuffle button to change node speeds mid-run.

**3. Fleet health (pausing a slow node)**
- A per-node number under each GPU node (EWMA step time) plus thin coloured EWMA lines, as in samwho's PEWMA demo.
- A rank × time heat map (Gregg) so one slow node stands out as a hot row.
- A Jepsen-style shaded band for "node paused / cordoned".
- An alert with `for:` and `keep_firing_for` to show why you don't pause a node on one slow sample.
- RaftScope-style right-click on a node: "slow down / pause / resume".

**4. Queue drain after borrowed workers leave**
- Two series: queue depth and **age of oldest item / first-attempt age** (AWS), with a vertical annotation "borrowed workers returned".
- Show the bimodal flip: drain rate is now below arrival rate, so age climbs linearly.
- Print the arithmetic from AWS ("recovery needs spare capacity": backlog ÷ (service rate − arrival rate) = drain time).
- A small queue widget with 5 slots and hollow items for jobs that exceeded their deadline while queued (samwho Queueing).
- An optional LIFO/sidelining toggle, as in the AWS article.

**5. Collective-communication waits**
- RaftScope-style arcs on each rank showing time waiting at the barrier.
- A per-step trace waterfall (one row per rank): compute span, then a "wait for slowest" span, with the straggler's span highlighted in red, Honeycomb-style. Pick the slowest step by rule.
- Time slowed 50 to 100x, with the real microsecond or millisecond figures quoted in text.
- The Secret Lives of Data-style narration: "Rank 3 is late… everyone else waits" gated on the simulated event.

**6. Checkpoint commit**
- The Secret Lives of Data replication narration translated directly: "the shard is written… the checkpoint is committed once all (or a quorum of) shards acknowledge…" with a Continue button between beats, and a rigged failure ("kill a writer mid-commit") to show an uncommitted checkpoint being discarded.
- A throughput time series with a checkpoint annotation for each commit, and the stall duration as a shaded band.

**7. Replica rejoin**
- The ngrok probes grammar: a ready counter (for example "3/4 ready"), the rejoining replica outside rotation until `successThreshold` passes, then traffic visibly shifting to it.
- SRE advice that cold caches need a slow ramp: a staged weight ramp annotated like canary steps (1% → 10% → 50% → 100%), with its own p99 line, so a too-fast ramp produces a visible latency spike.
- RaftScope "restart" plus log catch-up as an optional detail.

**Cross-cutting rules for all pages**
- At most one animated lane, at a human rate. Everything else is aggregates at a fixed step.
- Speed control plus pause, step and replay.
- Seeded and rigged randomness for narrated moments.
- Real numbers quoted in text with their source.
- One change per demo; playground last.

### Gaps
- I did not inspect the Infra 201 pages themselves (out of scope per the brief), so the mapping assumes only what the brief describes.
- I did not find an existing explainer that combines an animated request lane with a live production-style dashboard (annotations plus alert plus sampled trace) on one page. The combined design above is untested.

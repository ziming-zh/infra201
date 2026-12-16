/* The walkthrough: the page shows one thing at a time, in order, and says in a line or two what to look at.
   A page's source declares TOUR, a list of 4–7 steps:
     { at:     a selector or () => element, or a list of them: what to look at. It is lit and the rest of the page is dimmed.
               Several selectors light several places; one that matches nothing yet (".panel.look") lights up when it
               appears, so a step can light the list the reader clicks in and the panel each click points to.
       say:    L(en, zh), or () => text: one or two short sentences: what this is and what to notice in it.
               A number in it is computed from the page's data, like every number on the page.
       act:    L(en, zh), optional: the one action that moves on ("Click a step inside the red band").
       until:  a selector that exists, or () => true, once the reader has done it. Without it the step has a Next button.
       show:   () => void, optional: does the action for a reader who presses "Show me".
       go:     L(en, zh), optional: names that button when it is the action itself ("▶ Run 8 seconds"), so a
               control that is off screen never has to be found. 
       before: () => void, optional: sets the page up for the step (zoom, pick an incident, pause). }
   The page opens on step 1 the first time; "Explore on your own" ends it and lets the reader use every control.
   The Walkthrough button in the nav starts it again; ?tour=1 forces it. Needs L() and ZH from the page. */
(() => {
  if (typeof TOUR === "undefined" || !TOUR.length) return;
  const KEY = "infra201-tour:" + location.pathname.replace(/\/zh\//, "/");
  const T = (en, zh) => (typeof ZH !== "undefined" && ZH ? zh : en);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const dim = document.createElementNS(NS, "svg"); dim.id = "tourdim"; dim.setAttribute("aria-hidden", "true"); dim.style.display = "none";
  dim.innerHTML = `<path class="shade" fill-rule="evenodd"/><g class="rings"></g>`;
  const shade = dim.firstChild, rings = dim.lastChild;
  const card = document.createElement("div"); card.id = "tourcard"; card.hidden = true;
  card.setAttribute("role", "dialog"); card.setAttribute("aria-live", "polite"); card.setAttribute("aria-label", T("Walkthrough", "导览"));
  document.body.append(dim, card);
  const nav = document.querySelector("nav");
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "tourbtn"; btn.textContent = T("Walkthrough", "导览");
  if (nav) { const r = nav.querySelector(".right"); nav.insertBefore(btn, r ? r.nextSibling : null); }

  let i = -1, timer = 0, raf = 0, last = "";
  const one = a => typeof a === "function" ? a() : document.querySelector(a);   // a selector, or a function giving an element
  const pick = at => (Array.isArray(at) ? at : [at]).flatMap(one).filter(Boolean);
  const met = s => typeof s.until === "function" ? !!s.until() : !!document.querySelector(s.until);
  const box = (x, y, w, h, R) => `M${x + R} ${y}H${x + w - R}A${R} ${R} 0 0 1 ${x + w} ${y + R}V${y + h - R}A${R} ${R} 0 0 1 ${x + w - R} ${y + h}H${x + R}A${R} ${R} 0 0 1 ${x} ${y + h - R}V${y + R}A${R} ${R} 0 0 1 ${x + R} ${y}Z`;
  function place() {   // every frame: the lit places follow their elements through scrolling, redraws and new content
    raf = 0;
    if (i < 0) return;
    const W = innerWidth, H = innerHeight, pad = 6;
    const rs = pick(TOUR[i].at).map(e => e.getBoundingClientRect()).filter(r => r.width && r.height)
      .map(r => [r.left - pad, r.top - pad, r.width + 2 * pad, r.height + 2 * pad].map(Math.round));
    const key = W + "," + H + ":" + rs.join(";");
    if (key !== last) {
      last = key;
      shade.setAttribute("d", `M0 0H${W}V${H}H0Z` + rs.map(([x, y, w, h]) => box(x, y, w, h, 14)).join(""));
      rings.innerHTML = rs.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/>`).join("");
    }
    raf = requestAnimationFrame(place);
  }
  function scrollTo(e) {   // the first place, centred in the room above the card when it fits
    if (!e) return;
    const r = e.getBoundingClientRect(), top = 16, room = innerHeight - card.offsetHeight - 24 - top;
    const y = scrollY + r.top - (r.height < room ? top + (room - r.height) / 2 : top);
    window.scrollTo({ top: Math.max(0, y), behavior: reduce ? "auto" : "smooth" });
  }
  function show(n) {
    clearInterval(timer);
    i = n; const s = TOUR[i];
    if (s.before) s.before();
    const end_ = i === TOUR.length - 1, act = !!s.until;
    card.innerHTML = `<div class="tc-top"><span class="tc-n">${i + 1} / ${TOUR.length}</span><button type="button" class="tc-x">${T("Explore on your own", "自己探索")} ×</button></div>` +
      `<p class="tc-say">${typeof s.say === "function" ? s.say() : s.say}</p>` + (s.act ? `<p class="tc-act"><span class="tc-dot"></span>${s.act}</p>` : "") +
      `<div class="tc-nav">${i ? `<button type="button" class="tc-back">← ${T("Back", "上一步")}</button>` : "<span></span>"}` +
      (act ? (s.show ? `<button type="button" class="tc-show${s.go ? " tc-go" : ""}">${s.go || T("Show me", "替我做")}</button>` : "<span></span>")
        : `<button type="button" class="tc-next">${end_ ? T("Explore on your own", "自己探索") : T("Next", "下一步") + " →"}</button>`) + `</div>`;
    dim.style.display = ""; card.hidden = false; document.body.classList.add("touring"); last = "";
    requestAnimationFrame(() => { scrollTo(pick(s.at)[0]); if (!raf) place(); });
    if (act) timer = setInterval(() => {   // the reader did it: tick, then move on
      if (!met(s)) return;
      clearInterval(timer); card.querySelector(".tc-act")?.classList.add("did");
      setTimeout(() => end_ ? end() : show(i + 1), reduce ? 300 : 800);
    }, 200);
  }
  function end() {
    clearInterval(timer); cancelAnimationFrame(raf); raf = 0;
    i = -1; dim.style.display = "none"; card.hidden = true; document.body.classList.remove("touring");
    try { localStorage.setItem(KEY, "done"); } catch (e) {}
  }
  card.addEventListener("click", e => {
    if (e.target.closest(".tc-x")) return end();
    if (e.target.closest(".tc-back")) return show(i - 1);
    if (e.target.closest(".tc-next")) return i === TOUR.length - 1 ? end() : show(i + 1);
    if (e.target.closest(".tc-show")) TOUR[i].show();
  });
  addEventListener("keydown", e => { if (e.key === "Escape" && i >= 0) end(); });
  btn.addEventListener("click", () => show(0));
  let seen = false; try { seen = localStorage.getItem(KEY) === "done"; } catch (e) {}
  if (!seen || /[?&]tour=1/.test(location.search)) setTimeout(() => show(0), 300);
})();

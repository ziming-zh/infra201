/* Infra 201 light / dark switch, and the player rail's fit (end of file). By default a page follows the system setting (theme.css);
   the button pins light or dark for the whole site (localStorage "infra201-theme").
   scripts/theme.py inlines this file into every episode and overview page; the home pages and
   the field guide load it from assets/. It runs in <head> so a pinned theme paints without a flash. */
(function () {
  var KEY = "infra201-theme", root = document.documentElement;
  var sys = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function saved() { try { var v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : null; } catch (e) { return null; } }
  function current() { return saved() || (sys && sys.matches ? "dark" : "light"); }
  function zh() { return /^zh/i.test(root.lang || ""); }

  /* <picture><source media="(prefers-color-scheme: dark)"> only knows the system setting: follow the pinned one */
  function pictures() {
    var s = saved();
    document.querySelectorAll("source[media*='prefers-color-scheme'], source[data-media]").forEach(function (el) {
      if (!el.dataset.media) el.dataset.media = el.getAttribute("media");
      var dark = /dark/.test(el.dataset.media);
      el.setAttribute("media", s ? ((s === "dark") === dark ? "all" : "not all") : el.dataset.media);
    });
  }
  function label(b) {
    var dark = current() === "dark";
    b.textContent = dark ? "☀" : "☾";
    var t = zh() ? (dark ? "切换到浅色" : "切换到深色") : (dark ? "Switch to light mode" : "Switch to dark mode");
    b.setAttribute("aria-label", t); b.title = t;
  }
  function apply() {
    var s = saved();
    if (s) root.setAttribute("data-theme", s); else root.removeAttribute("data-theme");
    pictures();
    var b = document.getElementById("theme-toggle"); if (b) label(b);
  }
  apply();
  if (sys && sys.addEventListener) sys.addEventListener("change", apply);
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(); });

  function mount() {
    if (document.getElementById("theme-toggle")) return;
    var b = document.createElement("button");
    b.id = "theme-toggle"; b.type = "button"; b.className = "theme-toggle";
    b.addEventListener("click", function () {
      var next = current() === "dark" ? "light" : "dark";
      /* back to "follow the system" when the choice matches it */
      try {
        if (next === (sys && sys.matches ? "dark" : "light")) localStorage.removeItem(KEY); else localStorage.setItem(KEY, next);
        apply();
      } catch (e) { root.setAttribute("data-theme", next); b.textContent = next === "dark" ? "☀" : "☾"; }   /* storage off: this page only */
    });
    /* episode and overview pages: in the top bar; home: beside the language switch; field guide: its top row */
    var bar = document.querySelector("header.bar"), links = document.querySelector(".top-links"), top = document.querySelector(".top"),
        nav = document.querySelector("body > nav");   /* experiment and notes pages */
    if (bar) bar.appendChild(b);
    else if (links) links.appendChild(b);
    else if (top) top.appendChild(b);
    else if (nav) nav.appendChild(b);
    else { b.classList.add("floating"); document.body.appendChild(b); }
    label(b); pictures();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();

  /* The player's rail: with many acts (a chapter overview has one per question), the names would be cut to a few
     letters. Then number the acts instead; the current act's name is shown under the picture, and the title keeps
     each name as a tooltip. Phones show no names at all (the template's own CSS). */
  function rail() {
    var r = document.getElementById("rail");
    if (!r || r.dataset.fit) return;
    var names = r.querySelectorAll(".act-name");
    if (!names.length) return;
    r.dataset.fit = "1";
    names.forEach(function (n, i) { n.dataset.n = (i < 9 ? "0" : "") + (i + 1); if (!n.title) n.title = n.textContent; });
    var wide = window.matchMedia ? matchMedia("(min-width:721px)") : null;
    function fit() {
      r.classList.remove("nums");
      if (wide && !wide.matches) return;
      var cut = false;
      names.forEach(function (n) { if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) cut = true; });
      if (cut) r.classList.add("nums");
    }
    fit();
    window.addEventListener("resize", fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", rail); else rail();
})();

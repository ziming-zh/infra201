/* ---------- lab helpers: pure JS, no DOM (scripts/lab_check.py runs these headless) ---------- */
const L = (e, z) => ZH ? z : e;                       // every string in a lab is L("English", "中文")
const GB = 1e9, GiB = 1024 ** 3, MiB = 1024 ** 2, KiB = 1024;
/* seeded random numbers: a sim draws only from its own makeRng(p.seed), so a check can replay it */
function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const expo = (R, rate) => -Math.log(1 - R()) / rate;   // Poisson inter-arrival time
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function pct(a, p) { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
const fmtB = b => b >= GiB ? (b / GiB).toFixed(b >= 10 * GiB ? 0 : 1) + " GiB" : b >= MiB ? (b / MiB).toFixed(0) + " MiB" : b >= KiB ? (b / KiB).toFixed(0) + " KiB" : Math.round(b) + " B";
const fmtT = s => !isFinite(s) ? "—" : s < 1e-3 ? Math.round(s * 1e6) + " µs" : s < 1 ? Math.round(s * 1000) + " ms" : s < 60 ? s.toFixed(1) + " s" : s < 3600 ? Math.floor(s / 60) + " min " + String(Math.round(s % 60)).padStart(2, "0") + " s" : (s / 3600).toFixed(1) + " h";
const fmtN = n => !isFinite(n) ? "—" : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 1e4 ? Math.round(n / 1000) + "k" : Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + "k" : Math.abs(n) >= 100 || Math.abs(n - Math.round(n)) < .05 ? String(Math.round(n)) : n.toFixed(1);   // 12.8 stays 12.8, 450.3 is 450
const fmtClock = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
/* An alert rule as Prometheus runs it: the condition must hold for `for` windows in a row before the alert fires
   (pending until then), and once firing it stays firing for `keep` windows after the condition clears (keep_firing_for).
   st is {state: "inactive" | "pending" | "firing", n, k}; returns the next st and "fire", "resolve" or null. */
function alertStep(st, ok, rule) {
  const s = Object.assign({ state: "inactive", n: 0, k: 0 }, st);
  if (ok) {
    s.n++; s.k = 0;
    if (s.state === "firing") return [s, null];
    if (s.n >= (rule.for || 1)) { s.state = "firing"; return [s, "fire"]; }
    s.state = "pending"; return [s, null];
  }
  s.n = 0;
  if (s.state === "firing") { s.k++; if (s.k > (rule.keep || 0)) { s.state = "inactive"; s.k = 0; return [s, "resolve"]; } return [s, null]; }
  s.state = "inactive"; return [s, null];
}
const niceStep = x => { const e = 10 ** Math.floor(Math.log10(x || 1)), f = x / e; return [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find(k => f <= k) * e; };   // a round step, so every tick is a round number
/* ---------- /lab helpers ---------- */

#!/usr/bin/env python3
"""Exercise the assembled profiler pages in macOS JavaScript, without writing HTML.

python3 scripts/profile_check.py critical-path low-precision-break-even
python3 scripts/profile_check.py --all
"""
import pathlib
import subprocess
import sys
from unittest.mock import patch

sys.dont_write_bytecode = True
import lab


# Run the actual kit, including its labels, prediction buttons and canvas calls.
STUB = r"""
const elements = new Map(), window = {}, location = {search:""}, devicePixelRatio = 2;
let width = 286, height, context = "initial render", reduced = false, observer, frame, moving = false;
function requireValue(ok,what) { if (!ok) throw Error(context + " / " + what); }
function shown(v) {
  requireValue(v !== undefined && !/NaN|undefined|Infinity|\[object Object\]/.test(String(v)),
               "invalid display value " + String(v).slice(0,150));
}
function scan(v) {
  if (v && typeof v === "object") Object.values(v).forEach(scan);
  else if (typeof v !== "function") shown(v);
}
const ctx = new Proxy({}, {
  get(o,k) {
    if (k in o) return o[k];
    if (k === "measureText") return s => { shown(s); return {width:String(s).length*7}; };
    return (...args) => {
      args.forEach(shown);
      if (k === "clearRect") height = args[3];
      const inside = (x,y) => requireValue(x>=-.01 && x<=width+.01 && y>=-.01 && y<=height+.01,
        k + " outside canvas at " + x + ", " + y);
      const [x,y,a,b] = args;
      if (k === "moveTo" || k === "lineTo") inside(x,y);
      if (k === "fillText") inside(y,a);
      if (k === "fillRect" || k === "strokeRect") { inside(x,y); inside(x+a,y+b); }
      if (k === "arc") { inside(x-a,y-a); inside(x+a,y+a); }
    };
  },
  set(o,k,v) { shown(v); o[k] = v; return true; }
});
function element(id) {
  if (!elements.has(id)) elements.set(id, new Proxy({
    id, style:{}, hidden:false, setAttribute(k,v) { shown(v); },
    getBoundingClientRect() { return {left:0,top:0,width}; }, getContext() { return ctx; }
  }, {set(o,k,v) {
    if (["textContent","innerHTML","width","height"].includes(k)) shown(v);
    o[k]=v; return true;
  }}));
  return elements.get(id);
}
const document = {getElementById:element,querySelector:element,querySelectorAll:()=>[],addEventListener(){}};
const getComputedStyle = () => ({getPropertyValue:k => "#888"});
const matchMedia = () => ({get matches(){return reduced;},addEventListener(){}});
function addEventListener() {}
function requestAnimationFrame(cb) { frame = now => { moving=false; cb(now); }; moving = true; return 1; }
function cancelAnimationFrame() { moving = false; }
class MutationObserver { observe() {} }
class IntersectionObserver {
  constructor(cb) { this.cb=cb; this.targets=[]; observer=this; }
  observe(target) { this.targets.push(target); }
  disconnect() {}
  show(on) { this.cb(this.targets.map(target=>({target,isIntersecting:on,intersectionRatio:+on}))); }
}
class URLSearchParams { get() {return null;} }
"""

TEST = r"""
const F = PROFILE, lanes = F.view === "lanes";
requireValue(lanes || F.view === "roofline","unknown view");
scan(F); scan(MAP);
for (const id of HERE) requireValue(MAP.some(n=>n.id===id),"unknown map node " + id);
requireValue([2,3].includes(F.questions.length),"expected 2 or 3 questions");
const defaults = {seed:11};
let states = [defaults];
for (const c of F.controls) {
  requireValue(typeof c.value === "boolean" && c.options.length === 2,"binary control " + c.id);
  defaults[c.id] = c.value;
  states = states.flatMap(p=>[false,true].map(value=>({...p,[c.id]:value})));
}
function validate(p,compare) {
  const m = F.model(p,compare);
  scan(m);
  requireValue(m.guide && m.result && [0,1].includes(m.active),"missing result or selection");
  if (lanes) {
    requireValue(m.traces.length===2 && m.active===+p[compare],"expected both timelines");
    for (const a of m.traces) {
      requireValue(a.end > 0 && a.end <= F.span,"step outside time axis");
      for (const row of a.rows) {
        let end = 0;
        for (const b of row.boxes.slice().sort((u,v)=>u.t0-v.t0)) {
          const tag = [a.label,row.label,b.name,b.t0,b.t1].join(" ");
          requireValue(b.name && b.why && (b.color || row.capacity),"incomplete box " + tag);
          if (row.capacity) {
            requireValue(row.capacity>0 && b.bands.every(s=>s.name && s.color && s.bytes>=0) &&
              b.bands.reduce((v,s)=>v+s.bytes,0)<=row.capacity,"invalid memory bands " + tag);
          }
          requireValue(Number.isFinite(b.t0) && Number.isFinite(b.t1) && b.t1>=b.t0,"invalid interval " + tag);
          requireValue(b.t0>=end,"overlap " + tag);
          requireValue(b.t1<=a.end,"past step end " + tag);
          if (b.highlight) requireValue(b.t0<=b.highlight[0] && b.highlight[0]<=b.highlight[1] &&
            b.highlight[1]<=b.t1,"highlight outside interval " + tag);
          end=b.t1;
        }
      }
    }
    if (m.stops) requireValue(m.stops.length>1 && m.stops[0]===0 &&
      m.stops.every((v,i)=>!i || v>m.stops[i-1]) &&
      m.stops[m.stops.length-1]===Math.max(...m.traces.map(a=>a.end)),"bad step boundaries");
  } else {
    requireValue(m.panels.length && m.active===+p[F.format],"missing panel or wrong format");
    for (const d of m.panels) {
      requireValue(d.bandwidth>0 && d.peaks.length===2 && d.points.length && !(d.points.length%2),"incomplete roofline");
      d.points.forEach((pt,i)=>{
        const limit = Math.min(d.peaks[i%2],pt.intensity*d.bandwidth);
        requireValue(pt.time>0 && pt.intensity>=F.x[0] && pt.intensity<=F.x[1] &&
          pt.rate>=F.y[0] && pt.rate<=F.y[1] && pt.rate<=limit+1e-6,"point outside roofline " + pt.label);
      });
    }
  }
  return m;
}
function click(id,key,i) { element(id).onclick({target:{closest:()=>({dataset:{[key]:String(i)}})}}); }
const claims=[];
F.questions.forEach((q,i)=>{
  context = "preset " + (i+1) + " " + q.says;
  const m=validate({...defaults,...q.set},q.compare || F.controls[0].id);
  requireValue(q.predict.options.length===3 && q.predict.options[q.predict.answer],"invalid prediction");
  requireValue(typeof q.says==="string" && q.says.length && q.check(m)===true,"claim failed");
  for (const k of [-1,0,1,2]) {
    click("qs","i",i);
    requireValue(element("profile").hidden && !moving,"revealed before prediction");
    click("scenario","k",k);
    requireValue(!element("profile").hidden && element("result").textContent===m.result,"wrong reveal");
  }
  claims.push(q.says);
});
function change(id,value) { element("controls").onchange({target:{name:id,value:String(+value)}}); }
for (const p of states) {
  context = JSON.stringify(p);
  for (const c of F.controls) change(c.id,p[c.id]);
  for (const c of F.controls) {
    context=JSON.stringify(p)+" / "+c.id;
    const m=validate(p,c.id);
    change(c.id,p[c.id]);
    requireValue(element("result").textContent===m.result,"controls disagree with model");
    for (width of [278,560,1100]) {
      for (const t of [0,.3,.6,.8,.95,1.2,1.6,100]) window.__seek(t);
      if (lanes) {
        const n=m.traces.reduce((s,a)=>s+a.rows.reduce((k,r)=>k+r.boxes.length,0),0);
        for (let i=1;i<=n;i++) { element("box").selectedIndex=i; element("box").onchange(); }
      }
    }
  }
}
context="playback";
observer.show(false); element("restart").onclick();
requireValue(!moving,"off-screen playback");
observer.show(true); requireValue(moving,"missing playback");
frame(0); frame(200);
element("pause").onclick(); requireValue(!moving,"pause");
element("step").onclick(); requireValue(!moving,"step");
element("restart").onclick(); frame(0); frame(100000);
requireValue(!moving && element("skip").disabled,"did not hold at end");
reduced=true; element("restart").onclick();
requireValue(!moving && element("skip").disabled,"reduced motion");
return claims.join("\n")+"\n"+states.length+" combinations";
"""


def check(slug):
    if not lab.kind(slug) or lab.kind(slug)[0] != "profile":
        raise ValueError("profile.js is not the selected source")
    with patch.object(pathlib.Path, "write_text", autospec=True) as output:
        lab.build(slug)
    if output.call_count != 2:
        raise ValueError("expected English and Chinese pages")
    for zh, call in enumerate(output.call_args_list):
        path, page = call.args
        if "{{" in page or f"const ZH = {('false', 'true')[zh]}" not in page:
            raise ValueError(f"incomplete output {path}")
        script = page.rsplit("<script>", 1)[1].split("</script>", 1)[0]
        js = '(function(){\n"use strict";\n' + STUB + script + TEST + '\n})();'
        r = subprocess.run(["osascript", "-l", "JavaScript", "-"], input=js,
                           text=True, capture_output=True, timeout=60)
        if r.returncode or not r.stdout.strip():
            raise ValueError(f"{path}: {r.stderr.strip() or 'no result'}")
        print(f"ok   {slug} [{'zh' if zh else 'en'}]\n  " + r.stdout.strip().replace("\n", "\n  "))


if __name__ == "__main__":
    slugs = sys.argv[1:]
    if slugs == ["--all"]:
        slugs = sorted(p.parent.name for p in (lab.ROOT / "sources").glob("*/profile.js"))
    if not slugs:
        sys.exit(__doc__)
    failed = False
    for slug in slugs:
        try:
            check(slug)
        except Exception as exc:
            print(f"FAIL {slug}: {exc}")
            failed = True
    print("FAILED" if failed else "all checks passed")
    sys.exit(int(failed))

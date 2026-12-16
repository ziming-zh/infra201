"""Inline assets/theme.css (the site palette) and assets/theme.js (the light / dark switch) into a built page, just before </head>, and make
the page's music a random pick from assets/music/ (the page's own music.m4a if that fails).
Every sources/<slug>/build.py calls apply(); overview pages get it from their episode shell.
Idempotent: a page that already has the block gets the current file instead."""
import pathlib, re
CSS = pathlib.Path(__file__).resolve().parent.parent / "assets" / "theme.css"
A, B = "<style id=\"infra201-theme\">", "</style><!-- /infra201 theme -->"
JS = CSS.parent / "theme.js"   # the light / dark switch, inlined right after the palette
TRACKS = sorted(f.name for f in (CSS.parent / "music").glob("*.m4a"))
MUSIC_JS = """<script id="infra201-music">
/* each visit plays one of the study loops in assets/music/, at random, never the one played last */
function infra201Music(own) {
  const T = %s, p = location.pathname;
  own = /\/zh\/[^/]*$/.test(p) ? "../music.m4a" : "music.m4a";   /* the page's own loop, also after make_zh copies the page */
  const i = Math.max(p.lastIndexOf("/episodes/"), p.lastIndexOf("/topics/"));
  if (i < 0 || !T.length) return fetch(own);
  /* never the same loop twice in a row: remember the last one in this browser */
  let last = null; try { last = localStorage.getItem("infra201-music"); } catch (e) {}
  const pool = T.length > 1 ? T.filter(t => t !== last) : T;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  try { localStorage.setItem("infra201-music", pick); } catch (e) {}
  const url = p.slice(0, i + 1) + "assets/music/" + pick;
  return fetch(url).then(r => r.ok ? r : fetch(own), () => fetch(own));
}
</script>"""

def apply(page):
    page = music(page)
    block = (A + "\n" + CSS.read_text(encoding="utf-8") + B
             + '<script id="infra201-theme-js">\n' + JS.read_text(encoding="utf-8") + "</script><!-- /infra201 theme js -->")
    page = re.sub(r'<script id="infra201-theme-js">.*?</script><!-- /infra201 theme js -->', "", page, flags=re.S)
    if A in page:
        return re.sub(re.escape(A) + r".*?" + re.escape(B), lambda m: block, page, flags=re.S)
    assert "</head>" in page
    return page.replace("</head>", block + "\n</head>", 1)

def music(page):
    import json
    page = re.sub(r'<script id="infra201-music">.*?</script>\n?', "", page, flags=re.S)
    page = re.sub(r'fetch\("((?:\.\./)?music\.m4a)"\)\.then\(r => r\.arrayBuffer\(\)\)', r'infra201Music("\1").then(r => r.arrayBuffer())', page)
    page = page.replace('infra201Music().then', 'infra201Music("music.m4a").then')
    if "infra201Music(" not in page:
        return page
    return page.replace("</head>", MUSIC_JS % json.dumps(TRACKS) + "\n</head>", 1)

if __name__ == "__main__":   # re-theme pages in place: python3 scripts/theme.py episodes/*/index.html ...
    import sys
    for f in sys.argv[1:]:
        p = pathlib.Path(f); tmp = p.with_suffix(".tmp")
        tmp.write_text(apply(p.read_text(encoding="utf-8")), encoding="utf-8"); tmp.replace(p)   # atomic: readers never see half a page

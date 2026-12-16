"""Build episodes/<slug>/index.html from the animated-talk template and story.js (the scenes).
Run from anywhere: python3 sources/<slug>/build.py. Then run make_zh.py and make_voice.py."""
import os, re
HERE = os.path.dirname(os.path.abspath(__file__))
SLUG = os.path.basename(HERE)
T = os.path.expanduser("~/.claude/skills/animated-talk/assets/template/index.html")
story = open(os.path.join(HERE, "story.js"), encoding="utf-8").read()
s=open(T, encoding="utf-8").read()
a=s.index("/* ---------- the story ---------- */"); b=s.index("/* ---------- the player ---------- */")
s=s[:a]+story+s[b:]
s=s.replace('<footer class="foot">', '<footer class="foot">\n      <a href="interactive.html" style="color:var(--blue-ink);font-weight:650">Try the experiment →</a>', 1)
TITLE="What can speed up a short chain of PyTorch operations?"
rep=[
 ("<title>TALK TITLE</title>",f"<title>{TITLE} · Infra 201</title>"),
 ('<meta property="og:title" content="TALK TITLE">',f'<meta property="og:title" content="{TITLE}">'),
 ('content="ONE SENTENCE for link previews. A narrated, animated story."','content="Follow one small tensor through three PyTorch kernels to see what graph replay saves, what fusion saves, and how a trace tells you which one you need."'),
 ('content="ONE SENTENCE: what the talk shows."','content="Follow one small tensor through three PyTorch kernels to see what graph replay saves, what fusion saves, and how a trace tells you which one you need."'),
 ('<a href="/">← home</a>','<a href="../../">← Infra 201</a>'),
 ('<span class="date">MONTH YEAR</span>','<span class="date">December 14, 2026</span>'),
 ('aria-label="TALK TITLE: an animated story"',f'aria-label="{TITLE} An animated story"'),
 ('<a href="https://github.com/OWNER/PROJECT" target="_blank" rel="noopener">PROJECT · GitHub</a>','<a href="https://github.com/ziming-zh/infra201" target="_blank" rel="noopener">Infra 201 · GitHub</a>'),
 ('<a href="/">home</a>','<a href="../../">Infra 201</a>'),
]
for x,y in rep:
    assert x in s,x; s=s.replace(x,y)
s=re.sub(r'\n    <details class="transcript" id="transcriptBox">.*?</details>','',s,flags=re.S)
import sys; sys.path.insert(0, os.path.join(HERE, "..", "..", "scripts")); from theme import apply as theme
s = theme(s).replace('</head>', '<style>\n/* Leave a caption band on portrait displays. The diagrams retain their own aspect ratio. */\n.narr{width:max-content;max-width:88%}\n@media(max-width:720px){\n  .narr{max-width:96%;bottom:6px;overflow-wrap:anywhere}\n  .player:not(.fs) .stage:not(.nosubs){aspect-ratio:auto;height:calc((100vw - 32px)*.5625 + 54px)}\n  .player:not(.fs) .stage:not(.nosubs) > svg{height:calc(100% - 54px)}\n  .player:not(.fs) .flash{display:none}\n  .player:not(.fs) .zoomin{top:4px;right:4px;font-size:11px;padding:5px 8px}\n}\n@media(max-width:420px){\n  .player:not(.fs) .stage:not(.nosubs){height:calc((100vw - 32px)*.5625 + 64px)}\n  .player:not(.fs) .stage:not(.nosubs) > svg{height:calc(100% - 64px)}\n}\n@media(max-width:410px){\n .below{grid-template-columns:minmax(0,1fr)}\n .ctrl{min-width:0;gap:5px}\n .ctrl button{min-width:40px;padding-inline:9px}\n .ctrl #play{min-width:84px;padding-inline:7px;gap:5px}\n .count{min-width:46px;font-size:12px}\n .act.cur .act-name{display:none}\n}\n@media(max-width:359px){.count{display:none}}\n</style>\n' + '</head>',1)
assert 'id="article"' not in s and "TALK TITLE" not in s and "OWNER" not in s
os.makedirs(os.path.join(HERE, "..", "..", "episodes", SLUG), exist_ok=True)
open(os.path.join(HERE, "..", "..", "episodes", SLUG, "index.html"), "w", encoding="utf-8").write(s)
print("built")

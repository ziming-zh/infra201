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
TITLE="What does linear attention keep between prefill and decode?"
rep=[
 ("<title>TALK TITLE</title>",f"<title>{TITLE} · Infra 201</title>"),
 ('<meta property="og:title" content="TALK TITLE">',f'<meta property="og:title" content="{TITLE}">'),
 ('content="ONE SENTENCE for link previews. A narrated, animated story."','content="A linear attention layer hands decode one state of fixed size, carried from chunk to chunk through prefill, while a full attention layer beside it hands over a cache that grows with the prompt."'),
 ('content="ONE SENTENCE: what the talk shows."','content="A linear attention layer hands decode one state of fixed size, carried from chunk to chunk through prefill, while a full attention layer beside it hands over a cache that grows with the prompt."'),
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
s = theme(s)
assert 'id="article"' not in s and "TALK TITLE" not in s and "OWNER" not in s
os.makedirs(os.path.join(HERE, "..", "..", "episodes", SLUG), exist_ok=True)
open(os.path.join(HERE, "..", "..", "episodes", SLUG, "index.html"), "w", encoding="utf-8").write(s)
print("built")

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
TITLE="When does double buffering hide memory latency, and when doesn't it?"
rep=[
 ("<title>TALK TITLE</title>",f"<title>{TITLE} · Infra 201</title>"),
 ('<meta property="og:title" content="TALK TITLE">',f'<meta property="og:title" content="{TITLE}">'),
 ('content="ONE SENTENCE for link previews. A narrated, animated story."','content="Double buffering turns L + C per tile into max(L, C) when the next load can be issued early. Whether that’s a gain depends on how L compares with C, how many tiles a block has and how many blocks the SM already runs. A narrated, animated story."'),
 ('content="ONE SENTENCE: what the talk shows."','content="When double buffering hides memory latency in a GPU kernel, and what takes the gain away, from short tile loops to loads that depend on the last tile."'),
 ('<a href="/">← home</a>','<a href="../../">← Infra 201</a>'),
 ('<span class="date">MONTH YEAR</span>','<span class="date">December 2026</span>'),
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
open(os.path.join(HERE, "..", "..", "episodes", SLUG, "index.html"), "w", encoding="utf-8").write(s)
print("built")

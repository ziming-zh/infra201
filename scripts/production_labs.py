"""Build the two language versions of each simulated-case experiment after catalog and chapter edits."""
from pathlib import Path
import html, json, re
from theme import apply
root=Path(__file__).resolve().parents[1]
topics=list(json.loads((root/'episodes.json').read_text())['topics'])   # every chapter, in reading order
catalog=json.loads((root/'episodes.json').read_text())
by_slug={e['slug']:e for e in catalog['episodes']}
rows=[c for key in topics for c in json.loads((root/'sources/topics'/f'{key}.json').read_text())['chapters'] if (root/'sources'/c['slug']/'experiment.js').exists() and not any((root/'sources'/c['slug']/f).exists() for f in ('lab.js','case.js','console.js','bench.js','profile.js','trajectory.js'))]   # those are built by scripts/lab.py
for i,c in enumerate(rows):
    slug=c['slug']
    e=by_slug[slug]
    template=(root/'templates/production-lab.html').read_text().replace('{{experiment}}',(root/'sources'/slug/'experiment.js').read_text())
    for zh in (False,True):
        t=re.sub(r'\[\[([^|\n\[\]]+)\|([^\n\]]+)\]\]',lambda m:m[2 if zh else 1],template)
        up='../../../' if zh else '../../'
        data=dict(lang='zh-CN' if zh else 'en',home=up+('zh/' if zh else '')+'index.html',other='../interactive.html' if zh else 'zh/interactive.html',
                  map=up+'overview/'+('zh/' if zh else '')+'index.html#cases',title=html.escape(e['title_zh' if zh else 'title']),
                  topic=catalog['topics'][e['topic']]['zh' if zh else 'en'],scene=c.get('experiment_scene', c['scene']),
                  next=up+'episodes/'+rows[(i+1)%len(rows)]['slug']+('/zh' if zh else '')+'/interactive.html')
        for k,v in data.items():t=t.replace('{{'+k+'}}',v)
        assert '{{' not in t and not re.search(r'\[\[[a-zA-Z ]+\|',t)
        (root/'episodes'/slug/('zh' if zh else '')/'interactive.html').write_text(apply(t))
    print(slug)

"""Build both editions with python3 scripts/overview.py. No network or third-party runtime."""
import html, json, re, sys
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'sources/overview'
sys.dont_write_bytecode=True
sys.path.insert(0,str(SRC))
from art import draw,teaser
sys.path.insert(0,str(ROOT/'scripts'))
from lab import kind as labkind
def entry(zh):
    href='../overview/zh/' if zh else 'overview/'
    name='AI Infra 都在做什么？' if zh else 'What does AI infrastructure work involve?'
    sub='用一个模拟改动，看清从数据、训练到上线，每个环节由谁负责、该查什么。' if zh else 'Follow one made-up change from the data to the users, and see which team handles each step and what they check.'
    action='打开全景图' if zh else 'Explore the map'
    return f'''<a class="atlas-entry" href="{href}"><div><span class="kicker">{'全站导览' if zh else 'FIELD GUIDE'}　 /　 INFRA 201</span><h2>{name}</h2><p>{sub}</p><b>{action} ↗</b></div>{teaser()}</a>'''
def read(name):
    return [s.split('|') for s in (SRC/name).read_text().splitlines() if s]
def build(zh):
    def t(en,cn):return cn if zh else en
    lang=t('en','zh-CN')
    prefix=t('../','../../')
    node=[];work=[];seen=[];c=-1
    cat={e['slug']:e for e in json.loads((ROOT/'episodes.json').read_text())['episodes']}
    for r in read('work.txt'):
        if r[0].startswith('@'):
            cur={'id':r[0][1:],'name':t(*r[1:]),'say':[]};node.append(cur);c=0
        elif len(r)==2:
            cur[['question','team','problem','test','metric'][c]]=t(*r);c+=1
        else:
            key,en,cn,q,qz,check,checkz,refs=r;links=[]
            for link in refs.split():
                slug,anchor=link.split('#')
                assert anchor in json.loads((ROOT/'sources'/slug/'zh/narration.json').read_text())
                assert f'id: "{anchor}"' in (ROOT/'sources'/slug/'story.js').read_text()
                links.append([prefix+'episodes/'+slug+'/'+t('','zh/')+'#'+anchor,cat[slug][t('title','title_zh')]])
                seen.append(slug)
            work.append(dict(id=key,name=t(en,cn),node=cur['id'],group=cur['name'],q=t(q,qz),check=t(check,checkz),links=links))
    assert not (set(seen)-cat.keys()) and len(seen)==len(set(seen))
    assert len({a['id'] for a in work})==len(work)
    assert len(node)==len({a['id'] for a in node})
    assert all(a['id'] in {b['node'] for b in work} for a in node)
    for slug,anchor in re.findall(r"ref:'([a-z0-9-]+)#([a-z0-9-]+)'",(ROOT/'overview/overview.js').read_text()):
        assert slug in cat and f'id: "{anchor}"' in (ROOT/'sources'/slug/'story.js').read_text()
        assert anchor in json.loads((ROOT/'sources'/slug/'zh/narration.json').read_text())
    byid={m['id']:m for m in node}
    for key,en,cn in read('tour.txt'):byid[key]['say'].append(t(en,cn))
    refs={key:[url,t(en,cn)] for key,en,cn,url in read('readings.txt')}
    for m in node:m['source']=refs[m['id']]
    for f in work:f['source']=refs.get(f['id'],refs[f['node']])
    shifts=[]
    for r in read('migrations.txt'):
        if len(r)==3:
            shifts.append(dict(key=r[0],name=t(*r[1:]),lines=[]))
        else:shifts[-1]['lines'].append(t(*r))
    assert all(len(f['lines'])==4 and f['key'] in {a['id'] for a in work} for f in shifts)
    out=ROOT/'overview'/t('','zh');out.mkdir(exist_ok=True,parents=True)
    for n in node:
        assert len(n['say'])==2 and n['metric'] and n['source']
        for i in range(2):
            assert (out/'voice'/f"{n['id']}-{i}.m4a").stat().st_size>3000
    assert (ROOT/'overview/music.m4a').is_file()
    title=t('What does AI infrastructure work involve?','AI Infra 都在做什么？')
    experiments=set()
    # The catalog is append-only for new questions. Count only the cases with labs.
    recent=[k for k in cat if (ROOT/'sources'/k/'experiment.js').exists()][-8:]
    def courses():
        # the simulated cases (talks with a hands-on experiment), grouped under the work stage they belong to
        cards=[]
        topics=json.loads((ROOT/'episodes.json').read_text())['topics']
        for key in topics:
            spec=json.loads((ROOT/'sources/topics'/f'{key}.json').read_text())
            base=prefix+'topics/'+key+'/'+t('','zh/')
            rows=[]
            for i,c in enumerate(spec['chapters'],1):
                slug=c['slug']
                lab=labkind(slug)   # the format of its interactive page (scripts/lab.py KINDS), or None
                if not lab and not (ROOT/'sources'/slug/'experiment.js').exists():continue
                assert slug in seen and slug not in experiments
                experiments.add(slug)
                folder=prefix+'episodes/'+slug+'/'+t('','zh/')
                assert (ROOT/'episodes'/slug/t('','zh')/'interactive.html').exists()
                name=html.escape(cat[slug][t('title','title_zh')])
                mark=f' data-recent="q{i}"' if slug in recent else ''
                rows.append(f'<li{mark}><a href="{folder}index.html">{name}</a><a class="try" href="{folder}interactive.html" aria-label="{t("Experiment","推演")} · {name}">{t(*lab[4]) if lab else t("Try","推演")} ↗</a></li>')
            if not rows:continue
            title=html.escape(spec[t('title','title_zh')])
            cards.append(f'<div class="course" id="{key}"><a class="listen" href="{base}index.html"><div><span>{t("Play chapter overview","播放章节速览")} ▶</span><h3>{title}</h3></div><picture><source media="(prefers-color-scheme:dark)" srcset="{base}poster-dark.png"><img loading="lazy" src="{base}poster.png" alt="" width="1200" height="675"></picture></a><ol>{"".join(rows)}</ol></div>')
        return ''.join(cards)
    main=(SRC/'page.html').read_text()
    main=re.sub(r'\[\[([^|\n]+)\|([^\]\n]+)\]\]',lambda m:t(m[1],m[2]),main)
    for k,v in dict(courses=courses(),recentcount=str(len(recent)),labcount=str(len(experiments)),singles=str(sum(len(a['links'])==1 for a in work)),covered=str(sum(bool(a['links']) for a in work)),title=title,lang=lang,root=prefix,home=t('../','../../zh/'),switch=t('zh/','../'),here=t('EN','中文'),other=t('中文','EN'),map=draw(node,zh),size=str(len(work)),count=str(len(seen)),data=json.dumps(dict(zh=zh,nodes=node,work=work,shifts=shifts),ensure_ascii=False).replace('</','<\\/'),assets=t('','../')).items():
        main=main.replace('{{'+k+'}}',v)
    assert '{{' not in main and '[[' not in main.split('<script')[0]
    (out/'index.html').write_text(main)
    print(lang,len(node),'stations',len(work),'areas',len(seen),'episode links',Counter(len(a['links']) for a in work))
    if set(cat)-set(seen):print('Not yet mapped:',sorted(set(cat)-set(seen)))
if __name__=='__main__':
    for z in [False,True]:build(z)

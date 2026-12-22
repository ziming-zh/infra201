"""Rebuild both languages of the series from the Infra 201 episode shell and local scripts."""
import json,re,textwrap,sys
from pathlib import Path
src=Path(__file__).resolve().parent
root=src.parents[1]
dest=root/'accelerators/en'
base=(root/'episodes/nvfp4-global-scale/index.html').read_text()
pre,post=base.split('/* ---------- the story ---------- */')[0],base[base.index('/* ---------- the player ---------- */'):]
pre=pre.replace('/topics/','/accelerators/').replace('href="../../"','href="../../../"').replace(' : "music.m4a";',' : "../../../assets/music/study.m4a";')
pre=pre.replace('<a href="../../../">Infra 201</a>','<a href="../">All five talks</a>\n      <a href="../../../">Infra 201</a>')

def sync_player(post):
    post=post.replace('cur = i; step = k;',"""cur = i; step = k;
    startDiagram(sc, i, k);""")
    post=post.replace('  function show(i, k, how) {',"""  let diagramFrame;
  function startDiagram(sc, index, k) {
    cancelAnimationFrame(diagramFrame);
    if (!index) return;
    const node = sc.el.querySelector('.flow'), start = performance.now();
    let prior = -1;
    function update(now) {
      if (index !== cur || k !== step) return;
      const driven = voiced() && !voiceBad && clipKey === clipOf(index,k);
      const fraction = reduce.matches ? 1 : driven
        ? (audio.duration ? audio.currentTime / audio.duration : 0)
        : (now-start)/(playing ? dwell() : 3000);
      const part = Math.min(1, Math.max(0, fraction*1.09));
      if (Math.abs(prior-part) > .003 || part === 1) {
        node.innerHTML = diagram(index-1, (k + part*.998)/2);
        prior = part;
      }
      if (part < 1 && (!driven || !audio.paused)) diagramFrame = requestAnimationFrame(update);
    }
    diagramFrame = requestAnimationFrame(update);
  }
  function show(i, k, how) {""")
    # Make the motion follow the audio even after a pause or a caption seek.

    post=post.replace('  function show(i, k, how) {',"""  for (const event of ["playing", "seeked", "error"]) audio.addEventListener(event, () => {
    if (cur > 0 && clipKey === clipOf(cur, step)) startDiagram(SCENES[cur], cur, step);
  });
  function show(i, k, how) {""")
    return post
post=sync_player(post)
data=(src/'english.txt').read_text().splitlines()
groups=[['Inputs','NVIDIA','AMD','Scheduling'],['Dot products','MTIA','TPU','Compare'],['Inputs','Prediction','Updates'],['Context','Outputs','Dependencies'],['Measurement','Timing','Scale']]
acts=[[0,0,1,1,1,1,2,2,2,2,3,3],[0,0,1,1,1,1,2,2,2,2,2,3]]+[[0,0,1,1,2,2]]*3
index=[]
for j,start in enumerate([0,13,26,33,40]):
 num=f'{j+1:02d}'
 lines=data[start:start+len(acts[j])+1]
 title,desc=lines[0].split('|')
 index.append((num,title,desc))
 prefix=pre.replace('Can the batch change how NVFP4 quantizes a request?',title).replace('href="zh/"',f'href="../../{num}.html"').replace('>← Infra 201</a>','>← Infra 201</a>')
 prefix=re.sub('(<meta (?:name="description"|property="og:description") content=")[^"]*',lambda m:m[1]+desc,prefix)
 prefix=prefix.replace('<a href="../">All five talks</a>', '<a href="../">All five talks</a>'+ (f'<a href="../0{j+2}/">Next talk →</a>' if j<4 else ''))
 labels=[['NVIDIA warp MMA','AMD matrix cores'],['Meta MTIA','TPU architecture'],['Generative recommenders','MTIA training','Llama 3'],['Meta ad ranking','Language model inference','Generative recommenders'],['MTIA training','PaLM','MTIA roadmap']][j]
 zh_data=json.loads((src/'zh'/f'{num}.json').read_text())
 urls=[url for label,url in zh_data['links']]
 assert len(urls)>=len(labels)
 links=' · '.join(f'<a href="{url}" rel="noopener" target="_blank">{label}</a>' for label,url in zip(labels,urls))
 prefix=prefix.replace('<footer class="foot">','<nav class="foot" aria-label="Technical sources"><span>Sources</span>'+links+'</nav><footer class="foot">')
 story='''/* ---------- the story ---------- */
const ACTS = RAIL_NAMES(), RAIL = ACTS, PARTS = [], SCENES = [];
const scene = sc => SCENES.push(sc);
function chapter(){return ""}
function opening(){
 return T(80,161,TITLE_LINES,{f:"disp",size:55,w:750,lh:1.14,s:0,fx:"rise"})+
 T(83,413,"Infra 201  ·  Accelerators  /  NUM",{f:"mono",size:18,col:"ink3",s:0,d:.3})+
 G(B(80,475,236,58,"Play the story",{k:"solid-blue",r:29,size:20,a:"start",pad:58})+
 '<path d="M104 492v24l20-12z" class="c-paper"/>',{s:0,d:.4,act:"play",c:"cta"});
}
function figure(s){
 return T(600,61,SCENES[s+1].title,{f:"disp",a:"middle",size:34,w:750})+
 '<g class="flow" transform="translate(33 94) scale(1.1)" font-family="Inter,system-ui,sans-serif">'+diagram(s,.49)+'</g>';
}
function diagram(s,v){
 let out="";
 const W="var(--ink)", M="var(--green-ink)", B="var(--blue-ink)", Y="var(--amber-ink)", K="var(--fill)", G="var(--ink-2)", D="var(--paper)";
'''.replace('RAIL_NAMES()',json.dumps(groups[j])).replace('TITLE_LINES',json.dumps(textwrap.wrap(title,32,break_long_words=False))).replace('NUM',num)
 story+=(src/'helpers.js').read_text()+(src/(num+'.js')).read_text()+'\n}\n'
 for i,line in enumerate(lines):
  heading,*steps=line.split('|')
  act=acts[j][i-1] if i else 0
  story+='scene({\n  id: "'+('start' if not i else 'part'+str(i))+'", act: '+str(act)+', title: '+json.dumps(heading)+',\n  steps: '+json.dumps(steps if i else [heading])+',\n  svg() {return '+('opening()' if not i else f'figure({i-1})')+';}\n});\n'
  if i>1 and act==acts[j][i-2]:story+='SCENES[SCENES.length-1].cont = true;\n'
 folder=dest/num
 folder.mkdir(exist_ok=True,parents=True)
 (folder/'index.html').write_text(prefix+story+post)
page=pre[:pre.index('<main>')].replace('href="zh/"','href="../"').replace('href="../../../"','href="../../"')
page=re.sub('Can the batch change how NVFP4 quantizes a request[?]','From a matrix product to a training cluster',page)
page=re.sub('(<meta (?:name="description"|property="og:description") content=")[^"]*',lambda m:m[1]+'Five narrated examples of data movement, prediction and training at scale.',page)
page+='''<style>main{max-width:880px;margin:36px auto;padding:0 24px;display:block}h1,h2{font-family:var(--f-disp);line-height:1.15}h1{font-size:clamp(32px,5vw,55px);margin:12px 0 32px}main a{display:block;padding:20px 22px;border:1px solid var(--line);background:var(--paper);border-radius:16px;color:var(--ink);margin-bottom:14px;text-decoration:none}main a:hover{border-color:var(--accent)}h2{font-size:23px;margin:7px 0}main p{line-height:1.55;color:var(--ink-2);margin:0}small{font:600 13px var(--f-mono);color:var(--accent)}body{overflow:auto;height:auto;display:block}</style><main><small>INFRA 201　 /　 FIVE TALKS</small><h1>From a matrix product to a training cluster</h1>'''
for num,title,desc in index:page+=f'<a href="{num}/"><small>{num}　→</small><h2>{title}</h2><p>{desc}</p></a>\n'
(dest/'index.html').write_text(page+'</main></body></html>')

# Preserve the original Chinese URLs. Only the text and the native player
# controls change between versions. Both draw the same diagrams.
zhbase=(root/'episodes/nvfp4-global-scale/zh/index.html').read_text()
zpre=zhbase[:zhbase.index('/* ---------- the story ---------- */')]
zpre=zpre.replace('../../../zh/','../zh/').replace('/topics/','/accelerators/').replace(' : "music.m4a";',' : "../assets/music/study.m4a";')
zpost=sync_player(zhbase[zhbase.index('/* ---------- the player ---------- */'):])
rails=[['输入','NVIDIA','AMD','调度'],['点积','MTIA','TPU','对照'],['输入','预测','更新'],['上下文','输出','依赖关系'],['实测','计时','集群']]
zindex=[]
def meta(page,title,description):
    page=page.replace('batch 会改变 NVFP4 对一个请求的量化吗？',title)
    return re.sub('(<meta (?:name="description"|property="og:description") content=")[^"]*',lambda m:m[1]+description,page)
for j,(num,_,_) in enumerate(index):
    zh=json.loads((src/'zh'/f'{num}.json').read_text())
    title=''.join(zh['title']).replace('PU怎样','PU 怎样')
    zindex.append((num,title,zh['description']))
    header=meta(zpre,title,zh['description']).replace('href="../" lang="en"',f'href="en/{num}/" lang="en"').replace('href="./" aria-current',f'href="{num}.html" aria-current')
    links=' · '.join(f'<a href="{url}" rel="noopener" target="_blank">{label}</a>' for label,url in zh['links'])
    header=header.replace('<footer class="foot">','<nav class="foot" aria-label="参考资料"><span>参考资料</span>'+links+'</nav><footer class="foot">')
    more='<a href="index.html">五讲目录</a>'+ (f'<a href="0{j+2}.html">下一讲 →</a>' if j<4 else '')
    header=header.replace('<a href="../zh/">Infra 201</a>',more+'<a href="../zh/">Infra 201</a>')
    english=(dest/num/'index.html').read_text()
    body=english[english.index('/* ---------- the story ---------- */'):english.index('scene({\n  id: "start"')]
    body=body.replace(json.dumps(groups[j]),json.dumps(rails[j],ensure_ascii=False))
    body=re.sub('T\\(80,161,.*?,\\{f:"disp"',lambda _: 'T(80,161,'+json.dumps(zh['title'],ensure_ascii=False)+',{f:"disp"',body)
    body=body.replace('Play the story','播放故事').replace('Accelerators  /','加速器专题  /')
    for label,local in zh['labels'].items():
        body=body.replace("'"+label+"'", "'"+local+"'")
    body=body.replace("String(str).length*.56","Array.from(String(str)).reduce((w,c)=>w+(c.charCodeAt(0)>255?1:.56),0)")
    for i,row in enumerate([[None,title,title]]+zh['steps']):
        act=acts[j][i-1] if i else 0
        body+='scene({\n  id: "'+('start' if not i else 'part'+str(i))+'", act: '+str(act)+', title: '+json.dumps(row[1],ensure_ascii=False)+',\n  steps: '+json.dumps(row[2:],ensure_ascii=False)+',\n  svg() {return '+('opening()' if not i else f'figure({i-1})')+';}\n});\n'
        if i>1 and act==acts[j][i-2]:body+='SCENES[SCENES.length-1].cont = true;\n'
    (dest.parent/f'{num}.html').write_text(header+body+zpost.replace('voice/${SCENES',f'voice/{num}/${{SCENES'))
header=meta(zpre.split('<main>')[0],'从矩阵乘法到训练集群','五讲动画，追踪 GPU、MTIA 和 TPU 中的数据，再看推荐模型与语言模型的训练和推理。').replace('href="../" lang="en"','href="en/" lang="en"')
cards=page[page.index('<style>main{'):page.index('<main><small>')]
header+=cards+'<main><small>INFRA 201　 /　 加速器专题 · 五讲</small><h1>从矩阵乘法到训练集群</h1>'
for num,title,desc in zindex:
    header+=f'<a href="{num}.html"><small>{num}　→</small><h2>{title}</h2><p>{desc}</p></a>\n'
(dest.parent/'index.html').write_text(header+'</main></body></html>')

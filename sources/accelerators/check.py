"""Verify every animation frame and both voice tracks."""
import json,re,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parents[2]
folder=root/'accelerators'
for page in sorted(folder.glob('en/0*/index.html'))+sorted(folder.glob('0*.html')):
    zh=page.parent==folder
    voice=folder/'voice'/page.stem if zh else page.parent/'voice'
    src=page.read_text()
    body=src.split('"use strict";')[-1].split('/* ---------- the player ---------- */')[0]
    probe="""
    for(let i=1;i<SCENES.length;i++){
      for(let v=0;v<1;v+=.025){
        if(/NaN|undefined|[一-龥]/.test(diagram(i-1,v)))throw Error(SCENES[i].title)
      }
    }
    console.log(JSON.stringify(SCENES.map(sc=>[sc.id,sc.steps])));
    """
    if zh:probe=probe.replace("|[一-龥]","")
    scenes=json.loads(subprocess.check_output(['node'],input=body+probe,text=True))
    missing=[];total=0
    for name,steps in scenes:
        for index,sentence in enumerate(steps):
            clip=voice/f'{name}-{index}.m4a'
            if not clip.is_file():
                missing.append(clip.stem)
                continue
            data=subprocess.check_output(['afinfo',str(clip)],text=True)
            length=float(re.search('estimated duration: ([0-9.]+)',data)[1])
            minimum=len(re.findall('[一-龥]',sentence))/6.2 if zh else len(sentence.split())/6
            if length<minimum:raise ValueError(clip)
            total+=length
    print(page.relative_to(folder), round(total),'seconds','missing',missing)
    if missing and '--strict' in sys.argv:raise SystemExit(1)

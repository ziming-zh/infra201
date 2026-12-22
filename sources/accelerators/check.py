"""Verify every animation frame and the presence of its English voice track."""
import json,re,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parents[2]
for page in sorted((root/'accelerators/en').glob('0*/index.html')):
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
    scenes=json.loads(subprocess.check_output(['node'],input=body+probe,text=True))
    missing=[];total=0
    for name,steps in scenes:
        for index,sentence in enumerate(steps):
            clip=page.parent/'voice'/f'{name}-{index}.m4a'
            if not clip.is_file():
                missing.append(clip.stem)
                continue
            data=subprocess.check_output(['afinfo',str(clip)],text=True)
            length=float(re.search('estimated duration: ([0-9.]+)',data)[1])
            if length<len(sentence.split())/6:raise ValueError(clip)
            total+=length
    print(page.parent.name, round(total),'seconds','missing',missing)
    if missing and '--strict' in sys.argv:raise SystemExit(1)

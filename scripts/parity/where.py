from PIL import Image
import numpy as np, pathlib, sys
S=pathlib.Path('scripts/parity/shots')
for v in ['watchdog','inbox','plugins','showroom','approval-policies']:
    c=S/f'{v}__classic.png'; r=S/f'{v}__react.png'
    if not c.exists(): continue
    a=np.asarray(Image.open(c).convert('L'),dtype=np.int16)
    b=np.asarray(Image.open(r).convert('L'),dtype=np.int16)
    d=(np.abs(a-b)>12)
    h,w=d.shape
    # Blöcke 80x80 zählen
    bs=80
    grid={}
    for y in range(0,h,bs):
        for x in range(0,w,bs):
            n=int(d[y:y+bs,x:x+bs].sum())
            if n: grid[(x,y)]=n
    top=sorted(grid.items(), key=lambda kv:-kv[1])[:6]
    print(v, f'{d.sum()} px', top)

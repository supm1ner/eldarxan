"""Bake the game's authored tileable condition mask. Not an albedo photograph.
R: low spots in asphalt, G: repaired hairline cracks, B: salt/paint erosion.
32 m x 32 m; creates no runtime workload and requires no third-party art."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
N=512
rng=np.random.default_rng(3498)
def noise(k):
    grid=rng.uniform(-1,1,(k,k))
    a=np.arange(N)*k/N
    i=np.floor(a).astype(int);t=a-i;t=t*t*(3-2*t)
    even=grid[i[:,None],i[None,:]]*(1-t)+grid[i[:,None],(i+1)[None,:]%k]*t
    odd=grid[(i+1)[:,None]%k,i[None,:]]*(1-t)+grid[(i+1)[:,None]%k,(i+1)[None,:]%k]*t
    return even*(1-t[:,None])+odd*t[:,None]
def bytes_(v): return np.clip(v*255,0,255).astype('uint8')
low=(noise(3)*.51+noise(7)*.30+noise(19)*.13+noise(55)*.06)
salt=noise(5)*.30+noise(13)*.23+noise(45)*.26+noise(90)*.14+noise(256)*.07
cracks=Image.new("L",(N,N)); draw=ImageDraw.Draw(cracks)
def line(pts,value,w):
    for oy in (-N,0,N):
        for ox in (-N,0,N):
            draw.line([(round(x+ox),round(y+oy)) for x,y in pts],int(value),width=w)
for _ in range(25):
    x,y=rng.uniform(0,N,2); phi=rng.uniform(0,6.28); pts=[(x,y)]
    for j in range(int(rng.integers(3,14))):
        phi+=rng.uniform(-.57,.57); length=rng.uniform(2,7)
        x+=np.cos(phi)*length;y+=np.sin(phi)*length;pts.append((x,y))
        if j==3:line([(x,y),(x+8*np.sin(phi),y-6*np.cos(phi)),(x+10*np.sin(phi),y-9*np.cos(phi))],68,1)
    line(pts,rng.integers(115,210),1)
out=np.dstack((bytes_(.48+low*.84),np.array(cracks),bytes_(.46+salt*.91)))
out[:,:,[0,2]]=np.minimum(255,((out[:,:,[0,2]].astype("uint16")+4)//8)*8)
Image.fromarray(out).save(Path(__file__).resolve().parents[1]/"src/assets/road_condition.webp",lossless=True,method=6)

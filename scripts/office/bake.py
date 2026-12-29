"""Build the playable tower from the creator's exact tower.glb, not substitute furniture.
Usage: python3 scripts/office/bake.py /path/to/original /tmp/plates. Needs scipy, numpy, Pillow.
Output: indexed, vertex-lit batches; exact-sized collision lists, no live-server dependencies."""
import sys,json,struct,math,hashlib,io,collections,gzip
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation
from PIL import Image,ImageDraw
src,plates=map(Path,sys.argv[1:3])
b=(src/'tower.glb').read_bytes()
assert hashlib.sha256(b).hexdigest()=='ead5710e40125f4e45e9c13f2c14cf191684cb3a45f2d0825fd48532bc385bdd'
l=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+l]);raw=b[28+l:]
def ac(i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];d={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']];s={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']];return np.frombuffer(raw,dtype=d,count=a['count']*s,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,s)
atlas=Image.new('RGB',(1024,1024),'#22213a');draw=ImageDraw.Draw(atlas)
names=['Desktop','Presentation','Charts','Editor','Menu','Mark'];rect={}
for idx,key in enumerate(names):
 x,y=(idx%2)*512,(idx//2)*280
 im=Image.open(plates/(key+'.png') if key!='Mark' else src/'mark.png').convert('RGBA')
 if key=='Mark':
  s=Image.new('RGB',(510,278),'#f6f7fc');im.thumbnail((260,260),Image.Resampling.LANCZOS);s.paste(im,((510-im.width)//2,(278-im.height)//2),im);im=s
 else:im=im.resize((510,278),Image.Resampling.LANCZOS)
 atlas.paste(im,(x+1,y+1));rect[key]=(x+3,y+3,506,274)
cols=[m['name'][:6] for m in j['materials']]
for i,c in enumerate(cols):
 x=i%16*64;y=860+i//16*48;draw.rectangle((x,y,x+63,y+47),fill='#'+c);rect[c]=(x+16,y+12,20,20)
for x in range(1024):
 colors=('a864f5','7e5bf6','3b91ff','22d3ee');t=x/1024*3;a=int(t);s=t-a
 rgb=[round(int(colors[a][i:i+2],16)*(1-s)+int(colors[min(3,a+1)][i:i+2],16)*s) for i in [0,2,4]]
 draw.line((x,977,x,1009),fill=tuple(rgb))
rect['Gradient']=(10,981,1003,10)
floors=[[] for i in range(3)];groups=collections.defaultdict(list)
for n in j['nodes']:
 if 'mesh' not in n:continue
 tr=np.array(n.get('translation',[0,0,0]));f=math.floor((tr[1]+.3)/5)
 if f not in (0,1,2):continue # detached server-room originally behind a separate app, not the three public floors.
 name=n['name'];tag=name.split('.')[0]
 R=Rotation.from_quat(n.get('rotation',[0,0,0,1])).as_matrix();scale=np.array(n.get('scale',[1,1,1]))
 for p in j['meshes'][n['mesh']]['primitives']:
  verts=(ac(p['attributes']['POSITION'])*scale)@R.T+tr;norm=(ac(p['attributes']['NORMAL'])/scale)@R.T
  norm/=np.maximum(1e-7,np.linalg.norm(norm,axis=1,keepdims=True))
  if f==0 and name=='Part.058':continue # centre window upright becomes a real door in the city.
  variants=[verts]
  if f==0 and name=='Part.065': # threshold rail on either side of new clear 2.3 m opening
   variants=[verts.copy(),verts.copy()];variants[0][:,0]=(verts[:,0]+12)*10.85/24-12;variants[1][:,0]=(verts[:,0]+12)*10.85/24+1.15
  for v in variants:
   lo=v.min(axis=0);hi=v.max(axis=0);sz=hi-lo;c=cols[p['material']]
   if lo[1]-5*f<1.78 and hi[1]-5*f>.13 and tag not in ('Leaf','Type'):
    floors[f].append([round(lo[0]*1000),round(hi[0]*1000),round(lo[2]*1000),round(hi[2]*1000)])
   # Axis-aligned bounding boxes of frame, slab, glazing, roof; detailed furniture does not render on far, inactive floors.
   shell=(sz[0]>20 and sz[2]>12 or lo[0]<-11.69 or hi[0]>11.69 or lo[2]<-4.75 or hi[2]>9.78)
   surface='glass' if c=='8ed8eb' else 'opaque'
   pattern=tag if tag in names else 'Gradient' if c=='7e5bf6' else c;x,y,w,h=rect[pattern]
   if tag in names or pattern=='Gradient':
    uvx=(v[:,0]-lo[0])/max(.0001,sz[0]);uvx=np.where(norm[:,2]<-.9,1-uvx,uvx)
    uvy=1-(v[:,1]-lo[1])/max(.0001,sz[1])
   else:uvx=np.full(len(v),.5);uvy=uvx
   uv=np.rint(np.clip(np.column_stack(((x+w*uvx)/1024,(y+h*uvy)/1024)),0,1)*65535)
   # Built-in, directional indoor fill. Texture atlas is sRGB. Vertex-color is linear.
   shade=np.clip(.59+.21*norm[:,1]-.13*norm[:,0]+.09*norm[:,2]+np.minimum(.1,np.maximum(0,(v[:,1]-f*5)*.026)),.32,1.)
   shade*=np.where((v[:,1]-f*5<.16)&(sz[1]>.15),.84,1.)
   if c in ('fffaff','35edff','ff3d38') or tag in names:shade=np.full(len(v),.98)
   if c in ('ae7955','dba674'):shade*=.95+.035*np.sin(v[:,0]*.54+v[:,2]*3.2)
   col=np.rint(255*shade); packed=np.column_stack((np.rint(v*(32767/16)),uv,col)).astype(np.int32)
   ids=ac(p['indices']).ravel().astype(np.int64)
   if np.prod(scale)<0:ids=ids.reshape(-1,3)[:,[0,2,1]].ravel()
   groups[(f,shell,surface)].append((packed,ids))
def clean_colliders(boxes):
 boxes=sorted(map(tuple,set(map(tuple,boxes))),key=lambda q:-(q[1]-q[0])*(q[3]-q[2]));kept=[]
 for x,X,z,Z in boxes:
  if not any(a<=x and X<=b and c<=z and Z<=d for a,b,c,d in kept):kept.append((x,X,z,Z))
 return kept
# millimetre-exact compact footprint arrays indexed in office-local space.
walls=[clean_colliders(q) for q in floors]
Path('src/office-colliders.ts').write_text('// Generated from the three original tower.glb floors; uninflated millimetre footprints.\nexport const OFFICE_WALLS:number[][]='+json.dumps([[n for a in q for n in a] for q in walls],separators=(',',':'))+';\n')
blob=bytearray();vs=[];acs=[];meshes=[];nodes=[]
def view(data,**kw):
 while len(blob)%4:blob.append(0)
 off=len(blob);blob.extend(data);vs.append(dict(buffer=0,byteOffset=off,byteLength=len(data),**kw));return len(vs)-1
def acc(arr,t,typ,**kw):
 i=view(arr.tobytes(),**({'byteStride':8} if t==5122 else {}));a=dict(bufferView=i,componentType=t,count=len(arr),type=typ,**kw)
 if t==5122:a.update(min=arr[:,:3].min(axis=0).astype(int).tolist(),max=arr[:,:3].max(axis=0).astype(int).tolist())
 acs.append(a);return len(acs)-1
for (floor,shell,surface),lst in sorted(groups.items()):
 pts=np.concatenate([a for a,_ in lst]);idx=[];count=0
 for a,i in lst:idx.extend((i+count).tolist());count+=len(a)
 unique,inv=np.unique(pts,axis=0,return_inverse=True);ids=inv[np.asarray(idx)];packed=np.zeros((len(unique),4),dtype='<i2');packed[:,:3]=unique[:,:3]
 color=np.zeros((len(unique),4),dtype='u1');color[:,:3]=unique[:,5:6];color[:,3]=255
 attrs=dict(POSITION=acc(packed,5122,'VEC3',normalized=True),TEXCOORD_0=acc(unique[:,3:5].astype('<u2'),5123,'VEC2',normalized=True),COLOR_0=acc(color,5121,'VEC4',normalized=True))
 short=len(unique)<65536;idx=acc(ids.astype('<u2' if short else '<u4'),5123 if short else 5125,'SCALAR')
 title=f"Rassvet_{floor}_{'shell' if shell else 'rooms'}_{surface}"
 nodes.append(dict(name=title,mesh=len(meshes),scale=[16,16,16]));meshes.append(dict(name=title,primitives=[dict(attributes=attrs,indices=idx,material=int(surface=='glass'))]))
buf=io.BytesIO();atlas.save(buf,format='PNG',optimize=True);img=view(buf.getvalue())
mats=[dict(name='Rassvet_archival',pbrMetallicRoughness=dict(baseColorTexture={'index':0},metallicFactor=0,roughnessFactor=.8),extensions={'KHR_materials_unlit':{}},doubleSided=True),dict(name='Rassvet_glazing',pbrMetallicRoughness=dict(baseColorTexture={'index':0},baseColorFactor=[1,1,1,.17],metallicFactor=0,roughnessFactor=.15),alphaMode='BLEND',doubleSided=True,extensions={'KHR_materials_unlit':{}})]
while len(blob)%4:blob.append(0)
g=dict(asset={'version':'2.0','generator':'ELDARHANKA / exact authored Rassvet Office retile'},extensionsUsed=['KHR_mesh_quantization','KHR_materials_unlit'],extensionsRequired=['KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=nodes,meshes=meshes,materials=mats,textures=[dict(source=0)],images=[dict(bufferView=img,mimeType='image/png')],accessors=acs,bufferViews=vs,buffers=[dict(byteLength=len(blob))])
s=json.dumps(g,separators=(',',':')).encode();s+=b' '*((-len(s))%4)
out=struct.pack('<III',0x46546c67,2,28+len(s)+len(blob))+struct.pack('<II',len(s),0x4e4f534a)+s+struct.pack('<II',len(blob),0x004e4942)+blob
Path('public/models/rassvet-office.glb.gz').write_bytes(gzip.compress(out,compresslevel=8,mtime=0))
print(len(out),'bytes,',len(nodes),'batches, collider counts:',list(map(len,walls)))

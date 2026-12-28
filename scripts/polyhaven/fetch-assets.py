"""Rebuild the compact offline CC0 urban assets from the official Poly Haven API."""
import concurrent.futures, hashlib, io, json, pathlib, struct, urllib.request
from PIL import Image
root=pathlib.Path(__file__).resolve().parents[2]/'src/assets/polyhaven'
root.mkdir(parents=True,exist_ok=True)
USER_AGENT='ELDARHANKA/0.4.2 (offline game asset build, CC0 attribution)'
licenses={
 'asphalt_03':'Charlotte Baglioni (photography), Dario Barresi (processing)',
 'concrete_pavement_02':'Charlotte Baglioni',
 'concrete_tile_facade':'Charlotte Baglioni',
 'brick_wall_08':'Amal Kumar',
 'utility_box_01':'James Ray Cock',
 'painted_wooden_bench':'Kirill Sannikov',
}
manifest={}
def get(url):
 last=None
 for n in range(2):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':USER_AGENT}),timeout=22) as req:return req.read()
  except Exception as e:last=e
 raise last
def file(meta):
 assert meta['url'].startswith('https://dl.polyhaven.org/file/ph-assets/'),meta['url']
 raw=get(meta['url'])
 assert len(raw)==meta['size'] and hashlib.md5(raw).hexdigest()==meta['md5'], (meta['url'],'integrity mismatch')
 return raw
def info(id):
 return json.loads(get('https://api.polyhaven.com/files/'+id))
def resized(raw,format='WEBP',size=512,quality=88):
 im=Image.open(io.BytesIO(raw)).convert('RGB')
 im.thumbnail((size,size),Image.Resampling.LANCZOS)
 out=io.BytesIO();im.save(out,format,quality=quality);return out.getvalue()
def meta_doc(id,sources,outputs):
 return {'page':'https://polyhaven.com/a/'+id,'authors':licenses[id],'license':'CC0-1.0','files':sources,'outputs':{p:{'size':len(b),'sha256':hashlib.sha256(b).hexdigest()} for p,b in outputs.items()}}
def texture_job(id):
 d=info(id);pick=d['Diffuse']['1k']['jpg'];files=[pick]
 out={id+'.webp':resized(file(pick))}
 if id=='asphalt_03':
  normal=d['nor_gl']['1k']['jpg'];rough=d['Rough']['1k']['jpg'];files.extend([normal,rough])
  # Packed normals and roughness are utilized by the pavement reflection shader.
  out[id+'_normal.webp']=resized(file(normal),quality=91)
  out[id+'_rough.webp']=resized(file(rough),quality=91)
 for name,data in out.items():(root/name).write_bytes(data)
 return id,meta_doc(id,files,out)
def prop_job(id):
 d=info(id);spec=d['gltf']['1k']['gltf'];g=json.loads(file(spec));incs=spec['include'];sources=[{k:v for k,v in spec.items() if k!='include'}]
 # Keep the model's original indexed geometry, transforms and material UVs.
 # For small street props in a night scene, a single compact diffuse is enough.
 assert len(g['buffers'])==1
 meta=incs[g['buffers'][0]['uri']];sources.append(meta);buf=bytearray(file(meta))
 for material in g['materials']:
  for k in ('normalTexture','occlusionTexture','emissiveTexture'):material.pop(k,None)
  pbr=material.get('pbrMetallicRoughness',{})
  pbr.pop('metallicRoughnessTexture',None)
  pbr.setdefault('metallicFactor',.08);pbr.setdefault('roughnessFactor',.83)
 textures=g.get('textures',[])
 keep=sorted({m['pbrMetallicRoughness']['baseColorTexture']['index'] for m in g['materials'] if 'baseColorTexture' in m.get('pbrMetallicRoughness',{})})
 assert keep,'No color texture in model'
 newtex=[];newimages=[]
 for tex in keep:
  t=textures[tex].copy();source=g['images'][t['source']]
  item=incs[source['uri']];sources.append(item)
  data=resized(file(item),'JPEG',512,88)
  buf.extend(bytes((-len(buf))%4));off=len(buf);buf.extend(data)
  view=len(g['bufferViews']);g['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(data)})
  t['source']=len(newimages);newimages.append({'bufferView':view,'mimeType':'image/jpeg'});newtex.append(t)
 for m in g['materials']:
  if 'baseColorTexture' in m.get('pbrMetallicRoughness',{}):m['pbrMetallicRoughness']['baseColorTexture']['index']=keep.index(m['pbrMetallicRoughness']['baseColorTexture']['index'])
 g['images']=newimages;g['textures']=newtex
 buf.extend(bytes((-len(buf))%4));g['buffers']=[{'byteLength':len(buf)}]
 r=json.dumps(g,separators=(',',':')).encode();r+=b' '*((-len(r))%4)
 glb=struct.pack('<III',0x46546C67,2,12+8+len(r)+8+len(buf))+struct.pack('<II',len(r),0x4e4f534a)+r+struct.pack('<II',len(buf),0x004e4942)+buf
 name=id+'.glb';(root/name).write_bytes(glb)
 return id,meta_doc(id,sources,{name:glb})
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as e:
 pending={e.submit(texture_job,x):x for x in list(licenses)[:4]}
 pending.update({e.submit(prop_job,x):x for x in list(licenses)[4:]})
 for f in concurrent.futures.as_completed(pending):
  id=f.result()[0];manifest[id]=f.result()[1];print(id,manifest[id]['outputs'],flush=True)
(root/'manifest.json').write_text(json.dumps(manifest,indent=2,sort_keys=True)+'\n')

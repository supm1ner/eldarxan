// Finite world renderer separate from the legacy endless highway. Road and
// landmark positions originate in CITY_MAP, never from rendering-only guesses.
import * as T from "three";
import { CITY_MAP, sampleRoad } from "./citymap.ts";
import { cityChunks,chunksNear,CITY_CHUNK,type Chunk } from "./citygeometry.ts";
import { roadsInChunk,parkingSurface,citySurfaceMaterial } from "./cityroad.ts";
import { cityCafe } from "./citycafe.ts";
import { cityWeather } from "./cityweather.ts";
import { civilFlyover } from "./cityflight.ts";
import { loadUrbanAssets,repeatTexture,urbanProp, type UrbanAssets } from "./urbanassets.ts";
import { facade } from "./winter.ts";
import { nightSky } from "./world.ts";
export {cityCafeAccess,walkableCityExterior} from "./citygeometry.ts";

export function createCityWorld(scene:T.Scene,_kit:T.Group,store:T.Group,software:boolean,assets:UrbanAssets){
 const root=new T.Group();root.name="Finite city · absolute plan";scene.add(root);
 const sky=nightSky();scene.add(sky);
 const index=cityChunks(),active=new Map<string,{group:T.Group;owned:T.BufferGeometry[]}>();
 const surfaces=citySurfaceMaterial(assets);
 const box=new T.BoxGeometry(1,1,1),cubeMats=[facade(3,software,assets),facade(4,software,assets),facade(5,software,assets)];
 const roofMat=new T.MeshBasicMaterial({color:0x3d4653}),baseMat=new T.MeshBasicMaterial({color:0x30353c});
 const plinthMat=new T.MeshBasicMaterial({color:0x554d3d});
 const poleMat=new T.MeshBasicMaterial({color:0x313842}),bulbMat=new T.MeshBasicMaterial({color:0xffe0a9});
 const bridgeMat=new T.MeshBasicMaterial({color:0x63717e});
 const signCanvas=document.createElement("canvas");signCanvas.width=signCanvas.height=128;
 const cx=signCanvas.getContext("2d")!;cx.fillStyle="#184a9e";cx.fillRect(0,0,128,128);
 cx.fillStyle="#eddf7d";cx.fillRect(0,0,128,8);cx.fillRect(0,120,128,8);cx.fillRect(0,0,8,128);cx.fillRect(120,0,8,128);
 cx.fillStyle="#eee";cx.beginPath();cx.moveTo(64,19);cx.lineTo(110,104);cx.lineTo(18,104);cx.closePath();cx.fill();
 cx.fillStyle="#21232b";cx.beginPath();cx.arc(65,46,8,0,Math.PI*2);cx.fill();
 cx.strokeStyle="#21232b";cx.lineWidth=8;cx.lineCap="round";cx.beginPath();cx.moveTo(65,58);cx.lineTo(58,76);cx.lineTo(73,93);cx.moveTo(58,76);cx.lineTo(43,94);cx.moveTo(65,60);cx.lineTo(85,70);cx.stroke();
 const signMap=new T.CanvasTexture(signCanvas);signMap.colorSpace=T.SRGBColorSpace;
 const crossSignMat=new T.MeshBasicMaterial({map:signMap,side:T.DoubleSide}),signGeo=new T.PlaneGeometry(.86,.86);
 const benchTemplate=urbanProp(assets.bench,0,0,0,1.8,.04,.82),utilityTemplate=urbanProp(assets.utility,0,0,0,1.15,.04,.82);
 const dummy=new T.Object3D();
 function batch(g:T.Group,material:T.Material,matrices:T.Matrix4[]){
  if(!matrices.length)return;
  const mesh=new T.InstancedMesh(box,material,matrices.length);
  for(let i=0;i<matrices.length;i++)mesh.setMatrixAt(i,matrices[i]);
  mesh.computeBoundingSphere();g.add(mesh);
 }
 function transform(x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
  dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,angle,0);dummy.updateMatrix();return dummy.matrix.clone();
 }
 function chunk(c:Chunk){
  const g=new T.Group();g.name="Chunk "+c.key;root.add(g);
  const owned:T.BufferGeometry[]=[];
  const b=roadsInChunk(c);
  if(b.vertices.length){const geo=b.geometry();owned.push(geo);g.add(new T.Mesh(geo,surfaces.mat));}
  const buildings:T.Matrix4[][]=[[],[],[]],roofs:T.Matrix4[]=[],bottoms:T.Matrix4[]=[],shopWindows:T.Matrix4[]=[];
  for(const p of c.buildings){
    buildings[p.style].push(transform(p.x,p.h*.5,p.z,p.w,p.h,p.d,p.angle));
    roofs.push(transform(p.x,p.h+.105,p.z,p.w+.34,.23,p.d+.34,p.angle));
    roofs.push(transform(p.x+Math.cos(p.angle)*p.w*.22,p.h+.61,p.z-Math.sin(p.angle)*p.w*.22,p.roof,1.02,p.roof*.83,p.angle));
    bottoms.push(transform(p.x,.47,p.z,p.w+.14,.95,p.d+.16,p.angle));
    if(p.style===2)shopWindows.push(transform(p.x,2.2,p.z,p.w*.83,.22,p.d+.44,p.angle));
  }
  buildings.forEach((v,i)=>batch(g,cubeMats[i],v));batch(g,roofMat,roofs);batch(g,baseMat,bottoms);batch(g,plinthMat,shopWindows);
  const poles:T.Matrix4[]=[],bulbs:T.Matrix4[]=[],rails:T.Matrix4[]=[];
  for(const l of c.lamps){
    const d=Math.hypot(l.x-l.tipX,l.z-l.tipZ);
    poles.push(transform(l.x,4.25,l.z,.18,8.5,.18));
    const rx=(l.tipX+l.x)*.5,rz=(l.tipZ+l.z)*.5;
    poles.push(transform(rx,8.48,rz,.13,.13,d+.20,l.heading));
    bulbs.push(transform(l.tipX,8.39,l.tipZ,.32,.13,.84,l.heading));
  }
  for(const s of c.roads){
    if(!s.road.bridges.some(b=>Math.abs(s.s0+s.length*.5-b.offset)<b.length*.49))continue;
    for(const side of [-1,1]){
      const k=side*(s.road.width/2-.11),midX=(s.a.x+s.b.x)*.5+s.nx*k,midZ=(s.a.z+s.b.z)*.5+s.nz*k;
      const angle=Math.atan2(s.ux,s.uz);rails.push(transform(midX,.53,midZ,.19,1.02,s.length+.08,angle));
    }
  }
  if(c.crossings.length){
    const signs=new T.InstancedMesh(signGeo,crossSignMat,c.crossings.length);
    c.crossings.forEach((q,i)=>{
      poles.push(transform(q.sign.x,1.21,q.sign.z,.08,2.42,.08));
      signs.setMatrixAt(i,transform(q.sign.x,2.35,q.sign.z,.98,.98,1,Math.atan2(q.axis.x,q.axis.z)));
    });
    signs.computeBoundingSphere();g.add(signs);
    // One real bench/utility pair per intersection chunk keeps the extra
    // GLB draw calls bounded while giving quieter sidewalks character.
    const q=c.crossings.find(q=>q.sidewalk);
    if(q?.sidewalk){
      const bench=benchTemplate.clone(true);bench.position.set(q.sidewalk.x,.04,q.sidewalk.z);
      bench.rotation.y=Math.atan2(q.normal.x,q.normal.z);g.add(bench);
      const util=utilityTemplate.clone(true);util.position.set(q.sidewalk.x+q.axis.x*3,.04,q.sidewalk.z+q.axis.z*3);util.rotation.y=bench.rotation.y;g.add(util);
    }
  }
  batch(g,poleMat,poles);batch(g,bulbMat,bulbs);batch(g,bridgeMat,rails);
  active.set(c.key,{group:g,owned});
 }
 function remove(k:string){const a=active.get(k)!;root.remove(a.group);for(const g of a.owned)g.dispose();active.delete(k);}
 let lastX=Infinity,lastZ=Infinity,pending:Chunk[]=[];
 function ensure(x:number,z:number,force=false){
  const ix=Math.floor(x/CITY_CHUNK),iz=Math.floor(z/CITY_CHUNK);
  if(force||ix!==lastX||iz!==lastZ){
    lastX=ix;lastZ=iz;
    const near=chunksNear(index,x,z,490),keep=new Set(near.map(c=>c.key));
    for(const k of [...active.keys()])if(!keep.has(k))remove(k);
    pending=near.filter(c=>!active.has(c.key));
  }
  // Always load the nearby graph and horizon before a spawn. On normal cell
  // changes budget the far fringe so an edge transition cannot freeze driving.
  let extras=force?Infinity:3;
  const remaining:Chunk[]=[];
  for(const c of pending){
    const qx=Math.max(c.cx*CITY_CHUNK-x,0,x-(c.cx+1)*CITY_CHUNK),qz=Math.max(c.cz*CITY_CHUNK-z,0,z-(c.cz+1)*CITY_CHUNK);
    if(force||Math.hypot(qx,qz)<270||extras-->0)chunk(c);
    else remaining.push(c);
  }
  pending=remaining;
 }
 // The fixed landmark source is placed at the verified graph asset origin,
 // never recentred or rescaled. Every POI parking lot is separately rendered.
 const landmarks=CITY_MAP.landmarks.map(p=>{
  const lot=new T.Mesh(parkingSurface(p).geometry(),surfaces.mat);
  const g=new T.Group();g.add(lot);root.add(g);
  if(p.kind==="department-store"){
    const model=store.clone(true);model.name="Универмаг · оригинальная модель";
    model.position.set(p.building.assetAnchor.x,0,p.building.assetAnchor.z);
    model.rotation.y=p.building.yaw;g.add(model);
  }else g.add(cityCafe(p,assets));
  return {p,g};
 });
 // The terrain is camera-following but textured in absolute coordinates, so
 // it stays stationary while road chunks move past the driver.
 const snow=document.createElement("canvas");snow.width=snow.height=128;const gctx=snow.getContext("2d")!;
 const img=gctx.createImageData(128,128);let rand=14611;
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  rand=(Math.imul(rand,1664525)+1013904223)>>>0;
  const s=Math.sin(x*Math.PI/64)*3.4+Math.sin(y*Math.PI/32+x*Math.PI/64)*2.4+((rand>>>24)-127)*.055;
  const j=(y*128+x)*4;img.data[j]=48+s;img.data[j+1]=57+s;img.data[j+2]=70+s;img.data[j+3]=255;
 }
 gctx.putImageData(img,0,0);
 const snowMap=new T.CanvasTexture(snow);snowMap.colorSpace=T.SRGBColorSpace;snowMap.wrapS=snowMap.wrapT=T.RepeatWrapping;snowMap.repeat.set(1300/8,1300/8);
 const terrain=new T.Mesh(new T.PlaneGeometry(1300,1300),new T.MeshBasicMaterial({map:snowMap}));
 terrain.rotation.x=-Math.PI/2;terrain.position.y=-.055;scene.add(terrain);
 const ambient=new T.HemisphereLight(0xd6e4fc,0x665747,.28);
 const moonlight=new T.DirectionalLight(0xa9bded,.32);moonlight.position.set(-22,44,12);
 const street=[new T.PointLight(0xffc491,120,26,2),new T.PointLight(0xffc491,120,26,2)];
 scene.add(ambient,moonlight,...street);
 const fog=new T.FogExp2(0x101625,.0092),snowfall=cityWeather(scene,software),flight=civilFlyover(root);
 let clock=0,lastLampX=Infinity,lastLampZ=Infinity;
 let selected:Chunk["lamps"]=[],nearestCoffee:typeof CITY_MAP.landmarks[number]|undefined;
 function update(_driving:boolean,distance:number,dt:number,speed:number,x:number,yaw:number,headlights:boolean){
   const z=-distance;
   root.position.z=distance;sky.position.set(x,0,0);terrain.position.x=x;
   snowMap.offset.set(((x%8)+8)%8/8,((distance%8)+8)%8/8);
   scene.fog=fog;scene.environmentIntensity=.27;clock+=Math.max(0,dt);
   ensure(x,z);
   if(Math.hypot(x-lastLampX,z-lastLampZ)>4){
     lastLampX=x;lastLampZ=z;
     const all=chunksNear(index,x,z,275).flatMap(c=>c.lamps).sort((a,b)=>
       Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
     selected=all.slice(0,12);
     surfaces.lamps.forEach((l,i)=>{
       const q=selected[i];if(q)l.set(q.tipX,q.tipZ,q.radius,1);else l.set(10000,10000,1,0);
     });
     nearestCoffee=CITY_MAP.landmarks.filter(p=>p.kind==="coffee").find(p=>Math.hypot(p.building.door.x-x,p.building.door.z-z)<95);
   }
   street.forEach((l,i)=>{const p=selected[i];l.visible=!!p;if(p)l.position.set(p.tipX,8.32,p.tipZ+distance);});
   surfaces.mat.uniforms.driver.value.set(x,z,yaw,Number(headlights));
   surfaces.mat.uniforms.clock.value=clock;
   for(const {p,g} of landmarks)g.visible=Math.hypot(p.parking.center.x-x,p.parking.center.z-z)<520;
   snowfall(dt,distance,speed,nearestCoffee);flight(dt,x,z);
 }
 const spawn=sampleRoad("mkad:0",38)!;ensure(spawn.point.x,spawn.point.z,true);
 update(true,-spawn.point.z,0,0,spawn.point.x,Math.atan2(spawn.tangent.x,-spawn.tangent.z),true);
 return {
   update,
   async prewarm(renderer:T.WebGLRenderer,_camera:T.Camera){
    const was=scene.visible,env=scene.environment,stage=scene.parent instanceof T.Scene?scene.parent:null;
    const target=new T.WebGLRenderTarget(64,40);
    const cam=new T.PerspectiveCamera(57,1.6,.06,380);
    cam.position.set(spawn.point.x-spawn.tangent.x*7,2.6,-spawn.tangent.z*7);
    cam.lookAt(spawn.point.x+spawn.tangent.x*35,1.2,spawn.tangent.z*35);
    try{
      let compiled:Promise<unknown>;
      try{scene.visible=true;scene.environment=stage?.environment??env;compiled=renderer.compileAsync(scene,cam);}
      finally{scene.visible=was;scene.environment=env;}
      await compiled;
      const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),lod=renderer.getActiveMipmapLevel();
      try{scene.visible=true;scene.environment=stage?.environment??env;renderer.setRenderTarget(target);renderer.render(scene,cam);}
      finally{renderer.setRenderTarget(previous,face,lod);scene.visible=was;scene.environment=env;}
    }finally{target.dispose();}
   },
   get chunkCount(){return active.size;},
 };
}
export async function prepareCityWorld(scene:T.Scene,kit:T.Group,store:T.Group,software:boolean){
 return createCityWorld(scene,kit,store,software,await loadUrbanAssets());
}

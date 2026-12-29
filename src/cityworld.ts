// Finite world renderer separate from the legacy endless highway. Road and
// landmark positions originate in CITY_MAP, never from rendering-only guesses.
import * as T from "three";
import { CITY_MAP, sampleRoad } from "./citymap.ts";
import { cityChunks,chunksNear,CITY_CHUNK,type Chunk } from "./citygeometry.ts";
import { addBuildingForecourts } from "./cityforecourt.ts";
import { roadsInChunk,parkingSurface,citySurfaceMaterial } from "./cityroad.ts";
import {makeOfficeView} from "./office-view.ts";
import { cityCafe } from "./citycafe.ts";
import { dressStoreWindows } from "./place-windows.ts";
import { footTraffic, type Walker } from "./place-life.ts";
import { createStoreDistrict } from "./citystore.ts";
import { cityWeather } from "./cityweather.ts";
import { civilFlyover } from "./cityflight.ts";
import { loadUrbanAssets,repeatTexture,urbanProp, type UrbanAssets } from "./urbanassets.ts";
import { streetAtlas,StreetDetails } from "./citydetails.ts";
import {avenueMaterials,addAvenue} from "./cityavenue.ts";
import {Architecture,architectureMaterial} from "./cityarchitecture.ts";
import { nightSky } from "./world.ts";
import { cityHorizon, practicalLight, lampMood } from "./night-atmosphere.ts";
import {storeLuminaires,rankLuminaires,practicalSlots,type Luminaire} from "./city-luminaires.ts";
export {cityCafeAccess,walkableCityExterior} from "./citygeometry.ts";

export function createCityWorld(scene:T.Scene,_kit:T.Group,store:T.Group,software:boolean,assets:UrbanAssets){
 const root=new T.Group();root.name="Finite city · absolute plan";scene.add(root);
 const index=cityChunks(),horizon=cityHorizon(index),sky=nightSky(horizon);scene.add(sky);
 const active=new Map<string,{group:T.Group;owned:T.BufferGeometry[];arch:T.Group;fine:boolean;chunk:Chunk}>();
 const surfaces=citySurfaceMaterial(assets);
 const box=new T.BoxGeometry(1,1,1),archMat=architectureMaterial(assets);
 const poleMat=new T.MeshBasicMaterial({color:0x313842}),bulbMat=new T.MeshBasicMaterial({color:0xffffff});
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
 const humanScale=streetAtlas(),avenue=avenueMaterials();
 const corona=document.createElement("canvas");corona.width=corona.height=32;const cc=corona.getContext("2d")!;
 const gradient=cc.createRadialGradient(16,16,0,16,16,16);
 for(const [a,b] of [[0,"#ffffff"],[.11,"#ffffffcc"],[.31,"#ffffff54"],[.65,"#ffffff1d"],[1,"#ffffff00"]] as const)gradient.addColorStop(a,b);
 cc.fillStyle=gradient;cc.fillRect(0,0,32,32);
 const lightDust=new T.PointsMaterial({map:new T.CanvasTexture(corona),color:0xffffff,vertexColors:true,size:2.55,transparent:true,opacity:.66,blending:T.AdditiveBlending,depthWrite:false});
 const dummy=new T.Object3D();
 function batch(g:T.Group,material:T.Material,matrices:T.Matrix4[],tints?:number[]){
  if(!matrices.length)return;
  const mesh=new T.InstancedMesh(box,material,matrices.length);
  for(let i=0;i<matrices.length;i++){mesh.setMatrixAt(i,matrices[i]);if(tints)mesh.setColorAt(i,new T.Color(tints[i]));}
  mesh.computeBoundingSphere();g.add(mesh);
 }
 function transform(x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
  dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,angle,0);dummy.updateMatrix();return dummy.matrix.clone();
 }
 function cityDistance(c:Chunk,x:number,z:number){
  return Math.hypot(Math.max(c.cx*CITY_CHUNK-x,0,x-(c.cx+1)*CITY_CHUNK),Math.max(c.cz*CITY_CHUNK-z,0,z-(c.cz+1)*CITY_CHUNK));
 }
 function fineEnough(c:Chunk,x:number,z:number,was=false){
  return cityDistance(c,x,z)<(software?96:138)+(was?58:0);
 }
 function architectureGroup(c:Chunk,fine:boolean){
  const g=new T.Group(),details=new StreetDetails(),architecture=new Architecture();
  for(const p of c.buildings)architecture.build(p,details,fine);
  if(architecture.vertices.length)g.add(new T.Mesh(architecture.geometry(),archMat));
  const mesh=details.bake(humanScale);if(mesh)g.add(mesh);
  return g;
 }
 function dropArchitecture(g:T.Group){
  g.removeFromParent();g.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});
 }
 function chunk(c:Chunk,x:number,z:number){
  const g=new T.Group();g.name="Chunk "+c.key;root.add(g);
  const owned:T.BufferGeometry[]=[];
  const b=roadsInChunk(c);addBuildingForecourts(b,c.buildings);
  if(b.vertices.length){const geo=b.geometry();owned.push(geo);g.add(new T.Mesh(geo,surfaces.mat));}
  const details=new StreetDetails(),fine=fineEnough(c,x,z),arch=architectureGroup(c,fine);g.add(arch);
  for(const p of c.buildings){
    const sn=Math.sin(p.angle),cs=Math.cos(p.angle),v=p.variant,front=p.front;
    if(v%3!==0&&p.style!==2){
      const u=(v%2-.5)*p.w*.73,n=front*(p.d*.5+3.45);
      details.tree(p.x+u*cs+n*sn,p.z-u*sn+n*cs,6.2+(v%19)*.14,p.angle+v*.01,v%3);
    }
  }
  owned.push(...addAvenue(g,c,avenue));
  const poles:T.Matrix4[]=[],bulbs:T.Matrix4[]=[],rails:T.Matrix4[]=[],lights:number[]=[],lightRgb:number[]=[],bulbTints:number[]=[];
  for(const l of c.lamps){
    const d=Math.hypot(l.x-l.tipX,l.z-l.tipZ);
    poles.push(transform(l.x,4.25,l.z,.145,8.5,.145),transform(l.x,.62,l.z,.29,1.22,.29));
    const rx=(l.tipX+l.x)*.5,rz=(l.tipZ+l.z)*.5;
    poles.push(transform(rx,8.48,rz,.13,.13,d+.20,l.heading));
    poles.push(transform(l.tipX,8.48,l.tipZ,.38,.16,1.11,l.heading));
    bulbs.push(transform(l.tipX,8.37,l.tipZ,.32,.075,.88,l.heading));
    lights.push(l.tipX,8.32,l.tipZ);
    const col=new T.Color(lampMood(l).hex);lightRgb.push(col.r,col.g,col.b);bulbTints.push(col.lerp(new T.Color(0xffffff),.60).getHex());
  }
  for(const s of c.roads){
    // Place real graph-labelled overhead signs on long ring links. Slices
    // straddling a station emit only once; never cover intersection aprons.
    const ring=["mkad","ttk","garden","boulevard"].indexOf(s.road.id.split(":")[0]);
    const station=78+Math.ceil((s.s0-78)/590)*590;
    if(ring>0&&station>=70&&station<s.s0+s.length&&station<s.road.length-65){
      const t=station-s.s0,x=s.a.x+s.ux*t,z=s.a.z+s.uz*t,h=s.road.width*.5;
      const a=Math.atan2(-s.ux,-s.uz),inner=ring===3,step=inner?3.9:6.25;
      for(const d of [-1,1]){
        const edge=d*(h+.51);poles.push(transform(x+s.nx*edge,3.66,z+s.nz*edge,.24,7.32,.26,a));
        if(!inner){const n=d*h*.49,px=x+s.nx*n,pz=z+s.nz*n;
          // Two correctly oriented panels with opaque separation. From either
          // direction the Cyrillic reads normally instead of mirror writing.
          for(const f of [-1,1])details.panel(px+s.ux*.24*f,6.39,pz+s.uz*.24*f,step,1.76,a+(f>0?Math.PI:0),8+ring);
        }
      }
      if(inner)for(const f of [-1,1])details.panel(x+s.ux*.24*f,6.4,z+s.uz*.24*f,step,1.20,a+(f>0?Math.PI:0),8+ring);
      for(const y of [5.96,6.93])rails.push(transform(x,y,z,2*h+1.36,.16,.28,a));
      for(let q=-h;q<=h;q+=2.8)poles.push(transform(x+s.nx*q,6.43,z+s.nz*q,.11,.95,.18,a));
    }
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
      const heading=Math.atan2(q.normal.x,q.normal.z);
      details.panel(q.sidewalk.x+q.axis.x*1.35,2.37,q.sidewalk.z+q.axis.z*1.35,.93,.54,heading,15);
      poles.push(transform(q.sidewalk.x+q.axis.x*1.35,1.12,q.sidewalk.z+q.axis.z*1.35,.073,2.24,.073));
      const bench=benchTemplate.clone(true);bench.position.set(q.sidewalk.x,.04,q.sidewalk.z);
      bench.rotation.y=Math.atan2(q.normal.x,q.normal.z);g.add(bench);
      const util=utilityTemplate.clone(true);util.position.set(q.sidewalk.x+q.axis.x*3,.04,q.sidewalk.z+q.axis.z*3);util.rotation.y=bench.rotation.y;g.add(util);
    }
  }
  if(lights.length){const geom=new T.BufferGeometry();geom.setAttribute("position",new T.Float32BufferAttribute(lights,3));geom.setAttribute("color",new T.Float32BufferAttribute(lightRgb,3));owned.push(geom);g.add(new T.Points(geom,lightDust));}
  const detailMesh=details.bake(humanScale);if(detailMesh){owned.push(detailMesh.geometry);g.add(detailMesh);}
  batch(g,poleMat,poles);batch(g,bulbMat,bulbs,bulbTints);batch(g,bridgeMat,rails);
  active.set(c.key,{group:g,owned,arch,fine,chunk:c});
 }
 function remove(k:string){const a=active.get(k)!;dropArchitecture(a.arch);root.remove(a.group);a.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose()});for(const g of a.owned)g.dispose();active.delete(k);}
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
    if(force||Math.hypot(qx,qz)<270||extras-->0)chunk(c,x,z);
    else remaining.push(c);
  }
  pending=remaining;
  // At most one façade LOD transition per normal update, with hysteresis.
  if(!force){
    const changed=[...active.values()].filter(a=>a.chunk.buildings.length&&a.fine!==fineEnough(a.chunk,x,z,a.fine)).sort((a,b)=>cityDistance(a.chunk,x,z)-cityDistance(b.chunk,x,z))[0];
    if(changed){
      const fine=fineEnough(changed.chunk,x,z,changed.fine),replacement=architectureGroup(changed.chunk,fine);
      dropArchitecture(changed.arch);changed.arch=replacement;changed.fine=fine;changed.group.add(replacement);
    }
  }
 }
 // The fixed landmark source is placed at the verified graph asset origin,
 // never recentred or rescaled. Every POI parking lot is separately rendered.
 const lotLights:Luminaire[]=[];
 const officePoi=CITY_MAP.landmarks.find(p=>p.kind==="office")!,office=makeOfficeView(officePoi);
 const landmarks=CITY_MAP.landmarks.map(p=>{
  const lot=new T.Mesh(parkingSurface(p).geometry(),surfaces.mat);
  const g=new T.Group();g.add(lot);root.add(g);
  if(p.kind==="department-store"){
    const model=store.clone(true);model.name="Универмаг · оригинальная модель";
    model.position.set(p.building.assetAnchor.x,0,p.building.assetAnchor.z);
    model.rotation.y=p.building.yaw;dressStoreWindows(model);g.add(model);
    lotLights.push(...storeLuminaires(p));
    g.add(createStoreDistrict(p,assets,surfaces.mat,archMat,humanScale,software));
  }else if(p.kind==="office")g.add(office.g);else g.add(cityCafe(p,assets));
  // Door-local metres: +Z towards parking. Keep aisles, lanes and doors clear.
  const people:Walker[]=p.kind==="department-store"?[
   {x:-19,z:2.2,toX:-6,toZ:2.2,phase:5,outfit:1,bag:true},{x:7,z:2.65,toX:18,toZ:1.75,phase:6,outfit:0},
   {x:18.55,z:1.15,yaw:-2.3,phase:2,outfit:4,bag:true},{x:17.65,z:1.05,yaw:1.42,phase:4,outfit:2},
   {x:-14.75,z:1.10,yaw:2.85,phase:2,outfit:3},{x:-10,z:1.5,toX:-17.7,toZ:1.70,phase:4,outfit:6}
  ]:p.kind==="office"?[]:[
   {x:-1.45,z:-11.8,yaw:-.3,kind:"barista",phase:2,outfit:1,floor:.10},
   {x:9.75,z:-3.1,yaw:-Math.PI/2,kind:"sitting",phase:4,outfit:3,floor:.17},
   {x:-9.75,z:-7.1,yaw:Math.PI/2,kind:"sitting",phase:5,outfit:p.id==="coffee-south"?5:2,floor:.17}
  ];
  const life=footTraffic(people);life.root.position.set(p.building.door.x,0,p.building.door.z);life.root.rotation.y=p.building.yaw;g.add(life.root);
  return {p,g,life};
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
 const practical=practicalLight(software);practical.install(terrain.material,true);practical.install(archMat);
 const ambient=new T.HemisphereLight(0xc5d5ef,0x574d47,.23);
 const moonlight=new T.DirectionalLight(0xb3c9e8,.31);moonlight.position.set(27,29,-100);
 const street=[new T.PointLight(0xffc491,265,30,2),new T.PointLight(0xd7e9fc,265,30,2)];
 scene.add(ambient,moonlight,...street);
 const fog=new T.FogExp2(0x1a2230,.00595),snowfall=cityWeather(scene,software),flight=civilFlyover(root);
 let clock=0,lastLampX=Infinity,lastLampZ=Infinity;
 let slots=practicalSlots();
 let selected:Luminaire[]=[],nearestCoffee:typeof CITY_MAP.landmarks[number]|undefined;
 function update(_driving:boolean,distance:number,dt:number,speed:number,x:number,yaw:number,headlights:boolean,car?:{x:number;distance:number;yaw:number}){
   const z=-distance;
   // Streaming follows the viewer. Headlight photons always originate on
   // the actual parked/driven car, including a paused/photo/from-foot view.
   const lightX=car?.x??x,lightZ=car?-car.distance:z,lightYaw=car?.yaw??yaw;
   root.position.z=distance;sky.position.set(x,0,0);terrain.position.x=x;horizon.update(x,z);
   snowMap.offset.set(((x%8)+8)%8/8,((distance%8)+8)%8/8);
   scene.fog=fog;scene.environmentIntensity=.27;clock+=Math.max(0,dt);
   ensure(x,z);
   if(Math.hypot(x-lastLampX,z-lastLampZ)>4){
     lastLampX=x;lastLampZ=z;
     const all:Luminaire[]=chunksNear(index,x,z,275).flatMap(c=>c.lamps);
     for(const q of lotLights)if(Math.abs(q.tipX-x)<175&&Math.abs(q.tipZ-z)<175)all.push(q);
     selected=rankLuminaires(all,x,z);
     // Optional tint adapter also works on the previous surface API.
     const tints=(surfaces as typeof surfaces&{lampTints?:T.Vector3[]}).lampTints;
     surfaces.lamps.forEach((l,i)=>{
       const q=selected[i];
       if(q){const mood=lampMood(q);l.set(q.tipX,q.tipZ,q.radius,mood.power);tints?.[i]?.set(mood.r,mood.g,mood.b);}
       else l.set(10000,10000,1,0);
     });
     nearestCoffee=CITY_MAP.landmarks.filter(p=>p.kind==="coffee"||p.kind==="office").find(p=>Math.hypot(p.building.door.x-x,p.building.door.z-z)<95);
   }
   practical.update(selected,distance);practical.beam.set(lightX,lightZ+distance,lightYaw,Number(headlights));
   const live=slots(selected,dt);street.forEach((l,i)=>{
     const {at:p,power}=live[i];
     if(p){const mood=lampMood(p);l.position.set(p.tipX,p.height??8.32,p.tipZ+distance);l.color.setHex(mood.hex);l.intensity=(p.family==="lot"?195:310)*mood.power*power;}
     else l.intensity=0;
   });
   surfaces.mat.uniforms.driver.value.set(lightX,lightZ,lightYaw,Number(headlights));
   surfaces.mat.uniforms.clock.value=clock;
   for(const {p,g,life} of landmarks){const d=Math.hypot(p.parking.center.x-x,p.parking.center.z-z);g.visible=d<520;life.update(clock,d<112);}
   snowfall(dt,distance,speed,nearestCoffee,practical.lamps);flight(dt,x,z);
 }
 const spawn=sampleRoad("mkad:0",38)!;ensure(spawn.point.x,spawn.point.z,true);
 update(true,-spawn.point.z,0,0,spawn.point.x,Math.atan2(spawn.tangent.x,-spawn.tangent.z),true);
 return {
   update,officeFrame:office.frame,
   async prewarm(renderer:T.WebGLRenderer,_camera:T.Camera,focus?:{x:number;distance:number;yaw:number}){
    if(focus){
      if(Math.hypot(focus.x-officePoi.parking.center.x,-focus.distance-officePoi.parking.center.z)<465)await office.load();
      slots=practicalSlots();
      ensure(focus.x,-focus.distance,true);
      update(true,focus.distance,0,0,focus.x,focus.yaw,true,focus);
    }
    const was=scene.visible,env=scene.environment,stage=scene.parent instanceof T.Scene?scene.parent:null;
    const target=new T.WebGLRenderTarget(64,40);
    const cam=new T.PerspectiveCamera(57,1.6,.06,380);
    if(focus){
      const dx=Math.sin(focus.yaw),dz=-Math.cos(focus.yaw);
      cam.position.set(focus.x-dx*7,2.6,-dz*7);cam.lookAt(focus.x+dx*35,1.2,dz*35);
    }else{
      cam.position.set(spawn.point.x-spawn.tangent.x*7,2.6,-spawn.tangent.z*7);
      cam.lookAt(spawn.point.x+spawn.tangent.x*35,1.2,spawn.tangent.z*35);
    }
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

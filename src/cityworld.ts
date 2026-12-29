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
import { streetAtlas,StreetDetails } from "./citydetails.ts";
import { facade } from "./winter.ts";
import { nightSky } from "./world.ts";
export {cityCafeAccess,walkableCityExterior} from "./citygeometry.ts";

export function createCityWorld(scene:T.Scene,_kit:T.Group,store:T.Group,software:boolean,assets:UrbanAssets){
 const root=new T.Group();root.name="Finite city · absolute plan";scene.add(root);
 const sky=nightSky();scene.add(sky);
 const index=cityChunks(),active=new Map<string,{group:T.Group;owned:T.BufferGeometry[]}>();
 const surfaces=citySurfaceMaterial(assets);
 const box=new T.BoxGeometry(1,1,1),cubeMats=[facade(3,software,assets),facade(4,software,assets),facade(5,software,assets),facade(2,software,assets)];
 // Use the physical facade orientation and a stable parcel seed to break the
 // obvious repeated rows. Windows stay in register (whole window columns).
 cubeMats.forEach((m,style)=>{
  m.onBeforeCompile=shader=>{
    shader.vertexShader="varying float facadeShade;\n"+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`#include <uv_vertex>
      vec3 worldN=normalize(mat3(instanceMatrix)*normal);
      vec2 loc=instanceMatrix[3].xz;
      float v0=fract(dot(mod(floor(loc),257.),vec2(.107,.1931)));
      facadeShade=(.78+v0*.22)*(.87+.16*dot(worldN,normalize(vec3(-.72,.35,.55))));
      float span=abs(normal.x)>.5?length(instanceMatrix[2].xyz):length(instanceMatrix[0].xyz);
      float storeys=max(1.,floor(length(instanceMatrix[1].xyz)/3.35+.5));
      vMapUv.y*=storeys/${[7,8,3,16][style]}.0;
      vMapUv.x=(vMapUv.x*max(2.,floor(span/2.95+.5))+floor(v0*${[7,10,5,16][style]}.0))/${[7,10,5,16][style]}.0;`);
    shader.fragmentShader="varying float facadeShade;\n"+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>","#include <map_fragment>\n diffuseColor.rgb*=facadeShade;");
  };m.customProgramCacheKey=()=>"street-wall-shapes-"+style;
 });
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
 const humanScale=streetAtlas();
 const corona=document.createElement("canvas");corona.width=corona.height=32;const cc=corona.getContext("2d")!;
 const gradient=cc.createRadialGradient(16,16,0,16,16,16);
 for(const [a,b] of [[0,"#ffffff"],[.11,"#ffe1b9cc"],[.31,"#efbb7f54"],[.65,"#d89d571d"],[1,"#00000000"]] as const)gradient.addColorStop(a,b);
 cc.fillStyle=gradient;cc.fillRect(0,0,32,32);
 const lightDust=new T.PointsMaterial({map:new T.CanvasTexture(corona),color:0xffe6c6,size:2.55,transparent:true,opacity:.66,blending:T.AdditiveBlending,depthWrite:false});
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
  const buildings:T.Matrix4[][]=[[],[],[],[]],roofs:T.Matrix4[]=[],bottoms:T.Matrix4[]=[],shopWindows:T.Matrix4[]=[];
  const details=new StreetDetails();
  for(const p of c.buildings){
    const sn=Math.sin(p.angle),cs=Math.cos(p.angle),v=p.variant,front=p.front;
    const pos=(u:number,h:number,n:number)=>[p.x+u*cs+n*sn,h,p.z-u*sn+n*cs] as const;
    const layer=(list:T.Matrix4[],u:number,y:number,n:number,w:number,h:number,d:number)=>
      list.push(transform(...pos(u,y,n),w,h,d,p.angle));
    // Keep the entire walk-collision footprint at ground level. Upper floors
    // step back inside it, tile overhangs and shop insignia do not alter roads.
    const setback=p.style===1&&v%3!==0?Math.min(7,p.h*.24):0;
    layer(buildings[p.style],0,(p.h-setback)*.5,0,p.w,p.h-setback,p.d);
    if(setback){
      layer(roofs,0,p.h-setback+.09,0,p.w+.16,.18,p.d+.16);
      layer(buildings[1],(v%2?1:-1)*p.w*.062,p.h-setback*.5,0,p.w*.78,setback,p.d*.75);
      layer(roofs,(v%2?1:-1)*p.w*.062,p.h+.1,0,p.w*.78+.23,.2,p.d*.75+.23);
    }else layer(roofs,0,p.h+.105,0,p.w+.34,.23,p.d+.34);
    // Western office cluster: a coherent skyline with sky courts and a
    // terraced crown, built on existing occupied parcels, not new obstacles.
    if(p.style===1&&Math.hypot(p.x+1075,p.z-65)<265){
      const ext=20+(v%26),dir=v%2?1:-1;
      layer(buildings[3],dir*p.w*.055,p.h+ext*.5,0,p.w*.69,ext,p.d*.62);
      layer(roofs,dir*p.w*.055,p.h+ext+.06,0,p.w*.70,.14,p.d*.63);
      layer(buildings[3],dir*p.w*.105,p.h+ext+3.45,0,p.w*.45,6.8,p.d*.59);
      layer(roofs,dir*p.w*.105,p.h+ext+6.91,0,p.w*.46,.16,p.d*.60);
      for(const wing of [-1,1])layer(roofs,dir*p.w*.055+wing*p.w*.34,p.h+ext*.50,0,.24,ext,p.d*.64);
    }
    layer(roofs,p.w*.2,p.h+.67,0,p.roof,1.10,p.roof*.83);
    if(p.style===0){ // Soviet apartment slab: recessed glazing + stacked concrete balcony edges.
      const floors=Math.floor(p.h/3.5);
      for(const wing of [-1,1]){
        const u=(v%4===0?.34:.27)*p.w*wing;
        for(let l=1;l<floors;l++){
          const y=(l+.075)*(p.h/floors);
          layer(roofs,u,y,front*(p.d*.5+.19),p.w*.145,.135,.55);
          layer(bottoms,u,y+.52,front*(p.d*.5+.42),p.w*.139,.56,.11);
        }
      }
    }else if(p.style===2){ // workshops: sawtooth vent housings and deep cornices
      for(let j=0;j<3;j++)layer(bottoms,(j-1)*p.w*.23,p.h+.46,-p.d*.12,p.w*.14,.82,p.d*.21);
      layer(roofs,0,p.h-.28,front*p.d*.5,p.w*.97,.26,.41);
    }
    layer(bottoms,0,.32,0,p.w+.14,.63,p.d+.16);
    if((p.style!==2||v%3!==0)&&v%9!==1){
      const count=p.style===2?2:v%2+1;
      for(let j=0;j<count;j++){
        const w=Math.min(9.75,p.w*.79/count),u=(j-(count-1)*.5)*(w+.50)+(v%2-.5)*p.w*.08;
        layer(bottoms,u,1.69,front*(p.d*.5+.045),w+.18,2.81,.17);
        details.panel(...pos(u,1.68,front*(p.d*.5+.143)),w,2.71,p.angle+(front<0?Math.PI:0),(v+j*5)%8);
        layer(roofs,u,3.105,front*(p.d*.5+.20),w+.27,.14,.53);
        layer(shopWindows,u,3.016,front*(p.d*.5+.39),w*.88,.034,.05);
      }
    }
    if(v%3!==0&&p.style!==2){const [tx,,tz]=pos((v%2-.5)*p.w*.73,0,front*(p.d*.5+3.45));details.tree(tx,tz,6.2+(v%19)*.14,p.angle+v*.01,v%3);}
  }
  buildings.forEach((v,i)=>batch(g,cubeMats[i],v));batch(g,roofMat,roofs);batch(g,baseMat,bottoms);batch(g,plinthMat,shopWindows);
  const poles:T.Matrix4[]=[],bulbs:T.Matrix4[]=[],rails:T.Matrix4[]=[],lights:number[]=[];
  for(const l of c.lamps){
    const d=Math.hypot(l.x-l.tipX,l.z-l.tipZ);
    poles.push(transform(l.x,4.25,l.z,.145,8.5,.145),transform(l.x,.62,l.z,.29,1.22,.29));
    const rx=(l.tipX+l.x)*.5,rz=(l.tipZ+l.z)*.5;
    poles.push(transform(rx,8.48,rz,.13,.13,d+.20,l.heading));
    poles.push(transform(l.tipX,8.48,l.tipZ,.38,.16,1.11,l.heading));
    bulbs.push(transform(l.tipX,8.37,l.tipZ,.32,.075,.88,l.heading));
    lights.push(l.tipX,8.32,l.tipZ);
  }
  for(const s of c.roads){
    // Place real graph-labelled overhead signs on long ring links. Slices
    // straddling a station emit only once; never cover intersection aprons.
    const ring=["mkad","ttk","garden","boulevard"].indexOf(s.road.id.split(":")[0]);
    const station=78+Math.ceil((s.s0-78)/590)*590;
    if(ring>=0&&station>=70&&station<s.s0+s.length&&station<s.road.length-65){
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
  if(lights.length){const geom=new T.BufferGeometry();geom.setAttribute("position",new T.Float32BufferAttribute(lights,3));owned.push(geom);g.add(new T.Points(geom,lightDust));}
  const detailMesh=details.bake(humanScale);if(detailMesh){owned.push(detailMesh.geometry);g.add(detailMesh);}
  batch(g,poleMat,poles);batch(g,bulbMat,bulbs);batch(g,bridgeMat,rails);
  active.set(c.key,{group:g,owned});
 }
 function remove(k:string){const a=active.get(k)!;root.remove(a.group);a.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose()});for(const g of a.owned)g.dispose();active.delete(k);}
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
 const fog=new T.FogExp2(0x131b29,.0078),snowfall=cityWeather(scene,software),flight=civilFlyover(root);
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

import * as T from 'three';
import { cabin } from './cabin.ts';

export const CAR_CATALOG = [
  { id:'bmw', name:'BMW 330i xDrive', subtitle:'Спортивный седан · полный привод' },
  { id:'sedan', name:'Север S', subtitle:'Городской седан · лёгкий кузов' },
  { id:'wagon', name:'Полюс Touring', subtitle:'Зимний универсал · длинная база' },
  { id:'van', name:'Курьер 4.6', subtitle:'Грузовой фургон · высокая посадка' },
] as const;
export type CarId = (typeof CAR_CATALOG)[number]['id'];
export type ImpactZone='front'|'side'|'rear';
export type Indicator='off'|'left'|'right'|'hazard';
type Finish = T.MeshStandardMaterial|T.MeshPhongMaterial;
interface Input { car:T.Group;bmw:T.Group;plates:T.Group;wheels:T.Group[];sedan:T.Group;wagon:T.Group;van:T.Group;software?:boolean }
interface FXState { speed:number;steer:number; winter:boolean;headlights:boolean;indicator:Indicator;cockpit:boolean;braking:boolean }
interface Hit { side:number;power:number;zone:ImpactZone; }
type Panel = {mesh:T.Mesh; frame:T.Matrix4;original?:T.BufferGeometry;cache?:Float32Array;};
const cap=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const paintPanel=(n:string)=>/body1|hood1|bodykit1|^Paint$/i.test(n);
const windowPane=(n:string)=>/bmwcar_glass1|^Window$/i.test(n);
const targets=(n:string)=>paintPanel(n)||windowPane(n)||/plast1|glass_light|red_glass|^Tail$|^Ink$|^Plate$/i.test(n);

export function snowStep(level:number,dt:number,speed:number,exposed:boolean) {
  const t=cap(dt,0,1),airflow=cap(Math.abs(speed)/55),target=exposed?1-.42*airflow:0;
  return cap(target+(level-target)*Math.exp(-t*(exposed?.013+.008*(1-airflow):.035)));
}
const snowShader=`
  varying vec3 fxObjectP; varying float fxFacing;uniform float fxSnow;
  float cfxHash(vec3 cell){cell=fract(cell*.1031);cell+=dot(cell,cell.yzx+33.33);return fract((cell.x+cell.y)*cell.z);}
  float cfxNoise(vec3 p){vec3 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(
  mix(mix(cfxHash(a),cfxHash(a+vec3(1,0,0)),f.x),mix(cfxHash(a+vec3(0,0,1)),cfxHash(a+vec3(1,0,1)),f.x),f.z),
  mix(mix(cfxHash(a+vec3(0,1,0)),cfxHash(a+vec3(1,1,0)),f.x),mix(cfxHash(a+vec3(0,1,1)),cfxHash(a+vec3(1,1,1)),f.x),f.z),f.y);}
`;
function coat(mat:Finish,frame:T.Matrix4,uniform:{value:number},glass:boolean) {
  const normal=new T.Matrix3().getNormalMatrix(frame),cheap=mat instanceof T.MeshPhongMaterial;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fxSnow=uniform;shader.uniforms.fxFrame={value:frame};shader.uniforms.fxNormal={value:normal};
    shader.vertexShader='uniform mat4 fxFrame; uniform mat3 fxNormal; varying vec3 fxObjectP; varying float fxFacing;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      fxObjectP=(fxFrame*vec4(transformed,1.)).xyz; fxFacing=normalize(fxNormal*normal).y;`);
    shader.fragmentShader=snowShader+shader.fragmentShader;
    // Window frost follows the sill and the side edges; exterior snow collects on slopes facing up.
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      if(fxSnow>.008){
        float drift=${cheap?'cfxHash(floor(fxObjectP*24.))*.40+.35':'cfxNoise(fxObjectP*vec3(8.,6.,5.))*.66+cfxNoise(fxObjectP*26.)*.34'};
        float grain=cfxHash(floor(fxObjectP*139.));
        float weight=${glass?'clamp(.25+smoothstep(.5,.87,abs(fxObjectP.x))*.37+smoothstep(1.20,1.48,fxObjectP.y)*.35,0.,1.)':'smoothstep(.17,.82,fxFacing)*smoothstep(.50,.91,fxObjectP.y)'};
        float layer=smoothstep(.68,.90,fxSnow*weight*1.32+drift*.62)*clamp(fxSnow*3.,0.,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.76,.84)*(.85+.15*grain),layer*${glass?'.84':'.97'});
        ${glass?'diffuseColor.a=mix(diffuseColor.a,.98,layer);':''}
      }`);
  };
  mat.customProgramCacheKey=()=>(glass?'carfx/frost2':'carfx/snow2')+(cheap?'/fast':'');mat.needsUpdate=true;
}
function finish(old:T.MeshStandardMaterial,cheap:boolean):Finish {
  if(!cheap) return old.clone();
  const p=new T.MeshPhongMaterial({map:old.map,color:old.color,emissive:old.emissive,emissiveMap:old.emissiveMap,
    transparent:old.transparent,opacity:old.opacity,side:old.side,vertexColors:old.vertexColors,
    specular:0x434951,shininess:38,alphaTest:old.alphaTest,depthWrite:old.depthWrite});
  p.name=old.name;return p;
}

// GLTF traffic assets are baked by Blender into one mesh per material. Detach
// the four connected tyre/rim islands so choosing a simpler car doesn't mean static wheels.
function wheelIslands(container:T.Group,model:T.Group) {
  const hubs:T.Group[]=[]; const candidates:T.Mesh[]=[];
  container.updateWorldMatrix(true,true);
  model.traverse(o=>{ if(o instanceof T.Mesh && /^(Paint|Ink)$/.test(o.material?.name)) candidates.push(o);});
  const centres=[[-1,1],[1,1],[-1,-1],[1,-1]];const v=new T.Vector3();
  for(const [side,axle] of centres){const p=new T.Group();p.position.set(side*.86,.345,axle*1.45);container.add(p);hubs.push(p);}
  for(const mesh of candidates){
    const source=mesh.geometry, attr=source.getAttribute('position'),index=source.index;
    if(!index)continue;
    const xf=new T.Matrix4().copy(container.matrixWorld).invert().multiply(mesh.matrixWorld);
    const parent=new Int32Array(attr.count); const coord=new Float32Array(3*attr.count);const welded=new Map<string,number>();
    const find=(i:number)=>{let j=i;while(parent[j]!==j)j=parent[j];while(i!==j){const next=parent[i];parent[i]=j;i=next;}return j;};
    for(let i=0;i<attr.count;i++){
      parent[i]=i;v.fromBufferAttribute(attr,i).applyMatrix4(xf);v.toArray(coord,i*3);
      const k=Math.round(v.x*1e4)+','+Math.round(v.y*1e4)+','+Math.round(v.z*1e4),other=welded.get(k);
      if(other===undefined)welded.set(k,i);else parent[i]=other;
    }
    for(let i=0;i<index.count;i+=3){
      const a=find(index.getX(i)),b=find(index.getX(i+1)),c=find(index.getX(i+2)); parent[b]=a;parent[c]=a;
    }
    const boxes=new Map<number,T.Box3>(),island=new Map<number,number>();
    for(let i=0;i<attr.count;i++){const id=find(i);let box=boxes.get(id);if(!box)boxes.set(id,box=new T.Box3());box.expandByPoint(v.fromArray(coord,3*i));}
    for(const [id,box] of boxes){
      const size=box.getSize(v);if(size.x>.3||size.y<.27||size.y>.78||Math.abs(size.y-size.z)>.06)continue;
      box.getCenter(v);const h=hubs.findIndex(p=>p.position.distanceTo(v)<.13);if(h!==-1)island.set(id,h);
    }
    if(!island.size)continue;
    const bins:number[][]=[[],[],[],[],[]];
    for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);bins[island.get(find(a))??4].push(a,b,c);}
    const part=(tri:number[])=>{const g=new T.BufferGeometry(); for(const name of Object.keys(source.attributes))g.setAttribute(name,source.getAttribute(name));g.setIndex(tri);return g;};
    mesh.geometry=part(bins[4]);
    for(let j=0;j<4;j++)if(bins[j].length){
      const piece=new T.Mesh(part(bins[j]),mesh.material);piece.userData.carFxWheel=true;
      container.add(piece);xf.decompose(piece.position,piece.quaternion,piece.scale);hubs[j].attach(piece);
    }
  }
  return hubs;
}

// Cold metal folds at the point of contact rather than uniformly shrinking the model.
// Collision-time work only: matrix and original position data are reused by later impacts.
function crush(panel:Panel,hits:Hit[]){
  const mesh=panel.mesh;
  if(!panel.original){
    panel.original=mesh.geometry;
    // GLB buffers may be interleaved or shared by NPC clones. Write a private, ordinary position buffer.
    const raw=panel.original.getAttribute('position');
    const copy=panel.original.clone(),out=new Float32Array(raw.count*3),cache=new Float32Array(raw.count*3);
    const v=new T.Vector3();for(let i=0;i<raw.count;i++){
      v.fromBufferAttribute(raw,i);v.toArray(out,i*3);v.applyMatrix4(panel.frame).toArray(cache,i*3);
    }
    copy.setAttribute('position',new T.BufferAttribute(out,3));panel.cache=cache;mesh.geometry=copy;
  }
  const flat=panel.cache!,attr=mesh.geometry.getAttribute('position'),inv=panel.frame.clone().invert(),v=new T.Vector3();
  const panelRange=(n:number)=>Math.max(0,1-n*n);
  for(let i=0;i<attr.count;i++){
    const idx=i*3,x=flat[idx],y=flat[idx+1],z=flat[idx+2];let dx=0,dy=0,dz=0;
    for(const hit of hits){
      const side=hit.side;let f=0;
      if(hit.zone==='side'){
        f=panelRange((x-.91*side)/.84)*panelRange((y-.75)/.77)*panelRange((z-.15)/1.52);
        dx-=side*hit.power*f*.43;
      }else{
        const nose=hit.zone==='front'?1:-1;
        f=panelRange((x-.53*side)/1.33)*panelRange((y-.70)/.76)*panelRange((z-2.17*nose)/1.25);
        dz-=nose*hit.power*f*.61;dx-=side*hit.power*f*.10;
      }
      dy+=hit.power*f*(.072+.074*Math.cos(14*z+4*x)+.027*Math.sin(15*x-2*y));
    }
    v.set(x+cap(dx,-.53,.53),y+cap(dy,-.13,.30),z+cap(dz,-.72,.72)).applyMatrix4(inv);attr.setXYZ(i,v.x,v.y,v.z);
  }
  attr.needsUpdate=true;
}
function lampKit(){
  const root=new T.Group();const amber=new T.MeshBasicMaterial({color:0xffa020,toneMapped:false});
  const white=new T.MeshBasicMaterial({color:0xcde8ff,toneMapped:false});
  const red=new T.MeshBasicMaterial({color:0xce2132,toneMapped:false});
  const signals=new Map<number,T.Mesh[]>(),brakes:T.Mesh[]=[],lamps:T.Mesh[]=[];
  for(const s of [-1,1]){
    const pieces:T.Mesh[]=[];signals.set(s,pieces);
    for(const z of [-1,1]){
      const row=new T.Mesh(new T.BoxGeometry(.122,.042,.055),amber);
      row.position.set(s*.811,.79,2.255*z);root.add(row);pieces.push(row);
    }
    const beam=new T.Mesh(new T.BoxGeometry(.27,.024,.045),white);
    beam.position.set(s*.690,.78,2.269);root.add(beam);lamps.push(beam);
    const stop=new T.Mesh(new T.BoxGeometry(.28,.025,.028),red);
    stop.position.set(s*.656,.811,-2.289);root.add(stop);brakes.push(stop);
  }
  return {root,update(ind:Indicator,head:boolean,brake:boolean,id:CarId){
    // Native asset axes: +X points to the driver's left.
    for(const [s,items] of signals)for(const l of items)l.visible=ind==='hazard'||(s>0?ind==='left':ind==='right');
    for(const m of lamps)m.visible=head;
    for(const m of brakes)m.visible=brake;
    root.scale.z=id==='bmw'?1.01:id==='sedan'?1.002:1.019;
    root.position.y=id==='wagon'||id==='van'?.064:0;
  }};
}

export function createCarFX({car,bmw,plates,wheels,sedan,wagon,van,software=false}:Input) {
  const rig=cabin(),lamps=lampKit();
  type Kit={root:T.Object3D;hubs:T.Group[];meshes:T.Mesh[];colors:Finish[];tails:Finish[];heads:Finish[];panels:Panel[];hits:Hit[];tone:string;snow:{value:number}};
  const mannequin={} as Record<CarId,Kit>;
  const originalColors={bmw:'#bd2747',sedan:'#748c9d',wagon:'#536867',van:'#d5cbb2'};
  car.updateWorldMatrix(true,true);
  for(const {id} of CAR_CATALOG){
    const isBMW=id==='bmw';const host=isBMW?bmw:new T.Group(), model=isBMW?bmw:({sedan,wagon,van}[id]).clone(true);
    if(!isBMW){car.add(host);host.add(model);}
    const hubs=isBMW?wheels:wheelIslands(host as T.Group,model);
    const meshes:T.Mesh[]=[],colors:Finish[]=[],tails:Finish[]=[],heads:Finish[]=[],panels:Panel[]=[];
    host.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
    if(isBMW)for(const w of hubs)w.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
    car.updateWorldMatrix(true,true);const inverse=car.matrixWorld.clone().invert(), snow={value:0};
    const paints=new Map<string,Finish>();
    for(const mesh of meshes){
      const orig=mesh.material as T.MeshStandardMaterial;
      if(!orig?.isMeshStandardMaterial)continue;
      mesh.userData.carFx=true;const name=orig.name,glass=windowPane(name);
      const frame=inverse.clone().multiply(mesh.matrixWorld);
      // The same finish can be used wherever object-to-car transforms match.
      const coating=(glass||paintPanel(name))&&!mesh.userData.carFxWheel;
      const k=orig.uuid+':'+(coating?frame.elements.map(n=>n.toFixed(5)).join(','):'plain');
      let mat=paints.get(k);
      if(!mat){
        mat=finish(orig,software);paints.set(k,mat);
        if(coating) coat(mat,frame,snow,glass);
        if(paintPanel(name)){
          mat.color.set(originalColors[id]);colors.push(mat);
          if(mat instanceof T.MeshStandardMaterial){mat.roughness=.27;mat.metalness=.5;}
          else mat.shininess=72;
        }
        if(glass && !isBMW && mat instanceof T.MeshStandardMaterial){mat.roughness=.2;mat.metalness=.33;}
        if(/^(Tail|red_glass)$/.test(name)){mat.emissive.set(0xff1021);tails.push(mat);}
        if(name==='bmwcar_emissive1'){mat.emissive.set(0xbad2df);mat.emissiveMap=mat.map;heads.push(mat);}
      }
      mesh.material=mat;
      if(targets(name)&&!mesh.userData.carFxWheel) panels.push({mesh,frame});
    }
    mannequin[id]={root:host,hubs,meshes,colors,tails,heads,panels,hits:[],tone:originalColors[id],snow};
  }
  car.add(rig.root,lamps.root);
  let active:CarId='bmw',interior=false,rolling=0,elapsed=0;
  const hoodPanel:Panel={mesh:rig.hoodMesh,frame:new T.Matrix4()};
  const restoreHood=()=>{
    if(hoodPanel.original){rig.hoodMesh.geometry.dispose();rig.hoodMesh.geometry=hoodPanel.original;
      hoodPanel.original=undefined;hoodPanel.cache=undefined;}
  };
  const carPoint=new T.Vector3(),carLook=new T.Vector3(),up=new T.Vector3();
  function visibility(){
    for(const {id} of CAR_CATALOG){
      const on=id===active&&!interior,kit=mannequin[id];kit.root.visible=on;
      for(const h of kit.hubs)h.visible=on;
      // parking() re-parents the BMW door to a distinct scene hinge; include its meshes here.
      if(id==='bmw')for(const mesh of kit.meshes)mesh.visible=on;
    }
    plates.visible=active==='bmw'&&!interior;rig.root.visible=interior;lamps.root.visible=!interior;
    rig.root.position.y=active==='van'?.23:active==='wagon'?.045:0;
    rig.hood.color.set(mannequin[active].tone);
  }
  function select(id:string){
    if(!Object.hasOwn(mannequin,id))return false;
    if(active!==id){
      active=id as CarId;rolling=0;restoreHood();
      if(mannequin[active].hits.length)crush(hoodPanel,mannequin[active].hits);
    }
    visibility();return true;
  }
  function paint(hex:string){
    if(!/^#[\da-f]{6}$/i.test(hex))return false;
    const kit=mannequin[active];kit.tone=hex;for(const mat of kit.colors)mat.color.set(hex);rig.hood.color.set(hex);return true;
  }
  function impact(side:number,strength:number,zone:ImpactZone='front'){
    if(!Number.isFinite(strength)||strength<=.02)return false;
    // Road-left (-1) is positive local X. Six bounded crush zones keep repeated bumps cheap.
    const kit=mannequin[active],localSide=side<0?1:-1,s=cap(strength);
    const existing=kit.hits.find(h=>h.side===localSide&&h.zone===zone);
    if(existing){const next=cap(existing.power+s*.66);if(next-existing.power<.025)return false;existing.power=next;}
    else kit.hits.push({side:localSide,zone,power:s});
    for(const panel of kit.panels)crush(panel,kit.hits);
    crush(hoodPanel,kit.hits);
    return true;
  }
  function reset(){
    // Each new run repairs the fleet; hidden models never keep stale private buffers.
    for(const kit of Object.values(mannequin)){
      for(const p of kit.panels)if(p.original){
        p.mesh.geometry.dispose();p.mesh.geometry=p.original;p.original=undefined;p.cache=undefined;
      }
      kit.hits.length=0;kit.snow.value=0;
    }
    restoreHood();rolling=0;interior=false;visibility();
  }
  function update(dt:number,f:FXState){
    const kit=mannequin[active];elapsed+=dt;
    if(interior!==f.cockpit){interior=f.cockpit;visibility();}
    kit.snow.value=snowStep(kit.snow.value,dt,f.speed,f.winter);
    for(const m of kit.tails)m.emissiveIntensity=f.braking?3.4:f.headlights?.85:.2;
    for(const m of kit.heads)m.emissiveIntensity=f.headlights?.85:0;
    lamps.update(f.indicator,f.headlights,f.braking,active);
    if(active!=='bmw'){
      rolling=(rolling+f.speed*dt/.345)%(Math.PI*2);
      for(const h of kit.hubs)h.rotation.set(rolling,h.position.z>0?-f.steer:0,0,'YXZ');
    }
    if(interior)rig.update(dt,f.speed,f.steer,kit.snow.value);
  }
  function placeDriverCamera(camera:T.PerspectiveCamera,lookYaw=0,lookPitch=0,shake=0){
    car.updateWorldMatrix(true,false);
    const y=1.213+rig.root.position.y, yaw=cap(lookYaw,-1.38,1.38),pitch=cap(lookPitch,-.28,.34);
    carPoint.set(.385+Math.sin(elapsed*63)*shake*.12,y+Math.sin(elapsed*53)*shake*.10,-.208);
    // Driver views forward along +Z; a positive look yaw aims toward road-right.
    carLook.set(carPoint.x-Math.sin(yaw)*9,carPoint.y-.30-Math.sin(pitch)*9,carPoint.z+Math.cos(yaw)*9);
    carPoint.applyMatrix4(car.matrixWorld);carLook.applyMatrix4(car.matrixWorld);
    camera.position.copy(carPoint);camera.up.copy(up.set(0,1,0).transformDirection(car.matrixWorld));
    camera.lookAt(carLook);camera.up.set(0,1,0);
  }
  visibility();lamps.update('off',true,false,'bmw');
  return {select,paint,impact,reset,update,placeDriverCamera,get selected(){return active;},get snow(){return mannequin[active].snow.value;}};
}

// Lightweight traffic finish. Construct BEFORE any generic PBR->Phong conversion;
// untouched lamp materials keep the pre-existing brake controller's references intact.
export function trafficFinish(model:T.Object3D,index=0,cheap=false){
  model.updateWorldMatrix(true,true);const inv=model.matrixWorld.clone().invert();
  const panels:Panel[]=[],snow={value:0},hits:Hit[]=[];
  // Some cars have spent more time in snowfall when they first appear.
  const initial=.07+((Math.abs(index)*17)%29)*.015;
  snow.value=initial;
  model.traverse(m=>{
    if(!(m instanceof T.Mesh) || !m.material?.isMeshStandardMaterial)return;
    const n=m.material.name,frame=inv.clone().multiply(m.matrixWorld);
    if(paintPanel(n)||windowPane(n)){
      const mat=finish(m.material,cheap);coat(mat,frame,snow,windowPane(n));m.material=mat;m.userData.carFx=true;
    }
    if(targets(n)) panels.push({mesh:m,frame});
  });
  const reset=()=>{
    snow.value=initial;hits.length=0;
    for(const p of panels)if(p.original){p.mesh.geometry.dispose();p.mesh.geometry=p.original;p.original=undefined;p.cache=undefined;}
  };
  return {
    update(dt:number,winter:boolean,speed:number){snow.value=snowStep(snow.value,dt,speed,winter);},
    impact(side:number,strength:number,zone:ImpactZone='rear'){
      if(!Number.isFinite(strength)||strength<.03)return;
      const h={side:side<0?1:-1,zone,power:cap(strength)},old=hits.find(hit=>hit.side===h.side&&hit.zone===h.zone);
      if(old){const v=cap(old.power+h.power*.66);if(v-old.power<.025)return;old.power=v;}
      else hits.push(h);
      for(const p of panels)crush(p,hits);
    },reset,
  };
}

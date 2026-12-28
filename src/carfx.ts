import * as T from 'three';
import { cabin } from './cabin.ts';
import { roadVehicle } from './roadcar.ts';
import { civicModel } from './civic.ts';
import { civicCockpit } from './civic-interior.ts';
import { coat, snowStep } from './snowfx.ts';
export { snowStep } from './snowfx.ts';
import { crush, repair, damageState, installWear, type Panel, type DamageState, type ImpactZone } from './damagefx.ts';
import { bmwSignalSurface, civicSignalSurface } from './vehiclelamps.ts';
export type { ImpactZone } from './damagefx.ts';

export const CAR_CATALOG = [
  { id:'bmw', name:'BMW 330i xDrive', subtitle:'Спортивный седан · полный привод' },
  { id:'sedan', name:'Север S', subtitle:'Городской седан · лёгкий кузов' },
  { id:'wagon', name:'Полюс Touring', subtitle:'Зимний универсал · длинная база' },
  { id:'van', name:'Курьер 4.6', subtitle:'Грузовой фургон · высокая посадка' },
  { id:'civic', name:'Honda Civic EG', subtitle:'Оригинальная модель · лёгкий хэтчбек' },
] as const;
export type CarId = (typeof CAR_CATALOG)[number]['id'];
export type Indicator='off'|'left'|'right'|'hazard';
type Finish = T.MeshStandardMaterial|T.MeshPhongMaterial;
interface Input { car:T.Group;bmw:T.Group;plates:T.Group;wheels:T.Group[];sedan:T.Group;wagon:T.Group;van:T.Group;civic:T.Group;software?:boolean }
interface FXState { speed:number;steer:number; winter:boolean;headlights:boolean;indicator:Indicator;cockpit:boolean;braking:boolean;rev?:number }
const cap=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const paintPanel=(n:string)=>/body1|hood1|bodykit1|^Paint$/i.test(n);
const windowPane=(n:string)=>/bmwcar_glass1|^Window$/i.test(n);
const targets=(n:string)=>paintPanel(n)||windowPane(n)||/plast1|glass_light|red_glass|bmwcar_emissive1|D_glass|^(Tail|Ink|Plate|Head|Alloy|Lens|SignalLeft|SignalRight|Indicator|Trim|Seam|Chrome|HeadRibs|Dark)$/i.test(n);

function finish(old:T.MeshStandardMaterial,cheap:boolean):Finish {
  if(!cheap) return old.clone();
  const p=new T.MeshPhongMaterial({map:old.map,color:old.color,emissive:old.emissive,emissiveMap:old.emissiveMap,
    transparent:old.transparent,opacity:old.opacity,side:old.side,vertexColors:old.vertexColors,
    specular:0x434951,shininess:38,alphaTest:old.alphaTest,depthWrite:old.depthWrite});
  p.name=old.name;return p;
}

export function createCarFX({car,bmw,plates,wheels,sedan,wagon,van,civic,software=false}:Input) {
  const rig=cabin();
  type Kit={root:T.Object3D;hubs:T.Group[];meshes:T.Mesh[];colors:Finish[];tails:Finish[];heads:Finish[];panels:Panel[];damage:DamageState;tone:string;snow:{value:number};turn:{value:T.Vector2};signals:Record<'left'|'right',Finish[]>};
  const mannequin={} as Record<CarId,Kit>;
  let civicCabin:ReturnType<typeof civicCockpit>|undefined;
  const originalColors={bmw:'#bd2747',sedan:'#748c9d',wagon:'#536867',van:'#d5cbb2',civic:'#344238'};
  car.updateWorldMatrix(true,true);
  for(const {id} of CAR_CATALOG){
    const isBMW=id==='bmw',generated=isBMW?null:id==='civic'?civicModel(civic):roadVehicle(id);
    const host=generated?.model??bmw;
    if(generated)car.add(host);
    if(id==='civic')civicCabin=civicCockpit(host);
    const hubs=generated?.hubs??wheels;
    const meshes:T.Mesh[]=[],colors:Finish[]=[],tails:Finish[]=[],heads:Finish[]=[],panels:Panel[]=[];
    host.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
    if(isBMW)for(const w of hubs)w.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
    car.updateWorldMatrix(true,true);const inverse=car.matrixWorld.clone().invert(), snow={value:0};
    const damage=damageState(),turn={value:new T.Vector2()},signals={left:[] as Finish[],right:[] as Finish[]};
    const paints=new Map<string,Finish>();
    for(const mesh of meshes){
      const orig=mesh.material as T.MeshStandardMaterial;
      if(!orig?.isMeshStandardMaterial)continue;
      mesh.userData.carFx=true;const name=orig.name,glass=windowPane(name);
      const frame=inverse.clone().multiply(mesh.matrixWorld);
      // The same finish can be used wherever object-to-car transforms match.
      const coating=(glass||paintPanel(name))&&!mesh.userData.carFxWheel;
      const deform=targets(name)&&!mesh.userData.carFxWheel;
      const lampSurface=isBMW&&/^(red_glass|bmwcar_emissive1|glass_light)$/.test(name);
      const civicLamp=id==='civic'&&name==='Indicator';
      const k=orig.uuid+':'+(coating||deform||lampSurface||civicLamp?frame.elements.map(n=>n.toFixed(5)).join(','):'plain');
      let mat=paints.get(k);
      if(!mat){
        mat=finish(orig,software);paints.set(k,mat);
        if(coating) coat(mat,frame,snow,glass);
        if(deform)installWear(mat,frame,damage,paintPanel(name)?'paint':glass||/glass|Head|Tail|Signal/.test(name)?'glass':'trim');
        if(lampSurface)bmwSignalSurface(mat,frame,turn,name==='red_glass');
        if(civicLamp)civicSignalSurface(mat,frame,turn);
        if(paintPanel(name)){
          mat.color.set(originalColors[id]);colors.push(mat);
          if(mat instanceof T.MeshStandardMaterial){mat.roughness=.25;mat.metalness=.53;}
          else mat.shininess=72;
        }
        if(glass && !isBMW && mat instanceof T.MeshStandardMaterial){mat.roughness=.2;mat.metalness=.33;}
        if(/^(Tail|red_glass)$/.test(name)){mat.emissive.set(0xff1021);tails.push(mat);}
        if(name==='bmwcar_emissive1'||name==='Head'||name==='glass_light'){mat.emissive.set(0xbad2df);if(mat.map)mat.emissiveMap=mat.map;heads.push(mat);}
        if(name==='SignalLeft')signals.left.push(mat);
        if(name==='SignalRight')signals.right.push(mat);
      }
      mesh.material=mat;
      if(deform) panels.push({mesh,frame});
    }
    if(isBMW)plates.traverse(m=>{if(m instanceof T.Mesh)panels.push({mesh:m,frame:inverse.clone().multiply(m.matrixWorld)});});
    mannequin[id]={root:host,hubs,meshes,colors,tails,heads,panels,damage,tone:originalColors[id],snow,turn,signals};
  }
  car.add(rig.root);
  let active:CarId='bmw',interior=false,rolling=0,elapsed=0;
  const hoodPanel:Panel={mesh:rig.hoodMesh,frame:new T.Matrix4()};
  const restoreHood=()=>repair(hoodPanel);
  const carPoint=new T.Vector3(),carLook=new T.Vector3();
  // The local BMW asset already has a detailed textured cockpit,
  // steering wheel, screens, seats and door trim. Use it instead of the
  // simplified shared fallback cabin. Only reduce tint on the native glazing.
  const nativeWindowMaterials = new Map<Finish,{id:'bmw'|'civic';opacity:number;depthWrite:boolean;transmission:number|undefined}>();
  for(const id of ['bmw','civic'] as const)for(const mesh of mannequin[id].meshes){
    const mat=mesh.material as Finish;
    if(mat.name === (id==='bmw'?'bmwcar_glass1':'Window'))nativeWindowMaterials.set(mat,{id,opacity:mat.opacity,depthWrite:mat.depthWrite,
      transmission:mat instanceof T.MeshPhysicalMaterial?mat.transmission:undefined});
  }
  function setNativeGlazing(){
    for(const [material,original] of nativeWindowMaterials){
      const clear=interior&&active===original.id;
      material.opacity=clear?(original.id==='bmw'?.09:.075):original.opacity;
      material.depthWrite=clear?false:original.depthWrite;
      if(material instanceof T.MeshPhysicalMaterial && original.transmission!==undefined){
        const transmission=clear?0:original.transmission;
        if(material.transmission!==transmission){material.transmission=transmission;material.needsUpdate=true;}
      }
    }
  }
  function visibility(){
    for(const {id} of CAR_CATALOG){
      const on=id===active&&(!interior||id==="bmw"||id==="civic"),kit=mannequin[id];kit.root.visible=on;
      for(const h of kit.hubs)h.visible=on;
      // parking() re-parents the BMW door to a distinct scene hinge; include its meshes here.
      if(id==='bmw')for(const mesh of kit.meshes)mesh.visible=on;
    }
    plates.visible=active==='bmw';rig.root.visible=interior&&active!=='bmw'&&active!=='civic';
    setNativeGlazing();
    rig.root.position.y=active==='van'?.23:active==='wagon'?.045:active==='civic'?-.08:0;
    rig.hood.color.set(mannequin[active].tone);
  }
  function select(id:string){
    if(!Object.hasOwn(mannequin,id))return false;
    if(active!==id){
      active=id as CarId;rolling=0;restoreHood();
      if(mannequin[active].damage.hits.length)crush(hoodPanel,mannequin[active].damage.hits);
    }
    visibility();return true;
  }
  function paint(hex:string){
    if(!/^#[\da-f]{6}$/i.test(hex))return false;
    const kit=mannequin[active];kit.tone=hex;for(const mat of kit.colors)mat.color.set(hex);rig.hood.color.set(hex);return true;
  }
  function impact(side:number,strength:number,zone:ImpactZone='front'){
    if(!Number.isFinite(strength)||strength<=.02)return false;
    const kit=mannequin[active];
    if(!kit.damage.add(side,strength,zone))return false;
    for(const panel of kit.panels)crush(panel,kit.damage.hits);
    crush(hoodPanel,kit.damage.hits);
    return true;
  }
  function reset(){
    // Each new run repairs the fleet; hidden models never keep stale private buffers.
    for(const kit of Object.values(mannequin)){
      for(const p of kit.panels)repair(p);
      kit.damage.reset();kit.snow.value=0;
    }
    restoreHood();civicCabin?.reset();rolling=0;interior=false;visibility();
  }
  function update(dt:number,f:FXState){
    const kit=mannequin[active];elapsed+=dt;
    if(interior!==f.cockpit){interior=f.cockpit;visibility();}
    kit.snow.value=snowStep(kit.snow.value,dt,f.speed,f.winter);
    for(const m of kit.tails)m.emissiveIntensity=f.braking?3.4:f.headlights?.85:.2;
    for(const m of kit.heads)m.emissiveIntensity=f.headlights?.85:0;
    const left=f.indicator==='left'||f.indicator==='hazard',right=f.indicator==='right'||f.indicator==='hazard';
    kit.turn.value.set(Number(left),Number(right));
    for(const mat of kit.signals.left)mat.emissiveIntensity=left?2.1:0;
    for(const mat of kit.signals.right)mat.emissiveIntensity=right?2.1:0;
    if(active!=='bmw'){
      rolling=(rolling+f.speed*dt/(active==='civic'?.291:.345))%(Math.PI*2);
      for(const h of kit.hubs)h.rotation.set(rolling,h.position.z>0?-f.steer:0,0,'YXZ');
    }
    if(active==='civic'){
      const speed=Math.abs(f.speed),rev=f.rev??(.16+.84*(speed<14?speed/14:.47+.53*((speed-14)%12)/12));
      civicCabin?.update(dt,f.speed,f.steer,rev);
    }
    if(interior&&active!=='bmw'&&active!=='civic')rig.update(dt,f.speed,f.steer,kit.snow.value);
  }
  function placeDriverCamera(camera:T.PerspectiveCamera,lookYaw=0,lookPitch=0,_shake=0){
    // A stable head, rather than a camera bolted to suspension pitch/roll.
    // Driver is offset left in local coordinates; positive look yaw looks right.
    const native=active==='bmw',eg=active==='civic';
    // Native geometry tests verify that this modestly forward/lower eye clears
    // roughly twice the original window aperture without intersecting the dash.
    const y=eg?1.115:native?1.18:1.255+rig.root.position.y,
      yaw=cap(lookYaw,-1.10,1.10),pitch=cap(lookPitch,-.28,.38)+(eg?.075:native?.04:.065);
    const eyeX=eg?.362:.385, eyeZ=eg?-.20:native?.025:-.225;
    const bodyYaw=car.rotation.y, c=Math.cos(bodyYaw),s=Math.sin(bodyYaw);
    carPoint.set(car.position.x+eyeX*c+eyeZ*s, car.position.y+y, car.position.z-eyeX*s+eyeZ*c);
    const direction= Math.PI-bodyYaw+yaw;
    carLook.set(carPoint.x+Math.sin(direction)*Math.cos(pitch)*9,carPoint.y-Math.sin(pitch)*9,carPoint.z-Math.cos(direction)*Math.cos(pitch)*9);
    camera.position.copy(carPoint);camera.up.set(0,1,0);camera.lookAt(carLook);
  }
  visibility();
  return {select,paint,impact,reset,update,placeDriverCamera,get selected(){return active;},get snow(){return mannequin[active].snow.value;}};
}

// Lightweight traffic finish. Construct BEFORE any generic PBR->Phong conversion;
// untouched lamp materials keep the pre-existing brake controller's references intact.
export function trafficFinish(model:T.Object3D,index=0,cheap=false){
  model.updateWorldMatrix(true,true);const inv=model.matrixWorld.clone().invert();
  const panels:Panel[]=[],snow={value:0},damage=damageState();
  // Some cars have spent more time in snowfall when they first appear.
  const initial=.07+((Math.abs(index)*17)%29)*.015;
  snow.value=initial;
  model.traverse(m=>{
    if(!(m instanceof T.Mesh) || !m.material?.isMeshStandardMaterial)return;
    const n=m.material.name,frame=inv.clone().multiply(m.matrixWorld);
    if(paintPanel(n)||windowPane(n)){
      const mat=finish(m.material,cheap);coat(mat,frame,snow,windowPane(n));
      installWear(mat,frame,damage,paintPanel(n)?'paint':'glass');m.material=mat;m.userData.carFx=true;
    }
    if(targets(n)&&n!=='Alloy') panels.push({mesh:m,frame});
  });
  const reset=()=>{
    snow.value=initial;damage.reset();for(const p of panels)repair(p);
  };
  return {
    update(dt:number,winter:boolean,speed:number){snow.value=snowStep(snow.value,dt,speed,winter);},
    impact(side:number,strength:number,zone:ImpactZone='rear'){
      if(!Number.isFinite(strength)||strength<.03)return;
      if(!damage.add(side,strength,zone))return;
      for(const p of panels)crush(p,damage.hits);
    },reset,
  };
}

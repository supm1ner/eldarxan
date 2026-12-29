import * as T from "three";
import {roadVehicle} from "./roadcar";
import {createMobilityVisual} from "./mobility-visual";
import type {DriveNetwork,DrivePose,DriveVehicle,PeerTrack} from "./drive-network";

/** Retain the authored façades, wheels and paint, not the mutable local
 * cockpit/damage hierarchy. Geometry and unchanging materials are shared. */
export function sourceAvatar(source:T.Group){
  const a=source.clone(true),materials=new Map<T.Material,T.Material>();
  const copy=(m:T.Material)=>{let b=materials.get(m);if(!b){b=m.clone();materials.set(m,b);}return b};
  a.traverse(o=>{if(o instanceof T.Mesh)o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material)});
  a.visible=true;return a;
}
export function mountRemoteDrivers(scene:T.Scene,net:DriveNetwork,bmw:T.Group,civic:T.Group,driver:T.Group){
  const layer=new T.Group();layer.name="Other online drivers";scene.add(layer);
  const labels=document.getElementById("net-nametags")!,point=new T.Vector3();
  const library=new Map<DriveVehicle,T.Group>([["bmw",bmw],["civic",civic],["foot",driver]]);
  const get=(v:DriveVehicle)=>{
    let m=library.get(v);if(!m){
      if(v==="sedan"||v==="wagon"||v==="van")m=roadVehicle(v,false).model;
      else if(v==="wheelchair"||v==="hoverboard"||v==="scooter")m=createMobilityVisual(v==="wheelchair"?"chair":v==="hoverboard"?"gyro":"scooter").root;
      else m=bmw;
      library.set(v,m);
    }return m;
  };
  const live=new Map<string,{root:T.Group,paint:T.MeshStandardMaterial[],tag:HTMLSpanElement,vehicle:DriveVehicle,color:string}>();
  function remove(id:string){const o=live.get(id);if(!o)return;o.root.removeFromParent();o.tag.remove();o.paint.forEach(m=>m.dispose());live.delete(id)}
  const clear=()=>{for(const id of live.keys())remove(id)};
  const candidates:{id:string;track:PeerTrack;d:number}[]=[];
  return {draw(now:number,self:DrivePose|null,originZ:number,camera:T.PerspectiveCamera){
    if(!self||net.status!=="online"){if(live.size)clear();return;}
    candidates.length=0;
    for(const [id,track] of net.peers){
      const q=track.samples.at(-1)!.p;if(q.world!==self.world)continue;
      const d=Math.hypot(q.x-self.x,q.z-self.z);
      if(d<250)candidates.push({id,track,d});
    }
    // Keep crowd rendering bounded; everyone remains listed in the roster.
    candidates.sort((a,b)=>a.d-b.d);candidates.length=Math.min(8,candidates.length);
    for(const id of live.keys())if(!candidates.some(a=>a.id===id))remove(id);
    camera.updateMatrixWorld(true);
    for(const a of candidates){
      const p=a.track.pose(now);
      let o=live.get(a.id);
      if(o&&o.vehicle!==p.vehicle){remove(a.id);o=undefined}
      if(!o){const visual=get(p.vehicle).clone(true);visual.visible=true;
        const paint=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>();
        const tint=(m:T.Material)=>{if(!(m instanceof T.MeshStandardMaterial)||!(/^(Paint|bmwcar_(?:hood1|body1|bodykit1))$/i.test(m.name)))return m;
          let n=paint.get(m);if(!n){n=m.clone();paint.set(m,n)}return n;};
        visual.traverse(n=>{if(n instanceof T.Mesh)n.material=Array.isArray(n.material)?n.material.map(tint):tint(n.material)});
        const root=new T.Group();root.add(visual);layer.add(root);
        const tag=document.createElement("span");tag.textContent=p.nick;tag.dataset.driver=a.id;labels.append(tag);
        o={root,paint:[...paint.values()],tag,vehicle:p.vehicle,color:""};live.set(a.id,o);
      }
      if(o.color!==p.color){for(const m of o.paint)m.color.set(p.color);o.color=p.color}
      const mobility=p.vehicle==="scooter"||p.vehicle==="hoverboard"||p.vehicle==="wheelchair";
      o.root.rotation.y=(mobility?0:Math.PI)-p.yaw;o.root.position.set(p.x,p.y,p.z+originZ);
      o.tag.textContent!==p.nick&&(o.tag.textContent=p.nick);
      // Identical spawns after a reset are ghosts, never a full-screen car shell.
      o.root.visible=a.d>1.55||Math.abs(self.y-p.y)>2.8;
      point.set(p.x,p.y+(p.vehicle==="van"?2.9:p.vehicle==="foot"||mobility?2.25:1.95),p.z+originZ).project(camera);
      o.tag.hidden=!o.root.visible||a.d>95||point.z<=-1||point.z>=1||Math.abs(point.x)>.99||Math.abs(point.y)>.98||Math.abs(self.y-p.y)>4.8;
      if(!o.tag.hidden)o.tag.style.transform="translate("+Math.round((point.x*.5+.5)*innerWidth)+"px,"+Math.round((-.5*point.y+.5)*innerHeight)+"px) translate(-50%,-100%)";
    }
  }};
}

/** Bounded moving traffic for the finite city. World X/Z match the map and
 * renderer. Heading 0 points north (-Z); positive yaw turns east. */
import {
  CITY_MAP, cityRoad, sampleRoad, projectRoad, type CityPoint, type CityRoad, footprintInside,
} from "./citymap.ts";
import { carContact, type CollisionModel } from "./race.ts";
import { clamp } from "./vehicle.ts";
import { contactImpulse, bodyInertia, vehicleMass, type ContactVelocity } from "./traffic-impulse.ts";

type Shape=CollisionModel|readonly[number,number,number,number];
type Arc={road:CityRoad,dir:1|-1};
export type CityTrafficVehicle={
  id:number; generation:number; active:boolean;
  x:number;z:number;yaw:number;speed:number;brake:boolean;indicator:number;
  vx:number;vz:number;rate:number;reaction:number;recovering:boolean;
  roadId:string;s:number;dir:1|-1;lane:number;desired:number;personality:number;
  next?:Arc;turns:number;stalled:number;maneuver:number;laneCooldown:number;laneSignal:number;
};
export type CityTrafficPlayer={
  x:number;z:number;yaw:number;vx:number;vz:number;rate:number;
  mass:number;shape:Shape;parked:boolean;
  valid:(x:number,z:number,yaw:number)=>boolean;
};
export type CityTrafficImpact={trafficIndex:number;severityClosing:number;
  nx:number;north:number;playerSide:number;trafficZone:"front"|"side"|"rear";trafficSide:number};
export const CITY_TRAFFIC_COUNT=28;
// A fully faded actor outside the visibility box and camera rebase margin
// may be streamed. Keep the 28 existing render meshes/physics slots.
export const CITY_TRAFFIC_VISIBLE=260;
export const CITY_TRAFFIC_RECYCLE=420;
const COUNT=CITY_TRAFFIC_COUNT,STREAM_NEAR=430,STREAM_FAR=595;
const shapes:Record<CollisionModel,readonly[number,number,number,number]>={bmw:[.94,2.36,.22,.19],sedan:[.927,2.27,.22,.20],wagon:[.943,2.30,.23,.20],van:[.965,2.30,.25,.19]};
const kind=(i:number):CollisionModel=>i%7===0?"van":i%3===0?"wagon":"sedan";
const dim=(s:Shape)=>typeof s==="string"?shapes[s]:s;
const length=(a:CityPoint,b:CityPoint)=>Math.hypot(a.x-b.x,a.z-b.z);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const random=(seed:number)=>{let x=seed>>>0;return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296);};
const driveRoads=CITY_MAP.roads.filter(r=>r.kind!=="access");
const graph=new Map<string,Arc[]>();
for(const road of driveRoads){
  for(const [key,d] of [[road.from,1],[road.to,-1]] as const){
    const g=graph.get(key)??[];g.push({road,dir:d});graph.set(key,g);
  }
}
const laneCount=(r:CityRoad)=>Math.max(1,Math.floor(r.lanes/2));
function lanePose(r:CityRoad,s:number,dir:1|-1,lane:number){
  const p=sampleRoad(r.id,s)!;
  const offset=(Math.min(lane,laneCount(r)-1)+.5)*r.width/r.lanes;
  const tx=p.tangent.x*dir,tz=p.tangent.z*dir;
  return {x:p.point.x-tz*offset,z:p.point.z+tx*offset,yaw:Math.atan2(tx,-tz)};
}
function turnAt(r:CityRoad,dir:1|-1,next:Arc){
  const end=lanePose(r,dir>0?r.length:0,dir,0);
  const begin=lanePose(next.road,next.dir>0?0:next.road.length,next.dir,0);
  return wrap(begin.yaw-end.yaw);
}
const roadSpeed=(r:CityRoad)=>r.kind==="mkad"?34:r.kind==="belt"?25:r.kind==="arterial"?20:13;
const heading=(x:number,z:number)=>Math.atan2(x,-z);
function valid(v:CityTrafficVehicle,x=v.x,z=v.z,yaw=v.yaw){
  const [w,l]=shapes[kind(v.id)],c=Math.cos(yaw),s=Math.sin(yaw);
  const corners=[[w,l],[-w,l],[-w,-l],[w,-l]].map(([a,b])=>({x:x+a*c+b*s,z:z+a*s-b*c}));
  return footprintInside(corners,.035);
}
function nudge(v:CityTrafficVehicle,dx:number,dz:number){
  const x=v.x,z=v.z;if(valid(v,x+dx,z+dz)){v.x+=dx;v.z+=dz;return 1;}
  let lo=0,hi=1;
  for(let i=0;i<8;i++){const t=(lo+hi)*.5;if(valid(v,x+dx*t,z+dz*t))lo=t;else hi=t;}
  v.x+=dx*lo;v.z+=dz*lo;return lo;
}
function nearProjection(v:CityTrafficVehicle,r:CityRoad,window=75){
  let best=Infinity,s=v.s;
  for(let i=1;i<r.points.length;i++){
    if(r.cumulative[i]<v.s-window||r.cumulative[i-1]>v.s+window)continue;
    const a=r.points[i-1],b=r.points[i],dx=b.x-a.x,dz=b.z-a.z;
    const t=clamp(((v.x-a.x)*dx+(v.z-a.z)*dz)/(dx*dx+dz*dz),0,1);
    const p=(v.x-a.x-t*dx)**2+(v.z-a.z-t*dz)**2;
    if(p<best){best=p;s=r.cumulative[i-1]+t*(r.cumulative[i]-r.cumulative[i-1]);}
  }
  return s;
}
function chooseNext(v:CityTrafficVehicle,r:CityRoad,focus?:CityPoint):Arc|undefined {
  const end=v.dir>0?r.to:r.from;
  const choices=(graph.get(end)??[]).filter(a=>a.road.id!==r.id);
  if(!choices.length)return {road:r,dir:v.dir>0?-1:1};
  const aims=choices.map(a=>{
    const at=a.dir>0?0:a.road.length,p=lanePose(a.road,at,a.dir,Math.min(v.lane,laneCount(a.road)-1));
    const cur=lanePose(r,v.dir>0?r.length:0,v.dir,v.lane);
    return {arc:a,angle:Math.abs(wrap(p.yaw-cur.yaw)),same:a.road.kind===r.kind&&a.road.name===r.name};
  }).sort((a,b)=>(a.same===b.same?a.angle-b.angle:a.same?-1:1));
  const rng=random((v.id+1)*15361+v.turns*759113+v.generation*491);
  const straight=aims.filter(a=>a.same||a.angle<.48);
  // Most vehicles continue around the ring or along a radial; varied choices
  // sometimes turn into district streets instead of looping one segment.
  const suitable=aims.filter(a=>a.angle<2.15);
  const continuation=aims.filter(a=>a.same);
  // A fast multi-lane ring is an actual through road. Only the appropriate
  // exit-side lane may occasionally branch at a junction.
  if(r.kind==="mkad"&&continuation.length){
    const exits=suitable.filter(a=>{
      if(a.same)return false;
      const right=turnAt(r,v.dir,a.arc)>0;
      return right?v.lane>=laneCount(r)-2:v.lane===0;
    });
    const edge=sampleRoad(r.id,v.dir>0?r.length:0)!.point;
    const main=exits.length&&(!focus||length(edge,focus)>CITY_TRAFFIC_RECYCLE)&&rng()<.07?exits:continuation;
    return main[Math.floor(rng()*main.length)].arc;
  }
  const pick=(rng()<.72&&straight.length?straight:suitable.length?suitable:aims);
  return pick[Math.floor(rng()*pick.length)].arc;
}
function trafficZone(yaw:number,nx:number,north:number,rx:number,rz:number){
  const f=nx*Math.sin(yaw)+north*Math.cos(yaw),side=nx*Math.cos(yaw)-north*Math.sin(yaw);
  const lever=rx*Math.cos(yaw)-rz*Math.sin(yaw);
  return Math.abs(f)>Math.abs(side)?
    {zone:f>=0?"front" as const:"rear" as const,side:Math.abs(lever)>.35?Math.sign(lever):0}:
    {zone:"side" as const,side:Math.sign(side)||1};
}
function respond(v:CityTrafficVehicle,r:ContactVelocity,closing:number){
  v.vx=clamp(r.vx,-55,55);v.vz=clamp(-r.vz,-55,55);
  v.speed=Math.hypot(v.vx,v.vz);v.rate=clamp(r.rate,-2.15,2.15);
  v.reaction=Math.max(v.reaction,clamp(.42+closing*.072,.42,2.1));v.recovering=true;v.maneuver=0;v.laneCooldown=2;v.laneSignal=0;v.stalled=0;v.brake=true;
}
function body(v:CityTrafficVehicle,px:number,pz:number){
  const [w,l]=shapes[kind(v.id)],mass=vehicleMass(kind(v.id));
  return {vx:v.vx,vz:-v.vz,rate:v.rate,mass,inertia:bodyInertia(mass,w,l),rx:px-v.x,rz:pz+v.z};
}
type SpawnCandidate={
  road:CityRoad;s:number;dir:1|-1;lane:number;p:ReturnType<typeof lanePose>;
  distance:number;along:number;heading:number;alongVelocity:number;corridor:boolean;
};
type Candidates=readonly SpawnCandidate[];
type Corridor={road:CityRoad;tx:number;tz:number};
function corridorAt(center:CityPoint):Corridor|undefined{
  const p=projectRoad(center);if(!p)return;
  const road=cityRoad(p.roadId)!;
  // Access lanes are for parking, not through traffic.
  if(road.kind==="access")return;
  return {road,tx:p.tangent.x,tz:p.tangent.z};
}
function lanePace(road:CityRoad,lane:number,personality:number,pace:number){
  const n=laneCount(road),outer=lane/Math.max(1,n-1);
  const bias=n>=3?.09*(.5-outer):0;
  return roadSpeed(road)*(pace+bias)*(personality===0&&n>=4?.98:1);
}
function findStartCandidates(center:CityPoint,minimum:number,maximum:number,incoming:boolean){
  const candidates:SpawnCandidate[]=[],corridor=corridorAt(center);
  for(const [index,r] of driveRoads.entries()){
    if(Math.hypot(Math.max(r.limits.minX-center.x,0,center.x-r.limits.maxX),Math.max(r.limits.minZ-center.z,0,center.z-r.limits.maxZ))>maximum+26)continue;
    const edge=Math.max(24,r.width*.88),n=laneCount(r);
    for(const dir of [-1,1] as const)for(let lane=0;lane<n;lane++){
      const period=incoming?24:21,phase=((index*19+lane*11+(dir>0?13:0))%period);
      for(let s=edge+phase;s<r.length-edge;s+=period){
        const p=lanePose(r,s,dir,lane),dx=p.x-center.x,dz=p.z-center.z,d=Math.hypot(dx,dz);
        if(d<minimum||d>maximum)continue;
        const tx=Math.sin(p.yaw),tz=-Math.cos(p.yaw),radial=(dx*tx+dz*tz)/d;
        // Incoming traffic must actually travel towards the scene.
        if(incoming&&radial>-.36)continue;
        candidates.push({road:r,s,dir,lane,p,distance:d,
          along:corridor?dx*corridor.tx+dz*corridor.tz:dx,
          heading:corridor?tx*corridor.tx+tz*corridor.tz:tx,
          alongVelocity:radial,corridor:!!corridor&&(r.id===corridor.road.id||
             r.name===corridor.road.name&&r.kind===corridor.road.kind)});
      }
    }
  }
  return candidates;
}
function safeSeed(c:SpawnCandidate,pace:number,id:number,vehicles:readonly CityTrafficVehicle[],player?:CityTrafficPlayer){
  const tx=Math.sin(c.p.yaw),tz=-Math.cos(c.p.yaw);
  if(player&&Math.hypot(c.p.x-player.x,c.p.z-player.z)<50)return false;
  for(const o of vehicles){
    if(!o.active||o.id===id)continue;
    const dx=o.x-c.p.x,dz=o.z-c.p.z,d=Math.hypot(dx,dz);
    if(d>90)continue;
    if(d<7.5)return false;
    const along=dx*tx+dz*tz,across=dx*(-tz)+dz*tx,lead=o.vx*tx+o.vz*tz;
    if(Math.cos(wrap(o.yaw-c.p.yaw))>.78&&Math.abs(across)<2.1){
      // Real front/rear speed and metre headway.
      const speed=lanePace(c.road,c.lane,id%4,pace);
      const closing=along>=0?Math.max(0,speed-lead):Math.max(0,lead-speed);
      if(Math.abs(along)<Math.max(23,(along>=0?speed:lead)*1.12)+7+closing*.85)return false;
    }
  }
  return true;
}

export class CityTraffic {
 readonly vehicles:CityTrafficVehicle[]=[];
 private recycleTimer=0;
 private streamRound=0;
 private entryYaw?:number;
 constructor(center:CityPoint,generationBase=0,entryYaw?:number){
   this.entryYaw=entryYaw;
   for(let i=0;i<COUNT;i++)this.vehicles.push({
     id:i,generation:generationBase,active:false,x:0,z:0,yaw:0,speed:0,brake:false,indicator:0,vx:0,vz:0,rate:0,
     reaction:0,recovering:false,roadId:"",s:0,dir:1,lane:0,desired:0,personality:i%4,turns:0,stalled:0,maneuver:0,laneCooldown:0,laneSignal:0,
   });
   const options=findStartCandidates(center,46,435,false);
   for(const v of this.vehicles)this.spawn(v,center,options,true);
 }
 private spawn(v:CityTrafficVehicle,center:CityPoint,options:Candidates,initial=false,player?:CityTrafficPlayer) {
   if(!options.length)return false;
   const rng=random((v.id+1)*12923+(v.generation+1)*517879);
   const primary=initial?v.id%5!==4:this.streamRound%5!==4;
   // Split the entry pool across the visible corridor in both directions
   // before/after focus, use every lane, and stagger longitudinal gaps.
   const direction=initial?(Math.floor(v.id/2)%2===0?1:-1):0;
   const side=initial?(v.id%2===0?1:-1):0;
   const targetDistance=initial?
      (v.id<20?62+((v.id*79)%156):225+((v.id*61)%156)):
      STREAM_NEAR+25+((v.id*61+v.generation*23)%105);
   const preferCorridor=options.some(c=>c.corridor)&&primary,alternate=options.some(c=>!c.corridor);
   const mainFocus=corridorAt(center);
   // The MKAD is the primary stream. A few initial outgoing feeder cars
   // furnish the junction; don't keep injecting batches of conflicting
   // arterial traffic into the same node. Through routes still traverse
   // the entire finite ring, and other districts keep their local road mix.
   const highwayStream=mainFocus?.road.kind==="mkad";
   const filtered=highwayStream?options.filter(c=>initial&&!primary?!c.corridor&&c.alongVelocity>.20:c.corridor):[];
   const sample=filtered.length?filtered:options;
   // Reserve one visible vehicle in the outer parallel lane, without
   // relocating the other actors or increasing the 28-vehicle pool.
   // Measured in the driver's actual heading (including reverse start).
   // This is a soft preference; normal sorted candidates and collision/
   // headway checks remain available if no safe near slot exists.
   const establishing=initial&&highwayStream&&v.id===0&&this.entryYaw!==undefined;
   const ex=Math.sin(this.entryYaw??0),ez=-Math.cos(this.entryYaw??0);
   const establishingScore=(c:SpawnCandidate)=>{
     if(!establishing)return 0;
     const dx=c.p.x-center.x,dz=c.p.z-center.z;
     const along=dx*ex+dz*ez,across=dx*-ez+dz*ex;
     const same=Math.cos(c.p.yaw-(this.entryYaw??0))>.8;
     const visible=c.corridor&&along>38&&along<86&&c.distance>=46&&c.distance<91;
     const rightVehicle=same&&across>=4.0;
     return visible&&rightVehicle?-180+Math.abs(c.distance-49)*2.:0;
   };
   const pace=[.68,.84,1,1.15][v.personality]*(.94+.12*rng());
   const laneLoads=new Map<string,number>(),flows=[0,0],fronts=[0,0],focusCorridor=corridorAt(center);
   for(const o of this.vehicles){
     if(!o.active||o===v||Math.hypot(o.x-center.x,o.z-center.z)>650)continue;
     const r=cityRoad(o.roadId);if(!r)continue;
     const key=r.name+":"+o.dir+":"+o.lane;laneLoads.set(key,(laneLoads.get(key)??0)+1);
     if(!focusCorridor||r.name!==focusCorridor.road.name)continue;
     const c=Math.sin(o.yaw)*focusCorridor.tx-Math.cos(o.yaw)*focusCorridor.tz;
     flows[c>0?0:1]++;
     const a=(o.x-center.x)*focusCorridor.tx+(o.z-center.z)*focusCorridor.tz;
     fronts[a>0?0:1]++;
   }
   const ranked=sample.map(c=>{
     const h=c.heading>0?0:1,a=c.along>0?0:1;
     const lane=laneLoads.get(c.road.name+":"+c.dir+":"+c.lane)??0;
     const mismatch=(preferCorridor&&!c.corridor?125:!preferCorridor&&c.corridor&&alternate?45:0);
     const preferredLane=kind(v.id)==="van"?laneCount(c.road)-1:
       Math.round((1-v.personality/3)*(laneCount(c.road)-1));
     const lanePenalty=Math.abs(c.lane-preferredLane)*(kind(v.id)==="van"?5:1.75);
     const score=mismatch+Math.abs(c.distance-targetDistance)*.32
       +lane*11+lanePenalty+(c.corridor?Math.abs(c.heading-direction)*12+
       Math.abs((c.along>0?1:-1)-side)*(initial?16:0)+flows[h]*4.8+fronts[a]*4.5:0)
       +(initial?0:c.alongVelocity*9)+rng()*31+establishingScore(c);
     return {c,score};
   }).sort((a,b)=>a.score-b.score);
   for(const {c} of ranked){
     if(!safeSeed(c,pace,v.id,this.vehicles,player)||!valid(v,c.p.x,c.p.z,c.p.yaw))continue;
     const speed=lanePace(c.road,c.lane,v.personality,pace)*.91;
     Object.assign(v,{generation:v.generation+1,active:true,x:c.p.x,z:c.p.z,yaw:c.p.yaw,
       speed,vx:Math.sin(c.p.yaw)*speed,vz:-Math.cos(c.p.yaw)*speed,rate:0,reaction:0,recovering:false,brake:false,indicator:0,
       roadId:c.road.id,s:c.s,dir:c.dir,lane:c.lane,desired:pace,next:undefined,turns:0,stalled:0,maneuver:0,laneCooldown:0,laneSignal:0});
     return true;
   }
   return false;
 }
 /** A car trapped at a junction edge may steer/reverse very slowly to the
  * closest valid lane. All candidates are swept real metre steps; no reset
  * of its visible position, generation, or damage. */
 private freeManeuver(v:CityTrafficVehicle,dt:number){
   const p=projectRoad(v);if(!p)return false;
   const road=cityRoad(p.roadId)!;
   if(road.kind==="access")return false;
   if(v.maneuver<=0){
     const yaw=heading(p.tangent.x,p.tangent.z),dir:1|-1=Math.abs(wrap(yaw-v.yaw))<Math.PI/2?1:-1;
     v.roadId=road.id;v.dir=dir;v.s=p.offset;v.next=undefined;v.lane=0;
     v.maneuver=1.8;
   }
   v.maneuver=Math.max(0,v.maneuver-dt);
   const active=cityRoad(v.roadId)!;
   v.s=nearProjection(v,active);
   const lanes=Array.from({length:laneCount(active)},(_,i)=>({i,p:lanePose(active,v.s,v.dir,i)})).sort((a,b)=>length(a.p,v)-length(b.p,v));
   const near=lanes[0];
   v.lane=near.i;
   const progress=clamp(v.s+v.dir*6,0,active.length);
   const destination=length(near.p,v)>1.1?near.p:lanePose(active,progress,v.dir,v.lane);
   const aim=heading(destination.x-v.x,destination.z-v.z);
   const reverse=Math.abs(wrap(aim-v.yaw))>Math.PI*.48,dir=reverse?-1:1;
   const wanting=wrap(aim+(reverse?Math.PI:0)-v.yaw),initialYaw=v.yaw;
   const steer=clamp(wanting,-1.25,1.25)*dt;
   let best:{x:number;z:number;yaw:number;score:number}|undefined;
   for(const turn of [steer,steer*.5,0,-steer*.6])for(const velocity of [dir*1.7,dir*.75,0,-dir*.75]){
     const y=wrap(initialYaw+turn),x=v.x+Math.sin(y)*velocity*dt,z=v.z-Math.cos(y)*velocity*dt;
     if(!valid(v,x,z,y))continue;
     const score=length(v,destination)-length({x,z},destination)
       + .06*(Math.abs(wanting)-Math.abs(wrap(aim+(reverse?Math.PI:0)-y))) + (velocity*dir>0?.0005:0);
     if(!best||score>best.score)best={x,z,yaw:y,score};
   }
   if(best){
     v.vx=(best.x-v.x)/dt;v.vz=(best.z-v.z)/dt;v.rate=wrap(best.yaw-v.yaw)/dt;
     v.x=best.x;v.z=best.z;v.yaw=best.yaw;
   }else v.vx=v.vz=v.rate=0;
   v.speed=Math.hypot(v.vx,v.vz);v.brake=true;v.indicator=0;
   if(length(near.p,v)<.6&&Math.abs(wrap(near.p.yaw-v.yaw))<.18){v.maneuver=0;v.stalled=0;}
   else if(v.maneuver===0)v.stalled=.29;
   return true;
 }
 private motion(v:CityTrafficVehicle,player:CityTrafficPlayer,focus:CityPoint,dt:number){
   const r=cityRoad(v.roadId);if(!r)return;
   v.laneCooldown=Math.max(0,v.laneCooldown-dt);
   if(v.reaction<=0&&(v.stalled>.26||v.maneuver>0)&&this.freeManeuver(v,dt))return;
   v.s=nearProjection(v,r);
   const remaining=v.dir>0?r.length-v.s:v.s;
   if(remaining<65&&!v.next)v.next=chooseNext(v,r,focus);
   const endpoint=sampleRoad(r.id,v.dir>0?r.length:0)!.point;
   const turning=!!v.next&&Math.abs(turnAt(r,v.dir,v.next))>.38;
   if(remaining<3.1&&v.next&&(!turning||length(v,endpoint)<6)){
     v.roadId=v.next.road.id;v.dir=v.next.dir;v.s=v.dir>0?0:v.next.road.length;
     v.lane=turning?0:Math.min(v.lane,laneCount(v.next.road)-1);v.next=undefined;v.turns++;v.laneSignal=0;
   }
   const road=cityRoad(v.roadId)!;
   const remain=v.dir>0?road.length-v.s:v.s;
   if(remain<65&&!v.next)v.next=chooseNext(v,road,focus);
   const tangent=lanePose(road,v.s,v.dir,v.lane);
   if(v.laneSignal&&length(tangent,v)<.42&&Math.abs(wrap(tangent.yaw-v.yaw))<.075)v.laneSignal=0;
   let blockedRecovery=false;
   if(v.recovering&&v.reaction<=0){
     const forward={x:Math.sin(tangent.yaw),z:-Math.cos(tangent.yaw)},right={x:-forward.z,z:forward.x};
     const lanes=Array.from({length:laneCount(road)},(_,i)=>({i,p:lanePose(road,v.s,v.dir,i)})).sort((a,b)=>length(a.p,v)-length(b.p,v));
     const choice=lanes.find(({p})=>[...this.vehicles,player].every(o=>{
       if(o===v || ("active" in o&&!o.active))return true;
       const dx=o.x-v.x,dz=o.z-v.z,along=dx*forward.x+dz*forward.z,across=dx*right.x+dz*right.z;
       const dest=(p.x-v.x)*right.x+(p.z-v.z)*right.z;
       if(Math.abs(along)>11+v.speed*.30)return true;
       return across<Math.min(0,dest)-2.1||across>Math.max(0,dest)+2.1;
     }));
     if(choice){v.lane=choice.i;if(length(choice.p,v)<.32&&Math.abs(wrap(choice.p.yaw-v.yaw))<.10)v.recovering=false;}
     else blockedRecovery=true;
   }
   const look=clamp(7+v.speed*.33,8,20),targetS=clamp(v.s+look*v.dir,0,road.length);
   let target=lanePose(road,targetS,v.dir,v.lane);
   if(blockedRecovery)target={x:v.x+Math.sin(tangent.yaw)*8,z:v.z-Math.cos(tangent.yaw)*8,yaw:tangent.yaw};
   const next=v.next;
   if(next&&!blockedRecovery){
     const turn=Math.abs(turnAt(road,v.dir,next))>.38,endpoint=sampleRoad(road.id,v.dir>0?road.length:0)!.point;
     if(turn&&remain<30&&length(v,endpoint)>=5){
       // Pass through the shared intersection before selecting the new lane.
       // Otherwise direct pure pursuit cuts across an unpaved inside corner.
       target={...endpoint,yaw:heading(endpoint.x-v.x,endpoint.z-v.z)};
     }else if(remain<look){
       const into=look-remain+3;
       target=lanePose(next.road,next.dir>0?Math.min(into,next.road.length):Math.max(0,next.road.length-into),next.dir,turn?0:Math.min(v.lane,laneCount(next.road)-1));
     }
   }
   const tx=Math.sin(v.yaw),tz=-Math.cos(v.yaw);
   const aim=heading(target.x-v.x,target.z-v.z),error=wrap(aim-v.yaw);
   let desired=blockedRecovery?2.0:lanePace(road,v.lane,v.personality,v.desired);
   if(next&&remain<55){
     const end=lanePose(road,v.dir>0?road.length:0,v.dir,v.lane);
     const begin=lanePose(next.road,next.dir>0?0:next.road.length,next.dir,Math.min(v.lane,laneCount(next.road)-1));
     const turn=wrap(begin.yaw-end.yaw);
     if(Math.abs(turn)>.38){
       desired=Math.min(desired,7+remain*.20);
       v.indicator=turn>0?1:-1;
     }else v.indicator=0;
   }else v.indicator=0;
   // Anticipatory following: stopping distance is set by metres and the
   // actual closing speed. Brake before a stopped car rather than relying
   // on a two-second gap formula that reacts too late at MKAD speeds.
   const obstacles=[...this.vehicles.filter(o=>o.active&&o!==v),{...player,speed:Math.hypot(player.vx,player.vz),id:-1}];
   let leadBlock:number|undefined,leadGap=Infinity,emergency=0;
   const laneTX=Math.sin(tangent.yaw),laneTZ=-Math.cos(tangent.yaw);
   const targetDelta=(tangent.x-v.x)*(-laneTZ)+(tangent.z-v.z)*laneTX;
   const lookFar=Math.max(78,36+v.speed*v.speed/6.5),turns=next&&Math.abs(turnAt(road,v.dir,next))>.38;
   for(const o of obstacles){
     const dx=o.x-v.x,dz=o.z-v.z;if(Math.abs(dx)>lookFar||Math.abs(dz)>lookFar)continue;
     const advance=dx*laneTX+dz*laneTZ,lateral=dx*(-laneTZ)+dz*laneTX;
     const movingAcross=v.laneSignal!==0;
     const relevant=movingAcross?lateral>=Math.min(0,targetDelta)-2.15&&lateral<=Math.max(0,targetDelta)+2.15:Math.abs(lateral)<2.15;
     if(advance>0&&advance<lookFar&&relevant){
       const lead=Math.max(0,o.vx*laneTX+o.vz*laneTZ),headway=1.15+(3-v.personality)*.14;
       const gap=Math.max(0,advance-6.1),closing=Math.max(0,v.speed-lead);
       const brakingLimit=Math.max(0,Math.sqrt(lead*lead+2*3.3*gap)-closing*.09);
       if(closing>2)emergency=Math.min(emergency,-Math.min(10.2,closing*closing/(2*Math.max(1,gap))));
       const following=lead+Math.max(0,gap-lead*headway)/headway;
       const limit=Math.max(0,Math.min(brakingLimit,following,lead+gap*.68));
       if(limit<desired){desired=limit;if(closing>1.5||lead+5<lanePace(road,v.lane,v.personality,v.desired)){leadBlock=o.id;leadGap=advance;}}
     }
     // Opposite carriageways of the same ring never yield to each other.
     // Only cars genuinely crossing a different road at a junction defer.
     const crossing="roadId" in o&&o.roadId!==road.id&&cityRoad(o.roadId)?.name!==road.name;
     if(crossing&&turns&&remain<32&&Math.hypot(dx,dz)<14&&advance>-.8&&advance<14&&Math.abs(wrap(o.yaw-v.yaw))>.63)
       desired=Math.min(desired,Math.max(0,(Math.hypot(dx,dz)-8)*1.0));
   }
   // A turning car yields before the shoulder of a wide destination road.
   if(next&&remain<Math.max(115,next.road.width+64)&&turns){
     const end=sampleRoad(road.id,v.dir>0?road.length:0)!.point;
     const stopLine=next.road.width*.5+8,entryTime=Math.max(0,remain-stopLine)/Math.max(3,v.speed);
     const conflict=obstacles.some(o=>{
       if(!("roadId" in o)||o.roadId===road.id||cityRoad(o.roadId)?.name===road.name)return false;
       const dx=end.x-o.x,dz=end.z-o.z,d=Math.hypot(dx,dz),speed=Math.hypot(o.vx,o.vz);
       if(d>Math.max(45,speed*8.0))return false;
       const toward=(o.vx*dx+o.vz*dz)/Math.max(1,d);
       return d<next.road.width*.75+8||toward>1&&d/toward<entryTime+6.6;
     });
     if(conflict&&remain>next.road.width*.5+1)desired=Math.min(desired,Math.sqrt(Math.max(0,2*1.9*(remain-stopLine))));

   }
   // Pass only on a safe adjacent MKAD lane. Existing swept steering moves
   // the car smoothly; never snap to a lane center or overtake near a turn.
   if(road.kind==="mkad"&&leadBlock!==undefined&&leadGap<Math.max(100,v.speed*3.6)&&
     !v.recovering&&!v.laneSignal&&v.reaction<=0&&!v.laneCooldown&&remain>112&&Math.abs(error)<.18){
     const choices=[v.lane-1,v.lane+1].filter(l=>l>=0&&l<laneCount(road));
     for(const lane of choices){
       const dest=lanePose(road,v.s,v.dir,lane),delta=(dest.x-v.x)*(-laneTZ)+(dest.z-v.z)*laneTX;
       const safe=obstacles.every(o=>{
         const dx=o.x-v.x,dz=o.z-v.z,a=dx*laneTX+dz*laneTZ,c=dx*(-laneTZ)+dz*laneTX,otherSpeed=Math.max(0,o.vx*laneTX+o.vz*laneTZ);
         const frontGap=Math.max(34,v.speed*2.2+Math.max(0,v.speed-otherSpeed)*1.5);
         const rearGap=Math.max(32,otherSpeed*2.0+Math.max(0,otherSpeed-v.speed)*1.4);
         return Math.abs(c-delta)>2.45||a>frontGap||a<-rearGap;
       });
       if(!safe)continue;
       v.laneSignal=lane>v.lane?1:-1;v.lane=lane;v.laneCooldown=4+v.personality*.6;break;
     }
   }
   if(v.laneSignal&&v.reaction<=0)v.indicator=v.laneSignal;
   // Keep impacts as real world velocity for a measured interval, then let
   // the tyres and AI regain the route. No set-position to a lane centre.
   const prevX=v.x,prevZ=v.z,prevYaw=v.yaw;
   let speed=Math.hypot(v.vx,v.vz);
   if(v.reaction>0){
     v.reaction=Math.max(0,v.reaction-dt);v.brake=true;v.indicator=0;
     const along=v.vx*tx+v.vz*tz,lateral=v.vx*(-tz)+v.vz*tx;
     const f=Math.max(0,along-1.25*dt),cross=lateral*Math.exp(-dt*1.65);
     v.vx=tx*f-tz*cross;v.vz=tz*f+tx*cross;
     v.rate*=Math.exp(-dt*2.55);
   }else{
     if(Math.abs(error)>.8)desired=Math.min(desired,4.5+Math.abs(Math.cos(error))*3);
     const accel=Math.min(clamp((desired-speed)*1.65,-7.0,1.55+v.personality*.42),emergency<-.6?emergency:Infinity);
     speed=Math.max(0,speed+accel*dt);
     v.brake=accel<-.7;
     // Bounded curvature; high-speed bends should not spin the car in place.
     const wanted=clamp(error*2.9,-Math.min(1.55,9/Math.max(5,speed)),Math.min(1.55,9/Math.max(5,speed)));
     v.rate+=(wanted-v.rate)*(1-Math.exp(-dt*8));
     const yaw=v.yaw+v.rate*dt;
     const blend=1-Math.exp(-dt*6.5);
     v.vx+=(Math.sin(yaw)*speed-v.vx)*blend;v.vz+=(-Math.cos(yaw)*speed-v.vz)*blend;
   }
   const nextYaw=wrap(v.yaw+v.rate*dt),x=v.x+v.vx*dt,z=v.z+v.vz*dt;
   if(valid(v,x,z,nextYaw)){v.x=x;v.z=z;v.yaw=nextYaw;v.stalled=0;}
   else{
     // Constrain the swept body in the road union. Only roll back the small
     // attempted tick, never teleport to graph geometry or another lane.
     let lo=0,hi=1;
     for(let i=0;i<8;i++){
       const k=(lo+hi)/2;
       if(valid(v,prevX+(x-prevX)*k,prevZ+(z-prevZ)*k,prevYaw+wrap(nextYaw-prevYaw)*k))lo=k;else hi=k;
     }
     v.x=prevX+(x-prevX)*lo;v.z=prevZ+(z-prevZ)*lo;
     v.yaw=wrap(prevYaw+wrap(nextYaw-prevYaw)*lo);
     v.vx*=.48;v.vz*=.48;v.rate*=.60;v.brake=true;v.stalled+=dt;
     // Allow steering at a standstill near the edge without moving off road.
     if(v.reaction<=0&&Math.abs(error)>.05){
       const steer=wrap(v.yaw+clamp(error,-1.0,1.0)*dt*1.7);
       if(valid(v,v.x,v.z,steer))v.yaw=steer;
     }
   }
   v.speed=Math.hypot(v.vx,v.vz);
 }
 private npcContacts(a:CityTrafficVehicle,b:CityTrafficVehicle){
   if(!a.active||!b.active||Math.abs(a.x-b.x)>6||Math.abs(a.z-b.z)>6)return;
   const c=carContact(kind(a.id),a.x,-a.z,a.yaw,kind(b.id),b.x,-b.z,b.yaw);if(!c)return;
   const A=body(a,c.px,c.pz),B=body(b,c.px,c.pz),r=contactImpulse(A,B,c.nx,c.nz);
   if(r){respond(a,r.a,r.closing);respond(b,r.b,r.closing);}
   const push=c.depth+.003,share=B.mass/(A.mass+B.mass);
   const applied=nudge(a,-c.nx*push*share,c.nz*push*share)*push*share;
   const rest=push-applied,done=nudge(b,c.nx*rest,-c.nz*rest)*rest;
   if(done+applied<push-.001)nudge(a,-c.nx*(push-done-applied),c.nz*(push-done-applied));
 }
 private playerContact(player:CityTrafficPlayer,v:CityTrafficVehicle):CityTrafficImpact|undefined{
   if(!v.active||Math.abs(player.x-v.x)>6||Math.abs(player.z-v.z)>6)return;
   const c=carContact(player.shape,player.x,-player.z,player.yaw,kind(v.id),v.x,-v.z,v.yaw);if(!c)return;
   const [w,l]=dim(player.shape);
   const A={vx:player.parked?0:player.vx,vz:player.parked?0:-player.vz,rate:player.parked?0:player.rate,
     mass:player.parked?Infinity:player.mass,inertia:player.parked?Infinity:bodyInertia(player.mass,w,l),rx:c.px-player.x,rz:c.pz+player.z};
   const B=body(v,c.px,c.pz),r=contactImpulse(A,B,c.nx,c.nz);
   if(r){
     if(!player.parked){player.vx=r.a.vx;player.vz=-r.a.vz;player.rate=clamp(r.a.rate,-3.2,3.2);}
     respond(v,r.b,r.closing);
   }
   const {nx,nz}=c,push=c.depth+.003,share=player.parked?0:B.mass/(A.mass+B.mass);
   function movePlayer(d:number){
     if(!d||player.parked)return 0;
     const x=player.x,z=player.z;
     if(player.valid(x-nx*d,z+nz*d,player.yaw)){player.x-=nx*d;player.z+=nz*d;return d;}
     let lo=0,hi=1;
     for(let k=0;k<9;k++){const t=(lo+hi)/2;if(player.valid(x-nx*d*t,z+nz*d*t,player.yaw))lo=t;else hi=t;}
     player.x=x-nx*d*lo;player.z=z+nz*d*lo;return d*lo;
   }
   const done=movePlayer(push*share),rest=push-done,other=nudge(v,c.nx*rest,-c.nz*rest)*rest;
   if(done+other<push-.001)movePlayer(push-done-other);
   if(!r||player.parked)return;
   const own=trafficZone(player.yaw,c.nx,c.nz,A.rx,A.rz),npc=trafficZone(v.yaw,-c.nx,-c.nz,B.rx,B.rz);
   return {trafficIndex:v.id,severityClosing:r.severityClosing,nx:c.nx,north:c.nz,playerSide:own.side,trafficZone:npc.zone,trafficSide:npc.side};
 }
 step(dt:number,player:CityTrafficPlayer,focus:CityPoint=player):CityTrafficImpact[]{
   if(!Number.isFinite(dt)||dt<=0)return [];
   const impacts:CityTrafficImpact[]=[];
   for(const v of this.vehicles)if(v.active)this.motion(v,player,focus,dt);
   for(const v of this.vehicles){const hit=this.playerContact(player,v);if(hit)impacts.push(hit);}
   for(let i=0;i<this.vehicles.length;i++)for(let j=i+1;j<this.vehicles.length;j++)this.npcContacts(this.vehicles[i],this.vehicles[j]);
   // Prioritize an unseen departing actor instead of a useful inbound
   // vehicle. New candidates are installed outside the same safe halo.
   this.recycleTimer-=dt;
   if(this.recycleTimer<=0){
     this.recycleTimer=.23;
     const safe=this.vehicles.map(v=>{
       const dx=v.x-focus.x,dz=v.z-focus.z,d=Math.hypot(dx,dz);
       const outbound=d>1?(v.vx*dx+v.vz*dz)/d:0;
       const farPlayer=Math.hypot(v.x-player.x,v.z-player.z)>55;
       const allowed=!v.active||d>CITY_TRAFFIC_RECYCLE&&farPlayer&&
         (outbound>3||d>STREAM_FAR+55||v.reaction>0&&d>STREAM_FAR);
       return {v,d,allowed,score:(!v.active?1e6:0)+d+Math.max(0,outbound)*7};
     }).filter(o=>o.allowed).sort((a,b)=>b.score-a.score);
     if(safe.length){
       const candidates=findStartCandidates(focus,STREAM_NEAR,STREAM_FAR,true);
       for(const entry of safe.slice(0,3)){
         if(this.spawn(entry.v,focus,candidates,false,player)){this.streamRound++;break;}
       }
     }
   }
   return impacts;
 }
}

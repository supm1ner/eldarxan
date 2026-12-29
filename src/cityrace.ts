/**
 * Actual finite-city free-drive simulation. The existing endless highway
 * Race remains the default mode and keeps its relative traffic coordinates.
 * Here X is absolute east, distance is absolute northing (-Three.js Z).
 * With a scrolled renderer: sceneZ = absoluteZ + race.distance.
 */
import { Race, type CollisionBounds } from "./race.ts";
import { clamp } from "./vehicle.ts";
import { CityTraffic, type CityTrafficVehicle, type CityTrafficPlayer } from "./citytraffic.ts";
import {
  CITY_MAP, type CityPoint, type Landmark, cityRoad, sampleRoad, projectRoad,
  footprintInside, cityCollisionClearance, parkedClearance, navigateToLandmark,
} from "./citymap.ts";
export type CityDeparture="mkad"|"univermag"|"rassvet-office";
/** Public departure choices use the graph's ordinary lane pose and solver.
 * The retail destination starts stationary on the clear central access lane:
 * 14 m before the lot's centre, looking along the frontage rather than at
 * the back of a parked car or into any occupied parking stall. */
export function cityDepartureRun(choice:CityDeparture="mkad", gridSlot=0) {
  const approach=choice!=="mkad"?cityRoad("parking-"+choice):undefined;
  const slot=Number.isInteger(gridSlot)&&gridSlot>0?Math.min(31,gridSlot):0;
  // Offset along the actual lane, not sideways through barriers. Parking
  // approaches have about 100 usable metres; the broad MKAD grid fits all 32.
  return new CityRace(approach?{roadId:approach.id,offset:approach.length-14-(slot%14)*7,traffic:true}:
    slot?{offset:100+slot*7,traffic:true}:{traffic:true});
}
type Pose={x:number;distance:number;yaw:number};
type Start=Readonly<{roadId?:string; offset?:number; reverse?:boolean; traffic?:boolean}>;
const angleDelta=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const position=(x:number,z:number)=>({x,z});
const clearance=.025;
const maxTick=1/120;

export class CityRace extends Race {
  readonly mode="city" as const;
  /** Actual distance driven, not an absolute map coordinate. */
  travelled=0;
  /** Highway-relative traffic never drives this finite city. */
  traffic:Race["traffic"]=[];
  private start:Start;
  private fleet?:CityTraffic;
  private trafficEpoch=0;
  private trafficFocus?:CityPoint;
  setTrafficFocus(point:CityPoint|null){this.trafficFocus=point&&Number.isFinite(point.x)&&Number.isFinite(point.z)?{...point}:undefined;}
  /** Graph-driven absolute world-space pool; empty for isolated route tests. */
  get cityTraffic():CityTrafficVehicle[]{return this.fleet?.vehicles??[];}
  private setup:{id:string;bounds?:CollisionBounds}={id:"bmw"};

  constructor(start:Start={}) {
    super();
    this.start=Object.freeze({...start});
    this.spawn();
    if(start.traffic===true)this.fleet=new CityTraffic(this.worldPoint,this.trafficEpoch,this.yaw);
  }
  get worldPoint():CityPoint { return { x:this.x,z:-this.distance }; }
  private spawn(){
    const road=cityRoad(this.start.roadId??"mkad:0")??cityRoad("mkad:0")!;
    const offset=Number.isFinite(this.start.offset)?this.start.offset!:
      Math.min(100,road.length*.4);
    const sample=sampleRoad(road.id,offset)!;
    const sign=this.start.reverse?-1:1;
    const tx=sample.tangent.x*sign,tz=sample.tangent.z*sign;
    // Spawn on the right half of the carriageway, away from its barrier.
    const laneOffset=Math.min(5,road.width*.18);
    this.x=sample.point.x-tz*laneOffset;
    this.distance=-(sample.point.z+tx*laneOffset);
    this.yaw=Math.atan2(tx,-tz);
    this.assistHeading=this.yaw;
    this.speed=this.lateral=this.rate=0;
    this.parking=false;
    this.roadAssist=true;
    if(!this.validPose(this.pose())){
      this.x=sample.point.x;this.distance=-sample.point.z;
    }
  }
  override setCarModel(id:string,bounds?:CollisionBounds) {
    super.setCarModel(id,bounds);
    this.setup={id,bounds:bounds?{...bounds}:undefined};
  }
  override reset(_parking=false) {
    const fresh=new CityRace(this.start);
    fresh.trafficEpoch=this.trafficEpoch+1024;
    if(fresh.fleet)fresh.fleet=new CityTraffic(fresh.worldPoint,fresh.trafficEpoch,fresh.yaw);
    fresh.setTuning(this.tuning);
    fresh.setCarModel(this.setup.id,this.setup.bounds);
    Object.assign(this,fresh);
  }
  private pose():Pose {return {x:this.x,distance:this.distance,yaw:this.yaw};}
  private polygon(p:Pose):CityPoint[] {
    return this.collisionHull(p.x,p.distance,p.yaw).map(([x,north])=>position(x,-north));
  }
  private validPose(p:Pose){return footprintInside(this.polygon(p),clearance);}
  get isOnRoad(){return this.validPose(this.pose());}
  nearbyLandmark(radius=75):Landmark|undefined {
    if(!Number.isFinite(radius)||radius<0)return undefined;
    let best:Landmark|undefined,distance=radius;
    for(const poi of CITY_MAP.landmarks){
      const d=Math.hypot(poi.parking.center.x-this.x,poi.parking.center.z+this.distance);
      if(d<=distance){distance=d;best=poi;}
    }
    return best;
  }
  /** A car has arrived only while inside the real access lot at low speed. */
  arrivedLandmark():Landmark|undefined {
    if(this.magnitude>1.4)return undefined;
    return this.parkingLot();
  }
  private parkingLot():Landmark|undefined {
    return CITY_MAP.landmarks.find(p=>{
      const dx=this.x-p.parking.center.x,dz=-this.distance-p.parking.center.z;
      const a=dx*p.parking.direction.x+dz*p.parking.direction.z;
      const b=-dx*p.parking.direction.z+dz*p.parking.direction.x;
      return Math.abs(a)<=p.parking.halfLength&&Math.abs(b)<=p.parking.halfWidth;
    });
  }
  routeTo(id:string){return navigateToLandmark(this.worldPoint,id);}

  override step(dt:number,keys:Set<string>) {
    if(!(dt>0)||!Number.isFinite(dt))return;
    let left=Math.min(dt,.25);
    while(left>1e-8){const tick=Math.min(maxTick,left);this.cityTick(tick,keys);left-=tick;}
  }
  override stepParkedTraffic(dt:number) {
    if(this.fleet&&Number.isFinite(dt)&&dt>0){
      let t=Math.min(dt,.05);while(t>1e-8){const step=Math.min(t,maxTick);this.trafficTick(step,true);t-=step;}
    }
  }
  private trafficTick(dt:number,parked:boolean){
    if(!this.fleet)return;
    const body:CityTrafficPlayer={x:this.x,z:-this.distance,yaw:this.yaw,vx:this.vx,vz:-this.forward,
      rate:this.rate,mass:this.contactMass,shape:this.contactShape,parked,
      valid:(x,z,yaw)=>this.validPose({x,distance:-z,yaw})};
    for(const event of this.fleet.step(dt,body,parked?this.trafficFocus??body:body)){
      const own=this.collisionZone(event.nx,event.north);
      this.hit("Столкновение · город",event.severityClosing,event.playerSide,own.zone,
        event.trafficIndex,event.trafficZone,event.trafficSide,"city:npc:"+event.trafficIndex);
    }
    if(!parked){
      this.x=body.x;this.distance=-body.z;
      this.speed=body.vx*Math.sin(this.yaw)-body.vz*Math.cos(this.yaw);
      this.lateral=body.vx*Math.cos(this.yaw)+body.vz*Math.sin(this.yaw);this.rate=body.rate;
    }
  }

  private cityTick(dt:number,keys:Set<string>) {
    this.tickRace(dt);
    const before=this.pose();
    const projection=projectRoad(this.worldPoint);
    if(projection){
      const road=cityRoad(projection.roadId)!;
      const tangent=Math.atan2(projection.tangent.x,-projection.tangent.z);
      const target=Math.abs(angleDelta(tangent,this.yaw))<Math.PI/2?tangent:tangent+Math.PI;
      const change=angleDelta(target,this.assistHeading);
      this.assistHeading+=change*(1-Math.exp(-dt*7));
      // Near any intersection, driveway or parking lot the driver chooses a
      // turn without the highway assist trying to hold an incoming lane.
      const junction=Math.min(projection.offset,road.length-projection.offset)<34;
      this.roadAssist=road.kind!=="access"&&!junction&&!this.parkingLot()
        && Math.abs(angleDelta(target,this.yaw))<1.25;
    } else this.roadAssist=false;

    this.drive(dt,keys);
    const after=this.pose();
    const constrained=!this.validPose(after);
    if(constrained)this.resolveBoundary(before,after,projection?.roadId);
    this.trafficTick(dt,false);
    const travelled=Math.hypot(this.x-before.x,this.distance-before.distance);
    this.travelled+=travelled;
    // Drift is body-forward in city coordinates, not map northward velocity.
    this.scoreDrift(dt,this.speed,travelled,constrained||!!this.parkingLot());
  }
  private resolveBoundary(before:Pose,after:Pose,roadId?:string){
    const corners=this.polygon(after),samples:CityPoint[]=[];
    for(let i=0;i<corners.length;i++){
      const a=corners[i],b=corners[(i+1)%corners.length];
      samples.push(a,position((a.x+b.x)/2,(a.z+b.z)/2));
    }
    // Find the deepest point outside the actual union of paved corridors,
    // including the road's curve and widened connected parking polygons.
    let worst=samples[0],smallest=Infinity;
    for(const p of samples){
      const c=cityCollisionClearance(p);
      if(c<smallest){smallest=c;worst=p;}
    }
    const h=.18;
    let nx=cityCollisionClearance(position(worst.x+h,worst.z))-cityCollisionClearance(position(worst.x-h,worst.z));
    let mapZ=cityCollisionClearance(position(worst.x,worst.z+h))-cityCollisionClearance(position(worst.x,worst.z-h));
    let mag=Math.hypot(nx,mapZ);
    if(mag<1e-5){
      const nearest=projectRoad(worst);
      nx=nearest?nearest.point.x-worst.x:before.x-after.x;
      mapZ=nearest?nearest.point.z-worst.z:after.distance-before.distance;
      mag=Math.hypot(nx,mapZ);
    }
    if(mag>1e-8){nx/=mag;mapZ/=mag;}
    else {nx=0;mapZ=0;}
    const nz=-mapZ; // Race uses north-positive longitudinal normals
    const xarm=worst.x-after.x,zarm=worst.z+after.distance;
    const closing=-((this.vx-this.rate*zarm)*nx+(-this.forward+this.rate*xarm)*mapZ);
    const contact=this.collisionZone(-nx,-nz);

    // Continuous rollback only within the current physics tick, never snap
    // to another road segment or teleport across a block/intersection.
    if(this.validPose(before)){
      let lo=0,hi=1;
      const lerp=(t:number):Pose=>({x:before.x+(after.x-before.x)*t,
        distance:before.distance+(after.distance-before.distance)*t,
        yaw:before.yaw+angleDelta(after.yaw,before.yaw)*t});
      for(let i=0;i<11;i++){
        const mid=(lo+hi)/2;
        if(this.validPose(lerp(mid)))lo=mid;else hi=mid;
      }
      const safe=lerp(lo);this.x=safe.x;this.distance=safe.distance;this.yaw=safe.yaw;
    } else {
      // External setup may start outside the road (for example changing
      // dimensions while parked). Stop without an unrequested teleport.
      this.x=before.x;this.distance=before.distance;this.yaw=before.yaw;
      this.speed=this.lateral=this.rate=0;
    }
    const parked=parkedClearance(worst)<.18;
    this.hit(parked?"Припаркованный автомобиль":"Граница дороги",closing,contact.side,contact.zone,undefined,undefined,undefined,
      (parked?"city-parking:":"city-boundary:")+(roadId??"outside"));
    this.rebound(nx,nz);
    this.rate*=.45;
  }
}

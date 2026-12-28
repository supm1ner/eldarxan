// Black-box game QA: uses ordinary key sets, not pose assignments, teleport,
// or a player-facing autopilot. Runs against unobstructed CityRace geometry.
import {test} from "node:test";
import assert from "node:assert/strict";
import {CityRace} from "../src/cityrace.ts";

const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function runRoute(id){
  let r=new CityRace({traffic:false}),route=r.routeTo(id);
  assert.ok(route);
  const a=route.points[0], b=route.points[1];
  const direction=Math.atan2(b.x-a.x,-(b.z-a.z));
  // Pick the initial direction at the mode's spawn, not a pose change in play.
  if(Math.abs(wrap(direction-r.yaw))>Math.PI/2){
    r=new CityRace({reverse:true,traffic:false});route=r.routeTo(id);
  }
  const pts=route.points, lengths=[0];
  for(let i=1;i<pts.length;i++)lengths.push(lengths[i-1]+dist(pts[i],pts[i-1]));
  let cursor=0,progress=0,hits=0,elapsed=0,stale=0,maxStep=0,maxOff=0,arrived=false;
  function pointAt(d){
    d=clamp(d,0,lengths.at(-1));
    let lo=0,hi=lengths.length-1;
    while(hi-lo>1){
      const m=(lo+hi)>>1;if(lengths[m]<=d)lo=m;else hi=m;
    }
    const t=(d-lengths[lo])/Math.max(.0001,lengths[hi]-lengths[lo]);
    return {x:pts[lo].x+(pts[hi].x-pts[lo].x)*t,z:pts[lo].z+(pts[hi].z-pts[lo].z)*t};
  }
  while(elapsed<Math.max(180,route.distance/5+100)){
    const p=r.worldPoint;
    let nearest=Infinity,best=progress,bestIndex=cursor;
    for(let i=Math.max(0,cursor-2);i<Math.min(pts.length-1,cursor+8);i++){
      const a=pts[i],b=pts[i+1],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
      const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/l,0,1);
      const d=dist(p,{x:a.x+t*dx,z:a.z+t*dz});
      if(d<nearest){nearest=d;best=lengths[i]+t*Math.sqrt(l);bestIndex=i;}
    }
    maxOff=Math.max(maxOff,nearest);
    if(best>progress+.005){progress=best;cursor=bestIndex;stale=0;}else stale+=.05;
    if(r.arrivedLandmark()?.id===id&&r.magnitude<.55){arrived=true;break;}
    if(stale>24)break;
    const remaining=route.distance-progress,lookahead=clamp(4+r.magnitude*.46,6,17);
    const target=pointAt(progress+lookahead);
    const error=wrap(Math.atan2(target.x-r.x,-(target.z-p.z))-r.yaw);
    let curvature=0;
    for(let ahead=5;ahead<=55;ahead+=5){
      const start=pointAt(progress+ahead-5),mid=pointAt(progress+ahead),end=pointAt(progress+ahead+8);
      const e=wrap(Math.atan2(mid.x-start.x,-(mid.z-start.z))-Math.atan2(end.x-mid.x,-(end.z-mid.z)));
      if(Math.abs(e)>.30)curvature=Math.max(curvature,1-ahead/60);
    }
    const desired=Math.min(24,24-17*curvature,Math.abs(error)>.60?8:Math.abs(error)>.30?13:25,
      Math.sqrt(Math.max(0,remaining*3.6)));
    const keys=new Set();
    if(error>.038)keys.add("KeyD");if(error<-.038)keys.add("KeyA");
    if(r.speed<desired-.45)keys.add("KeyW");if(r.speed>desired+.55)keys.add("KeyS");
    for(let j=0;j<6;j++){
      const before=r.worldPoint;r.step(1/120,keys);
      maxStep=Math.max(maxStep,dist(before,r.worldPoint));
      hits+=r.drainEvents().filter(e=>e.type==="impact").length;
      assert.ok(r.isOnRoad,"vehicle leaves paved surface");
    }
    elapsed+=.05;
  }
  return {id,arrived,elapsed,route:route.distance,travelled:r.travelled,progress,hits,maxStep,maxOff,
    point:r.worldPoint,speed:r.speed,actualPoi:r.arrivedLandmark()?.id};
}

for(const id of ["coffee-north","coffee-west","coffee-south","univermag"]){
  test("drive continuous real route from MKAD to "+id,()=>{
    const result=runRoute(id);
    console.log(JSON.stringify(result));
    assert.ok(result.arrived,JSON.stringify(result));
    assert.equal(result.actualPoi,id);
    assert.ok(result.travelled>result.route*.90&&result.travelled<result.route*1.15+40);
    assert.ok(result.maxStep<.35);
    assert.equal(result.hits,0);
  });
}

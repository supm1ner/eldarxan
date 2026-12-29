// Competitive runs live on ordinary drivable roads; no change of map or car.
import {cityRoad,sampleRoad} from "./citymap.ts";
export type P={x:number;z:number};
export type Pose=P&{yaw:number;speed:number};
export type Course={id:string;name:string;sector:string;road:string|null;at:number;length:number;width:number;marks:number[];pace:number;award:number};
const make=(id:string,name:string,sector:string,road:string|null,at:number,length:number,pace:number,award:number):Course=>{
  const w=road?cityRoad(road)!.width:16;
  return {id,name,sector,road,at,length,pace,award,width:w,marks:[.24,.52,.78,1].map(f=>Math.round(length*f))};
};
export const CITY_RUNS=[
  make("ring","Северная стрела","МКАД", "mkad:0",115,360,26,450),
  make("ttk","Третье дыхание","ТТК","ttk:4",70,510,32,650),
  make("garden","Ночная петля","Садовое","garden:11",48,285,21,420)
];
const strip=[
  make("launch","С места","Малая прямая",null,50,360,23,420),
  make("express","Экспресс","Северный ход",null,1280,680,31,650),
  make("terminal","Последний свет","Большая прямая",null,2600,920,36,900)
];
const period=4100;
export function sample(c:Course,m:number,lane=0){
  if(!c.road)return {x:lane,z:-(c.at+m),tx:0,tz:-1,yaw:0};
  const s=sampleRoad(c.road,c.at+m)!,{x:tx,z:tz}=s.tangent;
  return {x:s.point.x-tz*lane,z:s.point.z+tx*lane,tx,tz,yaw:Math.atan2(tx,-tz)};
}
export function local(p:P,o:ReturnType<typeof sample>){const dx=p.x-o.x,dz=p.z-o.z;return {s:dx*o.tx+dz*o.tz,l:-dx*o.tz+dz*o.tx};}
export function nearestStart(p:P,city:boolean):Course{
  if(!city){
    const repeat=(c:Course)=>({...c,at:c.at+Math.max(0,Math.round((-p.z-c.at)/period))*period});
    return strip.map(repeat).reduce((a,b)=>Math.abs(a.at+p.z)<Math.abs(b.at+p.z)?a:b);
  }
  return CITY_RUNS.reduce((a,b)=>{const A=sample(a,0),B=sample(b,0);return (A.x-p.x)**2+(A.z-p.z)**2<(B.x-p.x)**2+(B.z-p.z)**2?a:b});
}
export function canStage(p:Pose,c:Course){
 const t=local(p,sample(c,0));return t.s>=-34&&t.s<=10&&(c.road?t.l>-.25&&t.l<c.width*.5-.4:Math.abs(t.l)<c.width*.5-.4)&&Math.abs(p.speed)<=10&&Math.cos(p.yaw-sample(c,0).yaw)>.48;
}
export type Obstacle=P&{speed:number};
export type Competitor={name:string;distance:number;lane:number;target:number;speed:number;time:number;finish:number;desired:number;accel:number;preference:number};
type Phase="idle"|"countdown"|"racing"|"result";
const lim=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export class StreetRace{
 phase:Phase="idle";course:Course|null=null;next=0;count=3;time=0;rank=1;progress=0;reward=0;resultTime=0;timeout=false;
 rivals:Competitor[]=[]; private prev:P={x:0,z:0};private stations:ReturnType<typeof sample>[]=[];private bez:ReturnType<typeof sample>[]=[];private awardPending=0;private steerAt=0;
 reset(){this.phase="idle";this.course=null;this.rivals=[];this.reward=this.awardPending=0}
 get locked(){return this.phase==="countdown"}
 start(c:Course,p:Pose){
   if(this.phase!=="idle"||!canStage(p,c))return false;
   this.course=c;this.phase="countdown";this.time=0;this.count=3;this.next=0;this.rank=1;this.reward=this.awardPending=0;this.resultTime=0;this.timeout=false;this.prev={...p};
   this.stations=c.marks.map(m=>sample(c,m));this.bez=Array.from({length:Math.ceil(c.length/12)+1},(_,i)=>sample(c,Math.min(c.length,12*i)));
   this.steerAt=0;this.progress=local(p,sample(c,0)).s;
   const lanes=this.lanes(),playerLane=local(p,sample(c,0)).l;
   const seats=[...lanes].sort((a,b)=>Math.abs(b-playerLane)-Math.abs(a-playerLane));
   this.rivals=["Вега","Искра"].map((name,i)=>({name,distance:this.progress-2-i*4,lane:seats[i],target:seats[i],speed:0,time:0,finish:Infinity,desired:c.pace*(i?1.08:.92),accel:i?4.35:3.8,preference:i}));return true;
 }
 private lanes(){return this.course!.road?[1.8,5.4,Math.min(this.course!.width/2-1.5,9)]:[-5.8,-1.85,1.85];}
 private locate(p:P){
   // Nearest corridor sample, including the tangent beyond the ends.
   const c=this.course!;
   if(!c.road)return -p.z-c.at;
   let at=0,best=Infinity;
   for(let i=0;i<this.bez.length;i++){const q=this.bez[i],d=(p.x-q.x)**2+(p.z-q.z)**2;if(d<best){at=i;best=d}}
   return Math.min(12*at,c.length)+local(p,this.bez[at]).s;
 }
 private tickBots(dt:number,p:Pose,traffic:()=>Obstacle[]){
   const c=this.course!;this.steerAt-=dt;
   if(this.steerAt<=0){this.steerAt=.22;const obs=traffic();obs.push(p);
     for(const r of this.rivals){if(Number.isFinite(r.finish))continue;
       const pos=sample(c,r.distance),last=r.target;
       const near=obs.filter(q=>Math.abs(q.x-pos.x)<70&&Math.abs(q.z-pos.z)<70).map(q=>({...local(q,pos),speed:q.speed}));
       for(const a of this.rivals)if(a!==r)near.push({s:a.distance-r.distance,l:a.lane,speed:a.speed});
       // Re-evaluate passing space; don't blindly run through commuter traffic.
       const room=(lane:number)=>near.reduce((v,o)=>Math.abs(o.l-lane)<2.45&&o.s>=-3&&o.s<65?Math.min(v,Math.max(0,o.s-5)):v,65);
       const options=this.lanes().map(l=>({l,merit:room(l)-Math.abs(l-last)*1.2-(Math.abs(l-r.lane)>2&&near.some(o=>Math.abs(o.l-l)<2.6&&o.s>-7&&o.s<5)?55:0)})).sort((a,b)=>b.merit-a.merit);
       r.target=options[0].l;const lead=near.filter(o=>o.s>=-1&&o.s<42&&Math.abs(o.l-r.lane)<2.6).sort((a,b)=>a.s-b.s)[0];
       const cruise=c.pace*(r.preference?1.08:.92)*(1+.04*Math.sin(r.distance/77+r.preference));
       r.desired=lead?Math.min(cruise,Math.max(0,lead.speed+(lead.s-7)*.65)):cruise;
     }
   }
   for(const r of this.rivals){if(Number.isFinite(r.finish))continue;
     r.lane+=lim(r.target-r.lane,-dt*2.7,dt*2.7);
     r.speed+=lim(r.desired-r.speed,-dt*8,dt*r.accel);
     const last=r.distance;r.distance+=r.speed*dt;
     if(r.distance>=c.length){r.finish=this.time-dt+(c.length-last)/Math.max(.001,r.speed);r.distance=c.length;}
   }
 }
 // Call only while driving; pause/photo freezes both the race and the free-roam sim.
 step(dt:number,p:Pose,traffic:()=>Obstacle[]=()=>[]){
   if(!(dt>0)||dt>.25||!this.course||this.phase==="idle")return;
   if(this.phase==="result"){this.resultTime+=dt;if(this.resultTime>13)this.reset();return;}
   if(this.phase==="countdown"){this.count=Math.max(0,this.count-dt);if(this.count<.00001){this.phase="racing";this.prev={...p}}return;}
   this.time+=dt;this.tickBots(dt,p,traffic);const c=this.course,o=this.stations[this.next],now=local(p,o),before=local(this.prev,o);
   if(before.s<0&&now.s>=0){
     const alpha=-before.s/(now.s-before.s),side=before.l+(now.l-before.l)*alpha;
     if((c.road?side>=-.3&&side<=c.width/2+.1:Math.abs(side)<=c.width/2+.1)&&Math.hypot(p.x-this.prev.x,p.z-this.prev.z)<=Math.max(4,dt*140)){
       this.next++;
       if(this.next===c.marks.length){
          this.phase="result";this.time-=dt*(1-alpha);this.rank=1+this.rivals.filter(r=>r.finish<this.time).length;
          this.reward=this.awardPending=Math.round(c.award*[1,.65,.4][this.rank-1]);this.progress=c.length;return;
       }
     }
   }
   this.progress=lim(this.locate(p),-50,c.marks[this.next]-.01);this.rank=1+this.rivals.filter(r=>r.distance>this.progress).length;this.prev={...p};
   if(this.time>Math.max(100,c.length/5)){this.phase="result";this.timeout=true;this.reward=0}
 }
 takeAward(){const value=this.awardPending;this.awardPending=0;return value;}
}

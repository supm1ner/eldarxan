/**
 * Deterministic independent handling observations, not prescriptive target
 * angles. Start with stock cars and warm/no-traffic runs; no browser timing,
 * scripted actor intervention, scoring mocks, or injection of slip/rate.
 * Usage: node drift-audit-048.mjs /path/to/checkout > /path/report.json
 */
import { readFileSync } from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const base=resolve(process.argv[2]||process.cwd());
const load=p=>import(pathToFileURL(join(base,'src',p)).href);
const {Race}=await load('race.ts');
const {CityRace}=await load('cityrace.ts');
const {roadLimitsAt}=await load('route.ts');
const {projectRoad}=await load('citymap.ts');
const main=readFileSync(join(base,'src/main.ts'),'utf8');
const models=['bmw','sedan','wagon','van','civic'];
// Read the actual UI's stock profiles; fail closed if selection is refactored
// and the parser no longer matches. Do not silently substitute old tuning.
const tuneBlock=main.match(/\bconst baseTune\b[\s\S]*?=\s*\{([\s\S]*?)\n\s*\};/)?.[1];
const handlingBlock=main.match(/\bconst handlingProfiles\b[\s\S]*?=\s*\{([\s\S]*?)\n\s*\};/)?.[1];
if(!tuneBlock||!handlingBlock)throw new Error('Production tuning location changed; update the audit extractor.');
const stock=Object.fromEntries(models.map(id=>{
 const t=tuneBlock.match(new RegExp('\\b'+id+':\\s*\\[([^\\]]+)\\]'))?.[1]?.split(',').map(Number);
 const h=handlingBlock.match(new RegExp('\\b'+id+':\\s*\\{([^}]+)\\}'))?.[1]?.split(',').map(s=>s.trim().split(':'));
 if(!t||t.length!==3||!h)throw new Error('Missing production profile '+id);
 const data={power:t[0],grip:t[1],brakes:t[2],...Object.fromEntries(h.map(([k,v])=>[k.trim(),Number(v)]))};
 if(Object.values(data).some(v=>!Number.isFinite(v)))throw new Error('Bad profile '+id);
 return [id,data];
}));
const dt=1/120,d2=180/Math.PI,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const n=x=>Math.round(x*1000)/1000,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const pct=(a,p)=>{let b=[...a].sort((a,b)=>a-b);return b[Math.floor((b.length-1)*p)]??0};
const traces={
 catch:[['kick',.4,'W+T+Space'],['hold',.65,'W+T'],['counter',.35,'W+O'],['recover',1.25,'W']],
 sustained:[['kick',.4,'W+T+Space'],['hold',1.6,'W+T'],['counter',.35,'W+O'],['recover',1.25,'W']],
 counterhold:[['kick',.4,'W+T+Space'],['hold',.3,'W+T'],['counter',.85,'W+O'],['recover',1.25,'W']],
 normal:[['steer',.35,'W+T'],['opposite',.42,'W+O'],['steer',.32,'W+T'],['recover',1.25,'W']],
 straightBrake:[['brake',.40,'W+Space'],['recover',1.25,'W']],
 spaceLead:[['lead',.18,'W+Space'],['kick',.4,'W+T+Space'],['hold',.65,'W+T'],['counter',.35,'W+O'],['recover',1.25,'W']],
 turnLead:[['lead',.12,'W+T'],['kick',.4,'W+T+Space'],['hold',.65,'W+T'],['counter',.35,'W+O'],['recover',1.25,'W']],
 release:[['kick',.5,'W+T+Space'],['recover',1.2,'W']],
 releaseLong:[['kick',1.25,'W+T+Space'],['recover',1.2,'W']],
};
function state(r,x0,z0,yaw0,dir,phase,t,ev=[]){
 const x=r.x-x0,z=r.distance-z0,beta=Math.atan2(r.lateral,Math.max(1,Math.abs(r.speed)));
 const heading=wrap(r.yaw-r.assistHeading)*d2;
 const across=x*Math.cos(yaw0)-z*Math.sin(yaw0),forward=x*Math.sin(yaw0)+z*Math.cos(yaw0);
 return {phase,t,beta:-dir*beta*d2,slip:-dir*r.slip*d2,heading,angle:wrap(r.yaw-yaw0)*d2,steer:dir*r.steering*d2,rate:r.rate,
  x:across*dir,advance:forward,speed:r.magnitude,slide:r.driftAmount,onRoad:r.roadAssist,ev};
}
function clearance(r,mode){
 if(mode==='city'){
  if(!r.isOnRoad)return false;
  return !!projectRoad(r.worldPoint);
 }else if(mode==='highway'){
  const points=r.collisionHull(r.x,r.distance,r.yaw);
  return points.every(([x,z])=>{const b=roadLimitsAt(z);return x>=b.left-.002&&x<=b.right+.002;});
 }
 return true;
}
function execute(mode,car,speed,dir,trace,phases){
 const r=mode==='city'?new CityRace({roadId:'mkad:0',offset:100,traffic:false}):new Race();
 r.setCarModel(car,car==='civic'?{halfWidth:.88,halfLength:2.05}:undefined);
 r.setTuning(stock[car]);r.traffic=[];
 if(mode!=='city'){r.x=-dir*1.5;r.distance=380;r.yaw=0;r.roadAssist=mode!=='free';}
 r.speed=speed;r.assistHeading=r.yaw;
 const x0=r.x,z0=r.distance,yaw0=r.yaw;
 const initialValid=clearance(r,mode);
 const keys=s=>new Set(s.split('+').map(k=>k==='Space'?k:k==='T'?dir===1?'KeyD':'KeyA':k==='O'?dir===1?'KeyA':'KeyD':'Key'+k));
 let t=0,lastX=x0,lastZ=z0,largestStep=0,invalid=0,nonfinite=false,events=[],rows=[],recoverAt,firstImpact=null;
 const snapshots={};
 for(const [phase,seconds,input] of phases){
   const buttons=keys(input);let first=t;
   for(let j=0;j<Math.round(seconds/dt);j++){
     if(mode==='lab'||mode==='free')r.drive(dt,buttons);else r.step(dt,buttons);
     t+=dt;
     const ev=r.drainEvents();
     if(firstImpact===null&&ev.some(e=>e.type==='impact'))firstImpact=t;
     events.push(...ev);
     const d=Math.hypot(r.x-lastX,r.distance-lastZ);largestStep=Math.max(largestStep,d);lastX=r.x;lastZ=r.distance;
     const s=state(r,x0,z0,yaw0,dir,phase,t,ev);
     if(Object.values(s).filter(a=>typeof a==='number').some(v=>!Number.isFinite(v))){nonfinite=true;break;}
     if((j%8===0||ev.length)&&!clearance(r,mode))invalid++;
     if(phase==='recover'&&recoverAt===undefined&&Math.abs(s.beta)<3&&Math.abs(s.slip)<5&&Math.abs(s.rate)<.10&&(mode==="free"||Math.abs(s.heading)<7))recoverAt=t-first;
     rows.push(s);
   }
   snapshots[phase]=rows.at(-1);
   if(nonfinite)break;
 }
 // Measure true body sideslip vs rear-axle slip independently.
 const active=rows.filter(s=>['kick','hold','counter'].includes(s.phase));
 const hold=active.filter(s=>s.phase==='hold');
 const counter=active.filter(s=>s.phase==='counter');
 const stable=s=>s.beta>=10&&s.beta<=45&&s.slip>=10&&s.speed>=8&&(mode==="free"||Math.abs(s.heading)<75);
 const pre=active.filter(s=>firstImpact===null||s.t<firstImpact);
 const qualified=pre.filter(stable);
 let longest=0,run=0;for(const s of pre){run=stable(s)?run+dt:0;longest=Math.max(longest,run);}
 const strictCounter=counter.filter(s=>stable(s)&&s.steer<-.25&&(firstImpact===null||s.t<firstImpact));
 const firstOf=(phase)=>rows.find(s=>s.phase===phase);
 const fromTurn=firstOf(trace==='turnLead'?'lead':trace==='normal'?'steer':'kick');
 const rackStarts=fromTurn&&rows.find(s=>s.t>=fromTurn.t&&s.steer>=.5&&(firstImpact===null||s.t<firstImpact));
 const kick=firstOf('kick'),firstSlide=pre.find(stable);
 const beginCounter=firstOf('counter'),rackOpposes=counter.find(s=>s.steer<=-.5&&(firstImpact===null||s.t<firstImpact));
 // Simulation response after a known input edge, not measured display or
 // external physical device latency (quantized to one physics tick).
 const latency=(start,end)=>start&&end?n(1000*(end.t-start.t+dt)):null;
 const final=rows.at(-1)||{};
 const compact=s=>Object.fromEntries(Object.entries(s).filter(([k,v])=>typeof v==='number').map(([k,v])=>[k,n(v)]));
 const snapshotsCompact=Object.fromEntries(Object.entries(snapshots).map(([k,s])=>[k,compact(s)]));
 return {mode,car,speedKmh:speed*3.6,dir,trace,initialValid,
  steerResponseMs:latency(fromTurn,rackStarts),driftEntryMs:latency(kick,firstSlide),counterRackMs:latency(beginCounter,rackOpposes),
  peakBodyAll:n(Math.max(0,...rows.map(s=>Math.abs(s.beta)))),peakRearAll:n(Math.max(0,...rows.map(s=>Math.abs(s.slip)))),
  maxBeta:n(Math.max(0,...pre.map(s=>s.beta))),peakAbsSlip:n(Math.max(0,...pre.map(s=>Math.abs(s.slip)))),holdBeta:n(mean(hold.map(s=>s.beta))),
  counterBeta:n(mean(counter.map(s=>s.beta))),counterTrue:n(strictCounter.length*dt),qualTime:n(qualified.length*dt),longest:n(longest),
  holdMedian:n(pct(hold.map(s=>s.beta),.5)),headingPeak:n(Math.max(0,...rows.map(s=>Math.abs(s.heading)))),
  recovery:recoverAt===undefined?null:n(recoverAt),finalBeta:n(final.beta),finalSlip:n(final.slip),finalHeading:n(final.heading),
  speedRatio:n(final.speed/speed),holdSpeed:n((snapshots.hold?.speed??speed)/speed),maxX:n(Math.max(0,...rows.map(s=>Math.abs(s.x)))),
  finalX:n(final.x),maxStep:n(largestStep),advance:n(final.advance),invalid,nonfinite,firstImpact:firstImpact===null?null:n(firstImpact),
  impacts:events.filter(e=>e.type==='impact').length,driftEvents:events.filter(e=>e.type==='drift').length,
  driftSeconds:n(events.filter(e=>e.type==='drift').reduce((s,e)=>s+e.seconds,0)),score:r.points,landed:clearance(r,mode),
  snapshots:snapshotsCompact};
}
const rows=[];
for(const mode of ['lab','free','highway','city'])for(const car of models)for(const speed of [15,25,40,60])for(const dir of [-1,1])for(const [trace,seq] of Object.entries(traces)){
  const release=trace==='release'||trace==='releaseLong';
  if(speed===60&&(!release||mode!=='free'))continue;
  if(trace==='releaseLong'&&(mode==='highway'||mode==='city'))continue;
  if((trace==='counterhold'||trace==='sustained')&&speed===25)continue;
  if(trace==='straightBrake'&&dir===-1)continue;
  if((trace==='spaceLead'||trace==='turnLead')&&(mode!=='city'&&mode!=='highway'))continue;
  if(mode==='free'&&(trace==='normal'||trace==='straightBrake'||speed===25&&trace!=='catch'&&!release))continue;
  if(process.env.DRIFT_AUDIT_TRACE&&!process.env.DRIFT_AUDIT_TRACE.split(',').includes(trace))continue;
  rows.push(execute(mode,car,speed,dir,trace,seq));
}
const commit=execFileSync('git',['-C',base,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
console.log(JSON.stringify({version:JSON.parse(readFileSync(join(base,'package.json'),'utf8')).version,commit,dt,stock,traces,rows},null,2));

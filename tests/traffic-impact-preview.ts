// Actual production Race, vehicle models and contact-damage code, isolated in a
// deterministic renderer so the physical difference is reproducible at fixed time.
import * as T from 'three';
import { Race } from '../src/race.ts';
import { trafficHeading } from '../src/traffic.ts';
import { roadVehicle } from '../src/roadcar.ts';
import { trafficFinish } from '../src/carfx.ts';
import { environment } from '../src/world.ts';

const q=new URLSearchParams(location.search),end=Number(q.get('t')??0),race=new Race();
race.x=2;race.distance=120;race.speed=24;race.lateral=5.4;
race.traffic=[{x:3.83,z:-.88,speed:22,goal:6,desired:27,headway:1,passed:false,wait:5}];
const scene=new T.Scene();scene.background=new T.Color(0x0c192a);
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(innerWidth,innerHeight);
renderer.setPixelRatio(1);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.22;document.body.append(renderer.domElement);
scene.environment=environment();
const hemi=new T.HemisphereLight(0xc9e1ff,0x61788a,1.25),key=new T.DirectionalLight(0xeaf6ff,2.0);key.position.set(-7,15,8);scene.add(hemi,key);
const road=new T.Mesh(new T.PlaneGeometry(16,200),new T.MeshStandardMaterial({color:0x333b45,roughness:.79}));road.rotation.x=-Math.PI/2;scene.add(road);
const snow=new T.MeshStandardMaterial({color:0x93a7b9,roughness:1});
for(const side of [-1,1]){
 const shoulder=new T.Mesh(new T.BoxGeometry(5,.12,200),snow);shoulder.position.set(side*10.5,-.08,0);scene.add(shoulder);
}
const line=new T.MeshBasicMaterial({color:0xc5d4dc});
for(const x of [-8,-4,0,4,8])for(let z=-90;z<90;z+=8){
 const dash=new T.Mesh(new T.PlaneGeometry(x===-8||x===8?.15:.10,Math.abs(x)===8?8:3.6),line);
 dash.rotation.x=-Math.PI/2;dash.position.set(x,.012,z);scene.add(dash);
}
const player=roadVehicle('sedan').model,npc=roadVehicle('van',false).model;
race.setCarModel('sedan');
for(const [o,col] of [[player,0x9f263d],[npc,0x547b9e]] as const)o.traverse(m=>{if(m instanceof T.Mesh&&m.material.name==='Paint'){m.material=m.material.clone();m.material.color.set(col);}});
const fx=trafficFinish(npc,0),own=trafficFinish(player,1);scene.add(player,npc);
let collisions=0,maxX=0;
for(let i=0;i<Math.round(end*120);i++){
 race.step(1/120,new Set(['KeyW']));
 const v=race.traffic[0];maxX=Math.max(maxX,v.x-3.83);
 for(const e of race.drainEvents())if(e.type==='impact'){
   collisions++;own.impact(e.side,e.severity,e.zone);if(e.trafficIndex===0)fx.impact(e.trafficSide??0,e.severity,e.trafficZone??'front');
 }
}
const v=race.traffic[0];
player.position.set(race.x,0,0);player.rotation.y=Math.PI-race.yaw;
npc.position.set(v.x,0,v.z);npc.rotation.y=Math.PI-trafficHeading(v);
const camera=new T.PerspectiveCamera(46,innerWidth/innerHeight,.04,250);
camera.position.set(11.5,13,15);camera.lookAt(3,0,-2);
renderer.render(scene,camera);
const stats={time:end,collisions,playerX:race.x,playerSpeed:race.forward,npcX:v.x,npcSpeed:v.speed,npcVx:v.vx??0,npcHeading:trafficHeading(v),maxDisplacement:maxX};
document.getElementById('stats')!.textContent=[
 "PHYSICS QA  /  HIGHWAY SIDE CONTACT",
 "time      "+end.toFixed(2)+" s", "player    "+(race.forward*3.6).toFixed(1)+" km/h",
 "NPC       "+(v.speed*3.6).toFixed(1)+" km/h",
 "NPC shift "+(v.x-3.83).toFixed(2)+" m",
 "NPC yaw   "+(trafficHeading(v)*180/Math.PI).toFixed(1)+"°",
 "impacts   "+collisions
].join("\n");
document.body.dataset.stats=JSON.stringify(stats);document.body.dataset.ready='true';

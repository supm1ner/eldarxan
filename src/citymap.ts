import {parkingCarClearance,parkingHullClear} from "./store-parking.ts";
/**
 * Finite, procedural city for a future open-world mode.
 * Coordinates are metres on the ground (Three.js +X east, -Z north).
 * This is Moscow-inspired fiction, not a geographical/navigation dataset.
 */
export type CityPoint = Readonly<{ x: number; z: number }>;
export type RoadKind = "mkad" | "belt" | "arterial" | "street" | "access";
export type CityNode = Readonly<{ id: string; point: CityPoint; name?: string }>;
export type Bridge = Readonly<{ offset: number; length: number }>;
export type CityRoad = Readonly<{
  id: string;
  from: string;
  to: string;
  name: string;
  kind: RoadKind;
  width: number;
  lanes: number;
  points: readonly CityPoint[];
  cumulative: readonly number[];
  length: number;
  limits: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  bridges: readonly Bridge[];
}>;
export type Landmark = Readonly<{
  id: string;
  name: string;
  kind: "coffee" | "department-store" | "office";
  accessNode: string;
  parking: Readonly<{
    center: CityPoint; direction: CityPoint; halfWidth: number; halfLength: number;
    corners: readonly CityPoint[];
  }>;
  building: Readonly<{
    center: CityPoint; door: CityPoint; corners: readonly CityPoint[];
    /** Set asset's +Z toward parking (Three.js rotation.y in radians). */
    assetAnchor: CityPoint; yaw: number;
  }>;
}>;
type Limits = CityRoad["limits"];
type MutableRoad = Omit<CityRoad, "bridges">;

const point = (x: number, z: number): CityPoint => Object.freeze({ x, z });
const dist = (a: CityPoint, b: CityPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const finite = (p: CityPoint) => !!p && Number.isFinite(p.x) && Number.isFinite(p.z);
const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
const box = (points: readonly CityPoint[]): Limits => Object.freeze({
  minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
  minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)),
});
function catmull(a: CityPoint, b: CityPoint, c: CityPoint, d: CityPoint, t: number) {
  const f = (a: number, b: number, c: number, d: number) => .5 * (
    2*b + (-a+c)*t + (2*a-5*b+4*c-d)*t*t + (-a+3*b-3*c+d)*t*t*t
  );
  return point(f(a.x,b.x,c.x,d.x), f(a.z,b.z,c.z,d.z));
}
function curved(a: CityPoint, b: CityPoint, c: CityPoint, d: CityPoint, step = 12) {
  const n = Math.max(3, Math.ceil(dist(b,c)/step));
  return Array.from({length:n+1},(_, i) => i===0?b:i===n?c:catmull(a,b,c,d,i/n));
}
/** A gentle lateral bend with zero slope at endpoints, good for connecting roads. */
function connector(a: CityPoint, b: CityPoint, bend = 0) {
  const length = dist(a,b);
  const n = Math.max(2, Math.ceil(length/12));
  const nx = -(b.z-a.z)/length, nz = (b.x-a.x)/length;
  return Array.from({length:n+1},(_, i) => {
    const t=i/n, arch=Math.sin(Math.PI*t)**2;
    return i===0?a:i===n?b:point(
      a.x+(b.x-a.x)*t+nx*bend*arch,
      a.z+(b.z-a.z)*t+nz*bend*arch,
    );
  });
}
function orientedBox(center: CityPoint, direction: CityPoint, halfWidth: number, halfLength: number) {
  return Object.freeze(([[1,1],[-1,1],[-1,-1],[1,-1]] as const).map(([w,l]) => point(
    center.x - direction.z*w*halfWidth + direction.x*l*halfLength,
    center.z + direction.x*w*halfWidth + direction.z*l*halfLength,
  )));
}

// Irregular angles and independently offset nested rings avoid a perfect
// target diagram. All intersections have shared graph nodes.
const angles = [0,.36,.75,1.10,1.56,1.91,2.30,2.75,3.15,3.54,3.96,4.34,4.72,5.13,5.52,5.89];
const shape = [1.00,.99,1.06,1.03,.98,.99,1.04,1.00,1.05,1.02,.96,.99,1.04,1.00,.95,.98];
const ringSpecs = [
  { id:"mkad", name:"МКАД", cx:-80, cz:120, rx:3320, rz:2910, width:38, lanes:10, kind:"mkad" },
  { id:"ttk", name:"Третье кольцо", cx:130, cz:40, rx:1920, rz:1700, width:26, lanes:6, kind:"belt" },
  { id:"garden", name:"Садовое кольцо", cx:-40, cz:100, rx:1070, rz:950, width:24, lanes:6, kind:"belt" },
  { id:"boulevard", name:"Бульварное кольцо", cx:120, cz:20, rx:525, rz:455, width:15, lanes:4, kind:"street" },
] as const;
const radialNames = [
  "Ленинградское шоссе", "Ярославское шоссе", "Шоссе Энтузиастов", "Волгоградский проспект",
  "Варшавское шоссе", "Ленинский проспект", "Кутузовский проспект", "Волоколамское шоссе",
];

function buildMap() {
  const nodes: CityNode[] = [], rawRoads: MutableRoad[] = [], landmarks: Landmark[] = [];
  const nodeMap = new Map<string, CityNode>();
  const addNode = (id: string, p: CityPoint, name?: string) => {
    const node = Object.freeze({id,point:p,...(name?{name}:{})});
    nodes.push(node);nodeMap.set(id,node);return node;
  };
  const addRoad = (id: string, from: CityNode, to: CityNode, name: string,
    kind: RoadKind, width: number, lanes: number, points: CityPoint[]) => {
    const cumulative=[0];
    for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+dist(points[i-1],points[i]));
    const length=cumulative[cumulative.length-1];
    rawRoads.push(Object.freeze({id,from:from.id,to:to.id,name,kind,width,lanes,
      points:Object.freeze(points),cumulative:Object.freeze(cumulative),length,limits:box(points)}));
  };

  const rings=ringSpecs.map((spec, level) => angles.map((a,i) => {
    const variation=shape[(i+level*2)%shape.length]*(1+.027*Math.sin(i*1.73+level));
    return addNode(spec.id+"-"+i,point(spec.cx+Math.sin(a)*spec.rx*variation,
      spec.cz-Math.cos(a)*spec.rz*variation),i%2===0?radialNames[i/2]:undefined);
  }));
  for(const [level,ring] of rings.entries()){
    const spec=ringSpecs[level],n=ring.length;
    for(let i=0;i<n;i++) {
      const prev=ring[(i+n-1)%n],a=ring[i],b=ring[(i+1)%n],next=ring[(i+2)%n];
      addRoad(spec.id+":"+i,a,b,spec.name,spec.kind,spec.width,spec.lanes,
        curved(prev.point,a.point,b.point,next.point));
    }
  }

  // Eight broad radial roads pass through each ring at named junctions.
  for(const i of [0,2,4,6,8,10,12,14]) {
    for(let level=0;level<rings.length-1;level++){
      const a=rings[level][i],b=rings[level+1][i];
      const wide=level===0?26:level===1?22:18;
      addRoad("radial-"+i+":"+level,a,b,radialNames[i/2],"arterial",wide,wide>=22?6:4,
        connector(a.point,b.point,(i%4===0?1:-1)*(level===0?25:12)));
    }
  }

  // District collectors live in the gaps between the radial highways.
  const collectors=[{i:1,level:1,name:"Северный проезд"},{i:5,level:1,name:"Восточная улица"},
    {i:9,level:1,name:"Южный проезд"},{i:13,level:1,name:"Западная улица"},
    {i:5,level:2,name:"Театральный проезд"},{i:13,level:2,name:"Арбатский проезд"}];
  for(const {i,level,name} of collectors){
    const a=rings[level][i], b=rings[level+1][i];
    addRoad("district-"+level+"-"+i,a,b,name,"street",12,2,connector(a.point,b.point,14));
  }
  const inner = addNode("city-centre",point(90,-12),"Центральная площадь");
  const centreNames: Record<number,string>={0:"Тверская улица",4:"Мясницкая улица",8:"Замоскворечье",12:"Старый Арбат"};
  for(const i of [0,4,8,12]) {
    const a=rings[3][i];
    addRoad("central-"+i,a,inner,centreNames[i],"street",14,2,connector(a.point,inner.point,0));
  }

  // Each landmark receives a real connected service road and parking area.
  function addLandmark(id:string,name:string,kind:Landmark["kind"],level:number,index:number,outward:boolean) {
    const origin=rings[level][index],spec=ringSpecs[level];
    const dx=origin.point.x-spec.cx,dz=origin.point.z-spec.cz,len=Math.hypot(dx,dz);
    const sign=outward?1:-1,direction=point(sign*dx/len,sign*dz/len);
    const endpoint=addNode("access-"+id,point(origin.point.x+direction.x*116,origin.point.z+direction.z*116),name);
    addRoad("parking-"+id,origin,endpoint,name+" · въезд","access",10,2,connector(origin.point,endpoint.point,0));
    const store=kind==="department-store",parkWidth=store?42:23,parkLength=store?25:19;
    // Department-store source bounds: X[-22.655,22.666],
    // Z[-32.675,3.145], local +Z towards the road.
    const buildingDepth=store?17.91:kind==="office"?7.5:7,buildingWidth=store?22.666:12;
    const door=point(endpoint.point.x+direction.x*(parkLength+4),endpoint.point.z+direction.z*(parkLength+4));
    const centre=point(door.x+direction.x*buildingDepth,door.z+direction.z*buildingDepth);
    const anchor=store?point(door.x+direction.x*3.145,door.z+direction.z*3.145):centre;
    const yaw=Math.atan2(-direction.x,-direction.z);
    landmarks.push(Object.freeze({id,name,kind,accessNode:endpoint.id,
      parking:Object.freeze({center:endpoint.point,direction,halfWidth:parkWidth,halfLength:parkLength,
        corners:orientedBox(endpoint.point,direction,parkWidth,parkLength)}),
      building:Object.freeze({center:centre,door,assetAnchor:anchor,yaw,corners:orientedBox(centre,direction,buildingWidth,buildingDepth)}),
    }));
  }
  addLandmark("coffee-north","Кофемания · Север","coffee",0,1,false);
  addLandmark("coffee-west","Кофемания · Запад","coffee",1,11,true);
  addLandmark("coffee-south","Кофемания · Юг","coffee",2,7,true);
  addLandmark("univermag","Универмаг","department-store",3,3,true);

  addLandmark("rassvet-office","Офис Рассвета","office",2,15,true);

  const riverKnots=[point(-3800,-510),point(-2600,-520),point(-1700,-220),point(-1150,540),
    point(-420,520),point(-70,250),point(310,310),point(760,920),point(1500,920),point(2550,550),point(3800,860)];
  const riverPoints:CityPoint[]=[];
  for(let i=0;i<riverKnots.length-1;i++){
    const span=curved(riverKnots[Math.max(0,i-1)],riverKnots[i],riverKnots[i+1],
      riverKnots[Math.min(riverKnots.length-1,i+2)],24);
    riverPoints.push(...(i?span.slice(1):span));
  }
  const river=Object.freeze({name:"Река",width:96,points:Object.freeze(riverPoints)});
  function waterCrossings(road:MutableRoad): readonly Bridge[] {
    const crosses:Bridge[]=[];
    for(let n=1;n<road.points.length;n++){
      const a=road.points[n-1],b=road.points[n],rx=b.x-a.x,rz=b.z-a.z;
      for(let m=1;m<river.points.length;m++){
        const p=river.points[m-1],q=river.points[m],sx=q.x-p.x,sz=q.z-p.z;
        const denom=cross(rx,rz,sx,sz);
        if(Math.abs(denom)<1e-7)continue;
        const t=cross(p.x-a.x,p.z-a.z,sx,sz)/denom;
        const u=cross(p.x-a.x,p.z-a.z,rx,rz)/denom;
        if(t<0||t>1||u<0||u>1)continue;
        const offset=road.cumulative[n-1]+t*Math.hypot(rx,rz);
        if(crosses.some(c=>Math.abs(c.offset-offset)<1))continue;
        const angle=Math.abs(denom)/Math.hypot(rx,rz)/Math.hypot(sx,sz);
        crosses.push(Object.freeze({offset,length:Math.min(380,river.width/Math.max(.26,angle)+24)}));
      }
    }
    return Object.freeze(crosses.sort((a,b)=>a.offset-b.offset));
  }
  const roads=rawRoads.map(road=>Object.freeze({...road,bridges:waterCrossings(road)}));
  const limits=box(nodes.map(n=>n.point).concat(river.points));
  const margin=180;
  const bounds=Object.freeze({ minX:Math.floor(limits.minX-margin),maxX:Math.ceil(limits.maxX+margin),
    minZ:Math.floor(limits.minZ-margin),maxZ:Math.ceil(limits.maxZ+margin) });
  return Object.freeze({
    name:"Москва · стилизованный открытый мир",
    nodes:Object.freeze(nodes),roads:Object.freeze(roads),
    landmarks:Object.freeze(landmarks),river,bounds,
  });
}
export const CITY_MAP=buildMap();
const nodesById=new Map(CITY_MAP.nodes.map(n=>[n.id,n]));
const roadsById=new Map(CITY_MAP.roads.map(r=>[r.id,r]));
const poiById=new Map(CITY_MAP.landmarks.map(p=>[p.id,p]));
export const cityNode=(id:string)=>nodesById.get(id);
export const cityRoad=(id:string)=>roadsById.get(id);
export const landmark=(id:string)=>poiById.get(id);

export type RoadPosition = Readonly<{
  point:CityPoint; tangent:CityPoint; offset:number; roadId:string;
}>;
export function sampleRoad(id:string,offset:number):RoadPosition|null {
  const r=cityRoad(id);
  if(!r||!Number.isFinite(offset))return null;
  const s=clamp(offset,0,r.length);
  let lo=0,hi=r.points.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(r.cumulative[mid]<=s)lo=mid;else hi=mid;}
  const a=r.points[lo],b=r.points[hi],len=r.cumulative[hi]-r.cumulative[lo];
  const t=(s-r.cumulative[lo])/len,tx=(b.x-a.x)/len,tz=(b.z-a.z)/len;
  return {point:t===0?a:t===1?b:point(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t),
    tangent:point(tx,tz),offset:s,roadId:r.id};
}
export type RoadProjection = RoadPosition & Readonly<{
  distance:number; lateral:number; halfWidth:number;
}>;
const boxDistance=(p:CityPoint,b:Limits)=>Math.hypot(Math.max(b.minX-p.x,0,p.x-b.maxX),
  Math.max(b.minZ-p.z,0,p.z-b.maxZ));
function projectSegment(p:CityPoint,r:CityRoad):RoadProjection {
  let nearest=Infinity,offset=0,x=0,z=0,tx=0,tz=0;
  for(let i=1;i<r.points.length;i++){
    const a=r.points[i-1],b=r.points[i],dx=b.x-a.x,dz=b.z-a.z;
    const squared=dx*dx+dz*dz,t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/squared,0,1);
    const px=a.x+t*dx,pz=a.z+t*dz,d2=(p.x-px)**2+(p.z-pz)**2;
    if(d2<nearest){nearest=d2;x=px;z=pz;const length=Math.sqrt(squared);
      tx=dx/length;tz=dz/length;offset=r.cumulative[i-1]+t*length;}
  }
  return {point:point(x,z),tangent:point(tx,tz),offset,roadId:r.id,
    distance:Math.sqrt(nearest),lateral:-(p.x-x)*tz+(p.z-z)*tx,halfWidth:r.width/2};
}
/** Nearest centre line, with deterministic tie-breaking at intersections. */
export function projectRoad(p:CityPoint):RoadProjection|null {
  if(!finite(p))return null;
  let local:RoadProjection|undefined;
  for(const s of localSlices(p)){
    const t=sliceT(p,s),x=s.a.x+t*s.dx,z=s.a.z+t*s.dz,distance=Math.hypot(p.x-x,p.z-z);
    if(!local||distance<local.distance){
      const length=Math.sqrt(s.squared),tx=s.dx/length,tz=s.dz/length;
      local={point:point(x,z),tangent:point(tx,tz),roadId:s.roadId,
        offset:s.start+t*length,distance,lateral:-(p.x-x)*tz+(p.z-z)*tx,halfWidth:s.halfWidth};
    }
  }
  // Every centre line within the padding distance is indexed in this cell.
  // Off-map callers still get a correct globally nearest result.
  if(local&&local.distance<=indexPadding)return local;
  let nearest:RoadProjection|undefined=local;
  for(const r of CITY_MAP.roads){
    if(nearest&&boxDistance(p,r.limits)>nearest.distance)continue;
    const candidate=projectSegment(p,r);
    if(!nearest||candidate.distance<nearest.distance)nearest=candidate;
  }
  return nearest??null;
}
const storeWithParking=CITY_MAP.landmarks.find(p=>p.kind==="department-store")!;
export function parkedClearance(p:CityPoint){return parkingCarClearance(p,storeWithParking);}
export function cityCollisionClearance(p:CityPoint){return Math.min(parkedClearance(p),drivableClearance(p));}
function parkingClearance(p:CityPoint,parking:Landmark["parking"]) {
  const dx=p.x-parking.center.x,dz=p.z-parking.center.z;
  const along=dx*parking.direction.x+dz*parking.direction.z;
  const across=-dx*parking.direction.z+dz*parking.direction.x;
  const x=Math.abs(across)-parking.halfWidth,z=Math.abs(along)-parking.halfLength;
  return x<=0&&z<=0?Math.min(-x,-z):-Math.hypot(Math.max(x,0),Math.max(z,0));
}
/**
 * Signed conservative clearance of road/parking corridor union. Positive
 * inside, negative off the connected surface; use margin for body footprint.
 * At an intersection two corridors can overlap; max per-corridor clearance
 * remains safe, though not the exact signed distance to the union boundary.
 */
export function drivableClearance(p:CityPoint):number {
  if(!finite(p))return -Infinity;
  let clearance=-Infinity;
  for(const s of localSlices(p)){
    const t=sliceT(p,s),dx=p.x-s.a.x-t*s.dx,dz=p.z-s.a.z-t*s.dz;
    clearance=Math.max(clearance,s.halfWidth-Math.hypot(dx,dz));
  }
  for(const poi of CITY_MAP.landmarks)clearance=Math.max(clearance,parkingClearance(p,poi.parking));
  // The same expanded capsules guarantee exact near-boundary clearance,
  // with a full fallback only for distant/off-map minimap interactions.
  if(clearance>=-indexPadding)return clearance;
  for(const r of CITY_MAP.roads) {
    if(r.width/2-boxDistance(p,r.limits)<clearance)continue;
    clearance=Math.max(clearance,r.width/2-projectSegment(p,r).distance);
  }
  for(const p0 of CITY_MAP.landmarks)clearance=Math.max(clearance,parkingClearance(p,p0.parking));
  return clearance;
}
// Segment-level spatial index: footprint checks run at physics frequency;
// don't rescan the entire map for each of the car's vertices.
type RoadSlice={a:CityPoint;dx:number;dz:number;squared:number;halfWidth:number;roadId:string;start:number};
const cellSize=128,indexPadding=24,cells=new Map<string,RoadSlice[]>();
const cellKey=(x:number,z:number)=>x+":"+z;
for(const r of CITY_MAP.roads)for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],dx=b.x-a.x,dz=b.z-a.z,halfWidth=r.width/2;
  const segment:RoadSlice={a,dx,dz,squared:dx*dx+dz*dz,halfWidth,roadId:r.id,start:r.cumulative[i-1]};
  const extent=halfWidth+indexPadding;
  for(let x=Math.floor((Math.min(a.x,b.x)-extent)/cellSize);x<=Math.floor((Math.max(a.x,b.x)+extent)/cellSize);x++){
    for(let z=Math.floor((Math.min(a.z,b.z)-extent)/cellSize);z<=Math.floor((Math.max(a.z,b.z)+extent)/cellSize);z++){
      const key=cellKey(x,z),group=cells.get(key)??[];group.push(segment);cells.set(key,group);
    }
  }
}
const localSlices=(p:CityPoint)=>cells.get(cellKey(Math.floor(p.x/cellSize),Math.floor(p.z/cellSize)))??[];
const sliceT=(p:CityPoint,s:RoadSlice)=>clamp(((p.x-s.a.x)*s.dx+(p.z-s.a.z)*s.dz)/s.squared,0,1);
export function insideDrivable(p:CityPoint,margin=0):boolean {
  if(!finite(p)||!Number.isFinite(margin)||margin<0)return false;
  for(const s of localSlices(p)){
    const radius=s.halfWidth-margin;if(radius<0)continue;
    const dx=p.x-s.a.x,dz=p.z-s.a.z,t=clamp((dx*s.dx+dz*s.dz)/s.squared,0,1);
    if((dx-t*s.dx)**2+(dz-t*s.dz)**2<=radius*radius)return true;
  }
  return CITY_MAP.landmarks.some(poi=>parkingClearance(p,poi.parking)>=margin);
}
/** Sample convex footprint edges too, not just vertices at road crossings. */
export function footprintInside(points:readonly CityPoint[],margin=0):boolean {
  if(points.length<3||!points.every(finite)||!parkingHullClear(points,storeWithParking,margin))return false;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],n=Math.max(1,Math.ceil(dist(a,b)/1.5));
    for(let j=0;j<n;j++){
      const t=j/n;
      if(!insideDrivable(point(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t),margin))return false;
    }
  }
  // A hull enclosing a gap should not count as paved just because its perimeter is.
  const center=point(points.reduce((n,p)=>n+p.x,0)/points.length,points.reduce((n,p)=>n+p.z,0)/points.length);
  return insideDrivable(center,margin);
}

/** Continuous corridor check for scooters and other small rideable props. */
export function canRideCity(from:CityPoint,to:CityPoint,radius=.32):boolean {
  return sweepSurface(from,to,radius,(p,r)=>insideDrivable(p,r)&&parkedClearance(p)>=r);
}
function sweepSurface(from:CityPoint,to:CityPoint,radius:number,
  inside:(p:CityPoint,radius:number)=>boolean):boolean {
  if(!finite(from)||!finite(to)||!Number.isFinite(radius)||radius<0||radius>3)return false;
  const length=dist(from,to);
  // A frame can traverse a curb at high speed; sample the whole motion,
  // but reject an implausibly huge single move instead of doing unbounded work.
  if(length>250)return false;
  const n=Math.max(1,Math.ceil(length/Math.max(.12,Math.min(.35,radius*.55||.2))));
  for(let i=0;i<=n;i++){
    const t=i/n;
    if(!inside({x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t},radius))return false;
  }
  return true;
}
const riverBounds=box(CITY_MAP.river.points);
function overWater(p:CityPoint,radius:number) {
  const width=CITY_MAP.river.width/2+radius;
  if(boxDistance(p,riverBounds)>width)return false;
  for(let i=1;i<CITY_MAP.river.points.length;i++){
    const a=CITY_MAP.river.points[i-1],b=CITY_MAP.river.points[i],dx=b.x-a.x,dz=b.z-a.z;
    const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),0,1);
    if((p.x-a.x-t*dx)**2+(p.z-a.z-t*dz)**2<=width*width)return true;
  }
  return false;
}
function localToParking(p:CityPoint,poi:Landmark) {
  const a=poi.parking,dx=p.x-a.center.x,dz=p.z-a.center.z;
  return {along:dx*a.direction.x+dz*a.direction.z,across:-dx*a.direction.z+dz*a.direction.x};
}
/**
 * Conservative walking surface: pavement, a 3 m shoulder and connected POI
 * access plazas. Building interiors belong to the interaction system.
 * Over the river, only actual bridge/road deck is walkable.
 */
export function insideCityWalkable(p:CityPoint,radius=.25):boolean {
  if(!finite(p)||!Number.isFinite(radius)||radius<0||radius>1.5||parkedClearance(p)<radius)return false;
  let frontage=false;
  for(const poi of CITY_MAP.landmarks){
    const {along,across}=localToParking(p,poi);
    const front=poi.parking.halfLength+4;
    // Footpath physically connects the parking end and the entrance.
    if(along>=poi.parking.halfLength-1&&along<=front+.65&&Math.abs(across)<=3-radius)frontage=true;
    const locals=poi.building.corners.map(q=>localToParking(q,poi));
    const lo=Math.min(...locals.map(q=>q.along)),hi=Math.max(...locals.map(q=>q.along));
    const left=Math.min(...locals.map(q=>q.across)),right=Math.max(...locals.map(q=>q.across));
    const dx=Math.max(left-across,0,across-right),dz=Math.max(lo-along,0,along-hi);
    if((dx*dx+dz*dz<radius*radius+1e-9) && along>=lo-radius&&along<=hi+radius&&across>=left-radius&&across<=right+radius){
      const entrance=along>=front-radius&&along<=front+.55&&Math.abs(across)<=1.45-radius;
      if(!entrance)return false;
    }
  }
  if(overWater(p,radius))return insideDrivable(p,radius);
  return frontage||drivableClearance(p)>=radius-3;
}
export function canWalkCity(from:CityPoint,to:CityPoint,radius=.25):boolean {
  return sweepSurface(from,to,radius,insideCityWalkable);
}
/**
 * Resolve a nearby side-exit candidate while stationary. No remote/nearest
 * road teleport; null means that this side of the vehicle is not safe.
 * clearance is the caller's actual body half-width + pedestrian radius.
 */
export function findCityDismount(pose:CityPoint&Readonly<{yaw:number}>,radius=.28,clearance=.85,
  preferredSide:-1|1=-1):CityPoint|null {
  if(!finite(pose)||!Number.isFinite(pose.yaw)||!Number.isFinite(clearance)||
    clearance<=radius||clearance>3||radius<0||radius>1)return null;
  const rx=Math.cos(pose.yaw),rz=Math.sin(pose.yaw),fx=Math.sin(pose.yaw),fz=-Math.cos(pose.yaw);
  for(const side of [preferredSide,-preferredSide])for(const shift of [0,.45,-.45,.8,-.8]){
    const candidate=point(pose.x+side*clearance*rx+shift*fx,pose.z+side*clearance*rz+shift*fz);
    if(canWalkCity(pose,candidate,radius))return candidate;
  }
  return null;
}

type Arc={road:CityRoad;next:string;from:number;to:number};
const graph=new Map<string,Arc[]>(CITY_MAP.nodes.map(n=>[n.id,[]]));
for(const r of CITY_MAP.roads){
  graph.get(r.from)!.push({road:r,next:r.to,from:0,to:r.length});
  graph.get(r.to)!.push({road:r,next:r.from,from:r.length,to:0});
}
function shortest(from:string,to:string):Arc[]|null {
  if(from===to)return [];
  const cost=new Map([[from,0]]),visited=new Set<string>();
  const prev=new Map<string,{id:string;arc:Arc}>();
  while(true){
    let closest:string|undefined,best=Infinity;
    for(const [id,d] of cost)if(!visited.has(id)&&d<best){closest=id;best=d;}
    if(closest===undefined)return null;
    if(closest===to)break;
    visited.add(closest);
    for(const arc of graph.get(closest)??[]){
      const d=best+arc.road.length;
      if(d<(cost.get(arc.next)??Infinity)){cost.set(arc.next,d);prev.set(arc.next,{id:closest,arc});}
    }
  }
  const path:Arc[]=[];
  let q=to;
  while(q!==from){const p=prev.get(q);if(!p)return null;path.push(p.arc);q=p.id;}
  return path.reverse();
}
export type RouteLeg=Readonly<{roadId:string;name:string;from:number;to:number;distance:number}>;
export type CityRoute=Readonly<{
  start:RoadProjection;end:RoadProjection;distance:number;
  legs:readonly RouteLeg[];points:readonly CityPoint[];
}>;
function leg(road:CityRoad,from:number,to:number):RouteLeg {
  return Object.freeze({roadId:road.id,name:road.name,from,to,distance:Math.abs(to-from)});
}
function span(l:RouteLeg):CityPoint[] {
  const r=cityRoad(l.roadId)!,lo=Math.min(l.from,l.to),hi=Math.max(l.from,l.to);
  const parts=[sampleRoad(r.id,lo)!.point];
  for(let i=1;i<r.points.length-1;i++)if(r.cumulative[i]>lo&&r.cumulative[i]<hi)parts.push(r.points[i]);
  if(hi-lo>1e-7)parts.push(sampleRoad(r.id,hi)!.point);
  return l.from<=l.to?parts:parts.reverse();
}
/** Shortest paved distance, including partial start/end edges. No teleport off-road. */
export function navigate(from:CityPoint,to:CityPoint,maxSnap=80):CityRoute|null {
  if(!Number.isFinite(maxSnap)||maxSnap<0)return null;
  const start=projectRoad(from),end=projectRoad(to);
  if(!start||!end||start.distance>maxSnap||end.distance>maxSnap)return null;
  const a=cityRoad(start.roadId)!,b=cityRoad(end.roadId)!;
  let best:RouteLeg[]|null=null,bestDistance=Infinity;
  const offer=(legs:RouteLeg[])=>{
    const distance=legs.reduce((n,l)=>n+l.distance,0);
    if(distance<bestDistance-1e-7){bestDistance=distance;best=legs.filter(l=>l.distance>1e-7);}
  };
  if(a.id===b.id)offer([leg(a,start.offset,end.offset)]);
  for(const [startNode,startOffset] of [[a.from,0],[a.to,a.length]] as const) {
    for(const [endNode,endOffset] of [[b.from,0],[b.to,b.length]] as const) {
      const middle=shortest(startNode,endNode);
      if(!middle)continue;
      offer([leg(a,start.offset,startOffset),...middle.map(x=>leg(x.road,x.from,x.to)),leg(b,endOffset,end.offset)]);
    }
  }
  if(!best)return null;
  const routeLegs:RouteLeg[]=best,points:CityPoint[]=[start.point];
  for(const l of routeLegs)for(const p of span(l)){
    if(dist(points[points.length-1],p)>1e-7)points.push(p);
  }
  if(dist(points[points.length-1],end.point)>1e-7)points.push(end.point);
  return Object.freeze({start,end,distance:bestDistance,
    legs:Object.freeze(routeLegs),points:Object.freeze(points)});
}
export function navigateToLandmark(from:CityPoint,id:string):CityRoute|null {
  const poi=landmark(id),node=poi?cityNode(poi.accessNode):undefined;
  return node?navigate(from,node.point):null;
}

/** North-up minimap. Aspect ratio is preserved with centered padding. */
export function minimapTransform(width:number,height:number,padding=16) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(padding)||
    padding<0||width<=padding*2||height<=padding*2)throw new RangeError("Invalid minimap viewport");
  const b=CITY_MAP.bounds,scale=Math.min((width-2*padding)/(b.maxX-b.minX),(height-2*padding)/(b.maxZ-b.minZ));
  const ox=(width-scale*(b.minX+b.maxX))/2,oy=(height-scale*(b.minZ+b.maxZ))/2;
  return Object.freeze({
    scale,
    project(p:CityPoint){return Object.freeze({x:p.x*scale+ox,y:p.z*scale+oy});},
    unproject(p:Readonly<{x:number;y:number}>){return point((p.x-ox)/scale,(p.y-oy)/scale);},
  });
}

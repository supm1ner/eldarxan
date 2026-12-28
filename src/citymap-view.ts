// Shared rendering helpers use the real procedural city graph, not a street-map image.
import {CITY_MAP, minimapTransform, navigateToLandmark, type CityPoint} from "./citymap.ts";
export const MAP_WIDTH=1000, MAP_HEIGHT=820;
export const mapProjection=minimapTransform(MAP_WIDTH,MAP_HEIGHT,48);
export const validCityPoint=(p:CityPoint|null|undefined):p is CityPoint=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
export function pathFor(points:readonly CityPoint[]) {
  let open=false;
  return points.map(p=>{
    if(!validCityPoint(p)){open=false;return ""}
    const q=mapProjection.project(p), command=open?"L":"M";open=true;
    return command+q.x.toFixed(2)+" "+q.y.toFixed(2);
  }).filter(Boolean).join(" ");
}
export function miniViewBox(position:CityPoint|null, widthMeters=1500) {
  if(!validCityPoint(position))return "0 0 "+MAP_WIDTH+" "+MAP_HEIGHT;
  const p=mapProjection.project(position);
  const span=Math.max(850,Math.min(2600,Number.isFinite(widthMeters)?widthMeters:1500))*mapProjection.scale;
  const height=span*.80;
  return [p.x-span/2,p.y-height/2,span,height].map(n=>n.toFixed(2)).join(" ");
}
export const headingDegrees=(yaw:number)=>Number.isFinite(yaw)?((yaw*180/Math.PI)%360+360)%360:0;
export function roadDistance(metres:number) {
  if(!Number.isFinite(metres)||metres<0)return "—";
  return metres>=1000?(metres/1000).toLocaleString("ru-RU",{maximumFractionDigits:1,minimumFractionDigits:1})+" км":Math.round(metres/10)*10+" м";
}
export function poiRoute(position:CityPoint|null,id:string|null) {
  if(!validCityPoint(position)||!id||!CITY_MAP.landmarks.some(p=>p.id===id))return null;
  return navigateToLandmark(position,id);
}

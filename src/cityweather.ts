import * as T from "three";
import {type Landmark} from "./citymap.ts";
import {lightSnow} from "./light-snow.ts";
export function cityWeather(parent:T.Object3D,software:boolean){
  const snow=lightSnow(parent,software,29873,false);
  return (dt:number,distance:number,speed:number,shelter?:Landmark,lamps?:readonly T.Vector4[])=>{
    if(shelter?.kind==="office")snow.shelterSize.set(15.2,12.2,14.6);else snow.shelterSize.set(14,12.15,4.25);
    if(shelter)snow.shelter.set(shelter.building.door.x,shelter.building.door.z,shelter.parking.direction.x,shelter.parking.direction.z);
    else snow.shelter.set(10000,10000,0,1);
    if(lamps)snow.setLamps(lamps);
    snow.update(dt,distance,speed);
  };
}

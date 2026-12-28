import test from "node:test";
import assert from "node:assert/strict";
import {mobilityAvoidsVehicle} from "../src/mobility-collisions.ts";
const car={x:0,z:0,yaw:0,halfWidth:.94,halfLength:2.36},r=.42;
test("mobility swept footprint prevents crossing a parked car at any step length",()=>{
  assert.equal(mobilityAvoidsVehicle({x:-4,z:0},{x:4,z:0},r,car),false);
  assert.equal(mobilityAvoidsVehicle({x:-4,z:4},{x:4,z:4},r,car),true);
  assert.equal(mobilityAvoidsVehicle({x:0,z:0},{x:0,z:0},r,car),false);
});
test("vehicle yaw and moving-NPC retreat preserve a conservative safe side",()=>{
  const turned={...car,x:12,z:17,yaw:Math.PI/2};
  assert.equal(mobilityAvoidsVehicle({x:8,z:17},{x:16,z:17},r,turned),false);
  assert.equal(mobilityAvoidsVehicle({x:8,z:20},{x:16,z:20},r,turned),true);
  assert.equal(mobilityAvoidsVehicle({x:1.2,z:0},{x:1.3,z:0},r,car),true);
  assert.equal(mobilityAvoidsVehicle({x:1.2,z:0},{x:.9,z:0},r,car),false);
});

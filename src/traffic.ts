import { clamp } from "./vehicle.ts";
import { laneCentersAt } from "./route.ts";
import type { ContactVelocity } from "./traffic-impulse.ts";
export type Temperament = "careful" | "commuter" | "touring" | "express";
type Profile = {
  kind: Temperament;
  pace: number;
  spread: number;
  headway: number;
  accel: number;
  courtesy: number;
  passAhead: number;
  traverse: number;
  rhythm: number;
};
const profiles: readonly Profile[] = [
  {
    kind: "careful",
    pace: 16,
    spread: 4,
    headway: 1.65,
    accel: 1.25,
    courtesy: 1.15,
    passAhead: 1.55,
    traverse: 1.55,
    rhythm: 0.5,
  },
  {
    kind: "commuter",
    pace: 24,
    spread: 5,
    headway: 1.25,
    accel: 2.05,
    courtesy: 1.0,
    passAhead: 2.0,
    traverse: 2.1,
    rhythm: 1.2,
  },
  {
    kind: "touring",
    pace: 30,
    spread: 5,
    headway: 1.1,
    accel: 2.5,
    courtesy: 0.95,
    passAhead: 2.3,
    traverse: 2.45,
    rhythm: 0.9,
  },
  {
    kind: "express",
    pace: 39,
    spread: 7,
    headway: 0.88,
    accel: 3.3,
    courtesy: 0.88,
    passAhead: 2.65,
    traverse: 2.85,
    rhythm: 1.9,
  },
];
export type Driver = {
  x: number;
  z: number;
  speed: number;
  passed: boolean;
  goal?: number;
  desired?: number;
  wait?: number;
  headway?: number;
  brake?: boolean;
  indicator?: number;
  vx?: number;
  personality?: Temperament;
  profile?: number;
  rhythm?: number;
  signalLead?: number;
  sense?: number;
  accel?: number;
  recycleWait?: number;
  /** Physics velocity is distinct from AI steering, so a shove survives each tick. */
  driveVX?: number;
  impactVX?: number;
  heading?: number;
  yawRate?: number;
  reaction?: number;
  recovering?: boolean;

};
export function closestLane(centers: readonly number[], x: number) {
  let best = centers[0];
  for (const c of centers) if (Math.abs(c - x) < Math.abs(best - x)) best = c;
  return best;
}
export function population(random: () => number = Math.random): Driver[] {
  // Let initial left and right lanes have different neighbours. The order is
  // not coupled to lane number; a given lane can contain any temperament.
  return Array.from({ length: 28 }, (_, i) => {
    const z = -42 - i * 16 - random() * 7;
    const lanes = laneCentersAt(-z);
    const lane = lanes[(i * 3 + Math.floor(i / 8)) % lanes.length];
    const profile =
      (i + Math.floor(i / 3) + Math.floor(i / 7)) % profiles.length;
    const p = profiles[profile],
      desired = p.pace + p.spread * random();
    return {
      x: lane,
      goal: lane,
      z,
      speed: desired * (0.9 + 0.1 * random()),
      desired,
      passed: false,
      personality: p.kind,
      profile,
      rhythm: random() * 6.28,
      headway: p.headway * (0.94 + 0.12 * random()),
      wait: random() * 2.8,
      sense: random() * 0.12,
      accel: 0,
      vx: 0,
    };
  });
}
// Relative z is negative ahead; sample both the current and intended future
// section. A fifth lane isn't a passing opportunity if it ends during the move.
export function plan(cars: Driver[], x: number, speed: number, distance = 0) {
  const player = { x, z: 0, speed, passed: false };
  const all: Driver[] = [...cars, player];
  for (const car of cars) {
    if (!car.desired || car.recovering || (car.reaction ?? 0)>0) continue;
    const p = profiles[car.profile ?? 1],
      d = distance - car.z;
    const current = laneCentersAt(d),
      future = laneCentersAt(d + Math.max(28, car.speed * 3.0));
    const usable = current.filter((l) => future.includes(l));
    if (!usable.length) continue;
    function scan(lane: number) {
      let front = 500,
        back = 500,
        leader = car.desired!,
        follower = 0;
      for (const other of all) {
        if (
          other === car ||
          Math.min(
            Math.abs(other.x - lane),
            Math.abs((other.goal ?? other.x) - lane),
          ) > 2.05
        )
          continue;
        const dz = car.z - other.z;
        if (dz >= 0 && dz < front) {
          front = dz;
          leader = other.speed;
        }
        if (dz < 0 && -dz < back) {
          back = -dz;
          follower = other.speed;
        }
      }
      return { front, back, leader, follower };
    }
    const lane = car.goal ?? car.x,
      ending = !usable.includes(lane);
    if (!ending && ((car.wait ?? 0) > 0 || Math.abs(lane - car.x) > 0.12))
      continue;
    const g = scan(lane),
      blocked = g.front < car.speed * p.passAhead && g.leader < car.desired - 1;
    const preferred = ending
      ? [closestLane(usable, lane)]
      : blocked
        ? [lane - 4, lane + 4]
        : [lane + 4];
    for (const to of preferred) {
      if (!usable.includes(to) || Math.abs(to - lane) > 4.01) continue;
      const q = scan(to);
      if (
        q.front <
          (11 + car.speed * 0.55 + Math.max(0, car.speed - q.leader) * 1.8) *
            p.courtesy ||
        q.back <
          (10 +
            q.follower * 0.54 +
            Math.max(0, q.follower - car.speed) * 2.45) *
            p.courtesy
      )
        continue;
      if (
        !ending &&
        (blocked
          ? q.front < g.front + 5
          : q.front < 80 || q.back < 45 || car.desired > 31)
      )
        continue;
      car.goal = to;
      car.indicator = Math.sign(to - car.x);
      car.signalLead = ending ? 0.18 : 0.55 * p.courtesy;
      car.wait = 4.9 * p.courtesy; // cooldown is separate from blinker lead time
      car.sense = 0;
      break;
    }
  }
}
export const trafficHeading=(car:Driver)=>car.heading??Math.atan2(car.vx??0,Math.max(5,car.speed));

export function setTrafficImpact(car:Driver,v:ContactVelocity,closing:number){
  const oldHeading=trafficHeading(car);
  car.driveVX=car.driveVX??car.vx??0;
  car.impactVX=clamp(v.vx,-10,10)-car.driveVX;
  car.vx=clamp(v.vx,-10,10);
  car.speed=clamp(v.vz,0,85);
  car.heading=oldHeading;
  car.yawRate=clamp(v.rate,-2.05,2.05);
  car.reaction=Math.max(car.reaction??0,clamp(.42+closing*.075,.42,2.15));
  car.recovering=true;
  car.indicator=0;car.signalLead=0;car.wait=Math.max(car.wait??0,1.3);
  car.sense=0;car.accel=-1.8;car.brake=true;
}
export function clearTrafficReaction(car:Driver){
  car.driveVX=car.impactVX=car.yawRate=car.heading=car.reaction=0;
  car.recovering=false;
}
export function recoverTrafficWall(car:Driver,nx:number,nz:number){
  const v=(car.vx??0)*nx+car.speed*nz;
  if(v<=0)return;
  setTrafficImpact(car,{vx:(car.vx??0)-1.06*v*nx,vz:car.speed-1.06*v*nz,
    rate:(car.yawRate??0)*.65},v);
}
function recoveryLane(car:Driver,cars:Driver[],playerX:number,playerSpeed:number,distance:number){
  const d=distance-car.z,lanes=laneCentersAt(d),future=laneCentersAt(d+Math.max(22,car.speed*2.7));
  const options=lanes.filter(l=>future.includes(l)).sort((a,b)=>Math.abs(a-car.x)-Math.abs(b-car.x));
  const player:Driver={x:playerX,z:0,speed:playerSpeed,passed:false};
  return options.find(l=>[...cars,player].every(o=>{
    if(o===car)return true;
    // Reserve any lane crossed by the recovery manoeuvre, not just endpoint.
    const x=o.x,goal=o.goal??x;
    const left=Math.min(l,car.x)-1.95,right=Math.max(l,car.x)+1.95;
    if(Math.max(x,goal)<left||Math.min(x,goal)>right)return true;
    const gap=car.z-o.z;
    const safe=gap>0?5+Math.max(0,car.speed-o.speed)*1.25:5+Math.max(0,o.speed-car.speed)*1.25;
    return Math.abs(gap)>safe;
  }));
}
function lateralMotion(car:Driver,cars:Driver[],dt:number,x:number,speed:number,distance:number,traverse:number){
  const reaction=car.reaction??0;
  if(car.recovering || reaction>0 || Math.abs(car.impactVX??0)>.025){
    car.reaction=Math.max(0,reaction-dt);
    car.impactVX=(car.impactVX??0)*Math.exp(-dt*(1.45+Math.min(car.speed,38)*.024));
    let wanted=0;
    if(car.reaction<=0){
      const lane=recoveryLane(car,cars,x,speed,distance);
      if(lane!==undefined){
        car.goal=lane;wanted=clamp((lane-car.x)*1.7,-Math.min(1.65,traverse),Math.min(1.65,traverse));
        car.indicator=Math.abs(lane-car.x)>.22?Math.sign(lane-car.x):0;
        if(Math.abs(lane-car.x)<.15 && Math.abs(car.impactVX)<.12 && Math.abs(car.yawRate??0)<.22 && Math.abs(trafficHeading(car))<.08){
          car.recovering=false;car.wait=Math.max(car.wait??0,1);car.indicator=0;
        }
      }else car.indicator=0;
    }
    car.driveVX=(car.driveVX??0)+(wanted-(car.driveVX??0))*(1-Math.exp(-dt*4.4));
    car.vx=clamp(car.driveVX+car.impactVX,-10,10);
    const heading=trafficHeading(car),aim=clamp(Math.atan2(car.vx,Math.max(4,car.speed)),-.58,.58);
    car.yawRate=clamp((car.yawRate??0)+clamp((aim-heading)*9-(car.yawRate??0)*4.4,-8,8)*dt,-2.05,2.05);
    car.heading=clamp(heading+car.yawRate*dt,-.87,.87);
    car.x+=car.vx*dt;
  }else{
    const diff=(car.goal??car.x)-car.x;
    car.vx=(car.signalLead??0)>0?0:clamp(diff*2.9,-traverse,traverse);
    car.driveVX=car.vx;car.impactVX=0;car.yawRate=0;
    car.heading=Math.atan2(car.vx,Math.max(5,car.speed));
    car.x+=car.vx*dt;if(Math.abs(diff)<.1)car.indicator=0;
  }
}

export function moveTraffic(
  cars: Driver[],
  dt: number,
  x: number,
  speed: number,
  distance = 0,
) {
  for (const car of cars) {
    // Fixtures/parked traffic without a cruise profile still respond to impacts.
    if (!car.desired) {
      if(car.recovering)lateralMotion(car,cars,dt,x,speed,distance,1.55);
      continue;
    }
    const p = profiles[car.profile ?? 1];
    car.wait = Math.max(0, (car.wait ?? 0) - dt);
    car.signalLead = Math.max(0, (car.signalLead ?? 0) - dt);
    lateralMotion(car,cars,dt,x,speed,distance,p.traverse);
    const goal=car.goal??car.x,diff=goal-car.x;
    const d = distance - car.z;
    // Stagger perception; smoothly integrate commands each fixed physics step.
    // 28 traffic cars shouldn't perform a complete neighbour scan at 120 Hz.
    car.sense = (car.sense ?? 0) - dt;
    if (car.sense <= 0 || car.accel === undefined) {
      car.sense = 0.095 + 0.025 * (car.profile ?? 1);
      let gap = 500,
        lead = car.desired;
      for (const other of cars) {
        if (other === car || other.z >= car.z) continue;
        const lateralGap = Math.min(
          Math.abs(car.x - other.x),
          Math.abs(goal - other.x),
          Math.abs(goal - (other.goal ?? other.x)),
        );
        if (lateralGap < 1.99 && car.z - other.z < gap) {
          gap = car.z - other.z;
          lead = other.speed;
        }
      }
      if (
        car.z > 0 &&
        car.z < gap &&
        Math.min(Math.abs(x - car.x), Math.abs(x - goal)) < 2
      ) {
        gap = car.z;
        lead = speed;
      }
      const cruise =
        car.desired + Math.sin(d * 0.012 + (car.rhythm ?? 0)) * p.rhythm;
      const spacing =
        2.3 +
        Math.max(
          0,
          car.speed * (car.headway ?? p.headway) +
            (car.speed * (car.speed - lead)) / (2 * Math.sqrt(p.accel * 3.2)),
        );
      const ending = !laneCentersAt(d + Math.max(18, car.speed * 2)).includes(
        goal,
      );
      car.accel = clamp(
        p.accel *
          (1 -
            (car.speed / cruise) ** 4 -
            (spacing / Math.max(0.5, gap - 4.7)) ** 2),
        -9,
        p.accel,
      );
      if (ending && car.speed > 8) car.accel = Math.min(car.accel, -3.5);
      car.brake = car.accel < -0.8;
    }
    // During the inertial slide, braking (not a lane snap or a teleport)
    // dissipates longitudinal motion. Cruise resumes after a safe recovery.
    if(car.recovering) {
      car.accel=Math.min(car.accel,(car.reaction??0)>0?-1.25:-.8);
      car.brake=true;
    }
    car.speed = Math.max(0, car.speed + car.accel * dt);
    // Stop before a lane disappears when no safe opening was found. Creep
    // only until its edge, never teleport laterally into occupied traffic.
    if (
      !car.recovering && !laneCentersAt(d + 3.2 + car.speed * dt).includes(goal) &&
      Math.abs(diff) < 0.2
    ) {
      car.speed = 0;
      car.brake = true;
    }
  }
}

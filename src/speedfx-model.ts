// Speed styling is purely visual: all inputs are read-only game simulation values.
export type SpeedFXInput = {
  speed: number; // forward metres / second, never an estimated UI value
  dt: number; // measured frame seconds
  mode: string;
  slip?: number; // radians
  boost?: boolean;
  cockpit?: boolean;
  rearLook?: boolean;
  parking?: boolean;
};
export type SpeedFXTarget = { intensity: number; drift: number; boost: number; shift: number };
export type SpeedFXState = SpeedFXTarget & { phase: number };
const finite = (n: number | undefined) => Number.isFinite(n) ? n! : 0;
export const clamp01 = (n: number) => Math.max(0, Math.min(1, finite(n)));
const smooth = (from: number, to: number, n: number) => {
  const t = clamp01((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const empty = (): SpeedFXTarget => ({ intensity: 0, drift: 0, boost: 0, shift: 0 });
export const newSpeedFXState = (): SpeedFXState => ({ ...empty(), phase: 0 });
export function targetSpeedFX(input: SpeedFXInput, enabled = true, reducedMotion = false): SpeedFXTarget {
  if (!enabled || reducedMotion || input.mode !== "drive" || input.parking || input.rearLook) return empty();
  const speed = Math.max(0, finite(input.speed));
  // Barely visible around 80 km/h; more legible on high-speed highway stretches.
  const baseline = smooth(17, 64, speed);
  const motion = smooth(17, 29, speed);
  const slip = finite(input.slip);
  const drift = smooth(.12, .53, Math.abs(slip)) * motion;
  const boost = input.boost ? motion * (1 - .5 * drift) : 0;
  return {
    intensity: clamp01(baseline + .16 * drift + .12 * boost) * (input.cockpit ? .72 : 1),
    drift,
    boost,
    shift: Math.max(-.085, Math.min(.085, -slip * .105)) * motion,
  };
}
export function stepSpeedFX(state: SpeedFXState, input: SpeedFXInput, enabled = true, reducedMotion = false) {
  const target = targetSpeedFX(input, enabled, reducedMotion);
  if (!enabled || reducedMotion || input.mode !== "drive" || input.parking || input.rearLook) {
    Object.assign(state, empty());
    return state;
  }
  const dt = Math.max(0, Math.min(.1, finite(input.dt)));
  const k = 1 - Math.exp(-dt * (target.intensity >= state.intensity ? 5 : 7));
  const tint = 1 - Math.exp(-dt * 5.8);
  state.intensity = clamp01(state.intensity + (target.intensity - state.intensity) * k);
  state.drift = clamp01(state.drift + (target.drift - state.drift) * tint);
  state.boost = clamp01(state.boost + (target.boost - state.boost) * tint);
  state.shift += (target.shift - state.shift) * tint;
  if (state.intensity > .001) state.phase += dt * (.42 + 1.35 * state.intensity);
  return state;
}
export const RAY_COUNT = 24;
export type RaySample = { x0:number; y0:number; x1:number; y1:number; alpha:number; width:number };
export const blankRay = ():RaySample => ({x0:0,y0:0,x1:0,y1:0,alpha:0,width:0});
const fract = (n:number) => n - Math.floor(n);
const hash = (i:number) => fract(Math.sin(i * 12.9898 + 78.233) * 43758.5453);
const rays = Array.from({length:RAY_COUNT}, (_,i)=>{
  const lane=Math.floor(i/2), side=i%2===0?-1:1;
  // Fixed lanes, staggered phases and varied cadence; no per-frame randomness.
  return {
    x:side<0?-.03-hash(i+80)*.05:1.03+hash(i+80)*.05,
    y:.075+lane/11*.85+(hash(i+19)-.5)*.045,
    rate:.8+hash(i+42)*.42,
    offset:fract(lane*.61803399+(side===1?.41:0)),
    width:.8+hash(i+123)*.65,
  };
});
export function sampleRay(index:number, state:SpeedFXState, out = blankRay()):RaySample {
  const ray = rays[index];
  if(!ray){out.alpha=0;return out}
  const amount = clamp01(state.intensity);
  // Vanishing point responds smoothly to signed slip; rays never sweep the center
  // of the road or imitate impact flashes.
  const vx=.5+Math.max(-.085,Math.min(.085,finite(state.shift))), vy=.46;
  const p=fract(finite(state.phase)*ray.rate+ray.offset);
  const head=.67+.54*Math.pow(p,1.55);
  const tail=Math.max(.64,head-(.045+.145*amount));
  const dx=ray.x-vx,dy=ray.y-vy;
  out.x0=vx+dx*tail;out.y0=vy+dy*tail;
  out.x1=vx+dx*head;out.y1=vy+dy*head;
  out.alpha=amount*Math.pow(Math.sin(Math.PI*p),1.45)*(.32+.14*amount);
  out.width=ray.width*(.65+.60*amount);
  return out;
}
export function speedFXSize(width:number,height:number) {
  const w=Math.max(1,finite(width)),h=Math.max(1,finite(height));
  const scale = Math.min(1,960/w,640/h,Math.sqrt(455_000/(w*h)));
  return {width:Math.max(1,Math.floor(w*scale)),height:Math.max(1,Math.floor(h*scale))};
}

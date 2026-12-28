// Distances in metres, lateral x increases to the right. The world is sampled,
// not mutated, so reverse travel and parked photo cameras see the same route.
const THREE: readonly number[] = Object.freeze([-6, -2, 2]);
const FOUR: readonly number[] = Object.freeze([-6, -2, 2, 6]);
const FIVE: readonly number[] = Object.freeze([-6, -2, 2, 6, 10]);
const smooth = (x: number) => (x = Math.max(0, Math.min(1, x)), x*x*(3-2*x));
const mod = (v: number, p: number) => (v % p + p) % p;
const bump = (s: number, start: number, end: number, ramp: number) =>
  smooth((s-start)/ramp) * smooth((end-s)/ramp);
export function roadRightAt(distance: number) {
  const s = mod(distance, 2640);
  return 8 + 4*bump(s, 540, 1100, 95) - 4*bump(s, 1750, 2230, 105);
}
export function laneCentersAt(distance: number): readonly number[] {
  const r = roadRightAt(distance);
  return r >= 11.85 ? FIVE : r >= 7.85 ? FOUR : THREE;
}
const FIRST_CAFE = 260, CAFE_GAP = 1320;
export function nearestCafe(distance: number) {
  const id = Math.round((distance-FIRST_CAFE)/CAFE_GAP);
  return { id, distance:FIRST_CAFE+id*CAFE_GAP, bayX:16, doorX:22, counterX:27 };
}
export function cafeOffset(distance: number) {
  return mod(distance - FIRST_CAFE + CAFE_GAP / 2, CAFE_GAP) - CAFE_GAP / 2;
}
export function turnoutAt(distance: number) {
  return bump(cafeOffset(distance), -85, 85, 54);
}
export function driveRightAt(distance: number) {
  const right=roadRightAt(distance);
  return right + (20 - right)*turnoutAt(distance);
}
export function roadLimitsAt(distance: number) {
  return {left:-8, right:driveRightAt(distance)};
}

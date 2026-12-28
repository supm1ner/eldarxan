// All amounts below are fictional, local arcade scores. No money enters or leaves the game.
export const SAVE_KEY = "eldarhanka:garage:1";
export const UPGRADES = ["engine", "handling", "brakes"] as const;
export type Part = typeof UPGRADES[number];
export type Levels = Record<Part, number>;
export type Action = "pass" | "drift" | "crash";
export type Progress = {
  v: 1; coins: number; earned: number; cars: Record<string, Levels>;
  bestSeries: number; passes: number; slides: number;
  lab: { day: string; round: number; bonus: number };
};
export const DAILY_LAB_LIMIT = 9;
const LIMIT = 999999999, LEVEL_MAX = 4;
const clean = (value: unknown, limit = LIMIT) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(limit, Math.floor(value))) : 0;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const carKey = (id: unknown) => typeof id === "string" && /^[a-z0-9_-]{1,40}$/i.test(id) && !["__proto__","constructor","prototype"].includes(id) ? id : "default";
const blankLevels = (): Levels => ({engine: 0, handling: 0, brakes: 0});
const blank = (): Progress => ({v: 1, coins: 0, earned: 0, cars: Object.create(null), bestSeries: 0, passes: 0, slides: 0, lab: {day: "", round: 0, bonus: 0}});
export function readProgress(raw: string | null): Progress {
  const s = blank();
  if (!raw) return s;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || value.v !== 1) return s;
    for (const key of ["coins", "earned", "bestSeries", "passes", "slides"] as const) s[key] = clean(value[key]);
    s.earned = Math.max(s.coins, s.earned);
    if (isObject(value.cars)) for (const [id, raw] of Object.entries(value.cars).slice(0, 64)) {
      if (id !== carKey(id) || !isObject(raw)) continue;
      const lvl = blankLevels();
      for (const p of UPGRADES) lvl[p] = clean(raw[p], LEVEL_MAX);
      s.cars[id] = lvl;
    }
    const l = value.lab;
    if (isObject(l) && typeof l.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.day))
      s.lab = {day:l.day, round:clean(l.round), bonus:clean(l.bonus, DAILY_LAB_LIMIT)};
  } catch { /* A broken save must not block the game. */ }
  return s;
}
export const level = (s: Progress, id: string, p: Part) => s.cars[carKey(id)]?.[p] ?? 0;
const PRICES: Record<Part, number[]> = {engine:[24,55,95,145], handling:[18,40,74,115], brakes:[15,32,62,96]};
export const price = (p: Part, lvl: number): number | null => PRICES[p]?.[lvl] ?? null;
export const FACTOR = {engine: 0.065, handling: 0.035, brakes: 0.075};
export function tuning(s: Progress, id: string): Levels {
  const values = blankLevels();
  for (const p of UPGRADES) values[p] = 1 + level(s,id,p) * FACTOR[p];
  return values;
}
export function purchase(s: Progress, id: string, p: Part): boolean {
  id = carKey(id);
  if (!UPGRADES.includes(p)) return false;
  const n = level(s,id,p), cost = price(p,n);
  if (cost === null || s.coins < cost) return false;
  (s.cars[id] ??= blankLevels())[p] = n + 1;
  s.coins -= cost;
  return true;
}
export type Run = {last: number; lastDrift: number; ended: number; series: number};
export const freshRun = (): Run => ({last:-Infinity,lastDrift:-Infinity,ended:-Infinity,series:0});
export interface Receipt {label:string; coins:number; multiplier:number; series:number; kind:Action}
export function credit(s:Progress, amount:number) {
  const add = Math.min(LIMIT - s.coins, clean(amount));
  s.coins += add; s.earned = Math.min(LIMIT, s.earned + add);
  return add;
}
export function maneuver(s:Progress, run:Run, kind:Action, quality:number, time:number): Receipt | null {
  if (!Number.isFinite(time) || time < 0 || !Number.isFinite(quality)) return null;
  if (time < Math.max(run.ended,run.last)) return null;
  const q = Math.max(0,Math.min(1,quality));
  if (kind === "crash") {
    const prior = run.series;
    Object.assign(run, freshRun(), {ended:time});
    return prior ? {label:"Серия прервана",coins:0,multiplier:1,series:0,kind} : null;
  }
  if (time - run.ended < 0.5) return null;
  // Drifts come from the fixed-step tire model, not frames; only sustained slip pays again.
  if (kind === "drift" && time - run.lastDrift < 1.24) return null;
  if (kind !== "drift" && kind !== "pass") return null;
  if (kind === "drift") run.lastDrift = time;
  run.series = time - run.last <= 4.8 ? Math.min(999,run.series + 1) : 1;
  run.last = time;
  const multiplier = Math.min(4,1 + Math.floor((run.series - 1) / 3));
  const close = q >= 0.75;
  const base = kind === "pass" ? (close ? 6 : 2) : (q >= 0.65 ? 3 : 2);
  const counter = kind === "pass" ? "passes" : "slides";
  s[counter] = Math.min(LIMIT, s[counter] + 1);
  s.bestSeries = Math.max(s.bestSeries,run.series);
  return {label:kind === "drift" ? "Дрифт" : close ? "Точный обгон" : "Обгон",coins:credit(s,base*multiplier),multiplier,series:run.series,kind};
}
export function prepareDay(s:Progress, today:string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(today) && (!s.lab.day || today > s.lab.day))
    s.lab = {day:today,round:0,bonus:0};
}
export type Chart = {id:string; values:number[]; answer:"up"|"down"; next:number};
// Synthetic traces alternate directions by a seeded lesson; enough preceding samples
// demonstrate a readable momentum pattern. This never reads market prices.
export function chart(s:Progress): Chart {
  const round = s.lab.round;
  let seed=2166136261;
  for (const c of s.lab.day + "/" + round) seed=Math.imul(seed ^ c.charCodeAt(0),16777619)>>>0;
  const rng=() => {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const sign=rng()<.5?-1:1, slope=1.8 + rng()*1.4;
  const y=[50];
  for(let i=1;i<=16;i++) y.push(y[i-1] + (i < 10 ? Math.sin(i*.8 + round%6)*3 : sign*slope) + (rng()-.5)*2.8);
  const next=y[16]+sign*(1.6+rng()*2.1);
  return {id:s.lab.day+"/"+round,values:y,answer:sign>0?"up":"down",next};
}
export function answer(s:Progress, id:string, guess:Chart["answer"]) {
  const lesson=chart(s);
  if (id!==lesson.id || !s.lab.day || !["up","down"].includes(guess)) return null;
  if(s.lab.round>=LIMIT) return null;
  s.lab.round++;
  const correct = guess === lesson.answer;
  const coins = correct ? credit(s,Math.min(3, DAILY_LAB_LIMIT-s.lab.bonus)) : 0;
  s.lab.bonus+=coins;
  return {correct,coins};
}

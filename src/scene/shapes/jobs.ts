import { ergs, ground } from './land';
import { first, second } from './letters';
import { flora } from './plants';
import { ranch, town, waymark } from './places';
import { camp, oasis, oilfield, outcrop, station, telegraph } from './props';
import { rocks } from './rocks';

/**
 * Everything in the landscape that has to be worked out before it can be drawn. None of it touches the page or the
 * graphics card, so it runs in workers (worker.ts); `fine` false makes the lighter shapes for small devices.
 * What stands on the scree (plants, telegraph poles) needs the rocks to have been made in the same place.
 */
let made = false;
const onRocks = <T,>(fine: boolean, f: () => T): T => { if (!made) { rocks(fine); made = true; } return f(); };
export const JOBS = {
  ground: (fine: boolean) => ground(fine),
  dunes: (fine: boolean) => ergs(fine),
  rocks: (fine: boolean) => { made = true; return rocks(fine); },
  flora: (fine: boolean) => onRocks(fine, () => flora(fine)),
  telegraph: (fine: boolean) => onRocks(fine, telegraph),
  outcrop: () => outcrop(),
  station: () => station(),
  oilfield: () => oilfield(),
  town: () => town(),
  waymark: () => waymark(),
  second: () => second(),
  oasis: (fine: boolean) => oasis(fine),
  first: () => first(),
  ranch: () => ranch(),
  camp: () => camp(),
};
export type Job = keyof typeof JOBS;
export type Shape<K extends Job> = ReturnType<(typeof JOBS)[K]>;

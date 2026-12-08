import { RAD_PER_GAP_PX } from "./jump-log-summary";

/**
 * Training mode: what a lean error costs on each hill, in metres for one gap pixel (0.05 rad) too little and too
 * much over the flight after its first second. Measured in the simulation: the coach's jump against the same jump
 * leaning a pixel less or more, 90 winds on the original's hills and 40 on this game's own.
 */
const LEAN_COST_M: Readonly<Record<string, readonly [number, number]>> = {
  "original-1": [2.3, 6.8],
  "original-2": [16.6, 36.2],
  "original-3": [4.8, 12.2],
  "original-4": [40.2, 52.2],
  "original-5": [0.4, 2.2],
  "original-6": [12.2, 26.0],
  "original-7": [7.2, 23.6],
  "original-8": [0.5, 1.3],
  "original-9": [11.4, 24.2],
  "original-10": [2.5, 7.9],
  "original-11": [9.5, 24.5],
  "original-12": [0.1, 0.0],
  "original-13": [3.0, 7.3],
  "original-14": [11.1, 26.1],
  "original-15": [0.9, 4.5],
  "original-16": [27.4, 50.9],
  "original-17": [3.8, 9.3],
  "original-18": [0.8, 2.5],
  "original-19": [15.8, 36.6],
  "original-20": [5.0, 13.4],
  "original-21": [9.6, 28.5],
  "original-22": [1.0, 5.2],
  "original-23": [0.8, 1.3],
  "original-24": [9.0, 18.9],
  "original-25": [5.0, 16.4],
  "original-26": [3.4, 7.8],
  "original-27": [26.9, 57.6],
  "original-28": [3.0, 11.8],
  "original-29": [4.7, 10.2],
  "original-30": [9.2, 23.8],
  "original-31": [5.2, 18.0],
  "original-32": [22.5, 44.5],
  "original-33": [4.5, 11.1],
  "original-34": [1.4, 3.1],
  "original-35": [1.4, 5.0],
  "original-36": [4.1, 8.6],
  "original-37": [1.7, 4.4],
  "own-3": [1.6, 5.2],
  "own-14": [0.1, 0.9],
  "own-15": [0.2, 1.1],
  "own-16": [0.4, 2.2],
  "own-17": [0.5, 2.5],
  "own-18": [1.0, 3.5],
  "own-19": [1.3, 4.8],
  "own-20": [1.2, 6.6],
  "own-21": [2.3, 5.6],
  "own-22": [1.5, 8.4],
  "own-23": [2.7, 8.5],
  "own-24": [4.2, 11.5],
  "own-25": [6.3, 16.0],
  "own-26": [5.5, 18.3],
  "own-27": [8.8, 20.3],
  "own-28": [11.9, 25.4],
  "own-29": [12.6, 30.6],
  "own-30": [15.2, 30.6],
  "own-31": [17.7, 36.6],
  "own-32": [23.6, 48.6],
  "own-33": [29.9, 57.5],
  "own-34": [33.4, 65.9],
  "own-35": [38.6, 82.5],
};

/** By K point, for a hill not measured: this game's own hills in order of size. */
const BY_K: readonly (readonly [number, number, number])[] = [
  [50, 0.1, 0.9],
  [60, 0.2, 1.1],
  [70, 0.4, 2.2],
  [75, 0.5, 2.5],
  [85, 1.0, 3.5],
  [90, 1.6, 5.2],
  [95, 1.3, 4.8],
  [100, 1.2, 6.6],
  [105, 2.3, 5.6],
  [115, 1.5, 8.4],
  [120, 2.7, 8.5],
  [135, 4.2, 11.5],
  [140, 6.3, 16.0],
  [160, 5.5, 18.3],
  [170, 8.8, 20.3],
  [185, 11.9, 25.4],
  [200, 12.6, 30.6],
  [215, 15.2, 30.6],
  [230, 17.7, 36.6],
  [245, 23.6, 48.6],
  [265, 29.9, 57.5],
  [285, 33.4, 65.9],
  [300, 38.6, 82.5],
];

function costOf(hillId: string, kPointM: number): readonly [number, number] {
  const known = LEAN_COST_M[hillId];
  if (known !== undefined) return known;
  const after = BY_K.findIndex(([k]) => k >= kPointM);
  if (after <= 0) {
    const [, less, more] = BY_K[after === 0 ? 0 : BY_K.length - 1] ?? [0, 0, 0];
    return [less, more];
  }
  const [k0, a0, m0] = BY_K[after - 1] ?? [0, 0, 0];
  const [k1, a1, m1] = BY_K[after] ?? [0, 0, 0];
  const f = (kPointM - k0) / (k1 - k0);
  return [a0 + (a1 - a0) * f, m0 + (m1 - m0) * f];
}

/**
 * About how many metres a mean lean error of `errorRad` (lean minus target, after the first second) cost: the
 * measured cost of a pixel, growing with the square of the error.
 */
export function leanLossM(hillId: string, kPointM: number, errorRad: number): number {
  const [less, more] = costOf(hillId, kPointM);
  const px = errorRad / RAD_PER_GAP_PX;
  return (px < 0 ? less : more) * px * px;
}

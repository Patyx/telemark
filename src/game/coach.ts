import type { HillProfile } from "../sim/hill-profile";
import { terrainYM } from "../sim/hill-profile";
import { PHASE, type FrameInput, type JumpLogicState } from "../sim/jump-logic";
import type { InputContext } from "../sim/jump-sim";
import type { JumperState } from "../sim/jumper-step";
import { FRAME_DT_S } from "../sim/physics-constants";

/**
 * Training mode (not in the original): what a good jump does on a hill, found by sweeping the simulation over
 * the project's 23 hills (K50 to K300) in head, calm and tail wind. The targets are smoothed by hill size so they
 * also apply to the original's hills, which were not swept.
 */

/** Wind along the hill in m/s (positive blows down the hill, from behind) above which it counts as tail wind. */
const WIND_CLASS_MPS = 1;
export type WindClass = "head" | "calm" | "tail";

export function windClassOf(alongMPerS: number): WindClass {
  if (alongMPerS < -WIND_CLASS_MPS) return "head";
  if (alongMPerS > WIND_CLASS_MPS) return "tail";
  return "calm";
}

/** Lean is the forward tilt of the body: the opposite of the simulation's body angle. */
export const leanOf = (logic: Pick<JumpLogicState, "bodyAngleRad">): number => -logic.bodyAngleRad;

/** How far from the target lean still counts as on target (half a step of the sweep). */
export const LEAN_TOLERANCE_RAD = 0.0125;
/** From this lean on the gap reads 4 px and the distance falls off sharply. */
export const LEAN_TOO_MUCH_RAD = 0.3625;

export interface CoachPlan {
  /** Frames before the lip to press both buttons for the takeoff. */
  aimFrames: number;
  /** Lean for the first `earlyFlightS` of the flight. */
  earlyLeanRad: number;
  earlyFlightS: number;
  /** Lean for the rest of the flight. */
  leanRad: number;
  /**
   * Press for the landing this long before touchdown, judged from how fast the gap to the slope closes. A fixed
   * height failed on hills where the jumper glides in flat: from 1.6 m it took up to 0.55 s to touch down, and a
   * preparation that long is a fall by itself.
   */
  landLeadS: number;
  /** Both buttons at once for the landing (flying hills in head or calm wind). */
  twoFooted: boolean;
  /** No landing press before this much flight time (the knoll of a big hill is close under the lip). */
  landAfterS: number;
  /** A lean tuned for this very hill that follows the flight (height, speed); null: the fixed lean above. */
  tuned: TunedLean | null;
}

/**
 * A lean tuned for one hill: `early` for the first second, then
 * base + perHeightM * (height above the slope - 3 m) + perSpeedGainMPerS * (speed - speed at takeoff)
 *      + perSinkMPerS * (downward speed), kept within 0.1..0.45 rad.
 */
interface TunedLean {
  /** The press point for the takeoff, when the search found a better one than the default. */
  aimFrames?: number;
  early: number;
  base: number;
  perHeightM: number;
  perSpeedGainMPerS: number;
  perSinkMPerS: number;
}

/**
 * Leans (and, where it helped, the takeoff press point) tuned per hill by a search over the game's own random
 * winds (24 seeds) with the landing pressed 0.4 s before touchdown, kept only where they beat the fixed lean on
 * 60 other winds without more falls: 21 of the 23 own hills and 35 of the original's 37 (read from the player's
 * Dsj.exe; the ids are the original's hill numbers). The gain on those 60 winds is noted per hill. The rest keep
 * the fixed lean.
 */
const TUNED_LEAN: Readonly<Record<string, TunedLean>> = {
  "own-14": { early: 0.1799, base: 0.2726, perHeightM: 0.04907, perSpeedGainMPerS: 0.02664, perSinkMPerS: 0.00458 }, // K50: +0.7 m, +1.3 pts
  "own-15": { early: 0.1479, base: 0.2649, perHeightM: 0.00931, perSpeedGainMPerS: -0.01138, perSinkMPerS: 0.00413 }, // K60: +1.0 m, +1.9 pts
  "own-16": { early: 0.2219, base: 0.3007, perHeightM: -0.00169, perSpeedGainMPerS: -0.01463, perSinkMPerS: 0.00306 }, // K70: +1.1 m, +1.9 pts
  "own-17": { early: 0.1801, base: 0.3075, perHeightM: 0.00645, perSpeedGainMPerS: 0.00092, perSinkMPerS: 0.00128 }, // K75: +1.4 m, +2.9 pts
  "own-18": { early: 0.2145, base: 0.3518, perHeightM: -0.00173, perSpeedGainMPerS: 0.00796, perSinkMPerS: -0.00003 }, // K85: +0.9 m, +1.9 pts
  "own-3": { early: 0.2249, base: 0.3439, perHeightM: 0.00014, perSpeedGainMPerS: 0.0076, perSinkMPerS: 0.0 }, // K90: +1.4 m, +3.0 pts
  "own-19": { early: 0.2187, base: 0.3468, perHeightM: -0.00308, perSpeedGainMPerS: -0.00264, perSinkMPerS: 0.0 }, // K95: +1.1 m, +1.9 pts
  "own-20": { early: 0.2004, base: 0.3503, perHeightM: -0.00227, perSpeedGainMPerS: 0.00092, perSinkMPerS: -0.00028 }, // K100: +1.5 m, +2.7 pts
  "own-21": { early: 0.2034, base: 0.3382, perHeightM: 0.00014, perSpeedGainMPerS: -0.0055, perSinkMPerS: 0.00019 }, // K105: +1.6 m, +2.8 pts
  "own-22": { early: 0.2136, base: 0.3166, perHeightM: 0.00269, perSpeedGainMPerS: -0.00771, perSinkMPerS: 0.0013 }, // K115: +1.6 m, +3.0 pts
  "own-23": { early: 0.2309, base: 0.3419, perHeightM: -0.0007, perSpeedGainMPerS: -0.00716, perSinkMPerS: 0.00022 }, // K120: +2.0 m, +3.5 pts
  "own-24": { early: 0.2606, base: 0.3415, perHeightM: 0.00171, perSpeedGainMPerS: 0.00563, perSinkMPerS: -0.00016 }, // K135: +2.7 m, +4.6 pts
  "own-25": { early: 0.2364, base: 0.3429, perHeightM: 0.00031, perSpeedGainMPerS: 0.00821, perSinkMPerS: 0.0 }, // K140: +1.0 m, +1.9 pts
  "own-26": { early: 0.2446, base: 0.344, perHeightM: 0.00087, perSpeedGainMPerS: 0.00982, perSinkMPerS: 0.0 }, // K160: +0.9 m, +0.9 pts
  "own-27": { early: 0.2242, base: 0.3471, perHeightM: -0.00041, perSpeedGainMPerS: 0.00318, perSinkMPerS: 0.0 }, // K170: +0.7 m, +0.8 pts
  "own-28": { early: 0.2692, base: 0.3503, perHeightM: -0.00084, perSpeedGainMPerS: 0.00639, perSinkMPerS: -0.00009 }, // K185: +0.3 m, +0.5 pts
  "own-29": { early: 0.2572, base: 0.3477, perHeightM: 0.0, perSpeedGainMPerS: 0.00129, perSinkMPerS: 0.0 }, // K200: +0.6 m, +0.8 pts
  "own-30": { early: 0.2559, base: 0.3512, perHeightM: -0.00073, perSpeedGainMPerS: 0.00429, perSinkMPerS: 0.0 }, // K215: +0.4 m, +0.6 pts
  "own-33": { early: 0.2709, base: 0.349, perHeightM: -0.00037, perSpeedGainMPerS: 0.00308, perSinkMPerS: 0.00003 }, // K265: +0.3 m, +0.3 pts
  "own-34": { early: 0.2867, base: 0.3517, perHeightM: -0.00072, perSpeedGainMPerS: -0.00502, perSinkMPerS: -0.00004 }, // K285: +0.3 m, +0.4 pts
  "own-35": { early: 0.3106, base: 0.347, perHeightM: -0.00016, perSpeedGainMPerS: -0.001, perSinkMPerS: 0.00016 }, // K300: +0.8 m, +0.9 pts
  "original-18": {
    early: 0.1557,
    base: 0.2933,
    perHeightM: 0.00984,
    perSpeedGainMPerS: 0.00636,
    perSinkMPerS: 0.00293,
  }, // K60: +1.5 m, +3.3 pts
  "original-34": {
    early: 0.2074,
    base: 0.3122,
    perHeightM: 0.00667,
    perSpeedGainMPerS: -0.0147,
    perSinkMPerS: 0.00181,
  }, // K65: +2.1 m, +3.9 pts
  "original-5": {
    early: 0.1887,
    base: 0.2989,
    perHeightM: -0.0007,
    perSpeedGainMPerS: -0.00897,
    perSinkMPerS: 0.00307,
  }, // K70: +0.9 m, +1.6 pts
  "original-22": {
    early: 0.1368,
    base: 0.3198,
    perHeightM: 0.00153,
    perSpeedGainMPerS: 0.01434,
    perSinkMPerS: 0.00168,
  }, // K75: +2.7 m, +5.5 pts
  "original-8": {
    early: 0.1287,
    base: 0.3141,
    perHeightM: -0.01699,
    perSpeedGainMPerS: -0.00287,
    perSinkMPerS: 0.00253,
  }, // K80: +1.3 m, +2.6 pts
  "original-26": {
    early: 0.2724,
    base: 0.3201,
    perHeightM: 0.00325,
    perSpeedGainMPerS: 0.00938,
    perSinkMPerS: 0.00178,
  }, // K85: +2.1 m, +4.0 pts
  "original-35": {
    early: 0.2233,
    base: 0.3559,
    perHeightM: -0.00435,
    perSpeedGainMPerS: 0.00264,
    perSinkMPerS: -0.00028,
  }, // K85: +1.3 m, +2.7 pts
  "original-37": {
    early: 0.237,
    base: 0.3362,
    perHeightM: -0.00097,
    perSpeedGainMPerS: -0.00818,
    perSinkMPerS: 0.00068,
  }, // K85: +1.0 m, +1.9 pts
  "original-15": {
    early: 0.1602,
    base: 0.3262,
    perHeightM: 0.00409,
    perSpeedGainMPerS: -0.00743,
    perSinkMPerS: 0.00077,
  }, // K90: +1.3 m, +2.6 pts
  "original-10": {
    early: 0.2019,
    base: 0.2901,
    perHeightM: 0.00553,
    perSpeedGainMPerS: 0.00084,
    perSinkMPerS: 0.00282,
  }, // K95: +2.5 m, +4.5 pts
  "original-29": {
    early: 0.2424,
    base: 0.3337,
    perHeightM: 0.00193,
    perSpeedGainMPerS: 0.00304,
    perSinkMPerS: 0.00051,
  }, // K100: +3.1 m, +5.6 pts
  "original-1": { early: 0.1814, base: 0.3094, perHeightM: 0.00304, perSpeedGainMPerS: 0.01982, perSinkMPerS: 0.00195 }, // K105: +2.1 m, +3.7 pts
  "original-36": {
    early: 0.2697,
    base: 0.3167,
    perHeightM: 0.00279,
    perSpeedGainMPerS: 0.01177,
    perSinkMPerS: 0.00156,
  }, // K105: +2.2 m, +3.8 pts
  "original-23": { early: 0.1112, base: 0.387, perHeightM: -0.02871, perSpeedGainMPerS: 0.0048, perSinkMPerS: -0.0044 }, // K110: +6.5 m, +11.3 pts
  "original-13": {
    early: 0.2126,
    base: 0.3053,
    perHeightM: 0.00219,
    perSpeedGainMPerS: 0.00671,
    perSinkMPerS: 0.00213,
  }, // K120: +2.1 m, +3.8 pts
  "original-33": {
    early: 0.2338,
    base: 0.342,
    perHeightM: -0.00155,
    perSpeedGainMPerS: -0.00158,
    perSinkMPerS: 0.0003,
  }, // K120: +2.6 m, +4.5 pts
  "original-17": {
    early: 0.2219,
    base: 0.3549,
    perHeightM: -0.00516,
    perSpeedGainMPerS: 0.00431,
    perSinkMPerS: 0.00025,
  }, // K125: +2.5 m, +4.2 pts
  "original-6": { early: 0.2546, base: 0.3443, perHeightM: -0.00002, perSpeedGainMPerS: 0.00743, perSinkMPerS: 0.0 }, // K130: +6.8 m, +12.3 pts
  "original-3": { early: 0.2457, base: 0.3473, perHeightM: -0.0005, perSpeedGainMPerS: 0.00137, perSinkMPerS: 0.0 }, // K135: +3.3 m, +5.9 pts
  "original-20": {
    early: 0.2223,
    base: 0.342,
    perHeightM: 0.00156,
    perSpeedGainMPerS: -0.00166,
    perSinkMPerS: 0.00003,
  }, // K140: +0.8 m, +1.3 pts
  "original-25": {
    early: 0.1897,
    base: 0.3483,
    perHeightM: -0.002,
    perSpeedGainMPerS: -0.01249,
    perSinkMPerS: -0.00017,
  }, // K145: +1.5 m, +1.9 pts
  "original-31": {
    aimFrames: 14,
    early: 0.2189,
    base: 0.3463,
    perHeightM: -0.00118,
    perSpeedGainMPerS: -0.0003,
    perSinkMPerS: -0.00012,
  }, // K150: +1.2 m, +1.5 pts
  "original-14": {
    early: 0.2245,
    base: 0.3429,
    perHeightM: 0.00056,
    perSpeedGainMPerS: -0.00216,
    perSinkMPerS: 0.00009,
  }, // K155: +1.0 m, +1.1 pts
  "original-28": {
    early: 0.2324,
    base: 0.3481,
    perHeightM: -0.00283,
    perSpeedGainMPerS: -0.00033,
    perSinkMPerS: 0.00031,
  }, // K160: +0.9 m, +1.1 pts
  "original-7": {
    aimFrames: 14,
    early: 0.1965,
    base: 0.3525,
    perHeightM: -0.00137,
    perSpeedGainMPerS: -0.00567,
    perSinkMPerS: -0.00023,
  }, // K165: +2.7 m, +3.3 pts
  "original-2": {
    early: 0.2746,
    base: 0.3501,
    perHeightM: -0.00006,
    perSpeedGainMPerS: -0.0057,
    perSinkMPerS: -0.00015,
  }, // K170: +0.2 m, +0.3 pts
  "original-19": {
    early: 0.2597,
    base: 0.3474,
    perHeightM: 0.00055,
    perSpeedGainMPerS: -0.00434,
    perSinkMPerS: -0.00015,
  }, // K180: +0.6 m, +0.7 pts
  "original-24": { early: 0.2431, base: 0.35, perHeightM: 0.00022, perSpeedGainMPerS: 0.00242, perSinkMPerS: -0.00023 }, // K185: +0.4 m, +0.1 pts
  "original-11": {
    aimFrames: 14,
    early: 0.2425,
    base: 0.35,
    perHeightM: 0.00083,
    perSpeedGainMPerS: -0.00026,
    perSinkMPerS: -0.00028,
  }, // K190: +0.4 m, +0.5 pts
  "original-30": {
    early: 0.2645,
    base: 0.349,
    perHeightM: -0.0002,
    perSpeedGainMPerS: 0.00407,
    perSinkMPerS: -0.00008,
  }, // K200: +0.3 m, +0.6 pts
  "original-27": {
    aimFrames: 14,
    early: 0.2425,
    base: 0.348,
    perHeightM: -0.00076,
    perSpeedGainMPerS: 0.00306,
    perSinkMPerS: -0.00008,
  }, // K205: +1.0 m, +1.5 pts
  "original-9": {
    early: 0.2403,
    base: 0.3508,
    perHeightM: -0.00053,
    perSpeedGainMPerS: 0.00604,
    perSinkMPerS: -0.0002,
  }, // K210: +0.6 m, +0.6 pts
  "original-4": {
    aimFrames: 14,
    early: 0.2851,
    base: 0.3489,
    perHeightM: -0.00009,
    perSpeedGainMPerS: -0.00644,
    perSinkMPerS: 0.0,
  }, // K220: +0.7 m, +0.9 pts
  "original-21": {
    aimFrames: 12,
    early: 0.2169,
    base: 0.3463,
    perHeightM: 0.00223,
    perSpeedGainMPerS: 0.00587,
    perSinkMPerS: -0.0003,
  }, // K230: -0.5 m, +0.3 pts
  "original-16": { early: 0.2811, base: 0.3476, perHeightM: 0.0, perSpeedGainMPerS: 0.0022, perSinkMPerS: -0.00001 }, // K240: +0.6 m, +0.5 pts
};

/** The plan for a hill of K point `kPointM` with the wind along the hill `alongMPerS` (positive: tail). */
export function coachPlan(kPointM: number, alongMPerS: number, hillId?: string): CoachPlan {
  const wind = windClassOf(alongMPerS);
  let leanRad: number;
  if (kPointM < 80) leanRad = 0.275;
  else if (kPointM < 140) leanRad = wind === "head" ? 0.3 : 0.325;
  else leanRad = 0.35;
  const easesFirstSecond = kPointM >= 85;
  const flying = kPointM >= 185;
  const tuned = hillId === undefined ? null : (TUNED_LEAN[hillId] ?? null);
  return {
    aimFrames: tuned?.aimFrames ?? (kPointM <= 140 ? 14 : 13),
    earlyLeanRad: tuned?.early ?? (easesFirstSecond ? (wind === "head" ? 0.3 : 0.25) : leanRad),
    earlyFlightS: 1,
    leanRad: tuned?.base ?? leanRad,
    tuned,
    landLeadS: LAND_LEAD_S,
    twoFooted: flying && wind !== "tail",
    landAfterS: flying ? 2 : kPointM >= 135 ? 1 : 0,
  };
}

/** How long before touchdown the coach presses for the landing (0.25 s fell often; 0.4 s nearly never). */
const LAND_LEAD_S = 0.4;
/** Below this closing speed towards the slope, in m/s, the jumper is not coming down onto it. */
const MIN_CLOSING_MPS = 0.05;

/** The reference height of a tuned lean, in metres above the slope. */
const TUNED_HEIGHT_M = 3;
const clampLean = (lean: number) => Math.max(0.1, Math.min(0.45, lean));

/**
 * The lean the plan wants in each frame of one jump's flight. A tuned lean follows the height above the slope
 * and the speed (measured from the takeoff on), so a target belongs to one jump.
 */
export function createLeanTarget(
  plan: CoachPlan,
  hill: HillProfile,
): (
  logic: Pick<JumpLogicState, "flightTimeS">,
  jumper: Pick<JumperState, "xM" | "yM" | "speedMPerS" | "vyMPerS">,
) => number {
  let takeoffSpeed: number | null = null;
  return (logic, jumper) => {
    takeoffSpeed ??= jumper.speedMPerS;
    if (logic.flightTimeS < plan.earlyFlightS) return plan.earlyLeanRad;
    const t = plan.tuned;
    if (t === null) return plan.leanRad;
    const heightM = jumper.yM - terrainYM(hill, jumper.xM);
    return clampLean(
      t.base +
        t.perHeightM * (heightM - TUNED_HEIGHT_M) +
        t.perSpeedGainMPerS * (jumper.speedMPerS - takeoffSpeed) +
        t.perSinkMPerS * jumper.vyMPerS,
    );
  };
}

/** Frames until the jumper reaches the lip at the present speed; negative past it. */
export function framesToLip(jumper: Pick<JumperState, "xM" | "vxMPerS">, hill: HillProfile): number {
  return (hill.takeoffXM - jumper.xM) / Math.max(jumper.vxMPerS, 0.1) / FRAME_DT_S;
}

/** Wind along the hill: the simulation's x component (positive down the hill). */
export const windAlong = (wind: { xMPerS: number }): number => wind.xMPerS;

const MOTION_LIMIT = 127;

/**
 * The coach's hands: an input source that jumps the plan, leaving the gate in the frame `gateFrame` gives
 * (null: not yet). The plan is fixed from the wind when the jumper crouches.
 */
export function coachHands(
  hill: HillProfile,
  kPointM: number,
  hillId: string,
  gateFrame: () => number | null,
  windNow: () => { xMPerS: number },
): (frame: number, at: InputContext) => FrameInput {
  let plan: CoachPlan | null = null;
  let leanTarget: ReturnType<typeof createLeanTarget> | null = null;
  let pressed = false;
  let lastHeightM: number | null = null;
  return (frame, { logic, jumper }) => {
    const input = { left: false, right: false, dy: 0 };
    if (logic.phase === PHASE.gate) {
      const gate = gateFrame();
      input.left = gate !== null && frame >= gate;
      return input;
    }
    plan ??= logic.phase >= PHASE.crouch ? coachPlan(kPointM, windAlong(windNow()), hillId) : null;
    if (plan === null) return input;
    if ((logic.phase === PHASE.crouch || logic.phase === PHASE.takeoff) && !jumper.airborne) {
      if (pressed || (logic.phase === PHASE.crouch && framesToLip(jumper, hill) <= plan.aimFrames)) {
        pressed = true;
        input.left = true;
        input.right = true;
      }
      return input;
    }
    if (logic.phase === PHASE.flightHold || logic.phase === PHASE.flight) {
      leanTarget ??= createLeanTarget(plan, hill);
      const target = leanTarget(logic, jumper);
      const dy = Math.round((logic.bodyAngleRad + target) / (FRAME_DT_S * 1.5));
      input.dy = Math.max(-MOTION_LIMIT - 1, Math.min(MOTION_LIMIT, dy));
      const heightM = jumper.yM - terrainYM(hill, jumper.xM);
      const closingMPerS = lastHeightM === null ? 0 : (lastHeightM - heightM) / FRAME_DT_S;
      lastHeightM = heightM;
      const touchdownSoon = closingMPerS > MIN_CLOSING_MPS && heightM / closingMPerS <= plan.landLeadS;
      if (logic.phase === PHASE.flight && touchdownSoon && logic.flightTimeS >= plan.landAfterS) {
        input.right = true;
        input.left = plan.twoFooted;
      }
    }
    return input;
  };
}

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
  /** Height above the slope at which to press for the landing. */
  landHeightM: number;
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
  early: number;
  base: number;
  perHeightM: number;
  perSpeedGainMPerS: number;
  perSinkMPerS: number;
}

/**
 * Leans tuned per hill by a search over the game's own random winds (24 seeds), kept only where they beat the
 * fixed lean on 60 other winds without more falls. K160, K170 and K265 keep the fixed lean (no gain there), and
 * so do the original's hills, which were not searched.
 */
const TUNED_LEAN: Readonly<Record<string, TunedLean>> = {
  "own-14": { early: 0.1328, base: 0.3165, perHeightM: 0.00939, perSpeedGainMPerS: 0.0034, perSinkMPerS: 0.00255 }, // K50: +0.8 m, +1.4 pts on 60 unseen winds
  "own-15": { early: 0.1566, base: 0.2805, perHeightM: 0.01785, perSpeedGainMPerS: 0.00264, perSinkMPerS: 0.00204 }, // K60: +1.1 m, +2.0 pts on 60 unseen winds
  "own-16": { early: 0.1996, base: 0.2875, perHeightM: 0.01194, perSpeedGainMPerS: -0.00216, perSinkMPerS: 0.00296 }, // K70: +1.2 m, +2.4 pts on 60 unseen winds
  "own-17": { early: 0.2202, base: 0.2842, perHeightM: 0.00864, perSpeedGainMPerS: 0.00302, perSinkMPerS: 0.00277 }, // K75: +1.3 m, +2.5 pts on 60 unseen winds
  "own-18": { early: 0.2112, base: 0.2377, perHeightM: 0.02453, perSpeedGainMPerS: -0.01947, perSinkMPerS: 0.00157 }, // K85: +0.6 m, +2.7 pts on 60 unseen winds
  "own-3": { early: 0.2077, base: 0.3423, perHeightM: 0.00011, perSpeedGainMPerS: 0.00601, perSinkMPerS: 0.00013 }, // K90: +1.4 m, +2.6 pts on 60 unseen winds
  "own-19": { early: 0.2247, base: 0.3164, perHeightM: 0.00223, perSpeedGainMPerS: 0.00426, perSinkMPerS: 0.00125 }, // K95: +1.2 m, +1.9 pts on 60 unseen winds
  "own-20": { early: 0.1723, base: 0.3421, perHeightM: -0.00338, perSpeedGainMPerS: 0.00134, perSinkMPerS: 0.00032 }, // K100: +1.7 m, +3.2 pts on 60 unseen winds
  "own-21": { early: 0.2123, base: 0.3271, perHeightM: 0.00386, perSpeedGainMPerS: -0.00088, perSinkMPerS: 0.00067 }, // K105: +1.6 m, +2.5 pts on 60 unseen winds
  "own-22": { early: 0.1787, base: 0.313, perHeightM: 0.00144, perSpeedGainMPerS: -0.00863, perSinkMPerS: 0.0017 }, // K115: +1.8 m, +3.1 pts on 60 unseen winds
  "own-23": { early: 0.191, base: 0.3193, perHeightM: 0.00252, perSpeedGainMPerS: -0.00109, perSinkMPerS: 0.00078 }, // K120: +2.0 m, +3.4 pts on 60 unseen winds
  "own-24": { early: 0.3186, base: 0.3332, perHeightM: 0.00392, perSpeedGainMPerS: -0.00612, perSinkMPerS: -0.00101 }, // K135: +0.8 m, +1.4 pts on 60 unseen winds
  "own-25": { early: 0.2027, base: 0.345, perHeightM: -0.00047, perSpeedGainMPerS: 0.01076, perSinkMPerS: 0.0 }, // K140: +1.4 m, +2.6 pts on 60 unseen winds
  "own-28": { early: 0.241, base: 0.3476, perHeightM: -0.00051, perSpeedGainMPerS: 0.00633, perSinkMPerS: 0.0 }, // K185: +0.8 m, +0.8 pts on 60 unseen winds
  "own-29": { early: 0.2388, base: 0.3449, perHeightM: 0.00026, perSpeedGainMPerS: -0.00068, perSinkMPerS: 0.0 }, // K200: +1.1 m, +1.4 pts on 60 unseen winds
  "own-30": { early: 0.2589, base: 0.3536, perHeightM: -0.00142, perSpeedGainMPerS: 0.00193, perSinkMPerS: 0.0 }, // K215: +0.6 m, +0.5 pts on 60 unseen winds
  "own-31": { early: 0.2669, base: 0.3467, perHeightM: 0.0, perSpeedGainMPerS: 0.0073, perSinkMPerS: 0.0 }, // K230: +0.5 m, +0.4 pts on 60 unseen winds
  "own-32": { early: 0.259, base: 0.3467, perHeightM: 0.0, perSpeedGainMPerS: 0.00585, perSinkMPerS: 0.0 }, // K245: +0.4 m, +0.4 pts on 60 unseen winds
  "own-34": { early: 0.2865, base: 0.3452, perHeightM: 0.00004, perSpeedGainMPerS: 0.00133, perSinkMPerS: 0.00014 }, // K285: +0.5 m, +0.5 pts on 60 unseen winds
  "own-35": { early: 0.2887, base: 0.35, perHeightM: -0.00097, perSpeedGainMPerS: -0.00053, perSinkMPerS: 0.00013 }, // K300: +0.6 m, +0.7 pts on 60 unseen winds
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
    aimFrames: kPointM <= 140 ? 14 : 13,
    earlyLeanRad: tuned?.early ?? (easesFirstSecond ? (wind === "head" ? 0.3 : 0.25) : leanRad),
    earlyFlightS: 1,
    leanRad: tuned?.base ?? leanRad,
    tuned,
    landHeightM: flying && wind !== "tail" ? 3 : 1.6,
    twoFooted: flying && wind !== "tail",
    landAfterS: flying ? 2 : kPointM >= 135 ? 1 : 0,
  };
}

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
      if (
        logic.phase === PHASE.flight &&
        jumper.vyMPerS > 0 &&
        heightM < plan.landHeightM &&
        logic.flightTimeS >= plan.landAfterS
      ) {
        input.right = true;
        input.left = plan.twoFooted;
      }
    }
    return input;
  };
}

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
}

/** The plan for a hill of K point `kPointM` with the wind along the hill `alongMPerS` (positive: tail). */
export function coachPlan(kPointM: number, alongMPerS: number): CoachPlan {
  const wind = windClassOf(alongMPerS);
  let leanRad: number;
  if (kPointM < 80) leanRad = 0.275;
  else if (kPointM < 140) leanRad = wind === "head" ? 0.3 : 0.325;
  else leanRad = 0.35;
  const easesFirstSecond = kPointM >= 85;
  const flying = kPointM >= 185;
  return {
    aimFrames: kPointM <= 140 ? 14 : 13,
    earlyLeanRad: easesFirstSecond ? (wind === "head" ? 0.3 : 0.25) : leanRad,
    earlyFlightS: 1,
    leanRad,
    landHeightM: flying && wind !== "tail" ? 3 : 1.6,
    twoFooted: flying && wind !== "tail",
    landAfterS: flying ? 2 : kPointM >= 135 ? 1 : 0,
  };
}

/** The lean the plan wants at `flightTimeS` into the flight. */
export function targetLean(plan: CoachPlan, flightTimeS: number): number {
  return flightTimeS < plan.earlyFlightS ? plan.earlyLeanRad : plan.leanRad;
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
  gateFrame: () => number | null,
  windNow: () => { xMPerS: number },
): (frame: number, at: InputContext) => FrameInput {
  let plan: CoachPlan | null = null;
  let pressed = false;
  return (frame, { logic, jumper }) => {
    const input = { left: false, right: false, dy: 0 };
    if (logic.phase === PHASE.gate) {
      const gate = gateFrame();
      input.left = gate !== null && frame >= gate;
      return input;
    }
    plan ??= logic.phase >= PHASE.crouch ? coachPlan(kPointM, windAlong(windNow())) : null;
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
      const target = targetLean(plan, logic.flightTimeS);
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

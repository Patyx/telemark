import type { HillProfile } from "../sim/hill-profile";
import { PHASE } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { LEAN_TOLERANCE_RAD, LEAN_TOO_MUCH_RAD, leanOf, type CoachPlan } from "./coach";
import { takeoffLossM } from "./lean-cost";

/**
 * Training mode: what the coaching overlay shows in a frame. The bars sit by the jumper and stay until the next
 * jump: the takeoff under him, the lean beside him, the landing (when asked for) under the takeoff.
 */
export interface CoachHud {
  /** From the crouch on: frames to the lip while the press is still to come, the plan's press point, the press. */
  takeoff: {
    framesToLip: number | null;
    aimFrames: number;
    pressedAt: number | null;
    /** About the metres the press cost; null before it, or on a hill not measured. */
    lossM: number | null;
  } | null;
  /** Once the jump is over: the coach's distance in the same wind (upper left). */
  verdict: { text: string; good: boolean } | null;
  /** In the flight: the lean now and the lean to hold. */
  lean: { lean: number; target: number; tolerance: number; tooMuch: boolean } | null;
  /** From touchdown on: the mean lean error after the first second, and about what the lean cost. */
  leanAfter?: { errorRad: number; wobbleRad: number; lossM: number; targetRad: number } | null;
  /** From touchdown on, when asked for: the landing preparation against the 0.4 s the judges like best. */
  landing?: { prepS: number; idealS: number } | null;
  /** Lines of the hill card at the gate: the plan, and how the session went. */
  card?: readonly string[] | null;
}

/** The preparation the judges like best (their deduction is (0.4 - prep)^2), in seconds. */
const IDEAL_LANDING_PREP_S = 0.4;

export interface CoachProgress {
  plan: CoachPlan | null;
  pressFramesBeforeLip: number | null;
  targetLeanRad: number | null;
  restErrorRad: number | null;
  restLossM: number | null;
  restWobbleRad: number | null;
  restTargetRad: number | null;
}

export function coachHudOf(
  s: JumpSimState,
  hill: { profile: HillProfile; id: string; kPointM: number },
  progress: CoachProgress,
  landingBar: boolean,
): CoachHud | null {
  const { plan, pressFramesBeforeLip: pressedAt } = progress;
  const L = s.logic;
  if (plan === null || L.phase < PHASE.crouch) return null;
  // The takeoff bar shows the press once it has come, never a marker running towards it.
  const inFlight = s.jumper.airborne && (L.phase === PHASE.flightHold || L.phase === PHASE.flight);
  const down = !s.jumper.airborne && L.flightTimeS > 0;
  const target = progress.targetLeanRad;
  const rest = progress.restErrorRad;
  const lost = progress.restLossM;
  return {
    takeoff:
      pressedAt === null
        ? null
        : {
            framesToLip: null,
            aimFrames: plan.aimFrames,
            pressedAt,
            lossM: takeoffLossM(hill.id, pressedAt - plan.aimFrames),
          },
    verdict: null,
    lean:
      inFlight && target !== null
        ? { lean: leanOf(L), target, tolerance: LEAN_TOLERANCE_RAD, tooMuch: leanOf(L) >= LEAN_TOO_MUCH_RAD }
        : null,
    leanAfter:
      down && rest !== null && lost !== null
        ? {
            errorRad: rest,
            wobbleRad: progress.restWobbleRad ?? 0,
            lossM: lost,
            targetRad: progress.restTargetRad ?? target ?? 0,
          }
        : null,
    landing:
      landingBar && down && L.phase >= PHASE.landing ? { prepS: L.landingPrepS, idealS: IDEAL_LANDING_PREP_S } : null,
  };
}

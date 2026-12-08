import type { HillProfile } from "../sim/hill-profile";
import { PHASE } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { framesToLip, LEAN_TOLERANCE_RAD, LEAN_TOO_MUCH_RAD, leanOf, type CoachPlan } from "./coach";

/** Training mode: what the coaching indicator shows in a frame. */
export interface CoachHud {
  /** On the inrun: frames to the lip, the plan's press point, and where the press came (null before it). */
  takeoff: { framesToLip: number; aimFrames: number; pressedAt: number | null } | null;
  /** After the press: how it went. */
  verdict: { text: string; good: boolean } | null;
  /** In the flight: the lean now and the lean to hold. */
  lean: { lean: number; target: number; tolerance: number; tooMuch: boolean } | null;
  /** The bars at the bottom: the takeoff press in the flight, the landing preparation once down. */
  bars?: CoachBars | null;
  /** Lines of the hill card at the gate: the plan, and how the session went. */
  card?: readonly string[] | null;
}

export interface CoachBars {
  takeoff: { pressedAt: number; aimFrames: number } | null;
  landing: { prepS: number; idealS: number } | null;
}

/** The preparation the judges like best (their deduction is (0.4 - prep)^2), in seconds. */
const IDEAL_LANDING_PREP_S = 0.4;

/** The bars of a frame: the takeoff while airborne, the landing preparation from touchdown on. */
export function coachBarsOf(
  s: JumpSimState,
  progress: { plan: CoachPlan | null; pressFramesBeforeLip: number | null },
) {
  const { plan, pressFramesBeforeLip: pressedAt } = progress;
  if (plan === null) return null;
  const L = s.logic;
  const flown = L.flightTimeS > 0;
  const takeoff = s.jumper.airborne && pressedAt !== null ? { pressedAt, aimFrames: plan.aimFrames } : null;
  const landing =
    !s.jumper.airborne && flown && L.phase >= PHASE.landing
      ? { prepS: L.landingPrepS, idealS: IDEAL_LANDING_PREP_S }
      : null;
  return takeoff === null && landing === null ? null : { takeoff, landing };
}

/** The bar shows the last this many frames before the lip. */
export const TAKEOFF_BAR_FRAMES = 32;
/** A press within half a frame of the plan's is on time. */
const ON_TIME_FRAMES = 0.5;

/** The verdict on a takeoff pressed `pressedAt` frames before the lip against the plan's `aimFrames`. */
function takeoffVerdict(pressedAt: number, aimFrames: number): { text: string; good: boolean } {
  const error = pressedAt - aimFrames;
  if (Math.abs(error) <= ON_TIME_FRAMES) return { text: "TAKEOFF OK", good: true };
  const frames = Math.max(1, Math.round(Math.abs(error)));
  return { text: `${error > 0 ? "EARLY" : "LATE"} ${frames}`, good: false };
}

export function coachHudOf(
  s: JumpSimState,
  hill: HillProfile,
  progress: { plan: CoachPlan | null; pressFramesBeforeLip: number | null; targetLeanRad: number | null },
): CoachHud | null {
  const { plan, pressFramesBeforeLip: pressedAt } = progress;
  const L = s.logic;
  if (plan === null || L.phase < PHASE.crouch || L.finished) return null;
  const toLip = framesToLip(s.jumper, hill);
  const onInrun = !s.jumper.airborne && L.phase <= PHASE.afterTakeoff && toLip <= TAKEOFF_BAR_FRAMES;
  const inFlight = s.jumper.airborne && (L.phase === PHASE.flightHold || L.phase === PHASE.flight);
  const target = progress.targetLeanRad;
  return {
    takeoff: onInrun ? { framesToLip: toLip, aimFrames: plan.aimFrames, pressedAt } : null,
    verdict: pressedAt === null ? null : takeoffVerdict(pressedAt, plan.aimFrames),
    lean:
      inFlight && target !== null
        ? { lean: leanOf(L), target, tolerance: LEAN_TOLERANCE_RAD, tooMuch: leanOf(L) >= LEAN_TOO_MUCH_RAD }
        : null,
  };
}

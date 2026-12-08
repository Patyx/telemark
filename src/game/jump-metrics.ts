import type { HillProfile } from "../sim/hill-profile";
import { PHASE, type FrameInput } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import {
  coachPlan,
  createLeanTarget,
  framesToLip,
  LEAN_TOLERANCE_RAD,
  LEAN_TOO_MUCH_RAD,
  leanOf,
  windAlong,
  windClassOf,
  type CoachPlan,
  type WindClass,
} from "./coach";
import { leanLossM } from "./lean-cost";

/** Training mode: what one jump did, measured against the coach's plan. Kept in the jump log. */
export interface JumpMetrics {
  windClass: WindClass;
  /** Wind along the hill when the jumper crouched, m/s (positive: tail). */
  windAtTakeoffMPerS: number;
  /** Mean wind along the hill during the flight, m/s. */
  windInFlightMPerS: number | null;
  plan: CoachPlan;
  /** Frames before the lip the takeoff was pressed; null when it never was. */
  pressFramesBeforeLip: number | null;
  /** Pressed frames minus the plan's: positive is early, negative is late. */
  takeoffErrorFrames: number | null;
  /** Where the legs were straight, metres before the lip (negative: after it). */
  legsStraightBeforeLipM: number | null;
  /** Mean lean in the first second of the flight, and over the rest. */
  leanFirstSecondRad: number | null;
  leanRestRad: number | null;
  /** Mean lean minus the target of each frame, in the first second and over the rest (the target may move). */
  leanFirstSecondErrorRad?: number | null;
  leanRestErrorRad?: number | null;
  /** Share of the rest of the flight under / on / over the target lean, and at 4 px or more. */
  leanUnderShare: number;
  leanOnShare: number;
  leanOverShare: number;
  leanTooMuchShare: number;
  /** Mean lean minus target over the rest of the flight split in thirds (early, middle, late). */
  leanErrorByThirdRad: [number | null, number | null, number | null];
  flightTimeS: number;
  landingPrepS: number;
  /** Both buttons in the frame the landing preparation started. */
  twoFootedLanding: boolean | null;
  /** About the metres the lean cost after the first second: the cost of each frame's error, averaged. */
  leanLossM?: number | null;
  /** Every 5th frame of the flight: [flight time s, lean rad, target rad, wind along the hill m/s]. */
  trace?: [number, number, number, number][];
}

interface Sample {
  t: number;
  lean: number;
  target: number;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

/** Collects the measures of a jump frame by frame. */
export function createMetricsCollector(hill: HillProfile, kPointM: number, hillId?: string) {
  let plan: CoachPlan | null = null;
  let leanTarget: ReturnType<typeof createLeanTarget> | null = null;
  let target: number | null = null;
  let windAtTakeoff = 0;
  let windSum = 0;
  let windFrames = 0;
  let pressFrames: number | null = null;
  let legsStraightM: number | null = null;
  let twoFooted: boolean | null = null;
  const samples: Sample[] = [];
  const trace: [number, number, number, number][] = [];
  let restSum = 0;
  let restCount = 0;
  let lossSum = 0;
  let squareSum = 0;
  let targetSum = 0;
  let prev: JumpSimState | null = null;

  return {
    /** The jump after a frame, and the input that frame took. */
    observe(s: JumpSimState, input: FrameInput) {
      const L = s.logic;
      const before = prev?.logic.phase ?? PHASE.gate;
      if (plan === null && L.phase >= PHASE.crouch) {
        windAtTakeoff = windAlong(s.wind);
        plan = coachPlan(kPointM, windAtTakeoff, hillId);
        leanTarget = createLeanTarget(plan, hill);
      }
      if (before < PHASE.takeoff && L.phase === PHASE.takeoff) pressFrames = framesToLip(s.jumper, hill);
      if (before === PHASE.takeoff && L.phase !== PHASE.takeoff) legsStraightM = hill.takeoffXM - s.jumper.xM;
      if (before < PHASE.landingPrep && L.phase >= PHASE.landingPrep && L.phase <= PHASE.landing) {
        twoFooted = input.left && input.right;
      }
      if (s.jumper.airborne) {
        windSum += windAlong(s.wind);
        windFrames++;
      }
      if (leanTarget !== null && s.jumper.airborne && (L.phase === PHASE.flightHold || L.phase === PHASE.flight)) {
        target = leanTarget(L, s.jumper);
        samples.push({ t: L.flightTimeS, lean: leanOf(L), target });
        if (plan !== null && L.flightTimeS >= plan.earlyFlightS) {
          restSum += leanOf(L) - target;
          squareSum += (leanOf(L) - target) ** 2;
          targetSum += target;
          lossSum += leanLossM(hillId ?? "", kPointM, leanOf(L) - target);
          restCount++;
        }
        if (samples.length % 5 === 1) trace.push([r3(L.flightTimeS), r3(leanOf(L)), r3(target), r3(windAlong(s.wind))]);
      }
      prev = s;
    },
    /** What is known so far: the plan (from the crouch on) and the takeoff press. */
    progress: () => ({
      plan,
      pressFramesBeforeLip: pressFrames,
      targetLeanRad: target,
      /** Mean lean minus target so far, after the first second of the flight; null before it. */
      restErrorRad: restCount === 0 ? null : restSum / restCount,
      /**
       * About the metres the lean has cost so far, after the first second: each frame's error priced on its own
       * (so leaning too much and too little do not cancel out), averaged over the frames.
       */
      restLossM: restCount === 0 ? null : lossSum / restCount,
      /** The coach's mean lean over the same frames. */
      restTargetRad: restCount === 0 ? null : targetSum / restCount,
      /** How far the lean swung about its own mean (standard deviation), after the first second. */
      restWobbleRad:
        restCount === 0 ? null : Math.sqrt(Math.max(0, squareSum / restCount - (restSum / restCount) ** 2)),
    }),
    result(s: JumpSimState): JumpMetrics {
      const p = plan ?? coachPlan(kPointM, windAlong(s.wind), hillId);
      const first = samples.filter((x) => x.t < p.earlyFlightS);
      const rest = samples.filter((x) => x.t >= p.earlyFlightS);
      const share = (f: (x: Sample) => boolean) => (rest.length === 0 ? 0 : rest.filter(f).length / rest.length);
      const span = rest.length;
      const third = (k: number) =>
        mean(rest.slice(Math.floor((k * span) / 3), Math.floor(((k + 1) * span) / 3)).map((x) => x.lean - x.target));
      return {
        windClass: windClassOf(windAtTakeoff),
        windAtTakeoffMPerS: windAtTakeoff,
        windInFlightMPerS: windFrames === 0 ? null : windSum / windFrames,
        plan: p,
        pressFramesBeforeLip: pressFrames,
        takeoffErrorFrames: pressFrames === null ? null : pressFrames - p.aimFrames,
        legsStraightBeforeLipM: legsStraightM,
        leanFirstSecondRad: mean(first.map((x) => x.lean)),
        leanRestRad: mean(rest.map((x) => x.lean)),
        leanFirstSecondErrorRad: mean(first.map((x) => x.lean - x.target)),
        leanRestErrorRad: mean(rest.map((x) => x.lean - x.target)),
        leanUnderShare: share((x) => x.lean < x.target - LEAN_TOLERANCE_RAD),
        leanOnShare: share((x) => Math.abs(x.lean - x.target) <= LEAN_TOLERANCE_RAD),
        leanOverShare: share((x) => x.lean > x.target + LEAN_TOLERANCE_RAD),
        leanTooMuchShare: share((x) => x.lean >= LEAN_TOO_MUCH_RAD),
        leanErrorByThirdRad: [third(0), third(1), third(2)],
        flightTimeS: s.logic.flightTimeS,
        landingPrepS: s.logic.landingPrepS,
        twoFootedLanding: twoFooted,
        leanLossM: restCount === 0 ? null : lossSum / restCount,
        trace,
      };
    },
  };
}

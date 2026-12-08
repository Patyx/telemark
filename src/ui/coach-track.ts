import { coachHudOf, type CoachHud } from "../game/coach-hud";
import { createCoachRun, type CoachRun } from "../game/coach-run";
import { coachSettings } from "../game/coach-settings";
import type { HillChoice } from "../game/hill-choice";
import { createMetricsCollector } from "../game/jump-metrics";
import { isJumpOver, type TrainingJump } from "../game/training-session";
import type { FrameInput } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { JUMP_LOG } from "../storage/jump-log-store";

/** Training mode: the coach beside the player's jumps on a hill (indicator, ghost and jump log). */
export interface CoachTrack {
  /** A new jump starts from `jump`. */
  restart: (jump: TrainingJump) => void;
  /** Sees the player's jump after one of its frames, with the input that frame took. */
  seeFrame: (jump: TrainingJump, input: FrameInput) => void;
  /** Moves the coach's jump on to the player's frame. */
  follow: (jump: TrainingJump) => void;
  /** The player's jump is over: plays the coach's to its end and logs both. */
  finish: (jump: TrainingJump, result: { distanceM: number; points: number; fell: boolean }, contest: boolean) => void;
  /** The indicator of this frame; null when it is off. */
  hud: (jump: TrainingJump) => CoachHud | null;
  /** The coach's jump to draw as the ghost while the player's runs, else `fallback` (the record's ghost). */
  ghost: (jump: TrainingJump, fallback: JumpSimState | null) => JumpSimState | null;
}

/**
 * `replay`: the track of a replay. It shows the indicator and the coach's ghost whatever the settings (a jump made
 * blind is reviewed with them), and logs nothing: the jump was logged when it was made.
 */
export function createCoachTrack(hill: HillChoice, first: TrainingJump, replay = false): CoachTrack {
  let coach: CoachRun = createCoachRun(hill, first);
  let metrics = createMetricsCollector(hill.profile, hill.kPointM, hill.id);
  /** Said once the jump is over: the coach's distance in the same wind. */
  let coachLine: CoachHud["verdict"] = null;
  let coachDone = false;
  /** Plays the coach's jump to its end once, sets the line said after the jump, and gives the coach's result. */
  const settleCoach = (result: { distanceM: number; fell: boolean }) => {
    coachDone = true;
    let coachEnd: JumpSimState | null = null;
    try {
      coachEnd = coach.finish();
    } catch {
      coachEnd = null;
    }
    const coachResult =
      coachEnd === null
        ? null
        : { distanceM: coachEnd.logic.distanceM, points: coachEnd.logic.points, fell: coachEnd.logic.fallType !== 0 };
    if (coachResult !== null && !coachResult.fell && coachResult.distanceM > 0) {
      const behindM = coachResult.distanceM - result.distanceM;
      coachLine = { text: `COACH ${coachResult.distanceM.toFixed(1)} M`, good: !result.fell && behindM <= 1 };
    }
    return coachResult;
  };
  return {
    restart(jump) {
      coach = createCoachRun(hill, jump);
      coachDone = false;
      metrics = createMetricsCollector(hill.profile, hill.kPointM, hill.id);
      coachLine = null;
    },
    seeFrame(jump, input) {
      coach.observe(jump.state);
      metrics.observe(jump.state, input);
    },
    follow(jump) {
      coach.follow(jump.state.logic.frame);
    },
    finish(jump, result, contest) {
      const coachResult = settleCoach(result);
      if (replay) return;
      void JUMP_LOG.append({
        v: 1,
        at: new Date().toISOString(),
        mode: contest ? "competition" : "training",
        hillId: hill.id,
        hillName: hill.name,
        kPointM: hill.kPointM,
        seed: jump.seed,
        distanceM: result.distanceM,
        points: result.points,
        fell: result.fell,
        coach: coachResult,
        metrics: metrics.result(jump.state),
      });
    },
    hud(jump) {
      if (!replay && !coachSettings().indicator) return null;
      const L = jump.state.logic;
      if (L.finished) {
        // As in the jump itself: the coach is settled once the jumper stands still, with all of the player's wind.
        if (replay && !coachDone && isJumpOver(jump)) settleCoach({ distanceM: L.distanceM, fell: L.fallType !== 0 });
        return coachLine === null ? null : { takeoff: null, verdict: coachLine, lean: null };
      }
      return coachHudOf(jump.state, hill.profile, metrics.progress());
    },
    ghost(jump, fallback) {
      if ((replay || coachSettings().ghost) && coach.started() && !isJumpOver(jump)) return coach.state();
      return fallback;
    },
  };
}

import { coachPlan, framesToLip, windAlong } from "../game/coach";
import { coachHudOf, type CoachHud } from "../game/coach-hud";
import { createCoachRun, type CoachRun } from "../game/coach-run";
import { coachSettings } from "../game/coach-settings";
import type { HillChoice } from "../game/hill-choice";
import { createMetricsCollector } from "../game/jump-metrics";
import { isJumpOver, type TrainingJump } from "../game/training-session";
import { PHASE, type FrameInput } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { JUMP_LOG } from "../storage/jump-log-store";
import { beep } from "./coach-beep";

/** Training mode: the coach beside the player's jumps on a hill (indicator, ghosts, bars and jump log). */
export interface CoachTrack {
  /** A new jump starts from `jump`. */
  restart: (jump: TrainingJump) => void;
  /** Sees the player's jump after one of its frames, with the input that frame took. */
  seeFrame: (jump: TrainingJump, input: FrameInput) => void;
  /** Moves the coaches' jumps on to the player's frame. */
  follow: (jump: TrainingJump) => void;
  /** The player's jump is over: plays the coach's to its end and logs both. */
  finish: (jump: TrainingJump, result: { distanceM: number; points: number; fell: boolean }, contest: boolean) => void;
  /** What the coaching overlay shows in this frame; null when nothing of it is on. */
  hud: (jump: TrainingJump) => CoachHud | null;
  /** The coach's jump to draw as the ghost while the player's runs, else `fallback` (the record's ghost). */
  ghost: (jump: TrainingJump, fallback: JumpSimState | null) => JumpSimState | null;
  /** The coach that copied the player's takeoff, while it is on and the player's jump runs. */
  sameTakeoffGhost: (jump: TrainingJump) => JumpSimState | null;
}

/** Beeps on the inrun at these many frames before the planned press point, the last on it (higher). */
const BEEP_LEADS_FRAMES = [20, 10, 0] as const;
const BEEP_HZ = { lead: 660, press: 1320 } as const;
/** Radians of lean per pixel of gap on the reference sheet (0.2: 0 px, 0.3: 2 px). */
const RAD_PER_PX = 0.05;

function pxText(lean: number): string {
  const px = (lean - 0.2) / RAD_PER_PX;
  if (px < -0.25) return "UPRIGHT (UNDER 0 PX)";
  return `${(Math.round(px * 2) / 2).toFixed(1).replace(/\.0$/u, "")} PX`;
}

/** How the jumps of this visit to the hill went (training jumps only). */
function createSession() {
  const distances: number[] = [];
  let jumps = 0;
  return {
    add(result: { distanceM: number; fell: boolean }) {
      jumps++;
      if (!result.fell && result.distanceM > 0) distances.push(result.distanceM);
    },
    line(): string | null {
      if (jumps === 0) return null;
      if (distances.length === 0) return `SESSION ${jumps} JUMPS, NONE LANDED`;
      const best = Math.max(...distances);
      const mean = distances.reduce((a, b) => a + b, 0) / distances.length;
      return `SESSION ${jumps} JUMPS, BEST ${best.toFixed(1)}, AVG ${mean.toFixed(1)}`;
    },
  };
}

/**
 * `replay`: the track of a replay. It shows the overlay and the coach's ghosts whatever the settings (a jump made
 * blind is reviewed with them), logs nothing (the jump was logged when it was made) and does not beep.
 */
export function createCoachTrack(hill: HillChoice, first: TrainingJump, replay = false): CoachTrack {
  let coach: CoachRun = createCoachRun(hill, first);
  let sameTakeoff: CoachRun = createCoachRun(hill, first, true);
  let metrics = createMetricsCollector(hill.profile, hill.kPointM, hill.id);
  const session = createSession();
  /** Said once the jump is over: the coach's distance in the same wind. */
  let coachLine: CoachHud["verdict"] = null;
  let coachDone = false;
  let beepsDone = 0;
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
  /** The takeoff beeps: a rhythm on the inrun that ends on the planned press point. */
  const beepFor = (jump: TrainingJump) => {
    const plan = metrics.progress().plan;
    const s = jump.state;
    if (replay || plan === null || !coachSettings().beep || s.jumper.airborne || s.logic.phase !== PHASE.crouch) return;
    const due = BEEP_LEADS_FRAMES[beepsDone];
    if (due === undefined || framesToLip(s.jumper, hill.profile) > plan.aimFrames + due) return;
    beep(due === 0 ? BEEP_HZ.press : BEEP_HZ.lead);
    beepsDone++;
  };
  /** The hill card at the gate: the plan for the wind now, and the session so far. */
  const card = (jump: TrainingJump): string[] => {
    const plan = coachPlan(hill.kPointM, windAlong(jump.state.wind), hill.id);
    const lines = [
      `PRESS ${plan.aimFrames} FRAMES BEFORE THE LIP`,
      `LEAN ${pxText(plan.earlyLeanRad)} FOR 1 S, THEN ${plan.tuned === null ? "" : "ABOUT "}${pxText(plan.leanRad)}`,
      "LANDING PREPARATION ABOUT 0.4 S",
    ];
    const sessionLine = session.line();
    if (sessionLine !== null) lines.push(sessionLine);
    return lines;
  };
  return {
    restart(jump) {
      coach = createCoachRun(hill, jump);
      sameTakeoff = createCoachRun(hill, jump, true);
      coachDone = false;
      metrics = createMetricsCollector(hill.profile, hill.kPointM, hill.id);
      coachLine = null;
      beepsDone = 0;
    },
    seeFrame(jump, input) {
      coach.observe(jump.state);
      sameTakeoff.observe(jump.state, input);
      metrics.observe(jump.state, input);
      beepFor(jump);
    },
    follow(jump) {
      coach.follow(jump.state.logic.frame);
      sameTakeoff.follow(jump.state.logic.frame);
    },
    finish(jump, result, contest) {
      const coachResult = settleCoach(result);
      if (replay) return;
      if (!contest) session.add(result);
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
        startWindMPerS: jump.setup.wind.xMPerS,
        windSet: !contest && coachSettings().windMPerS !== null,
      });
    },
    hud(jump) {
      const settings = coachSettings();
      const indicator = replay || settings.indicator;
      const L = jump.state.logic;
      // As in the jump itself: the coach is settled once the jumper stands still, with all of the player's wind.
      if (replay && !coachDone && isJumpOver(jump)) settleCoach({ distanceM: L.distanceM, fell: L.fallType !== 0 });
      const all = coachHudOf(jump.state, hill, metrics.progress(), settings.landingBar);
      const lean = replay || settings.leanBar;
      const hud: CoachHud = {
        takeoff: indicator ? (all?.takeoff ?? null) : null,
        verdict: indicator && L.finished ? coachLine : null,
        lean: lean ? (all?.lean ?? null) : null,
        leanAfter: lean ? (all?.leanAfter ?? null) : null,
        landing: all?.landing ?? null,
      };
      const gateCard = indicator && !replay && L.phase === PHASE.gate ? card(jump) : null;
      const shown = hud.takeoff ?? hud.verdict ?? hud.lean ?? hud.leanAfter ?? hud.landing ?? gateCard;
      if (shown === null) return null;
      return { ...hud, card: gateCard };
    },
    ghost(jump, fallback) {
      const settings = coachSettings();
      if ((replay || settings.ghost) && coach.started() && !isJumpOver(jump)) return coach.state();
      // With the orange ghost on and the coach's off, the orange one flies alone (no record ghost beside it).
      return settings.sameTakeoffGhost && !settings.ghost ? null : fallback;
    },
    sameTakeoffGhost(jump) {
      if ((replay || coachSettings().sameTakeoffGhost) && sameTakeoff.started() && !isJumpOver(jump)) {
        return sameTakeoff.state();
      }
      return null;
    },
  };
}

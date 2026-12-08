import { PHASE, type FrameInput } from "../sim/jump-logic";
import { jumpRunning, stepFrame, type JumpSetup, type JumpSimState } from "../sim/jump-sim";
import type { WindState } from "../sim/wind";
import { coachHands } from "./coach";
import type { HillChoice } from "./hill-choice";
import type { TrainingJump } from "./training-session";

/** A coach jump that does not stop within this many frames is cut here (a jump is 900 to 1600 frames). */
const MAX_COACH_FRAMES = 8000;

/**
 * Training mode: the coach's jump beside the player's. It starts from the same state, leaves the gate in the same
 * frame as the player, and flies in the player's wind frame by frame, so the two are compared in the same air.
 * Once the player's jump has stopped, the coach's carries on in its own wind (it lands later than a short jump).
 */
export interface CoachRun {
  /** Sees the player's jump after one of its frames: its wind, when it left the gate, and the input it took. */
  observe: (player: JumpSimState, input?: FrameInput) => void;
  /** Moves the coach's jump on to the player's frame. */
  follow: (frame: number) => void;
  /** The coach's jump now. */
  state: () => JumpSimState;
  /** Whether the coach's jump has left the gate (it is shown from then on). */
  started: () => boolean;
  /** Plays the coach's jump to its end and returns it. */
  finish: () => JumpSimState;
}

/**
 * The coach's run beside the player's jump that starts as `start` does (a fresh jump, or a replay's start).
 * `copyTakeoff`: until it is in the air the coach takes the player's own input frame by frame (the same gate, inrun
 * and takeoff to the frame), and flies the plan from there: what the flight alone could have made of that takeoff.
 */
export function createCoachRun(
  hill: HillChoice,
  start: Pick<TrainingJump, "setup" | "state">,
  copyTakeoff = false,
): CoachRun {
  const trace: WindState[] = [];
  const inputs: FrameInput[] = [];
  let gate: number | null = null;
  const setup: JumpSetup = { ...start.setup, windOf: (frame) => trace[frame] };
  let state = start.state;
  const hands = coachHands(
    hill.profile,
    hill.kPointM,
    hill.id,
    () => gate,
    () => state.wind,
  );
  const step = () => {
    state = stepFrame(state, setup, (frame, at) => {
      const players = copyTakeoff && !at.jumper.airborne ? inputs[frame] : undefined;
      return players ?? hands(frame, at);
    });
  };
  return {
    observe(player, input) {
      trace[player.logic.frame] = { ...player.wind };
      if (input !== undefined) inputs[player.logic.frame] = { ...input };
      if (gate === null && player.logic.phase >= PHASE.inrun) gate = player.logic.frame;
    },
    follow(frame) {
      while (state.logic.frame < frame && jumpRunning(state)) step();
    },
    state: () => state,
    started: () => state.logic.phase >= PHASE.inrun,
    finish() {
      while (jumpRunning(state) && state.logic.frame < MAX_COACH_FRAMES) step();
      return state;
    },
  };
}

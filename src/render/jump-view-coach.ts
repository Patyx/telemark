import type { CoachHud } from "../game/coach-hud";
import { FrameBuffer } from "./frame-buffer";
import { drawText, textWidth } from "./pixel-font";

/**
 * Training mode: the coaching overlay. The bars sit by the jumper, where the eye already is, and stay until the
 * next jump: the takeoff under him, the lean as a thin upright bar just right of him, the landing (when asked for)
 * under the takeoff. The hill card at the gate and the coach's distance after the jump stay in the upper left.
 */
const LEFT = 5;
const TOP = 16;

const rgb = (r: number, g: number, b: number) => FrameBuffer.pack([r, g, b]);
const WHITE = rgb(255, 255, 255);
const BLACK = rgb(0, 0, 0);
const SHADE = rgb(24, 28, 40);
const GOOD = rgb(80, 220, 100);
const WARN = rgb(255, 170, 40);
const BAD = rgb(255, 60, 60);

function frame(fb: FrameBuffer, x: number, y: number, w: number, h: number): void {
  fb.rect(x - 1, y - 1, w + 2, h + 2, BLACK);
  fb.rect(x, y, w, h, SHADE);
}

/** Where the jumper stands in the picture: the anchor of his figure, in pixels. */
export interface JumperAt {
  x: number;
  y: number;
}

/**
 * The bars under the jumper: half their width either side of the plan, which is the middle; the label under each.
 * The takeoff bar is long and slow: its marker takes 0.6 s (42 frames) to reach the middle, more than a reaction.
 */
const SMALL_BAR = { below: 20, halfWidth: 70, height: 3, gap: 22 } as const;
/** Frames from the middle to an end of the takeoff bar (left: early, right: late). */
const TAKEOFF_SPAN_FRAMES = 42;
/** Seconds of landing preparation from the middle to an end of its bar (left: long, right: short). */
const LANDING_SPAN_S = 0.3;

/** A small bar centred on `cx`: the middle tick is the plan, the marker sits at `offset` (-1..1 is the bar). */
function smallBar(fb: FrameBuffer, cx: number, y: number, offset: number | null, c: number, label: string): void {
  const { halfWidth, height } = SMALL_BAR;
  frame(fb, cx - halfWidth, y, halfWidth * 2 + 1, height);
  fb.rect(cx, y - 2, 1, height + 4, GOOD);
  if (offset !== null) {
    const at = cx + Math.round(Math.max(-1, Math.min(1, offset)) * halfWidth);
    fb.rect(at - 1, y - 1, 3, height + 2, c);
  }
  if (label !== "") drawText(fb, cx - Math.round(textWidth(label) / 2), y + height + 3, label, c, BLACK);
}

function drawTakeoffBar(fb: FrameBuffer, t: NonNullable<CoachHud["takeoff"]>, at: JumperAt): void {
  const y = Math.round(at.y + SMALL_BAR.below);
  const cx = Math.round(at.x);
  if (t.pressedAt === null) {
    // On the inrun the marker runs in from the left and crosses the middle on the planned press frame.
    const offset = t.framesToLip === null ? null : (t.aimFrames - t.framesToLip) / TAKEOFF_SPAN_FRAMES;
    smallBar(fb, cx, y, offset, WHITE, "");
    return;
  }
  const error = t.pressedAt - t.aimFrames;
  const onTime = Math.abs(error) <= 0.5;
  const frames = Math.max(1, Math.round(Math.abs(error)));
  const cost = t.lossM === null || t.lossM < 0.5 ? "" : ` -${t.lossM.toFixed(t.lossM < 10 ? 1 : 0)} M`;
  const label = onTime ? "TAKEOFF OK" : `${frames} ${error > 0 ? "EARLY" : "LATE"}${cost}`;
  smallBar(fb, cx, y, -error / TAKEOFF_SPAN_FRAMES, onTime ? GOOD : frames >= 2 ? BAD : WARN, label);
}

function drawLandingBar(fb: FrameBuffer, l: NonNullable<CoachHud["landing"]>, at: JumperAt): void {
  const y = Math.round(at.y + SMALL_BAR.below + SMALL_BAR.gap);
  const error = l.prepS - l.idealS;
  const good = Math.abs(error) <= 0.08;
  smallBar(fb, Math.round(at.x), y, -error / LANDING_SPAN_S, good ? GOOD : WARN, `LAND ${l.prepS.toFixed(2)}`);
}

/** The lean bar: thin and upright, just right of the jumper; more lean is lower, the way the mouse moves for it. */
const LEAN_BAR = { right: 28, up: 16, height: 30, width: 2, rangeRad: 0.1 } as const;
const RAD_PER_PX_GAP = 0.05;

function drawLeanBar(fb: FrameBuffer, hud: CoachHud, at: JumperAt, frameNo: number): void {
  const x = Math.round(at.x + LEAN_BAR.right);
  const top = Math.round(at.y - LEAN_BAR.up);
  const { height, width, rangeRad } = LEAN_BAR;
  const mid = top + Math.floor(height / 2);
  const pxPerRad = height / (2 * rangeRad);
  const rowOf = (errorRad: number) => Math.round(Math.max(top, Math.min(top + height - 1, mid + errorRad * pxPerRad)));
  frame(fb, x, top, width, height);
  fb.rect(x - 2, mid, width + 4, 1, GOOD);
  if (hud.lean !== null) {
    const error = hud.lean.lean - hud.lean.target;
    const on = Math.abs(error) <= hud.lean.tolerance;
    const c = on ? GOOD : hud.lean.tooMuch ? BAD : WARN;
    if (!hud.lean.tooMuch || frameNo % 20 < 12) fb.rect(x - 1, rowOf(error), width + 2, 2, c);
    return;
  }
  if (hud.leanAfter !== null && hud.leanAfter !== undefined) {
    // After touchdown: where the lean was on average, and about what that cost.
    const { errorRad, wobbleRad, lossM } = hud.leanAfter;
    const px = errorRad / RAD_PER_PX_GAP;
    const on = Math.abs(px) < 0.25 && lossM < 1;
    const c = lossM < 1 ? GOOD : lossM >= 5 ? BAD : WARN;
    fb.rect(x - 1, rowOf(errorRad), width + 2, 2, c);
    const sign = px >= 0 ? "+" : "-";
    // The mean, how far the lean swung about it, and what both cost: a swing costs as much as an offset.
    const tx = x + width + 4;
    drawText(fb, tx, top, on ? "LEAN OK" : `AVG ${sign}${Math.abs(px).toFixed(1)} PX`, c, BLACK);
    drawText(fb, tx, top + 9, `WOBBLE ${(wobbleRad / RAD_PER_PX_GAP).toFixed(1)} PX`, c, BLACK);
    drawText(fb, tx, top + 18, `LOST ${lossM.toFixed(lossM < 10 ? 1 : 0)} M`, c, BLACK);
  }
}

/** Where the hill card starts: under the record labels at the gate. */
const CARD_TOP = TOP + 20;
const LINE_PX = 9;

export function drawCoach(fb: FrameBuffer, hud: CoachHud, frameNo: number, at: JumperAt): void {
  hud.card?.forEach((line, i) => drawText(fb, LEFT, CARD_TOP + i * LINE_PX, line, WHITE, BLACK));
  if (hud.verdict !== null) drawText(fb, LEFT, TOP + 30, hud.verdict.text, hud.verdict.good ? GOOD : WARN, BLACK);
  if (hud.takeoff !== null) drawTakeoffBar(fb, hud.takeoff, at);
  if (hud.lean !== null || (hud.leanAfter !== null && hud.leanAfter !== undefined)) drawLeanBar(fb, hud, at, frameNo);
  if (hud.landing !== null && hud.landing !== undefined) drawLandingBar(fb, hud.landing, at);
}

/** Training mode: the labels in the colours of their lines on the hill (office green, the player's own blue). */
const OFFICE_INK = rgb(90, 225, 90);
const LOCAL_INK = rgb(130, 150, 255);

/**
 * Training mode: which line is which, at the gate and after the landing, in the lower left above the prompts:
 * the office record and the player's own, and after a jump how far it was from each.
 */
export function drawRecordLabels(
  fb: FrameBuffer,
  m: { officeM?: number; recordM?: number; state: { logic: { phase: number; finished: boolean; distanceM: number } } },
): void {
  if (m.officeM === undefined) return;
  const L = m.state.logic;
  const atGate = L.phase <= 2;
  if (!atGate && !L.finished) return;
  const y = TOP + (L.finished ? 10 : 0);
  const diff = (best: number) => {
    const d = L.distanceM - best;
    return `${d >= 0 ? "+" : ""}${d.toFixed(2)}`;
  };
  const after = L.finished && L.distanceM > 0;
  drawText(fb, LEFT, y, `OFFICE ${m.officeM.toFixed(2)}${after ? ` ${diff(m.officeM)}` : ""}`, OFFICE_INK, BLACK);
  if (m.recordM !== undefined && m.recordM > 0) {
    drawText(fb, LEFT, y + 9, `MINE ${m.recordM.toFixed(2)}${after ? ` ${diff(m.recordM)}` : ""}`, LOCAL_INK, BLACK);
  }
}

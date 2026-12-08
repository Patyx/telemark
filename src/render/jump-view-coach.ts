import { TAKEOFF_BAR_FRAMES, type CoachBars, type CoachHud } from "../game/coach-hud";
import { FrameBuffer } from "./frame-buffer";
import { drawText, textWidth } from "./pixel-font";

/**
 * Training mode: the coaching indicator in the upper left, under the hill's name. On the inrun a bar of the last
 * frames before the lip, with the press point marked; after the press the verdict; in the flight a gauge of the
 * lean with an arrow telling which way to move the mouse (down leans more).
 */
const LEFT = 5;
const TOP = 16;
const BAR = { y: TOP + 8, width: TAKEOFF_BAR_FRAMES * 2, height: 5 } as const;
const GAUGE = { x: LEFT, y: TOP + 26, width: 7, height: 60, rangeRad: 0.15 } as const;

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

function drawTakeoff(fb: FrameBuffer, t: NonNullable<CoachHud["takeoff"]>): void {
  drawText(fb, LEFT, TOP, "TAKEOFF", WHITE, BLACK);
  frame(fb, LEFT, BAR.y, BAR.width, BAR.height);
  // The lip is at the right end; a frame is two pixels.
  const at = (frames: number) => LEFT + BAR.width - Math.round(Math.max(0, Math.min(TAKEOFF_BAR_FRAMES, frames)) * 2);
  const aim = at(t.aimFrames);
  fb.rect(aim - 1, BAR.y - 2, 2, BAR.height + 4, GOOD);
  if (t.pressedAt === null) {
    fb.rect(at(t.framesToLip) - 1, BAR.y, 2, BAR.height, WHITE);
  } else {
    const onTime = Math.abs(t.pressedAt - t.aimFrames) <= 0.5;
    fb.rect(at(t.pressedAt) - 1, BAR.y - 1, 2, BAR.height + 2, onTime ? GOOD : WARN);
  }
}

/** A filled triangle pointing up or down, `size` pixels high. */
function arrow(fb: FrameBuffer, x: number, y: number, size: number, down: boolean, c: number): void {
  for (let row = 0; row < size; row++) {
    const half = down ? size - 1 - row : row;
    fb.rect(x - half, y + row, half * 2 + 1, 1, c);
  }
}

function drawLean(fb: FrameBuffer, l: NonNullable<CoachHud["lean"]>, frameNo: number): void {
  const { x, y, width, height, rangeRad } = GAUGE;
  frame(fb, x, y, width, height);
  const pxPerRad = height / (2 * rangeRad);
  const mid = y + height / 2;
  // More lean is drawn lower, the way the mouse moves for it.
  const rowOf = (lean: number) => Math.round(Math.max(y, Math.min(y + height - 1, mid + (lean - l.target) * pxPerRad)));
  const band = Math.max(1, Math.round(l.tolerance * pxPerRad));
  fb.rect(x, Math.round(mid) - band, width, band * 2 + 1, rgb(30, 90, 40));
  fb.rect(x - 2, Math.round(mid), 2, 1, GOOD);
  const error = l.lean - l.target;
  const on = Math.abs(error) <= l.tolerance;
  fb.rect(x, rowOf(l.lean), width, 2, on ? GOOD : l.tooMuch ? BAD : WARN);
  const textX = x + width + 6;
  drawText(fb, textX, y, `LEAN ${l.lean.toFixed(2).replace(/^0/, "")}`, WHITE, BLACK);
  drawText(fb, textX, y + 9, `AIM ${l.target.toFixed(2).replace(/^0/, "")}`, GOOD, BLACK);
  if (on) {
    drawText(fb, textX, y + 24, "OK", GOOD, BLACK);
  } else {
    // Under the target: pull the mouse down (towards you); over it: push it up.
    const blink = !l.tooMuch || frameNo % 20 < 12;
    if (blink) arrow(fb, textX + 6, y + 22, 9, error < 0, l.tooMuch ? BAD : WARN);
    if (l.tooMuch && blink) drawText(fb, textX, y + 35, "4 PX!", BAD, BLACK);
  }
}

/** Where the hill card starts: under the record labels at the gate. */
const CARD_TOP = TOP + 20;
const LINE_PX = 9;

export function drawCoach(fb: FrameBuffer, hud: CoachHud, frameNo: number): void {
  hud.card?.forEach((line, i) => drawText(fb, LEFT, CARD_TOP + i * LINE_PX, line, WHITE, BLACK));
  if (hud.takeoff !== null) drawTakeoff(fb, hud.takeoff);
  if (hud.verdict !== null) {
    const y = hud.takeoff !== null ? BAR.y + BAR.height + 4 : TOP;
    drawText(fb, LEFT, y, hud.verdict.text, hud.verdict.good ? GOOD : WARN, BLACK);
  }
  if (hud.lean !== null) drawLean(fb, hud.lean, frameNo);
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

/** The bottom bars: half their width either side of the centre, which is the plan. */
const BOTTOM_BAR = { halfWidth: 60, height: 5 } as const;
/** Frames of takeoff error, and seconds of landing preparation, from the centre to an end of its bar. */
const TAKEOFF_SPAN_FRAMES = 6;
const LANDING_SPAN_S = 0.3;

function centredBar(fb: FrameBuffer, top: number, label: string, offset: number, good: boolean): void {
  const cx = Math.round(fb.width / 2);
  drawText(fb, cx - Math.round(textWidth(label) / 2), top, label, good ? GOOD : WARN, BLACK);
  const y = top + 9;
  frame(fb, cx - BOTTOM_BAR.halfWidth, y, BOTTOM_BAR.halfWidth * 2 + 1, BOTTOM_BAR.height);
  fb.rect(cx, y - 2, 1, BOTTOM_BAR.height + 4, GOOD);
  const at = cx + Math.round(Math.max(-1, Math.min(1, offset)) * BOTTOM_BAR.halfWidth);
  fb.rect(at - 1, y - 1, 3, BOTTOM_BAR.height + 2, good ? GOOD : Math.abs(offset) >= 1 ? BAD : WARN);
}

/**
 * Training mode: the bars at the bottom, `top` being where they start. In the flight the takeoff (left: pressed
 * early, right: late, against the plan's press point), once down the landing preparation (left: pressed early,
 * a long preparation; right: late), against the 0.4 s the judges like best.
 */
export function drawCoachBars(fb: FrameBuffer, bars: CoachBars, top: number): void {
  if (bars.takeoff !== null) {
    const error = bars.takeoff.pressedAt - bars.takeoff.aimFrames;
    const onTime = Math.abs(error) <= 0.5;
    const label = onTime
      ? "TAKEOFF ON TIME"
      : `TAKEOFF ${Math.abs(error).toFixed(1)} FRAMES ${error > 0 ? "EARLY" : "LATE"}`;
    centredBar(fb, top, label, -error / TAKEOFF_SPAN_FRAMES, onTime);
  }
  if (bars.landing !== null) {
    const error = bars.landing.prepS - bars.landing.idealS;
    const good = Math.abs(error) <= 0.08;
    const label = `LANDING PREPARATION ${bars.landing.prepS.toFixed(2)} S${good ? "" : error > 0 ? " (EARLY)" : " (LATE)"}`;
    centredBar(fb, top, label, -error / LANDING_SPAN_S, good);
  }
}

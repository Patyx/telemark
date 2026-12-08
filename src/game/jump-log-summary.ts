import type { JumpLogEntry } from "../storage/jump-log-store";
import type { JumpMetrics } from "./jump-metrics";

/** Training mode: the jump log summed up per hill, and what stands out in it. */
export interface HillSummary {
  hillId: string;
  hillName: string;
  kPointM: number;
  jumps: number;
  falls: number;
  meanDistanceM: number | null;
  bestDistanceM: number | null;
  /** The coach's mean distance in the same winds, over the jumps where it landed. */
  meanCoachM: number | null;
  /** Mean of coach minus player, over jumps where both landed. */
  meanLostM: number | null;
  /** Mean press error in frames (positive: early) and its spread. */
  takeoffErrorFrames: number | null;
  takeoffSpreadFrames: number | null;
  /** Mean lean minus target in the first second and over the rest of the flight. */
  firstSecondErrorRad: number | null;
  restErrorRad: number | null;
  /** Mean lean minus target in each third of the rest of the flight. */
  thirdsErrorRad: [number | null, number | null, number | null];
  onTargetShare: number | null;
  tooMuchShare: number | null;
}

/** Radians of lean per pixel of gap on the reference sheet (0.2: 0 px, 0.3: 2 px, 0.4: 4 px). */
export const RAD_PER_GAP_PX = 0.05;
/** Fewer jumps than this on a hill say too little for a finding. */
const MIN_JUMPS = 3;

const mean = (xs: readonly number[]): number | null =>
  xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
const spread = (xs: readonly number[]): number | null => {
  const m = mean(xs);
  if (m === null || xs.length < 2) return null;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};
const present = <T>(xs: readonly (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

/** Lean minus target in the first second and after it; older log entries keep only the means, against the plan. */
export const firstSecondError = (x: JumpMetrics): number | null =>
  x.leanFirstSecondErrorRad !== undefined
    ? x.leanFirstSecondErrorRad
    : x.leanFirstSecondRad === null
      ? null
      : x.leanFirstSecondRad - x.plan.earlyLeanRad;
export const restError = (x: JumpMetrics): number | null =>
  x.leanRestErrorRad !== undefined
    ? x.leanRestErrorRad
    : x.leanRestRad === null
      ? null
      : x.leanRestRad - x.plan.leanRad;

function summarise(entries: readonly JumpLogEntry[]): HillSummary {
  const e0 = entries[0];
  if (e0 === undefined) throw new Error("summarise needs at least one jump");
  const landed = entries.filter((e) => !e.fell && e.distanceM > 0);
  const coachLanded = entries.filter((e) => e.coach !== null && !e.coach.fell && e.coach.distanceM > 0);
  const both = landed.filter((e) => e.coach !== null && !e.coach.fell && e.coach.distanceM > 0);
  const m = entries.map((e) => e.metrics);
  const firstErr = present(m.map(firstSecondError));
  const restErr = present(m.map(restError));
  const third = (k: 0 | 1 | 2) => mean(present(m.map((x) => x.leanErrorByThirdRad[k])));
  const flown = m.filter((x) => x.leanRestRad !== null);
  return {
    hillId: e0.hillId,
    hillName: e0.hillName,
    kPointM: e0.kPointM,
    jumps: entries.length,
    falls: entries.filter((e) => e.fell).length,
    meanDistanceM: mean(landed.map((e) => e.distanceM)),
    bestDistanceM: landed.length === 0 ? null : Math.max(...landed.map((e) => e.distanceM)),
    meanCoachM: mean(coachLanded.map((e) => e.coach?.distanceM ?? 0)),
    meanLostM: mean(both.map((e) => (e.coach?.distanceM ?? 0) - e.distanceM)),
    takeoffErrorFrames: mean(present(m.map((x) => x.takeoffErrorFrames))),
    takeoffSpreadFrames: spread(present(m.map((x) => x.takeoffErrorFrames))),
    firstSecondErrorRad: mean(firstErr),
    restErrorRad: mean(restErr),
    thirdsErrorRad: [third(0), third(1), third(2)],
    onTargetShare: mean(flown.map((x) => x.leanOnShare)),
    tooMuchShare: mean(flown.map((x) => x.leanTooMuchShare)),
  };
}

/** One summary per hill, the hills by K point. */
export function hillSummaries(entries: readonly JumpLogEntry[]): HillSummary[] {
  const byHill = new Map<string, JumpLogEntry[]>();
  for (const e of entries) byHill.set(e.hillId, [...(byHill.get(e.hillId) ?? []), e]);
  return [...byHill.values()]
    .map(summarise)
    .toSorted((a, b) => a.kPointM - b.kPointM || a.hillName.localeCompare(b.hillName));
}

const px = (rad: number) => Math.abs(rad) / RAD_PER_GAP_PX;
const pxText = (rad: number) => `${px(rad).toFixed(1)} px`;
const THIRD_NAMES = ["early", "middle", "late"] as const;

export interface Finding {
  hill: string;
  text: string;
  /** Rough metres at stake, for ordering; larger first. */
  weight: number;
}

/** What stands out per hill, the costliest first. */
export function findings(hills: readonly HillSummary[]): Finding[] {
  const out: Finding[] = [];
  for (const h of hills) {
    if (h.jumps < MIN_JUMPS) continue;
    const name = `${h.hillName} K${h.kPointM}`;
    const add = (text: string, weight: number) => out.push({ hill: name, text, weight });
    const t = h.takeoffErrorFrames;
    if (t !== null && Math.abs(t) >= 0.75) {
      add(
        `Takeoff ${Math.abs(t).toFixed(1)} frames ${t > 0 ? "too early" : "too late"} on average. Press ${t > 0 ? "later" : "sooner"}.`,
        Math.abs(t) * (t > 0 ? 2 : 1.5),
      );
    }
    if (h.takeoffSpreadFrames !== null && h.takeoffSpreadFrames >= 1.5) {
      add(
        `Takeoff timing varies by about ${h.takeoffSpreadFrames.toFixed(1)} frames from jump to jump.`,
        h.takeoffSpreadFrames,
      );
    }
    const r = h.restErrorRad;
    if (r !== null && r <= -0.02) add(`Under-leaned by about ${pxText(r)} after the first second.`, px(r) * 4);
    if (r !== null && r >= 0.015) add(`Over-leaned by about ${pxText(r)} after the first second.`, px(r) * 6);
    if (h.tooMuchShare !== null && h.tooMuchShare >= 0.1) {
      add(`At 4 px or more for ${Math.round(h.tooMuchShare * 100)}% of the flight.`, h.tooMuchShare * 20);
    }
    const thirds = h.thirdsErrorRad
      .map((e, k) => ({ e, k }))
      .filter((x): x is { e: number; k: number } => x.e !== null && Math.abs(x.e) >= 0.02);
    const worst = thirds.toSorted((a, b) => Math.abs(b.e) - Math.abs(a.e))[0];
    if (worst !== undefined && (r === null || Math.abs(worst.e - r) >= 0.015)) {
      add(
        `Lean drifts ${worst.e < 0 ? "too low" : "too high"} in the ${THIRD_NAMES[worst.k] ?? ""} part of the flight (${pxText(worst.e)}).`,
        px(worst.e) * 3,
      );
    }
    const f = h.firstSecondErrorRad;
    if (f !== null && f >= 0.04) add(`Leaning in fully right after takeoff. Ease to the first-second target.`, 1.5);
    if (f !== null && f <= -0.06) add(`Too upright in the first second after takeoff (${pxText(f)} under).`, px(f));
    if (h.falls / h.jumps >= 0.2) add(`Falls in ${Math.round((h.falls / h.jumps) * 100)}% of jumps.`, 10);
    if (h.meanLostM !== null && h.meanLostM >= 3) {
      add(`${h.meanLostM.toFixed(1)} m behind the coach in the same wind on average.`, h.meanLostM / 2);
    }
  }
  return out.toSorted((a, b) => b.weight - a.weight);
}

const n = (x: number | null, d = 3): string => (x === null ? "" : x.toFixed(d));
const q = (s: string): string => `"${s.replaceAll('"', '""')}"`;

/** The log as CSV, one jump per row. */
export function logCsv(entries: readonly JumpLogEntry[]): string {
  const head = [
    "time",
    "mode",
    "hill",
    "k",
    "distance_m",
    "points",
    "fell",
    "coach_m",
    "coach_fell",
    "wind_class",
    "wind_takeoff_mps",
    "wind_flight_mps",
    "press_frames_before_lip",
    "aim_frames",
    "takeoff_error_frames",
    "legs_straight_before_lip_m",
    "lean_first_s",
    "target_first_s",
    "lean_rest",
    "target_rest",
    "lean_on_share",
    "lean_4px_share",
    "flight_s",
    "landing_prep_s",
    "two_footed",
  ];
  const rows = entries.map((e) => {
    const m = e.metrics;
    return [
      e.at,
      e.mode,
      q(e.hillName),
      e.kPointM,
      n(e.distanceM, 2),
      n(e.points, 1),
      e.fell,
      e.coach === null ? "" : n(e.coach.distanceM, 2),
      e.coach?.fell ?? "",
      m.windClass,
      n(m.windAtTakeoffMPerS, 2),
      n(m.windInFlightMPerS, 2),
      n(m.pressFramesBeforeLip, 2),
      m.plan.aimFrames,
      n(m.takeoffErrorFrames, 2),
      n(m.legsStraightBeforeLipM, 2),
      n(m.leanFirstSecondRad),
      m.plan.earlyLeanRad,
      n(m.leanRestRad),
      m.plan.leanRad,
      n(m.leanOnShare, 2),
      n(m.leanTooMuchShare, 2),
      n(m.flightTimeS, 2),
      n(m.landingPrepS, 3),
      m.twoFootedLanding ?? "",
    ].join(",");
  });
  return [head.join(","), ...rows].join("\n");
}

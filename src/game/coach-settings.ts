/**
 * Training mode: which coaching aids are on. Kept apart from the game's save, under a key of its own, so the
 * save's format stays as the game has it.
 */
export interface CoachSettings {
  /** The takeoff timing bar and the lean gauge in the picture. */
  indicator: boolean;
  /** The coach's jump, in the player's wind, drawn as a ghost (instead of the record's). */
  ghost: boolean;
  /** A second coach that copies the player's takeoff to the frame and then flies the plan (an orange ghost). */
  sameTakeoffGhost: boolean;
  /** The bars at the bottom: the takeoff press in the flight, the landing preparation after touchdown. */
  bars: boolean;
  /** Beeps on the inrun in a rhythm that ends on the planned press point. */
  beep: boolean;
}

const KEY = "telemark-coach";
const DEFAULTS: CoachSettings = { indicator: true, ghost: true, sameTakeoffGhost: false, bars: true, beep: false };

/** The browser's local storage, where the page may use it. */
const storage = (): Storage | null => ("localStorage" in globalThis ? globalThis.localStorage : null);

const flag = (value: unknown, key: keyof CoachSettings): boolean => {
  const v: unknown = typeof value === "object" && value !== null && key in value ? Reflect.get(value, key) : undefined;
  return typeof v === "boolean" ? v : DEFAULTS[key];
};

function read(): CoachSettings {
  try {
    const raw = storage()?.getItem(KEY) ?? null;
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return {
        indicator: flag(parsed, "indicator"),
        ghost: flag(parsed, "ghost"),
        sameTakeoffGhost: flag(parsed, "sameTakeoffGhost"),
        bars: flag(parsed, "bars"),
        beep: flag(parsed, "beep"),
      };
    }
  } catch {
    // No storage, or something unreadable under the key: the defaults.
  }
  return { ...DEFAULTS };
}

let current = read();
const listeners = new Set<(s: CoachSettings) => void>();

export const coachSettings = (): CoachSettings => current;

export function setCoachSettings(change: Partial<CoachSettings>): void {
  current = { ...current, ...change };
  try {
    storage()?.setItem(KEY, JSON.stringify(current));
  } catch {
    // Kept for the visit only.
  }
  for (const listener of listeners) listener(current);
}

export function onCoachSettings(listener: (s: CoachSettings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The training keys on the hill and the switch each turns over. */
export const COACH_KEYS: Readonly<Record<string, keyof CoachSettings>> = {
  KeyI: "indicator",
  KeyG: "ghost",
  KeyT: "sameTakeoffGhost",
  KeyB: "bars",
  KeyM: "beep",
};

/**
 * Training mode: which coaching aids are on. Kept apart from the game's save, under a key of its own, so the
 * save's format stays as the game has it.
 */
export interface CoachSettings {
  /** The takeoff timing bar and the lean gauge in the picture. */
  indicator: boolean;
  /** The coach's jump, in the player's wind, drawn as a ghost (instead of the record's). */
  ghost: boolean;
}

const KEY = "telemark-coach";
const DEFAULTS: CoachSettings = { indicator: true, ghost: true };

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
      return { indicator: flag(parsed, "indicator"), ghost: flag(parsed, "ghost") };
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

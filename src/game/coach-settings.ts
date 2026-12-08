/**
 * Training mode: which coaching aids are on. Kept apart from the game's save, under a key of its own, so the
 * save's format stays as the game has it.
 */
export interface CoachSettings {
  /** The takeoff bar under the jumper (and the hill card at the gate). */
  indicator: boolean;
  /** The thin lean bar just right of the jumper. */
  leanBar: boolean;
  /** The coach's jump, in the player's wind, drawn as a ghost (instead of the record's). */
  ghost: boolean;
  /** With the coach's ghost off: the record's ghost instead (G goes coach, off, record). */
  recordGhost: boolean;
  /** A second coach that copies the player's takeoff to the frame and then flies the plan (an orange ghost). */
  sameTakeoffGhost: boolean;
  /** The landing bar under the takeoff bar: the landing preparation after touchdown (off unless asked for). */
  landingBar: boolean;
  /** Beeps on the inrun in a rhythm that ends on the planned press point. */
  beep: boolean;
  /** The wind a training jump starts in, along the hill in m/s (negative: headwind); null: the game's own. */
  windMPerS: number | null;
}

const KEY = "telemark-coach";
const DEFAULTS: CoachSettings = {
  indicator: true,
  leanBar: true,
  ghost: true,
  recordGhost: false,
  sameTakeoffGhost: false,
  landingBar: false,
  beep: false,
  windMPerS: null,
};

/** The winds the menu offers, m/s along the hill. */
export const TRAINING_WINDS = [-4, -3, -2, -1, 0, 1, 2, 3, 4] as const;

/** The browser's local storage, where the page may use it. */
const storage = (): Storage | null => ("localStorage" in globalThis ? globalThis.localStorage : null);

type Flag = Exclude<keyof CoachSettings, "windMPerS">;

const field = (value: unknown, key: keyof CoachSettings): unknown =>
  typeof value === "object" && value !== null && key in value ? Reflect.get(value, key) : undefined;

const flag = (value: unknown, key: Flag): boolean => {
  const v = field(value, key);
  return typeof v === "boolean" ? v : DEFAULTS[key];
};

const windOf = (value: unknown): number | null => {
  const v = field(value, "windMPerS");
  return typeof v === "number" && (TRAINING_WINDS as readonly number[]).includes(v) ? v : null;
};

function read(): CoachSettings {
  try {
    const raw = storage()?.getItem(KEY) ?? null;
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return {
        indicator: flag(parsed, "indicator"),
        leanBar: flag(parsed, "leanBar"),
        ghost: flag(parsed, "ghost"),
        recordGhost: flag(parsed, "recordGhost"),
        sameTakeoffGhost: flag(parsed, "sameTakeoffGhost"),
        landingBar: flag(parsed, "landingBar"),
        beep: flag(parsed, "beep"),
        windMPerS: windOf(parsed),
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
export const COACH_KEYS: Readonly<Record<string, Flag>> = {
  KeyI: "indicator",
  KeyL: "leanBar",
  KeyT: "sameTakeoffGhost",
  KeyB: "landingBar",
  KeyM: "beep",
};

/** G: the coach's ghost, then no ghost, then the record's ghost, then the coach's again. */
export function nextGhost(): void {
  const { ghost, recordGhost } = current;
  if (ghost) setCoachSettings({ ghost: false, recordGhost: false });
  else if (!recordGhost) setCoachSettings({ recordGhost: true });
  else setCoachSettings({ ghost: true, recordGhost: false });
}

/** Which ghost G has chosen. */
export const ghostMode = (s: CoachSettings): "coach" | "record" | "off" =>
  s.ghost ? "coach" : s.recordGhost ? "record" : "off";

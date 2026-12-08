import type { JumpMetrics } from "../game/jump-metrics";
import { idbRecord, type IdbRecord } from "./idb-record";

/** Training mode: one jump in the log, with the coach's jump in the same wind beside it. */
export interface JumpLogEntry {
  v: 1;
  /** When the jump ended, ISO 8601. */
  at: string;
  /** A training jump or the player's jump in a competition. */
  mode: "training" | "competition";
  hillId: string;
  hillName: string;
  kPointM: number;
  seed: number;
  distanceM: number;
  points: number;
  fell: boolean;
  /** The coach's jump flown in this jump's wind; null when it could not be computed. */
  coach: { distanceM: number; points: number; fell: boolean } | null;
  metrics: JumpMetrics;
  /** The wind the jump started in along the hill, m/s, and whether the menu set it (training mode). */
  startWindMPerS?: number;
  windSet?: boolean;
}

/** Keeps the jump log between visits. */
export interface JumpLogStore {
  load: () => Promise<JumpLogEntry[]>;
  append: (entry: JumpLogEntry) => Promise<void>;
  clear: () => Promise<void>;
}

/** The oldest jumps go once the log holds this many. */
const MAX_ENTRIES = 20000;
const LOG_PLACE = { db: "telemark-jump-log", store: "log", key: "jumps" } as const;

const isEntry = (e: unknown): e is JumpLogEntry => typeof e === "object" && e !== null && "v" in e && e.v === 1;
const entriesOf = (value: unknown): JumpLogEntry[] => (Array.isArray(value) ? value.filter(isEntry) : []);

function recordJumpLogStore(stored: IdbRecord): JumpLogStore {
  return {
    load: async () => entriesOf(await stored.get()),
    append: async (entry) => {
      await stored.update((current) => [...entriesOf(current), entry].slice(-MAX_ENTRIES));
    },
    clear: () => stored.put([]),
  };
}

function memoryJumpLogStore(): JumpLogStore {
  let entries: JumpLogEntry[] = [];
  return {
    load: () => Promise.resolve(entries),
    append: (entry) => {
      entries = [...entries, entry].slice(-MAX_ENTRIES);
      return Promise.resolve();
    },
    clear: () => {
      entries = [];
      return Promise.resolve();
    },
  };
}

/** IndexedDB where the browser offers it, otherwise memory (the log then lasts for the visit). */
function detectJumpLogStore(scope: { indexedDB?: IDBFactory } = globalThis): JumpLogStore {
  try {
    if (scope.indexedDB) {
      const primary = recordJumpLogStore(idbRecord(scope.indexedDB, LOG_PLACE));
      const fallback = memoryJumpLogStore();
      // A failing store keeps the jumps of the visit in memory rather than losing them.
      return {
        load: () => primary.load().catch(() => fallback.load()),
        append: (entry) => primary.append(entry).catch(() => fallback.append(entry)),
        clear: () => primary.clear().catch(() => fallback.clear()),
      };
    }
  } catch {
    // Access to indexedDB itself can throw in locked-down frames.
  }
  return memoryJumpLogStore();
}

/** The one store of the page. */
export const JUMP_LOG: JumpLogStore = detectJumpLogStore();

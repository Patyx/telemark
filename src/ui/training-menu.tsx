import { useEffect, useState } from "react";
import {
  coachSettings,
  ghostMode,
  onCoachSettings,
  setCoachSettings,
  TRAINING_WINDS,
  type CoachSettings,
} from "../game/coach-settings";
import { logCsv } from "../game/jump-log-summary";
import { JUMP_LOG } from "../storage/jump-log-store";
import { TRAINING_TEXT as T } from "../text/training-text";
import { downloadText, fileDate } from "./download-text";

const NATURAL = "natural";

/** Training mode: the log as a file, every field of every jump (with the lean through each flight) or one row each. */
async function exportLog(format: "json" | "csv"): Promise<void> {
  const entries = await JUMP_LOG.load();
  const name = `telemark-jumps-${fileDate()}`;
  if (format === "json") downloadText(`${name}.json`, JSON.stringify(entries, null, 1), "application/json");
  else downloadText(`${name}.csv`, logCsv(entries), "text/csv");
}

function useCoachSettings(): CoachSettings {
  const [settings, setSettings] = useState(coachSettings);
  useEffect(() => onCoachSettings(setSettings), []);
  return settings;
}

/**
 * Training mode, in the ESC menu of a training jump: the wind the next jumps start in, the keys with what each
 * switch is set to, and the jump log (export, reset).
 */
export function TrainingMenu() {
  const settings = useCoachSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const [note, setNote] = useState("");
  const wind = settings.windMPerS;
  return (
    <section className="settings-group training-menu" aria-labelledby="training-menu-title">
      <h2 className="hill-section-title" id="training-menu-title">
        {T.menuTitle}
      </h2>
      <label className="training-wind">
        <span>{T.windTitle}</span>
        <select
          className="pixel-select"
          value={wind === null ? NATURAL : String(wind)}
          onChange={(e) => {
            const v = e.currentTarget.value;
            const n = Number(v);
            setCoachSettings({ windMPerS: v === NATURAL || !Number.isFinite(n) ? null : n });
          }}
        >
          <option value={NATURAL}>{T.windNatural}</option>
          {TRAINING_WINDS.map((mps) => (
            <option key={mps} value={String(mps)}>
              {T.windOption(mps)}
            </option>
          ))}
        </select>
      </label>
      <p className="note">{T.windNote}</p>
      <dl className="training-keys">
        <div>
          <dt>{T.ghostKey}</dt>
          <dd>{T.ghostRow(ghostMode(settings))}</dd>
        </div>
        {T.keyRows.map(([key, what, setting]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{`${what}: ${settings[setting] ? T.on : T.off}`}</dd>
          </div>
        ))}
        {T.plainKeys.map(([key, what]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="pixel-button" onClick={() => void exportLog("json")}>
        {T.exportJson}
      </button>
      <button type="button" className="pixel-button" onClick={() => void exportLog("csv")}>
        {T.exportCsv}
      </button>
      <button
        type="button"
        className="pixel-button"
        onClick={() => {
          if (!confirmReset) {
            setConfirmReset(true);
            setNote("");
            return;
          }
          setConfirmReset(false);
          void JUMP_LOG.clear().then(() => setNote(T.resetDone));
        }}
        onBlur={() => setConfirmReset(false)}
      >
        {confirmReset ? T.confirmReset : T.resetAll}
      </button>
      {note !== "" && (
        <p className="note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}

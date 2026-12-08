import { useEffect, useRef, useState } from "react";
import { coachSettings, onCoachSettings, setCoachSettings, type CoachSettings } from "../game/coach-settings";
import {
  findings,
  firstSecondError,
  hillSummaries,
  logCsv,
  RAD_PER_GAP_PX,
  restError,
  type HillSummary,
} from "../game/jump-log-summary";
import { officeRecordM } from "../game/office-records";
import { JUMP_LOG, type JumpLogEntry } from "../storage/jump-log-store";
import { TRAINING_TEXT as T } from "../text/training-text";
import { downloadText, fileDate } from "./download-text";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

const RECENT = 25;

const m = (x: number | null, d = 1) => (x === null ? "-" : x.toFixed(d));
const signedFrames = (x: number | null) => {
  if (x === null) return "-";
  if (Math.abs(x) < 0.5) return `on time (${x >= 0 ? "+" : ""}${x.toFixed(1)})`;
  return `${Math.abs(x).toFixed(1)} ${x > 0 ? "early" : "late"}`;
};
const signedPx = (rad: number | null) => {
  if (rad === null) return "-";
  const px = rad / RAD_PER_GAP_PX;
  if (Math.abs(px) < 0.25) return "on target";
  return `${px > 0 ? "+" : "-"}${Math.abs(px).toFixed(1)} px`;
};
const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);

/** A switch of the coaching overlay. */
function SwitchBox({ on, label, set }: { on: boolean; label: string; set: (on: boolean) => void }) {
  return (
    <label className="settings-check">
      <input type="checkbox" checked={on} onChange={(e) => set(e.currentTarget.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Training mode: the office record of the hill and how the player's best stands against it. */
function OfficeCells({ hillId, best }: { hillId: string; best: number | null }) {
  const office = officeRecordM(hillId);
  return (
    <>
      <td>{office === null ? "-" : office.toFixed(2)}</td>
      <td>{office === null || best === null ? "-" : T.versus(best - office)}</td>
    </>
  );
}

function HillTable({ hills }: { hills: readonly HillSummary[] }) {
  return (
    <div className="log-table-wrap">
      <table className="log-table">
        <caption>{T.perHill}</caption>
        <thead>
          <tr>
            {T.hillColumns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hills.map((h) => (
            <tr key={h.hillId}>
              <td>{T.hill(h.hillName, h.kPointM)}</td>
              <td>{h.jumps}</td>
              <td>{h.falls}</td>
              <td>{m(h.meanDistanceM)}</td>
              <td>{m(h.bestDistanceM)}</td>
              <OfficeCells hillId={h.hillId} best={h.bestDistanceM} />
              <td>{m(h.meanCoachM)}</td>
              <td>{h.meanLostM === null ? "-" : T.metres(h.meanLostM)}</td>
              <td>{signedFrames(h.takeoffErrorFrames)}</td>
              <td>{h.takeoffSpreadFrames === null ? "-" : T.spread(h.takeoffSpreadFrames)}</td>
              <td>{signedPx(h.firstSecondErrorRad)}</td>
              <td>{signedPx(h.restErrorRad)}</td>
              <td>{h.thirdsErrorRad.map(signedPx).join(" / ")}</td>
              <td>{pct(h.onTargetShare)}</td>
              <td>{pct(h.tooMuchShare)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecentTable({ entries }: { entries: readonly JumpLogEntry[] }) {
  const recent = entries.slice(-RECENT).toReversed();
  return (
    <div className="log-table-wrap">
      <table className="log-table">
        <caption>{T.recent(recent.length)}</caption>
        <thead>
          <tr>
            {T.recentColumns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {recent.map((e) => {
            const x = e.metrics;
            const first = firstSecondError(x);
            const rest = restError(x);
            return (
              <tr key={`${e.at}-${e.seed}`}>
                <td>{new Date(e.at).toLocaleString()}</td>
                <td>{T.k(e.kPointM)}</td>
                <td>{T.wind(x.windClass, x.windAtTakeoffMPerS)}</td>
                <td>{e.fell ? T.fallDistance(e.distanceM) : e.distanceM.toFixed(1)}</td>
                <td>{e.coach === null ? "-" : e.coach.fell ? T.fall : e.coach.distanceM.toFixed(1)}</td>
                <td>{signedFrames(x.takeoffErrorFrames)}</td>
                <td>{signedPx(first)}</td>
                <td>{signedPx(rest)}</td>
                <td>{T.landing(x.twoFootedLanding, x.landingPrepS)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Training mode: the jump log, summed up per hill with what to work on, and the coaching switches. */
export function TrainingLogScreen({ onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [entries, setEntries] = useState<JumpLogEntry[] | null>(null);
  const [settings, setSettings] = useState<CoachSettings>(coachSettings());
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => {
    let live = true;
    void JUMP_LOG.load().then((loaded) => {
      if (live) setEntries(loaded);
    });
    const stop = onCoachSettings(setSettings);
    return () => {
      live = false;
      stop();
    };
  }, []);
  const hills = entries === null ? [] : hillSummaries(entries);
  const found = findings(hills).slice(0, 12);
  return (
    <main className="screen training-log" lang="en">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {T.title}
      </h1>
      <div className="settings-group">
        <label className="settings-check">
          <input
            type="checkbox"
            checked={settings.indicator}
            onChange={(e) => setCoachSettings({ indicator: e.currentTarget.checked })}
          />
          <span>{T.indicatorSwitch}</span>
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            checked={settings.ghost}
            onChange={(e) => setCoachSettings({ ghost: e.currentTarget.checked })}
          />
          <span>{T.ghostSwitch}</span>
        </label>
        <SwitchBox
          on={settings.sameTakeoffGhost}
          label={T.sameTakeoffSwitch}
          set={(v) => setCoachSettings({ sameTakeoffGhost: v })}
        />
        <SwitchBox on={settings.landingBar} label={T.landingSwitch} set={(v) => setCoachSettings({ landingBar: v })} />
        <SwitchBox on={settings.beep} label={T.beepSwitch} set={(v) => setCoachSettings({ beep: v })} />
      </div>
      <h2 className="hill-section-title">{T.keysTitle}</h2>
      <ul className="log-findings">
        {T.keys.map((k) => (
          <li key={k}>{k}</li>
        ))}
      </ul>
      {entries === null ? (
        <p>{T.loading}</p>
      ) : entries.length === 0 ? (
        <p>{T.empty}</p>
      ) : (
        <>
          <p>{T.intro(entries.length, hills.length)}</p>
          <h2 className="hill-section-title">{T.workOn}</h2>
          {found.length === 0 ? (
            <p>{T.nothingYet}</p>
          ) : (
            <ul className="log-findings">
              {found.map((f) => (
                <li key={`${f.hill}-${f.text}`}>
                  <strong>{`${f.hill}:`}</strong> {f.text}
                </li>
              ))}
            </ul>
          )}
          <HillTable hills={hills} />
          <RecentTable entries={entries} />
        </>
      )}
      <div className="log-actions">
        <button type="button" className="pixel-button" onClick={onBack}>
          {T.back}
        </button>
        {entries !== null && entries.length > 0 && (
          <>
            <button
              type="button"
              className="pixel-button"
              onClick={() => downloadText(`telemark-jumps-${fileDate()}.csv`, logCsv(entries), "text/csv")}
            >
              {T.exportCsv}
            </button>
            <button
              type="button"
              className="pixel-button"
              onClick={() =>
                downloadText(`telemark-jumps-${fileDate()}.json`, JSON.stringify(entries, null, 1), "application/json")
              }
            >
              {T.exportJson}
            </button>
            <button
              type="button"
              className="pixel-button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                void JUMP_LOG.clear().then(() => setEntries([]));
                setConfirmClear(false);
              }}
            >
              {confirmClear ? T.confirmClear : T.clear}
            </button>
          </>
        )}
      </div>
    </main>
  );
}

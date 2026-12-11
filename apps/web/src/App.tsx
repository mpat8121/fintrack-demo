/**
 * Layout:
 *  ┌───────────────────────────────────────────────┬──────────────┐
 *  │ Rail Network Monitor   92 trains  5 alerts  updated 14:47   │
 *  ├───────────────────────────────────────────────┼──────────────┤
 *  │                                               │  Alerts      │
 *  │                  TrainMap                     │  Open|Resolv │
 *  │                                               │  …           │
 *  ├────────────┬──────────────────────────────────┤              │
 *  │ IC 20      │ SpeedChart                       │              │
 *  └────────────┴──────────────────────────────────┴──────────────┘
 */
import { AlertList } from './components/AlertList';
import { SpeedChart } from './components/SpeedChart';
import { TrainMap } from './components/TrainMap';
import { TrainPanel } from './components/TrainPanel';
import { useAlerts, useLiveTrains } from './api/hooks';
import { formatClock } from './lib/format';
import { useNow } from './lib/use-now';
import { useTheme } from './lib/use-theme';
import type { ThemePreference } from './lib/theme';
import { useSelectedTrain } from './useSelectedTrain';

const THEME_OPTIONS: [ThemePreference, string][] = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export function App() {
  const [selected, setSelected] = useSelectedTrain();
  const trains = useLiveTrains();
  const alerts = useAlerts('open');
  const now = useNow();
  const { preference, setPreference } = useTheme();

  const liveTrains = trains.data?.trains ?? [];
  const openAlerts = alerts.data?.alerts ?? [];
  const selectedTrain = liveTrains.find((t) => t.trainKey === selected);
  const trainsWithAlerts = new Set(openAlerts.map((a) => a.trainKey)).size;

  return (
    <div className="layout">
      <header className="header">
        <h1>Rail Network Monitor</h1>
        <p className="header-stat">
          <strong>{trains.data ? liveTrains.length : '–'}</strong> trains reporting
        </p>
        <p className="header-stat">
          <strong>{alerts.data ? trainsWithAlerts : '–'}</strong> {trainsWithAlerts === 1 ? 'train' : 'trains'} with alerts
        </p>
        <p className="header-stat muted">
          {trains.data ? `Updated ${formatClock(new Date(trains.data.generatedAt))}` : 'Connecting…'}
        </p>
        {(trains.isError || alerts.isError) && (
          <p className="header-error" role="status">
            Can't reach the API. Retrying every 30 seconds.
          </p>
        )}
        <p className="header-source muted">Live data from Fintraffic Digitraffic</p>
        <div className="segmented" role="group" aria-label="Colour theme">
          {THEME_OPTIONS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={preference === value} onClick={() => setPreference(value)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="map">
        <TrainMap trains={liveTrains} openAlerts={openAlerts} now={now} selected={selected} onSelect={setSelected} />
      </main>

      <section className="detail" aria-label="Selected train">
        <TrainPanel trainKey={selected} train={selectedTrain} onClear={() => setSelected(null)} />
        <SpeedChart trainKey={selected} />
      </section>

      <aside className="alerts">
        <AlertList
          openAlerts={openAlerts}
          openLoaded={alerts.isSuccess}
          now={now}
          selected={selected}
          onSelect={setSelected}
        />
      </aside>
    </div>
  );
}

/**
 * The selected train's identity and current state. The headcode is the one big type element
 * on the page, set like a departure board.
 */
import type { TrainKey, TrainSummaryDto } from '@rail/shared';
import { parseTrainKey } from '@rail/shared';
import { formatClock, formatDelay, trainLabel } from '../lib/format';

interface Props {
  trainKey: TrainKey | null;
  train: TrainSummaryDto | undefined;
  onClear: () => void;
}

export function TrainPanel({ trainKey, train, onClear }: Props) {
  if (!trainKey) {
    return (
      <div className="train-panel train-panel-empty">
        <p>Select a train on the map, or an alert, to see its speed over the last six hours.</p>
      </div>
    );
  }

  const { trainNumber, departureDate } = parseTrainKey(trainKey);
  const label = train ? trainLabel(train) : `Train ${trainNumber}`;

  return (
    <div className="train-panel">
      <h2 className="headcode">{label}</h2>
      <p className="train-panel-date">Departed {departureDate}</p>
      {train ? (
        <dl className="train-stats">
          <div>
            <dt>Speed</dt>
            <dd>{train.speedKmh} km/h</dd>
          </div>
          <div>
            <dt>Schedule</dt>
            <dd>{formatDelay(train.delayMinutes)}</dd>
          </div>
          <div>
            <dt>Last position</dt>
            <dd>{formatClock(new Date(train.lastPositionAt))}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">Not reporting a position right now.</p>
      )}
      <button type="button" className="link-button" onClick={onClear}>
        Clear selection
      </button>
    </div>
  );
}

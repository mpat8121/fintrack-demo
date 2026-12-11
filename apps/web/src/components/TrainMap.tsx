/**
 * Live map of trains. MapLibre (WebGL) rather than Leaflet/DOM markers: rendering trains
 * as ONE GeoJSON source + circle layer scales to thousands of points without per-marker
 * React components.
 *
 * Encoding (see lib/theme.ts): normal trains are a muted neutral, colour marks problems,
 * size grows with severity, and "no recent position" is a hollow ring, so every state can
 * be told apart without relying on colour.
 * Base map: OpenFreeMap Positron / Dark (free, no API key), muted so the trains carry the colour.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Map, { Layer, Popup, Source, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre';
// MapLibre finds its worker relative to its own module URL, which breaks once Vite pre-bundles or
// bundles it (404 → blank map). Hand it the worker file explicitly; works in dev and in the build.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { CircleLayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import type { AlertDto, TrainKey, TrainSummaryDto } from '@rail/shared';
import { formatDelay, trainLabel } from '../lib/format';
import { prefersReducedMotion, type Palette } from '../lib/theme';
import { toTrainFeatures, type TrainStatus } from '../lib/train-status';
import { useTheme } from '../lib/use-theme';

// Finland's rail network, Hanko to Kolari. Fitted to the container, so the dense south stays in view.
const FINLAND = {
  bounds: [[21.0, 59.75], [30.6, 67.5]] as [[number, number], [number, number]],
  fitBoundsOptions: { padding: 24 },
};
const LAYER_ID = 'trains';

/** Legend order = severity order. Radius in px at the default zoom; the layer scales up with zoom. */
const STATUS_STYLE: Record<TrainStatus, { label: string; radius: number; hollow: boolean }> = {
  critical: { label: 'Critical alert', radius: 7, hollow: false },
  warning: { label: 'Late or warning', radius: 6, hollow: false },
  good: { label: 'Running normally', radius: 4, hollow: false },
  stale: { label: 'No recent position', radius: 4, hollow: true },
};

const status: ExpressionSpecification = ['get', 'status'];
const selected: ExpressionSpecification = ['get', 'selected'];
const selectedBump: ExpressionSpecification = ['case', selected, 3, 0];

function circlePaint(colors: Palette): CircleLayerSpecification['paint'] {
  return {
    'circle-radius': [
      'interpolate', ['linear'], ['zoom'],
      4, ['+', ['match', status, 'critical', 7, 'warning', 6, 4], selectedBump],
      10, ['+', ['match', status, 'critical', 10, 'warning', 9, 7], selectedBump],
    ],
    'circle-color': [
      'match', status,
      'critical', colors.status.critical,
      'warning', colors.status.warning,
      colors.status.good,
    ],
    'circle-opacity': ['case', ['==', status, 'stale'], 0, 1],
    // 2px surface ring keeps overlapping dots legible; stale trains are the ring alone;
    // the selected train gets a signal-blue ring.
    'circle-stroke-width': ['case', selected, 3, 2],
    'circle-stroke-color': [
      'case',
      selected, colors.signal,
      ['==', status, 'stale'], colors.status.stale,
      colors.surface,
    ],
  };
}

function LegendMark({ status: s, colors }: { status: TrainStatus; colors: Palette }) {
  const { radius, hollow } = STATUS_STYLE[s];
  const color = colors.status[s];
  const size = radius * 2;
  return (
    <span
      className="legend-mark"
      aria-hidden
      style={{
        width: size,
        height: size,
        background: hollow ? 'transparent' : color,
        border: hollow ? `2px solid ${color}` : undefined,
      }}
    />
  );
}

interface Props {
  trains: TrainSummaryDto[];
  openAlerts: AlertDto[];
  now: Date;
  selected: TrainKey | null;
  onSelect: (key: TrainKey | null) => void;
}

interface Hover {
  trainKey: TrainKey;
  lng: number;
  lat: number;
}

export function TrainMap({ trains, openAlerts, now, selected: selectedKey, onSelect }: Props) {
  const { colors } = useTheme();
  const mapRef = useRef<MapRef>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const data = useMemo(() => toTrainFeatures(trains, openAlerts, selectedKey, now), [trains, openAlerts, selectedKey, now]);
  const byKey = useMemo(() => new globalThis.Map(trains.map((t) => [t.trainKey, t])), [trains]);
  const paint = useMemo(() => circlePaint(colors), [colors]);
  const hovered = hover ? byKey.get(hover.trainKey) : undefined;

  // Bring the selected train into view when it's chosen from the alert list (or a shared URL).
  const selectedTrain = selectedKey ? byKey.get(selectedKey) : undefined;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedTrain) return;
    if (map.getBounds().contains(selectedTrain.location)) return;
    map.easeTo({
      center: selectedTrain.location,
      zoom: Math.max(map.getZoom(), 6),
      duration: prefersReducedMotion() ? 0 : 800,
    });
    // Only when the selection changes, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, selectedTrain !== undefined]);

  const onMouseMove = (e: MapLayerMouseEvent) => {
    const feature = e.features?.[0];
    if (!feature) return setHover(null);
    const [lng, lat] = (feature.geometry as { coordinates: [number, number] }).coordinates;
    setHover({ trainKey: feature.properties.trainKey as TrainKey, lng, lat });
  };

  const onClick = (e: MapLayerMouseEvent) => {
    const key = e.features?.[0]?.properties.trainKey as TrainKey | undefined;
    onSelect(key ?? null);
  };

  return (
    <Map
      ref={mapRef}
      initialViewState={FINLAND}
      mapStyle={colors.mapStyle}
      workerUrl={maplibreWorkerUrl}
      style={{ width: '100%', height: '100%' }}
      interactiveLayerIds={[LAYER_ID]}
      cursor={hover ? 'pointer' : 'grab'}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setHover(null)}
      onClick={onClick}
    >
      <Source id="trains" type="geojson" data={data}>
        <Layer
          id={LAYER_ID}
          type="circle"
          layout={{
            // Draw what matters on top: selected, then critical, warning, stale, normal.
            'circle-sort-key': [
              '+',
              ['case', selected, 10, 0],
              ['match', status, 'critical', 3, 'warning', 2, 'stale', 1, 0],
            ],
          }}
          paint={paint}
        />
      </Source>

      {hover && hovered && (
        <Popup longitude={hover.lng} latitude={hover.lat} anchor="bottom" offset={12} closeButton={false} closeOnClick={false}>
          <div className="map-popup">
            <strong>{trainLabel(hovered)}</strong>
            <span>{hovered.speedKmh} km/h</span>
            <span>{formatDelay(hovered.delayMinutes)}</span>
            {hovered.openAlertCount > 0 && (
              <span>{hovered.openAlertCount} open alert{hovered.openAlertCount > 1 ? 's' : ''}</span>
            )}
          </div>
        </Popup>
      )}

      <ul className="map-legend" aria-label="Map legend">
        {(Object.keys(STATUS_STYLE) as TrainStatus[]).map((s) => (
          <li key={s}>
            <span className="legend-mark-slot">
              <LegendMark status={s} colors={colors} />
            </span>
            {STATUS_STYLE[s].label}
          </li>
        ))}
      </ul>
    </Map>
  );
}

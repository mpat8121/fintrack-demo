/**
 * Speed over time for the selected train.
 *
 * Data arrives already downsampled (LTTB, ≤ 500 points) from the API. ECharts also has a
 * built-in `sampling: 'lttb'` option, but doing it server-side means we never ship 10k+
 * points over the wire. rawCount vs returnedCount is shown so the reduction is visible.
 *
 * One series: a 2px line with a 10% wash, no legend (the panel says what's plotted),
 * an axis crosshair tooltip, and stopped periods shaded and labelled.
 */
import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { SpeedPoint, TrainKey } from '@rail/shared';
import { useSpeedSeries } from '../api/hooks';
import { formatClock } from '../lib/format';
import { stoppedRanges } from '../lib/stopped-ranges';
import { fontFamily, type Palette } from '../lib/theme';
import { useTheme } from '../lib/use-theme';

function buildOption(points: SpeedPoint[], colors: Palette): EChartsOption {
  const stops = stoppedRanges(points).filter(([start, end]) => end > start);
  return {
    animation: false,
    textStyle: { fontFamily, color: colors.inkSecondary },
    grid: { left: 44, right: 16, top: 28, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: colors.inkSecondary, width: 1 } },
      backgroundColor: colors.surface,
      borderColor: colors.hairline,
      textStyle: { fontFamily, color: colors.ink },
      formatter: (params) => {
        const p = (Array.isArray(params) ? params[0] : params) as { value: SpeedPoint } | undefined;
        if (!p) return '';
        const [t, speed] = p.value;
        // Value leads, label follows.
        return `<strong style="font-size:15px">${speed} km/h</strong><br/><span style="color:${colors.inkSecondary}">${formatClock(new Date(t))}</span>`;
      },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: colors.axis } },
      axisTick: { show: false },
      axisLabel: { color: colors.inkSecondary, hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      name: 'km/h',
      nameTextStyle: { color: colors.inkSecondary, align: 'right' },
      min: 0,
      axisLabel: { color: colors.inkSecondary },
      splitLine: { lineStyle: { color: colors.grid, width: 1 } },
    },
    dataZoom: [{ type: 'inside' }],
    series: [
      {
        type: 'line',
        data: points,
        showSymbol: false,
        lineStyle: { width: 2, color: colors.signal, cap: 'round', join: 'round' },
        itemStyle: { color: colors.signal },
        areaStyle: { color: colors.signal, opacity: 0.1 },
        markArea: {
          silent: true,
          itemStyle: { color: colors.inkSecondary, opacity: 0.1 },
          label: { show: true, position: 'insideTop', color: colors.inkSecondary, formatter: 'Stopped' },
          data: stops.map(([start, end]) => [{ xAxis: start }, { xAxis: end }]),
        },
      },
    ],
  };
}

export function SpeedChart({ trainKey }: { trainKey: TrainKey | null }) {
  const { colors } = useTheme();
  const series = useSpeedSeries(trainKey);
  const option = useMemo(() => (series.data ? buildOption(series.data.points, colors) : null), [series.data, colors]);

  if (!trainKey) return <div className="chart-empty" />;
  if (series.isPending) return <div className="chart-empty">Loading speed data…</div>;
  if (series.isError) return <div className="chart-empty error">Couldn't load speed data. Retrying every 30 seconds.</div>;

  const { rawCount, returnedCount, algorithm, points } = series.data;
  if (rawCount === 0) {
    return <div className="chart-empty">No positions recorded for this train in the last six hours yet.</div>;
  }
  if (rawCount === 1) {
    // A line needs two points; one point would render as an empty, mis-scaled chart.
    return <div className="chart-empty">Only one position recorded in the last six hours ({points[0]![1]} km/h). The chart appears from the next one.</div>;
  }

  return (
    // Refetch keeps the frame: hold the previous chart, dimmed, while switching trains.
    <figure className="speed-chart" style={{ opacity: series.isPlaceholderData ? 0.5 : 1 }}>
      <figcaption>
        Speed, last six hours.{' '}
        <span className="muted">
          {algorithm === 'lttb'
            ? `Showing ${returnedCount.toLocaleString()} of ${rawCount.toLocaleString()} samples, downsampled with LTTB.`
            : `${rawCount.toLocaleString()} samples.`}
        </span>
      </figcaption>
      <ReactECharts option={option!} notMerge style={{ height: '100%', minHeight: 0, flex: 1 }} />
      <details className="data-table">
        <summary>Show data as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Speed (km/h)</th>
            </tr>
          </thead>
          <tbody>
            {/* Index key: timestamps aren't guaranteed unique (ingest is at-least-once). */}
            {points.map(([t, speed], i) => (
              <tr key={i}>
                <td>{formatClock(new Date(t))}</td>
                <td>{speed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

import { useCallback, useId } from 'react';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { PageLoader } from '../../components/common/PageLoader';
import { useResource } from '../../hooks/useResource';
import { getAnalytics } from '../../services/adminService';
import type { WeekPoint } from '../../types/admin';
import { CLAIM_STATUS_LABELS } from '../../utils/claimLabels';
import { formatDuration } from '../../utils/adminLabels';
import type { ClaimStatus } from '../../types/claim';
import styles from './Admin.module.css';

const SERIES = [
  { key: 'lost', label: 'Lost reports', color: 'var(--color-primary)' },
  { key: 'found', label: 'Found reports', color: 'var(--color-text-muted)' },
  { key: 'recovered', label: 'Recovered', color: 'var(--color-success, #2e7d4f)' },
] as const;

/** Grouped bars drawn as SVG. The viewBox scales, so the chart fits any screen width. */
function WeeklyChart({ weeks }: { weeks: WeekPoint[] }) {
  const titleId = useId();
  const width = 640;
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 30, left: 30 };
  const max = Math.max(1, ...weeks.flatMap((w) => [w.lost, w.found, w.recovered]));
  const top = Math.max(4, Math.ceil(max / 4) * 4);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const group = innerW / weeks.length;
  const barW = Math.min(18, (group - 10) / 3);
  const y = (value: number) => pad.top + innerH - (value / top) * innerH;

  return (
    <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId}>
      <title id={titleId}>Weekly lost reports, found reports and recoveries</title>
      {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
        const value = Math.round(top * fraction);
        return (
          <g key={fraction}>
            <line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} stroke="var(--color-border)" strokeWidth="1" />
            <text x={pad.left - 6} y={y(value) + 4} textAnchor="end" fontSize="11" fill="var(--color-text-muted)">{value}</text>
          </g>
        );
      })}
      {weeks.map((week, index) => {
        const x0 = pad.left + index * group + (group - barW * 3 - 4) / 2;
        const label = new Date(week.weekStart).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
        return (
          <g key={week.weekStart}>
            {SERIES.map((series, i) => {
              const value = week[series.key];
              return <rect key={series.key} x={x0 + i * (barW + 2)} y={y(value)} width={barW} height={Math.max(0, pad.top + innerH - y(value))} rx="3" fill={series.color} />;
            })}
            <text x={pad.left + index * group + group / 2} y={height - 10} textAnchor="middle" fontSize="11" fill="var(--color-text-muted)">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function BarList({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={styles.bars}>
      {rows.map((row) => (
        <li key={row.label} className={styles.barRow}>
          <span className={styles.barLabel}>{row.label}</span>
          <span className={styles.barTrack} aria-hidden="true"><span className={styles.barFill} style={{ display: 'block', width: `${(row.value / max) * 100}%` }} /></span>
          <span className={styles.barValue}>{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function AdminAnalyticsPage() {
  const load = useCallback(() => getAnalytics(8), []);
  const { result, reload } = useResource(load);

  if (result === null) return <div className={`container ${styles.page}`}><PageLoader label="Loading analytics" /></div>;
  if (!result.ok) {
    return (
      <div className={`container ${styles.page}`}>
        <EmptyState tone="error" title="We could not load analytics" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      </div>
    );
  }

  const { weeks, categories, claimsByStatus, recovery } = result.data;
  const claimRows = Object.entries(claimsByStatus).map(([status, value]) => ({ label: CLAIM_STATUS_LABELS[status as ClaimStatus] ?? status, value }));

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Analytics</h1>
        <p className={styles.lead}>The last 8 weeks, with weeks starting on Monday.</p>
      </header>

      <section className={styles.tiles} aria-label="Recovery time">
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Average recovery time</span>
          <span className={styles.tileValue}>{formatDuration(recovery.averageHours)}</span>
          <span className={styles.tileNote}>From the day the found item was reported to the confirmed handover</span>
        </div>
        <div className={styles.tile}>
          <span className={styles.tileLabel}>Completed recoveries</span>
          <span className={styles.tileValue}>{recovery.completed}</span>
          <span className={styles.tileNote}>Counted in the average</span>
        </div>
      </section>

      <section className={styles.chartCard} aria-labelledby="weekly-heading">
        <h2 id="weekly-heading" className={styles.sectionTitle}>Reports and recoveries per week</h2>
        <WeeklyChart weeks={weeks} />
        <ul className={styles.legend}>
          {SERIES.map((series) => (
            <li key={series.key}><span className={styles.swatch} style={{ background: series.color }} />{series.label}</li>
          ))}
        </ul>
        <table className={styles.visuallyHidden}>
          <caption>Weekly numbers</caption>
          <thead><tr><th>Week starting</th><th>Lost</th><th>Found</th><th>Recovered</th></tr></thead>
          <tbody>
            {weeks.map((w) => <tr key={w.weekStart}><td>{w.weekStart}</td><td>{w.lost}</td><td>{w.found}</td><td>{w.recovered}</td></tr>)}
          </tbody>
        </table>
      </section>

      <div className={styles.twoCols}>
        <section className={styles.chartCard} aria-labelledby="cat-heading">
          <h2 id="cat-heading" className={styles.sectionTitle}>Reports by category</h2>
          <BarList rows={categories.map((c) => ({ label: c.label, value: c.count }))} />
        </section>
        <section className={styles.chartCard} aria-labelledby="claims-heading">
          <h2 id="claims-heading" className={styles.sectionTitle}>Claims by status</h2>
          {claimRows.length === 0 ? <p className={styles.muted}>No claims yet.</p> : <BarList rows={claimRows} />}
        </section>
      </div>
    </div>
  );
}

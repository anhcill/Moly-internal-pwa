import { useMemo } from 'react';

export interface DonutSlice {
  label: string;
  value: number;
  color?: string;
  formattedValue?: string;
}

interface Props {
  title: string;
  subtitle?: string;
  centerLabel: string;
  centerSubLabel?: string;
  slices: readonly DonutSlice[];
  emptyText?: string;
}

const DEFAULT_PALETTE = [
  '#2563eb',
  '#14b8a6',
  '#9333ea',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#64748b',
];

export function DonutBreakdownChart({
  title,
  subtitle,
  centerLabel,
  centerSubLabel,
  slices,
  emptyText = 'Chưa có dữ liệu phân bổ.',
}: Props) {
  const prepared = useMemo(() => {
    const positive = slices.filter((s) => s.value > 0);
    const total = positive.reduce((acc, s) => acc + s.value, 0);
    if (total <= 0) return { total: 0, items: [] };

    const sorted = [...positive].sort((a, b) => b.value - a.value);
    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5);
    if (rest.length > 0) {
      top.push({
        label: 'Khác',
        value: rest.reduce((acc, s) => acc + s.value, 0),
        color: '#64748b',
      });
    }

    const r = 46;
    const circumference = 2 * Math.PI * r;
    let offset = 0;

    const items = top.map((s, idx) => {
      const pct = (s.value / total) * 100;
      const dash = (s.value / total) * circumference;
      const segment = {
        ...s,
        color: s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]!,
        pct,
        dash,
        offset,
      };
      offset += dash;
      return segment;
    });

    return { total, circumference, items };
  }, [slices]);

  return (
    <section className="card" aria-label={title}>
      <div className="card-heading">
        <div>
          <h2 className="card-title">{title}</h2>
          {subtitle && (
            <div className="student-card__meta" style={{ marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {prepared.total <= 0 ? (
        <div className="student-card__meta">{emptyText}</div>
      ) : (
        <div className="donut-layout">
          <div className="donut-ring-wrap">
            <svg viewBox="0 0 120 120" className="donut-svg" role="img" aria-label={title}>
              <circle
                cx={60}
                cy={60}
                r={46}
                fill="none"
                stroke="var(--moly-chart-grid)"
                strokeWidth={14}
              />
              {prepared.items.map((item) => (
                <circle
                  key={item.label}
                  cx={60}
                  cy={60}
                  r={46}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={14}
                  strokeDasharray={`${item.dash} ${prepared.circumference! - item.dash}`}
                  strokeDashoffset={-item.offset}
                  transform="rotate(-90 60 60)"
                />
              ))}
            </svg>
            <div className="donut-center">
              <div className="donut-center__val">{centerLabel}</div>
              {centerSubLabel && <div className="donut-center__sub">{centerSubLabel}</div>}
            </div>
          </div>

          <div className="donut-legend">
            {prepared.items.map((item) => (
              <div key={item.label} className="donut-legend__row">
                <span className="donut-legend__left">
                  <span
                    className="donut-legend__dot"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="donut-legend__name">{item.label}</span>
                </span>
                <span className="donut-legend__right">
                  {item.formattedValue ?? item.value} · {item.pct.toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

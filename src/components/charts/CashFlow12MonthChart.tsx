import { useMemo, useState } from 'react';
import { formatVnd } from '../../lib/tuition';
import type { FinanceWorkspaceMonthDto } from '../../types/api';

export interface MonthlyBucket {
  monthNumber: number; // 1..12
  inflow: number;
  outflow: number;
  net: number;
}

interface Props {
  year: number;
  onYearChange: (nextYear: number) => void;
  months: readonly FinanceWorkspaceMonthDto[];
  loading?: boolean;
  title?: string;
}

function compactMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} tỷ`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')} tr`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

/**
 * Normalizes backend UTC month timestamps (+7h VN timezone) into 12 strict calendar buckets (T1..T12)
 * matching Desktop DashboardViewModel so no month is ever duplicated or shifted.
 */
export function buildFullYearBuckets(
  apiMonths: readonly FinanceWorkspaceMonthDto[],
  targetYear: number,
): MonthlyBucket[] {
  const totals = new Map<number, { inflow: number; outflow: number }>();

  for (const row of apiMonths) {
    if ((row.kind || '').toLowerCase() === 'forecast') continue;
    const ms = Date.parse(row.month);
    if (!Number.isFinite(ms)) continue;
    const vnDate = new Date(ms + 7 * 60 * 60 * 1000);
    const y = vnDate.getUTCFullYear();
    const m = vnDate.getUTCMonth() + 1;
    if (y !== targetYear) continue;

    const inflow = Math.max(0, row.actualInflow ?? row.totalInflow ?? 0);
    const outflow = Math.max(0, row.actualOutflow ?? row.totalOutflow ?? 0);
    const cur = totals.get(m) ?? { inflow: 0, outflow: 0 };
    totals.set(m, { inflow: cur.inflow + inflow, outflow: cur.outflow + outflow });
  }

  return Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const row = totals.get(m) ?? { inflow: 0, outflow: 0 };
    return {
      monthNumber: m,
      inflow: row.inflow,
      outflow: row.outflow,
      net: row.inflow - row.outflow,
    };
  });
}

export function CashFlow12MonthChart({
  year,
  onYearChange,
  months,
  loading = false,
  title = 'Dòng tiền thực tế 12 tháng',
}: Props) {
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [selectedMonth, setSelectedMonth] = useState<number>(() =>
    year === currentYear ? currentMonth : 12,
  );

  const buckets = useMemo(() => buildFullYearBuckets(months, year), [months, year]);

  const summary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let maxBar = 1;
    for (const b of buckets) {
      totalIn += b.inflow;
      totalOut += b.outflow;
      if (b.inflow > maxBar) maxBar = b.inflow;
      if (b.outflow > maxBar) maxBar = b.outflow;
    }
    return { totalIn, totalOut, totalNet: totalIn - totalOut, maxBar };
  }, [buckets]);

  const activeBucket = buckets[Math.min(11, Math.max(0, selectedMonth - 1))] ?? buckets[0]!;

  // SVG dimensions
  const width = 520;
  const height = 176;
  const padTop = 16;
  const padBottom = 26;
  const plotHeight = height - padTop - padBottom;
  const colStep = width / 12;

  // Net line scaling
  const netValues = buckets.map((b) => b.net);
  const netMin = Math.min(0, ...netValues);
  const netMax = Math.max(0, ...netValues);
  const netSpan = Math.max(1, netMax - netMin);
  const netY = (v: number) => padTop + ((netMax - v) / netSpan) * (plotHeight - 10) + 4;
  const netPoints = buckets
    .map((b, i) => `${(i + 0.5) * colStep},${netY(b.net).toFixed(1)}`)
    .join(' ');

  return (
    <section className="card" aria-label={title}>
      <div className="card-heading">
        <div>
          <h2 className="card-title">{title}</h2>
          <div className="student-card__meta" style={{ marginTop: 2 }}>
            Năm {year} · Thu {compactMoney(summary.totalIn)} · Chi {compactMoney(summary.totalOut)} ·{' '}
            <strong
              style={{
                color: summary.totalNet >= 0 ? 'var(--moly-success)' : 'var(--moly-danger)',
              }}
            >
              Ròng {compactMoney(summary.totalNet)}
            </strong>
          </div>
        </div>

        <div className="year-stepper" aria-label="Chọn năm dòng tiền">
          <button
            type="button"
            className="year-stepper__btn"
            aria-label="Năm trước"
            disabled={year <= 2020}
            onClick={() => onYearChange(year - 1)}
          >
            ‹
          </button>
          <span className="year-stepper__label">{year}</span>
          <button
            type="button"
            className="year-stepper__btn"
            aria-label="Năm sau"
            disabled={year >= currentYear + 1}
            onClick={() => onYearChange(year + 1)}
          >
            ›
          </button>
        </div>
      </div>

      {/* LEGEND & ACTIVE MONTH CALLOUT */}
      <div className="chart-callout">
        <div className="chart-callout__month">
          Tháng {String(activeBucket.monthNumber).padStart(2, '0')}/{year}
        </div>
        <div className="chart-callout__stats">
          <span style={{ color: 'var(--moly-chart-in)' }}>
            ● Thu {formatVnd(activeBucket.inflow)}
          </span>
          <span style={{ color: 'var(--moly-chart-out)' }}>
            ● Chi {formatVnd(activeBucket.outflow)}
          </span>
          <span
            style={{
              color: activeBucket.net >= 0 ? 'var(--moly-success)' : 'var(--moly-danger)',
            }}
          >
            Ròng {activeBucket.net >= 0 ? '+' : ''}
            {formatVnd(activeBucket.net)}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="skeleton-box" style={{ height: 165 }} />
      ) : (
        <div className="chart-svg-wrap">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Biểu đồ dòng tiền 12 tháng năm ${year}`}
            className="chart-svg"
          >
            {/* Horizontal guide lines */}
            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + plotHeight * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={4}
                  x2={width - 4}
                  y1={y}
                  y2={y}
                  stroke="var(--moly-chart-grid)"
                  strokeWidth={1}
                />
              );
            })}

            {/* Baseline */}
            <line
              x1={4}
              x2={width - 4}
              y1={padTop + plotHeight}
              y2={padTop + plotHeight}
              stroke="var(--moly-border)"
              strokeWidth={1.2}
            />

            {/* 12 Month bar pairs */}
            {buckets.map((b, i) => {
              const xCenter = (i + 0.5) * colStep;
              const barW = 10;
              const gap = 3;
              const inH = b.inflow > 0 ? Math.max(4, (b.inflow / summary.maxBar) * (plotHeight - 8)) : 0;
              const outH =
                b.outflow > 0 ? Math.max(4, (b.outflow / summary.maxBar) * (plotHeight - 8)) : 0;
              const isSelected = b.monthNumber === activeBucket.monthNumber;

              return (
                <g
                  key={b.monthNumber}
                  onClick={() => setSelectedMonth(b.monthNumber)}
                  style={{ cursor: 'pointer' }}
                >
                  {isSelected && (
                    <rect
                      x={i * colStep + 2}
                      y={padTop - 4}
                      width={colStep - 4}
                      height={plotHeight + 24}
                      rx={8}
                      fill="var(--moly-soft)"
                    />
                  )}
                  {/* Invisible hit target */}
                  <rect
                    x={i * colStep}
                    y={0}
                    width={colStep}
                    height={height}
                    fill="transparent"
                  />
                  {/* Inflow bar */}
                  {inH > 0 && (
                    <rect
                      x={xCenter - barW - gap / 2}
                      y={padTop + plotHeight - inH}
                      width={barW}
                      height={inH}
                      rx={3}
                      fill="var(--moly-chart-in)"
                    />
                  )}
                  {/* Outflow bar */}
                  {outH > 0 && (
                    <rect
                      x={xCenter + gap / 2}
                      y={padTop + plotHeight - outH}
                      width={barW}
                      height={outH}
                      rx={3}
                      fill="var(--moly-chart-out)"
                    />
                  )}
                  <text
                    x={xCenter}
                    y={height - 7}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={isSelected ? 700 : 500}
                    fill={isSelected ? 'var(--moly-brand)' : 'var(--moly-muted)'}
                  >
                    T{b.monthNumber}
                  </text>
                </g>
              );
            })}

            {/* Net cashflow trendline */}
            {summary.totalIn > 0 || summary.totalOut > 0 ? (
              <polyline
                fill="none"
                stroke="var(--moly-chart-net)"
                strokeWidth={2}
                strokeDasharray="4 3"
                points={netPoints}
                pointerEvents="none"
              />
            ) : null}
          </svg>
        </div>
      )}

      <div className="student-card__meta" style={{ fontSize: 11.5 }}>
        Chạm vào từng cột tháng (T1–T12) để xem chi tiết Thu · Chi · Ròng.
      </div>
    </section>
  );
}

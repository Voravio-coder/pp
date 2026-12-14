import { useMemo, useState } from 'react';
import { formatRupiah } from '../lib/export';

export const CHART_PALETTE = [
  '#1E3A34', // Forest Green
  '#A91D22', // Crimson Accent
  '#15803D', // Emerald
  '#D97706', // Amber
  '#1D4ED8', // Cobalt
  '#0F766E', // Teal
  '#7C3AED', // Violet
  '#475569', // Slate
];

export interface DonutSlice {
  label: string;
  value: number;
  approvedValue?: number;
  pendingValue?: number;
  color?: string;
  count?: number;
}

export function DonutChart({
  title,
  subtitle,
  slices,
  centerLabel = 'Total',
  emptyText = 'Belum ada data transaksi.',
  size = 188,
}: {
  title: string;
  subtitle?: string;
  slices: DonutSlice[];
  centerLabel?: string;
  emptyText?: string;
  size?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const nonZero = useMemo(
    () =>
      slices
        .filter((s) => s.value > 0)
        .map((s, idx) => ({
          ...s,
          color: s.color || CHART_PALETTE[idx % CHART_PALETTE.length],
        })),
    [slices],
  );

  const total = useMemo(() => nonZero.reduce((sum, s) => sum + s.value, 0), [nonZero]);
  const activeSlice = hoveredIdx !== null ? nonZero[hoveredIdx] ?? null : null;

  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const cx = size / 2;
  const cy = size / 2;

  let cumulativeFraction = 0;

  return (
    <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 flex flex-col justify-between gap-4">
      <div>
        <h3 className="font-display text-sm md:text-base font-bold text-[#182026]">{title}</h3>
        {subtitle && <p className="text-xs text-[#5C6770] mt-0.5">{subtitle}</p>}
      </div>

      {total <= 0 ? (
        <div className="py-6 flex flex-col items-center justify-center text-center gap-3">
          <svg width={132} height={132} viewBox="0 0 132 132" aria-hidden="true">
            <circle
              cx={66}
              cy={66}
              r={48}
              fill="none"
              stroke="#EFECE5"
              strokeWidth={18}
            />
            <text
              x={66}
              y={69}
              textAnchor="middle"
              className="fill-[#8A949E] text-[11px] font-mono"
            >
              Rp0
            </text>
          </svg>
          <p className="text-xs text-[#5C6770] max-w-[240px]">{emptyText}</p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          {/* SVG Donut Ring */}
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke="#F1EFE9"
                strokeWidth={strokeWidth}
              />
              {nonZero.map((slice, idx) => {
                const fraction = slice.value / total;
                const dashLen = Math.max(2, fraction * circumference - (nonZero.length > 1 ? 2 : 0));
                const dashOffset = -cumulativeFraction * circumference;
                cumulativeFraction += fraction;
                const isActive = hoveredIdx === idx;

                return (
                  <circle
                    key={slice.label}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onClick={() => setHoveredIdx(isActive ? null : idx)}
                  />
                );
              })}
            </svg>
            {/* Center Cutout Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5C6770] truncate max-w-full">
                {activeSlice ? activeSlice.label : centerLabel}
              </span>
              <span className="font-mono tabular-nums text-xs md:text-sm font-bold text-[#182026] mt-0.5 truncate max-w-full">
                {formatRupiah(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice && (
                <span className="font-mono text-[10px] font-semibold text-[#A91D22]">
                  {Math.round((activeSlice.value / total) * 100)}%
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="flex-1 w-full space-y-2 max-h-[220px] overflow-y-auto pr-1">
            {nonZero.map((slice, idx) => {
              const pct = Math.round((slice.value / total) * 100);
              const isActive = hoveredIdx === idx;
              return (
                <button
                  key={slice.label}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx(isActive ? null : idx)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#FAF9F6] border-[#182026]'
                      : 'bg-white border-transparent hover:bg-[#FAF9F6] hover:border-[#E4E2DC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="font-medium text-[#182026] truncate">{slice.label}</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#182026] shrink-0">
                      {pct}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-4.5 mt-0.5 text-[11px] text-[#5C6770] font-mono tabular-nums">
                    <span>{formatRupiah(slice.value)}</span>
                    {typeof slice.pendingValue === 'number' && slice.pendingValue > 0 && (
                      <span className="text-[#B45309]">
                        ({formatRupiah(slice.pendingValue)} menunggu)
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface MonthlyChartDatum {
  month: string;
  income: number;
  expense: number;
  approvedIncome?: number;
  approvedExpense?: number;
  pendingIncome?: number;
  pendingExpense?: number;
}

export function GroupedMonthlyBarChart({
  title,
  subtitle,
  data,
  emptyText = 'Belum ada riwayat transaksi bulanan.',
}: {
  title: string;
  subtitle?: string;
  data: MonthlyChartDatum[];
  emptyText?: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const maxVal = useMemo(() => {
    const m = Math.max(0, ...data.map((d) => Math.max(d.income, d.expense)));
    return m > 0 ? m : 1;
  }, [data]);

  const activeDatum =
    selectedIdx !== null && data[selectedIdx]
      ? data[selectedIdx]
      : data.length > 0
        ? data[data.length - 1]
        : null;

  const formatShortMonth = (ym: string) => {
    const [y, m] = ym.split('-');
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const idx = Number(m) - 1;
    return names[idx] ? `${names[idx]} '${(y || '').slice(2)}` : ym;
  };

  return (
    <div className="bg-white border border-[#E4E2DC] rounded-lg p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm md:text-base font-bold text-[#182026]">{title}</h3>
          {subtitle && <p className="text-xs text-[#5C6770] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-4 text-[11px] text-[#5C6770] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D] inline-block" />
            Pemasukan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#B91C1C] inline-block" />
            Pengeluaran
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#5C6770]">{emptyText}</div>
      ) : (
        <>
          {/* Selected Month Inspector Strip */}
          {activeDatum && (
            <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-[#182026]">
                Periode {formatShortMonth(activeDatum.month)}
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                <span className="text-[#15803D] font-semibold">
                  Masuk +{formatRupiah(activeDatum.income)}
                </span>
                <span className="text-[#B91C1C] font-semibold">
                  Keluar -{formatRupiah(activeDatum.expense)}
                </span>
                <span
                  className={`font-bold ${
                    activeDatum.income - activeDatum.expense >= 0 ? 'text-[#1E3A34]' : 'text-[#B91C1C]'
                  }`}
                >
                  Selisih {formatRupiah(activeDatum.income - activeDatum.expense)}
                </span>
              </div>
            </div>
          )}

          {/* Responsive Bar Chart Canvas */}
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[360px]">
              <div className="relative h-48 border-b border-l border-[#E4E2DC] px-3 pt-4 flex items-end justify-around gap-3 bg-[linear-gradient(to_bottom,transparent_49%,#F1EFE9_50%,transparent_51%)]">
                {data.map((d, idx) => {
                  const incPct = Math.max(d.income > 0 ? 4 : 0, Math.round((d.income / maxVal) * 100));
                  const expPct = Math.max(d.expense > 0 ? 4 : 0, Math.round((d.expense / maxVal) * 100));
                  const isSelected =
                    selectedIdx !== null ? selectedIdx === idx : idx === data.length - 1;
                  return (
                    <button
                      key={d.month}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => setSelectedIdx(idx)}
                      className={`flex-1 max-w-[72px] h-full flex flex-col justify-end items-center gap-1.5 pb-0.5 rounded-t transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#F7F6F2]' : 'hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1.5 px-1.5">
                        <div
                          className="w-4 sm:w-5 bg-[#15803D] rounded-t transition-all duration-300"
                          style={{ height: `${incPct}%` }}
                          title={`Pemasukan: ${formatRupiah(d.income)}`}
                        />
                        <div
                          className="w-4 sm:w-5 bg-[#B91C1C] rounded-t transition-all duration-300"
                          style={{ height: `${expPct}%` }}
                          title={`Pengeluaran: ${formatRupiah(d.expense)}`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="px-3 pt-2 flex items-center justify-around gap-3">
                {data.map((d, idx) => {
                  const isSelected =
                    selectedIdx !== null ? selectedIdx === idx : idx === data.length - 1;
                  return (
                    <button
                      key={d.month}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`flex-1 max-w-[72px] text-center font-mono text-[11px] cursor-pointer ${
                        isSelected ? 'font-bold text-[#A91D22]' : 'text-[#5C6770]'
                      }`}
                    >
                      {formatShortMonth(d.month)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

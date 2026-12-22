'use client';

import * as React from 'react';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { formatMoney, formatNumber } from '@/lib/format';
import type { StationReportRow } from '@/lib/types';
import { Button, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/modal';
import {
  Table,
  TableEmpty,
  TableLoading,
  TableWrap,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@/components/ui/table';

export interface ProfitSplitItem {
  id: string;
  name: string;
  percent: number;
}

export interface StationProfitConfig {
  /** 3-tier meter difference × coeff × tariff (+ 10% VAT) or direct cost */
  useMeterCalc: boolean;
  meterCoeff: number;
  dayPrev: number | null;
  dayCurr: number | null;
  dayDiff: number;
  peakPrev: number | null;
  peakCurr: number | null;
  peakDiff: number;
  nightPrev: number | null;
  nightCurr: number | null;
  nightDiff: number;
  dayTariff: number;
  peakTariff: number;
  nightTariff: number;
  vatPercent: number;
  /** Direct cost inputs (used when useMeterCalc is false) */
  dayCost: number;
  eveningCost: number;
  nightCost: number;
  /** Base station/QPay fee % on revenue (e.g. 1% from C44 = -C42 * F44) */
  baseFeePct: number;
  /** Other fixed direct costs (e.g. data SIM) */
  extraCost: number;
  /** Dynamic profit split recipients */
  splits: ProfitSplitItem[];
  /** Total station investment for ROI/payback calculation */
  investment: number;
}

export const DEFAULT_SPLITS: ProfitSplitItem[] = [
  { id: 'owners', name: 'Эзэмшигч', percent: 20 },
  { id: 'support', name: 'Дэмжлэг', percent: 10 },
  { id: 'software', name: 'Программ', percent: 10 },
];

export function createDefaultConfig(): StationProfitConfig {
  return {
    useMeterCalc: false,
    meterCoeff: 40,
    dayPrev: null,
    dayCurr: null,
    dayDiff: 0,
    peakPrev: null,
    peakCurr: null,
    peakDiff: 0,
    nightPrev: null,
    nightCurr: null,
    nightDiff: 0,
    dayTariff: 278,
    peakTariff: 417,
    nightTariff: 168,
    vatPercent: 10,
    dayCost: 0,
    eveningCost: 0,
    nightCost: 0,
    baseFeePct: 1,
    extraCost: 0,
    splits: DEFAULT_SPLITS.map((s) => ({ ...s })),
    investment: 0,
  };
}

const STORAGE_KEY = 'eplug.reports.profitConfig.v1';

const toNullableNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeConfig(raw: any): StationProfitConfig {
  const def = createDefaultConfig();
  if (!raw || typeof raw !== 'object') return def;
  let splits: ProfitSplitItem[];
  if (Array.isArray(raw.splits)) {
    splits = raw.splits.map((s: any, i: number) => ({
      id: String(s?.id || `split-${i}`),
      name: String(s?.name || `Хувь ${i + 1}`),
      percent: Number(s?.percent) || 0,
    }));
  } else {
    splits = [
      { id: 'owners', name: 'Эзэмшигч', percent: Number(raw.ownersPct ?? 20) },
      { id: 'support', name: 'Дэмжлэг', percent: Number(raw.supportPct ?? 10) },
      { id: 'software', name: 'Программ', percent: Number(raw.swPct ?? 10) },
    ];
  }
  return {
    useMeterCalc: Boolean(raw.useMeterCalc),
    meterCoeff: Number(raw.meterCoeff ?? 40) || 40,
    dayPrev: toNullableNum(raw.dayPrev),
    dayCurr: toNullableNum(raw.dayCurr),
    dayDiff: Number(raw.dayDiff) || 0,
    peakPrev: toNullableNum(raw.peakPrev),
    peakCurr: toNullableNum(raw.peakCurr),
    peakDiff: Number(raw.peakDiff) || 0,
    nightPrev: toNullableNum(raw.nightPrev),
    nightCurr: toNullableNum(raw.nightCurr),
    nightDiff: Number(raw.nightDiff) || 0,
    dayTariff: Number(raw.dayTariff ?? 278) || 278,
    peakTariff: Number(raw.peakTariff ?? 417) || 417,
    nightTariff: Number(raw.nightTariff ?? 168) || 168,
    vatPercent: Number(raw.vatPercent ?? 10),
    dayCost: Number(raw.dayCost) || 0,
    eveningCost: Number(raw.eveningCost) || 0,
    nightCost: Number(raw.nightCost) || 0,
    baseFeePct: raw.baseFeePct !== undefined ? Number(raw.baseFeePct) || 0 : 1,
    extraCost: Number(raw.extraCost) || 0,
    splits,
    investment: Number(raw.investment) || 0,
  };
}

export function loadProfitConfigs(): Record<string, StationProfitConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, StationProfitConfig> = {};
    for (const [k, v] of Object.entries(parsed)) {
      out[k] = normalizeConfig(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function collectSplitColumns(
  stations: StationReportRow[],
  configs: Record<string, StationProfitConfig>,
): Array<{ id: string; name: string; percentLabel: string }> {
  const seen = new Map<string, Set<number>>();
  for (const st of stations) {
    const cfg = configs[st.chargePointId] ?? createDefaultConfig();
    for (const s of cfg.splits) {
      const key = s.name.trim() || s.id;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)!.add(s.percent);
    }
  }
  if (seen.size === 0) {
    for (const s of DEFAULT_SPLITS) {
      seen.set(s.name, new Set([s.percent]));
    }
  }
  return Array.from(seen.entries()).map(([name, pcts]) => {
    const arr = Array.from(pcts);
    const percentLabel =
      arr.length === 1
        ? `${arr[0]}%`
        : `${Math.min(...arr)}–${Math.max(...arr)}%`;
    return { id: name, name, percentLabel };
  });
}

export function computeStationProfit(st: StationReportRow, cfg?: StationProfitConfig) {
  const c = cfg ?? createDefaultConfig();
  const revenue = Math.round(st.gross ?? 0);

  // Excel Row 24–29: 3-tier meter consumption & VAT or direct cost sum
  let electricityCost = 0;
  if (c.useMeterCalc) {
    const dayKwh = (c.dayDiff || 0) * (c.meterCoeff || 40);
    const peakKwh = (c.peakDiff || 0) * (c.meterCoeff || 40);
    const nightKwh = (c.nightDiff || 0) * (c.meterCoeff || 40);
    const netElec =
      dayKwh * (c.dayTariff || 0) +
      peakKwh * (c.peakTariff || 0) +
      nightKwh * (c.nightTariff || 0);
    electricityCost = Math.round(netElec * (1 + (c.vatPercent || 0) / 100));
  } else {
    electricityCost = Math.round((c.dayCost || 0) + (c.eveningCost || 0) + (c.nightCost || 0));
  }

  // Excel Row 44: Base fee % of revenue (e.g. QPay 1%)
  const baseFeeAmount = Math.round((revenue * (c.baseFeePct || 0)) / 100);
  // Excel Row 46: Total direct cost = electricity + base fee + other fixed costs
  const totalCost = electricityCost + baseFeeAmount + Math.round(c.extraCost || 0);
  // Excel Row 47 / M33: Profit = revenue - total cost
  const profit = revenue - totalCost;

  const splitAmounts: Record<string, { amount: number; percent: number }> = {};
  let allocatedAmount = 0;
  let allocatedPct = 0;
  for (const s of c.splits) {
    const key = s.name.trim() || s.id;
    const amt = Math.round((profit * s.percent) / 100);
    const prev = splitAmounts[key];
    splitAmounts[key] = {
      amount: (prev?.amount ?? 0) + amt,
      percent: (prev?.percent ?? 0) + s.percent,
    };
    allocatedAmount += amt;
    allocatedPct += s.percent;
  }

  // Excel Row 37–38 & Row 45–46: Pure profit, remaining investment, payback & +5% projection
  const purePct = Math.max(0, Math.round((100 - allocatedPct) * 100) / 100);
  const pureProfit = profit - allocatedAmount;
  const investment = Math.round(c.investment || 0);
  const remainingInvestment = investment > 0 ? Math.max(0, investment - pureProfit) : 0;
  const paybackMonths =
    investment > 0 && pureProfit > 0 ? Math.ceil(remainingInvestment / pureProfit) : null;
  const dailyPureProfit = Math.round(pureProfit / 30);
  const dailyGrowth5 = Math.round((dailyPureProfit * 105) / 100);
  const monthlyGrowth5 = dailyGrowth5 * 30;
  const paybackMonthsGrowth5 =
    investment > 0 && monthlyGrowth5 > 0 ? Math.ceil(remainingInvestment / monthlyGrowth5) : null;

  return {
    config: c,
    electricityCost,
    baseFeeAmount,
    totalCost,
    revenue,
    profit,
    splitAmounts,
    purePct,
    pureProfit,
    investment,
    remainingInvestment,
    paybackMonths,
    dailyPureProfit,
    monthlyGrowth5,
    paybackMonthsGrowth5,
  };
}

export function ProfitAllocationTab({
  stations,
  isLoading,
  configs,
  yearMonth,
  isSaving,
  onSaveConfig,
}: {
  stations: StationReportRow[];
  isLoading: boolean;
  configs: Record<string, StationProfitConfig>;
  yearMonth?: string;
  isSaving?: boolean;
  onSaveConfig: (stationId: string, cfg: StationProfitConfig) => Promise<void> | void;
}) {
  const [editingStation, setEditingStation] = React.useState<StationReportRow | null>(null);
  const [draft, setDraft] = React.useState<StationProfitConfig>(createDefaultConfig);

  const splitColumns = React.useMemo(
    () => collectSplitColumns(stations, configs),
    [stations, configs],
  );

  const rows = React.useMemo(
    () =>
      stations.map((st) => ({
        station: st,
        ...computeStationProfit(st, configs[st.chargePointId]),
      })),
    [stations, configs],
  );

  const totals = React.useMemo(() => {
    const splitTotals: Record<string, number> = {};
    for (const col of splitColumns) splitTotals[col.name] = 0;

    let energyKwh = 0;
    let revenue = 0;
    let baseFeeAmount = 0;
    let totalCost = 0;
    let profit = 0;
    let pureProfit = 0;
    let investment = 0;
    let remainingInvestment = 0;

    for (const r of rows) {
      energyKwh += r.station.energyKwh;
      revenue += r.revenue;
      baseFeeAmount += r.baseFeeAmount;
      totalCost += r.totalCost;
      profit += r.profit;
      pureProfit += r.pureProfit;
      investment += r.investment;
      remainingInvestment += r.remainingInvestment;
      for (const col of splitColumns) {
        splitTotals[col.name] += r.splitAmounts[col.name]?.amount ?? 0;
      }
    }

    return {
      energyKwh,
      revenue,
      baseFeeAmount,
      totalCost,
      profit,
      splitTotals,
      pureProfit,
      investment,
      remainingInvestment,
    };
  }, [rows, splitColumns]);

  function openEdit(st: StationReportRow) {
    setEditingStation(st);
    const existing = configs[st.chargePointId];
    setDraft(
      existing
        ? { ...existing, splits: existing.splits.map((s) => ({ ...s })) }
        : createDefaultConfig(),
    );
  }

  const draftPreview = editingStation ? computeStationProfit(editingStation, draft) : null;
  const colSpan = 11 + splitColumns.length;

  const baseFeeTitlePct = React.useMemo(() => {
    const pcts = Array.from(new Set(rows.map((r) => r.config.baseFeePct)));
    if (pcts.length === 0) return '1%';
    return pcts.length === 1 ? `${pcts[0]}%` : `${Math.min(...pcts)}–${Math.max(...pcts)}%`;
  }, [rows]);

  const pureTitlePct = React.useMemo(() => {
    const pcts = Array.from(new Set(rows.map((r) => r.purePct)));
    if (pcts.length === 0) return '60%';
    return pcts.length === 1 ? `${pcts[0]}%` : `${Math.min(...pcts)}–${Math.max(...pcts)}%`;
  }, [rows]);

  const fmtAmt = (n: number) => formatNumber(Math.round(n));

  return (
    <div className="space-y-4">
      {/* Full Station Table */}
      <TableWrap>
        <Table>
          <THead>
            <tr>
              <TH className="w-10 text-center">№</TH>
              <TH align="left" className="text-left">Станц</TH>
              <TH align="center" className="text-center">кВт·ц</TH>
              <TH align="right" className="text-right">Орлого</TH>
              <TH align="right" className="text-right">Суурь хураамж ({baseFeeTitlePct})</TH>
              <TH align="right" className="text-right">Нийт зардал</TH>
              <TH align="right" className="text-right">Ашиг</TH>
              {splitColumns.map((col) => (
                <TH key={col.id} align="right" className="text-right">
                  {col.name} ({col.percentLabel})
                </TH>
              ))}
              <TH align="right" className="text-right">Цэвэр ашиг ({pureTitlePct})</TH>
              <TH align="right" className="text-right">Станцын өртөг</TH>
              <TH align="right" className="text-right">Үлдэгдэл / Хугацаа</TH>
              <TH align="center" className="text-center w-16">Үйлдэл</TH>
            </tr>
          </THead>
          <TBody>
            {isLoading && rows.length === 0 ? (
              <TableLoading colSpan={colSpan} />
            ) : rows.length === 0 ? (
              <TableEmpty colSpan={colSpan}>Станцын мэдээлэл олдсонгүй.</TableEmpty>
            ) : (
              <>
                {rows.map((r, idx) => (
                  <TR
                    key={r.station.chargePointId}
                    onClick={() => openEdit(r.station)}
                    className="cursor-pointer hover:bg-[var(--color-surface-2)]/70"
                  >
                    <TD align="center" className="text-xs font-mono text-[var(--color-fg-muted)]">
                      {idx + 1}
                    </TD>
                    <TD align="left" className="text-left">
                      <div className="font-medium text-xs text-[var(--color-fg)] whitespace-nowrap">
                        {r.station.name || r.station.cpId}
                      </div>
                    </TD>
                    <TD align="center" className="font-mono text-xs text-center">
                      {r.station.energyKwh.toFixed(2)}
                    </TD>
                    <TD align="right" className="font-mono text-xs font-semibold">
                      {fmtAmt(r.revenue)}
                    </TD>
                    <TD align="right" className="font-mono text-xs text-[var(--color-fg-muted)]">
                      {fmtAmt(r.baseFeeAmount)}
                    </TD>
                    <TD align="right" className="font-mono text-xs text-[var(--color-fg-muted)]">
                      {fmtAmt(r.totalCost)}
                    </TD>
                    <TD align="right" className="font-mono text-xs font-semibold text-emerald-500">
                      {fmtAmt(r.profit)}
                    </TD>
                    {splitColumns.map((col) => {
                      const entry = r.splitAmounts[col.name];
                      return (
                        <TD key={col.id} align="right" className="font-mono text-xs">
                          {entry ? fmtAmt(entry.amount) : <span className="text-[var(--color-fg-subtle)]">—</span>}
                        </TD>
                      );
                    })}
                    <TD align="right" className="font-mono text-xs font-bold text-emerald-500">
                      {fmtAmt(r.pureProfit)}
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      {r.investment > 0 ? (
                        fmtAmt(r.investment)
                      ) : (
                        <span className="text-[var(--color-fg-subtle)]">—</span>
                      )}
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      {r.investment > 0 ? (
                        <div>
                          <div>{fmtAmt(r.remainingInvestment)}</div>
                          <div className="text-[10px] text-[var(--color-fg-muted)]">
                            {r.paybackMonths != null ? `~${r.paybackMonths} сар` : '—'}
                            {r.paybackMonthsGrowth5 != null ? ` (+5%: ~${r.paybackMonthsGrowth5} сар)` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[var(--color-fg-subtle)]">—</span>
                      )}
                    </TD>
                    <TD align="center" className="py-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(r.station);
                        }}
                        title="Засах"
                        aria-label="Зардал ба хувь засах"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </TD>
                  </TR>
                ))}
                <TR className="bg-[var(--color-surface-2)]/70 font-semibold">
                  <TD align="center" className="text-xs">—</TD>
                  <TD align="left" className="text-xs text-left">Нийт ({rows.length} станц)</TD>
                  <TD align="center" className="font-mono text-xs text-center">
                    {totals.energyKwh.toFixed(2)}
                  </TD>
                  <TD align="right" className="font-mono text-xs">{fmtAmt(totals.revenue)}</TD>
                  <TD align="right" className="font-mono text-xs">{fmtAmt(totals.baseFeeAmount)}</TD>
                  <TD align="right" className="font-mono text-xs">{fmtAmt(totals.totalCost)}</TD>
                  <TD align="right" className="font-mono text-xs text-emerald-500">
                    {fmtAmt(totals.profit)}
                  </TD>
                  {splitColumns.map((col) => (
                    <TD key={col.id} align="right" className="font-mono text-xs">
                      {fmtAmt(totals.splitTotals[col.name] ?? 0)}
                    </TD>
                  ))}
                  <TD align="right" className="font-mono text-xs text-emerald-500">
                    {fmtAmt(totals.pureProfit)}
                  </TD>
                  <TD align="right" className="font-mono text-xs">
                    {totals.investment > 0 ? fmtAmt(totals.investment) : '—'}
                  </TD>
                  <TD align="right" className="font-mono text-xs">
                    {totals.investment > 0 ? fmtAmt(totals.remainingInvestment) : '—'}
                  </TD>
                  <TD />
                </TR>
              </>
            )}
          </TBody>
        </Table>
      </TableWrap>

      {/* Station Profit & Investment Config Modal */}
      <Modal
        open={!!editingStation}
        onClose={() => setEditingStation(null)}
        title={`Орлого, зардал ба хуваарилалт — ${editingStation?.name || editingStation?.cpId || ''}`}
        size="lg"
      >
        {editingStation && draftPreview && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onSaveConfig(editingStation.chargePointId, draft);
              setEditingStation(null);
            }}
            className="space-y-4"
          >
            {/* Electricity Cost Mode Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium">Цахилгааны зардал</span>
                {yearMonth && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-500">
                    {yearMonth}
                  </span>
                )}
              </div>
              <div className="inline-flex rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, useMeterCalc: false }))}
                  className={`px-2.5 py-1 rounded ${
                    !draft.useMeterCalc
                      ? 'bg-emerald-500/15 text-emerald-500 font-semibold'
                      : 'text-[var(--color-fg-muted)]'
                  }`}
                >
                  Шууд дүнгээр
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, useMeterCalc: true }))}
                  className={`px-2.5 py-1 rounded ${
                    draft.useMeterCalc
                      ? 'bg-emerald-500/15 text-emerald-500 font-semibold'
                      : 'text-[var(--color-fg-muted)]'
                  }`}
                >
                  3 шатлалт тоолуур
                </button>
              </div>
            </div>

            {!draft.useMeterCalc ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Өдрийн зардал (₮)</label>
                  <MoneyInput
                    value={draft.dayCost}
                    onChange={(v) => setDraft((d) => ({ ...d, dayCost: v }))}
                    placeholder="15,000.00"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Оройн зардал (₮)</label>
                  <MoneyInput
                    value={draft.eveningCost}
                    onChange={(v) => setDraft((d) => ({ ...d, eveningCost: v }))}
                    placeholder="25,000.00"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Шөнийн зардал (₮)</label>
                  <MoneyInput
                    value={draft.nightCost}
                    onChange={(v) => setDraft((d) => ({ ...d, nightCost: v }))}
                    placeholder="15,000.00"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-lg border border-[var(--color-border)] p-3">
                <div className="grid grid-cols-4 gap-2 text-[11px] font-medium text-[var(--color-fg-muted)]">
                  <span>Шатлал</span>
                  <span>Өмнөх заалт</span>
                  <span>Одоогийн заалт</span>
                  <span>Зөрүү</span>
                </div>
                {(
                  [
                    { label: 'Өдөр', prevKey: 'dayPrev', currKey: 'dayCurr', diffKey: 'dayDiff' },
                    { label: 'Оргил', prevKey: 'peakPrev', currKey: 'peakCurr', diffKey: 'peakDiff' },
                    { label: 'Шөнө', prevKey: 'nightPrev', currKey: 'nightCurr', diffKey: 'nightDiff' },
                  ] as const
                ).map(({ label, prevKey, currKey, diffKey }) => {
                  const prevVal = draft[prevKey];
                  const currVal = draft[currKey];
                  const diffVal = draft[diffKey];
                  const updateReadings = (nextPrev: number | null, nextCurr: number | null) => {
                    setDraft((d) => {
                      const nextDiff =
                        nextPrev !== null && nextCurr !== null
                          ? Math.max(0, Math.round((nextCurr - nextPrev) * 100) / 100)
                          : d[diffKey];
                      return {
                        ...d,
                        [prevKey]: nextPrev,
                        [currKey]: nextCurr,
                        [diffKey]: nextDiff,
                      };
                    });
                  };
                  return (
                    <div key={diffKey} className="grid grid-cols-4 gap-2 items-center">
                      <span className="text-xs font-medium text-[var(--color-fg)]">{label}</span>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={prevVal ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          updateReadings(raw === '' ? null : Number(raw), currVal);
                        }}
                        placeholder="Өмнөх"
                      />
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={currVal ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          updateReadings(prevVal, raw === '' ? null : Number(raw));
                        }}
                        placeholder="Одоогийн"
                      />
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={diffVal || ''}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, [diffKey]: Number(e.target.value) || 0 }))
                        }
                        placeholder="Зөрүү"
                      />
                    </div>
                  );
                })}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 border-t border-[var(--color-border)]/60">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Коэффициент</label>
                    <Input
                      type="number"
                      min={1}
                      value={draft.meterCoeff}
                      onChange={(e) => setDraft((d) => ({ ...d, meterCoeff: Number(e.target.value) || 1 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">НӨАТ (%)</label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.vatPercent}
                      onChange={(e) => setDraft((d) => ({ ...d, vatPercent: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-[var(--color-fg-muted)]">Өдрийн тариф (₮)</label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.dayTariff}
                      onChange={(e) => setDraft((d) => ({ ...d, dayTariff: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-[var(--color-fg-muted)]">Оргил тариф (₮)</label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.peakTariff}
                      onChange={(e) => setDraft((d) => ({ ...d, peakTariff: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-[var(--color-fg-muted)]">Шөнийн тариф (₮)</label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.nightTariff}
                      onChange={(e) => setDraft((d) => ({ ...d, nightTariff: Number(e.target.value) || 0 }))}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div className="space-y-1">
                <label className="block truncate text-xs font-medium" title="Станцын суурь хураамж / QPay (%)">
                  Суурь хураамж / QPay (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={draft.baseFeePct}
                  onChange={(e) => setDraft((d) => ({ ...d, baseFeePct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <label className="block truncate text-xs font-medium" title="Бусад зардал (₮)">
                  Бусад зардал (₮)
                </label>
                <MoneyInput
                  value={draft.extraCost}
                  onChange={(v) => setDraft((d) => ({ ...d, extraCost: v }))}
                  placeholder="10,000.00"
                />
              </div>
              <div className="space-y-1">
                <label className="block truncate text-xs font-medium" title="Станцын өртөг / Хөрөнгө оруулалт (₮)">
                  Станцын өртөг (₮)
                </label>
                <MoneyInput
                  value={draft.investment}
                  onChange={(v) => setDraft((d) => ({ ...d, investment: v }))}
                  placeholder="26,000,000.00"
                />
              </div>
            </div>

            {/* Dynamic Profit Split Recipients */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Ашгийн хуваарилалт (Нэр ба %)</label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      splits: [
                        ...d.splits,
                        { id: `split-${Date.now()}`, name: `Хүлээн авагч ${d.splits.length + 1}`, percent: 0 },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Хувь нэмэх
                </Button>
              </div>
              <div className="space-y-2">
                {draft.splits.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-2">
                    <Input
                      value={s.name}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          splits: d.splits.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                        }))
                      }
                      placeholder="Нэр (жишээ: Эзэмшигч)"
                      className="flex-1"
                    />
                    <div className="relative w-28">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={s.percent}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            splits: d.splits.map((x, j) =>
                              j === i ? { ...x, percent: Number(e.target.value) || 0 } : x,
                            ),
                          }))
                        }
                        className="pr-7"
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--color-fg-muted)]">
                        %
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          splits: d.splits.filter((_, j) => j !== i),
                        }))
                      }
                      aria-label="Устгах"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-xs space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Орлого:</span>
                <span>{formatMoney(draftPreview.revenue)}</span>
              </div>
              <div className="flex justify-between text-[var(--color-fg-muted)]">
                <span>Цахилгааны зардал:</span>
                <span>-{formatMoney(draftPreview.electricityCost)}</span>
              </div>
              <div className="flex justify-between text-[var(--color-fg-muted)]">
                <span>Суурь хураамж ({draft.baseFeePct}%):</span>
                <span>-{formatMoney(draftPreview.baseFeeAmount)}</span>
              </div>
              {draft.extraCost > 0 && (
                <div className="flex justify-between text-[var(--color-fg-muted)]">
                  <span>Бусад зардал:</span>
                  <span>-{formatMoney(draft.extraCost)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Нийт зардал:</span>
                <span>{formatMoney(draftPreview.totalCost)}</span>
              </div>
              <div className="flex justify-between font-semibold border-t border-[var(--color-border)] pt-1.5">
                <span className="text-[var(--color-fg-muted)]">Хуваарилагдах ашиг:</span>
                <span className="text-emerald-500">{formatMoney(draftPreview.profit)}</span>
              </div>
              {draft.splits.map((s) => {
                const key = s.name.trim() || s.id;
                const amt = Math.round((draftPreview.profit * s.percent) / 100);
                return (
                  <div key={s.id} className="flex justify-between">
                    <span className="text-[var(--color-fg-muted)]">
                      {key} ({s.percent}%):
                    </span>
                    <span>{formatMoney(amt)}</span>
                  </div>
                );
              })}
              <div className="flex justify-between font-bold border-t border-[var(--color-border)] pt-1.5">
                <span>Цэвэр ашиг ({draftPreview.purePct}%):</span>
                <span className="text-emerald-500">{formatMoney(draftPreview.pureProfit)}</span>
              </div>
              {draftPreview.investment > 0 && (
                <>
                  <div className="flex justify-between text-[var(--color-fg-muted)]">
                    <span>Хөрөнгө оруулалт үлдэгдэл:</span>
                    <span>
                      {formatMoney(draftPreview.remainingInvestment)}
                      {draftPreview.paybackMonths != null ? ` (~${draftPreview.paybackMonths} сар)` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--color-fg-muted)]">
                    <span>Өдрийн ашиг / +5% өсөлттэй сар:</span>
                    <span>
                      {formatMoney(draftPreview.dailyPureProfit)} / {formatMoney(draftPreview.monthlyGrowth5)}
                      {draftPreview.paybackMonthsGrowth5 != null ? ` (~${draftPreview.paybackMonthsGrowth5} сар)` : ''}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft(createDefaultConfig())}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Анхны утга
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setEditingStation(null)}>
                  Болих
                </Button>
                <Button type="submit" variant="primary" disabled={isSaving}>
                  {isSaving ? 'Хадгалж байна...' : 'Хадгалах'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function formatCommaDecimal(n: number): string {
  if (!n) return '';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function MoneyInput({
  value,
  onChange,
  placeholder,
}: {
  value: number;
  onChange: (n: number) => void;
  placeholder?: string;
}) {
  const [focused, setFocused] = React.useState(false);
  const [raw, setRaw] = React.useState(() => formatCommaDecimal(value));

  React.useEffect(() => {
    if (!focused) {
      setRaw(formatCommaDecimal(value));
    }
  }, [value, focused]);

  return (
    <Input
      type="text"
      inputMode="decimal"
      className="font-mono"
      value={focused ? raw : formatCommaDecimal(value)}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        setRaw(
          value
            ? value.toLocaleString('en-US', { maximumFractionDigits: 2 })
            : '',
        );
      }}
      onBlur={() => {
        setFocused(false);
        setRaw(formatCommaDecimal(value));
      }}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^0-9.]/g, '');
        const parts = cleaned.split('.');
        const intPart = parts[0] ?? '';
        const decPart = parts.length > 1 ? `.${parts.slice(1).join('').slice(0, 2)}` : '';
        const formattedInt = intPart ? Number(intPart).toLocaleString('en-US') : '';
        setRaw(`${formattedInt}${decPart}`);
        const num = Number(`${intPart}${decPart}`);
        onChange(Number.isFinite(num) ? num : 0);
      }}
    />
  );
}

function SummaryChip({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'brand' | 'ok' | 'muted';
}) {
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wide text-[var(--color-fg-muted)] truncate">
        {label}
      </div>
      <div
        className={`mt-0.5 font-mono text-sm font-bold ${
          tone === 'brand' || tone === 'ok'
            ? 'text-emerald-500'
            : tone === 'muted'
              ? 'text-[var(--color-fg-muted)]'
              : 'text-[var(--color-fg)]'
        }`}
      >
        {value}
      </div>
      {sub ? <div className="font-mono text-[10px] text-[var(--color-fg-muted)]">{sub}</div> : null}
    </div>
  );
}

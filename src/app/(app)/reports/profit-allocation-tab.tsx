'use client';

import * as React from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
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

export interface StationProfitConfig {
  dayCost: number;
  eveningCost: number;
  nightCost: number;
  extraCost: number;
  ownersPct: number;
  supportPct: number;
  swPct: number;
  investment: number;
}

const DEFAULT_CONFIG: StationProfitConfig = {
  dayCost: 0,
  eveningCost: 0,
  nightCost: 0,
  extraCost: 0,
  ownersPct: 20,
  supportPct: 10,
  swPct: 10,
  investment: 0,
};

const STORAGE_KEY = 'eplug.reports.profitConfig.v1';

export function loadProfitConfigs(): Record<string, StationProfitConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StationProfitConfig>;
  } catch {
    return {};
  }
}

export function computeStationProfit(st: StationReportRow, cfg?: StationProfitConfig) {
  const c = cfg ?? DEFAULT_CONFIG;
  const totalCost = Math.round(
    (c.dayCost || 0) + (c.eveningCost || 0) + (c.nightCost || 0) + (c.extraCost || 0),
  );
  const revenue = Math.round(st.gross ?? 0);
  const profit = revenue - totalCost;
  const owners = Math.round((profit * c.ownersPct) / 100);
  const support = Math.round((profit * c.supportPct) / 100);
  const sw = Math.round((profit * c.swPct) / 100);
  const purePct = Math.max(0, 100 - c.ownersPct - c.supportPct - c.swPct);
  const pureProfit = profit - owners - support - sw;
  const investment = Math.round(c.investment || 0);
  const remainingInvestment = investment > 0 ? Math.max(0, investment - pureProfit) : 0;
  const paybackMonths =
    investment > 0 && pureProfit > 0 ? Math.ceil(remainingInvestment / pureProfit) : null;

  return {
    config: c,
    totalCost,
    revenue,
    profit,
    owners,
    support,
    sw,
    purePct,
    pureProfit,
    investment,
    remainingInvestment,
    paybackMonths,
  };
}

export function ProfitAllocationTab({
  stations,
  isLoading,
  configs,
  onSaveConfig,
}: {
  stations: StationReportRow[];
  isLoading: boolean;
  configs: Record<string, StationProfitConfig>;
  onSaveConfig: (stationId: string, cfg: StationProfitConfig) => void;
}) {
  const [editingStation, setEditingStation] = React.useState<StationReportRow | null>(null);
  const [draft, setDraft] = React.useState<StationProfitConfig>(DEFAULT_CONFIG);

  const rows = React.useMemo(
    () =>
      stations.map((st) => ({
        station: st,
        ...computeStationProfit(st, configs[st.chargePointId]),
      })),
    [stations, configs],
  );

  const totals = React.useMemo(
    () =>
      rows.reduce(
        (acc, r) => {
          acc.sessions += r.station.sessionsCount;
          acc.energyKwh += r.station.energyKwh;
          acc.revenue += r.revenue;
          acc.totalCost += r.totalCost;
          acc.profit += r.profit;
          acc.owners += r.owners;
          acc.support += r.support;
          acc.sw += r.sw;
          acc.pureProfit += r.pureProfit;
          acc.investment += r.investment;
          acc.remainingInvestment += r.remainingInvestment;
          return acc;
        },
        {
          sessions: 0,
          energyKwh: 0,
          revenue: 0,
          totalCost: 0,
          profit: 0,
          owners: 0,
          support: 0,
          sw: 0,
          pureProfit: 0,
          investment: 0,
          remainingInvestment: 0,
        },
      ),
    [rows],
  );

  function openEdit(st: StationReportRow) {
    setEditingStation(st);
    setDraft(configs[st.chargePointId] ?? { ...DEFAULT_CONFIG });
  }

  const draftPreview = editingStation ? computeStationProfit(editingStation, draft) : null;

  return (
    <div className="space-y-4">
      {/* Compact Profit Split Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 p-3 sm:p-4 border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/40">
        <SummaryChip label="Орлого" value={formatMoney(totals.revenue)} />
        <SummaryChip label="Нийт зардал" value={formatMoney(totals.totalCost)} tone="muted" />
        <SummaryChip label="Ашиг" value={formatMoney(totals.profit)} tone="brand" />
        <SummaryChip label="Эзэмшигч" value={formatMoney(totals.owners)} />
        <SummaryChip label="Support" value={formatMoney(totals.support)} />
        <SummaryChip label="SW" value={formatMoney(totals.sw)} />
        <SummaryChip
          label="Цэвэр ашиг"
          value={formatMoney(totals.pureProfit)}
          sub={
            totals.investment > 0
              ? `Үлд: ${formatMoney(totals.remainingInvestment)}`
              : undefined
          }
          tone="ok"
        />
      </div>

      {/* Full Station Table */}
      <TableWrap>
        <Table>
          <THead>
            <tr>
              <TH className="w-10 text-center">№</TH>
              <TH>Станц</TH>
              <TH align="right" className="text-right">кВт·ц</TH>
              <TH align="right" className="text-right">Орлого</TH>
              <TH align="right" className="text-right">Зардал</TH>
              <TH align="right" className="text-right">Ашиг</TH>
              <TH align="right" className="text-right">Эзэмшигч</TH>
              <TH align="right" className="text-right">Support</TH>
              <TH align="right" className="text-right">SW</TH>
              <TH align="right" className="text-right">Цэвэр ашиг</TH>
              <TH align="right" className="text-right">Хөрөнгө ор. / Үлдэгдэл</TH>
              <TH align="center" className="text-center w-16">Тохиргоо</TH>
            </tr>
          </THead>
          <TBody>
            {isLoading && rows.length === 0 ? (
              <TableLoading colSpan={12} />
            ) : rows.length === 0 ? (
              <TableEmpty colSpan={12}>Станцын мэдээлэл олдсонгүй.</TableEmpty>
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
                    <TD>
                      <div className="font-medium text-xs text-[var(--color-fg)]">
                        {r.station.name || r.station.cpId}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--color-fg-muted)]">
                        {r.station.cpId} · {formatNumber(r.station.sessionsCount)} удаа
                      </div>
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      {r.station.energyKwh.toFixed(2)}
                    </TD>
                    <TD align="right" className="font-mono text-xs font-semibold">
                      {formatMoney(r.revenue)}
                    </TD>
                    <TD align="right" className="font-mono text-xs text-[var(--color-fg-muted)]">
                      {formatMoney(r.totalCost)}
                    </TD>
                    <TD align="right" className="font-mono text-xs font-semibold text-emerald-500">
                      {formatMoney(r.profit)}
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      <div>{formatMoney(r.owners)}</div>
                      <div className="text-[10px] text-[var(--color-fg-muted)]">{r.config.ownersPct}%</div>
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      <div>{formatMoney(r.support)}</div>
                      <div className="text-[10px] text-[var(--color-fg-muted)]">{r.config.supportPct}%</div>
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      <div>{formatMoney(r.sw)}</div>
                      <div className="text-[10px] text-[var(--color-fg-muted)]">{r.config.swPct}%</div>
                    </TD>
                    <TD align="right" className="font-mono text-xs font-bold text-emerald-500">
                      <div>{formatMoney(r.pureProfit)}</div>
                      <div className="text-[10px] font-normal text-[var(--color-fg-muted)]">{r.purePct}%</div>
                    </TD>
                    <TD align="right" className="font-mono text-xs">
                      {r.investment > 0 ? (
                        <div>
                          <div>{formatMoney(r.remainingInvestment)}</div>
                          <div className="text-[10px] text-[var(--color-fg-muted)]">
                            Нийт {formatMoney(r.investment)}
                            {r.paybackMonths != null ? ` · ~${r.paybackMonths} сар` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[var(--color-fg-subtle)]">—</span>
                      )}
                    </TD>
                    <TD align="center">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(r.station);
                        }}
                        aria-label="Зардал ба хувь засах"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TD>
                  </TR>
                ))}
                <TR className="bg-[var(--color-surface-2)]/70 font-semibold">
                  <TD align="center" className="text-xs">—</TD>
                  <TD className="text-xs">Нийт ({rows.length} станц)</TD>
                  <TD align="right" className="font-mono text-xs">
                    {totals.energyKwh.toFixed(2)}
                  </TD>
                  <TD align="right" className="font-mono text-xs">{formatMoney(totals.revenue)}</TD>
                  <TD align="right" className="font-mono text-xs">{formatMoney(totals.totalCost)}</TD>
                  <TD align="right" className="font-mono text-xs text-emerald-500">
                    {formatMoney(totals.profit)}
                  </TD>
                  <TD align="right" className="font-mono text-xs">{formatMoney(totals.owners)}</TD>
                  <TD align="right" className="font-mono text-xs">{formatMoney(totals.support)}</TD>
                  <TD align="right" className="font-mono text-xs">{formatMoney(totals.sw)}</TD>
                  <TD align="right" className="font-mono text-xs text-emerald-500">
                    {formatMoney(totals.pureProfit)}
                  </TD>
                  <TD align="right" className="font-mono text-xs">
                    {totals.investment > 0 ? formatMoney(totals.remainingInvestment) : '—'}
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
        title={`Орлого, зардал & хуваарилалт — ${editingStation?.name || editingStation?.cpId || ''}`}
        size="lg"
      >
        {editingStation && draftPreview && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveConfig(editingStation.chargePointId, draft);
              setEditingStation(null);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">Өдөр зардал (₮)</label>
                <Input
                  type="number"
                  min={0}
                  value={draft.dayCost || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, dayCost: Number(e.target.value) || 0 }))}
                  placeholder="15000"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Орой зардал (₮)</label>
                <Input
                  type="number"
                  min={0}
                  value={draft.eveningCost || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, eveningCost: Number(e.target.value) || 0 }))}
                  placeholder="25000"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Шөнө зардал (₮)</label>
                <Input
                  type="number"
                  min={0}
                  value={draft.nightCost || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, nightCost: Number(e.target.value) || 0 }))}
                  placeholder="15000"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Бусад зардал (₮)</label>
                <Input
                  type="number"
                  min={0}
                  value={draft.extraCost || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, extraCost: Number(e.target.value) || 0 }))}
                  placeholder="10000"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">Эзэмшигч (%)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.ownersPct}
                  onChange={(e) => setDraft((d) => ({ ...d, ownersPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Support (%)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.supportPct}
                  onChange={(e) => setDraft((d) => ({ ...d, supportPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">SW (%)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.swPct}
                  onChange={(e) => setDraft((d) => ({ ...d, swPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Хөрөнгө оруулалт (₮)</label>
                <Input
                  type="number"
                  min={0}
                  value={draft.investment || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, investment: Number(e.target.value) || 0 }))}
                  placeholder="26000000"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-xs space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Нийт зардал (total cost):</span>
                <span>{formatMoney(draftPreview.totalCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Орлого:</span>
                <span>{formatMoney(draftPreview.revenue)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span className="text-[var(--color-fg-muted)]">Ашиг:</span>
                <span className="text-emerald-500">{formatMoney(draftPreview.profit)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Эзэмшигч ({draft.ownersPct}%):</span>
                <span>{formatMoney(draftPreview.owners)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">Support ({draft.supportPct}%):</span>
                <span>{formatMoney(draftPreview.support)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-fg-muted)]">SW ({draft.swPct}%):</span>
                <span>{formatMoney(draftPreview.sw)}</span>
              </div>
              <div className="flex justify-between font-bold border-t border-[var(--color-border)] pt-1.5">
                <span>Цэвэр ашиг ({draftPreview.purePct}%):</span>
                <span className="text-emerald-500">{formatMoney(draftPreview.pureProfit)}</span>
              </div>
              {draftPreview.investment > 0 && (
                <div className="flex justify-between text-[var(--color-fg-muted)]">
                  <span>Хөрөнгө оруулалт үлдэгдэл:</span>
                  <span>
                    {formatMoney(draftPreview.remainingInvestment)}
                    {draftPreview.paybackMonths != null ? ` (~${draftPreview.paybackMonths} сар)` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft({ ...DEFAULT_CONFIG })}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Анхны утга
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setEditingStation(null)}>
                  Болих
                </Button>
                <Button type="submit" variant="primary">
                  Хадгалах
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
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
      <div className="text-[10px] font-medium uppercase tracking-wide text-[var(--color-fg-muted)]">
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
